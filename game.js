import * as THREE from "three";

"use strict";

const $ = (s) => document.querySelector(s);
const canvas = $("#world");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x899083);
scene.fog = new THREE.FogExp2(0x899083, 0.0085);
const camera = new THREE.PerspectiveCamera(57, innerWidth / innerHeight, 0.1, 280);
camera.position.set(0, 9, 18);
camera.lookAt(0, 1, -6);
const clock = new THREE.Clock();

const hemi = new THREE.HemisphereLight(0xc8d7dc, 0x47513c, 1.8);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffddb0, 3.2);
sun.position.set(-42, 70, 32);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -80; sun.shadow.camera.right = 80;
sun.shadow.camera.top = 80; sun.shadow.camera.bottom = -80;
sun.shadow.bias = -0.00025;
scene.add(sun);
const fillLight = new THREE.DirectionalLight(0x93abc0, 0.85);
fillLight.position.set(45, 28, -45);
scene.add(fillLight);

const mat = (color, roughness=0.82, extra={}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const M = {
  grass:mat(0x62795b), moss:mat(0x485d48), darkGrass:mat(0x374940), path:mat(0x918266),
  rock:mat(0x696b5b), stone:mat(0x8d8a76), paleStone:mat(0xb1a78b),
  timber:mat(0x453b31), darkTimber:mat(0x302d28), plaster:mat(0xb5a889),
  roof:mat(0x405e60), roofDark:mat(0x31494d), roofRed:mat(0x684b3e),
  gold:mat(0xd5b466,0.42,{metalness:0.38}), water:mat(0x477f83,0.25,{metalness:0.22,transparent:true,opacity:0.9}),
  glow:mat(0x72d9c8,0.28,{emissive:0x258f86,emissiveIntensity:2.4}),
  fire:mat(0xffb65d,0.25,{emissive:0xdb6f25,emissiveIntensity:2.3}),
  white:mat(0xe4ddca), leather:mat(0x574438), iron:mat(0x748083,0.32,{metalness:0.55})
};
const world={size:210};
const v3=(x,y,z)=>new THREE.Vector3(x,y,z);
const groundHeight=(x,z)=>-1.3+1.6*Math.sin(x*.042)*Math.cos(z*.035)+1.15*Math.sin(z*.09+x*.024)+10*Math.exp(-((x-2)**2/850+(z+48)**2/800))+4*Math.exp(-((x+44)**2/280+(z+16)**2/350));
const colliders=[];
const enemies=[],shrines=[],herbs=[],npcs=[],loot=[],fireflies=[];
const keys=new Set();
const game={
  started:false,paused:false,yaw:0,pitch:.23,camDistance:9,
  hp:100,maxHp:100,level:1,xp:0,nextXp:100,coins:12,potions:1,
  quest:"intro",cleansed:0,inventory:{"Heiltrank":1,"Kräuterbündel":0,"Silberblatt":0,"Geisteressenz":0},
  flags:{},gathered:{},upgrades:0,attackCooldown:0,attackAnim:0,hitFlash:0,lastSave:0
};
const hero=new THREE.Group();
hero.position.set(0,groundHeight(0,6),6);
scene.add(hero);
let modelRoot=new THREE.Group(),swordPivot=new THREE.Group(),swordMesh;
let playerVelocity=0,moveHeading=0,damageFlash=0,toastTimer=0,drag=null,near=null;
let lastFrame=performance.now();

function box(parent,x,y,z,sx,sy,sz,material,opts={}) {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),material);
  mesh.position.set(x,y,z); mesh.castShadow=opts.cast!==false; mesh.receiveShadow=opts.receive!==false;
  parent.add(mesh); return mesh;
}
function ball(parent,x,y,z,sx,sy,sz,material,detail=1) {
  const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(1,detail),material);
  mesh.scale.set(sx,sy,sz);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function cone(parent,x,y,z,r,h,material,radial=5) {
  const mesh=new THREE.Mesh(new THREE.ConeGeometry(r,h,radial),material);
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function cylinder(parent,x,y,z,r1,r2,h,material,n=7) {
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,n),material);
  mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function makeLabel(text,color="#f1e7ce",size=48){
  const c=document.createElement("canvas"),x=c.getContext("2d");c.width=512;c.height=100;
  x.font="bold "+size+"px Georgia";x.textAlign="center";x.textBaseline="middle";
  x.lineWidth=9;x.strokeStyle="#121a16dd";x.strokeText(text,256,50);x.fillStyle=color;x.fillText(text,256,50);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  s.scale.set(5.2,1.02,1);return s;
}
function addLabel(parent,text,y,color){const s=makeLabel(text,color);s.position.y=y;parent.add(s);return s}

function makeTerrain(){
  const seg=150,n=world.size,geo=new THREE.PlaneGeometry(n,n,seg,seg);
  geo.rotateX(-Math.PI/2);
  const p=geo.attributes.position,cols=[];
  const c1=new THREE.Color(0x637b5d),c2=new THREE.Color(0x455b4d),c3=new THREE.Color(0x7d805d);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=groundHeight(x,z);p.setY(i,h);
    let c=c1.clone().lerp(c2,Math.min(.62,(Math.sin(x*.12+z*.04)*.5+.5)*.24));
    if(Math.sin(x*.27)*Math.cos(z*.21)>.82)c.lerp(c3,.38);
    cols.push(c.r,c.g,c.b);
  }
  geo.setAttribute("color",new THREE.Float32BufferAttribute(cols,3));geo.computeVertexNormals();
  const ground=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  ground.receiveShadow=true;scene.add(ground);
  // The ridgeline gives the village its own enclosed valley.
  for(let i=0;i<18;i++){
    const a=i/18*Math.PI*2,r=91+(i%3)*3,x=Math.cos(a)*r,z=Math.sin(a)*r;
    const h=21+(i%4)*4;
    const mountain=cone(scene,x,groundHeight(x,z)+h*.44,z,16+(i%3)*3,h,mat(i%2?0x536052:0x666b58),5);
    mountain.rotation.z=.06*Math.sin(i);mountain.receiveShadow=true;
    cone(scene,x,groundHeight(x,z)+h*.91,z,7,h*.38,mat(0x79806a),5);
  }
  makeRibbon([[-12,14],[-10,9],[-6,5],[0,2],[5,-5],[2,-16],[0,-27]],4.6,M.path);
  makeRibbon([[0,2],[-16,4],[-28,8],[-39,4],[-47,-5]],3.5,M.path);
  makeRibbon([[0,2],[14,1],[25,7],[37,14],[43,24]],3.3,M.path);
  makeRibbon([[0,2],[1,-15],[0,-31],[2,-45]],4.3,M.path);
  makeRibbon([[-2,11],[-8,18],[-13,26],[-15,33]],2.5,M.path);
  // Small side tracks stitch the landmarks into one walkable landscape.
  makeRibbon([[-28,8],[-36,1],[-45,-7]],2.6,M.path);
}
function makeRibbon(points,width,material){
  const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>v3(x,groundHeight(x,z)+.12,z)));
  const samples=90,verts=[],idx=[];
  for(let i=0;i<=samples;i++){
    const t=i/samples,p=curve.getPoint(t),tan=curve.getTangent(t).normalize(),side=v3(-tan.z,0,tan.x).multiplyScalar(width/2);
    verts.push(p.x+side.x,p.y,p.z+side.z,p.x-side.x,p.y,p.z-side.z);
    if(i<samples){let a=i*2,b=a+1,c=a+2,d=a+3;idx.push(a,b,c,b,d,c)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));geo.setIndex(idx);geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:material.color,side:THREE.DoubleSide,roughness:.98}));
  mesh.receiveShadow=true;scene.add(mesh);
}

