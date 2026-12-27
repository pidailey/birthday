"""Stable official SODA bbox/intersection pages, a fixed pilot then bounded tile clusters."""
from __future__ import annotations
import argparse,collections,json,math,urllib.parse
from pathlib import Path
from pyproj import Transformer
from acquire import Budget,HOST,DOCS,DATASETS,metadata,atomic
SIZE=512; E0=580000;N0=4512000
INV=Transformer.from_crs(32618,4326,always_xy=True)
PILOT={"7,4":"estate/Charles Street","6,4":"Hudson piers/shore","11,-1":"Times Square dense junction","13,-3":"Central Park south/underpass","15,-7":"park edge","9,10":"Brooklyn bridge over water","9,9":"bridge approach and streets","10,9":"Manhattan bridge approach","11,8":"Williamsburg bridge approach","16,-1":"Queensboro bridge waterfront","19,-16":"Macombs Dam approach","21,-25":"Inwood dense and park edge"}
# id, geometry column, stable source id, safe explicit attributes
LAYERS={
 "roadbed":("i36f-5ih7","the_geom","source_id",["feat_code","sub_code","status"]),
 "sidewalk":("52n9-sdep","the_geom","source_id",["feat_code","sub_code","status"]),
 "curb":("5xvt-8cbk","the_geom","source_id",["feat_code","sub_code","status"]),
 "open_space":("y6ja-fw4f","the_geom","source_id",["feat_code","sub_code","status","parknum","landuse"]),
 "park_property":("enfh-gkve","multipolygon","objectid",["gispropnum","typecategory","retired","borough"]),
 "hydro":("pjs3-c3z5","the_geom","source_id",["feat_code","sub_code","status","name"]),
 "access_point":("9y58-8zvz","the_geom","wpaa_id",[]),
 "access_area":("bug9-xeqp","the_geom","wpaa_id",[])}
META_KEY={"roadbed":"roadbed","sidewalk":"sidewalk_table","curb":"curb","open_space":"park_a","park_property":"park_b","hydro":"hydro","access_point":"access_points","access_area":"access_areas"}
PAGES={"roadbed":700,"sidewalk":400,"curb":1500,"open_space":1000,"park_property":400,"hydro":80,"access_point":500,"access_area":500}; PILOT_PAGE=8000
def tilexy(t):return tuple(map(int,t.split(",")))
def tile_box(t):
    x,z=tilexy(t);return x*SIZE,z*SIZE,(x+1)*SIZE,(z+1)*SIZE
def envelope(ids):
    boxes=list(map(tile_box,ids));return min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes)
def wkt(bounds):
    # Transform all four corners plus edge samples to a conservative WGS84 bbox.
    x,z,X,Z=bounds;pts=[]
    for i in range(9):
        u=i/8
        for a,b in [(x+(X-x)*u,z),(x+(X-x)*u,Z),(x,z+(Z-z)*u),(X,z+(Z-z)*u)]:
            pts.append(INV.transform(E0+a,N0-b))
    lo=math.floor((min(a for a,b in pts)-.00001)*1e7)/1e7;hi=math.ceil((max(a for a,b in pts)+.00001)*1e7)/1e7
    bot=math.floor((min(b for a,b in pts)-.00001)*1e7)/1e7;top=math.ceil((max(b for a,b in pts)+.00001)*1e7)/1e7
    return "POLYGON (("+",".join(f"{a:.7f} {b:.7f}" for a,b in [(lo,bot),(hi,bot),(hi,top),(lo,top),(lo,bot)])+"))"
def url_for(layer,boxes,limit,offset):
    ds,geom,source_id,attrs=LAYERS[layer]
    where="("+" OR ".join(f"intersects({geom}, '{wkt(x)}')" for x in boxes)+")"
    if layer=="park_property":where+=" AND borough='M'"
    # System row ID breaks ties, including several entrances of a WPAA property.
    select=":id as row_id,"+",".join([geom,source_id]+attrs)
    q={"$select":select,"$where":where,"$order":source_id+",:id","$limit":limit,"$offset":offset}
    return HOST+"/resource/"+ds+".json?"+urllib.parse.urlencode(q)
