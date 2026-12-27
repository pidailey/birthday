import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as THREE from "three";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {indexStreetPolygons,footstepSurface} from "../src/nyc/street-surface-index.ts";
import {supportedCurb,supportedStamp} from "../src/nyc/street-surface-support.ts";
import {curbObservation,centerlineSignature} from "../src/nyc/curb-observations.ts";
import {buildStreetDetail} from "../src/nyc/street-detail.ts";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
import {tileHeight,tileOrigin} from "../src/nyc/model.ts";
import {cityStart,estateToCity} from "../src/nyc/site.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
const rect=(a,b,c,d)=>[[a*10,b*10,c*10,b*10,c*10,d*10,a*10,d*10]];
const building=(x,z,w,d,id)=>[100,10,1900,id,0,rect(x,z,x+w,z+d)];
const box=(x,z,w,l)=>({x,z,dx:1,dz:0,halfWidth:w,halfLength:l});
const q=(x,z)=>({x,z});
const read=p=>readFileSync(new URL(p,import.meta.url));
const game=p=>read("../public/nyc-data/"+p);
const manifest=JSON.parse(game("manifest.json"));
function load(id){
  const [file,at,n]=manifest.tiles[id];
  return JSON.parse(gunzipSync(game(file).subarray(at,at+n)));
}

test("late adjacent surveyed structures trigger one revision and block exact overhang and swept routes",()=>{
  const space=new StreetSpace();
  const a={id:"0,0",b:[]},b={id:"1,0",b:[building(-.15,3,.1,1,57)]},far={id:"4,4",b:[]};
  space.add(a);space.add(far);
  const revision=space.revision("0,0"),farRevision=space.revision("4,4"),local=space.local("0,0");
  assert.ok(local.boxClear(box(511,3.5,.3,1.1)));
  assert.ok(space.segmentFree(q(511,3.5),q(513,3.5),.02));
  space.add(b);
  assert.ok(space.revision("0,0")>revision);
  const nextLocal=space.local("0,0");
  assert.notEqual(nextLocal.structureToken,local.structureToken,"clearance cache cannot outlive changed neighbours");
  assert.equal(space.revision("4,4"),farRevision);
  assert.ok(!local.boxClear(box(511,3.5,.3,1.1)));
  assert.ok(space.free(511,3.5,.02)&&space.free(513,3.5,.02));
  assert.equal(space.segmentFree(q(511,3.5),q(513,3.5),.02),false,"sub-sample wall");
  assert.ok(nextLocal.reserve("prop",30,43,.3));
  assert.equal(space.segmentFree(q(29,43),q(31,43),.03),false,"reserved fixture between waypoints");
  const before=space.revision("0,0");space.drop("1,0");
  assert.ok(space.revision("0,0")>before);
  assert.ok(space.segmentFree(q(511,3.5),q(513,3.5),.02));
  assert.equal(space.revision("1,0"),0);
  const l=estateToCity(11,32),r=estateToCity(25,32);
  assert.ok(!space.segmentFree(l,r,.17),"protected mansion approach cannot be cut by moving props");
});

test("exact support rejects tiny holes, interior surveyed obstruction and clipped surface seams",()=>{
  const outer=rect(0,0,10,10)[0],small=rect(5.1,5.1,5.2,5.2)[0];
  const idx=indexStreetPolygons([[outer,small]]),points=[q(4,4),q(6,4),q(6,6),q(4,6)];
  assert.ok(points.every(x=>idx(x.x,x.z)));
  assert.equal(idx.containsPolygon(points),false);
  assert.ok(idx.containsPolygon([q(1,1),q(2,1),q(2,2),q(1,2)]));
  const building=indexStreetPolygons([[small]]);
  assert.ok(building.touchesPolygon(points),"fully enclosed surveyed obstacle");
  assert.ok(!building.touchesPolygon([q(1,1),q(2,1),q(2,2),q(1,2)]));
  assert.ok(!idx.touchesPolygon([q(5.11,5.11),q(5.19,5.11),q(5.19,5.19),q(5.11,5.19)]),"hole is not solid");
  const base=[q(0,0),q(2,0),q(2,2),q(0,2)];
  const flat=(x,z)=>x*.012+z*.007;
  assert.ok(supportedStamp(base,flat,.007,()=>true));
  assert.equal(supportedStamp(base,(x,z)=>flat(x,z)+(x>0&&x<2?.035:0),.007,()=>true),null);
  assert.equal(supportedCurb({road:1,walk:1.07},{road:1.05,walk:1.12},{road:1.025,walk:1.095}),true);
  assert.equal(supportedCurb({road:1,walk:1.07},{road:1.05,walk:1.12},{road:1.025,walk:1.13}),false);
  const tile={walk:rect(0,0,2,2).map(r=>[r]),road:[],roads:rect(1,1,3,3).map(r=>[r]),path:[],parks:rect(3,3,5,5).map(r=>[r])};
  assert.equal(footstepSurface(tile,1.5,1.5),"tile");
  assert.equal(footstepSurface(tile,2.5,2.5),"asphalt");
  assert.equal(footstepSurface(tile,4,4),"grass");
  assert.equal(footstepSurface(tile,6,6),"gravel");
});

