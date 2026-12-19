/**
 * Procedural monster portraits: one small inline SVG per species, built from its data alone, so
 * every species (and any added later) gets art at no cost.
 *
 * - The family picks a motif kit: a body shape and signature props (props.ts, bodies.ts).
 * - The elements set the palette (palette.ts); a second element paints props and the belly.
 * - The rank sets size, outline weight, how many props show and flourishes (sparkles, crown, aura).
 * - The evolution line's first species seeds the body variant and eyes, so a line keeps its look
 *   and grows props and size as it evolves; the species id seeds small shifts (color, mouth, side).
 * - Overlays: a mutation glow in the catalyst element's color and star pips.
 *
 * Pure and deterministic: the same input always gives the same markup. No ids, filters or
 * gradients, so many portraits can sit on one page without clashing.
 */
import { BODIES } from "./bodies";
import { face, pickEyes, pickMouth, type Tone } from "./face";
import { glowFor, paletteFor } from "./palette";
import { FAMILY_BODIES, GRAND_FAMILIES, PROPS, type Ctx, type Layer } from "./props";
import { INK, circle, hash, n, path, pick, pts, rng, sparklePath, starPath, starPathRel } from "./svg";

export type PortraitRank = "F" | "E" | "D" | "C" | "B" | "A" | "S" | "X";

/** The species fields a portrait reads (a subset of the content Species). */
export interface PortraitSpecies {
  id: string;
  name: string;
  family: string;
  elements: readonly string[];
  rank: PortraitRank;
  tone: Tone;
  size: "tiny" | "small" | "medium" | "large" | "huge";
}

export interface PortraitOptions {
  /** First species of its evolution line (see lineRoots); defaults to the species itself. */
  line?: string;
  /** Element of the mutation catalyst: draws a glow outline in that color. */
  mutation?: string | null;
  /** Star tiers (0-5) drawn as gold pips. */
  stars?: number;
  /** Ascended stars (0-5) drawn as red pips after the gold ones. */
  ascended?: number;
}

export interface Portrait {
  svg: string;
  /** Species name plus a short description, for alt text. */
  alt: string;
}

interface RankStyle {
  scale: number;
  stroke: number;
  props: number;
}

export const RANK_STYLE: Record<PortraitRank, RankStyle> = {
  F: { scale: 0.74, stroke: 2.2, props: 1 },
  E: { scale: 0.79, stroke: 2.3, props: 2 },
  D: { scale: 0.84, stroke: 2.5, props: 2 },
  C: { scale: 0.88, stroke: 2.7, props: 3 },
  B: { scale: 0.92, stroke: 2.8, props: 3 },
  A: { scale: 0.95, stroke: 3, props: 4 },
  S: { scale: 0.98, stroke: 3.2, props: 3 },
  X: { scale: 1, stroke: 3.4, props: 3 },
};

const SIZE_NUDGE = { tiny: -0.04, small: -0.02, medium: 0, large: 0.02, huge: 0.04 } as const;
const CX = 50;
const CY = 60;
const GOLD = "#f2c443";

/** Maps every species to the first species of its evolution line (a species nothing evolves into is its own root). */
export function lineRoots(species: readonly { id: string; evolutions?: readonly { to: string }[] }[]): Map<string, string> {
  const parent = new Map<string, string>();
  for (const s of species) for (const e of s.evolutions ?? []) if (!parent.has(e.to)) parent.set(e.to, s.id);
  const out = new Map<string, string>();
  for (const s of species) {
    let root = s.id;
    const seen = new Set<string>();
    while (parent.has(root) && !seen.has(root)) {
      seen.add(root);
      root = parent.get(root)!;
    }
    out.set(s.id, root);
  }
  return out;
}

