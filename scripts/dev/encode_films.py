"""Joins the frames from film.mjs into web/assets/story/*.mp4 (720p, 30 fps, H.264) with short dips to black, plus poster images."""
import glob, sys
from pathlib import Path
import cv2
import numpy as np
FILMS = {"to_franka": ["a1", "a2", "a3"], "to_g1": ["b1", "b2", "b3"], "ending": ["c1", "c2", "c3"]}
src, out, FADE = sys.argv[1], Path("web/assets/story"), 9
out.mkdir(parents=True, exist_ok=True)
for film, shots in FILMS.items():
    if len(sys.argv) > 2 and film not in sys.argv[2:]: continue
    w = cv2.VideoWriter(str(out / f"{film}.mp4"), cv2.VideoWriter_fourcc(*"avc1"), 30, (1280, 720)); t, marks = 0, []
    for s in shots:
        files = sorted(glob.glob(f"{src}/{s}/*.jpg")); marks.append(round(t / 30, 2))
        for i, f in enumerate(files):
            k = min(1, (i + 1) / FADE, (len(files) - i) / FADE)
            im = cv2.resize(cv2.imread(f), (1280, 720), interpolation=cv2.INTER_AREA)
            w.write((im.astype(np.float32) * k).astype(np.uint8) if k < 1 else im); t += 1
    w.release(); print(film, "cuts at", marks, "length", round(t / 30, 1), "s", round((out / f"{film}.mp4").stat().st_size / 1e6, 1), "MB")

# Vertical reel for the phone page, from the close-up shots p1 to p3.
if len(sys.argv) == 2 or "phone" in sys.argv[2:]:
    w = cv2.VideoWriter(str(out / "phone.mp4"), cv2.VideoWriter_fourcc(*"avc1"), 30, (720, 900)); t, marks = 0, []
    for s in ("p1", "p2", "p3"):
        files = sorted(glob.glob(f"{src}/{s}/*.jpg")); marks.append(round(t / 30, 2))
        for i, f in enumerate(files):
            k = min(1, (i + 1) / FADE, (len(files) - i) / FADE)
            w.write((cv2.resize(cv2.imread(f), (720, 900), interpolation=cv2.INTER_AREA).astype(np.float32) * k).astype(np.uint8)); t += 1
    w.release(); print("phone cuts at", marks, "length", round(t / 30, 1), "s", round((out / "phone.mp4").stat().st_size / 1e6, 1), "MB")
