// Renderer WebGL2: granelli accumulati in un buffer float (colore + copertura),
// bloom a 1/4 di risoluzione, scie, e composizione finale con il piatto procedurale.

import { G } from './modes.js';
import { SHAPE_ID } from './sim.js';

const FS_VERT = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 vUv;
void main(){ vec2 p = P[gl_VertexID]; vUv = p*0.5+0.5; gl_Position = vec4(p,0.0,1.0); }`;

const PART_HEAD_CPU = `layout(location=0) in vec3 aPos;
vec3 getP(){ return aPos; }`;
const PART_HEAD_GPU = `uniform highp sampler2D uState;
uniform int uTW;
vec3 getP(){
  vec4 s = texelFetch(uState, ivec2(gl_VertexID % uTW, gl_VertexID / uTW), 0);
  return vec3(s.xy, length(s.zw)*60.0);
}`;

// colore di un granello per tema (seme casuale, velocità 0..1); usato anche dal volume 3D
export const GRAIN_COLOR = `
uniform int uTheme;
uniform float uHue;
uniform float uTime;
vec3 hsv(float h, float s, float v){
  vec3 k = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0, 0.0, 1.0);
  return v*mix(vec3(1.0), k, s);
}
vec3 grainColor(vec2 aSeed, float sp){
  vec3 c;
  if (uTheme == 0) {            // sabbia
    c = mix(vec3(0.96,0.88,0.70), vec3(0.80,0.64,0.42), aSeed.x);
    c *= 0.82 + 0.3*aSeed.y;
    if (aSeed.x > 0.93) c *= 0.45;          // granelli minerali scuri
  } else if (uTheme == 1) {     // neon
    c = hsv(0.53 + 0.32*sp + 0.06*(aSeed.x-0.5), 0.8 - 0.3*sp, 1.0);
  } else if (uTheme == 2) {     // oro
    c = mix(vec3(1.0,0.80,0.42), vec3(0.86,0.52,0.18), aSeed.x);
    float sparkle = step(0.992, fract(aSeed.y*91.7 + uTime*0.35 + aSeed.x*3.0));
    c *= 0.8 + 0.4*sp + sparkle*3.5;
  } else if (uTheme == 3) {     // inchiostro
    c = mix(vec3(0.07,0.07,0.09), vec3(0.22,0.14,0.12), aSeed.x*aSeed.x);
  } else {                      // spettro: colore della nota
    c = hsv(uHue + 0.07*(aSeed.x-0.5), 0.85 - 0.55*sp, 1.0);
  }
  return c;
}`;

const PART_VERT = `#version 300 es
__HEAD__
layout(location=1) in vec2 aSeed;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uHalf;
uniform float uSize;
out vec3 vCol;
${GRAIN_COLOR}
void main(){
  vec3 aP = getP();
  vec2 px = uCenter + aP.xy*uHalf;
  gl_Position = vec4(px/uRes*2.0-1.0, 0.0, 1.0);
  gl_PointSize = uSize*(0.7+0.6*aSeed.y);
  vCol = grainColor(aSeed, clamp(aP.z*0.9, 0.0, 1.0));
}`;

export const PART_FRAG = `#version 300 es
precision highp float;
in vec3 vCol;
uniform float uGain;
out vec4 o;
void main(){
  vec2 d = gl_PointCoord*2.0-1.0;
  float r2 = dot(d,d);
  if (r2 > 1.0) discard;
  float a = 1.0 - r2*0.6;
  o = vec4(vCol*a, a)*uGain;
}`;

const FADE_FRAG = `#version 300 es
precision highp float;
uniform float uFade;
out vec4 o;
void main(){ o = vec4(0.0,0.0,0.0,uFade); }`;

const DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uK;
uniform float uScale;
out vec4 o;
void main(){
  vec3 c = texture(uSrc, vUv + uTexel*vec2(-1.0,-1.0)).rgb
         + texture(uSrc, vUv + uTexel*vec2( 1.0,-1.0)).rgb
         + texture(uSrc, vUv + uTexel*vec2(-1.0, 1.0)).rgb
         + texture(uSrc, vUv + uTexel*vec2( 1.0, 1.0)).rgb;
  c *= 0.25*uScale;
  o = vec4(1.0 - exp(-c*uK), 1.0);
}`;

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uDir;
out vec4 o;
void main(){
  vec3 c = texture(uSrc, vUv).rgb*0.2270270270;
  c += (texture(uSrc, vUv+uDir*1.3846153846).rgb + texture(uSrc, vUv-uDir*1.3846153846).rgb)*0.3162162162;
  c += (texture(uSrc, vUv+uDir*3.2307692308).rgb + texture(uSrc, vUv-uDir*3.2307692308).rgb)*0.0702702703;
  o = vec4(c, 1.0);
}`;

// contorno del piatto come distanza con segno (negativa dentro), in unità di piatto
const SDF = `
// triangolo equilatero centrato sul proprio baricentro, mezzo lato r (Inigo Quilez)
float sdTri(vec2 p, float r){
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r/k;
  if (p.x + k*p.y > 0.0) p = vec2(p.x - k*p.y, -k*p.x - p.y)/2.0;
  p.x -= clamp(p.x, -2.0*r, 0.0);
  return -length(p)*sign(p.y);
}
float sdPlate(vec2 p){
  if (uShape == 1) return length(p) - 1.0;
  if (uShape == 2) {
    // lato 2, vertici (±1, -√3/2) e (0, √3/2): il baricentro è a y = -√3/6
    const float r = 0.035;
    return sdTri(p - vec2(0.0, -0.2886751), 1.0 - r*1.7320508) - r;
  }
  float r = 0.035; vec2 q = abs(p) - vec2(1.0 - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}`;

// Superficie liquida (cymatics): un velo di liquido nel piatto, che oscilla con la figura scelta.
// L'altezza è u·ampiezza·cos(fase); la luce arriva da tre anelli di LED sopra il liquido e dalle
// luci mobili. Un anello si riflette dove la pendenza ha un valore preciso: le linee luminose sono
// curve di pendenza costante, che si allargano e si stringono mentre la superficie oscilla.
const LIQ_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uFieldF;   // RGB16F: u, du/dx, du/dy
uniform vec2 uCenter;
uniform float uHalf;
uniform int uShape;
uniform float uSlope;        // pendenza = uSlope·∇u
uniform float uVisc;
uniform float uSpin;
uniform float uLights;
uniform int uInk;
uniform vec2 uLPos[3];
uniform vec3 uLCol[3];
uniform vec3 uDeep;
uniform float uMetal;
uniform float uOut;
out vec4 o;
${SDF}
void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uHalf;
  float px = 1.0/uHalf;
  float sd = sdPlate(p);
  if (sd > px) { o = vec4(0.0); return; }
  vec3 f = texture(uFieldF, p*0.5 + 0.5).xyz;
  vec2 sl = uSlope*f.yz;
  // viscosità: le pendenze forti (increspature fitte) si smorzano di più
  sl /= 1.0 + uVisc*length(sl)*2.5;
  // menisco: il liquido risale lungo il bordo
  float men = exp(sd/0.03);
  vec3 n = normalize(vec3(-sl, 1.0) + vec3(0.0, 0.0, 0.0));
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  float th = acos(clamp(R.z, -1.0, 1.0));
  float az = atan(R.y, R.x);
  // cinque anelli di LED tra 12° e 69° dalla verticale, divisi in segmenti che ruotano
  vec3 env = vec3(0.0);
  float sharp = mix(0.02, 0.055, uVisc);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float d = (th - (0.21 + 0.24*fi))/(sharp*(1.0 + 0.3*fi));
    float seg = 0.55 + 0.45*cos(az*6.0 - uSpin*(mod(fi, 2.0) < 0.5 ? 1.0 : -1.0));
    env += uLCol[i - 3*(i/3)]*exp(-d*d)*seg*(1.8 - 0.22*fi);
  }
  // luci mobili: riflessi speculari che corrono sulle pendenze rivolte verso la luce
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(vec3(uLPos[i]*1.1, 0.7));
    float sp = pow(max(dot(R, L), 0.0), mix(300.0, 70.0, uVisc));
    env += uLCol[i]*sp*2.4*uLights;
  }
  // luce zenitale tenue (creste e avvallamenti, pendenza zero) e luce chiave larga da sinistra in alto:
  // dà volume alle onde anche fuori dagli anelli
  env += vec3(0.9, 0.92, 1.0)*exp(-th*th/0.002)*0.03;
  env += vec3(0.85, 0.88, 0.95)*pow(max(dot(R, normalize(vec3(-0.45, 0.55, 0.7))), 0.0), 10.0)*0.22*uMetal;
  float fres = 0.04 + 0.96*pow(1.0 - n.z, 5.0);
  vec3 col = uDeep*(0.3 + 0.7*n.z) + env*mix(0.6, 1.0, uMetal) + fres*0.3;
  col *= 1.0 - men*0.55;
  col += men*0.15*(uLCol[0] + uLCol[1])*0.5;
  if (uInk == 1) {
    // Inchiostro: latte con riflessi scuri
    float k = clamp(dot(env, vec3(0.33)), 0.0, 1.2);
    col = uDeep*(0.92 + 0.08*n.z) - vec3(0.55, 0.5, 0.42)*k;
  }
  float a = 1.0 - smoothstep(-px, px, sd);
  o = vec4(max(col, 0.0)*a, a)*uOut;
}`;

// raggi di luce: sfocatura radiale verso il centro del piatto, a 1/4 di risoluzione
const RAYS_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSrc;
uniform vec2 uC;
uniform float uLen;
out vec4 o;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec2 d = vUv - uC;
  float j = hash(gl_FragCoord.xy);
  vec3 s = vec3(0.0); float w = 1.0, tw = 0.0;
  for (int i = 0; i < 28; i++) {
    float t = (float(i) + j)/28.0;
    s += texture(uSrc, uC + d*(1.0 - t*uLen)).rgb*w;
    tw += w; w *= 0.93;
  }
  o = vec4(s/tw, 1.0);
}`;

const COMP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uAccum;
uniform sampler2D uBloom;
uniform sampler2D uRays;
uniform sampler2D uField;
uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uHalf;
uniform float uTime;
uniform float uLevel;
uniform float uDpr;
uniform int uShape;
uniform int uMode;
uniform vec3 uBg0;
uniform vec3 uBg1;
uniform vec3 uPlate0;
uniform vec3 uPlate1;
uniform vec3 uWaveCol;
uniform float uMetal;
uniform float uGrid;
uniform float uOpaque;
uniform float uLight;
uniform float uDensK;
uniform float uShadow;
uniform float uExposure;
uniform float uBloomStr;
uniform float uRaysStr;
uniform float uWave;
uniform float uAccumScale;
uniform float uPlateVis;
uniform float uLights;
uniform vec2 uLPos[3];
uniform vec3 uLCol[3];
uniform float uRim;
uniform float uRimPhase;
uniform float uFlash;
uniform float uKick;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
${SDF}
float covAt(ivec2 c){ return 1.0 - exp(-texelFetch(uAccum, c, 0).a*uAccumScale*uDensK); }

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - uCenter)/uHalf;
  float px = 1.0/uHalf;
  float sd = sdPlate(p);
  float inside = 1.0 - smoothstep(-px, px, sd);
  float dark = 1.0 - uLight;          // le luci colorate valgono solo sui temi scuri

  // luci mobili: tre macchie colorate sul piatto
  vec3 Lc = vec3(0.0);
  float pool[3];
  for (int i = 0; i < 3; i++) {
    vec2 d = p - uLPos[i];
    pool[i] = exp(-dot(d, d)*2.6)*uLights*dark;
    Lc += uLCol[i]*pool[i];
  }

  // sfondo
  float vg = length((fc/uRes - 0.5)*vec2(uRes.x/uRes.y, 1.0));
  vec3 col = mix(uBg1, uBg0, smoothstep(0.0, 0.9, vg));
  if (uMode != 2) {
    float sdS = sdPlate(p - vec2(0.025, -0.04));
    col *= 1.0 - (uLight > 0.5 ? 0.25 : 0.6)*exp(-max(sdS, 0.0)*10.0)*(1.0 - inside);
  }

  if (uMode == 0) {
    // piatto
    vec3 pl = mix(uPlate1, uPlate0, clamp(0.55 + 0.3*p.y - 0.12*p.x, 0.0, 1.0));
    float br;
    if (uShape == 1) { float a = atan(p.y, p.x); br = vnoise(vec2(a*5.0, length(p)*uHalf*0.55)); }
    else br = vnoise(vec2(p.x*2.5, p.y*uHalf*0.55));
    pl *= 1.0 + uMetal*(br - 0.5)*0.22;
    float sheen = exp(-pow((p.x*0.8 + p.y*0.6 + 0.15)*1.6, 2.0));
    pl += uMetal*sheen*0.045*vec3(0.9,0.95,1.0);
    pl *= 1.0 + (1.0 - uMetal)*(hash(floor(fc)) - 0.5)*0.06;
    if (uGrid > 0.0) {
      vec2 gq = p*6.0; vec2 gw = fwidth(gq);
      vec2 gld = abs(fract(gq + 0.5) - 0.5)/gw;
      float line = 1.0 - min(min(gld.x, gld.y), 1.0);
      pl += uWaveCol*line*uGrid*0.05;
    }
    // bordo smussato e luce di taglio
    vec2 e = vec2(px*2.0, 0.0);
    vec2 sg = vec2(sdPlate(p+e.xy) - sdPlate(p-e.xy), sdPlate(p+e.yx) - sdPlate(p-e.yx));
    sg /= max(length(sg), 1e-6);
    float bevel = smoothstep(-0.035, 0.0, sd);
    pl += bevel*dot(sg, normalize(vec2(-0.6, 0.8)))*(uLight > 0.5 ? 0.04 : 0.09);

    // onde: ampiezza di vibrazione e curve di livello
    float u = texture(uField, p*0.5 + 0.5).r*2.0 - 1.0;
    float au = abs(u);
    float cs = u*5.0; float cw = fwidth(cs);
    float fr = fract(cs); float dl = min(fr, 1.0 - fr);
    float contour = 1.0 - smoothstep(0.0, 1.5*cw + 1e-4, dl);
    float ov = (au*au*0.55 + contour*0.22*au)*uWave*(0.2 + 0.8*uLevel);
    if (uLight > 0.5) pl = mix(pl, uWaveCol, clamp(ov, 0.0, 1.0)*0.55);
    else pl += uWaveCol*ov;
    pl += Lc*0.2;                      // le luci sul metallo del piatto

    col = mix(col, pl, inside);
    float rim = exp(-abs(sd)/(1.2*px));
    col += rim*(uLight > 0.5 ? 0.04 : 0.12);
  }
  // piatto visibile: a 0 resta il nero, per il proiettore
  if (uLight < 0.5) col *= uPlateVis;

  // contenuto: granelli (accumulati) o liquido o volume
  ivec2 ic = ivec2(fc);
  vec4 acc = texelFetch(uAccum, ic, 0)*uAccumScale;
  if (uMode == 1) {
    // liquido: già illuminato nel suo passaggio, qui solo l'esposizione e il bordo del recipiente
    vec3 lq = 1.0 - exp(-acc.rgb*1.15);
    if (uLight > 0.5) lq = acc.rgb;
    float inl = 1.0 - smoothstep(-px, px, sd);
    col = mix(col, lq, inl);
    float rim = exp(-abs(sd)/(1.2*px));
    col += rim*(uLight > 0.5 ? 0.05 : 0.14);
  } else if (uOpaque > 0.5) {
    float cov = 1.0 - exp(-acc.a*uDensK);
    vec3 grain = acc.rgb/max(acc.a, 1e-5);
    int so = int(max(1.0, floor(1.5*uDpr + 0.5)));
    float shc = covAt(ic + ivec2(-so, so));
    col *= 1.0 - uShadow*shc*(1.0 - cov);
    float cl = covAt(ic + ivec2(-1, 0)), cr = covAt(ic + ivec2(1, 0));
    float cd = covAt(ic + ivec2(0, -1)), cu = covAt(ic + ivec2(0, 1));
    vec3 n = normalize(vec3(cl - cr, cd - cu, 0.55));
    float lit = clamp(dot(n, normalize(vec3(-0.5, 0.6, 0.65))), 0.0, 1.0);
    vec3 g0 = grain;
    grain *= (0.6 + 0.55*lit)*(1.0 - 0.4*uLights*dark);
    // luci colorate radenti: illuminano il rilievo della sabbia dal lato della luce
    for (int i = 0; i < 3; i++) {
      vec3 l = normalize(vec3(uLPos[i] - p, 0.45));
      grain += g0*uLCol[i]*pool[i]*(0.35 + 1.3*max(dot(n, l), 0.0));
    }
    col = mix(col, grain, cov);
  } else {
    vec3 sg = 1.0 - exp(-acc.rgb*uExposure);
    float lum = dot(sg, vec3(0.3, 0.5, 0.2));
    // le luci colorano la figura dove passano; fuori dalle macchie la figura si abbassa un po'
    col += sg*(1.0 - 0.45*uLights*dark) + lum*Lc*1.7;
  }
  col += texture(uBloom, vUv).rgb*uBloomStr;
  col += texture(uRays, vUv).rgb*uRaysStr;

  // bordo luminoso: una striscia di luce lungo il contorno, con tratti che corrono a tempo
  if (uMode != 2 && uRim > 0.0) {
    float ang = atan(p.y, p.x)/6.2831853 + 0.5;
    float ch = 0.5 + 0.5*cos(6.2831853*(ang*4.0 - uRimPhase*0.5));
    ch = ch*ch*ch;
    float cm = 0.5 + 0.5*sin(6.2831853*(ang + uRimPhase*0.0625));
    vec3 rc = mix(mix(uLCol[0], uLCol[1], cm), uLCol[2], 0.5 - 0.5*cos(6.2831853*ang*2.0)*0.6);
    float core = exp(-abs(sd)/(1.5*px));
    float halo = exp(-abs(sd)*16.0);
    float ri = uRim*dark*(0.2 + 0.8*ch)*(0.6 + 0.8*uKick);
    col += rc*(core*0.9 + halo*0.3)*ri;
  }

  // lampo sui colpi: tutta l'immagine si schiarisce per un attimo (mai fino al bianco)
  vec3 Lavg = (uLCol[0] + uLCol[1] + uLCol[2])/3.0;
  float fl = uFlash*uKick*dark;
  col *= 1.0 + fl*0.5;
  col += Lavg*fl*0.06*exp(-dot(p, p)*0.35);

  col *= 1.0 - 0.28*smoothstep(0.45, 1.15, vg);
  col += (hash(fc + fract(uTime)*97.0) - 0.5)/255.0;
  o = vec4(col, 1.0);
}`;

