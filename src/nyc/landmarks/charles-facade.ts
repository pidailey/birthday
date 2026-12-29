import * as THREE from "three";
import type {CityMaterials} from "../materials.ts";
import type {Building,Tile} from "../model.ts";
import {Batch,apertureShell,box,face,pane,type Edge} from "../facade-architecture/batch.ts";
import {HOME} from "../facade-architecture/frontage.ts";
import {prepareAlloy} from "../alloy-finish.ts";
import {finishMaterial} from "../street-materials.ts";
import {MATERIAL_SPAN_METRES} from "../material-scale.ts";
import {CHARLES_BIN,CHARLES_EDGE,charlesPart} from "./charles-identity.ts";

const paintedBrick=new THREE.Color(.96,.74,.79),baseStone=new THREE.Color(.67,.63,.60),
  cream=new THREE.Color(.96,.93,.89),shadowCream=new THREE.Color(.77,.71,.65),
  doorBlue=new THREE.Color(0x255666),iron=new THREE.Color(0x353535),glassTint=new THREE.Color(0x9caab0);
const materials=["closeBrick","closeStone","closeTrim","closeGlass","closeWood","closeMetal","closeShutter"] as const;
type Key=typeof materials[number];

/** Original reconstruction of the public front elevation only, based on
 * LP-2211 (2007), description and public exterior photographs. Heights and
 * bay width are proportions fitted to the existing measured envelope, not
 * surveyed individual features. Keep the existing collision and original
 * roof; the projecting stoop and areaway fence are deliberately omitted. */
