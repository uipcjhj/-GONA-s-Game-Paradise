/**
 * 온라인 계정 · 클라우드 저장 · 공유 랭킹 (Supabase · 패키지 없이 REST)
 *
 *  - 빌드할 때 VITE_SUPABASE_URL · VITE_SUPABASE_ANON_KEY 가 있어야 켜짐 (없으면 ONLINE=false → 게스트·로컬 저장만)
 *  - 계정은 '지금 고른 모험가(프로필)' 하나에만 연결 — 다른 프로필 기록과 섞지 않음 (닉네임이 같아도)
 *  - 저장은 rev(버전)로 충돌 감지: 다른 기기가 먼저 저장했으면 받아서 mergeBundle 후 다시 저장 (덮어쓰기 금지)
 *  - 점수는 서버(Edge Function)가 세션·시간·보너스를 다시 계산해 통과한 것만 공식 랭킹
 *  - 설정 방법: docs/sky-online/SETUP.md
 */
import { NS, PREVIEW } from './ns';
import { activeProfile, profileKey } from './profile';
import { backupBeforeLogin, coversLocal, mergeBundle, type SaveBundle } from './sync';
import type { Difficulty } from './stages';
import type { FamilyId } from './engine';
import type { Rank } from './rank';

/** 설정 위치 (먼저 있는 것): ① 배포 폴더의 online-config.js (다시 빌드 없이 켜기) ② 빌드 환경변수 VITE_SUPABASE_URL · VITE_SUPABASE_ANON_KEY */
const RT = (typeof window !== 'undefined' ? (window as unknown as { SKY_ONLINE?: { url?: string; anonKey?: string } }).SKY_ONLINE : undefined) ?? {};
const URL_ = (RT.url || (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim().replace(/\/$/, '');
const RAW_KEY = (RT.anonKey || (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '').trim();
/** 비밀 키(service_role · sb_secret_)가 실수로 들어오면 온라인을 켜지 않음 — 공개 화면에는 공개 키(anon · sb_publishable_)만 */
export function isSecretKey(k: string): boolean {
  if (k.startsWith('sb_secret_')) return true;
  const part = k.split('.')[1];
  if (!part) return false;
  try { return /"role"\s*:\s*"service_role"/.test(atob(part.replace(/-/g, '+').replace(/_/g, '/'))); } catch { return false; }
}
const KEY_ = isSecretKey(RAW_KEY) ? '' : RAW_KEY;
if (RAW_KEY && !KEY_) console.warn('[sky-online] 비밀 키가 설정되어 온라인 기능을 껐어요. 공개(anon/publishable) 키만 넣어 주세요.');
const URL_OK = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(URL_) || /^https:\/\/[\w.-]+$/.test(URL_);
/** 서버 설정이 들어간 빌드인지 */
export const ONLINE = !!(URL_ && URL_OK && KEY_) && !PREVIEW; // 컷신 미리보기 탭은 온라인 제출·동기화 없음
const SESSION_KEY = `${NS}.online`; // 예전(프로필 1개 연결) 저장 위치 — 읽어서 옮기기만 함
const SESSIONS_KEY = `${NS}.online.v2`; // 모험가(프로필)마다 따로: { [profileId]: Session } · '_pending' = 프로필이 생기기 전 메일 링크로 받은 로그인
const PENDING_SUBMIT_KEY = `${NS}.online.pending`; // 네트워크가 끊겨 못 보낸 점수 (서버 세션이 있는 판만 · 48시간 안에 다시 제출)

interface Session { access: string; refresh: string; exp: number; userId: string; email: string; profileId: string; rev: number; anon?: boolean }
type SessionMap = Record<string, Session>;
function readMap(): SessionMap {
  try {
    const m = (JSON.parse(localStorage.getItem(SESSIONS_KEY) ?? 'null') as SessionMap | null) ?? {};
    // 예전 단일 세션(업데이트 전 정식 계정 로그인)이 남아 있으면 언제든 그 모험가 칸으로 옮김 (그 칸이 비어 있을 때만 · 옮긴 뒤 예전 키 삭제)
    const old = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
    if (old) {
      const id = old.profileId || '_pending';
      if (!m[id]) m[id] = old;
      localStorage.removeItem(SESSION_KEY);
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(m));
    }
    return m;
  } catch { return {}; }
}
function writeMap(m: SessionMap): void { try { localStorage.setItem(SESSIONS_KEY, JSON.stringify(m)); } catch { /* 무시 */ } }
/** JWT 안의 is_anonymous (익명 → 이메일 연결이 끝나면 다음 토큰부터 false) */
function jwtAnon(t: string): boolean {
  try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).is_anonymous === true; } catch { return false; }
}
/** 지금 모험가의 온라인 세션 (다른 모험가의 세션은 절대 쓰지 않음) */
function getSession(): Session | null {
  const p = activeProfile();
  const m = readMap();
  if (p && m[p.id]) return m[p.id];
  // 메일 확인 링크를 게임을 처음 여는 브라우저에서 눌렀을 때: 그때는 모험가 프로필이 없어 '_pending' 에 보관 → 첫 프로필이 생기면 그 모험가에 연결
  if (p && m._pending) {
    const s = { ...m._pending, profileId: p.id };
    delete m._pending; m[p.id] = s; writeMap(m);
    void adoptProfile(p.nick);
    return s;
  }
  return null;
}
function setSession(s: Session | null): void {
  const p = activeProfile();
  const id = s?.profileId || p?.id || '_pending';
  const m = readMap();
  if (s) m[id] = { ...s, profileId: id === '_pending' ? '' : id, anon: jwtAnon(s.access) }; else delete m[id];
  writeMap(m);
}
/** 지금 모험가에 연결된 온라인 ID · anon = 닉네임만으로 참여 중(이메일 연결 전) */
export function account(): { email: string; anon: boolean } | null {
  const s = getSession();
  return s ? { email: s.email, anon: jwtAnon(s.access) } : null;
}
async function adoptProfile(nick: string): Promise<void> {
  try { await setNickname(nick); await sync(); } catch { /* 다음 로비 진입 때 다시 동기화 */ }
}

