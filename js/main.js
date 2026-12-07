import { Field } from './modes.js';
import { Sand } from './sim.js';
import { GpuSand } from './gpusim.js';
import { AudioEngine } from './audio.js';
import { Analyzer } from './analysis.js';
import { Renderer, THEMES } from './render.js';
import { MAXP, DEFAULTS, PROFILES, PROFILE_KEYS, profileValues } from './params.js';
import { buildGroups, STAGES, hz } from './schema.js';
import { LightRig } from './lights.js';
import { Volume } from './volume.js';

const STORE = 'sandviz.settings.v1';
const TAB_STORE = 'sandviz.tab';
const qs = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- stato
const P = { ...DEFAULTS };
const snapshot = () => {
  const o = {};
  for (const k of PROFILE_KEYS) o[k] = P[k];
  return o;
};
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const k of Object.keys(DEFAULTS)) if (k in saved && typeof saved[k] === typeof DEFAULTS[k]) P[k] = saved[k];
  if (saved.custom && typeof saved.custom === 'object') P.custom = saved.custom;
} catch (_) { /* storage non disponibile */ }
if (!PROFILES[P.profile]) P.profile = 'custom';
if (!P.custom) P.custom = snapshot();

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE, JSON.stringify(P)); } catch (_) { /* ignora */ }
  }, 300);
}

const canvas = $('#gl');
let renderer;
try {
  renderer = new Renderer(canvas, MAXP);
} catch (e) {
  document.body.innerHTML = `<p style="padding:40px;font:16px system-ui;color:#eee">${e.message}</p>`;
  throw e;
}
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  window.sandvizFatal?.('La scheda video si è azzerata',
    'Il browser ha perso il contesto WebGL: il driver si è riavviato o la scheda video era sovraccarica (Volume 3D e raggi sono le parti più pesanti). Ricarica la pagina.');
});
const field = new Field();
field.setShape(P.shape);
// granelli simulati sulla GPU se possibile (CPU libera), altrimenti sulla CPU
const sand = (!qs.has('cpu') && GpuSand.create(renderer.gl, MAXP)) || new Sand(MAXP);
sand.setShape(P.shape);
sand.setCount(P.count);
// volume 3D: solo con la simulazione su GPU. Usa il doppio dei granelli (almeno 120k): li distribuisce nel cubo
const vol = sand.gpu ? Volume.create(renderer.gl, MAXP) : null;
const volCount = () => Math.min(MAXP, Math.max(120000, P.count * 2));
if (vol) vol.setCount(volCount());
const volumeOK = () => !!vol;
const audio = new AudioEngine();
audio.monitorLevel = P.monitor;
const analyzer = new Analyzer(audio);
const rig = new LightRig();
// per i test: debug.kick fissa l'impulso dei beat (gli effetti a tempo non si vedono in un fermo immagine)
const debug = { kick: null, steps: 1, beats: 0 };

// aspetto in uso: di solito coincide con P; la regia automatica lo cambia solo in modalità live,
// senza toccare le impostazioni salvate
const look = { medium: P.medium, shape: P.shape, theme: P.theme };
const inVolume = () => look.medium === 'volume' && !!vol;
const curField = () => (inVolume() ? vol : field);
const scatter = () => { if (inVolume()) vol.scatter(); else sand.scatter(); };
function setLook(o) {
  if (o.shape && o.shape !== look.shape) { look.shape = o.shape; field.setShape(o.shape); sand.setShape(o.shape); }
  if (o.medium && o.medium !== look.medium) { look.medium = o.medium; renderer.clearNext = true; }
  if (o.theme && o.theme !== look.theme) { look.theme = o.theme; document.body.classList.toggle('light', !!THEMES[o.theme]?.light); }
  refreshShowBar();
}

let frozen = false;
let panelOpen = false;
let showOn = false;
let shotPending = false;
let center = [0, 0], half = 100, dpr = 1;

const GROUPS = buildGroups({ P, field, calibrate, volumeOK });

// ---------------------------------------------------------------- aiuto
// Una scheda accanto al pannello, all'altezza del comando sotto il mouse (o con il focus): spiega che cosa
// cambia e che cosa succede ai due estremi. Non prende spazio nel pannello e non intercetta il mouse.
const helpEl = { box: $('#help'), t: $('#helpT'), v: $('#helpV'), w: $('#helpW'), m: $('#helpM'), d: $('#helpD'), e: $('#helpE') };
const ARROW_L = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ARROW_R = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dec = (v, d) => v.toFixed(d).replace('.', ',');
let helpSrc = null;      // funzione che produce il contenuto attuale
let helpAnchor = null;   // elemento accanto a cui sta la scheda
let helpDrag = false;    // durante il trascinamento di uno slider l'aiuto resta
let helpTimer = 0, helpShowT = 0;

function renderHelp() {
  if (!helpSrc) { helpEl.box.classList.remove('on'); return; }
  const h = helpSrc();
  helpEl.t.textContent = h.title;
  helpEl.v.textContent = h.value ?? '';
  helpEl.w.innerHTML = h.what || '';
  helpEl.m.textContent = h.changed || '';
  helpEl.d.textContent = h.desc || '';
  helpEl.d.classList.toggle('warn', !!h.warn);
  if (h.ends) {
    helpEl.e.innerHTML = `<div class="end">${ARROW_L}<span><b>${esc(h.ends[0][0])}</b> ${esc(h.ends[0][1])}</span></div>`
      + `<div class="end r"><span><b>${esc(h.ends[1][0])}</b> ${esc(h.ends[1][1])}</span>${ARROW_R}</div>`;
  } else {
    helpEl.e.innerHTML = h.note ? `<p class="help-note">${esc(h.note)}</p>` : '';
  }
  // il contenuto può crescere mentre è visibile (riga «Cambiato» durante il trascinamento): resta nello schermo
  if (helpEl.box.classList.contains('on')) placeHelp();
}
// in verticale allineata al comando, dentro lo schermo
function placeHelp() {
  if (!helpAnchor) return;
  const r = helpAnchor.getBoundingClientRect();
  const h = helpEl.box.offsetHeight;
  helpEl.box.style.top = Math.round(Math.max(12, Math.min(window.innerHeight - h - 12, r.top - 2))) + 'px';
}
// la scheda resta finché il comando è sotto il mouse, ha il focus da tastiera o si trascina il cursore.
// Dopo un clic il focus resta sul comando, ma portando il mouse sulla sabbia la scheda deve sparire.
const helpHeld = () => helpDrag || !!helpAnchor?.matches(':hover, :focus-visible') || !!helpAnchor?.querySelector(':focus-visible');
function setHelp(fn, anchor) {
  clearTimeout(helpTimer);
  clearTimeout(helpShowT);
  helpSrc = fn;
  if (anchor) helpAnchor = anchor;
  if (helpEl.box.classList.contains('on')) { renderHelp(); placeHelp(); return; }
  // breve attesa alla prima apparizione: attraversando il pannello col mouse non lampeggia
  helpShowT = setTimeout(() => {
    if (!helpHeld()) return;
    renderHelp();
    placeHelp();
    void helpEl.box.offsetHeight; // posizione fissata prima della comparsa: niente scivolamento
    helpEl.box.classList.add('on');
  }, 140);
}
function releaseHelp() {
  clearTimeout(helpTimer);
  helpTimer = setTimeout(() => {
    if (helpHeld()) return;
    clearTimeout(helpShowT);
    helpSrc = null;
    renderHelp();
  }, 260);
}
function bindHelp(el, fn) {
  el.addEventListener('pointerenter', () => setHelp(fn, el));
  el.addEventListener('pointerleave', releaseHelp);
  el.addEventListener('focusin', () => setHelp(fn, el));
  el.addEventListener('focusout', releaseHelp);
}
window.addEventListener('pointerup', () => { if (helpDrag) { helpDrag = false; releaseHelp(); } });
$('#pscroll').addEventListener('scroll', () => { if (helpSrc) placeHelp(); }, { passive: true });

