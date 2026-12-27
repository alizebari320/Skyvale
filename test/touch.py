"""Check the touch HUD and common viewport sizes in Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parent.parent / 'index.html').as_uri()
failures = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 390, 'height': 844},has_touch=True,is_mobile=True)
    page.on('pageerror', lambda e: failures.append(str(e)))
    page.goto(url,wait_until='networkidle')
    page.wait_for_selector('body.ready')
    cdp=page.context.new_cdp_session(page)
    def touch(event,x=0,y=0):
        cdp.send('Input.dispatchTouchEvent',{'type':event,'touchPoints':[] if event=='touchEnd' else [{'x':x,'y':y}]})
    def tap(selector):
        page.locator(selector).first.tap(timeout=5000)
    def read():
        return page.evaluate("JSON.parse(localStorage.getItem('skyvale:library:2')).worlds[0].state")
    def bounds():
        return page.evaluate('''()=>{const r=s=>document.querySelector(s).getBoundingClientRect();
            const problems=[];for(const id of ['#belt','#vitals','#utilities','#pad','.actions']){
            const b=r(id);if(b.x<0 || b.right>innerWidth || b.bottom>innerHeight || b.top<0)problems.push(id)}
            if(r('#vitals').right>=r('#utilities').left)problems.push('top bar overlap');
            for (const id of ['#pad','.actions']){
              const a=r('#belt'),b=r(id);if(a.top<b.bottom && a.left<b.right && a.right>b.left)problems.push(id+' overlaps belt');
            }return problems;}''')
    tap('[data-action="play"]')
    tap('[data-slot="5"]')
    assert page.locator('#item').inner_text()=='Oak boards'
    touch('touchStart',181,402);touch('touchMove',242,487);touch('touchEnd')
    stick=page.locator('#pad').bounding_box()
    touch('touchStart',stick['x']+stick['width']/2,stick['y']+7)
    page.evaluate('''()=>new Promise(resolve=>{let i=0;function tick(){if(++i>7)resolve();else requestAnimationFrame(tick);}tick()})''')
    touch('touchEnd');tap('#hero')
    assert page.locator('#title').inner_text()=='Inventory'
    state=read();print('After touch movement:',state['p'])
    assert state['p']['yaw']>.54 and state['p']['z']<.45
    tap('[data-action="close"]')
    assert not page.evaluate('!!document.pointerLockElement')
    print('Touch look, movement, inventory and hotbar: pass')
    for width,height in [(390,844),(320,568),(667,375),(844,390),(768,1024),(1024,768)]:
        page.set_viewport_size({'width':width,'height':height})
        problems=bounds();print(f'{width} x {height}:',problems or 'fits')
        failures+=problems
    assert not failures,failures
    browser.close()
