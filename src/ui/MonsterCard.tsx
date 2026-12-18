import type { Species, Stats } from "../engine/data/schema";
import { content } from "../content";

export function MonsterCard({ species, title, subtitle, stats, plus, stars, children }: {
  species: Species;
  /** Plus level from fusion, shown as a badge next to the rank. */
  plus?: number;
  /** Star tier (star ranks), shown next to the name. */
  stars?: number;
  title?: string;
  subtitle?: string;
  stats: Stats;
  children?: React.ReactNode;
}) {
  const family = content.families.get(species.family);
  return (
    <article className="card" style={{ borderColor: species.art.color }}>
      <div className="portrait" style={{ background: species.art.color + "33" }}>{species.art.emoji}</div>
      <div className="card-body">
        <h3>
          {title ?? species.name}{stars ? <span className="stars" title={`${stars} star${stars > 1 ? "s" : ""}: +${stars * 5}% stats`}> {"★".repeat(stars)}</span> : null} <span className="rank">{species.rank}</span>
          {plus ? <span className="plus-badge" title={`Plus ${plus}: +${plus * 2}% stats`}>+{plus}</span> : null}
        </h3>
        <p className="meta">
          {subtitle ? `${subtitle} · ` : ""}{family?.name} ·{" "}
          {species.elements.map((e) => {
            const el = content.elements.get(e);
            return <span key={e} className="element" style={{ background: el?.color }}>{el?.name}</span>;
          })}
        </p>
        <p className="stats">
          HP {stats.hp} · MP {stats.mp} · ATK {stats.atk} · DEF {stats.def} · WIS {stats.wis} · AGI {stats.agi}
        </p>
        {children}
      </div>
    </article>
  );
}
