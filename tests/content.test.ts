import { rawContent, content } from "../src/content";
import { loadContent, ContentError } from "../src/engine/data/load";

describe("game content", () => {
  it("loads and passes every cross-reference check", () => {
    expect(content.species.size).toBeGreaterThan(0);
    // 28 at launch plus the seven Americana families and Grand Americana (Grand Fusion).
    expect(content.families.size).toBe(36);
  });

  it("gives every element at least one strength", () => {
    for (const e of content.bundle.elements) expect(e.strongAgainst.length).toBeGreaterThan(0);
  });

  it("lets every species learn a skill at level 1", () => {
    for (const s of content.bundle.species) expect(s.learnset.some((l) => l.level === 1)).toBe(true);
  });

  it("reports broken references with a clear message", () => {
    const broken = structuredClone(rawContent);
    broken.species[0]!.family = "not-a-family";
    expect(() => loadContent(broken)).toThrow(ContentError);
    expect(() => loadContent(broken)).toThrow(/unknown family "not-a-family"/);
  });

  it("rejects duplicate ids", () => {
    const broken = structuredClone(rawContent);
    broken.skills.push({ ...broken.skills[0]! });
    expect(() => loadContent(broken)).toThrow(/duplicate skill id/);
  });
});
