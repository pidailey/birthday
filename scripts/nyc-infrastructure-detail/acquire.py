"""Bounded, resumable official NYC source acquisition. Raw files stay outside Git."""
from __future__ import annotations
import argparse,hashlib,json,os,time,urllib.parse,urllib.request,urllib.error
from pathlib import Path
from datetime import datetime,timezone
HOST="https://data.cityofnewyork.us"
DATASETS={"roadbed":"i36f-5ih7","sidewalk":"vfx9-tbb6","curb":"5xvt-8cbk","cscl":"inkn-q76z","park_a":"y6ja-fw4f","park_b":"enfh-gkve","hydro":"pjs3-c3z5","access_points":"9y58-8zvz","access_areas":"bug9-xeqp"}
DOCS={"capture":"https://raw.githubusercontent.com/CityOfNewYork/nyc-planimetrics/main/Capture_Rules.md","bridge":"https://www.nyc.gov/html/dot/html/infrastructure/brooklyn-bridge.shtml"}
MAX_REQUESTS=400;MAX_BYTES=250*1024*1024;PILOT_REQUESTS=20;PILOT_BYTES=25*1024*1024
def utc():return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
def digest(b):return hashlib.sha256(b).hexdigest()
def atomic(path,data):
    tmp=path.with_suffix(path.suffix+".tmp");tmp.write_text(json.dumps(data,sort_keys=True,indent=1)+"\n");tmp.replace(path)
class Budget:
    def __init__(self,cache,stage="pilot"):
        self.root=Path(cache);self.root.mkdir(parents=True,exist_ok=True);self.file=self.root/"budget.json";self.stage=stage
        self.d=json.loads(self.file.read_text()) if self.file.exists() else {"schema":1,"requests":0,"bytes":0,"pilotRequests":0,"pilotBytes":0,"records":{},"attempts":[],"lastStart":0}
    def save(self):atomic(self.file,self.d)
    def remaining(self):
        d=self.d
        return min(MAX_BYTES-d["bytes"],PILOT_BYTES-d["pilotBytes"] if self.stage=="pilot" else MAX_BYTES)
    def get(self,key,url,maxbody=12*1024*1024,parse=True):
        assert (url.startswith(HOST+"/") or url in DOCS.values()) and key.replace("-","").replace("_","").isalnum()
        path=self.root/(key+".json");d=self.d;old=d["records"].get(key)
        if old:
            b=path.read_bytes()
            if old["url"]!=url or digest(b)!=old["sha256"]:raise ValueError("cache identity mismatch "+key)
            return json.loads(b) if parse else b.decode("utf-8",errors="replace")
        for retry in range(3):
            if d["requests"]>=MAX_REQUESTS or (self.stage=="pilot" and d["pilotRequests"]>=PILOT_REQUESTS):raise RuntimeError("request budget exhausted")
            allowed=min(maxbody,self.remaining())
            if allowed<=0:raise RuntimeError("byte budget exhausted")
            time.sleep(max(0,1.06-(time.time()-d["lastStart"])))
            d["requests"]+=1;d["pilotRequests"]+=int(self.stage=="pilot");d["lastStart"]=time.time()
            attempt={"key":key,"utc":utc(),"stage":self.stage,"retry":retry,"bytes":0,"status":"started"}
            d["attempts"].append(attempt);self.save()
            try:
                req=urllib.request.Request(url,headers={"User-Agent":"Public-infrastructure-evidence/1.0","Accept":"application/json" if parse else "text/html,text/plain","Accept-Encoding":"identity"})
                with urllib.request.urlopen(req,timeout=60) as res:
                    attempt["status"]=res.status
                    length=res.headers.get("Content-Length")
                    if length is not None and int(length)>allowed:raise RuntimeError("declared response exceeds remaining budget")
                    chunks=[];size=0
                    while True:
                        if size==allowed:
                            if length is not None and size==int(length):break
                            raise RuntimeError("response meets strict byte budget boundary")
                        chunk=res.read(min(65536,allowed-size))
                        if not chunk:break
                        size+=len(chunk);d["bytes"]+=len(chunk);d["pilotBytes"]+=len(chunk)*int(self.stage=="pilot");attempt["bytes"]+=len(chunk);self.save()
                        if size>allowed:raise RuntimeError("response exceeds remaining budget")
                        chunks.append(chunk)
                    raw=b"".join(chunks);obj=json.loads(raw) if parse else raw.decode("utf-8",errors="replace")
                    if parse and not isinstance(obj,(dict,list)):raise ValueError("unexpected API JSON")
                    path.write_bytes(raw);d["records"][key]={"url":url,"sha256":digest(raw),"bytes":len(raw),"utc":attempt["utc"],"stage":self.stage};self.save();return obj
            except urllib.error.HTTPError as e:
                attempt["status"]=e.code;self.save()
                if e.code==429 and retry<2:
                    wait=e.headers.get("Retry-After","60")
                    try:delay=max(1,int(wait))
                    except ValueError:raise RuntimeError("non-numeric Retry-After; stop")
                    if delay>120:raise RuntimeError("long Retry-After; checkpoint")
                    time.sleep(delay);continue
                # 4xx is a source/schema rejection, not a reason to blind retry.
                if e.code>=500 and retry<2:time.sleep(2**retry);continue
                raise
            except (TimeoutError,urllib.error.URLError) as e:
                attempt["status"]=type(e).__name__;self.save()
                if retry>=2:raise
                time.sleep(2**retry)
            except Exception as e:
                attempt["status"]=type(e).__name__;self.save();raise
        raise RuntimeError("retry limit")
def metadata(budget,name,dataset):
    return budget.get("meta-"+name,HOST+"/api/views/"+dataset+".json",2*1024*1024)
def summary(name,d):
    return {"layer":name,"id":d.get("id"),"name":d.get("name"),"attribution":d.get("attribution"),"rowsUpdatedAt":d.get("rowsUpdatedAt"),"publicationDate":d.get("publicationDate"),"license":d.get("license"),"description":str(d.get("description",""))[:1200],"columns":[{"name":c.get("fieldName"),"type":c.get("dataTypeName"),"description":str(c.get("description",""))[:150]} for c in d.get("columns",[]) if c.get("fieldName") and not c["fieldName"].startswith(":")]}
def main():
    p=argparse.ArgumentParser();p.add_argument("cache");p.add_argument("--stage",choices=["pilot","full"],default="pilot");a=p.parse_args();b=Budget(a.cache,a.stage)
    for name,ds in {**DATASETS,"sidewalk_table":"52n9-sdep"}.items():
        try:d=metadata(b,name,ds);print(json.dumps(summary(name,d)),flush=True)
        except Exception as e:print(json.dumps({"layer":name,"id":ds,"error":type(e).__name__,"status":getattr(e,"code",None)}),flush=True)
if __name__=="__main__":main()
