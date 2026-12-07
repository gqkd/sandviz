// 3D volume: particles suspended in a fluid-filled cube.
//
// In a volume the standing wave has nodal surfaces, not nodal lines. Modes of the cube with
// free walls: cos(aπX)·cos(bπY)·cos(cπZ), X,Y,Z ∈ [0,1]. Summing the permutations of (a, b, c),
// which vibrate at the same frequency, curves the surfaces: (0,0,1) gives cos πX + cos πY + cos πZ = 0,
// a surface similar to the Schwarz P surface. Heavy particles gather on the still surfaces
// (like sand on the lines). A sliding horizontal plane shows the cross-section: a planar section
// of the surfaces is made of lines, similar to the patterns on a plate.
//
// State on the GPU: two RGBA32F textures per particle (position + velocity), ping-pong with MRT.
// The field is computed in the shader from the terms of the active modes (no 3D grid).

import { GRAIN_COLOR, PART_FRAG } from './render.js';
import { medium } from './sim.js';

const TW = 512;
const MAXT = 36; // max cos·cos·cos terms (5 modes × 6 permutations)

function perms(t) {
  const out = [], seen = new Set();
  const [a, b, c] = t;
  for (const p of [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]]) {
    const k = p.join();
    if (!seen.has(k)) { seen.add(k); out.push(p); }
  }
  return out;
}

function cubeModeList() {
  const list = [];
  const M = 9;
  for (let l = 0; l <= M; l++) {
    for (let m = l; m <= M; m++) {
      for (let n = m; n <= M; n++) {
        if (!n) continue;
        const lam = l * l + m * m + n * n;
        const ps = perms([l, m, n]);
        // symmetric sum: max |u| at the corner (0,0,0) = number of terms
        list.push({ lam, label: `(${l}, ${m}, ${n}) +`, terms: ps.map((p) => [...p, 1 / ps.length]) });
        // difference of two cyclic permutations: another family of surfaces, same frequency
        const c1 = [m, n, l];
        if (ps.length > 1 && c1.join() !== [l, m, n].join()) {
          list.push({ lam: lam + 1e-3, label: `(${l}, ${m}, ${n}) −`, terms: [[l, m, n, 0.5], [...c1, -0.5]] });
        }
      }
    }
  }
  list.sort((a, b) => a.lam - b.lam);
  return list.slice(0, 300);
}

