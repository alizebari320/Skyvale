import { actions, presets, bindKey, fresh, worldFromFile, worldFile } from './saves.js';

const $=id=>document.getElementById(id);
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const btn=(action,text,extra='')=>`<button class="choice ${extra}" data-action="${action}">${text}</button>`;
export const label=code=>code.replace(/^Key/,'').replace('ShiftLeft','Shift');
const symbols={play:'M4 1h3v2h3v2h3v2h2v2h-2v2h-3v2H7v2H4z',
  add:'M6 1h4v5h5v4h-5v5H6v-5H1V6h5z',worlds:'M1 3h3V1h3v2h3v2h5v9H1zM3 6v6h10V7H8V6z',
  settings:'M6 0h4v2h2V1h2v2h1v2h-1v1h2v4h-2v2h1v2h-2v1h-2v-1h-1v2H6v-2H4v1H2v-2H1v-2h1v-1H0V6h2V4H1V2h2V1h2v1h1zM6 5v1H5v4h1v1h4v-1h1V6h-1V5z',
  quit:'M1 1h8v2H3v10h6v2H1zM10 4h2v2h2v1h2v2h-2v1h-2v2h-2V9H5V7h5z',
  keys:'M0 3h16v10H0zM2 5v2h2V5zM6 5v2h2V5zM10 5v2h2V5zM4 9v2h8V9z'};
const glyph=k=>`<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${symbols[k]}"/></svg>`;
const menuButton=(action,icon,text,classes='')=>btn(action,glyph(icon)+`<span>${text}</span>`,classes);
const header=text=>`<div class="header"><h1 id="title">${text}</h1><button class="close" aria-label="Back" data-action="close">×</button></div>`;

// Custom eight-pixel lettering with a stepped, shaded bevel and a star cut into the A.
const alphabet={S:[62,127,96,126,63,3,127,62],K:[99,102,108,120,120,108,102,99],Y:[99,99,54,62,28,28,28,28],
  V:[99,99,99,99,54,54,28,8],A:[28,62,119,99,99,127,99,99],L:[96,96,96,96,96,96,127,127],E:[127,127,96,124,124,96,127,127]};