export const THEMES = {
  sand: {
    idx: 0, name: 'Sabbia', bg0: '#08090b', bg1: '#1b1e22', plate0: '#3a3f45', plate1: '#1c1f23',
    wave: [0.95, 0.62, 0.3], metal: 1, grid: 0, opaque: 1, light: 0, densK: 0.9, shadow: 0.6,
    exposure: 0.3, bloom: 0.12, gain: 1, liq: [0.075, 0.08, 0.09], liqMetal: 1,
  },
  neon: {
    idx: 1, name: 'Neon', bg0: '#020206', bg1: '#0a0a1c', plate0: '#0f1022', plate1: '#05050d',
    wave: [0.25, 0.45, 1.0], metal: 0.25, grid: 1, opaque: 0, light: 0, densK: 1, shadow: 0,
    exposure: 0.32, bloom: 1.0, gain: 1, liq: [0.008, 0.01, 0.028], liqMetal: 0.35,
  },
  gold: {
    idx: 2, name: 'Oro', bg0: '#040303', bg1: '#130f0b', plate0: '#17130f', plate1: '#070605',
    wave: [1.0, 0.55, 0.18], metal: 0.45, grid: 0, opaque: 0, light: 0, densK: 1, shadow: 0,
    exposure: 0.35, bloom: 0.8, gain: 1, liq: [0.1, 0.06, 0.015], liqMetal: 1,
  },
  ink: {
    idx: 3, name: 'Inchiostro', bg0: '#bdb4a3', bg1: '#ddd6c8', plate0: '#f6f1e6', plate1: '#e6dfd0',
    wave: [0.25, 0.42, 0.7], metal: 0, grid: 0, opaque: 1, light: 1, densK: 1.0, shadow: 0.22,
    exposure: 0.3, bloom: 0, gain: 1, liq: [0.95, 0.93, 0.88], liqMetal: 0,
  },
  spectrum: {
    idx: 4, name: 'Spettro', bg0: '#030305', bg1: '#0d0d14', plate0: '#111119', plate1: '#050507',
    wave: null, metal: 0.3, grid: 0, opaque: 0, light: 0, densK: 1, shadow: 0,
    exposure: 0.34, bloom: 1.0, gain: 1, liq: [0.01, 0.01, 0.018], liqMetal: 0.4,
  },
};

