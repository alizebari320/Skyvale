import { B, initialBag, initialBelt, placeable, collectible } from './items.js';
import { R, AREA, HEIGHT, clamp } from './world.js';
import { player } from './player.js';

export const SAVE_KEY='skyvale:library:2', OLD_KEY='skyvale:world:1';
export const presets={
  Low:{quality:.65,distance:48,shadows:false,particles:false},
  Medium:{quality:.85,distance:80,shadows:true,particles:true},
  High:{quality:1,distance:112,shadows:true,particles:true},
  Ultra:{quality:1.25,distance:160,shadows:true,particles:true}
};
export const defaults={...presets.High,preset:'High',fps:false,fov:65,volume:.55,sensitivity:1,step:true,invertY:false,bindings:{}};
export const actions={KeyW:'Forward',KeyS:'Back',KeyA:'Left',KeyD:'Right',Space:'Jump / ascend',KeyC:'Descend',
  ShiftLeft:'Sprint',KeyX:'Mine / attack',KeyZ:'Place / use',KeyQ:'Eat a berry',KeyE:'Backpack',KeyM:'Map',KeyF:'Hide HUD',KeyH:'Controls',KeyP:'Pause'};
export const validKey=code=>/^(Key[A-Z]|Space|ShiftLeft|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/.test(code);
export function binding(settings,physical){
  for(const logical of Object.keys(actions))if((settings.bindings[logical]||logical)===physical)return logical;
  return Object.hasOwn(actions,physical)?null:physical;
}
export function bindKey(settings,logical,physical){
  if(!Object.hasOwn(actions,logical)||!validKey(physical))return false;
  const other=binding(settings,physical);
  if(other&&Object.hasOwn(actions,other))settings.bindings[other]=settings.bindings[logical]||logical;
  settings.bindings[logical]=physical;return true;
}
const number=(n,lo,hi,fallback)=>Number.isFinite(n)?clamp(n,lo,hi):fallback;
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
export function preferences(raw){
  const s=object(raw)?raw:{},out={...defaults,bindings:{}};
  for(const [k,min,max] of [['quality',.5,1.5],['distance',32,160],['volume',0,1],['sensitivity',.1,3],['fov',50,100]])
    out[k]=number(s[k],min,max,defaults[k]);
  for(const k of ['fps','invertY','step','shadows','particles'])if(typeof s[k]==='boolean')out[k]=s[k];
  out.preset=Object.keys(presets).find(name=>Object.entries(presets[name]).every(([k,v])=>out[k]===v))||'Custom';
  if(object(s.bindings))for(const [logical,physical]of Object.entries(s.bindings))bindKey(out,logical,physical);
  return out;
}

const title=s=>typeof s==='string'?s.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,36):'';
export function cleanState(s){
  if(!object(s)||!Array.isArray(s.edits)||!object(s.p)||!object(s.bag)||!Array.isArray(s.belt))throw Error('Incomplete world data');
  const p=player();
  const safe={};
  for(const [k,a,b]of [['x',-R+.32,R-.32],['z',-R+.32,R-.32],['y',1,HEIGHT+8],['yaw',-1e7,1e7],['pitch',-1.554,1.554],['health',1,10],['energy',0,100]])
    safe[k]=number(s.p[k],a,b,p[k]);
  const bag={...initialBag};
  for(const [id,count]of Object.entries(s.bag))if(collectible(+id)&&Number.isSafeInteger(count)&&count>=0)bag[+id]=Math.min(count,9999999);
  safe.flying=s.p.flying===true&&(!!s.creative||bag[B.WINGS]>0);
  const belt=s.belt.length===9?s.belt.map(id=>collectible(id)?id:0):[...initialBelt];
  if(s.edits.length>AREA*HEIGHT)throw Error('Too many edited blocks');
  const edits=[];
  for(const pair of s.edits){
    if(!Array.isArray(pair)||pair.length!==2)throw Error('Damaged terrain edit');
    const [index,b]=pair;
    if(!Number.isInteger(index)||index<AREA||index>=AREA*HEIGHT||!Number.isInteger(b)||b<0||b>B.DRILL||
        !(b===0||b===B.WATER||b===B.FALL||b===B.CORE||placeable(b)))throw Error('Invalid terrain edit');
    edits.push([index,b]);
  }
  const pin=s.pin&&[s.pin.x,s.pin.z].every(a=>Number.isFinite(a)&&Math.abs(a)<R)?{x:s.pin.x,z:s.pin.z}:null;
  return {p:safe,bag,belt,edits,minutes:number(s.minutes,0,1e10,510),slot:Math.floor(number(s.slot,0,8,0)),creative:s.creative===true,pin};
}
export function fresh(creative=false){return cleanState({p:player(),bag:initialBag,belt:initialBelt,edits:[],creative});}
export function decode(raw){
  const data=typeof raw==='string'?JSON.parse(raw):raw;
  if(!object(data)||data.schema!==2||!Array.isArray(data.worlds))throw Error('Unknown library format');
  const ids=new Set();
  const worlds=data.worlds.map(w=>{
    if(!object(w)||typeof w.id!=='string'||!/^[a-zA-Z\d_-]{1,80}$/.test(w.id)||ids.has(w.id)||!title(w.name))throw Error('Invalid world record');
    ids.add(w.id);return {id:w.id,name:title(w.name),updated:number(w.updated,0,8e15,0),state:cleanState(w.state)};
  });
  return {schema:2,settings:preferences(data.settings),active:ids.has(data.active)?data.active:worlds[0]?.id||null,worlds};
}
export function worldFromFile(raw){
  const data=JSON.parse(raw);
  if(data?.format==='skyvale-world-v1')return {name:title(data.name),state:cleanState(data.state)};
  return {name:'Imported valley',state:cleanState(data)};
}
export function worldFile(w){return JSON.stringify({format:'skyvale-world-v1',name:w.name,state:w.state});}

