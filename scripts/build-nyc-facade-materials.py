#!/usr/bin/env python3
"""Offline CC0 asset build: verified provider metadata, bounded WebP maps.
Requires curl, ImageMagick, Pillow and NumPy. Not used at runtime.
"""
import concurrent.futures
import hashlib
import io
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image

ASSETS = {"painted_plaster_wall": 512, "oak_wood_planks": 256, "painted_metal_shutter": 256}
DEST = Path(__file__).resolve().parents[1] / "public/nyc-data/textures/facade"


def fetch(url):
    return subprocess.check_output(["curl", "-fsSL", "--max-time", "70", "--retry", "1", url])


def checksum(raw):
    return hashlib.sha256(raw).hexdigest()


def build(asset):
    n = ASSETS[asset]
    api = "https://api.polyhaven.com/"
    info_raw, files_raw = fetch(api + "info/" + asset), fetch(api + "files/" + asset)
    info, files = json.loads(info_raw), json.loads(files_raw)
    maps = []
    for channel, key in [("diff", "Diffuse"), ("nor_gl", "nor_gl"), ("arm", "arm")]:
        options = files[key]["1k"]
        source = options.get("png") or options["jpg"]
        assert source["url"].startswith("https://dl.polyhaven.org/file/ph-assets/Textures/")
        raw = fetch(source["url"])
        assert len(raw) == source["size"] and hashlib.md5(raw).hexdigest() == source["md5"]
        image = Image.open(io.BytesIO(raw))
        assert image.size == (1024, 1024)
        if image.format == "PNG" and raw[24] == 16:
            rgb = subprocess.check_output(["magick", "png:-", "-alpha", "off", "-depth", "16", "-endian", "MSB", "rgb:-"], input=raw)
            p = np.frombuffer(rgb, dtype=">u2").reshape(1024, 1024, 3).astype(np.float32)/65535
        else:
            p = np.asarray(image.convert("RGB"), dtype=np.float32)/255
        if channel == "diff":
            p = np.where(p <= .04045, p/12.92, ((p+.055)/1.055)**2.4)
        elif channel == "nor_gl":
            p = p*2-1
        step = 1024//n
        p = p.reshape(n, step, n, step, 3).mean(axis=(1, 3))
        if channel == "diff":
            p = np.where(p <= .0031308,p*12.92,1.055*p**(1/2.4)-.055)
        elif channel == "nor_gl":
            length = np.linalg.norm(p,axis=2,keepdims=True)
            assert length.min()>.05
            p = (p/length+1)/2
        out = io.BytesIO()
        Image.fromarray(np.rint(np.clip(p,0,1)*255).astype(np.uint8)).save(out,format="WEBP",lossless=channel!="diff",quality=88,method=6)
        data=out.getvalue()
        decoded=Image.open(io.BytesIO(data)).convert("RGB")
        assert decoded.size==(n,n)
        if channel=="nor_gl":
            assert np.abs(np.linalg.norm(np.asarray(decoded,dtype=np.float32)/127.5-1,axis=2)-1).max()<.008
        name=f"{asset}_{channel}.webp"
        (DEST/name).write_bytes(data)
        maps.append(dict(file=name,channel=channel,colorSpace="sRGB" if channel=="diff" else "linear",size=n,bytes=len(data),sha256=checksum(data),source={**source,"sha256":checksum(raw)}))
    assert abs(info["dimensions"][0]-info["dimensions"][1])<.5
    return dict(asset=asset,authors=info["authors"],sourcePage="https://polyhaven.com/a/"+asset,license="CC0-1.0",sourceSpanMetres=info["dimensions"][0]/1000,filesHash=info["files_hash"],metadataSHA256=[checksum(info_raw),checksum(files_raw)],maps=maps)


if __name__=="__main__":
    DEST.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as p:
        families=list(p.map(build,ASSETS))
    maps=[m for f in families for m in f["maps"]]
    receipt=dict(schema=1,license="https://polyhaven.com/license",apiTerms="https://polyhaven.com/our-api",codec="WebP; linear-light sRGB resize, renormalised GL normals, lossless linear data maps",families=families,totalBytes=sum(m["bytes"] for m in maps),maxRGBA8TextureBytesWithMips=sum(round(m["size"]**2*4*4/3) for m in maps))
    (DEST/"sources.json").write_text(json.dumps(receipt,indent=2,sort_keys=True)+"\n")
    print(receipt["totalBytes"],"shipped bytes;",receipt["maxRGBA8TextureBytesWithMips"],"estimated GPU bytes")
