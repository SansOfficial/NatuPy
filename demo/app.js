import * as T from './three.module.min.js';
import {createRunner} from './body.js';

const $=id=>document.getElementById(id);
const canvas=$('view'), plot=$('plot'), ctx=plot.getContext('2d');
const scene=new T.Scene(), camera=new T.PerspectiveCamera(30,1,10,5000);
let body;
let renderer;
function error(message){
  $('error').textContent=message;
  $('error').hidden=false;
  $('status').textContent='暂不可用';
  $('status').classList.remove('ready');
}
try{
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
}catch(e){
  error('无法启动 WebGL 2，请在启用硬件加速的浏览器中打开。');
  throw e;
}
renderer.setPixelRatio(Math.min(2,devicePixelRatio));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
scene.add(new T.HemisphereLight(0xfff7f2,0xc2cfde,1.24));
function lamp(x,y,z,col,power){
  const l=new T.DirectionalLight(col,power);
  l.position.set(x,y,z).multiplyScalar(200);scene.add(l);return l;
}
const key=lamp(-4,6,5,0xfff4ea,2.18);
key.castShadow=true;
key.shadow.mapSize.set(1536,1536);
Object.assign(key.shadow.camera,{left:-680,right:680,top:740,bottom:-740,near:200,far:3400});
key.shadow.camera.updateProjectionMatrix();
key.shadow.normalBias=1.6;
key.shadow.bias=-.00025;
lamp(2,2,-3,0xd9f2ff,3.3);
lamp(3,0,3,0xd5e3ff,.76);

let yaw=.62, pitch=.07, zoom=1, playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let locked=false, action='run', motion='run',clip,frame=0,series,range,dirty=true,lastTime=0,request=0,timer;
function updateView(){
  const r=Math.max(2110,1230/camera.aspect)/zoom;
  camera.position.set(r*Math.sin(yaw)*Math.cos(pitch),r*Math.sin(pitch),r*Math.cos(yaw)*Math.cos(pitch));
  camera.lookAt(0,0,0);
  dirty=true;
}
function resize(){
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  plot.width=plot.clientWidth*devicePixelRatio;plot.height=plot.clientHeight*devicePixelRatio;
  ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
  updateView();
}
const observer=new ResizeObserver(resize);
observer.observe(canvas);observer.observe(plot);
function activate(group,key,value){
  for(const b of $(group).children){
    const on=b.dataset[key]===String(value);
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
  }
}
function lock(value){
  locked=value;
  $('lock').setAttribute('aria-pressed',value);
  $('shackle').setAttribute('d','M8 10V7a4 4 0 0 1 8 0'+(value?'V10':''));
  dirty=true;
}
$('lock').onclick=()=>lock(!locked);
function setView(a,reset=false){
  yaw=Number(a);pitch=.07;
  if(reset) zoom=1;
  activate('views','view',a);
  updateView();
}
for(const b of $('views').children) b.onclick=()=>setView(b.dataset.view);
$('recenter').onclick=()=>setView(.62,true);
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
canvas.onpointermove=e=>{
  if(!canvas.hasPointerCapture(e.pointerId))return;
  yaw-=e.movementX*.009;
  pitch=T.MathUtils.clamp(pitch+e.movementY*.006,-.72,.72);
  activate('views','view','');
  updateView();
};
canvas.onwheel=e=>{
  e.preventDefault();
  zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.0015),.7,2.15);
  updateView();
};
function fill(input){
  input.style.setProperty('--value',((input.value-input.min)/(input.max-input.min)*100)+'%');
}
function playback(on){
  playing=on;
  $('playIcon').setAttribute('d',on?'M6 4h4v16H6zm8 0h4v16h-4z':'M6 3l15 9-15 9z');
  $('play').setAttribute('aria-label',on?'暂停':'播放');
  dirty=true;
}
$('play').onclick=()=>playback(!playing);
document.onkeydown=e=>{
  if(e.code==='Space'&&!e.repeat&&!e.target.closest('button,select,input')){
    e.preventDefault();playback(!playing);
  }
};
$('time').oninput=()=>{frame=Number($('time').value);playback(false)};
for(const id of ['points','deform']) $(id).onchange=()=>{dirty=true};