function makeHouse(x,z,opts={}){
  const g=new THREE.Group();g.position.set(x,groundHeight(x,z),z);scene.add(g);
  const w=opts.w||8,d=opts.d||6,h=opts.h||3.7;
  box(g,0,h/2,0,w,h,d,opts.wall||M.plaster);
  // Dark exposed timber, a steep tiled roof and two lifted eaves.
  box(g,0,h*.36,d/2+.035,w*.9,.2,.16,M.timber);
  box(g,-w/2+.14,h*.36,0,.2,.2,d,M.timber);box(g,w/2-.14,h*.36,0,.2,.2,d,M.timber);
  box(g,0,h*.74,-d/2-.05,w*.11,h*.52,.14,M.darkTimber);
  box(g,0,1.15,d/2+.11,1.25,2.25,.25,M.darkTimber);
  box(g,0,1.23,d/2+.26,.74,1.75,.05,mat(0x554435));
  for(let side of [-1,1]){
    const roof=new THREE.Mesh(new THREE.BoxGeometry(w*.68,.32,d*1.35),opts.roof||M.roof);
    roof.position.set(side*w*.18,h+.65,0);roof.rotation.z=side*.53;roof.castShadow=true;roof.receiveShadow=true;g.add(roof);
    const eave=box(g,side*w*.36,h+.13,0,1.45,.24,d*1.42,opts.roof||M.roof);eave.rotation.z=side*.08;
    cone(g,side*w*.39,h+.18,d*.58,.55,.56,opts.roof||M.roof,4);
    cone(g,side*w*.39,h+.18,-d*.58,.55,.56,opts.roof||M.roof,4);
  }
  for(let s of [-1,1]){
    let win=box(g,s*w*.28,2.1,d/2+.12,.8,1,.12,M.roofDark);
    box(g,s*w*.28,2.1,d/2+.2,.08,1.04,.05,M.gold);
    box(g,s*w*.28,2.1,d/2+.2,.8,.08,.05,M.gold);
  }
  g.userData.radius=Math.max(w,d)*.58;colliders.push({x,z,r:g.userData.radius});
  return g;
}
function makePagoda(x,z,scale=1){
  const g=new THREE.Group();g.position.set(x,groundHeight(x,z),z);g.scale.setScalar(scale);scene.add(g);
  cylinder(g,0,3.8,0,3.1,3.4,7.6,M.plaster,4);
  for(let k=0;k<3;k++){
    let y=2.2+k*2.35,w=8.6-k*1.2,d=7.6-k;
    box(g,0,y,0,w,.65,d,k===2?M.roofRed:M.roof);
    const r1=new THREE.Mesh(new THREE.BoxGeometry(w*1.16,.28,d*1.16),M.roofDark);
    r1.position.set(0,y+.42,0);r1.rotation.z=.12;g.add(r1);
    cylinder(g,0,y+.85,0,.15,.22,.85,M.gold,5);
  }
  cone(g,0,10.5,0,.38,1.5,M.gold,6);
  for(let a=0;a<4;a++){let angle=a*Math.PI/2;let x=Math.sin(angle)*2.1,z=Math.cos(angle)*2.1;box(g,x,2.1,z,.35,4.1,.35,M.timber)}
  return g;
}
function makeLantern(x,z){
  const y=groundHeight(x,z),g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  cylinder(g,0,1.05,0,.09,.13,2.1,M.darkTimber,6);
  box(g,0,2.05,0,.8,.78,.8,M.gold);
  box(g,0,2.05,0,.54,.56,.54,M.fire);
  const roof=new THREE.Mesh(new THREE.ConeGeometry(.68,.4,4),M.darkTimber);roof.position.y=2.67;roof.rotation.y=Math.PI/4;g.add(roof);
  const glow=new THREE.PointLight(0xffac5b,2.1,11,2);glow.position.y=2.1;g.add(glow);
}
function makeVillage(){
  makePagoda(5,-16,.78);
  makeHouse(-15,2,{w:9,d:7,wall:mat(0x9d8c6b),roof:M.roofRed}); // the tavern
  makeHouse(16,3,{w:7,d:6,wall:mat(0xb09d78),roof:M.roof}); // tea house
  makeHouse(-3,19,{w:7,d:6,wall:mat(0x9f936e),roof:M.roofDark}); // the player's house
  makeHouse(11,21,{w:6,d:5,wall:mat(0xb9a784),roof:M.roof}); // Jacob's studio
  // A stone arch marks the old road up to the castle.
  const gate=new THREE.Group();gate.position.set(0,groundHeight(0,-31),-31);scene.add(gate);
  box(gate,-3.3,2.6,0,1.15,5.2,1.2,M.stone);box(gate,3.3,2.6,0,1.15,5.2,1.2,M.stone);
  box(gate,0,5.35,0,7.7,1.2,1.35,M.paleStone);
  const crest=makeWingCrest();crest.position.set(0,5.45,.76);gate.add(crest);
  colliders.push({x:-3.3,z:-31,r:1.55},{x:3.3,z:-31,r:1.55});
  for(const [x,z] of [[-21,-7],[20,-8],[-23,13],[25,10],[4,24],[-4,-13]])makeLantern(x,z);
  for(let i=0;i<11;i++){let a=i/11*Math.PI*2,x=Math.cos(a)*12,z=5+Math.sin(a)*9;let stone=cylinder(scene,x,groundHeight(x,z)+.22,z,.23,.32,.5,M.stone,5);stone.rotation.z=.05*Math.sin(i)}
  const kettle=new THREE.Group();kettle.position.set(-5,groundHeight(-5,23),23);scene.add(kettle);
  cylinder(kettle,0,.53,0,.48,.42,.8,mat(0x835c3d,.33,{metalness:.5}),8);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(.44,.07,6,16),M.gold);rim.rotation.x=Math.PI/2;rim.position.y=.9;kettle.add(rim);
  const brew=new THREE.Mesh(new THREE.CircleGeometry(.37,20),new THREE.MeshStandardMaterial({color:0x79b07b,emissive:0x27442c,emissiveIntensity:.8,roughness:.3}));brew.rotation.x=-Math.PI/2;brew.position.y=.89;kettle.add(brew);
  for(let i=0;i<3;i++)cylinder(kettle,Math.cos(i*2.1)*.34,.14,Math.sin(i*2.1)*.34,.06,.09,.3,M.darkTimber,5);
}
function makeWingCrest(){
  const g=new THREE.Group(),gold=M.gold;
  // Crown between swept, feather-shaped wings, built from original geometry.
  const c=cone(g,0,.6,0,.28,.8,gold,5);c.rotation.x=Math.PI;
  box(g,0,.22,0,.95,.16,.3,gold);
  for(let s of [-1,1]){
    let wing=ball(g,s*.72,.48,0,.65,.16,.11,gold,0);wing.rotation.z=s*.25;
    for(let i=0;i<3;i++){let f=box(g,s*(.6+i*.34),.18+i*.18,0,.5,.09,.13,gold);f.rotation.z=s*(.25+i*.12)}
  }
  return g;
}
function makeTrees(){
  let seed=29823;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  for(let i=0;i<150;i++){
    let a=rand()*Math.PI*2,r=25+rand()*65,x=Math.cos(a)*r,z=Math.sin(a)*r;
    const nearVillage=Math.hypot(x,z)<25,nearLake=(x-42)**2+(z-16)**2<440,nearSites=shrines.some(s=>Math.hypot(x-s.position.x,z-s.position.z)<11);
    if(nearVillage||nearLake||nearSites||Math.hypot(x,z+50)<17)continue;
    makeFir(x,z,rand());
  }
  // A few pink-leafed cedars make the forest edge readable from the village.
  for(const [x,z] of [[-35,-5],[-48,8],[33,-15],[53,3],[30,42]])makeBlossom(x,z);
}
function makeFir(x,z,v=0){
  const y=groundHeight(x,z),g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  cylinder(g,0,.8,0,.28,.46,1.6,mat(0x594637),5);
  let col=[0x304b3d,0x3e5945,0x455847,0x536047][Math.floor(v*4)];
  for(let k=0;k<4;k++){const h=2.8-k*.33,r=2.15-k*.4,c=cone(g,0,1.55+k*1.13,0,r,h,mat(k===3?0x64704f:col),6);c.rotation.y=v*3}
  g.scale.setScalar(.78+v*.48);
  if(Math.hypot(x,z)<64)colliders.push({x,z,r:.72});
}
function makeBlossom(x,z){
  const y=groundHeight(x,z),g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  cylinder(g,0,2,0,.35,.55,4,mat(0x5d4938),6);
  let trunk=ball(g,0,4.4,0,1.7,1.1,1.6,mat(0x455b48),1);
  for(let i=0;i<9;i++){let a=i/9*Math.PI*2,r=1.2+(i%3)*.33;ball(g,Math.cos(a)*r,4.3+(i%4)*.42,Math.sin(a)*r,.72,.54,.7,mat(i%2?0xc68a92:0xd19a9e),1)}
  colliders.push({x,z,r:1});
}

function makeWater(){
  const x=42,z=16,y=groundHeight(x,z)+.06;
  const w=new THREE.Mesh(new THREE.CircleGeometry(12.5,48),M.water);w.rotation.x=-Math.PI/2;w.scale.set(1.3,.77,1);w.position.set(x,y,z);scene.add(w);
  const shore=new THREE.Mesh(new THREE.RingGeometry(12.3,13.1,48),mat(0x6a8a76));shore.rotation.x=-Math.PI/2;shore.scale.set(1.3,.77,1);shore.position.set(x,y+.01,z);scene.add(shore);
  for(let i=0;i<9;i++){let a=i/9*Math.PI*2,rx=18*Math.cos(a),rz=11*Math.sin(a),px=x+rx,pz=z+rz;makeFir(px,pz,.25+(i%3)*.18)}
  for(let i=0;i<8;i++){let a=i*2.4,px=x+Math.sin(a)*7,pz=z+Math.cos(a)*3;let reed=cone(scene,px,groundHeight(px,pz)+.75,pz,.1,1.5,mat(0x8b9b66),4);reed.rotation.z=.15}
}

