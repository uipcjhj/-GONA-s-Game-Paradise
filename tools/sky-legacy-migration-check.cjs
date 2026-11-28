/* 기존 정식 게임 플레이어 → 온라인 업데이트 회귀 검사 (실제 브라우저 프로필 · 서비스 워커 포함)
 *  seed   : 지금 정식 사이트(옛 코드)에서 실제로 플레이해 진짜 저장 데이터를 만듦 (닉네임 · 스토리 STAGE 1 클리어 → 체크포인트 · 기념사진 · 배지/미션
 *           · MEMORY HUNT · 두 번째 모험가 · 설정) → snap0.json
 *  update : 같은 브라우저 프로필로 새 빌드(로컬 dist-adventure + 온라인 설정)를 같은 주소에서 열어 업데이트 상황 재현 (서비스 워커 요청까지 가로챔)
 *  live   : 실제 배포 뒤 같은 브라우저 프로필로 정식 사이트를 그대로 열어 확인 (가로채기 없음)
 *  update/live 검사: 옛 기록 키·값이 하나도 바뀌거나 사라지지 않음 → 화면에 닉네임·사진·기록·이어하기 그대로 → 온라인 랭킹에 '기기 기록(미검증)' 따로 표시
 *           → 새 판을 플레이하면 가입 없이 자동 참여 · 서버 검증 등록 → 그 뒤에도 옛 기록 전부 남고 클라우드에도 올라감 · 두 번째 모험가 기록 그대로
 * 사용: NODE_PATH=$(npm root -g) [PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1] SKY_URL=… SKY_KEY=… node tools/sky-legacy-migration-check.cjs <seed|update|live> <profileDir> <outdir>
 */
