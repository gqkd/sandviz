# Sandviz

Piatto di Chladni nel browser: ascolta l'audio (microfono, file, audio di una scheda o un tono)
e mostra in tempo reale la sabbia che si raccoglie sulle linee nodali del piatto (quadrato, cerchio o
triangolo). Al posto della sabbia può mostrare un velo di liquido o particelle sospese in un volume 3D,
con luci di scena a tempo per proiettarlo dietro a chi suona.

## Avvio

```bash
./start.sh          # oppure: ./start.sh 9000 per un'altra porta
```

Poi apri **http://localhost:8765** in Chrome o Edge (anche dal browser di Windows: WSL inoltra `localhost`).
Usa proprio `localhost`: con l'IP di WSL la pagina non è un contesto sicuro e il microfono non è disponibile.
Non serve installare niente (solo `python3` per servire i file statici). `start.sh` usa `serve.py`, che fa come
`python3 -m http.server` ma vieta la cache: ricaricando la pagina arrivano sempre i file aggiornati.
Se l'app non parte o si blocca, la pagina mostra l'errore; ricarica con `Ctrl+Shift+R`, e se resta
riavvia `./start.sh`.

## Sorgenti

- **Microfono**: cancellazione eco, soppressione rumore e controllo automatico del guadagno sono
  disattivati, così musica e toni sostenuti arrivano intatti. Il microfono non viene mandato alle casse.
- **File**: trascina un file audio sulla pagina o usa il pulsante; va in loop.
- **Scheda**: condivide l'audio di una scheda di Chrome (spunta «Condividi audio»).
  Su Windows, scegliendo lo schermo intero, dovrebbe catturare anche l'audio di sistema
  (questa sorgente non è stata provata nei test automatici).
- **Tono**: generatore sinusoidale con preset e glissando automatico, per esplorare le figure frequenza per frequenza.

## Modalità live (DJ set)

Pulsante dorato in cima al pannello, tasto `L`, oppure «Modalità live per un DJ set» nella schermata iniziale.
Nasconde pannello e informazioni, porta il piatto al centro quasi a tutta altezza, prova a passare a schermo
intero e chiede al sistema di non spegnere lo schermo.

- Se non c'è ancora una sorgente, chiede da dove arriva la musica. Per un DJ set il segnale migliore è
  l'uscita del mixer collegata a una scheda audio, che compare tra i dispositivi d'ingresso.
  Altrimenti il microfono capta la sala.
- Muovendo il mouse compare una barra con livello d'ingresso (la lineetta è la soglia), profili, materia,
  temi, forma del piatto, regia automatica e uscita. Dopo 2,6 s senza movimento la barra e il cursore spariscono.
  Sotto i 1400 px di larghezza i profili vanno su una riga a parte.
- Tasti: `←` `→` profilo precedente/successivo, `1`–`5` tema, `C` forma, `M` materia, `A` regia automatica,
  `R` spargi, `Esc` (o `L`, `F`) esce. Uscendo dallo schermo intero si esce anche dalla modalità.
- **Regia automatica** (pulsante «Regia» o `A`): per proiettare tutta la notte senza toccare niente. Ogni
  16 battute (8–64, scheda Luci), sul colpo di cassa, cambia materia, forma o tema; senza cassa cambia a tempo.
  Non usa Inchiostro, che al buio abbaglia. Non salva niente: uscendo dalla modalità live torna l'aspetto
  scelto. Una scelta a mano (tema, forma, materia) la spegne e tiene quello che si vede in quel momento.
- `?live=1` nell'URL apre direttamente la modalità, ma nella finestra: il browser concede lo schermo intero
  solo dopo un clic o un tasto.

## Profili musicali

Un profilo regola insieme analisi, sabbia, scie e pulsazione per un genere. Non tocca soglia, sensibilità,
auto-livello, tema e forma: cambiando genere a metà serata la sabbia non finisce sotto soglia e l'aspetto
resta quello scelto.

| Profilo | Cambio di figura | Carattere |
|---|---|---|
| Techno | a ogni colpo di cassa | una figura sola, netta, scossa forte |
| House | ogni 2 colpi | due figure che seguono gli accordi |
| Drum & bass | a ogni colpo | più peso agli acuti, scossa molto forte |
| Hip hop | ogni 2 colpi (anche sul rullante) | transizioni morbide, scossa marcata |
| Pop / Rock | ogni 2 colpi | due figure, scossa moderata |
| Ambient | ogni ~1 s o sugli attacchi | fino a tre figure, transizioni lente, scie lunghe |

**Personale** sono le tue regolazioni: quello che cambi a mano mentre è attivo resta lì, anche dopo essere
passato a un genere e tornato indietro. Se ritocchi un comando con un genere attivo, il genere resta
selezionato e diventa «ritoccato» (puntino nella barra live); Personale non cambia. Scegliendo di nuovo il
genere si torna ai suoi valori.