function helpTabOf(g) {
  return () => {
    const n = modCount[g.id] || 0;
    return {
      title: g.title, value: n ? `${n} ${n === 1 ? 'valore cambiato' : 'valori cambiati'}` : '',
      what: `Questa scheda cambia <b>${STAGES[g.id]}</b>.`, desc: g.intro,
      note: 'Passa il mouse su un comando per vedere che cosa cambia e che cosa succede ai due estremi. Un pallino accanto a un comando vuol dire che il valore è cambiato.',
    };
  };
}
function helpCtl(it) {
  return () => {
    const off = it.enabled && !it.enabled();
    let value = '';
    if (it.type === 'range') value = it.fmt(P[it.key]);
    else if (it.type === 'seg') value = (it.options.find(([v]) => v === P[it.key]) || [0, ''])[1];
    else if (it.type === 'toggle') value = P[it.key] ? 'acceso' : 'spento';
    return {
      title: it.label, value,
      what: it.affects ? `Cambia <b>${esc(it.affects)}</b>.` : '',
      changed: TRACKED.has(it.key) && isMod(it.key)
        ? `Cambiato: ${refLabel(it.key)} è ${valText(it, refOf(it.key))}. ${it.type === 'range' ? 'Doppio clic sul cursore, o la freccia accanto al valore, per tornarci.' : 'La freccia accanto al nome lo riporta lì.'}`
        : '',
      desc: off ? it.off : it.desc, warn: off,
      ends: it.type === 'range' && it.ends ? [[it.fmt(it.min), it.ends[0]], [it.fmt(it.max), it.ends[1]]] : null,
    };
  };
}
function helpProfile(id) {
  return () => {
    const pr = PROFILES[id];
    const v = id === 'custom' ? customValues() : profileValues(id);
    const syncName = { 0: 'libero', 1: 'a ogni colpo', 2: 'ogni 2 colpi', 4: 'ogni 4 colpi' }[v.sync] || '';
    return {
      title: pr.name, value: id === P.profile ? (P.tweaked && id !== 'custom' ? 'attivo, ritoccato' : 'attivo') : '',
      what: 'Cambia <b>analisi, sabbia, scie e pulsazione</b>. Non tocca soglia, sensibilità, tema e forma.',
      desc: pr.desc,
      note: `Cambio di figura ${syncName} · reattività ${dec(v.adapt, 2)} · modi sovrapposti ${v.maxModes} · scossa ${dec(v.beat, 2)} · transizioni ${dec(v.morph, 2)} s`,
    };
  };
}
const helpLive = () => ({
  title: 'Modalità live', value: 'tasto L',
  what: 'Mostra <b>solo la sabbia</b>, a schermo intero.',
  desc: 'Per un DJ set o per ascoltare musica: nasconde pannello e informazioni, centra il piatto e lo ingrandisce, tiene acceso lo schermo. Muovendo il mouse compare una barra con livello, profili, temi e uscita.',
  note: 'In modalità live: ← → profilo, 1–5 tema, C forma, M materia, A regia automatica, Esc esce.',
});
const helpMonitor = () => ({
  title: 'Volume ascolto', value: Math.round(P.monitor * 100) + '%',
  what: 'Cambia <b>solo quello che senti dalle casse</b>.',
  desc: 'Vale per file e generatore di toni. L\'analisi riceve sempre il segnale pieno: il volume d\'ascolto non cambia la sabbia.',
});

// ---------------------------------------------------------------- comandi
const controlsEl = $('#controls');
const ctlRefs = {};
const extras = [];
const tabsEl = $('#tabs');
let curTab = 'source';
try { curTab = localStorage.getItem(TAB_STORE) || 'source'; } catch (_) { /* ignora */ }

function toSlider(it, v) {
  if (!it.log) return v;
  return Math.round((Math.log(v / it.min) / Math.log(it.max / it.min)) * 1000);
}
function fromSlider(it, s) {
  if (!it.log) return Number(s);
  return it.min * Math.pow(it.max / it.min, Number(s) / 1000);
}
// riempimento colorato dello slider fino al cursore
function fillRange(input) {
  const a = Number(input.min), b = Number(input.max);
  input.style.setProperty('--p', (((Number(input.value) - a) / (b - a)) * 100).toFixed(2) + '%');
}
document.addEventListener('input', (e) => { if (e.target.type === 'range') fillRange(e.target); });

const TAB_ICONS = {
  source: '<circle cx="7" cy="12" r="2.2"/><path d="M11.5 8.5a5 5 0 0 1 0 7M14.8 5.6a9 9 0 0 1 0 12.8M18.2 3a12.6 12.6 0 0 1 0 18" />',
  audio: '<path d="M3 12h1.5M7 8.5v7M10.5 5v14M14 9v6M17.5 7v10M21 12h-.5" />',
  analysis: '<path d="M4 20h16M6.5 17v-5M10.5 17V7M14.5 17v-8M18.5 17v-3" />',
  sand: '<circle cx="6" cy="7" r="1.3"/><circle cx="12" cy="5" r="1.3"/><circle cx="18" cy="8" r="1.3"/><circle cx="8.5" cy="12.5" r="1.3"/><circle cx="15" cy="13" r="1.3"/><path d="M3 19c3-2 6-2 9 0s6 2 9 0"/>',
  look: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.8"/>',
  lights: '<path d="M9 3.5h6l-1 5.5h-4z"/><path d="M10 9 6 20.5M14 9l4 11.5M12 9v11.5" opacity=".55"/>',
};
const CHEVRON = '<svg class="chev" viewBox="0 0 8 16" width="7" height="14" aria-hidden="true"><path d="M2 3l4 5-4 5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// la prima scheda (sorgente e profilo) è scritta in index.html; le altre vengono da schema.js
const SOURCE_TAB = {
  id: 'source', title: 'Sorgente',
  intro: 'Da dove arriva il suono e che genere di musica è. Il profilo regola insieme analisi, materia, scie e pulsazione per quel genere; i comandi delle altre schede lo ritoccano.',
};
const TABS = [SOURCE_TAB, ...GROUPS];
const ITEMS = {};            // chiave → comando
const TRACKED = new Set();   // chiavi seguite tra i «valori cambiati» (non le scelte di scena come tema e forma)
const track = [];            // { it, wrap, rst, tab }
const tabBtns = {}, paneResets = {}, advParts = {};
const modCount = {};
const RESET_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
const ADV_STORE = 'sandviz.adv';
let advOpen = {};
try { advOpen = JSON.parse(localStorage.getItem(ADV_STORE) || '{}'); } catch (_) { /* ignora */ }