def pilot(b,manifest):
    assert set(PILOT)<=set(manifest["tiles"])
    result={}
    for layer in LAYERS:
        key="pilot-"+layer
        rows=b.get(key,url_for(layer,[tile_box(t) for t in PILOT],PILOT_PAGE,0))
        if not isinstance(rows,list) or len(rows)>=PILOT_PAGE:raise RuntimeError("pilot truncated/invalid "+layer)
        ids=[r.get("row_id") for r in rows]
        if None in ids or len(set(ids))!=len(ids):raise ValueError("pilot duplicate or missing source row ID "+layer)
        result[layer]={"rows":len(rows),"key":key};print(layer,len(rows),b.d["pilotBytes"],flush=True)
    for key in ("capture","bridge"):
        try:
            raw=b.get("doc-"+key,DOCS[key],1024*1024,parse=False)
            result[key]={"key":"doc-"+key,"bytes":len(raw.encode()),"status":"retrieved"}
        except Exception as e:
            result[key]={"status":"unavailable","error":type(e).__name__}
            print("reference unavailable",key,type(e).__name__,flush=True)
    atomic(b.root/"pilot.json",{"tiles":PILOT,"layers":result});return result
def clusters(manifest,step=6):
    out=collections.defaultdict(list)
    for tid in manifest["tiles"]:
        x,z=tilexy(tid);out[f"{x//step},{z//step}"].append(tid)
    return {k:sorted(v,key=tilexy) for k,v in sorted(out.items(),key=lambda q:tilexy(q[0]))}
def full(b,manifest):
    records_path=b.root/"clusters.json"
    records=json.loads(records_path.read_text()) if records_path.exists() else {}
    for cluster,ids in clusters(manifest).items():
        # One conservative cluster bbox covers at most 36 mapped 512m tiles,
        # then the compiler clips each actual tile. No unfiltered city download.
        state=records.setdefault(cluster,{"tiles":ids,"bounds":envelope(ids),"layers":{}})
        for layer in LAYERS:
            if state["layers"].get(layer,{}).get("complete"):continue
            code=cluster.replace("-","m").replace(",","_")
            keys=[];row_ids=set();offset=0;page=PAGES[layer]
            try:
                while True:
                    key=f"full-{code}-{layer}-{offset:06d}"
                    rows=b.get(key,url_for(layer,[envelope(ids)],page,offset))
                    if not isinstance(rows,list) or len(rows)>page:raise ValueError("page shape")
                    ids0=[r.get("row_id") for r in rows]
                    if None in ids0 or len(set(ids0))!=len(ids0) or row_ids.intersection(ids0):raise ValueError("duplicate page rows")
                    row_ids.update(ids0);keys.append(key)
                    if len(rows)<page:break
                    offset+=len(rows)
                state["layers"][layer]={"complete":True,"keys":keys,"rows":len(row_ids)}
            except Exception as e:
                state["layers"][layer]={"complete":False,"keys":keys,"rows":len(row_ids),"error":type(e).__name__,"reason":str(e)[:180]}
                atomic(records_path,records)
                if b.remaining()<=0 or b.d["requests"]>=400:raise
            atomic(records_path,records)
            print(cluster,layer,state["layers"][layer]["rows"],state["layers"][layer]["complete"],b.d["requests"],b.d["bytes"],flush=True)
def stable_metadata(b,phase):
    for name,ds in {**DATASETS,"sidewalk_table":"52n9-sdep"}.items():
        key="meta-"+name;old=json.loads((b.root/(key+".json")).read_bytes());new=b.get(f"meta-{phase}-{name}",HOST+"/api/views/"+ds+".json",2*1024*1024)
        fields=lambda d:(d.get("id"),d.get("name"),d.get("attribution"),d.get("rowsUpdatedAt"),d.get("publicationDate"),[(c.get("fieldName"),c.get("dataTypeName")) for c in d.get("columns",[])])
        if fields(old)!=fields(new):raise RuntimeError("changed source metadata "+name)
    atomic(b.root/(f"{phase}-metadata-verified.json"),{"sourceCount":10,"phase":phase,"stable":True})
def main():
    p=argparse.ArgumentParser();p.add_argument("repo");p.add_argument("cache");p.add_argument("--stage",choices=["pilot","full"],required=True);a=p.parse_args()
    manifest=json.loads((Path(a.repo)/"public/nyc-data/manifest.json").read_text());b=Budget(a.cache,a.stage)
    if a.stage=="pilot":pilot(b,manifest)
    else:
        assert (b.root/"pilot-validated.json").is_file(),"validated pilot required"
        stable_metadata(b,"pre")
        full(b,manifest)
        stable_metadata(b,"post")
if __name__=="__main__":main()
