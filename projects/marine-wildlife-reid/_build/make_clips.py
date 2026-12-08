"""Render the page's video clips from the 1080p30 proxies + tracklets on RFS.

Sources are short local chunks (the RFS proxies are 1.5 GB each), made with e.g.
  ffmpeg -ss <frame/29.97> -i <proxy.mp4> -frames:v 450 -an -c:v libx264 -crf 14 chunk.mp4
or, for GX020002, the first 100 s copied with -c copy (starts at frame 0).
Usage: python make_clips.py <chunk_dir>
Output: ../static/videos/*.mp4 (+ .jpg posters). H.264, muted, faststart.
"""
import csv, subprocess, sys
from pathlib import Path
import cv2
import numpy as np

CH = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[1] / "static/videos"
OUT.mkdir(parents=True, exist_ok=True)
ANN = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild/annotations")
GX2 = ANN / "Maldives/2024_02_14/AM/James/Left/GX020002"
BOX = (102, 209, 255)  # BGR of #ffd166


def load_track(path):
    return {int(r["proxy_frame"]): r for r in csv.DictReader(open(path))}


def rle_decode(runs, shape):
    flat = np.zeros(int(np.prod(shape)), dtype=bool)
    ends = np.cumsum(runs); starts = ends - runs
    for s, e in zip(starts[1::2], ends[1::2]):
        flat[s:e] = True
    return flat.reshape(shape)


class Source:
    """Frames of a chunk, indexed by proxy frame number; rotated upright if stored portrait."""

    def __init__(self, path, first_frame, ccw=False):
        self.cap, self.first, self.cache, self.ccw = cv2.VideoCapture(str(path)), first_frame, {}, ccw
        self.pos = first_frame
        self.frame(first_frame)  # sets self.rot

    def frame(self, f):
        if f in self.cache:
            return self.cache[f]
        if f != self.pos:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, f - self.first); self.pos = f
        ok, im = self.cap.read(); self.pos += 1
        assert ok, f
        self.rot = im.shape[0] > im.shape[1]
        if self.rot:
            im = cv2.rotate(im, cv2.ROTATE_90_COUNTERCLOCKWISE if self.ccw else cv2.ROTATE_90_CLOCKWISE)
        self.cache = {f: im}
        return im

    def box(self, r):
        """Track row -> (x0, y0, x1, y1) in upright coordinates."""
        x0, y0, x1, y1 = (float(r[k]) for k in ("x0", "y0", "x1", "y1"))
        if self.rot and self.ccw:  # 608x1080 portrait proxy rotated counter-clockwise
            return y0, 607 - x1, y1, 607 - x0
        if self.rot:  # 1080-tall portrait proxy rotated clockwise
            return 1079 - y1, x0, 1079 - y0, x1
        return x0, y0, x1, y1


