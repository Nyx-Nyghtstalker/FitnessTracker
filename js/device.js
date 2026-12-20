// Beeps, speech and the screen wake lock, shared by the stretch timer and the
// workout rest timer. All optional: each fails quietly where iOS doesn't allow it.
// iOS only lets audio, speech and wake lock start inside a real tap, so callers
// run audio.unlock() / wakeLock.on() synchronously in their click handlers.

export function createDevice(getSettings) {
  const audio = {
    ctx: null,
    unlock() {
      if (!getSettings().sound) return;
      try {
        this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch { /* no audio, fine */ }
    },
    beep(freq, dur, count) {
      if (!getSettings().sound || !this.ctx) return;
      try {
        for (let i = 0; i < count; i++) {
          const t0 = this.ctx.currentTime + i * (dur + 0.08);
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          osc.connect(gain).connect(this.ctx.destination);
          osc.start(t0);
          osc.stop(t0 + dur + 0.02);
        }
      } catch { /* ignore */ }
    },
  };

  function say(text) {
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    } catch { /* ignore */ }
  }

  const wakeLock = {
    lock: null,
    async on() {
      try {
        if ('wakeLock' in navigator && !this.lock) {
          this.lock = await navigator.wakeLock.request('screen');
          this.lock.addEventListener('release', () => { this.lock = null; });
        }
      } catch { /* not supported or denied: screen may dim, timers still correct */ }
    },
    off() {
      this.lock?.release?.();
      this.lock = null;
    },
  };

  return { audio, say, wakeLock };
}
