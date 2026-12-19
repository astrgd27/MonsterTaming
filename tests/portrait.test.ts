import { content } from "../src/content";
import { lineRoots, portrait } from "../src/ui/art/portrait";
import { ELEMENT_PAINT } from "../src/ui/art/palette";
import { PROPS, FAMILY_BODIES } from "../src/ui/art/props";
import { INK, contrast } from "../src/ui/art/svg";

const species = content.bundle.species;
const roots = lineRoots(species);
const art = (id: string, opts = {}) => {
  const sp = content.species.get(id)!;
  return portrait(sp, { line: roots.get(id), ...opts });
};
const bytes = (s: string) => new TextEncoder().encode(s).length;

describe("procedural portraits", () => {
  it("are deterministic for a species", () => {
    expect(art("fizzlet")).toEqual(art("fizzlet"));
    expect(art("fizzlet", { mutation: "fizz", stars: 3 })).toEqual(art("fizzlet", { mutation: "fizz", stars: 3 }));
  });

  it("render every species without throwing, as well-formed SVG with alt text", () => {
    for (const sp of species) {
      const p = portrait(sp, { line: roots.get(sp.id) });
      expect(p.svg.startsWith("<svg ")).toBe(true);
      expect(p.svg.endsWith("</svg>")).toBe(true);
      expect(p.svg).not.toMatch(/NaN|undefined|Infinity/);
      // No ids: many portraits share one page.
      expect(p.svg).not.toMatch(/\sid="/);
      expect(p.alt.startsWith(sp.name)).toBe(true);
    }
  });

  it("every family with species has a motif kit and body options", () => {
    for (const f of new Set(species.map((s) => s.family))) {
      expect(PROPS[f]?.length, f).toBeGreaterThanOrEqual(2);
      expect(FAMILY_BODIES[f]?.length, f).toBeGreaterThanOrEqual(1);
    }
  });

  it("stay within the size budget (average under 3 kB, none over 4.5 kB with overlays)", () => {
    const sizes = species.map((sp) => bytes(portrait(sp, { line: roots.get(sp.id) }).svg));
    const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    expect(avg).toBeLessThan(3000);
    expect(Math.max(...sizes)).toBeLessThan(4000);
    const heavy = species.map((sp) => bytes(portrait(sp, { line: roots.get(sp.id), mutation: "glow", stars: 5, ascended: 5 }).svg));
    expect(Math.max(...heavy)).toBeLessThan(4500);
  });

  it("give siblings distinct portraits", () => {
    const seen = new Map<string, string>();
    for (const sp of species) {
      const svg = portrait(sp, { line: roots.get(sp.id) }).svg;
      expect(seen.get(svg), `${sp.id} looks exactly like ${seen.get(svg)}`).toBeUndefined();
      seen.set(svg, sp.id);
    }
  });

  it("keep an evolution line's look: same body and eyes, bigger at higher rank", () => {
    const root = species.find((s) => s.id === "fizzlet")!;
    const child = content.species.get(root.evolutions[0]!.to)!;
    expect(roots.get(child.id)).toBe("fizzlet");
    const bodyOf = (svg: string) => svg.match(/<path d="([^"]+)" fill="#[0-9a-f]{6}"\/>/)?.[0];
    expect(bodyOf(art(child.id).svg)).not.toEqual(bodyOf(art("fizzlet").svg));
    // The line seed picks the body variant: a lone render of the child seeded as its own line may differ, the line render matches the root's noun.
    expect(art(child.id).alt.split(" in ")[0]!.split(" ").slice(-2)).toEqual(art("fizzlet").alt.split(" in ")[0]!.split(" ").slice(-2));
  });

  it("draw overlays: mutation glow and star pips", () => {
    const plain = art("fizzlet").svg;
    const mutated = art("fizzlet", { mutation: "spark" });
    expect(mutated.svg).not.toEqual(plain);
    expect(mutated.alt).toMatch(/Spark glow/);
    const starred = art("fizzlet", { stars: 3, ascended: 2 });
    expect(starred.svg).toContain("#f2c443");
    expect(starred.svg).toContain("#e0483e");
    expect(starred.alt).toMatch(/3 stars and 2 ascended/);
  });

  it("use an outline dark enough to stand out on every element's colors", () => {
    for (const paint of Object.values(ELEMENT_PAINT)) {
      expect(contrast(INK, paint.body)).toBeGreaterThanOrEqual(3);
      expect(contrast(INK, paint.light)).toBeGreaterThanOrEqual(3);
    }
  });
});
