/* Dorak · sound + haptics (design feel.js, with types). Every sound is synthesised (no audio files), every buzz is a short pattern.
   Browsers only allow sound after the person has tapped something, which is always true here:
   each of these follows a tap (book, take, call next).
   Haptics: the phone apps use @capacitor/haptics (iPhone ignores navigator.vibrate); the web uses navigator.vibrate. */
import { Capacitor } from '@capacitor/core';

const KEY = 'dorak-sounds';
const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
/** Profile → Settings → Sounds. Off also stops the buzzes that come with a sound. */
export const feel = { on: saved !== 'off' };
export const setFeel = (on: boolean) => {
  feel.on = on;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage blocked: this session only */ }
};

let ctx: AudioContext | undefined;
const ac = () => {
  ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

/** One buzz (ms) or a pattern [on, off, on, …]. In the apps each "on" is a Taptic / vibrator impact sized by its length. */
const vibrate = (p: number | number[]) => {
  if (!Capacitor.isNativePlatform()) {
    try { navigator.vibrate?.(p); } catch { /* not supported */ }
    return;
  }
  void import('@capacitor/haptics').then(({ Haptics, ImpactStyle }) => {
    const parts = Array.isArray(p) ? p : [p];
    let at = 0;
    parts.forEach((ms, i) => {
      if (i % 2 === 0) {
        const style = ms <= 12 ? ImpactStyle.Light : ms <= 40 ? ImpactStyle.Medium : ImpactStyle.Heavy;
        setTimeout(() => void Haptics.impact({ style }).catch(() => {}), at);
      }
      at += ms;
    });
  }).catch(() => {});
};

function tone(freq: number, at: number, dur: number, vol = 0.18) {
  const a = ac(), t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(at: number, dur: number, vol: number, cutoff: number) {
  const a = ac(), t = a.currentTime + at, len = Math.ceil(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = buf; f.type = 'highpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination); src.start(t);
}

const play = (fn: () => void) => { if (!feel.on) return; try { fn(); } catch { /* audio unavailable */ } };

// a ticket printer: one dry click per line of paper
export const printSound = (steps: number, every: number) => play(() => { for (let i = 0; i < steps; i++) noise(i * every, 0.03, 0.22, 2600); vibrate(Array.from({ length: steps }, (_, i) => (i % 2 ? Math.round(every * 1000) - 6 : 6))); });
export const tearSound = () => play(() => { noise(0, 0.22, 0.4, 900); noise(0.05, 0.12, 0.25, 3000); vibrate(18); });
export const tick = () => play(() => noise(0, 0.025, 0.18, 4000));
// the two-tone clinic display chime ("ding-dong")
export const chime = () => play(() => { tone(659.3, 0, 1.1); tone(523.3, 0.38, 1.5); vibrate(25); });
// your number: the chime twice as loud, plus a strong buzz you feel in a pocket
export const yourTurn = () => play(() => { tone(659.3, 0, 1.1, 0.3); tone(523.3, 0.38, 1.6, 0.3); tone(659.3, 1.2, 1.1, 0.3); tone(523.3, 1.58, 1.8, 0.3); vibrate([70, 90, 70, 90, 260]); });
// a dose taken: a soft "plip" like a pill dropping into water
export const plip = () => play(() => { const a = ac(), t = a.currentTime, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.12); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.2); vibrate(12); });
export const tap = () => vibrate(8);
