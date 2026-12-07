# Sandviz

A Chladni plate in your browser. Sandviz listens to a microphone, an audio file, a browser tab or a test
tone, and shows sand gathering in real time on the nodal lines of a vibrating plate. It was built to be
projected behind a DJ set.

![Live mode: gold sand on the nodal lines of a square plate](docs/images/hero.jpg)

<table>
  <tr>
    <td width="50%"><img src="docs/images/triangle.jpg" alt="Grains on a triangular plate, Neon theme"></td>
    <td width="50%"><img src="docs/images/circle.jpg" alt="Grains on a circular plate, Sand theme"></td>
  </tr>
  <tr>
    <td align="center">Grains on a triangle</td>
    <td align="center">Grains on a circle</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/liquid.jpg" alt="Liquid on a circular plate: LED rings reflected on a mercury-like surface"></td>
    <td width="50%"><img src="docs/images/volume.jpg" alt="3D volume: particles gathering on the still surfaces of a standing wave"></td>
  </tr>
  <tr>
    <td align="center">Liquid</td>
    <td align="center">3D volume</td>
  </tr>
</table>

## Quick start

```bash
./start.sh          # or ./start.sh 9000 for another port
```

Open **http://localhost:8765** in Chrome or Edge. The only requirement is `python3`, which serves the
static files.

- Use `localhost`, not the machine's IP address. Browsers only allow the microphone in a secure context.
  Under WSL, the Windows browser reaches `localhost` too.
- `serve.py` disables caching, so a reload always gets the latest files. If the app fails to start, the page
  shows the error. Reload with `Ctrl+Shift+R`; if the error persists, restart `./start.sh`.

## Sound sources

| Source | Notes |
|---|---|
| **Mic** | Echo cancellation, noise suppression and auto gain are off, so music reaches the analysis intact. A mixer plugged into an audio interface shows up here as a line input, which is the cleanest signal for a DJ set. |
| **File** | Pick one or drop it on the page. It loops. |
| **Tab** | Shares the audio of a Chrome tab (tick "Share audio"). On Windows, sharing the entire screen should also capture system audio. The automated tests don't cover this source. |
| **Tone** | Sine generator with presets and an automatic sweep, for exploring the patterns one frequency at a time. |

## Live mode

Press `L`, click the gold button at the top of the panel, or choose "Live mode for a DJ set" on the start
screen. The panel and readouts disappear and the plate fills the screen. The browser tries to go fullscreen
and keeps the screen awake. Move the mouse to bring up a bar with the input level, profiles, matter, themes,
plate shape, autopilot and exit.

**Autopilot** (`A`, or the Auto button) lets the projection run all night without anyone at the controls.
Every 16 bars it changes matter, shape or theme, timed to a kick drum hit. You can set it to 8–64 bars in the
Lights tab, and without a kick it keeps time on its own. It never saves anything, and any manual choice turns
it off.

| Key | Action |
|---|---|
| `H` | Show or hide the panel |
| `L` | Live mode |
| `F` | Fullscreen |
| `Space` | Freeze the sand |
| `R` | Scatter the sand |
| `S` | Save a PNG |
| `C` | Plate shape: square, circle, triangle |
| `M` | Matter: grains, liquid, 3D volume |
| `1`–`5` | Theme: Sand, Neon, Gold, Ink, Spectrum |
| `←` `→` | Previous or next profile |
| `I` | Spectrum and info |
| `A` | Autopilot (live mode only) |
| `Esc` | Leave live mode |

## Music profiles

A profile sets analysis, matter, trails and pulse together for one genre. It leaves the noise gate,
sensitivity, theme and shape alone, so you can switch genre mid-set without the sand dropping below the gate
or the look changing.

| Profile | Pattern change | Character |
|---|---|---|
| Techno | every hit | one sharp pattern, strong shake |
| House | every 2 hits | two patterns that follow the chords |
| Drum & bass | every hit | more weight on the treble, very strong shake |
| Hip hop | every 2 hits, snare included | soft transitions, marked shake |
| Pop / Rock | every 2 hits | two patterns, moderate shake |
| Ambient | about once a second, or on attacks | up to three patterns, slow transitions, long trails |

**Personal** holds your own settings. If you adjust a control while a genre is active, the genre is marked
as tweaked, and picking it again restores its values. The profiles were tuned offline on synthetic tracks of
each genre, so treat them as starting points for real music.

## Control panel

![The app with the control panel open: the help card explains "Reactivity to change" in the Analysis tab](docs/images/panel.jpg)

Six tabs follow the chain from sound to image:

- **Source**: the input and the music profile.
- **Audio**: sensitivity, noise gate and auto level. They decide *when* and *how much* the sand moves.
- **Analysis**: which pattern appears and when it changes.
- **Matter**: grains, liquid or 3D volume, and how they move.
- **Look**: theme, glow, trails and pulse.
- **Lights**: moving lights, light rays, glowing rim and flash.

Hover a control, or focus it with the keyboard, and a card beside the panel explains what it changes and
what happens at either end. The line at the top of each tab shows the live value its controls act on, with a
dot that flashes on the beat.

