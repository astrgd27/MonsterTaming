import { StrictMode, Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { applyDisplayPrefs, getPrefs, usePrefs } from "./ui/prefs";
import "./ui/styles.css";

// The game (engine, content and screens) loads as its own chunk, so this entry stays small and
// the loading screen paints right away.
const App = lazy(() => import("./ui/App").then((m) => ({ default: m.App })));

applyDisplayPrefs(getPrefs());

function Root() {
  const prefs = usePrefs();
  useEffect(() => applyDisplayPrefs(prefs), [prefs]);
  return (
    <Suspense fallback={<main className="app"><p>Loading…</p></main>}>
      <App />
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