test("derived curb inventory source digest and strict stale-row fallback match current atlas",()=>{
  const data=JSON.parse(read("../src/nyc/curb-observations.json"));
  const sha=b=>createHash("sha256").update(b).digest("hex");
  assert.equal(data.atlasIndexSha256,sha(read("../offline/nyc-infrastructure-detail/index.json")));
  assert.equal(data.mapManifestSha256,sha(game("manifest.json")));
  assert.equal(data.rows,Object.values(data.tiles).reduce((n,t)=>n+t[2].length,0));
  assert.ok(data.rows>3000&&data.rows<5000);
  const id="11,2",tile=load(id),[sig,ids,rows]=data.tiles[id];
  assert.equal(centerlineSignature(tile),sig);
  for(const [c,j,side,i,a,b,k] of rows){
    assert.deepEqual(curbObservation(tile,c,j,side,i),{a:a/100,b:b/100,source:ids[k]});
  }
  const [c,j,side,i]=rows[0];
  assert.equal(curbObservation({...tile,centers:tile.centers.slice().reverse()},c,j,side,i),undefined);
  assert.equal(curbObservation(load("7,4"),c,j,side,i),undefined,"no source-qualified hint, no fabrication");
});

test("real resident Manhattan surfaces admit selected measured curb alignments without altering source or budget",()=>{
  const data=JSON.parse(read("../src/nyc/curb-observations.json"));
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
  const m=new Proxy({}, {get:()=>material});
  let measured=0,rejected=0,curbs=0,patches=0;
  for(const id of ["7,4","11,2","10,0"]){
    const raw=load(id),original=JSON.stringify(raw),tile=projectEstateSeam(raw),height=(x,z)=>tileHeight(tile,x,z),space=new StreetSpace();
    space.add(tile);
    const o=tileOrigin(id);
    let focus={x:cityStart.x-o.x,z:cityStart.z-o.z};
    if(data.tiles[id]){
      const [c,j,side,i]=data.tiles[id][2][0],r=tile.centers[c][3],ax=r[j-2]/10,az=r[j-1]/10,bx=r[j]/10,bz=r[j+1]/10,L=Math.hypot(bx-ax,bz-az),n=Math.ceil(L/3.4),t=(i+.5)/n,off=side*tile.centers[c][2]/20;
      focus={x:ax+(bx-ax)*t-(bz-az)*off/L,z:az+(bz-az)*t+(bx-ax)*off/L};
    }
    const base=buildTileGeometry(tile,m,false,raw),local=space.local(id);
    const detail=buildStreetDetail(tile,m,false,height,focus,local,base),s=detail.userData.surfaceClearance;
    assert.ok(s.curbs>0);
    if(id==="7,4")assert.equal(s.surveyedCurbs,0);
    measured+=s.surveyedCurbs;
    rejected+=s.surveyedFallbacks+s.curbUnsupported+s.footprintRejected;
    curbs+=s.curbs;patches+=detail.userData.streetSurface.patch;
    let tris=0,draws=0;
    detail.traverse(x=>{if(x.isMesh){draws++;tris+=(x.geometry.index?.count??x.geometry.attributes.position.count)/3*(x.isInstancedMesh?x.count:1)}});
    assert.ok(tris<=10800&&draws<=3);
    assert.deepEqual(JSON.stringify(raw),original);
    disposeGroup(detail);disposeGroup(base);space.drop(id);
  }
  assert.ok(measured>0&&rejected>0&&patches>0,"measured and fallback actually exercised");
  console.log(JSON.stringify({curbs,measuredAlignments:measured,rejectedOrFallbackAttempts:rejected,patches}));
  material.dispose();
});
