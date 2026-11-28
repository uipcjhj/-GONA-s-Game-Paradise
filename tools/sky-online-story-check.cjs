/* 스토리 모드 스테이지별 온라인 랭킹 실서버 검사 (가입 없이 · 실시간 자동 조종)
 *  A(아이폰 393×636): STAGE 1 → FINAL 연속 완주 — 스테이지마다 결과 화면 'ONLINE · STAGE n · k위' · 서버 stage:n 보드 등록 · 완주 시 ARCADE 보드
 *  B(갤럭시 Chrome): STAGE 1 클리어 → A 와 같은 STAGE 1 보드에서 점수·순위 비교
 *  C(390×844): STAGE 1 클리어 → STAGE 2 에서 게임오버 → STAGE 1 기록 유지 · STAGE 2 미등록 · 위조/중복 제출 거절
 * 사용: SKY_URL SKY_KEY [SITE] NODE_PATH=$(npm root -g) node tools/sky-online-story-check.cjs <outdir>  → 마지막 줄 UIDS=…
 */
const { chromium, devices } = require('playwright'); const fs = require('fs'); const path = require('path');
const { SKY_URL, SKY_KEY } = process.env;
const SITE = process.env.SITE || 'https://uipcjhj.github.io/GoNa/sky-adventure/online-test/';
const LOCAL = !process.env.SITE; const DIST = path.resolve(__dirname, '../dist-adventure');
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav' };
const [out = 'shots-story-online'] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (p, init = {}) => { const r = await fetch(SKY_URL + p, { ...init, headers: { apikey: SKY_KEY, 'Content-Type': 'application/json', ...(init.headers || {}) } }); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const board = async (b) => (await api(`/rest/v1/sky_leaderboard?select=user_id,nickname,score,stage&board=eq.${b}&order=score.desc,created_at.asc`)).j || [];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const br = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY } });
  const res = []; const chk = (n, c, x = '') => { const l = `${c ? 'PASS' : 'FAIL'} · ${n}${x ? ' — ' + x : ''}`; res.push(l); console.log(l); };
  const errs = []; const uids = new Set();
  const mk = async (opts, tag) => {
    const ctx = await br.newContext({ ...opts, serviceWorkers: 'block' });
    if (LOCAL) await ctx.route(SITE + '**', (route) => { const u = new URL(route.request().url()); const rel = decodeURIComponent(u.pathname.slice(new URL(SITE).pathname.length)) || 'index.html';
      if (rel === 'online-config.js') return route.fulfill({ contentType: 'text/javascript', body: `window.SKY_ONLINE={url:${JSON.stringify(SKY_URL)},anonKey:${JSON.stringify(SKY_KEY)}};` });
      const f = path.join(DIST, rel); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: M[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`)); return { ctx, p, tag };
  };
  const uid = async (p) => { const m = await p.evaluate(() => JSON.parse(localStorage.getItem('gona.skyadv.online.v2') || '{}')); const s = Object.values(m)[0]; if (s) uids.add(s.userId); return s; };
  const firstRun = async (p, nick) => { await p.goto(SITE + '?skytest&firstrun'); await p.waitForSelector('.gate', { timeout: 60000 }); await p.tap('.gate');
    for (let i = 0; i < 60 && !(await p.$('.nick-box')); i++) { if (await p.$('.oc-skip, .cp-skip')) await p.tap('.oc-skip, .cp-skip').catch(() => {}); await sleep(500); }
    await p.fill('.nick-box input', nick); await p.tap('.nick-box .sky-btn-go'); await sleep(600);
    await p.goto(SITE + '?skytest'); await p.waitForSelector('.ttl-start', { timeout: 60000 }); await p.tap('.ttl-start'); await p.waitForSelector('.lob-story', { timeout: 15000 }); };
  const startStory = async (p) => { await p.tap('.lob-story'); await p.waitForSelector('.sel-main', { timeout: 20000 }); await p.tap('text=출격!'); };
  // 한 스테이지 자동 플레이 → 결과 화면 · 온라인 메시지
  const playStage = async (W, n, { die = false } = {}) => {
    const p = W.p;
    await p.waitForFunction(() => window.__sky && document.querySelector('.sky-canvas') && !document.querySelector('.res'), null, { timeout: 60000 });
    const t0 = Date.now(); await p.evaluate(() => { window.__sky.cheat('auto'); window.__sky.cheat('power'); });
    if (die) {
      await sleep(15000);
      for (let i = 0; i < 40 && !(await p.$('text=그만하기')); i++) { await p.evaluate(() => { const s = window.__sky; if (s) { s.cheat('hp1'); s.cheat('hurt'); } }).catch(() => {}); await sleep(500); }
      await p.screenshot({ path: `${out}/${W.tag}-s${n}-gameover.png` });
      const go = !!(await p.$('text=그만하기'));
      await p.tap('text=그만하기').catch(() => {}); await sleep(1500);
      return { over: go };
    }
    while (!(await p.$('.res')) && Date.now() - t0 < 600000) {
      await p.evaluate(() => { const s = window.__sky; if (s && s.hp < 3) s.hp = 5; }).catch(() => {});
      if (await p.$('.sky-talk')) await p.tap('.sky-talk', { position: { x: 20, y: 20 } }).catch(() => {});
      await sleep(700);
    }
    let ol = ''; for (let i = 0; i < 40; i++) { ol = await p.$eval('.res-new.online', (e) => e.innerText).catch(() => ''); if (/STAGE/.test(ol) && (n < 6 || /ARCADE/.test(ol))) break; await sleep(500); }
    await p.screenshot({ path: `${W.tag === 'A' ? `${out}/A-s${n}-result-393x636.png` : `${out}/${W.tag}-s${n}-result.png`}` });
    return { ol, sec: Math.round((Date.now() - t0) / 1000) };
  };
  const A = await mk({ viewport: { width: 393, height: 636 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent }, 'A');
  const B = await mk({ ...devices['Galaxy S9+'] }, 'B');
  const C = await mk({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent }, 'C');
  await Promise.all([firstRun(A.p, '스토리A'), firstRun(B.p, '스토리B'), firstRun(C.p, '스토리C')]);
  await Promise.all([startStory(A.p), startStory(B.p), startStory(C.p)]);
  // STAGE 1: 세 명 동시에
  const [a1, b1, c1] = await Promise.all([playStage(A, 1), playStage(B, 1), playStage(C, 1)]);
  const s1 = await board('stage:1:normal');
  const uA = (await uid(A.p))?.userId, uB = (await uid(B.p))?.userId, uC = (await uid(C.p))?.userId;
  chk('A: 스토리 STAGE 1 만 클리어해도 가입 없이 자동 등록 · 결과 화면 순위', /ONLINE · STAGE 1 · \d+위/.test(a1.ol) && s1.some((r) => r.user_id === uA), `${a1.ol} · ${a1.sec}초`);
  chk('B: 다른 기기 STAGE 1 클리어 → 자동 등록', /ONLINE · STAGE 1 · \d+위/.test(b1.ol) && s1.some((r) => r.user_id === uB), b1.ol);
  const rankOf = (u) => s1.findIndex((r) => r.user_id === u) + 1;
  const shown = (ol) => +(ol.match(/STAGE 1 · (\d+)위/) || [])[1];
  chk('STAGE 1 보드: A·B·C 점수 순 정렬 · 결과 화면 순위가 서버 순위와 맞음 (제출 순서상 그 순간 기준)', s1.length >= 3 && s1[0].score >= s1[1].score && s1[1].score >= s1[2].score && [a1, b1, c1].every((x) => shown(x.ol) >= 1 && shown(x.ol) <= 3), s1.map((r) => `${r.nickname} ${r.score}`).join(' > ') + ` · 화면 A${shown(a1.ol)} B${shown(b1.ol)} C${shown(c1.ol)} / 서버 A${rankOf(uA)} B${rankOf(uB)} C${rankOf(uC)}`);
  chk('스테이지 점수 = 그 스테이지 구간 점수 (누적 아님 · 1스테이지 보드에 FINAL 누적 없음)', s1.every((r) => r.stage === 1 && r.score < 400000), s1.map((r) => r.score).join(','));
  // C: STAGE 2 게임오버
  await C.p.evaluate(() => window.__skyFlow.nextStage());
  const cd = await playStage(C, 2, { die: true });
  await sleep(2000);
  const s2c = await board('stage:2:normal');
  const cLocal = await C.p.evaluate(() => { const r = JSON.parse(localStorage.getItem('gona.skyadv.rec2') || '{}'); return [Object.keys(r.boards || {}), Object.keys(r.col?.stages || {})]; });
  chk('C: STAGE 2 게임오버 → STAGE 2 미등록 · STAGE 1 기록은 서버·기기에 그대로', cd.over && !s2c.some((r) => r.user_id === uC) && (await board('stage:1:normal')).some((r) => r.user_id === uC) && cLocal[0].includes('stage:1:normal'), JSON.stringify(cLocal));
  // 위조 · 중복 (C 의 토큰)
  const sc = await uid(C.p); const T = { Authorization: `Bearer ${sc.access}` };
  const fs1 = await api('/functions/v1/start-play', { method: 'POST', headers: T, body: JSON.stringify({ mode: 'stage', stage: 3, diff: 'normal', fam: 'mom' }) });
  const fake = { stage: 3, time: 20, hits: 0, bombsUsed: 0, bombsLeft: 3, hp: 5, maxCombo: 90, partsBroken: 2, partsTotal: 2, stageScore: 90000, rank: 'S' };
  const f1 = await api('/functions/v1/submit-score', { method: 'POST', headers: T, body: JSON.stringify({ session: fs1.j?.session, stages: [fake], total: 999999 }) });
  const f2 = await api('/functions/v1/submit-score', { method: 'POST', headers: T, body: JSON.stringify({ session: fs1.j?.session, stages: [fake], total: 999999 }) });
  const fx = await api('/functions/v1/submit-score', { method: 'POST', headers: T, body: JSON.stringify({ session: fs1.j?.session, stages: [{ ...fake, stage: 4 }], total: 1 }) });
  const s3 = await board('stage:3:normal');
  chk('위조(너무 빠른 클리어) → 비공식 · 같은 판 중복 제출 거절 · 랭킹에 없음', f1.j?.verified === false && f2.s === 409 && fx.s === 409 && !s3.some((r) => r.user_id === uC), `${JSON.stringify(f1.j)} · 중복 ${f2.s}`);
  // A: STAGE 2 → FINAL 연속 (SHORT=1 이면 건너뜀: 배포 후 실사이트 빠른 확인)
  const SHORT = process.env.SHORT === '1';
  const aRes = [a1];
  if (!SHORT) for (let n = 2; n <= 6; n++) { await A.p.evaluate(() => window.__skyFlow.nextStage()); const r = await playStage(A, n); aRes.push(r); console.log(`A STAGE ${n}: ${r.ol} · ${r.sec}초`); }
  if (!SHORT) for (let n = 2; n <= 6; n++) { const b = await board(`stage:${n}:normal`); chk(`A: STAGE ${n === 6 ? 'FINAL' : n} 클리어 → 그 스테이지 보드 자동 등록 · 결과 화면 순위`, new RegExp(`ONLINE · STAGE ${n === 6 ? 'FINAL' : n} · \\d+위`).test(aRes[n - 1].ol) && b.some((r) => r.user_id === uA && r.stage === n), `${aRes[n - 1].ol} · ${aRes[n - 1].sec}초`); }
  if (!SHORT) {
  const arc = await board('story:normal');
  chk('A: STAGE 1~FINAL 이어하기 없이 완주 → ARCADE 종합 보드 등록 (스테이지 보드와 따로)', /ARCADE · \d+위/.test(aRes[5].ol) && arc.length === 1 && arc[0].user_id === uA, `${aRes[5].ol} · ARCADE ${arc.map((r) => r.score).join(',')}`);
  const sumStages = (await Promise.all([1, 2, 3, 4, 5, 6].map((n) => board(`stage:${n}:normal`)))).map((b) => b.find((r) => r.user_id === uA)?.score || 0).reduce((x, y) => x + y, 0);
  chk('ARCADE 점수 = 스테이지 점수 합 (같은 판 · 서버 재계산)', arc[0] && Math.abs(arc[0].score - sumStages) === 0, `${arc[0]?.score} vs ${sumStages}`);
  chk('B·C 는 완주하지 않아 ARCADE 보드에 없음 · MEMORY HUNT 보드와도 섞이지 않음', !arc.some((r) => r.user_id === uB || r.user_id === uC) && (await board('hunt:1:normal')).length === 0);
  }
  // 랭킹 화면 (A · 393×636 / C · 390×844)
  for (const W of [A, C]) {
    await W.p.goto(SITE + '?skytest'); await W.p.waitForSelector('.ttl-start'); await W.p.tap('.ttl-start'); await W.p.waitForSelector('.lob-story');
    await W.p.tap('.lob-nav button:nth-child(3)'); await W.p.tap('.recs-tabs button:has-text("온라인")');
    await W.p.waitForFunction(() => { const ok = !document.body.innerText.includes('불러오는') && (document.querySelector('.ol-list li') || document.querySelector('.ol-msg')); window.__olOk = ok ? (window.__olOk || 0) + 1 : 0; return window.__olOk >= 3; }, null, { timeout: 30000, polling: 300 }); await sleep(500);
    const rows = await W.p.$$eval('.ol-list li', (e) => e.map((x) => x.className + ':' + x.innerText.replace(/\s+/g, ' ')));
    await W.p.screenshot({ path: `${out}/${W.tag}-ranking-stage1.png` });
    chk(`${W.tag} 랭킹 메뉴: 기본 = 스토리 STAGE 1 · 세 명 순위 · 내 기록 강조`, rows.filter((r) => /스토리[ABC]/.test(r)).length === 3 && rows.some((r) => r.includes('me')), rows.join(' | '));
    if (W === A && !SHORT) {
      await A.p.tap('.ol-stages button:has-text("F")'); await sleep(1500);
      const rf = await A.p.$$eval('.ol-list li', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ')));
      await A.p.screenshot({ path: `${out}/A-ranking-final.png` });
      chk('A 랭킹 메뉴: STAGE FINAL 탭에 A 만', rf.length === 1 && rf[0].includes('스토리A'), rf.join(' | '));
    }
  }
  chk('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
  console.log(`\n${res.filter((x) => x.startsWith('PASS')).length}/${res.length} PASS`);
  console.log('UIDS=' + [...uids].join(','));
  await br.close();
})();
