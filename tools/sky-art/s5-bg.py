"""STAGE 5 응가 성채 배경 리마스터 — Higgsfield 원본(docs/sky-art/stage5-remaster/raw) → 게임용 (public/assets/sky/v3-poop/s5/bg2)
캔버스 기준(논리 180×320 × 2배 = 360×640). 이음새 없는 세로 반복 · 투명 정리 · 소품 분리 · 가독성용 어둡게
사용: python3 tools/sky-art/s5-bg.py"""
import json, os
import numpy as np
from PIL import Image, ImageEnhance
RAW = 'docs/sky-art/stage5-remaster/raw'; OUT = 'public/assets/sky/v3-poop/s5/bg2'
os.makedirs(OUT, exist_ok=True)
def load(n): return Image.open(f'{RAW}/{n}').convert('RGBA')
def fitw(im, w): return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
def dim(im, k=0.85, sat=0.9):
    a = im.getchannel('A'); rgb = im.convert('RGB')
    rgb = ImageEnhance.Brightness(rgb).enhance(k); rgb = ImageEnhance.Color(rgb).enhance(sat)
    out = rgb.convert('RGBA'); out.putalpha(a); return out
def wrap_blend(arr, n):
    """세로 반복: 아래 n줄을 위 n줄과 교차 혼합해 잘라냄 → 마지막 줄 다음이 첫 줄로 자연스럽게"""
    h = arr.shape[0]; top = arr[:n].astype(float); bot = arr[h - n:].astype(float)
    t = np.linspace(0, 1, n)[:, None, None]
    arr = arr[:h - n].copy().astype(float); arr[:n] = bot * (1 - t) + top * t
    return arr
def best_loop(arr, lo, hi, band=6):
    """가장 비슷한 두 줄(s, s+L)을 찾아 그 사이를 잘라 반복 → 이음새가 원래 그림 안의 연속된 줄처럼 보임 (주변 band 줄까지 비교)"""
    f = arr.astype(float); g = np.concatenate([f[..., :3].mean(2), f[..., 3:4].mean(2) * 0.5], 1) if f.shape[2] == 4 else f.mean(2)
    best = (1e9, 0, lo)
    for L in range(lo, hi):
        for s in range(band, g.shape[0] - L - band, 2):
            d = np.abs(g[s - band:s + band] - g[s + L - band:s + L + band]).mean()
            if d < best[0]: best = (d, s, L)
    d, s, L = best
    return arr[s:s + L], d, s, L
def period(arr, lo, hi):
    """반복 무늬(기둥 등)의 세로 주기 찾기: 줄 단위 차이가 가장 작은 이동량"""
    g = arr[..., :3].mean(2); best, bp = 1e9, lo
    for p in range(lo, hi):
        d = np.abs(g[p:] - g[:-p]).mean()
        if d < best: best, bp = d, p
    return bp, best
