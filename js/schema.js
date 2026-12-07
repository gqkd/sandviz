// Comandi del pannello e testi d'aiuto, divisi nelle tappe della catena dal suono all'immagine:
// Sorgente (in index.html) → Audio (quanto entra) → Analisi (quale figura) → Materia (che cosa vibra e come
// si muove) → Aspetto (come si vede) → Luci (luci di scena).
//
// Ogni comando: label, affects (cosa cambia, una riga), desc (cosa si vede muovendolo),
// ends (significato dei due estremi), info (valore derivato dal vivo), enabled/off (quando non ha effetto).
// Ordine nel pannello: group (titolo del gruppo, i comandi dello stesso gruppo stanno vicini),
// adv (comando di rifinitura, sta in «Avanzate», chiuso), choice (scelta di scena, come tema e forma:
// non conta tra i «valori cambiati»).
// I testi sono verificati sul codice di analysis.js, sim.js, gpusim.js e render.js.

import { MAXP } from './params.js';
import { THEMES } from './render.js';
import { noteOf } from './analysis.js';

export const hz = (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 2).replace('.', ',') + ' kHz' : Math.round(v) + ' Hz');
export const num = (v, d) => v.toFixed(d).replace('.', ',');

export const STAGES = {
  source: 'da dove arriva il suono e che musica è',
  audio: 'quando e quanto si muove la sabbia',
  analysis: 'quale figura appare',
  sand: 'che cosa vibra e come si muove',
  look: 'solo come si vede',
  lights: 'le luci di scena attorno alla figura',
};

