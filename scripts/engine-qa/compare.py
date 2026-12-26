"""Compare immutable loopback QA runs without treating software callbacks as FPS."""
import argparse
import hashlib
import json
import math
from pathlib import Path


def delta(a,b):
    if not isinstance(a,(int,float)) or not isinstance(b,(int,float)):return None
    return {"before":a,"after":b,"delta":b-a,"percent":round((b-a)/a*100,2) if a else None}


def get(obj,path):
    for key in path.split("."):
        if not isinstance(obj,dict): return None
        obj=obj.get(key)
    return obj


def matched_camera(a,b):
    x,y=a.get("city"),b.get("city")
    if not x or not y:return False
    if any(x.get(k)!=y.get(k) for k in ("backend","quality","reduced","weather")):return False
    p,q=x.get("position",{}),y.get("position",{})
    if not all(k in p and k in q for k in ("x","z")):return False
    return math.hypot(p["x"]-q["x"],p["z"]-q["z"])<.1


METRICS={
    "elapsedMs":"now","firstActualDrawMs":"firstDraw","rowRequestsResourceTiming":"rows",
    "rowEncodedBodyBytes":"rowBytes","rowTransferBytes":"rowTransferBytes",
    "serverRowRequests":"served.rowRequests","serverRowBodyBytes":"served.rowBodyBytes",
    "serverDetailRequests":"served.detailRequests","serverDetailBodyBytes":"served.detailBodyBytes",
    "liveBuffers":"live.buffers","liveBufferByteEstimate":"live.bufferBytes",
    "liveTextures":"live.textures","programs":"live.programs","shaderCompiles":"live.compiles",
    "uploadedBufferBytesEstimate":"live.uploadedBytes","heapNow":"heapNow","timers":"timers",
    "intervals":"intervals","workers":"workers","residentTiles":"city.loaded",
    "pendingTiles":"city.pending","detailTiles":"city.detailTiles","drawCalls":"city.drawCalls",
    "triangles":"city.triangles","submissionP95Ms":"stage.submissionIntervals.p95",
    "callbackP95Ms":"stage.frames.p95","longTaskP95Ms":"stage.longTasks.p95",
}


def screenshots(base,after,name,a,b):
    pa,pb=base/(name+".png"),after/(name+".png")
    if not pa.is_file() or not pb.is_file():return None
    ah,bh=hashlib.sha256(pa.read_bytes()).hexdigest(),hashlib.sha256(pb.read_bytes()).hexdigest()
    if a.get("shots",{}).get(name)!=ah or b.get("shots",{}).get(name)!=bh:
        raise ValueError("screenshot hash mismatch: "+name)
    result={"beforeSha256":ah,"afterSha256":bh,"byteIdentical":ah==bh}
    try:
        from PIL import Image,ImageChops,ImageStat
    except ImportError:
        result["pixelComparison"]="Pillow unavailable; hashes only"
        return result
    x,y=Image.open(pa).convert("RGB"),Image.open(pb).convert("RGB")
    if x.size!=y.size:return dict(result,pixelComparison="different image sizes")
    diff=ImageChops.difference(x,y)
    stats=ImageStat.Stat(diff)
    r,g,bands=diff.split()
    histogram=ImageChops.lighter(ImageChops.lighter(r,g),bands).histogram()
    result.update(width=x.width,height=x.height,meanAbsoluteChannelError=round(sum(stats.mean)/3,4),
                  differingPixels=sum(histogram[1:]),
                  pixelsOver16=sum(histogram[17:]),
                  pixels=x.width*x.height)
    return result


def assess(report):
    failures=[]
    if not report.get("complete"):failures.append("incomplete browser route")
    if report.get("errors"):failures.append("page errors or crash")
    failures.extend(k for k,v in report.get("checks",{}).items() if not v)
    for name,stage in report.get("stages",{}).items():
        c=stage.get("city")
        if c:
            limit=7 if c.get("reduced") else (9 if report.get("mode")=="touch" else 16)
            if c.get("loaded",0)>limit:failures.append(name+": residency exceeded")
            if c.get("sidecarPackBytes",0)>4*1024*1024:failures.append(name+": detail cache exceeded")
            if get(c,"mapCache.bytes") not in (None,) and get(c,"mapCache.bytes")>4*1024*1024:failures.append(name+": row cache exceeded")
    # A fixed two-or-more-return loop should not download the same warm rows
    # repeatedly or retain more objects each visit. These conservative bounds
    # come from the measured repeat0/repeat1 deltas (baseline +14 requests /
    # +138 objects, candidate +0/+0), not software frame rates.
    if report.get("mode")=="soak" and report.get("probeVersion",0)>=2:
        repeats=sorted(((int(k[6:]),v) for k,v in report.get("stages",{}).items()
                        if k.startswith("repeat") and k[6:].isdigit()),key=lambda a:a[0])
        if len(repeats)>=2:
            first,last=repeats[0][1],repeats[-1][1]
            if matched_camera(first,last) and all(get(first,p)==get(last,p) for p in ("city.drawCalls","city.triangles","city.loaded")):
                for path,limit,label in (("served.rowRequests",2,"warm route re-download"),
                                         ("live.buffers",64,"repeated route buffer growth")):
                    a,b=get(first,path),get(last,path)
                    if isinstance(a,int) and isinstance(b,int) and b-a>limit:
                        failures.append(label+": +"+str(b-a))
    return failures


def compare(before,after):
    a=json.loads((before/"results.json").read_bytes());b=json.loads((after/"results.json").read_bytes())
    for k in ("mode","ranges","hardwareRequested","browser","walkClock","probeVersion","viewport"):
        if a.get(k)!=b.get(k):raise ValueError("incomparable runs: "+k)
    if bool(a.get("estateShotSkipped"))!=bool(b.get("estateShotSkipped")):raise ValueError("incomparable runs: estate screenshot policy")
    stages={}
    for name in a["stages"]:
        if name not in b["stages"]:continue
        x,y=a["stages"][name],b["stages"][name]
        stages[name]={"matchedCamera":matched_camera(x,y),
                     "metrics":{label:d for label,path in METRICS.items()
                                if (d:=delta(get(x,path),get(y,path))) is not None}}
        shot=screenshots(before,after,name,a,b)
        if shot:stages[name]["screenshot"]=shot
    return {"schema":1,"before":a["revision"],"after":b["revision"],"beforeDistSha256":a["distSha256"],"afterDistSha256":b["distSha256"],
            "mode":a["mode"],"ranges":a["ranges"],"browser":a["browser"],
            "backendLabels":sorted({v.get("renderer","") for r in (a,b) for v in r["stages"].values()}),
            "beforeFailures":assess(a),"afterFailures":assess(b),"stages":stages,
            "finalServerCounts":{"before":a.get("served"),"after":b.get("served")},
            "postGcHeapBytes":delta(a.get("postGcHeap"),b.get("postGcHeap")),
            "meaning":"Callback/submission timings and WebGL buffer counts are proxies, not hardware GPU FPS or exact GPU memory. Pixel differences may reflect frames/time; review matched camera screenshots. Do not gate on software timing."}


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("before",type=Path);p.add_argument("after",type=Path);p.add_argument("out",type=Path)
    args=p.parse_args();r=compare(args.before,args.after);args.out.write_text(json.dumps(r,sort_keys=True,indent=2)+"\n")
    print("before",r["before"],"after",r["after"],"candidate issues",r["afterFailures"])
    if r["afterFailures"]:raise SystemExit(1)
