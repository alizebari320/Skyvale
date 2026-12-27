"""Compare offline bundles at spawn with Python Playwright and headless Chromium.

From skyvale/: python3 test/benchmark.py /path/to/old/index.html index.html --sync
Each file gets fresh storage, the same browser, viewport and renderer. --sync
waits for WebGL completion per frame; those timings include readback overhead.
The bytes field counts WebGL buffer uploads per frame, excluding textures.
"""
import argparse
import json
import statistics
from math import ceil
from pathlib import Path

from playwright.sync_api import sync_playwright


# Count the actual draws, including the second (first-person) render pass.
# Three.js resets its own renderer.info counters between the two passes.
PROBE = """(sync => {
    const proto = WebGL2RenderingContext.prototype;
    const pixel = new Uint8Array(4);
    let gl, calls = 0, triangles = 0, bytes = 0;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = proto[name];
        proto[name] = function(mode, a, b, c, d) {
            gl = this;
            calls++;
            if (mode === this.TRIANGLES) {
                const instances = name.endsWith('Instanced') ? d ?? c : 1;
                triangles += (name.startsWith('drawArrays') ? b : a) * instances / 3;
            }
            return draw.apply(this, arguments);
        };
    }
    for (const name of ['bufferData', 'bufferSubData']) {
        const upload = proto[name];
        proto[name] = function(target, a, b, start = 0, length = 0) {
            const data = name === 'bufferData' ? a : b;
            bytes += typeof data === 'number' ? data : length ? length * data.BYTES_PER_ELEMENT : data.byteLength;
            return upload.apply(this, arguments);
        };
    }
    const frames = window.benchFrames = [];
    let active = false;
    window.startBenchmark = () => {
        frames.length = 0;
        calls = triangles = bytes = 0;
        active = true;
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(t => {
        const start = performance.now();
        callback(t);
        if (active && calls) {
            const submitted = performance.now();
            if (sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            const now = performance.now();
            frames.push({now, calls, triangles, bytes, callback: submitted-start, wait: now-submitted});
            calls = triangles = bytes = 0;
        }
    });
})"""


def measure(browser, path, opts):
    page = browser.new_page(viewport={'width': opts.width, 'height': opts.height}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    try:
        page.add_init_script(f'{PROBE}({json.dumps(opts.sync)});')
        page.goto(path.resolve().as_uri(), wait_until='load')
        page.wait_for_selector('body.ready', state='attached', timeout=60000)
        play = page.locator('[data-action="play"]')
        title = play.is_visible()
        if title:
            play.click()
            page.wait_for_selector('#overlay', state='hidden')
        else:
            # Match Play's pointer capture without swinging the tool or moving.
            page.mouse.click(opts.width // 2, opts.height // 2, button='middle')
        page.evaluate('startBenchmark()')
        page.wait_for_function('n => benchFrames.length >= n', arg=opts.warmup + opts.frames, timeout=180000)
        info = page.evaluate('''() => {
            const gl = document.querySelector('#world').getContext('webgl2');
            const debug = gl.getExtension('WEBGL_debug_renderer_info');
            return {renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
                    locked: document.pointerLockElement === gl.canvas,
                    size: [gl.drawingBufferWidth, gl.drawingBufferHeight], frames: benchFrames};
        }''')
        if opts.captures:
            page.screenshot(path=opts.captures / f'{path.resolve().parent.name}.png')
        if errors:
            raise RuntimeError('\n'.join(errors))
        frames = info.pop('frames')[:opts.warmup + opts.frames]
        measured = frames[opts.warmup:]
        intervals = [b['now'] - a['now'] for a, b in zip(frames[opts.warmup - 1:], measured)]
        return {'file': str(path), **info, 'entry': 'Play' if title else 'direct',
                'frames': len(measured), 'fps': round(1000 / statistics.mean(intervals), 2),
                'median_ms': round(statistics.median(intervals), 2),
                'p95_ms': round(sorted(intervals)[ceil(len(intervals) * .95) - 1], 2),
                'median_callback_ms': round(statistics.median(f['callback'] for f in measured), 2),
                'median_wait_ms': round(statistics.median(f['wait'] for f in measured), 2) if opts.sync else None,
                **{key: round(statistics.mean(f[key] for f in measured)) for key in ('calls', 'triangles', 'bytes')}}
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', type=Path, nargs='+')
    parser.add_argument('--width', type=int, default=960)
    parser.add_argument('--height', type=int, default=540)
    parser.add_argument('--warmup', type=int, default=20)
    parser.add_argument('--frames', type=int, default=80)
    parser.add_argument('--sync', action='store_true', help='Wait for WebGL completion via a one-pixel readback per frame')
    parser.add_argument('--captures', type=Path, help='Optional destination folder for spawn screenshots')
    args = parser.parse_args()
    if min(args.warmup, args.frames, args.width, args.height) < 1:
        parser.error('Specify positive frame counts and dimensions')
    if args.captures:
        args.captures.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as runner:
        browser = runner.chromium.launch(headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        print(f'Chromium {browser.version} | {args.width}x{args.height} DPR 1 | warmup: {args.warmup} | sync: {args.sync}', flush=True)
        previous = None
        for file in args.files:
            result = measure(browser, file, args)
            print(json.dumps(result), flush=True)
            pairing = result['renderer'], result['size']
            if previous and previous != pairing:
                raise RuntimeError('Renderer or drawing buffer size changed between bundles')
            previous = pairing
        browser.close()