function drawPlot(){
  const w=plot.clientWidth,h=plot.clientHeight;
  const X=i=>35+(w-42)*i/clip.frames.length, Y=y=>h/2-y/range*(h/2-13);
  ctx.clearRect(0,0,w,h);ctx.font='11px monospace';ctx.textAlign='right';
  for(const y of [range,0,-range]){
    ctx.fillStyle='#62718c';ctx.fillText(y,30,Y(y)+4);
    ctx.strokeStyle='#dfe6f0';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(35,Y(y));ctx.lineTo(w-7,Y(y));ctx.stroke();
  }
  const colors=['#3957d8','#008d87'];
  series.forEach((values,s)=>{
    ctx.beginPath();ctx.strokeStyle=colors[s];ctx.lineWidth=2;
    if(s)ctx.setLineDash([4,4]);
    values.forEach((v,i)=>ctx.lineTo(X(i),Y(v)));
    ctx.lineTo(X(values.length),Y(values[0]));ctx.stroke();ctx.setLineDash([]);
  });
  ctx.strokeStyle='#8794aa';ctx.lineWidth=1;ctx.beginPath();
  ctx.moveTo(X(frame),6);ctx.lineTo(X(frame),h-6);ctx.stroke();
  series.forEach((v,s)=>{
    ctx.fillStyle=colors[s];ctx.beginPath();
    ctx.arc(X(frame),Y(sample(v)),3.5,0,Math.PI*2);ctx.fill();
  });
}
function sample(values){
  const i=Math.floor(frame);
  return T.MathUtils.lerp(values[i],values[(i+1)%values.length],frame-i);
}
let seconds=0;
function tick(now){
  const elapsed=Math.min((now-lastTime)/1000,.1);
  lastTime=now;
  if(clip && (playing||dirty)){
    const frames=clip.frames;
    if(playing) seconds+=elapsed*Number($('speed').value);
    if(playing) frame=(frame+elapsed*clip.fps*Number($('speed').value))%frames.length;
    const i=Math.floor(frame), a=frames[i],b=frames[(i+1)%frames.length];
    const current=a.slice(0,4).map((v,k)=>T.MathUtils.lerp(v,b[k],frame-i));
    current.push(a[4].map((v,k)=>T.MathUtils.lerp(v,b[4][k],frame-i)));
    body.update(current,$('deform').checked,$('points').checked,locked,action,frame,seconds);
    renderer.render(scene,camera);
    $('time').value=frame;fill($('time'));
    $('clock').textContent=(frame/clip.fps).toFixed(2)+' s';
    drawPlot();
    dirty=false;
  }
  requestAnimationFrame(tick);
}

function load(delay=0){
  if(!body)return;
  $('softVal').value=Number($('softness').value).toFixed(2);
  $('dampVal').value=Number($('damping').value).toFixed(2);
  fill($('softness'));fill($('damping'));
  $('status').classList.remove('ready');$('status').textContent='正在计算';
  $('error').hidden=true;
  activate('motions','motion',motion);
  const ticket=++request;
  clearTimeout(timer);
  timer=setTimeout(async()=>{
    const volume=Number($('volume').value);
    const params=new URLSearchParams({motion,volume,support:$('support').value,
      softness:$('softness').value,damping:$('damping').value});
    try{
      const r=await fetch('/motion?'+params);
      if(!r.ok) throw new Error('motion '+r.status);
      const data=await r.json();
      if(ticket!==request)return;
      if(!clip) $('volume').replaceChildren(...data.volumes.map(v=>new Option(v+' mL',v,false,v===volume)));
      if(!clip||clip.frames.length!==data.frames.length)frame=0;
      clip=data;action=motion;
      body.setup(clip,volume);
      $('time').max=clip.frames.length-.01;
      series=[0,1].map(side=>clip.frames.map(f=>f[4][(clip.tip+19*side)*3+1]));
      range=Math.ceil(Math.max(...series.flat().map(Math.abs))*10)/10||1;
      $('span').value=(Math.max(...series[0])-Math.min(...series[0])).toFixed(1)+' mm';
      $('status').textContent='本地模拟 · '+clip.fps+' Hz';
      $('status').classList.add('ready');
      dirty=true;
    }catch(e){
      if(ticket===request)error('计算失败，请检查本地服务并重置参数。');
      console.error(e);
    }
  },delay);
}
for(const b of $('motions').children) b.onclick=()=>{motion=b.dataset.motion;load()};
for(const id of ['volume','support']) $(id).onchange=()=>load();
for(const id of ['softness','damping']) $(id).oninput=()=>load(150);
$('reset').onclick=()=>{
  motion='run';frame=0;
  $('volume').value=400;$('support').value='bra';
  $('softness').value=$('damping').value=$('speed').value=1;
  $('points').checked=$('deform').checked=true;
  lock(false);setView(.62,true);load();
};
resize();
playback(playing);
$('status').textContent='正在载入角色';
try{
  body=await createRunner(scene);
  load();
  requestAnimationFrame(tick);
}catch(e){
  error('角色加载失败，请重新启动演示后刷新页面。');
  console.error(e);
}
