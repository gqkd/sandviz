// Defaults and music profiles. No DOM: imported both by the app and by the offline test bench.

export const MAXP = 262144;

export const DEFAULTS = {
  medium: 'grains', shape: 'square', count: 80000, grain: 1.6, viscosity: 0, weight: 1, slice: 0.6,
  mapping: 'spectrum', fLow: 80, fHigh: 2000, complexity: 64, maxModes: 2, sharp: 3, morph: 0.3, tilt: 3, adapt: 0.5,
  sync: 0,
  gain: 0, gate: -62, autoLevel: true, agitation: 1, pull: 1, beat: 0.6,
  theme: 'sand', trails: 0, bloom: 0.7, waves: 0.25, pulse: 0, hud: true,
  rays: 0.45, lights: 0.55, flash: 0.3, rim: 0.5, plate: 1,
  auto: false, autoBars: 16,
  toneFreq: 440, monitor: 0.4,
  profile: 'custom', tweaked: false,
};

// The keys a profile may change. Room calibration (sensitivity, gate, auto level), theme, shape and
// performance stay out: switching genre in the middle of the night must not push the sand below the gate
// or change the look.
export const PROFILE_KEYS = [
  'mapping', 'fLow', 'fHigh', 'complexity', 'maxModes', 'sharp', 'morph', 'tilt', 'adapt', 'sync',
  'agitation', 'pull', 'beat', 'trails', 'pulse',
];

// Genre profiles, tuned on the offline test bench with synthetic tracks (known kicks and chord changes).
// Criteria: 0.5–2 pattern changes per bar, changes on the beat, response to chord changes, readable pattern.
// "custom" (Personal) has no fixed values: it holds the settings adjusted by hand.
// mode: the pattern (mode of the square plate) drawn in the thumbnail.
export const PROFILES = {
  custom: {
    name: 'Personal', sub: 'your own settings', tag: 'by hand', mode: 12,
    desc: 'Your own settings: whatever you change by hand while Personal is active stays here. If you adjust a control while a genre profile is active, that profile stays selected and becomes "tweaked": Personal does not change.',
  },
  techno: {
    name: 'Techno', sub: 'four-on-the-floor, 125–140 BPM', tag: '125–140 BPM', mode: 27,
    desc: 'Repeating loops and a 4/4 kick: one pattern at a time, very sharp, changing on the kick. Strong shake on every beat.',
    v: { sync: 1, morph: 0.12, adapt: 1.05, maxModes: 1, sharp: 4, tilt: 4, agitation: 1.2, pull: 1.4, beat: 1.6, trails: 0.3, pulse: 0.5 },
  },
  house: {
    name: 'House', sub: 'groove and chords, 118–128 BPM', tag: '118–128 BPM', mode: 20,
    desc: 'Chords and vocals over the kick: two overlapping patterns that change every two hits, following the chords.',
    v: { sync: 2, morph: 0.15, adapt: 0.9, maxModes: 2, sharp: 3, tilt: 3, agitation: 1.1, pull: 1.2, beat: 1.0, trails: 0.25, pulse: 0.4 },
  },
  dnb: {
    name: 'Drum & bass', sub: 'breakbeat, 160–180 BPM', tag: '160–180 BPM', mode: 41,
    desc: 'Fast broken beats and heavy bass: changes on every kick, more weight on the treble so it does not stick to the bass, very strong shake.',
    v: { sync: 1, morph: 0.1, adapt: 1.1, maxModes: 2, sharp: 3, tilt: 4.5, agitation: 1.4, pull: 1.4, beat: 1.8, trails: 0.2, pulse: 0.6 },
  },
  hiphop: {
    name: 'Hip hop', sub: 'boom bap and R&B, 80–100 BPM', tag: '80–100 BPM', mode: 16,
    desc: 'Slow groove with vocals up front: changes every two hits, soft transitions, a marked shake on kick and snare.',
    v: { sync: 2, morph: 0.2, adapt: 1.0, maxModes: 2, sharp: 3, tilt: 3, agitation: 1.1, pull: 1.2, beat: 1.2, trails: 0.2, pulse: 0.5 },
  },
  pop: {
    name: 'Pop / Rock', sub: 'band and vocals', tag: 'band and vocals', mode: 33,
    desc: 'Frequent chord changes and a sung melody: two overlapping patterns, changes every two hits, moderate shake.',
    v: { sync: 2, morph: 0.2, adapt: 0.8, maxModes: 2, sharp: 3, tilt: 3.5, agitation: 1.1, pull: 1.1, beat: 0.9, trails: 0.1, pulse: 0.3 },
  },
  ambient: {
    name: 'Ambient', sub: 'slow pads, no kick', tag: 'no kick', mode: 9,
    desc: 'Long sounds with no rhythm: up to three patterns blending slowly, calm sand, long trails. Changes every few seconds.',
    v: { fLow: 60, fHigh: 1500, complexity: 48, sync: 2, morph: 1.0, adapt: 0.6, maxModes: 3, sharp: 2, tilt: 2, agitation: 0.6, pull: 0.8, beat: 0.2, trails: 0.6, pulse: 0 },
  },
};

export function profileValues(id) {
  const p = PROFILES[id];
  if (!p || !p.v) return null;
  const out = {};
  for (const k of PROFILE_KEYS) out[k] = k in p.v ? p.v[k] : DEFAULTS[k];
  return out;
}
