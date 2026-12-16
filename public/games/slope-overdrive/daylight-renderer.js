import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rand=(i)=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);};
function texture(n,paint,srgb=true){
 const c=document.createElement('canvas');c.width=c.height=n;paint(c.getContext('2d'),n);
 const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;
 if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
const skyVertex='varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const skyFragment=`
 varying vec3 vDir;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.04+7.1;a*=.5;}return s;}
 void main(){vec3 d=normalize(vDir);float h=max(d.y,0.);
 vec3 col=mix(vec3(.72,.79,.83),vec3(.16,.39,.68),pow(h,.52));
 vec2 uv=d.xz/(max(.09,h)+.22)*2.4;float f=fbm(uv*2.5);
 float cloud=smoothstep(.46,.66,f)*smoothstep(.025,.20,h);
 vec3 c=mix(vec3(.58,.64,.70),vec3(1.2,1.19,1.13),smoothstep(.47,.72,fbm(uv*2.5+vec2(.4,.15))));
 col=mix(col,c,cloud*.92);vec3 sun=normalize(vec3(-.65,.65,.28));
 col+=vec3(.8,.65,.39)*pow(max(dot(d,sun),0.),80.)*.65;
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;
function skyMesh(){
 return new T.Mesh(new T.SphereGeometry(480,32,20),new T.ShaderMaterial({vertexShader:skyVertex,fragmentShader:skyFragment,side:T.BackSide,depthWrite:false,fog:false}));
}
function loft(rows){
 // Cross sections use a rounded, low sports-car silhouette.
 const pos=[],idx=[],N=32;
 for(const [z,w,bottom,top] of rows){
  for(let i=0;i<N;i++){const a=i/N*Math.PI*2;const c=Math.cos(a),q=Math.sin(a);pos.push(Math.sign(c)*Math.pow(Math.abs(c),.68)*w,(bottom+top)/2+Math.sign(q)*Math.pow(Math.abs(q),.72)*(top-bottom)/2,z);}
 }
 for(let r=0;r<rows.length-1;r++)for(let i=0;i<N;i++){const a=r*N+i,b=r*N+(i+1)%N;idx.push(a,b,a+N,b,b+N,a+N);}
 for(let i=1;i<N-1;i++){idx.push(0,i+1,i);const k=(rows.length-1)*N;idx.push(k,k+i,k+i+1);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);const uv=[];for(let r=0;r<rows.length;r++)for(let i=0;i<N;i++)uv.push(i/N,r/(rows.length-1));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g;
}
export class DaylightRenderer{
 constructor(canvas){
  this.canvas=canvas;this.particles=[];this.r=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
  this.r.setPixelRatio(Math.min(window.devicePixelRatio||1,1.35));
  this.r.shadowMap.enabled=true;this.r.shadowMap.type=T.PCFSoftShadowMap;
  this.r.toneMapping=T.ACESFilmicToneMapping;this.r.toneMappingExposure=1.12;
  this.scene=new T.Scene();this.scene.fog=new T.FogExp2(0xb6c5cc,.0045);
  this.cam=new T.PerspectiveCamera(62,1,.1,550);this.scene.add(skyMesh());
  const envScene=new T.Scene();envScene.add(skyMesh());
  const pmrem=new T.PMREMGenerator(this.r);this.env=pmrem.fromScene(envScene,.035,.1,600);this.scene.environment=this.env.texture;pmrem.dispose();
  this.scene.add(new T.HemisphereLight(0xe1efff,0x78805d,2.1));
  const sun=new T.DirectionalLight(0xfff2dd,3.1);sun.position.set(-30,45,14);sun.target.position.set(0,0,-32);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-28,right:28,top:46,bottom:-46,near:1,far:150});
  sun.shadow.bias=-.00015;sun.shadow.normalBias=.035;this.scene.add(sun,sun.target);
  this.initMaterials();this.initRoad();this.initScenery();
  this.player=this.car('sport','#268cff',true);this.scene.add(this.player);
  this.vehicles=[];this.projectiles=[];this.explosions=[];this.roadEventMeshes=new Map();
  this.composer=new EffectComposer(this.r);this.composer.addPass(new RenderPass(this.scene,this.cam));
  this.blur=new ShaderPass({uniforms:{tDiffuse:{value:null},strength:{value:0}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D tDiffuse;uniform float strength;varying vec2 vUv;void main(){vec2 d=vUv-vec2(.5,.47);vec2 v=d*strength*smoothstep(.18,.7,length(d));gl_FragColor=texture2D(tDiffuse,vUv)*.65+texture2D(tDiffuse,vUv-v)*.23+texture2D(tDiffuse,vUv-v*2.)*.12;}'});
  this.composer.addPass(this.blur);this.fxaa=new ShaderPass(FXAAShader);this.composer.addPass(this.fxaa);this.composer.addPass(new OutputPass());
  this.resize();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
 }
 resize(){
  const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
  this.r.setSize(w,h,false);this.composer.setSize(w,h);this.cam.aspect=w/h;this.cam.updateProjectionMatrix();
  this.fxaa.uniforms.resolution.value.set(1/(w*this.r.getPixelRatio()),1/(h*this.r.getPixelRatio()));
 }
 initMaterials(){
  const asphalt=texture(512,(c,n)=>{c.fillStyle='#555555';c.fillRect(0,0,n,n);for(let i=0;i<45000;i++){let g=42+Math.floor(rand(i*3)*75);c.fillStyle='rgb('+g+','+g+','+g+')';c.fillRect(rand(i*3+1)*n,rand(i*3+2)*n,1+rand(i+18)*2,1+rand(i+6)*2);}});
  const bump=asphalt.clone();bump.colorSpace=T.NoColorSpace;bump.needsUpdate=true;
  this.roadMat=new T.MeshPhysicalMaterial({map:asphalt,bumpMap:bump,bumpScale:.024,roughness:.89,anisotropy:.18,anisotropyRotation:Math.PI/2,color:0xb9b9b9,side:T.DoubleSide});
  this.rubber=new T.MeshStandardMaterial({color:0x252629,roughness:.94,transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide});
  this.white=new T.MeshStandardMaterial({color:0xe4e0d4,roughness:.92,side:T.DoubleSide});
  const curb=texture(256,(c,n)=>{c.fillStyle='#e3e1d9';c.fillRect(0,0,n,n);c.fillStyle='#bd342b';c.fillRect(0,0,n,n/2);for(let i=0;i<2500;i++){c.fillStyle='rgba(50,40,32,.16)';c.fillRect(rand(i*2)*n,rand(i*2+1)*n,1+rand(i+13)*4,1+rand(i+9)*6);}});
  this.curb=new T.MeshStandardMaterial({map:curb,roughness:.86,side:T.DoubleSide,bumpMap:bump,bumpScale:.015});
  const grass=texture(128,(c,n)=>{c.fillStyle='#657c39';c.fillRect(0,0,n,n);for(let i=0;i<6000;i++){c.fillStyle=i%2?'#7d8c48':'#405c2c';c.fillRect(rand(i*2)*n,rand(i*2+1)*n,1,2);}});grass.repeat.set(100,100);
  this.grass=new T.MeshStandardMaterial({map:grass,roughness:1});
  const carbon=texture(64,(c,n)=>{c.fillStyle='#20252a';c.fillRect(0,0,n,n);for(let y=0;y<n;y+=4)for(let x=0;x<n;x+=4){c.fillStyle=((x+y)/4)%2?'#353a40':'#181c20';c.fillRect(x,y,4,2);}});carbon.repeat.set(3,3);
  this.carbon=new T.MeshStandardMaterial({map:carbon,roughness:.67,metalness:.18});
  this.flakes=texture(256,(c,n)=>{c.fillStyle='#404040';c.fillRect(0,0,n,n);for(let i=0;i<13000;i++){const g=45+Math.floor(rand(i+8)*100);c.fillStyle='rgb('+g+','+g+','+g+')';c.fillRect(rand(i*2)*n,rand(i*2+1)*n,1,1);}},false);
  this.flakes.repeat.set(3,3);
  this.tire=new T.MeshStandardMaterial({color:0x171819,roughness:.98});
  this.metal=new T.MeshStandardMaterial({color:0xb7bdc1,metalness:.8,roughness:.25});
  this.glass=new T.MeshPhysicalMaterial({color:0x203846,metalness:.5,roughness:.13,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.2,side:T.DoubleSide});
  this.black=new T.MeshStandardMaterial({color:0x15191d,roughness:.63});
  this.contact=texture(128,(c,n)=>{const g=c.createRadialGradient(n/2,n/2,5,n/2,n/2,n/2);g.addColorStop(0,'rgba(0,0,0,.8)');g.addColorStop(.5,'rgba(0,0,0,.48)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(0,0,n,n);});
  this.boxGeo=new T.BoxGeometry(1,1,1);this.wheelGeo=new T.CylinderGeometry(.34,.34,.25,20);this.wheelGeo.rotateZ(Math.PI/2);
  this.rimGeo=new T.CylinderGeometry(.23,.23,.27,16);this.rimGeo.rotateZ(Math.PI/2);
  this.bodyGeo=loft([[-2.20,.67,.29,.57],[-2.08,.88,.25,.69],[-1.76,1.00,.24,.77],[-1.34,1.045,.47,.88],[-.92,1.00,.26,.80],[-.38,.94,.23,.75],[.24,.93,.23,.76],[.84,.99,.26,.83],[1.36,1.055,.47,.91],[1.76,1.00,.24,.85],[2.02,.94,.27,.78],[2.18,.82,.34,.69],[2.22,.68,.39,.63]]);
  this.cabinGeo=loft([[-1.25,.70,.68,.78],[-.96,.67,.70,.92],[-.48,.64,.71,1.25],[-.18,.63,.75,1.31],[.32,.63,.75,1.31],[.65,.66,.73,1.19],[1.06,.69,.71,.93],[1.34,.70,.69,.80]]);
  this.roofGeo=loft([[-.53,.49,1.19,1.25],[-.26,.55,1.22,1.32],[.28,.55,1.22,1.32],[.52,.48,1.17,1.25]]);
  this.wheelGeo=new T.LatheGeometry([new T.Vector2(.23,-.15),new T.Vector2(.30,-.15),new T.Vector2(.335,-.115),new T.Vector2(.35,-.075),new T.Vector2(.35,.075),new T.Vector2(.335,.115),new T.Vector2(.30,.15),new T.Vector2(.23,.15)],32);this.wheelGeo.rotateZ(Math.PI/2);
  const wheelFace=texture(256,(c,n)=>{const x=n/2;c.translate(x,x);c.fillStyle='#17191b';c.beginPath();c.arc(0,0,126,0,Math.PI*2);c.fill();c.strokeStyle='#3d4146';c.lineWidth=5;c.beginPath();c.arc(0,0,112,0,Math.PI*2);c.stroke();c.fillStyle='#555b62';c.beginPath();c.arc(0,0,85,0,Math.PI*2);c.fill();c.fillStyle='#292d32';c.beginPath();c.arc(0,0,76,0,Math.PI*2);c.fill();c.fillStyle='#bd3024';c.fillRect(48,-30,19,60);for(let i=0;i<10;i++){c.rotate(Math.PI/5);c.fillStyle='#a1a7ad';c.beginPath();c.moveTo(-5,15);c.lineTo(-9,77);c.lineTo(6,77);c.lineTo(7,18);c.closePath();c.fill();}c.fillStyle='#838a91';c.beginPath();c.arc(0,0,19,0,Math.PI*2);c.fill();c.fillStyle='#e5ba46';c.font='bold 15px sans-serif';c.textAlign='center';c.fillText('RACING',0,-100);c.fillText('GT SPORT',0,113);});
  this.wheelFaceMat=new T.MeshStandardMaterial({map:wheelFace,roughness:.7,metalness:.2});
  this.wheelFaceGeo=new T.CircleGeometry(.331,32);
  this.numberMats=new Map();
  this.headlamp=new T.MeshStandardMaterial({color:0xe2f2ff,emissive:0xb3dcff,emissiveIntensity:.35,roughness:.22});
  this.grille=new T.MeshStandardMaterial({color:0x111519,roughness:.83,metalness:.25});
  this.decalGeo=new T.PlaneGeometry(1,1);
  this.exhaustGeo=new T.CylinderGeometry(.076,.084,.12,12,1,true);this.exhaustGeo.rotateX(Math.PI/2);
 }
 mesh(g,m,parent,x=0,y=0,z=0,sx=1,sy=1,sz=1){
  const o=new T.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);parent.add(o);return o;
 }
 box(parent,m,x,y,z,sx,sy,sz){return this.mesh(this.boxGeo,m,parent,x,y,z,sx,sy,sz);}
 strip(left,right,y,mat,uvRate=1){
  const N=181,g=new T.BufferGeometry(),p=new Float32Array(N*6),uv=new Float32Array(N*4),ix=[];
  for(let i=0;i<N-1;i++){let k=i*2;ix.push(k,k+1,k+2,k+1,k+3,k+2);}
  g.setAttribute('position',new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage));g.setAttribute('uv',new T.BufferAttribute(uv,2).setUsage(T.DynamicDrawUsage));g.setIndex(ix);
  const m=new T.Mesh(g,mat);m.frustumCulled=false;m.receiveShadow=true;this.scene.add(m);this.strips.push({g,left,right,y,uvRate,N});
 }
 initRoad(){
  this.strips=[];this.strip(-5.6,5.6,0,this.roadMat,.28);
  for(const side of [-1,1]){
   this.strip(side*5.47-.07,side*5.47+.07,.008,this.white,.3);
   this.strip(Math.min(side*5.6,side*6.35),Math.max(side*5.6,side*6.35),.018,this.curb,.38);
   this.strip(side*2.0-.38,side*2.0+.38,.012,this.rubber,.28);
  }
  const ground=this.mesh(new T.PlaneGeometry(900,900),this.grass,this.scene,0,-.065,-150);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;
 }
 center(s,z){return .27*(s.track.offset(s.distance+z)-s.track.offset(s.distance)-s.track.slope(s.distance)*z);}
 updateRoad(s){
  const base=Math.floor(s.distance/2)*2-s.distance-24;
  for(const a of this.strips){const p=a.g.attributes.position.array,u=a.g.attributes.uv.array;
   for(let i=0;i<a.N;i++){const z=base+i*2,x=this.center(s,z),v=(s.distance+z)*a.uvRate;const k=i*6,j=i*4;
    p.set([x+a.left,a.y,-z,x+a.right,a.y,-z],k);u.set([0,v,(a.right-a.left)*.28,v],j);}
   a.g.attributes.position.needsUpdate=true;a.g.attributes.uv.needsUpdate=true;
   if(!a.g.attributes.normal){const n=new Float32Array(a.N*6);for(let i=1;i<n.length;i+=3)n[i]=1;a.g.setAttribute('normal',new T.BufferAttribute(n,3));}
  }
 }
 initScenery(){
  const foliage=new T.MeshStandardMaterial({color:0x496a30,roughness:1,flatShading:true});
  const trunk=new T.MeshStandardMaterial({color:0x554a39,roughness:1});
  const rail=new T.MeshStandardMaterial({color:0x8d9699,metalness:.45,roughness:.65});
  const concrete=new T.MeshStandardMaterial({color:0x9e9b91,roughness:.9});
  this.scenery=[];
  const add=(geo,mat,count,kind)=>{const m=new T.InstancedMesh(geo,mat,count);m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;m.receiveShadow=true;this.scene.add(m);this.scenery.push({m,count,kind});};
  add(new T.ConeGeometry(2.2,5.8,7),foliage,70,'tree');
  add(new T.CylinderGeometry(.14,.21,2.8,6),trunk,70,'trunk');
  add(this.boxGeo,rail,130,'rail');add(this.boxGeo,rail,130,'post');add(this.boxGeo,rail,130,'fence');
  add(this.boxGeo,concrete,12,'stand');
  this.dummy=new T.Object3D();
 }
 updateScenery(s){
  for(const {m,count,kind} of this.scenery){
   const tree=kind==='tree'||kind==='trunk',stand=kind==='stand',spacing=tree?11:stand?48:5;
   const start=Math.floor(s.distance/spacing)*spacing-spacing*3;
   for(let i=0;i<count;i++){const side=i%2?1:-1,abs=start+Math.floor(i/2)*spacing,z=abs-s.distance;
    const center=this.center(s,z),angle=-Math.atan((this.center(s,z+.5)-this.center(s,z-.5)));
    const d=this.dummy;d.rotation.set(0,0,0);d.scale.set(1,1,1);
    if(tree){const off=10+rand(abs+side)*9,height=.85+rand(abs+side*19)*.65;d.position.set(center+side*off,kind==='tree'?4.2*height:1.4*height,-z);d.scale.set(height,height,height);}
    else if(stand){d.position.set(center+side*16,1.9,-z);d.scale.set(9,3.8,18);d.rotation.y=angle;}
    else{d.position.set(center+side*7.0,kind==='rail'?.62:kind==='fence'?2.25:1.4,-z);d.scale.set(kind==='post'?.10:kind==='fence'?.035:.16,kind==='post'?2.8:kind==='fence'?.055:.32,kind==='post'?.10:5.1);d.rotation.y=angle;}
    d.updateMatrix();m.setMatrixAt(i,d.matrix);
   }m.instanceMatrix.needsUpdate=true;
  }
 }
 car(kind,paint,player=false){
  const g=new T.Group();g.userData.kind=kind;
  const body=new T.MeshPhysicalMaterial({color:paint,metalness:.28,roughness:.34,roughnessMap:this.flakes,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.45});
  g.userData.paint=body;const brake=new T.MeshStandardMaterial({color:0x9c101a,emissive:0xff1015,emissiveIntensity:.65,roughness:.28});g.userData.brake=brake;
  const shadow=this.mesh(new T.PlaneGeometry(2.9,5.5),new T.MeshBasicMaterial({map:this.contact,transparent:true,depthWrite:false,opacity:.85,polygonOffset:true,polygonOffsetFactor:-2}),g,0,.02,0);shadow.rotation.x=-Math.PI/2;
  if(kind==='truck'){
   this.box(g,body,0,1.3,0,2.3,2.25,6.0);this.box(g,this.metal,0,.35,3.05,2.35,.25,.15);
   this.box(g,this.black,0,1.25,3.04,2.1,1.9,.035);
   this.box(g,this.metal,0,1.25,3.07,.055,1.85,.06);
  }else{
   const race=kind==='sport';
   this.mesh(this.bodyGeo,body,g);this.mesh(this.cabinGeo,this.glass,g);
   this.mesh(this.roofGeo,body,g);
   const accent=new T.MeshPhysicalMaterial({color:0xeeeef2,metalness:.25,roughness:.32,clearcoat:1,clearcoatRoughness:.1});
   g.userData.accent=accent;
   const num=String(player?20:1+Math.floor(rand(parseInt(paint.slice(1),16)||7)*89));
   if(race){
    if(!this.numberMats.has(num)){
     const decal=texture(128,(c,n)=>{c.fillStyle='#f4f5f1';c.fillRect(0,0,n,n);c.fillStyle='#20242a';c.fillRect(0,0,n,22);c.fillStyle='#fff';c.font='bold 12px sans-serif';c.textAlign='center';c.fillText('OVERDRIVE GT',64,15);c.fillStyle='#11151a';c.font='bold 72px sans-serif';c.fillText(num,64,94);c.fillStyle='#e2b738';c.fillRect(0,111,n,17);c.fillStyle='#25282a';c.font='bold 11px sans-serif';c.fillText('GT SERIES',64,123);});
     this.numberMats.set(num,new T.MeshStandardMaterial({map:decal,roughness:.5,polygonOffset:true,polygonOffsetFactor:-1}));
    }
    const rearNumber=this.mesh(this.decalGeo,this.numberMats.get(num),g,.53,.59,2.16,.25,.25,1);
    rearNumber.rotation.y=.12;
   }
   for(const side of [-1,1]){
    // Sculpted wheel shoulders, side skirt, mirror and window pillar.
    this.box(g,body,side*.635,1.00,.27,.055,.29,.12);
    this.box(g,body,side*.79,.89,-.88,.12,.10,.28);
    this.box(g,this.carbon,side*.97,.30,0,.17,.11,2.02);
    this.box(g,body,side*.88,.96,-.61,.25,.11,.22);
    this.box(g,this.glass,side*.99,.96,-.51,.035,.075,.12);
    // Black intakes and thin, layered LED lighting at each end.
    this.box(g,this.black,side*.65,.66,2.115,.54,.145,.075);
    this.box(g,brake,side*.65,.68,2.16,.48,.063,.035);
    this.box(g,brake,side*.65,.635,2.162,.43,.023,.035);
    this.box(g,this.grille,side*.68,.46,2.12,.33,.18,.10);
    this.box(g,this.black,side*.65,.62,-2.06,.46,.15,.10);
    this.box(g,this.headlamp,side*.65,.65,-2.12,.39,.075,.04);
    this.box(g,this.grille,side*.68,.40,-2.07,.35,.18,.12);
    this.mesh(this.exhaustGeo,this.metal,g,side*.52,.37,2.20);
    this.box(g,this.black,side*.52,.37,2.16,.12,.10,.055);
    if(race){
     this.box(g,accent,side*.93,.48,.12,.06,.17,1.37);
     const sideNumber=this.mesh(this.decalGeo,this.numberMats.get(num),g,side*.957,.63,.04,.34,.34,1);
     sideNumber.rotation.y=side*Math.PI/2;
    }
   }
   this.box(g,this.grille,0,.52,2.18,.70,.20,.05);
   this.box(g,this.grille,0,.43,-2.16,.87,.22,.10);
   this.box(g,this.carbon,0,.29,-2.12,1.93,.075,.38);
   this.box(g,this.carbon,0,.29,2.03,1.91,.09,.43);
   if(race){
    this.box(g,accent,0,.48,2.13,1.55,.12,.10);
    for(let i=-3;i<=3;i++)this.box(g,this.carbon,i*.22,.27,2.12,.045,.23,.38);
    for(const side of [-1,1]){
     const mount=this.box(g,this.carbon,side*.56,1.04,1.60,.075,.48,.15);mount.rotation.x=-.18;
     this.box(g,this.carbon,side*.99,1.34,1.61,.05,.26,.48);
     for(let j=0;j<3;j++)this.box(g,this.black,side*.54,.855,-1.05-j*.15,.29,.023,.045);
    }
    const wing=this.box(g,this.carbon,0,1.34,1.61,2.03,.065,.42);wing.rotation.x=-.11;
    this.box(g,accent,0,1.34,1.81,1.98,.045,.035);
   }
  }
  for(const x of [-1,1])for(const z of [-1,1]){
   const wide=kind==='truck'?1.1:.955,axle=kind==='truck'?2.03:1.36;
   this.mesh(this.wheelGeo,this.tire,g,x*wide,.35,z*axle);
   this.mesh(this.rimGeo,this.metal,g,x*wide,.35,z*axle);
   const face=this.mesh(this.wheelFaceGeo,this.wheelFaceMat,g,x*(wide+.153),.35,z*axle);
   face.rotation.y=x*Math.PI/2;
  }
  if(kind==='truck')for(const side of [-1,1])this.box(g,brake,side*.9,.50,3.12,.30,.15,.12);
  if(player){
   const pod=new T.Group();pod.position.set(0,1.39,-.18);g.add(pod);g.userData.pod=pod;
   this.box(pod,this.black,0,.09,0,.66,.17,.51);
   this.box(pod,this.metal,0,.25,-.06,.77,.25,.65);
   const lit=new T.MeshStandardMaterial({color:0xffa237,emissive:0xff7c18,emissiveIntensity:1.3});
   for(const x of [-.20,.20]){this.box(pod,this.black,x,.25,.28,.26,.20,.06);this.box(pod,lit,x,.25,.32,.13,.06,.035);}
  }
  g.traverse(o=>{if(o.isMesh&&o!==shadow){o.castShadow=true;o.receiveShadow=true;}});
  return g;
 }
 position(g,s,d,x){const z=d-s.distance;g.position.set(this.center(s,z)+x*5.6,0,-z);g.rotation.set(0,-Math.atan(this.center(s,z+.5)-this.center(s,z-.5)),0);}
 getVehicle(i,kind,paint){
  let g=this.vehicles[i];if(!g||g.userData.kind!==kind){if(g)this.scene.remove(g);g=this.car(kind,paint);this.vehicles[i]=g;this.scene.add(g);}
  this.setCarPaint(g,paint);return g;
 }
 setCarPaint(g,paint){
  if(g.userData.lastPaint===paint)return;
  g.userData.lastPaint=paint;g.userData.paint.color.set(paint);
  const a=g.userData.accent;if(a){const c=g.userData.paint.color;const light=c.r+c.g+c.b>1.8;a.color.set(light?0x6030a0:0xf4d448);}
 }
 updateEffects(s){
  const glowMat=this.glowMat??=new T.MeshBasicMaterial({color:0xff9a38});
  for(let i=0;i<s.rockets.length;i++){let g=this.projectiles[i];if(!g){g=this.mesh(new T.SphereGeometry(.11,8,6),glowMat,this.scene);this.projectiles[i]=g;}let a=s.rockets[i];this.position(g,s,a.distance,a.x);g.position.y=1.55;g.scale.set(1,1,2.8);g.visible=true;}
  for(let i=s.rockets.length;i<this.projectiles.length;i++)this.projectiles[i].visible=false;
  for(let i=0;i<s.blasts.length;i++){
   let g=this.explosions[i];if(!g){g=new T.Group();g.userData.puffs=[];for(let j=0;j<14;j++){const o=this.mesh(new T.SphereGeometry(1,8,6),new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false}),g);g.userData.puffs.push(o);}this.scene.add(g);this.explosions[i]=g;g.userData.debris=[];for(let j=0;j<10;j++){const o=this.mesh(this.boxGeo,new T.MeshStandardMaterial({color:0x333333,roughness:.6,metalness:.35}),g);g.userData.debris.push(o);}}
   const a=s.blasts[i],p=1-a.life/(a.duration||1.6);this.position(g,s,a.distance,a.x);g.visible=true;
   g.userData.puffs.forEach((o,j)=>{const angle=j*2.4;const r=p*(1.5+rand(j)*3.5);o.position.set(Math.cos(angle)*r,.5+p*(1.5+rand(j+5)*3),Math.sin(angle)*r);o.scale.setScalar(.35+p*(1+rand(j+3)));o.material.color.set(p<.26?(j%2?0xffad38:0xffe5a1):0x56534e);o.material.opacity=(1-p)*.77;});
   g.userData.debris.forEach((o,j)=>{const a2=j*2.399,r=p*(2+rand(j+100)*6);o.position.set(Math.cos(a2)*r,Math.max(.1,.4+Math.sin(p*Math.PI)*(1+rand(j+34)*4)),Math.sin(a2)*r);o.rotation.set(p*8+j,p*6+j,p*11);o.scale.set(.12+rand(j+27)*.3,.08+rand(j+12)*.15,.18+rand(j+77)*.4);o.material.color.set(j%3===0?a.paint||'#666666':j%3===1?0x24282d:0x888888);});
  }
  for(let i=s.blasts.length;i<this.explosions.length;i++)this.explosions[i].visible=false;
 }
 makeRoadEvent(kind,species){
  const g=new T.Group(),mat=(color,glow=false)=>glow?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.85});
  const box=(m,x,y,z,sx,sy,sz)=>this.mesh(this.boxGeo,m,g,x,y,z,sx,sy,sz);
  if(kind==='pad'){
   box(mat(0x12354a),0,.025,0,2.7,.05,5);
   const blue=mat(0x33eaff,true);
   for(let i=-2;i<=2;i++){box(blue,-.43,.063,i*.85,.13,.04,1.06).rotation.y=-.65;box(blue,.43,.063,i*.85,.13,.04,1.06).rotation.y=.65;}
  }else if(kind==='jump'){
   const deck=box(mat(0x575e62),0,.60,0,3.1,.15,5.8);deck.rotation.x=.19;
   const yellow=mat(0xffc33a,true);
   for(const side of [-1,1]){const rail=box(yellow,side*1.43,.68,0,.13,.10,5.8);rail.rotation.x=.19;}
   for(let i=-1;i<=1;i++)box(yellow,i*.8,1.18,-2.70,.35,.09,.32);
  }else{
   const deer=species==='deer',scale=deer?1:.48,brown=mat(deer?0x9a6941:0x887868),dark=mat(0x39302b);
   const ell=(m,x,y,z,sx,sy,sz)=>this.mesh(new T.SphereGeometry(.5,8,6),m,g,x,y,z,sx,sy,sz);
   ell(brown,0,.86,0,.48,.57,1.28);ell(brown,0,1.12,-.48,.32,.78,.38).rotation.x=-.38;ell(brown,0,1.43,-.73,.36,.38,.54);
   for(const x of [-.17,.17]){ell(brown,x,1.68,-.69,.15,deer?.36:.65,.16);ell(dark,x*.8,1.47,-.91,.065,.065,.065);}
   g.userData.legs=[];for(const x of [-.16,.16])for(const z of [-.4,.4]){const leg=box(dark,x,.38,z,.09,.72,.10);g.userData.legs.push(leg);}
   ell(brown,0,.96,.66,.18,.20,.30);g.scale.setScalar(scale);
  }
  this.scene.add(g);return g;
 }
 updateRoadEvents(s,time){
  const used=new Set();
  for(const e of (s.roadEvents||[])){
   const ahead=e.distance-s.distance;if(ahead< -14||ahead>275||(e.kind==='pad'&&e.resolved))continue;
   const key=e.kind+':'+e.distance;used.add(key);
   let g=this.roadEventMeshes.get(key);if(!g){g=this.makeRoadEvent(e.kind,e.species);this.roadEventMeshes.set(key,g);}
   this.position(g,s,e.distance,e.x);
   if(e.kind==='animal'){
    g.rotation.y=e.side*Math.PI/2;
    g.userData.legs.forEach((leg,i)=>{leg.rotation.x=e.active&&!e.resolved?Math.sin(time*13+i*Math.PI*.75)*.52:0;});
   }
  }
  for(const [key,g] of this.roadEventMeshes)if(!used.has(key)){this.scene.remove(g);g.traverse(o=>{if(o.isMesh){o.material.dispose();if(o.geometry!==this.boxGeo)o.geometry.dispose();}});this.roadEventMeshes.delete(key);}
 }
 draw(s,time,dt){
  this.updateRoad(s);this.updateScenery(s);this.updateRoadEvents(s,time);
  this.position(this.player,s,s.distance,s.x);this.player.rotation.y+=-s.steer*.11-s.slip*.25;this.player.rotation.z=-s.steer*.045;this.player.position.y=s.jumpHeight||0;this.player.rotation.x=s.jumpPitch||0;
  this.setCarPaint(this.player,s.paint);this.player.userData.brake.emissiveIntensity=s.braking?3.5:.65;this.player.userData.pod.visible=!s.launcherHidden;
  let n=0;for(const a of [...s.traffic,...s.rivals]){if(a.distance-s.distance< -12||a.distance-s.distance>325)continue;const g=this.getVehicle(n++,a.kind,a.paint);g.visible=true;this.position(g,s,a.distance,a.x);g.userData.brake.emissiveIntensity=a.braking?3:.45;}
  for(let i=n;i<this.vehicles.length;i++)this.vehicles[i].visible=false;
  this.updateEffects(s);
  const v=clamp(s.speed/300,0,1),px=s.x*5.6,shake=Math.sin(s.distance*2.3)*v*.023;
  this.cam.position.set(px*.77,2.85+v*.18+shake+(s.jumpHeight||0)*.32,6.9+v*.55);this.cam.lookAt(px*.85+this.center(s,20)*.28,.95,-15);
  this.cam.fov=58+v*9;this.cam.updateProjectionMatrix();this.blur.uniforms.strength.value=.012*v*v+(s.boost?.012:0);
  this.composer.render();
  if(dt>0&&dt<.1){this.frameTime=this.frameTime===undefined?dt:this.frameTime*.97+dt*.03;this.qualityFrames=(this.qualityFrames||0)+1;if(this.qualityFrames%180===0&&this.frameTime>.021&&this.r.getPixelRatio()>.8){const ratio=Math.max(.8,this.r.getPixelRatio()-.15);this.r.setPixelRatio(ratio);this.composer.setPixelRatio(ratio);this.resize();}}
 }
}
