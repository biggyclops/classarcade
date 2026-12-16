'use strict';

(() => {
  const cars = [
    {name:'Apex R34',note:'Balanced grip',paint:'#268cff',speed:244,accel:36,handling:1.03,armor:1},
    {name:'Vortex RX',note:'Quick transitions',paint:'#ff426f',speed:236,accel:44,handling:1.29,armor:.87},
    {name:'Raijin ZR',note:'High top speed',paint:'#ffc34c',speed:257,accel:30,handling:.88,armor:1.16}
  ];

  function track(id,name,note,length,sky,haze,a,p,b,q,phase) {
    return {
      id,name,note,length,sky,haze,
      offset:d=>a*Math.sin(d/p+phase)+b*Math.sin(d/q),
      slope:d=>a/p*Math.cos(d/p+phase)+b/q*Math.cos(d/q)
    };
  }

  const tracks = [
    track('tokyo','Tokyo Expressway','Fast sweepers · 3.0 km',3000,'#184667','#29a8ef62',150,116,29,48,1.2),
    track('harbor','Neon Harbor','Open straights · 3.5 km',3500,'#253f68','#a42df36b',124,170,44,68,.3),
    track('mountain','Mountain Touge','Tight S-bends · 2.8 km',2800,'#274764','#65b8e75c',143,80,28,37,1.4)
  ];

  const $=id=>document.getElementById(id);
  let renderer=new CircuitRenderer($('scene'));
  // Keep the original renderer live until the optional WebGL renderer is ready.
  import('./daylight-renderer.js?v=road-events1').then(({DaylightRenderer})=>{
    const previous=$('scene'),next=previous.cloneNode(false);
    previous.replaceWith(next);
    try {
      renderer=new DaylightRenderer(next);
      next.dataset.renderer='webgl-daylight';
      next.setAttribute('aria-label','Daylight 3D racing circuit');
    } catch(error) {
      next.replaceWith(previous);
      console.warn('WebGL unavailable; using original renderer.',error);
    }
  }).catch(error=>console.warn('Daylight renderer unavailable; using original renderer.',error));
  const audio=new CircuitAudio();
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const ord=['1st','2nd','3rd','4th'];
  const lanes=[-.62,0,.62];
  const keys=new Set(), pointers=new Map();
  const touchMode=matchMedia('(any-pointer: coarse), (max-width: 640px)');
  let carIndex=0,trackIndex=0,mode='title',state,muted=false;
  let records={};
  try { records=JSON.parse(localStorage.getItem('midnight-circuit-records-v1'))||{}; } catch {}
  const number=n=>Math.floor(n).toLocaleString('en-US');

  function makeState(preview=false) {
    const car=cars[carIndex];
    const route=tracks[trackIndex];
    const rivals=[
      {x:-.60,distance:22,paint:'#eb3953',top:222,phase:1},
      {x:0,distance:16,paint:'#dbeaff',top:230,phase:3},
      {x:.60,distance:10,paint:'#ffcc59',top:237,phase:6}
    ].map(rival=>({...rival,baseLane:rival.x,speed:preview?rival.top:0,kind:'sport',finished:false,avoidLane:rival.x,nextLaneCheck:0}));
    return {
      track:route,car,rivals,paint:car.paint,x:0,steer:0,slip:0,distance:0,speed:preview?145:0,
      slipScore:0,drift:false,boost:false,braking:false,health:100,nitro:60,score:0,combo:1,
      elapsed:0,countdown:3,go:0,hitFlash:0,immune:0,nearMisses:0,peakCombo:1,
      alert:'',alertTime:0,nextTraffic:245,rockets:[],blasts:[],rocketCooldown:0,cleared:0,launcherHidden:false,rocketTapPending:false,rocketTapAge:0,
      roadEvents:preview?[]:makeRoadEvents(route),padBoost:0,padsHit:0,jumpTime:0,jumpHeight:0,jumpPitch:0,jumps:0,wildlifeAvoided:0,
      traffic:[makeTraffic(92,.62,'truck'),makeTraffic(61,-.62,'sedan'),makeTraffic(168,0,'sedan')]
    };
  }

  // Each race gets a fresh, spaced layout. Events are cosmetic and gameplay
  // objects, not traffic: rockets cannot target wildlife.
  function makeRoadEvents(route){
    const events=[];
    const add=(kind,first,min,max)=>{
      for(let d=first+Math.random()*85;d<route.length-135;d+=min+Math.random()*(max-min)){
        if(events.some(e=>Math.abs(e.distance-d)<85))continue;
        const side=Math.random()<.5?-1:1;
        events.push({kind,distance:d,x:kind==='animal'?side*1.35:lanes[Math.floor(Math.random()*lanes.length)],
          side,age:0,active:false,resolved:false,warned:false,
          species:route.id==='mountain'?'deer':Math.random()<.5?'rabbit':'cat'});
      }
    };
    add('animal',660,550,820);
    add('jump',420,470,650);
    add('pad',185,235,350);
    return events.sort((a,b)=>a.distance-b.distance);
  }

  function roadEventStep(s,dt,previousDistance){
    if(s.jumpTime>0){
      s.jumpTime=Math.max(0,s.jumpTime-dt);
      const t=1-s.jumpTime/1.25;
      s.jumpHeight=Math.sin(Math.PI*t)*2.15;
      s.jumpPitch=Math.cos(Math.PI*t)*.18;
      if(s.jumpTime===0){
        s.jumpHeight=0;s.jumpPitch=0;s.score+=850;s.jumps++;
        flash('CLEAN LANDING +850');audio.cue(490,.1);
      }
    }
    for(const e of s.roadEvents){
      const ahead=e.distance-s.distance;
      if(e.kind==='animal'&&!e.resolved){
        if(ahead<155&&!e.active&&ahead>0){
          e.active=true;flash('WILDLIFE CROSSING · BRAKE');audio.cue(310,.15);
        }
        if(e.active){
          e.age+=dt;e.x=e.side*(1.35-2.7*Math.min(1,e.age/3.5));
        }
      }else if(!e.resolved&&!e.warned&&ahead<105&&ahead>0){
        e.warned=true;flash(e.kind==='jump'?'STUNT RAMP AHEAD':'BOOST PAD AHEAD');
      }
      if(e.resolved||previousDistance>e.distance||s.distance<e.distance)continue;
      e.resolved=true;
      const lateral=Math.abs(s.x-e.x);
      if(e.kind==='pad'&&lateral<.30&&s.jumpHeight<.3){
        s.padBoost=3;s.nitro=Math.min(100,s.nitro+20);s.padsHit++;s.score+=400;
        flash('BOOST PAD +400');audio.cue(780,.12);
      }else if(e.kind==='jump'&&lateral<.31&&s.speed>=90&&s.jumpTime<=0){
        s.jumpTime=1.25;s.jumpHeight=.02;s.jumpPitch=.18;flash('AIRBORNE');audio.cue(520,.15);
      }else if(e.kind==='animal'&&e.active&&Math.abs(e.x)<1.08&&s.jumpHeight<.8){
        if(lateral<.29){
          // Animal escapes; the driver's evasive braking is the penalty.
          e.x=e.side*-1.35;s.speed*=.55;s.combo=1;
          flash('EMERGENCY BRAKE · WILDLIFE SAFE');audio.cue(200,.12);
        }else if(lateral<.65||s.braking||s.speed<90){
          s.wildlifeAvoided++;s.score+=500;flash('WILDLIFE AVOIDED +500');audio.cue(670,.1);
        }
      }
    }
  }

  function makeTraffic(distance,x,kind){
    const colors=['#526482','#703a57','#345b5d','#787a95'];
    return {distance,x,kind,speed:kind==='truck'?88+Math.random()*14:106+Math.random()*25,
      paint:colors[Math.floor(Math.random()*colors.length)],resolved:false,hit:false};
  }

  function clearInput(){
    keys.clear();
    pointers.clear();
    if(state){state.rocketTapPending=false;state.rocketTapAge=0;}
    document.querySelectorAll('#touch .active').forEach(button=>button.classList.remove('active'));
  }

  function show(screen){
    mode=screen;
    for(const id of ['title','select','paused','results']) $(id).hidden=id!==screen;
    const racing=screen==='race';
    $('hud').hidden=!racing;
    $('touch').hidden=!racing||!touchMode.matches;
    $('pause').hidden=!racing;
    document.body.classList.toggle('racing',racing);
    clearInput();
    const focus={title:'garage',select:'start',paused:'resume',results:'retry'}[screen];
    if(focus) $(focus).focus({preventScroll:true});
    if(screen==='title') {
      const best=Math.max(0,...Object.values(records).map(record=>record.score||0));
      $('title-best').textContent=best?'Career high score · '+number(best):'';
    }
    audio.update(0,false,false,false);
  }

  function setup(){
    state=makeState(true);
    renderer.particles.length=0;
    show('select');
  }

  function start(){
    audio.start();
    audio.cue(330);
    state=makeState();
    renderer.particles.length=0;
    show('race');
    accumulator=0;
    hud();
  }

  function renderChoices(items,target,selected,choose){
    const group=$(target);
    items.forEach((item,i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.setAttribute('aria-pressed',String(i===selected));
      if(item.paint){
        const swatch=document.createElement('span');
        swatch.className='swatch';
        swatch.style.setProperty('--paint',item.paint);
        button.append(swatch);
      }
      button.append(item.name);
      const description=document.createElement('small');
      description.textContent=item.note;
      button.append(description);
      button.addEventListener('click',()=>{
        choose(i);
        for(const peer of group.children)peer.setAttribute('aria-pressed',String(peer===button));
        state=makeState(true);
      });
      group.append(button);
    });
  }

  function flash(message){
    state.alert=message;
    state.alertTime=1.2;
  }

  function damage(points,message){
    const s=state;
    if(s.immune>0) return;
    s.immune=.67;
    s.hitFlash=.35;
    s.health=Math.max(0,s.health-points/s.car.armor);
    s.speed*=.71;
    s.combo=1;
    s.slipScore=0;
    flash(message);
    audio.impact();
  }

  function raceAI(s,dt) {
    for(const rival of s.rivals){
      if(rival.finished) continue;
      const curve=Math.abs(s.track.slope(rival.distance+55)-s.track.slope(rival.distance));
      const target=rival.top-curve*12+Math.sin(s.elapsed*.59+rival.phase)*9;
      rival.speed=Math.min(target,rival.speed+dt*36);
      rival.distance+=rival.speed/3.6*dt;
      rival.finished=rival.distance>=s.track.length;
      rival.nextLaneCheck-=dt;
      if(rival.nextLaneCheck<=0){
        rival.nextLaneCheck=.42;
        const occupied=x=>s.traffic.some(t=>t.distance-rival.distance>0&&t.distance-rival.distance<48&&Math.abs(t.x-x)<.31);
        const choices=[rival.baseLane,...lanes.filter(x=>x!==rival.baseLane)];
        rival.avoidLane=choices.find(x=>!occupied(x))??rival.baseLane;
      }
      const lane=rival.avoidLane+Math.sin(s.elapsed*.8+rival.phase)*.083;
      rival.x+=(lane-rival.x)*Math.min(1,dt*1.5);
      if(rival.finished) continue;
      if(s.jumpHeight<1.35&&s.immune<=0&&Math.abs(rival.distance-s.distance)<4.8&&Math.abs(rival.x-s.x)<.20){
        damage(6,'RIVAL CONTACT');
        rival.speed*=.87;
        rival.nextLaneCheck=Math.max(rival.nextLaneCheck,.4);
        rival.avoidLane=lanes.reduce((best,x)=>Math.abs(x-s.x)>Math.abs(best-s.x)?x:best,0);
      }
    }
  }

  function trafficStep(s,dt,previousDistance){
    while(s.distance+385>s.nextTraffic&&s.nextTraffic<s.track.length-32){
      const kind=Math.random()<.28?'truck':'sedan';
      const lane=lanes[Math.floor(Math.random()*lanes.length)];
      s.traffic.push(makeTraffic(s.nextTraffic,lane,kind));
      s.nextTraffic+=76+Math.random()*55;
    }
    for(const car of s.traffic){
      const before=car.distance-previousDistance;
      car.distance+=car.speed*dt/3.6;
      const after=car.distance-s.distance;
      const lateral=Math.abs(s.x-car.x);
      const hitWidth=car.kind==='truck'?.245:.215;
      if((car.kind==='truck'||s.jumpHeight<1.35)&&!car.hit&&Math.abs(after)<(car.kind==='truck'?7:5)&&lateral<hitWidth&&s.immune<=0){
        car.hit=true;
        car.speed*=.55;
        damage(car.kind==='truck'?19:14,car.kind==='truck'?'TRUCK IMPACT':'TRAFFIC IMPACT');
      }
      if(!car.resolved&&after< -6){
        car.resolved=true;
        if(!car.hit&&before>=-6&&lateral>=hitWidth&&lateral<hitWidth+.2&&s.speed>125){
          s.nearMisses++;
          s.score+=1250*s.combo;
          s.nitro=Math.min(100,s.nitro+13);
          flash('NEAR MISS +'+number(1250*s.combo));
          audio.cue(640,.09);
        }
      }
    }
    s.traffic=s.traffic.filter(car=>car.distance>s.distance-44);
  }

  const held=(...codes)=>codes.some(code=>keys.has(code)||[...pointers.values()].some(button=>button.dataset.key===code));

  function rocketTap(){
    if(!state||mode!=='race'||state.countdown>0)return;
    const s=state;
    if(s.rocketTapPending&&s.rocketTapAge<=.28){
      s.rocketTapPending=false;s.rocketTapAge=0;s.launcherHidden=!s.launcherHidden;
      flash(s.launcherHidden?'LAUNCHER RETRACTED':'LAUNCHER DEPLOYED');
    }else{s.rocketTapPending=true;s.rocketTapAge=0;}
  }

  // Arcade-only projectiles; traffic obstacles are removed on impact.
  function rocketStep(s,dt){
    s.rocketCooldown=Math.max(0,s.rocketCooldown-dt);
    for(const b of s.blasts) b.life-=dt;
    s.blasts=s.blasts.filter(b=>b.life>0);
    if(s.rocketTapPending){
      s.rocketTapAge+=dt;
      if(s.rocketTapAge>.28){
        s.rocketTapPending=false;s.rocketTapAge=0;
        if(!s.launcherHidden&&s.rocketCooldown<=0){
          s.rocketCooldown=.85;
          s.rockets.push({x:s.x,distance:s.distance+3,age:0,life:1.8});
          audio.cue(180,.13);
        }
      }
    }
    for(const rocket of s.rockets){
      const previous=rocket.distance;
      rocket.age+=dt;
      rocket.life-=dt;
      rocket.distance+=180*dt;
      const hit=s.traffic.filter(car=>!car.destroyed&&car.distance>=s.distance&&Math.abs(car.x-rocket.x)<.24&&car.distance>=previous-3&&car.distance<=rocket.distance+3).sort((a,b)=>a.distance-b.distance)[0];
      if(hit){
        hit.destroyed=true;
        rocket.life=0;
        s.blasts.push({x:hit.x,distance:hit.distance,paint:hit.paint,life:1.6,duration:1.6});
        s.cleared++;
        s.score+=750;
        flash('TRAFFIC CLEARED +750');
        audio.impact();
      }
    }
    s.traffic=s.traffic.filter(car=>!car.destroyed);
    s.rockets=s.rockets.filter(rocket=>rocket.life>0&&rocket.distance-s.distance<330);
  }

  function step(dt){
    const s=state;
    if(s.countdown>0){
      const previous=Math.ceil(s.countdown);
      s.countdown=Math.max(0,s.countdown-dt);
      if(Math.ceil(s.countdown)!==previous) audio.cue(s.countdown>0?330:630);
      if(s.countdown===0) s.go=.65;
      return;
    }

    s.elapsed+=dt;
    s.go=Math.max(0,s.go-dt);
    s.immune=Math.max(0,s.immune-dt);
    s.hitFlash=Math.max(0,s.hitFlash-dt);
    s.alertTime=Math.max(0,s.alertTime-dt);
    const turn=Number(held('ArrowRight','KeyD'))-Number(held('ArrowLeft','KeyA'));
    s.braking=held('ArrowDown','KeyS');
    const throttle=held('ArrowUp','KeyW');
    const wantsBoost=held('Space');
    if(s.nitro<=0) s.boostLocked=true;
    if(!wantsBoost&&s.nitro>4) s.boostLocked=false;
    s.padBoost=Math.max(0,s.padBoost-dt);
    const manualBoost=wantsBoost&&!s.braking&&!s.boostLocked&&s.nitro>0;
    s.boost=manualBoost||(!s.braking&&s.padBoost>0);
    const wantsDrift=held('ShiftLeft','ShiftRight')&&s.speed>99;
    s.steer+=(turn-s.steer)*Math.min(1,dt*9);
    s.drift=wantsDrift&&(Math.abs(s.steer)>.22||Math.abs(s.slip)>.3);
    s.slip+=(s.steer*(s.drift?1:0)-s.slip)*Math.min(1,dt*(s.drift?3.4:5.6));
    const top=s.car.speed+(throttle?8:0)+(s.padBoost>0&&!s.braking?s.car.speed*.25:manualBoost?57:0)-(s.drift?13:0);
    if(s.braking) s.speed=Math.max(22,s.speed-dt*94);
    else if(s.speed<top) s.speed=Math.min(top,s.speed+dt*(s.car.accel+(throttle?6:0)+(s.boost?53:0)));
    else s.speed=Math.max(top,s.speed-dt*32);
    const bend=s.track.slope(s.distance+40)-s.track.slope(s.distance);
    const grip=(.34+s.speed/215)*s.car.handling;
    const movement=s.steer*(s.drift?.63:1.06)+s.slip*.28-bend*(s.drift?.13:.29)*(s.speed/230)**2;
    s.x+=movement*grip*dt;
    if(Math.abs(s.x)>.895){
      s.x=Math.sign(s.x)*.895;
      if(s.speed>78) damage(11,'BARRIER SCRAPE');
    }
    if(s.drift){
      s.slipScore+=dt;
      s.combo=clamp(1+Math.floor(s.slipScore/.61),1,5);
      s.peakCombo=Math.max(s.peakCombo,s.combo);
    }else{
      s.slipScore=Math.max(0,s.slipScore-dt*2.8);
      s.combo=clamp(1+Math.floor(s.slipScore/.61),1,5);
    }
    s.nitro=clamp(s.nitro+dt*(manualBoost&&s.padBoost<=0?-31:s.drift?8:1.7),0,100);
    s.score+=dt*s.speed*(s.drift?5.1*s.combo:1.06);
    const previousDistance=s.distance;
    s.distance=Math.min(s.track.length,s.distance+s.speed/3.6*dt);
    roadEventStep(s,dt,previousDistance);
    raceAI(s,dt);
    trafficStep(s,dt,previousDistance);
    rocketStep(s,dt);
    if(s.health<=0||s.distance>=s.track.length) finish(s.health>0);
  }

  function rank(){
    return 1+state.rivals.filter(rival=>rival.finished||rival.distance>state.distance).length;
  }

  function finish(completed){
    const s=state;
    const score=Math.floor(s.score);
    const old=records[s.track.id]||{score:0,time:null};
    const scoreRecord=score>old.score;
    const timeRecord=completed&&(!old.time||s.elapsed<old.time);
    records[s.track.id]={score:Math.max(score,old.score),time:timeRecord?s.elapsed:old.time};
    try { localStorage.setItem('midnight-circuit-records-v1',JSON.stringify(records)); } catch {}
    $('result-track').textContent=s.track.name;
    $('result-title').textContent=completed?ord[rank()-1]+' place':'Car retired';
    $('result-record').textContent=timeRecord&&scoreRecord?'New time and score records':timeRecord?'New best time':scoreRecord?'New high score':'Track high score · '+number(records[s.track.id].score);
    const stats=[
      [completed?'Finish time':'Race time',s.elapsed.toFixed(2)+' s'],['Score',number(score)],
      ['Near misses',s.nearMisses],['Traffic cleared',s.cleared],['Boost pads',s.padsHit],['Stunt landings',s.jumps],['Wildlife avoided',s.wildlifeAvoided],['Best drift multiplier','×'+s.peakCombo],['Health',Math.ceil(s.health)+'%']
    ];
    $('result-stats').replaceChildren(...stats.flatMap(([label,value])=>{
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=label;dd.textContent=value;
      return [dt,dd];
    }));
    audio.cue(completed?740:155,.31);
    show('results');
  }

  function hud(){
    const s=state;
    $('position').textContent=ord[rank()-1];
    $('progress').textContent=Math.floor(s.distance/s.track.length*100)+'% · '+s.track.name.toUpperCase();
    $('speed').textContent=String(Math.round(s.speed)).padStart(3,'0');
    $('score').textContent=String(Math.floor(s.score)).padStart(6,'0');
    $('health').value=s.health;
    $('nitro').value=s.nitro;
    const rocketStatus=$('rocket-status');
    if(rocketStatus) rocketStatus.textContent=s.launcherHidden?'F F · DEPLOY':s.rocketCooldown>0?'ROCKET '+s.rocketCooldown.toFixed(1)+'s':'F · FIRE / F F · HIDE';
    $('drift').hidden=!s.drift;
    $('drift').lastElementChild.textContent='x'+s.combo;
    $('alert').textContent=s.alertTime>0?s.alert:s.padBoost>0?'PAD BOOST '+s.padBoost.toFixed(1)+'s':s.jumpTime>0?'AIRBORNE':'';
    $('countdown').textContent=s.countdown>0?Math.ceil(s.countdown):s.go>0?'GO!':'';
  }

  const controlCodes=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS','ShiftLeft','ShiftRight','Space','KeyF']);
  window.addEventListener('keydown',event=>{
    if(event.code==='Escape'&&!event.repeat){
      if(mode==='race') show('paused');
      else if(mode==='paused') show('race');
    }
    if(mode==='race'&&controlCodes.has(event.code)){
      if(event.code==='Space'&&event.target.closest('.utilities')) return;
      event.preventDefault();
      if(event.code==='KeyF'){if(!event.repeat)rocketTap();return;}
      keys.add(event.code);
    }
  });
  window.addEventListener('keyup',event=>keys.delete(event.code));
  window.addEventListener('blur',()=>{ if(mode==='race') show('paused'); else clearInput(); });
  document.addEventListener('visibilitychange',()=>{ if(document.hidden&&mode==='race') show('paused'); });
  touchMode.addEventListener('change',()=>{ $('touch').hidden=mode!=='race'||!touchMode.matches; });
  for(const button of document.querySelectorAll('[data-key]')){
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId,button);
      if(button.dataset.key==='KeyF')rocketTap();
      button.classList.add('active');
    });
    for(const name of ['pointerup','pointercancel','lostpointercapture']){
      button.addEventListener(name,event=>{
        pointers.delete(event.pointerId);
        button.classList.toggle('active',[...pointers.values()].includes(button));
      });
    }
  }
  $('garage').addEventListener('click',setup);
  $('start').addEventListener('click',start);
  $('retry').addEventListener('click',start);
  $('pause').addEventListener('click',()=>show('paused'));
  $('resume').addEventListener('click',()=>{audio.start();show('race');$('resume').blur();});
  $('mute').addEventListener('click',()=>{
    muted=!muted;
    audio.mute(muted);
    $('mute').setAttribute('aria-pressed',String(muted));
    $('mute').setAttribute('aria-label',muted?'Unmute sound':'Mute sound');
    $('mute').title=muted?'Unmute sound':'Mute sound';
    $('mute').textContent=muted?'×':'♪';
    $('mute').blur();
  });
  $('fullscreen').addEventListener('click',()=>{
    const task=document.fullscreenElement?document.exitFullscreen():$('cabinet').requestFullscreen?.();
    task?.catch(()=>{});
    $('fullscreen').blur();
  });
  for(const button of document.querySelectorAll('[data-action]')){
    button.addEventListener('click',()=>{
      if(button.dataset.action==='select') setup();
      else show('title');
    });
  }

  renderChoices(cars,'cars',carIndex,i=>{carIndex=i;});
  renderChoices(tracks,'tracks',trackIndex,i=>{trackIndex=i;});
  state=makeState(true);
  show('title');

  const tick=1/60;
  let last=performance.now(),accumulator=0;
  function frame(now){
    const dt=Math.min(.1,(now-last)*.001);
    last=now;
    if(mode==='race'){
      accumulator+=dt;
      while(accumulator>=tick&&mode==='race'){
        step(tick);
        accumulator-=tick;
      }
      hud();
      if(mode==='race') audio.update(state.speed,state.drift,state.boost,true);
    } else accumulator=0;
    const time=mode==='paused'?state.elapsed:now*.001;
    renderer.draw(state,time,mode==='paused'?0:dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
