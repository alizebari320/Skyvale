import { B, names, tool, colors, craft, recipes, library } from './items.js';
import { R, CS, SN, YAW, project, clamp, inside } from './world.js';
import { sprite, portrait, heart, tint } from './art.js';

const $=id=>document.getElementById(id);
const img=id=>`<img src="${sprite(id).toDataURL()}" alt="">`;
const button=(action,text,extra='')=>`<button class="choice ${extra}" data-action="${action}">${text}</button>`;
const pad=n=>String(n).padStart(2,'0');
const compassNames=['N','NE','E','SE','S','SW','W','NW'];
const controls=[['W A S D','Move'],['Mouse / arrows','Look'],['Space','Jump / swim up'],['Shift','Sprint'],['Left / X','Hold to mine'],['Right / Z','Place / use'],['Wheel / 1–9','Select slot'],['Middle','Pick block'],['Q','Eat sunberry'],['E','Backpack'],['M','Map'],['F','Hide HUD'],['Space × 2','Toggle flight'],['Space / C','Fly up / down'],['H','Controls'],['Esc / P','Pause']];
const tabs=active=>`<div class="tabs">${button('pack','Backpack',active==='pack'?'on':'')}${button('craft','Crafting',active==='craft'?'on':'')}</div>`;

export class UI {
  constructor(g){
    this.g=g;this.hud=$('hud');this.panel=$('panel');this.chosen=0;this.compass=[];
    $('hero').innerHTML=`<img alt="" src="${portrait().toDataURL()}">`;
    $('mapButton').innerHTML=img('map');
    $('hearts').innerHTML=`<img alt="" src="${heart().toDataURL()}">`.repeat(10);
    for(let i=-13;i<=13;i++){
      const tick=document.createElement('i');$('tape').appendChild(tick);this.compass.push(tick);
    }
    for(const el of document.querySelectorAll('[data-open]'))el.onclick=()=>this.open(el.dataset.open);
    $('overlay').onclick=e=>{if(e.target===$('overlay'))this.close();};
    $('belt').onclick=e=>{const btn=e.target.closest('[data-slot]');if(btn)g.select(+btn.dataset.slot);};
    this.panel.onclick=e=>this.action(e.target.closest('button'));
    this.panel.oninput=e=>{
      const k=e.target.dataset.option;
      if(!k)return;
      g.settings[k]=Number(e.target.value);$('val-'+k).value=this.value(k);
      if(k==='quality')g.view.resize();
    };
  }
  value(k){const n=this.g.settings[k];return k==='fov'?n+'°':Math.round(n*100)+'%';}
  toast(text){
    clearTimeout(this.toastTimer);$('notice').textContent=text;$('notice').hidden=false;
    this.toastTimer=setTimeout(()=>$('notice').hidden=true,1550);
  }
  hurt(){$('damage').classList.add('flash');setTimeout(()=>$('damage').classList.remove('flash'),100);}
  slot(id,index=-1){
    const g=this.g,slot=index!==-1,active=slot?index===g.slot:id===this.chosen;
    const present=id&&(g.bag[id]||g.creative),attr=slot?`data-slot="${index}"`:`data-choose="${id}"`;
    const title=present?names[id]:'Empty';
    const quantity=present&&!tool(id)?`<span>${g.creative?'∞':g.bag[id]}</span>`:'';
    return `<button class="slot ${active?(slot?'selected':'active'):''}" ${attr} aria-label="${slot?index+1+': ':''}${title}" title="${title}" ${!slot&&!id?'disabled':''}>${present?img(id):''}${slot?`<small>${index+1}</small>`:''}${quantity}</button>`;
  }
  slots(){return this.g.belt.map((id,i)=>this.slot(id,i)).join('');}
  refresh(){
    const {item}=this.g;$('item').textContent=names[item]&&item?names[item]:'Empty hand';$('belt').innerHTML=this.slots();
  }
  tick(){
    const g=this.g,p=g.p,minute=Math.floor(g.minutes),t=minute%1440;
    if(this.minute!==minute){
      $('clockTime').textContent=pad(Math.floor(t/60))+':'+pad(t%60);$('day').textContent='Day '+(1+Math.floor(minute/1440));
      $('weather').src=sprite(g.night?'moon':'sun').toDataURL();this.minute=minute;
    }
    if(this.health!==p.health){
      [...$('hearts').children].forEach((el,i)=>el.classList.toggle('spent',i>=p.health));this.health=p.health;
    }
    $('power').style.transform=`scaleX(${p.energy*.01})`;
    const text=p.air<11.99?`Air ${Math.ceil(p.air)}s`:p.flying?'Flying':g.creative?'Creative':'';
    if(this.status!==text){$('status').textContent=text;this.status=text;}
    $('down').hidden=!p.flying&&!p.wet;
    $('mining').hidden=g.progress<=0;$('mining').firstChild.style.transform=`scaleX(${g.progress})`;
    const heading=(p.yaw-YAW)*180/Math.PI;
    if(this.heading!==heading){
      const idx=Math.round(heading/5);
      this.compass.forEach((el,i)=>{
        const tick=idx+i-13;
        el.style.left=(50+(tick*5-heading)/2.35)+'%';
        if(el.index!==tick){
          el.index=tick;el.className=tick%3===0?'big':'';
          el.innerHTML=tick%9===0?`<b>${compassNames[((tick/9)%8+8)%8]}</b>`:'';
        }
      });this.heading=heading;
    }
    $('marker').hidden=!g.pin;$('compass').classList.toggle('routing',!!g.pin);
    if(g.pin){const angle=Math.atan2(g.pin.x-p.x,p.z-g.pin.z)-p.yaw;
      $('marker').style.left=`calc(${50+clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*24.38,-38,38)}% - 6px)`;
    }
  }
  open(screen){
    const g=this.g;
    if(g.screen==='fallen'&&screen!=='fallen')return;
    if(!g.screen)this.chosen=0;
    this.returnToPause=(g.screen==='pause'&&['help','settings','reset'].includes(screen));
    g.screen=screen;g.clearInput();g.sfx('select');g.save();
    if(document.pointerLockElement)document.exitPointerLock();
    $('overlay').hidden=false;$('notice').hidden=true;this.hud.hidden=true;this.panel.scrollTop=0;
    this.render();
  }
  close(){
    const g=this.g;if(g.screen==='fallen')return;
    if(this.returnToPause){this.open('pause');return;}
    this.hud.hidden=g.hideHUD;$('overlay').hidden=true;g.screen='';g.clearInput();g.save();
    g.lock();this.refresh();
  }
  action(btn){
    if(!btn||btn.disabled)return;
    const g=this.g,{action,choose,slot,make}=btn.dataset;
    if(choose){this.chosen=+choose;this.render();return;}
    if(slot){this.assign(+slot);return;}
    if(make){
      const recipe=recipes[+make];
      if(craft(g.bag,recipe)){
        this.chosen=recipe.out;g.sfx('craft');g.save();this.refresh();this.render();
        this.toast(recipe.out===B.WINGS?'Flight unlocked • double jump':`Made ${recipe.n} × ${names[recipe.out]}`);
      }
      return;
    }
    switch(action){
      case 'close':this.close();break;
      case 'home':g.home();g.screen='';this.close();this.toast('Back in Sunmeadow');break;
      case 'mode':g.toggleCreative();this.render();break;
      case 'step':g.settings.step=!g.settings.step;this.render();break;
      case 'confirm-reset':g.reset();break;
      case 'unpin':g.pin=null;this.render();break;
      case 'full':if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>this.toast('Fullscreen unavailable'));break;
      case 'day':g.minutes=Math.floor(g.minutes/1440)*1440+510;this.render();break;
      case 'night':g.minutes=Math.floor(g.minutes/1440)*1440+1260;this.render();break;
      default:if(action)this.open(action);
    }
  }
  assign(slot){
    const g=this.g;if(this.chosen){g.equip(this.chosen,slot);this.chosen=0;this.toast(`Equipped ${names[g.item]}`);}else g.select(slot);
    this.render();
  }
  render(){
    const g=this.g,s=g.screen;
    const title={pause:'Skyvale',help:'Controls',settings:'Settings',pack:'Inventory',craft:'Inventory',map:'Valley map',fallen:'You fell',reset:'Reset world?'}[s];
    const header=`<div class="header"><h1 id="title">${title}</h1>${s==='fallen'?'':`<button class="close" aria-label="Close" data-action="close">×</button>`}</div>`;
    let html='';
    const goal=g.bag[B.WINGS]?'Sky wings unlocked. Double jump to fly.':`Find the three purple shrines, mine their sky cores and craft Sky wings. ${g.bag[B.CORE]||0} / 3 cores found.`;
    if(s==='pause'){
      html=`<div class="menu">${button('close','Resume','primary')}
        <div class="row">${button('pack','Backpack')}${button('map','Map')}</div>
        <div class="row">${button('settings','Settings')}${button('help','Controls')}</div>
        ${button('mode',`Mode: ${g.creative?'Creative':'Adventure'}  ›`,'secondary')}
        <p class="desc">${g.creative?'Unlimited blocks and flight. Double jump to fly, then use Space and C. Return to Adventure to use gathered supplies.':goal}</p>
        ${g.creative?`<div class="row">${button('day','Morning')}${button('night','Night')}</div>`:''}
        <div class="rule"></div>${button('home','Return to spawn')}
        <small class="desc">${g.save()?'Saved in this browser':'Local saving unavailable'} · Day ${Math.floor(g.minutes/1440)+1} · ${g.creative?'Creative':'Adventure'}</small></div>`;
    }else if(s==='help'){
      html=`<div class="controls">${controls.map(([key,cmd])=>`<div><b>${key}</b><span>${cmd}</span></div>`).join('')}</div>
        <h2>Find your wings</h2><p class="desc">${goal} Mark a destination on the map. Switch to Creative in the pause menu for immediate flight.</p>
        <p class="desc pad">Drag to look if the mouse stays free. On touchscreens use the left stick, drag to look and tap your portrait for gear. Hold Mine to break blocks or fight night wisps.</p>${button('close','Back','primary')}`;
    }else if(s==='settings'){
      html=[['volume','Effects',0,1,.05],['sensitivity','Look speed',.25,2.5,.05],['quality','Resolution',.5,1.25,.25],['fov','Field of view',50,92,1]].map(([k,name,min,max,step])=>`<label class="slider">${name}<input type="range" data-option="${k}" min="${min}" max="${max}" step="${step}" value="${g.settings[k]}"><output id="val-${k}">${this.value(k)}</output></label>`).join('')+
        `<div class="menu pad">${button('step','Auto-step: '+(g.settings.step?'On':'Off'))}${document.fullscreenEnabled?button('full','Toggle fullscreen'):''}${button('reset','Reset world','danger')}${button('close','Done','primary')}</div>`;
    }else if(s==='reset'){
      html=`<p class="desc pad">This erases your builds, items and progress in this browser.</p><div class="row">${button('settings','Cancel')}${button('confirm-reset','Erase and restart','danger')}</div>`;
    }else if(s==='fallen'){
      html=`<p class="desc pad">Your items and builds are safe. Return to Sunmeadow with full health.</p>${button('home','Respawn','primary')}`;
    }else if(s==='pack'){
      const ids=g.creative?[...library]:Object.keys(g.bag).map(Number).filter(id=>g.bag[id]>0);
      while(ids.length<27)ids.push(0);
      if(!ids.includes(this.chosen))this.chosen=0;
      html=tabs('pack')+`<h2>${g.creative?'Creative supplies':'Supplies'}</h2><div class="storage">${ids.map(id=>this.slot(id)).join('')}</div>
        <div class="readout"><span class="label">${this.chosen||g.item?names[this.chosen||g.item]:'Hotbar'}</span><span>${this.chosen?'Choose a slot below or press 1–9':'Pick an item, then a hotbar slot'}</span></div>
        <div class="slots">${this.slots()}</div><p class="desc pad">${g.creative?'All building supplies are unlimited. Double jump to fly.':goal}</p>${button('close','Back to game','primary')}`;
    }else if(s==='craft'){
      html=tabs('craft')+`<p class="desc pad">Mine blocks to gather materials. Equip crafted items in your backpack.</p>`+
        recipes.map((r,index)=>{
          const made=tool(r.out)&&g.bag[r.out],can=!made&&r.cost.every(([id,n])=>g.bag[id]>=n);
          return `<div class="recipe">${img(r.out)}<div class="info">${names[r.out]} × ${r.n}<small>${r.desc}</small><small>${r.cost.map(([id,n])=>`<span class="${g.bag[id]>=n?'yes':'no'}">${names[id]} ${g.bag[id]||0}/${n}</span>`).join(' · ')}</small></div><button class="choice ${can?'primary':''}" data-make="${index}" ${can?'':'disabled'}>${made?'Owned':'Craft'}</button></div>`;
        }).join('');
    }else if(s==='map'){
      html=`<canvas id="map" width="480" height="480" aria-label="Map of the valley. Click a location to mark it."></canvas>
        <div class="legend"><span>▲ You</span><span>◆ Sky core</span><span>■ Spawn</span></div>
        <p class="desc">${goal}</p><div class="readout"><span class="label">${g.pin?'Waypoint • '+Math.round(Math.hypot(g.pin.x-g.p.x,g.pin.z-g.p.z))+' blocks':'Tap the map to set a waypoint'}</span>${g.pin?'<button data-action="unpin">Clear</button>':''}</div>${button('close','Return','primary')}`;
    }
    this.panel.innerHTML=header+html;
    if(s==='map')this.drawMap();
  }
  drawMap(){
    const g=this.g,w=g.world,map=$('map'),ctx=map.getContext('2d');
    // The map rotates the grid so that the valley's main trail points north.
    const scale=2,center=240;
    const screen=(x,z)=>[center+(x*CS+z*SN)*scale,center+(z*CS-x*SN)*scale];
    for(let j=0;j<480;j+=2)for(let i=0;i<480;i+=2){
      const [x,z]=project((i-center)/scale,(center-j)/scale);
      if(!inside(x,0,z))continue;
      const h=w.ground(x,z),id=w.get(x,Math.max(h,12),z);
      let color=colors[id]||'8aab52';
      if(h<12)color='299dbc';else if(h>30)color=h>37?'eeeeff':'9c9dab';else if(w.get(x,h+4,z)===B.LOG)color='326047';
      ctx.fillStyle=tint(color,.93+clamp(h-w.ground(x-1,z),-2,2)*.08);ctx.fillRect(i,j,2,2);
    }
    ctx.fillStyle='#f6ffff';ctx.font='28px Vale';ctx.fillText('N',233,24);
    const point=(x,z,color,r,rot=0)=>{
      ctx.save();ctx.translate(...screen(x,z));ctx.rotate(rot);ctx.fillStyle='#15213d';ctx.fillRect(-r-2,-r-2,r*2+4,r*2+4);ctx.fillStyle=color;ctx.fillRect(-r,-r,2*r,2*r);ctx.restore();
    };
    point(.5,.5,'#7cf4e0',6);
    for(const b of w.shrines){
      if(w.get(b.x,b.y,b.z)!==B.CORE)continue;
      point(b.x,b.z,'#f39aff',7,Math.PI/4);
      const [x,y]=screen(b.x,b.z);ctx.textAlign='center';ctx.lineWidth=4;ctx.strokeStyle='#19223e';ctx.font='22px Vale';ctx.strokeText(b.name,x,y-15);ctx.fillStyle='#fff7eb';ctx.fillText(b.name,x,y-15);
    }
    if(g.pin)point(g.pin.x,g.pin.z,'#ff5858',4);
    ctx.translate(...screen(g.p.x,g.p.z));ctx.rotate(g.p.yaw-YAW);ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(8,9);ctx.lineTo(0,6);ctx.lineTo(-8,9);ctx.closePath();ctx.strokeStyle='#152236';ctx.lineWidth=5;ctx.stroke();ctx.fillStyle='#ffda58';ctx.fill();
    map.onclick=e=>{
      const rect=map.getBoundingClientRect();const [x,z]=project(((e.clientX-rect.left)/rect.width-.5)*240,(.5-(e.clientY-rect.top)/rect.height)*240);
      if(Math.abs(x)<R&&Math.abs(z)<R){g.pin={x,z};this.render();}
    };
  }
}
