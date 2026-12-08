"""Build the matching-game image pool (static/game/*.webp + rounds.json).

Round types
  near: query = focal fish in a 'Near other Picasso triggerfish' frame; distractors include the
        other triggerfish detected in that same frame (guaranteed to be a different individual).
  reid: query/answer from one individual in reid_dataset; distractors are other individuals from
        the same site.
The answer is always the same individual filmed >= 10 s apart.
Inputs: $GAME_WORK/detections.json + frames (from extract_game_frames.py); reid_dataset on RFS.
"""
import csv, hashlib, json, os, random
from pathlib import Path
import cv2

random.seed(7)
ROOT = Path("/Volumes/RFS/Triggerfish Navigation/fish_in_the_wild")
WORK = Path(os.environ.get("GAME_WORK", "game_work"))
OUT = Path(__file__).resolve().parents[1] / "static/game"
OUT.mkdir(parents=True, exist_ok=True)
for f in OUT.glob("*.webp"):
    f.unlink()

VIDEO_ID = {"GX020083": "wild_15", "GX030083": "wild_15", "GX020703": "wild_01", "GX010002": "wild_02",
            "GX020002": "wild_02", "GX010001": "wild_03", "GX020001": "wild_03", "GX010745": "wild_05",
            "GX020745": "wild_05", "GX020041": "wild_06"}
GOOD_NEAR = [0, 4, 8, 23, 31, 35, 42, 62, 64, 73]   # hand-checked: the other detection really is a triggerfish
S = 224

CCW_VIDEOS = {"GX010001", "GX020001"}   # portrait proxies that need a counter-clockwise turn (Theresa's camera)


def upright(c, video):
    if video in CCW_VIDEOS:
        return cv2.rotate(c, cv2.ROTATE_90_COUNTERCLOCKWISE)
    return cv2.rotate(c, cv2.ROTATE_90_CLOCKWISE)


def crop(im, b, pad=1.35, video=""):
    cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    s = max(b[2] - b[0], b[3] - b[1]) * pad / 2
    H, W = im.shape[:2]
    s = min(s, min(H, W) / 2)          # keep the square inside the frame: shift rather than pad
    x0 = int(min(max(cx - s, 0), W - 2 * s)); y0 = int(min(max(cy - s, 0), H - 2 * s))
    c = im[y0:y0 + int(2 * s), x0:x0 + int(2 * s)]
    if im.shape[1] < im.shape[0]:
        c = upright(c, video)
    return cv2.resize(c, (S, S), interpolation=cv2.INTER_AREA if c.shape[0] > S else cv2.INTER_CUBIC)

def save(img):
    name = hashlib.sha1(img.tobytes()).hexdigest()[:10] + ".webp"
    cv2.imwrite(str(OUT / name), img, [cv2.IMWRITE_WEBP_QUALITY, 82])
    return name

# reid_dataset frames by identity (single-detection frames only, so the box is the focal fish)
reid = {}
for r in csv.DictReader(open(ROOT / "reid_dataset/metadata.csv")):
    side = max(float(r["bbox_x2"]) - float(r["bbox_x1"]), float(r["bbox_y2"]) - float(r["bbox_y1"]))
    if r["n_detections"] == "1" and float(r["det_confidence"]) >= 0.8 and side >= 80:
        reid.setdefault(r["fish_num"], []).append(r)
site_of = {k: v[0]["site"] for k, v in reid.items()}

def reid_crop(r):
    im = cv2.imread(str(ROOT / "reid_dataset" / r["filepath"]))
    return crop(im, [float(r[k]) for k in ("bbox_x1", "bbox_y1", "bbox_x2", "bbox_y2")], video=r["video_id"])

def reid_far(fid, t_sec=None, video=None, k=1):
    """k frames of identity fid, >= 10 s from (video, t_sec) when given."""
    pool = [r for r in reid[fid] if video is None or r["video_id"] != video
            or abs(float(r["timestamp_sec"]) - t_sec) >= 10]
    return random.sample(pool, k)

def others(fid, k):
    same_site = [i for i in reid if i != fid and site_of[i] == site_of[fid]]
    return [reid_crop(reid_far(i)[0]) for i in random.sample(same_site, k)]

rounds = []
items = json.load(open(WORK / "detections.json"))
for idx in GOOD_NEAR:
    it = items[idx]
    vid = Path(it["video"]).name
    fid = VIDEO_ID[vid]
    im = cv2.imread(str(WORK / "frames" / it["file"]))
    q = crop(im, it["box"], video=vid)
    near = [crop(im, d, video=vid) for d in it["others"][:1]]
    ans = reid_crop(reid_far(fid, it["frame"] / 29.97, vid)[0])
    cands = [ans] + near + others(fid, 3 - len(near))
    rounds.append({"t": "near", "q": save(q), "c": [save(c) for c in cands], "a": 0})

for fid in sorted(reid):
    if fid in VIDEO_ID.values() or len(reid[fid]) < 4:
        continue
    r1 = random.choice(reid[fid])
    r2 = reid_far(fid, float(r1["timestamp_sec"]), r1["video_id"])[0]
    cands = [reid_crop(r2)] + others(fid, 3)
    rounds.append({"t": "reid", "q": save(reid_crop(r1)), "c": [save(c) for c in cands], "a": 0})

json.dump(rounds, open(OUT / "rounds.json", "w"), separators=(",", ":"))
print(len(rounds), "rounds,", len(list(OUT.glob('*.webp'))), "images,",
      sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, "KB")
