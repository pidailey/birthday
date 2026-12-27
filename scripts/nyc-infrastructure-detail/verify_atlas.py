"""Independent bounded readback of emitted geometry; no network or source downloads."""
import argparse,collections,hashlib,json,zlib
from pathlib import Path
from geometry import validate_encoded

def digest(raw):return hashlib.sha256(raw).hexdigest()
def decode(member,q):
    if len(member)!=q['length'] or not 0<len(member)<=128*1024 or not 0<q['decoded']<=1_000_000:raise ValueError('chunk bounds')
    if digest(member)!=q['sha256']:raise ValueError('chunk hash')
    d=zlib.decompressobj(31);raw=d.decompress(member,q['decoded']+1)
    if len(raw)!=q['decoded'] or not d.eof or d.unused_data or d.unconsumed_tail or digest(raw)!=q['decodedSha256']:raise ValueError('invalid bounded gzip member')
    return json.loads(raw)
def main():
    p=argparse.ArgumentParser();p.add_argument('out');a=p.parse_args();root=Path(a.out);idx=json.loads((root/'index.json').read_text());cv=json.loads((root/'coverage.json').read_text())
    packs=[(root/q['file']).read_bytes() for q in idx['packs']]
    for b,q in zip(packs,idx['packs']):assert len(b)==q['bytes']<=512*1024 and digest(b)==q['sha256']
    counts=collections.Counter();flags=collections.Counter();ranges=collections.defaultdict(list)
    for tile,ls in idx['tiles'].items():
        for layer,qs in ls.items():
            for q in qs:
                start=q['offset'];end=start+q['length'];pack=q['pack'];assert 0<=start<end<=len(packs[pack]);ranges[pack].append((start,end))
                d=decode(packs[pack][start:end],q);assert d['tile']==tile and d['layer']==layer and len(d['rows'])==q['count']
                for r in d['rows']:
                    assert len(r)==4 and r[0] and r[2]&8;validate_encoded(r[3]);counts[layer]+=1
                    for bit in (1,2,4,8,16,32,64):
                        if r[2]&bit:flags[bit]+=1
    for pack,b in enumerate(packs):
        end=0
        for lo,hi in sorted(ranges[pack]):assert lo==end;end=hi
        assert end==len(b)
    nodes=0
    for q in cv['layerStats']['cscl']['nodeChunks']:
        rows=decode((root/q['file']).read_bytes(),q);assert len(rows)==q['count'];nodes+=len(rows)
    assert nodes==cv['layerStats']['cscl']['nodes']
    assert sum(counts.values())==sum(v['layers'][k]['encoded'] for v in cv['tiles'].values() for k in idx['layers'])
    assert flags[4]>0 and flags[8]==sum(counts.values())
    print(json.dumps({'validatedFeatureClips':sum(counts.values()),'counts':counts,'flagCounts':{b:flags[b] for b in (1,2,4,8,16,32,64)},'nodes':nodes},sort_keys=True))
if __name__=='__main__':main()