const { chromium, devices } = require('playwright'); const fs = require('fs'); const path = require('path');
const [mode, dir, out] = process.argv.slice(2);
const LIVE = 'https://uipcjhj.github.io/GoNa/sky-adventure/';
const DIST = path.resolve(__dirname, '../dist-adventure');
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const ctx = await chromium.launchPersistentContext(dir, { ...devices['iPhone 13'], proxy: { server: process.env.HTTPS_PROXY } });
  const res = []; const chk = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`; res.push(l); console.log(l); };
  const errs = []; let served = 0;
  if (mode === 'update') await ctx.route(LIVE + '**', (route) => {
    const u = new URL(route.request().url()); const rel = decodeURIComponent(u.pathname.slice('/GoNa/sky-adventure/'.length)) || 'index.html';
    if (rel.startsWith('online-test/')) return route.continue();
    served++;
    if (rel === 'online-config.js') return route.fulfill({ contentType: 'text/javascript', headers: { 'cache-control': 'no-cache' }, body: `window.SKY_ONLINE={url:${JSON.stringify(process.env.SKY_URL)},anonKey:${JSON.stringify(process.env.SKY_KEY)}};` });
    const f = path.join(DIST, rel); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: M[path.extname(f)] || 'application/octet-stream', headers: { 'cache-control': 'no-cache' }, body: fs.readFileSync(f) });
  });
  const p = ctx.pages()[0] || await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  const snap = () => p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  const toLobby = async (q = '?skytest') => { await p.goto(LIVE + q); await p.waitForSelector('.ttl-start, .gate', { timeout: 60000 }); if (await p.$('.gate')) { await p.tap('.gate'); await p.waitForSelector('.ttl-start', { timeout: 60000 }); } await p.tap('.ttl-start'); await p.waitForSelector('.lob-story', { timeout: 20000 }); };
  const autoplay = async (tag) => {
    await p.waitForFunction(() => window.__sky && document.querySelector('.sky-canvas'), null, { timeout: 30000 });
    const t0 = Date.now(); await p.evaluate(() => { window.__sky.cheat('auto'); window.__sky.cheat('power'); });
    while (!(await p.$('.res')) && Date.now() - t0 < 480000) {
      await p.evaluate(() => { const s = window.__sky; if (s && s.hp < 3) s.hp = 5; }).catch(() => {});
      if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
      await sleep(700);
    }
    await sleep(2500);
    let ol = ''; for (let i = 0; i < 30 && !/위|보류|보관|오프라인/.test(ol); i++) { ol = await p.$eval('.res-new.online', (e) => e.innerText).catch(() => ''); if (mode === 'seed') break; await sleep(500); }
    await p.screenshot({ path: `${out}/${mode}-${tag}-result.png` });
    return { sec: Math.round((Date.now() - t0) / 1000), ol, res: await p.$eval('.res', (e) => e.innerText.replace(/\s+/g, ' ').slice(0, 160)).catch(() => '') };
  };
  const bundle = () => p.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => /index-.*\.js/.test(s)) || '');
  if (mode === 'seed') {
    // ① 처음 방문 (서비스 워커 등록 · PWA) → 닉네임
    await p.goto(LIVE + '?firstrun'); await p.waitForSelector('.gate', { timeout: 60000 }); await p.tap('.gate');
    for (let i = 0; i < 80 && !(await p.$('.nick-box')); i++) { if (await p.$('.oc-skip, .cp-skip')) await p.tap('.oc-skip, .cp-skip').catch(() => {}); await sleep(500); }
    await p.fill('.nick-box input', '옛친구'); await p.tap('.nick-box .sky-btn-go'); await sleep(1500);
    const sw = await p.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 15000))]); return r ? r.scope : ''; });
    chk('옛 정식 게임: 서비스 워커 설치됨 (실제 설치 사용자와 같은 상태)', !!sw, sw);
    // ② 스토리 STAGE 1 실제 클리어 → 체크포인트 · 스테이지 기록 · 사진
    await toLobby(); await p.tap('.lob-story'); await p.waitForSelector('.sel-main', { timeout: 20000 }); await p.tap('text=출격!');
    const r1 = await autoplay('story1'); chk('옛 게임 STORY STAGE 1 클리어', /CLEAR|클리어/i.test(r1.res), `${r1.sec}초`);
    // ③ MEMORY HUNT STAGE 1 실제 클리어
    await toLobby(); await p.tap('.lob-hunt'); await p.waitForSelector('.hunt-grid'); await p.tap('.hunt-card:nth-child(1)'); await p.waitForSelector('.sel-main'); await p.tap('text=출격!');
    const r2 = await autoplay('hunt1'); chk('옛 게임 MEMORY HUNT STAGE 1 클리어', /CLEAR|클리어/i.test(r2.res), `${r2.sec}초`);
    // ④ 두 번째 모험가 (기록 따로) → 다시 첫 모험가
    await toLobby(); await p.tap('.lob-prof'); await p.waitForSelector('.prof-box'); await p.tap('.prof-box button:has-text("새 모험가")');
    await p.waitForSelector('.nick-box'); await p.fill('.nick-box input', '옛동생'); await p.tap('.nick-box .sky-btn-go'); await sleep(800);
    await p.evaluate(() => { const k = 'gona.skyadv.profiles'; const s = JSON.parse(localStorage.getItem(k)); s.active = s.list[0].id; localStorage.setItem(k, JSON.stringify(s)); });
    const s0 = await snap(); fs.writeFileSync(`${out}/snap0.json`, JSON.stringify(s0, null, 1));
    chk('옛 기록 저장 확인 (스토리 체크포인트 · 사진 · 점수판 · 프로필 2개)', !!s0['gona.skyadv.story'] && /"stages":\{"/.test(s0['gona.skyadv.rec2'] || '') && JSON.parse(s0['gona.skyadv.profiles']).list.length === 2, Object.keys(s0).join(', '));
    console.log('BUNDLE', await bundle());
  } else {
    const s0 = JSON.parse(fs.readFileSync(`${out}/snap0.json`, 'utf8'));
    // ⑤ 업데이트된 게임 첫 접속 (서비스 워커 업데이트 → 새 버전)
    await p.goto(LIVE); await p.waitForSelector('.ttl-start, .gate', { timeout: 60000 }); await sleep(4000);
    for (let i = 0; i < 3; i++) { await p.reload(); await p.waitForSelector('.ttl-start, .gate', { timeout: 60000 }); await sleep(2500); }
    const b1 = await bundle(); console.log('BUNDLE', b1);
    const s1 = await snap();
    const changed = Object.keys(s0).filter((k) => s1[k] !== s0[k]);
    chk('업데이트 후 접속: 옛 저장 키·값 전부 그대로 (삭제·변경 0개)', changed.length === 0, changed.length ? `바뀜: ${changed.join(', ')}` : `${Object.keys(s0).length}개 키 동일 · 새 버전 ${b1.split('/').pop()}`);
    await toLobby();
    const lob = await p.$eval('.sky', (e) => e.innerText.replace(/\s+/g, ' '));
    await p.screenshot({ path: `${out}/${mode}-lobby.png` });
    chk('로비: 기존 닉네임 · 이어하기(STAGE 2) 그대로 인식', lob.includes('옛친구') && /STAGE 2|ST\.? ?2|2 스테이지/.test(lob), lob.slice(0, 140));
    await p.tap('.lob-nav button:nth-child(3)'); await p.waitForSelector('.recs-tabs'); await sleep(400);
    const recs = await p.$eval('.recs-body', (e) => e.innerText.replace(/\s+/g, ' '));
    chk('기록 탭: 옛 STAGE 1 최고 점수 그대로', /[1-9]\d{4,}/.test(recs), recs.slice(0, 100));
    await p.tap('.recs-tabs button:has-text("온라인")'); // 기본 = 스토리 STAGE 1
    await p.waitForFunction(() => { const ok = !document.body.innerText.includes('불러오는') && (document.querySelector('.ol-list li') || document.querySelector('.ol-msg')); window.__olOk = ok ? (window.__olOk || 0) + 1 : 0; return window.__olOk >= 3; }, null, { timeout: 30000, polling: 300 }); await sleep(500);
    const olr = await p.$$eval('.ol-list li', (e) => e.map((x) => x.className + ':' + x.innerText.replace(/\s+/g, ' ')));
    await p.screenshot({ path: `${out}/${mode}-online-before.png` });
    chk('온라인 랭킹: 옛 점수는 공식 순위에 넣지 않고 "내 기기 최고 기록 · 서버 미검증" 으로 따로 표시', olr.some((r) => r.startsWith('local') && r.includes('미검증')) && !olr.some((r) => r.includes('옛친구')), olr.join(' | '));
    const s2 = await snap();
    chk('가입·플레이 전에는 온라인 ID 를 만들지 않음', !s2['gona.skyadv.online.v2'] || s2['gona.skyadv.online.v2'] === '{}');
    // ⑥ 옛 체크포인트(STAGE 2)에서 스토리 이어하기 → 클리어 → 가입 없이 스테이지 랭킹 자동 등록
    await toLobby(); await p.tap('.lob-story');
    const r3 = await autoplay('story2-online');
    chk('기존 플레이어가 옛 체크포인트에서 이어서 STAGE 2 클리어 → 가입 없이 스토리 STAGE 2 랭킹 자동 등록', /ONLINE · STAGE 2 · \d+위/.test(r3.ol), `${r3.ol} · ${r3.sec}초`);
    await toLobby(); await sleep(5000);
    const s3 = await snap();
    // 옛 기록이 하나도 줄지 않았는지 (값이 좋아지는 건 허용: 점수판 최고 점수 ≥ · 사진/배지 키 ⊇ · 스토리 칸 유지)
    const J = (k, o) => { try { return JSON.parse(o[k] || 'null'); } catch { return null; } };
    const r0 = J('gona.skyadv.rec2', s0), r3j = J('gona.skyadv.rec2', s3);
    const lost = [];
    for (const [b, l] of Object.entries(r0.boards || {})) { const m0 = Math.max(...l.map((e) => e.score)), m3 = Math.max(0, ...(r3j.boards[b] || []).map((e) => e.score)); if (m3 < m0) lost.push(`board ${b}`); }
    for (const g of ['clears', 'flags', 'seen', 'stages', 'counts']) for (const k of Object.keys(r0.col?.[g] || {})) if (r3j.col?.[g]?.[k] == null) lost.push(`${g} ${k}`);
    const st0 = J('gona.skyadv.story', s0), st3 = J('gona.skyadv.story', s3);
    for (const k of Object.keys(st0?.slots || {})) if (!st3?.slots?.[k]) lost.push(`slot ${k}`);
    for (const k of Object.keys(s0)) if (!(k in s3)) lost.push(`key ${k}`);
    const others = Object.keys(s0).filter((k) => /\.p[0-9a-z]+$/.test(k)); const othersChanged = others.filter((k) => s3[k] !== s0[k]);
    chk('온라인 참여 후에도 옛 기록 손실 0 (점수판 최고 · 사진 · 배지 · 클리어 · 스토리 칸 · 모든 키)', lost.length === 0, lost.join(', ') || `${Object.keys(s0).length}개 키 유지`);
    chk('두 번째 모험가(옛동생) 기록은 손대지 않음', othersChanged.length === 0, othersChanged.join(','));
    const sess = Object.values(J('gona.skyadv.online.v2', s3) || {});
    let cloud = null;
    if (sess[0]) { const r = await fetch(`${process.env.SKY_URL}/rest/v1/sky_saves?select=bundle`, { headers: { apikey: process.env.SKY_KEY, Authorization: `Bearer ${sess[0].access}` } }); cloud = (await r.json())?.[0]?.bundle; console.log('UID', sess[0].userId); }
    const cl = cloud?.rec2?.col?.stages || {};
    chk('클라우드에도 옛 사진·체크포인트가 올라감 (익명 ID · 한 모험가만)', sess.length === 1 && Object.keys(r0.col?.stages || {}).every((k) => cl[k]) && Object.keys(st0?.slots || {}).every((k) => cloud?.story?.slots?.[k]), Object.keys(cl).join(','));
    chk('콘솔 오류 없음', errs.length === 0, errs.slice(0, 2).join(' | '));
    if (mode === 'update') chk('새 빌드가 실제로 실행됨 (가로챈 요청 수)', served > 10 && b1.includes(fs.readFileSync(`${DIST}/index.html`, 'utf8').match(/index-[^"]+\.js/)[0]), `${served}`);
  }
  console.log(`\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  await ctx.close();
})();
