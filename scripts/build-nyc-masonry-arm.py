#!/usr/bin/env python3
"""Acquire the aligned, CC0 packed masonry AO/roughness/metal data maps.
Offline tool only. Uses provider-recorded hashes, preserves linear channels,
and outputs compact lossless WebP. Requires curl, ImageMagick, Pillow, NumPy.
"""
import concurrent.futures
import hashlib
import io
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = ('red_brick', 'brown_brick_02', 'sandstone_blocks_04', 'concrete_wall_008')
DEST = Path(__file__).resolve().parents[1] / 'public/nyc-data/textures/masonry'


def fetch(url):
    return subprocess.check_output(['curl', '-fsSL', '--retry', '1', '--max-time', '70', url])


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def acquire(asset):
    api = 'https://api.polyhaven.com/'
    info_raw, files_raw = fetch(api+'info/'+asset), fetch(api+'files/'+asset)
    info, files = json.loads(info_raw), json.loads(files_raw)
    source = files['arm']['1k']['png']
    if not source['url'].startswith('https://dl.polyhaven.org/file/ph-assets/Textures/'):
        raise ValueError('Unexpected asset origin')
    raw = fetch(source['url'])
    if len(raw) != source['size'] or hashlib.md5(raw).hexdigest() != source['md5']:
        raise ValueError('Source receipt mismatch')
    image = Image.open(io.BytesIO(raw))
    if image.size != (1024, 1024):
        raise ValueError('Wrong source dimensions')
    if image.format == 'PNG' and raw[24] == 16:
        pixels = subprocess.check_output(['magick','png:-','-alpha','off','-depth','16','-endian','MSB','rgb:-'],input=raw)
        values=np.frombuffer(pixels,dtype='>u2').reshape(1024,1024,3).astype(np.float32)/65535
    else:
        values=np.asarray(image.convert('RGB'),dtype=np.float32)/255
    # ARM is linear data; preserve channels rather than treating it as color.
    values=np.rint(np.clip(values.reshape(256,4,256,4,3).mean(axis=(1,3)),0,1)*255).astype(np.uint8)
    stream=io.BytesIO()
    Image.fromarray(values).save(stream,format='WEBP',lossless=True,quality=88,method=6)
    out=stream.getvalue()
    decoded=np.asarray(Image.open(io.BytesIO(out)).convert('RGB'))
    if not np.array_equal(decoded,values):
        raise ValueError('Packed channels changed in encoding')
    filename=asset+'_arm.webp'
    (DEST/filename).write_bytes(out)
    return dict(asset=asset,sourcePage='https://polyhaven.com/a/'+asset,license='CC0-1.0',authors=info['authors'],sourceSpanMetres=info['dimensions'][0]/1000,filesHash=info['files_hash'],metadataSHA256=[sha(info_raw),sha(files_raw)],file=filename,source={**source,'sha256':sha(raw)},size=256,bytes=len(out),sha256=sha(out),channelMin=values.min(axis=(0,1)).tolist(),channelMax=values.max(axis=(0,1)).tolist())


if __name__=='__main__':
    DEST.mkdir(parents=True,exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        families=list(pool.map(acquire,ASSETS))
    receipt=dict(schema=1,license='https://polyhaven.com/license',apiTerms='https://polyhaven.com/our-api',channels=['ambient occlusion','roughness','metalness'],colorSpace='linear',processing='4x4 linear mean, 8-bit quantization, lossless RGB WebP, byte-verified decode',families=families,totalBytes=sum(f['bytes'] for f in families),maxRGBA8TextureBytesWithMips=sum(round(f['size']**2*4*4/3) for f in families))
    (DEST/'sources.json').write_text(json.dumps(receipt,sort_keys=True,indent=2)+'\n')
    print(receipt['totalBytes'],'bytes across 4 packed maps')