async function req(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
  const h: Record<string, string> = { apikey: KEY_, 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) };
  if (init.auth) {
    const s = await fresh();
    if (!s) throw new Error('로그인이 필요해요');
    h.Authorization = `Bearer ${s.access}`;
  }
  return fetch(`${URL_}${path}`, { ...init, headers: h });
}
/** 토큰이 곧 끝나면 새로 받음 · 네트워크 오류·서버 오류(5xx·429)면 세션을 지우지 않음 (익명 ID 를 잃지 않게) */
async function fresh(): Promise<Session | null> {
  const s = getSession();
  if (!s) return null;
  if (Date.now() < s.exp - 60_000) return s;
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: KEY_, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh }) });
  if (!r.ok) {
    if (r.status === 400 || r.status === 401) setSession(null); // 서버가 '이 로그인은 끝났다'고 한 경우만 (계정 삭제 · 다른 곳에서 로그아웃 등)
    return null;
  }
  const j = await r.json();
  const n = { ...s, access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000, email: j.user?.email ?? s.email };
  setSession(n);
  return n;
}

// ───────── 닉네임만으로 자동 참여 (Supabase Anonymous Sign-ins) ─────────
const ANON_LOCK = `${NS}.online.lock`;
let anonBusy: Promise<boolean> | null = null;
/** 지금 모험가에 온라인 ID 가 없으면 익명 ID 를 한 번만 만듦 (게임을 연다고 만들지 않음 · 첫 출격 때)
 *  중복 방지: 같은 탭 = 진행 중 Promise 공유 · 다른 탭 = localStorage 잠금(20초) · 만든 즉시 그 모험가 칸에 저장 */
