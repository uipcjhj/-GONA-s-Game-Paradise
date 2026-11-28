/* 닉네임만으로 온라인 랭킹 자동 참여 (Supabase Anonymous Sign-ins) 실서버 검사
 *  A(아이폰 393×636) · B(갤럭시 Chrome 에뮬) 가입 없이 실제 플레이(MEMORY HUNT S1 · 자동 조종 · 실시간) → 자동 등록 → 서로 순위 확인
 *  · 게임만 열어서는 익명 계정 안 생김 · 같은 기기 재접속 = 같은 ID · 새로고침/여러 번 열기 중복 없음 · 모험가 프로필별 다른 ID
 *  · B 제출이 네트워크 오류 → 보관 → 다시 연결되면 자동 제출 · 토큰 만료 → 갱신 후 같은 ID
 *  · A 이메일 연결(같은 UID 유지 · 점수·사진·체크포인트 보존) · 예전 형식 정식 계정 세션 그대로 이어짐 · 정식 계정 비밀번호 로그인 데이터 보존
 * 사용: SKY_URL SKY_KEY [SITE=실제 미리보기 주소 · 없으면 로컬 빌드를 실제 주소로 제공] QA_PERM_EMAIL QA_PERM_PW QA_LINK_EMAIL
 *       NODE_PATH=$(npm root -g) node tools/sky-online-anon-check.cjs <outdir>   → 마지막 줄 UIDS=… (정리용)
 */