function buildControls() {
  TABS.forEach((g, gi) => {
    if (gi > 0) tabsEl.insertAdjacentHTML('beforeend', CHEVRON);
    const tb = document.createElement('button');
    tb.dataset.tab = g.id;
    tb.innerHTML = `<span class="ic"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${TAB_ICONS[g.id]}</svg><i class="badge" aria-hidden="true"></i></span><span>${g.title}</span>`;
    tb.addEventListener('click', () => showTab(g.id));
    bindHelp(tb, helpTabOf(g));
    tabsEl.appendChild(tb);
    tabBtns[g.id] = tb;
  });

  for (const g of GROUPS) {
    const pane = document.createElement('section');
    pane.className = 'pane';
    pane.dataset.tab = g.id;
    if (g.live) pane.innerHTML = `<div class="live" id="live-${g.id}"><span class="pulse"></span><span class="txt"></span></div>`;
    let group = null, adv = null;
    for (const it of g.items) {
      const wrap = document.createElement('div');
      wrap.className = 'ctl ctl-' + it.type;
      const follow = it.key && !it.choice && it.type !== 'button';
      const rst = follow ? `<button type="button" class="rst">${RESET_ICON}</button>` : '';
      if (it.type === 'range') {
        wrap.innerHTML = `<div class="row"><label for="c-${it.key}">${it.label}</label>${rst}<output></output></div>
          <input type="range" id="c-${it.key}" min="${it.log ? 0 : it.min}" max="${it.log ? 1000 : it.max}" step="${it.log ? 1 : it.step}">`;
        const input = wrap.querySelector('input'), out = wrap.querySelector('output');
        input.addEventListener('input', () => setParam(it.key, fromSlider(it, input.value)));
        input.addEventListener('pointerdown', () => { helpDrag = true; setHelp(helpCtl(it), wrap); });
        // doppio clic: torna al valore di riferimento (del profilo o iniziale)
        input.addEventListener('dblclick', () => resetKey(it.key));
        ctlRefs[it.key] = () => { input.value = toSlider(it, P[it.key]); out.textContent = it.fmt(P[it.key]); fillRange(input); };
      } else if (it.type === 'seg') {
        wrap.innerHTML = `<div class="row"><span>${it.label}</span>${rst}</div><div class="seg${it.wrap ? ' wrap' : ''}" role="group" aria-label="${it.label}"></div>`;
        const seg = wrap.querySelector('.seg');
        const btns = it.options.map(([val, lab]) => {
          const b = document.createElement('button');
          b.innerHTML = (it.swatch ? `<i class="sw sw-${val}"></i>` : '') + `<span>${lab}</span>`;
          b.addEventListener('click', () => setParam(it.key, val));
          seg.appendChild(b);
          return [val, b];
        });
        ctlRefs[it.key] = () => btns.forEach(([val, b]) => { const on = P[it.key] === val; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      } else if (it.type === 'button') {
        wrap.innerHTML = '<button class="wide"></button>';
        const b = wrap.querySelector('button');
        b.textContent = it.label;
        b.addEventListener('click', it.action);
      } else if (it.type === 'toggle') {
        wrap.innerHTML = `<div class="row"><label class="toggle"><input type="checkbox" role="switch"><span>${it.label}</span></label>${rst}</div>`;
        const input = wrap.querySelector('input');
        input.addEventListener('change', () => setParam(it.key, input.checked));
        ctlRefs[it.key] = () => { input.checked = !!P[it.key]; };
      }
      let infoEl = null;
      if (it.info) {
        infoEl = document.createElement('p');
        infoEl.className = 'info';
        wrap.appendChild(infoEl);
      }
      if (it.off) {
        const o = document.createElement('p');
        o.className = 'offnote';
        o.textContent = it.off;
        wrap.appendChild(o);
      }
      if (it.info || it.enabled) extras.push({ it, wrap, infoEl });
      bindHelp(wrap, helpCtl(it));
      if (it.key) { wrap.dataset.key = it.key; ITEMS[it.key] = it; }
      if (follow) {
        const r = wrap.querySelector('.rst');
        r.addEventListener('click', () => resetKey(it.key));
        TRACKED.add(it.key);
        track.push({ it, wrap, rst: r, tab: g.id });
      }
      if (it.adv) {
        // rifiniture: in fondo alla scheda, chiuse finché non servono
        if (!adv) {
          adv = document.createElement('details');
          adv.className = 'adv';
          adv.open = !!advOpen[g.id];
          adv.innerHTML = '<summary><span>Avanzate</span><small></small><svg class="chev-d" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>';
          adv.addEventListener('toggle', () => {
            advOpen[g.id] = adv.open;
            try { localStorage.setItem(ADV_STORE, JSON.stringify(advOpen)); } catch (_) { /* ignora */ }
          });
          advParts[g.id] = { el: adv, sum: adv.querySelector('summary small'), keys: [] };
        }
        advParts[g.id].keys.push(it.key);
        adv.appendChild(wrap);
      } else {
        if (it.group && it.group !== group) {
          group = it.group;
          pane.insertAdjacentHTML('beforeend', `<h4 class="grp">${it.group}</h4>`);
        }
        pane.appendChild(wrap);
      }
    }
    if (adv) pane.appendChild(adv);
    const rb = document.createElement('button');
    rb.className = 'wide ghost small reset-tab';
    rb.addEventListener('click', () => resetTab(g));
    pane.appendChild(rb);
    paneResets[g.id] = rb;
    controlsEl.appendChild(pane);
  }
  if (!TABS.some((g) => g.id === curTab)) curTab = TABS[0].id;
  showTab(curTab);
}

// ---------------------------------------------------------------- valori cambiati
// Il riferimento di un comando è il valore del profilo di genere attivo (per ciò che il profilo regola)
// oppure il valore iniziale. Cambiato = diverso dal riferimento di più di mezzo passo dello slider.
const byProfile = (key) => P.profile !== 'custom' && !!PROFILES[P.profile]?.v && PROFILE_KEYS.includes(key);
const refOf = (key) => (byProfile(key) ? profileValues(P.profile)[key] : DEFAULTS[key]);
const refLabel = (key) => (byProfile(key) ? `il valore del profilo ${PROFILES[P.profile].name}` : 'il valore iniziale');
function near(it, a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b;
  if (it && it.log) return Math.abs(Math.log(a / b)) < 0.005;
  return Math.abs(a - b) <= ((it && it.step) || 1e-6) / 2 + 1e-9;
}
const isMod = (key) => !near(ITEMS[key], P[key], refOf(key));
function valText(it, v) {
  if (it.type === 'range') return it.fmt(v);
  if (it.type === 'seg') return (it.options.find(([o]) => o === v) || [0, String(v)])[1];
  if (it.type === 'toggle') return v ? 'acceso' : 'spento';
  return String(v);
}
function resetKey(key) {
  setParam(key, refOf(key));
}
function resetTab(g) {
  let n = 0;
  for (const it of g.items) if (TRACKED.has(it.key) && isMod(it.key)) { setParam(it.key, refOf(it.key), true); n++; }
  if (!n) return;
  save();
  toast(`«${g.title}»: ${n === 1 ? 'un valore è tornato' : `${n} valori sono tornati`} come prima`);
}
function refreshMods() {
  for (const g of TABS) modCount[g.id] = 0;
  const advMod = {};
  for (const t of track) {
    const m = isMod(t.it.key);
    t.wrap.classList.toggle('mod', m);
    if (!m) continue;
    modCount[t.tab]++;
    if (t.it.adv) advMod[t.tab] = (advMod[t.tab] || 0) + 1;
    const lab = `Torna a ${valText(t.it, refOf(t.it.key))} (${refLabel(t.it.key)})`;
    if (t.rst.title !== lab) { t.rst.title = lab; t.rst.setAttribute('aria-label', lab); }
  }
  for (const g of TABS) {
    const n = modCount[g.id], tb = tabBtns[g.id];
    if (!tb) continue;
    tb.querySelector('.badge').textContent = n ? String(n) : '';
    tb.classList.toggle('has-mod', n > 0);
    tb.setAttribute('aria-label', n ? `${g.title}, ${n} ${n === 1 ? 'valore cambiato' : 'valori cambiati'}` : g.title);
    const rb = paneResets[g.id];
    if (rb) {
      rb.disabled = !n;
      rb.textContent = !n ? 'Nessun valore cambiato' : n === 1 ? 'Ripristina il valore cambiato' : `Ripristina i ${n} valori cambiati`;
      rb.title = byProfile('morph') ? `Tornano ai valori del profilo ${PROFILES[P.profile].name}, o a quelli iniziali per ciò che il profilo non regola` : 'Tornano ai valori iniziali';
    }
  }
  for (const [id, a] of Object.entries(advParts)) {
    const k = advMod[id] || 0;
    a.sum.textContent = `${a.keys.length} rifiniture` + (k ? ` · ${k} ${k === 1 ? 'cambiata' : 'cambiate'}` : '');
    a.el.classList.toggle('has-mod', k > 0);
  }
  // un genere resta «ritoccato» solo finché qualcosa è diverso dai suoi valori
  if (P.profile !== 'custom' && PROFILES[P.profile]?.v) {
    const pv = profileValues(P.profile);
    const tw = PROFILE_KEYS.some((k) => !near(ITEMS[k], P[k], pv[k]));
    if (tw !== P.tweaked) { P.tweaked = tw; refreshProfiles(); }
  }
}

function showTab(id) {
  curTab = id;
  tabsEl.querySelectorAll('button').forEach((b) => { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  controlsEl.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.dataset.tab === id));
  try { localStorage.setItem(TAB_STORE, id); } catch (_) { /* ignora */ }
  liveT = 1; // aggiorna subito la riga «Adesso»
}

// comandi senza effetto con le impostazioni attuali e valori derivati
function refreshExtras() {
  for (const { it, wrap, infoEl } of extras) {
    if (it.enabled) wrap.classList.toggle('off', !it.enabled());
    if (infoEl) infoEl.textContent = it.info();
  }
}

// fromProfile: valori imposti da un profilo (non trasformano il profilo in «Personale»)
function setParam(key, val, silent, fromProfile) {
  P[key] = val;
  if (key === 'fLow' && P.fHigh < val * 2) { P.fHigh = Math.min(8000, val * 2); refresh('fHigh'); }
  if (key === 'fHigh' && P.fLow > val / 2) { P.fLow = Math.max(30, val / 2); refresh('fLow'); }
  if (key === 'shape' || key === 'medium' || key === 'theme') {
    // una scelta a mano durante la regia automatica la spegne: si riparte da quello che si vede
    if (autoActive() && !silent) {
      for (const k of ['medium', 'shape', 'theme']) if (k !== key) P[k] = look[k];
      P.auto = false;
      refreshShowBar();
      announceText('Regia automatica spenta', 'scelta a mano');
    }
    setLook({ [key]: val });
  }
  if (key === 'auto' && !val) setLook(P);
  if (key === 'count') { sand.setCount(val); if (vol) vol.setCount(volCount()); }
  if (key === 'hud') { document.body.classList.toggle('nohud', !val); layout(); }
  if (key === 'monitor') audio.setMonitor(val);
  if (key === 'trails') renderer.clearNext = true;
  if (key === 'theme') refreshShowBar();
  // regolazione a mano: con Personale attivo resta in Personale; con un genere attivo il genere resta
  // selezionato e diventa «ritoccato» (lo decide refreshMods), senza toccare Personale
  if (!fromProfile && PROFILE_KEYS.includes(key) && P.profile === 'custom') P.custom[key] = P[key];
  refresh(key);
  refreshExtras();
  refreshMods();
  if (helpSrc) renderHelp();
  if (!silent) save();
}

function refresh(key) {
  if (ctlRefs[key]) ctlRefs[key]();
}

// ---------------------------------------------------------------- profili
const profilesEl = $('#profiles');
const profBtns = {};
const thumbField = new Field();
thumbField.setShape('square');

// miniatura: la figura del profilo disegnata come sabbia sulle linee nodali
function drawThumb(c, mode) {
  const S = 80, G = thumbField.G;
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const g = thumbField.modeGrid(Math.min(mode, thumbField.modeCount() - 1));
  let seed = mode * 7919 + 13;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = g[Math.floor((y / S) * G) * G + Math.floor((x / S) * G)];
      seed = (seed * 16807) % 2147483647;
      const grain = seed / 2147483647;
      const a = Math.exp(-((u / 0.11) ** 2)) * (0.55 + 0.45 * grain);
      const i = (y * S + x) * 4;
      img.data[i] = 30 + (240 - 30) * a;
      img.data[i + 1] = 32 + (206 - 32) * a;
      img.data[i + 2] = 38 + (150 - 38) * a;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function customValues() {
  const o = {};
  for (const k of PROFILE_KEYS) o[k] = P.custom && k in P.custom ? P.custom[k] : DEFAULTS[k];
  return o;
}

function buildProfiles() {
  for (const [id, pr] of Object.entries(PROFILES)) {
    const b = document.createElement('button');
    b.className = 'prof';
    b.dataset.id = id;
    const c = document.createElement('canvas');
    drawThumb(c, pr.mode);
    b.appendChild(c);
    b.insertAdjacentHTML('beforeend', `<span><b>${pr.name}</b><small>${pr.tag}</small></span>`);
    b.addEventListener('click', () => applyProfile(id));
    bindHelp(b, helpProfile(id));
    profilesEl.appendChild(b);
    profBtns[id] = b;
  }
}

function refreshProfiles() {
  for (const [id, b] of Object.entries(profBtns)) {
    const on = id === P.profile, tw = on && P.tweaked && id !== 'custom';
    b.classList.toggle('on', on);
    b.classList.toggle('tweaked', tw);
    b.setAttribute('aria-pressed', on);
    b.querySelector('small').textContent = tw ? 'ritoccato' : PROFILES[id].tag;
  }
  document.querySelectorAll('#sbProfiles button').forEach((b) => {
    const on = b.dataset.id === P.profile;
    b.classList.toggle('on', on);
    b.classList.toggle('tweaked', on && P.tweaked && P.profile !== 'custom');
  });
}

function applyProfile(id, quiet) {
  if (!PROFILES[id]) return;
  if (P.profile === 'custom' && id !== 'custom') P.custom = snapshot();
  const vals = id === 'custom' ? customValues() : profileValues(id);
  P.profile = id;
  P.tweaked = false;
  for (const k of PROFILE_KEYS) setParam(k, vals[k], true, true);
  refreshProfiles();
  save();
  if (!quiet) {
    if (showOn) announce(id);
    else toast(`Profilo ${PROFILES[id].name}`);
  }
}

function stepProfile(d) {
  const ids = Object.keys(PROFILES);
  const i = Math.max(0, ids.indexOf(P.profile));
  applyProfile(ids[(i + d + ids.length) % ids.length]);
}

// ---------------------------------------------------------------- sorgenti
const micSelect = $('#micSelect');
const showMic = $('#showMic');
const player = $('#player');
const fileInput = $('#fileInput');
const panel = $('#panel');

function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', !!err);
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), err ? 6000 : 2600);
}

