import { blipForFeed, play } from "./sound";
import { newSeed } from "../platform/seed";
import { useCallback, useEffect, useRef, useState } from "react";
import { content } from "../content";
import { createNewGame, type GameState } from "../engine/state";
import { deserialize, serialize } from "../engine/save/codec";
import { syncTourneyGrants } from "../engine/tourney";
import { advance, nextEventAt, type ProgressSummary } from "../engine/world";
import { createDefaultStore } from "../platform/storage";

const SLOT = "main";
const AUTOSAVE_MS = 30_000;
const TICK_MS = 1_000;
/** Show the "while you were away" screen after at least this long. */
const CHECK_IN_MIN_MS = 2 * 60_000;
const store = createDefaultStore();

export type Game = ReturnType<typeof useGame>;

/**
 * Owns the game state: loads the save, catches up offline progress, ticks the idle loop
 * every second, and autosaves every 30 s and when the tab is hidden.
 */
export function useGame() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState<ProgressSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stateRef = useRef<GameState | null>(null);
  stateRef.current = state;

  const commit = useCallback((next: GameState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await store.load(SLOT);
        const now = Date.now();
        const loaded = saved ? syncTourneyGrants(deserialize(saved), content, now) : createNewGame(content, newSeed(), now);
        const away = now - loaded.lastSeenAt;
        const { state: caughtUp, summary } = advance(loaded, content, now);
        if (cancelled) return;
        commit(caughtUp);
        if (away >= CHECK_IN_MIN_MS && (summary.battles > 0 || summary.hatched.length > 0 || summary.evolutions.length > 0 || summary.expeditions.length > 0)) setCheckIn(summary);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [commit]);

  const persist = useCallback(async () => {
    const s = stateRef.current;
    if (!s) return;
    await store.save(SLOT, serialize({ ...s, lastSeenAt: Date.now() }));
  }, []);

  useEffect(() => {
    const tick = setInterval(() => {
      const s = stateRef.current;
      if (!s) return;
      if (nextEventAt(s) > Date.now()) return;
      const next = advance(s, content, Date.now()).state;
      const blip = blipForFeed(s.feed, next.feed);
      if (blip) play(blip);
      commit(next);
    }, TICK_MS);
    const save = setInterval(persist, AUTOSAVE_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") void persist();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(tick);
      clearInterval(save);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [persist, commit]);

  /** Apply a game action; errors become a notice instead of crashing the screen. */
  const act = useCallback(
    <T,>(fn: (s: GameState, now: number) => GameState | { state: GameState; result: T }): T | undefined => {
      const s = stateRef.current;
      if (!s) return undefined;
      try {
        // Catch up first so actions apply to the present.
        const current = advance(s, content, Date.now()).state;
        const out = fn(current, Date.now());
        if ("result" in out && "state" in out) {
          commit(out.state);
          void persist();
          setNotice(null);
          return out.result;
        }
        commit(out as GameState);
        void persist();
        setNotice(null);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : String(e));
      }
      return undefined;
    },
    [commit, persist],
  );

  const replace = useCallback(
    async (loaded: GameState) => {
      const next = syncTourneyGrants(loaded, content, Date.now());
      commit(next);
      await persist();
    },
    [commit, persist],
  );

  const reset = useCallback(async () => {
    await replace(createNewGame(content, newSeed(), Date.now()));
  }, [replace]);

  return { state, error, notice, setNotice, checkIn, dismissCheckIn: () => setCheckIn(null), act, save: persist, replace, reset };
}
