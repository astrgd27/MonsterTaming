import { useState } from "react";
import { content } from "../content";
import type { MonsterInstance } from "../engine/state";
import { autoArrangeGrid, findBingos, swapTraitSlots } from "../engine/traitgrid";
import type { Game } from "./useGame";

const STAT_LABEL: Record<string, string> = { hp: "HP", mp: "MP", atk: "ATK", def: "DEF", wis: "WIS", agi: "AGI" };

/** 3x3 trait grid: tap one slot, then another, to swap them. Bingo lines are highlighted. */
export function TraitGridPanel({ game, m }: { game: Game; m: MonsterInstance }) {
  const [picked, setPicked] = useState<number | null>(null);
  const bingos = findBingos(content, m.traits);
  const lit = new Set(bingos.flatMap((b) => [...b.line]));

  const tap = (i: number) => {
    if (picked === null) return setPicked(i);
    if (picked !== i) game.act((s) => swapTraitSlots(s, m.uid, picked, i));
    setPicked(null);
  };

  return (
    <>
      <h3>Trait grid</h3>
      <p className="hint">Three traits sharing a tag in a row, column or diagonal score a bingo. Tap two slots to swap them.</p>
      <div className="trait-grid" role="grid" aria-label="Trait grid">
        {m.traits.map((t, i) => {
          const trait = t ? content.traits.get(t) : undefined;
          return (
            <button
              key={i}
              className={`slot ${t ? "" : "empty"} ${lit.has(i) ? "bingo" : ""} ${picked === i ? "picked" : ""}`}
              onClick={() => tap(i)}
              title={trait ? `${trait.name}: ${trait.description}` : "Empty slot"}
              aria-label={trait ? `${trait.name}, tags ${trait.tags.join(", ")}` : `Empty slot ${i + 1}`}
            >
              {trait ? (
                <>
                  <strong>{trait.name}</strong>
                  <span className="tags">{trait.tags.join(" · ")}</span>
                </>
              ) : (
                <span className="tags">empty</span>
              )}
            </button>
          );
        })}
      </div>
      {bingos.length > 0 ? (
        <p className="meta">Bingo! {bingos.map((b) => `${b.name} (+${Math.round(b.bonus * 100)}% ${STAT_LABEL[b.stat]})`).join(", ")}</p>
      ) : (
        <p className="hint">No bingos yet. Fusion passes traits down, so pick parents whose traits share tags.</p>
      )}
      <button onClick={() => { setPicked(null); game.act((s) => autoArrangeGrid(s, content, m.uid)); }}>Auto-arrange</button>
    </>
  );
}