function makeCastle(){
  const x=2,z=-51,y=groundHeight(x,z);
  // A stone base, long keep and slender corner towers are visible above the tree line.
  const hill=new THREE.Mesh(new THREE.CylinderGeometry(21,27,6,9),mat(0x8a8268));hill.position.set(x,y+3,z);hill.receiveShadow=true;scene.add(hill);
  const g=new THREE.Group();g.position.set(x,y+6,z);scene.add(g);
  box(g,0,7,0,18,14,14,M.stone);box(g,0,14.4,0,19,1,15,M.paleStone);
  for(let sx of [-8,8])for(let sz of [-6,6]){
    cylinder(g,sx,10,sz,1.8,2.1,19,M.paleStone,8);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(2.5,4,6),M.roofRed);roof.position.set(sx,21,sz);roof.rotation.y=.3;roof.castShadow=true;g.add(roof);
    for(let k=-1;k<=1;k++){box(g,sx+k*.6,20.5,sz, .24,.7,.24,M.stone)}
  }
  box(g,0,22,0,4,.8,4,M.gold);
  for(let s of [-1,1]){box(g,s*4,9,7.2,1.1,4,.2,M.darkTimber);box(g,s*4,9,7.36,.2,4,.1,M.gold)}
  for(let row=0;row<2;row++)for(let col=-2;col<=2;col++)box(g,col*2.8,5+row*4,7.11,.7,1.25,.16,mat(0x443b32));
  const banner=new THREE.Group();banner.position.set(0,19,7.8);g.add(banner);box(banner,0,1,0,.1,4.5,.1,M.gold);let cloth=box(banner,.7,.2,0,1.35,2.7,.12,mat(0x7e3435));cloth.rotation.z=-.08;
  const mark=makeWingCrest();mark.scale.set(.85,.85,.85);mark.position.set(.65,.2,.13);banner.add(mark);
  addLabel(g,"BURG WITTLAGE",25,"#efe2c4");
}

function addShrine(id,x,z){
  const y=groundHeight(x,z),g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.7,.12,6,24),new THREE.MeshStandardMaterial({color:0x61d0c0,emissive:0x1b716c,emissiveIntensity:1.6,transparent:true,opacity:.85}));
  ring.rotation.x=Math.PI/2;ring.position.y=.2;g.add(ring);
  const base=new THREE.Mesh(new THREE.DodecahedronGeometry(1.4,0),mat(0x4c5550));base.scale.set(1,1.5,.85);base.position.y=1.2;base.castShadow=true;g.add(base);
  const stone=cone(g,0,3.6,0,1.18,3.6,mat(0x384843),5);stone.rotation.z=.12;
  const rune=makeRuneMesh();rune.position.set(0,3.3,.92);g.add(rune);
  const crystal=ball(g,.1,3.9,.45,.28,.6,.25,M.glow,1);
  const beam=new THREE.Mesh(new THREE.CylinderGeometry(.13,.5,10,8,1,true),new THREE.MeshBasicMaterial({color:0x6cdbcc,transparent:true,opacity:.09,depthWrite:false}));
  beam.position.y=7;g.add(beam);
  const light=new THREE.PointLight(0x62dbca,1.5,14,2);light.position.y=3;g.add(light);
  const label=addLabel(g,"NEBELMAL "+id,6,"#d4eee1");
  g.userData={id,ring,rune,crystal,beam,light,label,cleansed:false};
  shrines.push(g);
}
function makeRuneMesh(){
  const shape=new THREE.Shape();shape.moveTo(0,1);shape.lineTo(.22,.2);shape.lineTo(.7,.05);shape.lineTo(.18,-.15);shape.lineTo(0,-.8);shape.lineTo(-.18,-.15);shape.lineTo(-.7,.05);shape.lineTo(-.22,.2);shape.closePath();
  const geo=new THREE.ShapeGeometry(shape);const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xa3ead8,transparent:true,opacity:.87,side:THREE.DoubleSide}));
  return m;
}
function addEnemy(id,x,z,kind="shade"){
  const g=new THREE.Group();g.position.set(x,groundHeight(x,z),z);scene.add(g);
  const dark=mat(kind==="wolf"?0x45473c:0x303b3a),cloth=mat(kind==="wolf"?0x59644b:0x57403e),red=mat(0x9d3e37),bone=mat(0xb7aa86);
  if(kind==="wolf"){
    const body=ball(g,0,1.1,0,1.25,.72,.68,dark,1);body.rotation.z=.12;
    ball(g,.72,1.55,-.25,.53,.42,.45,dark,1);
    for(let s of [-1,1]){ball(g,1.03,1.62,.02,.08,.06,.05,M.fire,0);let leg=cylinder(g,s*.7,.42,0,.15,.21,.9,dark,5);leg.rotation.z=s*.12}
    for(let i=0;i<5;i++)cone(g,-.7+i*.42,1.9,.08,.24,.64,cloth,4);
  }else{
    cylinder(g,0,1.4,0,.56,.8,1.7,cloth,6);
    ball(g,0,2.55,0,.57,.6,.5,dark,0);
    // a cracked, faceless mask and ember eyes
    ball(g,0,2.56,.44,.42,.39,.1,bone,0);
    for(let s of [-1,1])ball(g,s*.17,2.62,.545,.055,.07,.035,M.fire,0);
    cone(g,-.32,3.13,0,.22,.7,dark,4);cone(g,.32,3.13,0,.22,.7,dark,4);
    for(let s of [-1,1]){let arm=cylinder(g,s*.7,1.72,.05,.13,.2,1.05,dark,5);arm.rotation.z=s*.28}
    box(g,0,2.05,.51,.7,.18,.1,red);
    const blade=new THREE.Mesh(new THREE.BoxGeometry(.13,1.55,.09),M.iron);blade.position.set(.85,1.3,.24);blade.rotation.z=-.18;g.add(blade);
  }
  const aura=new THREE.PointLight(kind==="wolf"?0xca5740:0xe75d40,.15,4,2);aura.position.y=1.8;g.add(aura);
  addLabel(g,kind==="wolf"?"SCHATTENWOLF":"NEBELKNECHT",4.25,"#efd6bf");
  const bar=new THREE.Group();bar.position.set(0,3.82,.05);g.add(bar);
  const barBack=new THREE.Mesh(new THREE.PlaneGeometry(1.8,.12),new THREE.MeshBasicMaterial({color:0x20201c,transparent:true,opacity:.88}));bar.add(barBack);
  const hpFill=new THREE.Mesh(new THREE.PlaneGeometry(1.68,.065),new THREE.MeshBasicMaterial({color:0xd85446}));hpFill.position.z=.015;bar.add(hpFill);bar.visible=false;
  const e={id,x,z,kind,mesh:g,hp:kind==="wolf"?58:46,maxHp:kind==="wolf"?58:46,alive:true,homeX:x,homeZ:z,attack:0,aggro:false,hit:0,group:id.split("-")[0],bar,hpFill};
  enemies.push(e);return e;
}

function makeHero(){
  modelRoot=new THREE.Group();hero.add(modelRoot);
  const coat=mat(0x344c50),edge=mat(0xc4a76a,.4,{metalness:.28}),skin=mat(0xc9a986),dark=mat(0x2d312f),cape=mat(0x7c3838),leather=mat(0x574336);
  cylinder(modelRoot,0,1.25,0,.43,.58,1.15,coat,7);
  cylinder(modelRoot,0,1.88,0,.34,.43,.48,M.iron,7);
  ball(modelRoot,0,2.45,0,.34,.39,.32,skin,1);
  // Layered hair, brow ridge, and a travel hood give the hero a distinct silhouette.
  ball(modelRoot,0,2.67,-.08,.38,.29,.36,dark,1);
  const hood=cone(modelRoot,0,2.84,-.03,.42,.53,coat,6);hood.rotation.z=.08;
  for(let s of [-1,1]){
    ball(modelRoot,s*.47,1.91,0,.22,.26,.25,edge,0);
    const leg=cylinder(modelRoot,s*.22,.48,0,.14,.2,.78,leather,6);leg.position.y=.49;
    const boot=box(modelRoot,s*.22,.15,.12,.37,.25,.58,dark);
    let arm=cylinder(modelRoot,s*.52,1.36,.03,.13,.19,.72,coat,6);arm.rotation.z=s*.2;
  }
  const capeMesh=new THREE.Mesh(new THREE.ConeGeometry(.57,1.4,5,1,true),new THREE.MeshStandardMaterial({color:cape.color,side:THREE.DoubleSide,roughness:.93}));
  capeMesh.position.set(0,1.32,-.4);capeMesh.rotation.x=-Math.PI/2;capeMesh.scale.set(1,.72,1);modelRoot.add(capeMesh);
  // Winged-House emblem embossed on the chest.
  const mark=makeWingCrest();mark.scale.set(.5,.5,.5);mark.position.set(0,1.88,.38);mark.rotation.x=-.14;modelRoot.add(mark);
  swordPivot=new THREE.Group();swordPivot.position.set(.63,1.45,.1);modelRoot.add(swordPivot);
  cylinder(swordPivot,0,-.05,0,.095,.095,.35,leather,6);
  const guard=box(swordPivot,0,.16,0,.42,.075,.12,edge);
  swordMesh=new THREE.Mesh(new THREE.BoxGeometry(.16,1.12,.07),M.iron);swordMesh.position.set(0,.76,0);swordMesh.castShadow=true;swordPivot.add(swordMesh);
  const tip=cone(swordPivot,0,1.37,0,.12,.28,M.iron,4);tip.rotation.z=Math.PI;
}

