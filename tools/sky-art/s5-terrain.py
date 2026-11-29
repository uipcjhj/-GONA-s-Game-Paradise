"""STAGE 5 파괴 지형 2단계 — Higgsfield 시트 → 게임 시트 (public/assets/sky/v3-poop/s5/terr2/<종류>.png + terr2.json)
각 행의 그림 덩어리를 자동으로 잘라(알파 연결 성분) 같은 칸 크기 · 바닥 가운데 기준으로 정렬 · 게임 배율(캔버스 px = 논리 ×2)로 축소
사용: python3 tools/sky-art/s5-terrain.py"""
import json, os
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage
RAW = 'docs/sky-art/stage5-remaster/raw'; OUT = 'public/assets/sky/v3-poop/s5/terr2'; os.makedirs(OUT, exist_ok=True)
def rows_of(path, min_area=2500, dil=12):
    """알파 덩어리 → 세로 범위가 겹치는 것끼리 한 행 · 행 안에서는 왼쪽부터 (먼지·잔해처럼 떨어진 조각은 dil 로 한 덩어리)"""
    im = Image.open(f'{RAW}/{path}').convert('RGBA'); a = np.asarray(im.getchannel('A')) > 40
    lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=dil))
    objs = [s for s in ndimage.find_objects(lab) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > min_area]
    objs.sort(key=lambda s: s[0].start)
    rows = []
    for s in objs:
        y0, y1 = s[0].start, s[0].stop
        for r in rows:
            ov = min(y1, r[1]) - max(y0, r[0])
            if ov > 0.3 * min(y1 - y0, r[1] - r[0]): r[0] = min(r[0], y0); r[1] = max(r[1], y1); r[2].append(s); break
        else: rows.append([y0, y1, [s]])
    rows.sort(key=lambda r: r[0])
    out = []
    for r in rows:
        r[2].sort(key=lambda s: s[1].start)
        out.append([im.crop((s[1].start, s[0].start, s[1].stop, s[0].stop)) for s in r[2]])
    return out
def pick(row, n):
    """행에서 가장 큰 n개(반짝이·먼지 알갱이 같은 작은 조각 제외) → 왼쪽부터"""
    idx = sorted(sorted(range(len(row)), key=lambda i: -row[i].width * row[i].height)[:n])
    return [row[i] for i in idx]
def dim(im, k=0.92, sat=0.95):
    a = im.getchannel('A'); rgb = ImageEnhance.Color(ImageEnhance.Brightness(im.convert('RGB')).enhance(k)).enhance(sat)
    o = rgb.convert('RGBA'); o.putalpha(a); return o
