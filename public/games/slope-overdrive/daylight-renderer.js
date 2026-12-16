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
 const pos=[],idx=[],N=12;
 for(const [z,w,bottom,top] of rows){
  for(let i=0;i<N;i++){const a=i/N*Math.PI*2;pos.push(Math.cos(a)*w,(bottom+top)/2+Math.sin(a)*(top-bottom)/2,z);}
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
  this.vehicles=[];this.projectiles=[];this.explosions=[];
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
  this.bodyGeo=loft([[-2.12,.63,.31,.59],[-1.8,.92,.24,.77],[-.95,.96,.22,.84],[.5,.95,.23,.83],[1.5,.94,.25,.87],[2.04,.82,.29,.73],[2.13,.63,.36,.61]]);
  this.cabinGeo=loft([[-1.20,.71,.66,.76],[-.47,.73,.69,1.28],[.39,.73,.70,1.28],[1.34,.69,.68,.80]]);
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
  const body=new T.MeshPhysicalMaterial({color:paint,metalness:.42,roughness:.6,roughnessMap:this.flakes,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.3});
  g.userData.paint=body;const brake=new T.MeshStandardMaterial({color:0x9c101a,emissive:0xff1015,emissiveIntensity:.65,roughness:.28});g.userData.brake=brake;
  const shadow=this.mesh(new T.PlaneGeometry(2.9,5.5),new T.MeshBasicMaterial({map:this.contact,transparent:true,depthWrite:false,opacity:.85,polygonOffset:true,polygonOffsetFactor:-2}),g,0,.02,0);shadow.rotation.x=-Math.PI/2;
  if(kind==='truck'){
   this.box(g,body,0,1.3,0,2.3,2.25,6.0);this.box(g,this.metal,0,.35,3.05,2.35,.25,.15);
   this.box(g,this.black,0,1.25,3.04,2.1,1.9,.035);
   this.box(g,this.metal,0,1.25,3.07,.055,1.85,.06);
  }else{
   this.mesh(this.bodyGeo,body,g);this.mesh(this.cabinGeo,this.glass,g);
   // Roof spine and side pillars retain the glass silhouette.
   this.box(g,body,0,1.275,-.02,1.28,.055,.68);
   for(const side of [-1,1]){
    this.box(g,body,side*.70,.98,.20,.075,.34,.12);
    this.box(g,body,side*.99,.54,-.15,.16,.14,1.4);
    this.box(g,this.black,side*.91,.92,-.60,.28,.12,.19);
    this.box(g,brake,side*.61,.68,1.91,.52,.13,.14);
    this.box(g,this.metal,side*.54,.31,2.07,.19,.12,.09);
   }
   this.box(g,this.carbon,0,.32,1.99,1.59,.18,.35);
   if(kind==='sport'){
    for(const side of [-1,1])this.box(g,this.carbon,side*.61,1.01,1.53,.08,.45,.12);
    this.box(g,this.carbon,0,1.25,1.57,1.95,.085,.38);
    for(const side of [-1,1])this.box(g,this.carbon,side*.96,1.25,1.57,.055,.24,.42);
   }
  }
  for(const x of [-1,1])for(const z of [-1,1]){
   const wide=kind==='truck'?1.1:.93,axle=kind==='truck'?2.03:1.32;
   this.mesh(this.wheelGeo,this.tire,g,x*wide,.34,z*axle);
   this.mesh(this.rimGeo,this.metal,g,x*(wide+.015),.34,z*axle);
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
  g.userData.paint.color.set(paint);return g;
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
 draw(s,time,dt){
  this.updateRoad(s);this.updateScenery(s);
  this.position(this.player,s,s.distance,s.x);this.player.rotation.y+=-s.steer*.11-s.slip*.25;this.player.rotation.z=-s.steer*.045;
  this.player.userData.paint.color.set(s.paint);this.player.userData.brake.emissiveIntensity=s.braking?3.5:.65;this.player.userData.pod.visible=!s.launcherHidden;
  let n=0;for(const a of [...s.traffic,...s.rivals]){if(a.distance-s.distance< -12||a.distance-s.distance>325)continue;const g=this.getVehicle(n++,a.kind,a.paint);g.visible=true;this.position(g,s,a.distance,a.x);g.userData.brake.emissiveIntensity=a.braking?3:.45;}
  for(let i=n;i<this.vehicles.length;i++)this.vehicles[i].visible=false;
  this.updateEffects(s);
  const v=clamp(s.speed/300,0,1),px=s.x*5.6,shake=Math.sin(s.distance*2.3)*v*.023;
  this.cam.position.set(px*.77,3.2+v*.18+shake,7.7+v*.55);this.cam.lookAt(px*.85+this.center(s,20)*.28,.95,-15);
  this.cam.fov=58+v*9;this.cam.updateProjectionMatrix();this.blur.uniforms.strength.value=.012*v*v;
  this.composer.render();
  if(dt>0&&dt<.1){this.frameTime=this.frameTime===undefined?dt:this.frameTime*.97+dt*.03;this.qualityFrames=(this.qualityFrames||0)+1;if(this.qualityFrames%180===0&&this.frameTime>.021&&this.r.getPixelRatio()>.8){const ratio=Math.max(.8,this.r.getPixelRatio()-.15);this.r.setPixelRatio(ratio);this.composer.setPixelRatio(ratio);this.resize();}}
 }
}
