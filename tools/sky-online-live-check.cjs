/* 실서버 브라우저 검수 — 실제 게임 화면으로 Supabase 실서버에 로그인 · 동기화 · 플레이 · 점수 제출 · 랭킹 조회
 *  페이지 주소는 실제 배포 주소(https://uipcjhj.github.io/GoNa/sky-adventure/)로 두고 파일만 로컬 빌드(dist-adventure)에서 줌
 *  → 서버 CORS(허용 출처 = github.io) 그대로 검사 · online-config.js 만 공개 URL·publishable 키로 바꿔 줌 (서버 요청은 가로채지 않음)
 * 사용: SKY_URL=… SKY_KEY=<공개 키> QA_A=… QA_B=… QA_PW=… NODE_PATH=$(npm root -g) node tools/sky-online-live-check.cjs <outdir>
 *  A: 게스트 기록(스토리 체크포인트·사진) → 로그인(병합 업로드) → MEMORY HUNT STAGE 1 실제 플레이(자동 조종, 실시간) → 제출·순위
 *  B: 다른 기기(390×844) 로그인 → 온라인 랭킹에서 A 기록 조회 · A: 로그아웃(기기 기록 유지) → 새 기기 로그인(클라우드 복원) · 게스트 랭킹 조회
 */
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const [out = 'shots-online-live'] = process.argv.slice(2);
const { SKY_URL, SKY_KEY, QA_A, QA_B, QA_PW } = process.env;
const SITE = 'https://uipcjhj.github.io/GoNa/sky-adventure/';
const DIST = path.resolve(__dirname, '../dist-adventure');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY } });
  const res = [];
  const chk = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); console.log(res[res.length - 1]); };
  const errs = [];
  const mk = async (opts, tag) => {
    const ctx = await b.newContext({ ...opts, serviceWorkers: 'block' });
    await ctx.route(SITE + '**', async (route) => {
      const u = new URL(route.request().url());
      let rel = decodeURIComponent(u.pathname.slice('/GoNa/sky-adventure/'.length)) || 'index.html';
      if (rel === 'online-config.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: `window.SKY_ONLINE = { url: ${JSON.stringify(SKY_URL)}, anonKey: ${JSON.stringify(SKY_KEY)} };` });
      const f = path.join(DIST, rel);
      if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push(`${tag} console: ${m.text().slice(0, 120)}`); });
    return { ctx, p };
  };
  const firstRun = async (p, nick) => {
    await p.goto(SITE + '?skytest&firstrun');
    await p.waitForSelector('.gate', { timeout: 60000 }); await p.tap('.gate');
    await p.waitForSelector('.oc-skip, .cp-skip, .nick-box', { timeout: 30000 });
    if (!(await p.$('.nick-box'))) { await p.tap('.oc-skip, .cp-skip').catch(() => {}); }
    await p.waitForSelector('.nick-box', { timeout: 30000 });
    await p.fill('.nick-box input', nick); await p.tap('.nick-box .sky-btn-go'); await sleep(600);
  };
  const toLobby = async (p) => { await p.goto(SITE + '?skytest'); await p.waitForSelector('.ttl-start', { timeout: 60000 }); await p.tap('.ttl-start'); await p.waitForSelector('.lob-story', { timeout: 15000 }); };
  const openProf = async (p) => { await p.tap('.lob-prof'); await p.waitForSelector('.prof-box'); };
  const login = async (p, email) => {
    await p.fill('.prof-in[type=email]', email); await p.fill('.prof-in[type=password]', QA_PW);
    await p.tap('.prof-box button:has-text("로그인")');
    await p.waitForSelector('.prof-toast', { timeout: 20000 }); await sleep(500);
    return p.$eval('.prof-toast', (e) => e.innerText);
  };
  const ranking = async (p, kind, stage) => {
    await p.tap('.lob-nav button:nth-child(3)');
    await p.tap('.recs-tabs button:has-text("온라인")');
    if (kind) await p.tap(`.ol-kinds button:has-text("${kind}")`);
    if (stage) await p.tap(`.ol-kinds:nth-of-type(2) button:has-text("${stage}")`);
    await p.waitForFunction(() => document.querySelector('.ol-list li') || [...document.querySelectorAll('.ol-msg')].some((e) => !e.innerText.includes('불러오는')), null, { timeout: 20000 }); await sleep(400);
    return p.$$eval('.ol-list li', (e) => e.map((x) => x.className + ':' + x.innerText.replace(/\s+/g, ' ')));
  };

  // ── 기기 1 (A · 393×636 아이폰 인앱) : 게스트 기록 → 로그인 ──
  const d1 = await mk({ viewport: { width: 393, height: 636 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent }, 'A');
  const p = d1.p;
  await firstRun(p, 'QA고나A');
  await p.evaluate(() => {
    localStorage.setItem('gona.skyadv.story', JSON.stringify({ v: 1, last: 'mom:easy', slots: { 'mom:easy': { v: 1, fam: 'mom', diff: 'easy', stage: 3, score: 150000, hp: 5, bombs: 4, power: 2, arcade: true, at: '2026-11-26T09:00:00Z' } }, arcade: {}, cont: {} }));
    localStorage.setItem('gona.skyadv.rec2', JSON.stringify({ v: 2, boards: {}, daily: {}, col: { clears: {}, flags: {}, seen: {}, stages: { 'mom:easy:1': { rank: 'B', hits: 2, bombs: 1, allParts: false, at: '2026-11-26', score: 40000 } }, counts: {} } }));
  });
  const guestBefore = await p.evaluate(() => [localStorage.getItem('gona.skyadv.story'), localStorage.getItem('gona.skyadv.rec2')]);
  await toLobby(p); await openProf(p);
  await p.screenshot({ path: `${out}/A1-login-form-393x636.png` });
  const t1 = await login(p, QA_A);
  await p.screenshot({ path: `${out}/A2-logged-in-393x636.png` });
  chk('A 실서버 로그인 · 동기화 완료', /로그인|동기화/.test(t1) && !/실패|못|오류/.test(t1), t1);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.story')));
  const rc = await p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.rec2')).col.stages);
  chk('게스트 기록 보존 (스토리 체크포인트 · 기념사진)', st.slots['mom:easy']?.stage === 3 && !!rc['mom:easy:1'], `${Object.keys(st.slots)} · ${Object.keys(rc)}`);
  chk('로그인 전 기기 기록 백업 보관', await p.evaluate(() => !!localStorage.getItem('gona.skyadv.backup.prelogin')));
  await p.tap('.prof-box .sky-btn-go:has-text("닫기")');
  // ── A: MEMORY HUNT STAGE 1 실제 플레이 (자동 조종 · 실시간 · 체력만 유지) ──
  await p.tap('.lob-hunt'); await p.waitForSelector('.hunt-grid'); await p.tap('.hunt-card:nth-child(1)');
  await p.waitForSelector('.sel-main'); await p.tap('text=출격!');
  await p.waitForFunction(() => window.__sky && document.querySelector('.sky-canvas'), null, { timeout: 30000 });
  const tPlay = Date.now();
  await p.evaluate(() => { window.__sky.cheat('auto'); window.__sky.cheat('power'); });
  let shot = false;
  while (!(await p.$('.res')) && Date.now() - tPlay < 420000) {
    await p.evaluate(() => { const s = window.__sky; if (s && s.hp < 3) s.hp = 5; }).catch(() => {});
    if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
    if (!shot && Date.now() - tPlay > 40000) { await p.screenshot({ path: `${out}/A3-play-393x636.png` }); shot = true; }
    await sleep(700);
  }
  const playSec = Math.round((Date.now() - tPlay) / 1000);
  await p.waitForSelector('.res', { timeout: 20000 }).catch(() => {});
  await sleep(4500); // 결과 화면 자동 동기화(3초) 뒤
  let ol = '';
  for (let i = 0; i < 30 && !ol; i++) { ol = await p.$eval('.res-new.online', (e) => e.innerText).catch(() => ''); await sleep(500); }
  await p.screenshot({ path: `${out}/A4-result-393x636.png` });
  chk('실제 플레이 → 서버 검증 통과 · 결과 화면에 온라인 순위', /ONLINE · \d+위/.test(ol), `${ol || '(표시 없음)'} · 플레이 ${playSec}초`);
  // ── 기기 2 (B · 390×844) : 로그인 → 온라인 랭킹에서 A 기록 ──
  const d2 = await mk({ ...devices['iPhone 13'], serviceWorkers: 'block' }, 'B');
  await firstRun(d2.p, 'QA고나B'); await toLobby(d2.p); await openProf(d2.p);
  const t2 = await login(d2.p, QA_B);
  chk('B 실서버 로그인 (다른 기기)', /로그인|동기화/.test(t2), t2);
  await d2.p.tap('.prof-box .sky-btn-go:has-text("닫기")');
  const rowsB = await ranking(d2.p, '스테이지별', '1');
  await d2.p.screenshot({ path: `${out}/B1-ranking-390x844.png` });
  chk('B 화면 온라인 랭킹에 A·B 기록 (점수순 · B 강조)', rowsB.some((r) => r.includes('QA고나A')) && rowsB.some((r) => r.startsWith('top') && r.includes('QA고나B') && r.includes('me')), rowsB.join(' | '));
  // ── A: 랭킹(내 기록 강조) → 로그아웃(기기 기록 유지) ──
  await toLobby(p);
  const rowsA = await ranking(p, '스테이지별', '1');
  await p.screenshot({ path: `${out}/A5-ranking-393x636.png` });
  chk('A 화면: B 의 기록이 보이고 내 기록 강조', rowsA.some((r) => r.includes('QA고나B')) && rowsA.some((r) => r.includes('QA고나A') && r.includes('me')), rowsA.join(' | '));
  await toLobby(p); await openProf(p);
  await p.tap('.prof-box button:has-text("로그아웃")'); await sleep(1200);
  const afterOut = await p.evaluate(() => [JSON.parse(localStorage.getItem('gona.skyadv.story')).slots['mom:easy']?.stage, !!JSON.parse(localStorage.getItem('gona.skyadv.rec2')).col.stages['mom:easy:1']]);
  chk('로그아웃 후에도 이 기기 기록 그대로', afterOut[0] === 3 && afterOut[1], JSON.stringify(afterOut));
  // ── 새 기기 3 (A · 갤럭시 Chrome 에뮬레이션) : 로그인 → 클라우드 복원 ──
  const d3 = await mk({ ...devices['Galaxy S9+'] }, 'A-galaxy');
  await firstRun(d3.p, '새기기'); await toLobby(d3.p); await openProf(d3.p);
  const t3 = await login(d3.p, QA_A);
  const st3 = await d3.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.story') || '{}'));
  const rc3 = await d3.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.rec2') || '{}')?.col?.stages ?? {});
  await d3.p.screenshot({ path: `${out}/C1-newdevice-galaxy.png` });
  chk('새 기기(갤럭시 에뮬)에서 로그인 → 스토리 체크포인트 · 사진 · 방금 기록 복원', st3.slots?.['mom:easy']?.stage === 3 && !!rc3['mom:easy:1'] && !!rc3[Object.keys(rc3).find((k) => k.endsWith(':normal:1')) ?? '-'], `${t3} · ${Object.keys(rc3).join(',')}`);
  // ── 게스트(로그인 안 함) 공개 랭킹 ──
  const d4 = await mk({ viewport: { width: 393, height: 636 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'guest');
  await firstRun(d4.p, '손님'); await toLobby(d4.p);
  const rowsG = await ranking(d4.p, '스테이지별', '1');
  await d4.p.screenshot({ path: `${out}/G1-guest-ranking-393x636.png` });
  chk('게스트도 공개 랭킹 조회 (로그인 없이)', rowsG.some((r) => r.includes('QA고나A')) && rowsG.some((r) => r.includes('QA고나B')), rowsG.join(' | '));
  const rowsArc = await ranking(d4.p, 'ARCADE');
  chk('ARCADE 공식 보드엔 STORY 완주 기록만 (MEMORY HUNT 기록 섞이지 않음)', !rowsArc.some((r) => r.includes('QA고나A')), rowsArc.join(' | ') || '(빈 보드)');
  chk('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  fs.writeFileSync(`${out}/guest-before.json`, JSON.stringify(guestBefore));
  console.log(`\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  await b.close();
})();
