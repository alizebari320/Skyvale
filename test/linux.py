"""Native smoke test in a private Mutter session, never on the user's desktop.

Run from the project root: python test/linux.py dist/linux-unpacked/skyvale wayland
Requires Mutter, D-Bus, GTK 4, PyGObject and Python Playwright. Supply a third argument
to save game-window screenshots. No external browser or development server.
Set SKYVALE_SOAK_SECONDS to at least 60 for a longer camera and autosave check.
"""
import os
import re
import selectors
import site
import signal
import subprocess as sp
import sys
import tempfile
import time
from pathlib import Path


def isolated():
    with tempfile.TemporaryDirectory(prefix='skyvale-qa-',dir=os.getenv('TMPDIR')) as name:
        root=Path(name)
        env=os.environ.copy()
        for var in ['HOME','XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_CACHE_HOME','XDG_RUNTIME_DIR','TMPDIR']:
            path=root/var.lower();path.mkdir(mode=0o700);env[var]=str(path)
        for var in ['DBUS_SESSION_BUS_ADDRESS','DISPLAY','WAYLAND_DISPLAY','XAUTHORITY','XDG_ACTIVATION_TOKEN']:
            env.pop(var,None)
        env.update(XDG_SESSION_TYPE='wayland',SKYVALE_QA_ROOT=name,PYTHONUNBUFFERED='1',NO_AT_BRIDGE='1',
                   PYTHONPATH=os.pathsep.join(filter(None,[site.getusersitepackages(),env.get('PYTHONPATH')])),GIO_USE_VFS='local')
        args=['dbus-run-session','--','mutter','--headless','--wayland','--virtual-monitor=1440x900@60',
              '--',sys.executable, str(Path(__file__).resolve()), *sys.argv[1:]]
        timeout=145+int(env.get('SKYVALE_SOAK_SECONDS','0'))
        result=sp.run(args,env=env,timeout=timeout,stderr=sp.PIPE,text=True)
        if result.returncode or 'Traceback' in result.stderr:
            print(result.stderr[result.stderr.find('Traceback'):] if 'Traceback' in result.stderr else result.stderr[-1600:],file=sys.stderr)
        if result.returncode or not (root/'passed').is_file():raise SystemExit('Native check failed')


if __name__=='__main__' and not os.environ.get('SKYVALE_QA_ROOT'):
    isolated();sys.exit(0)

from gi.repository import Gio, GLib
from playwright.sync_api import sync_playwright

root=Path(os.environ['SKYVALE_QA_ROOT'])
assert Path(os.environ['XDG_RUNTIME_DIR']).parent==root and root.name.startswith('skyvale-qa-')
exe=Path(sys.argv[1]).resolve();backend=sys.argv[2];assert backend in ('wayland','x11')
screens=Path(sys.argv[3]).resolve() if len(sys.argv)>3 else None
if screens:screens.mkdir(parents=True,exist_ok=True)
bus=Gio.bus_get_sync(Gio.BusType.SESSION,None)
dest='org.gnome.Mutter.RemoteDesktop'
def call(path,interface,method,args=None):
    return bus.call_sync(dest,path,interface,method,args,None,Gio.DBusCallFlags.NONE,6000,None).unpack()
session,=call('/org/gnome/Mutter/RemoteDesktop',dest,'CreateSession')
def notify(method,fmt=None,*values):
    return call(session,dest+'.Session',method,GLib.Variant(fmt,values) if fmt else None)
def mouse(x,y):notify('NotifyPointerMotionRelative','(dd)',x,y)
def key(code,down):notify('NotifyKeyboardKeycode','(ub)',code,down)
def tap(code):key(code,True);key(code,False)
def button(num,down):notify('NotifyPointerButton','(ib)',num,down)
def snap(name):
    if screens:page.screenshot(path=screens/(name+'.png'))
def frames(n=4):
    return page.evaluate('''n=>new Promise(done=>{const times=[];function frame(t){times.push(t);
      if(times.length<=n)requestAnimationFrame(frame);else done(times);}requestAnimationFrame(frame)})''',n)
def wait(expr):
    # Use an ordinary expression; the packaged page disallows runtime eval().
    ok=page.evaluate('''()=>new Promise(done=>{const end=performance.now()+6000;
        function check(){if ('''+expr+''')done(true);else if(performance.now()>end)done(false);else requestAnimationFrame(check)}check()})''')
    if not ok:
        print('Native check state:',page.evaluate("[document.hasFocus(), document.body.innerText.slice(-350), window.events?.slice(-12)]"))
        raise AssertionError(expr)
def action(name):page.locator(f'[data-action="{name}"]:visible').first.click(timeout=5000)
def activate(name):
    # Real key activation avoids mixing Playwright's synthetic cursor position
    # with the compositor pointer that drives relative motion while locked.
    selector=f'[data-action="{name}"]:visible'
    page.locator(selector).first.evaluate('el=>el.focus()')
    tap(28);frames(2)
