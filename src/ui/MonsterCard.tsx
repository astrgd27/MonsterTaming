import type { Species, Stats } from "../engine/data/schema";
import type { Mutation } from "../engine/state";
import { content } from "../content";
import { Portrait } from "./art/Portrait";
import { ElementChip, PlusBadge, RankBadge, StarsBadge, StatLine, Term } from "./Info";

export function MonsterCard({ species, title, subtitle, stats, plus, stars, ascended, mutation, children, guide }: {
  /** data-guide hook for the first-run guide. */
  guide?: string;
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
  subtitle?: React.ReactNode;
  stats: Stats;
  children?: React.ReactNode;
}) {
  const family = content.families.get(species.family);
  return (
    <article className="card" style={{ borderColor: species.art.color }} data-guide={guide}>
      <Portrait species={species} mutation={mutation} stars={stars} ascended={ascended} />
      <div className="card-body">
        <h3>
          {title ?? species.name}
          <StarsBadge stars={stars ?? 0} ascended={ascended ?? 0} /> <RankBadge rank={species.rank} />
          {mutation ? (
            <Term
              id="mutation"
              className="mutation-term"
              extra={`Mutated by ${content.items.get(mutation.catalyst)?.name ?? mutation.catalyst}: ${content.traits.get(mutation.trait)?.name ?? mutation.trait}.`}
            >
              <span className="mutation-badge"><span aria-hidden="true">🧬</span><span className="sr-only">Mutated</span></span>
            </Term>
          ) : null}
          <PlusBadge plus={plus ?? 0} />
        </h3>
        <p className="meta">
          {subtitle ? <>{subtitle} · </> : ""}{family?.name} ·{" "}
          {(mutation?.elements ?? species.elements).map((e) => <ElementChip key={e} id={e} />)}
        </p>
        <StatLine stats={stats} />
        {mutation && <p className="meta">🧬 Mutated: {content.traits.get(mutation.trait)?.name ?? mutation.trait} ({content.traits.get(mutation.trait)?.description})</p>}
        {children}
      </div>
    </article>
  );
}