def rounded_box(im, b, label=None, colour=BOX, t=2):
    x0, y0, x1, y1 = map(int, b); r = 6
    for p, q in (((x0 + r, y0), (x1 - r, y0)), ((x0 + r, y1), (x1 - r, y1)),
                 ((x0, y0 + r), (x0, y1 - r)), ((x1, y0 + r), (x1, y1 - r))):
        cv2.line(im, p, q, colour, t, cv2.LINE_AA)
    for c, a in (((x0 + r, y0 + r), 180), ((x1 - r, y0 + r), 270), ((x1 - r, y1 - r), 0), ((x0 + r, y1 - r), 90)):
        cv2.ellipse(im, c, (r, r), a, 0, 90, colour, t, cv2.LINE_AA)
    if label:
        (w, h), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        cv2.rectangle(im, (x0, y0 - h - 10), (x0 + w + 10, y0 - 2), colour, -1)
        cv2.putText(im, label, (x0 + 5, y0 - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (40, 30, 20), 1, cv2.LINE_AA)


class Writer:
    def __init__(self, name, size, crf=27):
        self.name, (w, h) = name, size
        self.p = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
                                   "-s", f"{w}x{h}", "-r", "29.97", "-i", "-", "-an", "-c:v", "libx264",
                                   "-preset", "slow", "-crf", str(crf), "-pix_fmt", "yuv420p",
                                   "-movflags", "+faststart", str(OUT / f"{name}.mp4")], stdin=subprocess.PIPE)
        self.n = 0

    def write(self, im):
        if self.n == 0:
            cv2.imwrite(str(OUT / f"{self.name}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 80])
        self.p.stdin.write(np.ascontiguousarray(im).tobytes()); self.n += 1

    def close(self):
        self.p.stdin.close(); self.p.wait()
        print(self.name, self.n, "frames", (OUT / f"{self.name}.mp4").stat().st_size // 1024, "KB")


def smooth(xs, k=21):
    xs = np.asarray(xs, float); pad = k // 2
    ker = np.ones(k) / k
    return np.convolve(np.pad(xs, pad, mode="edge"), ker, mode="valid")


def follow_path(src, track, frames, size_mult=3.2):
    """Smoothed centre + crop half-height per frame (only frames with good presence anchor it)."""
    good = [f for f in frames if f in track and float(track[f]["presence_logit"]) > 0.5]
    cx, cy, hh = [], [], []
    for f in frames:
        g = min(good, key=lambda q: abs(q - f))
        x0, y0, x1, y1 = src.box(track[g])
        cx.append((x0 + x1) / 2); cy.append((y0 + y1) / 2); hh.append(max(x1 - x0, (y1 - y0) * 16 / 9) / 2)
    s = np.median(hh) * size_mult * 9 / 16
    return smooth(cx), smooth(cy), np.full(len(frames), s)


def crop16x9(im, cx, cy, hh, W, H):
    """Crop a 16:9 window of half-height hh centred at (cx, cy), clamped inside the frame."""
    Hs, Ws = im.shape[:2]
    hh = min(hh, Hs / 2, Ws * 9 / 32); hw = hh * 16 / 9
    cx = min(max(cx, hw), Ws - hw); cy = min(max(cy, hh), Hs - hh)
    M = np.float32([[W / (2 * hw), 0, -(cx - hw) * W / (2 * hw)], [0, H / (2 * hh), -(cy - hh) * H / (2 * hh)]])
    return cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_CUBIC)


def ease(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- GX020002 clips
gx = CH / "gx020002_0-100s.mp4"
tedi = load_track(GX2 / "tracking_tedi/tracklet.csv")
W, H = 1080, 608

# 1. hero: two triggerfish together, no overlay
src = Source(gx, 0); w = Writer("hero", (W, H), crf=28)
for f in range(2650, 2887):
    w.write(src.frame(f))
w.close()

# 2. identity switch: RT-DETR-backed track jumps to the neighbour (frames 2585-2588); slow-motion through it
src = Source(gx, 0); w = Writer("id_switch", (W, H))
for f in range(2530, 2631):
    im = src.frame(f).copy()
    if f in tedi:
        rounded_box(im, src.box(tedi[f]), "track 1")
    for _ in range(4 if 2576 <= f <= 2596 else 1):
        w.write(im)
w.close()

# 3. occlusion: the fish swims behind a coral head (annotated Out of view 32973-33009); the tracker
#    drops it at 32968 and only picks it up again at 33018. Box shown while the tracker reports the fish.
occ = load_track(GX2 / "tracking_rosie/tracklet.csv")
src = Source(CH / "chunk_GX020002_32880.mp4", 32880); w = Writer("occlusion", (W, H))
for f in range(32905, 33070):
    im = src.frame(f).copy()
    if f in occ and float(occ[f]["presence_logit"]) > 0.5:
        rounded_box(im, src.box(occ[f]), "track 1")
    elif 32940 < f < 33018:
        cv2.putText(im, "track lost", (24, 44), cv2.FONT_HERSHEY_SIMPLEX, 0.9, BOX, 2, cv2.LINE_AA)
    w.write(im)
w.close()

# 4. sediment plume: the box latches onto the sand cloud the fish blows while foraging
src = Source(gx, 0); w = Writer("plume", (W, H))
for f in range(575, 645):
    im = src.frame(f).copy()
    if f in tedi:
        rounded_box(im, src.box(tedi[f]), "track 1")
    w.write(im)
w.close()

# 5. chase / interaction with box
src = Source(gx, 0); w = Writer("interaction", (W, H))
for f in range(2270, 2480):
    im = src.frame(f).copy()
    if f in tedi and float(tedi[f]["presence_logit"]) > 0.5:
        rounded_box(im, src.box(tedi[f]), "track 1")
    w.write(im)
w.close()

# 6. raw -> zoom -> stabilised follow
src = Source(gx, 0); frames = list(range(1225, 1555))
cx, cy, hh = follow_path(src, tedi, frames, 3.0)
w = Writer("follow", (W, H))
for i, f in enumerate(frames):
    im = src.frame(f)
    a = ease((i - 40) / 50)
    full_cx, full_cy, full_hh = im.shape[1] / 2, im.shape[0] / 2, im.shape[0] / 2
    out = crop16x9(im, full_cx + a * (cx[i] - full_cx), full_cy + a * (cy[i] - full_cy),
                   full_hh * (hh[i] / full_hh) ** a, W, H)
    w.write(out)
w.close()

# 7. four stabilised fish side by side (different individuals/videos)
GRID = [("chunk_GX020002_21027.mp4", 21027, "Maldives/2024_02_14/AM/James/Left/GX020002"),
        ("chunk_GX010001_34701.mp4", 34701, "Maldives/2024_02_14/AM/Theresa/Left/GX010001"),
        ("chunk_GX010083_8501.mp4", 8501, "Lizard/2024_02_29/AM1/Valerio/Left/GX010083"),
        ("chunk_GX020745_7558.mp4", 7558, "Maldives/2024_02_20/AM2/Cait/Left/GX020745")]
T = 300; tile = (480, 270)
tiles = []
for fn, start, rel in GRID:
    tr = load_track(ANN / rel / "tracking_rosie/tracklet.csv")
    s = Source(CH / fn, start, ccw="Theresa" in rel); fr = list(range(start + 30, start + 30 + T))
    x, y, h = follow_path(s, tr, fr, 2.6)
    tiles.append([crop16x9(s.frame(f), x[i], y[i], h[i], *tile) for i, f in enumerate(fr)])
w = Writer("follow_grid", (tile[0] * 2 + 6, tile[1] * 2 + 6))
for i in range(T):
    canvas = np.full((tile[1] * 2 + 6, tile[0] * 2 + 6, 3), 244, np.uint8)  # site background
    for k, t in enumerate(tiles):
        r, c = divmod(k, 2)
        canvas[r * (tile[1] + 6):r * (tile[1] + 6) + tile[1], c * (tile[0] + 6):c * (tile[0] + 6) + tile[0]] = t[i]
    w.write(canvas)
w.close()