def screen(name):page.locator(f'#panel[data-page="{name}"]').wait_for(state='visible',timeout=6000)
def saved():return page.evaluate('''()=>{const data=JSON.parse(window.skyvaleDesktop.read());return data.worlds.find(w=>w.id===data.active).state}''')
def pause():
    tap(1);screen('pause');wait('!document.pointerLockElement');return saved()
def lock():wait("document.body.classList.contains('locked') && !!document.pointerLockElement")
def resume():tap(1);lock()


def check_focus_switch():
    # Verify the actual window transition. In a headless compositor Chromium
    # can report document.hasFocus() even while a different surface is active.
    helper='''import gi
gi.require_version('Gtk','4.0')
from gi.repository import Gtk,GLib
window=Gtk.Window(title='QA surface')
window.connect('notify::is-active',lambda win,ps:print(win.is_active(),flush=True))
window.present()
GLib.MainLoop().run()
'''
    key(17,True);frames(4)  # W is still down when the new window opens.
    alt=sp.Popen([sys.executable,'-c',helper],stdout=sp.PIPE,bufsize=0)
    try:
        with selectors.DefaultSelector() as events:
            events.register(alt.stdout,selectors.EVENT_READ)
            assert events.select(6) and alt.stdout.readline()==b'True\n', 'GTK did not receive focus'
            screen('pause');wait('!document.pointerLockElement');key(17,False)
            frames(4);key(56,True);frames(2);tap(15);frames(5);key(56,False)  # Alt+Tab
            assert events.select(6) and alt.stdout.readline()==b'False\n', 'Alt+Tab did not switch back'
            frames(4);screen('pause');wait('!document.pointerLockElement')
            assert not page.evaluate("document.body.classList.contains('locked')")
    finally:
        alt.terminate();alt.wait(timeout=5);alt.stdout.close()


def launch(pw):
    global proc,page,log
    log=[]
    proc=sp.Popen([str(exe),'--ozone-platform='+backend,'--remote-debugging-port=0'],stdout=sp.PIPE,stderr=sp.STDOUT,
                  start_new_session=True,bufsize=0)
    sel=selectors.DefaultSelector();sel.register(proc.stdout,selectors.EVENT_READ)
    end=time.monotonic()+24;match=None;buffer=b''
    while not match and time.monotonic()<end and sel.select(24):
        data=os.read(proc.stdout.fileno(),65536)
        if not data:break
        buffer+=data;match=re.search(rb'DevTools listening on (ws://127.0.0.1:[0-9]+/devtools/browser/[a-z0-9-]+)\s',buffer)
    sel.close()
    if not match:raise RuntimeError('Could not connect to local test process: '+buffer.decode(errors='replace')[-1400:])
    browser=pw.chromium.connect_over_cdp(match.group(1).decode(),timeout=15000)
    ctx=browser.contexts[0];ctx.set_offline(True)
    page=ctx.pages[0] if ctx.pages else ctx.wait_for_event('page',timeout=15000)
    page.on('pageerror',lambda e:log.append(str(e)))
    page.on('console',lambda m:log.append(m.text) if m.type=='error' else None)
    page.wait_for_selector('body.ready',state='attached',timeout=20000);screen('main');frames()
    page.evaluate('''()=>{window.events=[];for(const k of ['keydown','pointerdown','pointerlockchange','pointerlockerror','blur','focus']){
       document.addEventListener(k,e=>events.push([Math.round(performance.now()),k,e.code||e.target.dataset?.action||'',!!document.pointerLockElement,document.querySelector('#overlay').hidden]),true)
    }}''')
    assert page.title()=='Skyvale' and page.url=='skyvale://game/index.html'
    print('Running',exe.name,backend,page.title(),page.evaluate('''()=>{const gl=document.querySelector('#world').getContext('webgl2');
      return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),innerWidth,innerHeight]}'''))


def close():
    page.evaluate('window.skyvaleDesktop.quit()')
    assert proc.wait(timeout=15)==0
    assert not log,log


def soak(seconds):
    # Turn through every compass direction while the normal day cycle, wildlife
    # and autosaves run. Measure in one-minute windows; omit the gaps between
    # samples (Python scheduling + compositor input) from the frame statistics.
    assert seconds>=60
    launch_time=saved()['minutes']
    start=window=time.monotonic();intervals=[]
    while time.monotonic()-start<seconds:
        mouse(23,0)
        times=frames(30)
        intervals.extend(b-a for a,b in zip(times,times[1:]))
        now=time.monotonic()
        if now-window<60 and now-start<seconds:continue
        assert page.evaluate('''() => document.pointerLockElement === document.getElementById('world')
            && !document.getElementById('world').getContext('webgl2').isContextLost()''')
        assert not log,log
        heap=page.evaluate('performance.memory?.usedJSHeapSize')
        intervals.sort()
        print(f'{now-start:.0f}s: {len(intervals)} intervals, {1000*len(intervals)/sum(intervals):.2f} FPS, '
              f'p95 {intervals[int(len(intervals)*.95)]:.1f} ms, >50ms {sum(dt>50 for dt in intervals)}, '
              f'JS heap {heap} bytes, saved minute {saved()["minutes"]:.1f}', flush=True)
        intervals=[];window=now
    assert saved()['minutes']>launch_time
    assert not pause()['edits']


