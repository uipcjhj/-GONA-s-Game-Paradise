/**
 * 저장 데이터 병합 · 마이그레이션 백업 — 서버 동기화와 백업 코드 불러오기가 함께 씀
 *
 *  원칙 (지시서 PART 7-3):
 *   - 추억사진 · 배지 · 깃발 · 완주 엽서 = 합집합 (한 번 얻은 건 절대 사라지지 않음)
 *   - 최고 점수 · 랭크 = 더 좋은 쪽 / 최소 피격 · 최소 폭탄 = 더 작은 쪽 / 처음 얻은 날 = 더 이른 쪽
 *   - 점수판 = 두 쪽 기록을 합쳐 중복 제거 후 상위 10개
 *   - 무조건 덮어쓰기 금지 · 서로 다른 프로필(계정) 데이터끼리는 호출하는 쪽에서 섞지 않음 (닉네임만 같다고 합치지 않음)
 */
import { NS } from './ns';
import { rankValue, type Rank } from './rank';

type Entry = { score: number; rank?: Rank; time?: number; fam: string; stage: number; at: string; nick?: string };
type StageRec = { rank?: Rank; hits: number; bombs: number; allParts: boolean; at?: string; score?: number };
type ClearRec = { at: string; score: number; rank?: Rank };
export interface SaveStore {
  v: 2;
  boards: Record<string, Entry[]>;
  daily: Record<string, { cleared: boolean; tries: number }>;
  col?: { clears: Record<string, ClearRec>; flags: Record<string, boolean>; seen: Record<string, boolean>; stages?: Record<string, StageRec>; counts?: Record<string, number> };
}
export type RunRecords = Record<'easy' | 'normal' | 'hard', { score: number; reach: number; clear: boolean }>;
/** 서버·백업 코드로 오가는 한 모험가의 기록 묶음 */
import { mergeStory, type StoryStore } from './story-merge';
export { mergeStory, type StoryStore };
export interface SaveBundle { schema: 3; rec2: SaveStore | null; records: RunRecords | null; story?: StoryStore | null }


const better = (a?: Rank, b?: Rank): Rank | undefined => (rankValue(b) > rankValue(a) ? b : a);
const minDate = (a?: string, b?: string): string | undefined => (!a ? b : !b ? a : a < b ? a : b);

export function mergeStore(a: SaveStore | null, b: SaveStore | null): SaveStore | null {
  if (!a) return b;
  if (!b) return a;
  // 모르는 필드(앞으로 추가될 기록 등)도 버리지 않도록 양쪽을 먼저 펼쳐 둠
  const out: SaveStore = { ...(b as object), ...(a as object), v: 2, boards: {}, daily: {} } as SaveStore;
  for (const k of new Set([...Object.keys(a.boards), ...Object.keys(b.boards)])) {
    const seen = new Set<string>();
    const all = [...(a.boards[k] ?? []), ...(b.boards[k] ?? [])]
      .filter((e) => { const id = `${e.score}|${e.at}|${e.fam}|${e.stage}|${e.time ?? ''}|${e.nick ?? ''}`; if (seen.has(id)) return false; seen.add(id); return true; })
      .sort((x, y) => y.score - x.score);
    // 상위 10개 + (게임의 submit 과 같은 규칙) 최고 랭크 · 최단 시간 기록은 10등 밖이어도 남김
    const keep = all.slice(0, 10);
    const bestRank = all.reduce<Entry | null>((m, e) => (rankValue(e.rank) > rankValue(m?.rank) ? e : m), null);
    const bestTime = all.reduce<Entry | null>((m, e) => (e.time != null && (m?.time == null || e.time < m.time) ? e : m), null);
    for (const e of [bestRank, bestTime]) if (e && !keep.includes(e) && !keep.some((x) => (e === bestRank ? rankValue(x.rank) >= rankValue(e.rank) : x.time != null && x.time <= e.time!))) keep.push(e);
    out.boards[k] = keep;
  }
  for (const k of new Set([...Object.keys(a.daily), ...Object.keys(b.daily)])) {
    const x = a.daily[k];
    const y = b.daily[k];
    out.daily[k] = { cleared: !!(x?.cleared || y?.cleared), tries: Math.max(x?.tries ?? 0, y?.tries ?? 0) };
  }
  const ca = a.col ?? { clears: {}, flags: {}, seen: {} };
  const cb = b.col ?? { clears: {}, flags: {}, seen: {} };
  const col: NonNullable<SaveStore['col']> = { ...(cb as object), ...(ca as object), clears: {}, flags: {}, seen: {}, stages: {}, counts: {} } as NonNullable<SaveStore['col']>;
  for (const k of new Set([...Object.keys(ca.clears), ...Object.keys(cb.clears)])) {
    const x = ca.clears[k];
    const y = cb.clears[k];
    col.clears[k] = { at: minDate(x?.at, y?.at) ?? '', score: Math.max(x?.score ?? 0, y?.score ?? 0), rank: better(x?.rank, y?.rank) };
  }
  for (const k of new Set([...Object.keys(ca.flags), ...Object.keys(cb.flags)])) col.flags[k] = !!(ca.flags[k] || cb.flags[k]);
  for (const k of new Set([...Object.keys(ca.seen), ...Object.keys(cb.seen)])) col.seen[k] = !!(ca.seen[k] || cb.seen[k]);
  const sa = ca.stages ?? {};
  const sb = cb.stages ?? {};
  for (const k of new Set([...Object.keys(sa), ...Object.keys(sb)])) {
    const x = sa[k];
    const y = sb[k];
    col.stages![k] = {
      rank: better(x?.rank, y?.rank),
      hits: Math.min(x?.hits ?? 99, y?.hits ?? 99), bombs: Math.min(x?.bombs ?? 99, y?.bombs ?? 99),
      allParts: !!(x?.allParts || y?.allParts), at: minDate(x?.at, y?.at), score: Math.max(x?.score ?? 0, y?.score ?? 0),
    };
  }
  for (const k of new Set([...Object.keys(ca.counts ?? {}), ...Object.keys(cb.counts ?? {})])) col.counts![k] = Math.max(ca.counts?.[k] ?? 0, cb.counts?.[k] ?? 0);
  out.col = col;
  return out;
}
export function mergeRecords(a: RunRecords | null, b: RunRecords | null): RunRecords | null {
  if (!a) return b;
  if (!b) return a;
  const out = {} as RunRecords;
  for (const d of ['easy', 'normal', 'hard'] as const) {
    const x = a[d] ?? { score: 0, reach: 1, clear: false };
    const y = b[d] ?? { score: 0, reach: 1, clear: false };
    out[d] = { score: Math.max(x.score, y.score), reach: Math.max(x.reach, y.reach), clear: x.clear || y.clear };
  }
  return out;
}
/** 병합 결과가 기기 기록을 하나도 잃지 않았는지 (서버 동기화가 기기에 쓰기 전 마지막 안전장치)
 *  점수판 최고 점수 · 최고 랭크 · 최단 시간 / 사진·클리어·배지 깃발·본 사진 / 스테이지 기록 / 도달 기록 / 스토리 칸·완주 */
