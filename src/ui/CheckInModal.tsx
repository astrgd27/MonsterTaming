import { content } from "../content";
import type { ProgressSummary } from "../engine/world";
import { useEffect, useRef } from "react";
import { announce } from "./announce";
import { useDialog } from "./useDialog";

function duration(ms: number) {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** "While you were away" summary shown after offline progress. */
export function CheckInModal({ summary, onClose }: { summary: ProgressSummary; onClose: () => void }) {
  const items = Object.entries(summary.items);
  const dialog = useDialog<HTMLDivElement>(onClose);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Read the summary out once for screen readers (the dialog's focus lands on its button).
    announce(`While you were away (${duration(summary.to - summary.from)}): ${list.current?.innerText.replace(/\n+/g, " ") ?? ""}`);
  }, [summary]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={dialog} className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="checkin-title" aria-describedby="checkin-list">
        <h2 id="checkin-title">While you were away ({duration(summary.to - summary.from)})</h2>
        <ul ref={list} id="checkin-list">
          {summary.battles > 0 && <li>Your parties fought {summary.battles} battles and won {summary.wins}.</li>}
          {summary.gold > 0 && <li>Earned {summary.gold} gold.</li>}
          {summary.levelUps.length > 0 && <li>{summary.levelUps.length} level-ups.</li>}
          {items.length > 0 && <li>Found {items.map(([id, n]) => `${content.items.get(id)?.name ?? id} × ${n}`).join(", ")}.</li>}
          {summary.recruits.length > 0 && (
            <li>New recruits: {summary.recruits.map((r) => content.species.get(r.species)?.name ?? r.species).join(", ")}.</li>
          )}
          {summary.hatched.length > 0 && (
            <li>Hatched: {summary.hatched.map((h) => content.species.get(h.species)?.name ?? h.species).join(", ")}.</li>
          )}
          {summary.evolutions.length > 0 && (
            <li>
              Evolved:{" "}
              {summary.evolutions.map((e) => `${content.species.get(e.from)?.name ?? e.from} → ${content.species.get(e.to)?.name ?? e.to}`).join(", ")}.
            </li>
          )}
          {Object.keys(summary.crafted ?? {}).length > 0 && (
            <li>The craft queue made {Object.entries(summary.crafted).map(([id, n]) => `${content.items.get(id)?.name ?? id} × ${n}`).join(", ")}.</li>
          )}
          {(summary.questsClaimed ?? 0) > 0 && <li>Auto-claimed {summary.questsClaimed} finished quest{summary.questsClaimed === 1 ? "" : "s"}.</li>}
          {(summary.expeditions ?? []).map((x, i) => (
            <li key={i}>
              🧭 The {content.expeditions.get(x.destination)?.name ?? x.destination} expedition came home with {x.gold} gold
              {Object.keys(x.items).length ? `, ${Object.entries(x.items).map(([id, n]) => `${content.items.get(id)?.name ?? id} × ${n}`).join(", ")}` : ""}.
            </li>
          ))}
          {summary.autoFed > 0 && <li>Hungry monsters ate {summary.autoFed} Ranch Kibble from the bag.</li>}
          {summary.released.length > 0 && <li>{summary.released.length} wild monsters wanted to join but the barn was full.</li>}
        </ul>
        <button className="active" data-autofocus onClick={onClose}>Back to the game</button>
      </div>
    </div>
  );
}
