// Forme modali del piatto e campo di vibrazione su griglia.
//
// Piatto quadrato a bordi liberi (approssimazione di Chladni/Ritz):
//   phi(x,y) = cos(n·π·X)·cos(m·π·Y) ± cos(m·π·X)·cos(n·π·Y),  X,Y ∈ [0,1]
// Piatto circolare (approssimazione a membrana con bordo libero):
//   phi(r,θ) = J_n(α_{n,s}·r)·cos(n·θ),  α_{n,s} = s-esimo zero di J_n'
// Piatto triangolare equilatero (modi di Lamé, bordo libero):
//   phi(x) = Σ_g cos(g·k · x)  oppure  Σ_g sin(g·k · x),  g nelle 6 simmetrie del triangolo,
//   k sul reticolo duale delle traslazioni generate dalle riflessioni sui lati.
// In tutti i casi la frequenza propria cresce con λ (n²+m², α² oppure |k|²):
// più alta la frequenza, più linee nodali.

export const G = 192; // risoluzione della griglia del campo (G×G celle su [-1,1]²)

const coord = new Float32Array(G);
for (let i = 0; i < G; i++) coord[i] = -1 + ((i + 0.5) * 2) / G;

// ---------------------------------------------------------------- quadrato
function squareModeList() {
  const list = [];
  const MAXN = 16;
  for (let n = 0; n <= MAXN; n++) {
    for (let m = n; m <= MAXN; m++) {
      if (m === 0) continue;
      const lam = n * n + m * m;
      list.push({ n, m, sign: 1, lam, label: `(${n}, ${m}) +` });
      if (n !== m) list.push({ n, m, sign: -1, lam: lam + 1e-3, label: `(${n}, ${m}) −` });
    }
  }
  list.sort((a, b) => a.lam - b.lam);
  return list;
}

function squareModeGrid(md) {
  const out = new Float32Array(G * G);
  const { n, m, sign } = md;
  const cnx = new Float32Array(G), cmx = new Float32Array(G);
  for (let i = 0; i < G; i++) {
    const X = (coord[i] + 1) * 0.5;
    cnx[i] = Math.cos(n * Math.PI * X);
    cmx[i] = Math.cos(m * Math.PI * X);
  }
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      out[j * G + i] = cnx[i] * cmx[j] + sign * cmx[i] * cnx[j];
    }
  }
  return out;
}

// ---------------------------------------------------------------- triangolo
// Lato 2, base in basso: vertici A(-1, -h), B(1, -h), C(0, h), con h = √3/2 (centrato nel riquadro).
// La funzione simmetrizzata sulle 6 simmetrie attorno ad A è invariante anche per la riflessione sul
// terzo lato (riflessione + traslazione del reticolo): derivata normale nulla su tutti e tre i lati.
export const TRI_H = Math.sqrt(3) / 2;
const TRI_A = 2 * Math.sqrt(3); // lunghezza delle traslazioni del reticolo (√3 · lato)
const D3 = (() => {
  const m = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a);
    m.push([c, -s, s, c]); // rotazioni
    const b = (i * Math.PI) / 3, c2 = Math.cos(2 * b), s2 = Math.sin(2 * b);
    m.push([c2, s2, s2, -c2]); // riflessioni sulle rette a 0°, 60°, 120°
  }
  return m;
})();

export function insideTri(x, y) {
  return y >= -TRI_H && Math.abs(x) <= (TRI_H - y) / Math.sqrt(3);
}

function triangleModeList() {
  const s = (2 * Math.PI) / TRI_A;
  const b1 = [s / Math.sqrt(3), s], b2 = [-s / Math.sqrt(3), s];
  const seen = new Set();
  const list = [];
  const R = 16;
  for (let m = -R; m <= R; m++) {
    for (let n = -R; n <= R; n++) {
      if (!m && !n) continue;
      const kx = m * b1[0] + n * b2[0], ky = m * b1[1] + n * b2[1];
      // stessa figura per tutta l'orbita di ±k: chiave canonica = la più piccola delle 12
      let key = null;
      for (const g of D3) {
        for (const sg of [1, -1]) {
          const gx = sg * (g[0] * kx + g[1] * ky), gy = sg * (g[2] * kx + g[3] * ky);
          const kk = `${Math.round(gx * 1e4)},${Math.round(gy * 1e4)}`;
          if (key === null || kk < key) key = kk;
        }
      }
      if (seen.has(key)) continue;
      seen.add(key);
      const lam = kx * kx + ky * ky;
      list.push({ kx, ky, odd: 0, lam, label: `(${Math.abs(m)}, ${Math.abs(n)}) △` });
      list.push({ kx, ky, odd: 1, lam: lam + 1e-3, label: `(${Math.abs(m)}, ${Math.abs(n)}) ▽` });
    }
  }
  list.sort((a, b) => a.lam - b.lam);
  // scarta le varianti dispari nulle (k su una retta di simmetria): bastano pochi punti di prova
  const out = [];
  for (const md of list) {
    const ks = D3.map((g) => [g[0] * md.kx + g[1] * md.ky, g[2] * md.kx + g[3] * md.ky]);
    let mx = 0;
    for (let t = 1; t <= 24; t++) {
      const x = 0.37 * t, y = 0.23 * t * t % 1.7;
      let v = 0;
      for (const [a, b] of ks) v += md.odd ? Math.sin(a * x + b * y) : Math.cos(a * x + b * y);
      mx = Math.max(mx, Math.abs(v));
    }
    if (mx > 1e-3) out.push(md);
  }
  return out.slice(0, 200);
}

