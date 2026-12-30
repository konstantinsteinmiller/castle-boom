"""Cut the painted sheets of art-sheets/ui (tools/art-desk/ui-kit.mjs) into the interface's pictures.

python tools/ui-kit/cut.py

Magenta becomes transparent (with its fringe taken out of the edge colours); every shape belongs to the cell its middle lies in.
Icons go to src/assets/icons/<name>.webp (192 px, named in src/components/icons/iconNames.ts), the loading picture to
public/images/ui/siege.webp, the logo's emblem to tools/brand/emblem.webp (tools/brand/logo.mjs sets the name on it). The other icons there are Battlecross's finished guild icons, copied as they are.
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC, ICONS, PUB = f'{ROOT}/art-sheets/ui', f'{ROOT}/src/assets/icons', f'{ROOT}/public/images/ui'
SIZE = 192

# sheet: columns, rows, names in reading order (None: painted, not used yet)
SHEETS = {
    'upgrades': (3, 2, ['powder', 'blast', 'walls', None, 'plunder', 'crown']),
    'siegecraft': (3, 2, ['bastion', 'frost', 'easy', 'medium', 'hard', 'swivel']),
    'signs': (5, 4, ['castle', 'fort', 'cannon', 'mage', 'ball', None, 'flag', 'video', 'down', 'star-empty',
                     None, None, 'volley', 'ruin', 'stopped', None, None, None, 'party', None]),
}


def keyed(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    m = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    alpha = np.clip(1 - (m - 24) / (232 - 24), 0, 1)
    al = np.maximum(alpha, 1e-3)[..., None]
    c = (a - (1 - alpha[..., None]) * np.array([255, 0, 255], np.float32)) / al
    # What is left of the pink on the edge: no icon has any of its own.
    spill = np.clip(np.minimum(c[..., 0], c[..., 2]) - c[..., 1], 0, None) * (alpha < 1)
    c[..., 0] -= spill
    c[..., 2] -= spill
    alpha[alpha < 0.04] = 0
    return np.dstack([np.clip(c, 0, 255), alpha * 255]).astype(np.uint8)


def square(im, size=SIZE, fill=0.96):
    k = size * fill / max(im.size)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    out = Image.new('RGBA', (size, size))
    out.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


os.makedirs(ICONS, exist_ok=True)
os.makedirs(PUB, exist_ok=True)
for sheet, (cols, rows, names) in SHEETS.items():
    path = f'{SRC}/{sheet}.png'
    if not os.path.exists(path):
        print('not painted yet:', sheet)
        continue
    im = keyed(path)
    H, W = im.shape[:2]
    lab, n = ndimage.label(im[..., 3] > 60)
    mids = ndimage.center_of_mass(lab > 0, lab, range(1, n + 1))
    cell = np.array([-1] + [int(y / H * rows) * cols + int(x / W * cols) for y, x in mids])
    # A soft edge pixel belongs to the shape next to it.
    near = ndimage.distance_transform_edt(lab == 0, return_distances=False, return_indices=True)
    owner = cell[lab[near[0], near[1]]]
    for i, name in enumerate(names):
        if name is None:
            continue
        one = im.copy()
        one[..., 3] = np.where(owner == i, one[..., 3], 0)
        ys, xs = np.where(one[..., 3] > 40)
        if not len(ys):
            raise SystemExit(f'{sheet}: nothing in cell {i} ({name})')
        if name == 'party':
            # Its glow is thin all over, so the pink shows through everywhere: what is warm turns back to gold.
            r, g, b = (one[..., k].astype(np.float32) for k in range(3))
            warm = r > b
            one[..., 1] = np.where(warm, np.maximum(g, r * 0.78), g)
            one[..., 2] = np.where(warm, np.minimum(b, r * 0.5), b)
        out = square(Image.fromarray(one[ys.min():ys.max() + 1, xs.min():xs.max() + 1]))
        out.save(f'{ICONS}/{name}.webp', quality=90, method=6)
        print(sheet, name, os.path.getsize(f'{ICONS}/{name}.webp') // 1024, 'KB')
if os.path.exists(f'{SRC}/siege.png'):
    im = Image.open(f'{SRC}/siege.png').convert('RGB')
    im.save(f'{PUB}/siege.webp', quality=80, method=6)
    print('siege', im.size, os.path.getsize(f'{PUB}/siege.webp') // 1024, 'KB')
if os.path.exists(f'{SRC}/emblem.png'):
    im = keyed(f'{SRC}/emblem.png')
    ys, xs = np.where(im[..., 3] > 60)
    out = Image.fromarray(im[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    out.save(f'{ROOT}/tools/brand/emblem.webp', quality=95, method=6)
    print('emblem', out.size)
