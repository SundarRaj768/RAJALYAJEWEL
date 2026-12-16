"""Builds the "Preview model" layers: real jewellery cut out of the look photos
(masks made with SAM, saved in photos/masks/) placed on one base photo of the
model (p9 with her own jewellery removed). Run: python3 scripts/build-preview.py

Placement: each piece is scaled by face size (eye-mouth and eye-eye distance from
photos/masks/faces.json), positioned from the mouth, and necklaces are centred on
the neck using the piece's lowest point. Pieces whose photo hides part of them (Gajalakshmi
necklace under her hair) are left out and shown on their real photo only. Hair on her right shoulder stays in front
of necklaces. A soft contact shadow sits under each piece. Nothing is redrawn."""
import cv2, json, numpy as np, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = ROOT + '/photos/'; M = P + 'masks/'; OUT = ROOT + '/public/images/preview/'
F = json.load(open(M + 'faces.json'))
os.makedirs(OUT, exist_ok=True)

def mask(name):
    return (cv2.imread(M + f'm_{name}.png', 0).astype(np.float32) / 255)

base = cv2.imread(P + 'p9.jpg'); H, W = base.shape[:2]
own = np.zeros((H, W), np.uint8)
for n in ['p9_nk', 'p9_er', 'p9_bc', 'p9_rg']: own = np.maximum(own, (mask(n) > 0.4).astype(np.uint8) * 255)
own = cv2.dilate(own, np.ones((7, 7), np.uint8), iterations=2)
clean = cv2.inpaint(base, own, 7, cv2.INPAINT_TELEA)
cv2.imwrite(OUT + 'base.webp', clean, [cv2.IMWRITE_WEBP_QUALITY, 86])
cv2.imwrite(OUT + 'base-md.webp', cv2.resize(clean, (720, round(720 * H / W)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 80])
cv2.imwrite(OUT + 'base-thumb.webp', cv2.resize(clean, (260, round(260 * H / W)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 78])
cv2.imwrite(OUT + 'base-blur.webp', cv2.GaussianBlur(cv2.resize(clean, (36, round(36 * H / W))), (0, 0), 1.2), [cv2.IMWRITE_WEBP_QUALITY, 70])

hair = mask('p9_hair'); hair[:, : int(0.5 * W)] = 0  # only the hair falling over her right shoulder
hair = cv2.GaussianBlur(hair, (0, 0), 1.5)

def anchors(k):
    f = F[k]; el, er, mo = np.array(f['eyeL']), np.array(f['eyeR']), np.array(f['mouth'])
    return mo, np.linalg.norm(mo - (el + er) / 2), np.linalg.norm(er - el)

def lowest_x(a):
    ys, xs = np.where(a > 0.4); y1 = ys.max(); sel = ys > y1 - max(4, 0.04 * (y1 - ys.min()))
    return xs[sel].mean()

NECK_X = lowest_x(mask('p9_nk'))

def layer(src, mname, kind, tweak=(0, 0, 1.0), mirror=False):
    img = cv2.imread(P + src + '.jpg'); a = mask(mname)
    if kind in ('necklace', 'earrings'):
        # drop dark hair caught in the cut-out: gold, pearls and stones are all brighter than her hair
        v = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)[..., 2]
        keep = (v > 58).astype(np.uint8)
        keep = cv2.morphologyEx(keep, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        a = a * keep
        n, lab, stats, _ = cv2.connectedComponentsWithStats((a > 0.4).astype(np.uint8))
        if n > 2:
            big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
            ok = np.isin(lab, [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] > 0.02 * stats[big, cv2.CC_STAT_AREA]])
            a = a * ok
    if mirror:
        # her hair hides the right side of this necklace in its photo: complete it from the left side
        cx = int(round(lowest_x(a)))
        w = min(cx, img.shape[1] - cx)
        img = img.copy(); a = a.copy()
        img[:, cx:cx + w] = img[:, cx - w:cx][:, ::-1]
        a[:, cx:cx + w] = a[:, cx - w:cx][:, ::-1]
    a = cv2.GaussianBlur(a, (3, 3), 0)
    if src == 'p9':
        M_ = np.array([[1, 0, 0], [0, 1, 0]], np.float32)
    else:
        mo_s, d1s, d2s = anchors(src); mo_b, d1b, d2b = anchors('p9')
        s = ((d1b / d1s) + (d2b / d2s)) / 2 * tweak[2]
        tx, ty = mo_b[0] - s * mo_s[0], mo_b[1] - s * mo_s[1]
        if kind == 'necklace': tx = NECK_X - s * lowest_x(a)
        M_ = np.array([[s, 0, tx + tweak[0]], [0, s, ty + tweak[1]]], np.float32)
    wi = cv2.warpAffine(img, M_, (W, H), flags=cv2.INTER_LANCZOS4).astype(np.float32)
    wa = cv2.warpAffine(a, M_, (W, H), flags=cv2.INTER_LINEAR)
    sh = cv2.GaussianBlur(np.roll(wa, 5, axis=0), (0, 0), 4) * 0.32
    if kind == 'necklace':
        wa = wa * (1 - hair); sh = sh * (1 - hair)
    alpha = wa + sh * (1 - wa)
    color = np.where(alpha[..., None] > 1e-3, wi * wa[..., None] / np.maximum(alpha, 1e-3)[..., None], 0)
    ys, xs = np.where(alpha > 0.02)
    x0, x1, y0, y1 = max(0, xs.min() - 2), min(W, xs.max() + 3), max(0, ys.min() - 2), min(H, ys.max() + 3)
    rgba = np.dstack([color, alpha * 255]).clip(0, 255).astype(np.uint8)[y0:y1, x0:x1]
    # the piece itself (without shadow) for camera framing
    ys2, xs2 = np.where(wa > 0.4)
    box = [xs2.min() / W, ys2.min() / H, (xs2.max() - xs2.min()) / W, (ys2.max() - ys2.min()) / H]
    return rgba, [x0 / W, y0 / H, (x1 - x0) / W, (y1 - y0) / H], box

MIRROR: set = set()  # mirroring a half-hidden necklace did not look right; such pieces are left out
Z = {'necklace': 20, 'earrings': 30, 'bracelet': 25, 'ring': 26}
PIECES = {
    'nk-kamala-pendant': [('p6', 'p6_nk', 'necklace')],
    'nk-lakshmi-emerald': [('p1', 'p1_nk', 'necklace')],
    'nk-rani-kundan': [('p3', 'p3_nk', 'necklace')],
    'nk-neela-sapphire': [('p4', 'p4_nk', 'necklace')],
    'nk-malli-ruby': [('p7', 'p7_nk', 'necklace')],
    'nk-tara-riviera': [('p9', 'p9_nk', 'necklace')],
    'er-kamala-jhumka': [('p6', 'p6_er', 'earrings')],
    'er-lakshmi-pearl': [('p1', 'p1_er', 'earrings')],
    'er-gopuram-jhumka': [('p5', 'p5_er', 'earrings')],
    'er-rani-kundan': [('p3', 'p3_er', 'earrings')],
    'er-neela-chandelier': [('p4', 'p4_er', 'earrings')],
    'er-mayil-jhumka': [('p7', 'p7_er', 'earrings')],
    'er-tara-drops': [('p9', 'p9_er', 'earrings')],
    'bc-tara-tennis': [('p9', 'p9_bc', 'bracelet')],
    'rg-tara-solitaire': [('p9', 'p9_rg', 'ring')],
    'bd-kamala': [('p6', 'p6_nk', 'necklace'), ('p6', 'p6_er', 'earrings')],
}
out = {'version': 1, 'image': 'images/preview/base.webp', 'medium': 'images/preview/base-md.webp', 'thumb': 'images/preview/base-thumb.webp',
       'blur': 'images/preview/base-blur.webp', 'width': W, 'height': H, 'layers': {}, 'boxes': {}}
cache = {}
for pid, parts in PIECES.items():
    layers, boxes = [], []
    for src, mname, kind in parts:
        key = mname
        if key not in cache:
            rgba, rect, box = layer(src, mname, kind, mirror=mname in MIRROR)
            cv2.imwrite(OUT + f'{mname}.webp', rgba, [cv2.IMWRITE_WEBP_QUALITY, 88])
            cache[key] = (rect, box)
        rect, box = cache[key]
        layers.append({'slot': kind, 'src': f'images/preview/{mname}.webp', 'x': round(rect[0], 4), 'y': round(rect[1], 4), 'w': round(rect[2], 4), 'h': round(rect[3], 4), 'z': Z[kind]})
        boxes.append(box)
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes); x1 = max(b[0] + b[2] for b in boxes); y1 = max(b[1] + b[3] for b in boxes)
    out['layers'][pid] = layers
    out['boxes'][pid] = {'x': round(x0, 4), 'y': round(y0, 4), 'w': round(x1 - x0, 4), 'h': round(y1 - y0, 4)}
json.dump(out, open(ROOT + '/src/placement/preview.json', 'w'), indent=2)
print('preview layers for', len(out['layers']), 'pieces')