const VERT = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
void main(){ gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;

const STEP = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uPos;
uniform sampler2D uVel;
uniform vec4 uT[${MAXT}];
uniform int uNT;
uniform float uJ;
uniform float uK;
uniform float uPull;
uniform float uBase;
uniform float uInert;
uniform float uVisc;
uniform float uW;
uniform float uBrown;
uniform uint uFrame;
layout(location=0) out vec4 oP;
layout(location=1) out vec4 oV;
const float PI = 3.14159265;
uint hash(uint x){ x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec3 p = texelFetch(uPos, ip, 0).xyz;
  vec3 v = texelFetch(uVel, ip, 0).xyz;
  vec3 X = (p + 1.0)*(0.5*PI);
  float u = 0.0;
  vec3 gu = vec3(0.0);
  for (int i = 0; i < ${MAXT}; i++) {
    if (i >= uNT) break;
    vec4 t = uT[i];
    vec3 a = t.xyz*X;
    vec3 c = cos(a), s = sin(a);
    u += t.w*c.x*c.y*c.z;
    gu -= t.w*vec3(t.x*s.x*c.y*c.z, t.y*c.x*s.y*c.z, t.z*c.x*c.y*s.z);
  }
  gu *= 0.5*PI;
  float A = abs(u);
  vec3 g = (u/(A + 0.015))*gu;                 // ≈ ∇|u|, softened near the node
  uint h1 = hash(uint(ip.x) + uint(ip.y)*512U + uFrame*2654435761U);
  uint h2 = hash(h1 ^ 0x9e3779b9U);
  uint h3 = hash(h2 ^ 0x85ebca6bU);
  vec3 r = vec3(float(h1), float(h2), float(h3))*(2.0/4294967296.0) - 1.0;
  // same rules as the plate (gpusim.js): hops where it vibrates, drift toward the still surfaces
  float nu = uVisc;
  float hop = (1.0 - nu)*(1.0 - nu)*clamp(uW, 0.0, 1.0);
  float amp = (A*uJ + uBase)*hop + uK*(0.3 + 0.7*A)*(1.0 - 0.65*(1.0 - hop)) + uBrown;
  float sp = 1.0/(1.0 + 5.0*nu*nu*nu);
  v = v*(uInert*(1.0 - nu)) + r*amp - g*(uPull*uW*(1.0 + 2.0*nu)*sp);
  p += v;
  const float R = 0.99;
  for (int k = 0; k < 3; k++) {
    if (p[k] > R) { p[k] = 2.0*R - p[k]; v[k] = -v[k]; }
    else if (p[k] < -R) { p[k] = -2.0*R - p[k]; v[k] = -v[k]; }
  }
  p = clamp(p, vec3(-R), vec3(R));
  oP = vec4(p, length(v)*60.0);
  oV = vec4(v, 0.0);
}`;

// projection: rotation about the vertical axis (cube z), tilt, perspective
const PROJ = `
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uHalf;
uniform float uYaw;
uniform float uPitch;
uniform float uDist;
vec3 project(vec3 p){
  float cy = cos(uYaw), sy = sin(uYaw);
  vec3 q = vec3(cy*p.x - sy*p.y, sy*p.x + cy*p.y, p.z);
  float cp = cos(uPitch), sp = sin(uPitch);
  float yr = q.y*sp + q.z*cp;   // up on screen
  float zr = q.y*cp - q.z*sp;   // depth: positive = far
  float k = uDist*0.5/(uDist + zr);
  vec2 px = uCenter + vec2(q.x, yr)*k*uHalf;
  gl_Position = vec4(px/uRes*2.0 - 1.0, 0.0, 1.0);
  return vec3(px, zr);
}`;

const DRAW_VERT = `#version 300 es
uniform highp sampler2D uPos;
uniform int uTW;
uniform float uSize;
uniform float uSliceZ;
uniform float uSlice;
uniform vec3 uAccent;
layout(location=1) in vec2 aSeed;
out vec3 vCol;
${PROJ}
${GRAIN_COLOR}
void main(){
  vec4 s = texelFetch(uPos, ivec2(gl_VertexID % uTW, gl_VertexID / uTW), 0);
  vec3 pr = project(s.xyz);
  float k = uDist*0.5/(uDist + pr.z);
  gl_PointSize = uSize*(0.7 + 0.6*aSeed.y)*k*1.15;
  vec3 c = grainColor(aSeed, clamp(s.w*0.9, 0.0, 1.0));
  // depth: near grains are brighter, far ones are cooler
  float far = clamp((pr.z + 1.2)/2.4, 0.0, 1.0);
  float depth = mix(1.35, 0.35, far);
  c = mix(c, c*vec3(0.65, 0.75, 1.15), far*0.6);
  // slice plane: particles near the plane light up, the others dim
  float near = exp(-pow((s.z - uSliceZ)/0.04, 2.0));
  vCol = c*depth*(1.0 - 0.85*uSlice*(1.0 - near)) + uAccent*near*uSlice*1.2;
}`;

const LINE_VERT = `#version 300 es
layout(location=0) in vec3 aP;
${PROJ}
void main(){ project(aP); }`;

const LINE_FRAG = `#version 300 es
precision highp float;
uniform vec3 uCol;
out vec4 o;
void main(){ o = vec4(uCol, 1.0); }`;

// 12 cube edges
const EDGES = (() => {
  const v = [];
  const c = [-1, 1];
  for (const a of c) for (const b of c) {
    v.push(-1, a, b, 1, a, b);
    v.push(a, -1, b, a, 1, b);
    v.push(a, b, -1, a, b, 1);
  }
  return v;
})();

export class Volume {
  static create(gl, max) {
    if (!gl.getExtension('EXT_color_buffer_float')) return null;
    try {
      const v = new Volume(gl, max);
      return v.ok ? v : null;
    } catch (e) {
      console.warn('3D volume unavailable:', e);
      return null;
    }
  }

  constructor(gl, max) {
    this.gl = gl;
    this.TW = TW;
    this.TH = Math.ceil(max / TW);
    this.max = TW * this.TH;
    this.count = 0;
    this.frame = 0;
    this.rng = 0x1b873593;
    this.modes = cubeModeList();
    this.terms = new Float32Array(MAXT * 4);
    this.nt = 0;
    this.yaw = 0.6;
    this.pitch = 0.6;
    this.sliceZ = 0;
    this.t = 0;

    this.pStep = this._prog(VERT, STEP);
    this.pDraw = this._prog(DRAW_VERT, PART_FRAG);
    this.pLine = this._prog(LINE_VERT, LINE_FRAG);
    this.vao = gl.createVertexArray();

    const tex = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TW, this.TH, 0, gl.RGBA, gl.FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    const mk = () => {
      const pos = tex(), vel = tex();
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pos, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, vel, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return ok ? { pos, vel, fbo } : null;
    };
    this.a = mk();
    this.b = mk();
    this.ok = !!(this.a && this.b);
    if (!this.ok) return;

    // cube edges (24 vertices) + slice plane outline (8 vertices, updated every frame)
    this.lineData = new Float32Array(EDGES.length + 24);
    this.lineData.set(EDGES);
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    this.tmp = new Float32Array(TW * 4);
  }

  _prog(vs, fs) {
    const gl = this.gl;
    const sh = (type, src) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, src);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      loc[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
    }
    return { p, loc };
  }

  // interface shared with Field (for the analysis)
  modeCount() { return this.modes.length; }
  modeLabel(k) { return this.modes[k] ? this.modes[k].label : ''; }

  rand() {
    let s = this.rng;
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    this.rng = s;
    return (s >>> 0) / 4294967296;
  }

  scatterRange(a, b) {
    const gl = this.gl;
    const zero = new Float32Array(TW * 4);
    for (let row = Math.floor(a / TW); row * TW < b; row++) {
      const x0 = Math.max(a, row * TW) - row * TW;
      const x1 = Math.min(b, (row + 1) * TW) - row * TW;
      const d = this.tmp;
      for (let x = x0; x < x1; x++) {
        const o = (x - x0) * 4;
        d[o] = (this.rand() * 2 - 1) * 0.98; d[o + 1] = (this.rand() * 2 - 1) * 0.98; d[o + 2] = (this.rand() * 2 - 1) * 0.98; d[o + 3] = 0;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.a.pos);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, row, x1 - x0, 1, gl.RGBA, gl.FLOAT, d, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.a.vel);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, row, x1 - x0, 1, gl.RGBA, gl.FLOAT, zero, 0);
    }
  }

  setCount(n) {
    n = Math.max(1000, Math.min(this.max, n | 0));
    if (n > this.count) this.scatterRange(this.count, n);
    this.count = n;
  }

  scatter() {
    this.scatterRange(0, this.count);
  }

  // active: [{k, w}] as for the plate. Terms weighted and normalized to the max of |u| in the cube.
  compute(active) {
    const T = this.terms;
    let n = 0;
    for (const { k, w } of active) {
      const md = this.modes[k];
      if (!md || w < 1e-4) continue;
      for (const [a, b, c, s] of md.terms) {
        if (n >= MAXT) break;
        T[n * 4] = a; T[n * 4 + 1] = b; T[n * 4 + 2] = c; T[n * 4 + 3] = s * w;
        n++;
      }
    }
    // max of |u| on a 7×7×7 grid (corners included): the sum of several modes does not exceed 1
    let mx = 1e-6;
    const cs = [];
    for (let i = 0; i < n; i++) {
      const row = [];
      for (let j = 0; j <= 6; j++) {
        const X = j / 6;
        row.push(Math.cos(T[i * 4] * Math.PI * X), Math.cos(T[i * 4 + 1] * Math.PI * X), Math.cos(T[i * 4 + 2] * Math.PI * X));
      }
      cs.push(row);
    }
    for (let x = 0; x <= 6; x++) for (let y = 0; y <= 6; y++) for (let z = 0; z <= 6; z++) {
      let u = 0;
      for (let i = 0; i < n; i++) u += T[i * 4 + 3] * cs[i][x * 3] * cs[i][y * 3 + 1] * cs[i][z * 3 + 2];
      if (Math.abs(u) > mx) mx = Math.abs(u);
    }
    for (let i = 0; i < n; i++) T[i * 4 + 3] /= mx;
    this.nt = n;
  }

  step(dt, drive, kick, P) {
    const gl = this.gl;
    const f = Math.min(dt * 60, 2.5);
    const m = medium(P, drive, f);
    const L = this.pStep.loc;
    gl.useProgram(this.pStep.p);
    gl.uniform4fv(L.uT, this.terms);
    gl.uniform1i(L.uNT, this.nt);
    gl.uniform1f(L.uJ, drive * P.agitation * 0.02 * f);
    gl.uniform1f(L.uK, kick * P.beat * 0.018 * f);
    gl.uniform1f(L.uPull, drive * P.pull * 0.0009 * f);
    gl.uniform1f(L.uBase, drive * 0.0006 * f);
    gl.uniform1f(L.uInert, 0.35);
    gl.uniform1f(L.uVisc, m.nu);
    gl.uniform1f(L.uW, m.w);
    gl.uniform1f(L.uBrown, m.brown);
    gl.uniform1ui(L.uFrame, this.frame++ >>> 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.a.pos);
    gl.uniform1i(L.uPos, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.a.vel);
    gl.uniform1i(L.uVel, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.b.fbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const rows = Math.min(this.TH, Math.ceil(this.count / TW));
    gl.viewport(0, 0, TW, rows);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    const t = this.a; this.a = this.b; this.b = t;
  }

  // camera and slice plane: slow rotation, tilt that rises with the slice to view it from above
  animate(dt, kick, P) {
    this.t += dt;
    this.yaw = (this.yaw + dt * (0.11 + 0.25 * kick)) % (2 * Math.PI);
    const s = P.slice;
    this.pitch = 0.5 + 0.35 * s + 0.08 * Math.sin(this.t * 0.07);
    this.sliceZ = 0.82 * Math.sin((this.t * 2 * Math.PI) / 26);
  }

  draw(S, th, gain) {
    const gl = this.gl;
    const cam = (loc) => {
      gl.uniform2f(loc.uRes, S.res[0], S.res[1]);
      gl.uniform2f(loc.uCenter, S.center[0], S.center[1]);
      gl.uniform1f(loc.uHalf, S.half);
      gl.uniform1f(loc.uYaw, this.yaw);
      gl.uniform1f(loc.uPitch, this.pitch);
      gl.uniform1f(loc.uDist, 4.2);
    };
    // particles
    const d = this.pDraw.loc;
    gl.useProgram(this.pDraw.p);
    cam(d);
    gl.uniform1f(d.uSize, S.grain * S.dpr);
    gl.uniform1i(d.uTheme, th.idx);
    gl.uniform1f(d.uHue, S.hue);
    gl.uniform1f(d.uTime, S.time);
    // many grains overlap in projection: each counts for a third, so the sheets don't turn white
    gl.uniform1f(d.uGain, gain * 0.32);
    gl.uniform1f(d.uSliceZ, this.sliceZ);
    gl.uniform1f(d.uSlice, S.slice);
    const acc = S.fx && S.fx.lcol ? [S.fx.lcol[0], S.fx.lcol[1], S.fx.lcol[2]] : [1, 0.75, 0.4];
    gl.uniform3fv(d.uAccent, th.light ? [0.5, 0.2, 0.1] : acc);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.a.pos);
    gl.uniform1i(d.uPos, 3);
    gl.uniform1i(d.uTW, TW);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(S.seedVao);
    gl.drawArrays(gl.POINTS, 0, this.count);

    // edges and plane outline
    const z = this.sliceZ, q = this.lineData, o = EDGES.length;
    const sq = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = sq[i], [x1, y1] = sq[(i + 1) % 4];
      q.set([x0, y0, z, x1, y1, z], o + i * 6);
    }
    const l = this.pLine.loc;
    gl.useProgram(this.pLine.p);
    cam(l);
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, q);
    const dim = th.light ? 0 : 1;
    gl.uniform3f(l.uCol, 0.09 * dim * gain, 0.09 * dim * gain, 0.1 * dim * gain);
    gl.drawArrays(gl.LINES, 0, EDGES.length / 3);
    if (S.slice > 0.01) {
      const k = 0.35 * S.slice * gain * dim;
      gl.uniform3f(l.uCol, acc[0] * k, acc[1] * k, acc[2] * k);
      gl.drawArrays(gl.LINES, EDGES.length / 3, 8);
    }
    gl.bindVertexArray(null);
  }

  // mean |u| over the first 4096 particles (diagnostic: drops as the surfaces form)
  meanA() {
    const gl = this.gl;
    const n = Math.min(this.count, 4096), rows = Math.ceil(n / TW);
    const d = new Float32Array(TW * rows * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.a.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, TW, rows, gl.RGBA, gl.FLOAT, d);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const T = this.terms;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const X = (d[i * 4] + 1) * 0.5 * Math.PI, Y = (d[i * 4 + 1] + 1) * 0.5 * Math.PI, Z = (d[i * 4 + 2] + 1) * 0.5 * Math.PI;
      let u = 0;
      for (let j = 0; j < this.nt; j++) u += T[j * 4 + 3] * Math.cos(T[j * 4] * X) * Math.cos(T[j * 4 + 1] * Y) * Math.cos(T[j * 4 + 2] * Z);
      s += Math.abs(u);
    }
    return n ? s / n : 0;
  }
}
