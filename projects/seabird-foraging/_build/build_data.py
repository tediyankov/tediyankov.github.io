"""Build the JSON data used by the seabird-foraging and tm-gnn project pages.

Inputs live outside the repo (OneDrive project export + raw GPS tracks), so this is run by hand:
    python3 _build/build_data.py
Outputs: static/data/{map,network,flock,game,resil,layers}.json. The tm-gnn page reads map, network and layers from here.

Map projection (shared with page JS): x = (lon - LON0) * cos(54.5°) * K,  y = (LAT1 - lat) * K.
GPS tracks are subsampled and rounded to ~1 km before export.
"""
import json, os, shutil
import numpy as np, pandas as pd, geopandas as gpd
from shapely.geometry import box, Point
from scipy.spatial import cKDTree

H = os.path.dirname(os.path.abspath(__file__))
OUT = f"{H}/../static/data"; 
ROOT = "/Users/teddyyankov/Library/CloudStorage/OneDrive-Nexus365/Intelligent Earth/mini-projects/seabird-network-resilience"
S = f"{ROOT}/seabird-export"
TRACKS = f"{ROOT}/data/processed/processed_tracks_hmm.csv"
LAND = os.path.expanduser("~/.local/share/cartopy/shapefiles/natural_earth/physical/ne_10m_land.shp")
CACHE = "/private/tmp/claude-501/s/262800579422/scratchpad/sb/tracks.parquet"

LON0, LON1, LAT0, LAT1, K = -14.8, -2.4, 47.6, 61.1, 50.0
CS = np.cos(np.radians(54.5))
def px(lon, lat): return (np.asarray(lon) - LON0) * CS * K, (LAT1 - np.asarray(lat)) * K
W, Hh = (LON1 - LON0) * CS * K, (LAT1 - LAT0) * K
NAMES = {"colony_sk": "Skomer", "colony_skok": "Skokholm", "colony_ram": "Ramsey", "colony_lun": "Lundy",
         "colony_cp": "Copeland", "colony_rum": "Rùm", "colony_kilda": "St Kilda"}
r1 = lambda v: round(float(v), 1)

def geom_path(g, tol):
    g = g.simplify(tol, preserve_topology=True)
    polys = [g] if g.geom_type == "Polygon" else list(getattr(g, "geoms", []))
    out = []
    for p in polys:
        if p.is_empty or p.geom_type != "Polygon" or p.area < tol * tol * 4: continue
        for ring in [p.exterior, *p.interiors]:
            x, y = px(*np.asarray(ring.coords).T)
            out.append("M" + "L".join(f"{a:.1f},{b:.1f}" for a, b in zip(x, y)) + "Z")
    return "".join(out)

os.makedirs(OUT, exist_ok=True)

# ── nodes, importance, MPA membership ──────────────────────────────
nodes = pd.read_csv(f"{S}/network/nodes.csv")
ni = pd.read_csv(f"{S}/models/resilience_results/node_importance.csv")
ni["pct"] = ni.delta_mfc_rel * 100
ni = ni.sort_values("pct", ascending=False).reset_index(drop=True); ni["rank"] = ni.index + 1
nodes = nodes.merge(ni[["node_id", "pct", "rank", "n_context_edges_removed"]], on="node_id", how="left")
mpa = gpd.read_file(f"{S}/network/mpa_analysis/mpa_union.shp")
mpa_u = mpa.union_all() if hasattr(mpa, "union_all") else mpa.unary_union
nodes["mpa"] = [mpa_u.contains(Point(a, b)) for a, b in zip(nodes.node_lon, nodes.node_lat)]
print("nodes in MPA:", nodes.mpa.sum(), "colonies:", nodes[nodes.node_type == "colony"].mpa.sum())
ID = {n: i for i, n in enumerate(nodes.node_id)}
X, Y = px(nodes.node_lon, nodes.node_lat)

