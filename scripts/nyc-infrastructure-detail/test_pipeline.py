"""Offline unit tests; no live API or credentials."""
import gzip,hashlib,json,tempfile,unittest,urllib.error
from pathlib import Path
from unittest.mock import patch
import shapely.geometry as sg
from pyproj import Transformer
import acquire,collect,compile_atlas
from geometry import *
class GeoTests(unittest.TestCase):
    def test_crs_and_units(self):
        inv=Transformer.from_crs(32618,4326,always_xy=True)
        lon,lat=inv.transform(E0+3778,N0-2241)
        g=transform_geom({"type":"Point","coordinates":[lon,lat]})
        self.assertAlmostEqual(g.x,3778,5);self.assertAlmostEqual(g.y,2241,5)
        self.assertEqual(width_mm({"streetwidth":"24"}),7315);self.assertIsNone(width_mm({"streetwidth":"0"}));self.assertIsNone(width_mm({"streetwidth":"unknown"}))
    def test_polygon_holes_and_bad_source(self):
        g=sg.Polygon([(10,10),(80,10),(80,80),(10,80)], [[(20,20),(30,20),(30,30),(20,30)]])
        v,bad=encode(g,"0,0");self.assertEqual(bad,0);self.assertTrue(validate_encoded(v));self.assertEqual(len(v[1][0][1]),2)
        with self.assertRaises(ValueError):transform_geom({"type":"Polygon","coordinates":[[[-74.01,40.71],[-74.0,40.72],[-74.01,40.72],[-74.0,40.71],[-74.01,40.71]]]})
    def test_direction_and_tile_seam(self):
        g=sg.LineString([(510,12),(512,12.04),(514,12.08)])
        a,_=encode(g,"0,0");b,_=encode(g,"1,0")
        def pts(v):scale,line=v[1][0];return [(x/scale,z/scale) for x,z in undelta(line,scale)]
        self.assertEqual(pts(a)[-1][0],512);self.assertEqual(pts(b)[0][0],0)
        self.assertEqual(pts(a)[-1][1],pts(b)[0][1]);self.assertLess(pts(a)[0][0],pts(a)[-1][0])
        with self.assertRaises(ValueError):validate_encoded(["L",[[10,[6000,0,1,1]]]])
        with self.assertRaises(ValueError):validate_encoded(["A",[[10,[[0,0,1,1]]]]])
    def test_level_never_elevation_or_xy_connection(self):
        a={"the_geom":{"type":"MultiLineString","coordinates":[[[-74.01,40.71],[-74.0,40.72]]]},"status":"2","from_level_code":"13","to_level_code":"13"}
        b={**a,"to_level_code":"17"}
        self.assertNotEqual(nodes(a)[1],nodes(b)[1])
        self.assertIsNone(nodes({**a,"from_level_code":"99"}));self.assertIsNone(nodes({**a,"status":"3"}))
        self.assertTrue(compile_atlas.positive(estate().centroid,estate()))
    def test_estate_and_water_overlap_flags_are_not_permissions(self):
        lot=estate();point=lot.centroid;water=sg.box(point.x-1,point.y-1,point.x+1,point.y+1)
        fake=type("A",(),{"lot":lot,"base_tree":lambda self,t:STRtree([]),"waters":{"7,4":[water]},"coverage":{"7,4":{"layers":{"hydro":{"status":"complete"}}}}})()
        val=compile_atlas.Atlas.flags(fake,point,"7,4","access_point")
        self.assertTrue(val&compile_atlas.LOT);self.assertTrue(val&compile_atlas.WATER);self.assertTrue(val&compile_atlas.ACCESS_UNKNOWN)
        self.assertEqual(compile_atlas.Atlas.flags(fake,sg.Point(100,100),"7,4","roadbed"),compile_atlas.ACCESS_UNKNOWN)
    def test_curb_match_requires_unique_geometric_agreement(self):
        fake=type("A",(),{"boundaries":{"roadbed":{"0,0":[("a",sg.LineString([(0,0),(10,0)]))]}}})()
        curb=sg.LineString([(0,.1),(10,.1)])
        q=compile_atlas.Atlas.link(fake,curb,"0,0","roadbed");self.assertEqual(q[:2],["derived_unique","a"])
        fake.boundaries["roadbed"]["0,0"].append(("b",sg.LineString([(0,.2),(10,.2)])))
        self.assertEqual(compile_atlas.Atlas.link(fake,curb,"0,0","roadbed")[0],"ambiguous")
        self.assertEqual(compile_atlas.Atlas.link(fake,sg.LineString([(0,50),(10,50)]),"0,0","roadbed")[0],"unknown")
