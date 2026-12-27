"""Deterministic, offline-only infrastructure evidence atlas. Not a routing graph."""
from __future__ import annotations
import argparse,collections,gzip,hashlib,json,lzma,math
from collections import Counter
from pathlib import Path
import shapely as s
from shapely import geometry as sg,STRtree
from geometry import (canon,sha,origin,bounds,xy,encode,validate_encoded,transform_geom,nodes,width_mm,estate,parts,TR,E0,N0)
from collect import LAYERS,PILOT,META_KEY
from acquire import DATASETS,digest,atomic
from pilot_check import previous
MAX_COMPRESSED=8*1024*1024;MAX_TRACKED=12*1024*1024
CHUNK_MAX=128*1024;RAW_MAX=1_000_000;PACK_MAX=512*1024
LOT,BUILDING,WATER,ACCESS_UNKNOWN,LEVEL,WATER_UNKNOWN,IDENTITY_AMBIGUOUS=1,2,4,8,16,32,64
ORDER=["hydro","roadbed","sidewalk","curb","open_space","park_property","access_area","access_point","cscl","bridge_outline"]
def order_tile(t):return xy(t)
def load_tiles(repo):
    p=repo/"public/nyc-data";m=json.loads((p/"manifest.json").read_bytes());assert m["version"]==1 and m["tileSize"]==512 and len(m["tiles"])==334
    packs={};tiles={}
    for tid,ref in sorted(m["tiles"].items(),key=lambda a:order_tile(a[0])):
        name,at,n,b,c=ref
        if name not in packs:packs[name]=(p/name).read_bytes()
        assert at>=0 and n>0 and at+n<=len(packs[name])
        t=json.loads(gzip.decompress(packs[name][at:at+n]))
        assert t["id"]==tid and len(t["grid"])==289 and len(t["b"])==b
        tiles[tid]=t
    assert sum(len(t["b"]) for t in tiles.values())==45168
    return m,tiles
def base_polygon(rings,tid):
    x,z=origin(tid)
    def ring(a):return [(x+u/10,z+v/10) for u,v in zip(a[::2],a[1::2])]
    return sg.Polygon(ring(rings[0]),[ring(q) for q in rings[1:]])
def positive(g,h):
    if not g.intersects(h):return False
    if g.geom_type in ("Point","MultiPoint"):return True
    q=g.intersection(h)
    return q.area>.01 if g.geom_type in ("Polygon","MultiPolygon") else q.length>.05
def fraction(line,target,tol=.35):
    if line.length<=.05:return 0
    return min(1.,line.intersection(target.buffer(tol)).length/line.length)
def digest_gz(raw):return gzip.compress(raw,compresslevel=9,mtime=0)
class Writer:
    def __init__(self,out):
        self.out=out;out.mkdir(parents=True,exist_ok=True);self.packs=[];self.raw=bytearray();self.total=0;self.index=collections.defaultdict(dict)
    def flush(self):
        if not self.raw:return
        name=f"pack-{len(self.packs):03d}.bin";p=self.out/name;p.write_bytes(self.raw);self.packs.append({"file":name,"bytes":len(self.raw),"sha256":digest(self.raw)});self.raw=bytearray()
    def add(self,tid,layer,rows):
        chunks=[];batch=[];size=0
        def write(data):
            raw=canon({"v":1,"tile":tid,"layer":layer,"rows":data});compressed=digest_gz(raw)
            if len(raw)>RAW_MAX or len(compressed)>CHUNK_MAX:
                if len(data)==1:raise RuntimeError("single feature exceeds bounded chunk: "+tid+"/"+layer)
                i=len(data)//2;write(data[:i]);write(data[i:]);return
            if self.total+len(compressed)>MAX_COMPRESSED:raise RuntimeError("8MiB compressed atlas cap")
            if len(self.raw)+len(compressed)>PACK_MAX:self.flush()
            chunks.append({"pack":len(self.packs),"offset":len(self.raw),"length":len(compressed),"decoded":len(raw),"sha256":digest(compressed),"decodedSha256":digest(raw),"count":len(data)})
            self.raw.extend(compressed);self.total+=len(compressed)
        for row in rows:
            n=len(canon(row))+1
            if batch and size+n>220_000:write(batch);batch=[];size=0
            batch.append(row);size+=n
        if batch:write(batch)
        if chunks:self.index[tid][layer]=chunks
