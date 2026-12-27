import { B, solid, water, plant, placeable } from './items.js';

export const R=96, SIZE=R*2, AREA=SIZE*SIZE, HEIGHT=80, SEA=12, YAW=.395;
export const CHUNK=16, CS=Math.cos(YAW), SN=Math.sin(YAW);
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
export const key=(x,y,z)=>x+R+(z+R)*SIZE+y*AREA;
export const inside=(x,y,z)=>x>=-R&&z>=-R&&x<R&&z<R&&y>=0&&y<HEIGHT;
export const project=(u,v)=>[Math.round(u*CS+v*SN), Math.round(u*SN-v*CS)];
export function hash(x,z,k=0){
  let a=Math.imul(x,1597334677)^Math.imul(z,3812015801)^Math.imul(k,2798796415);
  a=Math.imul(a^(a>>>16),0x7feb352d); a=Math.imul(a^(a>>>15),0x846ca68b);
  return ((a^(a>>>16))>>>0)/4294967296;
}
export function noise(x,z,k=0){
  const i=Math.floor(x), j=Math.floor(z);
  let u=x-i,v=z-j; u=u*u*(3-2*u); v=v*v*(3-2*v);
  return mix(mix(hash(i,j,k),hash(i+1,j,k),u),mix(hash(i,j+1,k),hash(i+1,j+1,k),u),v);
}
export function trail(v){return -1.35-.39*v+Math.sin(v*.29-1)*1.6;}
const mill=project(-13,30);
const cottage=project(-29,21);
const islands=[[13,54,32,6.9],[-6,69,36,3.7],[31,65,40,3.2],[-39,-36,38,7.5],[22,-44,31,5]];
const neighbours=[[0,1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
const editable=b=>b===B.AIR||water(b)||placeable(b);
const targetable=b=>!water(b)&&b!==B.GRASS;

// Ray/axis-aligned box intersection shared by small decorations and wisps.
export function rayBox(origin,dir,min,max){
  let near=0,far=Infinity;
  for(let i=0;i<3;i++){
    if(!dir[i]){if(origin[i]<min[i]||origin[i]>max[i])return Infinity;continue;}
    const a=(min[i]-origin[i])/dir[i],b=(max[i]-origin[i])/dir[i];
    near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
    if(near>far)return Infinity;
  }
  return near;
}

export class World {
  constructor(edits=[]) {
    this.data=new Uint8Array(AREA*HEIGHT);
    this.heights=new Uint8Array(AREA); // Natural surface, ignoring trees and buildings
    this.top=new Uint8Array(AREA);
    this.edits=new Map();
    this.lights=new Set(); this.shrines=[]; this.props=[]; this.dirty=new Set();
    this.makeTerrain(); this.buildings(); this.grow(); this.skyRocks(); this.makeShrines();
    // Replay only valid cells. Old saves use packed numeric offsets; never
    // wrap out-of-range ids through Uint8Array or overwrite the bottom layer.
    if(Array.isArray(edits)||edits instanceof Map)for(const pair of edits){
      if(!Array.isArray(pair))continue;
      const [i,b]=pair;
      if(!Number.isInteger(i)||i<AREA||i>=this.data.length||!editable(b))continue;
      this.data[i]=b;this.edits.set(i,b);
    }
    for(let i=0;i<this.data.length;i++){
      const b=this.data[i];
      if (b) this.top[i%AREA]=Math.floor(i/AREA);
      if (b===B.TORCH || b===B.LAMP || b===B.CORE) this.lights.add(i);
    }
  }
  get(x,y,z){return inside(x,y,z)?this.data[key(x,y,z)]:0;}
  put(x,y,z,id){if(inside(x,y,z))this.data[key(x,y,z)]=id;}
  ground(x,z){return this.heights[key(x,0,z)]||0;}
  floor(x,z,from=HEIGHT-1){
    if(!inside(x,0,z))return 0;
    for(let y=Math.min(this.top[key(x,0,z)],Math.floor(from));y>=0;y--)
      if(solid(this.get(x,y,z)))return y+1;
    return 0;
  }
  edit(x,y,z,b){
    if(!Number.isInteger(x)||!Number.isInteger(y)||!Number.isInteger(z)||!inside(x,y,z)||!y||!editable(b))return false;
    const old=this.get(x,y,z);
    if(old===B.ROOT||old===b)return false;
    const i=key(x,y,z); this.data[i]=b; this.edits.set(i,b);
    if(b===B.TORCH || b===B.LAMP || b===B.CORE) this.lights.add(i); else this.lights.delete(i);
    const p=i%AREA; this.top[p]=Math.max(y,this.top[p]);
    while(this.top[p]&&!this.data[p+this.top[p]*AREA])this.top[p]--;
    for(let a=x-1;a<=x+1;a++)for(let c=z-1;c<=z+1;c++)if(inside(a,0,c))
      this.dirty.add(`${Math.floor(a/CHUNK)},${Math.floor(c/CHUNK)}`);
    return true;
  }
  supported(x,y,z,id){
    if(solid(this.get(x,y-1,z)))return true;
    if(id!==B.TORCH)return false;
    // The mine also has torches attached to walls.
    return neighbours.some(([dx,dy,dz])=>!dy&&solid(this.get(x+dx,y,z+dz)));
  }
  canPlace(x,y,z,id){
    if(!inside(x,y,z)||!y||!placeable(id))return false;
    const old=this.get(x,y,z);
    if(old===id||(old&&old!==B.GRASS&&!water(old)))return false;
    if(plant(id)||id===B.TORCH)return !water(old)&&this.supported(x,y,z,id);
    return solid(this.get(x,y-1,z))||neighbours.some(([dx,dy,dz])=>solid(this.get(x+dx,y+dy,z+dz)));
  }
  // A mined cell and its detached decorations form a single action. Use edit
  // for each change so lights, column heights, saves and chunk seams agree.
  remove(x,y,z){
    const b=this.get(x,y,z);
    if(!b||water(b)||b===B.ROOT)return [];
    const flood=neighbours.some(([dx,dy,dz])=>water(this.get(x+dx,y+dy,z+dz)));
    if(!this.edit(x,y,z,flood?B.WATER:B.AIR))return [];
    const drops=[b];
    if(solid(b))for(const [dx,dy,dz] of neighbours){
      const a=x+dx,h=y+dy,c=z+dz,id=this.get(a,h,c);
      if((id===B.TORCH||(dy&&plant(id)))&&!this.supported(a,h,c,id)){
        if(this.edit(a,h,c,B.AIR)&&id!==B.GRASS)drops.push(id);
      }
    }
    return drops;
  }
  makeTerrain(){
    for(let z=-R;z<R;z++)for(let x=-R;x<R;x++){
      const u=CS*x+SN*z,v=SN*x-CS*z, n=noise(x/13,z/13,11), rough=noise(x/4,z/4,21);
      const variance=(n-.5)*4+(rough-.5)*1.5;
      const d=Math.hypot(x,z), rim=clamp((d-45)/40,0,1);
      let h=16+variance+4*noise(x/27,z/27,30)+rim*(3+10*noise(x/18,z/18,8));
      if(v>-14){
        const shore=-.35+1.6*Math.sin(v*.265)+.029*v+variance*.43;
        const lake=Math.min(u-shore, 11.5+v*.4+variance-u, v-3.9+u*.33+variance, 53-v+variance*2);
        const slope=17.35-v*.161+variance*.48+Math.max(0,-u-5)*.23;
        h=mix(h,Math.max(13.5,slope),clamp(Math.min((v+14)/12,(u+34)/19,(45-v)/14,(27+v*.35-u)/8),0,1));
        h+=Math.max(0,1-Math.hypot((u-32)/14,(v-35)/20))*(12+variance);
        h=mix(h,11.5-lake*.41,clamp((lake+3)/4.4,0,1));
        h+=Math.max(0, 1-Math.hypot((u+28)/13,(v-46)/14))*10;
      }
      // Craggy, snow-capped ridges enclose the lake.
      for(const [a,b,c,r] of [[-38,73,26,29],[-13,83,35,32],[0,86,27,20],[23,85,22,29],[54,74,32,22]]){
        const f=1-Math.hypot((u-a)/r,(v-b)/(r*1.1));
        if(f>0)h=Math.max(h,13+f*c+variance*1.2+2*noise(u*.6,v*.2,7));
      }
      h=mix(h,17,clamp(1.8-d*.32,0,1));
      for(const [cx,cz,base] of [[...mill,15],[...cottage,17]]){
        h=mix(h,base,clamp((10-Math.max(Math.abs(x-cx),Math.abs(z-cz)))/4,0,1));
      }
      const pathDist=Math.abs(u-trail(v));
      const onPath=v>=-9&&v<=28&&pathDist<1.04+(rough-.5)*.97;
      if(onPath)h=mix(h, Math.max(15,17.9-v*.15),clamp((v-2)/6,0,.85));
      h=clamp(Math.floor(h),6,HEIGHT-10);this.heights[key(x,0,z)]=h;
      const ridge=h>25+3*n;
      const surface=h<=SEA||h===SEA+1&&n<.55?B.SAND:onPath?B.PATH:h>30+4*noise(x/6,z/6,9)?B.SNOW:
        ridge?(noise(x/7,z/7,1)<.3?B.SLATE:B.ROCK):B.TURF;
      for(let y=0;y<=Math.max(SEA,h);y++){
        let b=y>h?B.WATER:y===h?surface:y===0?B.ROOT:y>=h-3&&!ridge?(surface===B.SAND?B.SAND:B.EARTH):B.ROCK;
        if(y>1&&y<=h-3){
          const tunnel=8+Math.sin(x*.19+z*.086)*2.5+Math.sin(z*.12)*1.7;
          const hollow=noise(x/10,z/10,6);
          if(Math.abs(y-tunnel)<(hollow-.425)*10 && y<h-3 && (h>SEA+1 || y<h-4))b=B.AIR;
          else if(hash(x,z,y+55)<.032 && y<23)b=B.ORE;
          else if(y<4)b=B.SLATE;
        }
        this.put(x,y,z,b);
      }
    }
    // A walk-in mine, with a prism vein visible in the walls.
    const [cx,cz]=project(-20,7);
    for(let s=0;s<22;s++)for(let i=-1;i<=1;i++){
      const base=17-Math.floor(s*.5), x=cx-s, z=cz+i;
      this.put(x,base,z,B.ROCK);
      for(let j=1;j<=4;j++)this.put(x,base+j,z,B.AIR);
      if(s>4&&s%3===0)this.put(x,base+2,cz-2,B.ORE);
    }
  }
  buildings(){
    const put=this.put.bind(this);
    const box=(x,y,z,w,h,d,b)=>{for(let dx=0;dx<w;dx++)for(let dy=0;dy<h;dy++)for(let dz=0;dz<d;dz++)put(x+dx,y+dy,z+dz,b);};
    const house=(cx,cz,base,r,wall)=>{
      for(let x=-r;x<=r;x++)for(let z=-r;z<=r;z++){
        box(cx+x,base-2,cz+z,1,3,1,B.BRICK);
        for(let y=1;y<=wall;y++){
          const edge=Math.abs(x)===r||Math.abs(z)===r;
          let id=edge?B.PLASTER:0;
          if(edge&&(y===wall||y===1||Math.abs(x)===r&&Math.abs(z)===r||x===0||z===0))id=B.LOG;
          if(edge&&Math.abs(x*z)===r*2&&(y===2||y===3))id=B.GLASS;
          if(z===r&&x===0&&y<=3)id=0;
          put(cx+x,base+y,cz+z,id);
        }
      }
      for(let i=-r-1;i<=r+1;i++){
        const y=base+wall+r+1-Math.abs(i);
        box(cx+i,y,cz-r-1,1,1,r*2+3,B.ROOF);
        for(const s of [-1,1]){
          for(let h=base+wall+1;h<y;h++)put(cx+i,h,cz+s*r,i===0?B.LOG:B.PLASTER);
          put(cx+i,y-1,cz+s*(r+1),B.LOG);
        }
      }
      box(cx-r+1,base+wall,cz-1,1,5,1,B.BRICK);
      this.props.push({type:'smoke',x:cx-r+1.5,y:base+wall+5,z:cz-.5});
      put(cx+1,base+3,cz+r+1,B.LAMP);put(cx-2,base+2,cz-r+1,B.LAMP);
      box(cx-1,base,cz+r+1,3,1,2,B.PLANK);
    };
    const [mx,mz]=mill;
    house(mx,mz,15,3,8); house(...cottage,17,4,4);
    box(mx-4,19,mz-4,9,1,9,B.LOG);
    box(mx-2,19,mz-2,5,1,5,0);
    box(mx,23,mz+4,1,1,2,B.LOG);
    this.props.push({type:'rotor',x:mx+.5,y:23.5,z:mz+6.1});
    // Timber pier with stout posts and lanterns.
    const [px,pz]=project(-2,18);
    for(let i=-3;i<9;i++)for(let k=-1;k<2;k++){
      const x=px+i,z=pz+k;
      put(x,13,z,B.PLANK);
      if(Math.abs(k)===1&&i%4===0){
        box(x,9,z,1,6,1,B.LOG);
        if(k===-1&&i===8)put(x,15,z,B.LAMP);
      }
    }
    const [cx,cz]=project(-20,7);
    for(let i=0;i<18;i+=5){
      const y=18-Math.floor(i*.5);
      box(cx-i,y,cz-2,1,4,1,B.LOG);box(cx-i,y,cz+2,1,4,1,B.LOG);
      box(cx-i,y+3,cz-2,1,1,5,B.LOG);
      put(cx-i,y+2,cz-1,B.TORCH);
    }
    for(const v of [9,17,24]){
      const [x,z]=project(trail(v)-2.6,v);
      const y=this.ground(x,z)+1;
      this.props.push({type:'post',x:x+.5,y,z:z+.5});
    }
  }
  tree(cx,base,cz,kind,size){
    const pine=kind===B.PINE, trunk=kind===B.GOLD?B.BIRCH:B.LOG;
    for(let i=0;i<size;i++)this.put(cx,base+i,cz,trunk);
    const start=pine?2:size-3, end=pine?size+1:size+1;
    for(let y=start;y<=end;y++){
      const r=pine?Math.min(3.7,(end-y)*.37+.28+((end-y)%2)*.84):[1.7,2.8,3.15,2.55,1.58][y-start];
      const off=pine?0:hash(cx,cz)*1.7-.85;
      for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        if(Math.hypot(i-off,j+off)>r+hash(cx+i,cz+j,y)*.99-.44)continue;
        if(!this.get(cx+i,base+y,cz+j))this.put(cx+i,base+y,cz+j,kind);
      }
    }
    if(pine)this.put(cx,base+end,cz,B.PINE);
  }
  grow(){
    const anchors=[[-8,6,B.LEAF,6],[-15,12,B.LEAF,6],[-18,19,B.GOLD,6],[-23,30,B.PINE,9],
      [-6,35,B.PINE,7],[-4,39,B.PINE,8],[3,54,B.LEAF,6],[17,10,B.LEAF,7],[20,14,B.GOLD,6],
      [22,19,B.PINE,11],[22,22,B.PINE,8],[30,25,B.LEAF,7],[-8,-6,B.GOLD,6],[8,-8,B.LEAF,6]];
    for(const [u,v,b,s] of anchors){const [x,z]=project(u,v);if(this.ground(x,z)>SEA)this.tree(x,this.ground(x,z)+1,z,b,s);}
    for(let z=-R+3;z<R-3;z++)for(let x=-R+3;x<R-3;x++){
      const y=this.ground(x,z),u=CS*x+SN*z,v=SN*x-CS*z;
      if(this.get(x,y,z)!==B.TURF||this.get(x,y+1,z))continue;
      if((v>-6&&v<39&&u>-23&&u<21)||(v>40&&y>=22)||Math.hypot(x-cottage[0],z-cottage[1])<9||Math.hypot(x,z)<8)continue;
      const f=noise(x/14,z/14,14);
      if(hash(x,z,33)>(.006+f*.031))continue;
      let clear=true;
      for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)if(solid(this.get(x+i,y+3,z+j)))clear=false;
      if(!clear)continue;
      const b=(y>21||f>.55||hash(x,z,5)<.4)?B.PINE:hash(x,z,6)<.26?B.GOLD:B.LEAF;
      this.tree(x,y+1,z,b,(b===B.PINE?7:5)+Math.floor(hash(x,z,17)*4));
    }
    for(let z=-R;z<R;z++)for(let x=-R;x<R;x++){
      const y=this.ground(x,z);
      if(this.get(x,y,z)!==B.TURF||this.get(x,y+1,z)||Math.hypot(x,z)<1.5)continue;
      const p=hash(x,z,123),cluster=noise(x/4,z/4,8);
      if(p<.32+cluster*.24){
        const f=noise(x/3,z/3,24);
        const b=p<.035+Math.max(0,cluster-.4)*.3?[B.POPPY,B.BUTTERCUP,B.DAISY,B.IRIS][Math.min(3,Math.floor(f*4))]:B.GRASS;
        this.put(x,y+1,z,b);
      }
    }
    for(const [u,v,b] of [[0,3,B.POPPY],[1,3,B.DAISY],[2,4,B.POPPY],[-4,5,B.DAISY],[1,5,B.BUTTERCUP],[-4,4,B.POPPY],[-1,6,B.IRIS],[0,4,B.GRASS],[-2,8,B.DAISY],[0,9,B.POPPY],[-5,6,B.POPPY],[-6,7,B.BUTTERCUP],[-5,8,B.GRASS],[2,3,B.GRASS]]){
      const [x,z]=project(u,v);if(this.get(x,this.ground(x,z),z)===B.TURF)this.put(x,this.ground(x,z)+1,z,b);
    }
  }
  skyRocks(){
    for(const [u,v,y,r] of islands){
      const [x,z]=project(u,v);
      for(let a=-Math.ceil(r);a<=r;a++)for(let b=-Math.ceil(r);b<=r;b++){
        const d=Math.hypot(a,b*.98)+hash(a,b,4)*1.55;
        if(d>=r)continue;
        const depth=(r-d)*1.15+hash(a,b,91)*2.2;
        for(let h=0;h<=depth;h++)this.put(x+a,y-h,z+b,h===0?B.TURF:h<2?B.EARTH:h>depth-1&&hash(a,b,23)<.16?B.ORE:B.ROCK);
        if(hash(a,b,51)<.28)this.put(x+a,y+1,z+b,B.GRASS);
        if(d>r-1.25&&hash(a,b,75)<.35)for(let i=0;i<hash(a,b,76)*5;i++)this.put(x+a,y-i,z+b,B.LEAF);
      }
      this.tree(x-1,y+1,z-1,r>4?B.LEAF:B.PINE,r>4?5:4);
      if(r>5){this.tree(x+2,y+1,z-2,B.PINE,7); this.put(x+2,y+1,z+1,B.ORE);}
      if(u===13){
        for(let i=-1;i<=0;i++){
          for(let k=2;k<=6;k++)this.put(x+i,y,z+k,B.WATER);
          for(let j=y;j>SEA;j--)this.put(x+i,j,z+6,B.FALL);
          this.props.push({type:'mist',x:x+i+.5,y:SEA+.9,z:z+6.5});
        }
      }
    }
  }
  makeShrines(){
    for(const [cx,cz,name] of [[...project(-34,39),'Pinecrest'],[...project(41,18),'Eastwatch'],[...project(7,-42),'Sunfall']]){
      const y=this.ground(cx,cz)+1;
      for(let dx=-4;dx<=4;dx++)for(let dz=-4;dz<=4;dz++){
        const d=Math.max(Math.abs(dx),Math.abs(dz));
        for(let h=y;h<y+15;h++)this.put(cx+dx,h,cz+dz,0);
        if(d>2)continue;
        for(let h=-4;h<=0;h++)this.put(cx+dx,y+h,cz+dz,hash(dx,dz,h)<.22?B.MOSS:B.BRICK);
        if(Math.abs(dx)===2&&Math.abs(dz)===2){
          for(let k=1;k<=4;k++)this.put(cx+dx,y+k,cz+dz,k===4?B.LAMP:B.SLATE);
        }
      }
      this.put(cx,y+1,cz,B.SLATE);this.put(cx,y+2,cz,B.CORE);
      this.shrines.push({x:cx,z:cz,y:y+2,name});
    }
  }
  // Distances are always measured in blocks, including for line-of-sight tests
  // that pass the full vector to another entity instead of a unit direction.
  ray(origin,dir,reach=7,accept=targetable){
    const length=Math.hypot(...dir);
    if(!length||!Number.isFinite(length)||!Number.isFinite(reach)||reach<0||!origin.every(Number.isFinite))return null;
    const step=dir.map(Math.sign),delta=dir.map(n=>n?length/Math.abs(n):Infinity);
    const pos=origin.map((n,i)=>step[i]<0?Math.ceil(n)-1:Math.floor(n));
    const next=origin.map((n,i)=>step[i]?Math.abs(pos[i]+(step[i]>0?1:0)-n)*delta[i]:Infinity);
    let distance=0, side=-1;
    while(distance<=reach){
      const [x,y,z]=pos, b=this.get(x,y,z);
      if(b&&accept(b)){
        let hit=distance;
        if(plant(b)||b===B.TORCH){
          // Match the renderer's seeded sizes and offsets instead of treating
          // the empty space around a flower or above short grass as a wall.
          const torch=b===B.TORCH,s=torch?1:(b===B.GRASS?.53:.76)+hash(x,z,50)*.37;
          const cx=x+.5+(torch?0:hash(x,z,11)*.36-.18),cz=z+.5+(torch?0:hash(x,z,12)*.36-.18);
          const r=torch?.19:s*.4;
          hit=Math.max(distance,length*rayBox(origin,dir,[cx-r,y,cz-r],[cx+r,y+s,cz+r]));
        }
        if(hit<=reach&&hit<=Math.min(...next)){
          const place=[...pos];
          if(side>=0)place[side]-=step[side];
          return {x,y,z,b,place,distance:hit};
        }
      }
      if((x< -R&&step[0]<=0)||(x>=R&&step[0]>=0)||(z< -R&&step[2]<=0)||(z>=R&&step[2]>=0)||
         (y<0&&step[1]<=0)||(y>=HEIGHT&&step[1]>=0))break;
      // A corner crossing enters one diagonal voxel, not three successive
      // zero-width cells. Pick a deterministic face for the placement preview.
      distance=Math.min(...next);side=-1;
      for(let i=0;i<3;i++)if(next[i]===distance){
        pos[i]+=step[i];next[i]+=delta[i];
        if(side<0||delta[i]<delta[side])side=i;
      }
    }
    return null;
  }
}
