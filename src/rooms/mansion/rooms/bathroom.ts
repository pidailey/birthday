import {formedTube} from "../../formed-hardware.ts";
import { sharedSwitch } from "../../../party-state";
import * as THREE from "three";
import { cylG } from "../../auditorium/prop";
import type { Interact, Kit } from "../kit";

export function buildBathroom(root: THREE.Group, { batch, box, block, materials: m }: Kit, interact: Interact) {
  const x=30.6, z=-6.5;
  box(.73, .8, 1.8, [x, .4, z], m.walnut, .04);
  box(.82, .085, 1.9, [x, .843, z], m.stone, .043);
  const porcelain = new THREE.MeshPhysicalMaterial({color:0xf5f1e9,roughness:.2,clearcoat:.6});
  const bowl = [[0,0],[.14,0],[.175,.012],[.208,.065],[.245,.149],[.24,.157],[.229,.156],[.197,.087],[.152,.04],[.026,.026],[0,.026]];
  batch.add(new THREE.LatheGeometry(bowl.map(([r,h])=>new THREE.Vector2(r,h)),48),porcelain,[x,.885,z]);
  batch.add(cylG(.027,.027,.006,20),m.steel,[x,.914,z]);
  for (const side of [-1,1]) {
    box(.033,.66,.842,[x-.369,.43,z+side*.432],m.walnut,.013);
    batch.rod([x-.412,.648,z+side*.2],[x-.412,.648,z+side*.59],.013,m.brass);
    for(const dz of [.2,.59]) batch.rod([x-.37,.648,z+side*dz],[x-.412,.648,z+side*dz],.009,m.brass);
  }
  for(let i=0;i<3;i++) box(.43,.062,.31,[x,.919+i*.065,z+.62],m.linen,.029);
  batch.add(cylG(.057,.057,.168,20),porcelain,[x,.969,z-.51]);
  batch.add(cylG(.018,.023,.074,12),m.brass,[x,1.076,z-.51]);
  batch.rod([x,1.115,z-.51],[x-.063,1.115,z-.51],.008,m.brass);
  const spout=formedTube([[.30,.89,0],[.30,1.19,0],[.075,1.19,0],[.075,1.17,0]],.022,.055,20);
  batch.add(spout,m.brass,[x,0,z]);spout.dispose();
  batch.add(cylG(.035,.041,.012,32),m.hardware,[x+.30,.893,z]);
  batch.add(cylG(.018,.017,.004,24),m.iron,[x+.075,1.169,z]);
  block(x,z,.84,1.9,0,1.05);
  const water=new THREE.Mesh(new THREE.CylinderGeometry(.012,.009,.265,12),m.glass);
  water.position.set(x+.075,1.05,z);
  water.visible=false;
  root.add(water);
  sharedSwitch("tap:bath",()=>water.visible,v=>water.visible=v);
  interact([.4,.55,.64],{x,y:1.04,z},"Basin tap",2.1,p=>p.y<2.2,()=>{water.visible=!water.visible});
  const showerX=28.8, showerZ=-8.6;
  box(1.4,.14,1.65,[showerX,.075,showerZ],m.stone,.047);
  box(1.42,2.33,.045,[showerX,1.24,showerZ-.825],m.glass);
  box(.045,2.33,1.65,[showerX-.7,1.24,showerZ],m.glass);
  const arm=formedTube([[0,.17,-.77],[0,2.296,-.77],[0,2.296,0],[0,2.279,0]],.022,.073,16);
  batch.add(arm,m.steel,[showerX,0,showerZ]);arm.dispose();
  batch.add(cylG(.185,.19,.042,36),m.hardware,[showerX,2.27,showerZ]);
  batch.add(cylG(.165,.165,.006,36),m.iron,[showerX,2.247,showerZ]);
  for(const [count,r] of [[8,.057],[14,.103],[20,.143]])for(let i=0;i<count;i++){
    const a=2*Math.PI*i/count;batch.add(cylG(.005,.004,.003,8),m.rubber,[showerX+Math.cos(a)*r,2.243,showerZ+Math.sin(a)*r]);
  }
  box(.33,.074,.086,[showerX,1.19,showerZ-.72],m.steel,.03);
  box(.53,.008,.092,[showerX,.149,showerZ-.57],m.iron);
  for(let i=-9;i<=9;i++) box(.016,.008,.085,[showerX+i*.027,.153,showerZ-.57],m.steel);
  block(showerX-.7,showerZ,.045,1.65,0,2.4);
  block(showerX,showerZ-.825,1.42,.045,0,2.4);
  // Closed vitreous-china pedestal with an actual bowl interior and
  // a separate oval seat. Keep the original fixture and walk bounds.
  const vessel=(profile:number[][],z:number,finish:THREE.Material)=>{
    const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48);
    batch.add(g,finish,[30.8,0,z],[0,0,0],[1,1,1.22]);g.dispose();
  };
  vessel([[0,.012],[.131,.012],[.143,.033],[.123,.102],[.116,.187],[.137,.281],[.187,.345],
    [.213,.389],[.218,.431],[.211,.448],[.185,.450],[.17,.434],[.157,.397],[.128,.34],
    [.078,.282],[.044,.259],[0,.257]],-8.94,porcelain);
  vessel([[.167,.451],[.204,.45],[.217,.457],[.217,.466],[.208,.477],[.177,.479],
    [.165,.473],[.162,.463],[.167,.451]],-8.94,porcelain);
  box(.42,.53,.24,[30.8,.545,-9.17],porcelain,.052);
  box(.425,.031,.245,[30.8,.826,-9.17],porcelain,.013);
  batch.add(cylG(.021,.023,.003,24),m.hardware,[30.8,.843,-9.17]);
  block(30.8,-8.94,.46,.56,0,.85);
}
