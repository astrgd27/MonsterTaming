import { Profiler, StrictMode, Suspense, lazy, useEffect, type ProfilerOnRenderCallback } from "react";
import { createRoot } from "react-dom/client";
import { applyDisplayPrefs, getPrefs, usePrefs } from "./ui/prefs";
import "./ui/styles.css";

// The game (engine, content and screens) loads as its own chunk, so this entry stays small and
// the loading screen paints right away.
const App = lazy(() => import("./ui/App").then((m) => ({ default: m.App })));

applyDisplayPrefs(getPrefs());

/** Dev only: render counts and times, readable as window.__renders (used to check per-tick render cost). */
const onRender: ProfilerOnRenderCallback = (_id, phase, actual) => {
  const w = window as unknown as { __renders?: { commits: number; total: number; max: number; updates: number } };
  const r = (w.__renders ??= { commits: 0, total: 0, max: 0, updates: 0 });
  r.commits++;
  if (phase === "update") r.updates++;
  r.total += actual;
  r.max = Math.max(r.max, actual);
};

function Root() {
  const prefs = usePrefs();
  useEffect(() => applyDisplayPrefs(prefs), [prefs]);
  return (
    <Suspense fallback={<main className="app"><p>Loading…</p></main>}>
      {import.meta.env.DEV ? (
        <Profiler id="app" onRender={onRender}>
          <App />
        </Profiler>
      ) : (
        <App />
      )}
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
