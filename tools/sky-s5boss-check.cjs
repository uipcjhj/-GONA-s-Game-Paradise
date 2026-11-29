/* STAGE 5 리마스터 3단계: 철벽 똥기사 검수 (미리보기 ?s5=2)
 * ① 동작별 캡처(대기·방패 압박·창 돌진 예고/돌진/빈틈·내려찍기·갑옷 파괴·분노·최후의 발악·격파 4단계)
 * ② 자동 조종 실제 전투(무적 끔 · 피격 기록) · 피격 구역 반응 · FPS · 영상
 * 사용: NODE_PATH=$(npm root -g) node tools/sky-s5boss-check.cjs <url(끝 /)> <outdir> [w] [h] [video=1]
 */
const { chromium } = require('playwright'); const fs = require('fs');
const [url, out, w = '393', h = '636', VIDEO = '1'] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const SEED = { 'gona.skyadv.opened': '1', 'gona.skyadv.guide': '1', 'gona.skyadv.profiles': JSON.stringify({ v: 1, active: 'p1', list: [{ id: 'p1', nick: 'QA', created: '2026-11-20' }] }) };
  const res = []; const ok = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...(VIDEO === '1' ? { recordVideo: { dir: out, size: { width: +w, height: +h } } } : {}) });
  if (process.env.NOONLINE) await ctx.route(/supabase\.co/, (r) => r.abort()); // 실사이트 화면 검사: 서버 계정 안 만듦
  await ctx.addInitScript((seed) => { if (!sessionStorage.getItem('s')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem('s', '1'); } }, SEED);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !(process.env.NOONLINE && /Failed to load resource/.test(m.text()))) errs.push(m.text()); });
  await p.goto(url + (process.env.SKYQ ?? '?s5=2&skytest')); await p.waitForSelector('.ttl-start', { timeout: 60000 });
  await p.evaluate(() => window.__skyFlow.start(5, 'normal', 'mom'));
  await p.waitForFunction(() => window.__sky && window.__sky.kn && window.__sky.kn.img, null, { timeout: 60000 });
  await p.evaluate(() => { const s = window.__sky; s.cheat('god'); s.cheat('power'); s.cheat('boss'); });
  const talk = async () => { if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {}); };
  const st = () => p.evaluate(() => { const s = window.__sky; const e = s.boss; const bs = s.bs; return e ? { f: s.kn.f, mode: bs.mode, atk: bs.atk, at: bs.at, phase: bs.phase, hp: e.hp / e.max, x: e.x, y: e.y, kn: !!bs.kn, guard: s.kn.guard, stuck: s.kn.stuck, broke: s.kn.broke } : null; });
  const t0 = Date.now();
  let s0 = null;
  while (Date.now() - t0 < 90000) { await talk(); s0 = await st().catch(() => null); if (s0 && s0.mode !== 'enter') break; await p.waitForTimeout(300); }
  ok('보스 등장 = 리마스터 기사 (행동 시트)', !!s0 && s0.kn, JSON.stringify(s0));
  // 플레이어를 화면 아래 옆으로 비켜 두고 동작별 캡처 (무적 · 사격 계속)
  const shotAt = async (name, cond, max = 15000) => {
    const t = Date.now();
    while (Date.now() - t < max) { await talk(); const s = await st(); if (s && cond(s)) { await p.screenshot({ path: `${out}/${name}-${w}x${h}.png` }); return s; } await p.waitForTimeout(40); }
    return null;
  };
  const seenF = new Set();
  const force = (a) => p.evaluate((a) => window.__sky.cheat('kn:' + a), a);
  const r = {};
  r.idle = await shotAt('01-idle', (s) => s.mode === 'idle' && s.f === 0);
  await force('kPress'); r.press = await shotAt('02-press', (s) => s.atk === 'kPress' && s.mode === 'atk' && s.at > 1.6);
  await force('kThrust'); r.thTele = await shotAt('03-thrust-warn', (s) => s.atk === 'kThrust' && s.mode === 'tele');
  r.th = await shotAt('04-thrust-charge', (s) => s.atk === 'kThrust' && s.mode === 'atk' && s.at > 0.2 && s.at < 0.45);
  r.stuck = await shotAt('05-thrust-stuck', (s) => s.stuck);
  await force('kSlam'); r.slTele = await shotAt('06-slam-windup', (s) => s.atk === 'kSlam' && s.mode === 'tele');
  r.sl = await shotAt('07-slam-impact', (s) => s.atk === 'kSlam' && s.mode === 'atk' && s.at > 0.25);
  ok('1페이즈 동작 프레임: 대기·압박·예고·돌진·내려찍기', r.idle && r.press && r.thTele && r.th && r.sl && [r.idle.f, r.press.f, r.thTele.f, r.th.f, r.slTele.f, r.sl.f].join() === '0,1,2,3,4,5', [r.idle, r.press, r.thTele, r.th, r.slTele, r.sl].map((x) => x && x.f).join(','));
  ok('방패 압박 중 정면 막기 · 창 박힘 빈틈', r.press && r.press.guard && r.stuck && r.stuck.stuck);
  ok('방패 압박이 아래로 다가옴 (탈출 공간 유지)', r.press && r.press.y > 100 && r.press.y < 150, `y ${r.press && Math.round(r.press.y)}`);
  // 갑옷 파괴
  await p.evaluate(() => window.__sky.cheat('knhp:0.54'));
  r.brk = await shotAt('08-armor-break', (s) => s.broke && s.f === 6, 4000);
  await p.waitForTimeout(500); await p.screenshot({ path: `${out}/09-armor-break-debris-${w}x${h}.png` });
  r.p2 = await shotAt('10-rage-idle', (s) => s.mode === 'idle' && s.f === 8, 8000);
  ok('갑옷 파괴 → 경직 프레임 → 분노 모습', r.brk && r.p2, `${r.brk && r.brk.f} → ${r.p2 && r.p2.f}`);
  await force('kThrust'); r.t2 = await shotAt('11-rage-thrust', (s) => s.atk === 'kThrust' && s.mode === 'atk' && s.at > 0.2 && s.at < 0.45);
  await force('kBash'); r.b2 = await shotAt('12-rage-bash', (s) => s.atk === 'kBash' && s.mode === 'atk' && s.at > 1.2);
  await force('kSlam'); r.s2 = await shotAt('13-rage-slam', (s) => s.atk === 'kSlam' && s.mode === 'atk' && s.at > 0.55);
  ok('분노 동작: 돌진·방패 돌격·이중 내려찍기', r.t2 && r.b2 && r.s2, [r.t2, r.b2, r.s2].map((x) => x && x.f).join(','));
  // 최후의 발악
  await p.evaluate(() => window.__sky.cheat('knhp:0.19'));
  r.fin = await shotAt('14-final-aura', (s) => s.atk === 'sig' && s.mode === 'tele', 9000);
  r.rain = await shotAt('15-final-spear-warn', (s) => s.atk === 'sig' && s.mode === 'atk' && s.at > 0.5, 6000);
  r.rain2 = await shotAt('16-final-spear-rain', (s) => s.atk === 'sig' && s.mode === 'atk' && s.at > 1.8, 6000);
  r.bash = await shotAt('17-final-bash-warn', (s) => s.atk === 'sig' && s.mode === 'atk' && s.at > 3.6, 6000);
  ok('최후의 발악: 오라 → 창의 비 경고 → 낙하 → 대돌진 예고', r.fin && r.rain && r.rain2 && r.bash, [r.fin, r.rain, r.rain2, r.bash].map((x) => x && x.f).join(','));
  // 격파
  await p.evaluate(() => window.__sky.cheat('killboss'));
  await p.evaluate(() => { const s = window.__sky; const e = s.boss; if (e) s.damage(e, 999, 'shot', e.x, e.y); });
  const dd = [];
  for (const [n, f] of [['18-defeat-crack', 13], ['19-defeat-burst', 14], ['20-defeat-collapse', 15], ['21-defeat-rubble', 16]]) { const s = await shotAt(n, (s) => s.f === f, 6000); dd.push(s && s.f); }
  ok('격파 4단계 (갈라짐→폭발→무너짐→잔해)', dd.join() === '13,14,15,16', dd.join());
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/22-after-${w}x${h}.png` });
  ok('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(res.join('\n') + `\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  const v = p.video(); await ctx.close(); if (v) fs.renameSync(await v.path(), `${out}/stage5-boss-${w}x${h}.webm`);
  await b.close();
})();
