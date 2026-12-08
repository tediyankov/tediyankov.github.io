"""Example images for the method diagram: one reef frame (with box), its box crop and
black-/mean-filled mask crops, from a SAM2-tracked frame (Theresa GX010001, wild_03)."""
import csv, subprocess, sys
from pathlib import Path
import cv2
import numpy as np

ROOT = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild")
REL = "Maldives/2024_02_14/AM/Theresa/Left/GX010001"
F = int(sys.argv[2]) if len(sys.argv) > 2 else 24832
WORK = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[1] / "static/images/method"; OUT.mkdir(parents=True, exist_ok=True)

png = WORK / f"cut_{F}.png"
if not png.exists():
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{F / 29.97002997:.4f}", "-i",
                    str(ROOT / "compressed_videos" / f"{REL}.mp4"), "-frames:v", "1", str(png)], check=True)
im = cv2.imread(str(png))
z = np.load(ROOT / "annotations" / REL / "tracking_rosie/masks.npz")
runs = z[f"m{F}"]; flat = np.zeros(im.shape[0] * im.shape[1], bool); e = np.cumsum(runs); s = e - runs
for a, b in zip(s[1::2], e[1::2]): flat[a:b] = True
m = flat.reshape(im.shape[:2]).astype(np.uint8)
im, m = cv2.rotate(im, cv2.ROTATE_90_COUNTERCLOCKWISE), cv2.rotate(m, cv2.ROTATE_90_COUNTERCLOCKWISE)
ys, xs = np.nonzero(m); x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()

frame = im.copy()
cv2.rectangle(frame, (int(x0) - 6, int(y0) - 6), (int(x1) + 6, int(y1) + 6), (102, 209, 255), 3, cv2.LINE_AA)
cv2.imwrite(str(OUT / "frame.webp"), cv2.resize(frame, (640, 360), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 82])

cx, cy, h = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0) * 0.62
sl = (slice(int(cy - h), int(cy + h)), slice(int(cx - h), int(cx + h)))
crop, mc = im[sl], m[sl][..., None].astype(bool)
mean = crop.reshape(-1, 3).mean(0)
for name, img in (("box", crop), ("mask_black", np.where(mc, crop, 0)), ("mask_mean", np.where(mc, crop, mean))):
    cv2.imwrite(str(OUT / f"{name}.webp"), cv2.resize(img.astype(np.uint8), (224, 224), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_WEBP_QUALITY, 85])
print("ok", OUT)
