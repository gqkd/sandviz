// Simulazione dei granelli sulla GPU (WebGL2, ping-pong tra due texture RGBA32F).
// Stessa regola fisica di sim.js, ma ogni granello è un texel: x, y, vx, vy.
// Le posizioni non tornano mai sulla CPU: il renderer le legge direttamente dalla texture.

import { SHAPE_ID, triPoint, medium } from './sim.js';

const TW = 512; // larghezza della texture di stato (granelli per riga)

const VERT = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
void main(){ gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;

const STEP = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uState;
uniform sampler2D uField;   // RGB32F: u, du/dx, du/dy (G×G)
uniform int uG;
uniform float uJ;
uniform float uK;
uniform float uPull;
uniform float uBase;
uniform float uInert;
uniform float uVisc;    // viscosità del mezzo: 0 aria … 1 miele
uniform float uW;       // peso: 1 sabbia pesante … -1 polvere leggera
uniform float uBrown;   // agitazione casuale uniforme (mezzo viscoso, polvere)
uniform float uSwirl;   // vortici dello streaming acustico
uniform int uShape;
uniform uint uFrame;
out vec4 o;

uint hash(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }

vec3 fieldAt(vec2 p){
  float G = float(uG);
  vec2 f = clamp((p + 1.0)*0.5*G - 0.5, vec2(0.0), vec2(G - 1.001));
  ivec2 i = ivec2(f); vec2 t = f - vec2(i);
  vec3 a = texelFetch(uField, i, 0).xyz;
  vec3 b = texelFetch(uField, i + ivec2(1, 0), 0).xyz;
  vec3 c = texelFetch(uField, i + ivec2(0, 1), 0).xyz;
  vec3 d = texelFetch(uField, i + ivec2(1, 1), 0).xyz;
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}

void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uState, ip, 0);
  vec2 p = s.xy, v = s.zw;
  vec3 fu = fieldAt(p);
  float A = abs(fu.x);
  vec2 g = (fu.x/(A + 0.015))*fu.yz;          // ≈ ∇|u|, ammorbidito vicino al nodo
  uint h1 = hash(uint(ip.x) + uint(ip.y)*512U + uFrame*2654435761U);
  uint h2 = hash(h1 ^ 0x9e3779b9U);
  vec2 r = vec2(float(h1), float(h2))*(2.0/4294967296.0) - 1.0;
  // salti: solo i granelli pesanti, e meno in un mezzo viscoso; a viscosità 0 e peso 1 è la sabbia di sempre
  float nu = uVisc;
  float hop = (1.0 - nu)*(1.0 - nu)*clamp(uW, 0.0, 1.0);
  float amp = (A*uJ + uBase)*hop + uK*(0.3 + 0.7*A)*(1.0 - 0.65*(1.0 - hop)) + uBrown;
  // deriva verso i nodi (pesanti) o verso i ventri (leggeri); nel miele tutto rallenta
  float sp = 1.0/(1.0 + 5.0*nu*nu*nu);
  vec2 drift = g*(uPull*uW*(1.0 + 2.0*nu)*sp);
  // streaming: corrente lungo le curve di livello di u, a verso opposto nelle zone + e −
  vec2 swirl = (uSwirl*fu.x)*vec2(-fu.z, fu.y);
  v = v*(uInert*(1.0 - nu)) + r*amp - drift + swirl;
  p += v;
  const float R = 0.992;
  if (uShape == 1) {
    float rr = length(p);
    if (rr > R) { vec2 n = p/rr; p = n*max(2.0*R - rr, 0.0); v -= 2.0*dot(v, n)*n; }
  } else if (uShape == 2) {
    // triangolo: tre lati, riflessioni ripetute (dopo un cambio di forma un granello può essere lontano)
    const float H = 0.8660254, M = 0.008;
    const vec2 N1 = vec2(0.8660254, 0.5), N2 = vec2(-0.8660254, 0.5);
    for (int it = 0; it < 3; it++) {
      float s0 = -p.y - (H - M);
      if (s0 > 0.0) { p.y += 2.0*s0; v.y = -v.y; }
      float s1 = dot(p, N1) - (0.5*H - M);
      if (s1 > 0.0) { p -= 2.0*s1*N1; v -= 2.0*dot(v, N1)*N1; }
      float s2 = dot(p, N2) - (0.5*H - M);
      if (s2 > 0.0) { p -= 2.0*s2*N2; v -= 2.0*dot(v, N2)*N2; }
    }
    p.y = max(p.y, -(H - M));
    float q1 = dot(p, N1) - (0.5*H - M); if (q1 > 0.0) p -= q1*N1;
    float q2 = dot(p, N2) - (0.5*H - M); if (q2 > 0.0) p -= q2*N2;
  } else {
    if (p.x > R) { p.x = 2.0*R - p.x; v.x = -v.x; } else if (p.x < -R) { p.x = -2.0*R - p.x; v.x = -v.x; }
    if (p.y > R) { p.y = 2.0*R - p.y; v.y = -v.y; } else if (p.y < -R) { p.y = -2.0*R - p.y; v.y = -v.y; }
  }
  o = vec4(p, v);
}`;

export class GpuSand {
  // restituisce null se la GPU non può fare da render target float
  static create(gl, max) {
    if (!gl.getExtension('EXT_color_buffer_float')) return null;
    try {
      const s = new GpuSand(gl, max);
      return s.ok ? s : null;
    } catch (e) {
      console.warn('Simulazione GPU non disponibile, uso la CPU:', e);
      return null;
    }
  }

  constructor(gl, max) {
    this.gl = gl;
    this.gpu = true;
    this.TW = TW;
    this.TH = Math.ceil(max / TW);
    this.max = TW * this.TH;
    this.count = 0;
    this.shape = 'square';
    this.frame = 0;
    this.rng = 0x2545f491;

    const sh = (type, src) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, src);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, STEP));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p;
    this.loc = {};
    for (const n of ['uState', 'uField', 'uG', 'uJ', 'uK', 'uPull', 'uBase', 'uInert', 'uVisc', 'uW', 'uBrown', 'uSwirl', 'uShape', 'uFrame']) {
      this.loc[n] = gl.getUniformLocation(p, n);
    }
    this.vao = gl.createVertexArray();

    const mk = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TW, this.TH, 0, gl.RGBA, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return ok ? { tex, fbo } : null;
    };
    this.a = mk();
    this.b = mk();
    this.ok = !!(this.a && this.b);
    if (!this.ok) return;

    this.fieldTex = gl.createTexture();
    this.fieldG = 0;
    this.tmp = new Float32Array(TW * 4);
    this.scatterRange(0, this.max);
  }

  // texture con lo stato corrente (lettura) per il renderer
  get stateTex() {
    return this.a.tex;
  }

  rand() {
    let s = this.rng;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.rng = s;
    return (s >>> 0) / 4294967296;
  }

  scatterRange(a, b) {
    const gl = this.gl, circle = this.shape === 'circle', tri = this.shape === 'triangle';
    gl.bindTexture(gl.TEXTURE_2D, this.a.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    // riga per riga (le righe parziali agli estremi caricano solo la parte necessaria)
    for (let row = Math.floor(a / TW); row * TW < b; row++) {
      const x0 = Math.max(a, row * TW) - row * TW;
      const x1 = Math.min(b, (row + 1) * TW) - row * TW;
      const d = this.tmp;
      for (let x = x0; x < x1; x++) {
        let px, py;
        if (circle) {
          const r = Math.sqrt(this.rand()) * 0.985, t = this.rand() * Math.PI * 2;
          px = r * Math.cos(t); py = r * Math.sin(t);
        } else if (tri) {
          [px, py] = triPoint(this.rand(), this.rand());
        } else {
          px = (this.rand() * 2 - 1) * 0.985; py = (this.rand() * 2 - 1) * 0.985;
        }
        d[(x - x0) * 4] = px; d[(x - x0) * 4 + 1] = py; d[(x - x0) * 4 + 2] = 0; d[(x - x0) * 4 + 3] = 0;
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, row, x1 - x0, 1, gl.RGBA, gl.FLOAT, d, 0);
    }
  }

  setCount(n) {
    n = Math.max(1000, Math.min(this.max, n | 0));
    if (n > this.count) this.scatterRange(this.count, n);
    this.count = n;
  }

  setShape(shape) {
    this.shape = shape; // i granelli fuori dal cerchio vengono riflessi dentro al passo successivo
  }

  scatter() {
    this.scatterRange(0, this.count);
  }

  step(dt, field, drive, kick, P) {
    const gl = this.gl, G = field.G;
    // campo: u e gradiente, già interleaved (RGB32F) in field.data
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (this.fieldG !== G) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, G, G, 0, gl.RGB, gl.FLOAT, field.data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.fieldG = G;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G, G, gl.RGB, gl.FLOAT, field.data);
    }

    const f = Math.min(dt * 60, 2.5);
    gl.useProgram(this.prog);
    gl.uniform1i(this.loc.uField, 1);
    gl.uniform1i(this.loc.uState, 0);
    gl.uniform1i(this.loc.uG, G);
    gl.uniform1f(this.loc.uJ, drive * P.agitation * 0.02 * f);
    gl.uniform1f(this.loc.uK, kick * P.beat * 0.018 * f);
    gl.uniform1f(this.loc.uPull, drive * P.pull * 0.0009 * f);
    gl.uniform1f(this.loc.uBase, drive * 0.0006 * f);
    gl.uniform1f(this.loc.uInert, 0.35);
    const m = medium(P, drive, f);
    gl.uniform1f(this.loc.uVisc, m.nu);
    gl.uniform1f(this.loc.uW, m.w);
    gl.uniform1f(this.loc.uBrown, m.brown);
    gl.uniform1f(this.loc.uSwirl, m.swirl);
    gl.uniform1i(this.loc.uShape, SHAPE_ID[this.shape] || 0);
    gl.uniform1ui(this.loc.uFrame, this.frame++ >>> 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.a.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.b.fbo);
    // basta aggiornare le righe con granelli visibili
    const rows = Math.min(this.TH, Math.ceil(this.count / TW));
    gl.viewport(0, 0, TW, rows);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const t = this.a; this.a = this.b; this.b = t;
  }

  // posizioni lette dalla GPU (solo per diagnostica: è lento)
  readPositions(n) {
    const gl = this.gl;
    n = Math.min(n, this.count);
    const rows = Math.ceil(n / TW);
    const out = new Float32Array(TW * rows * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.a.fbo);
    gl.readPixels(0, 0, TW, rows, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  meanA(field) {
    // i primi 4096 granelli bastano come campione (la lettura dalla GPU è sincrona e costosa)
    const d = this.readPositions(4096);
    const n = Math.min(this.count, 4096);
    let s = 0;
    for (let i = 0; i < n; i++) s += field.sampleA(d[i * 4], d[i * 4 + 1]);
    return n ? s / n : 0;
  }
}