land = gpd.read_file(LAND, bbox=(LON0 - 1, LAT0 - 1, LON1 + 1, LAT1 + 1))
land_g = gpd.clip(land, box(LON0 - .5, LAT0 - .5, LON1 + .5, LAT1 + .5)).union_all()
mapj = {
    "w": r1(W), "h": r1(Hh), "lon0": LON0, "lat1": LAT1, "k": K, "cs": CS,
    "land": geom_path(land_g, 0.012),
    "mpa": geom_path(gpd.clip(mpa, box(LON0, LAT0, LON1, LAT1)).union_all(), 0.03),
    "nodes": [{"id": r.node_id, "x": r1(X[i]), "y": r1(Y[i]), "c": int(r.node_type == "colony"),
               "name": NAMES.get(r.node_id, "Patch " + r.node_id.split("_")[1]),
               "fixes": int(r.n_fixes), "mpa": int(r.mpa),
               **({"imp": round(r.pct, 3), "rank": int(r["rank"]), "em": int(r.n_context_edges_removed)} if r.node_type != "colony" else {})}
              for i, r in nodes.iterrows()],
}
print("land path chars", len(mapj["land"]), "mpa", len(mapj["mpa"]))

# ── temporal network: monthly snapshots ───────────────────────────
e = pd.read_csv(f"{S}/network/edges_temporal.csv")
e["m"] = e.date.str[:7]
e["a"] = e.node_i.map(ID); e["b"] = e.node_j.map(ID)
e["lo"] = e[["a", "b"]].min(1); e["hi"] = e[["a", "b"]].max(1)
months = sorted(e.m.unique())
snaps = []
for m in months:
    s = e[e.m == m].groupby(["lo", "hi"]).weight.sum().reset_index()
    snaps.append([int(v) for ab in zip(s.lo, s.hi) for v in ab])
pairs = e.drop_duplicates(["m", "lo", "hi"]).groupby(["lo", "hi"]).size().reset_index(name="n")
net = {"months": months, "edges_per_month": [int((e.m == m).sum()) for m in months],
       "snaps": snaps, "flat": [[int(a), int(b), int(n)] for a, b, n in zip(pairs.lo, pairs.hi, pairs.n)],
       "n_edges": int(len(e))}

# ── resilience experiments ────────────────────────────────────────
ei = pd.read_csv(f"{S}/models/resilience_results/edge_importance.csv")
at = pd.read_csv(f"{S}/models/resilience_results/attribute_sensitivity.csv")
resil = {
    "exp2": [{"i": ID[a], "j": ID[b], "p": int(p), "d": round(d * 100, 4)} for a, b, p, d in
             zip(ei.node_i, ei.node_j, ei.persistence_months, ei.delta_mfc_rel)],
    "exp3": {lab: [[0, 0]] + [[float(s), round(d * 100, 3)] for s, d in zip(g.delta_std, g.delta_mfc_rel)]
             for lab, g in at.groupby("covariate_label", sort=False)},
}

# ── raw tracks → site visits ──────────────────────────────────────
d = pd.read_parquet(CACHE) if os.path.exists(CACHE) else pd.read_csv(
    TRACKS, usecols=["track_id", "colony", "ring", "datetime", "lon", "lat", "trip_id", "track_trip_id", "behaviour", "out", "distance_from_home_km"])
patches = nodes[nodes.node_type == "foraging_patch"]
pidx = patches.index.values
P = np.c_[patches.node_lon * CS * 111.32, patches.node_lat * 110.57]
tree = cKDTree(P)
f = (d.behaviour == "Foraging").values
dist, j = tree.query(np.c_[d.lon[f] * CS * 111.32, d.lat[f] * 110.57])
site = np.full(len(d), -1); fi = np.where(f)[0]
site[fi[dist <= 20]] = pidx[j[dist <= 20]]
d["site"] = site
# time: rows are 5-min steps within a track; anchor so that the first date ends at midnight
d["date"] = pd.to_datetime(d.datetime)
g = d.groupby("track_id")
first = g.date.transform("min"); nfirst = d.groupby(["track_id", "date"]).lon.transform("size").where(d.date == first)
nfirst = nfirst.groupby(d.track_id).transform("max")
d["i"] = g.cumcount()
d["t"] = first + pd.to_timedelta(1, "D") - pd.to_timedelta(nfirst * 5, "min") + pd.to_timedelta(d.i * 5, "min")