export const MODE_ID = { grains: 0, liquid: 1, volume: 2 };
// effetti spenti (per chi chiama render senza luci)
const NOFX = {
  rays: 0, lights: 0, flash: 0, rim: 0, plate: 1, kick: 0, rimPhase: 0,
  lpos: new Float32Array(6), lcol: new Float32Array(9),
};

function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hsv(h, s, v) {
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

export class Renderer {
  constructor(canvas, maxParticles) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 non disponibile in questo browser.');
    this.gl = gl;
    this.floatOK = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_float_blend');
    this.max = maxParticles;

    this.pFS = this._prog(FS_VERT, COMP_FRAG);
    this.pPart = this._prog(PART_VERT.replace('__HEAD__', PART_HEAD_CPU), PART_FRAG);
    this.pPartGpu = this._prog(PART_VERT.replace('__HEAD__', PART_HEAD_GPU), PART_FRAG);
    this.pFade = this._prog(FS_VERT, FADE_FRAG);
    this.pDown = this._prog(FS_VERT, DOWN_FRAG);
    this.pBlur = this._prog(FS_VERT, BLUR_FRAG);
    this.pRays = this._prog(FS_VERT, RAYS_FRAG);
    this.pLiq = this._prog(FS_VERT, LIQ_FRAG);
    // campo con segno e gradiente in mezza precisione filtrabile (per il liquido)
    this.fieldF = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fieldF);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, G, G, 0, gl.RGB, gl.FLOAT, new Float32Array(G * G * 3));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.emptyVao = gl.createVertexArray();

    // particelle
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxParticles * 3 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    const seeds = new Float32Array(maxParticles * 2);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    this.seedBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    // VAO per la simulazione su GPU: solo il seme, le posizioni arrivano dalla texture di stato
    this.vaoGpu = gl.createVertexArray();
    gl.bindVertexArray(this.vaoGpu);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    // texture del campo
    this.fieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, G, G, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(G * G).fill(128));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.w = 0; this.h = 0;
    this.accum = null; this.bloomA = null; this.bloomB = null; this.raysT = null;
    this.clearNext = true;
  }

  _shader(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      throw new Error('Errore shader: ' + log);
    }
    return s;
  }

  _prog(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    gl.attachShader(p, this._shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, this._shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Errore link: ' + gl.getProgramInfoLog(p));
    const loc = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      loc[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, loc };
  }

  _target(w, h) {
    const gl = this.gl;
    const make = (fl) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (fl) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { gl.deleteFramebuffer(fbo); gl.deleteTexture(tex); return null; }
      return { tex, fbo, w, h };
    };
    let t = this.floatOK ? make(true) : null;
    if (!t) { this.floatOK = false; t = make(false); }
    return t;
  }

  _free(t) {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this._free(this.accum); this._free(this.bloomA); this._free(this.bloomB); this._free(this.raysT);
    this.accum = this._target(w, h);
    const bw = Math.max(1, Math.ceil(w / 4)), bh = Math.max(1, Math.ceil(h / 4));
    this.bloomA = this._target(bw, bh);
    this.bloomB = this._target(bw, bh);
    this.raysT = this._target(bw, bh);
    this.clearNext = true;
  }

  // S: { count, buf, center:[x,y], half, dpr, theme, shape, grain, trails, bloom, waves,
  //      level, hue, time, fieldTex(Uint8Array) }
  render(S) {
    const gl = this.gl;
    const th = THEMES[S.theme] || THEMES.sand;
    const accScale = this.floatOK ? 1 : 8;

    // campo
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G, G, gl.RED, gl.UNSIGNED_BYTE, S.fieldTex);

    const fx = S.fx || NOFX;
    // 1a) liquido: la superficie illuminata va nel buffer al posto dei granelli
    if (S.medium === 'liquid') {
      this._liquid(S, th, fx, accScale);
      this.clearNext = true;
    } else this._grains(S, th, accScale, S.medium === 'volume' ? S.vol : null);

    this._post(S, th, fx, accScale);
  }

  _liquid(S, th, fx, accScale) {
    const gl = this.gl, L = S.liquid;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldF);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, G, G, gl.RGB, gl.FLOAT, S.fieldData);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.accum.fbo);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.BLEND);
    const q = this.pLiq;
    gl.useProgram(q.p);
    gl.uniform1i(q.loc.uFieldF, 5);
    gl.uniform2f(q.loc.uCenter, S.center[0], S.center[1]);
    gl.uniform1f(q.loc.uHalf, S.half);
    gl.uniform1i(q.loc.uShape, SHAPE_ID[S.shape] || 0);
    gl.uniform1f(q.loc.uSlope, L.slope);
    gl.uniform1f(q.loc.uVisc, L.visc);
    gl.uniform1f(q.loc.uSpin, L.spin);
    gl.uniform1f(q.loc.uLights, th.light ? 0 : fx.lights);
    gl.uniform1i(q.loc.uInk, th.light ? 1 : 0);
    gl.uniform2fv(q.loc['uLPos[0]'], fx.lpos);
    gl.uniform3fv(q.loc['uLCol[0]'], fx.lcol);
    gl.uniform3fv(q.loc.uDeep, th.liq);
    gl.uniform1f(q.loc.uMetal, th.liqMetal);
    gl.uniform1f(q.loc.uOut, 1 / accScale);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  _grains(S, th, accScale, vol) {
    const gl = this.gl;
    // 1) accumulo dei granelli
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.accum.fbo);
    gl.viewport(0, 0, this.w, this.h);
    const fade = S.trails > 0 ? Math.min(0.97, S.trails) : 0;
    if (fade <= 0 || this.clearNext) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.clearNext = false;
    } else {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
      gl.useProgram(this.pFade.p);
      gl.uniform1f(this.pFade.loc.uFade, fade);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (vol) {
      // volume 3D: particelle in prospettiva, spigoli del cubo e contorno del piano di taglio
      S.res = [this.w, this.h];
      S.seedVao = this.vaoGpu;
      vol.draw(S, th, (th.gain * (1 - fade)) / accScale);
      gl.disable(gl.BLEND);
      return;
    }
    const gpu = S.gpu;
    const pp = gpu ? this.pPartGpu : this.pPart;
    gl.useProgram(pp.p);
    gl.uniform2f(pp.loc.uRes, this.w, this.h);
    gl.uniform2f(pp.loc.uCenter, S.center[0], S.center[1]);
    gl.uniform1f(pp.loc.uHalf, S.half);
    gl.uniform1f(pp.loc.uSize, S.grain * S.dpr);
    gl.uniform1i(pp.loc.uTheme, th.idx);
    gl.uniform1f(pp.loc.uHue, S.hue);
    gl.uniform1f(pp.loc.uTime, S.time);
    gl.uniform1f(pp.loc.uGain, (th.gain * (1 - fade)) / accScale);
    if (gpu) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, gpu.stateTex);
      gl.uniform1i(pp.loc.uState, 3);
      gl.uniform1i(pp.loc.uTW, gpu.TW);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(this.vaoGpu);
    } else {
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, S.buf, 0, S.count * 3);
    }
    gl.drawArrays(gl.POINTS, 0, S.count);
    gl.disable(gl.BLEND);
  }

  _post(S, th, fx, accScale) {
    const gl = this.gl;
    // 2) bloom e raggi di luce (entrambi dall'immagine ridotta a 1/4)
    const dark = th.light ? 0 : 1;
    const bloomStr = th.bloom * S.bloom;
    const raysStr = dark * fx.rays * (0.55 + 0.9 * fx.kick) * (th.opaque ? 0.8 : 1.25);
    if (bloomStr > 0.001 || raysStr > 0.001) {
      gl.bindVertexArray(this.emptyVao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
      gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
      gl.useProgram(this.pDown.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.accum.tex);
      gl.uniform1i(this.pDown.loc.uSrc, 0);
      gl.uniform2f(this.pDown.loc.uTexel, 1 / this.w, 1 / this.h);
      gl.uniform1f(this.pDown.loc.uK, th.exposure * 0.6);
      gl.uniform1f(this.pDown.loc.uScale, accScale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (raysStr > 0.001) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.raysT.fbo);
        gl.useProgram(this.pRays.p);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
        gl.uniform1i(this.pRays.loc.uSrc, 0);
        gl.uniform2f(this.pRays.loc.uC, S.center[0] / this.w, S.center[1] / this.h);
        gl.uniform1f(this.pRays.loc.uLen, Math.min(0.92, 0.6 + 0.3 * fx.kick));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.useProgram(this.pBlur.p);
      gl.uniform1i(this.pBlur.loc.uSrc, 0);
      for (let it = 0; it < 2; it++) {
        const r = 1 + it * 1.5;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomB.fbo);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
        gl.uniform2f(this.pBlur.loc.uDir, r / this.bloomA.w, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomB.tex);
        gl.uniform2f(this.pBlur.loc.uDir, 0, r / this.bloomA.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    // 3) composizione
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const c = this.pFS;
    gl.useProgram(c.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.accum.tex);
    gl.uniform1i(c.loc.uAccum, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(c.loc.uBloom, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.uniform1i(c.loc.uField, 2);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.raysT.tex);
    gl.uniform1i(c.loc.uRays, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(c.loc.uRes, this.w, this.h);
    gl.uniform2f(c.loc.uCenter, S.center[0], S.center[1]);
    gl.uniform1f(c.loc.uHalf, S.half);
    gl.uniform1f(c.loc.uTime, S.time);
    gl.uniform1f(c.loc.uLevel, S.level);
    gl.uniform1f(c.loc.uDpr, S.dpr);
    gl.uniform1i(c.loc.uShape, SHAPE_ID[S.shape] || 0);
    gl.uniform1i(c.loc.uMode, MODE_ID[S.medium] || 0);
    gl.uniform3fv(c.loc.uBg0, hex(th.bg0));
    gl.uniform3fv(c.loc.uBg1, hex(th.bg1));
    gl.uniform3fv(c.loc.uPlate0, hex(th.plate0));
    gl.uniform3fv(c.loc.uPlate1, hex(th.plate1));
    gl.uniform3fv(c.loc.uWaveCol, th.wave || hsv(S.hue, 0.7, 1));
    gl.uniform1f(c.loc.uMetal, th.metal);
    gl.uniform1f(c.loc.uGrid, th.grid);
    gl.uniform1f(c.loc.uOpaque, th.opaque);
    gl.uniform1f(c.loc.uLight, th.light);
    gl.uniform1f(c.loc.uDensK, th.densK);
    gl.uniform1f(c.loc.uShadow, th.shadow);
    gl.uniform1f(c.loc.uExposure, th.exposure);
    gl.uniform1f(c.loc.uBloomStr, bloomStr);
    gl.uniform1f(c.loc.uRaysStr, raysStr);
    gl.uniform1f(c.loc.uPlateVis, fx.plate);
    gl.uniform1f(c.loc.uLights, fx.lights);
    gl.uniform2fv(c.loc['uLPos[0]'], fx.lpos);
    gl.uniform3fv(c.loc['uLCol[0]'], fx.lcol);
    gl.uniform1f(c.loc.uRim, fx.rim);
    gl.uniform1f(c.loc.uRimPhase, fx.rimPhase);
    gl.uniform1f(c.loc.uFlash, fx.flash);
    gl.uniform1f(c.loc.uKick, fx.kick);
    gl.uniform1f(c.loc.uWave, S.waves);
    gl.uniform1f(c.loc.uAccumScale, accScale);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
