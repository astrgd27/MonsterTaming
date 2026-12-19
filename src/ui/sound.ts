import type { FeedEntry } from "../engine/state";
import { getPrefs } from "./prefs";

/**
 * Tiny synthesized sound effects (WebAudio oscillators, no audio files). Off by default; turned
 * on in Save & Settings. Every call is a no-op when sound is off or WebAudio is missing.
 */
export type Blip = "tame" | "level" | "win" | "loss" | "test";

/** Notes per effect: [frequency Hz, start s, length s]. */
const NOTES: Record<Blip, [number, number, number][]> = {
  tame: [[660, 0, 0.09], [880, 0.09, 0.09], [1320, 0.18, 0.14]],
  level: [[523, 0, 0.08], [784, 0.08, 0.12]],
  win: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.25]],
  loss: [[392, 0, 0.14], [330, 0.14, 0.14], [262, 0.28, 0.3]],
  test: [[880, 0, 0.08]],
};

const VOLUME = 0.06;
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Plays an effect if sound is on. `force` plays it anyway (the Settings preview). */
export function play(blip: Blip, force = false) {
  if (!force && !getPrefs().sound) return;
  try {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + 0.01;
    for (const [freq, start, len] of NOTES[blip]) {
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = blip === "loss" ? "triangle" : "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t0 + start);
      gain.gain.linearRampToValueAtTime(VOLUME, t0 + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
      osc.connect(gain).connect(a.destination);
      osc.start(t0 + start);
      osc.stop(t0 + start + len + 0.02);
    }
  } catch {
    // Sound is a nicety: never let it break the game.
  }
}

/** Which effect new idle-loop feed entries call for (a tame beats a level-up), or null. Pure. */
export function blipForFeed(prev: readonly FeedEntry[], next: readonly FeedEntry[]): Blip | null {
  const newest = prev[0]?.at ?? -Infinity;
  const old = new Set(prev.filter((e) => e.at === newest).map((e) => e.text));
  const fresh = next.filter((e) => e.at > newest || (e.at === newest && !old.has(e.text)));
  if (fresh.some((e) => e.text.includes("joined your ranch"))) return "tame";
  if (fresh.some((e) => e.text.includes("reached level"))) return "level";
  return null;
}
