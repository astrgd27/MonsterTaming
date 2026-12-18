import type { Species, Stats } from "../engine/data/schema";
import type { Mutation } from "../engine/state";
import { content } from "../content";

export function MonsterCard({ species, title, subtitle, stats, plus, stars, ascended, mutation, children }: {
  species: Species;
  /** Plus level from fusion, shown as a badge next to the rank. */
  plus?: number;
  /** Star tier (star ranks), shown next to the name. */
  stars?: number;
  /** Ascended stars past the fifth (Ascension), shown after the stars. */
  ascended?: number;
  /** Mutation (mutation fusion): shown as a badge, and its elements replace the species' in the element chips. */
  mutation?: Mutation | null;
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
          {title ?? species.name}{stars ? <span className="stars" title={`${stars} star${stars > 1 ? "s" : ""}: +${stars * 5}% stats`}> {"★".repeat(stars)}</span> : null}{ascended ? <span className="stars ascended" title={`${ascended} ascended star${ascended > 1 ? "s" : ""}: +${ascended * 4}% stats`}>{"✪".repeat(ascended)}</span> : null} <span className="rank">{species.rank}</span>
          {mutation ? (
            <span className="mutation-badge" title={`Mutated by ${content.items.get(mutation.catalyst)?.name ?? mutation.catalyst}: +10% stats, ${content.traits.get(mutation.trait)?.name ?? mutation.trait}`}>
              🧬
            </span>
          ) : null}
          {plus ? <span className="plus-badge" title={`Plus ${plus}: +${plus * 2}% stats`}>+{plus}</span> : null}
        </h3>
        <p className="meta">
          {subtitle ? `${subtitle} · ` : ""}{family?.name} ·{" "}
          {(mutation?.elements ?? species.elements).map((e) => {
            const el = content.elements.get(e);
            return <span key={e} className="element" style={{ background: el?.color }}>{el?.name}</span>;
          })}
        </p>
        <p className="stats">
          HP {stats.hp} · MP {stats.mp} · ATK {stats.atk} · DEF {stats.def} · WIS {stats.wis} · AGI {stats.agi}
        </p>
        {mutation && <p className="meta">🧬 Mutated: {content.traits.get(mutation.trait)?.name ?? mutation.trait} ({content.traits.get(mutation.trait)?.description})</p>}
        {children}
      </div>
    </article>
  );
}