function triangleModeGrid(md) {
  const out = new Float32Array(G * G);
  const ks = D3.map((g) => [g[0] * md.kx + g[1] * md.ky, g[2] * md.kx + g[3] * md.ky]);
  const f = md.odd ? Math.sin : Math.cos;
  for (let j = 0; j < G; j++) {
    const y = coord[j] + TRI_H;
    for (let i = 0; i < G; i++) {
      const x = coord[i] + 1;
      let v = 0;
      for (const [a, b] of ks) v += f(a * x + b * y);
      out[j * G + i] = v;
    }
  }
  return out;
}

// ---------------------------------------------------------------- cerchio
const BX = 48;      // J_n tabulata su [0, BX]
const BN = 4096;    // campioni della tabella
const BNMAX = 16;   // ordine massimo
let besselTab = null;

function buildBessel() {
  // J_n(x) = 1/(2π) ∫_{-π}^{π} cos(nτ − x·sinτ) dτ  (trapezi: convergenza esponenziale)
  const M = 128;
  const tau = new Float64Array(M), sinT = new Float64Array(M);
  for (let j = 0; j < M; j++) {
    tau[j] = -Math.PI + (2 * Math.PI * j) / M;
    sinT[j] = Math.sin(tau[j]);
  }
  const tab = new Float32Array((BNMAX + 2) * (BN + 1));
  for (let n = 0; n <= BNMAX + 1; n++) {
    for (let i = 0; i <= BN; i++) {
      const x = (i * BX) / BN;
      let s = 0;
      for (let j = 0; j < M; j++) s += Math.cos(n * tau[j] - x * sinT[j]);
      tab[n * (BN + 1) + i] = s / M;
    }
  }
  besselTab = tab;
}

function J(n, x) {
  const t = (x / BX) * BN;
  if (t >= BN) return besselTab[n * (BN + 1) + BN];
  const i = t | 0, f = t - i, o = n * (BN + 1);
  return besselTab[o + i] * (1 - f) + besselTab[o + i + 1] * f;
}

function dJ(n, x) {
  return n === 0 ? -J(1, x) : 0.5 * (J(n - 1, x) - J(n + 1, x));
}

function circleModeList() {
  if (!besselTab) buildBessel();
  const list = [];
  const AMAX = 31;
  const step = BX / BN;
  for (let n = 0; n <= BNMAX - 2; n++) {
    let s = 0;
    // il primo zero di J_n' è sempre > n: partire da lì evita zeri spuri dove J_n ≈ 0
    const x0 = Math.max(0.5, n);
    let prev = dJ(n, x0);
    for (let x = x0 + step; x < AMAX; x += step) {
      const cur = dJ(n, x);
      if (prev * cur < 0) {
        const alpha = x - step * (cur / (cur - prev)); // interpolazione lineare dello zero
        s++;
        // con n alto e pochi cerchi il centro resta immobile (sabbia ammucchiata): li scartiamo
        if (n <= 3 || n / alpha < 0.74) {
          list.push({ n, s, alpha, lam: alpha * alpha, label: `(${n}, ${s}) ○` });
        }
      }
      prev = cur;
    }
  }
  list.sort((a, b) => a.lam - b.lam);
  return list;
}

function circleModeGrid(md) {
  const out = new Float32Array(G * G);
  const { n, alpha } = md;
  for (let j = 0; j < G; j++) {
    const y = coord[j];
    for (let i = 0; i < G; i++) {
      const x = coord[i];
      const r = Math.sqrt(x * x + y * y);
      const th = Math.atan2(y, x);
      // J_n decade come 1/sqrt(αr): l'inviluppo sqrt(1+αr) (sempre > 0, non sposta i nodi)
      // uniforma l'agitazione, così anche gli anelli esterni si puliscono
      out[j * G + i] = J(n, alpha * r) * Math.cos(n * th + Math.PI / 2) * Math.sqrt(1 + alpha * r);
    }
  }
  return out;
}

// ---------------------------------------------------------------- campo
const SHAPES = {};