export function coversLocal(m: SaveBundle, l: SaveBundle): string {
  const lr = l.rec2, mr = m.rec2;
  if (lr) {
    if (!mr) return 'rec2';
    for (const [k, list] of Object.entries(lr.boards ?? {})) {
      const ml = mr.boards?.[k] ?? [];
      const best = (xs: Entry[]) => ({ s: Math.max(0, ...xs.map((e) => e.score)), r: Math.max(0, ...xs.map((e) => rankValue(e.rank))), t: Math.min(1e9, ...xs.filter((e) => e.time != null).map((e) => e.time!)) });
      const bl = best(list), bm = best(ml);
      if (bm.s < bl.s || bm.r < bl.r || bm.t > bl.t) return `board ${k}`;
    }
    for (const g of ['clears', 'flags', 'seen', 'stages', 'counts'] as const) {
      for (const [k, v] of Object.entries((lr.col?.[g] ?? {}) as Record<string, unknown>)) {
        const mv = (mr.col?.[g] as Record<string, unknown> | undefined)?.[k];
        if (mv == null || (v === true && mv !== true) || (typeof v === 'number' && typeof mv === 'number' && mv < v)) return `${g} ${k}`;
      }
    }
    for (const k of Object.keys(lr.daily ?? {})) if (!mr.daily?.[k] || (lr.daily[k].cleared && !mr.daily[k].cleared)) return `daily ${k}`;
  }
  if (l.records) {
    if (!m.records) return 'records';
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const x = l.records[d], y = m.records[d];
      if (x && (!y || y.score < x.score || y.reach < x.reach || (x.clear && !y.clear))) return `records ${d}`;
    }
  }
  if (l.story) {
    if (!m.story) return 'story';
    for (const m2 of ['arcade', 'cont'] as const) for (const [k, f] of Object.entries(l.story[m2] ?? {})) if (!m.story[m2]?.[k] || m.story[m2][k].score < f.score) return `story ${m2} ${k}`;
  }
  return '';
}
export function mergeBundle(a: SaveBundle | null, b: SaveBundle | null): SaveBundle {
  return { schema: 3, rec2: mergeStore(a?.rec2 ?? null, b?.rec2 ?? null), records: mergeRecords(a?.records ?? null, b?.records ?? null), story: mergeStory(a?.story, b?.story) };
}

// ───────── 저장 구조 버전 · 백업 ─────────
const SCHEMA_KEY = `${NS}.schema`;
/** 버전이 바뀌기 전 기록 전체를 한 번 복사해 둠 (되돌릴 수 있게) · 지금 구조는 그대로 읽히므로 변환은 필요 없음 */
export function migrateLocal(): void {
  try {
    const v = +(localStorage.getItem(SCHEMA_KEY) ?? '2');
    if (v >= 3) return;
    const snap: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith(`${NS}.`) && !k.includes('.backup.')) snap[k] = localStorage.getItem(k)!;
    }
    localStorage.setItem(`${NS}.backup.v2`, JSON.stringify({ at: new Date().toISOString(), snap }));
    localStorage.setItem(SCHEMA_KEY, '3');
  } catch {
    /* 저장 공간 부족 → 백업 없이 계속 (기존 기록은 건드리지 않음) */
  }
}
/** 처음 로그인하기 직전: 그때의 기기 기록을 따로 보관 */
export function backupBeforeLogin(): void {
  try {
    const k = `${NS}.backup.prelogin`;
    if (localStorage.getItem(k)) return;
    const snap: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (key.startsWith(`${NS}.`) && !key.includes('.backup.') && !key.includes('.online')) snap[key] = localStorage.getItem(key)!; // 로그인 토큰은 백업에 넣지 않음
    }
    localStorage.setItem(k, JSON.stringify({ at: new Date().toISOString(), snap }));
  } catch {
    /* 무시 */
  }
}
