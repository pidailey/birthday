"""Run a finite, isolated set of browser scenarios on exact attested builds."""
import argparse,json,re,subprocess,sys
from pathlib import Path
from compare import compare,assess
from manhattan_contract import fresh_evidence_directory

HERE=Path(__file__).resolve().parent
MODES=("city","estate","touch","failure","soak")

def run_one(dist,build,out,mode,ranges,loops,timeout,width,height):
    fresh_evidence_directory(out)
    cmd=[sys.executable,str(HERE/"bench.py"),str(dist),str(out),"--build",str(build),"--mode",mode,
         "--loops",str(loops),"--width",str(width),"--height",str(height)]
    if ranges:cmd.append("--ranges")
    with (out/"run.log").open("w") as log:
        try:
            p=subprocess.run(cmd,stdout=log,stderr=subprocess.STDOUT,timeout=timeout,check=False)
            status=p.returncode
        except subprocess.TimeoutExpired:
            status="timeout"
    f=out/"results.json"
    if not f.is_file():
        return {"status":status,"result":None,"issues":["Missing QA evidence"]}
    try:
        result=json.loads(f.read_bytes())
        receipt=json.loads(build.read_text())
        if (not isinstance(result,dict) or not isinstance(receipt,dict) or
                not re.fullmatch(r"[0-9a-f]{40}",str(receipt.get("revision"))) or
                not re.fullmatch(r"[0-9a-f]{64}",str(receipt.get("sha256"))) or
                not isinstance(result.get("complete"),bool) or
                not isinstance(result.get("errors"),list) or
                not isinstance(result.get("checks"),dict) or
                not isinstance(result.get("stages"),dict) or
                (result["complete"] and (not result["checks"] or not result["stages"]))):
            raise ValueError("Invalid evidence")
        if (result.get("revision")!=receipt["revision"] or
                result.get("distSha256")!=receipt["sha256"] or
                result.get("mode")!=mode or result.get("ranges")!=ranges or
                result.get("viewport")!=[width,height]):
            return {"status":status,"result":None,"issues":["Evidence does not match the reviewed build or scenario"]}
        issues=assess(result)
    except (ValueError,OSError,TypeError,AttributeError):
        return {"status":status,"result":None,"issues":["Malformed or unreadable QA evidence"]}
    return {"status":status,"result":str(f.name),"issues":issues}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for k in ("baseline-dist","baseline-build","candidate-dist","candidate-build","output"):
        p.add_argument("--"+k,type=Path,required=True)
    p.add_argument("--modes",nargs="+",choices=MODES,default=list(MODES))
    p.add_argument("--loops",type=int,default=2)
    p.add_argument("--timeout",type=int,default=600)
    p.add_argument("--width",type=int,default=640);p.add_argument("--height",type=int,default=360)
    p.add_argument("--ranges",action="store_true")
    args=p.parse_args()
    if len(set(args.modes))!=len(args.modes) or not 1<=args.loops<=10 or not 60<=args.timeout<=900:raise ValueError("bounded scenarios only")
    fresh_evidence_directory(args.output)
    summary={"schema":1,"modes":{}}
    for mode in args.modes:
        a=args.output/("baseline-"+mode);b=args.output/("candidate-"+mode)
        before=run_one(args.baseline_dist,args.baseline_build,a,mode,args.ranges,args.loops,args.timeout,args.width,args.height)
        after=run_one(args.candidate_dist,args.candidate_build,b,mode,args.ranges,args.loops,args.timeout,args.width,args.height)
        result={"before":before,"after":after}
        if before["result"] and after["result"]:
            try:
                report=compare(a,b);name="comparison-"+mode+".json"
                (args.output/name).write_text(json.dumps(report,sort_keys=True,indent=1)+"\n")
                result["comparison"]=name
            except ValueError as e:result["comparisonError"]=str(e)
        summary["modes"][mode]=result
        (args.output/"summary.json").write_text(json.dumps(summary,indent=1,sort_keys=True)+"\n")
        print(mode,result,flush=True)
    # Candidate functional/resource gates, not unstable software exact FPS.
    return int(any(r["after"]["status"]!=0 or r["after"]["issues"] for r in summary["modes"].values()))

if __name__=="__main__":raise SystemExit(main())