function crown(x: number, y: number, w: number, gem: string): string {
  return path(`M${pts(x - w, y)}L${pts(x - w - 1, y - 9)}L${pts(x - w / 2, y - 4)}L${pts(x, y - 11)}L${pts(x + w / 2, y - 4)}L${pts(x + w + 1, y - 9)}L${pts(x + w, y)}Z`, GOLD) + circle(x, y - 3, 1.8, gem, ' stroke="none"');
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Builds the portrait SVG and alt text for a species. */
export function portrait(sp: PortraitSpecies, opts: PortraitOptions = {}): Portrait {
  const own = rng(hash(sp.id));
  const line = rng(hash("line:" + (opts.line ?? sp.id)));
  const style = RANK_STYLE[sp.rank] ?? RANK_STYLE.F;
  const scale = style.scale + SIZE_NUDGE[sp.size];

  // Line traits: body variant and eyes stay the same through an evolution line.
  const bodies = FAMILY_BODIES[sp.family] ?? [["blob", "monster"]];
  const [bodyName, noun] = pick(line, bodies);
  const eyes = pickEyes(sp.tone, line);

  // Species traits: color shift, proportions, mouth, which side props favor.
  const hue = (own() - 0.5) * 28;
  const light = (own() - 0.5) * 0.12;
  const w = 30 * scale * (0.92 + own() * 0.16);
  const h = 28 * scale * (0.94 + own() * 0.12);
  const mouth = pickMouth(sp.tone, own);
  const side: 1 | -1 = own() < 0.5 ? 1 : -1;
  const blush = sp.tone === "cute" || own() < 0.25;
  const p = paletteFor(sp.elements, hue, light);
  const cy = CY + (28 - h) * 0.35;
  const body = BODIES[bodyName]!(CX, cy, w, h, own);
  const [fx, fy, fs] = body.face;

  const ctx: Ctx = { cx: CX, cy, w, h, top: body.top, fx, fy, fs, side, p, r: own };

  // Props: the family's signature prop always, then more by rank, picked by the species hash.
  const kit = PROPS[sp.family] ?? [];
  const chosen = kit.length ? [kit[0]!] : [];
  const rest = kit.slice(1);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(own() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  while (chosen.length < Math.min(style.props, kit.length)) chosen.push(rest.shift()!);
  const layers: Record<Layer, string> = { back: "", mid: "", front: "" };
  for (const prop of chosen) layers[prop.layer] += prop.draw(ctx);

  let out = circle(50, 52, 47, p.bg, ' stroke="none"');
  // Rank flourishes behind: an aura ring for S and X; Grand monsters get a ring of thirteen stars.
  const grand = GRAND_FAMILIES.has(sp.family);
  if (grand) {
    // Red and white stripes around the edge, and a blue arc of stars across the top.
    out += circle(50, 54, 44, "none", ` stroke="#d64a3a" stroke-width="3.5"`) + circle(50, 54, 44, "none", ` stroke="#fff" stroke-width="3.5" stroke-dasharray="5 5"`);
    let ring = "";
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.42;
      ring += starPathRel(50 + Math.cos(a) * 44, 54 + Math.sin(a) * 44, 4);
    }
    out += path(ring, "#fff", ' stroke="#2e5aa8" stroke-width="1.2"');
  } else if (sp.rank === "S" || sp.rank === "X") {
    out += circle(50, 54, 43, "none", ` stroke="${p.a}" stroke-width="3" stroke-dasharray="6 5" opacity=".9"`);
    if (sp.rank === "X") out += circle(50, 54, 37, "none", ` stroke="${p.s}" stroke-width="1.5" opacity=".8"`);
  }
  let g = layers.back;
  if (opts.mutation) {
    const glow = glowFor(opts.mutation);
    g += path(body.d, "none", ` stroke="${glow}" stroke-width="${n(style.stroke + 8)}" opacity=".75"`);
  }
  g += path(body.d, p.p);
  g += body.extra?.(p) ?? "";
  g += layers.mid;
  g += face(fx, fy, fs, sp.tone, eyes, mouth, blush, own);
  g += layers.front;

  // Rank flourishes in front: sparkles from C, a crown from A, orbiting stars for X.
  if ("CBASX".includes(sp.rank)) g += path(sparklePath(CX + side * 30, 22, 4.5), p.a, ' stroke-width="1.5"');
  if ("BASX".includes(sp.rank)) g += path(sparklePath(CX - side * 34, 40, 3.5), p.a, ' stroke-width="1.5"');
  if ("ASX".includes(sp.rank)) g += crown(CX, Math.max(14, ctx.top + 2), 8, sp.rank === "A" ? "#d64a3a" : p.a);
  if (sp.rank === "X" && !grand) g += path(starPath(14, 70, 4) + starPath(86, 66, 4) + starPath(80, 18, 3), "#ffe58a", ' stroke-width="1.2"');
  if (opts.mutation) {
    const glow = glowFor(opts.mutation);
    g += path(sparklePath(CX - side * 22, cy + h * 0.9, 3.5) + sparklePath(CX + side * 26, cy - h * 0.2, 3), glow, ' stroke-width="1.2"');
  }

  // Star pips along the bottom: gold for stars, red for ascended stars.
  const stars = Math.max(0, Math.min(5, opts.stars ?? 0));
  const asc = Math.max(0, Math.min(5, opts.ascended ?? 0));
  const pips = stars + asc;
  if (pips) {
    const gap = 9;
    const x0 = 50 - ((pips - 1) * gap) / 2;
    g += `<rect x="${n(x0 - 6)}" y="87" width="${n((pips - 1) * gap + 12)}" height="12" rx="6" fill="#fff7dc" stroke-width="1.2"/>`;
    let gold = "";
    let red = "";
    for (let i = 0; i < pips; i++) {
      const d = starPathRel(x0 + i * gap, 93, 4.2);
      if (i < stars) gold += d;
      else red += d;
    }
    if (gold) g += path(gold, GOLD, ' stroke-width="1.2"');
    if (red) g += path(red, "#e0483e", ' stroke-width="1.2"');
  }

  out += `<g stroke="${INK}" stroke-width="${n(style.stroke)}" stroke-linejoin="round" stroke-linecap="round">${g}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${out}</svg>`;

  const els = sp.elements.map(cap).join(" and ");
  const props = chosen.slice(0, 2).map((x) => x.label);
  const sizeWord = sp.size === "medium" ? "" : sp.size + " ";
  let alt = `${sp.name}: a ${sp.tone} ${sizeWord}${noun} in ${els} colors`;
  if (props.length) alt += ` with ${props.join(" and ")}`;
  if ("ASX".includes(sp.rank)) alt += sp.rank === "A" ? ", wearing a crown" : grand ? ", crowned under an arc of stars and stripes" : ", crowned and glowing";
  if (opts.mutation) alt += `, mutated with a ${cap(opts.mutation)} glow`;
  if (stars) alt += `, ${stars} star${stars > 1 ? "s" : ""}`;
  if (asc) alt += ` and ${asc} ascended`;
  return { svg, alt: alt + "." };
}

const cache = new Map<string, Portrait>();

/** Memoized portrait (the key covers every option). */
export function cachedPortrait(sp: PortraitSpecies, opts: PortraitOptions = {}): Portrait {
  const key = `${sp.id}|${opts.line ?? ""}|${opts.mutation ?? ""}|${opts.stars ?? 0}|${opts.ascended ?? 0}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = portrait(sp, opts);
    if (cache.size > 2000) cache.clear();
    cache.set(key, hit);
  }
  return hit;
}
