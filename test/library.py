"""Play the built HTML using an isolated Chromium profile; check save boundaries and menus."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright

url=(Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'index.html').as_uri()
with sync_playwright() as runner:
    browser=runner.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1080,'height':675})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.set_default_timeout(5500)
    def action(id):page.locator('[data-action="'+id+'"]').first.click()
    def ready():
        page.wait_for_selector('body.ready',state='attached',timeout=18000)
        assert not errors,errors
    def view(name):page.wait_for_selector(f'#panel[data-page="{name}"]')
    def save():return page.evaluate("JSON.parse(localStorage.getItem('skyvale:library:2'))")
    def esc():page.keyboard.press('Escape')
    page.goto(url,wait_until='networkidle');ready();view('main')
    for width,height in [(1366,768),(1024,720),(800,500),(390,844),(320,568),(667,375)]:
        page.set_viewport_size({'width':width,'height':height})
        result=page.evaluate('''()=>{const els=[...document.querySelectorAll('.start button,.wordmark')];
          return els.map(el=>{let r=el.getBoundingClientRect();return [el.textContent,r.left,r.right,r.top,r.bottom,el.scrollWidth-el.clientWidth]})
          .filter(([,x,X,y,Y,spill])=>x<0||X>innerWidth+.5||y<0||Y>innerHeight+.5||spill>1)}''')
        assert not result,(width,height,result)
    print('Title screen: 6 viewports fit',flush=True)
    page.set_viewport_size({'width':1030,'height':740})
    page.keyboard.press('Tab');assert page.evaluate("document.activeElement.dataset.action")== 'play'
    action('settings');view('settings');page.locator('#preset').select_option('Low')
    assert page.locator('[data-option="distance"]').input_value()=='48'
    page.locator('[data-option="quality"]').fill('0.9');assert page.locator('#preset').input_value()=='Custom'
    page.locator('[data-section="controls"]').click();page.locator('[data-toggle="invertY"]').click()
    action('keys');page.locator('[data-key="KeyW"]').click();page.keyboard.press('r');esc();view('settings');esc();view('main')
    prefs=save()['settings'];assert prefs['bindings']['KeyW']=='KeyR' and prefs['invertY'] and prefs['quality']==.9
    print('Tab, presets, custom, invert-Y, rebinding and Escape: pass',flush=True)
    action('new');page.locator('#worldName').press_sequentially('Meadow <test>');action('worldType');action('create')
    ready();page.wait_for_selector('#hud');page.keyboard.press('p');view('pause')
    assert save()['worlds'][0]['name']=='Meadow <test>' and save()['worlds'][0]['state']['creative']
    action('night')
    with page.expect_download() as download:action('export')
    exported=json.loads(Path(download.value.path()).read_text())
    assert exported['state']['minutes']==1260 and save()['worlds'][0]['state']['minutes']==1260
    action('leave');view('main');action('new');page.locator('#worldName').fill('Second');
    with page.expect_navigation(wait_until='load'):action('create')
    ready();page.wait_for_selector('#hud');page.keyboard.press('p');view('pause')
    assert len(save()['worlds'])==2 and not save()['worlds'][0]['state']['creative']
    action('leave');action('worlds');view('worlds')
    with page.expect_navigation(wait_until='load'):page.locator('[data-action="load"]').nth(1).click()
    ready();page.wait_for_selector('#hud');page.keyboard.press('p');view('pause')
    assert save()['worlds'][1]['id']==save()['active']
    action('leave');action('worlds');action('askDelete');view('delete');esc();view('worlds');assert len(save()['worlds'])==2
    action('askDelete');action('deleteWorld');assert len(save()['worlds'])==1
    with page.expect_download() as download:action('export')
    page.locator('#worldFile').set_input_files(str(download.value.path()))
    view('new');page.locator('#worldName').fill('Copy')
    with page.expect_navigation(wait_until='load'):action('create')
    ready();assert len(save()['worlds'])==2 and save()['worlds'][0]['state']['creative']
    print('Create, switch, confirm delete, reload and JSON transfer: pass',flush=True)
    page.reload(wait_until='networkidle');ready();view('main')
    assert page.locator('.nowPlaying').inner_text().startswith('Copy')
    assert not errors,errors
    print('No page or console errors')
    browser.close()
