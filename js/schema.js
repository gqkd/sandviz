// Panel controls and help texts, split along the chain from sound to image:
// Source (in index.html) → Audio (how much comes in) → Analysis (which pattern) → Matter (what vibrates and
// how it moves) → Look (how it looks) → Lights (stage lights).
//
// Each control: label, affects (what it changes, one line), desc (what you see when you move it),
// ends (meaning of the two extremes), info (live derived value), enabled/off (when it has no effect).
// Panel order: group (group title; controls of the same group stay together),
// adv (fine-tuning control, lives in the collapsed "Advanced" section), choice (scene choice, like theme
// and shape: not counted among the "changed values").
// The texts are checked against the code in analysis.js, sim.js, gpusim.js and render.js.

import { MAXP } from './params.js';
import { THEMES } from './render.js';
import { noteOf } from './analysis.js';

export const hz = (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 2) + ' kHz' : Math.round(v) + ' Hz');
export const num = (v, d) => v.toFixed(d);

export const STAGES = {
  source: 'where the sound comes from and what music it is',
  audio: 'when and how much the sand moves',
  analysis: 'which pattern appears',
  sand: 'what vibrates and how it moves',
  look: 'only how it looks',
  lights: 'the stage lights around the pattern',
};

export function buildGroups({ P, field, calibrate, volumeOK }) {
  const spectrumOnly = () => P.mapping === 'spectrum';
  const ONLY_SPECTRUM = 'No effect with "Dominant note": it only applies to Spectrum.';
  const dark = () => !THEMES[P.theme]?.light;
  const notLiquid = () => P.medium !== 'liquid';
  const notVolume = () => P.medium !== 'volume';
  const grainsOnly = () => P.medium === 'grains';
  const NO_GRAINS = 'No effect with Liquid: there are no grains.';
  const OFF_LIGHT = 'No effect with the Ink theme: stage lights are meant for dark themes.';
  return [
    {
      id: 'audio', title: 'Audio', live: true,
      intro: 'How strong the signal is and when the sand moves. The pattern is not chosen here: this decides whether, and how much, the sound shakes the plate.',
      items: [
        {
          key: 'gain', type: 'range', label: 'Sensitivity', min: -12, max: 36, step: 1, fmt: (v) => (v > 0 ? '+' : '') + v + ' dB',
          affects: 'the measured level, before the gate',
          ends: ['loud or close microphone', 'quiet or distant microphone'],
          desc: 'Amplifies the measured level. Raise it if the meter stays below the gate even when something is playing. It does not change the pattern; with Auto level off it also increases the agitation.',
        },
        {
          key: 'gate', type: 'range', label: 'Noise gate', min: -90, max: -20, step: 1, fmt: (v) => v + ' dBFS',
          affects: 'the level below which everything stops',
          ends: ['reacts to noise too', 'needs a loud sound'],
          desc: 'Below this level everything stops: sand, pattern changes and beats. Set it just above the room noise. On the level meter at the top left it is the small vertical line.',
        },
        {
          type: 'button', label: 'Calibrate on silence (2 s)', action: () => calibrate(),
          affects: 'the noise gate',
          desc: 'Stay silent for 2 seconds: it measures the background noise and sets the gate 4 dB above it. Do it at the start, in the room where you will play.',
        },
        {
          key: 'autoLevel', type: 'toggle', label: 'Auto level',
          affects: 'how volume becomes energy',
          desc: 'On: energy is measured against the peaks of the last few seconds, so a quiet track shakes the sand as much as a loud one. Off: the absolute volume above the gate counts, and at low volume the sand barely moves.',
        },
      ],
    },
    {
      id: 'analysis', title: 'Analysis', live: true,
      intro: 'How the sound chooses the pattern. Each pattern is a vibration mode of the plate: the frequencies of the sound are spread across the patterns, from the simplest to the densest.',
      items: [
        {
          key: 'mapping', group: 'How the pattern is chosen', type: 'seg', label: 'Method', options: [['spectrum', 'Spectrum'], ['pitch', 'Dominant note']],
          affects: 'what in the sound chooses the pattern',
          desc: 'Spectrum: follows the strongest frequencies and can overlay several patterns; made for music. Dominant note: follows only the fundamental, one pattern per note; made for a voice or a solo instrument.',
        },
        {
          key: 'adapt', group: 'How the pattern is chosen', type: 'range', label: 'Reactivity to change', min: 0, max: 1.5, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'which pattern wins',
          ends: ['the strongest band wins', 'the newest note wins'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Higher: what just changed beats what has been playing for a while, and the pattern changes more often. At 0 the strongest band always wins, often the bass, and the pattern stays the same for whole bars.',
        },
        {
          key: 'sync', group: 'When it changes', type: 'seg', label: 'Pattern change', options: [[0, 'Free'], [1, '1 hit'], [2, '2 hits'], [4, '4 hits']],
          affects: 'when the pattern may change',
          desc: 'Free: the pattern follows the spectrum moment by moment; responsive, but with music it jumps between neighboring patterns and the sand struggles to draw them. In time: it changes only on kick hits, choosing what played most since the last change. Without a kick, other attacks count; with no attacks at all (pads, pauses) it changes every half second per hit.',
        },
        {
          key: 'morph', group: 'When it changes', type: 'range', label: 'Transition time', min: 0.05, max: 1.5, step: 0.05, fmt: (v) => num(v, 2) + ' s',
          affects: 'how long the switch between two patterns takes',
          ends: ['hard cut', 'slow crossfade'],
          desc: 'How fast one pattern turns into the next. Short: the change is sharp and on time. Long: smooth transitions, but late on the music.',
        },
        {
          key: 'fLow', group: 'Patterns and frequencies', type: 'range', label: 'Lowest frequency', min: 30, max: 800, log: true, fmt: hz,
          affects: 'the frequency of the simplest pattern',
          ends: ['includes deep bass', 'starts from the mids'],
          desc: 'Frequency of the simplest pattern. Lower sounds do not choose the pattern, but they still shake the sand.',
        },
        {
          key: 'fHigh', group: 'Patterns and frequencies', type: 'range', label: 'Highest frequency', min: 300, max: 8000, log: true, fmt: hz,
          affects: 'the frequency of the densest pattern',
          ends: ['bass and mids only', 'up to the treble'],
          info: () => {
            const a = noteOf(P.fLow), b = noteOf(P.fHigh);
            return `Range ${a.en} → ${b.en}, ${num(Math.log2(P.fHigh / P.fLow), 1)} octaves`;
          },
          desc: 'Frequency of the most complex pattern. Narrow the range around the music you play to get more different patterns within the same track. Lowest and highest always stay at least an octave apart.',
        },
        {
          key: 'complexity', group: 'Patterns and frequencies', type: 'range', label: 'Available modes', min: 12, max: 140, step: 1, fmt: (v) => v,
          affects: 'how many different patterns there are',
          ends: ['few simple patterns', 'many patterns, dense ones too'],
          info: () => {
            const n = field.modeCount(), K = Math.min(P.complexity, n);
            const st = (12 * Math.log2(P.fHigh / P.fLow)) / Math.max(1, K - 1);
            return `${K} patterns, one every ${num(st, 1)} semitones` + (P.complexity > n ? ' · this shape has no more' : '');
          },
          desc: 'How many patterns share the range. Higher: denser patterns appear and the pattern changes on almost every note. Lower: simple patterns that rarely change.',
        },
        {
          key: 'maxModes', adv: true, type: 'range', label: 'Overlapping modes', min: 1, max: 3, step: 1, fmt: (v) => v,
          affects: 'how many patterns add up',
          ends: ['one clean pattern', 'hybrid patterns'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'How many patterns are summed when several notes play together (chords). 1: a clean, readable pattern. 2–3: richer but messier hybrid patterns.',
        },
        {
          key: 'sharp', adv: true, type: 'range', label: 'Selection sharpness', min: 1, max: 8, step: 0.5, fmt: (v) => num(v, 1),
          affects: 'the weight of the main pattern',
          ends: ['patterns blend', 'the main one dominates'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'How much the main pattern dominates the overlapping ones. Higher: almost only the main one counts. Lower: the others show clearly too.',
        },
        {
          key: 'tilt', adv: true, type: 'range', label: 'Treble emphasis', min: 0, max: 6, step: 0.5, fmt: (v) => num(v, 1) + ' dB/oct',
          affects: 'how much high frequencies count',
          ends: ['the bass wins', 'the treble wins'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Gives more weight to high frequencies, which in music are weaker than the bass. Raise it if the pattern always stays simple. Lower it if it jumps to dense patterns on every cymbal.',
        },
      ],
    },
    {
      id: 'sand', title: 'Matter', live: true,
      intro: 'What vibrates and how it moves on the chosen pattern. Agitation and pull grow with the energy of the sound: at 0% energy everything stays still.',
      items: [
        {
          key: 'medium', group: 'What vibrates', choice: true, type: 'seg', label: 'Matter', options: [['grains', 'Grains'], ['liquid', 'Liquid'], ['volume', '3D volume']],
          affects: 'what vibrates and what you see',
          info: () => (P.medium === 'volume' && !volumeOK() ? '3D volume is not available here: it needs the GPU simulation (WebGL2 with float textures). Grains are shown instead.' : ''),
          desc: 'Grains: sand or powder on the plate, as in Chladni\'s experiment. Liquid: a thin layer of liquid in the plate, with rings of light reflected by the waves, as in cymatics photos. 3D volume: particles suspended in a cube of fluid, gathering on the still surfaces of the wave. Key M.',
        },
        {
          key: 'shape', group: 'What vibrates', choice: true, type: 'seg', label: 'Plate shape', options: [['square', 'Square'], ['circle', 'Circle'], ['triangle', 'Triangle']],
          affects: 'the family of patterns',
          enabled: notVolume, off: 'No effect with 3D volume: the volume is always a cube.',
          desc: 'Changes the patterns, not just the outline: the square gives grids and diagonals, the circle rings and spokes, the triangle three-fold patterns with hexagons and stars. Key C.',
        },
        {
          key: 'viscosity', group: 'Medium and grains', type: 'range', label: 'Medium viscosity', min: 0, max: 1, step: 0.05,
          fmt: (v) => (v < 0.15 ? 'air' : v < 0.45 ? 'water' : v < 0.8 ? 'oil' : 'honey'),
          affects: 'how the matter reaches the pattern',
          ends: ['sand bounces, sharp lines', 'slides slowly, soft lines'],
          desc: 'In air the sand bounces and falls back onto the still lines. In water it does not bounce: the pressure of the wave and small vortices push it. In honey everything slows down. Here the pattern stays the same. With Liquid it damps the fine ripples.',
        },
        {
          key: 'weight', group: 'Medium and grains', type: 'range', label: 'Grain weight', min: -1, max: 1, step: 0.05,
          fmt: (v) => (v > 0.6 ? 'sand' : v > 0.15 ? 'fine sand' : v > -0.15 ? 'neutral' : v > -0.6 ? 'powder' : 'light powder'),
          affects: 'where the grains gather',
          ends: ['go where the plate vibrates', 'go to the still lines'],
          enabled: notLiquid, off: NO_GRAINS,
          desc: 'Heavy sand settles where the plate is still. Light powder goes where it vibrates most, carried by the air (Faraday, 1831). Under a liquid even heavy particles go where it vibrates: the inverse pattern.',
        },
        {
          key: 'slice', group: 'Medium and grains', type: 'range', label: 'Slice plane', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'how much the cross-section of the volume stands out',
          ends: ['the whole volume shows', 'only the cross-section stands out'],
          enabled: () => P.medium === 'volume', off: 'Only with 3D volume.',
          desc: 'A horizontal plane slowly crosses the cube: nearby particles light up, the others dim. The cross-section of the still surfaces is made of lines, like the pattern on a plate.',
        },
        {
          key: 'count', group: 'Medium and grains', type: 'range', label: 'Grains', min: 10000, max: MAXP, step: 5000, fmt: (v) => Math.round(v / 1000) + 'k',
          affects: 'how much matter there is',
          ends: ['sparse lines, light', 'full lines, heavier'],
          enabled: notLiquid, off: NO_GRAINS,
          desc: 'More grains: fuller lines, but more work for the GPU. If it stutters, lower it. The 3D volume uses twice as many (at least 120k).',
        },
        {
          key: 'agitation', group: 'Motion', type: 'range', label: 'Agitation', min: 0.2, max: 3, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'how much the matter moves',
          ends: ['calm, the pattern holds', 'lively, it falls apart fast'],
          desc: 'How much the grains bounce where the plate vibrates. Higher: the pattern forms and falls apart quickly. Lower: slow motion, the pattern holds. With Liquid it is the height of the waves.',
        },
        {
          key: 'pull', group: 'Motion', type: 'range', label: 'Pull toward nodes', min: 0, max: 3, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'how sharp the lines are',
          ends: ['wide, blurry lines', 'thin, sharp lines'],
          enabled: notLiquid, off: NO_GRAINS,
          desc: 'How much the grains slide toward the still lines (or toward the antinodes, if they are light). Higher: thin lines that form at once. At 0 only the random bounces remain and the lines are blurry.',
        },
        {
          key: 'beat', group: 'Motion', type: 'range', label: 'Beat shake', min: 0, max: 2, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'the jolt given to the matter on beats',
          ends: ['no shake', 'the pattern jumps in time'],
          desc: 'An extra jolt on every kick (full) and on other attacks (half): the pattern jumps in time, mostly where the plate vibrates. It does not depend on energy. With Liquid the waves rise on the hits.',
        },
      ],
    },
    {
      id: 'look', title: 'Look',
      intro: 'Only how it looks. Nothing in this tab changes the analysis or the motion of the sand.',
      items: [
        {
          key: 'theme', group: 'Color and light', choice: true, type: 'seg', wrap: true, swatch: true, label: 'Theme', options: Object.entries(THEMES).map(([k, t]) => [k, t.name]),
          affects: 'colors and material',
          desc: 'Sand and Ink: matte grains with relief and shadows. Neon, Gold and Spectrum: glowing grains, made for darkness and projectors. Spectrum colors the sand with the note being played. Keys 1–5.',
        },
        {
          key: 'bloom', group: 'Color and light', type: 'range', label: 'Glow', min: 0, max: 2, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'the halo around the sand',
          ends: ['no halo', 'strong halo'],
          enabled: () => P.theme !== 'ink', off: 'No effect with the Ink theme.',
          desc: 'A luminous halo around the sand. Very visible with Neon, Gold and Spectrum, subtle with Sand.',
        },
        {
          key: 'waves', group: 'Color and light', type: 'range', label: 'Plate waves', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%',
          enabled: grainsOnly, off: 'Only with Grains: with Liquid the waves are the surface itself, and the 3D volume has no plate.',
          affects: 'the color of the vibrating areas',
          ends: ['bare plate', 'waves clearly visible'],
          desc: 'Colors the areas of the plate that vibrate and draws their contour lines, stronger when the sound is loud. The dark stripes between them are the still lines where the sand settles.',
        },
        {
          key: 'grain', group: 'Grains', type: 'range', label: 'Grain size', min: 0.8, max: 3.5, step: 0.1, fmt: (v) => num(v, 1) + ' px',
          enabled: notLiquid, off: NO_GRAINS,
          affects: 'how big each grain looks',
          ends: ['fine, lots of detail', 'coarse, full lines'],
          desc: 'How big each grain looks. It does not change the physics: bigger fills the lines more and removes detail.',
        },
        {
          key: 'trails', group: 'Grains', type: 'range', label: 'Trails', min: 0, max: 0.95, step: 0.01, fmt: (v) => Math.round(v * 100) + '%',
          enabled: notLiquid, off: NO_GRAINS,
          affects: 'the trace left by the grains',
          ends: ['current position only', 'long trails'],
          desc: 'The grains leave a fading trace, so you see the path they take. At 0 you only see where they are now.',
        },
        {
          key: 'pulse', group: 'Framing', type: 'range', label: 'Beat pulse', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'the zoom of the plate on hits',
          ends: ['still plate', 'the plate pulses in time'],
          desc: 'On every hit the plate grows for a moment: fully on the kick, lighter on other attacks. It does not move the sand: it is only a framing effect.',
        },
        {
          key: 'hud', group: 'Framing', type: 'toggle', label: 'Spectrum and info',
          affects: 'the on-screen data',
          desc: 'Spectrum at the bottom and data at the top left: frequency, note, mode and energy. The colored marks on the spectrum are the active patterns. Key I.',
        },
      ],
    },
    {
      id: 'lights', title: 'Lights', live: true,
      intro: 'Stage lights for projecting the pattern in the dark, behind whoever is playing. They follow the tempo estimated from the kick. Image effects only: they change neither the pattern nor the motion.',
      items: [
        {
          key: 'lights', group: 'Light effects', type: 'range', label: 'Moving lights', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'three colored spots moving over the plate',
          ends: ['single-color pattern', 'intense colored spots'], enabled: dark, off: OFF_LIGHT,
          desc: 'Three colored spots take a step on every beat, like moving heads, and color the pattern where they pass. The colors follow the theme: on Neon they shift slowly through the night, on Spectrum they follow the note.',
        },
        {
          key: 'rays', group: 'Light effects', type: 'range', label: 'Light rays', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'the beams coming out of the pattern',
          ends: ['no rays', 'long, intense beams'], enabled: dark, off: OFF_LIGHT,
          desc: 'Beams of light leaving the pattern outward, like light through smoke. They stretch and brighten on kick hits.',
        },
        {
          key: 'rim', group: 'Light effects', type: 'range', label: 'Glowing rim', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'a strip of light along the plate outline',
          ends: ['rim off', 'rim on'], enabled: dark, off: OFF_LIGHT,
          desc: 'The plate outline becomes an LED strip: four brighter segments run along the edge, half a step per beat, and light up on the hits.',
        },
        {
          key: 'flash', group: 'Light effects', type: 'range', label: 'Flash on hits', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'the brightness on kick hits',
          ends: ['no flash', 'strong flash'], enabled: dark, off: OFF_LIGHT,
          desc: 'On every hit the image brightens for a moment and drops back in about a tenth of a second. It is soft: it never reaches white and it is not a strobe.',
        },
        {
          key: 'plate', group: 'Projection', type: 'range', label: 'Plate and background', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'how visible the plate and the background are',
          ends: ['just the pattern, in the dark', 'metal plate'], enabled: dark, off: OFF_LIGHT,
          desc: 'At 0 the plate and the background turn black and only the pattern floats in the dark. With a projector the wall stays dark and no gray rectangle appears behind the pattern.',
        },
        {
          key: 'autoBars', group: 'Projection', type: 'seg', label: 'Autopilot: bars per scene', options: [[8, '8'], [16, '16'], [32, '32'], [64, '64']],
          affects: 'how often the autopilot changes scene',
          desc: 'Only in live mode, with the autopilot on (Auto button in the bar, or key A): when the bars are up, on a kick hit, it changes matter, shape or theme. It saves nothing and a manual choice turns it off. It never uses Ink, which is blinding in the dark.',
        },
      ],
    },
  ];
}
