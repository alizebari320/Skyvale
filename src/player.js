import { B, solid, water } from './items.js';
import { R, HEIGHT, YAW, clamp, key } from './world.js';

const EPS=1e-7, BODY={radius:.29,height:1.8};
export const MOB={radius:.35,height:1.5};
export const EYE=1.62;

export function player(){
  return {x:.5,z:.5,y:18,yaw:YAW,pitch:-.055,vy:0,vx:0,vz:0,moving:0,walk:0,swing:0,
    grounded:true,health:10,energy:100,invulnerable:0,flying:false,running:false,air:12,
    coyote:.12,leap:0,wet:false,exhausted:false,step:0};
}
export function overlaps(p,x,y,z,{radius:r,height:h}=BODY){
  return p.x+r>x+EPS&&p.x-r<x+1-EPS&&p.y+h>y+EPS&&p.y<y+1-EPS&&p.z+r>z+EPS&&p.z-r<z+1-EPS;
}
export function blocked(w,x,y,z,{radius:r,height}=BODY){
  if(!Number.isFinite(x+y+z)||Math.max(Math.abs(x),Math.abs(z))>R-r+EPS||y<1-EPS||y>HEIGHT+8)return true;
  for(let i=Math.floor(x-r+EPS);i<=Math.floor(x+r-EPS);i++)
    for(let j=Math.floor(z-r+EPS);j<=Math.floor(z+r-EPS);j++)
      for(let h=Math.floor(y+EPS);h<=Math.floor(y+height-EPS);h++)if(solid(w.get(i,h,j)))return true;
  return false;
}

export function spawnPlayer(w){
  const p=player();
  // Keep the original spawn under bridges and roofs. Look nearby if the
  // player dug a shaft, flooded the meadow or built a wall at the spawn.
  for(let r=0;r<R;r++)for(let x=-r;x<=r;x++)for(let z=-r;z<=r;z++){
    if(Math.max(Math.abs(x),Math.abs(z))!==r)continue;
    const ground=w.ground(x,z),y=w.floor(x,z,ground+2);
    if(y<ground||water(w.get(x,y,z))||water(w.get(x,y+1,z))||blocked(w,x+.5,y,z+.5))continue;
    const exit=[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz])=>{
      const a=x+dx,b=z+dz,h=w.floor(a,b,y);
      return h>=y-1&&!blocked(w,a+.5,h,b+.5)&&!blocked(w,x+.5,Math.max(h,y),z+.5);
    });
    if(!exit)continue;
    return {...p,x:x+.5,y,z:z+.5};
  }
  p.y=w.top[key(0,0,0)]+1;return p;
}

export function restorePlayer(w,saved,canFly){
  if(!saved||saved.health<=0||blocked(w,saved.x,saved.y,saved.z))return spawnPlayer(w);
  const p=player();
  for(const key of ['x','y','z','yaw','pitch','health','energy'])if(Number.isFinite(saved[key]))p[key]=saved[key];
  p.pitch=clamp(p.pitch,-1.554,1.554);p.health=clamp(p.health,1,10);p.energy=clamp(p.energy,0,100);
  p.flying=!!(canFly&&saved.flying);
  p.grounded=!p.flying&&blocked(w,p.x,p.y-.001,p.z);
  if(!p.grounded)p.coyote=0;
  return p;
}

// Resolve one substep, moving by less than a block per axis. Step only when
// the entire lift and destination are clear, including the old head position.
export function travel(w,p,dx,dz,dt,step,shape=BODY){
  for(const axis of ['x','z']){
    const d=axis==='x'?dx:dz;
    if(!d)continue;
    const prior=p[axis];p[axis]+=d;
    if(!blocked(w,p.x,p.y,p.z,shape))continue;
    const lift=Math.floor(p.y+EPS)+1;
    if(step&&!blocked(w,p.x,lift,p.z,shape)&&!blocked(w,axis==='x'?prior:p.x,lift,axis==='z'?prior:p.z,shape)){
      p.y=lift;p.vy=0;step=false;
    }else{
      const r=shape.radius;
      p[axis]=d>0?Math.ceil(prior+r-EPS)-r:Math.floor(prior-r+EPS)+r;
      p['v'+axis]=0;
    }
  }
  p.grounded=false;
  const dest=p.y+p.vy*dt;
  if(!blocked(w,p.x,dest,p.z,shape)){p.y=dest;return 0;}
  const impact=-p.vy;p.vy=0;
  if(impact>0){
    p.y=Math.max(1,Math.floor(p.y+EPS));p.grounded=true;
    return impact;
  }
  p.y=Math.min(HEIGHT+8,Math.ceil(p.y+shape.height-EPS)-shape.height);
  return 0;
}

