"""Cut out the shearwater illustrations (flood-fill the light background from the image border)
and save them as transparent webp accents in static/images/birds/ (the tm-gnn page uses them from here too)."""
import numpy as np, os, shutil
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
H = os.path.dirname(os.path.abspath(__file__)); SRC = f"{H}/src"; OUT = f"{H}/../static/images/birds"

def cut(name, out, neutral_tol=18, light=200, flip=False, maxw=700):
    im = Image.open(f"{SRC}/{name}").convert("RGBA")
    a = np.asarray(im).astype(int)
    rgb = a[..., :3]
    if a[..., 3].min() < 250:            # already transparent
        alpha = a[..., 3]
    else:
        sat = rgb.max(-1) - rgb.min(-1)
        bgish = (sat < neutral_tol) & (rgb.min(-1) > light)
        lab, _ = ndi.label(bgish)
        border = np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])
        bg = np.isin(lab, border[border > 0])
        bg = ndi.binary_opening(bg, iterations=1)
        alpha = np.where(bg, 0, 255).astype(np.uint8)
        alpha = np.asarray(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.8)))
    out_im = np.dstack([rgb, alpha]).astype(np.uint8)
    im = Image.fromarray(out_im, "RGBA")
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox())
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if im.width > maxw: im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
    im.save(f"{OUT}/{out}.webp", quality=88, method=6)
    print(out, im.size)

os.makedirs(OUT, exist_ok=True)
cut("10.jpg", "glide-dark")          # long-winged dark glide (field-guide)
cut("11.png", "bank")                # banking bird, brown
cut("12.jpg", "soar", light=190)     # grey/white soaring (checkerboard bg)
cut("13.jpg", "flap")                # wings up
cut("14.png", "standing")            # standing portrait
# watercolour + photo are used as full images
Image.open(f"{SRC}/8.webp").convert("RGB").save(f"{OUT}/watercolour.webp", quality=84, method=6)
Image.open(f"{SRC}/9.jpg").convert("RGB").save(f"{OUT}/photo.webp", quality=84, method=6)

# report figures used on the pages (extracted from the report PDF into _build/fig by hand)
from PIL import Image as I
F = f"{H}/fig"; O = f"{H}/../static/images/fig"; os.makedirs(O, exist_ok=True)
f3 = I.open(f"{F}/fig3_network.png").convert("RGB")
f3.crop((12, 70, 476, 1045)).save(f"{O}/fixes.webp", quality=86)
f3.crop((490, 70, 954, 1045)).save(f"{O}/patches.webp", quality=86)
I.open(f"{F}/fig5_diag.png").convert("RGB").save(f"{O}/diagnostics.webp", quality=88)
