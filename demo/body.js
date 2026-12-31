import * as T from 'three';
import {GLTFLoader} from './loaders/GLTFLoader.js';

const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
const center = new T.Vector3(0,1.228,.047);

// The clips provide the limbs and head. Remove the clip's chest transform
// before applying the motion that generated the NatuPy input.
function bindMotion(model, animations){
  const mixer=new T.AnimationMixer(model);
  const chest=model.getObjectByName('Spine2');
  const hips=model.getObjectByName('Hips');
  const spine=model.getObjectByName('Spine1');
  const actions={};
  for(const clip of animations){
    const a=mixer.clipAction(clip).play();
    a.paused=true;
    actions[clip.name]=a;
  }
  const {Run,Walk,Idle}=actions;
  const current=new T.Matrix4();
  function chestMatrix(){
    current.identity();
    for(let b=chest;b!==model;b=b.parent){
      b.updateMatrix();
      current.premultiply(b.matrix);
    }
    return current;
  }
  const bind=chestMatrix().clone();
  const origin=new T.Matrix4().makeTranslation(-center.x,-center.y,-center.z);
  model.matrixAutoUpdate=false;

  // Match the left arm's rear extreme to the negative swing in server.pose.
  function rearPhase(clip){
    let best=Infinity,phase=0;
    for(let i=0;i<48;i++){
      for(const a of Object.values(actions)) a.setEffectiveWeight(a===clip?1:0);
      clip.time=i/48*clip.getClip().duration;
      mixer.update(0);
      hips.updateWorldMatrix(true,true);
      const elbowZ=side=>model.getObjectByName(side+'ForeArm').matrixWorld.elements[14];
      const diff=elbowZ('Left')-elbowZ('Right');
      if(diff<best){best=diff;phase=i/48}
    }
    return phase;
  }
  const runPhase=rearPhase(Run), walkPhase=rearPhase(Walk);
  return (action,frame,locked)=>{
    const stop=action==='stop', walk=action==='walk';
    const stride=stop?Math.max(0,frame-6):frame;
    const amount=locked||action==='twist'?0:stop?smooth(0,12,stride)*(1-smooth(74,94,stride)):1;
    Run.setEffectiveWeight(walk?0:amount);
    Walk.setEffectiveWeight(walk?amount:0);
    Idle.setEffectiveWeight(1-amount);
    Run.time=((runPhase+stride/(stop?48:44))%1)*Run.getClip().duration;
    Walk.time=((walkPhase+frame/68)%1)*Walk.getClip().duration;
    Idle.time=locked?0:action==='twist'?frame/108*Idle.getClip().duration:0;
    mixer.update(0);
    // Keep the pelvis planted during a standing turn.
    if(action==='twist'&&!locked) spine.rotateY(.44*Math.sin(2*Math.PI*frame/108));
    model.matrix.copy(origin).multiply(bind).multiply(chestMatrix().invert());
    model.matrixWorldNeedsUpdate=true;
  };
}

// The GLB primitives share position/normal buffers. Give the two deforming
// surfaces independent attributes so recomputing normals never touches the face.
function surface(mesh){
  const geo=mesh.geometry;
  for(const key of ['position','normal']) geo.setAttribute(key,geo.attributes[key].clone());
  const {position,normal}=geo.attributes;
  const originalNormals=normal.array.slice();
  const zone=[];
  for(const i of new Set(geo.index.array)){
    const x=position.getX(i)*1000, y=position.getY(i)*1000-1228, z=position.getZ(i)*1000;
    if(Math.abs(x)>175||y< -130||y>165||z<40)continue;
    zone.push({i,x,y,z});
  }
  // Only adjacent triangles contribute to the moving vertices' normals.
  const region=new Set(zone.map(v=>v.i)), triangles=[], indices=geo.index.array;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if(region.has(a)||region.has(b)||region.has(c)) triangles.push(a,b,c);
  }
  const local=new T.BufferGeometry();
  local.setAttribute('position',position);
  local.setIndex(triangles);
  return {local,position,normal,originalNormals,zone};
}

function bindFabric(surfaces,landmarks,volume){
  const outline=Math.cbrt(volume/400)-1;
  for(const {zone,position} of surfaces){
    for(const v of zone){
      const {i,x,y,z}=v;
      const mask=smooth(42,120,z)*(1-smooth(133,175,Math.abs(x)));
      const shape=Math.exp(-(((Math.abs(x)-75)/69)**2+(y/68)**2));
      v.depth=z+outline*56*mask*shape;
      position.setZ(i,v.depth*.001);
    }
  }
  // Match chest landmarks to the outer garment by angle and elevation.
  const pins=landmarks.map(([x,y,z])=>{
    const theta=Math.atan2(x,z);
    let min=Infinity,best;
    for(const v of surfaces[0].zone){
      const da=Math.atan2(v.x,v.z-47)-theta;
      const d=(v.y-y)**2+(145*da)**2;
      if(d<min){min=d;best=v}
    }
    return best;
  });
  for(const {zone} of surfaces){
    for(const v of zone){
      const weights=[];
      let sum=0,nearest=Infinity;
      pins.forEach((p,k)=>{
        const d=(v.x-p.x)**2+(v.y-p.y)**2+(v.z-p.z)**2;
        nearest=Math.min(nearest,d);
        const w=Math.exp(-d/(2*34**2));
        if(w>.0001){weights.push(3*k,w);sum+=w}
      });
      const fade=(1-smooth(20,108,Math.sqrt(nearest)))*smooth(45,104,v.z)*
        (1-smooth(131,175,Math.abs(v.x)))*(1-smooth(79,156,v.y));
      for(let j=1;j<weights.length;j+=2) weights[j]*=fade/sum;
      v.weights=weights;
    }
  }
  return pins;
}

