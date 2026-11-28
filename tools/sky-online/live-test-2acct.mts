/* 실서버 2계정 검사 (메일 확인이 켜진 상태용 · 미리 확인 처리된 테스트 계정 2개로 로그인)
 * 사용: SKY_URL=… SKY_KEY=<공개 키> QA_A=<메일> QA_B=<메일> QA_PW=<비번> node --experimental-strip-types tools/sky-online/live-test-2acct.mts
 *  로그인 → 닉네임 → 클라우드 저장(스토리 체크포인트·사진·배지·엽서) · 로그아웃/재로그인 유지 · RLS
 *  → 위조·중복 거절 → 두 계정 정상 점수(약 1분 40초 대기) → 서로의 기록 조회 · 정렬 · 내 순위 · 보드 분리 → 계정 삭제
 */
import { evalRank, checkStage, type StageReport } from '../../supabase/functions/_shared/rules.ts';
const URL_ = (process.env.SKY_URL ?? '').replace(/\/$/, ''), KEY = process.env.SKY_KEY ?? '';
const EA = process.env.QA_A!, EB = process.env.QA_B!, PW = process.env.QA_PW!;
if (!URL_ || !KEY || !EA || !EB || !PW) { console.log('env 필요'); process.exit(1); }
if (KEY.startsWith('sb_secret_')) { console.log('비밀 키 금지'); process.exit(1); }
const res: string[] = [];
const ok = (n: string, c: boolean, x = ''): void => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
const call = async (path: string, init: RequestInit & { tok?: string } = {}) => {
  const h: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', ...(init.tok ? { Authorization: `Bearer ${init.tok}` } : {}) };
  const r = await fetch(URL_ + path, { ...init, headers: { ...h, ...(init.headers as Record<string, string> ?? {}) } });
  let j: any = null; try { j = await r.json(); } catch { /* 빈 응답 */ }
  return { s: r.status, j };
};
const login = async (email: string) => { const r = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: PW }) }); return { email, tok: r.j?.access_token as string, rt: r.j?.refresh_token as string, id: r.j?.user?.id as string, s: r.s }; };
let A = await login(EA), B = await login(EB);
ok('두 테스트 계정 로그인 (실서버 Auth)', !!A.tok && !!B.tok, `${A.s}/${B.s}`);
if (!A.tok || !B.tok) { console.log(res.join('\n')); process.exit(1); }
const pA = await call('/rest/v1/sky_players', { method: 'POST', tok: A.tok, headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: A.id, nickname: 'QA고나A' }) });
const pB = await call('/rest/v1/sky_players', { method: 'POST', tok: B.tok, headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: B.id, nickname: 'QA고나B' }) });
const pX = await call('/rest/v1/sky_players', { method: 'POST', tok: B.tok, headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: A.id, nickname: '해킹' }) });
ok('닉네임 저장 · 남의 닉네임은 못 바꿈 (RLS)', pA.s < 300 && pB.s < 300 && pX.s >= 400, `${pA.s}/${pB.s}/남의것 ${pX.s}`);
// 클라우드 저장: 게임 저장 묶음과 같은 모양 (스토리 18칸·사진·배지·엽서)
const bundle = { schema: 3, savedAt: Date.now(), story: { slots: Array.from({ length: 18 }, (_, i) => i < 3 ? { fam: 'mom', diff: 'normal', stage: i + 2, score: 1000 * (i + 1) } : null) }, album: ['mom-normal-1', 'dad-hard-2'], badges: ['first-clear', 'no-hit-1'], postcards: ['s1', 's2'], mark: 'QA-A' };
const s1 = await call('/rest/v1/rpc/sky_save_put', { method: 'POST', tok: A.tok, body: JSON.stringify({ p_bundle: bundle, p_rev: 0 }) });
const s2 = await call('/rest/v1/rpc/sky_save_put', { method: 'POST', tok: A.tok, body: JSON.stringify({ p_bundle: { schema: 3, mark: 'stale' }, p_rev: 0 }) });
ok('클라우드 저장 · 오래된 rev 로 덮어쓰기 거절', s1.j === 1 && s2.j === -1, `${s1.j} / ${s2.j}`);
// 로그아웃 → 다시 로그인 → 같은 저장
await call('/auth/v1/logout', { method: 'POST', tok: A.tok });
const stale = await call('/rest/v1/sky_saves?select=rev', { tok: A.tok });
A = await login(EA);
const back = await call('/rest/v1/sky_saves?select=rev,bundle', { tok: A.tok });
const bb = back.j?.[0]?.bundle;
ok('로그아웃 후 다시 로그인해도 저장 유지 (스토리 18칸·사진·배지·엽서)', bb?.mark === 'QA-A' && bb?.story?.slots?.length === 18 && bb.story.slots[2]?.stage === 4 && bb.album.length === 2 && bb.badges.length === 2 && bb.postcards.length === 2, `rev ${back.j?.[0]?.rev} · 로그아웃 뒤 옛 토큰 ${stale.s}${Array.isArray(stale.j) ? ' ' + stale.j.length + '행' : ''}`);
const rf = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: A.rt }) });
ok('토큰 갱신 (앱 재실행 뒤 자동 로그인)', !!rf.j?.access_token, `${rf.s}`);
if (rf.j?.access_token) A.tok = rf.j.access_token;
const bRead = await call('/rest/v1/sky_saves?select=user_id', { tok: B.tok });
ok('B 는 A 의 저장을 볼 수 없음 (RLS)', Array.isArray(bRead.j) && bRead.j.length === 0, `${bRead.j?.length ?? bRead.s}행`);
const anonSave = await call('/rest/v1/sky_saves?select=user_id');
ok('비로그인은 저장을 못 읽음', !(Array.isArray(anonSave.j) && anonSave.j.length > 0), `${anonSave.s} ${JSON.stringify(anonSave.j).slice(0, 40)}`);
const forge = await call('/rest/v1/sky_scores', { method: 'POST', tok: A.tok, body: JSON.stringify({ user_id: A.id, session_id: crypto.randomUUID(), nickname: 'x', mode: 'hunt', board: 'hunt:1:normal', stage: 1, diff: 'normal', fam: 'mom', score: 99999999, verified: true }) });
ok('점수 표에 직접 쓰기 차단', forge.s >= 400, `${forge.s}`);
const sp = (tok: string, b: object) => call('/functions/v1/start-play', { method: 'POST', tok, body: JSON.stringify(b) });
const sub = (tok: string, session: string, stages: StageReport[], total: number) => call('/functions/v1/submit-score', { method: 'POST', tok, body: JSON.stringify({ session, stages, total }) });
const noAuth = await call('/functions/v1/start-play', { method: 'POST', body: JSON.stringify({ mode: 'hunt', stage: 1, diff: 'normal', fam: 'mom' }) });
ok('비로그인은 점수 세션 못 받음', noAuth.s === 401, `${noAuth.s}`);
const f0 = await sp(A.tok, { mode: 'hunt', stage: 1, diff: 'normal', fam: 'mom' });
const fake: StageReport = { stage: 1, time: 10, hits: 0, bombsUsed: 0, bombsLeft: 3, hp: 5, maxCombo: 70, partsBroken: 2, partsTotal: 2, stageScore: 60000, rank: 'S' };
const f1 = await sub(A.tok, f0.j?.session, [fake], 999999), f2 = await sub(A.tok, f0.j?.session, [fake], 999999);
ok('비정상 점수 → 비공식(verified=false) + 사유', f1.j?.verified === false, JSON.stringify(f1.j));
ok('같은 판 중복 제출 거절', f2.s === 409, `${f2.s}`);
const bSess = await sub(B.tok, f0.j?.session, [fake], 1);
ok('남의 세션으로 제출 거절', bSess.s === 403 || bSess.s === 409, `${bSess.s}`);
// 정상 점수 (실제 시간 흐름 필요)
const mk = (stage: number, time: number, sc: number, hits: number, diff: 'easy' | 'normal' | 'hard'): [StageReport, number] => {
  const r: StageReport = { stage, time, hits, bombsUsed: 1, bombsLeft: 2, hp: 4, maxCombo: 60, partsBroken: 1, partsTotal: 2, stageScore: sc, rank: 'D' };
  r.rank = evalRank(r, diff).rank; const c = checkStage(r, diff); return [r, c.ok ? c.total : -1];
};
const sa = await sp(A.tok, { mode: 'hunt', stage: 1, diff: 'normal', fam: 'mom' });
const sb = await sp(B.tok, { mode: 'hunt', stage: 1, diff: 'normal', fam: 'dad' });
const sbH = await sp(B.tok, { mode: 'hunt', stage: 1, diff: 'hard', fam: 'dad' });
const sAr = await sp(A.tok, { mode: 'story', stage: 1, diff: 'normal', fam: 'mom' });
const sCont = await sp(B.tok, { mode: 'story', stage: 1, diff: 'normal', fam: 'imo' }); // 이어하기 판: 클라이언트가 제출 안 함 (voidPlay)
const [ra, ta] = mk(1, 92, 52000, 1, 'normal'), [rb, tb] = mk(1, 93, 58000, 1, 'normal'), [rh, th] = mk(1, 94, 40000, 2, 'hard'), [rs, ts] = mk(1, 95, 50000, 1, 'normal');
console.log('정상 점수 확인을 위해 100초 기다려요…');
await new Promise((r) => setTimeout(r, 100_000));
const ga = await sub(A.tok, sa.j?.session, [ra], ta), gb = await sub(B.tok, sb.j?.session, [rb], tb), gh = await sub(B.tok, sbH.j?.session, [rh], th), gs = await sub(A.tok, sAr.j?.session, [rs], ts);
ok('두 계정 정상 점수 통과 (서버 재계산)', ga.j?.verified && gb.j?.verified && gh.j?.verified && gs.j?.verified, `A ${ta}→${ga.j?.place}위 · B ${tb}→${gb.j?.place}위 · B HARD ${gh.j?.place}위 · A ARCADE ${gs.j?.board} ${gs.j?.place}위`);
ok('내 순위: B(더 높은 점수)=1위 · A 는 나중 제출해도 2위', gb.j?.place === 1 && (ga.j?.place === 1 || ga.j?.place === 2), `A ${ga.j?.place} · B ${gb.j?.place} (A 가 B 보다 먼저 제출되면 그때는 1위)`);
const lb = await call('/rest/v1/sky_leaderboard?select=user_id,nickname,fam,score,created_at&board=eq.hunt:1:normal&order=score.desc,created_at.asc');
const rows = lb.j ?? [];
ok('비로그인도 공개 랭킹 조회 · 두 계정이 서로 보임 · 점수순 정렬', rows.length === 2 && rows[0].user_id === B.id && rows[1].user_id === A.id && rows[0].score === tb && rows[1].score === ta, rows.map((r: any) => `${r.nickname}(${r.fam}) ${r.score}`).join(' > '));
const asB = await call('/rest/v1/sky_leaderboard?select=nickname,score&board=eq.hunt:1:normal&order=score.desc', { tok: B.tok });
ok('B 로그인 상태에서 A 의 기록이 보임', (asB.j ?? []).some((r: any) => r.nickname === 'QA고나A'), (asB.j ?? []).map((r: any) => r.nickname).join(','));
ok('위조 점수(999999)는 공개 랭킹에 없음', !rows.some((r: any) => r.score === 999999));
const wk = await call('/rest/v1/sky_leaderboard_weekly?select=user_id&board=eq.hunt:1:normal');
ok('주간 보드에 두 계정 반영', (wk.j ?? []).length === 2, `${(wk.j ?? []).length}`);
const hard = await call('/rest/v1/sky_leaderboard?select=user_id&board=eq.hunt:1:hard');
const story = await call('/rest/v1/sky_leaderboard?select=user_id,nickname&board=eq.story:normal');
const daily = await call(`/rest/v1/sky_leaderboard?select=user_id&board=eq.daily:${new Date().toISOString().slice(0, 10)}`);
const famF = await call('/rest/v1/sky_leaderboard?select=user_id&board=eq.hunt:1:normal&fam=eq.mom');
ok('난이도 분리 (HARD 보드엔 B 만)', (hard.j ?? []).length === 1 && hard.j[0].user_id === B.id);
ok('ARCADE 공식 보드엔 끝까지 제출한 A 만 · 이어하기(제출 안 한 판) 없음', (story.j ?? []).length === 1 && story.j[0].user_id === A.id, (story.j ?? []).map((r: any) => r.nickname).join(','));
ok('일일 보드 분리 (오늘 일일 기록 없음)', (daily.j ?? []).length === 0);
ok('캐릭터별 필터 (엄마=A 만)', (famF.j ?? []).length === 1 && famF.j[0].user_id === A.id);
// 계정 삭제 (테스트 계정 정리)
const delNo = await call('/functions/v1/delete-account', { method: 'POST', tok: A.tok, body: '{}' });
ok('확인 문구 없이는 삭제 안 됨', delNo.s === 400, `${delNo.s}`);
for (const u of [A, B]) await call('/functions/v1/delete-account', { method: 'POST', tok: u.tok, body: JSON.stringify({ confirm: 'DELETE' }) });
const again = await login(EA);
const after = await call('/rest/v1/sky_leaderboard?select=user_id&board=eq.hunt:1:normal');
ok('계정 삭제 → 로그인 불가 · 랭킹에서도 사라짐', !again.tok && (after.j ?? []).length === 0, `${again.s} · ${(after.j ?? []).length}행`);
void sCont;
console.log(res.join('\n') + `\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
