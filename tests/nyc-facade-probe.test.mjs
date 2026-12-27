import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildingSkin} from '../src/nyc/pavement.ts';
import {glazing} from '../src/nyc/facade-glazing.ts';
import {reflectCitySurfaces} from '../src/nyc/weather.ts';

test('all six actual opaque coarse glazing skins receive the same available probe while rough masonry remains rough',()=>{
 const map=new THREE.DataTexture(new Uint8Array([180,170,160,255]),1,1);
 // Real buildingSkin factory, using an aligned two-cell rough wall/glass mask.
 const mask=new THREE.DataTexture(new Uint8Array([0,0,0,255,255,255,255,255]),2,1);
 const names=['brick','brick2','stone','stone2','glass','glass2'];
 const coarse=Object.fromEntries(names.map(k=>[k,buildingSkin(map,k.startsWith('glass'),mask)]));
 const standard=()=>new THREE.MeshStandardMaterial();
 const m={...coarse,closeGlass:glazing(false),closeLit:glazing(true),water:standard(),road:standard(),walkway:standard(),driveway:standard()};
 const probe=new THREE.CubeTexture(),next=new THREE.CubeTexture();
 const old=Object.fromEntries(names.map(k=>[k,[m[k].roughness,m[k].roughnessNode,m[k].metalnessNode,m[k].transparent,m[k].depthWrite]]));
 reflectCitySurfaces(m,probe,.8,.26,.30);
 for(const k of names){
  assert.equal(m[k].envMap,probe);assert.ok(Math.abs(m[k].envMapIntensity-.8*(k.startsWith('glass')?.75:.58))<1e-12);
  assert.equal(m[k].envMapRotation.y,.26);assert.deepEqual([m[k].roughness,m[k].roughnessNode,m[k].metalnessNode,m[k].transparent,m[k].depthWrite],old[k]);
  assert.ok(m[k].roughnessNode&&m[k].metalnessNode);assert.equal(m[k].transparent,false);assert.equal(m[k].depthWrite,true);
  if(!k.startsWith('glass'))assert.equal(m[k].roughness,.83);
 }
 assert.equal(m.closeGlass.envMap,probe);assert.equal(m.closeLit.envMap,probe);
 assert.ok(Math.abs(m.road.envMapIntensity-.8*(.23+1.12*.30))<1e-12);
 const versions=names.map(k=>m[k].version);
 reflectCitySurfaces(m,null,.3,0,.5);
 assert.deepEqual(names.map(k=>m[k].envMap),names.map(()=>probe));
 assert.deepEqual(names.map(k=>m[k].version),versions);
 reflectCitySurfaces(m,next,.6,.1,0);
 assert.deepEqual(names.map(k=>m[k].envMap),names.map(()=>next));
 assert.ok(names.every((k,i)=>m[k].version===versions[i]+1));
 Object.values(m).forEach(mat=>mat.dispose());map.dispose();probe.dispose();next.dispose();
});