function npcModel(id,name,x,z,style){
  const g=new THREE.Group();g.position.set(x,groundHeight(x,z),z);scene.add(g);
  const robe=mat(style.robe),skin=mat(style.skin||0xc7a788),hair=mat(style.hair||0x493a31),gold=mat(0xc5a664,.5);
  cylinder(g,0,1.12,0,.42,.55,1.02,robe,7);
  ball(g,0,1.95,0,.32,.36,.31,skin,1);
  ball(g,0,2.14,-.12,.34,.22,.34,hair,1);
  for(let s of [-1,1]){
    let arm=cylinder(g,s*.48,1.35,0,.12,.18,.65,robe,6);arm.rotation.z=s*.18;
    box(g,s*.22,.16,.09,.34,.25,.46,mat(0x362f29));
  }
  if(id==="brosel"){
    // Brösel's jester's cap keeps its memorable three-point outline.
    for(let s of [-1,0,1]){let h=s===0?.85:.58,xx=s*.25;let c=cone(g,xx,2.52+h*.42,0,.24,h,s===0?mat(0xc19a4c):mat(s<0?0xb6423e:0x436a60),4);c.rotation.z=s*.18;ball(g,xx,2.52+h,0,.07,.07,.07,gold,0)}
    for(let s of [-1,1])ball(g,s*.09,1.95,.28,.035,.025,.02,mat(0x33231f),0);
  }else if(id==="meffi"){
    const helm=cylinder(g,0,2.29,0,.34,.37,.18,M.iron,6);
    const wing=makeWingCrest();wing.scale.set(.65,.65,.65);wing.position.set(0,2.62,0);g.add(wing);
    cylinder(g,0,1.18,.54,.22,.22,.58,gold,6);
  }else if(id==="lucas"){
    const cap=cone(g,0,2.38,0,.43,.3,mat(0x56724f),5);cap.rotation.z=.1;
    let staff=cylinder(g,.7,1.35,.04,.06,.07,2.2,mat(0x735b40),5);staff.position.x=.75;
    ball(g,.75,2.53,.04,.2,.25,.2,mat(0x8cb579),1);
  }else if(id==="xenia"){
    cylinder(g,0,2.13,0,.34,.34,.12,mat(0x594237),6);box(g,0,.98,.46,.38,.46,.08,mat(0xe0d4b8));
  }else if(id==="peter"){
    let mug=cylinder(g,.57,1.34,.1,.15,.17,.35,mat(0xa98250),7);mug.rotation.z=-.2;
  }else if(id==="santa"){
    const cap=cone(g,0,2.47,0,.31,.48,mat(0x9e3935),5);cap.rotation.z=.18;ball(g,0,2.74,0,.09,.09,.09,M.white,0);
    ball(g,0,1.89,.2,.28,.15,.12,M.white,0);
  }else if(id==="jacob"){
    const beret=ball(g,0,2.28,0,.39,.13,.34,mat(0x816041),1);beret.rotation.z=-.12;
    box(g,.45,1.48,.2,.26,.2,.2,mat(0x87a5a2));
  }
  addLabel(g,name,3.15,"#f0e7d2");
  const npc={id,name,x,z,mesh:g};npcs.push(npc);return npc;
}

function addPlants(){
  const data=[
    ["herb-a",-34,12,"Dämmergras",0x91b679],["herb-b",-39,18,"Dämmergras",0x9abf7b],
    ["herb-c",39,28,"Silberblatt",0xc2d1a0],["herb-d",30,28,"Silberblatt",0xb2c899],
    ["resin", -47,-2,"Bernsteinharz",0xd3a65b],["herb-e", 60,8,"Mondminze",0x9cc9ae]
  ];
  for(const [id,x,z,item,color] of data){
    const g=new THREE.Group();g.position.set(x,groundHeight(x,z),z);scene.add(g);
    for(let i=0;i<5;i++){let a=i/5*Math.PI*2,b=ball(g,Math.cos(a)*.35,.37+(i%2)*.1,Math.sin(a)*.35,.14,.42,.14,mat(color),0);b.rotation.z=-Math.cos(a)*.28}
    ball(g,0,.77,0,.18,.19,.18,mat(id==="resin"?0xd9933f:color,0.3,{emissive:id==="resin"?0x7f4516:0x263e20,emissiveIntensity:.7}),1);
    const label=addLabel(g,item.toUpperCase(),1.45,"#e8e4c9");
    herbs.push({id,x,z,item,color,mesh:g,label,available:true});
  }
  // Pale mushrooms and stones break up the grass beside the trail.
  for(let i=0;i<35;i++){
    let a=i*2.4,r=7+(i*13%39),x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(Math.hypot(x,z)<13||shrines.some(s=>Math.hypot(x-s.position.x,z-s.position.z)<8))continue;
    if(i%3===0){const sh=ball(scene,x,groundHeight(x,z)+.3,z,.3,.38,.25,mat(i%2?0xb9b599:0x88917a),0);sh.rotation.z=i*.3}
    else {let fl=ball(scene,x,groundHeight(x,z)+.65,z,.09,.38,.09,mat(i%2?0x9e7b87:0xd4c276),0);fl.rotation.z=.12*Math.sin(i)}
  }
}

function createWorld(){
  makeTerrain();makeWater();makeCastle();makeVillage();
  addShrine("I",-29,-27);addShrine("II",28,-30);addShrine("III",43,38);
  makeTrees();addPlants();
  npcModel("meffi","Meffi",1,5,{robe:0x465a78,skin:0xc9a788});
  npcModel("xenia","Xenia",-15,7,{robe:0x556d61,skin:0xd6b494,hair:0x5f352d});
  npcModel("peter","Peter",-11,7,{robe:0x86603a,skin:0xc7976b,hair:0x64442f});
  npcModel("brosel","Brösel",-25,1,{robe:0x9d3d41,skin:0xcda98d,hair:0x4b332e});
  npcModel("lucas","Lucas",58,15,{robe:0x5f754d,skin:0xd1b490,hair:0x544331});
  npcModel("santa","Santa",20,7.2,{robe:0x98433b,skin:0xc9a788,hair:0xe0d5c2});
  npcModel("jacob","Jacob",3,23,{robe:0x806848,skin:0xc9a788,hair:0x45392f});
  addEnemy("I-1",-24,-24);addEnemy("I-2",-34,-31,"wolf");
  addEnemy("II-1",24,-26);addEnemy("II-2",34,-33);
  addEnemy("III-1",39,34,"wolf");addEnemy("III-2",49,40);
  makeHero();
  makeFireflies();
}
function makeFireflies(){
  const geo=new THREE.SphereGeometry(.055,5,4),material=new THREE.MeshBasicMaterial({color:0xc9e7a1});
  for(let i=0;i<36;i++){let a=i*2.399,r=24+(i*17%48),x=Math.cos(a)*r,z=Math.sin(a)*r;let m=new THREE.Mesh(geo,material);m.position.set(x,groundHeight(x,z)+1+(i%5)*.6,z);scene.add(m);fireflies.push({mesh:m,x,z,phase:i*1.37})}
}
createWorld();

function toast(text){const e=$("#toast");e.textContent=text;e.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove("show"),2300)}
function save(){
  try{localStorage.setItem("wittlage-3d-save",JSON.stringify({
    hp:game.hp,maxHp:game.maxHp,level:game.level,xp:game.xp,nextXp:game.nextXp,coins:game.coins,potions:game.potions,
    quest:game.quest,cleansed:game.cleansed,inventory:game.inventory,flags:game.flags,gathered:game.gathered,upgrades:game.upgrades,
    position:{x:hero.position.x,z:hero.position.z},yaw:game.yaw,killed:enemies.filter(e=>!e.alive).map(e=>e.id)
  }))}catch(e){}
}
function restore(){
  try{const d=JSON.parse(localStorage.getItem("wittlage-3d-save")||"null");if(!d)return false;Object.assign(game,d);if(d.position){hero.position.set(d.position.x,groundHeight(d.position.x,d.position.z),d.position.z)}game.yaw=d.yaw||0;enemies.forEach(e=>{e.alive=!(d.killed||[]).includes(e.id);e.mesh.visible=e.alive;if(!e.alive)e.hp=0});herbs.forEach(h=>{h.available=!game.gathered[h.id];h.mesh.visible=h.available});shrines.forEach(s=>{if(s.userData.id&&game.flags["shrine-"+s.userData.id])setShrine(s,true)});return true}catch(e){return false}
}
function setStarted(load){
  if(load)restore();else{localStorage.removeItem("wittlage-3d-save");Object.assign(game,{hp:100,maxHp:100,level:1,xp:0,nextXp:100,coins:12,potions:1,quest:"intro",cleansed:0,inventory:{"Heiltrank":1,"Kräuterbündel":0,"Silberblatt":0,"Geisteressenz":0},flags:{},gathered:{},upgrades:0});hero.position.set(0,groundHeight(0,6),6);enemies.forEach(e=>{e.alive=true;e.hp=e.maxHp;e.aggro=false;e.mesh.visible=true;e.mesh.position.set(e.x,groundHeight(e.x,e.z),e.z)});herbs.forEach(h=>{h.available=true;h.mesh.visible=true});loot.splice(0).forEach(o=>scene.remove(o.mesh));shrines.forEach(s=>setShrine(s,false))}
  game.started=true;$("#titleScreen").style.display="none";$("#hud").style.display="block";$("#mobile").style.display="";$("#damage").style.display="block";cameraYawInit();camera.position.set(hero.position.x+Math.sin(game.yaw)*game.camDistance,hero.position.y+4.4+game.pitch*5,hero.position.z+Math.cos(game.yaw)*game.camDistance);camera.lookAt(hero.position.x,hero.position.y+1.7,hero.position.z);toast("Wittlage erwartet dich. Meffi steht auf dem Dorfplatz.");save();lastFrame=performance.now();
}
function cameraYawInit(){game.camDistance=9;game.pitch=.23}

