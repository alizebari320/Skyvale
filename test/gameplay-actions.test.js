import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {B, initialBelt} from '../src/items.js';
import {player} from '../src/player.js';

// Keep the game, physics, input and inventory code intact, substituting only
// the DOM menu and WebGL renderer so this suite runs without a display.
const {outputFiles}=await build({entryPoints:['src/game.js'],bundle:true,write:false,format:'esm',
  plugins:[{name:'headless',setup(api){
    api.onLoad({filter:/\/(ui|view)\.js$/},()=>({contents:`
      export class UI {
        constructor(g){this.g=g;this.hud={};}
        open(page){this.g.screen=page;this.g.clearInput();}
        close(){this.g.screen='';this.g.clearInput();}
        assign(i){this.assigned=i;}
        refresh(){} toast(){} hurt(){} tick(){}
      }
      export class View { async init(progress){progress(1,'ready');} draw(){this.drawn=true;} burst(){} }
    `}));
  }}]});
const {Game}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

class Element extends EventTarget {
  style={};
  classList={toggle(){}};
  setPointerCapture(){}
}
const event=(target,type,props={})=>target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),props));
async function setup(){
  const canvas=new Element(),pad=new Element();
  globalThis.innerWidth=800;globalThis.innerHeight=600;
  globalThis.window=new Element();globalThis.requestAnimationFrame=()=>{};
  globalThis.document=Object.assign(new Element(),{
    body:new Element(),querySelector:s=>s==='#world'?canvas:pad,querySelectorAll:()=>[],
    exitPointerLock(){this.pointerLockElement=null;}
  });
  let saved,progress;
  const g=new Game({}, {save:s=>{saved=s;return true;},progress:f=>{progress=f;}});
  g.screen='main';await g.init();assert.ok(g.view.drawn);assert.equal(progress,1);
  g.screen='';g.animals=[];g.wispAt=Infinity;
  g.p={...player(),y:60,yaw:0,pitch:0};
  g.saved=()=>saved;
  return g;
}

test('title and menus block gameplay; remaps release by physical key, Shift+Digit1 uses the physical slot',async()=>{
  const g=await setup();
  const key=(code,props={})=>event(document,'keydown',{code,...props});
  g.ui.open('main');
  for(const code of ['Space','KeyE','KeyX','KeyQ','KeyM','Digit5','KeyP','Tab'])key(code);
  assert.equal(g.screen,'main');assert.equal(g.started,false);assert.equal(g.keys.size,0);assert.equal(g.slot,0);
  g.ui.open('pack');key('Digit1',{key:'!',shiftKey:true});assert.equal(g.ui.assigned,0);
  key('Tab');assert.equal(g.screen,'pack');g.ui.close();
  g.hooks.bindings=code=>code==='KeyI'?'KeyW':null;
  key('KeyW');assert.equal(g.keys.size,0);key('KeyI');assert.ok(g.keys.has('KeyW'));
  g.hooks.bindings=code=>code;event(window,'keyup',{code:'KeyI'});assert.equal(g.keys.size,0);
  key('KeyX');key('Space');key('Escape');assert.equal(g.screen,'pause');
  assert.equal(g.mine,false);assert.equal(g.p.leap,0);assert.equal(g.keys.size,0);
});

