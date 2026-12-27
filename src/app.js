import { Game } from './game.js';
import { Library, binding, browserDisk } from './saves.js';
import { player } from './player.js';

const native=window.skyvaleDesktop;
const nextFrame=()=>new Promise(done=>requestAnimationFrame(done));
function progress(fraction,message){
  const bar=document.getElementById('progress');
  bar.value=Math.max(bar.value,Math.round(fraction*100));
  document.getElementById('loadMessage').textContent=`${message||'Building terrain'}  ${bar.value}%`;
}

async function boot(){
  let disk;
  try{disk=native||browserDisk(localStorage);}catch{disk={read(){throw Error('Storage disabled');}};}
  const library=new Library(disk);
  const loaded=library.current?.id??null;
  let resume=false;
  try{resume=!!loaded&&sessionStorage.getItem('skyvale:enter')===loaded;sessionStorage.removeItem('skyvale:enter');}catch{}
  progress(0,'Reading worlds');await nextFrame();
  let switching=false;
  const hooks={
    library,loaded,progress,
    bindings:code=>binding(game.settings,code),
    save:state=>library.save(state,state.settings||game.settings),
    switchWorld(id){
      const previous=library.data.active;library.session=null;library.data.active=id;
      if(!library.persist()){library.data.active=previous;return false;}
      switching=true;
      try{sessionStorage.setItem('skyvale:enter',id);}catch{}
      // A fresh document releases the old WebGL context, event listeners and AudioContext together.
      document.body.classList.remove('ready');document.getElementById('loadMessage').textContent='Opening world…';
      location.reload();return true;
    }
  };
  const game=new Game({...library.current?.state,settings:library.data.settings},hooks);
  game.hooks=hooks;game.screen='main';
  await game.init();
  progress(1,'Valley ready');
  native?.onBeforeClose(()=>library.blocked&&!library.session?true:game.save());
  if(!native)window.addEventListener('pagehide',()=>{if(!switching)game.save();});
  function fullscreen(){
    game.clearInput();
    if(!game.screen&&!game.touch&&!document.pointerLockElement)game.lock();
  }
  native?.onFullscreenChange?.(fullscreen);
  if(!native)document.addEventListener('keydown',e=>{
    if(e.code==='F11'&&!e.repeat){e.preventDefault();game.ui.fullscreen();}
  },true);
  let queued=false;
  window.addEventListener('resize',()=>{
    if(queued)return;queued=true;
    requestAnimationFrame(()=>{queued=false;if(game.screen)game.ui.redraw();});
  });
  // Run the title view at a lower cadence without advancing time, physics or saves.
  const scenic={...game,p:player(),minutes:510,hideHUD:true,target:null,time:0};
  let last=0;
  hooks.drawTitle=()=>{scenic.p.pitch=-.028;scenic.p.yaw=.19;game.view.draw(scenic,0);};
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  function titleFrame(now){
    if(game.screen==='main'&&!document.hidden&&!still.matches&&now-last>62){
      scenic.time+=Math.min(.1,(now-last)/1000);last=now;hooks.drawTitle();
    }
    requestAnimationFrame(titleFrame);
  }
  requestAnimationFrame(titleFrame);
  if(resume)game.ui.enter(false);else game.ui.open('main');
  await nextFrame();document.body.classList.add('ready');
}
boot().catch(err=>{
  console.error(err);
  const text=document.getElementById('loadMessage');
  text.textContent=/webgl|context/i.test(err.message)?'WebGL 2 could not start. Check your graphics driver and restart Skyvale.':`Could not open the valley: ${err.message}`;
  document.getElementById('progress').hidden=true;
});
