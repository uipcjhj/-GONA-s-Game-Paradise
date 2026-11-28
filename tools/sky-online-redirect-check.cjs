/* 메일 확인 링크 복귀 검사 (실서버) — Supabase 가 확인 뒤 보내 주는 주소(사이트#access_token=…&type=signup)로 새로 열었을 때
 *  ① 게임을 처음 여는 브라우저(프로필 없음): 터치 → 오프닝 SKIP → 닉네임 → 로그인 연결 · 클라우드 저장 생김
 *  ② 게스트 기록이 있는 브라우저: 기록 보존 · 로그인 · 업로드
 * 토큰은 확인 처리된 테스트 계정으로 받은 실제 토큰 (HASH_A · HASH_B 환경 변수) — 페이지 파일만 로컬 빌드에서 줌(주소는 실제 배포 주소)
 * 사용: SKY_URL=… SKY_KEY=… HASH_A=… HASH_B=… NODE_PATH=$(npm root -g) node tools/sky-online-redirect-check.cjs <outdir>
 */
const { chromium, devices } = require('playwright'); const fs = require('fs'); const path = require('path');
const SITE = 'https://uipcjhj.github.io/GoNa/sky-adventure/'; const DIST = path.resolve(__dirname, '../dist-adventure');
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4' };
const [out = 'shots-redirect'] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY } });
  const res = []; const chk = (n, c, x = '') => { res.push(`${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`); };
  const errs = [];
  const mk = async (opts, tag) => {
    const ctx = await b.newContext({ ...opts, serviceWorkers: 'block' });
    await ctx.route(SITE + '**', (route) => { const u = new URL(route.request().url()); const rel = decodeURIComponent(u.pathname.slice('/GoNa/sky-adventure/'.length)) || 'index.html';
      if (rel === 'online-config.js') return route.fulfill({ contentType: 'text/javascript', body: `window.SKY_ONLINE={url:${JSON.stringify(process.env.SKY_URL)},anonKey:${JSON.stringify(process.env.SKY_KEY)}};` });
      const f = path.join(DIST, rel); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: M[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`)); return p;
  };
  const sess = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.online') || 'null'));
  const saves = async (tok) => (await fetch(`${process.env.SKY_URL}/rest/v1/sky_saves?select=rev,bundle`, { headers: { apikey: process.env.SKY_KEY, Authorization: `Bearer ${tok}` } })).json();
  // ① 처음 여는 브라우저 (메일 앱에서 링크 → 기본 브라우저)
  const p1 = await mk({ ...devices['iPhone 13'] }, 'fresh');
  await p1.goto(SITE + '#' + process.env.HASH_A);
  await p1.waitForSelector('.gate', { timeout: 60000 }); await sleep(800);
  chk('① 링크 주소의 토큰을 바로 지움 (주소창·기록에 남지 않음)', !(await p1.evaluate(() => location.hash)).includes('access_token'));
  await p1.tap('.gate');
  for (let i = 0; i < 60 && !(await p1.$('.nick-box')); i++) { if (await p1.$('.oc-skip, .cp-skip')) await p1.tap('.oc-skip, .cp-skip').catch(() => {}); await sleep(500); }
  await p1.fill('.nick-box input', '메일확인'); await p1.tap('.nick-box .sky-btn-go');
  await p1.waitForSelector('.ttl-start', { timeout: 30000 }); await p1.tap('.ttl-start'); await p1.waitForSelector('.lob-story', { timeout: 15000 });
  await sleep(5000);
  const s1 = await sess(p1);
  await p1.tap('.lob-prof'); await p1.waitForSelector('.prof-box'); await sleep(400);
  const note = await p1.$eval('.prof-box', (e) => e.innerText);
  await p1.screenshot({ path: `${out}/R1-fresh-linked-390x844.png` });
  const sv1 = s1 ? await saves(s1.access) : [];
  chk('① 처음 여는 브라우저: 닉네임 만든 뒤 그 모험가에 로그인 연결', !!s1 && !!s1.profileId && /연결됨/.test(note), (note.match(/[^\n]*연결됨[^\n]*/) || [''])[0]);
  chk('① 클라우드 저장 생성', Array.isArray(sv1) && sv1.length === 1, `rev ${sv1?.[0]?.rev}`);
  // ② 게스트 기록이 있는 브라우저
  const p2 = await mk({ viewport: { width: 393, height: 636 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent }, 'guest');
  await p2.goto(SITE + '?firstrun'); await p2.waitForSelector('.gate', { timeout: 60000 }); await p2.tap('.gate');
  for (let i = 0; i < 60 && !(await p2.$('.nick-box')); i++) { if (await p2.$('.oc-skip, .cp-skip')) await p2.tap('.oc-skip, .cp-skip').catch(() => {}); await sleep(500); }
  await p2.fill('.nick-box input', '게스트'); await p2.tap('.nick-box .sky-btn-go'); await sleep(600);
  await p2.evaluate(() => {
    localStorage.setItem('gona.skyadv.story', JSON.stringify({ v: 1, last: 'dad:hard', slots: { 'dad:hard': { v: 1, fam: 'dad', diff: 'hard', stage: 5, score: 520000, hp: 4, bombs: 3, power: 3, arcade: false, at: '2026-11-27T09:00:00Z' } }, arcade: {}, cont: {} }));
    localStorage.setItem('gona.skyadv.rec2', JSON.stringify({ v: 2, boards: {}, daily: {}, col: { clears: {}, flags: { nomiss: true }, seen: {}, stages: { 'dad:hard:2': { rank: 'A', hits: 0, bombs: 0, allParts: true, at: '2026-11-27', score: 99000 } }, counts: {} } }));
  });
  await p2.goto('about:blank'); await p2.goto(SITE + '#' + process.env.HASH_B);
  await p2.waitForSelector('.gate', { timeout: 60000 }); await p2.tap('.gate');
  await p2.waitForSelector('.ttl-start', { timeout: 30000 }); await p2.tap('.ttl-start'); await p2.waitForSelector('.lob-story', { timeout: 15000 });
  await sleep(4500);
  const s2 = await sess(p2);
  const loc = await p2.evaluate(() => [JSON.parse(localStorage.getItem('gona.skyadv.story')).slots['dad:hard']?.stage, !!JSON.parse(localStorage.getItem('gona.skyadv.rec2')).col.stages['dad:hard:2'], !!localStorage.getItem('gona.skyadv.backup.prelogin')]);
  const sv2 = s2 ? await saves(s2.access) : [];
  const bun = sv2?.[0]?.bundle;
  await p2.tap('.lob-prof'); await p2.waitForSelector('.prof-box'); await sleep(400);
  await p2.screenshot({ path: `${out}/R2-guest-linked-393x636.png` });
  chk('② 게스트 기록 보존 (STAGE 5 체크포인트 · 사진) + 로그인 전 백업', loc[0] === 5 && loc[1] && loc[2], JSON.stringify(loc));
  chk('② 로그인 연결 · 게스트 기록이 클라우드로 올라감', !!s2?.profileId && bun?.story?.slots?.['dad:hard']?.stage === 5 && !!bun?.rec2?.col?.stages?.['dad:hard:2'], `rev ${sv2?.[0]?.rev}`);
  chk('콘솔 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
  console.log(res.join('\n') + `\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  await b.close();
})();
