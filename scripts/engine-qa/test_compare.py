import copy
import json
from pathlib import Path
import tempfile
import unittest
from compare import compare,assess,matched_camera

def fixture(rev,rows):
    return {"revision":rev,"distSha256":"0"*64,"mode":"soak","ranges":True,"browser":"test","hardwareRequested":False,"walkClock":False,
            "probeVersion":2,"viewport":[640,360],"complete":True,"errors":[],"checks":{"movement":True},"shots":{},
            "stages":{"back":{"rows":rows,"city":{"backend":"webgl2","quality":"Performance","reduced":True,"weather":{},"position":{"x":1,"z":2},"loaded":7,"sidecarPackBytes":0}}}}

class CompareTests(unittest.TestCase):
    def test_exact_checks_not_fps(self):
        with tempfile.TemporaryDirectory() as d:
            base=Path(d)/"base";after=Path(d)/"after";base.mkdir();after.mkdir()
            (base/"results.json").write_text(json.dumps(fixture("a",8)));(after/"results.json").write_text(json.dumps(fixture("b",4)))
            report=compare(base,after);self.assertEqual(report["stages"]["back"]["metrics"]["rowRequestsResourceTiming"]["delta"],-4)
            self.assertTrue(report["stages"]["back"]["matchedCamera"])
            self.assertEqual(report["afterFailures"],[])
    def test_mismatched_workloads_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            a=Path(d)/"a";b=Path(d)/"b";a.mkdir();b.mkdir()
            x=fixture("a",8);y=fixture("b",4);y["ranges"]=False
            (a/"results.json").write_text(json.dumps(x));(b/"results.json").write_text(json.dumps(y))
            with self.assertRaisesRegex(ValueError,"incomparable"):compare(a,b)
    def test_bounds_and_failure_surface(self):
        d=fixture("a",5);d["stages"]["back"]["city"]["loaded"]=8;d["checks"]["movement"]=False
        self.assertEqual(assess(d),["movement","back: residency exceeded"])
    def test_warm_route_regression_budgets(self):
        d=fixture("a",9)
        a=copy.deepcopy(d["stages"]["back"]);b=copy.deepcopy(a)
        a.update(served={"rowRequests":23},live={"buffers":363})
        b.update(served={"rowRequests":37},live={"buffers":501})
        d["stages"].update(repeat0=a,repeat1=b)
        self.assertEqual(assess(d),["warm route re-download: +14","repeated route buffer growth: +138"])
        b.update(served={"rowRequests":24},live={"buffers":400})
        self.assertEqual(assess(d),[])
        b.update(served={"rowRequests":50},live={"buffers":900})
        b["city"]["position"]["x"]+=1
        self.assertEqual(assess(d),[])
    def test_camera_mismatch(self):
        a=fixture("a",8)["stages"]["back"];b=fixture("b",4)["stages"]["back"]
        b["city"]["position"]["x"]=1.2
        self.assertFalse(matched_camera(a,b))
if __name__=="__main__":unittest.main()
