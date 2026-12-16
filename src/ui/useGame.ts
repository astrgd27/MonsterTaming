import { newSeed } from "../platform/seed";
import { useCallback, useEffect, useRef, useState } from "react";
import { content } from "../content";
import { createNewGame, type GameState } from "../engine/state";
import { deserialize, serialize } from "../engine/save/codec";
import { createDefaultStore } from "../platform/storage";

const SLOT = "main";
const AUTOSAVE_MS = 30_000;
const store = createDefaultStore();

/** Loads the save (or starts a new game), autosaves every 30 s and when the tab is hidden. */
export function useGame() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef<GameState | null>(null);
  stateRef.current = state;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await store.load(SLOT);
        const loaded = saved ? deserialize(saved) : createNewGame(content, newSeed(), Date.now());
        if (!cancelled) setState(loaded);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async () => {
    const s = stateRef.current;
    if (!s) return;
    const stamped = { ...s, lastSeenAt: Date.now() };
    await store.save(SLOT, serialize(stamped));
  }, []);

  useEffect(() => {
    const timer = setInterval(persist, AUTOSAVE_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") void persist();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [persist]);

  const replace = useCallback(
    async (next: GameState) => {
      setState(next);
      stateRef.current = next;
      await persist();
    },
    [persist],
  );

  const reset = useCallback(async () => {
    await replace(createNewGame(content, newSeed(), Date.now()));
  }, [replace]);

  return { state, error, save: persist, replace, reset };
}
