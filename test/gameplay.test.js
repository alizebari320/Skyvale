import {test} from 'node:test';
import assert from 'node:assert/strict';
import {World, AREA, HEIGHT, R, key} from '../src/world.js';
import {B, recipes, craft, inventory, solid, placeable} from '../src/items.js';
import {player, blocked, overlaps, motion, restorePlayer, spawnPlayer} from '../src/player.js';

// Isolated flat test area above all generated terrain.
const world=new World();
const flat=()=>{
  for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++){
    world.edit(x,59,z,B.ROCK);
    for(let y=60;y<=68;y++)world.edit(x,y,z,B.AIR);
  }
  const p={...player(),y:60,yaw:0,pitch:0};
  return {p,world,keys:new Set(),settings:{step:true},pad:{x:0,y:0},sfx(){},
    damage(n){p.health-=n;p.invulnerable=1;}};
};

test('DDA uses real reach, first obstacles, direction-aware boundaries and stable corner crossings',()=>{
  flat();
  const origin=[.5,61.5,.5];
  world.edit(0,61,-2,B.GLASS);world.edit(0,61,-3,B.ORE);
  assert.equal(world.ray(origin,[0,0,-100],1.499),null);
  const hit=world.ray(origin,[0,0,-100],1.5);
  assert.equal(hit.b,B.GLASS);assert.equal(hit.distance,1.5);assert.deepEqual(hit.place,[0,61,-1]);
  assert.equal(world.ray(origin,[0,0,0]),null);
  assert.equal(world.ray(origin,[NaN,0,-1]),null);
  assert.equal(world.ray([.5,61.5,-2],[0,0,-1]).b,B.ORE);
  world.edit(1,61,0,B.LOG);world.edit(1,61,1,B.PLANK);
  assert.equal(world.ray(origin,[1,0,1]).b,B.PLANK);
  world.edit(0,61,-1,B.WATER);
  assert.equal(world.ray(origin,[0,0,-1]).b,B.GLASS);
  world.edit(0,61,-1,B.TORCH);
  assert.equal(world.ray(origin,[0,0,-1]).b,B.TORCH);
  assert.equal(world.ray([.01,61.5,.5],[0,0,-1]).b,B.GLASS);
  assert.equal(world.ray(origin,[0,0,-1],7,solid).b,B.GLASS);
});

test('decorations require support, detach once, dirty chunk seams and remove their lights',()=>{
  flat();world.dirty.clear();
  assert.equal(world.canPlace(-1,62,0,B.ROCK),false);
  world.edit(-1,62,0,B.ROCK);
  assert.equal(world.canPlace(-1,63,0,B.POPPY),true);
  assert.equal(world.canPlace(0,62,0,B.POPPY),false);
  assert.equal(world.canPlace(0,62,0,B.TORCH),true);
  world.edit(-1,63,0,B.POPPY);world.edit(0,62,0,B.TORCH);
  assert.equal(world.lights.has(key(0,62,0)),true);
  assert.deepEqual(world.remove(-1,62,0),[B.ROCK,B.POPPY,B.TORCH]);
  assert.deepEqual(world.remove(-1,62,0),[]);
  assert.equal(world.lights.has(key(0,62,0)),false);
  assert.equal(world.top[key(-1,0,0)],59);
  assert.equal(world.dirty.size,4);
  world.edit(0,60,0,B.WATER);world.edit(1,60,0,B.LOG);
  assert.deepEqual(world.remove(1,60,0),[B.LOG]);assert.equal(world.get(1,60,0),B.WATER);
  assert.equal(world.canPlace(1,60,0,B.TORCH),false);
  assert.equal(world.canPlace(1,60,0,B.ROCK),true);
});

test('invalid edits cannot inject items, wrap ids, alter bedrock or alias neighbouring cells',()=>{
  const i=key(0,66,0);
  const w=new World([[i,B.DRILL],[key(0,0,0),0],[AREA*HEIGHT,B.ROCK],[-1,B.LOG],[i+1,B.GLASS]]);
  assert.equal(w.get(0,66,0),0);assert.equal(w.get(0,0,0),B.ROOT);
  assert.deepEqual([...w.edits],[[i+1,B.GLASS]]);
  for(const id of [B.BERRY,B.PICK,B.ROOT,B.CORE,-1,1.1,256+B.TURF]){
    assert.equal(placeable(id),false);assert.equal(w.edit(0,66,0,id),false);
  }
  assert.equal(w.edit(.5,66,0,B.ROCK),false);assert.equal(w.edit(1,66,0,B.GLASS),false);
});

