import { useState } from "react";
import { content } from "../content";
import { exportSave, importSave } from "../engine/save/codec";
import { ConfirmButton } from "./ConfirmButton";
import { unlockLocation } from "./Onboarding";
import { NEW_GUIDE } from "./onboarding";
import { TEXT_SIZES, updatePrefs, usePrefs } from "./prefs";
import type { Game } from "./useGame";
import { CREDITS, GAME_TITLE, GAME_VERSION } from "./brand";
import { play } from "./sound";

export function SaveView({ game }: { game: Game }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const prefs = usePrefs();
  if (!game.state) return null;
  const state = game.state;
  const history = prefs.cards.history.filter((h) => content.unlocks.has(h.id));
  const earlier = state.unlocks.filter((id) => content.unlocks.has(id) && !history.some((h) => h.id === id));

  return (
    <section>
      <h2>Save &amp; Settings</h2>

      <div className="panel">
        <h3>Display</h3>
        <fieldset className="plain">
          <legend>Text size</legend>
          <div className="row small">
            {TEXT_SIZES.map((size) => (
              <label key={size} className={`pick ${prefs.textSize === size ? "checked" : ""}`}>
                <input type="radio" name="text-size" checked={prefs.textSize === size} onChange={() => updatePrefs((p) => ({ ...p, textSize: size }))} /> {size}%
              </label>
            ))}
          </div>
        </fieldset>
        <label className="toggle">
          <input type="checkbox" checked={prefs.highContrast} onChange={(e) => updatePrefs((p) => ({ ...p, highContrast: e.target.checked }))} /> High contrast
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={prefs.sound}
            onChange={(e) => {
              const on = e.target.checked;
              updatePrefs((p) => ({ ...p, sound: on }));
              if (on) play("test", true);
            }}
          />{" "}
          Sound effects (little blips for taming, level-ups and tourney results)
        </label>
        <p className="hint">These are kept in this browser, separate from your save. Animations follow your system's reduced-motion setting.</p>
      </div>

      <div className="panel">
        <h3>Guide</h3>
        <p className="hint">The getting-started tour points at the starter, scouting parties, taming, tourneys and offline play.</p>
        <button type="button" onClick={() => updatePrefs((p) => ({ ...p, guide: NEW_GUIDE }))} disabled={!prefs.guide.done}>
          {prefs.guide.done ? "Replay the guide" : "Guide is showing"}
        </button>
      </div>

      <div className="panel">
        <h3>What's new</h3>
        {history.length === 0 && <p className="hint">New systems you unlock from now on are listed here.</p>}
        <ul className="whats-new">
          {history.map((h) => {
            const u = content.unlocks.get(h.id)!;
            return (
              <li key={h.id}>
                <strong>{u.name}</strong> <span className="hint">· {new Date(h.at).toLocaleDateString()}</span>
                <div>{u.description}</div>
                <div className="hint">{unlockLocation(h.id)}</div>
              </li>
            );
          })}
        </ul>
        {earlier.length > 0 && (
          <details>
            <summary>Systems unlocked earlier ({earlier.length})</summary>
            <ul className="whats-new">
              {earlier.map((id) => {
                const u = content.unlocks.get(id)!;
                return (
                  <li key={id}>
                    <strong>{u.name}</strong>
                    <div>{u.description}</div>
                    <div className="hint">{unlockLocation(id)}</div>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>

      <div className="panel">
        <h3>Save</h3>
        <p className="hint">The game autosaves in this browser every 30 seconds and when you leave the tab.</p>
        <div className="row">
          <button onClick={async () => { await game.save(); setMessage("Saved."); }}>Save now</button>
          <button onClick={() => { setText(exportSave(state)); setMessage("Copy the text below to back up your save."); }}>Export</button>
          <ConfirmButton
            className=""
            disabled={!text.trim()}
            question="Replace your current game with this save?"
            confirmLabel="Import"
            onConfirm={async () => {
              try {
                await game.replace(importSave(text));
                setMessage("Save imported.");
              } catch (e) {
                setMessage(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            Import
          </ConfirmButton>
          <button
            className="danger"
            onClick={async () => {
              if (text.trim() !== "RESET") {
                setMessage("Type RESET in the box and press again to start over.");
                return;
              }
              await game.reset();
              setText("");
              setMessage("Started a new game.");
            }}
          >
            New game
          </button>
        </div>
        {message && <p className="message" role="status">{message}</p>}
        <label className="sr-only" htmlFor="save-string">Save string</label>
        <textarea id="save-string" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Save string (paste here to import, or type RESET for a new game)" />
      </div>
      <div className="panel about">
        <h3>About</h3>
        <p>
          <strong>{GAME_TITLE}</strong> <span className="hint">version {GAME_VERSION}</span>
        </p>
        <ul className="credits">
          {CREDITS.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </div>
    </section>
  );
}