A changed value gets a dot, a gold slider and an arrow that undoes it. Double-clicking the slider also
undoes it. Each tab counts its changed values and has a button that resets them all. A control's reference
value is the active profile's, or the default if the profile doesn't set it. Less common controls sit in a
collapsed **Advanced** section. Settings are saved in the browser's `localStorage`.

## Matter

The pattern always comes from the same vibration modes. Matter changes what makes it visible.

- **Grains**: sand or powder on a square, circular or triangular plate.
  - *Medium viscosity* goes from air to honey. In air the sand bounces off the moving parts of the plate. In
    a liquid it is pushed by acoustic radiation pressure and streaming vortices instead.
  - A negative *Grain weight* turns sand into light powder, which collects on the antinodes, as Faraday saw
    in 1831.
- **Liquid**: a thin layer of liquid lit by five LED rings. Each ring is reflected where the surface has one
  exact slope, so the bright lines are curves of constant slope, as in cymatics photos. The theme sets the
  liquid: mercury with Sand, dark water with Neon, molten gold with Gold.
- **3D volume**: particles suspended in a cube of fluid. A standing wave in a volume has still *surfaces*
  rather than lines, and heavy particles collect on them. The *Slice plane* lights up a cross-section of
  those surfaces, which looks like a plate pattern. This mode needs the GPU simulation.

A plate pattern is not a slice of a 3D shape. The plate is practically two-dimensional and moves up and down,
out of its own plane. Its 3D counterpart is a standing wave inside a volume, such as the air in a room, and
that is what the 3D mode shows.

The simulation simplifies one thing. Here heavy grains always settle on the nodes. In experiments with plates
under a liquid, acoustic streaming carries particles to the antinodes instead, which inverts the pattern
(Vuillermet et al., *Phys. Rev. Lett.* 116, 184501, 2016). Set a negative weight to see it.

## How it works

- **Plate modes** (`js/modes.js`):
  - free-edge square: `cos(nπx)cos(mπy) ± cos(mπx)cos(nπy)`;
  - circle: `J_n(αr)·cos(nθ)`;
  - equilateral triangle: Lamé modes.

  Modes are sorted by natural frequency and spread on a log scale between the lowest and highest frequency.
  That works out to roughly one mode per semitone, so higher notes give denser patterns.
- **Analysis** (`js/analysis.js`):
  - An 8192-point FFT feeds a logarithmic filter bank.
  - The most *salient* bands win, judged against their own recent average, so a held bass note doesn't
    lock the pattern in place.
  - A separate kick detector, with a 150 Hz low-pass and an adaptive threshold, times the pattern changes
    and the lights.
- **Grains** (`js/gpusim.js`, with a CPU fallback in `js/sim.js`): up to ~260k grains simulated on the GPU,
  one float texel each. Each grain gets random kicks in proportion to the local vibration amplitude and
  drifts toward the nodal lines. In silence it stays put.
- **3D volume** (`js/volume.js`): positions and velocities live in two float textures, updated with MRT
  ping-pong. The shader computes the field from the `cos·cos·cos` terms of the active modes.
- **Rendering** (`js/render.js`, `js/lights.js`): WebGL2. Grains accumulate in a float buffer. Relief,
  bloom, trails and a procedural metal plate are drawn on top. Light rays are a quarter-resolution radial
  blur. Moving lights, rim and flash are added in the final composite.

## Troubleshooting

Under the source name, the HUD shows `fps · ms · max ms`: real frames per second, JavaScript time per frame,
and the longest gap between two frames in the last 2 s.

- **"below the gate"**: the level is under the noise gate. In the Audio tab, lower the gate, raise the
  sensitivity, or use *Calibrate on silence*.
- **Energy is high but the sand is still**: this is expected. The pattern has formed on the nodal lines,
  which by definition don't move.
- **The pattern doesn't follow the music**: raise *Reactivity to change* in the Analysis tab.
- **The pattern is jittery and never forms**: pick a profile, or set *Pattern change* to 1 or 2 hits.
- **Low fps, or a "max" in the hundreds of ms**: lower *Grains*, close heavy programs, and check that
  Chrome uses hardware acceleration (`chrome://gpu`). The 3D volume and the light rays are the heaviest
  parts.

In the browser console, `sandviz.stats()` reports the current state. Add `?cpu` to the URL to force the CPU
simulation.

## Project layout

```
index.html       page, panel markup, startup error overlay
style.css        styles
js/main.js       panel, help card, live mode, autopilot, main loop
js/schema.js     controls and help texts
js/params.js     defaults and music profiles
js/audio.js      sound sources
js/analysis.js   FFT analysis, pattern choice, beat detection
js/modes.js      plate vibration modes
js/gpusim.js     GPU grain simulation (CPU fallback: js/sim.js)
js/volume.js     3D volume
js/render.js     WebGL2 rendering
js/lights.js     tempo estimate and stage lights
serve.py         no-cache static server, started by start.sh
```