export function buildGroups({ P, field, calibrate, volumeOK }) {
  const spectrumOnly = () => P.mapping === 'spectrum';
  const ONLY_SPECTRUM = 'Senza effetto con «Nota dominante»: vale solo con Spettro.';
  const dark = () => !THEMES[P.theme]?.light;
  const notLiquid = () => P.medium !== 'liquid';
  const notVolume = () => P.medium !== 'volume';
  const grainsOnly = () => P.medium === 'grains';
  const OFF_LIGHT = 'Senza effetto con il tema Inchiostro: le luci di scena servono sui temi scuri.';
  return [
    {
      id: 'audio', title: 'Audio', live: true,
      intro: 'Quanto è forte il segnale e quando la sabbia si muove. Qui non si sceglie la figura: si decide se e quanto il suono scuote il piatto.',
      items: [
        {
          key: 'gain', type: 'range', label: 'Sensibilità', min: -12, max: 36, step: 1, fmt: (v) => (v > 0 ? '+' : '') + v + ' dB',
          affects: 'il livello misurato, prima della soglia',
          ends: ['microfono forte o vicino', 'microfono piano o lontano'],
          desc: 'Amplifica il livello misurato. Alzala se l\'indicatore resta sotto la soglia anche quando suona qualcosa. Non cambia la figura; con Auto-livello spento aumenta anche l\'agitazione.',
        },
        {
          key: 'gate', type: 'range', label: 'Soglia di rumore', min: -90, max: -20, step: 1, fmt: (v) => v + ' dBFS',
          affects: 'sotto quale livello si ferma tutto',
          ends: ['reagisce anche ai rumori', 'serve un suono forte'],
          desc: 'Sotto questo livello si ferma tutto: sabbia, cambio di figura e beat. Mettila appena sopra il rumore della stanza. Sull\'indicatore di livello in alto a sinistra è la lineetta verticale.',
        },
        {
          type: 'button', label: 'Calibra sul silenzio (2 s)', action: () => calibrate(),
          affects: 'la soglia di rumore',
          desc: 'Resta in silenzio per 2 secondi: misura il rumore di fondo e mette la soglia 4 dB sopra. Da fare all\'inizio, nella stanza dove suonerai.',
        },
        {
          key: 'autoLevel', type: 'toggle', label: 'Auto-livello',
          affects: 'come il volume diventa energia',
          desc: 'Acceso: l\'energia si misura rispetto ai picchi degli ultimi secondi, così un brano piano agita la sabbia quanto uno forte. Spento: conta il volume assoluto sopra la soglia, e a volume basso la sabbia si muove poco.',
        },
      ],
    },
    {
      id: 'analysis', title: 'Analisi', live: true,
      intro: 'Come il suono sceglie la figura. Ogni figura è un modo di vibrazione del piatto: le frequenze del suono vengono distribuite sulle figure, dalla più semplice alla più fitta.',
      items: [
        {
          key: 'mapping', group: 'Come sceglie la figura', type: 'seg', label: 'Metodo', options: [['spectrum', 'Spettro'], ['pitch', 'Nota dominante']],
          affects: 'cosa del suono sceglie la figura',
          desc: 'Spettro: segue le frequenze più presenti e può sovrapporre più figure, adatto alla musica. Nota dominante: segue solo la nota fondamentale, una figura per nota, adatto a voce o strumento solo.',
        },
        {
          key: 'adapt', group: 'Come sceglie la figura', type: 'range', label: 'Reattività ai cambiamenti', min: 0, max: 1.5, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'quale figura vince',
          ends: ['vince la banda più forte', 'vince la nota appena arrivata'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Più alta: vince ciò che è appena cambiato su ciò che suona da tempo, e la figura cambia più spesso. A 0 vince sempre la banda più forte, spesso il basso, e la figura resta la stessa per battute intere.',
        },
        {
          key: 'sync', group: 'Quando cambia', type: 'seg', label: 'Cambio di figura', options: [[0, 'Libero'], [1, '1 colpo'], [2, '2 colpi'], [4, '4 colpi']],
          affects: 'quando la figura può cambiare',
          desc: 'Libero: la figura segue lo spettro istante per istante; reattiva, ma con la musica salta tra figure vicine e la sabbia fatica a disegnarle. A tempo: cambia solo sui colpi di cassa, scegliendo ciò che è suonato di più dall\'ultimo cambio. Senza cassa contano gli altri attacchi; senza nessun attacco (pad, pause) cambia ogni mezzo secondo per colpo.',
        },
        {
          key: 'morph', group: 'Quando cambia', type: 'range', label: 'Durata transizioni', min: 0.05, max: 1.5, step: 0.05, fmt: (v) => num(v, 2) + ' s',
          affects: 'quanto dura il passaggio tra due figure',
          ends: ['cambio secco', 'dissolvenza lenta'],
          desc: 'Tempo con cui una figura si trasforma nella successiva. Breve: il cambio è secco e a tempo. Lunga: passaggi morbidi ma in ritardo sulla musica.',
        },
        {
          key: 'fLow', group: 'Figure e frequenze', type: 'range', label: 'Frequenza minima', min: 30, max: 800, log: true, fmt: hz,
          affects: 'la frequenza della figura più semplice',
          ends: ['anche i bassi profondi', 'parte dai medi'],
          desc: 'Frequenza della figura più semplice. I suoni più gravi non scelgono la figura, però scuotono comunque la sabbia.',
        },
        {
          key: 'fHigh', group: 'Figure e frequenze', type: 'range', label: 'Frequenza massima', min: 300, max: 8000, log: true, fmt: hz,
          affects: 'la frequenza della figura più fitta',
          ends: ['solo bassi e medi', 'fino agli acuti'],
          info: () => {
            const a = noteOf(P.fLow), b = noteOf(P.fHigh);
            return `Intervallo ${a.it} → ${b.it}, ${num(Math.log2(P.fHigh / P.fLow), 1)} ottave`;
          },
          desc: 'Frequenza della figura più complessa. Stringi l\'intervallo attorno alla musica che ascolti per avere più figure diverse nello stesso brano. Minima e massima restano almeno a un\'ottava di distanza.',
        },
        {
          key: 'complexity', group: 'Figure e frequenze', type: 'range', label: 'Modi disponibili', min: 12, max: 140, step: 1, fmt: (v) => v,
          affects: 'quante figure diverse ci sono',
          ends: ['poche figure semplici', 'molte figure, anche fitte'],
          info: () => {
            const n = field.modeCount(), K = Math.min(P.complexity, n);
            const st = (12 * Math.log2(P.fHigh / P.fLow)) / Math.max(1, K - 1);
            return `${K} figure, una ogni ${num(st, 1)} semitoni` + (P.complexity > n ? ' · questa forma non ne ha di più' : '');
          },
          desc: 'Quante figure si dividono l\'intervallo. Più alto: arrivano figure più fitte e la figura cambia quasi a ogni nota. Più basso: figure semplici che cambiano di rado.',
        },
        {
          key: 'maxModes', adv: true, type: 'range', label: 'Modi sovrapposti', min: 1, max: 3, step: 1, fmt: (v) => v,
          affects: 'quante figure si sommano insieme',
          ends: ['una figura pulita', 'figure ibride'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Quante figure si sommano quando suonano più note insieme (accordi). 1: figura pulita e leggibile. 2–3: figure ibride più ricche ma più confuse.',
        },
        {
          key: 'sharp', adv: true, type: 'range', label: 'Nitidezza della scelta', min: 1, max: 8, step: 0.5, fmt: (v) => num(v, 1),
          affects: 'il peso della figura principale',
          ends: ['le figure si mescolano', 'domina la principale'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Quanto la figura principale prevale sulle altre sovrapposte. Più alta: conta quasi solo la principale. Più bassa: anche le altre si vedono bene.',
        },
        {
          key: 'tilt', adv: true, type: 'range', label: 'Enfasi sugli acuti', min: 0, max: 6, step: 0.5, fmt: (v) => num(v, 1) + ' dB/ott',
          affects: 'quanto contano le frequenze alte',
          ends: ['vincono i bassi', 'vincono gli acuti'], enabled: spectrumOnly, off: ONLY_SPECTRUM,
          desc: 'Dà più peso alle frequenze alte, che nella musica sono più deboli dei bassi. Alzala se la figura resta sempre semplice. Abbassala se salta su figure fitte a ogni piatto della batteria.',
        },
      ],
    },
    {
      id: 'sand', title: 'Materia', live: true,
      intro: 'Che cosa vibra e come si muove sulla figura scelta. Agitazione e attrazione crescono con l\'energia del suono: a energia 0% tutto sta fermo.',
      items: [
        {
          key: 'medium', group: 'Che cosa vibra', choice: true, type: 'seg', label: 'Materia', options: [['grains', 'Granelli'], ['liquid', 'Liquido'], ['volume', 'Volume 3D']],
          affects: 'che cosa vibra e che cosa si vede',
          info: () => (P.medium === 'volume' && !volumeOK() ? 'Volume 3D non disponibile qui: serve la simulazione sulla scheda video (WebGL2 con texture float). Si vedono i granelli.' : ''),
          desc: 'Granelli: sabbia o polvere sul piatto, come nell\'esperimento di Chladni. Liquido: un velo di liquido nel piatto, con anelli di luce riflessi dalle onde, come nelle foto di cymatics. Volume 3D: particelle sospese in un cubo di fluido, raccolte sulle superfici ferme dell\'onda. Tasto M.',
        },
        {
          key: 'shape', group: 'Che cosa vibra', choice: true, type: 'seg', label: 'Forma del piatto', options: [['square', 'Quadrato'], ['circle', 'Cerchio'], ['triangle', 'Triangolo']],
          affects: 'la famiglia di figure',
          enabled: notVolume, off: 'Senza effetto con Volume 3D: il volume è sempre un cubo.',
          desc: 'Cambia le figure, non solo il contorno: il quadrato dà griglie e diagonali, il cerchio anelli e raggi, il triangolo figure a simmetria tripla con esagoni e stelle. Tasto C.',
        },
        {
          key: 'viscosity', group: 'Mezzo e granelli', type: 'range', label: 'Viscosità del mezzo', min: 0, max: 1, step: 0.05,
          fmt: (v) => (v < 0.15 ? 'aria' : v < 0.45 ? 'acqua' : v < 0.8 ? 'olio' : 'miele'),
          affects: 'come la materia arriva sulla figura',
          ends: ['la sabbia salta, linee nette', 'scivola lenta, linee morbide'],
          desc: 'In aria la sabbia salta e ricade sulle linee ferme. In acqua non salta: la spingono la pressione dell\'onda e piccoli vortici. Nel miele tutto rallenta. Qui la figura resta la stessa. Con Liquido smorza le onde fitte.',
        },
        {
          key: 'weight', group: 'Mezzo e granelli', type: 'range', label: 'Peso dei granelli', min: -1, max: 1, step: 0.05,
          fmt: (v) => (v > 0.6 ? 'sabbia' : v > 0.15 ? 'sabbia fine' : v > -0.15 ? 'neutri' : v > -0.6 ? 'polvere' : 'polvere leggera'),
          affects: 'dove si raccolgono i granelli',
          ends: ['vanno dove il piatto vibra', 'vanno sulle linee ferme'],
          enabled: notLiquid, off: 'Senza effetto con Liquido: non ci sono granelli.',
          desc: 'Sabbia pesante: si ferma dove il piatto è immobile. Polvere leggera: va dove vibra di più, trascinata dall\'aria (Faraday, 1831). Sotto un liquido anche le particelle pesanti vanno dove vibra: è la figura inversa.',
        },
        {
          key: 'slice', group: 'Mezzo e granelli', type: 'range', label: 'Piano di taglio', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'quanto risalta la sezione del volume',
          ends: ['si vede tutto il volume', 'risalta solo la sezione'],
          enabled: () => P.medium === 'volume', off: 'Solo con Volume 3D.',
          desc: 'Un piano orizzontale attraversa lentamente il cubo: le particelle vicine si accendono, le altre si abbassano. La sezione delle superfici ferme è fatta di linee, come la figura su un piatto.',
        },
        {
          key: 'count', group: 'Mezzo e granelli', type: 'range', label: 'Granelli', min: 10000, max: MAXP, step: 5000, fmt: (v) => Math.round(v / 1000) + 'k',
          affects: 'quanta materia c\'è',
          ends: ['linee rade, leggero', 'linee piene, più pesante'],
          enabled: notLiquid, off: 'Senza effetto con Liquido: non ci sono granelli.',
          desc: 'Più granelli: linee più piene, ma più lavoro per la scheda video. Se va a scatti, abbassalo. Il volume 3D ne usa il doppio (almeno 120k).',
        },
        {
          key: 'agitation', group: 'Movimento', type: 'range', label: 'Agitazione', min: 0.2, max: 3, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'quanto si muove la materia',
          ends: ['calma, la figura resta', 'vivace, si disfa in fretta'],
          desc: 'Quanto saltano i granelli dove il piatto vibra. Più alta: la figura si forma e si disfa in fretta. Più bassa: movimento lento, la figura resta. Con Liquido è l\'altezza delle onde.',
        },
        {
          key: 'pull', group: 'Movimento', type: 'range', label: 'Attrazione verso i nodi', min: 0, max: 3, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'quanto sono nette le linee',
          ends: ['linee larghe e sfocate', 'linee sottili e nette'],
          enabled: notLiquid, off: 'Senza effetto con Liquido: non ci sono granelli.',
          desc: 'Quanto i granelli scivolano verso le linee ferme (o verso i ventri, se sono leggeri). Più alta: linee sottili che si formano subito. A 0 restano solo i salti casuali e le linee sono sfocate.',
        },
        {
          key: 'beat', group: 'Movimento', type: 'range', label: 'Scossa sui beat', min: 0, max: 2, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'il colpo dato alla materia sui beat',
          ends: ['nessuna scossa', 'la figura sobbalza a tempo'],
          desc: 'Colpo in più a ogni cassa (pieno) e agli altri attacchi (a metà): la figura sobbalza a tempo, soprattutto dove il piatto vibra. Non dipende dall\'energia. Con Liquido le onde si alzano sui colpi.',
        },
      ],
    },
    {
      id: 'look', title: 'Aspetto',
      intro: 'Solo come si vede. Niente in questa scheda cambia l\'analisi o il movimento della sabbia.',
      items: [
        {
          key: 'theme', group: 'Colori e luce', choice: true, type: 'seg', wrap: true, swatch: true, label: 'Tema', options: Object.entries(THEMES).map(([k, t]) => [k, t.name]),
          affects: 'colori e materiale',
          desc: 'Sabbia e Inchiostro: granelli opachi con rilievo e ombre. Neon, Oro e Spettro: granelli luminosi, adatti al buio e ai proiettori. Spettro colora la sabbia con la nota che suona. Tasti 1–5.',
        },
        {
          key: 'bloom', group: 'Colori e luce', type: 'range', label: 'Bagliore', min: 0, max: 2, step: 0.05, fmt: (v) => num(v, 2),
          affects: 'l\'alone luminoso attorno alla sabbia',
          ends: ['nessun alone', 'alone forte'],
          enabled: () => P.theme !== 'ink', off: 'Senza effetto con il tema Inchiostro.',
          desc: 'Alone luminoso attorno alla sabbia. Si nota molto con Neon, Oro e Spettro, poco con Sabbia.',
        },
        {
          key: 'waves', group: 'Colori e luce', type: 'range', label: 'Onde sul piatto', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%',
          enabled: grainsOnly, off: 'Solo con Granelli: con Liquido le onde sono la superficie stessa, con Volume 3D non c\'è il piatto.',
          affects: 'il colore delle zone che vibrano',
          ends: ['piatto spoglio', 'onde ben visibili'],
          desc: 'Colora le zone del piatto che vibrano e ne disegna le curve di livello, più intense quando il suono è forte. Le strisce scure in mezzo sono le linee ferme dove si posa la sabbia.',
        },
        {
          key: 'grain', group: 'Granelli', type: 'range', label: 'Dimensione del grano', min: 0.8, max: 3.5, step: 0.1, fmt: (v) => num(v, 1) + ' px',
          enabled: notLiquid, off: 'Senza effetto con Liquido: non ci sono granelli.',
          affects: 'quanto appare grande ogni granello',
          ends: ['fine, molto dettaglio', 'grosso, linee piene'],
          desc: 'Quanto appare grande ogni granello. Non cambia la fisica: più grande riempie di più le linee e toglie dettaglio.',
        },
        {
          key: 'trails', group: 'Granelli', type: 'range', label: 'Scie', min: 0, max: 0.95, step: 0.01, fmt: (v) => Math.round(v * 100) + '%',
          enabled: notLiquid, off: 'Senza effetto con Liquido: non ci sono granelli.',
          affects: 'la traccia lasciata dai granelli',
          ends: ['solo la posizione attuale', 'scie lunghe'],
          desc: 'I granelli lasciano una traccia che sfuma e si vede il percorso che fanno. A 0 si vede solo dove sono adesso.',
        },
        {
          key: 'pulse', group: 'Inquadratura', type: 'range', label: 'Pulsazione sul beat', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'lo zoom del piatto sui colpi',
          ends: ['piatto fermo', 'il piatto pulsa a tempo'],
          desc: 'A ogni colpo il piatto si ingrandisce per un attimo: pieno sulla cassa, più leggero sugli altri attacchi. Non sposta la sabbia: è solo un effetto di inquadratura.',
        },
        {
          key: 'hud', group: 'Inquadratura', type: 'toggle', label: 'Spettro e informazioni',
          affects: 'i dati a schermo',
          desc: 'Spettro in basso e dati in alto a sinistra: frequenza, nota, modo ed energia. Le tacche colorate sullo spettro sono le figure attive. Tasto I.',
        },
      ],
    },
    {
      id: 'lights', title: 'Luci', live: true,
      intro: 'Luci di scena per proiettare la figura nel buio, dietro a chi suona. Seguono il tempo stimato dai colpi di cassa. Solo effetti di immagine: non cambiano né la figura né il movimento.',
      items: [
        {
          key: 'lights', group: 'Effetti di luce', type: 'range', label: 'Luci mobili', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'tre fari colorati che si spostano sul piatto',
          ends: ['figura di un solo colore', 'fari colorati intensi'], enabled: dark, off: OFF_LIGHT,
          desc: 'Tre fari colorati fanno un passo a ogni beat, come teste mobili, e colorano la figura dove passano. I colori seguono il tema: su Neon cambiano piano nel corso della serata, su Spettro seguono la nota.',
        },
        {
          key: 'rays', group: 'Effetti di luce', type: 'range', label: 'Raggi di luce', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'i fasci di luce che escono dalla figura',
          ends: ['nessun raggio', 'fasci lunghi e intensi'], enabled: dark, off: OFF_LIGHT,
          desc: 'Fasci di luce che partono dalla figura verso l\'esterno, come luce che attraversa il fumo. Sui colpi di cassa si allungano e si accendono.',
        },
        {
          key: 'rim', group: 'Effetti di luce', type: 'range', label: 'Bordo luminoso', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'una striscia di luce sul contorno del piatto',
          ends: ['bordo spento', 'bordo acceso'], enabled: dark, off: OFF_LIGHT,
          desc: 'Il contorno del piatto diventa una striscia di LED: quattro tratti più luminosi corrono lungo il bordo di mezzo passo a ogni beat e si accendono sui colpi.',
        },
        {
          key: 'flash', group: 'Effetti di luce', type: 'range', label: 'Lampo sui colpi', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'la luminosità sui colpi di cassa',
          ends: ['nessun lampo', 'lampo marcato'], enabled: dark, off: OFF_LIGHT,
          desc: 'A ogni colpo l\'immagine si schiarisce per un attimo e torna giù in circa un decimo di secondo. È morbido: non arriva mai al bianco e non è uno stroboscopio.',
        },
        {
          key: 'plate', group: 'Proiezione', type: 'range', label: 'Piatto e sfondo', min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + '%',
          affects: 'quanto si vedono il piatto e lo sfondo',
          ends: ['solo la figura, nel nero', 'piatto di metallo'], enabled: dark, off: OFF_LIGHT,
          desc: 'A 0 piatto e sfondo diventano neri e resta solo la figura che galleggia nel buio. Con un proiettore il muro resta scuro e non compare un rettangolo grigio dietro alla figura.',
        },
        {
          key: 'autoBars', group: 'Proiezione', type: 'seg', label: 'Regia automatica: battute per scena', options: [[8, '8'], [16, '16'], [32, '32'], [64, '64']],
          affects: 'ogni quanto la regia cambia scena',
          desc: 'Solo in modalità live, con la regia accesa dalla barra (Regia o tasto A): finite le battute, sul colpo di cassa, cambia materia, forma o tema. Non salva niente e una scelta a mano la spegne. Non usa Inchiostro, che al buio abbaglia.',
        },
      ],
    },
  ];
}
