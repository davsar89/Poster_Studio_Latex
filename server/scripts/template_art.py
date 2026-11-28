"""Artwork for the built-in templates (run by build-templates.ts; needs Pillow and NumPy).

  python3 template_art.py figures <dir> <height/width> <width px>    placeholder figures and logo
  python3 template_art.py band <out.png> <width px> <height px> <bar top px> <bar bottom px>
      header band in the style of the AGU26 meeting slides: rings on the right, a dark bar that holds
      the contact line, and a colour stripe under it. Drawn here, no AGU artwork is copied.
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Figures are drawn on a 1600-unit-wide canvas scaled by K to the requested width in pixels.
K = 1.0
FIG_W = 1600  # canvas units
FIG_H = 1000  # canvas units; set from the command line
INK, GRID, NOTE = "#33475b", "#d5dde6", "#8a9bb0"
PALETTE = ["#1f77b4", "#ff7f0e", "#2ca02c"]

# AGU26 slide palette (from the meeting's PowerPoint theme)
TEAL, PURPLE = "#1d3d48", "#582f8c"
BLUE, GREEN, YELLOW, RED = "#48a4db", "#7fc346", "#fbde3d", "#ef5757"


class Canvas:
    """ImageDraw in canvas units: coordinates, line widths and font sizes are multiplied by K."""

    def __init__(self, mode="RGB", size=None, color="white"):
        w, h = size or (FIG_W, FIG_H)
        self.img = Image.new(mode, (round(w * K), round(h * K)), color)
        self.d = ImageDraw.Draw(self.img)

    @staticmethod
    def _xy(xy):
        return [(x * K, y * K) for x, y in xy] if isinstance(xy[0], tuple) else [v * K for v in xy]

    def line(self, xy, width, **kw):
        self.d.line(self._xy(xy), width=max(1, round(width * K)), **kw)

    def rectangle(self, xy, **kw):
        self.d.rectangle(self._xy(xy), **kw)

    def rounded_rectangle(self, xy, radius, width, **kw):
        self.d.rounded_rectangle(self._xy(xy), radius=radius * K, width=round(width * K), **kw)

    def text(self, xy, text, size, **kw):
        self.d.text((xy[0] * K, xy[1] * K), text, font=ImageFont.load_default(size=round(size * K)), **kw)

    def paste(self, im, xy):
        self.img.paste(im, (round(xy[0] * K), round(xy[1] * K)), im if im.mode == "RGBA" else None)

    def save(self, path):
        self.img.save(path, optimize=True)


def axes(c, x0, y0, x1, y1, xlabel, ylabel):
    for i in range(1, 5):
        y = y0 + (y1 - y0) * i / 5
        c.line([(x0, y), (x1, y)], fill=GRID, width=3)
    c.line([(x0, y0), (x0, y1), (x1, y1)], fill=INK, width=5)
    c.text(((x0 + x1) / 2, y1 + 105), xlabel, 52, fill=INK, anchor="mm")
    lab = Canvas("RGBA", (500, 80), (0, 0, 0, 0))
    lab.text((250, 40), ylabel, 52, fill=INK, anchor="mm")
    c.paste(lab.img.rotate(90, expand=True), (40, (y0 + y1) / 2 - 250))
    c.text((FIG_W - 40, 30), "placeholder figure", 40, fill=NOTE, anchor="ra")


def plot_figure(path):
    c = Canvas()
    x0, y0, x1, y1 = 190, 90, 1540, FIG_H - 160
    axes(c, x0, y0, x1, y1, "Time (s)", "Signal (a.u.)")
    xs = np.linspace(0, 1, 300)
    for k, col in enumerate(PALETTE):
        ys = 0.5 + 0.32 * np.exp(-((xs - 0.3 - 0.2 * k) ** 2) / 0.012) - 0.12 * k + 0.05 * np.sin(14 * xs + k)
        c.line([(x0 + x * (x1 - x0), y1 - y * (y1 - y0)) for x, y in zip(xs, ys)], fill=col, width=8, joint="curve")
        c.line([(1150, 140 + 60 * k), (1230, 140 + 60 * k)], fill=col, width=8)
        c.text((1250, 140 + 60 * k), f"Case {k + 1}", 44, fill=INK, anchor="lm")
    c.save(path)


def bar_figure(path):
    c = Canvas()
    x0, y0, x1, y1 = 190, 90, 1540, FIG_H - 160
    axes(c, x0, y0, x1, y1, "Group", "Value (units)")
    vals = [0.45, 0.72, 0.58, 0.86, 0.38, 0.64]
    w = (x1 - x0) / len(vals)
    for i, v in enumerate(vals):
        bx, top = x0 + i * w + w * 0.2, y1 - v * (y1 - y0) * 0.9
        c.rectangle([bx, top, bx + w * 0.6, y1 - 3], fill=PALETTE[i % 3])
        cx = bx + w * 0.3
        c.line([(cx, top - 50), (cx, top + 50)], fill=INK, width=5)
        c.line([(cx - 20, top - 50), (cx + 20, top - 50)], fill=INK, width=5)
        c.text((cx, y1 + 25), chr(65 + i), 44, fill=INK, anchor="mt")
    c.save(path)


def colormap(t):
    """A perceptually ordered blue-green-yellow ramp (t in 0..1)."""
    stops = np.array([[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]], float)
    t = np.clip(t, 0, 1) * (len(stops) - 1)
    i = np.minimum(t.astype(int), len(stops) - 2)
    f = (t - i)[..., None]
    return (stops[i] * (1 - f) + stops[i + 1] * f).astype(np.uint8)


def map_figure(path):
    c = Canvas()
    x0, y0, x1, y1 = 190, 90, 1340, FIG_H - 160
    axes(c, x0, y0, x1, y1, "Longitude", "Latitude")
    yy, xx = np.mgrid[0:1:200j, 0:1:300j]
    z = np.exp(-((xx - 0.35) ** 2 + (yy - 0.6) ** 2) / 0.03) + 0.7 * np.exp(-((xx - 0.72) ** 2 + (yy - 0.3) ** 2) / 0.05)
    z += 0.08 * np.sin(9 * xx) * np.cos(7 * yy)
    z = (z - z.min()) / (z.max() - z.min())
    field = Image.fromarray(colormap(z)).resize((round((x1 - x0 - 6) * K), round((y1 - y0 - 6) * K)), Image.BICUBIC)
    c.paste(field, (x0 + 5, y0))
    step = (y1 - y0) / 10
    for k in range(10):  # colour bar
        col = tuple(int(v) for v in colormap(np.array(1 - k / 9)))
        c.rectangle([1400, y0 + k * step, 1460, y0 + (k + 1) * step], fill=col)
    c.text((1480, y0), "max", 40, fill=INK, anchor="lt")
    c.text((1480, y1), "min", 40, fill=INK, anchor="lb")
    c.save(path)


def logo(path):
    w, h = 900, 600
    c = Canvas("RGBA", (w, h), (0, 0, 0, 0))
    c.rounded_rectangle([8, 8, w - 9, h - 9], 70, 12, fill="#eef2f7", outline="#9fb3c8")
    c.text((w / 2, h / 2 - 40), "Your logo", 120, fill="#5b7390", anchor="mm")
    c.text((w / 2, h / 2 + 90), "Poster info > Header logos", 56, fill="#8a9bb0", anchor="mm")
    c.save(path)


def hexrgb(c):
    return np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)], float)


def ramp(t, colors):
    """Colour along a list of hex stops, t in 0..1 (array)."""
    stops = np.array([hexrgb(c) for c in colors])
    t = np.clip(t, 0, 1) * (len(stops) - 1)
    i = np.minimum(t.astype(int), len(stops) - 2)
    f = (t - i)[..., None]
    return stops[i] * (1 - f) + stops[i + 1] * f


def band(path, W, H, bar_top, bar_bottom):
    """Header band: white, rings on the right above the bar, the dark bar, a colour stripe below it."""
    rgb = np.full((H, W, 3), 255.0)
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    cx, cy = W - 0.02 * W, bar_top * 0.5
    r = np.hypot(xx - cx, yy - cy)
    # position along the visible (left) half of each ring: 0 at the top, 1 at the bottom
    ang = (np.arctan2(yy - cy, cx - xx) + math.pi / 2) / math.pi
    R = bar_top * 0.85
    rings = [  # (outer, inner, colour stops from top to bottom, extent along the half ring)
        (1.00, 0.84, [BLUE, GREEN], (0.0, 1.0)),
        (0.78, 0.73, [TEAL, TEAL], (0.0, 1.0)),
        (0.66, 0.48, [PURPLE, RED, YELLOW], (0.0, 0.62)),
        (0.42, 0.30, [GREEN, BLUE], (0.5, 1.0)),
    ]
    above = yy < bar_top
    for outer, inner, cols, (a0, a1) in rings:
        m = above & (r <= outer * R) & (r >= inner * R) & (ang >= a0) & (ang <= a1)
        rgb[m] = ramp((ang[m] - a0) / max(1e-6, a1 - a0), cols)
    thin = above & (np.abs(r - 1.1 * R) < max(2.0, 0.004 * R))  # the slides' thin outline circle
    rgb[thin] = hexrgb(TEAL) * 0.35 + 255 * 0.65
    rgb[bar_top:bar_bottom] = hexrgb(TEAL)
    stripe = ramp(np.linspace(0, 1, W), [BLUE, GREEN, YELLOW, RED, PURPLE])
    rgb[bar_bottom:H] = stripe[None, :, :]
    Image.fromarray(rgb.astype(np.uint8)).save(path, optimize=True)


if __name__ == "__main__":
    if sys.argv[1] == "figures":
        out = Path(sys.argv[2])
        FIG_H = round(FIG_W * float(sys.argv[3]))
        K = int(sys.argv[4]) / FIG_W
        plot_figure(out / "figure_plot.png")
        bar_figure(out / "figure_bars.png")
        map_figure(out / "figure_map.png")
        K = 1.0
        logo(out / "logo_placeholder.png")
    elif sys.argv[1] == "band":
        band(sys.argv[2], *map(int, sys.argv[3:7]))
    else:
        sys.exit(__doc__)