export class Field {
  constructor() {
    this.G = G;
    this.u = new Float32Array(G * G);
    // dati interleaved per la simulazione: [u, du/dx, du/dy] per cella, u normalizzato con segno.
    // La simulazione interpola u CON segno e poi ne prende il modulo: così lo zero è una curva
    // continua e la sabbia non si raggruppa a trattini lungo le linee nodali curve.
    this.data = new Float32Array(G * G * 3);
    // texture per il renderer: u con segno mappato in 0..255 (128 = nodo)
    this.tex = new Uint8Array(G * G);
    this.inside = new Uint8Array(G * G);
    this.shape = null;
    this.setShape('square');
  }

  setShape(shape) {
    if (shape === this.shape) return;
    this.shape = shape;
    // elenco dei modi e griglie restano in memoria per forma: tornare a una forma già vista è immediato
    const c = SHAPES[shape] || (SHAPES[shape] = {
      modes: shape === 'circle' ? circleModeList() : shape === 'triangle' ? triangleModeList() : squareModeList(),
      grids: new Map(),
    });
    this.modes = c.modes;
    this.cache = c.grids;
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const x = coord[i], y = coord[j];
        this.inside[j * G + i] = shape === 'circle' ? (x * x + y * y <= 1 ? 1 : 0) : shape === 'triangle' ? (insideTri(x, y) ? 1 : 0) : 1;
      }
    }
  }

  modeCount() {
    return this.modes.length;
  }

  modeLabel(k) {
    const md = this.modes[k];
    return md ? md.label : '';
  }

  modeGrid(k) {
    let g = this.cache.get(k);
    if (g) return g;
    const md = this.modes[k];
    g = this.shape === 'circle' ? circleModeGrid(md) : this.shape === 'triangle' ? triangleModeGrid(md) : squareModeGrid(md);
    // normalizza al massimo |phi| dentro il piatto
    let mx = 1e-9;
    for (let i = 0; i < g.length; i++) if (this.inside[i] && Math.abs(g[i]) > mx) mx = Math.abs(g[i]);
    for (let i = 0; i < g.length; i++) g[i] /= mx;
    this.cache.set(k, g);
    return g;
  }

  // active: array di {k, w}. Somma coerente: u = Σ w_k·phi_k
  compute(active) {
    const u = this.u, N = G * G;
    u.fill(0);
    for (const { k, w } of active) {
      if (w < 1e-4) continue;
      const g = this.modeGrid(k);
      for (let i = 0; i < N; i++) u[i] += w * g[i];
    }
    let mx = 1e-6;
    for (let i = 0; i < N; i++) {
      if (!this.inside[i]) continue;
      const a = u[i] < 0 ? -u[i] : u[i];
      if (a > mx) mx = a;
    }
    const inv = 1 / mx;
    const D = this.data, T = this.tex;
    this.gmax = 0;
    for (let i = 0; i < N; i++) {
      let v = u[i] * inv;
      if (v > 1) v = 1; else if (v < -1) v = -1;
      u[i] = v;
      D[i * 3] = v;
      T[i] = (v * 0.5 + 0.5) * 255;
    }
    // gradiente di u in unità di piatto (cella = 2/G)
    const s = G / 4; // 1 / (2 * cella)
    for (let j = 0; j < G; j++) {
      const jm = j > 0 ? j - 1 : 0, jp = j < G - 1 ? j + 1 : G - 1;
      for (let i = 0; i < G; i++) {
        const im = i > 0 ? i - 1 : 0, ip = i < G - 1 ? i + 1 : G - 1;
        const c = (j * G + i) * 3;
        D[c + 1] = (D[(j * G + ip) * 3] - D[(j * G + im) * 3]) * s;
        D[c + 2] = (D[(jp * G + i) * 3] - D[(jm * G + i) * 3]) * s;
        if (this.inside[j * G + i]) {
          const g2 = D[c + 1] * D[c + 1] + D[c + 2] * D[c + 2];
          if (g2 > this.gmax) this.gmax = g2;
        }
      }
    }
    this.gmax = Math.sqrt(this.gmax);
  }

  // ampiezza |u| campionata (per statistiche di debug)
  sampleA(x, y) {
    let fx = (x + 1) * G * 0.5 - 0.5, fy = (y + 1) * G * 0.5 - 0.5;
    fx = Math.min(Math.max(fx, 0), G - 1.001);
    fy = Math.min(Math.max(fy, 0), G - 1.001);
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
    const D = this.data, c00 = (iy * G + ix) * 3, c10 = c00 + 3, c01 = c00 + G * 3, c11 = c01 + 3;
    return Math.abs(D[c00] * (1 - tx) * (1 - ty) + D[c10] * tx * (1 - ty) + D[c01] * (1 - tx) * ty + D[c11] * tx * ty);
  }
}
