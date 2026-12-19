import { Portrait, UnknownPortrait } from "./art/Portrait";
import { useMemo, useState } from "react";
import { content } from "../content";
import { RANKS } from "../engine/data/schema";
import {
  FUSION_MIN_LEVEL,
  INHERITED_TRAITS,
  autoPickSkills,
  childFamily,
  crossFusionUnlocked,
  fuse,
  fusionCandidates,
  fusionFinder,
  fusionProblem,
  fusionUnlocked,
  childPlus,
  childStars,
  inheritSlots,
  isDuplicateFusion,
  plusLevelsUnlocked,
  skillInheritanceUnlocked,
  specialRecipePreview,
  specialRecipesUnlocked,
  TRIPLE_MIN_LEVEL,
  tripleChildPlus,
  tripleChildStars,
  tripleFuse,
  tripleFusionProblem,
  tripleFusionUnlocked,
  triplePreview,
} from "../engine/fusion";
import { heldCatalysts, mutationUnlocked } from "../engine/mutation";
import { displayName, type MonsterInstance } from "../engine/state";
import type { Game } from "./useGame";
import { ConfirmButton } from "./ConfirmButton";
import { announce } from "./announce";
import { Info, PlusBadge, RankBadge } from "./Info";
import { GrandFusionPanel } from "./GrandFusionPanel";
import { grandFusionUnlocked } from "../engine/grandfusion";

const familyName = (id: string | undefined) => (id ? (content.families.get(id)?.name ?? id) : "?");

function label(m: MonsterInstance) {
  const sp = content.species.get(m.species)!;
  return `${sp.art.emoji} ${displayName(content, m)}${m.mutation ? " 🧬" : ""}${m.stars ? ` ${"★".repeat(m.stars)}` : ""} ${sp.rank}${m.plus ? ` +${m.plus}` : ""} Lv ${m.level}`;
}

