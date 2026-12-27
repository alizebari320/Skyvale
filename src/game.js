import { World, clamp, hash, project, inside, key, rayBox } from './world.js';
import { B, names, solid, water, leafy, placeable, collectible, inventory, mineTime } from './items.js';
import { EYE, MOB, restorePlayer, spawnPlayer, motion, travel, blocked, overlaps } from './player.js';
import { Input } from './input.js';
import { View } from './view.js';
import { UI } from './ui.js';

const sound={mine:[128,.075,.10],put:[185,.07,.085],dig:[85,.04,.035],jump:[246,.105,.032],
  step:[94,.05,.019],hurt:[74,.22,.13],select:[540,.038,.034],craft:[790,.24,.07],eat:[314,.08,.05]};
const visible=id=>!water(id);

export class Game {
  constructor(saved={},hooks={}){
    this.hooks=hooks;
    this.settings={volume:.55,sensitivity:1,invertY:false,quality:1,fov:65,step:true,...saved.settings};
    this.world=new World(saved.edits);
    Object.assign(this,inventory(saved));
    this.creative=saved.creative===true;
    this.p=restorePlayer(this.world,saved.p,this.canFly);
    this.minutes=Number.isFinite(saved.minutes)?Math.max(0,saved.minutes):510;
    this.pin=saved.pin?{...saved.pin}:null;
    this.keys=new Set();this.pad={x:0,y:0};this.mine=false;this.use=false;this.cooldown=0;
    this.progress=0;this.target=null;this.miningAt=-1;this.hideHUD=false;this.screen='';this.started=false;
    this.time=0;this.lastJump=-Infinity;this.touch=false;
    this.canvas=document.querySelector('#world');this.input=new Input(this);
    this.animals=[];this.wispAt=0;
    for(const [u,v,type]of [[-2,10,'fox'],[-7,14,'sheep'],[-4,20,'sheep'],[-12,17,'fox'],[-22,35,'sheep'],[-24,38,'sheep'],[10,-9,'fox'],[-6,-17,'sheep'],[27,14,'fox'],[-16,-17,'fox']]){
      this.spawn(...project(u,v),type);
    }
    this.ui=new UI(this);this.ui.refresh();
  }
  async init(){
    this.view=new View(this.canvas,this.world,this.settings);
    await this.view.init(this.hooks.progress);
    this.input.bind();
    this.view.draw(this,0);this.ui.tick();
    this.last=this.lastSave=performance.now();
    this.loop=this.loop.bind(this);requestAnimationFrame(this.loop);
  }
  get item(){const id=this.belt[this.slot];return this.creative||this.bag[id]>0?id:B.AIR;}
  get canFly(){return this.creative||this.bag[B.WINGS]>0;}
  get night(){const t=this.minutes%1440;return t>1140||t<330;}
  snapshot(){
    // Closing from the death screen must resume at a safe spawn, not save
    // a one-heart player in the hazard that just killed them.
    const {x,y,z,pitch,yaw,health,energy,flying}=this.p.health>0?this.p:spawnPlayer(this.world);
    const settings={...this.settings};
    if(settings.bindings)settings.bindings={...settings.bindings};
    return {p:{x,y,z,pitch,yaw,health,energy,flying},bag:{...this.bag},belt:[...this.belt],
      edits:[...this.world.edits],minutes:this.minutes,slot:this.slot,settings,creative:this.creative,pin:this.pin?{...this.pin}:null};
  }
  save(){return this.hooks.save?.(this.snapshot())??false;}
  home(){
    this.clearInput();this.p=spawnPlayer(this.world);this.p.invulnerable=2;
    this.target=null;this.cooldown=0;
    this.animals=this.animals.filter(a=>a.type!=='wisp'||Math.hypot(a.x-this.p.x,a.z-this.p.z)>5);
    this.wispAt=this.time+5;
  }
  toggleCreative(){
    this.clearInput();this.creative=!this.creative;
    if(this.creative){
      this.p.health=10;this.p.energy=100;this.p.air=12;this.p.exhausted=false;
      this.animals=this.animals.filter(a=>a.type!=='wisp');
    }else if(!this.canFly&&this.p.flying){this.p.flying=false;this.p.invulnerable=4;}
    this.ui.refresh();this.save();
  }
  audioOn(){
    if(!window.AudioContext||!this.settings.volume)return;
    try{this.audio??=new AudioContext();if(this.audio.state==='suspended')this.audio.resume().catch(()=>{});}catch{}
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
    if(this.creative||this.p.invulnerable>0||this.screen||!this.p.health||!(n>0))return;
    this.p.health=Math.max(0,this.p.health-n);this.p.invulnerable=1.15;this.sfx('hurt');this.ui.hurt();
    if(!this.p.health)this.ui.open('fallen');
  }
  add(id,n=1){
    if(!collectible(id)||!Number.isSafeInteger(n)||n<1)return;
    this.bag[id]=(this.bag[id]||0)+n;
    const empty=this.belt.findIndex(b=>!b||(!this.creative&&!this.bag[b]));
    if(!this.belt.includes(id)&&empty!==-1)this.belt[empty]=id;
    this.ui.refresh();
  }
  select(i){
    if(!Number.isInteger(i))return;
    const n=this.belt.length;
    this.slot=((i%n)+n)%n;this.progress=0;this.miningAt=-1;this.ui.refresh();this.sfx('select');
  }
  equip(id,index=this.slot){
    if(!Number.isInteger(index)||index<0||index>=this.belt.length||!collectible(id)||(!this.creative&&!this.bag[id]))return;
    const old=this.belt.indexOf(id);
    if(old!==-1)this.belt[old]=this.belt[index];
    this.belt[index]=id;this.select(index);
  }
  pick(){
    if(this.screen)return;
    this.aim();const id=this.target?.b;
    if(placeable(id))this.equip(id);
  }
  look(dx,dy,scale=.0022){
    if(this.screen||!Number.isFinite(dx)||!Number.isFinite(dy))return;
    const speed=this.settings.sensitivity*scale;
    this.p.yaw+=dx*speed;
    this.p.pitch=clamp(this.p.pitch+dy*speed*(this.settings.invertY?1:-1),-1.554,1.554);
  }
  jump(){
    if(this.screen)return;
    const now=performance.now();
    if(this.canFly&&now-this.lastJump<320){
      this.p.flying=!this.p.flying;this.p.vy=this.p.leap=this.p.coyote=0;
      this.p.grounded=false;this.lastJump=-Infinity;
      this.ui.toast(this.p.flying?'Flight on • Jump to ascend':'Flight off');
    }else{this.lastJump=now;this.p.leap=.13;}
  }
  clearInput(){this.input.clear();}
  lock(){this.input.lock();}
  aim(){
    const p=this.p,c=Math.cos(p.pitch),bob=.043*Math.sin(p.walk*2)*p.moving;
    this.eye=[p.x,p.y+EYE+bob,p.z];
    this.dir=[Math.sin(p.yaw)*c,Math.sin(p.pitch),-Math.cos(p.yaw)*c];
    this.target=this.world.ray(this.eye,this.dir,this.creative?10:7,visible);
  }
  eat(){
    if(this.screen)return;
    if(!this.creative&&!this.bag[B.BERRY]){this.ui.toast('Look for sunberries in leafy trees');return;}
    if(this.p.health>=10&&this.p.energy>=99){this.ui.toast('Health and energy full');return;}
    if(!this.creative)this.bag[B.BERRY]--;
    this.p.health=Math.min(10,this.p.health+3);this.p.energy=100;this.p.exhausted=false;
    this.p.swing=1;this.sfx('eat');this.ui.refresh();this.ui.toast('Sunberry • energy restored');
  }
  place(){
    if(this.screen||this.mine||this.cooldown>0)return;
    const id=this.item;
    if(id===B.BERRY){this.eat();this.use=false;return;}
    if(!placeable(id)){this.ui.toast('Choose a block in the hotbar');this.use=false;return;}
    this.aim();const hit=this.target;
    if(!hit){this.ui.toast('Aim at a nearby block');this.use=false;return;}
    // Wild grass is replaceable. A flower or torch is never a supporting face.
    const cell=hit.b===B.GRASS?[hit.x,hit.y,hit.z]:solid(hit.b)?hit.place:null;
    if(!cell)return;
    const [x,y,z]=cell;
    if(!this.world.canPlace(x,y,z,id))return;
    if(overlaps(this.p,x,y,z)||(solid(id)&&this.animals.some(a=>overlaps(a,x,y,z,MOB))))return;
    if(!this.world.edit(x,y,z,id))return;
    if(!this.creative)this.bag[id]--;
    this.cooldown=.23;this.sfx('put');this.p.swing=1;this.ui.refresh();
    this.view.burst(x+.5,y+.6,z+.5,id,3);this.aim();
  }
  attack(aimed=false){
    if(this.screen||this.cooldown>0||this.creative||!this.night)return false;
    if(!aimed)this.aim();
    let victim=null,nearest=Infinity;
    for(const a of this.animals){
      if(a.type!=='wisp')continue;
      const h=a.y+.9+Math.sin(this.time*3+a.x)*.21;
      const d=rayBox(this.eye,this.dir,[a.x-.48,h-.54,a.z-.48],[a.x+.48,h+.54,a.z+.48]);
      if(d<=4&&d<nearest){victim=a;nearest=d;}
    }
    if(!victim||this.world.ray(this.eye,this.dir,nearest,solid))return false;
    victim.hp-=this.item===B.BLADE?3:1;this.p.swing=1;this.cooldown=.31;this.sfx('mine');
    this.view.burst(victim.x,victim.y+.9,victim.z,B.CORE);
    if(victim.hp<=0){this.animals.splice(this.animals.indexOf(victim),1);this.add(B.ORE);this.ui.toast('+1 Prism ore');}
    return true;
  }
  dig(dt){
    if(this.screen||!this.mine){this.progress=0;this.miningAt=-1;return;}
    this.aim();
    if(this.cooldown>0||this.attack(true)||!this.target){this.progress=0;this.miningAt=-1;return;}
    const {x,y,z,b}=this.target,i=key(x,y,z);
    if(this.miningAt!==i||this.miningBlock!==b||this.miningTool!==this.item){
      this.miningAt=i;this.miningBlock=b;this.miningTool=this.item;this.progress=0;
    }
    if(b===B.ROOT)return;
    if(!this.p.swing){this.p.swing=1;this.sfx('dig');}
    this.progress+=dt/(this.creative?.105:mineTime(b,this.item));
    if(this.progress<1)return;
    this.progress=0;this.miningAt=-1;
    const [removed,...decorations]=this.world.remove(x,y,z);
    if(!removed)return;
    this.cooldown=.065;this.sfx('mine');this.view.burst(x+.5,y+.5,z+.5,b);this.target=null;
    if(this.creative&&b!==B.CORE)return;
    if(!this.creative)for(const id of decorations)this.add(id);
    const drop=leafy(b)&&hash(x,z,y)<.24?B.BERRY:b;
    this.add(drop);
    if(b===B.CORE){
      this.pin=null;this.ui.toast(this.bag[b]===3?'All cores found! Craft Sky wings':`Sky core found • ${this.bag[b]} / 3`);
    }else this.ui.toast('+1 '+names[drop]);
  }
  spawn(x,z,type){
    const w=this.world;
    for(let r=0;r<=2;r++)for(let i=x-r;i<=x+r;i++)for(let j=z-r;j<=z+r;j++){
      if(!inside(i,1,j)||Math.max(Math.abs(i-x),Math.abs(j-z))!==r)continue;
      const y=w.floor(i,j,w.ground(i,j)+2);
      if(!y||water(w.get(i,y,j))||blocked(w,i+.5,y,j+.5,MOB))continue;
      if(this.animals.some(a=>Math.hypot(a.x-i-.5,a.z-j-.5)<1))continue;
      this.animals.push({type,x:i+.5,y,z:j+.5,vy:0,grounded:true,homeX:i+.5,homeZ:j+.5,
        angle:hash(x,z)*2-.75,speed:0,next:2+hash(z,x)*6,hp:3});
      return true;
    }
    return false;
  }
  wildlife(dt){
    const p=this.p,w=this.world,hostile=this.night&&!this.creative;
    let count=0;
    for(let i=this.animals.length-1;i>=0;i--){
      const a=this.animals[i];if(a.type!=='wisp')continue;
      if(!hostile||Math.hypot(a.x-p.x,a.z-p.z)>40)this.animals.splice(i,1);else count++;
    }
    if(hostile&&count<5&&this.time>=this.wispAt){
      const angle=Math.random()*Math.PI*2;
      this.spawn(Math.floor(p.x+Math.sin(angle)*13),Math.floor(p.z+Math.cos(angle)*13),'wisp');
      this.wispAt=this.time+8;
    }
    for(const a of this.animals){
      const wisp=a.type==='wisp',dx=p.x-a.x,dz=p.z-a.z,dist=Math.hypot(dx,dz);
      if(wisp){
        a.angle=Math.atan2(dx,dz);a.speed=dist<.88?0:1.3;
        const dy=p.y-a.y;
        if(dist<1.25&&Math.abs(dy)<1.8&&!w.ray([a.x,a.y+.9,a.z],[dx,dy,dz],Math.hypot(dx,dy,dz),solid)){
          this.damage(1);if(this.screen)return;
        }
      }else if(this.time>a.next){
        a.speed=a.speed?0:.68;a.next=this.time+1.5+Math.random()*4;
        a.angle=Math.hypot(a.x-a.homeX,a.z-a.homeZ)>4?Math.atan2(a.homeX-a.x,a.homeZ-a.z):Math.random()*Math.PI*2;
      }
      const sx=Math.sin(a.angle),sz=Math.cos(a.angle);
      if(!wisp&&a.speed){
        const x=Math.floor(a.x+sx*.52),z=Math.floor(a.z+sz*.52),y=w.floor(x,z,a.y);
        if(y<a.y-1||water(w.get(x,y,z))||dist<.9){a.speed=0;a.next=this.time+1;}
      }
      // Re-evaluate support even when idle: excavating under an animal makes
      // it fall to the next floor, and an overhead build cannot lift it.
      const steps=Math.ceil(dt*24);
      for(let i=0;i<steps;i++){
        const t=dt/steps;
        a.vy=Math.max(-18,a.vy-22*t);
        travel(w,a,sx*a.speed*t,sz*a.speed*t,t,a.grounded,MOB);
      }
    }
  }
  loop(now){
    const dt=clamp((now-this.last)/1000,0,.1);this.last=now;
    if(!this.screen&&!document.hidden){
      this.time+=dt;
      if(this.started){
        this.minutes+=dt*1.65;this.cooldown=Math.max(0,this.cooldown-dt);
        motion(this,dt);
        if(!this.screen){
          if(this.mine)this.dig(dt);else this.aim();
          if(this.use)this.place();
          this.wildlife(dt);
        }
        if(now-this.lastSave>6000){this.save();this.lastSave=now;}
      }
      if(!this.screen){this.view.draw(this,dt);this.ui.tick();}
    }
    requestAnimationFrame(this.loop);
  }
}
