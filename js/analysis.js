// Dall'audio ai parametri del piatto: livello, beat, frequenza dominante e pesi dei modi.
//
// Ogni modo k (ordinato per complessità) ha una frequenza propria f_k distribuita in
// scala logaritmica su [fLow, fHigh]: un semitono più su ≈ un modo più complesso.
// Modalità "spectrum": banco di filtri logaritmico, vincono i modi con più energia.
// Modalità "pitch": nota dominante (Harmonic Product Spectrum) → un solo modo.

const NOTES_EN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NOTES_IT = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];

export function noteOf(freq) {
  if (!(freq > 0)) return null;
  const midi = 69 + 12 * Math.log2(freq / 440);
  const r = Math.round(midi);
  const cents = Math.round((midi - r) * 100);
  const pc = ((r % 12) + 12) % 12;
  const oct = Math.floor(r / 12) - 1;
  return { midi, en: NOTES_EN[pc] + oct, it: NOTES_IT[pc] + oct, cents, chroma: pc };
}

export class Analyzer {
  constructor(audio) {
    this.audio = audio;
    this.db = null;
    this.prevDb = null;
    this.lin = null;
    this.td = null;
    this.E = new Float32Array(512);
    this.target = new Float32Array(512);
    this.w = new Float32Array(512);
    this.peak = -60;
    this.energy = 0;
    this.kick = 0;
    this.fluxMean = 0;
    this.fluxVar = 1;
    this.riseMean = 0;
    this.lowAvg = -120;
    this.riseVar = 4;
    this.lastOnset = -10;
    this.lastKick = -10;
    this.lastFlux = -10;
    this.beats = 0;
    // cambio di figura a tempo: voti accumulati tra un beat e l'altro
    this.acc = new Float32Array(512);
    this.beatsSince = 0;
    this.lastCommit = 0;
    this.time = 0;
    this.dom = -1;
    this.hue = 0.55;
    this.feat = {
      live: false, energy: 0, kick: 0, levelDb: -120, gated: false, gate: -62,
      freq: 0, note: null, dom: -1, weights: this.w, K: 0, hue: 0.55,
    };
    // modo iniziale, per avere subito una figura
    this.w[10] = 1;
    this.target[10] = 1;
  }

  bandFreq(k, P, K) {
    if (K <= 1) return P.fLow;
    return P.fLow * Math.pow(P.fHigh / P.fLow, k / (K - 1));
  }

  modeOfFreq(f, P, K) {
    const t = Math.log(f / P.fLow) / Math.log(P.fHigh / P.fLow);
    return Math.max(0, Math.min(K - 1, Math.round(t * (K - 1))));
  }

  _ensureBuffers() {
    const an = this.audio.analyser;
    if (!this.db || this.db.length !== an.frequencyBinCount) {
      this.db = new Float32Array(an.frequencyBinCount);
      this.prevDb = new Float32Array(an.frequencyBinCount).fill(-110);
      this.lin = new Float32Array(an.frequencyBinCount);
      this.td = new Float32Array(an.fftSize);
    }
  }

  // modalità dimostrativa senza audio: cicla tra alcune figure
  idle(dt, P, K) {
    this.time += dt;
    const seq = [7, 15, 24, 11, 33, 19, 28, 40];
    const k = Math.min(K - 1, seq[Math.floor(this.time / 6) % seq.length]);
    this.target.fill(0);
    this.target[k] = 1;
    this._smooth(dt, P, K);
    this.dom = k;
    const f = this.feat;
    f.live = false; f.energy = 0.55; f.kick = 0; f.gated = true; f.dom = k; f.K = K; f.beat = false;
    f.freq = this.bandFreq(k, P, K); f.note = noteOf(f.freq); f.levelDb = -120;
    this._hue(dt);
    return f;
  }

  _smooth(dt, P, K) {
    const a = 1 - Math.exp(-dt / Math.max(0.02, P.morph));
    for (let k = 0; k < K; k++) this.w[k] += (this.target[k] - this.w[k]) * a;
    for (let k = K; k < this.w.length; k++) this.w[k] = 0;
  }

  _hue(dt) {
    const n = this.feat.note;
    if (!n) return;
    const tgt = n.chroma / 12;
    let d = tgt - this.hue;
    d -= Math.round(d);
    this.hue = (this.hue + d * (1 - Math.exp(-dt / 0.25)) + 1) % 1;
    this.feat.hue = this.hue;
  }

