"""Offline controls regressions. Run `python test/qa-input.py` after `npm run build`.

Set SKYVALE_HTML to test another bundle. Each case starts with a separate, ephemeral
Chromium profile and a real v1 save structure to exercise migration on newer builds.
"""
import json
import math
import os
from pathlib import Path
import unittest

from playwright.sync_api import sync_playwright


HTML = Path(os.environ.get('SKYVALE_HTML', Path(__file__).resolve().parents[1] / 'index.html'))
PICK, BOARDS = 30, 9
BELT = [PICK, 31, 1, 3, 5, BOARDS, 13, 35, 32]


class Controls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner = sync_playwright().start()
        cls.addClassCleanup(runner.stop)
        cls.browser = runner.chromium.launch(args=['--enable-unsafe-swiftshader'])
        cls.addClassCleanup(cls.browser.close)

    def start(self, *, pitch=-.76, slot=0, invert=False, allow_lock=True, health=10):
        context = self.browser.new_context(offline=True, viewport={'width': 1024, 'height': 640})
        errors = []
        self.addCleanup(self.assertFalse, errors)
        self.addCleanup(context.close)
        self.pg = pg = context.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        seed = {
            'p': {'x': .5, 'y': 18, 'z': .5, 'yaw': .395, 'pitch': pitch,
                  'health': health, 'energy': 100, 'flying': False},
            'belt': BELT, 'slot': slot, 'edits': [], 'minutes': 510, 'creative': False, 'pin': None,
            'bag': {1: 32, 3: 24, 5: 16, BOARDS: 24, 10: 8, 13: 12, PICK: 1, 31: 1, 32: 5, 35: 8},
            'settings': {'volume': 0, 'sensitivity': 1, 'invertY': invert, 'quality': .5},
        }
        pg.add_init_script(f"""if (!localStorage.getItem('skyvale:world:1'))
            localStorage.setItem('skyvale:world:1', JSON.stringify({json.dumps(seed)}));
            // Let the canvas press be the first capture, even on builds with a Continue button.
            const request = HTMLCanvasElement.prototype.requestPointerLock;
            HTMLCanvasElement.prototype.requestPointerLock = function(...args) {{
                if (!window.qaCanLock) return Promise.reject(new DOMException('Test denied lock', 'NotAllowedError'));
                return request.apply(this,args);
            }};""")
        pg.goto(HTML.resolve().as_uri(), wait_until='networkidle')
        pg.wait_for_selector('body.ready', state='attached')
        play = pg.locator('[data-action="play"]:visible')
        if play.count():
            self.assertIn('Continue', play.first.inner_text(), 'legacy world was not detected')
            play.first.click()
        pg.locator('#overlay').wait_for(state='hidden')
        pg.evaluate('allow => window.qaCanLock = allow', allow_lock)
        pg.mouse.move(487, 278)
        self.assertFalse(pg.evaluate('!!document.pointerLockElement'))

    def advance(self, ms=400):
        # The game caps simulation time per frame. A timed sleep alone is unreliable on software GL.
        self.pg.evaluate('''ms => new Promise(done => {
            let last = performance.now();
            function frame(now) {
                ms -= Math.min(100, now-last);
                last = now;
                if (ms <= 0) done(); else requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
        })''', ms)

    def wait_locked(self):
        # Chromium can update pointerLockElement before the game's pointerlockchange handler runs.
        self.pg.wait_for_function('''document.pointerLockElement === document.querySelector('#world')
            && document.body.classList.contains('locked')''', timeout=5000)

    def capture(self, button='left'):
        self.pg.mouse.down(button=button)
        self.wait_locked()
        self.advance()
        self.pg.mouse.up(button=button)

    def relative(self, dx, dy, count=1):
        # CDP absolute moves can generate cancelling warp pairs in headless pointer lock.
        # Feed explicit relative deltas after real capture, as a Linux mouse would send.
        self.pg.evaluate('''([dx,dy,n]) => {
            const target = document.querySelector('#world');
            for (let i=0; i<n; i++) target.dispatchEvent(new PointerEvent('pointermove', {
                pointerType:'mouse', bubbles:true, button:-1, buttons:0, movementX:dx, movementY:dy
            }));
        }''', [dx, dy, count])

    def saved(self):
        return self.pg.evaluate('''() => {
            const library = JSON.parse(localStorage.getItem('skyvale:library:2'));
            if (library) return library.worlds.find(w => w.id === library.active).state;
            return JSON.parse(localStorage.getItem('skyvale:world:1'));
        }''')

    def pause(self):
        self.pg.keyboard.press('Escape')
        self.pg.locator('#overlay').wait_for(state='visible')
        self.pg.wait_for_function('!document.pointerLockElement')
        return self.saved()

    def resume(self):
        self.pg.keyboard.press('Escape')
        self.pg.locator('#overlay').wait_for(state='hidden')
        self.wait_locked()

    def test_left_capture_then_deliberate_mining(self):
        self.start(pitch=-1.5)
        self.capture()
        self.assertEqual(self.pause()['edits'], [], 'holding the capture press mined the floor')
        self.resume()
        self.pg.mouse.down()
        self.advance(550)
        self.pg.mouse.up()
        self.assertTrue(self.pause()['edits'], 'deliberate mining had no effect')

    def test_right_capture_then_deliberate_placement(self):
        self.start(slot=BELT.index(BOARDS))
        self.capture('right')
        before = self.pause()
        self.assertEqual(before['edits'], [], 'capture placed a block')
        self.assertEqual(before['bag'][str(BOARDS)], 24)
        self.resume()
        self.pg.mouse.down(button='right')
        self.pg.mouse.up(button='right')
        after = self.pause()
        self.assertEqual(after['bag'][str(BOARDS)], 23)
        self.assertEqual([b for _, b in after['edits'] if b == BOARDS], [BOARDS])

    def test_button_transitions_do_not_turn_camera(self):
        self.start(pitch=0)
        self.capture()
        before = self.pause()['p']
        self.assertAlmostEqual(before['yaw'], .395, delta=.005)
        self.assertAlmostEqual(before['pitch'], 0, delta=.005)
        self.resume()
        for button in ('left', 'right'):
            self.pg.mouse.down(button=button)
            self.pg.mouse.up(button=button)
        self.advance(120)
        after = self.pause()['p']
        self.assertAlmostEqual(after['yaw'], before['yaw'], delta=.005)
        self.assertAlmostEqual(after['pitch'], before['pitch'], delta=.005)

    def test_released_button_chord_does_not_keep_mining(self):
        self.start(pitch=0)
        self.capture()
        self.pg.mouse.down()
        self.pg.mouse.down(button='right')
        self.pg.mouse.up()
        self.pg.mouse.up(button='right')
        self.relative(0, 33, 24)  # Only target the ground once both buttons are up.
        self.advance(900)
        saved = self.pause()
        self.assertLess(saved['p']['pitch'], -1.2)
        self.assertEqual(saved['edits'], [])

    def test_denied_capture_leaves_terrain_intact_and_keyboard_available(self):
        self.start(pitch=-1.5, allow_lock=False)
        self.pg.mouse.down()
        self.advance(550)
        self.pg.mouse.up()
        self.pg.keyboard.down('ArrowRight')
        self.advance(200)
        self.pg.keyboard.up('ArrowRight')
        saved = self.pause()
        self.assertGreater(saved['p']['yaw'], .395)
        self.assertEqual(saved['edits'], [])

    def test_relative_motion_without_buttons_and_inversion(self):
        for invert in (False, True):
            with self.subTest(invert=invert):
                self.start(pitch=0, invert=invert)
                self.capture()
                self.relative(72, 45)
                p = self.pause()['p']
                self.assertGreater(p['yaw'], .395)
                self.assertLess(p['yaw'], .395 + math.pi/2)
                self.assertGreater(p['pitch'] * (1 if invert else -1), 0)
                self.assertLess(abs(p['pitch']), math.pi/2)

    def test_full_turn_and_pitch_limits_after_recapture(self):
        self.start(pitch=0)
        self.capture()
        self.relative(51, 0)
        first = self.pause()['p']['yaw']
        delta = first - .395
        self.assertGreater(delta, .01)
        count = math.ceil(math.tau / delta) + 5
        self.resume()
        self.relative(51, 40, count)
        p = self.pause()['p']
        self.assertAlmostEqual(math.remainder(p['yaw'] - first - count*delta, math.tau), 0, delta=.01)
        self.assertTrue(-math.pi/2 <= p['pitch'] < -1.2)
        self.resume()
        self.relative(0, -40, 2*count)
        pitch = self.pause()['p']['pitch']
        self.assertTrue(1.2 < pitch <= math.pi/2, pitch)

    def test_eating_stops_at_full_health_and_wheel_wraps(self):
        self.start(health=5, pitch=0)
        self.capture()
        for _ in range(3):
            self.pg.keyboard.press('q')
        self.pg.keyboard.press('9')
        self.pg.mouse.wheel(0, 100)
        self.advance(150)
        saved = self.pause()
        self.assertEqual(saved['p']['health'], 10)
        self.assertEqual(saved['bag']['32'], 3)
        self.assertEqual(saved['slot'], 0)

    def test_settings_fullscreen_keeps_the_menu_open_and_pointer_free(self):
        self.start(pitch=0)
        self.capture()
        self.pause()
        self.pg.locator('[data-action="settings"]:visible').first.click()
        for enabled in (True, False):
            self.pg.locator('[data-action="full"]:visible').first.click()
            self.pg.wait_for_function('expected => !!document.fullscreenElement === expected', arg=enabled)
            self.assertTrue(self.pg.locator('#overlay').is_visible())
            self.assertFalse(self.pg.evaluate('!!document.pointerLockElement'))
        self.pg.keyboard.press('Escape')
        self.assertTrue(self.pg.locator('[data-action="settings"]:visible').count())
        self.resume()

    def test_modified_digit_does_not_erase_equipment(self):
        self.start()
        self.pg.keyboard.press('e')
        self.pg.locator(f'[data-choose="{PICK}"]').first.click()
        self.pg.keyboard.press('Shift+Digit1')
        self.pg.keyboard.press('e')
        self.pg.locator('#overlay').wait_for(state='hidden')
        saved = self.pause()
        self.assertEqual(saved['belt'], BELT)
        self.assertEqual(saved['slot'], 0)

    def test_pause_owns_tab_and_blur_clears_movement(self):
        self.start(pitch=0)
        self.capture()
        self.pg.keyboard.down('w')
        self.advance(180)
        self.pg.evaluate("window.dispatchEvent(new Event('blur'))")
        self.pg.locator('#overlay').wait_for(state='visible')
        self.pg.wait_for_function('!document.pointerLockElement')
        stopped = self.saved()['p']
        self.pg.keyboard.press('Tab')
        self.assertTrue(self.pg.locator('[data-action="settings"]').first.is_visible())
        self.assertTrue(self.pg.evaluate("!!document.activeElement.closest('[role=dialog]')"))
        self.resume()
        self.advance()
        self.pg.keyboard.up('w')
        after = self.pause()['p']
        self.assertAlmostEqual(after['x'], stopped['x'], delta=.01)
        self.assertAlmostEqual(after['z'], stopped['z'], delta=.01)


if __name__ == '__main__':
    unittest.main(verbosity=2)
