"""Transparent PNG/WebP cut-outs of a real triggerfish from SAM2 track masks (decorations for the page).
Source: Theresa GX010001 (wild_03), frames with the largest, most confident masks.
"""
import csv, subprocess, sys
from pathlib import Path
import cv2
import numpy as np

ROOT = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild")
REL = "Maldives/2024_02_14/AM/Theresa/Left/GX010001"
WORK = Path(sys.argv[1]); WORK.mkdir(parents=True, exist_ok=True)
OUT = Path(__file__).resolve().parents[1] / "static/images/fish"; OUT.mkdir(parents=True, exist_ok=True)
N = int(sys.argv[2]) if len(sys.argv) > 2 else 16

def rle_decode(runs, shape):
    flat = np.zeros(int(np.prod(shape)), dtype=bool); ends = np.cumsum(runs); starts = ends - runs
    for s, e in zip(starts[1::2], ends[1::2]): flat[s:e] = True
    return flat.reshape(shape)

tr = list(csv.DictReader(open(ROOT / "annotations" / REL / "tracking_rosie/tracklet.csv")))
masks = np.load(ROOT / "annotations" / REL / "tracking_rosie/masks.npz")
cand = sorted((r for r in tr if float(r["presence_logit"]) > 5 and float(r["appearance_sim"]) > 0.9),
              key=lambda r: -float(r["area_px"]))
picks = []
for r in cand:
    f = int(r["proxy_frame"])
    if all(abs(f - p) > 300 for p in picks): picks.append(f)
    if len(picks) == N: break
for k, f in enumerate(sorted(picks)):
    jpg = WORK / f"cut_{f}.png"
    if not jpg.exists():
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{f / 29.97002997:.4f}", "-i",
                        str(ROOT / "compressed_videos" / f"{REL}.mp4"), "-frames:v", "1", str(jpg)], check=True)
    im = cv2.imread(str(jpg))
    m = rle_decode(masks[f"m{f}"], im.shape[:2]).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)           # keep the largest blob
    m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8) * 255
    m = cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)), (5, 5), 0)
    rgba = np.dstack([im, m])
    rgba = cv2.rotate(rgba, cv2.ROTATE_90_COUNTERCLOCKWISE)  # Theresa's camera is stored rotated the other way
    ys, xs = np.nonzero(rgba[..., 3] > 10)
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    s = 360 / max(rgba.shape[:2])
    rgba = cv2.resize(rgba, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    cv2.imwrite(str(OUT / f"cand_{f}.webp"), rgba, [cv2.IMWRITE_WEBP_QUALITY, 90])
    print(f, rgba.shape)


# ── more individuals: SAM 2.1 (cached locally) prompted with the detector box ──────────────
import torch
from transformers import Sam2Model, Sam2Processor
from ultralytics import RTDETR

sam = Sam2Model.from_pretrained("facebook/sam2.1-hiera-small").eval()
proc = Sam2Processor.from_pretrained("facebook/sam2.1-hiera-small")
det = RTDETR(str(ROOT / "models/RTDETR_aq_and_wild.pt"))


def sam_cutout(im, box, name):
    inp = proc(images=im[..., ::-1].copy(), input_boxes=[[box]], return_tensors="pt")
    with torch.no_grad():
        out = sam(**inp, multimask_output=False)
    m = proc.post_process_masks(out.pred_masks, inp["original_sizes"])[0][0, 0].numpy().astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2:
        return
    m = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8) * 255
    m = cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)), (5, 5), 0)
    rgba = np.dstack([im, m])
    ys, xs = np.nonzero(rgba[..., 3] > 10)
    rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    s = 360 / max(rgba.shape[:2])
    rgba = cv2.resize(rgba, None, fx=s, fy=s, interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    cv2.imwrite(str(OUT / name), rgba, [cv2.IMWRITE_WEBP_QUALITY, 90])
    print(name, rgba.shape)


# wild individuals (landscape proxies only), largest confident single-fish frame
rows = {}
for r in csv.DictReader(open(ROOT / "reid_dataset/metadata.csv")):
    if r["n_detections"] == "1" and r["image_width"] == "1920":
        rows.setdefault(r["fish_num"], []).append(r)
for fid, rs in sorted(rows.items()):
    r = max(rs, key=lambda r: (float(r["bbox_x2"]) - float(r["bbox_x1"])) * float(r["det_confidence"]))
    im = cv2.imread(str(ROOT / "reid_dataset" / r["filepath"]))
    sam_cutout(im, [float(r[k]) for k in ("bbox_x1", "bbox_y1", "bbox_x2", "bbox_y2")], f"cand_{fid}.webp")

# aquarium (background-variation) individuals
bg = Path("/volumes/RFS/triggerfish_individual_id/Datasets/background_experiment/images")
for fid in (46, 49, 53, 56, 59, 60, 62, 63, 64, 65, 66):
    f = sorted(bg.glob(f"fish_{fid}_*.jpg"))[len(list(bg.glob(f"fish_{fid}_*.jpg"))) // 2]
    im = cv2.imread(str(f))
    res = det.predict(im, verbose=False, device="mps")[0]
    if len(res.boxes):
        sam_cutout(im, res.boxes.xyxy[res.boxes.conf.argmax()].tolist(), f"cand_aq{fid}.webp")