test('restored inventory preserves zero counts and valid slots; crafting is atomic',()=>{
  const {bag,belt,slot}=inventory({bag:{[B.LOG]:0,[B.PICK]:4,[B.ORE]:-2},belt:[B.LOG,B.LOG,B.WATER],slot:20});
  assert.equal(bag[B.LOG],0);assert.equal(bag[B.PICK],1);assert.equal(bag[B.ORE],undefined);
  assert.equal(belt.length,9);assert.deepEqual(belt.slice(0,3),[B.LOG,0,0]);assert.equal(slot,0);
  const before={...bag};assert.equal(craft(bag,recipes[0]),false);assert.deepEqual(bag,before);
  assert.equal(craft(bag,{out:B.WINGS,n:1,cost:[]}),false);
  bag[B.LOG]=1;const boards=bag[B.PLANK];assert.ok(craft(bag,recipes[0]));
  assert.equal(bag[B.LOG],0);assert.equal(bag[B.PLANK],boards+4);assert.equal(craft(bag,recipes[0]),false);
});

test('horizontal collision stops flush, respects headroom, and auto-step cannot bypass a roof',()=>{
  const g=flat(),{p}=g;g.keys.add('KeyW');
  world.edit(0,60,-1,B.ROCK);world.edit(0,62,0,B.ROCK);
  motion(g,.25);assert.equal(p.z,.29);assert.equal(p.vz,0);assert.equal(p.y,60);
  assert.equal(overlaps(p,0,60,-1),false);assert.equal(blocked(world,p.x,p.y,p.z),false);
  world.edit(0,62,0,B.AIR);g.settings.step=false;motion(g,.15);assert.equal(p.z,.29);
  g.settings.step=true;motion(g,.15);assert.equal(p.y,61);assert.ok(p.z<0);
  p.flying=true;p.x=R-.29;p.yaw=Math.PI/2;motion(g,.5);assert.ok(p.x<=R-.29);
});

test('long frames do not tunnel through a single block or take fall damage twice',()=>{
  const g=flat(),{p}=g;p.y=72;p.vy=-31;p.grounded=false;
  motion(g,.7);assert.equal(p.y,60);assert.ok(p.grounded);assert.equal(p.health,4);
  motion(g,.1);assert.equal(p.health,4);assert.equal(p.vy,0);
  world.edit(0,62,0,B.ROCK);p.leap=.13;motion(g,.04);
  assert.ok(p.y<=60.2);assert.equal(blocked(world,p.x,p.y,p.z),false);
});

test('water cushions a fall, supports descent and resurfacing, and limits oxygen use to submerged eyes',()=>{
  const g=flat(),{p}=g;
  for(let y=60;y<=63;y++)world.edit(0,y,0,B.WATER);
  p.y=69;p.vy=-31;p.grounded=false;motion(g,.35);assert.ok(p.wet);assert.equal(p.health,10);
  g.keys.add('KeyC');motion(g,1);assert.equal(p.y,60);assert.ok(p.air<12);
  p.air=.02;motion(g,.04);assert.ok(p.health<10);
  g.keys.clear();g.keys.add('Space');motion(g,.7);assert.ok(p.y>63);assert.ok(p.air>0);
  p.flying=true;g.keys.clear();g.keys.add('KeyC');motion(g,.1);assert.ok(!p.wet);assert.ok(p.vy<0);
});

test('sprint speed is normalized, blocked sprint conserves energy and exhausted players recover',()=>{
  const g=flat(),{p}=g;g.keys.add('ShiftLeft');g.keys.add('KeyW');g.keys.add('KeyD');
  motion(g,.2);assert.ok(p.running&&p.energy<100);assert.ok(Math.hypot(p.vx,p.vz)<=7.4);
  p.energy=0;motion(g,.1);assert.ok(p.exhausted&&!p.running);
  g.keys.clear();motion(g,3);assert.ok(!p.exhausted);
  Object.assign(p,player(),{y:60,yaw:0});g.keys.add('ShiftLeft');g.keys.add('KeyW');
  world.edit(0,60,-1,B.ROCK);world.edit(0,61,-1,B.ROCK);motion(g,.5);
  assert.ok(!p.running);assert.equal(p.energy,100);
});

test('safe respawn avoids deep holes and flooding; a restored airborne player gets no extra jump or flight',()=>{
  const w=new World();
  for(let y=12;y<=17;y++)w.edit(0,y,0,0);
  const p=spawnPlayer(w);assert.ok(p.x!==.5||p.z!==.5);assert.equal(blocked(w,p.x,p.y,p.z),false);
  w.edit(0,17,0,B.TURF);w.edit(0,18,0,B.WATER);
  const safe=restorePlayer(w,{...player(),health:0},false);assert.equal(safe.health,10);
  assert.ok(safe.x!==.5||safe.z!==.5);
  const air=restorePlayer(w,{...player(),y:65,flying:true,vy:99},false);
  assert.equal(air.flying,false);assert.equal(air.vy,0);assert.equal(air.grounded,false);assert.equal(air.coyote,0);
  assert.equal(restorePlayer(w,{...air,flying:true},true).flying,true);
});