class Response:
    status=200
    def __init__(self,b,headers=None):self.b=b;self.off=0;self.headers=headers or {"Content-Length":str(len(b))}
    def __enter__(self):return self
    def __exit__(self,*a):pass
    def read(self,n):x=self.b[self.off:self.off+n];self.off+=len(x);return x
class AcquireTests(unittest.TestCase):
    @patch("acquire.time.sleep")
    def test_retry_after_counts_and_verified_replay(self,sleep):
        with tempfile.TemporaryDirectory() as d:
            b=acquire.Budget(d);u=acquire.HOST+"/api/views/abcd-1234.json"
            error=urllib.error.HTTPError(u,429,"busy",{"Retry-After":"2"},None)
            with patch("urllib.request.urlopen",side_effect=[error,Response(b'{"ok":1}')]) as get:
                self.assertEqual(b.get("a",u),{"ok":1});self.assertEqual(get.call_count,2);self.assertEqual(b.d["requests"],2);self.assertEqual(b.d["bytes"],8)
                self.assertEqual(b.get("a",u),{"ok":1});self.assertEqual(get.call_count,2)
                self.assertTrue(any(x.args==(2,) for x in sleep.call_args_list))
            (Path(d)/"a.json").write_text("corrupt")
            with self.assertRaises(ValueError):b.get("a",u)
    @patch("acquire.time.sleep")
    def test_malformed_oversize_and_request_cap(self,sleep):
        with tempfile.TemporaryDirectory() as d:
            b=acquire.Budget(d);u=acquire.HOST+"/resource/abcd-1234.json"
            with patch("urllib.request.urlopen",return_value=Response(b"{}",{"Content-Length":"100"})):
                with self.assertRaises(RuntimeError):b.get("over",u,2)
            with patch("urllib.request.urlopen",return_value=Response(b"invalid")):
                with self.assertRaises(ValueError):b.get("malformed",u)
            b.d["pilotRequests"]=acquire.PILOT_REQUESTS
            with patch("urllib.request.urlopen") as get:
                with self.assertRaises(RuntimeError):b.get("overcap",u)
                get.assert_not_called()
    def test_metadata_revision_stops(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);raw={"id":"id","name":"n","attribution":"a","rowsUpdatedAt":1,"publicationDate":1,"columns":[]}
            for k in list(collect.DATASETS)+["sidewalk_table"]:(root/("meta-"+k+".json")).write_text(json.dumps(raw))
            b=type("Budget",(),{"root":root,"get":lambda s,*a:{**raw,"rowsUpdatedAt":2}})()
            with self.assertRaises(RuntimeError):collect.stable_metadata(b,"pre")
    def test_duplicate_paging_is_partial_not_complete(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);b=type("Budget",(),{"root":root,"d":{"requests":0,"bytes":0},"get":lambda *a:[{"row_id":"x"}],"remaining":lambda s:1000})()
            with patch.dict(collect.LAYERS,{"roadbed":collect.LAYERS["roadbed"]},clear=True),patch.dict(collect.PAGES,{"roadbed":1},clear=True):
                collect.full(b,{"tiles":{"0,0":[]}})
            state=json.loads((root/"clusters.json").read_text())["0,0"]["layers"]["roadbed"];self.assertFalse(state["complete"]);self.assertIn("duplicate",state["reason"])
class PackTests(unittest.TestCase):
    def test_deterministic_bounded_pack_and_cap(self):
        with tempfile.TemporaryDirectory() as a,tempfile.TemporaryDirectory() as b:
            for d in (a,b):
                w=compile_atlas.Writer(Path(d));w.add("0,0","curb",[["id",[],8,["L",[[10,[0,0,1,1]]]]]]);w.flush()
            self.assertEqual((Path(a)/"pack-000.bin").read_bytes(),(Path(b)/"pack-000.bin").read_bytes())
            with patch.object(compile_atlas,"MAX_COMPRESSED",1):
                w=compile_atlas.Writer(Path(a));with_error=False
                try:w.add("0,0","curb",[["id",[],8,["L",[[10,[0,0,1,1]]]]]])
                except RuntimeError:with_error=True
                self.assertTrue(with_error)
if __name__=="__main__":unittest.main()