export function ensureOnline(): Promise<boolean> {
  if (!ONLINE) return Promise.resolve(false);
  const p = activeProfile();
  if (!p) return Promise.resolve(false);
  if (getSession()) return Promise.resolve(true);
  if (anonBusy) return anonBusy;
  anonBusy = (async () => {
    try {
      const lock = JSON.parse(localStorage.getItem(ANON_LOCK) ?? 'null') as { p: string; t: number } | null;
      if (lock && lock.p === p.id && Date.now() - lock.t < 20_000) return false; // 다른 탭이 만드는 중
      localStorage.setItem(ANON_LOCK, JSON.stringify({ p: p.id, t: Date.now() }));
      const captcha = await captchaToken();
      const r = await fetch(`${URL_}/auth/v1/signup`, { method: 'POST', headers: { apikey: KEY_, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { gona_profile: p.id }, ...(captcha ? { gotrue_meta_security: { captcha_token: captcha } } : {}) }) });
      if (!r.ok) return false;
      const j = await r.json();
      if (activeProfile()?.id !== p.id || readMap()[p.id]) return !!readMap()[p.id]; // 그 사이 모험가를 바꿨거나 다른 탭이 먼저 만듦 → 이 ID 는 쓰지 않음
      await afterLogin(j, '', p.id);
      return true;
    } catch { return false; } finally { localStorage.removeItem(ANON_LOCK); anonBusy = null; }
  })();
  return anonBusy;
}
/** Turnstile(봇 방지): online-config.js 에 turnstile 사이트 키가 있을 때만 (Supabase Attack Protection 에 비밀 키 등록 필요) */
async function captchaToken(): Promise<string> {
  const key = (RT as { turnstile?: string }).turnstile;
  if (!key) return '';
  type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void };
  const w = window as unknown as { turnstile?: TS };
  if (!w.turnstile) await new Promise<void>((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.onload = () => ok(); sc.onerror = () => no(new Error('captcha')); document.head.append(sc); });
  return new Promise((ok) => {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(el);
    const done = (t: string) => { ok(t); window.setTimeout(() => { try { w.turnstile!.remove(id); } catch { /* 무시 */ } el.remove(); }, 0); };
    const id = w.turnstile!.render(el, { sitekey: key, size: 'invisible', callback: done, 'error-callback': () => done(''), 'timeout-callback': () => done('') });
    window.setTimeout(() => done(''), 15_000);
  });
}