  update(dt, P, K) {
    const audio = this.audio;
    if (!audio.active || !audio.analyser) return this.idle(dt, P, K);
    this.time += dt;
    this._ensureBuffers();
    const an = audio.analyser;
    an.getFloatFrequencyData(this.db);
    an.getFloatTimeDomainData(this.td);
    const sr = audio.ctx.sampleRate;
    const binHz = sr / an.fftSize;
    const db = this.db, lin = this.lin, n = db.length;
    const f = this.feat;
    f.live = true;
    f.K = K;

    // ---- livello (RMS) con auto-livello sul picco recente e soglia di rumore
    let s = 0;
    for (let i = 0; i < this.td.length; i++) s += this.td[i] * this.td[i];
    const rms = Math.sqrt(s / this.td.length);
    const levelDb = 20 * Math.log10(rms + 1e-9) + P.gain;
    this.peak = Math.max(levelDb, this.peak - 4 * dt);
    const gate = P.gate;
    const gated = levelDb > gate;
    // auto-livello: l'energia è relativa al picco recente (finestra di 20 dB), non alla soglia.
    // La soglia fa solo da interruttore, con 6 dB di dissolvenza: così un microfono piano
    // muove la sabbia quanto uno forte, e le dinamiche della musica restano visibili.
    let e = 0;
    if (gated) {
      const fade = Math.min(1, (levelDb - gate) / 6);
      e = P.autoLevel
        ? Math.max(0, 1 - (this.peak - levelDb) / 20) * fade
        : Math.min(1, (levelDb - gate) / 35);
    }
    f.gate = gate;
    const ae = e > this.energy ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 0.3);
    this.energy += (e - this.energy) * ae;
    f.levelDb = levelDb;
    f.gated = gated;

    // ---- spettro lineare (fino a ~12 kHz)
    const bMax = Math.min(n - 2, Math.ceil(12000 / binHz));
    for (let b = 0; b <= bMax + 1; b++) lin[b] = Math.pow(10, Math.max(db[b], -140) * 0.1);

    // ---- beat
    // 1) cassa: inviluppo sotto 150 Hz a blocchi di 256 campioni (~6 ms) negli ultimi ~90 ms.
    //    Un colpo è una salita rapida rispetto ai ~45 ms precedenti, sopra una soglia adattiva.
    //    Si esaminano tutti i blocchi arrivati dall'ultimo fotogramma: funziona anche a pochi fps.
    let kickHit = 0;
    const low = audio.analyserLow;
    if (low) {
      if (!this.tdLow || this.tdLow.length !== low.fftSize) this.tdLow = new Float32Array(low.fftSize);
      const td = this.tdLow;
      low.getFloatTimeDomainData(td);
      const B = 256, nb = td.length / B;
      const eDb = this.blk && this.blk.length === nb ? this.blk : (this.blk = new Float32Array(nb));
      for (let b = 0; b < nb; b++) {
        let sl = 0;
        for (let i = b * B, e = i + B; i < e; i++) sl += td[i] * td[i];
        eDb[b] = 10 * Math.log10(sl / B + 1e-12) + P.gain;
      }
      // blocchi nuovi: dal tempo dell'audio se c'è (non dal dt del fotogramma, che è limitato)
      const now = audio.ctx.currentTime;
      const el = now > 0 && this.lowT > 0 ? now - this.lowT : dt;
      this.lowT = now;
      const bdt = B / sr;
      const fresh = Math.max(1, Math.min(nb - 4, Math.round(el / bdt)));
      const la = 1 - Math.exp(-bdt / 1.5);
      for (let b = nb - fresh; b < nb; b++) {
        let ref = Infinity;
        for (let j = b - 8 < 0 ? 0 : b - 8; j < b; j++) if (eDb[j] < ref) ref = eDb[j];
        // il riferimento non scende sotto la media recente del basso meno 8 dB: i vuoti di un basso
        // che batte (reese, due onde stonate) non devono sembrare l'attacco di una cassa
        if (ref < this.lowAvg - 8) ref = this.lowAvg - 8;
        this.lowAvg += (eDb[b] - this.lowAvg) * (1 - Math.exp(-bdt / 0.4));
        const rise = eDb[b] - ref;
        const r = rise > 0 ? rise : 0;
        const dv = r - this.riseMean;
        this.riseMean += dv * la;
        this.riseVar += (dv * dv - this.riseVar) * la;
        const thrL = Math.max(5, this.riseMean + 1.8 * Math.sqrt(this.riseVar));
        const tb = this.time - (nb - 1 - b) * bdt;
        if (gated && rise > thrL && eDb[b] > levelDb - 15 && tb - this.lastKick > 0.2) {
          kickHit = Math.min(1, 0.6 + (rise - thrL) / 12);
          this.lastKick = tb;
        }
      }
    }
    // 2) spectral flux su tutto lo spettro: rullanti, clap, attacchi di accordi
    let flux = 0;
    const bFlux = Math.min(bMax, Math.ceil(5000 / binHz));
    for (let b = 3; b <= bFlux; b++) {
      const v = Math.max(db[b], -100), pv = this.prevDb[b];
      if (v > pv) flux += v - pv;
      this.prevDb[b] = v;
    }
    flux /= bFlux;
    const fa = 1 - Math.exp(-dt / 1.0);
    const dev = flux - this.fluxMean;
    this.fluxMean += dev * fa;
    this.fluxVar += (dev * dev - this.fluxVar) * fa;
    const thr = this.fluxMean + 1.6 * Math.sqrt(this.fluxVar) + 0.4;
    let fluxHit = 0;
    if (gated && flux > thr && this.time - this.lastFlux > 0.14) {
      fluxHit = Math.min(1, (flux - thr) / (thr + 1e-3) + 0.5);
      this.lastFlux = this.time;
    }
    // scossa: piena sulla cassa, metà sugli altri attacchi
    if (kickHit || fluxHit) this.kick = Math.max(this.kick, kickHit, fluxHit * 0.5);
    this.kick *= Math.exp(-dt / 0.12);
    // il «beat» che scandisce i cambi di figura: la cassa, più gli attacchi lontani da una cassa
    // (il rullante dell'hip hop lento, la musica senza cassa)
    const beatNow = kickHit > 0 || (fluxHit > 0 && this.time - this.lastKick > 0.6);
    if (beatNow) { this.lastOnset = this.time; this.beats++; }