async function refreshMics() {
  try {
    const mics = await audio.listMics();
    for (const sel of [micSelect, showMic]) {
      const cur = sel.value;
      sel.innerHTML = '';
      for (const m of mics) {
        const o = document.createElement('option');
        o.value = m.deviceId;
        o.textContent = m.label || 'Microfono';
        sel.appendChild(o);
      }
      if (cur) sel.value = cur;
    }
  } catch (_) { /* nessun elenco */ }
}

function hideIntro() {
  $('#intro').classList.add('hidden');
}

function sourceChanged() {
  panel.dataset.src = audio.kind || '';
  document.querySelectorAll('.srcbtns button').forEach((b) => b.classList.toggle('on', b.dataset.src === audio.kind));
  $('#srcLabel').textContent = audio.kind ? audio.label : 'demo (nessuna sorgente)';
  $('#srcDot').classList.toggle('live', !!audio.kind);
  $('#sbLabel').textContent = audio.kind ? audio.label : 'nessuna sorgente';
  $('#show').classList.toggle('nosrc', !audio.kind);
  sweepT = 0;
}

async function startSource(kind) {
  try {
    if (kind === 'mic') {
      await audio.useMic(micSelect.value || undefined);
      await refreshMics();
      toast(showOn ? 'Ingresso attivo.' : 'Microfono attivo: fai un suono, fischia, canta o metti della musica.');
    } else if (kind === 'file') {
      fileInput.click();
      return;
    } else if (kind === 'display') {
      await audio.useDisplay();
      toast('Audio della scheda collegato.');
    } else if (kind === 'tone') {
      await audio.useTone(P.toneFreq);
      audio.setMonitor(P.monitor);
    }
    hideIntro();
    sourceChanged();
    if (showOn) announce(P.profile);
  } catch (e) {
    console.error(e);
    const msg = e && e.name === 'NotAllowedError'
      ? 'Permesso negato. Consenti l\'accesso dalla barra degli indirizzi e riprova.'
      : (e && e.message) || String(e);
    toast(msg, true);
    sourceChanged();
  }
}

async function startFile(file) {
  if (!file) return;
  try {
    await audio.useFile(file, player);
    audio.setMonitor(P.monitor);
    hideIntro();
    sourceChanged();
    toast('In riproduzione: ' + file.name);
  } catch (e) {
    console.error(e);
    toast('Impossibile riprodurre il file: ' + (e.message || e), true);
  }
}