function shrineCleaned(s){return !!game.flags["shrine-"+s.userData.id]}
function setShrine(s,clean){
  s.userData.cleansed=clean;
  s.userData.ring.material=clean?mat(0x8a987e):new THREE.MeshStandardMaterial({color:0x61d0c0,emissive:0x1b716c,emissiveIntensity:1.6,transparent:true,opacity:.85});
  s.userData.rune.material=new THREE.MeshBasicMaterial({color:clean?0x9b9477:0xa3ead8,transparent:true,opacity:clean?.4:.87,side:THREE.DoubleSide});
  s.userData.crystal.material=clean?mat(0x777a68):M.glow;
  s.userData.beam.visible=!clean;s.userData.light.intensity=clean?.15:1.5;s.userData.label.material.color.set(clean?"#bcb39e":"#d4eee1");
}
function enemiesAtShrine(s){return enemies.filter(e=>e.group===s.userData.id&&!e.alive)}
function allGuardsDown(s){return enemies.filter(e=>e.group===s.userData.id).every(e=>!e.alive)}
function remainingShrines(){return shrines.filter(s=>!shrineCleaned(s))}
function questTarget(){
  if(game.quest==="intro")return npcs.find(n=>n.id==="meffi");
  if(game.quest==="hunt")return remainingShrines().sort((a,b)=>hero.position.distanceTo(a.position)-hero.position.distanceTo(b.position))[0];
  if(game.quest==="return")return npcs.find(n=>n.id==="meffi");
  return null;
}
function questText(){
  if(game.quest==="intro")return["Aufbruch","Sprich mit Meffi auf dem Dorfplatz."];
  if(game.quest==="hunt")return["Die Nebelmale","Reinige die alten Male ("+game.cleansed+" / 3). Besiege ihre Wächter."];
  if(game.quest==="return")return["Wittlage verteidigen","Berichte Meffi von deinem Erfolg."];
  return["Das Dorf hält stand","Die Wache ist zurück. Erkunde das Grenzland."];
}
function findNearby(){
  const p=hero.position,opts=[];
  for(const n of npcs){let d=Math.hypot(n.x-p.x,n.z-p.z);if(d<3.2)opts.push({type:"npc",obj:n,d,label:"Mit "+n.name+" sprechen"})}
  for(const h of herbs){if(!h.available)continue;let d=Math.hypot(h.x-p.x,h.z-p.z);if(d<2.8)opts.push({type:"herb",obj:h,d:d+.15,label:h.item+" sammeln"})}
  for(const s of shrines){let d=Math.hypot(s.position.x-p.x,s.position.z-p.z);if(d<3.5)opts.push({type:"shrine",obj:s,d:d+.25,label:allGuardsDown(s)?"Nebelmal reinigen":"Nebelmal untersuchen"})}
  let cauldron=Math.hypot(p.x+5,p.z-23);if(cauldron<3.2)opts.push({type:"alchemy",obj:{x:-5,z:23},d:cauldron+.3,label:"Am Alchemiekessel brauen"});
  opts.sort((a,b)=>a.d-b.d);return opts[0]||null;
}
function nearEnemy(){
  return enemies.filter(e=>e.alive&&Math.hypot(e.mesh.position.x-hero.position.x,e.mesh.position.z-hero.position.z)<4.8)
    .sort((a,b)=>Math.hypot(a.mesh.position.x-hero.position.x,a.mesh.position.z-hero.position.z)-Math.hypot(b.mesh.position.x-hero.position.x,b.mesh.position.z-hero.position.z))[0]||null;
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

function openDialog(name,kicker,text,choices){
  game.paused=true;$("#dialogKicker").textContent=kicker;$("#dialogName").textContent=name;$("#dialogText").textContent=text;
  const root=$("#dialogActions");root.innerHTML="";
  choices.forEach(c=>{const b=document.createElement("button");b.className="action "+(c.style||"");b.textContent=c.label;b.onclick=()=>{if(c.run)c.run();if(c.close!==false)closeDialog()};root.appendChild(b)});
  $("#dialogShade").style.display="flex";
}
function closeDialog(){game.paused=$("#ending").style.display==="flex";$("#dialogShade").style.display="none";save()}
function showPanel(kicker,title,html){game.paused=true;$("#panelKicker").textContent=kicker;$("#panelTitle").textContent=title;$("#panelBody").innerHTML=html;$("#panelShade").style.display="flex"}
function closePanel(){game.paused=false;$("#panelShade").style.display="none";save()}

function talk(n){
  const f=game.flags;
  if(n.id==="meffi"){
    if(game.quest==="intro")openDialog("Meffi","Hauptmann · Die Geflügelten Herrscher","Am Mantel trägt Meffi die Krone mit ausgebreiteten Flügeln. „Die Nebelmale erwachen im Zedernhain. Ihre Wächter kommen näher an unser Dorf. Brich die drei Male, dann schläft der Spuk vielleicht wieder.“\n\nEin alter Pfad führt vom Tor nach Norden. Dort, im Wald, warten die Wächter.",[
      {label:"Ich kümmere mich darum",style:"gold",run:()=>{game.quest="hunt";toast("Neue Aufgabe: drei Nebelmale reinigen.")}},
      {label:"Noch nicht",style:"secondary"}
    ]);
    else if(game.quest==="return")openDialog("Meffi","Hauptmann · Die Geflügelten Herrscher","Meffi lässt das Wappen seiner Gemeinschaft sinken. „Der Druck im Nebel ist gewichen. Die Wächter melden keine Bewegung mehr.“ Er nickt dir ernst zu. „Wittlage schuldet dir Dank.“",[
      {label:"Belohnung annehmen",style:"gold",run:()=>{game.quest="done";game.coins+=45;game.xp+=120;game.flags.finished=true;levelCheck();toast("45 Silber und 120 Erfahrung erhalten.");showEnding()}}
    ]);
    else openDialog("Meffi","Hauptmann · Die Geflügelten Herrscher",game.quest==="done"?"„Die Geflügelten halten Wache“, sagt Meffi. Über dem Tor schlägt das Wappen im Wind.":"„Halte die Wege offen. Das Dorf verlässt sich auf uns.“",[{label:"Auf Wiedersehen",style:"secondary"}]);
  }else if(n.id==="lucas"){
    if(!f.lucasTalked){openDialog("Lucas","Kräutersammler · Stillwassersee","Lucas bindet ein Bündel Silberblatt zusammen. „Ein Wald voller Nebelmale verlangt gute Vorbereitung. Nimm diese Heiltränke. Das leuchtende Kraut hier am See lässt sich auch für stärkende Tinkturen verwenden.“",[
      {label:"Danke, Lucas",style:"gold",run:()=>{f.lucasTalked=true;game.potions+=2;game.inventory.Heiltrank+=2;toast("2 Heiltränke erhalten.")}},
      {label:"Später",style:"secondary"}
    ])}else openDialog("Lucas","Kräutersammler · Stillwassersee","„Kräuter wachsen selbst an Orten, die die Leute meiden. Halte die Augen offen, und bewahre dir einen Heiltrank für den Rückweg auf.“",[{label:"Auf Wiedersehen",style:"secondary"}]);
  }else if(n.id==="xenia")openDialog("Xenia","Zum schwarzen Geifer","Xenia rückt einen Becher über den Tresen. „Der alte Wald ist still. Zu still. Wenn du wiederkommst, erzähl mir, ob die Dorflichter bis zum Morgen gereicht haben.“",[{label:"Einverstanden",style:"secondary"}]);
  else if(n.id==="peter")openDialog("Peter","Stammgast","Peter hebt seinen Krug. „Ich hab' die Male gesehen, bevor sie da waren. Oder danach. Hauptsache, der Krug bleibt voll.“ Er lacht und deutet zum Nordpfad.",[{label:"Weitergehen",style:"secondary"}]);
  else if(n.id==="brosel")openDialog("Brösel","Hofnarr · niemand bleibt stehen","Die Leute machen einen Bogen um den Hofnarren. Sein dreizipfliger, bunter Hut verstummt mit dem letzten Glöckchen, als du näher kommst.\n\n„Alle schauen auf die Burg. Keiner sieht, was zwischen den Bäumen kriecht“, murmelt er. Niemand bleibt stehen, um mit ihm zu reden; schon wenden sich die Umstehenden wieder ab.",[{label:"Weitergehen",style:"secondary"}]);
  else if(n.id==="santa"){
    if(!f.santaQuest)openDialog("Santa","Teehaus am Weg","Santa wärmt die Hände an einer kleinen Laterne. „Auf dem Moorpfad liegt Bernsteinharz. Bring mir ein Stück, dann bezahle ich dir eine Handvoll Silber.“",[
      {label:"Ich halte Ausschau",style:"gold",run:()=>{f.santaQuest=true;toast("Nebenaufgabe: Bernsteinharz finden.")}},
      {label:"Vielleicht später",style:"secondary"}
    ]);
    else if(game.inventory.Bernsteinharz&&!f.santaDone)openDialog("Santa","Teehaus am Weg","„Das Harz brennt ruhig und lange. Eine gute Laterne führt die Reisenden sicher nach Hause.“",[
      {label:"Bernsteinharz übergeben",style:"gold",run:()=>{game.inventory.Bernsteinharz--;delete game.inventory.Bernsteinharz;f.santaDone=true;game.coins+=14;toast("14 Silber erhalten.")}},
      {label:"Später",style:"secondary"}
    ]);
    else openDialog("Santa","Teehaus am Weg",f.santaDone?"Das Teehaus leuchtet warm in der Abenddämmerung.":"„Ein goldener Tropfen im Moor könnte mein Licht lange nähren.“",[{label:"Auf Wiedersehen",style:"secondary"}]);
  }else if(n.id==="jacob"){
    openDialog("Jacob","Maler · Haus am Hang","Jacob betrachtet sein Skizzenbuch. „Wenn du etwas Silber übrig hast, kann ich deinem Haus einen neuen Anstrich geben.“\n\nSilber: "+game.coins+" · Hausstufen: "+game.upgrades+"/3.",[
      {label:"Fassade erneuern · 8 Silber",style:"gold",run:()=>{if(game.coins>=8&&game.upgrades<3){game.coins-=8;game.upgrades++;toast("Jacob gestaltet die Fassade neu.")}else if(game.upgrades>=3)toast("Jacob ist mit dem Haus sehr zufrieden.");else toast("Dir fehlen Silberstücke.")}},
      {label:"Später",style:"secondary"}
    ]);
  }
  save();
}
function interact(){
  if(!game.started||game.paused)return;
  const n=findNearby();
  if(!n){const e=nearEnemy();if(e){toast("Der Wächter greift an!");return}toast("Hier gibt es gerade nichts zu untersuchen.");return}
  if(n.type==="npc")talk(n.obj);
  else if(n.type==="herb"){
    const h=n.obj;h.available=false;h.mesh.visible=false;game.gathered[h.id]=true;
    game.inventory[h.item]=(game.inventory[h.item]||0)+1;
    if(h.item==="Bernsteinharz"&&game.flags.santaQuest)game.flags.foundResin=true;
    toast(h.item+" gesammelt.");save();
  }else if(n.type==="shrine")cleanShrine(n.obj);
  else if(n.type==="alchemy")alchemyPanel();
  save();
}
function cleanShrine(s){
  if(game.quest!=="hunt"){toast("Ein kalter Wind streicht über das alte Mal.");return}
  if(shrineCleaned(s)){toast("Dieses Nebelmal ist bereits ruhig.");return}
  if(!allGuardsDown(s)){toast("Die Wächter müssen erst besiegt werden.");return}
  game.flags["shrine-"+s.userData.id]=true;game.cleansed++;setShrine(s,true);gainXp(30);
  toast("Nebelmal "+s.userData.id+" gereinigt.");
  if(game.cleansed>=3){game.quest="return";toast("Alle drei Male sind ruhig. Berichte Meffi davon.");}
  save();
}
function alchemyPanel(){
  const herbCount=(game.inventory.Dämmergras||0),silver=(game.inventory.Silberblatt||0);
  const enough=herbCount>=2&&silver>=1;
  const html='<p style="font:13px/1.6 Arial,sans-serif;color:#d1c8b4;margin:0 0 15px">Die kupferne Schale am Haus bewahrt eine schlichte Rezeptur. Sammle zwei Dämmergräser und ein Silberblatt, um einen Heiltrank zu brauen.</p>'+
    '<div class="row"><span>Dämmergras</span><span class="goldtext">'+herbCount+'</span></div><div class="row"><span>Silberblatt</span><span class="goldtext">'+silver+'</span></div>'+
    '<div class="enemyline"><strong style="color:#efd79f;font-weight:normal">Heiltrank</strong><p style="font:12px Arial,sans-serif;color:#c9c1b0">2 Dämmergras · 1 Silberblatt<br>Stellt 35 Lebenskraft wieder her.</p><button class="action '+(enough?"gold":"secondary")+'" id="brewBtn" '+(!enough?"disabled":"")+'>Brauen</button></div>';
  showPanel("Alchemie","Am Kupferkessel",html);
  const b=$("#brewBtn");if(b)b.onclick=()=>{if((game.inventory.Dämmergras||0)>=2&&(game.inventory.Silberblatt||0)>=1){game.inventory.Dämmergras-=2;game.inventory.Silberblatt-=1;game.potions++;game.inventory.Heiltrank=(game.inventory.Heiltrank||0)+1;toast("Ein Heiltrank gebraut.");alchemyPanel()}else toast("Dir fehlen Zutaten.")};
}
function inventoryPanel(){
  const rows=Object.entries(game.inventory).filter(([,n])=>n>0).map(([name,n])=>'<div class="row"><span>'+esc(name)+'</span><span class="goldtext">× '+n+'</span></div>').join("");
  showPanel("Ausrüstung","Reisetasche",'<div class="grid"><div class="card"><h3>Mitgeführt</h3>'+(rows||'<p>Deine Tasche ist leer.</p>')+'</div><div class="card"><h3>Silber</h3><p>'+game.coins+' Silberstücke</p><h3 style="margin-top:16px">Ausrüstung</h3><p>Reisekleidung · Kurzschwert · Holzschild</p></div></div>');
}
function journalPanel(){
  const q=questText(),side=game.flags.santaQuest?(game.flags.santaDone?"Das Bernsteinharz ist bei Santa angekommen.":"Suche auf dem Moorpfad nach Bernsteinharz und bringe es Santa."):"Santa im Teehaus bietet eine kleine Aufgabe.";
  showPanel("Tagebuch","Aufzeichnungen",'<div class="row"><span><strong>Die Nebelmale</strong><br><span style="font:12px Arial,sans-serif;color:#d0c8b7">'+esc(game.quest==="done"?"Die drei Malstellen sind ruhig.":q[1])+'</span></span><span class="goldtext">'+(game.quest==="done"?"✓":game.cleansed+"/3")+'</span></div><div class="row"><span><strong>Eine Laterne im Moor</strong><br><span style="font:12px Arial,sans-serif;color:#d0c8b7">'+esc(side)+'</span></span></div><p style="font:11px Arial,sans-serif;color:#b9ae96;margin-top:18px">Neue Geschichten und Details dieses Spiels sind Gestaltungsvorschläge für Wittlage.</p>');
}
function mapPanel(){
  showPanel("Wegkarte","Das Wittlager Tal",'<canvas id="bigMap" style="width:100%;height:330px;display:block;background:#344438;border:1px solid #d9c38b33"></canvas><p style="font:12px/1.5 Arial,sans-serif;color:#cfc6b2">Das Dorf und die Burg liegen zwischen Zedernwald, Moorpfad und Stillwassersee. Goldene Zeichen markieren noch aktive Nebelmale.</p>');
  drawBigMap();
}
function drawBigMap(){
  const c=$("#bigMap");if(!c)return;const r=c.getBoundingClientRect(),d=window.devicePixelRatio||1;c.width=r.width*d;c.height=r.height*d;const x=c.getContext("2d");x.scale(d,d);x.fillStyle="#435642";x.fillRect(0,0,r.width,r.height);
  const tx=(wx)=>18+(wx+75)/150*(r.width-36),ty=(wz)=>14+(wz+75)/150*(r.height-28);
  x.fillStyle="#47797c";x.beginPath();x.ellipse(tx(42),ty(16),r.width*12/150,r.height*12/150,0,0,Math.PI*2);x.fill();
  x.strokeStyle="#9a8965";x.lineWidth=6;x.lineCap="round";[[[0,2],[0,-50]],[[0,2],[-45,-4]],[[0,2],[42,16]],[[0,2],[-15,31]]].forEach(a=>{x.beginPath();a.forEach((v,i)=>i?x.lineTo(tx(v[0]),ty(v[1])):x.moveTo(tx(v[0]),ty(v[1])));x.stroke()});
  for(const s of shrines){x.fillStyle=shrineCleaned(s)?"#88917a":"#ecc875";x.beginPath();x.arc(tx(s.position.x),ty(s.position.z),shrineCleaned(s)?5:7,0,7);x.fill()}
  x.fillStyle="#fff0bd";x.beginPath();x.arc(tx(hero.position.x),ty(hero.position.z),5,0,7);x.fill();
  x.fillStyle="#e0d2b2";x.font="11px Georgia";x.fillText("Dorf",tx(0)+7,ty(2)-6);x.fillText("Burg",tx(2)+7,ty(-50));x.fillText("See",tx(42)+7,ty(16));
}

function gainXp(amount){game.xp+=amount;levelCheck()}
function levelCheck(){while(game.xp>=game.nextXp){game.xp-=game.nextXp;game.level++;game.nextXp=Math.floor(game.nextXp*1.45);game.maxHp+=12;game.hp=game.maxHp;toast("Stufe "+game.level+" erreicht! Lebenskraft wiederhergestellt.")}}
function usePotion(){if(game.potions<=0){toast("Du hast keinen Heiltrank dabei.");return}if(game.hp>=game.maxHp){toast("Deine Lebenskraft ist bereits voll.");return}game.potions--;game.inventory.Heiltrank=Math.max(0,(game.inventory.Heiltrank||0)-1);game.hp=Math.min(game.maxHp,game.hp+35);toast("Heiltrank: +35 Lebenskraft.");save()}
function attack(){
  if(!game.started||game.paused||game.attackCooldown>0)return;
  game.attackCooldown=.48;game.attackAnim=.38;
  const p=hero.position,dir=forwardForYaw(moveHeading),nearby=enemies.filter(e=>e.alive&&Math.hypot(e.mesh.position.x-p.x,e.mesh.position.z-p.z)<4.1)
    .map(e=>({e,d:Math.hypot(e.mesh.position.x-p.x,e.mesh.position.z-p.z),dot:dir.x*((e.mesh.position.x-p.x)||0)+dir.z*((e.mesh.position.z-p.z)||0)}))
    .filter(q=>q.dot>-0.1).sort((a,b)=>a.d-b.d);
  if(nearby.length){
    const e=nearby[0].e,effect=24+game.level*2;e.hp-=effect;e.hit=.22;
    const away=v3(e.mesh.position.x-p.x,0,e.mesh.position.z-p.z).normalize();e.mesh.position.addScaledVector(away,.65);
    spawnSlash(e.mesh.position.clone().add(v3(0,1.35,0)));
    if(e.hp<=0)killEnemy(e);
    else toast("Treffer! −"+effect);
  }
}
function forwardForYaw(y){return v3(Math.sin(y),0,-Math.cos(y))}
function spawnSlash(pos){
  const g=new THREE.Group(),m=new THREE.Mesh(new THREE.TorusGeometry(1.3,.09,5,16,Math.PI*1.2),new THREE.MeshBasicMaterial({color:0xf0d18a,transparent:true,opacity:.9}));
  m.rotation.x=Math.PI/2;g.add(m);g.position.copy(pos);g.rotation.y=moveHeading;g.scale.set(.9,.9,.9);scene.add(g);
  loot.push({mesh:g,type:"slash",age:0});
}
function killEnemy(e){
  e.alive=false;e.mesh.visible=false;game.xp+=28;game.coins+=1+(Math.random()*3|0);game.inventory.Geisteressenz=(game.inventory.Geisteressenz||0)+1;
  if(Math.random()<.28){game.potions++;game.inventory.Heiltrank=(game.inventory.Heiltrank||0)+1}
  toast("Wächter besiegt · Erfahrung und Beute erhalten.");levelCheck();
  const orb=new THREE.Mesh(new THREE.IcosahedronGeometry(.22,1),new THREE.MeshBasicMaterial({color:0xe5c778}));
  orb.position.copy(e.mesh.position).add(v3(0,1,0));scene.add(orb);loot.push({mesh:orb,type:"orb",age:0,x:e.x,z:e.z});
  save();
}

function blocked(x,z){
  if(Math.abs(x)>99||Math.abs(z)>99)return true;
  for(const c of colliders){if(Math.hypot(x-c.x,z-c.z)<c.r+.55)return true}
  // Shoreline: keep the character on dry ground.
  if(((x-42)/15.4)**2+((z-16)/9.6)**2<1)return true;
  return false;
}
function updatePlayer(dt){
  let mx=0,mz=0;
  if(keys.has("w")||keys.has("arrowup"))mz-=1;if(keys.has("s")||keys.has("arrowdown"))mz+=1;
  if(keys.has("a")||keys.has("arrowleft"))mx-=1;if(keys.has("d")||keys.has("arrowright"))mx+=1;
  mx+=touchMove.x;mz+=touchMove.y;
  const len=Math.hypot(mx,mz);if(len>1){mx/=len;mz/=len}
  if(len>.06){
    const yaw=game.yaw,c=Math.cos(yaw),s=Math.sin(yaw),dx=mx*c+mz*s,dz=mx*s-mz*c,speed=keys.has("shift")||touchRun?7.4:5.1;
    const nx=hero.position.x+dx*speed*dt,nz=hero.position.z+dz*speed*dt;
    if(!blocked(nx,hero.position.z))hero.position.x=nx;
    if(!blocked(hero.position.x,nz))hero.position.z=nz;
    moveHeading=Math.atan2(dx,-dz);hero.rotation.y=moveHeading;playerVelocity=Math.min(1,playerVelocity+dt*6);
  }else playerVelocity=Math.max(0,playerVelocity-dt*4);
  hero.position.y=groundHeight(hero.position.x,hero.position.z);
  if(swordPivot){let swing=game.attackAnim>0?Math.sin((.38-game.attackAnim)/.38*Math.PI):0;swordPivot.rotation.x=-swing*1.2;swordPivot.rotation.z=-.2-swing*1.05}
  const orbit=game.yaw,dist=game.camDistance;
  const desired=v3(hero.position.x+Math.sin(orbit)*dist,hero.position.y+4.4+game.pitch*5,hero.position.z+Math.cos(orbit)*dist);
  camera.position.lerp(desired,Math.min(1,dt*7));
  camera.lookAt(hero.position.x,hero.position.y+1.7,hero.position.z);
  if(playerVelocity>0)modelRoot.position.y=Math.abs(Math.sin(performance.now()*.012))*.08*playerVelocity;
  else modelRoot.position.y=0;
}
let touchMove={x:0,y:0},touchRun=false;
function updateEnemies(dt){
  for(const e of enemies){
    if(!e.alive)continue;
    e.attack=Math.max(0,e.attack-dt);e.hit=Math.max(0,e.hit-dt);
    const pos=e.mesh.position,dx=hero.position.x-pos.x,dz=hero.position.z-pos.z,d=Math.hypot(dx,dz);
    const huntDistance=e.kind==="wolf"?19:15;
    if(d<huntDistance)e.aggro=true;
    e.bar.visible=e.aggro;
    const fraction=Math.max(0,e.hp/e.maxHp);e.hpFill.scale.x=fraction;e.hpFill.position.x=-(1-fraction)*.84;
    if(e.aggro&&d>1.8){
      const step=Math.min(d-1.8,(e.kind==="wolf"?3.25:2.35)*dt),nx=pos.x+dx/d*step,nz=pos.z+dz/d*step;
      if(!blocked(nx,nz)){pos.x=nx;pos.z=nz}pos.y=groundHeight(pos.x,pos.z);e.mesh.rotation.y=Math.atan2(dx,dz);
    }else if(e.aggro&&d<=2.25&&e.attack<=0){
      e.attack=1.65;game.hp=Math.max(0,game.hp-(e.kind==="wolf"?9:7));damageFlash=.6;$("#damage").style.opacity=".78";setTimeout(()=>$("#damage").style.opacity="0",190);
      if(game.hp<=0)respawn();
    }
    e.mesh.position.y=groundHeight(pos.x,pos.z)+Math.abs(Math.sin(performance.now()*.006+e.x))*.08;
  }
}
function respawn(){game.hp=game.maxHp;hero.position.set(0,groundHeight(0,6),6);game.coins=Math.max(0,game.coins-4);enemies.forEach(e=>{if(e.alive)e.aggro=false});toast("Du wurdest zum Dorf zurückgebracht. 4 Silber gingen verloren.");save()}
function updateLoot(dt){
  for(let i=loot.length-1;i>=0;i--){const o=loot[i];o.age+=dt;
    if(o.type==="slash"){o.mesh.scale.multiplyScalar(1+dt*2);o.mesh.traverse(m=>{if(m.material&&m.material.opacity!==undefined)m.material.opacity=Math.max(0,1-o.age/.24)});if(o.age>.24){scene.remove(o.mesh);loot.splice(i,1)}continue}
    if(o.type==="orb"){o.mesh.rotation.y+=dt*2;o.mesh.position.y+=Math.sin(o.age*4)*dt*.12;if(Math.hypot(o.x-hero.position.x,o.z-hero.position.z)<1.25){scene.remove(o.mesh);loot.splice(i,1)}}
  }
}
function animateWorld(dt){
  for(const s of shrines){
    if(!shrineCleaned(s)){s.userData.crystal.rotation.y+=dt*.7;s.userData.ring.rotation.z+=dt*.18;s.userData.beam.material.opacity=.065+.025*Math.sin(performance.now()*.002);s.userData.light.intensity=1.3+.38*Math.sin(performance.now()*.003)}
  }
  const t=performance.now()*.001;
  fireflies.forEach(f=>{f.mesh.position.y=groundHeight(f.x,f.z)+1.05+Math.sin(t*1.2+f.phase)*.45;f.mesh.position.x=f.x+Math.sin(t*.4+f.phase)*.4});
  for(const n of npcs){if(n.id==="peter")n.mesh.rotation.z=Math.sin(t*.75)*.045;else n.mesh.rotation.z=Math.sin(t*.6+n.x)*.012}
  if(game.attackCooldown>0)game.attackCooldown=Math.max(0,game.attackCooldown-dt);
  if(game.attackAnim>0)game.attackAnim=Math.max(0,game.attackAnim-dt);
}
function updateUI(){
  const q=questText();$("#questLabel").textContent=q[0];$("#questText").textContent=q[1];
  $("#hpLabel").textContent=Math.ceil(game.hp)+" / "+game.maxHp;$("#hpFill").style.width=(game.hp/game.maxHp*100)+"%";
  $("#levelLabel").textContent="STUFE "+game.level;$("#xpLabel").textContent=game.xp+" / "+game.nextXp;$("#xpFill").style.width=(game.xp/game.nextXp*100)+"%";
  $("#potionCount").textContent=game.potions;
  const place=nearestPlace();$("#zone").textContent=place;
  near=findNearby();const h=$("#hint");if(near&&!game.paused){h.style.display="block";h.innerHTML='<span class="key">F</span>'+esc(near.label)}else h.style.display="none";
  drawMiniMap();
}
function nearestPlace(){
  const p=hero.position,places=[["Dorfplatz",0,2,16],["Burg Wittlage",2,-50,19],["Moorpfad",-45,-5,13],["Stillwassersee",42,16,15],["Kräuterhain",-36,15,12],["Zedernhain",0,-28,23]];
  let n=places.map(q=>({q,d:Math.hypot(p.x-q[1],p.z-q[2])})).sort((a,b)=>a.d-b.d)[0];return n.d<n.q[3]?n.q[0]:"Wittlager Grenzland";
}
function drawMiniMap(){
  const c=$("#minimap"),r=c.getBoundingClientRect(),d=window.devicePixelRatio||1;if(!r.width||!r.height)return;
  const width=Math.round(r.width*d),height=Math.round(r.height*d);if(c.width!==width||c.height!==height){c.width=width;c.height=height}
  const x=c.getContext("2d");x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,r.width,r.height);x.fillStyle="#334536";x.fillRect(0,0,r.width,r.height);
  const sx=(wx)=>8+(wx+60)/120*(r.width-16),sy=(wz)=>7+(wz+60)/120*(r.height-14);
  x.fillStyle="#47797c";x.beginPath();x.ellipse(sx(42),sy(16),r.width*12/120,r.height*12/120,0,0,Math.PI*2);x.fill();
  x.strokeStyle="#978568";x.lineWidth=3;x.lineCap="round";[[[0,2],[0,-50]],[[0,2],[-45,-4]],[[0,2],[42,16]],[[0,2],[-15,31]]].forEach(a=>{x.beginPath();a.forEach((v,i)=>i?x.lineTo(sx(v[0]),sy(v[1])):x.moveTo(sx(v[0]),sy(v[1])));x.stroke()});
  shrines.forEach(s=>{x.fillStyle=shrineCleaned(s)?"#929781":"#e7c56e";x.beginPath();x.arc(sx(s.position.x),sy(s.position.z),shrineCleaned(s)?2.4:3.2,0,7);x.fill()});
  x.fillStyle="#fff0bd";x.beginPath();x.arc(sx(hero.position.x),sy(hero.position.z),3,0,7);x.fill();
}
function renderFrame(){
  const now=performance.now(),dt=Math.min(.04,(now-lastFrame)/1000);lastFrame=now;
  if(game.started&&!game.paused){updatePlayer(dt);updateEnemies(dt);updateLoot(dt);animateWorld(dt);updateUI();if(now-game.lastSave>9000){game.lastSave=now;save()}}
  renderer.render(scene,camera);
}
renderer.setAnimationLoop(renderFrame);

