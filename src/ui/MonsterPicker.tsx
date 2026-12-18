import { content } from "../content";
import type { MonsterInstance } from "../engine/state";
import { displayName } from "../engine/state";

/** Checkbox list for choosing up to `max` monsters. */
export function MonsterPicker({ monsters, selected, max, onChange }: {
  monsters: MonsterInstance[];
  selected: string[];
  max: number;
  onChange: (uids: string[]) => void;
}) {
  if (monsters.length === 0) return <p className="hint">No free monsters.</p>;
  return (
    <div className="picker">
      {monsters.map((m) => {
        const sp = content.species.get(m.species);
        const checked = selected.includes(m.uid);
        const full = !checked && selected.length >= max;
        return (
          <label key={m.uid} className={`pick ${checked ? "checked" : ""} ${full ? "disabled" : ""}`}>
            <input
              type="checkbox"
              checked={checked}
              disabled={full}
              onChange={() => onChange(checked ? selected.filter((u) => u !== m.uid) : [...selected, m.uid])}
            />
            {sp?.art.emoji} {displayName(content, m)}{m.stars ? <span className="stars"> {"★".repeat(m.stars)}</span> : null} <span className="hint">Lv {m.level}</span>{m.plus ? <span className="plus-badge">+{m.plus}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