fileInput.addEventListener('change', () => startFile(fileInput.files[0]));
document.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => startSource(b.dataset.start)));
document.querySelectorAll('.srcbtns button').forEach((b) => b.addEventListener('click', () => startSource(b.dataset.src)));
micSelect.addEventListener('change', () => { showMic.value = micSelect.value; if (audio.kind === 'mic') startSource('mic'); });
showMic.addEventListener('change', () => { micSelect.value = showMic.value; if (audio.kind === 'mic') startSource('mic'); });
$('#stopSrc').addEventListener('click', () => { audio.stop(); sourceChanged(); });
$('#introClose').addEventListener('click', hideIntro);

// trascina e rilascia
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  const f = e.dataTransfer.files[0];
  if (f) startFile(f);
});

// generatore di toni
const toneIt = { min: 20, max: 5000, log: true };
const toneInput = $('#toneFreq'), toneOut = $('#toneOut');
function setTone(f) {
  P.toneFreq = Math.max(20, Math.min(5000, f));
  toneInput.value = toSlider(toneIt, P.toneFreq);
  fillRange(toneInput);
  toneOut.textContent = hz(P.toneFreq);
  audio.setToneFreq(P.toneFreq);
  save();
}
toneInput.addEventListener('input', () => { $('#toneSweep').checked = false; setTone(fromSlider(toneIt, toneInput.value)); });
for (const f of [110, 220, 330, 440, 528, 660, 880, 1320]) {
  const b = document.createElement('button');
  b.textContent = f;
  b.addEventListener('click', () => { $('#toneSweep').checked = false; setTone(f); });
  $('#tonePresets').appendChild(b);
}
let sweepT = 0;

const monInput = $('#monitor'), monOut = $('#monOut');
monInput.addEventListener('input', () => { setParam('monitor', Number(monInput.value)); monOut.textContent = Math.round(P.monitor * 100) + '%'; });
bindHelp(monInput.closest('.ctl'), helpMonitor);

// ---------------------------------------------------------------- calibrazione soglia
// misura il livello per 2 s di (quasi) silenzio e mette la soglia 4 dB sopra il massimo
let calib = null;
function calibrate() {
  if (!audio.active) { toast('Avvia prima una sorgente (di solito il microfono).', true); return; }
  calib = { t0: performance.now(), max: -200 };
  toast('Calibrazione: resta in silenzio per 2 secondi…');
}
function calibStep(F) {
  if (!calib) return;
  if (F.levelDb > calib.max) calib.max = F.levelDb;
  if (performance.now() - calib.t0 >= 2000) {
    const g = Math.max(-90, Math.min(-20, Math.round(calib.max + 4)));
    calib = null;
    setParam('gate', g);
    toast(`Soglia di rumore impostata a ${g} dBFS`);
  }
}

// ---------------------------------------------------------------- modalità live
// Solo la sabbia, piatto centrato e grande. Lo schermo intero è un di più: se il browser lo nega
// la modalità funziona lo stesso nella finestra. Uscire dallo schermo intero (Esc) esce dalla modalità.
const showEl = $('#show');
const showBar = $('#showBar');
let wakeLock = null, idleTimer = 0, fsByShow = false;

function poke() {
  if (!showOn) return;
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(function hide() {
    if (showBar.matches(':hover') || showBar.contains(document.activeElement)) { idleTimer = setTimeout(hide, 1200); return; }
    document.body.classList.add('idle');
  }, 2600);
}

async function requestWake() {
  try { wakeLock = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (_) { wakeLock = null; }
}
function releaseWake() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}

function enterShow() {
  if (showOn) return;
  showOn = true;
  hideIntro();
  document.body.classList.add('show');
  showEl.setAttribute('aria-hidden', 'false');
  layout();
  fsByShow = !!document.fullscreenElement;
  // lo schermo intero richiede un gesto (clic o tasto): da ?live=1 si resta nella finestra
  const gesture = !navigator.userActivation || navigator.userActivation.isActive;
  if (gesture && !document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().then(() => { fsByShow = true; }).catch(() => {});
  }
  requestWake();
  sourceChanged();
  // regia già accesa da una sessione precedente: niente Inchiostro al buio
  if (P.auto && look.theme === 'ink') setLook({ theme: 'neon' });
  autoS.beats = 0; autoS.t = 0;
  refreshShowBar();
  poke();
  if (audio.kind) announce(P.profile);
}

function exitShow() {
  if (!showOn) return;
  showOn = false;
  clearTimeout(idleTimer);
  document.body.classList.remove('show', 'idle');
  showEl.setAttribute('aria-hidden', 'true');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  releaseWake();
  setLook(P); // la regia automatica cambia l'aspetto solo in modalità live
  layout();
}

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && showOn && fsByShow) exitShow();
  layout();
});
document.addEventListener('visibilitychange', () => { if (showOn && document.visibilityState === 'visible') requestWake(); });
window.addEventListener('pointermove', poke);
window.addEventListener('pointerdown', poke);

let announceTimer = 0;
function announce(id) {
  announceText(PROFILES[id].name, PROFILES[id].sub);
}
function announceText(title, sub) {
  if (!showOn) { toast(`${title}: ${sub}`); return; }
  const t = $('#showTitle');
  t.querySelector('.t').textContent = title;
  t.querySelector('.s').textContent = sub;
  t.classList.remove('on');
  void t.offsetWidth;
  t.classList.add('on');
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => t.classList.remove('on'), 1900);
}

function buildShowBar() {
  const pe = $('#sbProfiles'), te = $('#sbThemes');
  for (const [id, pr] of Object.entries(PROFILES)) {
    const b = document.createElement('button');
    b.dataset.id = id;
    b.textContent = pr.name;
    b.title = pr.sub;
    b.addEventListener('click', () => applyProfile(id));
    pe.appendChild(b);
  }
  Object.entries(THEMES).forEach(([id, th], i) => {
    const b = document.createElement('button');
    b.dataset.id = id;
    b.className = 'swb';
    b.title = `${th.name} (${i + 1})`;
    b.setAttribute('aria-label', th.name);
    b.innerHTML = `<i class="sw sw-${id}"></i>`;
    b.addEventListener('click', () => setParam('theme', id));
    te.appendChild(b);
  });
  $('#sbShape').addEventListener('click', () => cycle('shape', SHAPES));
  const me = $('#sbMedium');
  for (const [id, name] of MEDIA_NAMES) {
    const b = document.createElement('button');
    b.dataset.id = id;
    b.textContent = name;
    b.addEventListener('click', () => setParam('medium', id));
    me.appendChild(b);
  }
  $('#sbExit').addEventListener('click', exitShow);
  $('#sbAuto').addEventListener('click', toggleAuto);
  $('#showSrcExit').addEventListener('click', exitShow);
}
function refreshShowBar() {
  document.querySelectorAll('#sbMedium button').forEach((b) => b.classList.toggle('on', b.dataset.id === look.medium));
  const sh = $('#sbShape');
  if (sh) sh.title = `Forma: ${SHAPE_NAMES[look.shape]} (C)`;
  document.querySelectorAll('#sbThemes button').forEach((b) => b.classList.toggle('on', b.dataset.id === look.theme));
  const ab = $('#sbAuto');
  if (ab) { ab.classList.toggle('on', !!P.auto); ab.setAttribute('aria-pressed', !!P.auto); }
  document.querySelectorAll('#sbProfiles button').forEach((b) => b.classList.toggle('on', b.dataset.id === P.profile));
}
const sbFill = $('#sbFill'), sbGate = $('#sbGate'), sbDot = $('#sbDot');
function updateShowBar(F) {
  const lvl = F.live ? Math.min(1, Math.max(0, (F.levelDb + 90) / 90)) : 0;
  sbFill.style.width = (lvl * 100).toFixed(1) + '%';
  sbGate.style.left = Math.min(100, Math.max(0, ((P.gate + 90) / 90) * 100)).toFixed(1) + '%';
  sbDot.className = F.live ? (F.gated ? 'ok' : 'low') : '';
}

// ---------------------------------------------------------------- forma e materia
const SHAPES = ['square', 'circle', 'triangle'];
const SHAPE_NAMES = { square: 'quadrato', circle: 'cerchio', triangle: 'triangolo' };
const MEDIA = ['grains', 'liquid', 'volume'];
const MEDIA_NAMES = [['grains', 'Granelli'], ['liquid', 'Liquido'], ['volume', '3D']];
function cycle(key, list) {
  const i = list.indexOf(look[key]);
  setParam(key, list[(i + 1) % list.length]);
  if (!showOn) toast(key === 'shape' ? `Forma: ${SHAPE_NAMES[P[key]]}` : `Materia: ${MEDIA_NAMES.find(([v]) => v === P[key])[1]}`);
}

