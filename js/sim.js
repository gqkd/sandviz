// Simulazione dei granelli di sabbia (CPU, typed arrays).
//
// Regola: ogni granello riceve colpi casuali proporzionali all'ampiezza di
// vibrazione locale |u| (sulle zone che vibrano "salta"), più una lieve deriva
// lungo -∇|u|. Dove |u| ≈ 0 (linee nodali) i colpi spariscono e la sabbia si
// ferma. In silenzio nessun colpo: la figura resta, come su un piatto vero.

import { insideTri, TRI_H } from './modes.js';

export const SHAPE_ID = { square: 0, circle: 1, triangle: 2 };

// punto a caso nel triangolo (coordinate baricentriche), un po' ristretto verso il baricentro
export function triPoint(a, b) {
  if (a + b > 1) { a = 1 - a; b = 1 - b; }
  const x = -1 + 2 * a + b, y = -TRI_H + 2 * TRI_H * b, cy = -TRI_H / 3;
  return [x * 0.985, cy + (y - cy) * 0.985];
}

const TN1X = Math.sqrt(3) / 2, TN1Y = 0.5, TM = 0.008;

// parametri del mezzo, condivisi da simulazione CPU e GPU.
// nu: viscosità (0 aria … 1 miele); w: peso (1 sabbia pesante … −1 polvere leggera).
// Brown: colpi casuali uniformi, che non dipendono da dove vibra il piatto.
// Swirl: vortici dello streaming acustico, più forti a viscosità media (acqua) e con la polvere fine
// (Faraday, 1831: in aria la polvere leggera va sui ventri trascinata dalle correnti).
export function medium(P, drive, f) {
  const nu = Math.min(1, Math.max(0, P.viscosity ?? 0));
  const w = Math.min(1, Math.max(-1, P.weight ?? 1));
  const light = 1 - Math.max(0, w);
  return {
    nu, w,
    brown: drive * 0.003 * f * (nu + 0.6 * light),
    swirl: drive * 0.0006 * f * (4 * nu * (1 - nu) + 0.7 * light * (1 - nu)),
  };
}

export class Sand {
  constructor(max) {
    this.max = max;
    this.count = 0;
    this.buf = new Float32Array(max * 3); // x, y, velocità (per il colore)
    this.vel = new Float32Array(max * 2);
    this.rng = 0x2545f491;
    this.shape = 'square';
  }

  rand() {
    let s = this.rng;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.rng = s;
    return (s >>> 0) / 4294967296;
  }

  scatterRange(a, b) {
    const circle = this.shape === 'circle', tri = this.shape === 'triangle';
    for (let i = a; i < b; i++) {
      let x, y;
      if (circle) {
        const r = Math.sqrt(this.rand()) * 0.985, t = this.rand() * Math.PI * 2;
        x = r * Math.cos(t); y = r * Math.sin(t);
      } else if (tri) {
        [x, y] = triPoint(this.rand(), this.rand());
      } else {
        x = (this.rand() * 2 - 1) * 0.985; y = (this.rand() * 2 - 1) * 0.985;
      }
      this.buf[i * 3] = x; this.buf[i * 3 + 1] = y; this.buf[i * 3 + 2] = 0;
      this.vel[i * 2] = 0; this.vel[i * 2 + 1] = 0;
    }
  }

  setCount(n) {
    n = Math.max(1000, Math.min(this.max, n | 0));
    if (n > this.count) this.scatterRange(this.count, n);
    this.count = n;
  }

  setShape(shape) {
    if (shape === this.shape) return;
    this.shape = shape;
    if (shape === 'circle') {
      // riporta dentro il cerchio i granelli fuori
      for (let i = 0; i < this.count; i++) {
        const x = this.buf[i * 3], y = this.buf[i * 3 + 1];
        const r = Math.hypot(x, y);
        if (r > 0.985) {
          const k = (0.985 * Math.sqrt(this.rand())) / r;
          this.buf[i * 3] = x * k; this.buf[i * 3 + 1] = y * k;
        }
      }
    } else if (shape === 'triangle') {
      // i granelli fuori dal triangolo ricadono in un punto a caso dentro
      for (let i = 0; i < this.count; i++) {
        if (!insideTri(this.buf[i * 3] / 0.985, (this.buf[i * 3 + 1] + TRI_H / 3) / 0.985 - TRI_H / 3)) {
          const [x, y] = triPoint(this.rand(), this.rand());
          this.buf[i * 3] = x; this.buf[i * 3 + 1] = y;
        }
      }
    }
  }

  scatter() {
    this.scatterRange(0, this.count);
  }

