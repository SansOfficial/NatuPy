import * as T from './three.module.min.js';

const {sin, cos, exp, abs, PI} = Math;
const smooth = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
const gauss = x => exp(-x*x);
const ceramic = new T.MeshStandardMaterial({color:0xe4ebf2, roughness:.46});
const navy = new T.MeshStandardMaterial({color:0x182944, roughness:.78});
const stripe = new T.MeshStandardMaterial({color:0x8ae7eb, roughness:.5});
const fabric = new T.MeshStandardMaterial({color:0x304c86, roughness:.68});
const marker = new T.MeshBasicMaterial({color:0x72ffed});
const center = new T.MeshBasicMaterial({color:0xffffff});
const sphere = new T.SphereGeometry(1,32,24);

function add(parent, geo, mat, x=0,y=0,z=0) {
  const mesh = new T.Mesh(geo,mat);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}
function oval(parent, mat, x,y,z, w,h,d) {
  const o = add(parent,sphere,mat,x,y,z);
  o.scale.set(w,h,d);
  return o;
}

// Each horizontal section is [height, half-width, depth radius, sagittal offset] in mm.
function surface(sections, shape, cols=64, rows=48) {
  const path = new T.CatmullRomCurve3(sections.map(([y,w,d])=>new T.Vector3(w,y,d)));
  const offset = new T.CatmullRomCurve3(sections.map(([y,,,z])=>new T.Vector3(z,y,0)));
  const pos=[], uv=[], idx=[];
  for(let j=0;j<=rows;j++){
    const v=j/rows, {x:w,y,z:d}=path.getPoint(v), dz=offset.getPoint(v).x;
    for(let i=0;i<=cols;i++){
      const u=i/cols, a=(2*u-1)*PI;
      const p=[w*sin(a), y, dz+d*cos(a)];
      pos.push(...(shape ? shape(p,a) : p));
      uv.push(u,v);
      if(i<cols && j<rows){
        const k=j*(cols+1)+i;
        idx.push(k,k+1,k+cols+1, k+1,k+cols+2,k+cols+1);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function suitTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=2048; canvas.height=1536;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#314f91'; ctx.fillRect(0,0,2048,1536);
  for(const side of [-1,1]){
    ctx.save();
    ctx.translate(1024,0);ctx.scale(side,1);
    ctx.beginPath();ctx.moveTo(335,-15);
    ctx.bezierCurveTo(545,195,493,565,372,800);
    ctx.bezierCurveTo(260,1020,344,1380,395,1540);
    ctx.lineTo(680,1540);ctx.lineTo(680,-15);ctx.closePath();
    ctx.fillStyle='#203662';ctx.fill();
    ctx.strokeStyle='#6894be';ctx.lineWidth=4;ctx.stroke();
    ctx.beginPath();ctx.moveTo(190,0);ctx.bezierCurveTo(190,270,378,260,448,495);
    ctx.strokeStyle='#14284c';ctx.lineWidth=9;ctx.stroke();
    ctx.strokeStyle='#73dbeb';ctx.lineWidth=4;ctx.stroke();
    ctx.beginPath();ctx.moveTo(420,807);ctx.quadraticCurveTo(322,1140,445,1540);
    ctx.strokeStyle='#4372b2';ctx.lineWidth=20;ctx.stroke();
    ctx.restore();
  }
  for(let j=0;j<1536;j+=6){
    ctx.fillStyle='rgba(180,210,255,.11)';
    for(let i=j%12?0:3;i<2048;i+=6) ctx.fillRect(i,j,2,3);
  }
  ctx.strokeStyle='#b9f5ff';ctx.lineWidth=8;ctx.lineCap='round';
  for(let i=0;i<3;i++){
    ctx.beginPath();ctx.moveTo(978+i*29,395);ctx.lineTo(997+i*29,365);ctx.stroke();
  }
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  return tex;
}

function headAndNeck(root){
  add(root,surface([[120,67,66,-10],[170,52,53,-13],[225,45,47,-20],[275,53,62,-17],[290,38,57,-14]]),ceramic);
  add(root,surface([[151,69,67,-12],[168,58,61,-12],[183,56,58,-15],[185,54,55,-15]]),navy);
  add(root,surface([[176,57.5,59,-14],[180,57,59,-14]]),stripe);
  const head = new T.Group();
  root.add(head); head.position.set(0,220,-9);
  add(head,surface([[4,2,4,57],[10,25,30,43],[22,42,52,27],[48,60,75,9],
    [81,72,91,-1],[112,75,99,-6],[151,77,96,-8],[185,67,79,-12],
    [210,44,54,-12],[220,21,28,-10],[223,0,0,-10]],([x,y,z],a)=>{
      if(cos(a)>0){
        // The blank training mannequin has a softly modelled brow, nose and jaw.
        z+=gauss(x/12)*(12*gauss((y-79)/14)+7*gauss((y-96)/29));
        z+=gauss((abs(x)-30)/21)*(4*gauss((y-120)/9)-5*gauss((y-101)/16));
        z+=gauss(x/27)*3*gauss((y-49)/7);
      }
      return [x,y,z];
    },96,88),ceramic);
  for(const side of [-1,1]) oval(head,ceramic,side*73,88,-2,10,23,13).rotation.x=.18;
  return head;
}

function arm(root,side){
  const upper = new T.Group(), lower=new T.Group();
  root.add(upper);upper.position.set(side*172,83,-15);
  upper.rotation.order='ZXY';upper.rotation.z=side*.105;
  add(upper,surface([[-293,19,20,0],[-277,32,34,0],[-228,36,37,4],[-164,44,46,7],
    [-107,44,47,4],[-60,48,49,2],[0,53,54,0],[36,31,32,-2],[46,0,0,-2]]),ceramic);
  add(upper,surface([[-136,47,50,6],[-106,49,51,4],[-48,56,57,2],
    [-3,57,60,0],[32,43,48,-1],[48,22,28,-3],[51,0,0,-3]]),fabric);
  add(upper,surface([[-140,48,51,6],[-125,49,52,5]]),navy);
  add(upper,surface([[-127,49.5,52.5,5],[-123,49.5,52.5,5]]),stripe);
  upper.add(lower);lower.position.set(0,-275,0);
  oval(lower,ceramic,0,0,0,33,33,33);
  add(lower,surface([[-238,23,20,0],[-204,24,21,0],[-137,29,26,0],
    [-68,38,34,0],[-32,37,34,0],[0,31,29,0],[14,22,18,0]]),ceramic);
  add(lower,surface([[-238,25,23,0],[-207,27,24,0]]),navy);
  oval(lower,ceramic,0,-258,2,25,46,33);
  for(let i=0;i<4;i++) oval(lower,ceramic,-side*7,-295,24-i*15,17,23-i,10);
  oval(lower,ceramic,-side*19,-273,22,15,27,14).rotation.x=-.6;
  return {upper,lower,side};
}

const torso = [[-362,0,0,0],[-360,148,98,-7],[-335,176,118,-9],[-275,174,115,-8],
  [-222,145,103,-5],[-165,119,91,-4],[-120,120,88,-4],[-67,135,92,-5],
  [-10,148,96,-5],[48,151,99,-7],[89,164,94,-8],[112,181,79,-11],
  [126,171,72,-14],[141,120,65,-15],[157,72,62,-14],[162,48,45,-11]];
const cloth = new T.MeshStandardMaterial({map:suitTexture(),roughness:.69});
const cols=128, rows=108;

export function mannequin(scene){
  const root=new T.Group();
  scene.add(root);
  const head=headAndNeck(root), arms=[arm(root,1),arm(root,-1)];
  add(root,surface([[-370,0,0,-7],[-365,151,102,-8],[-339,180,120,-9],
    [-275,177,117,-8],[-236,156,109,-6]]),navy);
  add(root,surface([[-247,165,113,-6],[-242,162,112,-6]]),fabric);
  const legs=[-1,1].map(side=>{
    const thigh=add(root,surface([[-700,59,66,-20],[-560,71,80,-9],[-450,82,99,-5],
      [-372,90,111,-3],[-320,91,110,0],[-292,80,99,0],[-245,35,57,0]]
      .map(([y,w,d,z])=>[y+332,w,d,z])),navy,side*86,-332,-7);
    return {thigh,side};
  });
  const dots = new T.Group();
  root.add(dots);
  const markers=Array.from({length:38},(_,i)=>oval(dots,marker,0,0,0,2.45,2.45,2.45));
  let mesh, rest, weights, indices;
  function setup({rest:landmarks,tip},volume){
    if(mesh){root.remove(mesh);mesh.geometry.dispose()}
    const size=Math.cbrt(volume/400);
    // A continuous athletic top. Volume changes the outline, support changes dynamics only.
    const geo=surface(torso,([x,y,z],a)=>{
      const front=smooth(0,.7,cos(a));
      const mound=gauss((abs(x)-75)/(61+9*size))*gauss((y-4)/(56+10*size));
      z+=front*(53*size*mound + 9*gauss(y/77));
      x+=Math.sign(x)*9*size*gauss((abs(x)-130)/30)*gauss(y/60)*smooth(-.2,.5,cos(a));
      return [x,y,z];
    },cols,rows);
    mesh=add(root,geo,cloth);
    rest=geo.attributes.position.array.slice();
    // Bind each landmark to the garment by height and azimuth, not by depth:
    // the outer fabric sits in front of the model's anatomical reference surface.
    indices=landmarks.map(([x,y,z],k)=>{
      const col=Math.round(cols*(.5+Math.atan2(x,z)/(2*PI)));
      let best=col;
      for(let j=0;j<=rows;j++){
        const i=j*(cols+1)+col;
        if(abs(rest[i*3+1]-y)<abs(rest[best*3+1]-y)) best=i;
      }
      markers[k].material=k%19===tip?center:marker;
      markers[k].scale.setScalar(k%19===tip?4:2.45);
      return best*3;
    });
    // Smooth normalized weights on the garment, fading at the ribs and shoulders.
    weights=[];
    for(let i=0;i<rest.length;i+=3){
      const x=rest[i],y=rest[i+1],z=rest[i+2];
      if(y < -150 || y>144 || z< -10) continue;
      let sum=0, nearest=Infinity;
      const influence=[];
      indices.forEach((p,k)=>{
        const d=(x-rest[p])**2+(y-rest[p+1])**2+(z-rest[p+2])**2;
        nearest=Math.min(nearest,d);
        const w=exp(-d/(2*28**2));
        if(w>0.0001){influence.push(k*3,w);sum+=w}
      });
      if(sum===0) continue;
      const fade=(1-smooth(22,107,Math.sqrt(nearest)))*smooth(-10,38,z)*(1-smooth(92,144,y));
      for(let j=1;j<influence.length;j+=2) influence[j]*=fade/sum;
      weights.push([i,influence]);
    }
  }
  function update(frame,deform,points,locked,action){
    const [x,y,angle,swing,delta]=frame;
    root.position.set(locked?0:x,locked?0:y,0);root.rotation.y=locked?0:angle;
    head.rotation.y=locked?0:-angle*.83;
    const stride=locked?0:swing;
    const running=action==='run'||action==='stop';
    for(const {thigh,side} of legs){
      thigh.rotation.x=side*stride*.48;
      thigh.rotation.z=side*.05;
    }
    for(const {upper,lower,side} of arms){
      upper.rotation.x=(running && !locked ? .24:.07)-side*stride*.54;
      lower.rotation.x=(running && !locked ? -1.38:-.32)-side*stride*.13;
      lower.rotation.order='YXZ';
      lower.rotation.y=-side*(running && !locked ? .25:.11);
    }
    const geo=mesh.geometry, {position,normal}=geo.attributes, pos=position.array;
    pos.set(rest);
    if(deform) for(const [i,ws] of weights){
      let dx=0,dy=0,dz=0;
      for(let j=0;j<ws.length;j+=2){
        const k=ws[j], w=ws[j+1];
        dx+=delta[k]*w;dy+=delta[k+1]*w;dz+=delta[k+2]*w;
      }
      pos[i]+=dx;pos[i+1]+=dy;pos[i+2]+=dz;
    }
    position.needsUpdate=true;geo.computeVertexNormals();
    dots.visible=points;
    if(points) indices.forEach((p,k)=>{
      markers[k].position.fromArray(pos,p).addScaledVector(new T.Vector3().fromArray(normal.array,p),1.8);
    });
  }
  return {setup,update};
}
