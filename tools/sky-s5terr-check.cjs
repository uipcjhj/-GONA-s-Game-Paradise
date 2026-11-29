/* STAGE 5 리마스터 파괴 지형 검수 (미리보기 ?s5=2): ① 종류별 상태 단계 한 줄 캡처(실제 180×320 화면) ② 실제 진행 중 등장·피격·상태 변화·파괴·점수 보석·포탑·화석 순서 · FPS · 영상
 * 사용: NODE_PATH=$(npm root -g) node tools/sky-s5terr-check.cjs <url(끝 /)> <outdir> [w] [h] [video=1]
 */
const { chromium } = require('playwright'); const fs = require('fs');
const [url, out, w = '393', h = '636', VIDEO = '1'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const SEED = { 'gona.skyadv.opened': '1', 'gona.skyadv.guide': '1', 'gona.skyadv.profiles': JSON.stringify({ v: 1, active: 'p1', list: [{ id: 'p1', nick: 'QA', created: '2026-11-20' }] }) };
  const res = []; const ok = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
  const errs = [];
  // ① 상태 단계 쇼케이스 (적·탄 없이 멈춘 화면)
  {
    const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  if (process.env.NOONLINE) await ctx.route(/supabase\.co/, (r) => r.abort()); // 실사이트 화면 검사: 서버 계정 안 만듦
    await ctx.addInitScript((seed) => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); }, SEED);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(url + (process.env.SKYQ ?? '?s5=2&skytest')); await p.waitForSelector('.ttl-start', { timeout: 60000 });
    await p.evaluate(() => window.__skyFlow.start(5, 'normal', 'mom'));
    await p.waitForFunction(() => window.__sky && window.__sky.b5 && Object.keys(window.__sky.t2img).length >= 11, null, { timeout: 60000 });
    await p.waitForTimeout(4500);
    for (const k of ['rockm', 'wall', 'crystal', 'base', 'fossil']) {
      await p.evaluate((k) => { const s = window.__sky; s.terr.length = 0; s.en.forEach((e) => { if (e.kind !== 'boss') e.dead = true; }); s.eb.length = 0; s.cheat('god'); s.paused = false; s.b5.tB = s.t; s.b5.sB = s.b5.scroll - 400; s.cheat('t2:' + k); s.__freeze = s.terr.map((t) => ({ y: t.y, st: t.st, dead: t.dead, hp: t.hp })); }, k);
      await p.evaluate(() => { const s = window.__sky; s.__freezeT = setInterval(() => { s.terr.forEach((t, i) => { const f = s.__freeze[i]; if (f) { t.y = f.y; t.st = f.st; t.dead = f.dead; t.hp = f.hp; t.flash = 0; t.hitT = 0; } }); s.px = 4; s.py = 300; s.t2fx.length = 0; s.t2chips.length = 0; s.eb.length = 0; s.en.forEach((e) => { if (e.kind !== 'boss') e.dead = true; }); }, 16); });
      await p.waitForTimeout(700);
      await p.screenshot({ path: `${out}/states-${k}-${w}x${h}.png` });
      await p.evaluate(() => clearInterval(window.__sky.__freezeT));
    }
    await ctx.close();
  }
  // ② 실제 진행
  const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...(VIDEO === '1' ? { recordVideo: { dir: out, size: { width: +w, height: +h } } } : {}) });
  if (process.env.NOONLINE) await ctx.route(/supabase\.co/, (r) => r.abort()); // 실사이트 화면 검사: 서버 계정 안 만듦
  await ctx.addInitScript((seed) => { if (!sessionStorage.getItem('s')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem('s', '1'); } }, SEED);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url + (process.env.SKYQ ?? '?s5=2&skytest')); await p.waitForSelector('.ttl-start', { timeout: 60000 });
  await p.evaluate(() => window.__skyFlow.start(5, 'normal', 'mom'));
  await p.waitForFunction(() => window.__sky && window.__sky.debug, null, { timeout: 30000 });
  await p.evaluate(() => { const s = window.__sky; s.cheat('god'); s.cheat('auto'); s.cheat('power'); });
  const seen = {}, dead = {}, states = {}; let gems = 0, maxGems = 0, turretShots = 0, turretDrop = 0, fosOrder = [], fps = [], shot = {};
  const t1 = Date.now();
  while (Date.now() - t1 < 170000) {
    if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
    const d = await p.evaluate(() => { const s = window.__sky; const dd = s.debug(); return { fps: dd.fps, boss: dd.boss, lead: s.b5 ? s.b5.lead : 0, terr: s.terr.filter((t) => t.k).map((t) => ({ id: t.id, k: t.k, st: t.st, dead: t.dead, part: t.part, grp: t.grp, off: t.tur ? t.tur.off : null, y: t.y })), gems: s.gems.length, score: dd.score }; }).catch(() => null);
    if (!d) break;
    fps.push(d.fps); maxGems = Math.max(maxGems, d.gems);
    for (const t of d.terr) {
      seen[t.k] = (seen[t.k] || new Set()).add(t.id);
      (states[t.k] = states[t.k] || new Set()).add(t.dead ? 3 : t.st);
      if (t.dead && !(dead[t.k] || new Set()).has(t.id)) { (dead[t.k] = dead[t.k] || new Set()).add(t.id); if (t.part != null) fosOrder.push(`${t.grp}:${t.part}`); }
      if (t.off) turretDrop++;
      if (!shot[t.k] && t.y > 70 && t.y < 230 && !t.dead) { shot[t.k] = 1; await p.screenshot({ path: `${out}/play-${t.k}-${w}x${h}.png` }); }
    }
    if (d.boss > 0) break;
    await p.waitForTimeout(300);
  }
  const kinds = ['rockm', 'wall', 'crystal', 'base', 'fos-tail', 'fos-ribs', 'fos-skull'];
  ok('실제 진행: 새 지형 7종 모두 등장', kinds.every((k) => seen[k]), kinds.map((k) => `${k} ${seen[k] ? seen[k].size : 0}`).join(' · '));
  ok('실제 진행: 각 종류 부서짐', ['rockm', 'wall', 'crystal', 'base'].every((k) => dead[k] && dead[k].size > 0), ['rockm', 'wall', 'crystal', 'base'].map((k) => `${k} ${dead[k] ? dead[k].size : 0}`).join(' · '));
  ok('상태 단계 변화(정상→손상→심한 균열→파괴) 관찰', ['rockm', 'wall', 'crystal'].every((k) => states[k] && states[k].size >= 3), ['rockm', 'wall', 'crystal'].map((k) => `${k} [${[...(states[k] || [])].sort()}]`).join(' · '));
  const byGrp = {}; fosOrder.forEach((x) => { const [g, pt] = x.split(':'); (byGrp[g] = byGrp[g] || []).push(+pt); });
  ok('대형 화석: 꼬리 → 갈비뼈 → 두개골 순서로만 부서짐', Object.values(byGrp).length > 0 && Object.values(byGrp).every((a) => a.every((v, i) => v === i)), JSON.stringify(byGrp));
  ok('수정 → 점수 보석 등장', maxGems > 0, `최대 ${maxGems}개`);
  ok('포탑 받침 파괴 → 포탑 추락', turretDrop > 0);
  const f = fps.filter((x) => x > 0);
  ok('FPS (에뮬레이터)', Math.min(...f) >= 50, `최저 ${Math.min(...f)} · 평균 ${Math.round(f.reduce((a, c) => a + c, 0) / f.length)}`);
  ok('콘솔 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  console.log(res.join('\n') + `\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  const v = p.video(); await ctx.close(); if (v) fs.renameSync(await v.path(), `${out}/stage5-terrain-${w}x${h}.webm`);
  await b.close();
})();