function resize(){
  const w=innerWidth,h=innerHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));renderer.setSize(w,h);
}
addEventListener("resize",resize);
function pointerDown(e){if(!game.started||game.paused)return;drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,id:e.pointerId};canvas.setPointerCapture(e.pointerId)}
function pointerMove(e){if(!drag||drag.id!==e.pointerId)return;let dx=e.clientX-drag.lastX,dy=e.clientY-drag.lastY;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true;if(drag.moved){game.yaw-=dx*.006;game.pitch=THREE.MathUtils.clamp(game.pitch+dy*.004,-.05,.72)}drag.lastX=e.clientX;drag.lastY=e.clientY}
function pointerUp(e){if(!drag||drag.id!==e.pointerId)return;const tap=!drag.moved;drag=null;if(tap&&e.button===0)attack()}
canvas.addEventListener("pointerdown",pointerDown);canvas.addEventListener("pointermove",pointerMove);canvas.addEventListener("pointerup",pointerUp);canvas.addEventListener("pointercancel",()=>drag=null);
canvas.addEventListener("contextmenu",e=>e.preventDefault());
canvas.addEventListener("wheel",e=>{game.camDistance=THREE.MathUtils.clamp(game.camDistance+Math.sign(e.deltaY)*.7,5.5,13);e.preventDefault()},{passive:false});
addEventListener("keydown",e=>{
  const k=e.key.toLowerCase();if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k))e.preventDefault();
  if(k==="escape"){if($("#ending").style.display==="flex")return;if($("#dialogShade").style.display==="flex")closeDialog();else if($("#panelShade").style.display==="flex")closePanel();return}
  if(!game.started||game.paused)return;
  if(k==="f"||k==="enter")interact();else if(k===" "||k==="j")k==="j"?journalPanel():attack();
  else if(k==="e")usePotion();else if(k==="i")inventoryPanel();else if(k==="m")mapPanel();
  keys.add(k);
});
addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
function usePotion(){if(game.paused||!game.started)return;if(game.potions<=0){toast("Kein Heiltrank im Beutel.");return}if(game.hp>=game.maxHp){toast("Deine Lebenskraft ist voll.");return}game.potions--;game.inventory.Heiltrank=Math.max(0,(game.inventory.Heiltrank||0)-1);game.hp=Math.min(game.maxHp,game.hp+35);toast("+35 Lebenskraft.");save()}