def sheet(name, states, debris, target_w, debris_w=None, keep_scale=True):
    """states: 같은 물체의 상태 그림들 → 가장 큰 폭 기준 한 배율(모든 상태 같은 배율 · 크기 유지) · 칸 = 최대 폭×최대 높이 · 바닥 가운데 정렬"""
    k = target_w / max(s.width for s in states)
    st = [dim(s.resize((max(1, round(s.width * k)), max(1, round(s.height * k))), Image.LANCZOS)) for s in states]
    cw = max(s.width for s in st); ch = max(s.height for s in st)
    dw = debris_w or round(target_w * 0.32)
    db = []
    for d in debris:
        kk = dw / max(d.width, d.height); db.append(dim(d.resize((max(1, round(d.width * kk)), max(1, round(d.height * kk))), Image.LANCZOS)))
    dc = max([max(d.width, d.height) for d in db] or [0])
    W = max(cw * len(st), dc * len(db)); H = ch + dc
    out = Image.new('RGBA', (W, H))
    for i, s in enumerate(st): out.paste(s, (i * cw + (cw - s.width) // 2, ch - s.height), s)
    for i, d in enumerate(db): out.paste(d, (i * dc + (dc - d.width) // 2, ch + (dc - d.height) // 2), d)
    out.save(f'{OUT}/{name}.png', optimize=True)
    return {'cw': cw, 'ch': ch, 'n': len(st), 'dc': dc, 'nd': len(db)}
meta = {}
import sys
if '--list' in sys.argv:
    for f in ['t-rockm-v2.png','t-fossil-v2.png','t-wall-v2.png','t-crystal-v1.png','t-base-v1.png','t-fx-v1.png']:
        print(f, [len(r) for r in rows_of(f, 150 if 'fx' in f else 2500, 4 if 'fx' in f else 12)])
    sys.exit()
# 중형 응가 바위 (v2): 4상태 + 파편 4 · 게임 폭 44 → 캔버스 88
r = rows_of('t-rockm-v2.png'); meta['rockm'] = sheet('rockm', pick(r[0], 4), pick(r[1], 4), 88)
# 대형 화석 (v2): 3행(두개골·갈비뼈·꼬리) × 3상태(정상·금·부서짐) — 부위별 시트
r = rows_of('t-fossil-v2.png')
for i, nm in enumerate(['fos-skull', 'fos-ribs', 'fos-tail']): meta[nm] = sheet(nm, pick(r[i], 3), [], 108)
# 성벽 (v2): 3상태 + 벽돌 6 → '심한 균열' = 손상 그림에서 윗부분(성가퀴)을 무너뜨리고 그 벽돌 조각을 밑에 쌓은 편집 상태(원화 픽셀만 사용)
r = rows_of('t-wall-v2.png'); w0, w1, w2 = r[0][:3]
# '심한 균열' = 손상 그림의 위쪽 40% 가 무너져 나간 모습(완만한 무작위 윗선 + 원화 외곽선 색) 을 무너진 잔해 더미 위에 세움 (원화 픽셀만 사용)
a = np.asarray(w1).copy(); h, wd = a.shape[:2]
rng = np.random.default_rng(7); top = np.empty(wd); v = 0.0
for x in range(wd): v = float(np.clip(v + rng.normal(0, 1.6), -16, 16)); top[x] = v
top = np.convolve(np.pad(top, 12, mode='edge'), np.ones(25) / 25, 'valid')
base_y = h * 0.40
for x in range(wd): a[:int(base_y + top[x]), x, 3] = 0
al = a[..., 3] > 40; dark = np.array([34, 20, 22, 255], dtype=a.dtype)
for x in range(wd):
    ys = np.flatnonzero(al[:, x])
    if len(ys): a[ys[0]:ys[0] + 2, x] = dark
stub = Image.fromarray(a)
rub = w2.resize((wd, round(w2.height * wd / w2.width)), Image.LANCZOS)
sev = Image.new('RGBA', (wd, h)); sev.alpha_composite(rub, (0, h - rub.height)); sev.alpha_composite(stub, (0, 0))
for j, d in enumerate(r[1][:4]):
    dd = d.resize((d.width // 2, d.height // 2), Image.LANCZOS); sev.alpha_composite(dd, (int(wd * (0.08 + 0.24 * j)), h - dd.height))
meta['wall'] = sheet('wall', [w0, w1, sev, w2], r[1][:6], 128)
# 수정 (v1): 4상태 · 보석 3프레임 · 조각 3
r = rows_of('t-crystal-v1.png'); r1 = pick(r[1], 6); meta['crystal'] = sheet('crystal', pick(r[0], 4), r1[3:6], 64)
meta['gem'] = sheet('gem', r1[:3], [], 30)
# 포탑 받침 (v1): 3상태 + 파편 5 (포탑 본체 = 기존 enemy-orb)
r = rows_of('t-base-v1.png'); meta['base'] = sheet('base', r[0][:3], r[1][:5], 92)
# 공용 이펙트 (v1): 먼지 6 · 섬광 4 · 파편 12
r = rows_of('t-fx-v1.png', min_area=150, dil=4); rd = rows_of('t-fx-v1.png', min_area=150, dil=16)
def cols(path, row_i, n, dil=16):
    """행 전체 범위를 n칸 같은 폭으로 (프레임이 고르게 놓인 애니메이션 줄)"""
    im = Image.open(f'{RAW}/{path}').convert('RGBA'); a = np.asarray(im.getchannel('A')) > 40
    rws = rows_of(path, 150, dil); yy = []
    # 해당 행의 세로 범위
    lab, _ = ndimage.label(ndimage.binary_dilation(a, iterations=dil))
    objs = [s for s in ndimage.find_objects(lab) if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 150]
    objs.sort(key=lambda s: s[0].start); rows = []
    for s in objs:
        y0, y1 = s[0].start, s[0].stop
        for r in rows:
            if min(y1, r[1]) - max(y0, r[0]) > 0.3 * min(y1 - y0, r[1] - r[0]): r[0] = min(r[0], y0); r[1] = max(r[1], y1); r[2] = min(r[2], s[1].start); r[3] = max(r[3], s[1].stop); break
        else: rows.append([y0, y1, s[1].start, s[1].stop])
    rows.sort(key=lambda r: r[0]); y0, y1, x0, x1 = rows[row_i]
    w = (x1 - x0) / n; out = []
    for i in range(n):
        c = im.crop((int(x0 + i * w), y0, int(x0 + (i + 1) * w), y1)); bb = c.getchannel('A').point(lambda v: 255 if v > 30 else 0).getbbox()
        out.append(c.crop(bb) if bb else c)
    return out
meta['dust'] = sheet('dust', cols('t-fx-v1.png', 0, 6), [], 84); meta['spark'] = sheet('spark', cols('t-fx-v1.png', 1, 4), [], 44); meta['chips'] = sheet('chips', [], r[2][:12], 1, debris_w=18) if False else None
ch = pick(r[2], 12); kk = 18 / max(max(c.width, c.height) for c in ch)
cs = [dim(c.resize((max(1, round(c.width * kk)), max(1, round(c.height * kk))), Image.LANCZOS)) for c in ch]; dc = max(max(c.width, c.height) for c in cs)
out = Image.new('RGBA', (dc * len(cs), dc)); [out.paste(c, (i * dc + (dc - c.width) // 2, (dc - c.height) // 2), c) for i, c in enumerate(cs)]; out.save(f'{OUT}/chips.png'); meta['chips'] = {'dc': dc, 'nd': len(cs)}
json.dump(meta, open(f'{OUT}/terr2.json', 'w'), indent=1)
for k, v in meta.items(): print(k, v)
