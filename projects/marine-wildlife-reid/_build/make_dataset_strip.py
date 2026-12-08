"""Six example crops per dataset (lab, wild, background) -> static/images/datasets/*.webp"""
import csv, glob, random
from pathlib import Path
import cv2
from ultralytics import RTDETR

random.seed(3)
OUT = Path(__file__).resolve().parents[1] / "static/images/datasets"; OUT.mkdir(parents=True, exist_ok=True)
RFS = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild")
model = RTDETR(str(RFS / "models/RTDETR_aq_and_wild.pt"))
S = 240

def square(im, b, pad=1.3):
    H, W = im.shape[:2]; cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    s = min(max(b[2] - b[0], b[3] - b[1]) * pad / 2, min(H, W) / 2)
    x0 = int(min(max(cx - s, 0), W - 2 * s)); y0 = int(min(max(cy - s, 0), H - 2 * s))
    return cv2.resize(im[y0:y0 + int(2 * s), x0:x0 + int(2 * s)], (S, S), interpolation=cv2.INTER_AREA)

def save(name, im):
    cv2.imwrite(str(OUT / name), im, [cv2.IMWRITE_WEBP_QUALITY, 82])

# lab: uncropped frames, one per fish -> detect and crop
for k, f in enumerate(sorted(glob.glob(str(Path.home() / "Downloads/original_lab_examples/images/*.jpg")))):
    im = cv2.imread(f); r = model.predict(im, verbose=False, device="mps")[0]
    b = r.boxes.xyxy[r.boxes.conf.argmax()].tolist()
    save(f"lab_{k + 1}.webp", square(im, b))

# wild: one confident, large frame for six individuals
rows = {}
for r in csv.DictReader(open(RFS / "reid_dataset/metadata.csv")):
    side = float(r["bbox_x2"]) - float(r["bbox_x1"])
    if r["n_detections"] == "1" and side > 140:
        rows.setdefault(r["fish_num"], []).append(r)
for k, fid in enumerate(sorted(rows, key=lambda k: -len(rows[k]))[:6]):
    r = max(rows[fid], key=lambda r: float(r["det_confidence"]))
    im = cv2.imread(str(RFS / "reid_dataset" / r["filepath"]))
    c = square(im, [float(r[x]) for x in ("bbox_x1", "bbox_y1", "bbox_x2", "bbox_y2")])
    if im.shape[1] < im.shape[0]:
        c = cv2.rotate(c, cv2.ROTATE_90_COUNTERCLOCKWISE if r["video_id"] in ("GX010001", "GX020001") else cv2.ROTATE_90_CLOCKWISE)
    save(f"wild_{k + 1}.webp", c)

# background variation: already square bbox crops; one per fish, six fish
bg = Path("/Volumes/RFS/triggerfish_individual_id/Datasets/background_experiment/images")
for k, fid in enumerate([46, 49, 56, 60, 62, 64]):
    f = random.choice(sorted(bg.glob(f"fish_{fid}_*.jpg")))
    save(f"bg_{k + 1}.webp", cv2.resize(cv2.imread(str(f)), (S, S), interpolation=cv2.INTER_AREA))
print("ok")
