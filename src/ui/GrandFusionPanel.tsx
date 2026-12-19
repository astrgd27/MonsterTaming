import { useState } from "react";
import { content } from "../content";
import { RANKS } from "../engine/data/schema";
import { GRAND_MIN_LEVEL, GRAND_REVEAL_AT, grandChildPlus, grandChildStars, grandFuse, grandFusionProblem, grandPreview, grandProgress } from "../engine/grandfusion";
import { displayName, type MonsterInstance } from "../engine/state";
import { busyUids } from "../engine/world";
import { ConfirmButton } from "./ConfirmButton";
import { Info } from "./Info";
import { announce } from "./announce";
import type { Game } from "./useGame";
import { useNow } from "./useNow";

function label(m: MonsterInstance) {
  const sp = content.species.get(m.species)!;
  return `${sp.art.emoji} ${displayName(content, m)}${m.mutation ? " 🧬" : ""}${m.stars ? ` ${"★".repeat(m.stars)}${"✪".repeat(m.ascended ?? 0)}` : ""} ${sp.rank}${m.plus ? ` +${m.plus}` : ""} Lv ${m.level}`;
}

const EMPTY: [string, string, string, string] = ["", "", "", ""];

/** Grand Fusion mode of the Fusion tab: a four-slot picker, the recipe's condition checklist, a preview and progress per recipe. */
export function GrandFusionPanel({ game }: { game: Game }) {
  const state = game.state!;
  const now = useNow(60_000);
  const [picks, setPicks] = useState<[string, string, string, string]>(EMPTY);
  const [last, setLast] = useState<string | null>(null);
  const busy = busyUids(state);
  const options = [...state.roster]
    .filter((m) => !content.species.get(m.species)!.grand)
    .sort((x, y) => RANKS.indexOf(content.species.get(y.species)!.rank) - RANKS.indexOf(content.species.get(x.species)!.rank) || y.level - x.level);
  const all = picks.every((u) => u);
  const preview = all ? grandPreview(state, content, picks, now) : null;
  const problem = all ? grandFusionProblem(state, content, picks, now) : null;
  const four = picks.map((u) => state.roster.find((m) => m.uid === u)).filter((m): m is MonsterInstance => !!m);
  const progress = grandProgress(state, content);

  return (
    <div className="panel grand-fusion">
      <h3>Grand Fusion <Info id="grand-fusion" /></h3>
      <p className="hint">
        Four particular monsters (each level {GRAND_MIN_LEVEL}+), in any order, make one rank X Grand monster, by secret grand recipe. Some recipes also ask for a
        plus level, a mutation, a piece of gear, stars or a holiday. All four are used up. The child keeps floor(average stars / 2), gets the average plus + 2,
        the best two parents' potentials and traits drawn from all four. Grand monsters can't be fused again.
      </p>
      <div className="row fusion-pick">
        {[0, 1, 2, 3].map((i) => (
          <select
            key={i}
            value={picks[i]}
            aria-label={`Grand parent ${i + 1}`}
            onChange={(e) => {
              setLast(null);
              setPicks((cur) => cur.map((u, j) => (j === i ? e.target.value : u)) as [string, string, string, string]);
            }}
          >
            <option value="">Pick a parent</option>
            {options.map((m) => (
              <option key={m.uid} value={m.uid}>
                {label(m)}{m.locked ? " 🔒" : ""}{busy.has(m.uid) ? " (away)" : ""}{m.level < GRAND_MIN_LEVEL ? " (too young)" : ""}
              </option>
            ))}
          </select>
        ))}
      </div>
      {all && preview && (
        <div className="dup-hint">
          <p>
            ✨ <strong>Grand recipe!</strong>{" "}
            {preview.found
              ? `${preview.recipe.name}: these four make ${content.species.get(preview.recipe.child)!.name}`
              : "These four hit a grand recipe you haven't made yet. Fuse them to find out what they make"}
            {` · +${grandChildPlus(four)}`}
            {grandChildStars(four) > 0 ? ` · ${"★".repeat(grandChildStars(four))}` : ""}.
          </p>
          {preview.conditions.length > 0 && (
            <ul className="checklist" aria-label="Recipe conditions">
              {preview.conditions.map((c) => (
                <li key={c.text}>
                  <span aria-hidden="true">{c.met ? "✅" : "⬜"}</span> {c.text}
                  <span className="sr-only">{c.met ? " (met)" : " (not met yet)"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {problem && <p className="error">{problem}</p>}
      <ConfirmButton
        className="active"
        disabled={!all || !!problem}
        question="Fuse these four? All four are used up."
        confirmLabel="Grand fuse"
        onConfirm={() => {
          const out = game.act((s, at) => {
            const res = grandFuse(s, content, picks, at);
            return { state: res.state, result: res };
          });
          if (out) {
            const recipe = content.grandRecipes.get(out.recipe);
            const msg = `${displayName(content, out.child)} +${out.child.plus} was born!${out.firstTime && recipe ? ` You made a grand recipe: ${recipe.name}.` : ""}`;
            setLast(msg);
            announce(msg);
            setPicks(EMPTY);
          }
        }}
      >
        Grand fuse
      </ConfirmButton>
      {last && <p className="message">{last}</p>}

      <h4>Grand recipes ({progress.filter((p) => p.found).length}/{progress.length})</h4>
      <p className="hint">Own {GRAND_REVEAL_AT} of a recipe's four parents and the Field Guide names them.</p>
      <ul className="finder recipes">
        {progress.map((p) => {
          const child = content.species.get(p.recipe.child)!;
          return (
            <li key={p.recipe.id}>
              <strong>{p.found ? `${p.recipe.name} → ${child.art.emoji} ${child.name}` : "❔ Unknown grand recipe"}</strong>
              <span className="hint"> · {p.owned}/4 parents on the ranch</span>
              <div className="bar" role="progressbar" aria-label={`${p.found ? p.recipe.name : "Unknown grand recipe"} parents owned`} aria-valuemin={0} aria-valuemax={4} aria-valuenow={p.owned}>
                <div style={{ width: `${(p.owned / 4) * 100}%`, background: p.found ? "#00b894" : "#f9ca24" }} />
              </div>
              <span className="hint">{p.found ? p.revealed.join(" + ") : p.recipe.hint}</span>
              {!p.found && p.revealed.length > 0 && <span> Parents you own: {p.revealed.join(", ")}.</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