test('all capture buttons are consumed, motion is relative, and loss of focus clears every source',async()=>{
  const g=await setup(),c=g.canvas;
  let requests=0;c.requestPointerLock=()=>{requests++;};
  const down=button=>event(c,'pointerdown',{button,pointerType:'mouse'});
  const move=(movementX,movementY)=>event(document,'pointermove',{movementX,movementY,clientX:211,clientY:158});
  let actions=0;g.attack=g.pick=g.place=()=>actions++;
  for(const button of [0,1,2]){
    g.ui.close();move(80,20);down(button);move(40,10);
    document.pointerLockElement=c;event(document,'pointerlockchange');move(-211,-158);
    assert.equal(g.p.yaw,0);assert.equal(g.p.pitch,0);assert.equal(actions,0);
    assert.ok(!g.mine&&!g.use);event(document,'pointerup',{button});
    g.ui.open('pause');event(document,'pointerlockchange');
  }
  assert.equal(requests,3);g.ui.close();g.lock();document.pointerLockElement=c;event(document,'pointerlockchange');
  move(5,10);assert.equal(g.p.yaw,.0022*5);assert.equal(g.p.pitch,-.0022*10);
  g.settings.sensitivity=2;g.settings.invertY=true;move(5,10);assert.equal(g.p.pitch,.0022*10);
  move(2000,2000);assert.ok(g.p.yaw>Math.PI*2);assert.equal(g.p.pitch,1.554);
  down(0);down(2);event(window,'mouseup',{button:0});assert.ok(!g.mine&&g.use);
  event(window,'mouseup',{button:2});assert.equal(g.use,false);
  down(0);event(document,'keydown',{code:'KeyX'});event(document,'pointerup',{button:0});assert.ok(g.mine);
  event(window,'keyup',{code:'KeyX'});assert.equal(g.mine,false);
  down(0);event(document,'keydown',{code:'KeyW'});event(document,'fullscreenchange');
  assert.equal(g.keys.size,0);assert.equal(g.mine,false);
  down(2);event(window,'blur');assert.equal(g.screen,'pause');assert.ok(!g.use&&!g.mine&&!document.pointerLockElement);
});

test('lock failure allows retry without drag, and late acquisition cannot capture a menu',async()=>{
  const g=await setup();
  g.canvas.requestPointerLock=()=>Promise.reject(Error('unavailable'));
  g.lock();await Promise.resolve();assert.equal(g.input.pending,false);
  event(document,'pointermove',{clientX:100,clientY:50,movementX:100,movementY:50,buttons:1});
  assert.equal(g.p.yaw,0);assert.equal(g.p.pitch,0);
  g.canvas.requestPointerLock=()=>{};g.lock();assert.ok(g.input.pending);
  g.ui.open('pack');document.pointerLockElement=g.canvas;event(document,'pointerlockchange');
  assert.equal(g.screen,'pack');assert.equal(document.pointerLockElement,null);
});

test('keyboard re-lock survives zero coordinates, repeated button warps and zero-button motion while held',async()=>{
  const g=await setup(),c=g.canvas;
  c.requestPointerLock=()=>{};
  const move=(x,y,dx,dy)=>event(document,'pointermove',{
    clientX:x,clientY:y,movementX:dx,movementY:dy,pointerType:'mouse',button:-1,buttons:0
  });
  move(487,278,0,0);g.lock();document.pointerLockElement=c;event(document,'pointerlockchange');
  move(487,278,-719,-488);assert.equal(g.p.yaw,0);
  g.ui.open('pause');event(document,'pointerlockchange');move(0,0,0,0);
  g.ui.close();g.lock();document.pointerLockElement=c;event(document,'pointerlockchange');
  event(c,'pointerdown',{button:0,pointerType:'mouse'});
  for(let i=0;i<4;i++)move(0,0,-487,-278);
  move(0,0,0,0);assert.equal(g.p.yaw,0);assert.equal(g.p.pitch,0);assert.ok(g.mine);
  event(document,'pointermove',{pointerType:'mouse',button:0,buttons:2});assert.equal(g.mine,false);
});

test('a delayed lock drops old actions and keeps only new keystrokes from after the request',async()=>{
  const g=await setup();g.canvas.requestPointerLock=()=>{};
  event(document,'keydown',{code:'KeyX'});event(document,'keydown',{code:'KeyA'});
  g.lock();assert.ok(!g.mine&&!g.keys.size);
  event(document,'keydown',{code:'KeyW'});
  document.pointerLockElement=g.canvas;event(document,'pointerlockchange');
  assert.deepEqual([...g.keys],['KeyW']);assert.ok(!g.mine);
  document.pointerLockElement=null;event(document,'pointerlockchange');
  assert.equal(g.screen,'pause');assert.equal(g.keys.size,0);
});