const { chromium, devices } = require('playwright'); const fs = require('fs'); const path = require('path');
const { SKY_URL, SKY_KEY } = process.env;
const BASE = 'https://uipcjhj.github.io/GoNa/sky-adventure/';
const SITE = process.env.SITE || BASE + 'online-test/';
const LOCAL = !process.env.SITE; const DIST = path.resolve(__dirname, '../dist-adventure');
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const [out = 'shots-anon'] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (p, init = {}) => { const r = await fetch(SKY_URL + p, { ...init, headers: { apikey: SKY_KEY, 'Content-Type': 'application/json', ...(init.headers || {}) } }); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY } });
  const res = []; const chk = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`; res.push(l); console.log(l); };
  const errs = []; const uids = new Set();
  const mk = async (opts, tag) => {
    const ctx = await b.newContext({ ...opts, serviceWorkers: 'block' });
    if (LOCAL) await ctx.route(SITE + '**', (route) => { const u = new URL(route.request().url()); const rel = decodeURIComponent(u.pathname.slice(new URL(SITE).pathname.length)) || 'index.html';
      if (rel === 'online-config.js') return route.fulfill({ contentType: 'text/javascript', body: `window.SKY_ONLINE={url:${JSON.stringify(SKY_URL)},anonKey:${JSON.stringify(SKY_KEY)}};` });
      const f = path.join(DIST, rel); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: M[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|ERR_FAILED|net::/.test(m.text())) errs.push(`${tag} console: ${m.text().slice(0, 120)}`); });
    return { ctx, p };
  };
  const sessMap = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.online.v2') || '{}'));
  const curUid = async (p) => { const m = await sessMap(p); const act = await p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.profiles') || '{}').active); const s = m[act]; if (s) uids.add(s.userId); return s?.userId || ''; };
  const skipToNick = async (p) => { for (let i = 0; i < 60 && !(await p.$('.nick-box')); i++) { if (await p.$('.oc-skip, .cp-skip')) await p.tap('.oc-skip, .cp-skip').catch(() => {}); await sleep(500); } };
  const firstRun = async (p, nick) => { await p.goto(SITE + '?skytest&firstrun'); await p.waitForSelector('.gate', { timeout: 60000 }); await p.tap('.gate'); await skipToNick(p); await p.fill('.nick-box input', nick); await p.tap('.nick-box .sky-btn-go'); await sleep(600); };
  const toLobby = async (p) => { await p.goto(SITE + '?skytest'); await p.waitForSelector('.ttl-start', { timeout: 60000 }); await p.tap('.ttl-start'); await p.waitForSelector('.lob-story', { timeout: 15000 }); };
  const ranking = async (p) => {
    await p.tap('.lob-nav button:nth-child(3)'); await p.tap('.recs-tabs button:has-text("온라인")');
    await p.tap('.ol-kinds button:has-text("스테이지별")'); await p.tap('.ol-kinds:nth-of-type(2) button:has-text("1")');
    await p.waitForFunction(() => { const ok = !document.body.innerText.includes('불러오는') && (document.querySelector('.ol-list li') || document.querySelector('.ol-msg')); window.__olOk = ok ? (window.__olOk || 0) + 1 : 0; return window.__olOk >= 3; }, null, { timeout: 30000, polling: 300 }); await sleep(400);
    return p.$$eval('.ol-list li', (e) => e.map((x) => x.className + ':' + x.innerText.replace(/\s+/g, ' ')));
  };
  const playHunt1 = async (p, tag, shot) => {
    await p.tap('.lob-hunt'); await p.waitForSelector('.hunt-grid'); await p.tap('.hunt-card:nth-child(1)');
    await p.waitForSelector('.sel-main'); await p.tap('text=출격!');
    await p.waitForFunction(() => window.__sky && document.querySelector('.sky-canvas'), null, { timeout: 30000 });
    const t0 = Date.now(); await p.evaluate(() => { window.__sky.cheat('auto'); window.__sky.cheat('power'); });
    let shotDone = false;
    while (!(await p.$('.res')) && Date.now() - t0 < 420000) {
      await p.evaluate(() => { const s = window.__sky; if (s && s.hp < 3) s.hp = 5; }).catch(() => {});
      if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
      if (shot && !shotDone && Date.now() - t0 > 40000) { await p.screenshot({ path: `${out}/${tag}-play.png` }); shotDone = true; }
      await sleep(700);
    }
    let ol = ''; for (let i = 0; i < 30 && !ol; i++) { ol = await p.$eval('.res-new.online', (e) => e.innerText).catch(() => ''); await sleep(500); }
    await p.screenshot({ path: `${out}/${tag}-result.png` });
    return { ol, sec: Math.round((Date.now() - t0) / 1000) };
  };
  // ── 게임만 열기: 익명 계정이 생기면 안 됨 ──
  const anonCount = async () => (await api('/rest/v1/rpc/none').catch(() => null), 0);
  const C = await mk({ viewport: { width: 393, height: 636 }, isMobile: true, hasTouch: true }, 'C');
  await firstRun(C.p, '구경만'); await toLobby(C.p); await toLobby(C.p); await ranking(C.p);
  chk('게임을 열고 로비·랭킹만 봐서는 온라인 ID 를 만들지 않음 (3번 접속)', Object.keys(await sessMap(C.p)).length === 0);
  await C.p.tap('.lob-nav button:nth-child(4)'); await C.p.waitForSelector('.prof-box'); await sleep(300);
  await C.p.screenshot({ path: `${out}/C-profile-before-play-393x636.png` });
  chk('프로필: "첫 출격 때 자동 참여 · 가입 필요 없음" 안내 · 이메일 연결은 선택', /자동으로? ?참여|자동 참여/.test(await C.p.$eval('.prof-box', (e) => e.innerText)));
  // ── A (아이폰) · B (갤럭시 Chrome): 가입 없이 동시에 실제 플레이 ──
  const A = await mk({ viewport: { width: 393, height: 636 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent }, 'A');
  const B = await mk({ ...devices['Galaxy S9+'] }, 'B');
  await firstRun(A.p, 'A고나'); await A.p.evaluate(() => {
    localStorage.setItem('gona.skyadv.story', JSON.stringify({ v: 1, last: 'mom:easy', slots: { 'mom:easy': { v: 1, fam: 'mom', diff: 'easy', stage: 3, score: 150000, hp: 5, bombs: 4, power: 2, arcade: true, at: '2026-11-26T09:00:00Z' } }, arcade: {}, cont: {} }));
    localStorage.setItem('gona.skyadv.rec2', JSON.stringify({ v: 2, boards: {}, daily: {}, col: { clears: {}, flags: {}, seen: {}, stages: { 'mom:easy:1': { rank: 'B', hits: 2, bombs: 1, allParts: false, at: '2026-11-26', score: 40000 } }, counts: {} } }));
  });
  await firstRun(B.p, 'B고나');
  await toLobby(A.p); await toLobby(B.p);
  // B 의 첫 제출은 네트워크 오류로 실패시킴 → 보관 → 나중에 자동 제출
  let bAbort = 1; await B.ctx.route('**/functions/v1/submit-score', (r) => (bAbort-- > 0 ? r.abort('internetdisconnected') : r.continue()));
  const [ra, rb] = await Promise.all([playHunt1(A.p, 'A', true), playHunt1(B.p, 'B', true)]);
  const uA = await curUid(A.p), uB = await curUid(B.p);
  chk('A: 가입 없이 플레이 → 서버 검증 통과 → 자동으로 온라인 랭킹 등록', /ONLINE · \d+위/.test(ra.ol), `${ra.ol} · ${ra.sec}초 · ID ${uA.slice(0, 8)}`);
  chk('B: 제출 중 네트워크 끊김 → 점수 보관 안내', /보관/.test(rb.ol), rb.ol);
  chk('A·B 는 서로 다른 익명 ID · 각자 1개', !!uA && !!uB && uA !== uB && Object.keys(await sessMap(A.p)).length === 1 && Object.keys(await sessMap(B.p)).length === 1);
  const pend = await B.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.online.pending') || '[]').length);
  chk('B: 못 보낸 점수 1개가 기기에 보관됨', pend === 1, `${pend}`);
  await toLobby(B.p); await sleep(5500); // 로비 진입 → 3초 뒤 동기화 + 보관 점수 다시 제출
  const pend2 = await B.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.online.pending') || '[]').length);
  const rowsB = await ranking(B.p);
  await B.p.screenshot({ path: `${out}/B-ranking-galaxy.png` });
  chk('B: 다시 연결되자 보관 점수 자동 제출 → 랭킹 등록', pend2 === 0 && rowsB.some((r) => r.includes('B고나') && r.includes('me')), `남은 보관 ${pend2}`);
  chk('B 화면에서 A 의 닉네임·점수가 보임', rowsB.some((r) => r.includes('A고나')), rowsB.join(' | '));
  await toLobby(A.p); const rowsA = await ranking(A.p);
  await A.p.screenshot({ path: `${out}/A-ranking-393x636.png` });
  chk('A 화면에서 B 의 기록이 보이고 내 기록 강조', rowsA.some((r) => r.includes('B고나')) && rowsA.some((r) => r.includes('A고나') && r.includes('me')), rowsA.join(' | '));
  const pub = await api('/rest/v1/sky_leaderboard?select=nickname,score&board=eq.hunt:1:normal&order=score.desc,created_at.asc');
  chk('로그인 없는 공개 조회에도 A·B 둘 다', (pub.j || []).some((r) => r.nickname === 'A고나') && (pub.j || []).some((r) => r.nickname === 'B고나'), (pub.j || []).map((r) => `${r.nickname} ${r.score}`).join(' > '));
  // ── 같은 기기 재접속 · 여러 번 열기 → 같은 ID · 새 ID 없음 ──
  for (let i = 0; i < 3; i++) await toLobby(A.p);
  const p2 = await A.ctx.newPage(); await p2.goto(SITE + '?skytest'); await p2.waitForSelector('.ttl-start', { timeout: 60000 }); await p2.close();
  chk('같은 기기 재접속(새로고침 3번 · 새 탭) → 같은 ID · 계정 1개 그대로', (await curUid(A.p)) === uA && Object.keys(await sessMap(A.p)).length === 1);
  // ── 토큰 만료 → 갱신 → 같은 ID ──
  await A.p.evaluate(() => { const k = 'gona.skyadv.online.v2'; const m = JSON.parse(localStorage.getItem(k)); for (const id in m) m[id].exp = Date.now() - 1000; localStorage.setItem(k, JSON.stringify(m)); });
  await toLobby(A.p); await sleep(5000);
  const mA = await sessMap(A.p); const sA = Object.values(mA)[0];
  chk('로그인 토큰 만료 → 자동 갱신 · 같은 ID 유지', sA && sA.userId === uA && sA.exp > Date.now(), sA ? `만료 ${Math.round((sA.exp - Date.now()) / 60000)}분 남음` : '세션 없음');
  // ── 모험가 프로필 2개: 서로 다른 ID · 바꿔도 섞이지 않음 ──
  await A.p.tap('.lob-prof'); await A.p.waitForSelector('.prof-box'); await A.p.tap('.prof-box button:has-text("새 모험가")');
  await A.p.waitForSelector('.nick-box'); await A.p.fill('.nick-box input', 'A동생'); await A.p.tap('.nick-box .sky-btn-go'); await sleep(800);
  const u2before = await curUid(A.p);
  await A.p.evaluate(async () => { /* 첫 출격과 같은 경로: startPlay → 익명 ID 생성 */ });
  await A.p.goto(SITE + '?skytest'); await A.p.waitForSelector('.ttl-start'); await A.p.tap('.ttl-start'); await A.p.waitForSelector('.lob-story');
  await A.p.tap('.lob-hunt'); await A.p.waitForSelector('.hunt-grid'); await A.p.tap('.hunt-card:nth-child(1)'); await A.p.waitForSelector('.sel-main'); await A.p.tap('text=출격!');
  await A.p.waitForFunction(() => window.__sky, null, { timeout: 30000 }); await sleep(4000);
  const u2 = await curUid(A.p); const map2 = await sessMap(A.p);
  chk('두 번째 모험가는 첫 출격 때 자기 ID 를 따로 받음 (A 의 ID 와 섞이지 않음)', !u2before && !!u2 && u2 !== uA && Object.keys(map2).length === 2);
  // 첫 모험가로 되돌리면 원래 ID
  const firstPid = Object.keys(map2).find((k) => map2[k].userId === uA);
  await A.p.evaluate((pid) => { const k = 'gona.skyadv.profiles'; const s = JSON.parse(localStorage.getItem(k)); s.active = pid; localStorage.setItem(k, JSON.stringify(s)); }, firstPid);
  await toLobby(A.p);
  chk('첫 모험가로 바꾸면 원래 ID 그대로', (await curUid(A.p)) === uA);
  // ── A: 이메일 연결 (같은 UID · 점수·사진·체크포인트 보존) ──
  await A.p.tap('.lob-prof'); await A.p.waitForSelector('.prof-box'); await sleep(300);
  await A.p.fill('.prof-in[type=email]', process.env.QA_LINK_EMAIL);
  await A.p.screenshot({ path: `${out}/A-profile-anon-393x636.png` });
  await A.p.tap('.prof-box button:has-text("이메일 연결")'); await A.p.waitForSelector('.prof-toast', { timeout: 20000 }); await sleep(500);
  const linkMsg = await A.p.$eval('.prof-toast', (e) => e.innerText);
  chk('이메일 연결 요청 → 확인 메일 발송 (Confirm email 그대로 켬)', /링크를 누르면 연결/.test(linkMsg), linkMsg);
  fs.writeFileSync(`${out}/state.json`, JSON.stringify({ uA, uB, u2 }));
  console.log('LINK_PENDING', uA);
  // 메일 링크 클릭은 사람만 가능 → 바깥 스크립트가 서버에서 확인 처리한 뒤 신호 파일을 만듦
  for (let i = 0; i < 120 && !fs.existsSync(`${out}/linked.flag`); i++) await sleep(1000);
  await A.p.evaluate(() => { const k = 'gona.skyadv.online.v2'; const m = JSON.parse(localStorage.getItem(k)); for (const id in m) m[id].exp = 0; localStorage.setItem(k, JSON.stringify(m)); });
  await toLobby(A.p); await sleep(4500);
  await A.p.tap('.lob-prof'); await A.p.waitForSelector('.prof-box'); await sleep(400);
  const linkedNote = await A.p.$eval('.prof-box', (e) => e.innerText);
  await A.p.screenshot({ path: `${out}/A-profile-linked-393x636.png` });
  const sAfter = Object.values(await sessMap(A.p)).find((s) => s.userId === uA);
  const rowsA2 = (await api('/rest/v1/sky_leaderboard?select=user_id,nickname&board=eq.hunt:1:normal')).j || [];
  chk('이메일 연결 후: 같은 UID · 이메일 계정으로 표시 · 랭킹 기록 그대로', sAfter && !sAfter.anon && linkedNote.includes(process.env.QA_LINK_EMAIL) && rowsA2.some((r) => r.user_id === uA), (linkedNote.match(/[^\n]*연결됨[^\n]*/) || [''])[0]);
  const saveA = (await api('/rest/v1/sky_saves?select=bundle', { headers: { Authorization: `Bearer ${sAfter?.access}` } })).j?.[0]?.bundle;
  chk('이메일 연결 후 클라우드: 체크포인트 · 사진(플레이 기록 포함) 보존', saveA?.story?.slots?.['mom:easy']?.stage === 3 && !!saveA?.rec2?.col?.stages?.['mom:easy:1'] && !!saveA?.rec2?.col?.stages?.['mom:normal:1'], Object.keys(saveA?.rec2?.col?.stages || {}).join(','));
  // ── 예전 형식(정식 계정 1개 세션) 기기: 업데이트 후에도 로그인 유지 · 기존 정식 계정 비밀번호 로그인 ──
  const login = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: process.env.QA_PERM_EMAIL, password: process.env.QA_PERM_PW }) });
  const pu = login.j?.user?.id; if (pu) uids.add(pu);
  await api('/rest/v1/sky_players', { method: 'POST', headers: { Authorization: `Bearer ${login.j?.access_token}`, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: pu, nickname: '정식계정' }) });
  await api('/rest/v1/rpc/sky_save_put', { method: 'POST', headers: { Authorization: `Bearer ${login.j?.access_token}` }, body: JSON.stringify({ p_bundle: { schema: 3, rec2: { v: 2, boards: {}, daily: {}, col: { clears: {}, flags: {}, seen: {}, stages: { 'halabeoji:hard:4': { rank: 'S', hits: 0, bombs: 0, allParts: true, at: '2026-11-20', score: 200000 } }, counts: {} } }, story: { v: 1, last: 'halabeoji:hard', slots: { 'halabeoji:hard': { v: 1, fam: 'halabeoji', diff: 'hard', stage: 5, score: 600000, hp: 4, bombs: 2, power: 3, arcade: false, at: '2026-11-25T10:00:00Z' } }, arcade: {}, cont: {} } }, p_rev: 0 }) });
  const D = await mk({ ...devices['iPhone 13'] }, 'D');
  await firstRun(D.p, '정식계정');
  await D.p.evaluate((j) => { const pid = JSON.parse(localStorage.getItem('gona.skyadv.profiles')).active; localStorage.setItem('gona.skyadv.online', JSON.stringify({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + 3500e3, userId: j.user.id, email: j.user.email, profileId: pid, rev: 0 })); }, login.j);
  await toLobby(D.p); await sleep(4500);
  const mD = await sessMap(D.p);
  await D.p.tap('.lob-prof'); await D.p.waitForSelector('.prof-box'); await sleep(300);
  const noteD = await D.p.$eval('.prof-box', (e) => e.innerText);
  chk('업데이트 전 정식 계정 로그인 → 새 형식으로 옮겨져 그대로 로그인 (익명 ID 새로 안 만듦)', Object.values(mD).length === 1 && Object.values(mD)[0].userId === pu && noteD.includes(process.env.QA_PERM_EMAIL) && !(await D.p.evaluate(() => localStorage.getItem('gona.skyadv.online'))));
  const stD = await D.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.story') || '{}'));
  chk('정식 계정 클라우드 데이터 보존 (할아버지 HARD STAGE 5 체크포인트)', stD.slots?.['halabeoji:hard']?.stage === 5);
  // 새 기기에서 비밀번호 로그인 (게스트 기록 있는 상태) → 합쳐짐
  const E = await mk({ ...devices['Galaxy S9+'] }, 'E');
  await firstRun(E.p, '새기기'); await E.p.evaluate(() => localStorage.setItem('gona.skyadv.rec2', JSON.stringify({ v: 2, boards: {}, daily: {}, col: { clears: {}, flags: {}, seen: {}, stages: { 'imo:easy:2': { rank: 'C', hits: 3, bombs: 2, allParts: false, at: '2026-11-28', score: 30000 } }, counts: {} } })));
  await toLobby(E.p); await E.p.tap('.lob-prof'); await E.p.waitForSelector('.prof-box');
  await E.p.fill('.prof-in[type=email]', process.env.QA_PERM_EMAIL); await E.p.tap('.prof-more summary'); await E.p.fill('.prof-in[type=password]', process.env.QA_PERM_PW);
  await E.p.tap('.prof-more button:has-text("로그인")'); await E.p.waitForSelector('.prof-toast', { timeout: 20000 }); await sleep(600);
  const stE = await E.p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.rec2')).col.stages);
  await E.p.screenshot({ path: `${out}/E-perm-login-galaxy.png` });
  chk('정식 계정 비밀번호 로그인 (새 기기) → 계정 기록 + 이 기기 게스트 기록 합쳐짐', !!stE['halabeoji:hard:4'] && !!stE['imo:easy:2'], Object.keys(stE).join(','));
  chk('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  for (const p of [A.p, B.p, C.p, D.p, E.p]) { const m = await sessMap(p).catch(() => ({})); for (const s of Object.values(m)) uids.add(s.userId); }
  console.log(`\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  console.log('UIDS=' + [...uids].join(','));
  await b.close();
})();