COL = {k.split("_")[1]: ID[k] for k in NAMES}

def visits(s):
    s = s[s >= 0]; return list(s[s.ne(s.shift())])

# ── flock replay: late July 2011, four colonies ───────────────────
fl = d[(d.datetime >= "2011-07-23") & (d.datetime <= "2011-07-31")].copy()
t0 = fl.t.min()
flock = {"t0": str(t0), "colonies": sorted(fl.colony.unique().tolist()), "birds": []}
for tid, b in fl.groupby("track_id"):
    b = b.iloc[::6]  # 30 min
    xs, ys = px(b.lon.round(2), b.lat.round(2))
    hrs = ((b.t - t0).dt.total_seconds() / 3600).round(1)
    flock["birds"].append({"c": COL[b.colony.iloc[0]],
                           "p": [[r1(a), r1(c), float(h), int(s)] for a, c, h, s in zip(xs, ys, hrs, b.site)]})
flock["hours"] = float(max(p[-1][2] for p in [bb["p"] for bb in flock["birds"]]))
print("flock birds", len(flock["birds"]))

# ── game rounds ───────────────────────────────────────────────────
trips = d[d.track_trip_id.notna()].groupby("track_trip_id")
info = []
for tt, b in trips:
    v = visits(b.site)
    info.append((tt, b.colony.iloc[0], b.datetime.iloc[0][:4], b.date.nunique(), [COL[b.colony.iloc[0]]] + v))
trans = {}
for tt, c, y, nd, v in info:
    for a, b_ in zip(v, v[1:]): trans[(a, b_)] = trans.get((a, b_), 0) + 1
KM = np.c_[nodes.node_lon * CS * 111.32, nodes.node_lat * 110.57]
km = lambda a, b: float(np.hypot(*(KM[a] - KM[b])))
rng = np.random.default_rng(7)
cands = []
for tt, c, y, nd, v in info:
    if len(v) < 4 or nd > 6: continue
    own = {}
    for a, b_ in zip(v, v[1:]): own[(a, b_)] = own.get((a, b_), 0) + 1
    for k in range(1, len(v) - 1):
        s, t = v[k], v[k + 1]
        if s == t or km(s, t) < 35: continue
        out = {b_: n - own.get((s, b_), 0) for (a, b_), n in trans.items() if a == s}
        out = {b_: n for b_, n in out.items() if n > 0 and b_ not in (s,)}
        if sum(out.values()) < 15: continue
        dst = km(s, t)
        pool = [p for p in pidx if p not in (s, t) and 0.55 * dst <= km(s, p) <= 1.7 * dst and km(t, p) > 25]
        if len(pool) < 3: continue
        dis = list(rng.choice(pool, 3, replace=False))
        opts = [t] + [int(x) for x in dis]
        guess = max(opts, key=lambda o: (out.get(o, 0), -km(s, o)))
        cands.append(dict(trip=tt, col=c, year=y, k=k, s=s, t=t, opts=opts, guess=int(guess),
                          ok=guess == t, out=out, v=v))
print("candidate rounds", len(cands), "network right", np.mean([c["ok"] for c in cands]).round(3))
# pick 8 rounds: distinct colony-years, 5 the network gets right and 3 it gets wrong (close to its base rate)
def make_round(c):
    b = trips.get_group(c["trip"]).reset_index(drop=True).iloc[::3].reset_index(drop=True)  # 15 min
    vis = []  # [site, first_idx, last_idx] on the subsampled track, -1 gaps ignored (as in visits())
    for i, s_ in enumerate(b.site.values):
        if s_ < 0: continue
        if vis and vis[-1][0] == s_: vis[-1][2] = i
        else: vis.append([s_, i, i])
    k = c["k"]  # v[0] is the colony, so patch visit k is vis[k-1] and the next one is vis[k]
    if len(vis) <= k or vis[k - 1][0] != c["s"] or vis[k][0] != c["t"]: return None
    stop, end = vis[k - 1][2], min(len(b) - 1, vis[k][2] + 4)
    if stop < 8 or end > 420: return None
    b = b.iloc[: end + 1]
    xs, ys = px(b.lon.round(2), b.lat.round(2))
    return {"col": int(COL[c["col"]]), "year": c["year"], "s": int(c["s"]), "t": int(c["t"]),
            "opts": [int(o) for o in sorted(c["opts"], key=lambda o: (X[o], Y[o]))], "guess": c["guess"],
            "out": {str(int(k_)): int(v) for k_, v in sorted(c["out"].items(), key=lambda kv: -kv[1])[:12]},
            "stop": int(stop), "pts": [[r1(a), r1(cc), int(s_)] for a, cc, s_ in zip(xs, ys, b.site)]}

