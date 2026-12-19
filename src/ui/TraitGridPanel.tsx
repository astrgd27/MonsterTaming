import { useState } from "react";
import { content } from "../content";
import type { MonsterInstance } from "../engine/state";
import { autoArrangeGrid, findBingos, swapTraitSlots } from "../engine/traitgrid";
import type { Game } from "./useGame";
import { Info } from "./Info";

const STAT_LABEL: Record<string, string> = { hp: "HP", mp: "MP", atk: "ATK", def: "DEF", wis: "WIS", agi: "AGI" };

/** Trait grid (3x3, or 4x4 after the Tornado Alley semifinal): tap one slot, then another, to swap them. Bingo lines are highlighted. */
export function TraitGridPanel({ game, m }: { game: Game; m: MonsterInstance }) {
  const [picked, setPicked] = useState<number | null>(null);
  const bingos = findBingos(content, m.traits);
  const lit = new Set(bingos.flatMap((b) => [...b.line]));
  const four = m.traits.length === 16;

  const tap = (i: number) => {
    if (picked === null) return setPicked(i);
    if (picked !== i) game.act((s) => swapTraitSlots(s, m.uid, picked, i));
    setPicked(null);
  };

  return (
    <>
      <h3>Trait grid <Info id="trait-grid" /></h3>
      <p className="hint">
        {four
          ? "Four traits sharing a tag in a row, column or diagonal score a bingo (worth a bit more than a line of three)."
          : "Three traits sharing a tag in a row, column or diagonal score a bingo."}{" "}
        Tap two slots to swap them.
      </p>
      <div className={`trait-grid ${four ? "four" : ""}`} role="group" aria-label={four ? "Trait grid, 4 by 4" : "Trait grid, 3 by 3"}>
        {m.traits.map((t, i) => {
          const trait = t ? content.traits.get(t) : undefined;
          return (
            <button
              key={i}
              className={`slot ${t ? "" : "empty"} ${lit.has(i) ? "bingo" : ""} ${picked === i ? "picked" : ""}`}
              onClick={() => tap(i)}
              title={trait ? `${trait.name}: ${trait.description}` : "Empty slot"}
              aria-pressed={picked === i}
            >
              {trait ? (
                <>
                  <strong><span aria-hidden="true">{lit.has(i) ? "★ " : ""}</span>{trait.name}</strong>
                  <span className="tags"><span className="sr-only">, tags </span>{trait.tags.join(" · ")}</span>
                </>
              ) : (
                <span className="tags">empty<span className="sr-only"> slot {i + 1}</span></span>
              )}
              {lit.has(i) && <span className="sr-only">, in a bingo line</span>}
            </button>
          );
        })}
      </div>
      {bingos.length > 0 ? (
        <p className="meta">Bingo! {bingos.map((b) => `${b.name} (+${Math.round(b.bonus * 1000) / 10}% ${STAT_LABEL[b.stat]})`).join(", ")}</p>
      ) : (
        <p className="hint">No bingos yet. Fusion passes traits down, so pick parents whose traits share tags.</p>
      )}
      <button onClick={() => { setPicked(null); game.act((s) => autoArrangeGrid(s, content, m.uid)); }}>Auto-arrange</button>
    </>
  );
}
