"""Project-card thumbnails (720×480) for projects.html:
   assets/img/thumbs/seabirds.webp  - flattened foraging network on the map, with a shearwater
   assets/img/thumbs/tmgnn.webp     - the three stacked multiplex layers (same layout as the tm-gnn banner)"""
import json, os, io
import numpy as np, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.path import Path
from matplotlib.patches import PathPatch, Polygon
from PIL import Image

H = os.path.dirname(os.path.abspath(__file__)); D = f"{H}/../static/data"; OUT = f"{H}/../../../assets/img/thumbs"
M = json.load(open(f"{D}/map.json")); N = json.load(open(f"{D}/network.json")); L = json.load(open(f"{D}/layers.json"))
nodes = M["nodes"]; X = np.array([n["x"] for n in nodes]); Y = np.array([n["y"] for n in nodes]); col = np.array([n["c"] for n in nodes])
BG, INK, LAND, SEA = "#faf8f4", "#0c2450", "#e6e1d6", "#e8eff5"

def svgpath(d):
    verts, codes = [], []
    for part in d.split("M")[1:]:
        pts = [tuple(map(float, p.split(","))) for p in part.rstrip("Z").split("L")]
        verts += pts + [pts[0]]; codes += [Path.MOVETO] + [Path.LINETO] * (len(pts) - 1) + [Path.CLOSEPOLY]
    return Path(verts, codes)

def save(fig, name):
    b = io.BytesIO(); fig.savefig(b, dpi=200, facecolor=fig.get_facecolor()); plt.close(fig)
    im = Image.open(b).convert("RGB").resize((720, 480), Image.LANCZOS); return im

# ── seabirds: map + flattened network + bird ──
fig = plt.figure(figsize=(3.6, 2.4)); fig.patch.set_facecolor(SEA)
ax = fig.add_axes([0, 0, 1, 1]); ax.set_facecolor(SEA)
ax.add_patch(PathPatch(svgpath(M["land"]), fc=LAND, ec="#cfc7b6", lw=.3))
fl = np.array(N["flat"]); mx = fl[:, 2].max()
for a, b, c in fl[np.argsort(fl[:, 2])]:
    ax.plot([X[a], X[b]], [Y[a], Y[b]], color=INK, lw=.08 + .7 * c / mx, alpha=.025 + .4 * (c / mx) ** .7, solid_capstyle="round")
ax.scatter(X[col == 0], Y[col == 0], s=5, c="#fff", edgecolors=INK, linewidths=.4, zorder=3)
ax.scatter(X[col == 1], Y[col == 1], s=14, marker="^", c=INK, edgecolors="#fff", linewidths=.4, zorder=4)
# frame on the Irish Sea / Celtic Sea core, aspect 3:2
ax.set_xlim(75, 375); ax.set_ylim(535, 335); ax.axis("off")
im = save(fig, "seabirds")
bird = Image.open(f"{H}/../static/images/birds/soar.webp").convert("RGBA"); bird.thumbnail((210, 210))
im.paste(bird, (20, 250), bird); im.save(f"{OUT}/seabirds.webp", quality=86); print("seabirds")

# ── tm-gnn: stacked planes ──
rank = lambda a: np.argsort(np.argsort(a)) / (len(a) - 1)
U = .45 * (X - X.min()) / np.ptp(X) + .55 * rank(X); V = .45 * (Y - Y.min()) / np.ptp(Y) + .55 * rank(Y)
x0, w, h, sk = 40, 520, 92, 150
COLS = {"for": "#d9822b", "chl": "#2f8f6b", "geo": "#5b5fc7"}
snap = N["snaps"][N["months"].index("2011-07")]; fpairs = list(zip(snap[::2], snap[1::2]))
layers = [("for", fpairs), ("chl", L["chl"]), ("geo", L["geo"])]
fig = plt.figure(figsize=(3.6, 2.4)); fig.patch.set_facecolor(BG)
ax = fig.add_axes([0, 0, 1, 1]); ax.set_facecolor(BG)
yb = lambda k: 22 + k * 128
P = lambda i, k: (x0 + U[i] * w + (1 - V[i]) * sk, yb(k) + V[i] * h)
for i in range(len(nodes)):
    (a, b), (c, d) = P(i, 0), P(i, 2)
    ax.plot([a, c], [b, d], color=INK, lw=.3, alpha=.12 if not col[i] else .3, ls=(0, (2, 3)))
for k, (key, pairs) in enumerate(layers):
    y = yb(k); c = COLS[key]
    ax.add_patch(Polygon([(x0 + sk, y), (x0 + sk + w, y), (x0 + w, y + h), (x0, y + h)], fc=c, alpha=.08, ec="none"))
    ax.add_patch(Polygon([(x0 + sk, y), (x0 + sk + w, y), (x0 + w, y + h), (x0, y + h)], fc="none", ec=c, alpha=.5, lw=.6))
    op = max(.12, min(.5, 60 / len(pairs))) if key == "for" else .6
    for a, b in pairs:
        (p, q), (r, s) = P(a, k), P(b, k); ax.plot([p, r], [q, s], color=c, lw=.45 if key == "for" else .6, alpha=op)
    pts = np.array([P(i, k) for i in range(len(nodes))])
    ax.scatter(pts[col == 0, 0], pts[col == 0, 1], s=3.5, c="#fff", edgecolors=INK, linewidths=.35, zorder=3)
    ax.scatter(pts[col == 1, 0], pts[col == 1, 1], s=9, marker="^", c=INK, zorder=4)
ax.set_xlim(15, 735); ax.set_ylim(492, 8); ax.axis("off")
save(fig, "tmgnn").save(f"{OUT}/tmgnn.webp", quality=88); print("tmgnn")
