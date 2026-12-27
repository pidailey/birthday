import * as THREE from "three";
import { isMobileScreen } from "../../video-render";
import { CORE,UPPER } from "./layout";
import { wetSurfaceController } from "./wet-surfaces";
import {setGlassRain} from "./glass-rain";
import {setPuddleWetness} from "./puddle-shading";
import {setGardenWeather,runoffSources,runoffPose} from "./outdoor-model.ts";

// The city owns precipitation. The house only adds local wet finishes and
// veranda runoff, using the same continuously varying rain and drying state.
export function createEstateWeather(root:THREE.Scene){
  let amount=0;
  let runoff:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>|undefined;
  const mobile=isMobileScreen(navigator),dummy=new THREE.Object3D();
  const sources=runoffSources(CORE.x1,CORE.x2,UPPER+4.64,CORE.z1,mobile);
  const updateWet=wetSurfaceController(root);
  function drawRunoff(p:THREE.Vector3,epoch:number){
    const near=p.y>-.4&&p.z<CORE.z1+8&&p.z>CORE.z1-20&&p.x>CORE.x1-6&&p.x<CORE.x2+6;
    if(!near){if(runoff)runoff.visible=false;return;}
    if(!runoff){
      runoff=new THREE.InstancedMesh(new THREE.CylinderGeometry(.006,.010,.20,4,1,true),
        new THREE.MeshBasicMaterial({color:0xdce9ef,transparent:true,opacity:.55,depthWrite:false}),sources.length);
      runoff.name="Veranda roof runoff";runoff.frustumCulled=false;
      runoff.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(runoff);
    }
    runoff.visible=true;runoff.material.opacity=amount*.60;
    let count=0;
    for(const source of sources){
      if(Math.abs(source.x-p.x)>12)continue;
      const q=runoffPose(source,epoch,amount);
      dummy.position.set(q.x,q.y,q.z);dummy.quaternion.identity();dummy.scale.set(1,q.scale,1);dummy.updateMatrix();
      runoff.setMatrixAt(count++,dummy.matrix);
    }
    runoff.count=count;runoff.instanceMatrix.needsUpdate=true;
  }
  return {
    draw(camera:THREE.Camera,quality:string,visible:boolean,rain:number,wetness:number){
      amount=rain;
      setGardenWeather(amount,wetness);
      if(visible)updateWet(wetness);
      const detailedRain=visible&&!mobile&&(quality==="high"||quality==="ultra")?wetness:0;
      setPuddleWetness(detailedRain);setGlassRain(detailedRain);
      if(visible&&amount>.003)drawRunoff(camera.position,Date.now()/1000);
      else if(runoff)runoff.visible=false;
    },
    dispose(){
      if(runoff){runoff.removeFromParent();runoff.geometry.dispose();runoff.material.dispose();runoff.dispose();runoff=undefined}
    }
  };
}
