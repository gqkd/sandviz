// Stage lights: tempo estimate from the beats, three colored lights moving in time over the plate,
// lights running along the rim, and colors that change slowly over the course of the evening.
// Computed on the CPU (a few dozen numbers per frame) and passed to the renderer as uniforms.

// three colors per theme, in HSV; the Spectrum theme uses the note color
const PALETTES = {
  sand: [[0.09, 0.3, 1.0], [0.065, 0.85, 1.0], [0.6, 0.6, 1.0]], // warm white, amber, cool blue
  neon: [[0.52, 0.85, 1.0], [0.88, 0.8, 1.0], [0.72, 0.75, 1.0]], // cyan, magenta, violet
  gold: [[0.1, 0.8, 1.0], [0.05, 0.9, 1.0], [0.13, 0.35, 1.0]], // amber, orange, warm white
  ink: [[0.6, 0.5, 0.8], [0.0, 0.6, 0.8], [0.12, 0.6, 0.8]],
};
// how much the colors rotate over time: a lot on Neon, a little on the warm themes
const DRIFT = { sand: 0.04, neon: 1, gold: 0.03, ink: 0, spectrum: 0 };

function hsv(h, s, v, out, o) {
  h = ((h % 1) + 1) % 1;
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  out[o] = f(5); out[o + 1] = f(3); out[o + 2] = f(1);
}

export class LightRig {
  constructor() {
    this.pos = new Float32Array(6);   // positions of the three lights, in plate units
    this.col = new Float32Array(9);   // RGB colors
    this.iv = [];                     // latest intervals between beats
    this.period = 0.5;                // beat duration (s), median of the latest intervals
    this.lastBeat = -10;
    this.target = 0;                  // steps to take (one per beat)
    this.phase = 0;                   // steps taken, with smooth acceleration
    this.rimPhase = 0;
    this.drift = 0;                   // slow color rotation (turns)
    this.wave = 0;                    // continuous phase in beats (for the liquid oscillation)
  }

  get bpm() {
    return Math.round(60 / this.period);
  }

  update(dt, F, time, theme, hue) {
    if (F.beat) {
      const d = time - this.lastBeat;
      if (d > 0.27 && d < 1.5) {
        this.iv.push(d);
        if (this.iv.length > 12) this.iv.shift();
        const s = [...this.iv].sort((a, b) => a - b);
        this.period = s[s.length >> 1];
      }
      this.lastBeat = time;
      this.target += 1;
    }
    // with no beat for 2 s (pause, ambient, demo) the lights move on their own, slowly
    if (time - this.lastBeat > 2) this.target += dt / 1.3;
    // each beat is a step: the lights snap toward the new position and slow down, like moving heads
    const k = 1 - Math.exp(-dt / 0.13);
    this.phase += (this.target - this.phase) * k;
    this.rimPhase = this.phase;
    // continuous phase, pulled halfway back toward the beat on every hit: the liquid peaks on the hits
    this.wave += dt / this.period;
    if (F.beat) this.wave += (Math.round(this.wave) - this.wave) * 0.5;
    this.drift += dt / 420; // one full color cycle every 7 minutes

    const ph = this.phase * 0.5;
    for (let i = 0; i < 3; i++) {
      const o = i * 2.0944;
      this.pos[i * 2] = 0.72 * Math.sin(ph * (1 + 0.29 * i) + o);
      this.pos[i * 2 + 1] = 0.72 * Math.sin(ph * (0.71 + 0.19 * i) + o * 1.7 + 1.1);
    }

    const pal = PALETTES[theme];
    if (!pal) {
      // Spectrum: the note color and two nearby colors (a 120° triad would be red-green-blue)
      hsv(hue, 0.85, 1, this.col, 0);
      hsv(hue + 0.09, 0.55, 1, this.col, 3);
      hsv(hue - 0.11, 0.75, 1, this.col, 6);
    } else {
      const dr = DRIFT[theme] ?? 0;
      const shift = dr >= 1 ? this.drift : dr * Math.sin(this.drift * 6.2832);
      for (let i = 0; i < 3; i++) hsv(pal[i][0] + shift, pal[i][1], pal[i][2], this.col, i * 3);
    }
  }
}
