/** Original procedural botanical-family approximations. Existing census points/DBH are
 * never altered; no crown dimensions or species of an unmatched individual are measured. */
export type Family='feather'|'upright'|'fan'|'lobed'|'vase'|'heart'|'generic'|'narrow';
export type V3=readonly[x:number,y:number,z:number];
export type SurveyTree=Readonly<{x:number;z:number;ground:number;dbhIn:number;seed:number;historicalSpecies?:string|null}>;
export type RecipeTier='close'|'close-mobile'|'medium'|'medium-mobile'|'far'|'far-mobile';
export const FAMILIES:readonly Family[]=['feather','upright','fan','lobed','vase','heart','generic','narrow'];
// Top ten grouped from the official 2015 Manhattan alive-tree aggregate.
// The normalization uses the existing 62,427 packed points, not a separately
// verified API-wide total; remainder is an illustrative generic weight only.
const WEIGHTS=[17628,7297,5859,8706,5294,4916,12727,0] as const;
const observed:Readonly<Record<string,Family>>=Object.freeze({'honeylocust':'feather','sophora':'feather','callery pear':'upright','ginkgo':'fan','pin oak':'lobed','london planetree':'lobed','japanese zelkova':'vase','american elm':'vase','littleleaf linden':'heart','american linden':'heart','willow oak':'narrow'});
export type FamilyProfile=Readonly<{height:number;spread:number;lower:number;reach:number;rise:number;twigReach:number;twigRise:number;cardWidth:number;cardHeight:number;opacity:number;tint:readonly[number,number,number];shellY:number}>;
export const PROFILES:Readonly<Record<Family,FamilyProfile>>=Object.freeze({
 feather:{height:.96,spread:1.04,lower:.38,reach:.80,rise:.23,twigReach:.22,twigRise:.10,cardWidth:.42,cardHeight:.63,opacity:.42,tint:[.84,.98,.72],shellY:.23},
 upright:{height:1.05,spread:.71,lower:.38,reach:.49,rise:.48,twigReach:.16,twigRise:.17,cardWidth:.34,cardHeight:1.19,opacity:.74,tint:[.80,.88,.73],shellY:.32},
 fan:{height:1.03,spread:.79,lower:.44,reach:.61,rise:.39,twigReach:.17,twigRise:.16,cardWidth:.35,cardHeight:.76,opacity:.55,tint:[.91,.96,.67],shellY:.28},
 lobed:{height:1.01,spread:1.04,lower:.38,reach:.78,rise:.24,twigReach:.22,twigRise:.08,cardWidth:.41,cardHeight:.92,opacity:.72,tint:[.76,.91,.62],shellY:.24},
 vase:{height:1.04,spread:1.0,lower:.40,reach:.67,rise:.39,twigReach:.23,twigRise:.13,cardWidth:.38,cardHeight:.86,opacity:.54,tint:[.78,.91,.72],shellY:.28},
 heart:{height:.99,spread:.91,lower:.39,reach:.68,rise:.32,twigReach:.18,twigRise:.13,cardWidth:.40,cardHeight:1.05,opacity:.75,tint:[.85,.96,.72],shellY:.30},
 generic:{height:1,spread:1,lower:.40,reach:.68,rise:.29,twigReach:.18,twigRise:.12,cardWidth:.38,cardHeight:.91,opacity:.60,tint:[.82,.94,.72],shellY:.26},
 narrow:{height:1.01,spread:.95,lower:.39,reach:.73,rise:.29,twigReach:.24,twigRise:.10,cardWidth:.36,cardHeight:.84,opacity:.64,tint:[.78,.94,.66],shellY:.25}
});
export function random(seed:number){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;}}
const limit=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const roundSeed=(seed:number,key:number)=>Math.imul(seed^Math.imul(key,0x9e3779b1),0x85ebca6b)>>>0;
export function chooseFamily(tree:SurveyTree){const named=tree.historicalSpecies?.trim().toLowerCase();if(named)return {family:observed[named]??'generic',basis:'historical_species' as const};let score=random(roundSeed(tree.seed,53))()*WEIGHTS.reduce<number>((a,b)=>a+b,0);for(let i=0;i<WEIGHTS.length;i++){score-=WEIGHTS[i];if(score<0)return {family:FAMILIES[i],basis:'illustrative_borough_mix' as const};}return {family:'generic' as Family,basis:'illustrative_borough_mix' as const};}
export const budgetFor=(tier:RecipeTier)=>({close:{trees:8,wood:24,cards:132,lobes:0,primary:5,twigs:2},'close-mobile':{trees:2,wood:11,cards:54,lobes:0,primary:3,twigs:1},medium:{trees:24,wood:5,cards:0,lobes:9,primary:4,twigs:0},'medium-mobile':{trees:8,wood:4,cards:0,lobes:7,primary:3,twigs:0},far:{trees:320,wood:3,cards:0,lobes:5,primary:2,twigs:0},'far-mobile':{trees:180,wood:2,cards:0,lobes:4,primary:1,twigs:0}}[tier]);
export type Wood=Readonly<{a:V3;b:V3;baseRadius:number;tipRadius:number;shade:number}>;
export type LeafCard=Readonly<{center:V3;u:V3;v:V3;family:Family;tint:readonly[number,number,number]}>;
export type Crown=Readonly<{center:V3;scale:V3;heading:number;tint:readonly[number,number,number]}>;
export type TreeRecipe=Readonly<{tree:SurveyTree;family:Family;basis:'historical_species'|'illustrative_borough_mix';height:number;radius:number;trunkRadius:number;wood:readonly Wood[];cards:readonly LeafCard[];lobes:readonly Crown[]}>;
const add=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a:V3,k:number):V3=>[a[0]*k,a[1]*k,a[2]*k];
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const normal=(a:V3):V3=>scale(a,1/Math.hypot(...a));
const lerp=(a:V3,b:V3,t:number):V3=>add(scale(a,1-t),scale(b,t));
export function treeRecipe(tree:SurveyTree,tier:RecipeTier):TreeRecipe|null{
 if(![tree.x,tree.z,tree.ground,tree.dbhIn,tree.seed].every(Number.isFinite)||tree.dbhIn<0||!Number.isSafeInteger(tree.seed))return null;
 const {family,basis}=chooseFamily(tree),profile=PROFILES[family],b=budgetFor(tier);if(!b)return null;
 // Retain existing physical DBH conversion and upper height/width limits.
 const trunkRadius=limit(tree.dbhIn*.0127,.055,.48),height=limit((2+tree.dbhIn*.24)*profile.height,3,12),radius=limit((1+tree.dbhIn*.12)*profile.spread,1.4,5.3);
 const start:V3=[tree.x,tree.ground,tree.z],r=random(roundSeed(tree.seed,1)),theta=r()*Math.PI*2,lean=(r()-.5)*radius*.18,top:V3=[tree.x+Math.cos(theta)*lean,tree.ground+height*.78,tree.z+Math.sin(theta)*lean];
 const close=b.cards>0;const crownAxis=(fraction:number):V3=>{const t=limit(fraction/.78,0,1);return [start[0]+(top[0]-start[0])*t*t,start[1]+(top[1]-start[1])*t,start[2]+(top[2]-start[2])*t*t];};
 const axis=(fraction:number):V3=>{if(!close)return lerp(start,top,limit(fraction/.78,0,1));const knots=[0,.045,.39,.78],f=limit(fraction,0,.78);let i=0;while(i<2&&f>knots[i+1])i++;return lerp(crownAxis(knots[i]),crownAxis(knots[i+1]),(f-knots[i])/(knots[i+1]-knots[i]));};
 const wood:Wood[]=[],cards:LeafCard[]=[],lobes:Crown[]=[];
 const limb=(a:V3,c:V3,br:number,k:number)=>wood.push({a,b:c,baseRadius:br,tipRadius:br*(close?.75:.60),shade:.70+random(roundSeed(tree.seed,k))()*.24});
 if(close){const foot=axis(.045),middle=axis(.39);limb(start,foot,trunkRadius,10);limb(foot,middle,trunkRadius*.75,11);limb(middle,top,trunkRadius*.5625,12);}else limb(start,top,trunkRadius,10);
 const anchors:{center:V3;angle:number;k:number}[]=[{center:axis(.70),angle:theta,k:-1},{center:axis(.78),angle:theta+.7,k:-2}];
 if(close&&tier==='close'){
  const tip:V3=[top[0]+Math.cos(theta+.6)*radius*.11,tree.ground+height*.96,top[2]+Math.sin(theta+.6)*radius*.11];
  limb(top,tip,trunkRadius*.421875,13);anchors.push({center:lerp(top,tip,.48),angle:theta+.4,k:-3},{center:tip,angle:theta+1.1,k:-4});
 }
 for(let k=0;k<b.primary;k++){
  const a=random(roundSeed(tree.seed,100+k)),angle=theta+k*2.399963229728653+(a()-.5)*.44,layer=k%3,
   low=limit(profile.lower+(layer*.075)+(a()-.5)*.065,.30,.67),root=axis(low),
   reach=radius*profile.reach*(layer===2?.67:.85+a()*.15),rise=height*(profile.rise*(layer===0?.79:1.04)+.07*a()),
   tip:V3=[root[0]+Math.cos(angle)*reach,Math.min(tree.ground+height*.94,root[1]+rise),root[2]+Math.sin(angle)*reach],
   bend:V3=[root[0]+Math.cos(angle+(a()-.5)*.48)*reach*.47,root[1]+(tip[1]-root[1])*(.62+.12*a()),root[2]+Math.sin(angle+(a()-.5)*.48)*reach*.47];
  const br=trunkRadius*(.29+.11*a());
  if(close){limb(root,bend,br,100+k);limb(bend,tip,br*.75,200+k);}else limb(root,tip,br,100+k);
  anchors.push({center:lerp(bend,tip,.26),angle:angle+.22,k},{center:lerp(bend,tip,.68),angle:angle-.35,k},{center:tip,angle,k});
  const twigCount=tier==='close-mobile'?(k<2?1:0):b.twigs;
  for(let j=0;j<twigCount;j++){
   const q=random(roundSeed(tree.seed,300+k*3+j)),dir=angle+(j?1:-1)*(.45+q()*.60),reach2=radius*profile.twigReach*(.88+q()*.27),base=j?tip:bend,
   endpoint:V3=[base[0]+Math.cos(dir)*reach2,Math.min(tree.ground+height*.985,base[1]+height*profile.twigRise*(.88+q()*.45)),base[2]+Math.sin(dir)*reach2];
   limb(base,endpoint,br*.38,300+k*3+j);anchors.push({center:lerp(base,endpoint,.54),angle:dir,k:k*3+j},{center:endpoint,angle:dir+.22,k:k*3+j});
  }
 }
 const color=(f:number):readonly[number,number,number]=>profile.tint.map(v=>limit(v*f,0,1)) as [number,number,number];
 for(let i=0;i<b.cards;i++){
  const q=random(roundSeed(tree.seed,1000+i)),node=anchors[i%anchors.length],ang=node.angle+(q()-.5)*2.4,rr=radius*(.03+.24*q()),
   y=limit(node.center[1]+height*(q()-.45)*.21,tree.ground+height*.38,tree.ground+height*.985);
  let cx=node.center[0]+Math.cos(ang)*rr,cz=node.center[2]+Math.sin(ang)*rr,dx=cx-tree.x,dz=cz-tree.z,reach=Math.hypot(dx,dz);if(reach>radius*.79){cx=tree.x+dx*radius*.79/reach;cz=tree.z+dz*radius*.79/reach;}
  const width=radius*profile.cardWidth*(1.00+.40*q()),tall=width*profile.cardHeight*(.91+.32*q()),swing=(q()-.5)*.9;
  const axisU=normal([Math.cos(ang),swing,Math.sin(ang)]),axisV=normal(cross(axisU,normal([Math.sin(ang),.25+.8*q(),-Math.cos(ang)])));
  cards.push({center:[cx,y,cz],u:scale(axisU,width*.5),v:scale(axisV,tall*.5),family,tint:color(.78+.22*q())});
 }
 for(let i=0;i<b.lobes;i++){
  const q=random(roundSeed(tree.seed,2000+i)),ang=theta+i*2.399963229728653,reach=i===0?0:radius*(.30+profile.reach*.24)*(.80+.20*q()),
   y=tree.ground+height*(i===0?.79:.64+.23*q()),w=radius*(i===0?.66:.46+.13*q());
  lobes.push({center:[tree.x+Math.cos(ang)*reach,y,tree.z+Math.sin(ang)*reach],scale:[w,height*profile.shellY*(i===0?1:.70+.18*q()),w*(.86+.22*q())],heading:ang,tint:color(.78+.22*q())});
 }
 return {tree,family,basis,height,radius,trunkRadius,wood,cards,lobes};
}
/** Single near foliage batch. Atlas UVs are ordinary static geometry, avoiding
 * per-instance UV shader overrides (WebGL and WebGPU same basic contract). */
