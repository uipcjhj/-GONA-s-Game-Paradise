/* STAGE 5 리마스터 3단계: 철벽 똥기사 실제 전투 공정성 측정 (자동 조종 봇 = 0.1초 판단 · 손가락 속도 제한)
 * 보스 등장부터 격파까지: 공격별 횟수 · 공격별 피격 · 페이즈 시각 · 부위 파괴 · 걸린 시간 · FPS
 * 사용: NODE_PATH=$(npm root -g) node tools/sky-s5boss-fight.cjs <url(끝 /)> [w] [h] [diff=normal] [fam=mom] [runs=1]
 */
const { chromium } = require('playwright');
const [url, w = '393', h = '636', diff = 'normal', fam = 'mom', runs = '1'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const SEED = { 'gona.skyadv.opened': '1', 'gona.skyadv.guide': '1', 'gona.skyadv.profiles': JSON.stringify({ v: 1, active: 'p1', list: [{ id: 'p1', nick: 'QA', created: '2026-11-20' }] }) };
  const all = [];
  for (let r = 0; r < +runs; r++) {
    const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await ctx.addInitScript((seed) => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); }, SEED);
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url + '?s5=2&skytest'); await p.waitForSelector('.ttl-start', { timeout: 60000 });
    await p.evaluate(([d, f]) => window.__skyFlow.start(5, d, f), [diff, fam]);
    await p.waitForFunction(() => window.__sky && window.__sky.kn && window.__sky.kn.img, null, { timeout: 60000 });
    await p.evaluate(() => { const s = window.__sky; s.cheat('god'); s.cheat('auto'); s.cheat('power'); s.cheat('boss'); });
    const atk = {}, ph = {}, fps = []; let last = '', t0 = 0, end = 0, done = false;
    const T = Date.now();
    while (Date.now() - T < 260000) {
      if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
      const d = await p.evaluate(() => { const s = window.__sky; const bs = s.bs; const e = s.boss; return { t: s.t, fps: s.debug().fps, boss: !!e, kn: bs && bs.kn, mode: bs && bs.mode, atk: bs && bs.atk, phase: bs && bs.phase, hp: e ? e.hp / e.max : 0, over: s.over, log: s.hitLog, parts: s.partsBroken }; }).catch(() => null);
      if (!d) break;
      if (d.boss && !t0) t0 = d.t;
      if (d.boss) fps.push(d.fps);
      if (d.boss && (d.mode === 'tele') && d.atk && d.atk + d.phase !== last) { last = d.atk + d.phase; const k = `${d.atk}@P${d.phase}`; atk[k] = (atk[k] || 0) + 1; }
      if (d.boss && d.mode === 'idle') last = '';
      if (d.boss && !ph[d.phase]) ph[d.phase] = +(d.t - t0).toFixed(1);
      if (t0 && (!d.boss || d.over)) { end = d.t; done = true; all.push({ run: r, secs: +(end - t0).toFixed(1), phases: ph, attacks: atk, hits: d.log, parts: d.parts, fpsMin: Math.min(...fps.filter((x) => x > 0)), errs }); break; }
      await p.waitForTimeout(120);
    }
    if (!done) all.push({ run: r, timeout: true, phases: ph, attacks: atk, errs });
    await ctx.close();
  }
  console.log(JSON.stringify(all, null, 1));
  await b.close();
})();