# 1) 원경 하늘 + 요새 (반복 없음 · 진행도에 따라 천천히 다가옴)
sky = dim(fitw(load('b1-sky-v2.png'), 400), 0.82, 0.85)
sky.convert('RGB').save(f'{OUT}/sky.png', optimize=True)
# 2) 중경 절벽: v1(화석 지층) + v2(절벽 성벽) 이어 붙인 긴 띠 · 가운데 투명 · 이음새 혼합
a = np.asarray(fitw(load('b2-cliff-v1.png'), 360)).astype(float)
b = np.asarray(fitw(load('b2-cliff-v2.png'), 360)).astype(float)
# a 와 b 를 가장 비슷한 줄에서 이어 붙이고(전환), 전체 띠는 b→a 로 다시 가장 비슷한 줄에서 닫음
def best_join(x, y, band=6):
    gx = x[..., 3]; gy = y[..., 3]; best = (1e9, 0, 0)
    for i in range(x.shape[0] // 2, x.shape[0] - band):
        for j in range(band, y.shape[0] // 2, 2):
            d = np.abs(gx[i - band:i + band] - gy[j - band:j + band]).mean() + np.abs(x[i - band:i + band, :, :3] - y[j - band:j + band, :, :3]).mean() * 0.3
            if d < best[0]: best = (d, i, j)
    return best
d1, i1, j1 = best_join(a, b); d2, i2, j2 = best_join(b, a)
strip = np.concatenate([a[j2:i1], b[j1:i2]])
strip = wrap_blend(strip, 10)
print('절벽 이음', round(d1, 1), round(d2, 1))
strip[:, 118:242, 3] = 0  # 가운데(탄막·캐릭터 영역)는 반드시 비움
cl = dim(Image.fromarray(strip.clip(0, 255).astype('uint8'), 'RGBA'), 0.78, 0.85)
cl.save(f'{OUT}/cliffs.png', optimize=True)
# 3) 성채 내부 바닥: 원근 때문에 위아래로 길게 이으면 카펫 폭이 어긋남 →
#    가운데에서 '기둥 한 칸(한 주기)'만 잘라, 아래 끝 줄이 위 첫 줄과 정확히 같아지도록 줄마다 가로 배율을 조금씩 보정 → 같은 조각을 반복(모든 이음새가 동일 · 끊김 없음)
h = np.asarray(fitw(load('b4-hall-v1.png'), 360)).astype(float)
g = h[..., :3].mean(2); H0 = h.shape[0]
mid = slice(H0 // 4, H0 * 3 // 4)
pp = min(range(90, 260), key=lambda q: np.abs(g[H0 // 4 + q:H0 * 3 // 4] - g[H0 // 4:H0 * 3 // 4 - q]).mean())
xs = np.arange(360.0)
def scaled(row, k):  # 가운데(180) 기준 가로 배율 k
    return np.stack([np.interp(180 + (xs - 180) / k, xs, row[:, c]) for c in range(row.shape[1])], 1)
best = (1e9, 0, 1.0)
for s0 in range(H0 // 4, H0 * 3 // 4 - pp, 2):
    for k in np.linspace(0.94, 1.06, 25):
        d = np.abs(scaled(h[s0 + pp], k)[20:-20, :3] - h[s0, 20:-20, :3]).mean()
        if d < best[0]: best = (d, s0, k)
d, s0, kk = best
sl = h[s0:s0 + pp].copy()
for y in range(pp):  # 위 0 → 아래 끝 kk 배율로 점점 (아래 끝 다음 줄 = 위 첫 줄)
    sl[y] = scaled(sl[y], 1 + (kk - 1) * y / pp)
reps = max(1, round(520 / pp)); cut = np.concatenate([sl] * reps); p = pp; k = reps
hall = dim(Image.fromarray(cut.clip(0, 255).astype('uint8'), 'RGBA'), 0.72, 0.85)
hall.convert('RGB').save(f'{OUT}/hall.png', optimize=True)
print('홀 조각', pp, 'px · 시작', s0, '· 가로 보정', round(kk, 3), '· 차이', round(d, 1))
# 4) 성문 (화면 폭 전체) · 아래쪽 = 내부 바닥 시작
gate = load('b5-gate-v2.png'); bb = gate.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox(); gate = gate.crop(bb)
gate = dim(fitw(gate, 360), 0.9, 0.95); gate.save(f'{OUT}/gate.png', optimize=True)
# 5) 전경 소품: 두 시트의 12개를 알파 덩어리로 분리 → 높이 기준 축소 → 한 장(아틀라스) + 좌표 JSON
from scipy import ndimage  # noqa
props = []
for sheet in ['b3-props-v1.png', 'b3-props-v2.png']:
    im = load(sheet); al = np.asarray(im.getchannel('A')) > 40
    lab, cnt = ndimage.label(ndimage.binary_dilation(al, iterations=6))
    objs = ndimage.find_objects(lab)
    big = sorted([s for s in objs if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 40000], key=lambda s: (round(s[0].start / 300), s[1].start))
    for s in big:
        c = im.crop((s[1].start, s[0].start, s[1].stop, s[0].stop))
        c = c.resize((round(c.width * 150 / c.height), 150), Image.LANCZOS) if c.height > c.width else c.resize((170, round(c.height * 170 / c.width)), Image.LANCZOS)
        props.append(dim(c, 0.8, 0.9))
x = 0; H = max(p.height for p in props); atlas = Image.new('RGBA', (sum(p.width + 2 for p in props), H)); rects = []
for pim in props: atlas.paste(pim, (x, H - pim.height)); rects.append([x, H - pim.height, pim.width, pim.height]); x += pim.width + 2
atlas.save(f'{OUT}/props.png', optimize=True)
json.dump({'rects': rects}, open(f'{OUT}/props.json', 'w'))
print('sky', sky.size, '· cliffs', cl.size, '· hall', hall.size, f'(주기 {p}px ×{k} · 차이 {d:.1f})', '· gate', gate.size, '· props', len(props), atlas.size)
