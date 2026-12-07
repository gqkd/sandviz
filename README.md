<div align="center">

# Sandviz

**Sound in, sand out.**

A real-time Chladni plate in your browser, made to be projected behind a DJ set.

<img src="docs/images/hero.webp" width="100%" alt="Scattered sand gathers into a pattern on a square plate, then moves to a new pattern each time the note changes">

[Quick start](#quick-start) · [Live mode](#live-mode) · [Profiles](#music-profiles) · [Control panel](#control-panel) · [Under the hood](#under-the-hood)

</div>

In 1787 Ernst Chladni drew a violin bow along the edge of a metal plate covered in sand. The sand jumped off
the parts that vibrated and settled on the lines that stayed still, so the sound drew its own picture.
Sandviz does this live with whatever you play into it: a microphone, a mixer, an audio file or a browser
tab. Each note sets the plate vibrating in a different way, and the higher the note, the finer the pattern.

- **Any sound source**: a microphone, a mixer through an audio interface, audio files, a Chrome tab, or the
  built-in tone generator.
- **Three plates, three kinds of matter**: a square, circular or triangular plate, covered in sand, in a thin
  layer of liquid, or replaced by particles floating in a 3D cube.
- **Live mode for DJ sets**: full screen, no interface, and the screen stays awake. Autopilot changes the
  scene every few bars, on the kick.
- **Genre profiles** for techno, house, drum & bass, hip hop, pop/rock and ambient.
- **Stage lights that follow the tempo**: moving lights, light rays, an LED rim and a flash on every hit.
- **Nothing to install**: plain JavaScript and WebGL2, served by `python3`.

<table>
  <tr>
    <td width="33%"><img src="docs/images/square.jpg" alt="Gold sand on the nodal lines of a square plate"></td>
    <td width="33%"><img src="docs/images/circle.jpg" alt="Sand on a circular plate, gathered along radial lines and a ring"></td>
    <td width="33%"><img src="docs/images/triangle.jpg" alt="Neon grains on a triangular plate"></td>
  </tr>
  <tr>
    <td align="center"><b>Square</b> · Gold theme</td>
    <td align="center"><b>Circle</b> · Sand theme</td>
    <td align="center"><b>Triangle</b> · Neon theme</td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/images/liquid.jpg" alt="Liquid on a circular plate: LED rings reflected on a mercury-like surface"></td>
    <td width="33%"><img src="docs/images/liquid-neon.jpg" alt="Liquid on a square plate: cyan and magenta reflections on dark water"></td>
    <td width="33%"><img src="docs/images/volume.jpg" alt="3D volume: particles gathered on the still surfaces of a standing wave inside a cube"></td>
  </tr>
  <tr>
    <td align="center"><b>Liquid</b> · mercury</td>
    <td align="center"><b>Liquid</b> · dark water</td>
    <td align="center"><b>3D volume</b></td>
  </tr>
</table>

## Quick start

```bash
git clone https://github.com/gqkd/sandviz.git
cd sandviz
./start.sh
```

Open **http://localhost:8765** in Chrome or Edge, click **Listen to the microphone** and play something.

> [!TIP]
> Use `localhost`, not the machine's IP address: browsers only allow the microphone in a secure context.
> Under WSL, the Windows browser reaches `localhost` too. `./start.sh 9000` serves on another port.

## Live mode

![Live mode on a circular plate with the Spectrum theme; the control bar at the bottom shows the profiles, matter, themes, autopilot and exit](docs/images/live.jpg)

Press `L`. The panel disappears, the plate fills the screen, the browser goes fullscreen and the screen
stays awake. Move the mouse and a bar appears with the input level, profiles, matter, themes, plate shape,
autopilot and exit. It fades out again after a few seconds.

For a DJ set, plug the mixer output into an audio interface. It shows up as an input device, and the signal
is much cleaner than a microphone picking up the room.

**Autopilot** (`A`) runs the projection on its own all night. Every 16 bars it changes matter, shape or
theme, right on a kick. You can set it to 8–64 bars in the Lights tab, and when there is no kick it keeps
time by itself. As soon as you pick one of those by hand, autopilot switches off and leaves what is on screen.

| Key | Action | Key | Action |
|---|---|---|---|
| `L` | Live mode | `Esc` | Leave live mode |
| `←` `→` | Previous / next profile | `1`–`5` | Theme: Sand, Neon, Gold, Ink, Spectrum |
| `C` | Plate shape | `M` | Matter: grains, liquid, 3D volume |
| `A` | Autopilot (live mode) | `F` | Fullscreen |
| `Space` | Freeze the sand | `R` | Scatter the sand |
| `S` | Save a PNG | `H` · `I` | Panel · spectrum and info |

## Music profiles

A profile tunes the analysis, the matter, the trails and the pulse for one genre. It leaves the noise gate,
sensitivity, theme and shape alone, so you can switch genre mid-set without losing the signal or the look.

| Profile | Pattern change | Character |
|---|---|---|
| Techno | every hit | one sharp pattern, strong shake |
| House | every 2 hits | two patterns that follow the chords |
| Drum & bass | every hit | more weight on the treble, very strong shake |
| Hip hop | every 2 hits, snare included | soft transitions, marked shake |
| Pop / Rock | every 2 hits | two patterns, moderate shake |
| Ambient | about once a second, or on attacks | up to three patterns, slow transitions, long trails |

**Personal** keeps your own settings. If you adjust a control while a genre is active, the genre is marked
as tweaked, and picking it again restores its values. The profiles were tuned on synthetic tracks, so treat
them as starting points for real music.

## Control panel

![The control panel open on the Analysis tab, with the help card explaining "Reactivity to change" next to its slider](docs/images/panel.jpg)

Six tabs follow the path from sound to image: **Source**, **Audio**, **Analysis**, **Matter**, **Look** and
**Lights**.

- **Hover any control** and a card beside the panel explains what it changes and what happens at either end.
- **The line at the top of each tab** shows the live value its controls act on, with a dot that flashes on
  the beat.
- **Changed values stand out**: a dot, a gold slider and an arrow to undo. Each tab counts its changes and
  can reset them all at once.
- **Less common controls** wait in a collapsed *Advanced* section.

Settings are saved in the browser.

## Under the hood

<details>
<summary><b>How it works</b></summary>

- **Plate modes** (`js/modes.js`): free-edge square `cos(nπx)cos(mπy) ± cos(mπx)cos(nπy)`, circle
  `J_n(αr)·cos(nθ)`, and Lamé modes for the equilateral triangle. Modes are sorted by natural frequency and
  spread on a log scale between the lowest and highest frequency, roughly one mode per semitone.
- **Analysis** (`js/analysis.js`): an 8192-point FFT feeds a logarithmic filter bank. The most *salient*
  bands win, each judged against its own recent average, so a held bass note doesn't freeze the pattern. A
  separate kick detector (150 Hz low-pass, adaptive threshold) times the pattern changes and the lights.
- **Grains** (`js/gpusim.js`, CPU fallback in `js/sim.js`): up to ~260k grains simulated on the GPU, one
  float texel each. Each grain gets random kicks in proportion to the local vibration amplitude and drifts
  toward the nodal lines. In silence it stays put.
- **3D volume** (`js/volume.js`): positions and velocities live in two float textures, updated with MRT
  ping-pong. The shader computes the field from the `cos·cos·cos` terms of the active modes.
- **Rendering** (`js/render.js`, `js/lights.js`): WebGL2. Grains accumulate in a float buffer, with relief,
  bloom, trails and a procedural metal plate on top. Light rays are a quarter-resolution radial blur.

</details>

<details>
<summary><b>The physics, briefly</b></summary>

- **Grains.** *Medium viscosity* goes from air to honey. In air the sand bounces off the moving parts; in a
  liquid it is pushed by acoustic radiation pressure and streaming vortices. A negative *Grain weight* turns
  sand into light powder, which collects where the plate moves most, as Faraday saw in 1831.
- **Liquid.** Five LED rings shine on the surface. Each ring is reflected where the surface has one exact
  slope, so the bright lines are curves of constant slope, as in cymatics photos. The theme sets the liquid:
  mercury with Sand, dark water with Neon, molten gold with Gold.
- **3D volume.** A plate pattern is not a slice of a 3D shape: the plate is practically two-dimensional and
  moves up and down, out of its own plane. The 3D counterpart is a standing wave inside a volume, like the air
  in a room. Its still points form *surfaces*, and heavy particles collect on them. The *Slice plane* lights
  up a cross-section, which looks like a plate pattern.
- **A simplification.** In the simulation heavy grains always settle on the nodes. Under a liquid, real
  experiments show acoustic streaming carrying particles to the antinodes instead (Vuillermet et al.,
  *Phys. Rev. Lett.* 116, 184501, 2016). Set a negative weight to see that inverted pattern.

</details>

<details>
<summary><b>Sound sources</b></summary>

- **Mic**: echo cancellation, noise suppression and auto gain are off, so music reaches the analysis intact.
  A line input from a mixer appears here too.
- **File**: pick one or drop it on the page. It loops.
- **Tab**: shares the audio of a Chrome tab (tick "Share audio"). On Windows, sharing the entire screen
  should also capture system audio. The automated tests don't cover this source.
- **Tone**: a sine generator with presets and an automatic sweep, for exploring the patterns one frequency
  at a time.

</details>

<details>
<summary><b>Troubleshooting</b></summary>

The HUD shows `fps · ms · max ms` under the source name: real frames per second, JavaScript time per frame,
and the longest gap between two frames in the last 2 s.

- **"below the gate"**: the level is under the noise gate. In the Audio tab, lower the gate, raise the
  sensitivity, or use *Calibrate on silence*.
- **Energy is high but the sand is still**: this is expected. The pattern has formed on the nodal lines,
  which by definition don't move.
- **The pattern doesn't follow the music**: raise *Reactivity to change* in the Analysis tab.
- **The pattern is jittery and never forms**: pick a profile, or set *Pattern change* to 1 or 2 hits.
- **Low fps, or a "max" in the hundreds of ms**: lower *Grains*, close heavy programs, and check that Chrome
  uses hardware acceleration (`chrome://gpu`). The 3D volume and the light rays are the heaviest parts.
- **The page doesn't start**: it shows the error. Reload with `Ctrl+Shift+R`; if the error stays, restart
  `./start.sh`. The server disables caching so a reload always gets the latest files.

In the browser console, `sandviz.stats()` reports the current state. Add `?cpu` to the URL to force the CPU
simulation.

</details>

<details>
<summary><b>Project layout</b></summary>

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
docs/images/     README images
```

</details>