function logo(){
  const c=document.createElement('canvas');c.width=216;c.height=47;
  const ctx=c.getContext('2d');
  function letters(x,y,fill){
    ctx.fillStyle=fill;[...'SKYVALE'].forEach((ch,i)=>{
      alphabet[ch].forEach((bits,j)=>{for(let k=0;k<7;k++)if(bits&(64>>k))ctx.fillRect(x+i*30+k*4,y+j*4,4,4);});
    });
  }
  for(let y=0;y<10;y++)for(let x=0;x<8;x++)letters(x,y+2,'#101d33');
  letters(4,9,'#205879');letters(4,7,'#368298');
  const tint=ctx.createLinearGradient(0,5,0,37);
  for(const [offset,color]of [[0,'#fffff8'],[.48,'#fff5ce'],[.49,'#ffdc8a'],[.94,'#ffb64e'],[1,'#ec8a35']])tint.addColorStop(offset,color);
  letters(4,4,tint);
  return c.toDataURL();
}
let logoUrl;
export class Menus {
  constructor(ui){
    this.ui=ui;this.g=ui.g;this.mode=false;this.capture=null;this.section='graphics';
    $('worldFile').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;e.target.value='';
      try{
        if(file.size>24*1024*1024)throw Error('World file is over 24 MB.');
        const w=worldFromFile(await file.text());this.imported=w;
        this.mode=w.state.creative;ui.open('new');
      }catch{ui.toast('Choose a valid Skyvale world JSON file.');}
    };
    document.addEventListener('keydown',e=>this.key(e),true);
  }
  get lib(){return this.g.hooks.library;}
  key(e){
    const {g,ui}=this;if(!g.screen)return;
    if(this.capture){
      e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;
      if(e.code!=='Escape'&&!bindKey(g.settings,this.capture,e.code)){ui.toast('Use a letter, punctuation, left Shift or Space.');return;}
      this.capture=null;this.remember();ui.render();return;
    }
    if(e.code==='Tab'){
      const focusable=[...ui.panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select')];
      const first=focusable[0],last=focusable.at(-1);
      e.stopImmediatePropagation();
      if(!focusable.includes(document.activeElement)||e.shiftKey&&document.activeElement===first||!e.shiftKey&&document.activeElement===last){
        e.preventDefault();(e.shiftKey?last:first)?.focus();
      }return;
    }
    if(g.screen==='new'&&e.target.id==='worldName'){
      e.stopImmediatePropagation();if(e.code==='Enter'&&!e.isComposing)this.run('create');
      if(e.code==='Escape')ui.close();return;
    }
    if(e.code==='Escape'){
      e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)ui.close();return;
    }
    if(e.code!=='F11'&&['main','settings','worlds','delete','new','keys'].includes(g.screen))e.stopImmediatePropagation();
  }
  remember(){
    const ok=this.g.save();if(!ok)this.ui.toast(this.lib.error||this.lib.warning);return ok;
  }
  start(id){
    const {lib,g,ui}=this;
    if(id===g.hooks.loaded){lib.data.active=id;ui.enter(true);return true;}
    if(!g.hooks.loaded&&!g.started&&lib.current?.id===id&&lib.current.state.edits.length===0&&!this.imported){
      g.hooks.loaded=id;g.creative=lib.current.state.creative;ui.enter(true);return true;
    }
    if(!g.hooks.switchWorld(id)){ui.toast(lib.error||lib.warning);return false;}
    return true;
  }
  download(id){
    const w=this.lib.data.worlds.find(w=>w.id===id);if(!w)return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([worldFile(w)],{type:'application/json'}));
    link.download=w.name.replace(/[^a-z0-9_-]+/ig,'-')+'.skyvale.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  run(action,btn){
    const {lib,ui,g}=this;
    if(!action)return false;
    switch(action){
      case 'play':{
        if(!lib.current)lib.add('Sunmeadow',fresh());
        this.start(lib.current.id);break;
      }
      case 'load':this.start(btn.dataset.id);break;
      case 'new':this.imported=null;this.mode=false;ui.open('new');break;
      case 'worldType':this.mode=!this.mode;this.renderMode();break;
      case 'create':{
        const input=$('worldName');if(!input)return true;
        try{
          const state=this.imported?.state||fresh(this.mode);
          const old=lib.data.active,id=lib.add(input.value,state);
          if(!this.start(id)){lib.remove(id);lib.data.active=old;break;}
          this.imported=null;
        }catch(error){ui.toast(error.message);input.focus();}break;
      }
      case 'askDelete':this.removing=btn.dataset.id;ui.open('delete');break;
      case 'deleteWorld':{
        const original=lib.data;lib.data={...original};lib.remove(this.removing);
        if(!lib.persist()){lib.data=original;ui.toast(lib.error||lib.warning);break;}
        ui.close();break;
      }
      case 'export':this.download(btn.dataset.id||lib.data.active);break;
      case 'import':$('worldFile').click();break;
      case 'leave':if(this.remember()||lib.blocked){lib.session=null;ui.open('main');}break;
      case 'quit':if(this.remember()||lib.blocked&&!lib.session)window.skyvaleDesktop?.quit();break;
      case 'bind':this.capture=btn.dataset.key;ui.render();break;
      case 'defaults':g.settings.bindings={};this.remember();ui.render();break;
      case 'section':this.section=btn.dataset.section;ui.render();break;
      case 'toggle':{
        const k=btn.dataset.toggle;g.settings[k]=!g.settings[k];this.change(k);ui.render();break;
      }
      case 'testSound':g.audioOn();g.sfx('craft');break;
      default:return false;
    }
    return true;
  }
  change(k){
    const {g,ui}=this;
    if(k==='preset'){
      if(g.settings.preset!=='Custom')Object.assign(g.settings,presets[g.settings.preset]);ui.render();
    }else if(Object.hasOwn(presets.High,k)){
      g.settings.preset='Custom';if($('preset'))$('preset').value='Custom';
    }
    if(k==='preset'||k==='fov'||Object.hasOwn(presets.High,k)){
      if(this.frame)cancelAnimationFrame(this.frame);
      this.frame=requestAnimationFrame(()=>{g.view.applySettings();ui.redraw();});
    }
  }
  input(target){
    const k=target.dataset.option;if(!k)return;
    this.g.settings[k]=k==='preset'?target.value:Number(target.value);
    const out=$('val-'+k);if(out)out.value=this.value(k);this.change(k);
  }
  value(k){const n=this.g.settings[k];return k==='fov'?n+'°':k==='distance'?n+' m':Math.round(n*100)+'%';}
  renderMode(){
    const toggle=$('worldType');if(!toggle)return;
    toggle.innerHTML=btn('worldType',`${this.mode?'Creative':'Adventure'}  ›`,'secondary')+`<p class="desc pad">${this.mode?'Unlimited blocks and immediate flight. Double jump to lift off.':'Gather supplies, defend yourself at night and find three sky cores to unlock flight.'}</p>`;
  }
  markup(s){
    const {g,lib}=this;const native=!!window.skyvaleDesktop;
    if(s==='main'){
      const current=lib.current;
      return `<div class="start"><h1 id="title"><img class="wordmark" alt="Skyvale" src="${logoUrl??=logo()}"></h1>
      <div class="startOptions">
      ${menuButton('play','play',current?'Continue':'Play','primary')}
      ${current?`<div class="nowPlaying">${esc(current.name)} <em>·</em> Day ${Math.floor(current.state.minutes/1440)+1}</div>`:''}
      ${menuButton('new','add','Create New World')}
      ${menuButton('worlds','worlds','My Worlds')}
      <div class="titlePair">${menuButton('settings','settings','Settings')}${menuButton('help','keys','Controls')}</div>
        ${native?menuButton('quit','quit','Quit','quiet'):''}</div>
      ${lib.warning||lib.error?`<p class="warning">${esc(lib.error||lib.warning)}</p>`:''}</div>
      <div class="edition">Skyvale &nbsp; v1.0.0 <span>·</span> ${native?'Linux Edition':'Browser Edition'}</div>`;
    }
    if(s==='worlds'){
      const rows=lib.data.worlds.map(w=>`<div class="worldRow">
        <button class="worldPlay" data-action="load" data-id="${w.id}">${glyph('play')}<span>${esc(w.name)}<small>${w.state.creative?'Creative':'Adventure'} · Day ${Math.floor(w.state.minutes/1440)+1} · ${new Date(w.updated).toLocaleDateString()}</small></span></button>
        <button class="textAction" data-action="export" data-id="${w.id}" title="Export world as JSON">Export</button>
        <button class="textAction remove" data-action="askDelete" data-id="${w.id}" title="Delete world">Delete</button></div>`).join('');
      return header('My Worlds')+(rows||'<p class="desc pad">Your worlds will appear here. Create a valley or import a Skyvale world file.</p>')+
        `<div class="row pad">${btn('new','New world','primary')}${btn('import','Import world')}</div>`;
    }
    if(s==='new'){
      return header(this.imported?'Import world':'Create New World')+`<label for="worldName">World name</label>
        <input id="worldName" maxlength="36" spellcheck="false" autocomplete="off" value="${esc(this.imported?.name||'')}" placeholder="Name your valley" />
        ${this.imported?'<p class="desc pad">The original mode, inventory and builds will be restored.</p>':'<div id="worldType"></div>'}
        <div class="row">${btn('close','Cancel')}${btn('create',this.imported?'Import & play':'Create & play','primary')}</div>`;
    }
    if(s==='delete'){
      const w=lib.data.worlds.find(w=>w.id===this.removing);
      return header('Delete world?')+`<p class="desc pad">Delete <strong>${esc(w?.name)}</strong> and all its builds and items? This cannot be undone.</p><div class="row">${btn('close','Keep world')}${btn('deleteWorld','Delete world','danger')}</div>`;
    }
    if(s==='keys'){
      return header('Key bindings')+`<p class="desc">Select an action and press a key. Conflicts swap automatically. Escape cancels.</p><div class="keyGrid">`+Object.entries(actions).map(([k,name])=>`<button data-action="bind" data-key="${k}"><span>${name}</span><b>${this.capture===k?'Press key…':label(g.settings.bindings[k]||k)}</b></button>`).join('')+`</div><div class="row">${btn('defaults','Reset keys')}${btn('close','Done','primary')}</div>`;
    }
    if(s==='settings'){
      const slider=(k,name,min,max,step)=>`<label class="slider">${name}<input type="range" data-option="${k}" min="${min}" max="${max}" step="${step}" value="${g.settings[k]}"><output id="val-${k}">${this.value(k)}</output></label>`;
      const toggle=(k,name)=>`<button class="settingSwitch" role="switch" aria-checked="${g.settings[k]}" data-action="toggle" data-toggle="${k}">${name}<b>${g.settings[k]?'On':'Off'}</b></button>`;
      const section=this.section;
      const options=section==='graphics'?`<label class="slider">Graphics preset<select id="preset" data-option="preset">${[...Object.keys(presets),'Custom'].map(name=>`<option ${name===g.settings.preset?'selected':''}>${name}</option>`).join('')}</select></label>`+
        slider('distance','Render distance',32,160,8)+slider('quality','Resolution scale',.5,1.5,.05)+slider('fov','Field of view',50,100,1)+
        toggle('shadows','Shadows')+toggle('particles','Particles')+toggle('fps','FPS counter')+(native||document.fullscreenEnabled?btn('full','Toggle fullscreen · F11'):''):
        section==='controls'?slider('sensitivity','Mouse sensitivity',.1,3,.05)+toggle('invertY','Invert Y')+toggle('step','Auto-step')+btn('keys','Key bindings'):
        slider('volume','Sound effects',0,1,.05)+btn('testSound','Test sound');
      return header('Settings')+`<div class="tabs">${['graphics','controls','audio'].map(k=>`<button class="choice ${section===k?'on':''}" data-action="section" data-section="${k}">${k[0].toUpperCase()+k.slice(1)}</button>`).join('')}</div><div class="settingsList">${options}</div>`+btn('close','Done','primary');
    }
  }
}