export function browserDisk(storage){
  return {
    read:()=>storage.getItem(SAVE_KEY),legacy:()=>storage.getItem(OLD_KEY),backup:()=>storage.getItem(SAVE_KEY+':backup'),
    write(raw){
      const previous=storage.getItem(SAVE_KEY);
      if(previous===raw)return true;
      if(previous){
        let valid=false;try{decode(previous);valid=true;}catch{}
        if(valid)try{storage.setItem(SAVE_KEY+':backup',previous);}catch{ /* Browser quota may fit one copy. */ }
      }
      try{storage.setItem(SAVE_KEY,raw);}catch(e){
        if(!previous||e.name!=='QuotaExceededError')throw e;
        decode(previous);storage.removeItem(SAVE_KEY+':backup');storage.setItem(SAVE_KEY,raw);
      }
      return true;
    }
  };
}
export class Library {
  constructor(disk){
    this.disk=disk;this.warning='';this.blocked=false;this.session=null;
    this.data=decode({schema:2,worlds:[]});
    try{
      const raw=disk.read();
      if(raw!=null)this.data=decode(raw);
      else if(disk.legacy?.()){
        const old=JSON.parse(disk.legacy());this.data.settings=preferences(old.settings);
        this.add('Sunmeadow',cleanState(old));
        this.warning='Your original Sunmeadow save was imported.';
      }
    }catch{
      try{this.data=decode(disk.backup?.());this.warning='Recovered the previous save from backup.';}
      catch{this.blocked=true;this.warning='Cannot read saves. Playing in memory only. Original files kept.';}
    }
  }
  get current(){return this.data.worlds.find(w=>w.id===this.data.active);}
  persist(){
    if(this.blocked)return false;
    try{if(this.disk.write(JSON.stringify(this.data))===false)throw Error();this.error='';return true;}
    catch{this.error='Save failed. Check disk space or export your world before quitting.';return false;}
  }
  add(name,state){
    name=title(name);
    if(!name)throw Error('Give your world a name.');
    if(this.data.worlds.some(w=>w.name.toLowerCase()===name.toLowerCase()))throw Error('That name is already in use.');
    const id=globalThis.crypto.randomUUID();
    this.data.worlds.unshift({name,id,updated:Date.now(),state});this.data.active=id;
    return id;
  }
  remove(id){
    this.data.worlds=this.data.worlds.filter(w=>w.id!==id);
    if(this.data.active===id)this.data.active=this.data.worlds[0]?.id||null;
    if(this.session===id)this.session=null;
  }
  save(state,settings){
    const w=this.current;
    if(this.session&&w?.id===this.session){
      const {settings:unused,...snapshot}=state;w.state=snapshot;w.updated=Date.now();
    }
    this.data.settings=preferences(settings);return this.persist();
  }
}
