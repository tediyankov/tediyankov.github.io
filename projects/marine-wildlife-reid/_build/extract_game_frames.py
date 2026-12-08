"""Sample frames of tracked focal fish during 'Near other Picasso triggerfish' intervals,
run RT-DETR on them, and save full frames + detections for building the matching game.
Output (local, not committed): $GAME_WORK/frames/*.jpg and detections.json
"""
import csv, glob, json, os, subprocess, sys
from pathlib import Path

ROOT = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild")
WORK = Path(os.environ.get("GAME_WORK", "game_work")); (WORK / "frames").mkdir(parents=True, exist_ok=True)
MIN_GAP, PER_VIDEO = 90, 10

items = []
for p in sorted(glob.glob(str(ROOT / "annotations/*/*/*/*/*/*/tracking_*/tracklet.csv"))):
    d = Path(p).parent.parent
    rows = list(csv.DictReader(open(p)))
    if len(rows) < 1000:
        continue
    T = {int(r["proxy_frame"]): r for r in rows}
    ivs = []
    for b in glob.glob(str(d / "behaviours_*.csv")):
        ivs += [(int(r["start_frame"]), int(r["end_frame"])) for r in csv.DictReader(open(b))
                if r["behaviour"].startswith("Near other")]
    picks = []
    for s, e in sorted(ivs):
        for f in range(s, e + 1, 15):
            r = T.get(f)
            if not r or float(r["presence_logit"]) < 1.5 or float(r["appearance_sim"]) < 0.85:
                continue
            if int(r["area_px"]) < 2500:
                continue
            if all(abs(f - q) >= MIN_GAP for q in picks):
                picks.append(f)
    rel = d.relative_to(ROOT / "annotations")
    site_date_sess_diver = rel.parts[:-2]
    vid = ROOT / "compressed_videos" / Path(*site_date_sess_diver) / rel.parts[-2] / f"{rel.parts[-1]}.mp4"
    if not vid.exists():
        print("missing video", vid); continue
    step = max(1, len(picks) // PER_VIDEO)
    for f in picks[::step][:PER_VIDEO]:
        r = T[f]
        name = f"{str(rel).replace('/', '_')}_{Path(p).parent.name}_{f}.jpg"
        out = WORK / "frames" / name
        if not out.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{f / 29.97002997:.4f}", "-i", str(vid),
                            "-frames:v", "1", "-q:v", "2", str(out)], check=True)
        items.append(dict(file=name, video=str(rel), track=Path(p).parent.name, frame=f,
                          box=[float(r[k]) for k in ("x0", "y0", "x1", "y1")]))
    print(len(picks), "near-other picks ->", min(len(picks), PER_VIDEO), rel, flush=True)

from ultralytics import RTDETR
model = RTDETR(str(ROOT / "models/RTDETR_aq_and_wild.pt"))
for it in items:
    res = model.predict(str(WORK / "frames" / it["file"]), conf=0.4, verbose=False, device="mps")[0]
    it["dets"] = [[*map(float, b), float(c)] for b, c in zip(res.boxes.xyxy.tolist(), res.boxes.conf.tolist())]
json.dump(items, open(WORK / "detections.json", "w"), indent=1)
print("frames:", len(items), "with >=2 fish:", sum(len(i["dets"]) >= 2 for i in items))
