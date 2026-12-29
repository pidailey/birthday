import {BackgroundTraffic} from "./traffic.ts";
import {DesktopPages} from "./desktop-pages.ts";
import {FrameWorkQueue,type StreamSteps} from "./stream-budget.ts";
import {CARNEGIE_TILE,carnegieFallbackVisible} from "./landmarks/carnegie-identity.ts";
import {CarnegieLandmark} from "./landmarks/carnegie-owner.ts";
import type {CarnegieGPUContext} from "./landmarks/carnegie-stage.ts";
import {TimesSquareDisplays} from "./times-square-displays.ts";
import {MerchantLandmark} from "./merchant-model.ts";
import {MERCHANT_TILE,MERCHANT_OBSTRUCTIONS,merchantFallbackVisible} from "./merchant-identity.ts";
import {capsuleHitsBox,toWorld} from "./streetscape-vehicles/collision.ts";
import {markCityExterior} from "./lighting-scope.ts";
import {nearestStreetSegment} from "./street-query.ts";
import {residentCollisionSteps,residentCollisionHit,type ResidentCollision} from "./resident-collision.ts";
import {markEstateSunCasterMoved} from "../rooms/mansion/sun-shadows.ts";
import {ConflictView} from "./conflict-view.ts";
import * as THREE from "three";
import {VehicleFleet} from "./streetscape-vehicles/fleet.ts";
import {BuildingOverview,setupSkylineSkin} from "./building-overview.ts";
import {tryCreateOverviewSkins,type OverviewSkins} from "./overview-skin-material.ts";
import {SkylineResidency} from "./skyline.ts";
import { getManifest,getTile,evictTile,mapCacheStats } from "./data.ts";
import { tileGeometrySteps,disposeGroup } from "./mesh.ts";
import {facadeDetailSteps} from "./facade-detail.ts";
import {buildResidentStorefronts,disposeResidentStorefronts} from "./resident-storefronts.ts";
import {nearFacadeSteps} from "./near-facade.ts";
import {CityDetailSidecars,type TileDetail} from "./detail-sidecars.ts";
import {StreetSpace} from "./clearance.ts";
import {footstepSurface} from "./street-surface-index.ts";
import {DetailWorkBudget,detailLight,detailRefreshDistance,orderedDetailWork,stableTileResidency,visibleBlocks,type View} from "./detail-priority.ts";
import {Pedestrians} from "./pedestrians.ts";
import {treeDetailSteps,animateCanopy} from "./tree-detail.ts";
import {streetDetailSteps} from "./street-detail.ts";
import { createCityMaterials,disposeMaterials,prepareRealismMaterials } from "./materials.ts";
import { createPropertyGround } from "./property.ts";
import {shapeGateApproach} from "./gate-approach-mesh.ts";
import {seamSurfaceAt} from "./approach.ts";
import {projectEstateSeam} from "./estate-seam.ts";
import { CITY_SITE } from "./site.ts";
import { TILE,tileHeight,insideMansionShell,tileID,tileOrigin,type Manifest,type Tile } from "./model.ts";
type Entry=ResidentCollision&{tile:Tile;projected:Tile;mesh:THREE.Group;storefronts?:ReturnType<typeof buildResidentStorefronts>;storefrontRevision?:number;storefrontRetryAt?:number;detail?:THREE.Group;coarseShadows?:boolean;detailKey?:string;detailLight?:boolean;detailSpatialRevision?:number;detailRetryAt?:number;focus?:{x:number;z:number};sidecar?:TileDetail;retryDetailAt?:number;sidecarState?:"pending"|"ready"|"failed"};
export class CityWorld {
  readonly root=new THREE.Group();
  readonly materials=createCityMaterials();
  manifest:Manifest|null=null;
  readonly entries=new Map<string,Entry>();
  readonly tiles=new Map<string,Tile>();
  private wanted=new Set<string>();
  private pending=new Set<string>();
  private failed=new Map<string,number>();
  private position:{x:number;z:number}={x:CITY_SITE.x,z:CITY_SITE.z};
  private lastUpdate=0;
  private traffic?:BackgroundTraffic;
  private readonly cityOptions=typeof window==="undefined"?new URLSearchParams():new URLSearchParams(window.location?.search);
  readonly pages=new DesktopPages();
  private disposed=false;
  private renderActive=true;
  private readonly streamWork:FrameWorkQueue;
  private detailInFlight=false;
  private initPending:Promise<Manifest>|undefined;
  private residentProjection:readonly Tile[]|undefined;
  private lowDetail=false;
  private realismDetail=false;
  private nearDetailsEnabled=true;
  private readonly sidecars=new CityDetailSidecars();
  private readonly sidecarPending=new Set<Entry>();
  private detailWanted=new Set<string>();
  private detailWork=new DetailWorkBudget();
  private detailPendingBuilds=0;
  private storefrontWorkAt=-Infinity;
  private storefrontFailure="";
  private detailBuilds=0;
  private detailRebuilds=0;
  private detailBuildFailures=0;
  private detailBuildLastError="";
  private detailBuildCpuMs=0;
  private detailBuildMaxMs=0;
  private tileLoads=0;
  private tileRetires=0;
  private skyline:THREE.InstancedMesh|null=null;
  private buildingOverview?:BuildingOverview;
  private overviewSkins?:OverviewSkins;
  private skylineResidency:SkylineResidency|null=null;
  readonly property;
  private readonly debug?:ConflictView;
  private readonly space=new StreetSpace();
  private readonly merchantLandmark=new MerchantLandmark();
  private readonly carnegieLandmark=new CarnegieLandmark(this.materials);
  private carnegieGPU?:CarnegieGPUContext;
  private readonly people:Pedestrians;
  private view:View={x:0,z:-1,scale:1};
  private readonly calm=typeof matchMedia!=="undefined"&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly vehicles:VehicleFleet;
  private readonly timesSquare:TimesSquareDisplays;
  private water:THREE.Mesh|null=null;
  error="";
  constructor(parent:THREE.Object3D,readonly mobile:boolean){
    this.streamWork=new FrameWorkQueue(mobile);markCityExterior(this.root);
    parent.add(this.root);this.vehicles=new VehicleFleet(this.root,this.mobile);this.root.name="Manhattan geographic scene";
    if(import.meta.env?.DEV&&new URLSearchParams(location.search).has("cityClearance"))this.debug=new ConflictView(this.root);
    this.people=new Pedestrians(this.root,mobile,(x,z,r)=>this.space.free(x,z,r)&&this.vehicles.walkable({x,z},r),(from,to,r)=>this.space.segmentFree(from,to,r)&&this.vehicles.sweep(from,to,r));
    this.timesSquare=new TimesSquareDisplays(this.root,this.calm,undefined,undefined,this.mobile?2:3);
    this.property=createPropertyGround(this.materials);this.root.add(this.property);
  }
  async initialize(){
    if(this.initPending)return this.initPending;
    if(this.manifest)return this.manifest;
    const task=this.initializeOnce();this.initPending=task;
    try{return await task}finally{if(this.initPending===task)this.initPending=undefined}
  }
  private async initializeOnce(){
    const m=await getManifest();
    if(this.disposed)return m;
    this.manifest=m;
    const [x1,z1,x2,z2]=m.bounds;
    const sea=new THREE.Mesh(new THREE.PlaneGeometry(x2-x1+9000,z2-z1+9000),this.materials.water);
    sea.position.set((x1+x2)/2,-.14,(z1+z2)/2);sea.rotation.x=-Math.PI/2;sea.name="Water around the mapped Manhattan coastline";this.root.add(sea);this.water=sea;
    this.overviewSkins=tryCreateOverviewSkins(this.materials);this.buildSkyline(m);this.update(this.position.x,this.position.z,true);
    // One background lane hydrates a whole-city coarse layer. The collision
    // owner's full-resolution request has already started and never waits.
    let uncoveredSkyline=Object.values(m.skyline).filter(rows=>rows.length).length;
    this.buildingOverview=new BuildingOverview(this.root,this.materials.far,{
      position:()=>this.position,view:()=>this.view,resident:id=>this.entries.has(id),
      cover:id=>{
        this.skylineResidency?.setLoaded(id,true);
        if(m.skyline[id]?.length&&--uncoveredSkyline===0&&this.skyline)this.skyline.visible=false;
      }
    },this.overviewSkins);
    if(!this.renderActive)this.buildingOverview.setActive(false);
    void this.buildingOverview.start(m);return m;
  }
  private buildSkyline(m:Manifest){
    const count=Object.values(m.skyline).reduce((n,a)=>n+a.length,0);
    if(!count)return;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),this.materials.far,count);
    mesh.name="Long-range actual-height skyline (coarse extent LOD)";
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;
    const colors=[0xa1a9a5,0x91999b,0xa8a29a,0x718795,0xc6c0b3];let i=0;
    for(const rows of Object.values(m.skyline))for(let j=0;j<rows.length;j++){
      mesh.setColorAt(i++,new THREE.Color(colors[i%colors.length]));
    }
    this.skyline=mesh;this.root.add(mesh);
    this.skylineResidency=new SkylineResidency(mesh,m.skyline,new Set(this.entries.keys()));
    if(this.overviewSkins)setupSkylineSkin(mesh,m,this.overviewSkins);
  }
  private remove(id:string){
    const e=this.entries.get(id);if(!e)return;
    this.pages.drop(id);
    this.timesSquare.forget(id);
    this.carnegieLandmark.evict(e);
    this.merchantLandmark.evict(e,()=>{this.space.clearLandmarkObstructions(id);markEstateSunCasterMoved()});
    this.tileRetires++;if(e.detail||e.coarseShadows)markEstateSunCasterMoved();this.space.drop(id);disposeGroup(e.mesh);this.entries.delete(id);this.residentProjection=undefined;this.tiles.delete(id);evictTile(id);this.buildingOverview?.setLoaded(id,false);this.skylineResidency?.setLoaded(id,this.buildingOverview?.has(id)??false)
  }
  private baseTrees(e:Entry,visible:boolean){
    for(const child of e.mesh.children)if(child.name==="Surveyed street tree trunks"||child.name==="Original approximated tree crowns")child.visible=visible;
  }
  private syncBaseShadows(e:Entry,enabled:boolean){
    if(!!e.coarseShadows===enabled)return;
    e.coarseShadows=enabled;
    // Near authoritative geometry must cast even while its procedural detail
    // is still loading. Never turn every 512 m resident tile into a caster.
    for(const child of e.mesh.children){
      const mesh=child as THREE.Mesh;if(!mesh.isMesh)continue;
      mesh.receiveShadow=enabled;
      mesh.castShadow=enabled&&(/building (facades|massing|cornice)/i.test(mesh.name)||mesh.name==="Historical source landmark roof"||mesh.name==="Historical source landmark crown stone"||mesh.name==="Historical source landmark body facade"||mesh.name==="Historical source landmark antenna"||mesh.name.startsWith("Original generated roof"));
    }
    markEstateSunCasterMoved();
  }
  private removeDetail(e:Entry){
    if(e.detail){this.space.clear(e.tile.id);disposeGroup(e.detail);e.detail=undefined;e.detailKey=undefined;e.focus=undefined;e.detailLight=undefined;e.detailSpatialRevision=undefined;this.baseTrees(e,true);markEstateSunCasterMoved()}
  }
  private requestSidecar(id:string,e:Entry){
    const base=this.manifest;
    if(!base||this.disposed||!this.realismDetail||this.sidecarPending.size>=(this.mobile?1:2))return;
    if(e.sidecarState){
      if(e.sidecarState!=="failed"||performance.now()<(e.retryDetailAt??Infinity))return;
      e.retryDetailAt=Infinity; // One retry per residency. Stay on the fallback if invalid.
    }
    e.sidecarState="pending";this.sidecarPending.add(e);
    void this.sidecars.load(base,e.tile).then(detail=>{
      if(this.disposed||this.entries.get(id)!==e)return;
      if(!this.realismDetail||!this.detailWanted.has(id)){e.sidecarState=undefined;return}
      e.sidecar=detail;e.sidecarState="ready";
      // The ready sidecar changes the version key on the next bounded
      // detail update. Keep the complete fallback until that replacement.
    }).catch(()=>{
      if(!this.disposed&&this.entries.get(id)===e){
        e.sidecarState="failed";e.retryDetailAt??=performance.now()+4000;
      }
    }).finally(()=>this.sidecarPending.delete(e));
  }
  private syncStorefronts(id:string,e:Entry,now:number){
    const revision=this.space.revision(id);
    if(e.storefronts&&e.storefrontRevision===revision||now<(e.storefrontRetryAt??0))return false;
    let prepared:ReturnType<typeof buildResidentStorefronts>;
    try{
      prepared=buildResidentStorefronts(e.projected,this.materials,(b,edge,depth)=>this.space.frontageClear(id,b,edge,depth));
    }catch(error){
      // Leave last valid optical cards alone on an optional prep failure;
      // the detailed renderer can still draw its original standalone path.
      e.storefrontRetryAt=now+4000;
      this.storefrontFailure=error instanceof Error?error.message:"Could not prepare storefront cards.";
      return true;
    }
    if(e.storefronts)disposeResidentStorefronts(e.storefronts.group);
    e.storefronts=prepared;e.storefrontRevision=revision;e.storefrontRetryAt=undefined;e.mesh.add(prepared.group);
    this.removeDetail(e);
    this.storefrontFailure="";
    return true;
  }
  private updateDetails(x:number,z:number){
    const now=performance.now(),compact=this.mobile||this.lowDetail;
    const active=[...this.entries.entries()].map(([id,e])=>{
      const o=e.origin,fx=x-o.x,fz=z-o.z;
      const d=Math.hypot(Math.max(0,-fx,fx-TILE),Math.max(0,-fz,fz-TILE));
      return {id,e,focus:{x:fx,z:fz},d,held:!!e.detail,extent:e.extent,surfaces:e.surfaces};
    }).sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));
    this.pages.sync(active,this.view,!compact&&this.realismDetail&&typeof window!=="undefined"&&
      !this.cityOptions.has("legacyCity"));
    const wanted=!this.nearDetailsEnabled?[]:visibleBlocks(active,this.view,compact);
    this.detailWanted=new Set(wanted.map(v=>v.id));
    // Retain a small number of accepted recipes for still-loaded boundary
    // tiles. Rotating the camera or crossing a corner does not force another
    // download, hash/decode and fallback/qualified geometry replacement.
    let sidecarsToRetain=this.realismDetail?Math.max(0,(compact?4:6)-wanted.length):0;
    for(const {id,e,d} of active){
      // A tile admitted by load() has its own cards before publication.
      // Structural revisions may invalidate several neighbors at once. Limit
      // additional optional rebuild work to one per frame budget, even if a
      // caller forces updates repeatedly; previous valid cards remain visible.
      if(!this.streamWork.busy&&now>=(this.storefrontWorkAt??-Infinity)&&this.syncStorefronts(id,e,now))this.storefrontWorkAt=performance.now()+(compact?32:16);
      this.syncBaseShadows(e,!compact&&(e.coarseShadows?d<=110:d<=96));
      if(!this.detailWanted.has(id))this.removeDetail(e);
      if(e.sidecarState==="ready"&&(!this.realismDetail||
        !this.detailWanted.has(id)&&sidecarsToRetain--<=0)){
        e.sidecar=undefined;e.sidecarState=undefined;
      }
      // Cross-tile structural additions can invalidate procedural clearances.
      // Remove stale relief immediately, then regenerate under the same
      // bounded scheduler. Surveyed base geometry and collision remain.
      if(e.detail&&e.detailSpatialRevision!==this.space.revision(id))this.removeDetail(e);
    }
    // Sidecar I/O is independent of geometry work; earlier refreshes must
    // not starve later desired tiles. If data arrives before a queued build
    // it can generate qualified detail directly rather than rebuilding twice.
    if(this.realismDetail)for(const {id,e} of wanted)this.requestSidecar(id,e);
    const work=orderedDetailWork(wanted.map(v=>{
      const {e,focus,d,id}=v,revision=this.space.revision(id);
      const light=detailLight(this.mobile,compact,d,e.detailLight);
      const key=[light,compact,this.realismDetail,!!e.sidecar,revision].join(":");
      const drift=e.focus?Math.hypot(focus.x-e.focus.x,focus.z-e.focus.z):Infinity;
      return {...v,light,revision,key,missing:!e.detail,
        dirty:e.detailKey!==key,drift,refreshAt:detailRefreshDistance(compact,d)};
    }).filter(({e})=>now>=(e.detailRetryAt??0)));
    this.detailPendingBuilds=work.length;
    if(this.detailInFlight||!work.length||!this.entries.has(tileID(x,z))||!this.detailWork.take(now,compact))return;
    const {id,e,focus,light,key,revision}=work[0];
    const policy=this.realismDetail,sidecar=e.sidecar,shops=e.storefronts;
    const merchantActive=this.merchantLandmark.active(e),carnegieActive=this.carnegieLandmark.active(e);
    const valid=()=>!this.disposed&&this.renderActive&&this.detailWanted.has(id)&&this.entries.get(id)===e&&this.space.revision(id)===revision&&
      this.realismDetail===policy&&(this.mobile||this.lowDetail)===compact&&e.sidecar===sidecar&&e.storefronts===shops&&
      this.merchantLandmark.active(e)===merchantActive&&this.carnegieLandmark.active(e)===carnegieActive;
    this.detailInFlight=true;
    let cpu=0;
    const staged=this.space.stageDetail(id,(x,z,r)=>this.vehicles.walkable({x,z},r));
    const build=function*(world:CityWorld):StreamSteps<void>{
      const detail=new THREE.Group();detail.name="Bounded detailed street geometry";
      let published=false;
      try{
        const height=(u:number,v:number)=>tileHeight(e.tile,u,v),space=staged.space;
        const facade=policy?yield* nearFacadeSteps(e.projected,world.materials,light,focus,sidecar,space,merchantActive,carnegieActive,shops?.owners):
          yield* facadeDetailSteps(e.projected,world.materials,compact,focus,space,merchantActive,carnegieActive);
        detail.add(facade);yield;
        detail.add(yield* treeDetailSteps(e.projected,world.materials,light,height,focus,policy,space));yield;
        detail.add(yield* streetDetailSteps(e.projected,world.materials,light,height,focus,space,e.mesh));yield;
        if(!valid()||!staged.commit())return;
        // Only the complete, validated owner swaps into the scene.
        const replacing=!!e.detail;if(e.detail)disposeGroup(e.detail);
        e.mesh.add(detail);published=true;
        if(merchantActive)merchantFallbackVisible(detail,false);
        if(carnegieActive)carnegieFallbackVisible(detail,false);
        detail.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh){mesh.receiveShadow=true;mesh.castShadow=/facade|massing|trim|crown|branches|street props|foliage|leaf|bark/i.test(mesh.name)}});
        e.detail=detail;e.detailKey=key;e.detailLight=light;e.detailSpatialRevision=revision;e.focus=focus;
        e.detailRetryAt=undefined;world.detailBuildLastError="";world.baseTrees(e,false);world.detailBuilds++;markEstateSunCasterMoved();
        if(replacing)world.detailRebuilds++;
      }finally{if(!published)disposeGroup(detail)}
    };
    void this.streamWork.run(build(this),valid,ms=>cpu+=ms).catch(err=>{
      if(this.entries.get(id)===e)e.detailRetryAt=performance.now()+4000;
      this.detailBuildFailures++;this.detailBuildLastError=err instanceof Error?err.message:"Could not prepare street detail.";
    }).finally(()=>{
      const end=performance.now();this.detailInFlight=false;this.detailWork.finish(end,compact);
      this.detailBuildCpuMs+=cpu;this.detailBuildMaxMs=Math.max(this.detailBuildMaxMs,cpu);
      this.detailPendingBuilds=Math.max(0,this.detailPendingBuilds-1);
    });
  }

  sheltered(x:number,y:number,z:number){return this.space.sheltered(x,y,z)}
  setView(view:View){this.view=view}
  carnegieRendererLost(){this.carnegieLandmark.rendererRetired(true);this.carnegieGPU=undefined}
  setCarnegieGPU(ctx:CarnegieGPUContext|undefined){
    if(this.carnegieGPU&&this.carnegieGPU.key!==ctx?.key)this.carnegieLandmark.rendererRetired();
    this.carnegieGPU=ctx;
  }
  // Only the mobile hidden-city path calls this. Keep admitted geometry and
  // physical ownership intact; stop new tile/sidecar/detail work and wake the
  // normal residency scheduler on the first visible camera update.
  setRenderActive(active:boolean){
    if(this.disposed||this.renderActive===active)return;
    this.renderActive=active;this.buildingOverview?.setActive(active);
    if(active)this.lastUpdate=-Infinity;else this.streamWork.cancelInvalid();
  }
  update(x:number,z:number,force=false){
    this.position.x=x;this.position.z=z;if(!this.manifest||this.disposed||!this.renderActive)return;
    const t=performance.now();if(!force&&t-this.lastUpdate<180)return;this.lastUpdate=t;
    const max=this.lowDetail?(this.mobile?5:7):this.mobile?9:16,r=this.lowDetail||this.mobile?1:2;
    const ids=stableTileResidency(this.manifest,x,z,r,max,this.wanted,this.view);
    this.wanted=new Set(ids);this.streamWork.cancelInvalid();
    // Stable small residency, no unbounded GPU or network cache.
    for(const id of this.entries.keys())if(!this.wanted.has(id))this.remove(id);
    const landmarkEntry=this.entries.get(MERCHANT_TILE);
    const safeLandmark=()=>MERCHANT_OBSTRUCTIONS.every(box=>{
      // Do not materialize a stoop or fence on top of the player or any
      // resident parked car. Test a conservative capsule covering each OBB.
      if(capsuleHitsBox(box,{x,z},.8))return false;
      const across=box.halfWidth>box.halfLength;
      const a=toWorld(box,across?{x:-box.halfWidth,z:0}:{x:0,z:-box.halfLength});
      const b=toWorld(box,across?{x:box.halfWidth,z:0}:{x:0,z:box.halfLength});
      return this.vehicles.sweep(a,b,across?box.halfLength:box.halfWidth);
    });
    this.merchantLandmark.sync(landmarkEntry,{x,z},safeLandmark,
      ()=>{
        if(landmarkEntry)merchantFallbackVisible(landmarkEntry.mesh,false);
        this.space.setLandmarkObstructions(MERCHANT_TILE,MERCHANT_OBSTRUCTIONS);markEstateSunCasterMoved()
      },
      ()=>{this.space.clearLandmarkObstructions(MERCHANT_TILE);markEstateSunCasterMoved()});
    const carnegieEntry=this.entries.get(CARNEGIE_TILE);
    this.carnegieLandmark.sync(carnegieEntry,{x,z},this.carnegieGPU,{
      safe:p=>!p.obstruction.blocked(x,z,.8)&&!this.vehicles.landmarkConflict(p.obstruction.box)&&!this.people.landmarkConflict(p.obstruction.blocked),
      commit:p=>{
        if(!carnegieEntry)throw Error("Carnegie resident owner missing.");
        carnegieFallbackVisible(carnegieEntry.mesh,false);
        this.space.setLandmarkPolygonObstructions(CARNEGIE_TILE,p.obstruction);markEstateSunCasterMoved();
      },
      rollback:()=>{this.space.clearLandmarkObstructions(CARNEGIE_TILE);markEstateSunCasterMoved()}
    });
    this.vehicles.sync(this.entries,{x,z},this.nearDetailsEnabled,this.realismDetail,b=>{
      for(let sign=-1;sign<=1;sign++){
        const t=sign*(b.halfLength-b.halfWidth);
        if(!this.space.free(b.x+b.dx*t,b.z+b.dz*t,b.halfWidth+.15))return false;
      }
      return true;
    });
    if(!this.mobile&&!this.lowDetail&&this.realismDetail&&this.cityOptions.has("cityTraffic")){
      this.traffic??=new BackgroundTraffic(this.root);
      this.traffic.sync(this.entries,{x,z});
    }else if(this.traffic){this.traffic.dispose();this.traffic=undefined}
    this.updateDetails(x,z);
    this.debug?.update(this.space,(u,v)=>this.height(u,v));
    this.people.sync(this.entries,{x,z},this.nearDetailsEnabled,this.lowDetail);
    const loadLimit=this.entries.size===0?1:this.mobile?1:2;
    for(const id of ids){
      if(this.pending.size>=loadLimit)break;
      if(this.entries.has(id)||this.pending.has(id)||(this.failed.get(id)??0)>t)continue;
      this.load(id);
    }
  }
  setDetailPolicy(low:boolean,realism:boolean,near=true){
    const detailed=realism&&near;
    if(this.lowDetail===low&&this.realismDetail===detailed&&this.nearDetailsEnabled===near)return;
    this.lowDetail=low;this.realismDetail=detailed;this.nearDetailsEnabled=near;
    if(detailed)prepareRealismMaterials(this.materials,this.mobile);
    this.update(this.position.x,this.position.z,true);
  }
  private *prepareTile(id:string,tile:Tile):StreamSteps<void>{
    const projected=projectEstateSeam(tile);yield;
    const mesh=yield* tileGeometrySteps(projected,this.materials,this.mobile,tile);
    let published=false,structuresInstalled=false;
    try{
      const o=tileOrigin(id);mesh.position.set(o.x,0,o.z);
      const resident=yield* residentCollisionSteps(projected,o);
      const structures=yield* this.space.structureSteps(projected);
      yield;
      // Keep the existing overview and actual landmarks until the complete
      // resident geometry, collision and canonical storefronts can replace it.
      this.space.commitStructure(id,structures);structuresInstalled=true;
      const entry:Entry={tile,projected,mesh,...resident};
      this.syncStorefronts(id,entry,performance.now());
      this.root.add(mesh);this.entries.set(id,entry);this.residentProjection=undefined;this.tiles.set(id,tile);this.tileLoads++;
      published=true;this.timesSquare.observe(tile);
      if(id==="7,4")shapeGateApproach(this.property,(x,z)=>this.height(x,z));
      this.buildingOverview?.setLoaded(id,true);this.skylineResidency?.setLoaded(id,true);this.failed.delete(id);this.error="";
    }finally{
      if(!published){if(structuresInstalled)this.space.drop(id);disposeGroup(mesh)}
    }
  }
  private async load(id:string){
    const m=this.manifest;if(!m)return;this.pending.add(id);
    const valid=()=>!this.disposed&&this.renderActive&&this.wanted.has(id);
    try{
      const tile=await getTile(m,id);
      if(!valid()||!await this.streamWork.run(this.prepareTile(id,tile),valid))evictTile(id);
    }catch(e){
      this.error=e instanceof Error?e.message:"Could not prepare city chunk.";
      this.failed.set(id,performance.now()+3500);evictTile(id);
    }finally{
      this.pending.delete(id);
      // Let the normal visible update or waitAt admit the next work. Avoid
      // recursively triggering vehicles/pedestrians/detail/loads on completion.
      this.lastUpdate=-Infinity;
    }
  }
  async waitAt(x:number,z:number,timeout=25000){
    if(!this.manifest)await this.initialize();
    this.update(x,z,true);
    const id=tileID(x,z),start=performance.now();
    while(!this.entries.has(id)&&!this.disposed){
      if(performance.now()-start>timeout)throw Error(this.error||"Map chunk did not load.");
      await new Promise(r=>setTimeout(r,60));
      this.update(x,z,true);
    }
    return this.entries.has(id);
  }
  height(x:number,z:number){return seamSurfaceAt(this.tiles,x,z)}
  walkable(x:number,z:number,ground=this.height(x,z)){
    if(ground===null||insideMansionShell(x,z)||!this.vehicles.walkable({x,z})||this.space.landmarkBlocked(x,z))return false;
    for(const e of this.entries.values())if(residentCollisionHit(e,x,z))return false;
    return true;
  }
  vehicleSweep(from:{x:number;z:number},to:{x:number;z:number}){return this.vehicles.sweep(from,to)&&!this.space.landmarkSweep(from,to)}
  footstepSurface(x:number,z:number){
    const id=tileID(x,z),tile=this.tiles.get(id);
    if(!tile)return "gravel" as const;
    const {x:ox,z:oz}=tileOrigin(id);
    return footstepSurface(tile,x-ox,z-oz);
  }
  street(x:number,z:number){return nearestStreetSegment(this.tiles.values(),x,z)}
  /** Immutable residency projection reused between tile admission/retirement. */
  projectedTiles(){return this.residentProjection??=Object.freeze(Array.from(this.entries.values(),e=>e.projected))}
  get residencyRevision(){return this.tileLoads+this.tileRetires}
  private placementDiagnostics(entries:Entry[]){
    const surfaceClearance={footprintRejected:0,curbs:0,curbUnsupported:0,surveyedCurbs:0,surveyedFallbacks:0};
    const treeCensus={drawn:0,close:0,pruned:0,rejected:0,carriagewayOmitted:0};
    for(const e of entries){
      const surface=e.detail?.children[2]?.userData.surfaceClearance;
      if(surface)for(const key of Object.keys(surfaceClearance) as (keyof typeof surfaceClearance)[])
        surfaceClearance[key]+=Number(surface[key])||0;
      const detail=e.detail?.children[1]?.userData.census,coarse=e.mesh.userData.treeCensus;
      if(detail){
        const drawn=(Number(detail.close)||0)+(Number(detail.near)||0)+(Number(detail.far)||0)+(Number(detail.background)||0);
        treeCensus.drawn+=drawn;treeCensus.close+=Number(detail.close)||0;treeCensus.pruned+=Number(detail.pruned)||0;
        const roadOnly=Number(detail.carriagewayOmitted)||0;
        treeCensus.carriagewayOmitted+=roadOnly;
        treeCensus.rejected+=Math.max(0,e.projected.trees.length-drawn-roadOnly);
      }else if(coarse){
        const roadOnly=Number(coarse.carriagewayOmitted)||0;
        treeCensus.drawn+=Number(coarse.drawn)||0;treeCensus.carriagewayOmitted+=roadOnly;
        treeCensus.rejected+=Math.max(0,(Number(coarse.rejected)||0)-roadOnly);
      }
    }
    return {surfaceClearance,treeCensus};
  }
  status(){const entries=[...this.entries.values()];const close=entries.filter(e=>e.detail);return {movingVehicles:this.traffic?.count()??0,...this.pages.stats(),...this.placementDiagnostics(entries),...this.buildingOverview?.status(),overviewFacadeSkin:this.overviewSkins?.state()??"fallback",merchantLandmark:this.merchantLandmark.status(),carnegieLandmark:this.carnegieLandmark.status(),timesSquare:this.timesSquare.status(),detailBuilds:this.detailBuilds,streamSlices:this.streamWork.slices,streamMaxSliceMs:Math.round(this.streamWork.maxSliceMs),detailRebuilds:this.detailRebuilds,detailBuildFailures:this.detailBuildFailures,detailBuildLastError:this.detailBuildLastError,detailBuildCpuMs:Math.round(this.detailBuildCpuMs),detailBuildMaxMs:Math.round(this.detailBuildMaxMs),detailPendingBuilds:this.detailPendingBuilds,tileLoads:this.tileLoads,tileRetires:this.tileRetires,residentStorefronts:entries.reduce((n,e)=>n+(e.storefronts?.owners.size??0),0),storefrontFailure:this.storefrontFailure,coarseShadowTiles:entries.filter(e=>e.coarseShadows).length,sidecarRetained:entries.filter(e=>!e.detail&&!!e.sidecar).length,streetMaps:Object.values(this.materials).filter(m=>m.userData.cc0Source).length,materialFailures:Object.values(this.materials).filter(m=>m.userData.surfaceFailed).length,mapCache:mapCacheStats(),...this.vehicles.stats(),...this.people.stats(),declined:this.space.report(),sidecarReady:close.filter(e=>e.sidecarState==="ready").length,sidecarTiles:close.filter(e=>!!e.sidecar).length,sidecarPending:this.sidecarPending.size,sidecarFailed:close.filter(e=>e.sidecarState==="failed").length,sidecarFallbacks:close.reduce((n,e)=>n+(e.sidecar?.fallbacks??0),0),sidecarRecipeEdges:close.reduce((n,e)=>n+Number(e.detail?.children[0]?.userData.sidecarRecipeEdges??0),0),sidecarQualifiedEdges:close.reduce((n,e)=>n+Number(e.detail?.children[0]?.userData.sidecarQualifiedEdges??0),0),...this.sidecars.stats(),loaded:this.entries.size,closePBR:[this.materials.closeBrick,this.materials.closeBrick2].filter(m=>!!m.userData.cc0Source).length,realism:this.realismDetail,facadeCells:[...this.entries.values()].reduce((n,e)=>n+Number(e.detail?.children[0]?.userData.cells??0),0),detailTiles:[...this.entries.values()].filter(e=>e.detail).length,pending:this.pending.size,total:Object.keys(this.manifest?.tiles??{}).length}}
  animate(seconds:number,rain=0,day=1){
    const glass=this.materials.closeGlass;
    this.traffic?.draw(seconds,rain,this.position,(x,z)=>this.vehicles.walkable({x,z},2.6)&&this.space.free(x,z,2.5));
    this.pages.light(day,glass);
    this.vehicles.reflect(glass.envMap,glass.envMapIntensity,glass.envMapRotation.y);
    this.people.animate(seconds,this.position,rain,day);
    this.timesSquare.animate(seconds,this.position,day);
    for(const e of this.entries.values())if(e.detail)animateCanopy(e.detail.children[1],seconds,rain,this.calm);
    if(this.materials.water.map){this.materials.water.map.offset.x=(seconds*.002)%1;this.materials.water.map.offset.y=(seconds*.0008)%1}}
  dispose(){
    if(this.disposed)return;this.disposed=true;this.streamWork.cancelInvalid();this.debug?.dispose();this.timesSquare.dispose();this.people.dispose();this.vehicles.dispose();this.traffic?.dispose();this.pages.dispose();this.sidecars.dispose();this.detailWanted.clear();
    for(const id of this.entries.keys())this.remove(id);
    this.carnegieLandmark.dispose();this.merchantLandmark.dispose(()=>this.space.clearLandmarkObstructions(MERCHANT_TILE));
    this.buildingOverview?.dispose();this.overviewSkins?.dispose();
    if(this.skyline){this.skyline.geometry.dispose();this.skyline.dispose();}if(this.water)this.water.geometry.dispose();
    this.property.traverse(o=>{const m=o as THREE.Mesh;if(m.isMesh)m.geometry.dispose()});
    this.root.removeFromParent();disposeMaterials(this.materials);
  }
}
