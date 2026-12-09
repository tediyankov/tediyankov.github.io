"""Crop notebook figures and outreach images into web assets.

Figures come from the executed tutorial notebook (2_0_monitoring_coastal_water_quality_with_ml_final).
Usage: python make_assets.py <dir with cNNN.png figures extracted from the notebook>
"""
import sys, pathlib
from PIL import Image

FIG = pathlib.Path(sys.argv[1])
HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "static/images"


def save(im, name, w=None, q=82):
    if w and im.width > w:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    p = OUT / name
    im.convert("RGB").save(p, "WEBP", quality=q)
    print(p.relative_to(HERE.parent), im.size)


def fig(n):
    return Image.open(FIG / f"c{n:03d}.png").convert("RGB")


# Map panels: inner frame of each cartopy axis (found by scanning for the black frame lines).
Y064, Y067 = (157, 482), (158, 482)
for name, x0 in [("spring", 13), ("winter", 662)]:
    save(fig(64).crop((x0, Y064[0], x0 + 495, Y064[1])), f"maps/{name}.webp")
for name, x0, x1 in [("chl", 13, 506), ("ndci", 662, 1154), ("turb", 1310, 1803)]:
    save(fig(67).crop((x0, Y067[0], x1, Y067[1])), f"maps/{name}.webp")
for name, x0 in [("pred_obs", 13), ("pred_clim", 633), ("pred_rf", 1252), ("pred_gb", 1872), ("pred_cnn", 2492)]:
    save(fig(163).crop((x0, 195, x0 + 463, 501)), f"maps/{name}.webp")
save(fig(127), "maps/folds.webp", 900)

# Outreach satellite images.
adr = Image.open(HERE / "5.jpg")
save(adr.crop((0, 380, adr.width, 380 + round(adr.width * 9 / 16))), "space/adriatic_wide.webp", 1600, 80)
save(adr, "space/adriatic.webp", 900, 80)
save(Image.open(HERE / "6.jpg"), "space/erie.webp", 1100, 80)
save(Image.open(HERE / "7.jpg"), "space/coast.webp", 1600, 80)