export function FusionView({ game }: { game: Game }) {
  const state = game.state!;
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [target, setTarget] = useState("");
  const [last, setLast] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [catalyst, setCatalyst] = useState("");
  const [trio, setTrio] = useState<[string, string, string]>(["", "", ""]);
  const picking = skillInheritanceUnlocked(state);
  const cross = crossFusionUnlocked(state);
  const pairs = useMemo(() => (target ? fusionFinder(state, content, target) : []), [state, target]);

  if (!fusionUnlocked(state)) {
    return (
      <section>
        <h2>Fusion</h2>
        <p className="hint">🔒 Fusion opens after you win the Backyard Brawl: Block Party Final.</p>
      </section>
    );
  }
  const options = [...state.roster].sort((x, y) => RANKS.indexOf(content.species.get(y.species)!.rank) - RANKS.indexOf(content.species.get(x.species)!.rank) || y.level - x.level);
  const ma = state.roster.find((m) => m.uid === a);
  const mb = state.roster.find((m) => m.uid === b);
  const sa = ma && content.species.get(ma.species);
  const sb = mb && content.species.get(mb.species);
  const problem = ma && mb ? fusionProblem(state, content, ma, mb) : null;
  const candidates = ma && mb && ma.uid !== mb.uid ? fusionCandidates(content, ma, mb, state.unlocks) : [];
  const parentSkills = ma && mb ? [...new Set([...ma.skills, ...mb.skills])] : [];
  const plusOn = plusLevelsUnlocked(state);
  const slots = ma && mb ? inheritSlots(ma, mb, plusOn) : 0;
  const duplicate = !!ma && !!mb && ma.uid !== mb.uid && isDuplicateFusion(state.unlocks, ma, mb);
  // Same-species pairs on the ranch, for the duplicate fusion hint.
  const dupSpecies = plusOn
    ? [...new Set(state.roster.filter((m) => m.level >= FUSION_MIN_LEVEL && !m.locked).map((m) => m.species))].filter(
        (id) => state.roster.filter((m) => m.species === id && m.level >= FUSION_MIN_LEVEL && !m.locked).length >= 2,
      )
    : [];
  const pickFor = (childId: string) => {
    const own = new Set(content.species.get(childId)!.learnset.filter((l) => l.level <= 1).map((l) => l.skill));
    return picked.filter((sk) => parentSkills.includes(sk) && !own.has(sk));
  };
  const toggleSkill = (sk: string) =>
    setPicked((cur) => (cur.includes(sk) ? cur.filter((x) => x !== sk) : cur.length < slots ? [...cur, sk] : cur));
  const resultFamily = sa && sb ? childFamily(content, sa.family, sb.family) : undefined;
  // Special recipes override the chart; an unfound one keeps its result secret.
  const special = ma && mb && ma.uid !== mb.uid ? specialRecipePreview(state, content, ma, mb) : null;
  const catalysts = mutationUnlocked(state) ? heldCatalysts(state, content) : [];
  const useCatalyst = catalysts.some((c) => c.id === catalyst) ? catalyst : null;
  const specialFound = content.bundle.specialRecipes.filter((r) => state.recipesFound.includes(r.id)).length;
  const tripleOn = tripleFusionUnlocked(state);
  const trioPicked = trio.every((u) => u);
  const tripleProblem = tripleOn && trioPicked ? tripleFusionProblem(state, content, trio) : null;
  const triple = tripleOn && trioPicked ? triplePreview(state, content, trio) : null;
  const trioMons = trio.map((u) => state.roster.find((m) => m.uid === u)).filter((m): m is MonsterInstance => !!m);
  const discovered = content.bundle.species.filter((s) => state.discovered.includes(s.id)).sort((x, y) => x.name.localeCompare(y.name));

  const select = (value: string, set: (v: string) => void, aria: string) => (
    <select value={value} onChange={(e) => { set(e.target.value); setPicked([]); }} aria-label={aria}>
      <option value="">Pick a parent</option>
      {options.map((m) => (
        <option key={m.uid} value={m.uid}>
          {label(m)} ({familyName(content.species.get(m.species)!.family)}){m.locked ? " 🔒" : ""}{m.level < FUSION_MIN_LEVEL ? " (too young)" : ""}
        </option>
      ))}
    </select>
  );

  return (
    <section>
      <h2>Fusion <Info id="fusion" /></h2>
      <p className="hint">
        Fuse two monsters (both level {FUSION_MIN_LEVEL}+) into a higher-rank child. Parents are used up; the child starts at level 1 with a plus
        level, better potentials, {picking ? "the parent skills you choose" : "up to two inherited skills"} and up to {INHERITED_TRAITS} of its parents' traits.{" "}
        {cross
          ? "Monsters from different families follow the family chart: the child is one rank above the higher parent, as far as that family goes."
          : "Cross-family fusion unlocks with the Route 66 Rally; until then both parents must share a family."}
      </p>
      {plusOn && (
        <p className="dup-hint">
          ✨ <strong>Duplicate fusion:</strong> fuse two of the same species to keep it and add <strong>+2 plus</strong> (on top of the higher parent).
          Each plus is +2% to every stat, and every 4 plus carries one more skill (up to 8).
          {dupSpecies.length > 0
            ? ` Pairs on your ranch: ${dupSpecies.slice(0, 6).map((id) => content.species.get(id)?.name ?? id).join(", ")}${dupSpecies.length > 6 ? "…" : ""}.`
            : " No same-species pairs (level 10+) on your ranch right now."}
        </p>
      )}
      <div className="row fusion-pick">{select(a, setA, "First parent")} <span>+</span> {select(b, setB, "Second parent")}</div>
      {specialRecipesUnlocked(state) && (
        <p className="hint">
          🍎 Special recipes: some named pairs fuse into one specific monster, whatever the chart says. Found {specialFound} of{" "}
          {content.bundle.specialRecipes.length}; the Field Guide has clues for the rest.
        </p>
      )}
      {special && (
        <p className="dup-hint">
          ✨ <strong>Special recipe!</strong>{" "}
          {special.found
            ? `${special.recipe.name}: this pair makes ${content.species.get(special.recipe.child)!.name}.`
            : "This pair hits a recipe you haven't found yet. Fuse it to find out what it makes."}
        </p>
      )}
      {sa && sb && !special && (
        <p className="meta">
          {familyName(sa.family)} + {familyName(sb.family)} → {resultFamily ? `${familyName(resultFamily)} family` : "no chart entry"} · {candidates.length} possible
          {candidates.length === 1 ? " child" : " children"}
        </p>
      )}
      {problem && <p className="error">{problem}</p>}
      {mutationUnlocked(state) && (
        <p className="row">
          🧬 Catalyst <Info id="catalyst" />:{" "}
          <select value={useCatalyst ?? ""} onChange={(e) => setCatalyst(e.target.value)} aria-label="Catalyst">
            <option value="">None</option>
            {catalysts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} × {state.inventory[c.id]} ({c.catalyst!.element})
              </option>
            ))}
          </select>{" "}
          <span className="hint">
            {catalysts.length === 0
              ? "No catalysts in the bag. They come from League 9 tourneys, the Space Coast areas and the UFO Museum expedition."
              : "Used up. The child is mutated: the catalyst's element joins (or replaces its second element), +10% to every stat and one trait from the catalyst's pool. Mutations never stack or pass down."}
          </span>
        </p>
      )}
      {picking && ma && mb && candidates.length > 0 && (
        <fieldset className="skill-picker">
          <legend>
            Skills to pass down: {picked.length}/{slots}{" "}
            <button type="button" onClick={() => setPicked(autoPickSkills(content, parentSkills, slots))}>Suggest</button>{" "}
            <button type="button" onClick={() => setPicked([])}>Clear</button>
          </legend>
          <p className="hint">
            {plusOn
              ? "More plus levels carry more skills: 2 + half the parents' average plus, plus 1 for every 4 plus on the higher parent, up to 8."
              : "More plus levels on the parents carry more skills (2 + half their average plus, up to 6)."}{" "}
            Skills the child already knows are skipped.
          </p>
          <div className="skill-options">
            {parentSkills.map((sk) => {
              const def = content.skills.get(sk)!;
              const on = picked.includes(sk);
              return (
                <label key={sk} className={on ? "on" : ""}>
                  <input type="checkbox" checked={on} disabled={!on && picked.length >= slots} onChange={() => toggleSkill(sk)} />
                  {def.name} <span className="hint">{def.kind}{def.power ? ` ${def.power}` : ""}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {candidates.length > 0 && (
        <div className="grid">
          {candidates.map((c) => {
            const secret = !!special && !special.found;
            const seen = state.discovered.includes(c.id) && !secret;
            const plus = childPlus(state.unlocks, ma!, mb!, c.id);
            const keeps = duplicate && c.id === ma!.species;
            return (
              <article key={c.id} className="card" style={{ borderColor: c.art.color }}>
                {seen ? <Portrait species={c} stars={childStars(ma!, mb!)} /> : <UnknownPortrait />}
                <div className="card-body">
                  <h3>
                    {seen ? c.name : "???"} {!secret && <RankBadge rank={c.rank} />} <PlusBadge plus={plus} />
                    {childStars(ma!, mb!) > 0 && <span className="stars"> <span aria-hidden="true">{"★".repeat(childStars(ma!, mb!))}</span><span className="sr-only">{childStars(ma!, mb!)} stars (half the parents' average)</span></span>}
                  </h3>
                  <p className="meta">
                    {secret ? "??? special result" : familyName(c.family)}
                    {special?.found ? " · special recipe" : ""}
                    {keeps ? " · duplicate fusion: keeps the species, +2 plus" : ""}
                  </p>
                  <p className="flavor">{secret ? "Something special. Fuse to find out." : seen ? c.flavor : "A monster you haven't met yet."}</p>
                  <ConfirmButton
                    className="active"
                    disabled={!!problem}
                    question={`Fuse ${displayName(content, ma!)} and ${displayName(content, mb!)}? Both are used up.`}
                    confirmLabel="Fuse"
                    onConfirm={() => {
                      const out = game.act((s, now) => {
                        const res = fuse(s, content, a, b, c.id, now, picking && pickFor(c.id).length > 0 ? pickFor(c.id) : undefined, useCatalyst);
                        return { state: res.state, result: res };
                      });
                      if (out) {
                        const recipe = out.recipe ? content.specialRecipes.get(out.recipe) : undefined;
                        const msg = `${displayName(content, out.child)} +${out.child.plus} was born!${out.child.mutation ? " It came out mutated!" : ""}${recipe ? ` You found a special recipe: ${recipe.name}.` : ""}`;
                        setLast(msg);
                        announce(msg);
                        setA("");
                        setB("");
                        setPicked([]);
                      }
                    }}
                  >
                    Fuse
                  </ConfirmButton>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {last && <p className="message">{last}</p>}
      {!ma && !mb && <p className="hint">Pick two parents above to see the possible children.</p>}

      {tripleOn && (
        <>
          <h3>Triple fusion <Info id="triple-fusion" /></h3>
          <p className="hint">
            Three monsters (each level {TRIPLE_MIN_LEVEL}+) in any order can make a legendary or a rank X mythic, but only by a secret recipe. The Field Guide has
            hints. The child keeps floor(average stars / 2), gets the average plus + 1 and draws traits from all three parents. Mythics can't be fused again.
          </p>
          <div className="row fusion-pick">
            {[0, 1, 2].map((i) => (
              <select
                key={i}
                value={trio[i]}
                aria-label={`Triple parent ${i + 1}`}
                onChange={(e) => setTrio((cur) => cur.map((u, j) => (j === i ? e.target.value : u)) as [string, string, string])}
              >
                <option value="">Pick a parent</option>
                {options.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {label(m)}{m.locked ? " 🔒" : ""}{m.level < TRIPLE_MIN_LEVEL ? " (too young)" : ""}
                  </option>
                ))}
              </select>
            ))}
          </div>
          {trioPicked && triple && (
            <p className="dup-hint">
              ✨ <strong>Triple recipe!</strong>{" "}
              {triple.found
                ? `${triple.recipe.name}: these three make ${content.species.get(triple.recipe.child)!.name}`
                : "These three hit a recipe you haven't found yet. Fuse them to find out what they make"}
              {` · +${tripleChildPlus(trioMons)}`}
              {tripleChildStars(trioMons) > 0 ? ` · ${"★".repeat(tripleChildStars(trioMons))}` : ""}.
            </p>
          )}
          {tripleProblem && <p className="error">{tripleProblem}</p>}
          <ConfirmButton
            className="active"
            disabled={!trioPicked || !!tripleProblem}
            question="Fuse these three? All three are used up."
            confirmLabel="Triple fuse"
            onConfirm={() => {
              const out = game.act((s, now) => {
                const res = tripleFuse(s, content, trio, now, { catalyst: useCatalyst });
                return { state: res.state, result: res };
              });
              if (out) {
                const recipe = content.tripleRecipes.get(out.recipe);
                const msg = `${displayName(content, out.child)} +${out.child.plus} was born!${out.child.mutation ? " It came out mutated!" : ""}${out.firstTime && recipe ? ` You found a triple recipe: ${recipe.name}.` : ""}`;
                setLast(msg);
                announce(msg);
                setTrio(["", "", ""]);
              }
            }}
          >
            Triple fuse
          </ConfirmButton>
        </>
      )}

      {grandFusionUnlocked(state) && <GrandFusionPanel game={game} />}

      <h3>Fusion finder</h3>
      <p className="hint">Pick a monster from your Field Guide to see which pairs on your ranch can make it.</p>
      <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Fusion target">
        <option value="">Choose a target</option>
        {discovered.map((s) => (
          <option key={s.id} value={s.id}>{s.art.emoji} {s.name} ({s.rank}, {familyName(s.family)})</option>
        ))}
      </select>
      {target && pairs.length === 0 && <p className="hint">No pair on your ranch can make that yet.</p>}
      {pairs.length > 0 && (
        <ul className="finder">
          {pairs.map((p) => {
            const x = state.roster.find((m) => m.uid === p.a)!;
            const y = state.roster.find((m) => m.uid === p.b)!;
            return (
              <li key={`${p.a}-${p.b}`}>
                <span>{label(x)} + {label(y)}</span>
                {p.problem ? <span className="hint"> · {p.problem}</span> : null}
                <button onClick={() => { setA(p.a); setB(p.b); setLast(null); }}>Use pair</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