I profili sono tarati con un banco di prova offline su brani sintetici di ogni genere, con casse e cambi
d'accordo noti. Sono punti di partenza da ritoccare sulla musica vera. Criteri della taratura: 0,5–2 cambi
di figura per battuta, cambi sul beat, risposta ai cambi d'accordo entro una battuta, figura leggibile per
gran parte del tempo. Misure finali sui sei brani:

| | Cambi di figura per battuta | Cambi sul beat | Figura formata |
|---|---|---|---|
| Valori iniziali («Libero»), 60 fps | 14–38 | 23–33% | 9–46% (ambient 93%) |
| Profili, 60 fps | 0,8–1,5 | 100% (ambient 69%) | 69–96% |
| Profili, 20 fps | 0,8–2,5 | 100% (ambient 83%) | 47–94% |

A 20 fps la techno arriva a 2,5 cambi per battuta, un po' sopra il criterio.

## Materia: granelli, liquido, volume 3D

Scheda «Materia», tasto `M`. La figura viene sempre dagli stessi modi di vibrazione: cambia che cosa la rende visibile.

- **Granelli**: sabbia o polvere sul piatto quadrato, circolare o triangolare. Due comandi cambiano il mezzo
  e i granelli:
  - **Viscosità** (aria → acqua → olio → miele). In aria la sabbia salta dove il piatto vibra e ricade sulle
    linee ferme. In un liquido non salta: la spingono la pressione dell'onda (forza di radiazione acustica) e
    piccoli vortici che girano in verso opposto nelle zone + e − (streaming acustico). Nel miele tutto rallenta.
    Nella simulazione la figura resta la stessa e cambia il modo in cui ci si arriva. Su un piatto vero il
    liquido aggiunge massa e abbassa le frequenze di risonanza: la stessa nota accende un altro modo.
  - **Peso**. I granelli pesanti vanno sulle linee ferme (nodi); la polvere leggera fa il contrario e si
    raccoglie dove il piatto vibra di più (ventri), come notò Faraday nel 1831 con la polvere di licopodio,
    trascinata dalle correnti d'aria. A metà strada i granelli non vanno da nessuna parte.
  - **Semplificazione.** Nella simulazione i granelli pesanti vanno sui nodi a ogni viscosità. Negli
    esperimenti con un piatto immerso in un liquido (membrane di silicio e microsfere, Vuillermet e altri,
    *Phys. Rev. Lett.* 116, 184501, 2016) lo streaming porta le particelle sui ventri: la figura si inverte.
    Per vederla, porta il peso sul negativo.
- **Liquido**: un velo di liquido nel piatto (mercurio con il tema Sabbia, acqua scura con Neon, oro liquido con
  Oro, latte con Inchiostro). Sopra ci sono cinque anelli di LED: ogni anello si riflette dove la superficie ha
  una certa pendenza, e le linee luminose sono curve di pendenza costante, come nelle foto di cymatics.
  L'onda «respira» a tempo, con il massimo sui colpi di cassa. La viscosità smorza le increspature più fitte.
- **Volume 3D**: particelle sospese in un cubo di fluido. Un'onda stazionaria in un volume non ha linee ma
  superfici ferme, e le particelle pesanti ci si raccolgono sopra. La camera gira lentamente attorno al cubo.
  Il **piano di taglio** attraversa il cubo e accende le particelle vicine: la sezione delle superfici è
  fatta di linee, simili alla figura su un piatto. Usa il doppio dei granelli (almeno 120k). Richiede la
  simulazione sulla GPU; con `?cpu` si vedono i granelli.

### Piatto, volume e terza dimensione

Le figure di un piatto non sono sezioni di forme 3D. Il piatto è un oggetto praticamente bidimensionale:
vibra su e giù, fuori dal proprio piano, e la figura descrive come si muove tutta la sua superficie. Le linee
nodali sono i punti del piatto che restano fermi. La sabbia è solo un tracciante: si ferma dove il piatto non
la lancia.

Il corrispettivo in 3D è un'onda stazionaria dentro un volume: l'aria di una stanza o l'acqua di una vasca.
Lì i punti fermi formano superfici. Se le si taglia con un piano si ottengono linee che ricordano le figure
di Chladni, e che cambiano mentre il piano si sposta. È quello che mostra il volume 3D. Nel cubo i modi sono
`cos(aπx)·cos(bπy)·cos(cπz)`. Sommando le permutazioni di (a, b, c), che hanno la stessa frequenza, le
superfici si curvano: il modo (0, 0, 1) dà `cos πx + cos πy + cos πz = 0`, simile alla superficie P di Schwarz.

## Luci di scena