    // ---- frequenza di picco (per il display)
    let pb = -1, pv = -1;
    const bLo = Math.max(2, Math.floor(40 / binHz)), bHi = Math.min(bMax, Math.ceil(8000 / binHz));
    for (let b = bLo; b <= bHi; b++) if (lin[b] > pv) { pv = lin[b]; pb = b; }
    let peakFreq = 0;
    if (pb > 0) {
      const a0 = db[pb - 1], a1 = db[pb], a2 = db[pb + 1];
      const den = a0 - 2 * a1 + a2;
      const off = den !== 0 ? 0.5 * (a0 - a2) / den : 0;
      peakFreq = (pb + Math.max(-0.5, Math.min(0.5, off))) * binHz;
    }

    // ---- scelta della figura. Libero: a ogni fotogramma. A tempo (sync = N): si accumulano i voti
    // e la figura cambia solo ogni N beat, scegliendo ciò che è suonato di più nel frattempo.
    const sync = P.sync | 0;
    if (gated) {
      if (P.mapping === 'pitch') {
        const f0 = this._pitch(binHz, P, bMax);
        if (f0 > 0) {
          const k = this.modeOfFreq(f0, P, K);
          if (sync > 0) this.acc[k] += dt;
          else this._one(k);
          f.freq = f0;
        }
      } else {
        this._bands(binHz, P, K, bMax, dt, sync > 0);
        f.freq = peakFreq;
      }
      f.note = noteOf(f.freq);
    }
    if (sync > 0) {
      if (beatNow) this.beatsSince++;
      // senza beat (pausa, ambient) la figura cambia comunque, ogni N × 0,5 s
      const noBeat = this.time - this.lastOnset > 1.5;
      // almeno 0,25 s tra due cambi: due attacchi ravvicinati non fanno saltare la figura avanti e indietro
      const due = this.beatsSince >= sync || (noBeat && this.time - this.lastCommit >= sync * 0.5);
      if (due && this.time - this.lastCommit >= 0.25) {
        if (P.mapping === 'pitch') {
          let best = 0, bk = -1;
          for (let k = 0; k < K; k++) if (this.acc[k] > best) { best = this.acc[k]; bk = k; }
          if (bk >= 0) this._one(bk);
        } else {
          this._select(this.acc, P, K);
        }
        this.acc.fill(0);
        this.beatsSince = 0;
        this.lastCommit = this.time;
      }
    }
    this._smooth(dt, P, K);
    f.beat = beatNow;

