import { content } from "../content";
import type { MonsterInstance } from "../engine/state";
import { displayName } from "../engine/state";

/** Checkbox list for choosing up to `max` monsters. `unavailable` greys out monsters (by uid) with the reason as a tooltip. */
export function MonsterPicker({ monsters, selected, max, onChange, unavailable }: {
  monsters: MonsterInstance[];
  selected: string[];
  max: number;
  onChange: (uids: string[]) => void;
  unavailable?: Record<string, string>;
}) {
  if (monsters.length === 0) return <p className="hint">No monsters can join this right now: they may be away on an expedition, busy, or not allowed by the rules.</p>;
  return (
    <div className="picker" role="group" aria-label={`Choose up to ${max} monsters`}>
      <span className="hint picker-count" aria-live="polite">Picked {selected.length}/{max}</span>
      {monsters.map((m) => {
        const sp = content.species.get(m.species);
        const checked = selected.includes(m.uid);
        const blocked = unavailable?.[m.uid];
        const full = !checked && (selected.length >= max || !!blocked);
        return (
          <label key={m.uid} className={`pick ${checked ? "checked" : ""} ${full ? "disabled" : ""}`} title={blocked}>
            <input
              type="checkbox"
              checked={checked}
              disabled={full}
              onChange={() => onChange(checked ? selected.filter((u) => u !== m.uid) : [...selected, m.uid])}
            />
            <span aria-hidden="true">{sp?.art.emoji}</span> {displayName(content, m)}
            {m.stars ? <span className="stars"> <span aria-hidden="true">{"★".repeat(m.stars)}{"✪".repeat(m.ascended ?? 0)}</span><span className="sr-only">{m.stars + (m.ascended ?? 0)} stars</span></span> : null}{" "}
            <span className="hint">Lv {m.level}</span>{m.plus ? <span className="plus-badge">+{m.plus}</span> : null}{blocked ? <span className="hint"> · played an earlier round</span> : null}
          </label>
        );
      })}
    </div>
  );
}
