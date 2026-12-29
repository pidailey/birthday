import test from "node:test";
import assert from "node:assert/strict";
import {airMedium,airOptics,airOpacity,airScatteringPhase,AIR_VOLUME} from "../src/rooms/mansion/air-volume-model.ts";
import {opticalMipProfile} from "../src/rooms/optical-bloom-profile.ts";
import {skyRadianceCalibration,rotateSkyDiffuse} from "../src/nyc/sky-dome.ts";

test("weather-dependent participating medium separates absorption, molecular and droplet scattering",()=>{
 const dry=airOptics(0,0,0,false),rain=airOptics(1,.9,1,false),glazed=airOptics(1,.9,1,true);
 assert.equal(dry.sigma,airMedium(0,0,0,false).sigma);
 assert.equal(rain.sigma,airMedium(1,.9,1,false).sigma);
 assert.ok(rain.g>dry.g && rain.molecularShare<dry.molecularShare && rain.albedo>dry.albedo);
 assert.ok(rain.scaleHeight<dry.scaleHeight && glazed.scaleHeight===AIR_VOLUME.scaleHeight);
 assert.equal(glazed.maxAlpha,AIR_VOLUME.maxIndoorAlpha);
 for(const p of [dry,rain,glazed,airOptics(NaN,Infinity,-1,false)]){
  assert.ok(p.albedo>0&&p.albedo<=1 && p.g>=0&&p.g<=.75);
  for(let c=-1;c<=1.00001;c+=.025){const phase=airScatteringPhase(c,p.g,p.molecularShare);assert.ok(Number.isFinite(phase)&&phase>0&&phase<=2.8)}
  assert.ok(airOpacity(96,p.sigma,p.maxAlpha)<=p.maxAlpha);
 }
 assert.ok(airScatteringPhase(.90,rain.g,rain.molecularShare)>airScatteringPhase(.90,dry.g,dry.molecularShare));
 assert.ok(airScatteringPhase(-.8,dry.g,dry.molecularShare)>airScatteringPhase(-.8,rain.g,rain.molecularShare));
 assert.equal(airScatteringPhase(0,0,0),1);
 assert.equal(airScatteringPhase(1,0,1),1.5);
});
test("actual sky convolution is neutral for uniform sky, discriminates facing direction and excludes sun disk",()=>{
 const {diffuse:flat}=skyRadianceCalibration(512,256,()=>[.45,.6,.75]);
 for(const value of [...Object.values(flat.x),...Object.values(flat.z)])assert.ok(Math.abs(value)<1e-12);
 // Warm west/east lobe and blue north/south lobe on the upper hemisphere.
 const lobe=(x,y)=>{const az=((x+.5)/128-.5)*2*Math.PI;return [1+.65*Math.cos(az),.55,.75+.35*Math.sin(az)]};
 const a=skyRadianceCalibration(128,64,lobe),b=skyRadianceCalibration(128,64,(x,y)=>x===3&&y===8?[1e5,1e5,1e5]:lobe(x,y));
 assert.ok(a.diffuse.x.x>.04 && a.diffuse.z.z>.03);
 assert.ok(Math.abs(a.diffuse.x.y)<1e-6 && Math.abs(a.diffuse.z.y)<1e-6);
 assert.ok(Math.abs(a.diffuse.x.x-b.diffuse.x.x)<.015&&Math.abs(a.diffuse.z.z-b.diffuse.z.z)<.015);
 // Sky shader rotates world direction into capture space; coefficients
 // rotate inversely, keeping the bright receiver aligned with the sky.
 const rotated=rotateSkyDiffuse(a.diffuse,Math.PI/2);
 assert.ok(Math.abs(rotated.z.x-a.diffuse.x.x)<1e-9);
 assert.ok(Math.abs(rotated.x.z+a.diffuse.z.z)<1e-9);
});
test("five-level bloom point-spread profile conserves native weight and balances core and optical wing",()=>{
 for(const mobile of [true,false])for(const radius of [0,.28,.75,1,NaN]){
  const r=Number.isFinite(radius)?radius:0,profile=opticalMipProfile(radius,mobile),weights=[1,.8,.6,.4,.2].map(v=>v*(1-r)+(1.2-v)*r);
  assert.equal(profile.length,5);
  assert.ok(profile.every(x=>Number.isFinite(x)&&x>.7&&x<1.3));
  assert.ok(profile[0]>profile[2]&&profile[4]>profile[2]);
  assert.ok(Math.abs(weights.reduce((s,w,i)=>s+w*profile[i],0)-weights.reduce((s,w)=>s+w,0))<1e-12);
 }
});