// ---------------------------------------------------------------- regia automatica
// Solo in modalità live e solo se accesa (tasto A o pulsante nella barra): ogni N battute, su un colpo
// di cassa, cambia materia, forma o tema. Non salva niente: uscendo dalla modalità live torna l'aspetto scelto.
const AUTO_THEMES = ['sand', 'neon', 'gold', 'spectrum']; // niente Inchiostro: sfondo chiaro, abbaglia al buio
const autoS = { beats: 0, t: 0 };
const autoActive = () => showOn && P.auto;
function autoMedia() {
  return MEDIA.filter((m) => m !== 'volume' || volumeOK());
}
function autoStep(dt, F) {
  autoS.t += dt;
  if (F.beat) autoS.beats++;
  const need = P.autoBars * 4;
  // con la cassa: sul colpo che chiude il blocco di battute; senza: a tempo (mezzo secondo per beat)
  const due = (F.beat && autoS.beats >= need) || (time - rig.lastBeat > 3 && autoS.t >= need * 0.5);
  if (due) autoChange();
}
function autoChange() {
  autoS.beats = 0; autoS.t = 0;
  const pick = (list, cur) => { const o = list.filter((x) => x !== cur); return o[Math.floor(Math.random() * o.length)]; };
  const next = { ...look };
  const r = Math.random();
  const media = autoMedia();
  if (r < 0.34 && media.length > 1) next.medium = pick(media, look.medium);
  else if (r < 0.67 && look.medium !== 'volume') next.shape = pick(SHAPES, look.shape);
  else next.theme = pick(AUTO_THEMES, look.theme);
  // ogni tanto cambiano due cose insieme
  if (Math.random() < 0.25) next.theme = pick(AUTO_THEMES, next.theme);
  setLook(next);
}
function toggleAuto() {
  if (!P.auto) {
    // si parte dall'aspetto attuale; se è Inchiostro si passa a un tema scuro
    autoS.beats = 0; autoS.t = 0;
    setParam('auto', true);
    if (look.theme === 'ink') setLook({ theme: 'neon' });
    announceText('Regia automatica', `cambia ogni ${P.autoBars} battute`);
  } else {
    setParam('auto', false);
    announceText('Regia automatica spenta', 'torna l\'aspetto scelto');
  }
  refreshShowBar();
}

// ---------------------------------------------------------------- azioni
function togglePanel(force) {
  panelOpen = force ?? !panelOpen;
  document.body.classList.toggle('panel-open', panelOpen);
  if (!panelOpen) { helpSrc = null; renderHelp(); }
  layout();
}
function toggleFreeze() {
  frozen = !frozen;
  $('#btnFreeze').classList.toggle('on', frozen);
  toast(frozen ? 'Sabbia bloccata' : 'Sabbia libera');
}
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
$('#panelToggle').addEventListener('click', () => togglePanel());
$('#btnScatter').addEventListener('click', scatter);
$('#btnFreeze').addEventListener('click', toggleFreeze);
$('#btnShot').addEventListener('click', () => { shotPending = true; });
$('#btnFull').addEventListener('click', fullscreen);
$('#btnLive').addEventListener('click', enterShow);
$('#introLive').addEventListener('click', enterShow);
bindHelp($('#btnLive'), helpLive);
$('#btnReset').addEventListener('click', () => {
  for (const k of Object.keys(DEFAULTS)) if (!['toneFreq', 'monitor', 'profile', 'tweaked'].includes(k)) setParam(k, DEFAULTS[k], true, true);
  P.profile = 'custom';
  P.tweaked = false;
  P.custom = snapshot();
  refreshProfiles();
  refreshMods(); // il riferimento è cambiato (da un genere ai valori iniziali)
  save();
  toast('Impostazioni ripristinate');
});

const themeKeys = Object.keys(THEMES);
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea') && e.key !== 'Escape') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  poke();
  if (k === 'escape') { if (showOn) exitShow(); else hideIntro(); }
  else if (k === 'l') { if (showOn) exitShow(); else enterShow(); }
  else if (k === 'h') { if (!showOn) togglePanel(); }
  else if (k === 'f') { if (showOn) exitShow(); else fullscreen(); }
  else if (k === ' ') { e.preventDefault(); toggleFreeze(); }
  else if (k === 'r') scatter();
  else if (k === 's') shotPending = true;
  else if (k === 'c') cycle('shape', SHAPES);
  else if (k === 'm') cycle('medium', MEDIA);
  else if (k === 'a') { if (showOn) toggleAuto(); }
  else if (k === 'i') { if (!showOn) setParam('hud', !P.hud); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); stepProfile(e.key === 'ArrowRight' ? 1 : -1); }
  else if (k >= '1' && k <= String(themeKeys.length)) setParam('theme', themeKeys[Number(k) - 1]);
});

// ---------------------------------------------------------------- layout
const spec = $('#spec');
const sctx = spec.getContext('2d');

const PANEL_W = 360; // come --panel-w in style.css
function layout() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth, H = window.innerHeight;
  renderer.resize(Math.floor(W * dpr), Math.floor(H * dpr));
  if (showOn) {
    // modalità live: piatto centrato, quasi a tutta altezza
    half = Math.min(W * 0.49, H * 0.47) * dpr;
    center = [(W / 2) * dpr, (H / 2) * dpr];
    return;
  }
  const panelW = panelOpen && W > 900 ? PANEL_W : 0;
  const specH = P.hud ? 84 : 0;
  const availW = W - panelW;
  const availH = H - specH;
  const halfCss = Math.min(availW * 0.46, availH * 0.44);
  half = halfCss * dpr;
  // se c'è spazio, sposta il piatto a destra quanto basta a non coprire l'HUD in alto a sinistra
  const hudW = P.hud ? 270 : 0;
  const cx = Math.max(availW / 2, Math.min(hudW + halfCss, availW - halfCss - 24));
  // coordinate GL: origine in basso a sinistra
  center = [cx * dpr, (H - availH / 2) * dpr];
  spec.style.width = availW + 'px';
  spec.width = Math.floor(availW * dpr);
  spec.height = Math.floor(84 * dpr);
}
window.addEventListener('resize', layout);

