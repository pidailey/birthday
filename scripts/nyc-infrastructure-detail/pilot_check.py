"""Validate the fixed 12-tile pilot from exact cached responses before full acquisition."""
import json,lzma,hashlib,sys
from pathlib import Path
from collections import Counter
from shapely import STRtree
from geometry import transform_geom,bounds,encode,validate_encoded,canon
from collect import PILOT,LAYERS
from acquire import atomic,digest,PILOT_REQUESTS,PILOT_BYTES
def previous(repo,name):
    r=Path(repo)/"offline/nyc-infrastructure";s=json.loads((r/"sources.json").read_text());v=s["sources"][name];p=r/v["archive"];assert digest(p.read_bytes())==s["archives"][v["archive"]];a=lzma.decompress(p.read_bytes());b=a[v["offset"]:v["offset"]+v["bytes"]];assert digest(b)==v["sha256"];rows=json.loads(b);assert len(rows)==v["records"];return rows,v
def validate(repo,cache):
    root=Path(cache);b=json.loads((root/"budget.json").read_text());plan=json.loads((root/"pilot.json").read_text());assert set(plan["tiles"])==set(PILOT) and b["pilotRequests"]<=PILOT_REQUESTS and b["pilotBytes"]<=PILOT_BYTES
    tree=STRtree([bounds(i) for i in PILOT]);tiles=list(PILOT);out={}
    for layer,spec in LAYERS.items():
        key="pilot-"+layer;raw=(root/(key+".json")).read_bytes();assert digest(raw)==b["records"][key]["sha256"];rows=json.loads(raw);assert len(rows)==plan["layers"][layer]["rows"];counts=Counter();ids=set();per=Counter();observations=[]
        for r in rows:
            assert r["row_id"] not in ids;ids.add(r["row_id"]);counts["rows"]+=1
            try:g=transform_geom(r[spec[1]])
            except (ValueError,KeyError,TypeError):counts["invalid_source"]+=1;continue
            hits=tree.query(g,predicate="intersects")
            if not len(hits):counts["bbox_extra"]+=1
            for idx in hits:
                tid=tiles[int(idx)];v,bad=encode(g,tid);counts["quantization_rejects"]+=bad
                if v:validate_encoded(v);per[tid]+=1;observations.append([tid,r["row_id"],v])
                else:counts["empty_clip"]+=1
        out[layer]={"counts":dict(counts),"perTile":dict(per),"geometryReplaySha256":digest(canon(observations)),"rawSha256":digest(raw)}
    city,receipt=previous(repo,"city");bridge,br=previous(repo,"brooklyn");wpaa,wr=previous(repo,"wpaa")
    for name,rows,geom in [("cscl_cached",city,"the_geom"),("bridge_cached",bridge,"the_geom"),("wpaa_prior",wpaa,"the_geom")]:
        hits=0;bad=0
        for r in rows:
            try:g=transform_geom(r[geom])
            except (ValueError,KeyError,TypeError):bad+=1;continue
            if len(tree.query(g,predicate="intersects")):hits+=1
        out[name]={"sourceRows":len(rows),"pilotHits":hits,"invalid":bad}
    assert out["wpaa_prior"]["pilotHits"]==out["access_point"]["counts"].get("rows",0),"pilot WPAA point coverage discrepant"
    for name in ("capture","bridge"):
        key="doc-"+name;raw=(root/(key+".json")).read_bytes();assert digest(raw)==b["records"][key]["sha256"]
    assert "curb" in (root/"doc-capture.json").read_text().lower() and "pedestrian" in (root/"doc-bridge.json").read_text().lower()
    result={"schema":1,"stage":"validated_pilot","tiles":PILOT,"requests":b["pilotRequests"],"bytes":b["pilotBytes"],"layers":out}
    atomic(root/"pilot-validated.json",result);print(json.dumps(result,sort_keys=True))
if __name__=="__main__":validate(sys.argv[1],sys.argv[2])
