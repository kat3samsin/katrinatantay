function makeSquishBuffer(context, releasing) {
  const duration = releasing ? 0.3 : 0.24;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
  const samples = buffer.getChannelData(0);
  const pitch = 0.97 + Math.random() * 0.06;
  let phase = 0;
  let softNoise = 0;
  let lowNoise = 0;

  // Air escaping through a toy squeaker: a bending reed tone with a little flutter.
  for (let i = 0; i < samples.length; i++) {
    const time = i / context.sampleRate;
    const progress = time / duration;
    const frequency = releasing
      ? 1050 - 570 * progress ** 0.65
      : 520 + 420 * Math.sin(Math.PI * progress ** 0.7);
    const flutter = 1 + 0.012 * Math.sin(2 * Math.PI * 37 * time) + 0.008 * Math.sin(2 * Math.PI * 71 * time);
    const cutoff = 1700 - 700 * progress;
    const noise = Math.random() * 2 - 1;
    softNoise += (1 - Math.exp(-2 * Math.PI * cutoff / context.sampleRate)) * (noise - softNoise);
    lowNoise += (1 - Math.exp(-2 * Math.PI * 450 / context.sampleRate)) * (noise - lowNoise);
    phase += 2 * Math.PI * frequency * pitch * flutter / context.sampleRate;
    const reed = Math.sin(phase) + 0.24 * Math.sin(phase * 2) + 0.07 * Math.sin(phase * 3);
    const airPressure = 0.9 + 0.1 * Math.sin(2 * Math.PI * 29 * time);
    const envelope = Math.sin(Math.PI * progress) ** 1.3 * Math.exp(-progress * 1.4);
    samples[i] = ((softNoise - lowNoise) * 0.3 + reed * 0.28 * airPressure) * envelope;
  }
  return buffer;
}

export function createSquishyAudio() {
  let context;
  let voice;
  let muted = false;
  let disposed = false;
  let generation = 0;

  function stop() {
    generation++;
    if (!voice) return;
    const now = context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.008);
    voice.source.stop(now + 0.04);
    voice = null;
  }

  function play(releasing) {
    stop();
    if (muted || disposed || !window.AudioContext) return;
    const currentGeneration = generation;

    // Audio is optional; blocked or unavailable playback must leave the cat usable.
    try {
      context ??= new AudioContext({ latencyHint: 'interactive' });
      const start = () => {
        if (currentGeneration !== generation || muted || disposed || context.state !== 'running') return;
        const source = context.createBufferSource();
        const gain = context.createGain();
        source.buffer = makeSquishBuffer(context, releasing);
        gain.gain.value = releasing ? 0.3 : 0.36;
        source.connect(gain);
        gain.connect(context.destination);
        voice = { source, gain };
        source.onended = () => {
          source.disconnect();
          gain.disconnect();
          if (voice?.source === source) voice = null;
        };
        source.start();
      };
      if (context.state === 'running') start();
      else context.resume().then(start).catch(() => {});
    } catch {}
  }

  return {
    press: () => play(false),
    release: () => play(true),
    stop,
    setMuted(value) {
      muted = value;
      if (muted) stop();
    },
    dispose() {
      disposed = true;
      stop();
      if (context && context.state !== 'closed') context.close().catch(() => {});
    },
  };
}
