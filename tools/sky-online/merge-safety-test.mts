/* 기존 플레이어 기록 보호: 서버 병합(mergeBundle)이 기기 기록을 잃지 않는지 · 안전장치(coversLocal)가 손실을 잡는지
 * 사용: node --experimental-strip-types tools/sky-online/merge-safety-test.mts */
import { mergeBundle, coversLocal, type SaveBundle } from '../../src/sky/sync.ts';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
const E = (score: number, rank?: string, time?: number, at = '2026-11-20') => ({ score, rank, time, fam: 'mom', stage: 1, at, nick: '옛친구' });
// 기존 정식 게임에서 쌓인 기록 (게임 submit 규칙: 상위 10 + 10등 밖이어도 최고 랭크 S · 최단 시간 120초 기록 보존)
const board = [...Array.from({ length: 9 }, (_, i) => E(100000 - i * 1000, 'C', 200 + i)), E(1000, 'S', 120)];
const local: SaveBundle = { schema: 3,
  rec2: { v: 2, boards: { 'stage:1:normal': board, 'hunt:2:hard': [E(77000, 'A', 150)] }, daily: { '2026-11-20': { cleared: true, tries: 3 } },
    col: { clears: { 'mom:normal': { at: '2026-11-18', score: 900000, rank: 'A' } }, flags: { nomiss: true, rankS: true }, seen: { 'mom:normal': true }, stages: { 'mom:normal:1': { rank: 'S', hits: 0, bombs: 0, allParts: true, at: '2026-11-18', score: 99000 } }, counts: { allparts: 4 } },
    futureField: { postcards: ['s1', 's2'] } } as never,
  records: { easy: { score: 0, reach: 1, clear: false }, normal: { score: 900000, reach: 6, clear: true }, hard: { score: 200000, reach: 3, clear: false } },
  story: { v: 1, last: 'dad:hard', slots: { 'dad:hard': { v: 1, fam: 'dad', diff: 'hard', stage: 4, score: 410000, hp: 3, bombs: 2, power: 3, arcade: true, at: '2026-11-21T10:00:00Z' } } as never, arcade: { 'mom:normal': { score: 900000, at: '2026-11-18' } }, cont: {} } };
const snap = JSON.stringify(local);
// ① 첫 온라인 동기화 (서버 빈 저장) → 기기 기록 그대로
const m1 = mergeBundle(local, null);
ok('첫 동기화: 서버가 비어 있으면 기기 기록과 완전히 같음', JSON.stringify(m1.rec2) === JSON.stringify(local.rec2) && JSON.stringify(m1.records) === JSON.stringify(local.records) && JSON.stringify(m1.story) === JSON.stringify(local.story));
ok('입력 기록을 바꾸지 않음', JSON.stringify(local) === snap);
// ② 두 번째부터 (서버 = 지난번 올린 같은 기록) → 같은 내용
const m2 = mergeBundle(local, JSON.parse(snap));
ok('같은 기록끼리 병합: 점수판 · 최고 랭크 S · 최단 120초 · 모르는 필드 보존', coversLocal(m2, local) === '' && m2.rec2!.boards['stage:1:normal'].some((e) => e.rank === 'S' && e.time === 120) && JSON.stringify((m2.rec2 as never as { futureField: unknown }).futureField) === JSON.stringify({ postcards: ['s1', 's2'] }), coversLocal(m2, local));
// ③ 다른 기기 기록과 병합: 높은 점수 10개가 더 들어와도 S · 120초 기록 유지 · 사진·배지 합집합
const other: SaveBundle = { schema: 3, rec2: { v: 2, boards: { 'stage:1:normal': Array.from({ length: 10 }, (_, i) => E(200000 - i, 'B', 300, '2026-11-25')) }, daily: {}, col: { clears: {}, flags: { bossrush: true }, seen: {}, stages: { 'dad:hard:2': { rank: 'B', hits: 1, bombs: 1, allParts: false, at: '2026-11-25', score: 50000 } }, counts: { allparts: 2 } } }, records: null, story: null };
const m3 = mergeBundle(local, other);
const b3 = m3.rec2!.boards['stage:1:normal'];
ok('다른 기기와 병합: 최고 점수(다른 기기) · 최고 랭크 S · 최단 120초 모두 남음', b3[0].score === 200000 && b3.some((e) => e.rank === 'S') && b3.some((e) => e.time === 120), `${b3.length}개`);
ok('다른 기기와 병합: 사진·배지·클리어·스테이지·누적 합집합 · coversLocal 통과', coversLocal(m3, local) === '' && !!m3.rec2!.col!.flags.bossrush && !!m3.rec2!.col!.stages!['dad:hard:2'] && m3.rec2!.col!.counts!.allparts === 4, coversLocal(m3, local));
ok('스토리 이어하기 칸 · ARCADE 완주 · 도달 기록 유지', m3.story!.slots['dad:hard']?.stage === 4 && m3.story!.arcade['mom:normal']?.score === 900000 && m3.records!.normal.reach === 6);
// ④ 안전장치: 기록이 빠진 병합 결과를 잡아냄
const broken = JSON.parse(JSON.stringify(m3)) as SaveBundle;
delete broken.rec2!.col!.stages!['mom:normal:1'];
ok('안전장치: 사진(스테이지 기록) 하나가 빠지면 감지', coversLocal(broken, local) !== '', coversLocal(broken, local));
const broken2 = JSON.parse(JSON.stringify(m3)) as SaveBundle; broken2.rec2!.boards['stage:1:normal'] = broken2.rec2!.boards['stage:1:normal'].filter((e) => e.rank !== 'S');
ok('안전장치: 최고 랭크 기록이 빠지면 감지', coversLocal(broken2, local) !== '', coversLocal(broken2, local));
const broken3 = JSON.parse(JSON.stringify(m3)) as SaveBundle; broken3.records!.hard.score = 0;
ok('안전장치: 최고 점수가 줄면 감지', coversLocal(broken3, local) !== '', coversLocal(broken3, local));
console.log(`${pass}/${pass + fail} PASS`); if (fail) process.exit(1);
