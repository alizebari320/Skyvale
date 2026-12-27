"""Run against the bundled, offline game: python test/visual.py [width height]."""
from pathlib import Path
import sys
import tempfile
from playwright.sync_api import sync_playwright

width, height = (map(int, sys.argv[1:3]) if len(sys.argv) > 2 else (1440, 900))
root = Path(__file__).resolve().parent.parent
captures = Path(tempfile.mkdtemp(prefix='skyvale-captures-'))

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': width, 'height': height})
    page.on('console', lambda msg: print(msg.type, msg.text[:2000]) if msg.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: print('pageerror', e))
    page.goto((root/'index.html').as_uri(), wait_until='networkidle')
    page.wait_for_function("document.body.classList.contains('ready')", timeout=30000)
    page.evaluate('document.fonts.ready')
    print('Load (ms):', page.evaluate('Math.round(performance.now())'))
    page.screenshot(path=captures/f'skyvale-{width}-title.png')
    page.locator('[data-action="play"]').click()
    dest = captures/f'skyvale-{width}.png'
    page.screenshot(path=dest)
    print('Screenshot:', dest)
    if 'menu' in sys.argv:
        for key, name in [('e', 'pack'), ('e', 'resume'), ('m', 'map'), ('m', 'resume'), ('p', 'pause')]:
            page.keyboard.press(key)
            page.screenshot(path=captures/f'skyvale-{width}-{name}.png')
    browser.close()
