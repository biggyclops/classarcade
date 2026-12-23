'use strict';
const $=id=>document.getElementById(id);
const map=$('map'), dlg=$('modal'), reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const X=x=>400+56*x, Y=y=>280-56*y, at=(x,y)=>'translate('+X(x)+' '+Y(y)+')';
const equal=(a,b)=>a[0]===b[0]&&a[1]===b[1], random=n=>Math.floor(Math.random()*n);
const coords=([x,y])=>'('+x+', '+y+')';
const zones=['Sunlit Bay','Kelp Caves','Midnight Reef'];
let order=[],sound,enabled=false,timed=false,found,points,combo,perfect,misses,hint,active,remaining,until,locked,round,last,aim,goal,opts,animation,animStart,pausedAt,phase;
function beep(freq,duration=.14,delay=0){
 if(!sound||!enabled)return;
 const osc=sound.createOscillator(),vol=sound.createGain(),t=sound.currentTime+delay;
 osc.frequency.value=freq;vol.gain.setValueAtTime(.065,t);vol.gain.exponentialRampToValueAtTime(.0001,t+duration);
 osc.connect(vol).connect(sound.destination);osc.start(t);osc.stop(t+duration)
}
$('audio').onclick=()=>{
 if(!sound&&window.AudioContext)sound=new AudioContext();
 sound?.resume();enabled=!enabled;$('audio').setAttribute('aria-pressed',enabled);
 $('wave').setAttribute('d',enabled?'M17 8q4 4 0 8m3-11q6 7 0 14':'M17 10l5 5m0-5-5 5');beep(784);
};
function makeGrid(){
 let s='';
 for(let i=-6;i<=6;i++)s+='<path d="M'+X(i)+' 36V524"/>';
 for(let i=-4;i<=4;i++)s+='<path d="M44 '+Y(i)+'H756"/>';
 s='<g stroke="#a4ebff" stroke-opacity=".31" stroke-width="1.5">'+s+'</g>'+
 '<path stroke="#ffdc78" stroke-width="3" d="M28 280H772m-10 -6l10 6-10 6"/>'+
 '<path stroke="#61fae1" stroke-width="3" d="M400 542V18m-6 10 6-10 6 10"/>';
 const label=(x,y,v,col)=>'<text class="tick" x="'+x+'" y="'+y+'" fill="'+col+'">'+v+'</text>';
 s+='<g stroke="#06314e" stroke-width="4" stroke-linejoin="round" paint-order="stroke" font-size="20" font-weight="700" text-anchor="middle">';
 for(let i=-6;i<=6;i++)if(i)s+=label(X(i),304,i,'#ffe993');
 for(let i=-4;i<=4;i++)if(i)s+=label(381,Y(i)+7,i,'#90ffeb');
 $('grid').innerHTML=s+label(784,287,'x','#ffda67')+label(421,23,'y','#61fae1')+label(369,313,0,'white')+'</g>';
 for(let i=0;i<32;i++)$('bubbles').insertAdjacentHTML('beforeend','<circle class="rise" cx="'+random(800)+'" cy="590" r="'+(2+random(6))+'" stroke="#cbffff" fill="#a7ffff" fill-opacity=".16" opacity=".37" style="animation-duration:'+(7+random(11))+'s;animation-delay:-'+random(17)+'s"/>');
}
function best(save=false){
 try{
  let key='pearlPatrol.v1.'+(timed?'rush':'expedition'),n=Number(localStorage.getItem(key)||0);
  if(save&&points>n){n=points;localStorage.setItem(key,n)}
  $('best').textContent='Best  '+n.toLocaleString();
 }catch{$('best').textContent=''}
}
function pearlCount(){return found+(found===1?' pearl':' pearls')}
function display(){
 $('score').textContent=points.toLocaleString();$('streak').textContent=combo+'×';
 $('count').textContent=timed?Math.ceil(remaining/1000)+'s':found+'/12';
 $('meter').value=timed?remaining/1000:found;
 if(timed)$('stage').textContent='Rush  •  '+pearlCount();
}
function setAim(){
 $('aim').setAttribute('transform',at(...aim));$('aim').setAttribute('visibility','visible');
 map.setAttribute('aria-label','Target '+coords(goal)+'. Cursor '+coords(aim)+'. Arrow keys move, Enter dives.');
}
function reset(rush){
 cancelAnimationFrame(animation);timed=rush;found=points=combo=perfect=0;remaining=60000;active=false;last=null;
 $('dive').setAttribute('aria-pressed',!rush);$('rush').setAttribute('aria-pressed',rush);
 $('meter').max=timed?60:12;$('ship').style.filter='';best();next();
 if(timed)popup('60s Rush','Find as many pearls as you can in one minute. Each new target starts at the origin.','Start rush',()=>{active=true;until=performance.now()+remaining},'Expedition',()=>reset(false));
}
function next(){
 round=Math.min(2,Math.floor(found/4));hint=false;misses=0;locked=false;aim=[0,0];phase='play';
 $('aim').setAttribute('visibility','hidden');$('boat').setAttribute('transform',at(0,0)+' scale(.82)');
 $('path').innerHTML=$('fx').innerHTML='';$('ping').disabled=false;
 $('zone').textContent=zones[round];$('stage').textContent='Reef '+(round+1)+' of 3';
 $('back').style.filter=['none','hue-rotate(-23deg)','hue-rotate(37deg) brightness(.8)'][round];
 const list=[];
 for(let x=-6;x<=6;x++)for(let y=-4;y<=4;y++){
  if(!x||!y||(!round&&(Math.abs(x)<2||Math.abs(y)<2||Math.abs(x)>5)))continue;
  list.push([x,y]);
 }
 if(found%4===0){order=[0,1,2,3];for(let i=3;i>0;i--){const j=random(i+1);[order[i],order[j]]=[order[j],order[i]]}if(!timed&&!found){let j=order.indexOf(0);[order[0],order[j]]=[order[j],order[0]]}}
 const quad=order[found%4];
 do{let [a,b]=list[random(list.length)];goal=[Math.abs(a)*(quad&1?-1:1),Math.abs(b)*(quad&2?-1:1)]}while(last&&equal(goal,last));
 if(!found&&!timed)goal=[3,2];
 last=goal;let [x,y]=goal;opts=[[x,y],[-x,y],[x,-y],[-x,-y]];
 if(round===2&&Math.abs(x)<=4&&x!==y&&x!==-y)opts.push([y,x]);
 while(opts.length<4+2*round){let p=list[random(list.length)];if(!opts.some(q=>equal(q,p)))opts.push(p)}
 opts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 $('shells').innerHTML=opts.map(([a,b])=>'<g class="pick" transform="'+at(a,b)+'"><circle r="27" fill="transparent"/><g class="clam"><use href="#shell" transform="scale(.8)"/></g></g>').join('');
 $('pair').innerHTML='(<span class="x">'+x+'</span>, <span class="y">'+y+'</span>)';
 $('message').textContent=found?'Find the next pearl. Start at the sub and move across, then up or down.':'Start at the sub. Find the shell at the target coordinate and tap it to dive.';
 map.setAttribute('aria-label','Target '+coords(goal)+'. Arrow keys move, Enter dives.');display()
}
function ping(){
 if(locked||dlg.open)return;
 const [x,y]=goal;hint=true;$('ping').disabled=true;
 $('message').textContent='From (0, 0), go '+Math.abs(x)+(x<0?' left':' right')+', then '+Math.abs(y)+(y<0?' down':' up')+'. Tap that shell.';
 $('path').innerHTML='<path stroke="#ffdf62" stroke-width="7" stroke-dasharray="9 5" d="M400 280H'+X(x)+'"/><path stroke="#64ffdc" stroke-width="6" stroke-dasharray="8 5" d="M'+X(x)+' 280V'+Y(y)+'"/><circle cx="'+X(x)+'" cy="'+Y(y)+'" r="28" fill="none" stroke="#fcff98" stroke-width="3"/>';beep(980,.45)
}
$('ping').onclick=ping;
function dive(p){
 if(dlg.open||locked||expired())return;
 if(!equal(p,goal)){
  combo=0;misses++;display();beep(175,.25);aim=p;setAim();
  const [a,b]=p,[x,y]=goal;
  const move=(n,u,v)=>Math.abs(n)+' '+(n>0?u:v);
  $('message').textContent='You chose '+coords(p)+'. '+(a!==x?'Move '+move(x-a,'right','left')+' to reach x = '+x+'.':'X is right! Move '+move(y-b,'up','down')+'.');
  if(misses>=2)ping();return
 }
 locked=true;$('aim').setAttribute('visibility','hidden');$('ping').disabled=true;
 const clean=!misses&&!hint;
 if(clean){combo++;perfect++}else combo=0;
 const reward=clean?100+Math.min(5,combo-1)*20:60;
 found++;points+=reward;display();best(true);
 $('message').textContent='Pearl recovered!  +'+reward+' points.'+(combo>=3?' Streak bonus!':'');
 beep(523);beep(659,.18,.09);beep(784,.3,.19);
 animStart=performance.now();animation=requestAnimationFrame(travel);
}
function travel(t){
 if(dlg.open)return;
 const elapsed=t-animStart,[x,y]=goal,dist=Math.abs(x)+Math.abs(y),a=reduced?dist:Math.min(1,elapsed/520)*dist;
 const dx=Math.sign(x)*Math.min(a,Math.abs(x)),dy=Math.sign(y)*Math.max(a-Math.abs(x),0);
 $('boat').setAttribute('transform',at(dx,dy)+' scale('+(x<0?-.82:.82)+' .82)');
 if(a===dist){
  $('shells').children[opts.findIndex(v=>equal(v,goal))].style.visibility='hidden';
  const shift=reduced?0:(elapsed-520)*.09;
  $('fx').innerHTML='<g transform="'+at(x,y)+'"><use href="#pearl" transform="translate(0 '+(-22-shift)+') scale(1.35)"/><circle r="'+(20+shift)+'" fill="none" stroke="#98fff7" stroke-width="2"/></g>';
 }
 if(elapsed<(reduced?400:timed?730:970)){animation=requestAnimationFrame(travel);return}
 if(!timed&&found===12){finish();return}
 if(!timed&&found%4===0){
  popup('Reef cleared!',pearlCount()+' recovered. Choose a sub color before exploring '+zones[round+1]+'.','Next reef',next);
  $('choices').innerHTML='<button>Gold</button><button>Mint</button><button>Rose</button>';
  [...$('choices').children].forEach((b,i)=>b.onclick=()=>{$('ship').style.filter='hue-rotate('+[0,112,290][i]+'deg)';for(let c of $('choices').children)c.style.borderColor=c===b?'#ffdc64':'#347089'});
  return
 }
 next()
}
function expired(){
 if(!active)return false;
 remaining=Math.max(0,until-performance.now());
 if(!remaining){finish();return true}return false
}
function finish(){
 cancelAnimationFrame(animation);active=false;locked=true;display();
 popup(timed?'Time’s up!':'All three reefs cleared!',pearlCount()+' • '+points.toLocaleString()+' points. '+perfect+' found on the first try without sonar.','Play again',()=>reset(timed),timed?'Expedition':'Try 60s Rush',()=>reset(!timed))
}
function popup(title,copy,label,action,extra,alt){
 phase='dialog';pausedAt=performance.now();if(active)remaining=Math.max(0,until-pausedAt);
 cancelAnimationFrame(animation);
 $('title').textContent=title;$('copy').textContent=copy;$('choices').innerHTML='';
 $('ok').textContent=label;$('extra').hidden=!extra;$('extra').textContent=extra||'';
 const close=fn=>()=>{dlg.close();phase='play';fn()};
 $('ok').onclick=close(action);$('extra').onclick=close(alt);
 dlg.showModal();$('ok').focus()
}
function resume(){
 if(active)until=performance.now()+remaining;
 if(locked){animStart+=performance.now()-pausedAt;animation=requestAnimationFrame(travel)}
}
function pause(help=false){
 if(dlg.open||expired())return;
 popup(help?'How to play':'Dive paused',help?'Start at the center (0, 0). Read x first. Positive goes right, negative goes left. Then read y. Positive goes up, negative goes down. Tap the shell there or aim with arrows and press Enter. First tries build a streak. Sonar or retries still earn 60 points.':'You have '+pearlCount()+' and '+points+' points.','Resume',resume,'Restart',()=>reset(timed))
}
function mode(value){
 if(dlg.open||value===timed||expired())return;
 if(!found&&!active&&!misses){reset(value);return}
 popup('Switch modes?','This will end the current dive. Your best score stays saved.','Switch modes',()=>reset(value),'Keep playing',resume)
}
$('pause').onclick=()=>pause();$('help').onclick=()=>pause(true);$('rush').onclick=()=>mode(true);$('dive').onclick=()=>mode(false);
dlg.oncancel=e=>e.preventDefault();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)pause()});
setInterval(()=>{if(active&&!dlg.open&&!expired())display()},120);
map.onclick=e=>{
 const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
 const x=Math.round((pos.x-400)/56),y=Math.round((280-pos.y)/56);
 if(Math.abs(x)<=6&&Math.abs(y)<=4){map.focus({preventScroll:true});dive([x,y])}
};
document.addEventListener('keydown',e=>{
 if(dlg.open||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==='Escape'){pause();return}
 if(locked)return;
 const d={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
 if(d){e.preventDefault();map.focus({preventScroll:true});aim=aim.map((v,i)=>Math.max(i?-4:-6,Math.min(i?4:6,v+d[i])));setAim()}
 if((e.key==='Enter'||e.key===' ')&&document.activeElement===map){e.preventDefault();if(!e.repeat)dive(aim)}
});
makeGrid();reset(false);
