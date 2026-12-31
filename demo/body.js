import * as T from './three.module.min.js';
import {GLTFLoader} from './loaders/GLTFLoader.js';

const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);

// Volumes choose a visual blend of four MakeHuman shapes. NatuPy still
// receives the unmodified library volume and returns millimetre offsets.
function blendShape(shapes,volume){
  const spans=[100,200,400,984.55];
  const i=volume<=200?0:volume<=400?1:2;
  const t=(volume-spans[i])/(spans[i+1]-spans[i]);
  const a=shapes[i],b=shapes[i+1];
  const result=new Float32Array(a.length);
  for(let j=0;j<a.length;j++)result[j]=T.MathUtils.lerp(a[j],b[j],t);
  return result;
}

function bindSurface(reference,neutral,rest,tip){
  const perSide=rest.length/2;
  // Follow the most anterior part of the bust as the rest shape changes.
  const peak=new T.Vector3(0,0,-Infinity);
  for(let i=0;i<reference.length;i+=3){
    const x=reference[i],y=reference[i+1],z=reference[i+2];
    if(x>45&&x<130&&y>-100&&y<75&&z>peak.z)peak.set(x,y,z);
  }
  const scale=peak.x/rest[tip][0];
  const pins=rest.map(([x,y,z],k)=>{
    const side=k<perSide?1:-1;
    const targetX=x*scale;
    const targetY=y-rest[tip][1]+peak.y;
    const targetZ=z-rest[tip][2]+peak.z;
    let best=Infinity,index;
    for(let i=0;i<reference.length;i+=3){
      const vx=reference[i],vy=reference[i+1],vz=reference[i+2];
      if(side*vx<0||Math.abs(vx)>166||vz<15)continue;
      const d=(vx-targetX)**2+(vy-targetY)**2+.35*(vz-targetZ)**2;
      if(d<best){best=d;index=i}
    }
    return index;
  });
  // Fade the displacement across the sternum and into the rib cage.
  // Vertices on the neck, upper arms, back and waist stay in the rest pose.
  const weights=[];
  for(let i=0;i<reference.length;i+=3){
    const x=reference[i],y=reference[i+1],z=reference[i+2];
    // Use the same anatomical attachment across sizes. A world-height
    // cutoff would pin the lower pole when the larger shapes hang lower.
    const lateral=Math.abs(neutral[i]), height=neutral[i+1], depth=neutral[i+2];
    const fade=smooth(0,58,lateral)*(1-smooth(103,164,lateral))*
      smooth(19,128,depth)*smooth(-116,-37,height)*(1-smooth(29,142,height));
    if(fade<=0)continue;
    const influence=[];
    let total=0;
    const first=x>0?0:perSide;
    for(let k=first;k<first+perSide;k++){
      const p=pins[k];
      const d=(x-reference[p])**2+(y-reference[p+1])**2+(z-reference[p+2])**2;
      const w=Math.exp(-d/(2*32**2));
      if(w>.0001){influence.push(3*k,w);total+=w}
    }
    if(!total)continue;
    for(let j=1;j<influence.length;j+=2)influence[j]*=fade/total;
    weights.push([i,influence]);
  }
  return {pins,weights};
}

export async function createSurface(scene,camera){
  const gltf=await new GLTFLoader().loadAsync('/torso.glb');
  const source=gltf.scene.getObjectByName('Torso').geometry;
  const base=source.attributes.position.array;
  const shapes=source.morphAttributes.position.map(
    attr=>base.map((v,i)=>(v+attr.array[i])*1000));
  shapes.splice(2,0,base.map(v=>v*1000));

  const root=new T.Group();
  scene.add(root);
  const geometry=new T.BufferGeometry();
  geometry.setIndex(source.index);
  geometry.setAttribute('position',new T.BufferAttribute(shapes[2].slice(),3));
  geometry.setAttribute('color',source.attributes.color);
  const material=new T.MeshStandardMaterial({
    color:0xb6bcc6,roughness:.8,metalness:0,vertexColors:true
  });
  const mesh=new T.Mesh(geometry,material);
  root.add(mesh);
  const {position}=geometry.attributes;
  const ball=new T.SphereGeometry(1,18,12);
  const colors=[0x3957d8,0x008d87].map(color=>new T.MeshBasicMaterial({color}));
  const white=new T.MeshBasicMaterial({color:0xffffff});
  const markers=new T.Group();
  root.add(markers);
  let weights,reference;

  function setup({rest,tip},volume){
    reference=blendShape(shapes,volume);
    position.array.set(reference);
    geometry.computeBoundingSphere();
    const bound=bindSurface(reference,shapes[2],rest,tip);
    weights=bound.weights;
    markers.clear();
    const perSide=rest.length/2;
    bound.pins.forEach((p,k)=>{
      const main=k%perSide===tip;
      const dot=new T.Mesh(ball,colors[Math.floor(k/perSide)]);
      dot.userData.index=p/3;
      dot.scale.setScalar(main?6:3.25);
      if(main){
        const core=new T.Mesh(ball,white);
        core.scale.setScalar(.57);
        core.position.z=.75;
        dot.add(core);
      }
      markers.add(dot);
    });
  }

  const normal=new T.Vector3(),facing=new T.Quaternion();
  function update([x,y,angle,,delta],deform,points,locked){
    root.position.set(locked?0:x,locked?0:y,0);
    root.rotation.y=locked?0:angle;
    const pos=position.array;
    pos.set(reference);
    if(deform)for(const [p,influence] of weights){
      let dx=0,dy=0,dz=0;
      for(let j=0;j<influence.length;j+=2){
        const k=influence[j],w=influence[j+1];
        dx+=delta[k]*w;dy+=delta[k+1]*w;dz+=delta[k+2]*w;
      }
      pos[p]+=dx;pos[p+1]+=dy;pos[p+2]+=dz;
    }
    position.needsUpdate=true;
    geometry.computeVertexNormals();
    markers.visible=points;
    facing.copy(root.quaternion).invert().multiply(camera.quaternion);
    if(points)for(const dot of markers.children){
      const i=dot.userData.index;
      normal.fromBufferAttribute(geometry.attributes.normal,i);
      dot.position.fromBufferAttribute(position,i).addScaledVector(normal,1);
      dot.quaternion.copy(facing);
    }
  }
  return {setup,update};
}
