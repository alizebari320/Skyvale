import { World, YAW, clamp, hash, project, inside, key } from './world.js';
import { B, names, solid, plant, water, leafy, placeable, mineTime, initialBelt, initialBag } from './items.js';
import { player, motion, blocked, overlaps } from './player.js';
import { View } from './view.js';
import { UI } from './ui.js';

const SAVE='skyvale:world:1';
function load(){try{return JSON.parse(localStorage.getItem(SAVE))||{};}catch{return {};}}
const sound={mine:[128,.075,.10],put:[185,.07,.085],dig:[85,.04,.035],jump:[246,.105,.032],
  step:[94,.05,.019],hurt:[74,.22,.13],select:[540,.038,.034],craft:[790,.24,.07],eat:[314,.08,.05]};

class Game {
  constructor(){
    const saved=load();
    this.settings={volume:.55,sensitivity:1,quality:1,fov:65,step:true,...saved.settings};
    this.world=new World(saved.edits);this.p={...player(),...saved.p};
    if(blocked(this.world,this.p.x,this.p.y,this.p.z))this.home();
    this.bag={...initialBag,...saved.bag}; this.belt=saved.belt||[...initialBelt];this.slot=saved.slot||0;
    this.minutes=saved.minutes??510;this.time=0;this.creative=!!saved.creative;this.pin=saved.pin||null;
    this.keys=new Set();this.pad={x:0,y:0};this.mine=false;this.use=false;this.cooldown=0;
    this.progress=0;this.target=null;this.miningAt=-1;this.hideHUD=false;this.screen='';this.started=false;
    this.canvas=document.querySelector('#world');this.animals=[];
    for(const [u,v,type]of [[-2,10,'fox'],[-7,14,'sheep'],[-4,20,'sheep'],[-12,17,'fox'],[-22,35,'sheep'],[-24,38,'sheep'],[10,-9,'fox'],[-6,-17,'sheep'],[27,14,'fox'],[-16,-17,'fox']]){
      const [x,z]=project(u,v);this.spawn(x,z,type);
    }
    this.ui=new UI(this);this.ui.refresh();
    this.view=new View(this.canvas,this.world,this.settings);
    this.bind();this.started=false;this.last=performance.now();this.lastSave=this.last;
    this.loop=this.loop.bind(this);this.loop(this.last);
    document.body.classList.add('ready');
  }
  get item(){const id=this.belt[this.slot];return this.creative||this.bag[id]>0?id:0;}
  get canFly(){return this.creative||this.bag[B.WINGS]>0;}
  get night(){return this.minutes%1440>1140||this.minutes%1440<330;}
  save(){
    const {x,y,z,pitch,yaw,health,energy,flying}=this.p;
    const state={p:{x,y,z,pitch,yaw,health:Math.max(1,health),energy,flying},bag:this.bag,belt:this.belt,
      edits:[...this.world.edits],minutes:this.minutes,slot:this.slot,settings:this.settings,creative:this.creative,pin:this.pin};
    try{localStorage.setItem(SAVE,JSON.stringify(state));return true;}
    catch{this.ui.toast('Storage unavailable • keep this tab open');return false;}
  }
  reset(){
    this.resetting=true;try{localStorage.removeItem(SAVE);}catch{}location.reload();
  }
  home(){
    this.p=player();this.p.y=this.world.floor(0,0);
    this.target=null;this.progress=0;
  }
  toggleCreative(){
    this.creative=!this.creative;
    if(this.creative){this.p.health=10;this.p.energy=100;}
    else if(!this.canFly&&this.p.flying){this.p.flying=false;this.p.invulnerable=4;}
    this.ui.refresh();this.save();
  }
  audioOn(){
    if(!window.AudioContext||!this.settings.volume)return;
    try{this.audio??=new AudioContext();if(this.audio.state==='suspended')this.audio.resume();}catch{}
  }
  sfx(name){
    const a=this.audio;if(!a||!this.settings.volume||!sound[name])return;
    const [hz,life,vol]=sound[name],t=a.currentTime,osc=a.createOscillator(),gain=a.createGain();
    osc.type=['jump','craft','select'].includes(name)?'sine':'triangle';
    osc.frequency.setValueAtTime(hz*(.94+Math.random()*.12),t);
    osc.frequency.exponentialRampToValueAtTime(name==='craft'||name==='jump'?hz*1.57:hz*.28,t+life);
    gain.gain.setValueAtTime(vol*this.settings.volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+life);
    osc.connect(gain);gain.connect(a.destination);osc.start(t);osc.stop(t+life);
  }
  damage(n){
    if(this.creative||this.p.invulnerable||this.screen)return;
    this.p.health=Math.max(0,this.p.health-n);this.p.invulnerable=1.15;this.sfx('hurt');this.ui.hurt();
    if(!this.p.health)this.ui.open('fallen');
  }
  add(id,n=1){
    this.bag[id]=(this.bag[id]||0)+n;
    if(!this.belt.includes(id)&&this.belt.includes(0))this.belt[this.belt.indexOf(0)]=id;
    this.ui.refresh();
  }
  select(i){this.slot=(i+9)%9;this.progress=0;this.ui.refresh();this.sfx('select');}
  equip(id,index=this.slot){
    const old=this.belt.indexOf(id);
    if(old!==-1)this.belt[old]=this.belt[index];
    this.belt[index]=id;this.select(index);
  }
  look(dx,dy,scale=.0022){
    this.p.yaw+=dx*this.settings.sensitivity*scale;
    this.p.pitch=clamp(this.p.pitch-dy*this.settings.sensitivity*scale,-1.554,1.554);
  }
  jump(){
    if(this.canFly&&performance.now()-(this.lastJump||-1000)<320){
      this.p.flying=!this.p.flying;this.p.vy=0;this.p.leap=0;this.ui.toast(this.p.flying?'Flying • Jump up, C down':'Flight off');this.lastJump=-1000;
    }else{this.lastJump=performance.now();this.p.leap=.13;}
  }
  clearInput(){
    this.keys.clear();this.mine=this.use=false;this.progress=0;this.pad={x:0,y:0};this.drag=null;this.touchLook=null;
    document.querySelector('#stick').style.transform='';
  }
  lock(){
    this.started=true;this.audioOn();
    if(document.pointerLockElement||!this.canvas.requestPointerLock||this.touch)return;
    this.lockOrigin=this.lastAbsolute;
    this.lockPending=true;
    try{this.canvas.requestPointerLock()?.catch(()=>{this.lockPending=false;});}catch{this.lockPending=false;}
  }
  bind(){
    const canvas=this.canvas;
    document.addEventListener('contextmenu',e=>e.preventDefault());
    document.addEventListener('pointerlockerror',()=>{this.lockPending=false;});
    document.addEventListener('pointerlockchange',()=>{
      this.lockPending=false;
      if(!document.pointerLockElement){
        this.clearInput();
        if(!this.screen&&this.hadLock&&!document.hidden)this.ui.open('pause');
      }
      this.hadLock=document.pointerLockElement===canvas;
      document.body.classList.toggle('locked',this.hadLock);
    });
    window.addEventListener('blur',()=>{this.clearInput();if(this.started&&!this.screen)this.ui.open('pause');});
    window.addEventListener('pagehide',()=>{if(!this.resetting)this.save();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&!this.resetting){this.clearInput();this.save();}});
    document.addEventListener('keydown',e=>{
      if(e.metaKey||e.altKey||e.ctrlKey&&e.code!=='ControlLeft')return;
      if(['Tab','Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.code)&&!this.screen)e.preventDefault();
      if(e.repeat)return;
      this.started=true;this.audioOn();
      if(this.screen==='fallen')return;
      const page={KeyE:'pack',KeyM:'map',KeyH:'help',KeyP:'pause',Escape:'pause',Tab:'pack'}[e.code];
      if(page){
        e.preventDefault();
        if(this.screen&&(page==='pause'||page===this.screen||page==='pack'&&this.screen==='craft'))this.ui.close();
        else this.ui.open(page);return;
      }
      if(this.screen){
        if(this.screen==='pack'&&/^Digit[1-9]$/.test(e.code))this.ui.assign(Number(e.key)-1);
        return;
      }
      this.keys.add(e.code);
      if(e.code==='Space')this.jump();
      if(/^Digit[1-9]$/.test(e.code))this.select(Number(e.code.at(-1))-1);
      if(e.code==='KeyF'){this.hideHUD=!this.hideHUD;this.ui.hud.hidden=this.hideHUD;}
      if(e.code==='KeyQ')this.eat();
      if(e.code==='KeyX')this.mine=true;
      if(e.code==='KeyZ'){this.use=true;this.place();}
    });
    window.addEventListener('keyup',e=>{this.keys.delete(e.code);if(e.code==='KeyX')this.mine=false;if(e.code==='KeyZ')this.use=false;});
    canvas.addEventListener('wheel',e=>{if(!this.screen){e.preventDefault();this.select(this.slot+Math.sign(e.deltaY));}},{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      if(this.screen)return;
      this.started=true;this.audioOn();
      if(e.pointerType==='touch'){
        this.touch=true;this.touchLook={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;
      }
      this.drag={x:e.clientX,y:e.clientY};this.lock();
      if(e.button===0){this.mine=true;this.p.swing=1;this.attack();}
      if(e.button===2){this.use=true;this.place();}
      if(e.button===1&&this.target){
        const b=this.target.b;
        if(placeable(b)&&(this.creative||this.bag[b]))this.equip(b);
      }
    });
    document.addEventListener('pointermove',e=>{
      if(!document.pointerLockElement&&!this.lockPending)this.lastAbsolute=[Math.floor(e.clientX),Math.floor(e.clientY)];
      // Chromium can re-send the warp from the last absolute position to (0,0)
      // on button transitions, even after the pointerlockchange event.
      if(this.screen||this.lockPending)return;
      if(document.pointerLockElement===canvas&&this.hadLock){
        const [x,y]=this.lockOrigin||[0,0];
        if(x+y>48&&e.movementX===-x&&e.movementY===-y)return;
        this.look(e.movementX,e.movementY);
      }
      else{
        const d=e.pointerType==='touch'?this.touchLook:this.drag;
        if(!d||d.id!=null&&d.id!==e.pointerId)return;
        this.look(e.clientX-d.x,e.clientY-d.y,e.pointerType==='touch'?.005:.004);d.x=e.clientX;d.y=e.clientY;
      }
    });
    const up=e=>{
      if(e.pointerType==='touch'){if(this.touchLook?.id===e.pointerId)this.touchLook=null;return;}
      this.drag=null;if(!e.button)this.mine=false;if(e.button===2)this.use=false;
    };
    document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
    const pad=document.querySelector('#pad');
    const move=e=>{
      const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
      const m=Math.max(Math.hypot(x,y),r.width*.38);
      this.pad={x:x/m,y:y/m};document.querySelector('#stick').style.transform=`translate(${x/m*30}px,${y/m*30}px)`;
    };
    pad.onpointerdown=e=>{this.started=true;this.touch=true;pad.setPointerCapture(e.pointerId);move(e);};
    pad.onpointermove=e=>{if(pad.hasPointerCapture(e.pointerId))move(e);};
    pad.onlostpointercapture=()=>{this.pad={x:0,y:0};document.querySelector('#stick').style.transform='';};
    for(const btn of document.querySelectorAll('[data-hold]')){
      const key=btn.dataset.hold;
      btn.onpointerdown=e=>{
        this.started=true;this.touch=true;this.audioOn();btn.setPointerCapture(e.pointerId);
        if(key==='mine'){this.mine=true;this.attack();}
        else if(key==='place'){this.use=true;this.place();}
        else{this.keys.add(key);if(key==='Space')this.jump();}
      };
      btn.onlostpointercapture=()=>{if(key==='mine')this.mine=false;else if(key==='place')this.use=false;else this.keys.delete(key);};
    }
  }
  aim(){
    const p=this.p,c=Math.cos(p.pitch);
    this.dir=[Math.sin(p.yaw)*c,Math.sin(p.pitch),-Math.cos(p.yaw)*c];
    this.target=this.world.ray([p.x,p.y+1.62,p.z],this.dir,this.creative?10:7);
  }
  eat(){
    if(!this.creative&&!this.bag[B.BERRY]){this.ui.toast('Look for sunberries in leafy trees');return;}
    if(this.p.health>=10&&this.p.energy>=99){this.ui.toast('Health and energy full');return;}
    if(!this.creative)this.bag[B.BERRY]--;this.p.health=Math.min(10,this.p.health+3);this.p.energy=100;
    this.p.swing=1;this.sfx('eat');this.ui.refresh();this.ui.toast('Sunberry • energy restored');
  }
  place(){
    if(this.cooldown>0)return;
    this.aim();const id=this.item,hit=this.target;this.cooldown=.23;
    if(id===B.BERRY){this.eat();this.use=false;return;}
    if(!placeable(id)){this.ui.toast('Choose a block in the hotbar');this.use=false;return;}
    if(!hit){this.ui.toast('Aim at a nearby block');this.use=false;return;}
    const [x,y,z]=hit.place;
    if(!inside(x,y,z)||solid(this.world.get(x,y,z))||solid(id)&&overlaps(this.p,x,y,z))return;
    if(this.world.edit(x,y,z,id)){
      if(!this.creative)this.bag[id]--;this.sfx('put');this.p.swing=1;this.ui.refresh();
      this.view.burst(x+.5,y+.6,z+.5,id,3);this.aim();
    }
  }
  attack(){
    this.aim();if(this.cooldown>0)return false;
    const p=this.p;
    for(const a of this.animals){
      if(a.type!=='wisp')continue;
      const dx=a.x-p.x,dy=a.y-p.y-.65,dz=a.z-p.z,r=Math.hypot(dx,dy,dz);
      if(r>4||r>(this.target?.distance??100)+.38)continue;
      if((this.dir[0]*dx+this.dir[1]*dy+this.dir[2]*dz)/r<.84)continue;
      a.hp-=this.item===B.BLADE?3:1;this.p.swing=1;this.cooldown=.31;this.sfx('mine');
      this.view.burst(a.x,a.y+.9,a.z,B.CORE);
      if(a.hp<=0){this.animals.splice(this.animals.indexOf(a),1);this.add(B.ORE);this.ui.toast('+1 Prism ore');}
      return true;
    }
    return false;
  }
  dig(dt){
    if(!this.mine||this.cooldown>0||this.attack()||!this.target){this.progress=0;return;}
    const {x,y,z,b}=this.target,i=key(x,y,z);
    if(this.miningAt!==i){this.miningAt=i;this.progress=0;}
    if(b===B.ROOT)return;
    if(!this.p.swing){this.p.swing=1;this.sfx('dig');}
    this.progress+=dt/(this.creative?.105:mineTime(b,this.item));
    if(this.progress<1)return;
    this.progress=0;this.cooldown=.065;
    const w=this.world;
    const flood=[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,1,0]].some(([a,c,d])=>water(w.get(x+a,y+c,z+d)));
    if(!w.edit(x,y,z,flood?B.WATER:0))return;
    const above=w.get(x,y+1,z);if(plant(above)||above===B.TORCH){w.edit(x,y+1,z,0);if(above!==B.GRASS&&!this.creative)this.add(above);}
    this.sfx('mine');this.view.burst(x+.5,y+.5,z+.5,b);this.target=null;
    if(this.creative&&b!==B.CORE)return;
    const drop=leafy(b)&&hash(x,z,y)<.24?B.BERRY:b;
    this.add(drop);
    if(b===B.CORE){
      this.pin=null;this.ui.toast(this.bag[b]===3?'All cores found! Craft Sky wings':`Sky core found • ${this.bag[b]} / 3`);
    }else this.ui.toast('+1 '+names[drop]);
  }
  spawn(x,z,type){
    const y=this.world.floor(x,z,this.world.ground(x,z)+2);
    this.animals.push({type,x:x+.5,y,z:z+.5,homeX:x,homeZ:z,angle:hash(x,z)*2-.75,speed:0,next:2+hash(z,x)*6,hp:3});
  }
  wildlife(dt){
    const p=this.p;
    if(!this.night||this.creative){this.animals=this.animals.filter(a=>a.type!=='wisp');}
    else if(this.animals.filter(a=>a.type==='wisp').length<5&&this.time>(this.wispAt||0)){
      const a=Math.random()*Math.PI*2,x=Math.floor(p.x+Math.sin(a)*13),z=Math.floor(p.z+Math.cos(a)*13);
      if(inside(x,1,z))this.spawn(x,z,'wisp');this.wispAt=this.time+8;
    }
    for(const a of this.animals){
      const wisp=a.type==='wisp',dist=Math.hypot(a.x-p.x,a.z-p.z);
      if(wisp){
        a.angle=Math.atan2(p.x-a.x,p.z-a.z);a.speed=dist<.88?0:1.3;
        if(dist<1.25&&Math.abs(a.y-p.y)<1.8)this.damage(1);
      }else if(this.time>a.next){
        a.speed=a.speed?0:.68;a.next=this.time+1.5+Math.random()*4;
        a.angle=Math.hypot(a.x-a.homeX,a.z-a.homeZ)>4?Math.atan2(a.homeX-a.x,a.homeZ-a.z):Math.random()*Math.PI*2;
      }
      const nx=a.x+Math.sin(a.angle)*a.speed*dt,nz=a.z+Math.cos(a.angle)*a.speed*dt;
      const x=Math.floor(nx),z=Math.floor(nz),y=this.world.floor(x,z,a.y+1.4);
      if(y>0&&Math.abs(y-a.y)<1.55&&!solid(this.world.get(x,y+1,z))&&(wisp||!water(this.world.get(x,y,z)))){
        a.x=nx;a.z=nz;a.y=y;
      }else if(!wisp){a.angle+=Math.PI;a.speed=0;a.next=this.time+1;}
    }
  }
  loop(now){
    const dt=clamp((now-this.last)/1000,0,.1);this.last=now;
    if(!this.screen&&!document.hidden){
      this.time+=dt;
      if(this.started){
        this.minutes+=dt*1.65;this.cooldown=Math.max(0,this.cooldown-dt);
        const steps=Math.ceil(dt*90);for(let i=0;i<steps;i++)motion(this,dt/steps);
        this.aim();this.dig(dt);if(this.use)this.place();this.wildlife(dt);
        if(now-this.lastSave>6000){this.save();this.lastSave=now;}
      }
      this.view.draw(this,dt);this.ui.tick();
    }
    requestAnimationFrame(this.loop);
  }
}

try{new Game();}catch(error){
  console.error(error);document.querySelector('#loading').textContent='Skyvale needs WebGL 2. Enable hardware acceleration or try another browser.';
}
