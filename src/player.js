import { solid, water } from './items.js';
import { R, HEIGHT, YAW, clamp } from './world.js';

export function player(){
  return {x:.5,z:.5,y:18,yaw:YAW,pitch:-.055,vy:0,vx:0,vz:0,moving:0,walk:0,swing:0,
    grounded:true,health:10,energy:100,invulnerable:0,flying:false,running:false,air:12,
    coyote:.12,leap:0,wet:false,exhausted:false,step:0};
}
export function overlaps(p,x,y,z){
  return p.x+.29>x&&p.x-.29<x+1&&p.y+1.8>y&&p.y<y+1&&p.z+.29>z&&p.z-.29<z+1;
}
export function blocked(w,x,y,z){
  if(Math.max(Math.abs(x),Math.abs(z))>R-.32||y<.999||y>HEIGHT+8)return true;
  for(let i=Math.floor(x-.29);i<=Math.floor(x+.29);i++)
    for(let j=Math.floor(z-.29);j<=Math.floor(z+.29);j++)
      for(let h=Math.floor(y+.00001);h<=Math.floor(y+1.7999);h++)if(solid(w.get(i,h,j)))return true;
  return false;
}
export function motion(g,dt){
  const {p,keys,world:w}=g;
  const held=k=>keys.has(k)?1:0;
  const fwd=held('KeyW')-held('KeyS')-g.pad.y, strafe=held('KeyD')-held('KeyA')+g.pad.x;
  const length=Math.max(1,Math.hypot(fwd,strafe));
  const active=Math.abs(fwd)+Math.abs(strafe)>.04;
  const boost=held('ShiftLeft')||held('ShiftRight')||Math.hypot(g.pad.x,g.pad.y)>.94;
  p.yaw+=(held('ArrowRight')-held('ArrowLeft'))*dt*2.2;
  p.pitch=clamp(p.pitch+(held('ArrowUp')-held('ArrowDown'))*dt*1.7,-1.554,1.554);
  const submerged=h=>water(w.get(Math.floor(p.x),Math.floor(p.y+h),Math.floor(p.z)));
  p.wet=submerged(.6)&&!p.flying;
  if(p.energy<.5)p.exhausted=true;if(p.energy>25)p.exhausted=false;
  p.running=boost&&active&&!p.exhausted&&!p.wet;
  p.energy=g.creative?100:clamp(p.energy+(p.running?-14:9)*dt,0,100);
  const speed=(p.running?7.4:4.65)*(p.wet?.6:p.flying?2.1:1)/length;
  const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),smooth=1-Math.exp(-dt*(p.grounded?20:11));
  p.vx+=((sin*fwd+cos*strafe)*speed-p.vx)*smooth;
  p.vz+=((-cos*fwd+sin*strafe)*speed-p.vz)*smooth;
  p.invulnerable=Math.max(0,p.invulnerable-dt);p.coyote-=dt;p.leap-=dt;
  if(p.flying){p.vy=8.5*(held('Space')-Math.min(1,held('KeyC')+held('ControlLeft')));}
  else if(p.wet){
    p.vy=held('Space')?4:held('KeyC')?-3:submerged(1.1)?1.9:-.48;
  }else if(p.leap>0&&p.coyote>0){
    p.vy=8;p.grounded=false;p.coyote=0;p.leap=0;g.sfx('jump');
  }else p.vy=Math.max(-31,p.vy-22*dt);
  for(const axis of ['x','z']){
    const d=p['v'+axis]*dt;if(!d)continue;
    const prior=p[axis];p[axis]+=d;
    if(blocked(w,p.x,p.y,p.z)){
      const lift=Math.floor(p.y+.001)+1;
      if((p.grounded||p.wet)&&g.settings.step&&!p.flying&&lift-p.y<=1.01&&!blocked(w,p.x,lift,p.z)){
        p.y=lift;p.vy=0;
      }else p[axis]=prior;
    }
  }
  p.grounded=false;
  if(blocked(w,p.x,p.y+p.vy*dt,p.z)){
    if(p.vy<0){
      if(p.vy< -14&&!p.wet)g.damage(Math.floor((-p.vy-11)/3));
      p.y=Math.max(1,Math.floor(p.y+.001));p.grounded=true;p.coyote=.105;
    }
    p.vy=0;
  }else p.y+=p.vy*dt;
  if(submerged(1.57)&&!g.creative){
    p.air=Math.max(0,p.air-dt);if(p.air===0)g.damage(1);
  }else p.air=Math.min(12,p.air+5*dt);
  const stride=Math.hypot(p.vx,p.vz)*dt;
  p.walk+=stride*1.87;p.moving+=(+!!(active&&p.grounded)-p.moving)*smooth;
  if(p.grounded&&active){p.step+=stride;if(p.step>1.96){g.sfx('step');p.step=0;}}
  p.swing=Math.max(0,p.swing-dt*4.3);
}
