// Audio sources: microphone, file, tab/screen audio, tone generator.
// They all feed one AnalyserNode. The microphone is NOT sent to the speakers (no feedback).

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
      // kick-only branch: low-pass at 150 Hz. The analysis looks at the envelope in ~6 ms blocks
      // over the last ~90 ms: the 8192-point FFT spans ~170 ms and smears the attack; alone it missed half the kicks.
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
      try { n.disconnect(); } catch (_) { /* already disconnected */ }
    }
    this.nodes = [];
    if (this.osc) {
      try { this.osc.stop(); } catch (_) { /* already stopped */ }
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
      throw new Error('Microphone unavailable: open the page from http://localhost (secure context).');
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
    this.label = stream.getAudioTracks()[0]?.label || 'Microphone';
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
    // the MediaElementSource must not stay disconnected for good: we reconnect it on every use
    this.nodes.push(src);
    await el.play();
    this.kind = 'file';
    this.label = file.name;
  }

  async useDisplay() {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser cannot share audio.');
    await this.ensure();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: 'include',
    });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('No audio track: in the sharing dialog, tick "Share audio".');
    }
    this.stop();
    stream.getVideoTracks().forEach((t) => t.stop());
    this.stream = stream;
    const src = this.ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    src.connect(this.input);
    this.nodes.push(src);
    this.kind = 'display';
    this.label = stream.getAudioTracks()[0]?.label || 'Shared audio';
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
    this.label = 'Tone generator';
  }

  setToneFreq(freq) {
    if (this.osc) this.osc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.04);
  }
}
