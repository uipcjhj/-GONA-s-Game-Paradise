"""STAGE 5 리마스터 3단계: 철벽 똥기사 행동 프레임 시트 정리 (생성 원화 → 게임용 시트)

입력: docs/sky-art/stage5-remaster/raw/boss/*.png (Higgsfield gpt_image_2_6 생성)
출력: public/assets/sky/v3-poop/s5/boss2/knight.png (셀 격자) · debris.png · knight.json

Claude 는 그림을 새로 그리지 않고 잘라내기 · 축소 · 정렬 · 시트 배치만 한다.
"""
import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, 'docs/sky-art/stage5-remaster/raw/boss')
OUT = os.path.join(ROOT, 'public/assets/sky/v3-poop/s5/boss2')
os.makedirs(OUT, exist_ok=True)

CELL_W, CELL_H = 320, 272  # 2배 격자 (게임 배율 0.5 → 160×136 논리 픽셀)
FOOT = 262  # 발 기준선 (셀 위에서부터)
BODY_H = 216  # 원래 보스 그림(정상 모습) 높이 — 크기를 원래 보스와 맞춤


def runs(v, gap=8):
    r, s = [], None
    for i, x in enumerate(v):
        if x and s is None:
            s = i
        if not x and s is not None:
            if i - s > gap:
                r.append((s, i))
            s = None
    if s is not None:
        r.append((s, len(v)))
    return r


def frames_row(name):
    im = Image.open(os.path.join(RAW, name + '.png')).convert('RGBA')
    a = np.array(im)[:, :, 3] > 40
    cs = runs(a.any(0))
    # 아주 좁은 덩어리(떨어진 먼지 등)는 가까운 프레임에 합침
    merged = []
    for c in cs:
        if merged and (c[1] - c[0] < 120 or merged[-1][1] - merged[-1][0] < 120):
            merged[-1] = (merged[-1][0], c[1])
        else:
            merged.append(c)
    out = []
    for x0, x1 in merged:
        sub = a[:, x0:x1]
        ys = np.where(sub.any(1))[0]
        out.append(im.crop((x0, ys.min(), x1, ys.max() + 1)))
    return out


