import * as T from './three.module.min.js';

const {PI, sin, cos, exp} = Math;
const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
const columns=192, rows=100, bottom=-122, top=152;
const rowHeight=(top-bottom)/rows;

// Closed, rounded test surface in millimetres. The square lattice is attached
// to the reference geometry so movement remains visible even without markers.
function surfaceGeometry(){
  const geometry=new T.BufferGeometry();
  const vertices=[],uv=[],indices=[];
  function ring(y,rx,rz){
    const start=vertices.length/3;
    for(let i=0;i<columns;i++){
      const a=2*PI*i/columns;
      vertices.push(rx*sin(a),y,rz*cos(a));
      // Mirror the lattice at the back so UVs agree across the front seam.
      uv.push(Math.min(i,columns-i)/columns,(y-bottom)/(top-bottom));
      if(start){
        const k=start+i, next=start+(i+1)%columns;
        indices.push(k-columns,next-columns,k,next-columns,next,k);
      }
    }
  }
  for(let j=0;j<=rows;j++){
    const y=bottom+j*rowHeight;
    const edge=Math.max(0,12-Math.min(y-bottom,top-y));
    const radius=12-Math.sqrt(144-edge*edge);
    ring(y,151-radius,77-radius);
  }
  for(const start of [0,rows*columns]){
    const center=vertices.length/3;
    vertices.push(0,start?top:bottom,0);
    uv.push(0,start?1:0);
    for(let i=0;i<columns;i++){
      const k=start+i, next=start+(i+1)%columns;
      if(start)indices.push(center,k,next);
      else indices.push(center,next,k);
    }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  return geometry;
}

function surfaceMaterial(){
  const material=new T.MeshStandardMaterial({color:0xaab2bf,roughness:.65});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 coords;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>', '#include <uv_vertex>\ncoords=uv;');
    shader.fragmentShader='varying vec2 coords;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `
      #include <color_fragment>
      vec2 cell=coords*vec2(48.,16.);
      vec2 distancePx=abs(fract(cell+.5)-.5)/max(fwidth(cell),vec2(.0001));
      float line=1.-smoothstep(.0,.85,min(distancePx.x,distancePx.y));
      float fade=smoothstep(0.,.055,min(coords.y,1.-coords.y));
      diffuseColor.rgb*=1.-.30*line*fade;`);
  };
  return material;
}

export function createSurface(scene,camera){
  const root=new T.Group();
  scene.add(root);
  const geometry=surfaceGeometry();
  const surface=new T.Mesh(geometry,surfaceMaterial());
  root.add(surface);
  const {position}=geometry.attributes;
  const base=position.array.slice();
  const reference=base.slice();
  const ball=new T.SphereGeometry(1,20,14);
  const colors=[0x3957d8,0x008d87].map(color=>new T.MeshBasicMaterial({color}));
  const white=new T.MeshBasicMaterial({color:0xffffff});
  const markers=new T.Group();
  root.add(markers);
  let weights;

  function setup({rest,tip},volume){
    const perSide=rest.length/2;
    const size=Math.cbrt(volume/400);
    const depth=rest[tip][2]-77*cos(.68);
    const width=.415+.08*(size-1);
    // Two smooth lobes on a common support. The original N3 depth sets the
    // profile, while the library's 38 samples drive the local motion.
    for(let j=0;j<=rows;j++){
      const y=bottom+j*rowHeight;
      const falloff=exp(-(((y-rest[tip][1])/(y<rest[tip][1]?49:75)/Math.sqrt(size))**2));
      for(let i=0;i<columns;i++){
        const a=2*PI*(i>columns/2?i-columns:i)/columns;
        const local=exp(-(((a-.68)/width)**2))+exp(-(((a+.68)/width)**2));
        const p=(j*columns+i)*3;
        const offset=depth*local*falloff*smooth(0,34,Math.min(y-bottom,top-y));
        reference[p]=base[p]+.21*offset*sin(a);
        reference[p+2]=base[p+2]+offset;
      }
    }
    position.array.set(reference);
    geometry.computeBoundingSphere();
    markers.clear();
    // Project from the thorax axis to the closest matching surface angle.
    const pins=rest.map(([x,y,z],k)=>{
      const j=Math.round((y-bottom)/rowHeight);
      const angle=Math.atan2(x,z);
      let best=Infinity,index;
      for(let i=0;i<columns;i++){
        const v=j*columns+i;
        const d=Math.abs(Math.atan2(position.getX(v),position.getZ(v))-angle);
        if(d<best){best=d;index=v}
      }
      const main=k%perSide===tip;
      const dot=new T.Mesh(ball,colors[Math.floor(k/perSide)]);
      dot.scale.setScalar(main?5:2.55);
      if(main){
        const core=new T.Mesh(ball,white);
        core.scale.setScalar(.57);
        core.position.z=.75;
        dot.add(core);
      }
      markers.add(dot);
      return index;
    });
    weights=[];
    for(let i=0;i<columns*(rows+1);i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      const fade=smooth(0,65,Math.min(top-y,y-bottom))*smooth(-14,55,z);
      if(!fade)continue;
      let total=0;
      const influence=[];
      pins.forEach((v,k)=>{
        const d=(x-position.getX(v))**2+(y-position.getY(v))**2+(z-position.getZ(v))**2;
        const w=exp(-d/(2*31**2));
        if(w>.0001){influence.push(k*3,w);total+=w}
      });
      if(!total)continue;
      for(let j=1;j<influence.length;j+=2)influence[j]*=fade/total;
      weights.push([i*3,influence]);
    }
    markers.children.forEach((dot,k)=>dot.userData.index=pins[k]);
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