Scheda «Luci». Sono solo effetti di immagine, pensati per proiettare al buio dietro a chi suona, e seguono il
tempo stimato dai colpi di cassa (la riga «Adesso» mostra i BPM).

- **Luci mobili**: tre fari colorati che fanno un passo a ogni beat, come teste mobili, e colorano la figura
  dove passano. I colori seguono il tema: su Neon girano lentamente (un giro ogni 7 minuti), su Spettro seguono
  la nota.
- **Raggi di luce**: fasci che partono dalla figura verso l'esterno; sui colpi si allungano.
- **Bordo luminoso**: il contorno del piatto diventa una striscia di LED con tratti che corrono a tempo.
- **Lampo sui colpi**: l'immagine si schiarisce per un attimo. Morbido: non arriva al bianco e non è uno
  stroboscopio.
- **Piatto e sfondo**: a 0 resta solo la figura nel nero, così il proiettore non disegna un rettangolo grigio
  sul muro.

Con il tema Inchiostro (sfondo chiaro) le luci di scena non hanno effetto.

## Comandi

Sotto il pulsante della modalità live ci sono sei schede, nell'ordine della catena dal suono all'immagine.
Dentro ogni scheda i comandi sono divisi in gruppi; le rifiniture più tecniche stanno chiuse in «Avanzate».
Passando il mouse su un comando (o con il focus da tastiera) compare accanto al pannello, alla sua altezza,
una scheda che spiega che cosa cambia e che cosa succede ai due estremi. La riga in cima a ogni scheda mostra
dal vivo la grandezza su cui agiscono i comandi, con un pallino che lampeggia sui beat.

- **Sorgente**: da dove arriva il suono (microfono, file, scheda, tono) e profilo musicale.
- **Audio**: sensibilità, soglia di rumore (con calibrazione) e auto-livello. Decidono *quando* e *quanto*
  la sabbia si muove, non quale figura appare.
- **Analisi**: come sceglie la figura (metodo, reattività), quando cambia (a tempo o libera, durata delle
  transizioni), figure e frequenze (intervallo, numero di modi). In «Avanzate»: modi sovrapposti, nitidezza
  della scelta, enfasi sugli acuti.
- **Materia**: granelli, liquido o volume 3D e forma del piatto; viscosità, peso, piano di taglio, numero di
  granelli; agitazione, attrazione verso i nodi, scossa sui beat.
- **Aspetto**: tema, bagliore, onde; dimensione del grano e scie; pulsazione sul beat e HUD.
- **Luci**: luci mobili, raggi, bordo luminoso, lampo sui colpi; piatto e sfondo, battute della regia automatica.

Un comando che non ha effetto con le impostazioni attuali (per esempio il peso dei granelli con il liquido)
si riduce a una riga con il motivo.

**Valori cambiati.** Ogni comando ha un valore di riferimento: quello del profilo di genere attivo, per ciò che
il profilo regola, altrimenti il valore iniziale. Quando lo cambi compaiono un pallino a sinistra del nome,
il valore e il cursore in oro e una freccia per tornare indietro (anche doppio clic sul cursore). Il numero
sulla scheda dice quanti valori sono cambiati lì, e in fondo alla scheda «Ripristina i valori cambiati» li
riporta tutti al riferimento. Tema, materia e forma sono scelte di scena e non contano. Un profilo di genere
resta «ritoccato» finché almeno un suo valore è diverso.

## Tasti

`H` pannello · `L` modalità live · `F` schermo intero · `Spazio` blocca la sabbia · `R` spargi la sabbia ·
`S` salva PNG · `C` forma (quadrato, cerchio, triangolo) · `M` materia (granelli, liquido, volume 3D) ·
`I` spettro e informazioni · `←` `→` profilo · `1`–`5` temi (Sabbia, Neon, Oro, Inchiostro, Spettro) ·
`A` regia automatica (solo in modalità live)

## Come funziona

- **Modi del piatto** (`js/modes.js`):
  - quadrato a bordi liberi: `cos(nπx)cos(mπy) ± cos(mπx)cos(nπy)`;
  - cerchio: `J_n(α·r)·cos(nθ)`, con α zero di `J_n'`;
  - triangolo equilatero (modi di Lamé): `Σ cos(g·k · x)` (o `sin`) sulle 6 simmetrie g del triangolo, con k
    sul reticolo generato dalle riflessioni sui lati. La derivata normale è nulla sui tre lati (bordo libero),
    verificata numericamente a meno di 1e-11.

  I modi sono ordinati per frequenza propria (n²+m², α² oppure |k|²) e distribuiti in scala logaritmica
  tra *frequenza minima* e *massima*. Circa un semitono vale un modo: più acuto il suono, più fitta la figura.