test('mining checks the current aim, reach and tool; placement charges once and rejects body overlap',async()=>{
  const g=await setup(),w=g.world;g.mine=true;
  w.edit(0,61,-8,B.ORE);g.dig(2);assert.equal(w.get(0,61,-8),B.ORE);
  w.edit(0,61,-4,B.ORE);g.dig(.22);assert.ok(g.progress>.5);
  w.edit(0,61,-2,B.ROCK);g.dig(.17);assert.equal(w.get(0,61,-2),B.ROCK);assert.ok(g.progress<.5);
  g.select(1);g.dig(.23);assert.ok(g.progress<.25);g.select(0);g.dig(.4);
  assert.equal(w.get(0,61,-2),B.AIR);assert.equal(w.get(0,61,-4),B.ORE);
  assert.equal(g.bag[B.ROCK],25);g.mine=false;g.select(5);g.cooldown=0;
  w.edit(0,61,-1,B.ROCK);g.place();assert.equal(g.bag[B.PLANK],24);assert.equal(w.get(0,61,0),0);
  w.edit(0,61,-1,0);g.place();g.place();assert.equal(w.get(0,61,-3),B.PLANK);assert.equal(g.bag[B.PLANK],23);
  g.cooldown=0;g.animals=[{x:.5,y:60,z:-1.5}];g.place();assert.equal(w.get(0,61,-2),0);
  g.animals=[];g.bag[B.PLANK]=0;g.place();assert.equal(w.get(0,61,-2),0);
  g.creative=true;g.place();assert.equal(w.get(0,61,-2),B.PLANK);assert.equal(g.bag[B.PLANK],0);
});

test('wisp attacks require line of sight and the nearest visible target receives the only hit',async()=>{
  const g=await setup();g.minutes=1200;g.p.pitch=-.2;
  g.add(B.BLADE);g.equip(B.BLADE);
  const wisp=(x,z)=>({type:'wisp',hp:3,x,y:60,z,vy:0,grounded:true});
  const side=wisp(2,-2.5);g.animals=[side];
  for(const y of [60,61])g.world.edit(1,y,-2,B.ROCK);
  assert.equal(g.attack(),false);assert.equal(side.hp,3);
  const front=wisp(.5,-2.5),far=wisp(.5,-3.5);g.animals=[far,front];
  g.world.edit(0,61,-2,B.GLASS);assert.equal(g.attack(),false);assert.equal(front.hp,3);
  g.world.edit(0,61,-2,0);assert.ok(g.attack());assert.deepEqual(g.animals,[far]);
  assert.equal(g.bag[B.ORE],1);assert.equal(g.attack(),false);
  g.minutes=510;g.wildlife(.05);assert.equal(g.animals.length,0);
  g.minutes=1200;g.animals=[wisp(.5,-.6)];g.world.edit(0,60,-1,B.ROCK);
  g.wildlife(.02);assert.equal(g.p.health,10);
});

test('idle animals fall when excavated; a death snapshot respawns safely without losing inventory',async()=>{
  const g=await setup(),w=g.world;
  assert.ok(g.spawn(0,0,'sheep'));const a=g.animals[0],start=a.y;
  w.remove(0,start-1,0);w.remove(0,start-2,0);
  for(let i=0;i<12;i++)g.wildlife(.05);
  assert.equal(a.y,start-2);assert.equal(a.grounded,true);
  g.damage(10);assert.equal(g.screen,'fallen');assert.equal(g.p.health,0);assert.ok(g.save());
  const save=g.saved();assert.equal(save.p.health,10);assert.ok(save.p.y<60);assert.deepEqual(save.belt,initialBelt);
  assert.ok(save.p.x!==.5||save.p.z!==.5,'avoid the two-block pit at spawn');
  g.belt[0]=0;g.bag[B.LOG]--;assert.equal(save.belt[0],B.PICK);assert.equal(save.bag[B.LOG],16);
  g.home();assert.equal(g.p.health,10);assert.ok(g.p.invulnerable>0);assert.equal(g.bag[B.LOG],15);
});

test('double jump needs wings or creative, and interrupted presses cannot toggle flight',async()=>{
  const g=await setup();g.jump();g.jump();assert.equal(g.p.flying,false);
  g.toggleCreative();g.jump();g.clearInput();g.jump();assert.equal(g.p.flying,false);
  g.jump();assert.equal(g.p.flying,true);g.toggleCreative();assert.equal(g.p.flying,false);
  g.add(B.WINGS);g.jump();g.jump();assert.equal(g.p.flying,true);
});