def check():
    global proc
    with sync_playwright() as pw:
        launch(pw);snap('title')
        mouse(-3000,-3000);mouse(720,450);frames()
        activate('play');lock();frames(10)
        snap('sunmeadow')
        if os.environ.get('SKYVALE_SOAK_SECONDS'):
            soak(int(os.environ['SKYVALE_SOAK_SECONDS']));close();return
        intervals=frames(121);deltas=sorted(b-a for a,b in zip(intervals,intervals[1:]));
        print('Gameplay rAF:',round(1000*len(deltas)/(intervals[-1]-intervals[0]),2),'fps, p95',round(deltas[int(len(deltas)*.95)],2),'ms')
        first=pause();print('Spawn after capture:',first['p']);assert not first['edits']
        assert abs(first['p']['yaw']-.395)<.025 and abs(first['p']['pitch']+.055)<.025
        resume();frames();mouse(68,22);frames();second=pause();print('Button-free motion:',second['p'])
        assert second['p']['yaw']>first['p']['yaw']+.01 and second['p']['pitch']<first['p']['pitch']-.002
        assert not second['edits']
        resume();frames();tap(18);screen('pack');wait('!document.pointerLockElement');activate('craft');snap('crafting')
        page.locator('[data-make="0"]').evaluate('el=>el.focus()');tap(28);frames(2);assert saved()['bag']['9']==28
        tap(18);lock();frames();mouse(-34,-15);frames();p=pause()['p'];assert p['yaw']<second['p']['yaw']
        activate('settings');w=page.evaluate('innerWidth');tap(87);wait(f'innerWidth > {w}');frames();tap(87);wait(f'innerWidth === {w}');screen('settings')
        activate('close');activate('home');lock();frames(8)
        for _ in range(10):mouse(0,52);frames(2)
        minedStart=pause();assert minedStart['p']['pitch']<-.9,minedStart['p']
        resume();frames();button(272,True);wait("document.getElementById('notice').textContent.startsWith('+1')");button(272,False)
        after=pause();assert any(b==0 for _,b in after['edits']);print('Native clicks, craft, F11, mine:',len(after['edits']),'edits')
        activate('home');lock();frames();tap(7)
        for _ in range(6):mouse(0,50);frames(2)
        frames();button(273,True);frames(1);button(273,False);frames(3)
        placed=pause();print('Placed:',placed['bag']['9'],'boards remaining');assert placed['bag']['9']==27
        activate('mode');activate('night');assert saved()['minutes']==1260
        activate('day');assert saved()['minutes']==510
        activate('night');resume();frames(8);snap('night')
        tap(50);screen('map');snap('map');tap(50);lock();frames()
        check_focus_switch()
        frames(8);resume();frames(8);frozen=pause();resume();frames(10);still=pause()
        assert still['p']['x']==frozen['p']['x'] and still['p']['z']==frozen['p']['z']
        print('Focus loss, Alt+Tab, resume and no stuck movement: pass')
        action('leave');activate('new');page.locator('#worldName').fill('Linux test')
        page.locator('[data-action="create"]:visible').evaluate('el=>el.focus()')
        with page.expect_navigation(wait_until='load',timeout=10000):tap(28)
        page.wait_for_selector('body.ready',state='attached');page.wait_for_selector('#hud')
        tap(25);screen('pause');assert not saved()['creative'];action('leave');action('worlds')
        page.locator('[data-action="load"]:visible').nth(1).evaluate('el=>el.focus()')
        with page.expect_navigation(wait_until='load',timeout=10000):tap(28)
        page.wait_for_selector('body.ready',state='attached');page.wait_for_selector('#hud');tap(5);frames()
        close();launch(pw);restored=saved();assert restored['slot']==3 and restored['edits']==still['edits'] and restored['creative']
        print('World switch, close-save and relaunch: pass');close()


notify('Start');mouse(1,1);tap(42);proc=None
try:
    check();(root/'passed').touch()
finally:
    if proc and proc.poll() is None:
        try:print('Last view:',page.evaluate('document.body.innerText.slice(-350)'),log)
        except Exception:pass
        os.killpg(proc.pid,signal.SIGTERM)
    notify('Stop')