function immersed(w,p,h){
  const x=Math.floor(p.x),z=Math.floor(p.z),y=Math.floor(p.y+h),id=w.get(x,y,z);
  return id===B.FALL||(id===B.WATER&&(p.y+h<y+.82||water(w.get(x,y+1,z))));
}

function stepMotion(g,dt){
  const {p,keys,world:w}=g;
  const held=k=>keys.has(k)?1:0;
  const fwd=held('KeyW')-held('KeyS')-g.pad.y, strafe=held('KeyD')-held('KeyA')+g.pad.x;
  const length=Math.max(1,Math.hypot(fwd,strafe));
  const active=Math.abs(fwd)+Math.abs(strafe)>.04;
  const boost=held('ShiftLeft')||held('ShiftRight')||Math.hypot(g.pad.x,g.pad.y)>.94;
  p.yaw+=(held('ArrowRight')-held('ArrowLeft'))*dt*2.2;
  p.pitch=clamp(p.pitch+(held('ArrowUp')-held('ArrowDown'))*dt*1.7,-1.554,1.554);
  p.wet=!p.flying&&immersed(w,p,.05);
  if(p.energy<.5)p.exhausted=true;if(p.energy>25)p.exhausted=false;
  p.running=!!boost&&active&&!p.exhausted&&!p.wet;
  const speed=(p.running?7.4:4.65)*(p.wet?.6:p.flying?2.1:1)/length;
  const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),smooth=1-Math.exp(-dt*(p.grounded?20:11));
  p.vx+=((sin*fwd+cos*strafe)*speed-p.vx)*smooth;
  p.vz+=((-cos*fwd+sin*strafe)*speed-p.vz)*smooth;
  p.invulnerable=Math.max(0,p.invulnerable-dt);p.coyote-=dt;p.leap-=dt;
  const up=held('Space'),down=held('KeyC')||held('ControlLeft')||held('ControlRight');
  if(p.flying){p.vy=8.5*(up-down);p.leap=p.coyote=0;}
  else if(p.wet){
    p.leap=p.coyote=0;
    p.vy=up||down?5*(up-down):immersed(w,p,1.1)?1.9:-.48;
  }else if(p.leap>0&&p.coyote>0){
    p.vy=8;p.grounded=false;p.coyote=0;p.leap=0;g.sfx('jump');
  }else p.vy=Math.max(-31,p.vy-22*dt);
  const x=p.x,z=p.z;
  const canStep=g.settings.step&&!p.flying&&(p.grounded||p.wet||(up&&immersed(w,p,-.5)));
  const impact=travel(w,p,p.vx*dt,p.vz*dt,dt,canStep);
  if(p.grounded&&!p.flying)p.coyote=.105;
  p.wet=!p.flying&&immersed(w,p,.05);
  if(impact>14&&!p.wet&&!p.flying)g.damage(Math.floor((impact-11)/3));
  if(immersed(w,p,EYE)&&!g.creative){
    p.air=Math.max(0,p.air-dt);if(p.air===0)g.damage(1);
  }else p.air=Math.min(12,p.air+5*dt);
  const stride=Math.hypot(p.x-x,p.z-z),walking=active&&stride>EPS&&p.grounded&&!p.wet&&!p.flying;
  if(stride<=EPS||p.wet)p.running=false;
  p.energy=g.creative?100:clamp(p.energy+(p.running?-14:9)*dt,0,100);
  p.walk+=stride*1.87;p.moving+=(+walking-p.moving)*smooth;
  if(walking){p.step+=stride;if(p.step>1.96){g.sfx('step');p.step=0;}}
  p.swing=Math.max(0,p.swing-dt*4.3);
}

export function motion(g,dt){
  const steps=Math.ceil(dt*90);
  for(let i=0;i<steps&&!g.screen;i++)stepMotion(g,dt/steps);
}
