"""Rebuild the four illustrative near-brick relief channels from shipped CC0 normals.
Run from repository root with numpy and Pillow. Requires no network or source edits.
"""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "public/nyc-data/textures"
TILES = (("red_brick_nor_gl.jpg", 1.4), ("brown_brick_02_nor_gl.jpg", 1.),
         ("street/factory_brick_nor_gl.webp", 1.5), ("street/brick_wall_10_nor_gl.webp", 1.9))
N = 256

def relief(path, span):
    with Image.open(path) as image:
        v = np.array(image.convert("RGB").resize((N,N), Image.Resampling.LANCZOS), dtype=np.float64)/127.5-1.
    # GL positive-green normals point towards increasing UV-v, opposite
    # raster y. Integrate their slope on a periodic tile in metres.
    sx = -v[:,:,0]/np.maximum(.25,v[:,:,2])
    sy = v[:,:,1]/np.maximum(.25,v[:,:,2])
    k = 2*np.pi*np.fft.fftfreq(N, d=span/N)
    # Screen off slow exposure/tilt drift: this is joint relief, not a wavy wall.
    denom = k[None,:]**2 + k[:,None]**2 + (2*np.pi/.40)**2
    h = np.fft.ifft2(-1j*(k[None,:]*np.fft.fft2(sx)+k[:,None]*np.fft.fft2(sy))/denom).real
    low,high = np.percentile(h,[1,99])
    depth = np.clip((high-h)/(high-low),0,1)
    return np.round(255*depth[::-1]).astype(np.uint8)  # GL-style bottom row first

if __name__ == "__main__":
    target=ROOT/"masonry/local-brick-depth.rgba"
    data=np.stack([relief(ROOT/p,s) for p,s in TILES],axis=2)
    target.write_bytes(data.tobytes())
