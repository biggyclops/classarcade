'use strict';

class CircuitRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.particles = [];
    this.glowSprites = new Map();
    this.quality = 1;
    this.frameAverage = 16.67;
    this.sprayClock = 0;
    let seed = 74281;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    this.buildings = Array.from({length: 3}, (_, layer) =>
      Array.from({length: 28}, (_, i) => ({
        x: i * 76 + random() * 30, w: 31 + random() * 83,
        h: 38 + random() * (100 + layer * 48), sign: random() > .55,
        color: ['#ee488e','#23d6eb','#efae70'][Math.floor(random()*3)],
        windows: Array.from({length: 110}, random), antenna: random() > .77
      })));
    this.rain = Array.from({length: 170}, () => [random(),random(), .3 + random()*.7]);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  resize() {
    const {clientWidth: w, clientHeight: h} = this.canvas;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(w*dpr));
    this.canvas.height = Math.max(1, Math.round(h*dpr));
    this.h = 780;
    this.w = Math.max(490, 780*w/Math.max(h,1));
  }

  polygon(color, ...p) {
    const c = this.ctx;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(p[0],p[1]);
    for (let i=2;i<p.length;i+=2) c.lineTo(p[i],p[i+1]);
    c.closePath();
    c.fill();
  }

  gradient(x,y,x2,y2,colors) {
    const g = this.ctx.createLinearGradient(x,y,x2,y2);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    return g;
  }

  glow(x,y,r,color) {
    const c = this.ctx;
    if (!(r>0)) return;
    let sprite=this.glowSprites.get(color);
    if(!sprite){
      if(this.glowSprites.size>=96) this.glowSprites.clear();
      sprite=document.createElement('canvas');sprite.width=sprite.height=96;
      const sc=sprite.getContext('2d'), g=sc.createRadialGradient(48,48,0,48,48,48);
      g.addColorStop(0,color);g.addColorStop(1,'transparent');
      sc.fillStyle=g;sc.fillRect(0,0,96,96);this.glowSprites.set(color,sprite);
    }
    c.drawImage(sprite,x-r,y-r,r*2,r*2);
  }

  backdrop(s, time) {
    const c=this.ctx, w=this.w, horizon=this.horizon;
    c.fillStyle=this.gradient(0,0,0,horizon+80,['#070b19','#101b36',s.track.sky,'#12182b']);
    c.fillRect(0,0,w,this.h);
    this.glow(w*.46,horizon-10,Math.max(w*.45,280),s.track.haze);
    if (s.track.id==='mountain') {
      this.polygon('#101c36',0,horizon,0,horizon-88,w*.12,horizon-158,w*.25,horizon-104,w*.39,horizon-162,w*.63,horizon-64,w*.81,horizon-150,w,horizon-96,w,horizon+45,0,horizon+45);
      this.polygon('#172640',0,horizon+10,0,horizon-74,w*.2,horizon-124,w*.43,horizon-30,w*.66,horizon-112,w*.78,horizon-78,w,horizon-110,w,horizon+60,0,horizon+60);
    }
    const palettes=['#132642','#102039','#0b162c'];
    const signs=['東京','高速','新宿','湾岸','夜景','入口','走行'];
    this.buildings.forEach((buildings,layer) => {
      const factor = [0.59,.84,1.18][layer];
      const baseline=horizon+[5,29,70][layer];
      const heading=s.track.slope(s.distance);
      for (const [i,b] of buildings.entries()) {
        let x=((b.x-heading*(8+layer*15)-s.x*(10+layer*28) + time*(layer+1)*.3)%2128+2128)%2128;
        x = x>w+100 ? x-2128 : x;
        if (x+b.w<0 || x>w) continue;
        if (s.track.id==='mountain' && (layer===2 || i%3!==0)) continue;
        if (s.track.id==='harbor' && layer===2 && i%3===0) continue;
        const flank=Math.min(1,Math.abs(x+b.w*.5-w*.5)/(w*.5));
        const h=b.h*factor*(layer===2?1+flank*.46:1), y=baseline-h;
        c.fillStyle=palettes[layer]; c.fillRect(x,y,b.w,h);
        c.fillStyle='#5c87b635'; c.fillRect(x,y, b.w, 2);
        c.fillStyle='#050d207d'; c.fillRect(x+b.w*.78,y,b.w*.22,h);
        if(layer>0){
          c.fillStyle='#6c9cc21b';c.fillRect(x+2,y+3,3,h-3);
          c.fillStyle='#050a1555';
          for(let floor=24;floor<h;floor+=36)c.fillRect(x,y+floor,b.w,2);
        }
        if (b.antenna) {
          c.fillStyle='#263c61'; c.fillRect(x+b.w*.53,y-13,2,13);
          c.fillStyle='#f35688'; c.fillRect(x+b.w*.53,y-14,2,2);
        }
        const cols=Math.max(2,Math.floor(b.w/(layer===2?13:9)));
        const rows=Math.floor(h/(layer===2?11:8));
        for(const warm of [false,true]){
          c.fillStyle=warm?'#ffdc9fc9':layer===0?'#81c3e06b':'#a6d9ea9c';
          c.beginPath();
          for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
            const lit=b.windows[(j*cols+k)%110];
            if(lit<.49||(lit>.92)!==warm)continue;
            c.rect(x+4+k*(b.w-8)/cols,y+7+j*(layer===2?11:8),layer===2?5:3,layer===2?3:2);
          }
          c.fill();
        }
        if (layer===2 && b.sign) {
          const sx=x+b.w*.61, sy=y+18;
          this.glow(sx+7,sy+21,36,b.color+'65');
          c.fillStyle=b.color+'bb'; c.fillRect(sx,sy,16,43);
          c.strokeStyle='#e7fdffac'; c.strokeRect(sx+.5,sy+.5,15,42);
          c.font='bold 11px sans-serif'; c.fillStyle='#fff7df';
          [...signs[i%signs.length]].forEach((char,n)=>c.fillText(char,sx+2,sy+15+n*15));
        }
      }
    });
    if (s.track.id==='harbor') {
      for(let i=0;i<3;i++){
        const x=w*(.68+i*.15)-s.x*39, y=horizon-83+i*13;
        c.strokeStyle='#447797'; c.lineWidth=2;
        c.beginPath();c.moveTo(x-15,horizon+28);c.lineTo(x,y);c.lineTo(x+67,y);c.lineTo(x+55,y+42);c.moveTo(x,y);c.lineTo(x+16,horizon+28);c.stroke();
        this.glow(x+67,y,10,'#ff4880c0');
      }
    }
  }

  projection(s, z) {
    const scale=21/z, road=Math.max(390,this.w*.39)*scale;
    const curve=s.track.offset(s.distance+z)-s.track.offset(s.distance)-s.track.slope(s.distance)*z;
    return {
      x:this.w*.5-(s.x*.72)*road+curve*scale*1.85,
      y:this.horizon+scale*246,
      road,scale,bank:Math.max(-.105,Math.min(.105,curve/z/27))
    };
  }

  edge(p, lane, height=0) {
    return [p.x+p.road*lane,p.y+p.road*p.bank*lane-height*p.scale];
  }

  ribbon(color,a,b,left,right,lift=0,top=lift) {
    this.polygon(color,...this.edge(a,left,lift),...this.edge(a,right,top),...this.edge(b,right,top),...this.edge(b,left,lift));
  }

  road(s) {
    const c=this.ctx;
    const first=Math.floor((s.distance+9)/4)*4;
    const last=first+380;
    let b=this.projection(s,last-s.distance+4);
    for(let at=last;at>=first;at-=4){
      const near=at-s.distance;
      const a=this.projection(s,near);
      const stripe=Math.floor(at/4);
      const detailed=near<110+this.quality*65;
      
      this.ribbon(stripe%2===0?'#161e34':'#172035',a,b,-1,1);
      if(near<155){
        this.ribbon('#0b13252a',a,b,-.76,-.57);
        this.ribbon('#0b13252a',a,b,.57,.76);
        if(stripe%2===0&&this.quality>.6){
          const grain=Math.sin(stripe*32.17)*.83;
          this.ribbon('#a2bed517',a,b,grain,grain+.027);
        }
        if(stripe%5===0){
          const lane=Math.sin(stripe*3.71)*.7;
          this.ribbon('#83b7dc22',a,b,lane-.065,lane+.065);
        }
      }
      for (const side of [-1,1]) {
        const left=Math.min(side,side*1.1),right=Math.max(side,side*1.1);
        this.ribbon('#172941',a,b,left,right,64);
        this.polygon(stripe%7===0?'#263f5b':'#20344e',...this.edge(a,side),...this.edge(b,side),...this.edge(b,side,64),...this.edge(a,side,64));
        for(const [height,color] of (detailed?[[3,'#c639c8'],[10,'#39effa'],[56,'#72c5e6']]:[[10,'#39effa']])){
          this.polygon(color,...this.edge(a,side,height),...this.edge(b,side,height),...this.edge(b,side,height+1.6),...this.edge(a,side,height+1.6));
        }
        const cyan=side<0?'#36e5fc':'#e84cce';
        if(detailed)this.ribbon(side<0?'#297f9438':'#a02b8250',a,b,Math.min(side*.78,side*.96),Math.max(side*.78,side*.96));
        this.ribbon(cyan,a,b,Math.min(side*.986,side*.951),Math.max(side*.986,side*.951));
      }
      for(const lane of [-.333,.333]){
        if(detailed)this.ribbon('#2c83ac33',a,b,lane-.035,lane+.035);
        if(stripe%6<3) {
          this.ribbon('#51d5e6bd',a,b,lane-.009,lane+.009);
          if(detailed)this.ribbon('#c650bb83',a,b,lane+.015,lane+.023);
        }
      }
      if(stripe%12===0) {
        const side=stripe%24===0?-1:1;
        const [x,y]=this.edge(a,side,52), k=a.scale;
        c.strokeStyle='#4d7392';c.lineWidth=Math.max(1,4*k);
        c.beginPath();c.moveTo(x,y);c.lineTo(x,y-174*k);c.lineTo(x-side*63*k,y-180*k);c.stroke();
        const lx=x-side*66*k,ly=y-180*k;
        this.glow(lx,ly,57*k,'#fff1af8f');
        this.ribbon('#c6c6912b',a,b,side*.68-.11,side*.68+.11);
        c.fillStyle='#fff4c7';c.fillRect(lx-14*k,ly-3*k,28*k,5*k);
      }
      b=a;
    }
  }

  vehicle(x,y,size,paint,kind,roll,boost,brake,time,yaw=0,launcher=false) {
    const c=this.ctx,p=this.polygon.bind(this);
    c.save();c.translate(x,y);c.scale(size,size);c.rotate(roll);
    c.save();c.scale(1,.22);this.glow(0,12,126,'#020510c8');c.restore();
    c.fillStyle='#0307118a';c.beginPath();c.ellipse(0,3,98,10,0,0,Math.PI*2);c.fill();
    if(kind==='truck'){
      p('#09101e',-83,-113,83,-113,76,6,-75,6);
      p(this.gradient(0,-144,0,-14,['#5a6884','#2c3c54','#131d31']),-84,-143,77,-143,82,-18,-86,-18);
      c.strokeStyle='#8496af';c.lineWidth=2;c.strokeRect(-78,-137,152,112);c.fillStyle='#7488a0';c.fillRect(-3,-137,3,112);c.fillRect(-70,-58,134,4);
      c.fillStyle='#49556a';c.fillRect(-87,-19,171,13);
      for(const dx of [-69,65]) {this.glow(dx,-14,27,'#ff284f8f');c.fillStyle='#ff5549';c.fillRect(dx-9,-17,18,7);}
      c.restore();return;
    }
    const sport=kind==='sport';
    const face=1-Math.abs(yaw)*.23;
    const shift=yaw*96;
    const silver='rgba(180,243,255,.82)';
    for(const dx of [-80,80]){
      c.fillStyle='#070b16';c.beginPath();c.ellipse(dx,-9,18,25,0,0,Math.PI*2);c.fill();
      c.fillStyle='#273e58';c.beginPath();c.ellipse(dx+yaw*9,-10,Math.abs(yaw)*10+4,18,0,0,Math.PI*2);c.fill();
    }
    c.scale(face,1);
    if(Math.abs(yaw)>.06){
      const side=Math.sign(yaw), extent=Math.abs(yaw)*118;
      const front=side*(92+extent), wheelX=front-side*10;
      p(this.gradient(0,-89,0,-14,['#75e4ff',paint,'#102447']),
        side*63,-72,front-side*17,-88,front,-71,front,-49,side*92,-9,side*86,-22);
      p('#0d2139',side*60,-68,front-side*21,-84,front-side*29,-72,side*75,-56);
      p('#63cbe8',side*85,-42,front,-61,front,-57,side*86,-39);
      c.fillStyle='#080e1c';
      c.beginPath();c.ellipse(wheelX,-52,8+extent*.12,16,0,0,Math.PI*2);c.fill();
      c.strokeStyle='#7092aa';c.lineWidth=1.5;
      c.beginPath();c.ellipse(wheelX,-52,4+extent*.075,10,0,0,Math.PI*2);c.stroke();
    }
    const body=this.gradient(0,-106,0,0,[silver,paint,'#142a49','#0b1429']);
    p(body,-100,-20,-103,-51,-78+shift*.28,-65,-53+shift,-103,38+shift,-104,74+shift*.47,-67,100,-51,101,-24,83,-4,-84,-3);
    p(this.gradient(0,-101,0,-61,['#112d4d','#0a1429','#1c4161']),-51+shift,-97,34+shift,-98,57+shift*.6,-66,-74+shift*.42,-65);
    p('#48779880',-48+shift,-94,27+shift,-95,13+shift*.7,-88,-54+shift*.8,-76);
    p('#9df7ffb3',-95,-49,-75,-54,74,-54,98,-48,70,-50,-70,-50);
    p('#0b1629',-94,-43,95,-43,89,-19,-88,-18);
    p('#3d5c81',-93,-22,91,-22,84,-13,-85,-12);
    p('#092039',-80,-7,80,-7,72,1,-71,1);
    p('#759dbb35',-99,-49,-74,-61,-60,-60,-82,-47);
    p('#759dbb35',98,-49,74,-61,60,-60,82,-47);
    p('#8bd0ee30',-51+shift,-97,34+shift,-98,28+shift,-95,-48+shift,-94);
    c.fillStyle='#0a1423';c.fillRect(-39,-26,78,8);
    c.fillStyle='#56718b';for(let i=-34;i<35;i+=8)c.fillRect(i,-24,4,3);
    c.fillStyle='#b8d5df';c.fillRect(-16,-21,32,10);
    c.fillStyle='#27465f';c.fillRect(-13,-18,26,2);
    if(sport) {
      p('#131b30',-77,-65,-69,-49,-61,-49,-65,-65,64,-65,58,-49,67,-49,76,-65);
      p(this.gradient(0,-76,0,-63,['#a8ecff','#334968','#0a1327']),-105,-76,92,-76,104,-66,-101,-66);
    }
    for(const side of [-1,1]){
      const dx=side*71;
      this.glow(dx,-33,brake?45:32,brake?'#ff3333bb':'#ff205981');
      if(sport) {
        for(const light of [dx-9,dx+9]){
          c.fillStyle=brake?'#ff895c':'#ff494c';c.beginPath();c.arc(light,-33,7.5,0,Math.PI*2);c.fill();
          c.fillStyle='#a71d43';c.beginPath();c.arc(light,-33,4.1,0,Math.PI*2);c.fill();
        }
      }else{
        c.fillStyle=brake?'#ffac77':'#ff5362';c.fillRect(dx-14,-37,28,8);
      }
      const exhaust=side*62;
      c.fillStyle='#8599ad';c.fillRect(exhaust-9,-7,18,7);
      if(boost){
        const length=34+17*Math.sin(time*64+side);
        this.glow(exhaust,8,47,'#00baffaa');
        p('#00b9ff8c',exhaust-15,-3,exhaust+15,-3,exhaust+9,13,exhaust-side*9,length);
        p('#9cfbff',exhaust-9,-1,exhaust+8,-1,exhaust+4,8,exhaust-side*5,length*.72);
        p('#ffffff',exhaust-5,0,exhaust+5,0,exhaust-1,length*.46);
      }
    }
    if(launcher){
      // High-contrast arcade rocket pod, visibly above the roof silhouette.
      c.save();c.translate(shift*.95,-104);
      c.lineJoin='round';
      p('#101925',-34,8,34,8,25,-8,-25,-8);
      c.strokeStyle='#9bbbd0';c.lineWidth=2;c.strokeRect(-19,-9,38,12);
      p('#111b29',-40,-9,40,-9,34,-48,-34,-48);
      p('#859cac',-34,-48,34,-48,26,-61,-26,-61);
      p(this.gradient(0,-48,0,-9,['#7697b2','#344c65','#172b40']),-38,-46,38,-46,38,-12,-38,-12);
      c.strokeStyle='#c2dfed';c.lineWidth=2.5;c.strokeRect(-38,-46,76,34);
      for(const dx of [-20,20]){
        c.fillStyle='#101925';c.beginPath();c.arc(dx,-30,13,0,Math.PI*2);c.fill();
        c.strokeStyle='#b8d4e3';c.lineWidth=2;c.stroke();
        this.glow(dx,-30,12,'#ff9b4970');
        c.fillStyle='#ffc16b';c.beginPath();c.arc(dx,-30,4,0,Math.PI*2);c.fill();
      }
      c.fillStyle='#ffd18a';c.fillRect(-10,-56,20,4);
      c.restore();
    }
    c.restore();
  }

  effects(s,x,y,size,dt) {
    const c=this.ctx;
    this.sprayClock+=dt;
    if(dt>0&&this.sprayClock>(s.drift?.025:.065)/this.quality){
      this.sprayClock=0;
      if(s.speed>45&&this.particles.length<100)for(const side of [-1,1]){
        this.particles.push({x:x+side*82*size,y:y-5,vx:side*(s.drift?36:12)+(Math.random()-.5)*32,vy:55+s.speed*.18,life:s.drift?.55+Math.random()*.3:.35+Math.random()*.18,r:5+Math.random()*9});
      }
    }
    this.particles=this.particles.filter(p=>p.life>0);
    for(const p of this.particles){
      p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=dt*44;
      c.globalAlpha=Math.min(.46,Math.max(0,p.life*.68));
      this.glow(p.x,p.y,p.r,'#d9eaff');
      this.glow(p.x-p.r*.26,p.y+p.r*.22,p.r*.68,'#a9c7e2');
    }
    c.globalAlpha=1;
  }

  draw(s,time,dt) {
    const c=this.ctx,w=this.w,h=this.h;
    if(dt>0){
      this.frameAverage=this.frameAverage*.96+Math.min(100,dt*1000)*.04;
      if(this.frameAverage>20)this.quality=Math.max(.55,this.quality-.006);
      else if(this.frameAverage<17.5)this.quality=Math.min(1,this.quality+.003);
    }
    this.horizon=h*.425;
    c.setTransform(this.canvas.width/w,0,0,this.canvas.height/h,0,0);
    this.backdrop(s,time);
    this.road(s);
    // Low-contrast horizon haze, reused from the glow sprite cache.
    c.save();c.globalAlpha=.48;this.glow(w*.5,this.horizon+16,w*.40,'#8aafcd32');c.restore();
    for(const e of [...(s.roadEvents||[])].sort((a,b)=>b.distance-a.distance)){
      const z=e.distance-s.distance+25;
      if(z<19||z>=375||(e.kind==='pad'&&e.resolved))continue;
      const p=this.projection(s,z),[x,y]=this.edge(p,e.x),k=p.scale;
      if(e.kind==='pad'){
        this.ribbon('#17c9e9',this.projection(s,z+3),this.projection(s,z-3),e.x-.24,e.x+.24);
        for(let i=-1;i<=1;i++)this.ribbon('#aefaff',this.projection(s,z+i*1.6+.25),this.projection(s,z+i*1.6-.25),e.x-.18,e.x+.18);
      }else if(e.kind==='jump'){
        this.ribbon('#777e84',this.projection(s,z+3),this.projection(s,z-3),e.x-.25,e.x+.25);
        this.polygon('#eac33d',x-22*k,y,x-22*k,y-11*k,x+22*k,y-11*k,x+22*k,y);
        this.polygon('#48535b',x-20*k,y,x-20*k,y-9*k,x+20*k,y-9*k,x+20*k,y);
      }else{
        const a=e.species==='deer'?k:k*.55;
        c.save();c.translate(x,y);c.scale(e.side,1);c.fillStyle='#96714e';
        c.beginPath();c.ellipse(0,-19*a,20*a,9*a,0,0,Math.PI*2);c.fill();
        c.fillRect(-18*a,-34*a,8*a,18*a);c.beginPath();c.ellipse(-20*a,-34*a,8*a,5*a,0,0,Math.PI*2);c.fill();
        this.polygon('#96714e',-23*a,-37*a,-25*a,-48*a,-17*a,-39*a);
        c.strokeStyle='#614931';c.lineWidth=Math.max(.7,3*a);
        for(const j of [-12,11]){c.beginPath();c.moveTo(j*a,-14*a);c.lineTo((j+Math.sin(time*13+j)*5)*a,0);c.stroke();}
        c.restore();
      }
    }
    const vehicles=[...s.traffic,...s.rivals]
      .map(car=>({car,z:car.distance-s.distance+25}))
      .filter(({z})=>z>=14&&z<375)
      .sort((a,b)=>b.z-a.z);
    for(const {car,z} of vehicles){
      const p=this.projection(s,z);
      const [x,y]=this.edge(p,car.x);
      const size=p.scale*(car.kind==='truck'?.91:.84);
      this.glow(x,y+4,48*p.scale,'#f7375b4e');
      this.ribbon('#ff39562a',p,this.projection(s,z-3),car.x-.13,car.x+.13);
      this.vehicle(x,y,size,car.paint,car.kind,p.bank*.4,false,car.braking,time);
    }
    // Player and traffic share the exact same depth projection and car scale.
    const playerProjection=this.projection(s,25);
    const [playerX,baseY]=this.edge(playerProjection,s.x);
    const playerY=Math.min(h-88,baseY+105)-(s.jumpHeight||0)*31*playerProjection.scale;
    const size=playerProjection.scale*.84;
    this.glow(playerX,playerY,130*size,s.boost?'#00eaff6d':'#16aaff39');
    this.vehicle(playerX,playerY,size,s.paint,'sport',s.steer*.075+s.slip*.032,s.boost,s.braking,time,s.slip*.52+s.steer*.23,!s.launcherHidden);
    for(const rocket of (s.rockets||[])){
      const z=rocket.distance-s.distance+25;
      if(z<14||z>=375)continue;
      const q=this.projection(s,z);
      const [rx,ry]=this.edge(q,rocket.x,74);
      const blend=Math.min(1,rocket.age/.17);
      const x=playerX+(rx-playerX)*blend;
      const y=playerY-158*size+(ry-(playerY-158*size))*blend;
      const k=Math.max(.45,q.scale);
      this.glow(x,y,22*k,'#ff8f39c0');
      this.polygon('#ff743e',x-4*k,y+1,x+4*k,y+1,x,y+26*k);
      this.polygon('#fff3b5',x-2*k,y,x+2*k,y,x,y+17*k);
      c.fillStyle='#d8eefb';c.fillRect(x-3*k,y-8*k,6*k,9*k);
    }
    for(const blast of (s.blasts||[])){
      const z=blast.distance-s.distance+25;
      if(z<14||z>=375)continue;
      const q=this.projection(s,z),[x,y]=this.edge(q,blast.x,35);
      const age=Math.max(0,(blast.duration||1.6)-blast.life), t=Math.min(1,age/(blast.duration||1.6)), k=q.scale;
      const radius=(20+Math.min(age,.48)*155)*k;
      c.save();
      c.globalAlpha=Math.max(0,1-age/.48);
      this.glow(x,y,radius*1.5,'#ff682ddb');
      this.glow(x,y,radius*.55,'#fff4a8');
      // Stable debris trajectories and expanding smoke, no per-frame random flicker.
      for(let i=0;i<Math.floor(9*this.quality);i++){
        const a=i*2.399+blast.distance*.13;
        const r=(14+age*39+i*3)*k;
        c.globalAlpha=(1-t)*.72;
        this.glow(x+Math.cos(a)*r,y-((age*35)+Math.sin(a)*r*.5/k)*k,(22+age*43)*k,i%2?'#77838c8f':'#28313dc9');
      }
      for(let i=0;i<Math.floor(14*this.quality);i++){
        const a=i*2.399+blast.distance*.19, v=45+(i%7)*17;
        const px=x+Math.cos(a)*v*age*k, py=y-(25+Math.abs(Math.sin(a))*95)*age*k+64*age*age*k;
        c.globalAlpha=(1-t)*.95;c.save();c.translate(px,py);c.rotate(a+age*(3+i%4));
        if(i%4===0){
          c.fillStyle='#101724';c.beginPath();c.arc(0,0,9*k,0,Math.PI*2);c.fill();
          c.strokeStyle='#9caab5';c.lineWidth=Math.max(.7,2*k);c.beginPath();c.arc(0,0,4*k,0,Math.PI*2);c.stroke();
        }else{
          c.fillStyle=i%3===0?'#b6c3d1':blast.paint||'#677e98';c.fillRect(-7*k,-3*k,14*k,6*k);
          c.fillStyle='#d1e9f04c';c.fillRect(-7*k,-3*k,14*k,1.5*k);
        }
        c.restore();
        if(age<.55){c.globalAlpha=1-age/.55;this.glow(px,py,5*k,'#ffb966d0');}
      }
      c.restore();
    }
    this.effects(s,playerX,playerY,size,dt);
    c.lineWidth=1.15;
    for(let layer=0;layer<3;layer++){
      c.strokeStyle=['#9bb9e126','#aecaf342','#c2dbff62'][layer];
      c.beginPath();
      for(let i=layer;i<Math.floor(this.rain.length*this.quality);i+=3){
        const [rx,ry,k]=this.rain[i];
        const x=((rx*w-time*(85+60*k)-s.steer*18)%(w+80)+(w+80))%(w+80);
        const y=((ry*h+time*(420+590*k))%h+h)%h;
        c.moveTo(x,y);c.lineTo(x-11*k,y+36*k);
      }
      c.stroke();
    }
    // Screen-space vignette helps the bright cars and wet road read consistently.
    c.save();c.translate(w/2,h/2);c.scale(w/h,1);this.glow(0,0,h*.64,'#192e4610');c.restore();
    if(s.hitFlash>0){
      c.strokeStyle='rgba(255,48,85,'+Math.min(.75,s.hitFlash*2)+')';c.lineWidth=12;c.strokeRect(4,4,w-8,h-8);
    }
  }
}

window.CircuitRenderer = CircuitRenderer;
