"""Derive small render hints from the *existing* verified NYC curb atlas.

No acquisition, road rewriting or new access assertions. A match needs a
single captured source segment parallel to the existing inferred curb chord,
both endpoints covered, <= 0.30 m normal separation and a unique official
sidewalk boundary association without conflicting atlas flags. Runtime checks
the actual rendered road/walk support yet again; otherwise use old inference.
"""
import collections
import gzip
import hashlib
import json
import math
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
ATLAS=ROOT/'offline/nyc-infrastructure-detail'
BASE=ROOT/'public/nyc-data'
OUTPUT=ROOT/'src/nyc/curb-observations.json'

def digest(b):
    return hashlib.sha256(b).hexdigest()

def fnv(a):
    h=2166136261
    for b in json.dumps(a,ensure_ascii=False,separators=(',',':')).encode('utf-8'):
        h=((h^b)*16777619)&0xffffffff
    return h

def read_lines(packs,entries,tile):
    for q in entries:
        assert 0<q['length']<=128*1024 and 0<q['decoded']<=1_000_000
        member=packs[q['pack']][q['offset']:q['offset']+q['length']]
        assert len(member)==q['length'] and digest(member)==q['sha256']
        raw=gzip.decompress(member)
        assert len(raw)==q['decoded'] and digest(raw)==q['decodedSha256']
        d=json.loads(raw)
        assert d['v']==1 and d['tile']==tile and d['layer']=='curb' and len(d['rows'])==q['count']
        for uid,attrs,flags,geom in d['rows']:
            if flags!=8 or attrs[4][0]!='derived_unique' or geom[0]!='L':
                continue
            for scale,r in geom[1]:
                assert scale in (10,100) and len(r)%2==0
                x=z=0
                prev=None
                for i in range(0,len(r),2):
                    x+=r[i]
                    z+=r[i+1]
                    assert 0<=x<=512*scale and 0<=z<=512*scale
                    v=(x/scale,z/scale)
                    if prev is not None and math.dist(prev,v)>1.2:
                        yield uid,prev,v
                    prev=v

def match(lines,tile):
    grid=collections.defaultdict(list)
    for j,(_,a,b) in enumerate(lines):
        for x in range(math.floor(min(a[0],b[0])/8),math.floor(max(a[0],b[0])/8)+1):
            for z in range(math.floor(min(a[1],b[1])/8),math.floor(max(a[1],b[1])/8)+1):
                grid[x,z].append(j)
    for c,(_,kind,width,r) in enumerate(tile['centers']):
        if kind not in (1,8,10) or not 45<=width<=420:
            continue
        for j in range(2,len(r),2):
            ax,az,bx,bz=[n/10 for n in r[j-2:j+2]]
            length=math.hypot(bx-ax,bz-az)
            if length<.65:
                continue
            dx,dz=(bx-ax)/length,(bz-az)/length
            n=math.ceil(length/3.4)
            for side in (-1,1):
                nx,nz=-dz*side,dx*side
                for i in range(n):
                    a,d=i*length/n+.025,(i+1)*length/n-.025
                    if d-a<.2:
                        continue
                    def point(at):return ax+dx*at+nx*width/20,az+dz*at+nz*width/20
                    X=point((a+d)/2)
                    ix,iz=int(X[0]//8),int(X[1]//8)
                    js={k for x in range(ix-1,ix+2) for z in range(iz-1,iz+2) for k in grid[x,z]}
                    found=set()
                    for k in sorted(js):
                        uid,u,v=lines[k]
                        ux,uz=v[0]-u[0],v[1]-u[1]
                        denom=ux*dx+uz*dz
                        if abs(denom)/math.hypot(ux,uz)<.995:
                            continue
                        offsets=[]
                        for a0 in (point(a),point(d)):
                            at=((a0[0]-u[0])*dx+(a0[1]-u[1])*dz)/denom
                            if not 0<=at<=1:
                                break
                            off=(u[0]+at*ux-a0[0])*nx+(u[1]+at*uz-a0[1])*nz
                            if abs(off)>.3:
                                break
                            offsets.append(round(off*100))
                        if len(offsets)==2:
                            found.add((uid,*offsets))
                    if len(found)==1:
                        uid,u,v=found.pop()
                        yield c,j,side,i,u,v,uid

def main():
    index_bytes=(ATLAS/'index.json').read_bytes()
    idx=json.loads(index_bytes)
    assert idx['schema']==1 and idx['tileSizeM']==512
    packs=[]
    for q in idx['packs']:
        b=(ATLAS/q['file']).read_bytes()
        assert len(b)==q['bytes']<=512*1024 and digest(b)==q['sha256']
        packs.append(b)
    manifest_bytes=(BASE/'manifest.json').read_bytes()
    manifest=json.loads(manifest_bytes)
    assert set(idx['tiles'])==set(manifest['tiles'])
    buffers={}
    tiles={}
    total=0
    for tid,l in sorted(idx['tiles'].items()):
        lines=list(read_lines(packs,l.get('curb',[]),tid))
        if not lines:
            continue
        file,at,n=manifest['tiles'][tid][:3]
        if file not in buffers:
            buffers[file]=(BASE/file).read_bytes()
        t=json.loads(gzip.decompress(buffers[file][at:at+n]))
        assert t['id']==tid
        hits=list(match(lines,t))
        if not hits:
            continue
        ids=sorted({r[-1] for r in hits})
        lookup={k:i for i,k in enumerate(ids)}
        rows=[[*r[:-1],lookup[r[-1]]] for r in hits]
        tiles[tid]=[fnv(t['centers']),ids,rows]
        total+=len(rows)
    result={'schema':1,'source':'NYC OTI curb 5xvt-8cbk, via checked-in infrastructure atlas; NYC Open Data terms',
            'atlasIndexSha256':digest(index_bytes),'mapManifestSha256':digest(manifest_bytes),'rows':total,'tiles':tiles}
    OUTPUT.write_text(json.dumps(result,sort_keys=True,separators=(',',':'))+'\n')
    print(json.dumps({'tileCount':len(tiles),'rows':total,'sha256':digest(OUTPUT.read_bytes()),'bytes':OUTPUT.stat().st_size}))

if __name__=='__main__':
    main()
