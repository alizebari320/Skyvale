"""Exercise the actual bundled game through Chromium input and persisted world state."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parent.parent / 'index.html').as_uri()
errors = []

with sync_playwright() as runner:
    browser = runner.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1080, 'height': 675})
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.goto(url, wait_until='networkidle')
    page.wait_for_selector('body.ready')
    if os.getenv('TRACE'):
        page.on('console',lambda m: print(m.text) if m.type=='log' else None)
        page.evaluate('''()=>{
          for (const k of ['keydown','pointerdown','pointermove','pointerlockchange']){
            document.addEventListener(k,e=>{if(k!='pointermove'||e.movementX||e.movementY)console.log(Math.round(performance.now()),k,e.code||'',e.clientX,e.clientY,'delta',e.movementX,e.movementY,!!document.pointerLockElement,document.getElementById('overlay').hidden,e.target.id)});
          }
        }''')
    key = page.keyboard.press
    def action(name):
        page.locator(f'[data-action="{name}"]').first.click()
    def save():
        return page.evaluate("()=>{const d=JSON.parse(localStorage.getItem('skyvale:library:2'));return {...d.worlds.find(w=>w.id===d.active).state,settings:d.settings}}")
    def step(n=2):
        return page.evaluate('''n=>new Promise(resolve=>{let i=0,start=performance.now();
          function tick(){if(++i<=n)requestAnimationFrame(tick);else resolve(Math.round((performance.now()-start)/n));}
          requestAnimationFrame(tick);})''', n)
    def aim_down(dy):
        page.wait_for_selector('body.locked',state='attached')
        page.evaluate("dy=>document.dispatchEvent(new PointerEvent('pointermove',{movementY:dy}))",dy)
    def hold(k, frames):
        page.keyboard.down(k)
        step(frames)
        page.keyboard.up(k)
    def panel(name):
        assert page.locator('#title').inner_text() == name
    print('Renderer:',page.evaluate('''()=>{const gl=document.getElementById('world').getContext('webgl2');return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}'''))
    action('play');page.wait_for_selector('body.locked',state='attached')
    print('Frame interval in test browser (ms):',step(5),flush=True)
    assert page.locator('#belt button').count()==9
    assert page.locator('#item').inner_text()=='Prism pickaxe'
    aim_down(700);key('p');panel('Skyvale');action('leave')
    page.reload(wait_until='networkidle');page.wait_for_selector('body.ready')
    # Force an initially free pointer, as can happen after a window change. The
    # capture press must never become an action, even if it stays down.
    page.evaluate('''()=>{window.realLock=HTMLCanvasElement.prototype.requestPointerLock;
      HTMLCanvasElement.prototype.requestPointerLock=()=>Promise.reject(new Error('test capture denied'))}''')
    action('play');step();page.evaluate('HTMLCanvasElement.prototype.requestPointerLock=window.realLock;true')
    page.mouse.move(540,337);page.mouse.down();step(22);page.mouse.up();key('p')
    assert not save()['edits'],save()['edits']
    print('First capture held: no unintended edits')
    action('home');step()
    print('Pointer lock:',page.evaluate('!!document.pointerLockElement'),flush=True)
    key('e');panel('Inventory')
    action('craft')
    page.locator('[data-make="0"]').click()
    assert save()['bag']['9']==28 and save()['bag']['5']==15
    action('pack')
    page.locator('[data-choose="10"]').click()
    key('4')
    key('e');step()
    assert page.locator('#item').inner_text()=='Stone bricks'
    print('Craft, equip, hotbar: pass',flush=True)
    key('m');panel('Valley map');page.locator('#map').click(position={'x':125,'y':120});key('m');step()
    assert save()['pin']
    key('p');panel('Skyvale');action('settings');panel('Settings')
    page.locator('[data-option="quality"]').fill('0.5')
    action('close');action('close');step()
    print('Map, waypoint, settings: pass',flush=True)
    # Look straight down, mine a block, move away, then aim at the ground ahead.
    aim_down(700);key('1');page.mouse.down()
    page.wait_for_function("document.querySelector('#notice').textContent.startsWith('+1')",timeout=5000)
    page.mouse.up();key('p');panel('Skyvale')
    old=save();print('After mining:',old['p'],len(old['edits']),'edits',flush=True)
    assert len(old['edits'])>=1
    assert abs(old['p']['yaw']-.395)<.01 and old['p']['pitch']< -1.5
    action('home');step()
    hold('w',4);key('p');assert save()['p']['z']<.4
    action('home');step();key('6')
    aim_down(320);step();page.mouse.down(button='right');page.mouse.up(button='right');step();key('p');panel('Skyvale')
    print('After placing:',save()['p'],save()['bag']['9'],'boards',flush=True)
    assert save()['bag']['9']==27
    assert abs(save()['p']['yaw']-.395)<.01 and abs(save()['p']['pitch']+.759)<.01
    assert any(b==9 for _,b in save()['edits'])
    action('mode');assert save()['creative']
    action('night');action('close');step();flight_y=save()['p']['y']
    page.evaluate('''()=>{for(let i=0;i<2;i++){for(const type of ['keydown','keyup'])document.dispatchEvent(new KeyboardEvent(type,{code:'Space'}));}}''')
    page.keyboard.down('Space');step(4);page.keyboard.up('Space');key('p');panel('Skyvale')
    assert save()['p']['flying'] and save()['p']['y']>flight_y
    assert save()['minutes']>1250
    before=save();page.reload(wait_until='networkidle');page.wait_for_selector('body.ready')
    action('play');key('p');panel('Skyvale');after=save()
    for name in ['edits','bag','belt','creative','pin','settings']:
        assert after[name]==before[name],name
    print('Mining, walking, placement, night, flight and reload: pass',flush=True)
    assert not errors,errors
    print('No console or page errors')
    browser.close()
