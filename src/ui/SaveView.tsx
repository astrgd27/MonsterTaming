import { useState } from "react";
import { exportSave, importSave } from "../engine/save/codec";
import type { useGame } from "./useGame";

export function SaveView({ game }: { game: ReturnType<typeof useGame> }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  if (!game.state) return null;

  return (
    <section>
      <h2>Save</h2>
      <p className="hint">The game autosaves in this browser every 30 seconds and when you leave the tab.</p>
      <div className="row">
        <button onClick={async () => { await game.save(); setMessage("Saved."); }}>Save now</button>
        <button onClick={() => { setText(exportSave(game.state!)); setMessage("Copy the text below to back up your save."); }}>Export</button>
        <button
          onClick={async () => {
            try {
              await game.replace(importSave(text));
              setMessage("Save imported.");
            } catch (e) {
              setMessage(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          Import
        </button>
        <button
          className="danger"
          onClick={async () => {
            if (text.trim() !== "RESET") {
              setMessage('Type RESET in the box and press again to start over.');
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
      {message && <p className="message">{message}</p>}
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Save string" />
    </section>
  );
}