    f.energy = this.energy;
    f.kick = this.kick;
    f.dom = this.dom;
    this._hue(dt);
    return f;
  }

  _one(k) {
    this.target.fill(0);
    this.target[k] = 1;
    this.dom = k;
  }

  _bands(binHz, P, K, bMax, dt, vote) {
    const E = this.E, lin = this.lin, raw = this.raw || (this.raw = new Float32Array(512));
    const avg = this.avg || (this.avg = new Float32Array(512));
    const ratio = Math.pow(P.fHigh / P.fLow, 1 / Math.max(1, K - 1));
    const h = Math.sqrt(ratio);
    let rmax = 0;
    for (let k = 0; k < K; k++) {
      const fc = P.fLow * Math.pow(ratio, k);
      const lo = fc / h, hi = fc * h;
      // valore interpolato al centro + massimo dei bin nella banda
      const t = fc / binHz, b = Math.floor(t), fr = t - b;
      let v = b + 1 <= bMax ? lin[b] * (1 - fr) + lin[b + 1] * fr : 0;
      const b0 = Math.ceil(lo / binHz), b1 = Math.min(bMax, Math.floor(hi / binHz));
      for (let j = b0; j <= b1; j++) if (lin[j] > v) v = lin[j];
      // compensazione degli acuti (dB/ottava)
      v *= Math.pow(10, (P.tilt * Math.log2(fc / P.fLow)) / 10);
      raw[k] = v;
      if (v > rmax) rmax = v;
    }
    if (rmax <= 0) return;
    // Salienza: ogni banda è confrontata con la propria media degli ultimi secondi.
    // Così vince ciò che è nuovo (una nota della melodia, un accordo) e non ciò che è
    // sempre forte (il basso tenuto), che altrimenti terrebbe ferma la figura per battute intere.
    // Il pavimento (8% del massimo attuale) evita di esaltare dettagli troppo deboli.
    const ta = 1 - Math.exp(-dt / 2.5);
    const floor = 0.08 * rmax;
    const beta = P.adapt ?? 0.5;
    let emax = 0;
    for (let k = 0; k < K; k++) {
      const v = raw[k];
      let sc = beta > 0 ? v / Math.pow((avg[k] + floor) / (rmax + floor), beta) : v;
      if (k === this.dom) sc *= 1.3; // isteresi: il modo attuale resiste ai cambi
      E[k] = sc;
      if (sc > emax) emax = sc;
      avg[k] += (v - avg[k]) * ta;
    }
    if (emax <= 0) return;
    if (vote) {
      // voto normalizzato: ogni fotogramma pesa uguale, i colpi forti non dominano
      const inv = dt / emax;
      for (let k = 0; k < K; k++) this.acc[k] += E[k] * inv;
    } else {
      this._select(E, P, K);
    }
  }

  // i migliori maxModes modi, con pesi resi più netti da sharp.
  // Soppressione dei vicini: un picco che cade tra due bande (o il lobo della FFT)
  // non deve accendere anche i modi adiacenti, altrimenti la figura si impasta.
  _select(S, P, K) {
    let emax = 0;
    for (let k = 0; k < K; k++) if (S[k] > emax) emax = S[k];
    if (emax <= 0) return;
    const nTop = Math.max(1, Math.min(4, P.maxModes | 0));
    if (!this.order || this.order.length !== K) this.order = Array.from({ length: K }, (_, i) => i);
    const order = this.order;
    order.sort((a, b) => S[b] - S[a]);
    const top = [];
    for (let i = 0; i < K && top.length < nTop; i++) {
      const k = order[i];
      if (top.some((t) => Math.abs(t - k) <= 2)) continue;
      top.push(k);
    }
    this.target.fill(0);
    for (const k of top) {
      const w = Math.pow(S[k] / emax, P.sharp);
      if (w > 0.03) this.target[k] = w;
    }
    this.dom = top[0];
  }

  _pitch(binHz, P, bMax) {
    const lin = this.lin, db = this.db;
    const b0 = Math.max(3, Math.floor(P.fLow / binHz * 0.94));
    const b1 = Math.min(Math.floor(P.fHigh / binHz * 1.06), Math.floor((bMax - 2) / 3));
    let best = -Infinity, bi = -1;
    for (let b = b0; b <= b1; b++) {
      const h1 = lin[b];
      const h2 = Math.max(lin[2 * b - 1], lin[2 * b], lin[2 * b + 1]);
      const h3 = Math.max(lin[3 * b - 1], lin[3 * b], lin[3 * b + 1]);
      const sc = Math.log(h1 + 1e-14) + 0.5 * Math.log(h2 + 1e-14) + 0.3 * Math.log(h3 + 1e-14);
      if (sc > best) { best = sc; bi = b; }
    }
    if (bi < 0) return 0;
    const a0 = db[bi - 1], a1 = db[bi], a2 = db[bi + 1];
    const den = a0 - 2 * a1 + a2;
    const off = den !== 0 ? 0.5 * (a0 - a2) / den : 0;
    return (bi + Math.max(-0.5, Math.min(0.5, off))) * binHz;
  }
}
