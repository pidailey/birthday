import {CanvasTexture,DataTexture,SRGBColorSpace,type Material,type Texture} from "three";
import {SHOPS,SIGN,LOBBY,HOME} from "./frontage.ts";

// One small local atlas, shared by the existing two opaque glazing batches.
// Twelve room backs, twelve cutout foregrounds and eight shop fascias.
// All artwork here is original. Every rectangle is in a 256 × 128 view.
const W=256,H=128;
function paint(c:CanvasRenderingContext2D,index:number){
  const n=index%SIGN,sign=index>=2*SIGN,foreground=index>=SIGN&&!sign;
  const shop=SHOPS[n],home=n>=HOME,lobby=n===LOBBY;
  const rect=(x:number,y:number,w:number,h:number,color:string)=>{
    c.fillStyle=color;c.fillRect(x,y,w,h);
  };
  const polygon=(points:number[][],color:string)=>{
    c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill();
  };
  const ellipse=(x:number,y:number,rx:number,ry:number,color:string)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
  };
  const label=(text:string,x:number,y:number,font:string,color:string,width=222)=>{
    c.font=font;c.fillStyle=color;c.textAlign="center";c.fillText(text,x,y,width);
  };
  const lamp=(x:number,y:number)=>{
    const glow=c.createRadialGradient(x,y,0,x,y,33);
    glow.addColorStop(0,"#fff1bc99");glow.addColorStop(1,"#fff7dc00");
    c.fillStyle=glow;c.fillRect(x-33,y-33,66,66);
    rect(x,0,1,y,"#282322");ellipse(x,y,8,4,"#342c25");ellipse(x,y+2,6,2,"#fff2c8");
  };
  const plant=(x:number,y:number)=>{
    for(let j=0;j<11;j++){
      const top=y-18-Math.sin(j*.38)*12;
      rect(x+j-5,top,1,y-top,"#3c472d");
      ellipse(x+j*2-10,top,3,5,j%3?"#455437":"#758351");
    }
    rect(x-7,y-12,14,12,"#97573a");rect(x-8,y-13,16,3,"#bd825e");
  };
  if(sign){
    rect(0,0,W,H,shop[2]);
    rect(6,12,244,2,shop[3]);rect(6,114,244,2,shop[3]);
    // Rectangular 2:1 atlas tile stretches onto a 6:1 physical sign.
    c.scale(1,2.4);
    label(shop[0],128,29,n%2?"bold 24px serif":"bold 23px sans-serif",shop[3]);
    label(shop[1].split("").join(" "),128,42,"bold 10px sans-serif",shop[3]);
    return;
  }
  const wood=n%3===0?"#754335":"#664d38",dark="#352c28";
  if(!foreground){
    const base=c.createLinearGradient(0,0,0,H);
    base.addColorStop(0,"#67645e");base.addColorStop(.18,home?"#c8bba8":"#b8a78d");
    base.addColorStop(.74,n===3?"#afc0b8":"#8f816e");base.addColorStop(1,"#5a5147");
    c.fillStyle=base;c.fillRect(0,0,W,H);
    // Original view-painted room depth: ceiling, side returns, floor and
    // shaded joinery. The atlas is held behind the real aperture geometry.
    polygon([[0,0],[256,0],[225,17],[31,17]],"#55514a");
    polygon([[0,0],[31,17],[31,94],[0,128]],"#695c4b");
    polygon([[256,0],[225,17],[225,94],[256,128]],"#776956");
    polygon([[0,128],[31,94],[225,94],[256,128]],"#786c5e");
    for(let i=0;i<8;i++)polygon([[31+i*27,95],[32+i*27,95],[i*39-8,128],[i*39-9,128]],"#584f444d");
    rect(31,16,194,2,"#50463e");rect(31,94,194,3,"#50463e");
    rect(31,18,194,1,"#d7c9b154");
    if(home||lobby){
      const x=n%2?62:161;
      rect(x-28,29,56,41,dark);rect(x-25,32,50,35,"#ddd1b4");
      rect(x-21,36,42,26,"#586963");ellipse(x-4,44,9,6,"#dbbb7b");
      rect(220,14,27,84,dark);rect(223,18,21,78,wood);
      if(lobby)for(let k=0;k<14;k++)rect(k*5,17,3,79,wood);
    }else if(n===1||n===6){
      for(let i=0;i<3;i++){
        const x=61+i*46;rect(x,22,44,38,wood);rect(x+2,24,40,34,"#242824");
        for(let k=0;k<7;k++)rect(x+7,29+k*3.8,17+(i*7+k*5)%14,1,"#e7d6ac");
      }
      rect(38,72,177,27,wood);rect(35,70,183,4,"#e7c599");
      for(let k=0;k<15;k++)rect(63+k*3,62+(k%3),2,8,"#d5b384");
    }else if(n===4){
      rect(32,29,196,3,dark);
      for(let j=0;j<14;j++){
        const x=38+j*13;rect(x,31,1,7,dark);
        rect(x-6,36,12,9,j%3?"#ae9880":"#4a534f");
        rect(x-4,41,8,28+j%4*3,j%3?"#968570":"#384541");
      }
    }else{
      const items=n===3?["#d1d8ca","#7fa89f","#edece5"]:["#88412c","#d5a75f","#7a844b","#cfbd9d","#443c34"];
      for(let row=0;row<4;row++){
        const y=39+row*17;
        rect(18,y-16,220,16,"#41352d");rect(16,y,224,3,wood);
        for(let k=0;k<36;k++){
          const h=6+(k*11+row)%9;
          const x=21+k*6,color=items[(k+row*11)%items.length],w=3+(k+row)%3;
          rect(x+1,y-h+1,w,h,"#282722");rect(x,y-h,w,h,color);
          rect(x,y-h,w,1,"#eee0ba66");rect(x,y-h+2,w-1,1,"#ebd5ab");
        }
        rect(16,y+3,224,1,"#26282490");
      }
      for(const x of [17,77,137,198,238]){rect(x,22,2,77,"#4c4238");rect(x+2,22,1,77,"#c2aa8566")}
    }
    lamp(42,25);lamp(198,25);if(!home)lamp(128,21);
    return;
  }
  if(home||lobby){
    const x=n%2?76:124;
    rect(x,77,77,29,lobby?wood:"#766554");rect(x-4,89,85,10,lobby?"#bfaa87":"#b49e86");
    if(home)rect(x+13,75,18,14,"#c7b78f");
    plant(n%2?176:80,107);
  }else if(n===1||n===6){
    for(const x of [69,160]){
      rect(x,86,4,30,dark);ellipse(x+2,87,24,4,wood);
      for(const dx of [-31,23]){
        rect(x+dx,79,3,35,dark);rect(x+dx,93,13,4,wood);rect(x+dx+10,95,2,19,dark);
      }
      rect(x-4,78,7,8,"#f2dec6");
    }
    lamp(89,38);lamp(166,39);
  }else{
    rect(42,87,170,24,wood);rect(40,84,174,4,"#d6b687");
    for(let j=0;j<14;j++){
      const x=49+j*11;rect(x,75-j%3*3,9,9+j%3*3,j%2?"#aa774c":"#dfbd82");
      if(n===0)ellipse(x+5,73,6,4,"#e2ae61");
    }
    if(n===0||n===7){rect(44,62,166,21,"#def3ff2a");rect(44,61,166,2,"#e1dbc4")}
    plant(32,108);plant(224,107);
  }
}
function build(){
  if(typeof document==="undefined")return new DataTexture(new Uint8Array([128,128,128,255]),1,1);
  const canvas=document.createElement("canvas");canvas.width=W*4;canvas.height=H*8;
  const c=canvas.getContext("2d")!;
  for(let i=0;i<32;i++){
    c.save();c.translate((i%4)*W,Math.floor(i/4)*H);
    c.beginPath();c.rect(0,0,W,H);c.clip();paint(c,i);c.restore();
  }
  const atlas=new CanvasTexture(canvas);atlas.name="Original Manhattan interiors and shop fascias";
  atlas.flipY=false;atlas.colorSpace=SRGBColorSpace;atlas.anisotropy=2;
  return atlas;
}
let shared:{map:Texture;users:number}|undefined;
export function interiorAtlas(owner:Material){
  const entry=shared??={map:build(),users:0};entry.users++;
  const release=()=>{
    owner.removeEventListener("dispose",release);
    if(--entry.users===0){entry.map.dispose();shared=undefined}
  };
  owner.addEventListener("dispose",release);
  return entry.map;
}
