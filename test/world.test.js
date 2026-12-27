import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, R, HEIGHT, key, inside, project } from '../src/world.js';
import { B, recipes, craft, initialBag, solid, mineTime } from '../src/items.js';
import { player, motion, blocked, overlaps } from '../src/player.js';

const w=new World();
test('spawn, world bounds, and landmark resources',()=>{
  const p=player();
  assert.equal(w.floor(0,0),p.y);
  assert.equal(blocked(w,p.x,p.y,p.z),false);
  assert.equal(blocked(w,p.x,p.y-.1,p.z),true);
  assert.equal(inside(-R,0,-R),true);
  assert.equal(inside(R,0,0),false);
  assert.equal(w.edit(0,0,0,0),false);
  assert.equal(w.edit(R,1,0,B.ROCK),false);
  assert.equal(w.edit(0,HEIGHT,0,B.ROCK),false);
  assert.equal(w.shrines.length,3);
  for(const {x,y,z}of w.shrines){
    assert.equal(w.get(x,y,z),B.CORE);
    assert.equal(w.get(x+1,y,z),0);
    assert.ok([B.BRICK,B.MOSS].includes(w.get(x+1,y-2,z)));
    assert.ok(w.lights.has(key(x,y,z)));
  }
  const [x,z]=project(-20,7);
  assert.equal(w.get(x-6,16,z-2),B.ORE);
});
test('edits, light sources and top surface survive serialization',()=>{
  const before=w.get(-1,60,0);
  assert.equal(before,0);
  assert.ok(w.edit(-1,60,0,B.LAMP));
  assert.equal(w.dirty.size,4);
  assert.equal(w.floor(-1,0),61);
  const restored=new World(JSON.parse(JSON.stringify([...w.edits])));
  assert.equal(restored.get(-1,60,0),B.LAMP);
  assert.equal(restored.lights.has(key(-1,60,0)),true);
  restored.edit(-1,60,0,0);
  assert.equal(restored.lights.has(key(-1,60,0)),false);
  assert.ok(restored.floor(-1,0)<60);
  w.edit(-1,60,0,0);
});
test('every core is reachable on foot before flight is unlocked',()=>{
  const queue=[[0,18,0]], visited=new Set([key(0,18,0)]);
  const pending=new Set(w.shrines);
  for(const [x,y,z] of queue){
    for(const s of pending)if(Math.hypot(s.x-x,s.z-z)<2&&Math.abs(s.y-y)<2)pending.delete(s);
    if(!pending.size)break;
    for(const [i,j] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){
      const h=w.floor(i,j,y),index=key(i,h,j);
      if(!h||h<y-1||visited.has(index)||blocked(w,i+.5,h,j+.5)||w.get(i,h,j)===B.WATER)continue;
      visited.add(index);queue.push([i,h,j]);
    }
  }
  assert.deepEqual([...pending].map(s=>s.name),[]);
});
test('targeting across negative coordinates returns the correct face and reach',()=>{
  const o=[.5,61.5,.5];
  w.edit(-3,61,0,B.PLANK);
  const hit=w.ray(o,[-1,0,0]);
  assert.equal(hit.distance,2.5);
  assert.deepEqual(hit.place,[-2,61,0]);
  assert.equal(w.ray(o,[-1,0,0],2),null);
  assert.equal(w.ray(o,[0,1,0]),null);
  const down=w.ray([.5,19.62,.5],[0,-1,0]);
  assert.deepEqual(down.place,[0,18,0]);
  assert.equal(overlaps(player(),...down.place),true);
  w.edit(-3,61,0,0);
});
test('the craft operation is atomic, tools cannot be duplicated, wings consume all cores',()=>{
  const supplies={...initialBag};
  const wings=recipes.find(r=>r.out===B.WINGS),boards=recipes.find(r=>r.out===B.PLANK);
  assert.equal(craft(supplies,wings),false);assert.deepEqual(supplies,initialBag);
  assert.equal(craft(supplies,boards),true);assert.equal(supplies[B.LOG],initialBag[B.LOG]-1);
  assert.equal(supplies[B.PLANK],initialBag[B.PLANK]+4);
  supplies[B.CORE]=3;assert.equal(craft(supplies,wings),true);assert.equal(supplies[B.CORE],0);
  assert.equal(craft(supplies,wings),false);
  assert.ok(mineTime(B.ROCK,B.PICK)<mineTime(B.ROCK,B.AXE));
  assert.ok(mineTime(B.LOG,B.AXE)<mineTime(B.LOG,B.PICK));
});
test('target a flower above grass, pass through low wild grass',()=>{
  const ray=()=>w.ray([.5,19.62,.5],[0,-1,0]);
  w.edit(0,18,0,B.POPPY);assert.equal(ray().b,B.POPPY);
  w.edit(0,18,0,B.GRASS);assert.equal(ray().b,B.TURF);
  w.edit(0,18,0,0);
});
test('jump, land, sprint, fly and stop at the world edge',()=>{
  const p=player(),g={world:w,p,keys:new Set(),pad:{x:0,y:0},settings:{step:true},damage:()=>{},sfx:()=>{}};
  function frames(n){for(let i=0;i<n;i++)motion(g,1/90);}
  p.leap=.12;frames(33);assert.ok(p.y>19.3);frames(56);assert.equal(p.y,18);assert.ok(p.grounded);
  g.keys.add('KeyW');g.keys.add('ShiftLeft');frames(40);
  assert.ok(p.z<0&&p.energy<100);
  g.keys.clear();p.flying=true;g.keys.add('Space');frames(480);assert.ok(p.y>50);
  g.keys.clear();p.yaw=Math.PI/2;g.keys.add('KeyW');frames(1000);
  assert.ok(p.x<R&&p.x>R-1);
  assert.equal(solid(B.WATER),false);assert.equal(solid(B.GLASS),true);
});