def frames_quad(name):
    im = Image.open(os.path.join(RAW, name + '.png')).convert('RGBA')
    w, h = im.size
    out = []
    for qy in range(2):
        for qx in range(2):
            q = im.crop((qx * w // 2, qy * h // 2, (qx + 1) * w // 2, (qy + 1) * h // 2))
            bb = q.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
            out.append(q.crop(bb))
    return out


def centroid_x(im):
    a = np.array(im)[:, :, 3].astype(float)
    # 몸통 위주: 아래 85% 영역의 질량 중심 (위로 솟은 창끝 영향 줄임)
    h = a.shape[0]
    a = a[int(h * 0.15):]
    xs = np.arange(a.shape[1])
    return float((a.sum(0) * xs).sum() / max(1, a.sum()))


def dim(im, k=0.94, sat=0.96):
    """어두운 고대비 팔레트(슬레이트 배경)에 맞게 아주 살짝 누름 — 지형 시트와 같은 값"""
    from PIL import ImageEnhance
    rgb = im.convert('RGB')
    rgb = ImageEnhance.Brightness(rgb).enhance(k)
    rgb = ImageEnhance.Color(rgb).enhance(sat)
    out = rgb.convert('RGBA')
    out.putalpha(im.getchannel('A'))
    return out


def place(fr, scale, dx=0):
    w, h = max(1, round(fr.width * scale)), max(1, round(fr.height * scale))
    s = dim(fr.resize((w, h), Image.LANCZOS))
    # 반투명 가장자리 정리 (픽셀 선명도)
    al = np.array(s.getchannel('A'))
    al[al < 60] = 0
    al[al >= 60] = np.minimum(255, al[al >= 60] * 1.15).astype(np.uint8)
    s.putalpha(Image.fromarray(al))
    cell = Image.new('RGBA', (CELL_W, CELL_H))
    cx = centroid_x(s)
    x = round(CELL_W / 2 - cx + dx)
    y = FOOT - h
    # 셀보다 크면 넘치는 부분만 잘라서 붙임
    crop = s.crop((max(0, -x), max(0, -y), min(s.width, CELL_W - x), s.height))
    cell.alpha_composite(crop, (max(0, x), max(0, y)))
    return cell


k1a, k1b, k2b, k3a, k3b, d2 = (frames_row('k1a'), frames_row('k1b'), frames_row('k2b'), frames_row('k3a'), frames_quad('k3b'), frames_quad('def2'))
for n, fs in [('k1a', k1a), ('k1b', k1b), ('k2b', k2b), ('k3a', k3a), ('k3b', k3b), ('def2', d2)]:
    print(n, [f.size for f in fs])

# 시트별 배율: 그 시트의 '서 있는' 프레임 높이를 원래 보스 높이에 맞춤 (시트 안 프레임끼리 상대 크기 유지)
S1A = BODY_H / k1a[0].height
S1B = BODY_H / k1b[0].height
S2B = BODY_H / k2b[1].height * 0.98  # 내려찍기 프레임(창 포함) 기준
S3A = BODY_H / k3a[0].height
S3B = BODY_H / k3b[0].height
SD = BODY_H / d2[0].height

PLAN = [
    # (이름, 프레임, 배율, x 보정)
    ('idle', k1b[0], S1B, 0),
    ('press', k1a[1], S1A, 0),
    ('windup', k1b[2], S1B, 0),
    ('charge', k1a[3], S1A, 0),
    ('slamUp', k2b[0], BODY_H * 1.2 / k2b[0].height, 0),
    ('slamHit', k2b[1], S2B, 0),
    ('stagger', k2b[2], BODY_H * 1.1 / k2b[2].height, 0),
    ('special', k2b[3], S2B, 0),
    ('rIdle', k3a[0], S3A, 0),
    ('rThrust', k3a[1], S3A, 0),
    ('rBash', k3a[2], S3A, 0),
    ('rPower', k3a[3], S3A, 0),
    ('rFinal', k3b[3], S3B * 0.86, 0),
    ('d1', d2[0], SD, 0),
    ('d2', d2[1], SD, 0),
    ('d3', d2[2], SD * 0.88, 0),
    ('d4', d2[3], SD * 0.84, 0),
]
COLS = 6
rows = (len(PLAN) + COLS - 1) // COLS
sheet = Image.new('RGBA', (CELL_W * COLS, CELL_H * rows))
names = []
for i, (n, fr, sc, dx) in enumerate(PLAN):
    c = place(fr, sc, dx)
    sheet.alpha_composite(c, ((i % COLS) * CELL_W, (i // COLS) * CELL_H))
    names.append(n)
sheet.save(os.path.join(OUT, 'knight.png'), optimize=True)

# 파편 12조각 (2줄 × 6)
deb = Image.open(os.path.join(RAW, 'deb2.png')).convert('RGBA')
da = np.array(deb)[:, :, 3] > 40
pieces = []
for y0, y1 in runs(da.any(1)):
    band = da[y0:y1]
    for x0, x1 in runs(band.any(0), gap=4):
        sub = band[:, x0:x1]
        ys = np.where(sub.any(1))[0]
        if (x1 - x0) * (ys.max() - ys.min()) < 4000:
            continue
        pieces.append(deb.crop((x0, y0 + ys.min(), x1, y0 + ys.max() + 1)))
print('debris pieces', len(pieces))
DC = 48
dsheet = Image.new('RGBA', (DC * len(pieces), DC))
for i, p in enumerate(pieces):
    k = (DC - 4) / max(p.width, p.height)
    q = dim(p.resize((max(1, round(p.width * k)), max(1, round(p.height * k))), Image.LANCZOS))
    dsheet.alpha_composite(q, (i * DC + (DC - q.width) // 2, (DC - q.height) // 2))
dsheet.save(os.path.join(OUT, 'debris.png'), optimize=True)

meta = {
    'cellW': CELL_W, 'cellH': CELL_H, 'cols': COLS, 'foot': FOOT, 'k': 0.5,
    'frames': names, 'debris': len(pieces), 'debrisCell': DC,
    'src': 'higgsfield gpt_image_2_6 (raw: docs/sky-art/stage5-remaster/raw/boss)',
}
with open(os.path.join(OUT, 'knight.json'), 'w') as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)
print('ok', sheet.size, names)