$("#startBtn").onclick=()=>setStarted(false);
$("#continueBtn").onclick=()=>setStarted(true);
$("#journalBtn").onclick=journalPanel;$("#bagBtn").onclick=inventoryPanel;$("#mapBtn").onclick=mapPanel;
$("#panelClose").onclick=closePanel;
$("#dialogShade").addEventListener("click",e=>{if(e.target.id==="dialogShade")closeDialog()});
$("#panelShade").addEventListener("click",e=>{if(e.target.id==="panelShade")closePanel()});
$("#endingContinue").onclick=()=>{$("#ending").style.display="none";game.paused=false};
$("#endingTitle").onclick=()=>{$("#ending").style.display="none";game.paused=false;game.started=false;$("#hud").style.display="none";$("#titleScreen").style.display="flex"};
function showEnding(){game.paused=true;$("#endingText").textContent="Die drei Nebelmale sind versiegt. Am Dorftor trägt Meffi das Wappen wieder mit ruhiger Hand. Xenia öffnet die Schenke bis tief in die Nacht, und Peter behauptet, er habe die Wächter schon am Morgen vertrieben.\n\nDer Weg in den Zedernhain bleibt offen. Wittlage hat noch Geschichten.";$("#ending").style.display="flex";save()}
let stick=$("#stick"),nub=$("#nub"),stickId=null;
function setStick(e){let r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),l=Math.hypot(dx,dy),max=39;if(l>max){dx=dx/l*max;dy=dy/l*max}touchMove={x:dx/max,y:dy/max};nub.style.transform="translate("+dx+"px,"+dy+"px)"}
stick.addEventListener("pointerdown",e=>{stickId=e.pointerId;stick.setPointerCapture(stickId);setStick(e)});
stick.addEventListener("pointermove",e=>{if(e.pointerId===stickId)setStick(e)});
stick.addEventListener("pointerup",e=>{if(e.pointerId===stickId){stickId=null;touchMove={x:0,y:0};nub.style.transform="translate(0,0)"}});
$("#touchAttack").onclick=attack;$("#touchUse").onclick=usePotion;

if(localStorage.getItem("wittlage-3d-save"))$("#continueBtn").style.display="inline-block";
// Keep quest state and landmark names aligned if a saved quest has already ended.