  // drive: energia sonora 0..1, kick: impulso dei beat 0..1
  step(dt, field, drive, kick, P) {
    const f = Math.min(dt * 60, 2.5);
    const J = (drive * P.agitation * 0.02) * f;
    const K = kick * P.beat * 0.018 * f;
    const pull = drive * P.pull * 0.0009 * f;
    const base = drive * 0.0006 * f;
    const inert = 0.35;
    const { nu, w, brown, swirl } = medium(P, drive, f);
    const hop = (1 - nu) * (1 - nu) * Math.min(1, Math.max(0, w));
    const kickF = 1 - 0.65 * (1 - hop);
    const dk = pull * w * (1 + 2 * nu) * (1 / (1 + 5 * nu * nu * nu));
    const inertN = inert * (1 - nu);
    const D = field.data, G = field.G, half = G * 0.5, gmax = G - 1.001, G3 = G * 3;
    const buf = this.buf, vel = this.vel, n = this.count;
    const circle = this.shape === 'circle', tri = this.shape === 'triangle';
    const R = 0.992, H = TRI_H;
    let s = this.rng;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i2 = i * 2;
      let x = buf[i3], y = buf[i3 + 1];
      let fx = (x + 1) * half - 0.5, fy = (y + 1) * half - 0.5;
      if (fx < 0) fx = 0; else if (fx > gmax) fx = gmax;
      if (fy < 0) fy = 0; else if (fy > gmax) fy = gmax;
      const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy;
      const c00 = (iy * G + ix) * 3, c10 = c00 + 3, c01 = c00 + G3, c11 = c01 + 3;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      // u con segno interpolato, poi A = |u| e ∇|u| ≈ sign(u)·∇u
      // (il segno è ammorbidito vicino al nodo: niente oscillazioni a cavallo della linea)
      const u = D[c00] * w00 + D[c10] * w10 + D[c01] * w01 + D[c11] * w11;
      const A = u < 0 ? -u : u;
      const sg = u / (A + 0.015);
      const ux = D[c00 + 1] * w00 + D[c10 + 1] * w10 + D[c01 + 1] * w01 + D[c11 + 1] * w11;
      const uy = D[c00 + 2] * w00 + D[c10 + 2] * w10 + D[c01 + 2] * w01 + D[c11 + 2] * w11;
      const gx = sg * ux, gy = sg * uy;

      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      const rx = (s >>> 0) * 4.656612873e-10 - 1;
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      const ry = (s >>> 0) * 4.656612873e-10 - 1;

      const amp = (A * J + base) * hop + K * (0.3 + 0.7 * A) * kickF + brown;
      const su = swirl * u;
      let vx = vel[i2] * inertN + rx * amp - gx * dk - su * uy;
      let vy = vel[i2 + 1] * inertN + ry * amp - gy * dk + su * ux;
      x += vx; y += vy;

      if (tri) {
        // tre lati: riflessioni ripetute, poi proiezione se ancora fuori
        for (let it = 0; it < 3; it++) {
          const s0 = -y - (H - TM);
          if (s0 > 0) { y += 2 * s0; vy = -vy; }
          const s1 = x * TN1X + y * TN1Y - (0.5 * H - TM);
          if (s1 > 0) { x -= 2 * s1 * TN1X; y -= 2 * s1 * TN1Y; const vn = vx * TN1X + vy * TN1Y; vx -= 2 * vn * TN1X; vy -= 2 * vn * TN1Y; }
          const s2 = -x * TN1X + y * TN1Y - (0.5 * H - TM);
          if (s2 > 0) { x += 2 * s2 * TN1X; y -= 2 * s2 * TN1Y; const vn = -vx * TN1X + vy * TN1Y; vx += 2 * vn * TN1X; vy -= 2 * vn * TN1Y; }
        }
        if (y < -(H - TM)) y = -(H - TM);
        const q1 = x * TN1X + y * TN1Y - (0.5 * H - TM);
        if (q1 > 0) { x -= q1 * TN1X; y -= q1 * TN1Y; }
        const q2 = -x * TN1X + y * TN1Y - (0.5 * H - TM);
        if (q2 > 0) { x += q2 * TN1X; y -= q2 * TN1Y; }
      } else if (circle) {
        const r2 = x * x + y * y;
        if (r2 > R * R) {
          const r = Math.sqrt(r2), nx = x / r, ny = y / r;
          let nr = 2 * R - r;
          if (nr < 0) nr = 0;
          x = nx * nr; y = ny * nr;
          const vn = vx * nx + vy * ny;
          vx -= 2 * vn * nx; vy -= 2 * vn * ny;
        }
      } else {
        if (x > R) { x = 2 * R - x; vx = -vx; } else if (x < -R) { x = -2 * R - x; vx = -vx; }
        if (y > R) { y = 2 * R - y; vy = -vy; } else if (y < -R) { y = -2 * R - y; vy = -vy; }
      }

      buf[i3] = x; buf[i3 + 1] = y;
      buf[i3 + 2] = buf[i3 + 2] * 0.8 + Math.sqrt(vx * vx + vy * vy) * 12;
      vel[i2] = vx; vel[i2 + 1] = vy;
    }
    this.rng = s;
  }

  // media di |u| sulle posizioni dei granelli (debug: scende quando la figura si forma)
  meanA(field, samples = 4000) {
    const n = this.count;
    if (!n) return 0;
    const stride = Math.max(1, Math.floor(n / samples));
    let s = 0, c = 0;
    for (let i = 0; i < n; i += stride) {
      s += field.sampleA(this.buf[i * 3], this.buf[i * 3 + 1]);
      c++;
    }
    return s / c;
  }
}