// ───────── 이메일 계정 (선택: 다른 기기로 옮기기 · 기록 보관) ─────────
const backTo = (): string => encodeURIComponent(location.origin + location.pathname);
export async function signUp(email: string, password: string): Promise<string> {
  // 확인 메일 링크가 가입한 그 페이지로 돌아오게 (Supabase 'Redirect URLs' 에 있는 주소만 허용 · 없으면 Site URL 로)
  const r = await req(`/auth/v1/signup?redirect_to=${backTo()}`, { method: 'POST', body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return /already|registered|exists/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '이미 가입한 이메일이에요 · 로그인해 주세요' : /rate|limit/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '잠시 뒤 다시 시도해 주세요 (가입 요청이 많아요)' : (j.msg ?? j.error_description ?? '가입하지 못했어요');
  if (!j.access_token) return '메일함의 확인 링크를 누른 뒤 로그인해 주세요';
  await afterLogin(j, email);
  return '';
}
/** 익명 ID 에 이메일을 붙여 정식 계정으로 (같은 ID 그대로 → 점수 · 사진 · 배지 · 체크포인트 모두 유지) · 메일 링크를 눌러야 완료 */
export async function linkEmail(email: string): Promise<string> {
  const a = account();
  if (!a?.anon) return '이미 이메일이 연결된 계정이에요';
  try {
    const r = await req(`/auth/v1/user?redirect_to=${backTo()}`, { method: 'PUT', auth: true, body: JSON.stringify({ email }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return /exists|registered|already/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '이미 다른 계정에 쓰인 이메일이에요 · 아래 "이메일로 로그인"을 써 주세요' : /rate|limit/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '잠시 뒤 다시 시도해 주세요' : (j.msg ?? '연결하지 못했어요');
    return `${email} 로 보낸 메일의 링크를 누르면 연결이 끝나요 (지금 기록 그대로)`;
  } catch { return '서버에 닿지 않아요 · 잠시 뒤 다시 시도해 주세요'; }
}
/** 비밀번호 없이 이메일로 로그인 링크 받기 (이미 연결한 계정을 다른 기기에서) */
export async function emailLink(email: string): Promise<string> {
  try {
    const r = await fetch(`${URL_}/auth/v1/otp?redirect_to=${backTo()}`, { method: 'POST', headers: { apikey: KEY_, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, create_user: false }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return /not.*found|signups not allowed|otp_disabled/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '연결된 계정이 없는 이메일이에요' : /rate|limit/i.test(`${j.msg ?? ''}${j.error_code ?? ''}`) ? '잠시 뒤 다시 시도해 주세요' : (j.msg ?? '메일을 보내지 못했어요');
    return `${email} 로 로그인 링크를 보냈어요 · 이 기기에서 링크를 눌러 주세요`;
  } catch { return '서버에 닿지 않아요'; }
}
export async function signIn(email: string, password: string): Promise<string> {
  const r = await req('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return /not confirmed/i.test(`${j.error_description ?? j.msg ?? ''} ${j.error_code ?? ''}`) ? '메일함의 확인 링크를 먼저 눌러 주세요' : /invalid/i.test(`${j.error_description ?? ''}${j.error_code ?? ''}`) ? '이메일 또는 비밀번호가 맞지 않아요' : (j.error_description ?? j.msg ?? '로그인하지 못했어요');
  await afterLogin(j, email);
  return '';
}
/** 메일 링크(가입 확인 · 계정 연결 · 로그인 링크)로 돌아왔을 때 (주소 #access_token=…) → 자동 로그인 · 주소에서 토큰 지움 · 실패해도 게임은 그대로 */
export async function handleAuthRedirect(): Promise<string> {
  if (!ONLINE || typeof location === 'undefined' || !/access_token=/.test(location.hash)) return '';
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  const access = h.get('access_token'); const refresh = h.get('refresh_token') ?? '';
  if (!access) return '';
  try {
    const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY_, Authorization: `Bearer ${access}` } });
    if (!r.ok) return '';
    const u = (await r.json()) as { id: string; email?: string };
    const same = getSession()?.userId === u.id;
    await afterLogin({ access_token: access, refresh_token: refresh, expires_in: +(h.get('expires_in') ?? 3600), user: { id: u.id } }, u.email ?? '');
    return same ? '이메일 연결 완료! 지금 기록 그대로 보관돼요' : h.get('type') === 'magiclink' ? '로그인 · 동기화 완료!' : '메일 확인 완료! 로그인했어요';
  } catch { return ''; }
}
async function afterLogin(j: { access_token: string; refresh_token: string; expires_in: number; user: { id: string } }, email: string, profileId?: string): Promise<void> {
  const p = activeProfile();
  backupBeforeLogin(); // 처음 로그인 전 기기 기록을 따로 보관
  setSession({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000, userId: j.user.id, email, profileId: profileId ?? p?.id ?? '', rev: 0 });
  if (!p) return; // 프로필이 생기면 그때 닉네임 · 동기화 (getSession 의 '_pending' 연결)
  // 처음 만든 ID 면 지금 모험가 닉네임으로 · 이미 있는 계정이면 서버 닉네임 그대로 (이름은 '이름 바꾸기' 때만 바뀜)
  await req('/rest/v1/sky_players', { method: 'POST', auth: true, headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify({ user_id: j.user.id, nickname: (p.nick ?? '모험가').slice(0, 10) }) });
  await sync();
}
export async function signOut(): Promise<void> {
  try { await req('/auth/v1/logout', { method: 'POST', auth: true }); } catch { /* 무시 */ }
  setSession(null); // 기기 기록은 그대로 둠
}
export async function deleteAccount(): Promise<string> {
  const r = await req('/functions/v1/delete-account', { method: 'POST', auth: true, body: JSON.stringify({ confirm: 'DELETE' }) });
  if (!r.ok) return '계정을 지우지 못했어요';
  setSession(null);
  return '';
}
export async function setNickname(nick: string): Promise<void> {
  const s = getSession();
  if (!s) return;
  await req(`/rest/v1/sky_players?user_id=eq.${s.userId}`, { method: 'PATCH', auth: true, body: JSON.stringify({ nickname: nick.slice(0, 10), updated_at: new Date().toISOString() }) });
}

// ───────── 클라우드 저장 ─────────
const DATA = { rec2: `${NS}.rec2`, records: `${NS}.records`, story: `${NS}.story` };
function localBundle(): SaveBundle {
  const rd = (k: string) => { try { return JSON.parse(localStorage.getItem(profileKey(k)) ?? 'null'); } catch { return null; } };
  return { schema: 3, rec2: rd(DATA.rec2), records: rd(DATA.records), story: rd(DATA.story) };
}
function writeLocal(b: SaveBundle): void {
  if (b.rec2) localStorage.setItem(profileKey(DATA.rec2), JSON.stringify(b.rec2));
  if (b.records) localStorage.setItem(profileKey(DATA.records), JSON.stringify(b.records));
  if (b.story) { const j = JSON.stringify(b.story); localStorage.setItem(profileKey(`${DATA.story}.bak`), j); localStorage.setItem(profileKey(DATA.story), j); }
}
let syncT = 0;
/** 체크포인트 저장 · 로비 진입 때 조용히 동기화 (로그인했을 때만 · 3초 모아서 한 번 · 실패해도 기기 기록 그대로) */
export function syncSoon(): void {
  if (!ONLINE || !account()) return;
  window.clearTimeout(syncT);
  syncT = window.setTimeout(() => { syncT = 0; void sync().catch(() => {}); void retryPending(); }, 3000);
}
// 앱을 내리거나 닫을 때 기다리던 동기화를 바로 보냄 (3초 안에 나가도 기록이 클라우드에 남게)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && syncT) { window.clearTimeout(syncT); syncT = 0; void sync().catch(() => {}); }
});
/** 받기 → 병합 → 기기에 저장 → 올리기 (충돌이면 최대 3번 다시) · 실패해도 기기 기록은 그대로 */
export async function sync(): Promise<string> {
  if (!account()) return '로그인한 모험가가 아니에요';
  for (let i = 0; i < 3; i++) {
    const r = await req('/rest/v1/sky_saves?select=bundle,rev', { auth: true });
    if (!r.ok) return '서버에 닿지 않아요 (기기 기록은 안전해요)';
    const rows = (await r.json()) as { bundle: SaveBundle; rev: number }[];
    const remote = rows[0] ?? null;
    const local = localBundle();
    const merged = mergeBundle(local, remote?.bundle ?? null);
    // 안전장치: 병합 결과가 이 기기 기록을 하나라도 잃으면 기기에 쓰지도 올리지도 않음 (기기 기록 그대로)
    const lost = coversLocal(merged, local);
    if (lost) { console.warn('[sky-online] 동기화 중단 · 기기 기록 보호', lost); return '기기 기록을 지키려고 이번 동기화를 건너뛰었어요 (기기 기록은 그대로)'; }
    writeLocal(merged);
    const put = await req('/rest/v1/rpc/sky_save_put', { method: 'POST', auth: true, body: JSON.stringify({ p_bundle: merged, p_rev: remote?.rev ?? 0 }) });
    const rev = put.ok ? Number(await put.json()) : -1;
    if (rev > 0) { const s = getSession(); if (s) setSession({ ...s, rev }); return ''; }
  }
  return '다른 기기와 동시에 저장 중이라 잠시 뒤 다시 시도해 주세요';
}

// ───────── 랭킹 ─────────
export interface StageReport { stage: number; time: number; hits: number; bombsUsed: number; bombsLeft: number; hp: number; maxCombo: number; partsBroken: number; partsTotal: number; stageScore: number; rank: Rank }
interface Play { session: string; stages: StageReport[]; total: number; uid: string; pid: string; at: number }
let play: Play | null = null;
let net: 'online' | 'offline' | 'off' = 'off';
/** 출격할 때: (처음이면 닉네임으로 익명 참여) → 서버 플레이 세션 받기 — 실패해도 게임은 그대로 (그 판은 기기 기록만) */
export async function startPlay(mode: 'story' | 'hunt' | 'daily', stage: number, diff: Difficulty, fam: FamilyId, date?: string): Promise<void> {
  play = null;
  net = 'off';
  if (!ONLINE || !activeProfile()) return;
  net = 'offline';
  try {
    if (!(await ensureOnline())) return;
    const s = getSession();
    const r = await req('/functions/v1/start-play', { method: 'POST', auth: true, body: JSON.stringify({ mode, stage, diff, fam, date }) });
    if (r.ok && s) { play = { session: (await r.json()).session, stages: [], total: 0, uid: s.userId, pid: s.profileId, at: Date.now() }; net = 'online'; }
  } catch { /* 오프라인 */ }
}
// 스토리 모드 스테이지별 랭킹: 스테이지를 시작할 때마다 그 스테이지 전용 서버 세션 → 클리어하면 그 스테이지 점수(구간 점수 + 보너스)만 제출
//  · 누적 점수가 아니라 구간 점수라 후반 스테이지가 유리하지 않음 · 게임오버/이어하기로 끝난 스테이지는 제출 없음(클리어한 스테이지만)
//  · ARCADE(완주) 런 세션(play)과 따로 — 두 랭킹이 섞이지 않음
let stagePlay: Play | null = null;
let stageNet_: 'online' | 'offline' | 'off' = 'off';
export async function startStagePlay(stage: number, diff: Difficulty, fam: FamilyId): Promise<void> {
  stagePlay = null;
  stageNet_ = 'off';
  if (!ONLINE || !activeProfile()) return;
  stageNet_ = 'offline';
  try {
    if (!(await ensureOnline())) return;
    const s = getSession();
    const r = await req('/functions/v1/start-play', { method: 'POST', auth: true, body: JSON.stringify({ mode: 'stage', stage, diff, fam }) });
    if (r.ok && s) { stagePlay = { session: (await r.json()).session, stages: [], total: 0, uid: s.userId, pid: s.profileId, at: Date.now() }; stageNet_ = 'online'; }
  } catch { /* 오프라인 */ }
}
export function hasStagePlay(): boolean { return !!stagePlay; }
export function stageNet(): 'online' | 'offline' | 'off' { return stageNet_; }
export function voidStagePlay(): void { stagePlay = null; }
/** 스테이지 클리어 → 그 스테이지 점수 제출 (네트워크 오류면 보관 후 자동 재제출) */
export async function submitStagePlay(s: StageReport, stageTotal: number): Promise<SubmitResult | null> {
  const p = stagePlay;
  stagePlay = null;
  if (!p) return null;
  p.stages = [s]; p.total = stageTotal;
  const r = await send(p);
  if (r === 'retry') { savePending([...pendingList(), p]); return { verified: false, pending: true }; }
  return r;
}
/** 이 판의 온라인 상태: online = 서버 세션 있음(공식 랭킹 대상) · offline = 출격 때 서버에 닿지 않음(기기 기록만) · off = 온라인 기능 없음 */
export function playNet(): 'online' | 'offline' | 'off' { return net; }
/** 스테이지 클리어 보고 (stageTotal = 그 스테이지 점수 + 보너스) */
export function reportStage(s: StageReport, stageTotal: number): void { if (play) { play.stages.push(s); play.total += stageTotal; } }
export function hasPlay(): boolean { return !!play; }
/** 이어하기를 쓰면 점수가 0부터 다시 → 그 판은 온라인 제출하지 않음 */
export function voidPlay(): void { play = null; }
export interface SubmitResult { verified: boolean; place?: number; reason?: string; pending?: boolean }
async function send(p: Play): Promise<SubmitResult | 'retry' | null> {
  try {
    const r = await req('/functions/v1/submit-score', { method: 'POST', auth: true, body: JSON.stringify({ session: p.session, stages: p.stages, total: p.total }) });
    if (r.ok) return (await r.json()) as SubmitResult;
    return r.status >= 500 || r.status === 429 ? 'retry' : null; // 4xx(중복 · 남의 세션 · 형식) = 다시 보내도 안 됨
  } catch { return 'retry'; } // 네트워크 끊김 · 로그인 갱신 실패
}
/** 재제출 정책: 서버 세션을 받은 판만 · 네트워크 오류/서버 오류일 때만 이 기기에 보관 · 다음 로비 진입/온라인 복귀 때 자동 제출
 *  · 48시간 지나면 버림(서버도 거절) · 같은 온라인 ID 로만 제출 · 기기 기록(최고 점수·사진·배지)은 제출과 상관없이 이미 저장됨 */
function pendingList(): Play[] { try { return JSON.parse(localStorage.getItem(PENDING_SUBMIT_KEY) ?? '[]') as Play[]; } catch { return []; } }
function savePending(l: Play[]): void { try { if (l.length) localStorage.setItem(PENDING_SUBMIT_KEY, JSON.stringify(l.slice(-20))); else localStorage.removeItem(PENDING_SUBMIT_KEY); } catch { /* 무시 */ } }
const PENDING_TTL = 48 * 3600_000;
export async function submitPlay(): Promise<SubmitResult | null> {
  const p = play;
  play = null;
  if (!p || !p.stages.length) return null;
  const r = await send(p);
  if (r === 'retry') { savePending([...pendingList(), p]); return { verified: false, pending: true }; }
  return r;
}
let retrying = false;
/** 보관한 점수 다시 제출 (지금 모험가 · 같은 온라인 ID 것만) → 제출된 개수 */
export async function retryPending(): Promise<number> {
  if (!ONLINE || retrying) return 0;
  const s = getSession();
  const all = pendingList().filter((x) => Date.now() - x.at < PENDING_TTL);
  if (!s || !all.length) { savePending(all); return 0; }
  retrying = true;
  let n = 0;
  const keep: Play[] = [];
  try {
    for (const x of all) {
      if (x.uid !== s.userId) { keep.push(x); continue; }
      const r = await send(x);
      if (r === 'retry') keep.push(x); else if (r?.verified) n++;
    }
  } finally { savePending(keep); retrying = false; }
  return n;
}
export function pendingCount(): number { return pendingList().filter((x) => Date.now() - x.at < PENDING_TTL).length; }
if (typeof window !== 'undefined') window.addEventListener('online', () => { void retryPending(); });
export interface BoardRow { user_id: string; nickname: string; fam: FamilyId; diff: Difficulty; stage: number; score: number; rank: Rank | null; time_s: number | null; created_at: string }
export async function topBoard(board: string, weekly: boolean, fam?: FamilyId): Promise<BoardRow[] | null> {
  if (!ONLINE) return null;
  const q = `board=eq.${encodeURIComponent(board)}${fam ? `&fam=eq.${fam}` : ''}&order=score.desc,created_at.asc&limit=100`;
  try {
    const r = await req(`/rest/v1/${weekly ? 'sky_leaderboard_weekly' : 'sky_leaderboard'}?select=*&${q}`);
    return r.ok ? ((await r.json()) as BoardRow[]) : null;
  } catch { return null; }
}
export function myUserId(): string { return getSession()?.userId ?? ''; }
