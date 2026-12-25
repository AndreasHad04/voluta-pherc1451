"""locate.py turns Z Y X          which turn passes through a point of the scan, and where on its mesh
locate.py turns SEGMENT_FOLDER  which turns a tifxyz segment of yours lies on
locate.py turns SEGMENT_FOLDER --csv numbers.csv   the same for every node: row, column, turn, winding number, distance, distance of the next turn

Coordinates are full resolution voxels of the 2.399 um volume 20260319101107. Points taken from level 2 of it are multiplied by 4 first.
A segment that starts at another angle lies on two neighbouring turns, that is normal. Three or more turns mean that
the segment, or my turn, changes sheet somewhere.

The winding number has a fraction and runs on over the seam between two turns: 43.98, 44.00, 44.02. It grows outwards by one per
turn, so two points on one sheet differ by the part of a turn between them, and two sheets on top of each other by one."""
import argparse
import json
from pathlib import Path

import numpy as np
import tifffile
from scipy.spatial import cKDTree

UM = 2.399
SEAM = 0.2499                                                # the turns meet at this angle, in parts of a full turn


def winding(turn, p):
    """turn number plus the part of the turn behind it, from the angle round the centre line of the scroll (centre.csv)"""
    z, y, x = np.loadtxt(Path(__file__).with_name('centre.csv'), delimiter=',', skiprows=1).T
    a = np.arctan2(p[:, 1] - np.interp(p[:, 0], z, y), p[:, 2] - np.interp(p[:, 0], z, x))
    return turn + ((a / (2 * np.pi) - SEAM)) % 1


def load(folder):
    q = np.stack([tifffile.imread(folder / f'{c}.tif') for c in 'zyx'], -1).astype(np.float32)
    return q, (q > 0).all(-1)


def near(q, ok, p, reach=240):
    """distance of every point in p to the sheet (bilinear between its nodes), and the row and column there, inf beyond reach"""
    ok_near = ok & ((q > p.min(0) - 160) & (q < p.max(0) + 160)).all(-1)
    rc = np.argwhere(ok_near)
    D, A = np.full(len(p), np.inf), np.zeros((len(p), 2))
    if len(rc) < 4:
        return D, A
    d0, k = cKDTree(q[ok_near], balanced_tree=False, compact_nodes=False).query(p, distance_upper_bound=reach)
    here = np.flatnonzero(k < len(rc))
    p, d0, k = p[here], d0[here], k[here]
    s = np.arange(-4, 5) / 4
    a, b = (u.ravel() for u in np.meshgrid(s, s, indexing='ij'))
    best, at = d0.copy(), rc[k].astype(float)
    for u, v in zip(a, b):
        r, c = rc[k, 0] + u, rc[k, 1] + v
        i, j = np.floor(r).astype(int).clip(0, ok.shape[0] - 2), np.floor(c).astype(int).clip(0, ok.shape[1] - 2)
        f, g = (r - i)[:, None], (c - j)[:, None]
        full = ok[i, j] & ok[i + 1, j] & ok[i, j + 1] & ok[i + 1, j + 1] & (f[:, 0] >= 0) & (f[:, 0] <= 1) & (g[:, 0] >= 0) & (g[:, 0] <= 1)
        x = q[i, j] * (1 - f) * (1 - g) + q[i + 1, j] * f * (1 - g) + q[i, j + 1] * (1 - f) * g + q[i + 1, j + 1] * f * g
        d = np.where(full, np.linalg.norm(x - p, axis=1), np.inf)
        w = d < best
        best[w], at[w] = d[w], np.stack([r, c], 1)[w]
    D[here], A[here] = best, at
    return D, A


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('turns', type=Path)
    ap.add_argument('what', nargs='+', help='Z Y X, or the folder of a segment')
    ap.add_argument('--far', type=float, default=31, help='voxels, farther than this is not on the sheet')
    ap.add_argument('--samples', type=int, default=5000)
    ap.add_argument('--csv', type=Path, help='numbers of every node of the segment')
    a = ap.parse_args()
    point = len(a.what) == 3
    if point:
        p = np.array([a.what], np.float32)
    else:
        q, ok = load(Path(a.what[0]))
        p, rc = q[ok], np.argwhere(ok)
        if not a.csv:
            p = p[np.random.default_rng(0).permutation(len(p))[:a.samples]]
    D, A, T = [], [], []
    for f in sorted(a.turns.iterdir()):
        m = json.loads((f / 'meta.json').read_text())
        lo, hi = (np.array(b[::-1]) for b in m['bbox'])                    # stored as x, y, z
        if ((p >= lo - 240) & (p <= hi + 240)).all(1).any():
            d, at = near(*load(f), p, 240 if point else a.far + 72)
            D.append(d), A.append(at), T.append(m['turn'])
    if not T:
        raise SystemExit('no turn reaches that place')
    D, A, T = np.array(D), np.array(A), np.array(T)
    if point:
        for k in np.argsort(D[:, 0])[:3]:
            if np.isfinite(D[k, 0]):
                print(f'turn {T[k]:3d}  winding {winding(T[k], p)[0]:6.2f}  {D[k, 0] * UM / 1000:6.3f} mm away  mesh PHerc1451_t{T[k]:03d}  row {A[k, 0, 0]:.0f}  column {A[k, 0, 1]:.0f}')
        return
    k = D.argmin(0)
    on = D.min(0) <= a.far
    if a.csv:
        w, second = winding(T[k], p), np.partition(D, 1, 0)[1] if len(D) > 1 else np.full(len(p), np.inf)
        with open(a.csv, 'w') as f:
            f.write('row,column,turn,winding,distance_um,next_turn_um\n')   # next_turn_um stays empty beyond 260 um
            for (r, c), t, v, d, e in zip(rc[on], T[k[on]], w[on], D.min(0)[on], second[on]):
                f.write(f'{r},{c},{t},{v:.4f},{d * UM:.0f},{e * UM:.0f}\n' if np.isfinite(e) else f'{r},{c},{t},{v:.4f},{d * UM:.0f},\n')
        print(f'{on.sum()} of {len(p)} nodes in {a.csv}')
    print(f'{len(p)} points of the segment, {100 * on.mean():.1f} % within {a.far * UM:.0f} um of a turn')
    for t in np.unique(k[on]):
        w = on & (k == t)
        if w.mean() >= 0.01:
            r, c = A[t, w].min(0), A[t, w].max(0)
            print(f'turn {T[t]:3d}  {100 * w.mean():5.1f} %  rows {r[0]:.0f} to {c[0]:.0f}, columns {r[1]:.0f} to {c[1]:.0f}, typical distance {np.median(D[t, w]) * UM:.0f} um')


if __name__ == '__main__':
    main()
