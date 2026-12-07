// Valori iniziali e profili musicali. Senza DOM: lo importano sia l'app sia il banco di prova offline.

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

// Le chiavi che un profilo può cambiare. Restano fuori la calibrazione della stanza (sensibilità, soglia,
// auto-livello), il tema, la forma e le prestazioni: cambiando genere a metà serata la sabbia
// non deve finire sotto soglia né cambiare aspetto.
export const PROFILE_KEYS = [
  'mapping', 'fLow', 'fHigh', 'complexity', 'maxModes', 'sharp', 'morph', 'tilt', 'adapt', 'sync',
  'agitation', 'pull', 'beat', 'trails', 'pulse',
];

// Profili per genere, tarati sul banco di prova offline con brani sintetici (casse e cambi d'accordo noti).
// Criteri: 0,5–2 cambi di figura per battuta, cambi sul beat, risposta ai cambi d'accordo, figura leggibile.
// «custom» (Personale) non ha valori fissi: sono le impostazioni regolate a mano.
// mode: la figura (modo del piatto quadrato) disegnata nella miniatura.
export const PROFILES = {
  custom: {
    name: 'Personale', sub: 'le tue regolazioni', tag: 'a mano', mode: 12,
    desc: 'Le tue regolazioni: quello che cambi a mano mentre è attivo Personale resta qui. Se ritocchi un comando con un profilo di genere attivo, quel profilo resta selezionato e diventa «ritoccato»: Personale non cambia.',
  },
  techno: {
    name: 'Techno', sub: 'cassa dritta, 125–140 BPM', tag: '125–140 BPM', mode: 27,
    desc: 'Loop ripetuti e cassa in 4/4: una figura alla volta, molto netta, che cambia sul colpo di cassa. Scossa forte a ogni battito.',
    v: { sync: 1, morph: 0.12, adapt: 1.05, maxModes: 1, sharp: 4, tilt: 4, agitation: 1.2, pull: 1.4, beat: 1.6, trails: 0.3, pulse: 0.5 },
  },
  house: {
    name: 'House', sub: 'groove e accordi, 118–128 BPM', tag: '118–128 BPM', mode: 20,
    desc: 'Accordi e voce sopra la cassa: due figure sovrapposte che cambiano ogni due colpi, seguendo gli accordi.',
    v: { sync: 2, morph: 0.15, adapt: 0.9, maxModes: 2, sharp: 3, tilt: 3, agitation: 1.1, pull: 1.2, beat: 1.0, trails: 0.25, pulse: 0.4 },
  },
  dnb: {
    name: 'Drum & bass', sub: 'breakbeat, 160–180 BPM', tag: '160–180 BPM', mode: 41,
    desc: 'Ritmo spezzato e veloce con bassi pesanti: cambi su ogni cassa, più peso agli acuti per non restare sul basso, scossa molto forte.',
    v: { sync: 1, morph: 0.1, adapt: 1.1, maxModes: 2, sharp: 3, tilt: 4.5, agitation: 1.4, pull: 1.4, beat: 1.8, trails: 0.2, pulse: 0.6 },
  },
  hiphop: {
    name: 'Hip hop', sub: 'boom bap e R&B, 80–100 BPM', tag: '80–100 BPM', mode: 16,
    desc: 'Groove lento con voce in primo piano: cambi ogni due colpi, transizioni morbide, scossa marcata su cassa e rullante.',
    v: { sync: 2, morph: 0.2, adapt: 1.0, maxModes: 2, sharp: 3, tilt: 3, agitation: 1.1, pull: 1.2, beat: 1.2, trails: 0.2, pulse: 0.5 },
  },
  pop: {
    name: 'Pop / Rock', sub: 'band e voce', tag: 'band e voce', mode: 33,
    desc: 'Accordi che cambiano spesso e melodia cantata: due figure sovrapposte, cambi ogni due colpi, scossa moderata.',
    v: { sync: 2, morph: 0.2, adapt: 0.8, maxModes: 2, sharp: 3, tilt: 3.5, agitation: 1.1, pull: 1.1, beat: 0.9, trails: 0.1, pulse: 0.3 },
  },
  ambient: {
    name: 'Ambient', sub: 'pad lenti, senza cassa', tag: 'senza cassa', mode: 9,
    desc: 'Suoni lunghi e senza ritmo: fino a tre figure che si fondono lentamente, sabbia calma, scie lunghe. Cambia ogni pochi secondi.',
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