// ---------------------------------------------------------------- spettro
function drawSpectrum(F, K) {
  const w = spec.width, h = spec.height;
  sctx.clearRect(0, 0, w, h);
  const fMin = 30, fMax = 12000, L = Math.log(fMax / fMin);
  const xOf = (f) => (Math.log(f / fMin) / L) * w;
  const pad = 6 * dpr;
  const top = 14 * dpr, base = h - 16 * dpr;
  const light = document.body.classList.contains('light');
  const ink = light ? '30,26,20' : '255,255,255';
  const accent = light ? '176,110,30' : '232,180,106';

  // banda dei modi
  const x0 = xOf(P.fLow), x1 = xOf(P.fHigh);
  sctx.fillStyle = `rgba(${ink},0.04)`;
  sctx.fillRect(x0, top, x1 - x0, base - top);

  // spettro
  if (F.live && analyzer.db) {
    const db = analyzer.db, binHz = audio.ctx.sampleRate / audio.analyser.fftSize;
    sctx.beginPath();
    sctx.moveTo(0, base);
    const step = 2 * dpr;
    for (let x = 0; x <= w; x += step) {
      const f0 = fMin * Math.exp((x / w) * L), f1 = fMin * Math.exp(((x + step) / w) * L);
      const b0 = Math.max(1, Math.floor(f0 / binHz)), b1 = Math.max(b0, Math.min(db.length - 1, Math.floor(f1 / binHz)));
      let m = -200;
      for (let b = b0; b <= b1; b++) if (db[b] > m) m = db[b];
      const t = Math.min(1, Math.max(0, (m + P.gain + 105) / 85));
      sctx.lineTo(x, base - t * (base - top));
    }
    sctx.lineTo(w, base);
    sctx.closePath();
    const gr = sctx.createLinearGradient(0, top, 0, base);
    gr.addColorStop(0, `rgba(${ink},0.55)`);
    gr.addColorStop(1, `rgba(${ink},0.04)`);
    sctx.fillStyle = gr;
    sctx.fill();
  }

  // modi: tacche di tutte le bande, evidenziate quelle attive
  const W = analyzer.w;
  for (let k = 0; k < K; k++) {
    const x = xOf(analyzer.bandFreq(k, P, K));
    const wk = W[k];
    sctx.fillStyle = `rgba(${ink},0.2)`;
    sctx.fillRect(x, base + 3 * dpr, 1, 4 * dpr);
    if (wk > 0.02) {
      sctx.fillStyle = `rgba(${accent},${Math.min(1, wk)})`;
      sctx.fillRect(x - dpr, top + (1 - Math.min(1, wk)) * (base - top), 2 * dpr, Math.min(1, wk) * (base - top));
    }
  }

  // etichette
  sctx.font = `${10 * dpr}px system-ui, sans-serif`;
  sctx.fillStyle = `rgba(${ink},0.4)`;
  sctx.textBaseline = 'bottom';
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = xOf(f);
    sctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x + 3 * dpr, h - pad * 0.2);
  }
  if (F.freq > 0 && F.gated) {
    const x = xOf(F.freq);
    sctx.fillStyle = `rgba(${accent},0.9)`;
    sctx.beginPath();
    sctx.moveTo(x, top - 2 * dpr);
    sctx.lineTo(x - 4 * dpr, top - 9 * dpr);
    sctx.lineTo(x + 4 * dpr, top - 9 * dpr);
    sctx.fill();
  }
}

// ---------------------------------------------------------------- HUD
const hudEls = {
  freq: $('#freq'), note: $('#note'), mode: $('#mode'), fill: $('#meterFill'), gate: $('#meterGate'), fps: $('#fps'), drive: $('#drive'),
};
let hudT = 0, fpsFrames = 0, fpsT = 0, fps = 0;
function updateHud(F, dt, realDt) {
  // fps sul tempo reale (dt è limitato a 0,05 s e nasconderebbe gli scatti)
  fpsFrames++; fpsT += realDt;
  if (fpsT > 0.5) {
    fps = fpsFrames / fpsT; fpsFrames = 0; fpsT = 0;
    // fps · millisecondi di calcolo per frame · pausa massima tra frame (ultimi 2 s)
    hudEls.fps.textContent = `${Math.round(fps)} fps · ${jsMs.toFixed(1)} ms · max ${Math.round(maxGap)} ms`;
    hudEls.fps.title = 'fotogrammi al secondo · tempo di calcolo JavaScript per fotogramma · pausa più lunga tra due fotogrammi negli ultimi 2 s';
  }
  const lvl = F.live ? Math.min(1, Math.max(0, (F.levelDb + 90) / 90)) : 0;
  hudEls.fill.style.width = (lvl * 100).toFixed(1) + '%';
  const below = F.live && !F.gated;
  if (below !== hudEls.below) {
    hudEls.below = below;
    document.getElementById('hud').classList.toggle('below', below);
  }
  hudEls.gate.style.left = Math.min(100, Math.max(0, ((P.gate + 90) / 90) * 100)).toFixed(1) + '%';
  hudT += dt;
  if (hudT < 0.1) return;
  hudT = 0;
  if (F.freq > 0) {
    hudEls.freq.textContent = F.freq >= 1000 ? (F.freq / 1000).toFixed(2) + 'k' : F.freq.toFixed(1);
    hudEls.freq.nextElementSibling.textContent = 'Hz';
  }
  if (F.note) {
    const c = F.note.cents;
    hudEls.note.textContent = `${F.note.it} (${F.note.en}) ${c >= 0 ? '+' : ''}${c}¢`;
  }
  hudEls.mode.textContent = F.dom >= 0 ? curField().modeLabel(F.dom) : '—';
  // energia che scuote la sabbia (0% = ferma): distingue "soglia/volume" da "figura che non cambia"
  hudEls.drive.textContent = F.live ? Math.round(Math.pow(F.energy, 1.2) * 100) + '%' : 'demo';
}

// riga «Adesso» della scheda aperta: mostra dal vivo la grandezza su cui agiscono i comandi
let liveT = 0;
function updateLive(F, dt) {
  liveT += dt;
  if (!panelOpen || showOn || liveT < 0.15) return;
  liveT = 0;
  const el = document.querySelector(`#live-${curTab} .txt`);
  if (!el) return;
  const pct = (v) => Math.round(v * 100) + '%';
  const energy = pct(Math.pow(F.energy, 1.2));
  let html;
  if (!F.live) {
    html = curTab === 'source'
      ? 'Nessuna sorgente attiva: è in corso la demo. Scegli qui sotto da dove arriva il suono.'
      : 'Nessuna sorgente attiva: è in corso la demo, le figure cambiano da sole.';
  } else if (curTab === 'source') {
    html = `Livello <b>${Math.round(F.levelDb)} dB</b> · `
      + (F.gated ? 'il suono arriva' : '<span class="warn">sotto soglia: alza la sensibilità nella scheda Audio</span>');
  } else if (curTab === 'audio') {
    html = `Livello <b>${Math.round(F.levelDb)} dB</b> · soglia ${P.gate} dB · energia <b>${energy}</b>`
      + (F.gated ? '' : '<br><span class="warn">Sotto soglia: la sabbia resta ferma.</span>');
  } else if (curTab === 'analysis') {
    const f = F.freq > 0 ? `${hz(F.freq)}${F.note ? ' (' + F.note.it + ')' : ''}` : '—';
    html = `Modo <b>${F.dom >= 0 ? curField().modeLabel(F.dom) : '—'}</b> · ${P.mapping === 'pitch' ? 'nota' : 'picco'} <b>${f}</b>`
      + (F.gated ? '' : '<br><span class="warn">Sotto soglia: la figura non cambia.</span>');
  } else if (curTab === 'lights') {
    html = rig.iv.length >= 3 && time - rig.lastBeat < 2
      ? `Tempo stimato <b>${rig.bpm} BPM</b> · le luci fanno un passo a ogni beat`
      : 'Nessun beat da 2 s: le luci si muovono da sole, lente.';
  } else {
    html = `Energia <b>${energy}</b>` + (F.energy < 0.02 ? ' · la sabbia è ferma' : '');
  }
  el.parentElement.classList.toggle('idle', !F.live || !F.gated);
  if (html !== el.dataset.h) { el.dataset.h = html; el.innerHTML = html; }
}
// il pallino della riga «Adesso» lampeggia sui beat
function beatDot(F) {
  if (!F.beat || !panelOpen || showOn) return;
  const d = document.querySelector(`#live-${curTab} .pulse`);
  if (!d) return;
  d.classList.remove('hit');
  void d.offsetWidth;
  d.classList.add('hit');
}

// ---------------------------------------------------------------- ciclo principale
const active = [];
const fx = {};
const liquid = { slope: 0, visc: 0, spin: 0 };
let last = performance.now(), time = 0;
let lastF = null;

