import test from 'node:test';
import assert from 'node:assert/strict';
import { Library, fresh, worldFile, worldFromFile, OLD_KEY, SAVE_KEY, browserDisk, preferences, binding, bindKey, cleanState } from '../src/saves.js';
import { B } from '../src/items.js';

function setup(){
  const db=new Map();
  const disk=browserDisk({getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)});
  return {db,disk};
}
test('migrate original save without overwriting it, isolate worlds across switching and deletion',()=>{
  const {db,disk}=setup(),first=fresh();first.bag[B.LOG]=7;first.edits.push([40000,B.GLASS]);
  const raw=JSON.stringify({...first,settings:{sensitivity:1.7}});db.set(OLD_KEY,raw);
  let lib=new Library(disk);const old=lib.current.id;lib.session=old;
  assert.equal(lib.data.settings.sensitivity,1.7);assert.equal(lib.current.state.bag[B.LOG],7);
  const next=lib.add('High tide',fresh(true));lib.save(first,lib.data.settings);
  lib=new Library(disk);assert.equal(lib.current.id,next);assert.equal(lib.current.state.creative,true);
  assert.deepEqual(lib.current.state.edits,[]);lib.remove(next);assert.equal(lib.current.id,old);
  assert.deepEqual(lib.current.state,first);assert.equal(db.get(OLD_KEY),raw);
  lib.remove(old);lib.persist();assert.equal(new Library(disk).current,undefined);
});
test('invalid library restores a good backup or remains protected in memory',()=>{
  const {db,disk}=setup();const lib=new Library(disk);lib.add('Test',fresh());lib.persist();lib.add('Two',fresh());lib.persist();
  db.set(SAVE_KEY,'{');assert.equal(new Library(disk).current.name,'Test');
  db.set(SAVE_KEY+':backup','bad');const damaged=new Library(disk);assert.ok(damaged.blocked);
  assert.equal(damaged.persist(),false);assert.equal(db.get(SAVE_KEY),'{');
});
test('world files validate item counts, terrain bounds, camera and inventory',()=>{
  const w={name:'Happy hill',state:fresh()};assert.deepEqual(worldFromFile(worldFile(w)),w);
  assert.throws(()=>cleanState({...w.state,edits:[[-1,1]]}));assert.throws(()=>worldFromFile('{}'));
  w.state.p.x=Infinity;w.state.p.pitch=-200;w.state.bag[B.LOG]=-1;
  const safe=cleanState(w.state);assert.equal(safe.p.x,.5);assert.equal(safe.p.pitch,-1.554);assert.ok(safe.bag[B.LOG]>=0);
});
test('binding changes swap conflicts, unbind old physical key, and round-trip',()=>{
  const prefs=preferences({});assert.ok(bindKey(prefs,'KeyW','KeyS'));assert.equal(binding(prefs,'KeyW'),'KeyS');
  assert.ok(bindKey(prefs,'KeyQ','KeyR'));assert.equal(binding(prefs,'KeyQ'),null);
  const copy=preferences(prefs);assert.equal(binding(copy,'KeyS'),'KeyW');assert.equal(binding(copy,'KeyR'),'KeyQ');
  assert.equal(bindKey(prefs,'KeyW','Escape'),false);
});
