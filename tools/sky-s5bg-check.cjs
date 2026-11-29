/* STAGE 5 응가 성채 배경 리마스터 검수 (미리보기 ?s5=2): 실제 STAGE 5 를 실시간으로 진행하며
 *  단계별 캡처(A 협곡 접근 · B 땅 진입 · B 성채 외곽 · C 성문 통과 · C 내부 홀+보스) · FPS · 이미지 로드 · 콘솔 오류 · 영상(→GIF)
 * 사용: NODE_PATH=$(npm root -g) node tools/sky-s5bg-check.cjs <url(끝 /)> <outdir> [w] [h] [video=1] [query=s5=2]
 */
const { chromium } = require('playwright'); const fs = require('fs');
const [url, out, w = '393', h = '636', VIDEO = '1', Q = 's5=2'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...(VIDEO === '1' ? { recordVideo: { dir: out, size: { width: +w, height: +h } } } : {}) });
  if (process.env.NOONLINE) await ctx.route(/supabase\.co/, (r) => r.abort()); // 실사이트 화면 검사: 서버 계정 안 만듦
  const SEED = { 'gona.skyadv.opened': '1', 'gona.skyadv.guide': '1', 'gona.skyadv.profiles': JSON.stringify({ v: 1, active: 'p1', list: [{ id: 'p1', nick: 'QA', created: '2026-11-20' }] }) };
  await ctx.addInitScript((seed) => { if (!sessionStorage.getItem('s')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem('s', '1'); } }, SEED);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const res = []; const ok = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
  const t0v = Date.now();
  await p.goto(url + `?${Q}&skytest`); await p.waitForSelector('.ttl-start', { timeout: 60000 });
  await p.evaluate(() => window.__skyFlow.start(5, 'normal', 'mom'));
  await p.waitForFunction(() => window.__sky && window.__sky.debug, null, { timeout: 30000 });
  const tPlay = (Date.now() - t0v) / 1000;
  await p.evaluate(() => { const s = window.__sky; s.cheat('god'); s.cheat('auto'); s.cheat('power'); });
  const shots = {}; const log = []; const marks = [];
  const snap = async (k) => { if (shots[k]) return; shots[k] = 1; await p.screenshot({ path: `${out}/${k}-${w}x${h}.png` }); marks.push([k, (Date.now() - t0v) / 1000]); };
  const t1 = Date.now();
  while (Date.now() - t1 < 420000) {
    if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
    const d = await p.evaluate(() => { const s = window.__sky; const d = s.debug(); const q = s.b5; return { t: d.t, fps: d.fps, b5: q ? { p: q.p, lead: q.lead, gy: q.gy, ok: Object.keys(q.img).length } : null, boss: d.boss, terr: d.terr }; }).catch(() => null);
    if (!d || !d.b5) { await p.waitForTimeout(400); if (await p.$('.res')) break; continue; }
    log.push(d);
    const { p: pr, lead, gy } = d.b5;
    if (d.t > 6) await snap('A1-canyon');
    if (pr > 0.3) await snap('A2-closer');
    if (lead > 60 && lead < 200) await snap('B1-ground-arrives');
    if (lead >= 360 && gy < -100 && pr > 0.75) await snap('B2-outer-ward');
    if (gy > 20 && gy < 160) await snap('C1-gate');
    if (gy > 200 && gy < 300) await snap('C1b-gate-pass');
    if (gy >= 320 && d.boss <= 0) await snap('C1c-hall-empty');
    if (gy > 330 && d.boss > 0) await snap('C2-hall-boss');
    if (d.boss > 0 && gy > 330 && shots['C2-hall-boss']) { await p.evaluate(() => window.__sky.cheat('killboss')); }
    if (await p.$('.res')) break;
    await p.waitForTimeout(400);
  }
  const f = log.map((d) => d.fps).filter((x) => x > 0);
  ok('배경 원화 5장 모두 로드', log.some((d) => d.b5 && d.b5.ok === 5), `${Math.max(...log.map((d) => d.b5?.ok ?? 0))}/5`);
  ok('A 협곡 접근 → 요새가 점점 다가옴 (진행도 0 → 1)', log[0].b5.p < 0.1 && Math.max(...log.map((d) => d.b5.p)) > 0.9);
  ok('B 성채 땅이 위에서 밀려옴 → 화면 전체', log.some((d) => d.b5.lead > 60 && d.b5.lead < 300) && log.some((d) => d.b5.lead >= 320));
  ok('땅 위에서만 응가 바위 (협곡 구간 바위 0)', !log.some((d) => d.b5.lead < 200 && d.terr > 0), `땅 진입 전 최대 바위 ${Math.max(0, ...log.filter((d) => d.b5.lead < 200).map((d) => d.terr))}`);
  ok('C 보스 경고 → 성문 통과 → 내부 홀', log.some((d) => d.b5.gy > 0 && d.b5.gy < 320) && log.some((d) => d.b5.gy > 330));
  ok('보스 진입 순서: 성문 등장 → 통과 → 내부 홀 → 보스 (성문이 화면에 있는 동안 보스 없음)', log.some((d) => d.b5.gy > 0 && d.b5.gy < 320) && log.filter((d) => d.b5.gy > -200 && d.b5.gy < 320).every((d) => d.boss <= 0) && log.some((d) => d.boss > 0 && d.b5.gy >= 320), `성문 구간 ${log.filter((d) => d.b5.gy > -200 && d.b5.gy < 320).length}회 측정`);
  ok('단계 캡처', Object.keys(shots).length >= 7, Object.keys(shots).join(','));
  ok('FPS (에뮬레이터)', Math.min(...f) >= 50, `최저 ${Math.min(...f)} · 평균 ${Math.round(f.reduce((a, c) => a + c, 0) / f.length)}`);
  ok('콘솔 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  fs.writeFileSync(`${out}/marks-${w}x${h}.json`, JSON.stringify({ tPlay, marks }));
  console.log(res.join('\n') + `\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  const v = p.video(); await ctx.close(); if (v) fs.renameSync(await v.path(), `${out}/stage5-bg-${w}x${h}.webm`);
  await b.close();
})();
