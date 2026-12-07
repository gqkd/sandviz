// Luci di scena: stima del tempo dai beat, tre luci colorate che si spostano a tempo sul piatto,
// luci che corrono lungo il bordo e colori che cambiano lentamente nel corso della serata.
// Calcolate sulla CPU (poche decine di numeri per fotogramma) e passate al renderer come uniform.

// tre colori per tema, in HSV; il tema Spettro usa il colore della nota
const PALETTES = {
  sand: [[0.09, 0.3, 1.0], [0.065, 0.85, 1.0], [0.6, 0.6, 1.0]], // bianco caldo, ambra, blu freddo
  neon: [[0.52, 0.85, 1.0], [0.88, 0.8, 1.0], [0.72, 0.75, 1.0]], // ciano, magenta, viola
  gold: [[0.1, 0.8, 1.0], [0.05, 0.9, 1.0], [0.13, 0.35, 1.0]], // ambra, arancio, bianco caldo
  ink: [[0.6, 0.5, 0.8], [0.0, 0.6, 0.8], [0.12, 0.6, 0.8]],
};
// quanto ruotano i colori nel tempo: molto su Neon, poco sui temi caldi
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
    this.pos = new Float32Array(6);   // posizioni delle tre luci, in unità di piatto
    this.col = new Float32Array(9);   // colori RGB
    this.iv = [];                     // ultimi intervalli tra beat
    this.period = 0.5;                // durata di un beat (s), mediana degli ultimi intervalli
    this.lastBeat = -10;
    this.target = 0;                  // passi da fare (uno per beat)
    this.phase = 0;                   // passi fatti, con un'accelerazione morbida
    this.rimPhase = 0;
    this.drift = 0;                   // rotazione lenta dei colori (giri)
    this.wave = 0;                    // fase continua in beat (per l'oscillazione del liquido)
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
    // senza beat da 2 s (pausa, ambient, demo) le luci si muovono da sole, lente
    if (time - this.lastBeat > 2) this.target += dt / 1.3;
    // ogni beat è un passo: le luci scattano verso la nuova posizione e rallentano, come teste mobili
    const k = 1 - Math.exp(-dt / 0.13);
    this.phase += (this.target - this.phase) * k;
    this.rimPhase = this.phase;
    // fase continua, riallineata a metà verso il beat a ogni colpo: il liquido è al massimo sui colpi
    this.wave += dt / this.period;
    if (F.beat) this.wave += (Math.round(this.wave) - this.wave) * 0.5;
    this.drift += dt / 420; // un giro completo di colori ogni 7 minuti

    const ph = this.phase * 0.5;
    for (let i = 0; i < 3; i++) {
      const o = i * 2.0944;
      this.pos[i * 2] = 0.72 * Math.sin(ph * (1 + 0.29 * i) + o);
      this.pos[i * 2 + 1] = 0.72 * Math.sin(ph * (0.71 + 0.19 * i) + o * 1.7 + 1.1);
    }

    const pal = PALETTES[theme];
    if (!pal) {
      // Spettro: il colore della nota e due colori vicini (una triade a 120° sarebbe rosso-verde-blu)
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
