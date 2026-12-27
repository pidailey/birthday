import test from "node:test";
import assert from "node:assert/strict";
import {MeshStandardMaterial} from "three";
import {buildNearFacade,nearFacadeBudget} from "../src/nyc/near-facade.ts";
import {frontageStreet,accessoryBay,shopIndex,SHOPS,SIGN} from "../src/nyc/facade-architecture/frontage.ts";
import {interiorAtlas} from "../src/nyc/facade-architecture/rooms.ts";

const edge={ax:0,az:0,tx:1,tz:0,nx:0,nz:-1,length:12};
const road=["Test street",1,70,[-200,-80,300,-80]];
const use={qualified:true,profile:"mixed",bands:3,bays:[5,5,5,5],floorHint:3,window:{left:.2,right:.8,bottom:.2,top:.8}};
const mat=new MeshStandardMaterial();
const mats=new Proxy({}, {get:()=>mat});
function facade(reverse,centers,clearance,mobile=false){
  const ring=reverse?[120,0,0,0,0,120,120,120]:[0,0,120,0,120,120,0,120];
  const b=[95,40,1908,811,0,[ring]];
  return buildNearFacade({b:[b],centers},mats,mobile,{x:6,z:-5},{recipes:new Map([[b,use]])},clearance);
}
test("storefront association requires a nearby parallel street outside the facade",()=>{
  assert.equal(frontageStreet(edge,[road]),road[0]);
  for(const line of [[0,80,160,80],[0,-420,160,-420],[60,-180,60,0],[0,-12,160,-12]]){
    assert.equal(frontageStreet(edge,[["Other street",1,70,line]]),"");
  }
  assert.equal(facade(false,[]).userData.shops,0);
  const all=new Set(Array.from({length:300},(_,id)=>shopIndex(id)));
  assert.equal(all.size,SHOPS.length);
});
test("both windings read left to right from the street, sharing one clipped fascia and bounded room coordinates",()=>{
  for(const reverse of [true,false])for(const mobile of [true,false]){
    const doors=[];
    const g=facade(reverse,[road],{frontage:(_b,e)=>e.nz<-.99,reserve:(...args)=>doors.push(args)},mobile);
    assert.equal(g.userData.shops,1);
    assert.equal(doors.length,1);
    assert.equal(doors[0][0],"door");
    assert.ok(doors[0][1]>0&&doors[0][1]<12&&doors[0][2]<0);
    let sign=0;
    for(const mesh of g.children){
      const {position,uv,roomLayout:layout}=mesh.geometry.attributes;
      if(!layout)continue;
      assert.equal(layout.count,position.count);
      for(let i=0;i<layout.count;i++){
        assert.ok(layout.getY(i)>=0&&layout.getY(i)+layout.getZ(i)<=1.00001);
        assert.ok(layout.getW(i)>0&&layout.getW(i)<=2);
        if(layout.getX(i)<SIGN)continue;
        assert.equal(layout.getX(i),SIGN+shopIndex(811));
        assert.ok(position.getZ(i)<0);
        assert.equal(position.getX(i)<6,uv.getX(i)>8.5);
        sign++;
      }
    }
    assert.equal(sign,6);
    assert.ok(g.userData.triangles<=nearFacadeBudget(mobile).triangles);
    g.children.forEach(m=>m.geometry.dispose());
  }
});
test("a blocked facade omits the entire addition and reserves no phantom door",()=>{
  const g=facade(false,[road],{frontage:()=>false,reserve:()=>assert.fail()});
  assert.equal(g.children.length,0);assert.equal(g.userData.shops,0);
});
test("deterministic accessory bays leave the entrance clear",()=>{
  assert.equal(accessoryBay(1,3,0),null);
  for(let count=2;count<=16;count++)for(let i=0;i<count;i++){
    const cell=2.35,bay=accessoryBay(count,cell,i);
    assert.ok(bay.left>=0&&bay.left+bay.span<=count*cell);
    assert.ok(bay.left+bay.span<=i*cell||bay.left>=(i+1)*cell);
    assert.ok(bay.ladder+.27<=count*cell);
  }
});
test("both glazing materials share one atlas until the last owner is disposed",()=>{
  const a=new MeshStandardMaterial(),b=new MeshStandardMaterial(),c=new MeshStandardMaterial();
  const atlas=interiorAtlas(a);assert.equal(interiorAtlas(b),atlas);
  let released=0;atlas.addEventListener("dispose",()=>released++);
  a.dispose();a.dispose();assert.equal(released,0);
  b.dispose();assert.equal(released,1);
  assert.notEqual(interiorAtlas(c),atlas);c.dispose();
});

test("Charles Street retains a commercial frontage after cross-building exclusion",async()=>{
  const {readFileSync}=await import("node:fs"),{gunzipSync}=await import("node:zlib");
  const {projectEstateSeam}=await import("../src/nyc/estate-seam.ts");
  const {StreetSpace}=await import("../src/nyc/clearance.ts");
  const {cityStart}=await import("../src/nyc/site.ts"),{tileOrigin,tileID}=await import("../src/nyc/model.ts");
  const {validateTileDetail,validateTemplates,validateIndex}=await import("../src/nyc/detail-sidecars.ts");
  const read=p=>readFileSync(new URL("../"+p,import.meta.url));
  const source="public/nyc-data/",off="offline/nyc-building-detail/";
  const id=tileID(cityStart.x,cityStart.z),manifest=JSON.parse(read(source+"manifest.json"));
  const [pack,offset,size]=manifest.tiles[id];
  const raw=JSON.parse(gunzipSync(read(source+pack).subarray(offset,offset+size)));
  const r=validateIndex(JSON.parse(read(off+"coverage-manifest.json")),manifest).tiles[id];
  const data=JSON.parse(gunzipSync(read(off+r.pack).subarray(r.offset,r.offset+r.length)));
  const detail=await validateTileDetail(data,raw,validateTemplates(JSON.parse(read(off+"facade-templates.json"))));
  const projected=projectEstateSeam(raw),o=tileOrigin(id),space=new StreetSpace();
  space.add(projected);
  for(const mobile of [true,false]){
    const g=buildNearFacade(projected,mats,mobile,{x:cityStart.x-o.x,z:cityStart.z-o.z},detail,space.local(id));
    const {shops,streetEntrances,triangles}=g.userData;
    assert.ok(shops>0&&shops<=streetEntrances);
    assert.ok(triangles<=nearFacadeBudget(mobile).triangles);
    console.log("Charles Street",{mobile,shops,streetEntrances,triangles,declined:space.report()});
    g.children.forEach(m=>m.geometry.dispose());
  }
  space.drop(id);
});
