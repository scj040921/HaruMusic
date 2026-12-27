import { audioService } from './audioService';

// Only observe the current element. Never replace it, attach a second audible
// destination or route normal Android playback through Web Audio.
export function createMusicSpectrum() {
  let audio: HTMLAudioElement | null = null;
  let url = '';
  let tap: ReturnType<typeof audioService.getVisualizerInput>;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let input: AudioNode | undefined;
  let analyser: AnalyserNode | undefined;
  const bins = new Uint8Array(512);
  let floor = 0;
  let lastSample = 0;
  const energy = { bass: 0, treble: 0, attack: 0 };

  function release() {
    if (input && analyser) {
      try {
        input.disconnect(analyser);
      } catch {
        /* already disconnected during track change */
      }
    }
    stream?.getTracks().forEach((track) => track.stop());
    if (context) void context.close().catch(() => {});
    context = undefined;
    stream = undefined;
    analyser = undefined;
    input = undefined;
    audio = null;
    lastSample = 0;
    floor = energy.bass = energy.treble = energy.attack = 0;
  }
  function bind(next: HTMLAudioElement) {
    release();
    try {
      tap = audioService.getVisualizerInput();
      input = tap?.node;
      if (!input) {
        const element = next as HTMLAudioElement & { captureStream?: () => MediaStream };
        if (!element.captureStream) return;
        stream = element.captureStream();
      }
    } catch {
      release();
    } finally {
      audio = next;
      url = next.src;
    }
  }

  function connect() {
    try {
      if (stream) {
        // captureStream() can initially have no tracks. Keep the same stream
        // and let the next sample connect as soon as its audio track arrives.
        if (!stream.getAudioTracks().length) return;
        context = new AudioContext();
        input = context.createMediaStreamSource(stream);
        if (context.state === 'suspended') void context.resume().catch(() => {});
      }
      if (!input) return;
      analyser = input.context.createAnalyser();
      analyser.fftSize = bins.length * 2;
      analyser.smoothingTimeConstant = 0.48;
      analyser.minDecibels = -86;
      analyser.maxDecibels = -12;
      input.connect(analyser);
    } catch {
      const current = audio;
      release();
      audio = current;
    }
  }
  function sample() {
    const next = audioService.getCurrentSound();
    if (!next || next.paused || next.readyState < 2) return energy;
    if (next !== audio || url !== next.src || audioService.getVisualizerInput() !== tap) bind(next);
    if (!analyser && (stream || input)) connect();
    if (!analyser) return energy;
    analyser.getByteFrequencyData(bins);
    const hz = analyser.context.sampleRate / analyser.fftSize;
    const band = (lo: number, hi: number) => {
      let sum = 0,
        count = 0;
      for (
        let i = Math.max(1, Math.round(lo / hz));
        i <= Math.min(bins.length - 1, Math.round(hi / hz));
        i++
      ) {
        sum += bins[i] * bins[i];
        count++;
      }
      return Math.sqrt(sum / Math.max(1, count)) / 255;
    };
    const bass = band(35, 210);
    const treble = band(1500, 7000);
    // Preserve the original 30 Hz attack and release envelopes at any render rate.
    const now = performance.now();
    const steps = lastSample ? Math.min(4, ((now - lastSample) * 30) / 1000) : 1;
    lastSample = now;
    floor += (bass - floor) * (1 - 0.88 ** steps);
    energy.attack = Math.max(energy.attack * 0.78 ** steps, Math.min(1, (bass - floor) * 3));
    energy.bass += (bass - energy.bass) * (1 - (bass > energy.bass ? 0.38 : 0.78) ** steps);
    energy.treble += (treble - energy.treble) * (1 - 0.55 ** steps);
    return energy;
  }
  return { sample, release };
}