export function batchCards(recipes:readonly TreeRecipe[]){
 const cards=recipes.flatMap(r=>[...r.cards]);if(cards.length>1056)throw Error('Close foliage budget exceeded');
 const position=new Float32Array(cards.length*12),normalAttr=new Float32Array(cards.length*12),uv=new Float32Array(cards.length*8),color=new Float32Array(cards.length*12),index=new Uint16Array(cards.length*6);
 const cols=4,rows=2,pad=2/128;
 for(let j=0;j<cards.length;j++){
  const c=cards[j],n=normal(cross(c.u,c.v)),i=FAMILIES.indexOf(c.family),col=i%cols,row=Math.floor(i/cols);
  const corners=[add(c.center,add(scale(c.u,-1),scale(c.v,-1))),add(c.center,add(c.u,scale(c.v,-1))),add(c.center,add(c.u,c.v)),add(c.center,add(scale(c.u,-1),c.v))];
  const tex=[[0,0],[1,0],[1,1],[0,1]];
  for(let k=0;k<4;k++){position.set(corners[k],j*12+k*3);normalAttr.set(n,j*12+k*3);color.set(c.tint,j*12+k*3);uv.set([(col+pad+tex[k][0]*(1-2*pad))/cols,(row+pad+tex[k][1]*(1-2*pad))/rows],j*8+k*2);}
  index.set([j*4,j*4+1,j*4+2,j*4,j*4+2,j*4+3],j*6);
 }
 return {position,normal:normalAttr,uv,color,index,cards:cards.length,triangles:index.length/3,bytes:position.byteLength+normalAttr.byteLength+uv.byteLength+color.byteLength+index.byteLength};
}