- **Analisi** (`js/analysis.js`): FFT a 8192 punti con un banco di filtri logaritmico. Vincono i modi
  più *salienti* (fino a 3 sovrapposti): ogni banda è confrontata con la propria media degli ultimi
  secondi, così un basso tenuto non blocca la figura e cambi di melodia e accordi la fanno muovere
  (slider «Reattività ai cambiamenti»; a 0 vince semplicemente la banda più forte).
  Ci sono isteresi e transizioni morbide.
  In modalità *Nota dominante* si usa la fondamentale (Harmonic Product Spectrum).
  Il livello passa per auto-guadagno e soglia di rumore (c'è il pulsante «Calibra sul silenzio»).
  - **Beat.** La cassa ha un ramo a parte, con passa-basso a 150 Hz e inviluppo a blocchi di ~6 ms negli
    ultimi ~90 ms. Un colpo è una salita rapida sopra una soglia adattiva; il riferimento non scende sotto la
    media recente del basso, così i vuoti di un basso che batte (reese) non sembrano casse. Sui brani di prova
    trova il 100% delle casse con 10–17 ms di ritardo a 60 fps e 27–33 ms a 20 fps. Gli altri attacchi
    (rullante, accordi) arrivano dallo spectral flux.
  - **Cambio di figura a tempo.** Tra un colpo e l'altro si accumulano i voti di ogni figura. Sul colpo (o
    ogni 2 o 4) vince quella suonata di più, e la transizione breve la fa scattare a ritmo. Tra due cambi
    passano almeno 0,25 s. Senza attacchi per 1,5 s la figura cambia comunque, ogni mezzo secondo per colpo
    impostato.
- **Sabbia** (`js/gpusim.js`, ripiego su CPU in `js/sim.js`): fino a ~260k granelli, simulati sulla GPU
  (ogni granello è un texel di una texture float). Così la CPU resta libera anche quando il PC è carico.
  Ogni granello riceve colpi casuali proporzionali all'ampiezza di vibrazione locale e scivola verso
  le linee nodali. In silenzio la sabbia resta ferma.
  Viscosità e peso cambiano salti, deriva e vortici con le stesse regole su GPU e CPU (`medium()` in
  `js/sim.js`); a viscosità 0 e peso pieno la sabbia è identica a prima (verificato sul banco di prova).
- **Volume 3D** (`js/volume.js`): posizione e velocità in due texture float (ping-pong con MRT); il campo si
  calcola nello shader dai termini `cos·cos·cos` dei modi attivi.
- **Rendering** (`js/render.js`): WebGL2. I granelli si accumulano in un buffer float (colore e copertura);
  sopra ci sono rilievo e ombra dei mucchietti, bloom, scie e il piatto metallico procedurale. Il liquido è
  un passaggio a schermo intero che legge u e il suo gradiente (texture a mezza precisione filtrata). I raggi
  sono una sfocatura radiale a 1/4 di risoluzione; luci mobili, bordo e lampo sono nella composizione finale
  (`js/lights.js` stima il tempo e muove le luci).

Le impostazioni vengono salvate nel browser (`localStorage`). «Ripristina tutte le impostazioni» torna ai
valori iniziali. Valori iniziali e profili stanno in `js/params.js`, comandi e testi d'aiuto in `js/schema.js`.

## Se la sabbia va a scatti o sembra ferma

Sotto il nome della sorgente l'HUD mostra `fps · ms · max ms`: fotogrammi al secondo reali, tempo di calcolo
JavaScript per fotogramma e pausa più lunga tra due fotogrammi negli ultimi 2 s.

- **«energia»** è quanto il suono scuote la sabbia: allo 0% la sabbia è ferma. Se l'energia è alta e la
  sabbia è ferma, è normale: la figura è già formata e sta sulle linee nodali, che per definizione non vibrano.
  Si riforma quando cambia l'etichetta «modo».
- **Scritta «sotto soglia»**: il livello è sotto la soglia di rumore. Abbassa la soglia o alza la sensibilità (scheda Audio).
- **fps bassi o «max» di centinaia di ms**: il PC (o la GPU) non sta al passo. Riduci i granelli o chiudi i
  processi pesanti; in WSL2 la CPU è condivisa con Windows. Controlla anche che Chrome usi l'accelerazione
  hardware (`chrome://gpu`).
- **Figura che non cambia con la musica**: alza «Reattività ai cambiamenti» (scheda Analisi).
- **Figura nervosa, che non riesce a formarsi**: scegli un profilo, oppure metti «Cambio di figura» a 1 o
  2 colpi (scheda Analisi).
- **Va a scatti solo con Volume 3D o con i raggi**: il volume simula il doppio dei granelli e calcola il campo
  per ognuno; abbassa «Granelli». Con i raggi, abbassa «Raggi di luce» e «Bagliore». Le prestazioni su una
  GPU vera non sono state misurate.

Dalla console del browser è disponibile `sandviz.stats()`; con `?cpu` nell'URL si forza la simulazione su CPU.