function deformSurface({zone,local,position,normal,originalNormals},delta){
  for(const {i,x,y,depth,weights} of zone){
    let dx=0,dy=0,dz=0;
    if(delta) for(let j=0;j<weights.length;j+=2){
      const k=weights[j], w=weights[j+1];
      dx+=delta[k]*w;dy+=delta[k+1]*w;dz+=delta[k+2]*w;
    }
    // Taper the fabric at its lower band. Keep the measured data untouched.
    const band=.35+.65*smooth(-63,-5,y);
    position.setXYZ(i,(x+dx*band)*.001,(1228+y+dy*band)*.001,(depth+dz*band)*.001);
  }
  position.needsUpdate=true;
  local.computeVertexNormals();
  const recalculated=local.attributes.normal.array;
  for(const {i,weights} of zone){
    if(!weights.length)continue;
    const p=3*i;
    for(let k=p;k<p+3;k++) normal.array[k]=.9*recalculated[k]+.1*originalNormals[k];
  }
  normal.needsUpdate=true;
}

// Let the ends of the ponytail lag behind the head. Use a delayed sample
// from the same loop so scrubbing and slow motion reproduce the same pose.
function bindPonytail(hair){
  const pos=hair.geometry.attributes.position.clone();
  hair.geometry.setAttribute('position',pos);
  const tail=[];
  for(const i of new Set(hair.geometry.index.array)){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    if(y<1.555 && z<-.036) tail.push({i,x,y,z,w:smooth(0,.23,1.555-y)});
  }
  return (frames,frame,locked)=>{
    const at=offset=>frames[(Math.floor(frame)+frames.length-offset)%frames.length];
    const t=frame%1;
    const lag=k=>T.MathUtils.lerp(at(6)[k]-at(0)[k],at(5)[k]-at(-1)[k],t);
    const dx=locked?0:lag(0)*.00045-lag(2)*.08;
    const lift=locked?0:lag(1)*.00038;
    for(const {i,x,y,z,w} of tail){
      pos.setXYZ(i,x+w*dx,y+w*lift*.3,z-w*(Math.abs(dx)*.3+Math.max(0,lift)));
    }
    pos.needsUpdate=true;
  };
}

export async function createRunner(scene){
  const {scene:model,animations}=await new GLTFLoader().loadAsync('/runner.glb');
  const root=new T.Group();
  root.scale.setScalar(1000);
  root.add(model);
  scene.add(root);
  const parts={};
  model.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    o.frustumCulled=false;
    parts[o.material.name]=o;
    o.castShadow=['Skin','Outfit','Hair'].includes(o.material.name);
    o.receiveShadow=true;
    if(['Hair','Shoes','Outfit'].includes(o.material.name)) o.geometry.morphAttributes={};
    if(o.material.map)o.material.map.anisotropy=4;
  });
  const motion=bindMotion(model,animations);
  const hair=bindPonytail(parts.Hair);
  const garment=parts.Outfit;
  const surfaces=[surface(garment),surface(parts.Skin)];
  const dots=new T.Group(),ball=new T.SphereGeometry(1,12,10);
  const normalDot=new T.MeshBasicMaterial({color:0x72ffed});
  const tipDot=new T.MeshBasicMaterial({color:0xffffff});
  scene.add(dots);
  let pins,poses;
  function setup({rest,tip,frames},volume){
    poses=frames;
    pins=bindFabric(surfaces,rest,volume);
    dots.clear();
    pins.forEach((_,k)=>{
      const highlight=k%19===tip;
      const dot=new T.Mesh(ball,highlight?tipDot:normalDot);
      dot.scale.setScalar(highlight?4:2.5);
      dots.add(dot);
    });
  }
  const n=new T.Vector3();
  function update([x,y,angle,,delta],deform,points,locked,action,frame,seconds){
    const t=seconds%4.3;
    const blink=Math.exp(-(((t-2.8)/.061)**2));
    for(const part of Object.values(parts)){
      const w=part.morphTargetInfluences;
      if(!w)continue;
      w[0]=w[1]=blink;
      w[2]=.045+.018*Math.sin(seconds*4);
      w[3]=.14;
    }
    root.position.set(locked?0:x,locked?0:y,0);
    root.rotation.y=locked?0:angle;
    motion(action,frame,locked);
    hair(poses,frame,locked);
    for(const s of surfaces) deformSurface(s,deform?delta:null);
    dots.visible=points;
    if(points){
      root.updateMatrixWorld(true);
      pins.forEach(({i},k)=>{
        const pos=dots.children[k].position.fromBufferAttribute(surfaces[0].position,i);
        pos.addScaledVector(n.fromBufferAttribute(surfaces[0].normal,i),.0018);
        garment.applyBoneTransform(i,pos).applyMatrix4(garment.matrixWorld);
      });
    }
  }
  return {setup,update};
}
