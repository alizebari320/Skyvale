const pages={KeyE:'pack',Tab:'pack',KeyM:'map',KeyH:'help',KeyP:'pause'};
const slot=code=>/^Digit[1-9]$/.test(code)?Number(code[5])-1:-1;

export class Input {
  constructor(game){
    this.g=game;
    this.held=new Map(); // physical key / button / touch id -> action at press time
    this.locked=false;
    this.pending=false;
    this.warps=[];
  }
  start(){
    this.g.started=true;
    this.g.audioOn();
  }
  press(source,code){
    const g=this.g;
    if(this.held.has(source)||g.screen)return;
    this.held.set(source,code);
    if(code==='KeyX'){
      if(!g.mine){g.mine=true;g.p.swing=1;g.attack();}
    }else if(code==='KeyZ'){
      if(!g.use){g.use=true;g.place();}
    }else{
      if(!g.keys.has(code)&&code==='Space')g.jump();
      g.keys.add(code);
    }
  }
  release(source){
    const code=this.held.get(source);
    if(!code)return;
    this.held.delete(source);
    for(const other of this.held.values())if(other===code)return;
    const g=this.g;
    if(code==='KeyX'){g.mine=false;g.progress=0;g.miningAt=-1;}
    else if(code==='KeyZ')g.use=false;
    else g.keys.delete(code);
  }
  resetPad(){
    this.padId=null;
    this.g.pad={x:0,y:0};
    if(this.stick)this.stick.style.transform='';
  }
  clear(){
    const g=this.g,p=g.p;
    this.held.clear();g.keys.clear();
    g.mine=g.use=false;g.progress=0;g.miningAt=-1;g.lastJump=-Infinity;
    p.leap=p.swing=p.vx=p.vz=p.moving=0;p.running=false;
    if(p.flying)p.vy=0;
    this.lookTouch=null;this.resetPad();
    if(g.screen){
      clearTimeout(this.resumeTimer);this.resumeTimer=0;
      this.pending=false;
      this.setLocked(false);
      if(document.pointerLockElement===g.canvas)document.exitPointerLock();
    }
  }
  suspend(){
    const g=this.g;
    this.clear();
    if(g.started&&!g.screen)g.ui.open('pause');
  }
  setLocked(value){
    this.locked=value;
    document.body.classList.toggle('locked',value);
  }
  rememberOrigin(e){
    if(document.pointerLockElement||this.pending||!(e.clientX||e.clientY))return;
    // Unlock can dispatch (0,0) over the overlay. Preserve the actual position
    // for keyboard resume, including an earlier capture made with no mouse move.
    this.origin=[Math.floor(e.clientX),Math.floor(e.clientY)];
  }
  // Some Linux/Chromium combinations report a cursor recenter as movement,
  // including on later button transitions. Reject those specific offsets only;
  // genuine relative motion must work immediately, even without a button down.
  rememberWarps(){
    const center=[Math.floor(innerWidth/2),Math.floor(innerHeight/2)];
    const [x,y]=this.origin||[0,0];
    this.warps=[[x,y],center,[x-center[0],y-center[1]]];
    if(this.center)this.warps.push([this.center[0]-center[0],this.center[1]-center[1]]);
    this.center=center;
    this.firstMove=true;
  }
  isWarp(dx,dy){
    const first=this.firstMove;this.firstMove=false;
    // On XWayland the initial recenter can arrive in display coordinates,
    // offset from the canvas center by the window decorations.
    if(first&&Math.abs(dx)>innerWidth*.4&&Math.abs(dy)>innerHeight*.4)return true;
    return Math.abs(dx)+Math.abs(dy)>48&&this.warps.some(([x,y])=>
      (Math.abs(dx-x)<=1&&Math.abs(dy-y)<=1)||(Math.abs(dx+x)<=1&&Math.abs(dy+y)<=1));
  }
  lock(){
    const g=this.g,c=g.canvas;
    if(g.screen||document.hidden)return;
    this.start();
    if(g.touch||this.pending||document.pointerLockElement===c)return;
    this.clear();this.rememberWarps();
    const request={};this.pending=request;
    // Chromium handles a physical Escape before the renderer receives a key
    // event. A new lock request in its 1.25 s release cooldown is rejected.
    // Defer only the user's explicit Resume gesture, never lock on focus alone.
    const delay=(this.nextLock||0)-performance.now();
    if(delay>0){
      this.resumeTimer=setTimeout(()=>{
        this.resumeTimer=0;
        if(this.pending!==request)return;
        if(g.screen||document.hidden||!document.hasFocus()||g.touch){this.pending=false;return;}
        this.requestLock(c,request);
      },Math.ceil(delay));
      return;
    }
    this.requestLock(c,request);
  }
  requestLock(c,request){
    try{
      c.requestPointerLock()?.catch(()=>{if(this.pending===request)this.failed();});
    }catch{this.failed();}
  }
  failed(){
    if(!this.pending)return;
    this.pending=false;this.setLocked(false);
    if(!this.g.screen)this.g.ui.toast('Mouse free • Click to capture or look with the arrow keys');
  }
  lockChanged(){
    const g=this.g,hadLock=this.locked;
    const acquired=document.pointerLockElement===g.canvas&&!g.screen&&!document.hidden;
    // lock() already cleared the previous session. Chromium may deliver this
    // event several frames later, after the player has started walking again.
    if(!acquired||!this.pending)this.clear();
    this.pending=false;
    this.setLocked(acquired);
    if(!acquired&&hadLock&&!g.screen){this.nextLock=performance.now()+1300;g.ui.open('pause');}
  }
  keyDown(e){
    const g=this.g;
    if(e.code==='F11'){this.clear();return;}
    if(e.defaultPrevented||e.isComposing||document.hidden)return;
    if(e.altKey||e.metaKey){this.clear();return;}
    if(e.code==='Escape'){
      e.preventDefault();
      if(!e.repeat){if(g.screen)g.ui.close();else g.ui.open('pause');}
      return;
    }
    if((g.screen&&e.code==='Tab')||e.target?.isContentEditable||e.target?.matches?.('input, textarea, select'))return;
    if(e.ctrlKey&&!e.code.startsWith('Control')&&!g.keys.has('ControlLeft')&&!g.keys.has('ControlRight'))return;
    const code=g.hooks.bindings?g.hooks.bindings(e.code):e.code;
    if(!code)return;
    const page=pages[code],index=slot(code);
    if(g.screen){
      // Only an already-open in-game page owns its toggle shortcut. Let the
      // front end handle text entry, remapping, navigation and focused buttons.
      if(e.repeat)return;
      if(g.screen==='pack'&&index>=0){e.preventDefault();g.ui.assign(index);}
      else if(g.screen===page||(page==='pack'&&g.screen==='craft')){e.preventDefault();g.ui.close();}
      return;
    }
    e.preventDefault();
    if(e.repeat||this.held.has(e.code))return;
    this.start();
    if(page){g.ui.open(page);return;}
    if(index>=0){g.select(index);return;}
    if(code==='KeyF'){g.hideHUD=!g.hideHUD;g.ui.hud.hidden=g.hideHUD;return;}
    if(code==='KeyQ'){g.eat();return;}
    this.press(e.code,code);
  }
  pointerDown(e){
    const g=this.g,c=g.canvas;
    if(g.screen||document.hidden)return;
    if(e.pointerType==='touch'){
      this.start();
      if(!this.lookTouch){
        this.lookTouch={id:e.pointerId,x:e.clientX,y:e.clientY};c.setPointerCapture(e.pointerId);
      }
      return;
    }
    e.preventDefault();
    // Never replay the capture gesture as an action, even if lock succeeds
    // synchronously or the button stays down across pointerlockchange.
    if(!this.locked||document.pointerLockElement!==c){this.lock();return;}
    if(e.button===0)this.press('left','KeyX');
    if(e.button===2)this.press('right','KeyZ');
    if(e.button===1)g.pick();
  }
  pointerMove(e){
    const g=this.g;
    if(e.pointerType==='touch'){
      const d=this.lookTouch;
      if(!g.screen&&d&&d.id===e.pointerId){
        g.look(e.clientX-d.x,e.clientY-d.y,.005);d.x=e.clientX;d.y=e.clientY;
      }
      return;
    }
    this.rememberOrigin(e);
    if(g.screen||this.pending||!this.locked||document.pointerLockElement!==g.canvas)return;
    // A chord release is a pointermove with a changed button. Ordinary locked
    // moves (button=-1) can report buttons=0 even while mining in Chromium.
    if(e.pointerType==='mouse'&&e.button===0&&!(e.buttons&1))this.release('left');
    if(e.pointerType==='mouse'&&e.button===2&&!(e.buttons&2))this.release('right');
    const {movementX:dx,movementY:dy}=e;
    if((dx||dy)&&!this.isWarp(dx,dy))g.look(dx,dy);
  }
  bind(){
    const g=this.g,c=g.canvas;
    this.stick=document.querySelector('#stick');
    document.addEventListener('pointerlockchange',()=>this.lockChanged());
    document.addEventListener('pointerlockerror',()=>this.failed());
    document.addEventListener('fullscreenchange',()=>{this.clear();this.rememberWarps();});
    window.addEventListener('resize',()=>{if(this.locked)this.rememberWarps();});
    window.addEventListener('blur',()=>this.suspend());
    window.addEventListener('pagehide',()=>this.clear());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.suspend();});
    document.addEventListener('keydown',e=>this.keyDown(e));
    // Release before a focused control or menu can stop propagation.
    window.addEventListener('keyup',e=>this.release(e.code),true);
    document.addEventListener('pointerdown',e=>{
      g.touch=e.pointerType==='touch';
      if(!g.touch)this.rememberOrigin(e);
    },true);
    c.addEventListener('contextmenu',e=>e.preventDefault());
    c.addEventListener('auxclick',e=>e.preventDefault());
    c.addEventListener('wheel',e=>{
      if(!g.screen&&e.deltaY){e.preventDefault();g.select(g.slot+Math.sign(e.deltaY));}
    },{passive:false});
    c.addEventListener('pointerdown',e=>this.pointerDown(e));
    document.addEventListener('pointermove',e=>this.pointerMove(e));
    const up=e=>{
      if(e.pointerType==='touch'){
        if(this.lookTouch?.id===e.pointerId)this.lookTouch=null;
        if(this.padId===e.pointerId)this.resetPad();
        this.release(`touch:${e.pointerId}`);
      }else if(e.type==='pointercancel'||e.type==='pointerup'){
        this.release('left');this.release('right');
      }
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,up);
    window.addEventListener('mouseup',e=>{
      if(e.button===0)this.release('left');
      if(e.button===2)this.release('right');
    });
    const pad=document.querySelector('#pad');
    const move=e=>{
      if(g.screen||e.pointerId!==this.padId)return;
      const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
      const m=Math.max(Math.hypot(x,y),r.width*.38,1);
      g.pad={x:x/m,y:y/m};this.stick.style.transform=`translate(${x/m*30}px,${y/m*30}px)`;
    };
    pad.addEventListener('pointerdown',e=>{
      if(g.screen||e.pointerType!=='touch'||this.padId!=null)return;
      this.start();this.padId=e.pointerId;pad.setPointerCapture(e.pointerId);move(e);
    });
    pad.addEventListener('pointermove',move);
    for(const btn of document.querySelectorAll('[data-hold]')){
      const key=btn.dataset.hold;
      btn.addEventListener('pointerdown',e=>{
        if(g.screen||e.pointerType!=='touch')return;
        this.start();btn.setPointerCapture(e.pointerId);
        this.press(`touch:${e.pointerId}`,key==='mine'?'KeyX':key==='place'?'KeyZ':key);
      });
    }
  }
}