export function buildCharlesFacade(tile:Tile,b:Building,m:CityMaterials,wallTop:number){
  if(!charlesPart(tile,b))return;
  const [height,base,,,,poly]=b,ring=poly[0],bottom=base/10,span=wallTop-bottom;
  if(!Number.isFinite(span)||span<9||wallTop>bottom+height/10+1e-6)return;
  // The exact ring edge 3 is reversed to place u=0 at the viewer's left.
  const ax=ring[0]/10,az=ring[1]/10,dx=ring[6]/10-ax,dz=ring[7]/10-az,length=Math.hypot(dx,dz);
  const edge:Edge={ax,az,tx:dx/length,tz:dz/length,nx:-dz/length,nz:dx/length,length,clip:{bottom,top:wallTop}};
  const batch=Object.fromEntries(materials.map(k=>[k,new Batch(k==="closeBrick"?MATERIAL_SPAN_METRES.redBrick:k==="closeStone"?1.35:1)])) as Record<Key,Batch>;
  const brick=batch.closeBrick,stone=batch.closeStone,trim=batch.closeTrim,glazing=batch.closeGlass,
    wood=batch.closeWood,metal=batch.closeMetal,paintedMetal=batch.closeShutter;
  const width=length/3,front=.145,reveal=.064,frame=.111;
  const wrap=(q:Batch,u:number,y:number,w:number,h:number,depth:number,back:number,tint:THREE.Color)=>box(q,edge,u,y,w,h,depth,back,tint);
  const window=(q:Batch,col:number,y:number,h:number,sill:number,lintel:number,aperture:number,tint:THREE.Color,grate=false)=>{
    const u=col*width,jamb=(width-aperture)*.5,x=u+jamb,low=y+sill,wh=h-sill-lintel;
    apertureShell(q,edge,u,y,width,h,jamb,sill,lintel,front,reveal,tint,
      {left:col===0,right:col===2,bottom:false,top:false});
    pane(glazing,edge,x+.038,low+.035,aperture-.076,wh-.07,reveal+.006,"window",glassTint,HOME);
    for(const p of [x,x+aperture-.052])wrap(trim,p,low,.052,wh,frame+.035,reveal,cream);
    for(const p of [low,low+wh-.052])wrap(trim,x+.052,p,aperture-.104,.052,frame+.035,reveal,cream);
    // Three columns by four rows, divided by a visibly thicker meeting rail.
    for(let k=1;k<3;k++)wrap(trim,x+aperture*k/3-.013,low+.052,.026,wh-.104,frame,reveal,cream);
    for(let k=1;k<4;k++){const t=k===2?.052:.026;wrap(trim,x+.052,low+wh*k/4-t*.5,aperture-.104,t,frame+.005,reveal,cream)}
    wrap(paintedMetal,x-.11,low-.08,aperture+.22,.087,.215,front,cream);
    wrap(paintedMetal,x-.105,low+wh,aperture+.21,.125,.203,front,shadowCream);
    if(grate){
      for(let k=0;k<9;k++)wrap(metal,x+.04+k*(aperture-.08)/8-.009,low+.025,.018,wh-.05,.207,.179,iron);
      for(const yy of [low+.10,low+wh-.10])wrap(metal,x,yy,aperture,.025,.225,.197,iron);
    }
  };
  const levels=[0,.17,.46,.72,.95,1].map(t=>bottom+t*span);
  for(let row=0;row<4;row++){
    const y=levels[row],h=levels[row+1]-y;
    for(let col=0;col<3;col++){
      if(col===2&&(row===0||row===1)){
        // Door on the right, confirmed by the designation photographs.
        // The elevated exterior landing is not made walkable by visual trim.
        const u=col*width,ap=row===0?.91:1.58,jamb=(width-ap)/2,low=y+(row===0?.04:.03),high=y+h-(row===0?.20:.43);
        apertureShell(row===0?stone:brick,edge,u,y,width,h,jamb,low-y,y+h-high,front,reveal,row===0?baseStone:paintedBrick,
          {left:false,right:true,bottom:false,top:false});
        const x=u+jamb;
        if(row===0){
          face(wood,edge,x,low,ap,high-low,reveal+.013,doorBlue);
          for(let k=0;k<2;k++)wrap(wood,x+.12,low+.16+k*(high-low-.36)/2,ap-.24,(high-low-.36)/2-.035,.094,reveal,doorBlue.clone().multiplyScalar(.72));
        }else{
          // Broad pilasters, layered entablature, recessed paneled door,
          // split sidelights over dados, and three glazed transom panels.
          const columns=.16,doorW=.85,sidelight=(ap-doorW)/2,dh=(high-low)*.78,doorX=x+sidelight;
          face(wood,edge,doorX,low,doorW,dh,reveal+.009,doorBlue);
          for(let k=0;k<2;k++)wrap(wood,doorX+.095,low+.15+k*dh*.46,doorW-.19,dh*.39,.092,reveal,doorBlue.clone().multiplyScalar(.76));
          for(const sx of [x,x+sidelight+doorW]){
            face(wood,edge,sx,low,sidelight,.48,reveal+.013,cream);
            pane(glazing,edge,sx+.045,low+.48,sidelight-.09,dh-.48,reveal+.01,"window",glassTint,HOME);
            for(let k=1;k<3;k++)wrap(trim,sx+.035,low+.48+k*(dh-.48)/3,sidelight-.07,.022,.115,reveal,cream);
          }
          for(const sx of [x,x+sidelight,x+sidelight+doorW,x+ap-.055])wrap(trim,sx-.013,low,.055,dh,.13,reveal,cream);
          pane(glazing,edge,x+.035,low+dh+.07,ap-.07,high-low-dh-.10,reveal+.014,"transom",glassTint,HOME);
          for(const sx of [x+sidelight,x+sidelight+doorW])wrap(trim,sx-.02,low+dh+.05,.04,high-low-dh-.06,.13,reveal,cream);
          wrap(trim,x,low+dh,ap,.066,.153,reveal,cream);
          for(const sx of [x-columns,x+ap]){
            wrap(stone,sx,low,columns,high-low,.225,.145,baseStone);
            wrap(stone,sx-.035,low,.23,.16,.244,.145,baseStone);
            wrap(stone,sx-.035,high-.14,.23,.14,.244,.145,baseStone);
          }
          wrap(stone,x-.20,high,ap+.40,.14,.238,front,baseStone);
          wrap(stone,x-.20,high+.14,ap+.40,.16,.207,front,baseStone);
          wrap(stone,x-.22,high+.30,ap+.44,.12,.254,front,baseStone);
        }
      }else{
        const sill=h*(row===0?.22:row===1?.18:.17),lintel=h*(row===0?.24:row===3?.16:.19);
        window(row===0?stone:brick,col,y,h,sill,lintel,row===0?.95:1.08,row===0?baseStone:paintedBrick,row===0);
      }
    }
  }
  // Painted pressed-metal frieze and scrolled-looking stepped bracket
  // relief; fit under the original wall/roof seam (no replacement cap).
  const crown=levels[4],rh=levels[5]-crown;
  face(paintedMetal,edge,0,crown,length,rh,.154,cream);
  wrap(paintedMetal,0,crown,length,rh*.13,.202,.154,cream);
  wrap(paintedMetal,0,crown+rh*.76,length,rh*.24,.255,.154,cream);
  for(let i=0;i<4;i++){
    const u=(.07+.86*i/3)*length-.07;
    for(let k=0;k<4;k++)wrap(paintedMetal,u-.012*k,crown+rh*(.15+k*.14),.14+.024*k,rh*.16,.19+k*.017,.155,cream);
  }
  for(let i=0;i<3;i++)wrap(paintedMetal,(i+.105)*width,crown+rh*.22,width*.79,rh*.37,.174,.156,shadowCream);
  const g=new THREE.Group();g.name="159 Charles Street — LPC-informed original facade";
  for(const key of materials){const geometry=batch[key].mesh(m[key],"Charles Street "+key);if(geometry)g.add(geometry)}
  prepareAlloy(m.closeMetal);finishMaterial(m.closeStone,"closeStone");finishMaterial(m.closeWood,"closeWood");finishMaterial(m.closeShutter,"closeShutter");
  g.userData.charlesFacade={bin:CHARLES_BIN,edge:CHARLES_EDGE,source:"LP-2211",reconstructed:true,triangles:g.children.reduce((n,o)=>n+(o as THREE.Mesh).geometry.attributes.position.count/3,0)};
  return g;
}
