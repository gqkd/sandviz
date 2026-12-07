// Sorgenti audio: microfono, file, audio di una scheda/schermo, generatore di toni.
// Tutte confluiscono in un AnalyserNode. Il microfono NON va alle casse (niente feedback).

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.kind = null;       // 'mic' | 'file' | 'display' | 'tone' | null
    this.label = '';
    this.stream = null;
    this.mediaEl = null;
    this.osc = null;
    this.nodes = [];
    this.monitorLevel = 0.5;
    this.sweep = null;
  }

  get active() {
    return !!this.kind;
  }

  async ensure() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 8192;
      this.analyser.smoothingTimeConstant = 0.5;
      this.analyser.minDecibels = -110;
      this.analyser.maxDecibels = -10;
      this.input = this.ctx.createGain();
      this.input.connect(this.analyser);
      // ramo solo per la cassa: passa-basso a 150 Hz. L'analisi guarda l'inviluppo a blocchi di ~6 ms
      // negli ultimi ~90 ms: l'FFT da 8192 dura ~170 ms e spalma l'attacco, da sola perdeva metà delle casse.
      this.lowpass = this.ctx.createBiquadFilter();
      this.lowpass.type = 'lowpass';
      this.lowpass.frequency.value = 150;
      this.lowpass.Q.value = 0.707;
      this.analyserLow = this.ctx.createAnalyser();
      this.analyserLow.fftSize = 4096;
      this.input.connect(this.lowpass);
      this.lowpass.connect(this.analyserLow);
      this.monitor = this.ctx.createGain();
      this.monitor.gain.value = this.monitorLevel;
      this.monitor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  setMonitor(v) {
    this.monitorLevel = v;
    if (this.monitor) this.monitor.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  stop() {
    for (const n of this.nodes) {
      try { n.disconnect(); } catch (_) { /* già scollegato */ }
    }
    this.nodes = [];
    if (this.osc) {
      try { this.osc.stop(); } catch (_) { /* già fermo */ }
      this.osc = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.mediaEl) {
      this.mediaEl.pause();
      this.mediaEl.removeAttribute('src');
      this.mediaEl.load();
      this.mediaEl = null;
    }
    this.sweep = null;
    this.kind = null;
    this.label = '';
  }

  async listMics() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs.filter((d) => d.kind === 'audioinput');
  }

  async useMic(deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microfono non disponibile: apri la pagina da http://localhost (contesto sicuro).');
    }
    await this.ensure();
    const audio = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    if (deviceId) audio.deviceId = { exact: deviceId };
    const stream = await navigator.mediaDevices.getUserMedia({ audio });
    this.stop();
    this.stream = stream;
    const src = this.ctx.createMediaStreamSource(stream);
    src.connect(this.input);
    this.nodes.push(src);
    this.kind = 'mic';
    this.label = stream.getAudioTracks()[0]?.label || 'Microfono';
  }

  async useFile(file, audioEl) {
    await this.ensure();
    this.stop();
    const el = audioEl;
    el.src = URL.createObjectURL(file);
    el.loop = true;
    this.mediaEl = el;
    if (!el._sandSrc) el._sandSrc = this.ctx.createMediaElementSource(el);
    const src = el._sandSrc;
    src.connect(this.input);
    src.connect(this.monitor);
    // il MediaElementSource non va scollegato per sempre: lo ricolleghiamo a ogni uso
    this.nodes.push(src);
    await el.play();
    this.kind = 'file';
    this.label = file.name;
  }

  async useDisplay() {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Condivisione audio non supportata da questo browser.');
    await this.ensure();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
    });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Nessuna traccia audio: nella finestra di condivisione spunta "Condividi audio".');
    }
    this.stop();
    stream.getVideoTracks().forEach((t) => t.stop());
    this.stream = stream;
    const src = this.ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    src.connect(this.input);
    this.nodes.push(src);
    this.kind = 'display';
    this.label = stream.getAudioTracks()[0]?.label || 'Audio condiviso';
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (this.stream === stream) this.stop();
    });
  }

  async useTone(freq) {
    await this.ensure();
    this.stop();
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.05);
    osc.connect(g);
    g.connect(this.input);
    g.connect(this.monitor);
    osc.start();
    this.osc = osc;
    this.nodes.push(g);
    this.kind = 'tone';
    this.label = 'Generatore di toni';
  }

  setToneFreq(freq) {
    if (this.osc) this.osc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.04);
  }
}