let jsMs = 0, maxGap = 0, gapT = 0, specSkip = false, barT = 0;
const perf = { analysis: 0, field: 0, sim: 0, render: 0, hud: 0 };
let frames = 0;
function frameBody(now) {
  frames++;
  const t0 = performance.now();
  const gap = now - last;
  const dt = Math.min(0.05, Math.max(0.001, gap / 1000));
  last = now;
  // pausa più lunga tra due frame negli ultimi 2 s (per diagnosticare gli scatti)
  gapT += dt;
  if (gapT > 2) { gapT = 0; maxGap = gap; } else if (gap > maxGap) maxGap = gap;
  time += dt;

  if (audio.kind === 'tone' && $('#toneSweep').checked) {
    sweepT += dt;
    const ph = (sweepT / 40) % 2; // 40 s a salire, 40 a scendere
    const t = ph < 1 ? ph : 2 - ph;
    setTone(P.fLow * Math.pow(P.fHigh / P.fLow, t));
  }

  const vmode = inVolume();
  const K = Math.min(P.complexity, curField().modeCount());
  let tA = performance.now();
  const F = analyzer.update(dt, P, K);
  perf.analysis += (performance.now() - tA - perf.analysis) * 0.05;
  if (debug.beats > 0 && !F.beat) { F.beat = true; debug.beats--; } // colpi finti per i test
  lastF = F;
  calibStep(F);

  // al massimo 5 modi nel campo (durante le transizioni i pesi in uscita sono tanti e piccoli)
  active.length = 0;
  for (let k = 0; k < K; k++) if (F.weights[k] > 0.03) active.push({ k, w: F.weights[k] });
  if (active.length > 5) { active.sort((a, b) => b.w - a.w); active.length = 5; }
  tA = performance.now();
  if (vmode) vol.compute(active); else field.compute(active);
  perf.field += (performance.now() - tA - perf.field) * 0.05;

  const drive = Math.pow(F.energy, 1.2);
  tA = performance.now();
  if (vmode) {
    if (!frozen) for (let i = 0; i < (debug.steps || 1); i++) vol.step(dt, drive, F.kick, P);
    vol.animate(dt, debug.kick ?? F.kick, P);
  } else if (!frozen && look.medium !== 'liquid') for (let i = 0; i < (debug.steps || 1); i++) sand.step(dt, field, drive, F.kick, P);
  perf.sim += (performance.now() - tA - perf.sim) * 0.05;
  tA = performance.now();

  // pulsazione: il piatto si ingrandisce per un attimo sui colpi
  const kick = debug.kick ?? F.kick;
  const zoom = 1 + (P.pulse || 0) * kick * 0.045;
  if (showOn && P.auto) autoStep(dt, F);
  rig.update(dt, F, time, look.theme, F.hue);
  fx.rays = P.rays; fx.lights = P.lights; fx.flash = P.flash; fx.rim = P.rim; fx.plate = P.plate;
  // fasi e tempo passati agli shader restano piccoli: in float32, dopo ore, sin/cos e fract perderebbero
  // precisione. I periodi sono scelti in modo che il giro sia invisibile (bordo: 16 passi; tempo: 3600 s).
  fx.kick = kick; fx.rimPhase = rig.rimPhase % 16; fx.lpos = rig.pos; fx.lcol = rig.col;
  if (look.medium === 'liquid') {
    // pendenza massima 0,35…1,8 normalizzata sul modo attuale: gli anelli si vedono anche con figure semplici.
    // L'onda «respira» a tempo (massima sui colpi) senza mai appiattirsi del tutto: niente sfarfallio.
    const osc = 0.45 + 0.55 * Math.abs(Math.cos(Math.PI * rig.wave));
    const amp = Math.min(1.8, 0.35 + 0.7 * drive * P.agitation + 0.5 * kick * P.beat);
    liquid.slope = (frozen ? 0.6 : amp * osc) / Math.max(0.5, field.gmax);
    liquid.visc = P.viscosity;
    liquid.spin = (rig.phase * 0.785) % (2 * Math.PI);
  }
  renderer.render({
    count: sand.count, buf: sand.buf, gpu: sand.gpu ? sand : null, center, half: half * zoom, dpr,
    theme: look.theme, shape: look.shape, grain: P.grain, trails: P.trails, bloom: P.bloom, waves: P.waves,
    level: Math.min(1, F.energy + kick * 0.5), hue: F.hue, time: time % 3600, fieldTex: field.tex, fx,
    medium: vmode ? 'volume' : look.medium === 'volume' ? 'grains' : look.medium, fieldData: field.data, liquid,
    vol: vmode ? vol : null, slice: P.slice,
  });
  perf.render += (performance.now() - tA - perf.render) * 0.05;
  if (shotPending) {
    shotPending = false;
    canvas.toBlob((b) => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `sandviz-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }

  tA = performance.now();
  if (showOn) {
    barT += dt;
    if (barT > 0.06 && !document.body.classList.contains('idle')) { barT = 0; updateShowBar(F); }
  } else if (P.hud) {
    // lo spettro basta a ~30 fps
    specSkip = !specSkip;
    if (specSkip || fps < 40) drawSpectrum(F, K);
    updateHud(F, dt, Math.min(gap, 5000) / 1000);
  }
  updateLive(F, dt);
  beatDot(F);
  perf.hud += (performance.now() - tA - perf.hud) * 0.05;
  jsMs += (performance.now() - t0 - jsMs) * 0.05;
}
// un errore in un fotogramma non deve congelare la proiezione: si scrive in console e si va avanti.
// Se si ripete per 120 fotogrammi di fila (2 s a 60 fps), lo si mostra sullo schermo.
let frameErrRun = 0;
function frame(now) {
  try {
    frameBody(now);
    frameErrRun = 0;
  } catch (e) {
    if (frameErrRun === 0) console.error(e);
    if (++frameErrRun === 120) window.sandvizFatal?.('Sandviz si è bloccato', `${e.message}\n${e.stack || ''}`);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- avvio
buildControls();
buildProfiles();
buildShowBar();
for (const k of Object.keys(ctlRefs)) refresh(k);
refreshExtras();
refreshMods();
refreshProfiles();
refreshShowBar();
renderHelp();
document.body.classList.toggle('nohud', !P.hud);
document.body.classList.toggle('light', !!THEMES[look.theme]?.light);
toneInput.value = toSlider(toneIt, P.toneFreq);
toneOut.textContent = hz(P.toneFreq);
monInput.value = P.monitor;
monOut.textContent = Math.round(P.monitor * 100) + '%';
document.querySelectorAll('input[type="range"]').forEach(fillRange);
if (window.innerWidth > 1100 && !qs.has('nopanel')) panelOpen = true;
document.body.classList.toggle('panel-open', panelOpen);
layout();
sourceChanged();
refreshMics();
navigator.mediaDevices?.addEventListener?.('devicechange', refreshMics);
requestAnimationFrame(frame);

// parametri URL utili per i test: ?profile=techno&theme=neon&shape=circle&source=tone&freq=440&live=1
// il profilo per primo, così i singoli parametri lo possono ritoccare
if (qs.has('profile')) applyProfile(qs.get('profile'), true);
for (const k of Object.keys(DEFAULTS)) {
  if (!qs.has(k) || k === 'profile' || k === 'tweaked') continue;
  const v = qs.get(k), d = DEFAULTS[k];
  setParam(k, typeof d === 'number' ? Number(v) : typeof d === 'boolean' ? v === '1' || v === 'true' : v, true);
}
refreshExtras();
if (qs.has('freq')) setTone(Number(qs.get('freq')));
if (qs.has('source')) startSource(qs.get('source'));
if (qs.has('live')) enterShow();

// accesso da console / test automatici
window.sandviz = {
  P, audio, analyzer, field, sand, renderer, rig, debug,
  start: startSource, set: setParam, tab: showTab, tone: setTone, scatter, calibrate, vol, look,
  auto: () => toggleAuto(), autoNext: () => autoChange(),
  profile: applyProfile, live: enterShow, exitLive: exitShow,
  // simula una serata già lunga: porta avanti orologio, fasi delle luci e camera del volume
  skip(s) {
    time += s; rig.lastBeat += s;
    const beats = s / rig.period;
    rig.phase += beats; rig.target += beats; rig.wave += beats; rig.drift += s / 420;
    if (vol) { vol.t += s; vol.yaw += s * 0.11; }
  },
  stats() {
    const F = lastF || {};
    return {
      kind: audio.kind, live: !!F.live, levelDb: F.levelDb, gate: P.gate, gated: F.gated, energy: F.energy, kick: F.kick,
      freq: F.freq, dom: F.dom, mode: F.dom >= 0 ? curField().modeLabel(F.dom) : null, medium: look.medium, beats: analyzer.beats, bpm: rig.bpm, profile: P.profile, show: showOn,
      meanA: inVolume() ? vol.meanA() : sand.meanA(field), fps, frames, jsMs, maxGap, perf: { ...perf }, gpuSim: !!sand.gpu, floatOK: renderer.floatOK, count: sand.count,
    };
  },
};
