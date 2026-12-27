# Skyvale — Linux Edition

An original 3D voxel sandbox adventure for Linux. Explore a block-built valley, mine its resources, craft tools, build freely in Creative, and unlock Sky wings to fly to the floating islands. Skyvale runs completely offline and saves named worlds locally.

![Skyvale title screen](docs/screenshots/title.png)

## Download

Anyone can download, install and play [Skyvale v1.0.0 — Linux Edition](https://github.com/alizebari320/Skyvale/releases/tag/v1.0.0) for free. No GitHub account is required. Choose one package below and download the checksum file alongside it.

| Build | File | Notes |
| --- | --- | --- |
| AppImage | [Skyvale-1.0.0-x86_64.AppImage](https://github.com/alizebari320/Skyvale/releases/download/v1.0.0/Skyvale-1.0.0-x86_64.AppImage) | Make executable and run. No installation needed. |
| Debian package | [skyvale_1.0.0_amd64.deb](https://github.com/alizebari320/Skyvale/releases/download/v1.0.0/skyvale_1.0.0_amd64.deb) | For Debian/Ubuntu-based x86-64 distributions. |
| Portable archive | [Skyvale-1.0.0-linux-x64.tar.xz](https://github.com/alizebari320/Skyvale/releases/download/v1.0.0/Skyvale-1.0.0-linux-x64.tar.xz) | Extract and run, or use `install.sh` for a user-local install. |
| Checksums | [SHA256SUMS](https://github.com/alizebari320/Skyvale/releases/download/v1.0.0/SHA256SUMS) | Run `sha256sum --ignore-missing -c SHA256SUMS` in the download directory. Look for `OK` next to your package. |

All release files target x86-64 Linux. The build requires WebGL 2 (OpenGL ES 3.2 / OpenGL 3.3-capable drivers), a GTK 3 desktop, and about 350 MB of free disk space. X11 and Wayland are both supported.

### Run the AppImage

```bash
chmod +x Skyvale-1.0.0-x86_64.AppImage
./Skyvale-1.0.0-x86_64.AppImage
```

If FUSE is unavailable, run `./Skyvale-1.0.0-x86_64.AppImage --appimage-extract-and-run`.

### Install the Debian package

```bash
sudo apt install ./skyvale_1.0.0_amd64.deb
skyvale
```

On non-Debian distributions such as Fedora, use the AppImage or portable archive instead.

### Run or install the portable archive

```bash
tar -xJf Skyvale-1.0.0-linux-x64.tar.xz
./Skyvale/skyvale
```

To install it for the current user without administrator access:

```bash
./Skyvale/install.sh
```

The installer copies Skyvale to `~/.local/opt/skyvale`, adds a command at `~/.local/bin/skyvale`, and registers a desktop launcher with seven icon sizes. Start **Skyvale** from your applications menu or run `~/.local/bin/skyvale`.

### Uninstall and keep your worlds

Close the game. For a user install, run `~/.local/opt/skyvale/uninstall.sh`. For the Debian package, use `sudo apt remove skyvale`. For an uninstalled AppImage or extracted archive, remove the downloaded file or extracted directory. Your worlds and preferences stay in the XDG data directory.

### Browser version

The original browser build is retained. After building from source, open the generated offline `index.html` in a recent desktop browser with WebGL 2 enabled. The browser build uses the same world library, menus, settings, and touch controls. Browser saves live in the site's `localStorage`.

## What is in Skyvale

- **A handcrafted procedural valley** — 192 × 192 blocks and 80 layers of terrain with a windmill, pier, waterfalls, floating islands, shrines, caves, trees, flowers, night wisps, sheep, and foxes.
- **Adventure and Creative modes** — gather materials, craft tools and Sky wings, defend yourself at night, or switch to Creative for unlimited blocks, immediate flight, and morning/night controls.
- **Mining, building and crafting** — accurate block targeting, reach and occlusion checks, placement collision checks, supported flowers/plants, a crack progress overlay, nine hotbar slots, inventory validation, and recipes that consume ingredients only when crafting succeeds.
- **A complete title and pause experience** — custom pixel wordmark, Play/Continue, Create New World, My Worlds with delete confirmation, JSON import/export, Settings, key rebinding, Controls, loading progress, FPS counter, tooltips, and version/edition labels.
- **Graphics presets and controls** — Low, Medium, High, Ultra, and Custom; render distance, resolution scale, field of view, shadows, particles, fullscreen/F11, mouse sensitivity, invert-Y, auto-step, and sound effects volume.
- **Named world library** — create and switch between worlds, migrate the original save in the browser, keep a backup, and transfer individual worlds as JSON.
- **A secure offline Linux shell** — sandboxed Electron renderer, context isolation, strict Content Security Policy on a custom `skyvale://` protocol, blocked external navigation/downloads, single-instance window, native F11 fullscreen, and save-before-close confirmation.

### Presets

| Preset | Resolution scale | Render distance | Shadows | Particles |
| --- | --- | --- | --- | --- |
| Low | 65% | 48 m | Off | Off |
| Medium | 85% | 80 m | On | On |
| High (default) | 100% | 112 m | On | On |
| Ultra | 125% | 160 m | On | On |

Editing a preset-controlled slider or toggle switches the preset to **Custom**. Graphics, sound and control preferences apply across worlds on the same installation.

## Controls

Default bindings are shown below; keyboard bindings can be changed under **Settings → Controls → Key bindings**.

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Mouse (captured) / arrow keys | Look around |
| `Space` | Jump / swim up / fly up |
| `Space` twice | Toggle flight in Creative or after crafting Sky wings |
| `Shift` | Sprint |
| `C` | Descend in water or flight |
| Left mouse / `X` | Hold to mine or attack |
| Right mouse / `Z` | Place block or use |
| Middle mouse | Pick targeted block you own |
| `1`–`9` / mouse wheel | Select hotbar slot |
| `Q` | Eat a sunberry to restore health and energy |
| `E` | Backpack and crafting |
| `M` | Valley map and waypoint |
| `F` | Hide HUD and tool |
| `H` | Controls help |
| `Esc` / `P` | Pause and release the mouse |
| `F11` | Toggle native fullscreen (Linux desktop) |

Click the game view once to capture the mouse; that first click never mines, attacks, or places a block. Move the mouse freely afterwards — no button needs to be held. `Esc` pauses and releases the pointer. Recapture on Resume briefly shows **Restoring mouse…** after a browser-forced Escape release, then locks cleanly. On touchscreens, drag to look, use the left stick to move, hold **Mine**/**Place**, and double-tap **▲** to toggle flight once unlocked.

## Saves, settings, and privacy

Skyvale needs no account, server, telemetry, or network connection.

- **Linux data:** `${XDG_DATA_HOME:-~/.local/share}/skyvale/saves.json` with a validated `saves.json.bak` backup.
- **Linux config and cache:** `${XDG_CONFIG_HOME:-~/.config}/skyvale` and `${XDG_CACHE_HOME:-~/.cache}/skyvale`.
- **Browser data:** `localStorage` keys `skyvale:library:2` and `skyvale:library:2:backup` (when quota permits). A fresh library imports an existing `skyvale:world:1` from the same browser profile and origin, leaving the original intact.
- The desktop app writes saves atomically about every six seconds during play, when opening menus, on world switches, and when closing. If Skyvale cannot confirm a save on close, it asks before discarding changes.
- If the primary save is damaged, Skyvale tries the previous backup. If neither copy can be read, it preserves both files and lets you play in memory. Export any new progress before quitting.
- **Moving from browser to desktop:** open the upgraded browser game at the same location in your original browser profile. Choose **My Worlds → Export**, then **My Worlds → Import world** in the Linux app. The desktop app has its own storage and cannot read a browser profile directly. The JSON includes your builds, inventory, player state, time, mode and waypoint. Preferences stay on the original installation.

Launching a second copy focuses the existing window. Test builds can run in separate profiles by setting distinct absolute `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME`, and `HOME` directories.

## Screenshots

| | |
| --- | --- |
| ![Sunmeadow gameplay](docs/screenshots/gameplay.png) | ![Crafting menu](docs/screenshots/crafting.png) |
| **Sunmeadow at spawn** | **Backpack and crafting** |
| ![Night scene](docs/screenshots/night.png) | ![Valley map](docs/screenshots/map.png) |
| **Night lighting** | **Valley map and waypoints** |

## Building from source

Build on x86-64 Linux with Node.js 22.12+ and npm. Release packaging also needs `dpkg-deb`, `xz`, GNU `tar` and coreutils. The first package run downloads the pinned, SHA-256-verified `appimagetool` and AppImage type-2 runtime into `.cache/linux`. The game runs offline.

```bash
npm ci
npm run build             # bundles the offline browser game into index.html
npm test                  # Node engine, save, physics, and gameplay tests
npm run test:desktop      # desktop save store and installer tests
npm start                 # run from source with Electron
npm run package:dir       # build dist/linux-unpacked portable directory
npm run package:linux     # build AppImage, .deb, portable .tar.xz, and SHA256SUMS
```

`package:linux` writes artifacts to `dist/`; they are intentionally ignored by Git. The packaged app embeds `index.html`, desktop scripts, and the icon, and enables Electron fuses (no RunAsNode, no Node options/inspect flags, ASAR-only app loading). The browser `index.html` is also generated and ignored; open it directly after `npm run build`.

The [Linux CI example](docs/linux-ci.yml) defines the Node, browser and packaging jobs for GitHub Actions. A maintainer with workflow write access can enable it by placing the file at `.github/workflows/linux.yml`. The native graphics and focus tests require a separate Linux desktop test environment.

### Test suites

Run from the repository root after building. Browser tests require Python 3, Playwright and Chromium (`python -m pip install playwright` and `python -m playwright install chromium` in your test environment). Native tests additionally need Mutter with headless Wayland and Xwayland, D-Bus, GTK 4, PyGObject, and a Python environment that can import both `gi` and `playwright`. The launcher check uses `desktop-file-validate`.

```bash
node --test test/*.test.js
node --test desktop/*.test.cjs
python test/play.py                   # bundled offline browser play-through (SwiftShader)
python test/qa-input.py               # pointer lock, input, targeting regressions (Chromium)
python test/library.py                # title/menus/world management/settings (Chromium)
python test/touch.py                  # touch controls and viewport HUD layout
python test/benchmark.py /path/to/original/index.html index.html --sync
TMPDIR=/tmp python test/linux.py dist/linux-unpacked/skyvale wayland
TMPDIR=/tmp python test/linux.py dist/linux-unpacked/skyvale x11
SKYVALE_SOAK_SECONDS=180 python test/linux.py dist/Skyvale-1.0.0-x86_64.AppImage wayland
desktop-file-validate desktop/io.skyvale.Skyvale.desktop
```

`test/linux.py` starts a private headless Mutter session with an isolated HOME and XDG directories. It disables network access for the page and drives pointer, keyboard and button events over Mutter's RemoteDesktop D-Bus API. The optional longer run turns the camera through the valley and checks autosaves, pointer capture and the WebGL context. For the software comparison, build the original revision (`c1389e6`) in a separate directory and pass its `index.html` as the first argument to `test/benchmark.py`.

### v1.0.0 verification

- All 36 game, physics, inventory and save tests, 7 desktop tests and 11 Chromium input regressions passed. The play-through, touch controls, six touch layouts, six title layouts, rebinding and world transfers passed.
- The natively packaged game passed capture, camera motion, Escape, crafting, mining, placement, F11, Alt+Tab, movement cleanup, world switching and close/relaunch checks on Wayland and X11 through Xwayland. A native mouse movement of (+68, +22) at default sensitivity changed yaw from 0.395 to 0.5446 and pitch from −0.055 to −0.1034 with no terrain edits.
- The AppImage, extracted Debian package and portable archive launched offline with identical application archives. AppImage and Debian tests verified immediate Night export at 21:00 and successful reimport. The user installer and uninstaller preserved saves in isolated profiles.

## Performance

Skyvale's rendering upgrade reduces geometry, per-frame uploads, overdraw, and frame cost:

- Terrain chunks use a compact fixed-point vertex format and reuse working buffers. Edits update affected chunks, including neighbours at seams.
- Frustum and render-distance culling skip off-screen/far chunks. Each chunk re-indexes only when the camera crosses a chunk plane, and opaque/cutout surfaces are split so cutout foliage does not force opaque geometry through the cutout shader.
- CPU-side work is reduced for shadows, particles (pooled and capped), held-item geometry, and selection overlays.

### Native Linux runner (hardware, 1440 × 900)

Measured in the packaged Electron 45.8.2 / Chromium 156 build on native Wayland in a private headless Mutter session, 1440 × 900 fullscreen at 60 Hz, DPR 1, at Sunmeadow spawn with pointer capture and HUD enabled. WebGL renderer: **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-P), OpenGL ES 3.2)**. Each preset used 45 warmup frames and 240 measured frame intervals.

| Preset | Average FPS | Median frame | p95 frame | Drawing buffer |
| --- | ---: | ---: | ---: | --- |
| Low | 59.89 | 16.7 ms | 16.8 ms | 936 × 585 |
| Medium | 59.81 | 16.7 ms | 16.8 ms | 1224 × 765 |
| High (default) | 60.00 | 16.7 ms | 16.8 ms | 1440 × 900 |
| Ultra | 59.72 | 16.7 ms | 16.8 ms | 1800 × 1125 |

Across all 960 measured intervals, two exceeded 25 ms and none exceeded 50 ms. These runs are refresh-limited at 60 Hz, so maximum uncapped GPU throughput is not claimed. Live checks also confirmed F11 resize/restore, Custom settings (90° FOV, distance 32, shadows off, 50% resolution), particle toggling, night lighting, and water/waterfall immersion.

A separate three-minute Wayland run of the release AppImage at 1280 × 763 rotated the camera at spawn while time, wildlife and autosaves ran. The three one-minute samples averaged **59.83, 59.81 and 59.85 FPS**. Each had a 16.8 ms p95; one of 10,440 sampled frame intervals exceeded 50 ms. The WebGL context and pointer lock stayed active, autosaves advanced and no terrain edits occurred. This short check does not measure multi-hour stability.

Frame rate depends on the preset, resolution, drivers, compositor, and GPU power state. Use the in-game **Settings → Graphics → FPS counter** to see live frames per second on your machine.

### Software-renderer comparison

Measured with Python Playwright Chromium 159, ANGLE SwiftShader software rendering, 960 × 540, DPR 1, fresh storage, pointer capture, 20 warmup frames and 80 measured gameplay frames with synchronized WebGL readback. These numbers compare rendering cost only and are **not** hardware GPU FPS; software timings vary with host load.

| Build | Average FPS | Median frame | p95 frame |
| --- | ---: | ---: | ---: |
| Original | 22.38 | 40.75 ms | 72.70 ms |
| Upgraded integrated build | 28.81 | 31.75 ms | 46.50 ms |

That run showed **28.7% higher throughput**, **42.9% fewer triangles** (185,688 → 105,954), and **95.6% fewer buffer-upload bytes per frame** (311,296 → 13,735), while draw calls increased from 71 to 102 to split opaque and cutout shaders.

## Fixed in this edition

Input, gameplay and save regression checks cover the following fixes:

- The first pointer-capture click could mine, attack, or place; capture clicks are now consumed for all three buttons.
- Mouse look and mining shared the initial press. The game now uses relative motion while captured, independently of button state, and filters Linux cursor recentering events.
- Self-capture/recenter after Escape could turn the camera on its own.
- Fast left/right button chords could latch mining (five blocks in 25 frames); button state handling no longer sticks.
- Switching windows, losing capture or opening a menu now clears held actions, movement, repeated mining and pending jumps. The camera turns freely through 360° and clamps vertical pitch. Sensitivity, inversion and remapped keys survive reloads.
- Using `Shift+1` could leave an invalid hotbar slot. Inventory loading also preserves zero counts and filters invalid and duplicate equipment. Missing ingredients and duplicate tools no longer consume materials.
- `Tab` could open inventory from pause; menu shortcuts and focus traversal are now scoped correctly.
- Resizing while paused could erase the canvas; paused redraws now preserve the view.
- Rays respect range and the first blocking face, including across cell boundaries. Mining rechecks the current target and tool. Placement checks player and creature overlap. Unsupported flowers and torches detach, and lighting and mesh updates cross chunk boundaries.
- Short physics steps prevent tunnelling on long frames. Auto-step checks headroom, diagonal sprint is normalized, stamina recovers after exhaustion, flight respects ceilings, and hard landings apply damage once.
- Swimming, breath, fall cushioning and underwater effects now track immersion, including stacked water and waterfalls.
- A night wisp behind solid granite could still be hit despite occlusion; real hitbox and ray occlusion checks are enforced.
- Sheep could hover after digging out terrain beneath them; animals now obey gravity.
- Dying and reloading could restore one heart instead of spawning at full health; closing on the death screen saves a safe full-health spawn.
- Malformed save edits could surface as a misleading WebGL failure. Validation, backup recovery and read-only damaged-save protection handle invalid data. Closing a window checks that progress was saved.
- Choosing Morning or Night in Creative now updates the saved clock before an immediate world export.

## Project structure

```text
src/                 Game logic, input, player physics, world, terrain meshing, rendering, UI, menus, saves
desktop/             Electron main/preload processes, XDG save store, desktop entry, launcher icons, desktop tests
scripts/             Linux packaging, portable installer/uninstaller, shared path helpers
artwork/icon.py      Original pixel-enamel Skyvale launcher artwork generator
test/                Node unit/physics/gameplay tests and Python browser/native suites
docs/screenshots/    Final application screenshots used in this README
build.mjs            esbuild bundler for the self-contained offline index.html
package.json         Electron/esbuild tooling and npm scripts
```

## Troubleshooting

- **Window opens but the 3D view is blank or says WebGL 2 could not start:** update your Mesa/GPU driver, verify WebGL 2 with `glxinfo -B` or `eglinfo`, or try launching with `--ozone-platform=x11` (or `--ozone-platform=wayland`) to choose the display backend.
- **AppImage refuses to start:** install FUSE 2 or run with `--appimage-extract-and-run`.
- **Mouse doesn't look around:** click the game view once to capture the pointer. Press `Esc` to release and pause. If pointer capture is unavailable in a browser, use the arrow keys or touch drag. On Linux desktop Resume briefly shows **Restoring mouse…** while Chromium's release cooldown finishes.
- **Save warning appears:** check free disk space and permissions for `~/.local/share/skyvale` (or `$XDG_DATA_HOME/skyvale`). Export important worlds before resetting anything; Skyvale keeps the damaged file and backup intact when it cannot persist safely.
- **Another copy won't open:** Skyvale uses one window per profile; use separate `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, and `XDG_CACHE_HOME` directories for parallel test profiles.

## Known limitations

- Single-player, offline only; there is no multiplayer, cloud sync, or online leaderboard.
- Linux packages target x86-64. The `.deb` was inspected, extracted and run on Fedora; installation through APT on Debian/Ubuntu remains untested. Portable builds require a system that permits Chromium's user namespace sandbox.
- Native testing used one Intel Mesa host with Wayland and Xwayland in isolated sessions. Other drivers, discrete GPUs and physical touchscreens remain unverified. The touch suite used browser emulation.
- Imports are limited to 24 MiB of Skyvale JSON. Worlds share the same procedural valley layout and keep their own edits and progress.
- Audio consists of synthesized sound effects; there is no music track.
- Release checks ran locally. GitHub Actions is not configured for this release.
- No auto-updater is included; updates are manual downloads from Releases.

## Credits and third-party notices

Skyvale is an original voxel game; procedural terrain, textures, creatures, tool models, icons, and sound effects are generated by the project code. The title wordmark and launcher icon are original artwork generated by `artwork/icon.py` and the pixel wordmark renderer.

Bundled third-party components: **Three.js** (MIT License) and **Jersey 10** font (SIL Open Font License 1.1). Their full notices are embedded in `index.html`. The Linux desktop build uses **Electron** (MIT License) and its bundled Chromium/third-party notices, which ship with the runtime. Development tooling includes esbuild, @electron/asar, and @electron/fuses under their respective licenses.
