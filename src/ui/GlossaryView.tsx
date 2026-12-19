import { useState } from "react";
import { GLOSSARY_CATEGORIES, glossary } from "./glossary";

/** Help & Glossary: every term the game uses, searchable. */
export function GlossaryView() {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const all = glossary();
  const list = q ? all.filter((e) => e.term.toLowerCase().includes(q) || e.text.toLowerCase().includes(q)) : all;
  return (
    <section>
      <h2>Help &amp; Glossary</h2>
      <p className="hint">
        Tap any dotted word or small <span className="info static" aria-hidden="true">i</span> button around the game for a quick explanation. Everything is listed here too.
        The game plays itself while you're away; you only need to step in for tourneys, fusions and other choices.
      </p>
      <label className="search">
        Search terms <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. AGI, fusion, Soggy" />
      </label>
      {list.length === 0 && <p className="hint">No terms match “{query}”.</p>}
      {GLOSSARY_CATEGORIES.map((cat) => {
        const entries = list.filter((e) => e.category === cat);
        if (!entries.length) return null;
        return (
          <div key={cat} className="panel glossary">
            <h3>{cat}</h3>
            <dl>
              {entries.map((e) => (
                <div key={e.id} className="gloss-row">
                  <dt>{e.term}</dt>
                  <dd>{e.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </section>
  );
}
