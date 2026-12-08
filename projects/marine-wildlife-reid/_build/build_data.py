"""Merge the three studies into static/data/results.json.

Datasets
  paper       lab + reef dataset from the ECCV paper   results_all_FINAL.csv (RoIAlign rows dropped)
  wild        fish-in-the-wild swim-throughs            old run minus broken MiewID + corrected MiewID rows
  background  aquarium background-variation set         old run minus broken MiewID + corrected MiewID rows

os = (rank1 + mAP + OSPA) / 3 is recomputed per fold (the CSV 'composite' column is (rank1+mAP)/2).
In the wild/background runs the input 'pre_cropped' is the RT-DETR box crop, so it is renamed 'rtdetr'.
Those two runs have no Co-DETR input, so they cover 108 of the paper's 120 pipelines.
'ms' is the paper run's latency for that pipeline (one GPU, consistent), used for the Pareto chart;
the wild/background latencies are confounded by job/GPU and are not used.
Usage: python build_data.py
"""
import json, pathlib
import pandas as pd

D = pathlib.Path.home() / "Downloads"
OUT = pathlib.Path(__file__).resolve().parents[1] / "static/data/results.json"
COLS = ["seg_method", "backbone", "loss", "fold", "status", "rank1", "mAP", "OSPA", "ms_per_image"]
KEY = ["seg_method", "backbone", "loss"]


def merged(old_f, fix_f):
    old, fix = pd.read_csv(old_f), pd.read_csv(fix_f)
    return pd.concat([old[old.backbone != "miewid"][COLS], fix[COLS]], ignore_index=True)


frames = {
    "paper": pd.read_csv(D / "results_all_FINAL.csv")[COLS].query("seg_method != 'roialign'"),
    "wild": merged(D / "fish_in_the_wild_results_20261201_104718/study_outputs/fish_in_the_wild/stage2_results/results_all.csv",
                   D / "results_all_wild_miew.csv"),
    "background": merged(D / "background_experiment_results/results_all.csv", D / "results_all_bg_miew.csv"),
}

out, summaries = {}, {}
for name, df in frames.items():
    df = df[df.status == "ok"].copy()
    df["seg_method"] = df.seg_method.replace({"pre_cropped": "rtdetr"})
    df["os"] = (df.rank1 + df.mAP + df.OSPA) / 3
    g = df.groupby(KEY)
    agg = g[["rank1", "mAP", "OSPA", "os"]].agg(["mean", "std"])
    agg.columns = [f"{a}_{b}" for a, b in agg.columns]
    agg["n_folds"] = g.size()
    summaries[name] = agg.reset_index()
    print(f"{name}: {len(df)} fold rows -> {len(agg)} pipelines")

ms = frames["paper"].groupby(KEY).ms_per_image.mean().rename("ms").reset_index()
for name, agg in summaries.items():
    agg = agg.merge(ms, on=KEY, how="left").round(4)
    out[name] = agg.to_dict(orient="records")
    b = agg.sort_values("os_mean").iloc[-1]
    print(f"  best {name}: {b.seg_method} + {b.backbone} + {b.loss} = {b.os_mean:.3f} ± {b.os_std:.3f}")

# Mean over the three datasets, for the pipelines all three share.
m = summaries["paper"][KEY + ["os_mean"]].rename(columns={"os_mean": "paper"})
for name in ("wild", "background"):
    m = m.merge(summaries[name][KEY + ["os_mean"]].rename(columns={"os_mean": name}), on=KEY)
m["os_mean"] = m[["paper", "wild", "background"]].mean(axis=1)
m = m.merge(ms, on=KEY, how="left").round(4).sort_values("os_mean", ascending=False)
out["mean"] = m.to_dict(orient="records")
print(f"mean over datasets: {len(m)} shared pipelines; top 5:")
print(m.head(5).to_string(index=False))

OUT.write_text(json.dumps(out, separators=(",", ":")))
print("wrote", OUT, OUT.stat().st_size // 1024, "KB")