rng.shuffle(cands)
rounds, seen, want = [], set(), {True: 5, False: 3}
for c in cands:
    key = (c["col"], c["year"])
    if key in seen or want[c["ok"]] == 0: continue
    r = make_round(c)
    if r is None: continue
    rounds.append(r); seen.add(key); want[c["ok"]] -= 1
    print(c["col"], c["year"], "s", c["s"], "t", c["t"], "net ok", c["ok"], "pts", len(r["pts"]), "stop", r["stop"])
    if not any(want.values()): break
order = rng.permutation(len(rounds)); rounds = [rounds[i] for i in order]

def dump(name, obj, also=False):
    with open(f"{OUT}/{name}.json", "w") as fh: json.dump(obj, fh, separators=(",", ":"), ensure_ascii=False)
    print(name, os.path.getsize(f"{OUT}/{name}.json") // 1024, "KB")
dump("map", mapj, True); dump("network", net, True); dump("resil", resil)
dump("flock", flock); dump("game", rounds)

# ── static layers for the TM-GNN multiplex view (display only: k nearest / k most similar patches) ──
cv = pd.read_csv(f"{S}/network/edges_covars_complete.csv")
chl = pd.concat([cv[["node_i", "chlorophyll_chl_node_i"]].set_axis(["n", "v"], axis=1),
                 cv[["node_j", "chlorophyll_chl_node_j"]].set_axis(["n", "v"], axis=1)]).groupby("n").v.mean()
pt = nodes[nodes.node_type == "foraging_patch"]
pi = pt.index.values
geo, chs = set(), set()
D = np.hypot(*(KM[pi][:, None, :] - KM[pi][None, :, :]).transpose(2, 0, 1))
cvals = np.log(chl.reindex(pt.node_id).values)
C = np.abs(cvals[:, None] - cvals[None, :]) + np.eye(len(pi)) * 1e9
np.fill_diagonal(D, 1e9)
for a in range(len(pi)):
    for b_ in np.argsort(D[a])[:3]: geo.add(tuple(sorted((int(pi[a]), int(pi[b_])))))
    # similar chlorophyll among patches within 400 km, so the layer is not all long lines
    cand = np.where(D[a] < 400)[0]
    for b_ in cand[np.argsort(C[a, cand])][:2]: chs.add(tuple(sorted((int(pi[a]), int(pi[b_])))))
# standardised node covariates (patches only; colonies get none, as in the model)
COV = [("bathymetry_deptho", "depth"), ("chlorophyll_chl", "chlorophyll-a"), ("chlorophyll_phyc", "phyto. carbon"),
       ("salinity_sob", "salinity"), ("temperature_thetao", "SST")]
feat = {}
for col, lab in COV:
    v = pd.concat([cv[["node_i", f"{col}_node_i"]].set_axis(["n", "v"], axis=1),
                   cv[["node_j", f"{col}_node_j"]].set_axis(["n", "v"], axis=1)]).groupby("n").v.mean()
    v = v.reindex(pt.node_id); feat[lab] = ((v - v.mean()) / v.std()).round(2).tolist()
X5 = {int(i): [None if pd.isna(feat[lab][k]) else feat[lab][k] for _, lab in COV] for k, i in enumerate(pi)}
dump("layers", {"geo": sorted(geo), "chl": sorted(chs), "cov_names": [l for _, l in COV], "cov": X5})