def cached(root,b,key):
    raw=(root/(key+".json")).read_bytes();r=b["records"][key]
    if len(raw)!=r["bytes"] or digest(raw)!=r["sha256"]:raise ValueError("source cache hash "+key)
    return json.loads(raw)
class Atlas:
    def __init__(self,repo,cache,out):
        self.repo=repo;self.root=cache;self.out=out
        self.budget=json.loads((cache/"budget.json").read_text());self.clusters=json.loads((cache/"clusters.json").read_text())
        self.manifest,self.tiles=load_tiles(repo);self.ids=list(self.tiles);self.tree=STRtree([bounds(t) for t in self.ids])
        self.coverage={t:{"layers":{k:{"status":"unknown","sourceFeatures":0,"encoded":0,"rejects":0,"conflicts":0} for k in ORDER},"screening":{}} for t in self.ids}
        self.writer=Writer(out);self.obstacles={};self.waters=collections.defaultdict(list);self.boundaries={k:collections.defaultdict(list) for k in ("roadbed","sidewalk")}
        self.boundary_index={};self.physical={k:collections.defaultdict(list) for k in ("roadbed","sidewalk","open_space","park_property")}
        self.access_areas=collections.defaultdict(list);self.access_matches=Counter();self.curb_matches=Counter();self.grade_counts=Counter();self.stats={};self.examples=collections.defaultdict(dict);self.lot=estate();self.node_registry={};self.node_degree=Counter();self.node_xy=collections.defaultdict(set)
    def hits(self,g):return [self.ids[int(i)] for i in self.tree.query(g,predicate="intersects")]
    def mark(self,tid,layer,k,value=1):
        d=self.coverage[tid]["layers"][layer];d[k]=d.get(k,0)+value
    def partial(self,tid,layer):
        d=self.coverage[tid]["layers"][layer]
        if d["status"] in ("complete","unknown","unavailable"):d["status"]="partial"
    def base_tree(self,tid):
        if tid not in self.obstacles:
            arr=[]
            for b in self.tiles[tid]["b"]:
                q=base_polygon(b[5],tid)
                if not q.is_valid:q=q.envelope
                arr.append(q)
            self.obstacles[tid]=STRtree(arr)
        return self.obstacles[tid]
    def flags(self,g,tid,layer):
        f=ACCESS_UNKNOWN
        if positive(g,self.lot):f|=LOT
        tr=self.base_tree(tid)
        if any(positive(g,tr.geometries[int(i)]) for i in tr.query(g,predicate="intersects")):f|=BUILDING
        if layer!="hydro":
            if any(positive(g,w) for w in self.waters[tid]):f|=WATER
            if self.coverage[tid]["layers"]["hydro"]["status"]!="complete":f|=WATER_UNKNOWN
        return f
    def grade(self,g,tid,row):
        pair=nodes(row)
        # Ordinal source level is not elevation. Only report a derived
        # simulation-grid slope for constructed ordinary ground records.
        if pair is None or any(v[2]!=13 for v in pair) or row.get("rw_type") not in ("1","5","6"):return None
        grid=self.tiles[tid]["grid"];x,z=origin(tid)
        def h(p):
            u=max(0,min(512,p.x-x));v=max(0,min(512,p.y-z));i=min(15,int(u//32));j=min(15,int(v//32));a=u/32-i;b=v/32-j;k=j*17+i
            A,B,C,D=(grid[k+l]/10 for l in (0,1,18,17))
            return A+(B-A)*a+(C-B)*b if a>=b else A+(C-D)*a+(D-A)*b
        slopes=[]
        for line in parts(g,"LineString"):
            if line.length<.5:continue
            n=max(1,math.ceil(line.length/16));pp=[line.interpolate(i/n,normalized=True) for i in range(n+1)]
            slopes.extend(abs(h(b)-h(a))/a.distance(b) for a,b in zip(pp,pp[1:]) if a.distance(b)>.1)
        return round(max(slopes)*1000) if slopes else None
    def source_rows(self,layer):
        table={};duplicates=0;conflicts=set();source_idx=collections.defaultdict(list);seen_clusters=collections.defaultdict(set)
        spec=LAYERS[layer]
        for cluster,c in sorted(self.clusters.items()):
            v=c["layers"].get(layer,{});keys=v.get("keys",[]);status="complete" if v.get("complete") else "partial" if keys else "unavailable"
            for tid in c["tiles"]:self.coverage[tid]["layers"][layer]["status"]=status
            for key in keys:
                for r in cached(self.root,self.budget,key):
                    uid=r["row_id"];h=sha(r);seen_clusters[uid].update(c["tiles"])
                    if uid in table:
                        duplicates+=1
                        if table[uid][0]!=h:conflicts.add(uid)
                        continue
                    table[uid]=(h,r)
                    if layer not in ("access_area","access_point"):
                        sid="" if r.get(spec[2]) is None else str(r[spec[2]]);source_idx[sid].append(uid)
        ambiguous=set();identical=set()
        for sid,uids in source_idx.items():
            # Source ID can repeat in official data despite nominal uniqueness.
            # Retain distinct system-row geometries with explicit ambiguity;
            # only discard byte-identical observation/attribute duplicates.
            if not sid:
                ambiguous.update(uids);continue
            groups={}
            for uid in sorted(uids):
                r=table[uid][1];h=sha({k:v for k,v in r.items() if k!="row_id"})
                if h in groups:identical.add(uid);seen_clusters[groups[h]].update(seen_clusters[uid])
                else:groups[h]=uid
            if len(groups)>1:ambiguous.update(groups.values())
        for uid in conflicts:
            for tid in seen_clusters[uid]:self.mark(tid,layer,"conflicts");self.partial(tid,layer)
        self.stats[layer]={"uniqueRows":len(table),"duplicatesDeduped":duplicates,"identicalSourceRowsDeduped":len(identical),"identityConflicts":len(conflicts),"ambiguousSourceRows":len(ambiguous),"invalidSource":0,"bboxExtra":0}
        for uid in sorted(table):
            if uid not in conflicts and uid not in identical:yield uid,table[uid][1],seen_clusters[uid],uid in ambiguous
    def link(self,g,tid,layer):
        # Curb agreement uses real clipped source boundaries, not generated
        # polygon tile edges, a street name, or an invented curb height.
        line=g;length=line.length
        if length<.2:return ["unknown",None,None,None]
        candidates=[]
        entries=self.boundaries[layer][tid]
        # A tile-local bounding-box index is only a broad phase; the exact
        # distance and overlap gates below remain unchanged.
        if hasattr(self,"boundary_index"):
            key=(layer,tid)
            if key not in self.boundary_index:self.boundary_index[key]=STRtree([a[1] for a in entries])
            x,z,X,Z=line.bounds
            entries=[entries[int(i)] for i in self.boundary_index[key].query(sg.box(x-.35,z-.35,X+.35,Z+.35))]
        for item in entries:
            id_,boundary=item[:2];ambiguous=len(item)>2 and item[2]
            dist=line.distance(boundary)
            if dist>.35:continue
            cover=fraction(line,boundary)
            if cover>=.80:candidates.append((id_,round(cover*1000),round(dist*1000),ambiguous))
        if len(candidates)==1 and not candidates[0][3]:return ["derived_unique",*candidates[0][:3]]
        return ["ambiguous" if candidates else "unknown",None,None,None]
    def direct(self,layer):
        spec=LAYERS[layer];out=collections.defaultdict(list)
        for uid,r,cluster_tiles,ambiguous in self.source_rows(layer):
            sid=(("" if r.get(spec[2]) is None else str(r[spec[2]]))+("@"+uid if ambiguous else "")) if layer not in ("access_point","access_area") else uid
            attrs=[r.get(k) for k in spec[3]]
            if layer in ("access_point","access_area"):attrs=[r.get("wpaa_id")]
            try:g=transform_geom(r[spec[1]])
            except (ValueError,KeyError,TypeError):
                self.stats[layer]["invalidSource"]+=1
                for tid in cluster_tiles:self.mark(tid,layer,"rejects");self.partial(tid,layer)
                continue
            if layer=="access_area" and r.get("wpaa_id"):self.access_areas[str(r["wpaa_id"])].append((uid,g))
            hits=self.hits(g)
            if not hits:self.stats[layer]["bboxExtra"]+=1
            for tid in hits:
                self.mark(tid,layer,"sourceFeatures")
                tile=bounds(tid);clip=g.intersection(tile)
                if clip.is_empty:continue
                if layer=="hydro":self.waters[tid].append(clip)
                if layer in self.physical:
                    # Only documented pavement/intersection and ROW sidewalk
                    # are comparable to the game's inferred public geometry.
                    sub=str(r.get("sub_code",""))
                    if layer=="roadbed" and sub not in ("350000","350010"):pass
                    elif layer=="sidewalk" and sub!="380000":pass
                    else:self.physical[layer][tid].append(clip)
                if layer in self.boundaries:
                    ln=g.boundary.intersection(tile)
                    if not ln.is_empty:self.boundaries[layer][tid].append((sid,ln,ambiguous))
                flags=self.flags(clip,tid,layer);a=list(attrs)
                if ambiguous:
                    flags|=IDENTITY_AMBIGUOUS;self.mark(tid,layer,"identityAmbiguous");self.partial(tid,layer)
                if layer=="curb":
                    for target in ("roadbed","sidewalk"):
                        match=self.link(clip,tid,target)
                        if match[0]=="derived_unique" and self.coverage[tid]["layers"][target]["status"]!="complete":match=["unknown_partial",None,None,None]
                        a.append(match);self.curb_matches[target+":"+match[0]]+=1
                if layer=="access_point":
                    areas=self.access_areas.get(str(r.get("wpaa_id")),[])
                    candidates=sorted((float(g.distance(v)),id_) for id_,v in areas)
                    if self.coverage[tid]["layers"]["access_area"]["status"]=="complete" and candidates and candidates[0][0]<=1 and sum(d<=1 for d,_ in candidates)==1:
                        state="id_and_footprint_touch" if candidates[0][0]==0 else "id_and_near_footprint"
                        match=[state,candidates[0][1],round(candidates[0][0]*100)]
                    else:match=["ambiguous" if len(candidates)>1 else "unknown",None,None]
                    ap=sum(float(g.distance(q))<=.5 for q in self.physical["sidewalk"][tid])
                    a.extend([match,ap,None,None]);self.access_matches[match[0]]+=1
                v,bad=encode(g,tid)
                if bad:self.mark(tid,layer,"rejects",bad);self.partial(tid,layer)
                if not v:continue
                out[tid].append([sid,a,flags,v]);self.mark(tid,layer,"encoded")
                if self.coverage[tid]["layers"][layer]["status"] in ("unknown","unavailable"):self.partial(tid,layer)
                if flags & (LOT|BUILDING|WATER):self.mark(tid,layer,"conflicts")
                if tid in PILOT and len(self.examples[tid].get(layer,[]))<5:self.examples[tid].setdefault(layer,[]).append({"id":sid,"flags":flags,"attributes":a})
        for tid,rows in sorted(out.items(),key=lambda a:order_tile(a[0])):self.writer.add(tid,layer,sorted(rows,key=lambda r:(r[0],canon(r))))
    def source_graph(self):
        city,receipt=previous(self.repo,"city");extra,extra_receipt=previous(self.repo,"brooklyn")
        pre=json.loads((self.root/"meta-cscl.json").read_text());from datetime import datetime,timezone
        edition=datetime.fromtimestamp(pre["rowsUpdatedAt"],timezone.utc).isoformat()
        assert edition==receipt["rowsUpdatedUTC"]==extra_receipt["rowsUpdatedUTC"],"CSCL archive edition mismatch"
        # Archived borough query is the canonical centreline edition. The same
        # edition's bridge name query adds only geometrically distinct rows.
        def ident(r):return sha([r.get("physicalid"),r.get("rw_type"),r.get("from_level_code"),r.get("to_level_code"),r.get("the_geom")])
        known={ident(r) for r in city};combined=[("cscl:"+str(r["objectid"]),r) for r in city]
        for r in extra:
            key=ident(r)
            if key not in known:
                known.add(key);combined.append(("bridge:"+str(r.get("physicalid"))+":"+key[:16],r))
        self.stats["cscl"]={"archiveRows":len(city),"supplementRows":len(extra),"uniqueCombined":len(combined),"invalidSource":0}
        for tid in self.ids:self.coverage[tid]["layers"]["cscl"]["status"]="complete"
        out=collections.defaultdict(list)
        for sid,r in combined:
            try:g=transform_geom(r["the_geom"])
            except (ValueError,KeyError,TypeError):self.stats["cscl"]["invalidSource"]+=1;continue
            ep=nodes(r);nids=[]
            if ep:
                for p in ep:
                    key=sha(p)[:16]
                    if key in self.node_registry and self.node_registry[key]!=p:raise RuntimeError("node hash collision")
                    self.node_registry[key]=p;self.node_degree[key]+=1;self.node_xy[tuple(p[:2])].add(p[2]);nids.append(key)
            else:nids=[None,None]
            for tid in self.hits(g):
                clip=g.intersection(bounds(tid))
                if clip.is_empty:continue
                self.mark(tid,"cscl","sourceFeatures");flags=self.flags(clip,tid,"cscl")
                if ep is None or any(p[2]!=13 for p in ep):flags|=LEVEL
                grade=None if flags&(LOT|BUILDING|WATER|LEVEL|WATER_UNKNOWN) else self.grade(clip,tid,r)
                self.grade_counts["derived_grid_screen" if grade is not None else "unknown"]+=1
                attrs=[r.get("physicalid"),r.get("rw_type"),r.get("status"),r.get("streetwidth"),width_mm(r),r.get("from_level_code"),r.get("to_level_code"),nids,r.get("nonped"),r.get("accessible"),grade,None]
                v,bad=encode(g,tid)
                if bad:self.mark(tid,"cscl","rejects",bad);self.partial(tid,"cscl")
                if not v:continue
                out[tid].append([sid,attrs,flags,v]);self.mark(tid,"cscl","encoded")
                if flags&(LOT|BUILDING|WATER|LEVEL):self.mark(tid,"cscl","conflicts")
                if tid in PILOT and len(self.examples[tid].get("cscl",[]))<5:self.examples[tid].setdefault("cscl",[]).append({"id":sid,"flags":flags,"attributes":attrs})
        for tid in self.ids:
            if not out.get(tid):self.coverage[tid]["layers"]["cscl"]["status"]="unknown"
        for tid,rows in sorted(out.items(),key=lambda a:order_tile(a[0])):self.writer.add(tid,"cscl",sorted(rows,key=lambda r:r[0]))
        node_rows=[[key,*p,self.node_degree[key],len(self.node_xy[tuple(p[:2])])] for key,p in sorted(self.node_registry.items())]
        # Global exact source endpoint IDs (not a navigation graph, no turn/access)
        node_index=[];i=0
        while i<len(node_rows):
            batch=node_rows[i:i+1000];raw=canon(batch);compressed=digest_gz(raw)
            if len(raw)>RAW_MAX or len(compressed)>CHUNK_MAX:raise RuntimeError("node chunk cap")
            name=f"nodes-{len(node_index):02d}.json.gz";(self.out/name).write_bytes(compressed)
            self.writer.total+=len(compressed)
            if self.writer.total>MAX_COMPRESSED:raise RuntimeError("atlas cap")
            node_index.append({"file":name,"count":len(batch),"length":len(compressed),"decoded":len(raw),"sha256":digest(compressed),"decodedSha256":digest(raw)});i+=len(batch)
        self.stats["cscl"].update(nodes=len(node_rows),gradeSeparatedXY=sum(len(x)>1 for x in self.node_xy.values()),nodeChunks=node_index)
    def bridge(self):
        rows,receipt=previous(self.repo,"structure");out=collections.defaultdict(list)
        for r in rows:
            g=transform_geom(r["the_geom"]);sid=str(r["source_id"])
            for tid in self.hits(g):
                self.coverage[tid]["layers"]["bridge_outline"]["status"]="complete"
                self.mark(tid,"bridge_outline","sourceFeatures");v,bad=encode(g,tid)
                if bad:self.mark(tid,"bridge_outline","rejects",bad);self.partial(tid,"bridge_outline")
                if v:out[tid].append([sid,[r.get("feat_code"),r.get("sub_code"),r.get("status"),None,None],ACCESS_UNKNOWN|LEVEL,v]);self.mark(tid,"bridge_outline","encoded")
        for tid,records in sorted(out.items(),key=lambda a:order_tile(a[0])):self.writer.add(tid,"bridge_outline",sorted(records,key=lambda r:(r[0],canon(r))))
        self.stats["bridge_outline"]={"sourceRows":len(rows),"deckElevation":None,"access":None,"source":"prior exact OTI outline; DOT promenade context only"}
    def compare(self):
        for tid,t in self.tiles.items():
            for layer,game in (("roadbed","roads"),("sidewalk","walk")):
                if not self.physical[layer][tid]:continue
                g=[];invalid=0
                for rings in t[game]:
                    p=base_polygon(rings,tid)
                    if not p.is_valid:
                        invalid+=1;p=s.make_valid(p)
                    g.extend(parts(p,"Polygon"))
                source=s.union_all(self.physical[layer][tid]);base=s.union_all(g);union=source.union(base).area
                self.coverage[tid]["screening"][layer]={"sourceM2":round(source.area,2),"inferredM2":round(base.area,2),"intersectionM2":round(source.intersection(base).area,2),"iou":round(source.intersection(base).area/union,4) if union>0 else None,"invalidGameRings":invalid}
            if self.physical["open_space"][tid] or self.physical["park_property"][tid]:
                a=s.union_all(self.physical["open_space"][tid]);b=s.union_all(self.physical["park_property"][tid]);self.coverage[tid]["screening"]["parks"]={"openSpaceM2":round(a.area,2),"propertyM2":round(b.area,2),"overlapM2":round(a.intersection(b).area,2),"access":None}
    def receipts(self):
        source_meta={}
        for key,v in self.budget["records"].items():
            if key.startswith("meta-") and not key.startswith(("meta-pre-","meta-post-")):
                d=cached(self.root,self.budget,key)
                source_meta[key]={"id":d.get("id"),"title":d.get("name"),"agency":d.get("attribution") or d.get("metadata",{}).get("custom_fields",{}).get("Dataset Information",{}).get("Agency"),"rowsUpdatedAt":d.get("rowsUpdatedAt"),"publicationDate":d.get("publicationDate"),"fields":[[x.get("fieldName"),x.get("dataTypeName")] for x in d.get("columns",[]) if not str(x.get("fieldName","")).startswith(":")],"licenseMetadata":d.get("license")}
        prior=json.loads((self.repo/"offline/nyc-infrastructure/sources.json").read_text())
        return {"schema":1,"host":"official NYC Open Data","policy":"https://cityofnewyork.github.io/opendatatsm/publicpolicies.html","terms":"https://www.nyc.gov/home/terms-of-use.page","coordinateSystem":"SODA GeoJSON WGS84 lon/lat; projected EPSG:32618 x=E-580000,z=4512000-N; horizontal only","metadata":source_meta,"requests":self.budget["requests"],"bytes":self.budget["bytes"],"pilotRequests":self.budget["pilotRequests"],"pilotBytes":self.budget["pilotBytes"],"records":self.budget["records"],"attempts":self.budget["attempts"],"priorRecords":{k:prior["sources"][k] for k in ("city","brooklyn","structure","wpaa")},"priorArchives":prior["archives"],"stableMetadata":(self.root/"post-metadata-verified.json").is_file()}
    def build(self):
        for layer in ORDER:
            if layer=="cscl":self.source_graph()
            elif layer=="bridge_outline":self.bridge()
            else:self.direct(layer)
            print("compiled",layer,self.stats[layer],self.writer.total,flush=True)
        self.compare();self.writer.flush()
        coverage_counts={k:dict(Counter(v["layers"][k]["status"] for v in self.coverage.values())) for k in ORDER}
        index={"schema":1,"base":"f0baf02cc56b1a53eb2cd8653a74c4b63eacd92e","tileSizeM":512,"quantization":"delta integer local decimetres normally; decimal scale 100 when needed to preserve polygon validity. Points decimetres. Not source accuracy.","geometry":"A:[scale,ringsDelta] components; L:[scale,lineDelta] components; P:[x,z] local dm points","row":"[source ID, raw selected/source-derived attributes (see docs), flags, encoded geometry]","flags":{"fictionalLot":LOT,"buildingOverlap":BUILDING,"waterOverlap":WATER,"accessUnknown":ACCESS_UNKNOWN,"relativeLevelOrUnknown":LEVEL,"waterEvidenceUnknown":WATER_UNKNOWN,"sourceIdentityAmbiguous":IDENTITY_AMBIGUOUS},"nodeRule":"exact source lon/lat tuple + ordinal level; never connect mere XY crossing; no deck elevation or permission","layers":ORDER,"tileCount":len(self.ids),"packs":self.writer.packs,"tiles":{tid:self.writer.index.get(tid,{}) for tid in self.ids},"compressedBytes":self.writer.total}
        coverage={"schema":1,"tileCount":len(self.ids),"coverageByLayer":coverage_counts,"layerStats":self.stats,"accessPointMatches":dict(self.access_matches),"curbBoundaryMatches":dict(self.curb_matches),"gradeScreening":dict(self.grade_counts),"tiles":self.coverage,"pilotExamples":self.examples,"note":"Complete means the bounded source query was complete, not actual surface/access/grade certainty. Unknown or partial never grants a route."}
        atomic(self.out/"index.json",index);atomic(self.out/"coverage.json",coverage);atomic(self.out/"receipts.json",self.receipts());atomic(self.out/"pilot.json",json.loads((self.root/"pilot-validated.json").read_text()))
        total=sum(p.stat().st_size for p in self.out.iterdir() if p.is_file())
        if total>MAX_TRACKED:raise RuntimeError("tracked output cap")
        print("FINAL",json.dumps({"tiles":len(self.ids),"compressed":self.writer.total,"tracked":total,"coverage":coverage_counts}),flush=True)
def main():
    p=argparse.ArgumentParser();p.add_argument("repo");p.add_argument("cache");p.add_argument("out");a=p.parse_args()
    Atlas(Path(a.repo),Path(a.cache),Path(a.out)).build()
if __name__=="__main__":main()
