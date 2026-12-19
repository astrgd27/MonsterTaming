import type { Palette } from "./palette";
import { INK, circle, ellipse, n, path, pts, roundRect, sparklePath, starPath, starPathRel } from "./svg";

/** Where a prop is drawn: behind the body, over the body under the face, or in front of everything. */
export type Layer = "back" | "mid" | "front";

/** What a prop sees: the body box, the face, the palette, a seeded random and which side props favor. */
export interface Ctx {
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Current top (y) above the body; top props move it up so crowns stack above them. */
  top: number;
  fx: number;
  fy: number;
  fs: number;
  /** 1 = props on the right, -1 = on the left (from the species hash). */
  side: 1 | -1;
  p: Palette;
  r: () => number;
}

export interface Prop {
  /** Short words for the alt text ("a bottle cap"). */
  label: string;
  layer: Layer;
  draw: (c: Ctx) => string;
}

/** A thick colored stroke with an ink outline (cords, straws, handles). */
function tube(d: string, color: string, width = 3): string {
  return `<path d="${d}" fill="none" stroke-width="${n(width + 2.5)}"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}"/>`;
}

const sx = (c: Ctx, k = 0) => c.cx + c.side * (c.w + k);
const RED = "#d64a3a";
const BLUE = "#2e5aa8";
const CREAM = "#fff7dc";
const GOLD = "#f2c443";
const GREEN = "#4fae3e";
const WOOD = "#a8743f";

function ears(color: (c: Ctx) => string): Prop["draw"] {
  return (c) => {
    const y = c.top + c.h * 0.2;
    const e = (s: number) => {
      const x = c.cx + s * c.w * 0.55;
      return path(`M${pts(x - 7, y + 4)}L${pts(x + s * 3, y - 12)}L${pts(x + 7, y + 4)}Z`, color(c)) + path(`M${pts(x - 3, y + 1)}L${pts(x + s * 2, y - 7)}L${pts(x + 3, y + 1)}Z`, c.p.l, ' stroke="none"');
    };
    c.top -= 8;
    return e(-1) + e(1);
  };
}

function bubbles(c: Ctx): string {
  const x = sx(c, 4);
  const y = c.cy - c.h * 0.3;
  return circle(x, y, 3.5, c.p.l) + circle(x + c.side * 4, y - 8, 2.5, c.p.l) + circle(x - c.side * 1, y - 15, 1.8, c.p.l);
}

function sparks(c: Ctx, color: string): string {
  return path(sparklePath(sx(c, 6), c.top + 4, 4), color) + path(sparklePath(c.cx - c.side * (c.w + 3), c.cy - c.h * 0.6, 3), color);
}

function popcorn(c: Ctx): string {
  const x = sx(c, 1);
  const y = c.cy + c.h * 0.45;
  return (
    circle(x - 3, y - 6, 3, CREAM) + circle(x + 3, y - 6, 3, CREAM) + circle(x, y - 9, 3, CREAM) +
    path(`M${pts(x - 6, y - 4)}H${n(x + 6)}L${pts(x + 4.5, y + 7)}H${n(x - 4.5)}Z`, "#fff") +
    path(`M${pts(x - 2, y - 4)}L${pts(x - 1.5, y + 7)}M${pts(x + 2, y - 4)}L${pts(x + 1.5, y + 7)}`, "none", ` stroke="${RED}" stroke-width="2"`)
  );
}

function ribbon(c: Ctx, color: string): string {
  const x = sx(c, -2);
  const y = c.cy + c.h * 0.25;
  return path(`M${pts(x - 3, y)}L${pts(x - 5, y + 10)}L${pts(x - 1, y + 8)}L${pts(x + 1, y + 11)}L${pts(x + 3, y)}Z`, RED) + circle(x, y, 4.5, color) + circle(x, y, 1.8, CREAM, ' stroke="none"');
}

function antenna(c: Ctx, color: string): string {
  const t = c.top;
  c.top -= 12;
  return path(`M${pts(c.cx, t)}V${n(t - 10)}`, "none") + circle(c.cx, t - 11, 2.5, color);
}

function smallStars(c: Ctx, color: string): string {
  return path(starPath(sx(c, 6), c.top + 2, 4) + starPath(c.cx - c.side * (c.w + 4), c.cy - c.h * 0.7, 3), color);
}

function flashlight(c: Ctx): string {
  const x = sx(c, 0);
  const y = c.cy + c.h * 0.35;
  return path(`M${pts(x, y)}L${pts(x + c.side * 16, y - 8)}V${n(y + 8)}Z`, "#fff6a0", ' stroke="none" opacity=".75"') + path(roundRect(x - 5, y - 3, 10, 6, 2), c.p.s);
}

function moon(c: Ctx): string {
  const x = sx(c, 5);
  const y = c.top + 2;
  return path(`M${pts(x, y - 7)}A7 7 0 1 0 ${pts(x + 6, y + 4)}A5.5 5.5 0 1 1 ${pts(x, y - 7)}Z`, "#ffe58a");
}

/** Families drawn with the Grand flourish: a stars-and-stripes ring in place of the plain rank X rings. */
export const GRAND_FAMILIES: ReadonlySet<string> = new Set(["grand-americana"]);

/** Family motif kits: the props a family draws from, signature prop first. */
export const PROPS: Record<string, Prop[]> = {
  "soda-pop": [
    { label: "a bottle cap", layer: "front", draw: (c) => { const cw = Math.max(5, c.w * 0.42); const t = c.top; c.top -= 6; return path(`M${pts(c.cx - cw, t + 1)}l1.5-6${Array.from({ length: 4 }, () => "h" + n((cw * 2 - 3) / 4)).join("")}l1.5 6Z`, c.p.a); } },
    { label: "rising bubbles", layer: "front", draw: bubbles },
    { label: "a striped straw", layer: "back", draw: (c) => tube(`M${pts(c.cx + c.side * 2, c.top + 6)}L${pts(c.cx + c.side * 10, c.top - 10)}L${pts(c.cx + c.side * 16, c.top - 12)}`, c.p.a, 3.5) },
    { label: "a fizzy label", layer: "mid", draw: (c) => path(sparklePath(c.cx - c.side * c.w * 0.5, c.cy + c.h * 0.7, 4), c.p.a) },
  ],
  "snack-aisle": [
    { label: "a chip", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.5; return path(`M${pts(x - 5, y + 4)}Q${pts(x, y - 9, x + 6, y + 3)}Q${pts(x, y + 6, x - 5, y + 4)}Z`, GOLD); } },
    { label: "crumbs", layer: "front", draw: (c) => [-0.7, -0.3, 0.4, 0.8].map((k, i) => circle(c.cx + c.w * k, c.cy + c.h + 3 + (i % 2) * 2, 1.5, "#d9a441")).join("") },
    { label: "a pretzel", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy + c.h * 0.2; return tube(`M${pts(x - 5, y + 5)}C${pts(x - 10, y - 5, x - 1, y - 7, x, y)}C${pts(x + 1, y - 7, x + 10, y - 5, x + 5, y + 5)}M${pts(x - 5, y + 5)}L${pts(x + 4, y - 1)}M${pts(x + 5, y + 5)}L${pts(x - 4, y - 1)}`, "#b8732f", 2.5); } },
    { label: "a sale sticker", layer: "front", draw: (c) => path(starPath(sx(c, -3), c.top + 6, 6), c.p.a) },
  ],
  "junk-drawer": [
    { label: "a rubber band", layer: "mid", draw: (c) => `<ellipse cx="${n(c.cx)}" cy="${n(c.cy + c.h * 0.55)}" rx="${n(c.w * 1.05)}" ry="${n(c.h * 0.22)}" fill="none" stroke="${c.p.a}" stroke-width="3" transform="rotate(${c.side * 8} ${n(c.cx)} ${n(c.cy)})"/>` },
    { label: "a stray key", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.1; return path(`M${pts(x, y)}h${n(c.side * 10)}v3h${n(-c.side * 2)}v-1.5h${n(-c.side * 2)}v1.5h${n(-c.side * 2)}`, GOLD) + circle(x, y + 1, 4, GOLD) + circle(x, y + 1, 1.3, c.p.bg); } },
    { label: "a battery", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.35; return path(roundRect(x - 4, y - 8, 8, 16, 2), c.p.s) + path(roundRect(x - 4, y - 8, 8, 6, 2), c.p.a) + path(`M${pts(x - 1.5, y - 8)}v-2h3v2`, INK); } },
    { label: "a twist tie", layer: "back", draw: (c) => { const t = c.top + 3; c.top -= 9; return tube(`M${pts(c.cx, t)}C${pts(c.cx + 6, t - 4, c.cx - 6, t - 8, c.cx + c.side * 2, t - 13)}`, c.p.a, 2.5); } },
  ],
  backyard: [
    { label: "a leafy sprout", layer: "back", draw: (c) => { const t = c.top + 2; c.top -= 10; return path(`M${pts(c.cx, t)}V${n(t - 8)}`, "none") + path(`M${pts(c.cx, t - 7)}Q${pts(c.cx - 9, t - 15, c.cx - 11, t - 7)}Q${pts(c.cx - 5, t - 3, c.cx, t - 7)}Z`, GREEN) + path(`M${pts(c.cx, t - 7)}Q${pts(c.cx + 9, t - 15, c.cx + 11, t - 7)}Q${pts(c.cx + 5, t - 3, c.cx, t - 7)}Z`, GREEN); } },
    { label: "sprinkler drops", layer: "front", draw: (c) => { const x = sx(c, 5); return [0, 9].map((dy) => path(`M${pts(x + (dy ? c.side * 4 : 0), c.cy - 8 + dy)}q3 5 0 6q-3-1 0-6Z`, "#6bb6f0")).join(""); } },
    { label: "fireflies", layer: "back", draw: (c) => [[sx(c, 7), c.top + 6], [c.cx - c.side * (c.w + 6), c.cy - 4]].map(([x, y]) => circle(x!, y!, 4.5, "#fff3a0", ' stroke="none" opacity=".8"') + circle(x!, y!, 1.8, "#f5b700", ' stroke="none"')).join("") },
    { label: "grass tufts", layer: "front", draw: (c) => { const y = c.cy + c.h + 2; return path(`M${pts(c.cx - c.w, y)}l3-6 2 6 3-7 2 7M${pts(c.cx + c.w - 10, y)}l3-6 2 6 3-7 2 7`, "none", ` stroke="${GREEN}" stroke-width="2.5"`); } },
  ],
  garage: [
    { label: "a wrench", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.4; return tube(`M${pts(x, y + 8)}L${pts(x + c.side * 2, y - 6)}`, "#b8c0c8", 3) + path(`M${pts(x + c.side * 2 - 4, y - 6)}a4.5 4.5 0 1 1 8 0l-2 2-1.5-3h-1l-1.5 3Z`, "#b8c0c8"); } },
    { label: "a hex bolt", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy - c.h * 0.3; let d = ""; for (let i = 0; i < 6; i++) d += (i ? "L" : "M") + pts(x + 5 * Math.cos((i * Math.PI) / 3), y + 5 * Math.sin((i * Math.PI) / 3)); return path(d + "Z", "#cfd5db") + circle(x, y, 1.8, c.p.d); } },
    { label: "a roll of tape", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy - c.h * 0.45; return circle(x, y, 6, "#c4c8cc") + circle(x, y, 3, c.p.bg); } },
    { label: "an oil drip", layer: "front", draw: (c) => path(`M${pts(c.cx - c.side * c.w * 0.6, c.cy + c.h + 1)}q4 6 0 8q-4-2 0-8Z`, "#3a3330") },
  ],
  "road-trip": [
    { label: "a license plate", layer: "front", draw: (c) => { const y = c.cy + c.h * 0.6; return path(roundRect(c.cx - 9, y - 4, 18, 8, 1.5), CREAM) + path(`M${pts(c.cx - 6, y)}h12`, "none", ` stroke="${c.p.s}" stroke-width="2"`); } },
    { label: "a hanging air freshener", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy - c.h * 0.4; return path(`M${pts(x, y - 8)}V${n(y - 3)}`, "none") + path(starPath(x, y + 2, 5), GREEN); } },
    { label: "a neon arrow", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 4); const y = c.top + 2; return tube(`M${pts(x, y - 6)}V${n(y + 6)}M${pts(x - 4, y + 2)}L${pts(x, y + 6)}L${pts(x + 4, y + 2)}`, "#ff6fb5", 2.5); } },
    { label: "a traffic cone", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy + c.h; return path(`M${pts(x - 5, y)}L${pts(x - 1, y - 12)}H${n(x + 1)}L${pts(x + 5, y)}Z`, "#f07a2a") + path(`M${pts(x - 3, y - 5)}H${n(x + 3)}`, "none", ' stroke="#fff" stroke-width="2"'); } },
  ],
  critters: [
    { label: "fuzzy ears", layer: "back", draw: ears((c) => c.p.p) },
    { label: "a striped tail", layer: "back", draw: (c) => { const x = sx(c, -4); const y = c.cy + c.h * 0.4; return path(`M${pts(x, y)}C${pts(x + c.side * 18, y, x + c.side * 18, y - 22, x + c.side * 8, y - 26)}C${pts(x + c.side * 10, y - 16, x + c.side * 4, y - 8, x, y - 6)}Z`, c.p.p) + path(`M${pts(x + c.side * 12, y - 4)}l${n(c.side * 3)}-3M${pts(x + c.side * 13, y - 13)}l${n(c.side * 3)}-1M${pts(x + c.side * 11, y - 21)}l${n(c.side * 3)} 1`, "none", ` stroke="${c.p.d}" stroke-width="3"`); } },
    { label: "whiskers", layer: "front", draw: (c) => { const y = c.fy + 6 * c.fs; const o = 9 * c.fs; return path(`M${pts(c.fx - o, y)}l-7-2M${pts(c.fx - o, y + 2)}l-7 1M${pts(c.fx + o, y)}l7-2M${pts(c.fx + o, y + 2)}l7 1`, "none", ' stroke-width="1.5"'); } },
    { label: "a bandit mask", layer: "mid", draw: (c) => ellipse(c.fx, c.fy, 13 * c.fs, 5.5 * c.fs, c.p.d, ' stroke="none" opacity=".85"') },
  ],
  folklore: [
    { label: "antlers", layer: "back", draw: (c) => { const t = c.top + 4; c.top -= 12; const a = (s: number) => tube(`M${pts(c.cx + s * 6, t)}L${pts(c.cx + s * 10, t - 14)}M${pts(c.cx + s * 8, t - 7)}L${pts(c.cx + s * 15, t - 10)}M${pts(c.cx + s * 9.5, t - 12)}L${pts(c.cx + s * 6, t - 17)}`, WOOD, 2.5); return a(-1) + a(1); } },
    { label: "a swamp light", layer: "front", draw: (c) => { const x = sx(c, 6); const y = c.cy - c.h * 0.5; return path(`M${pts(x, y - 8)}Q${pts(x + 6, y, x, y + 5)}Q${pts(x - 6, y, x, y - 8)}Z`, "#b8f5a0", ' opacity=".9"') + circle(x, y + 1, 1.8, "#fff", ' stroke="none"'); } },
    { label: "a four-leaf clover", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy + c.h * 0.4; return [[0, -3], [3, 0], [0, 3], [-3, 0]].map(([dx, dy]) => circle(x + dx!, y + dy!, 2.8, GREEN)).join("") + path(`M${pts(x, y + 3)}q1 5 3 7`, "none"); } },
    { label: "a crescent moon", layer: "back", draw: moon },
  ],
  weather: [
    { label: "a lightning bolt", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy - c.h * 0.2; return path(`M${pts(x + 2, y - 10)}L${pts(x - 4, y + 1)}H${n(x)}L${pts(x - 2, y + 11)}L${pts(x + 5, y - 2)}H${n(x + 1)}Z`, "#ffd23f"); } },
    { label: "raindrops", layer: "front", draw: (c) => [-0.5, 0, 0.5].map((k, i) => path(`M${pts(c.cx + c.w * k, c.cy + c.h + 2 + (i % 2) * 3)}q2.5 4 0 5q-2.5-1 0-5Z`, "#6bb6f0")).join("") },
    { label: "sun rays", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w * 0.7); const y = c.top + 4; let d = ""; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; d += `M${pts(x + Math.cos(a) * 9, y + Math.sin(a) * 9)}L${pts(x + Math.cos(a) * 13, y + Math.sin(a) * 13)}`; } return path(d, "none", ' stroke="#f5a623" stroke-width="2.5"') + circle(x, y, 7, "#ffd23f"); } },
    { label: "a dust swirl", layer: "front", draw: (c) => path(`M${pts(c.cx - c.side * (c.w + 2), c.cy + 4)}a5 5 0 1 1 5 5a3 3 0 1 1-3-3`, "none", ` stroke="${c.p.d}" stroke-width="2"`) },
  ],
  hometown: [
    { label: "a party hat", layer: "front", draw: (c) => { const t = c.top + 3; c.top -= 14; return path(`M${pts(c.cx - 7, t)}L${pts(c.cx + c.side * 2, t - 15)}L${pts(c.cx + 7, t)}Z`, c.p.a) + circle(c.cx + c.side * 2, t - 16, 2.5, RED) + circle(c.cx - 1, t - 5, 1.2, "#fff", ' stroke="none"') + circle(c.cx + 2, t - 9, 1.2, "#fff", ' stroke="none"'); } },
    { label: "a sparkler", layer: "front", draw: (c) => { const x = sx(c, 4); const y = c.cy - c.h * 0.3; let d = ""; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; d += `M${pts(x + Math.cos(a) * 2, y - 8 + Math.sin(a) * 2)}L${pts(x + Math.cos(a) * 6, y - 8 + Math.sin(a) * 6)}`; } return path(`M${pts(x, y - 7)}L${pts(x - c.side * 2, y + 10)}`, "none", ' stroke="#888" stroke-width="2"') + path(d, "none", ' stroke="#f5a623" stroke-width="1.8"'); } },
    { label: "a prize ribbon", layer: "front", draw: (c) => ribbon(c, BLUE) },
    { label: "bunting", layer: "back", draw: (c) => { const y = c.top + 6; const x0 = c.cx - c.w - 6; const span = (c.w + 6) * 2; let s = path(`M${pts(x0, y)}Q${pts(c.cx, y + 6, x0 + span, y)}`, "none", ' stroke-width="1.5"'); const cols = [RED, "#fff", BLUE]; for (let i = 0; i < 5; i++) { const x = x0 + (span * (i + 0.5)) / 5; const yy = y + 4 * Math.sin(((i + 0.5) / 5) * Math.PI); s += path(`M${pts(x - 3.5, yy - 1)}H${n(x + 3.5)}L${pts(x, yy + 6)}Z`, cols[i % 3]!, ' stroke-width="1.2"'); } return s; } },
  ],
  subway: [
    { label: "a headlight", layer: "front", draw: (c) => { const t = c.top; c.top -= 4; return circle(c.cx, t + 1, 3.5, "#fff6a0"); } },
    { label: "a fare card", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.2; return `<g transform="rotate(${c.side * 12} ${n(x)} ${n(y)})">${path(roundRect(x - 7, y - 4.5, 14, 9, 1.5), c.p.a)}${path(`M${pts(x - 7, y - 1.5)}h14`, "none", ' stroke-width="2"')}</g>`; } },
    { label: "an umbrella", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.top + 6; return path(`M${pts(x - 10, y)}A10 9 0 0 1 ${pts(x + 10, y)}Q${pts(x + 6.6, y - 3, x + 3.3, y)}Q${pts(x, y - 3, x - 3.3, y)}Q${pts(x - 6.6, y - 3, x - 10, y)}Z`, c.p.s) + path(`M${pts(x, y)}V${n(y + 12)}q0 3 3 3`, "none", ' stroke-width="2"'); } },
    { label: "steam puffs", layer: "back", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.8; return circle(x, y, 4, "#e6e6e6") + circle(x + c.side * 5, y - 4, 5, "#f2f2f2") + circle(x + c.side * 3, y - 11, 3.5, "#fafafa"); } },
  ],
  bodega: [
    { label: "a striped awning", layer: "front", draw: (c) => { const y = c.top; c.top -= 3; const x0 = c.cx - c.w - 3; const wd = (c.w + 3) * 2; let s = ""; for (let i = 0; i < 6; i++) { const x = x0 + (wd * i) / 6; s += path(`M${pts(x, y - 3)}h${n(wd / 6)}v8a${n(wd / 12)} 3 0 0 1-${n(wd / 6)} 0Z`, i % 2 ? CREAM : c.p.s, ' stroke-width="1.5"'); } return s; } },
    { label: "cat ears", layer: "back", draw: ears((c) => c.p.d) },
    { label: "a coffee cup", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.45; return path(`M${pts(x - 5, y - 7)}H${n(x + 5)}L${pts(x + 4, y + 6)}H${n(x - 4)}Z`, CREAM) + path(`M${pts(x - 4.6, y - 2)}H${n(x + 4.6)}`, "none", ` stroke="${BLUE}" stroke-width="3"`) + path(`M${pts(x - 1, y - 9)}q2-3 0-6`, "none", ' stroke-width="1.5"'); } },
    { label: "a box fan", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 3); const y = c.cy - c.h * 0.4; return path(roundRect(x - 8, y - 8, 16, 16, 3), "#e9eef1") + circle(x, y, 6, "#cfd8dc") + path(`M${pts(x - 5, y)}h10M${pts(x, y - 5)}v10`, "none", ' stroke-width="1.5"'); } },
  ],
  "county-road": [
    { label: "a wheat stalk", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy + c.h * 0.6; return path(`M${pts(x, y)}V${n(y - 20)}`, "none", ' stroke="#9c7a2e" stroke-width="2"') + [0, 5, 10].map((k) => ellipse(x - 2.3, y - 10 - k, 2, 3, "#e8b84a") + ellipse(x + 2.3, y - 10 - k, 2, 3, "#e8b84a")).join(""); } },
    { label: "a mailbox flag", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy - c.h * 0.3; return path(`M${pts(x, y + 10)}V${n(y - 6)}`, "none", ' stroke-width="2"') + path(`M${pts(x, y - 6)}h${n(-c.side * 8)}v6h${n(c.side * 8)}Z`, RED); } },
    { label: "a windmill", layer: "back", draw: (c) => { const x = sx(c, 2); const y = c.top + 6; let d = ""; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; d += `M${pts(x, y)}L${pts(x + Math.cos(a) * 10, y + Math.sin(a) * 10)}`; } return path(`M${pts(x - 3, c.cy + 6)}L${pts(x, y)}L${pts(x + 3, c.cy + 6)}`, "none", ' stroke-width="2"') + path(d, "none", ' stroke="#8a96a0" stroke-width="3"') + circle(x, y, 2, RED); } },
    { label: "gravel dust", layer: "front", draw: (c) => circle(c.cx - c.side * c.w * 0.9, c.cy + c.h + 1, 3.5, "#e3cfa8", ' opacity=".9"') + circle(c.cx - c.side * (c.w * 0.9 + 6), c.cy + c.h - 2, 2.5, "#e3cfa8", ' opacity=".9"') },
  ],
  "storm-cellar": [
    { label: "a radio antenna", layer: "back", draw: (c) => antenna(c, RED) },
    { label: "a flashlight", layer: "front", draw: flashlight },
    { label: "a canned peach", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.5; return circle(x, y, 5, "#ffad73") + path(`M${pts(x, y - 5)}q3-4 6-3q-2 3-6 3Z`, GREEN); } },
    { label: "a pantry label", layer: "mid", draw: (c) => path(roundRect(c.cx - c.w * 0.6, c.cy + c.h * 0.45, c.w * 1.2, 7, 1.5), CREAM, ' stroke-width="1.2"') },
  ],
  "drive-in": [
    { label: "a speaker post", layer: "back", draw: (c) => path(roundRect(c.cx - 3, c.cy + c.h * 0.6, 6, 98 - c.cy - c.h * 0.6, 1.5), "#7d8790") },
    { label: "a film reel", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy - c.h * 0.35; let s = circle(x, y, 7, "#b8c0c8") + circle(x, y, 1.5, INK); for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5; s += circle(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 1.6, c.p.bg, ' stroke-width="1"'); } return s; } },
    { label: "popcorn", layer: "front", draw: (c) => { const save = c.side; c.side = -save as 1 | -1; const s = popcorn(c); c.side = save; return s; } },
    { label: "night stars", layer: "back", draw: (c) => smallStars(c, "#ffe58a") },
  ],
  "video-rental": [
    { label: "a rewind sign", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.55; return path(`M${pts(x + 1, y - 4)}L${pts(x - 5, y)}L${pts(x + 1, y + 4)}ZM${pts(x + 7, y - 4)}L${pts(x + 1, y)}L${pts(x + 7, y + 4)}Z`, c.p.a, ' stroke-width="1.5"'); } },
    { label: "tracking lines", layer: "back", draw: (c) => path(`M${pts(c.cx - c.w - 8, c.cy - 6)}h10M${pts(c.cx + c.w - 2, c.cy + 2)}h10M${pts(c.cx - c.w - 6, c.cy + 10)}h7`, "none", ` stroke="${c.p.s}" stroke-width="2.5" opacity=".7"`) },
    { label: "popcorn", layer: "front", draw: popcorn },
    { label: "a rental case", layer: "back", draw: (c) => { const x = sx(c, -2); const y = c.cy - c.h * 0.5; return `<g transform="rotate(${c.side * 14} ${n(x)} ${n(y)})">${path(roundRect(x - 7, y - 10, 14, 20, 2), c.p.s)}${path(`M${pts(x - 4, y - 5)}h8`, "none", ' stroke="#fff" stroke-width="2"')}</g>`; } },
  ],
  "roadside-legends": [
    { label: "a wide-brim hat", layer: "front", draw: (c) => { const t = c.top + 3; c.top -= 11; return ellipse(c.cx, t, 15, 3.5, "#8b5a2b") + path(`M${pts(c.cx - 8, t - 1)}Q${pts(c.cx - 7, t - 12, c.cx, t - 10)}Q${pts(c.cx + 7, t - 12, c.cx + 8, t - 1)}Z`, "#8b5a2b") + path(`M${pts(c.cx - 8, t - 3)}H${n(c.cx + 8)}`, "none", ` stroke="${c.p.a}" stroke-width="2"`); } },
    { label: "a lantern", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy - c.h * 0.1; return circle(x, y, 9, "#fff3a0", ' stroke="none" opacity=".6"') + path(roundRect(x - 4, y - 5, 8, 10, 2), "#ffd23f") + path(`M${pts(x - 3, y - 5)}q3-5 6 0`, "none"); } },
    { label: "a sheriff star", layer: "front", draw: (c) => path(starPath(c.cx - c.side * c.w * 0.5, c.cy + c.h * 0.55, 5), GOLD) },
    { label: "roadside sparkles", layer: "front", draw: (c) => sparks(c, "#fff3a0") },
  ],
  stargazing: [
    { label: "a crescent moon", layer: "back", draw: moon },
    { label: "glow-in-the-dark stars", layer: "back", draw: (c) => smallStars(c, "#d9ff9c") },
    { label: "a little telescope", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy + c.h * 0.2; return `<g transform="rotate(${-c.side * 30} ${n(x)} ${n(y)})">${path(roundRect(x - 8, y - 2.5, 16, 5, 1.5), c.p.s)}</g>` + path(`M${pts(x, y)}l-4 10M${pts(x, y)}l4 10`, "none", ' stroke-width="1.8"'); } },
    { label: "moth wings", layer: "back", draw: (c) => { const y = c.cy - c.h * 0.3; const wng = (s: number) => path(`M${pts(c.cx + s * c.w * 0.6, y + 6)}Q${pts(c.cx + s * (c.w + 16), y - 16, c.cx + s * (c.w + 10), y + 12)}Z`, c.p.l) + circle(c.cx + s * (c.w + 7), y, 2.2, c.p.a, ' stroke="none"'); return wng(-1) + wng(1); } },
  ],
  "science-fair": [
    { label: "safety goggles", layer: "mid", draw: (c) => { const o = 7 * c.fs; return path(`M${pts(c.fx - c.w * 0.95, c.fy)}H${n(c.fx + c.w * 0.95)}`, "none", ` stroke="${c.p.d}" stroke-width="3"`) + circle(c.fx - o, c.fy, 6 * c.fs, "#d2eaff") + circle(c.fx + o, c.fy, 6 * c.fs, "#d2eaff"); } },
    { label: "bubbling foam", layer: "front", draw: (c) => { const t = c.top; c.top -= 8; return circle(c.cx - 2, t - 2, 3, c.p.l) + circle(c.cx + 3, t - 5, 2.5, c.p.l) + circle(c.cx - 1, t - 9, 2, c.p.l); } },
    { label: "a participation ribbon", layer: "front", draw: (c) => ribbon(c, "#3fae6e") },
    { label: "an atom", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 4); const y = c.top + 6; return `<ellipse cx="${n(x)}" cy="${n(y)}" rx="9" ry="3.5" fill="none" stroke="${c.p.s}" stroke-width="1.8" transform="rotate(30 ${n(x)} ${n(y)})"/><ellipse cx="${n(x)}" cy="${n(y)}" rx="9" ry="3.5" fill="none" stroke="${c.p.s}" stroke-width="1.8" transform="rotate(-30 ${n(x)} ${n(y)})"/>` + circle(x, y, 2.2, c.p.a); } },
  ],
  "space-age-mythics": [
    { label: "tail fins", layer: "back", draw: (c) => { const y = c.cy + c.h; const f = (s: number) => path(`M${pts(c.cx + s * c.w * 0.6, y - 16)}L${pts(c.cx + s * (c.w + 8), y + 2)}L${pts(c.cx + s * c.w * 0.4, y - 2)}Z`, c.p.s); return f(-1) + f(1); } },
    { label: "an exhaust flame", layer: "back", draw: (c) => { const y = c.cy + c.h - 2; return path(`M${pts(c.cx - 7, y)}Q${pts(c.cx, y + 24, c.cx + 7, y)}Z`, "#ffa53a") + path(`M${pts(c.cx - 3.5, y)}Q${pts(c.cx, y + 13, c.cx + 3.5, y)}Z`, "#ffe066", ' stroke="none"'); } },
    { label: "an orbit ring", layer: "mid", draw: (c) => `<ellipse cx="${n(c.cx)}" cy="${n(c.cy + c.h * 0.6)}" rx="${n(c.w + 9)}" ry="5" fill="none" stroke="${c.p.a}" stroke-width="2.5" transform="rotate(${c.side * -10} ${n(c.cx)} ${n(c.cy)})"/>` },
    { label: "a radio antenna", layer: "back", draw: (c) => antenna(c, c.p.a) },
  ],
  "summer-camp": [
    { label: "a toasted marshmallow", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.3; return path(`M${pts(x - c.side * 4, y + 10)}L${pts(x + c.side * 6, y - 10)}`, "none", ` stroke="${WOOD}" stroke-width="2"`) + path(roundRect(x + c.side * 6 - 3.5, y - 16, 7, 8, 2.5), "#fff4e0") + path(`M${pts(x + c.side * 6 - 3.5, y - 10)}h7`, "none", ' stroke="#c98b4f" stroke-width="2.5"'); } },
    { label: "a canoe paddle", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy; return tube(`M${pts(x, y + 14)}L${pts(x, y - 8)}`, WOOD, 2.5) + ellipse(x, y - 14, 4.5, 8, "#c98b4f"); } },
    { label: "a woven lanyard", layer: "mid", draw: (c) => tube(`M${pts(c.cx - c.w * 0.55, c.cy - c.h * 0.65)}Q${pts(c.cx, c.cy + c.h * 0.75, c.cx + c.w * 0.55, c.cy - c.h * 0.65)}`, c.p.a, 2.5) + circle(c.cx, c.cy + c.h * 0.42, 2.5, "#e9eef1") },
    { label: "a camp flashlight", layer: "front", draw: flashlight },
  ],
  "jubilee-mythics": [
    { label: "fireworks", layer: "back", draw: (c) => [[c.cx - c.w - 2, c.top + 4, "#ff6f61"], [c.cx + c.w + 2, c.top + 12, "#ffd23f"]].map(([x, y, col]) => { let d = ""; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; d += `M${pts(+x! + Math.cos(a) * 3, +y! + Math.sin(a) * 3)}l${pts(Math.cos(a) * 5, Math.sin(a) * 5)}`; } return path(d, "none", ` stroke="${col}" stroke-width="2"`); }).join("") },
    { label: "a straw boater hat", layer: "front", draw: (c) => { const t = c.top + 3; c.top -= 9; return ellipse(c.cx, t, 13, 3, "#e8c77a") + path(roundRect(c.cx - 7, t - 8, 14, 8, 2), "#e8c77a") + path(`M${pts(c.cx - 7, t - 3)}h14`, "none", ` stroke="${RED}" stroke-width="2.5"`); } },
    { label: "a parade flag", layer: "front", draw: (c) => { const x = sx(c, 3); const y = c.cy - c.h * 0.2; return path(`M${pts(x, y + 14)}V${n(y - 8)}`, "none", ' stroke-width="2"') + path(`M${pts(x, y - 8)}h${n(c.side * 12)}v8h${n(-c.side * 12)}Z`, "#fff") + path(`M${pts(x, y - 5.5)}h${n(c.side * 12)}M${pts(x, y - 2.5)}h${n(c.side * 12)}`, "none", ` stroke="${RED}" stroke-width="1.5"`) + path(`M${pts(x, y - 8)}h${n(c.side * 5)}v4h${n(-c.side * 5)}Z`, BLUE, ' stroke="none"'); } },
    { label: "a prize ribbon", layer: "front", draw: (c) => ribbon(c, BLUE) },
  ],
  laundromat: [
    { label: "a clothespin", layer: "front", draw: (c) => { const x = sx(c, -5); const y = c.top + 7; return `<g transform="rotate(${c.side * 20} ${n(x)} ${n(y)})">${path(roundRect(x - 2.5, y - 9, 5, 17, 1.5), "#d9b07a")}${circle(x, y, 1.6, "#9aa3ab")}</g>`; } },
    { label: "soap bubbles", layer: "front", draw: bubbles },
    { label: "a striped sock", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.2; return path(`M${pts(x - 3, y - 9)}h6v10q0 5-5 5h-${n(4)}q-2 0-2-2.5q0-2.5 3-2.5V${n(y - 9)}Z`, "#fff") + path(`M${pts(x - 3, y - 5)}h6M${pts(x - 3, y - 1)}h6`, "none", ` stroke="${c.p.a}" stroke-width="2"`); } },
    { label: "a lint puff", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.7; const y = c.top + 3; return circle(x - 4, y, 4, "#c9c3d1") + circle(x + 3, y - 2, 5, "#d8d3de") + circle(x + 1, y + 3, 3.5, "#c9c3d1"); } },
  ],
  "school-days": [
    { label: "a gold star sticker", layer: "front", draw: (c) => path(starPath(sx(c, -6), c.top + 8, 5.5), GOLD) },
    { label: "a No. 2 pencil", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy + c.h * 0.3; return `<g transform="rotate(${-c.side * 30} ${n(x)} ${n(y)})">${path(roundRect(x - 2.5, y - 10, 5, 15, 0.8), GOLD)}${path(roundRect(x - 2.5, y - 14, 5, 4, 1), "#f29bb0")}${path(`M${pts(x - 2.5, y + 5)}L${pts(x, y + 10)}L${pts(x + 2.5, y + 5)}Z`, CREAM)}</g>`; } },
    { label: "an apple", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.6; return circle(x, y, 5, RED) + path(`M${pts(x, y - 5)}q1-3 3-4`, "none", ' stroke-width="1.5"') + path(`M${pts(x + 1, y - 6)}q4-3 6 0q-3 2-6 0Z`, GREEN, ' stroke-width="1.2"'); } },
    { label: "a wooden ruler", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.75; const y = c.cy - c.h * 0.5; return `<g transform="rotate(${c.side * 25} ${n(x)} ${n(y)})">${path(roundRect(x - 3, y - 16, 6, 30, 1), "#e9c98b")}${path(`M${pts(x - 3, y - 10)}h3M${pts(x - 3, y - 4)}h3M${pts(x - 3, y + 2)}h3M${pts(x - 3, y + 8)}h3`, "none", ' stroke-width="1.2"')}</g>`; } },
  ],
  "kitchen-drawer": [
    { label: "a spatula", layer: "back", draw: (c) => { const x = sx(c, -6); const t = c.top; return tube(`M${pts(x, c.cy)}L${pts(x, t + 2)}`, WOOD, 2.5) + path(roundRect(x - 5, t - 10, 10, 12, 2), c.p.s) + path(`M${pts(x - 2, t - 7)}v6M${pts(x + 2, t - 7)}v6`, "none", ' stroke-width="1.3"'); } },
    { label: "a lemon magnet", layer: "mid", draw: (c) => { const x = c.cx - c.side * c.w * 0.45; const y = c.cy + c.h * 0.5; return ellipse(x, y, 5, 3.8, GOLD) + path(`M${pts(x + 3, y - 3)}q3-3 5-1q-2 3-5 1Z`, GREEN, ' stroke-width="1.2"'); } },
    { label: "an oven mitt", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.4; return path(`M${pts(x - 5, y + 7)}V${n(y - 3)}Q${pts(x - 5, y - 9, x, y - 9)}Q${pts(x + 5, y - 9, x + 5, y - 3)}V${n(y + 7)}Z`, RED) + ellipse(x - c.side * 6, y, 2.5, 3.5, RED) + path(`M${pts(x - 5, y + 4)}h10`, "none", ` stroke="${CREAM}" stroke-width="2.5"`); } },
    { label: "steam wisps", layer: "back", draw: (c) => { const t = c.top + 2; c.top -= 10; return path(`M${pts(c.cx - 5, t)}q-3-4 0-7q3-3 0-7M${pts(c.cx + 5, t)}q-3-4 0-7q3-3 0-7`, "none", ' stroke="#b9c3c9" stroke-width="2"'); } },
  ],
  "mall-arcade": [
    { label: "a strip of prize tickets", layer: "front", draw: (c) => { const x = sx(c, -1); const y = c.cy + c.h * 0.35; return [0, 1, 2].map((i) => path(roundRect(x + c.side * i * 2 - 3, y - 4 + i * 6, 7, 5, 1), i % 2 ? "#ffd23f" : "#ff9f43", ' stroke-width="1.3"')).join(""); } },
    { label: "an arcade token", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy - c.h * 0.2; return circle(x, y, 5.5, GOLD) + path(starPath(x, y, 2.8), "#c9932a", ' stroke="none"'); } },
    { label: "a crane claw", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.45; const y = c.top - 2; return path(`M${pts(x, 4)}V${n(y - 4)}`, "none", ' stroke-width="1.5"') + path(roundRect(x - 3, y - 6, 6, 4, 1), "#b8c0c8") + path(`M${pts(x - 2, y - 2)}q-4 3-1 7M${pts(x + 2, y - 2)}q4 3 1 7`, "none", ' stroke="#b8c0c8" stroke-width="2.2"'); } },
    { label: "neon sparkles", layer: "front", draw: (c) => sparks(c, "#ff6ff0") },
  ],
  "yard-sale": [
    { label: "a price sticker", layer: "front", draw: (c) => { const x = sx(c, -4); const y = c.top + 10; return circle(x, y, 5, "#ff9f43") + path(`M${pts(x - 2.5, y - 1)}h5M${pts(x - 1.5, y + 1.5)}h3`, "none", ' stroke-width="1.2"'); } },
    { label: "a teacup", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.55; return ellipse(x, y + 5, 7, 2, CREAM) + path(`M${pts(x - 5, y - 3)}H${n(x + 5)}Q${pts(x + 5, y + 4, x, y + 4)}Q${pts(x - 5, y + 4, x - 5, y - 3)}Z`, "#f7d6e6") + path(`M${pts(x - c.side * 5, y - 2)}q${n(-c.side * 4)} 0 ${n(-c.side * 3)} 4`, "none", ' stroke-width="1.5"'); } },
    { label: "a game die", layer: "front", draw: (c) => { const x = sx(c, 2); const y = c.cy + c.h * 0.6; return `<g transform="rotate(${c.side * 12} ${n(x)} ${n(y)})">${path(roundRect(x - 4.5, y - 4.5, 9, 9, 2), "#fff")}${circle(x - 2, y - 2, 1, INK)}${circle(x, y, 1, INK)}${circle(x + 2, y + 2, 1, INK)}</g>`; } },
    { label: "drifting dust", layer: "back", draw: (c) => [[sx(c, 6), c.top + 4], [c.cx - c.side * (c.w + 5), c.cy - c.h * 0.6], [sx(c, 9), c.cy - 2]].map(([x, y]) => circle(x!, y!, 1.6, "#d9cdb8", ' stroke="none"')).join("") },
  ],
  "main-street": [
    { label: "a barber pole", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 5); const y0 = c.cy - c.h * 0.7; const len = c.h * 1.3; return path(roundRect(x - 3.5, y0, 7, len, 3), "#fff") + path(`M${pts(x - 3.5, y0 + 4)}l7-4M${pts(x - 3.5, y0 + 11)}l7-4M${pts(x - 3.5, y0 + 18)}l7-4M${pts(x - 3.5, y0 + 25)}l7-4`, "none", ` stroke="${RED}" stroke-width="2.2"`) + circle(x, y0 - 1, 3, c.p.s); } },
    { label: "a street lamp", layer: "back", draw: (c) => { const x = sx(c, 4); const t = c.top + 4; return path(`M${pts(x, c.cy + c.h)}V${n(t)}`, "none", ' stroke-width="2.5"') + circle(x, t - 3, 6, "#fff3a0", ' stroke="none" opacity=".6"') + circle(x, t - 3, 3.5, "#ffe066"); } },
    { label: "a parking meter", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.3; return path(`M${pts(x, y + 4)}V${n(y + 12)}`, "none", ' stroke-width="2"') + path(roundRect(x - 4, y - 7, 8, 11, 3), "#b8c0c8") + path(roundRect(x - 2.5, y - 5, 5, 4, 1), "#fff7dc") + path(`M${pts(x - 1, y - 3)}l2-1.5`, "none", ` stroke="${RED}" stroke-width="1.5"`); } },
    { label: "a letter", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w * 0.5); const y = c.cy + c.h * 0.75; return path(roundRect(x - 6, y - 4, 12, 8, 1), "#fff") + path(`M${pts(x - 6, y - 4)}L${pts(x, y + 1)}L${pts(x + 6, y - 4)}`, "none", ' stroke-width="1.3"'); } },
  ],
  ballpark: [
    { label: "a baseball", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.55; return circle(x, y, 5.5, "#fff") + path(`M${pts(x - 3, y - 4)}q2 4 0 8M${pts(x + 3, y - 4)}q-2 4 0 8`, "none", ` stroke="${RED}" stroke-width="1.2"`); } },
    { label: "a wooden bat", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.8; const y = c.cy - c.h * 0.3; return `<g transform="rotate(${c.side * 28} ${n(x)} ${n(y)})">${path(`M${pts(x - 1.8, y + 16)}L${pts(x - 3.5, y - 14)}Q${pts(x, y - 18, x + 3.5, y - 14)}L${pts(x + 1.8, y + 16)}Z`, WOOD)}</g>`; } },
    { label: "sunflower seeds", layer: "front", draw: (c) => [[sx(c, 2), c.cy + c.h * 0.9], [sx(c, 7), c.cy + c.h * 0.75], [c.cx - c.side * (c.w + 3), c.cy + c.h * 0.85]].map(([x, y]) => `<g transform="rotate(${c.side * 25} ${n(x!)} ${n(y!)})">${ellipse(x!, y!, 2.2, 3.6, "#3b3b3b", ' stroke="none"')}${path(`M${pts(x!, y! - 2.4)}v4.8`, "none", ' stroke="#f4f1e8" stroke-width="1"')}</g>`).join("") },
    { label: "a pennant", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 4); const y = c.cy - c.h * 0.6; return path(`M${pts(x, y + 16)}V${n(y - 6)}`, "none", ' stroke-width="2"') + path(`M${pts(x, y - 6)}l${n(c.side * -16)} 5l${n(c.side * 16)} 5Z`, c.p.a); } },
  ],
  "car-show": [
    { label: "fuzzy dice", layer: "front", draw: (c) => { const x = sx(c, -2); const y = c.top + 8; return path(`M${pts(x, y - 9)}v5`, "none", ' stroke-width="1.2"') + path(roundRect(x - 6, y - 4, 6, 6, 1.5), "#fff") + path(roundRect(x + 0.5, y - 2, 6, 6, 1.5), "#f29bb0") + circle(x - 3, y - 1, 0.9, INK) + circle(x + 3.5, y + 1, 0.9, INK); } },
    { label: "painted flames", layer: "mid", draw: (c) => { const x = c.cx - c.side * c.w * 0.85; const y = c.cy + c.h * 0.35; return path(`M${pts(x, y + 6)}q${n(c.side * 6)}-3 ${n(c.side * 10)}-10q-1 5 ${n(c.side * 4)} 6q1-4 ${n(c.side * 5)}-8q0 8-3 12Z`, "#ff8a1a", ' stroke-width="1.2"'); } },
    { label: "chrome sparkles", layer: "front", draw: (c) => sparks(c, "#e8f1f8") },
    { label: "a whitewall tire", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.7; return circle(x, y, 6, INK) + circle(x, y, 4, "#fff", ' stroke="none"') + circle(x, y, 2.2, "#b8c0c8", ' stroke="none"'); } },
  ],
  "honky-tonk": [
    { label: "a harmonica", layer: "front", draw: (c) => { const x = sx(c, -1); const y = c.cy + c.h * 0.6; return path(roundRect(x - 7, y - 2.5, 14, 5, 1), "#c9d1d8") + path(`M${pts(x - 4, y - 1)}v2M${pts(x - 1, y - 1)}v2M${pts(x + 2, y - 1)}v2M${pts(x + 5, y - 1)}v2`, "none", ' stroke-width="1"'); } },
    { label: "music notes", layer: "back", draw: (c) => { const x = c.cx + c.side * (c.w * 0.7); const y = c.top + 2; return circle(x, y, 2.5, INK) + path(`M${pts(x + 2.5, y)}V${n(y - 9)}l4 2`, "none", ' stroke-width="1.5"') + circle(x - c.side * 9, y + 6, 2, INK) + path(`M${pts(x - c.side * 9 + 2, y + 6)}v-7`, "none", ' stroke-width="1.3"'); } },
    { label: "a cowboy boot", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.55; return path(`M${pts(x - 3, y - 9)}h6v10h${n(-c.side * 6)}q${n(-c.side * 3)} 0 ${n(-c.side * 4)} 3h${n(c.side * 10)}V${n(y + 4)}`, "#8b4513") + path(`M${pts(x - 3, y - 6)}h6`, "none", ` stroke="${GOLD}" stroke-width="1.2"`); } },
    { label: "rhinestone glints", layer: "front", draw: (c) => sparks(c, "#bfe6ff") },
  ],
  "friday-night": [
    { label: "a foam finger", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.3; return path(`M${pts(x - 5, y + 9)}V${n(y - 1)}h3V${n(y - 11)}q0-2 2-2q2 0 2 2V${n(y - 1)}h3V${n(y + 9)}Z`, "#ff7a00") + path(`M${pts(x - 3, y + 5)}h6`, "none", ' stroke="#fff" stroke-width="1.5"'); } },
    { label: "a stadium light", layer: "back", draw: (c) => { const x = sx(c, 5); const t = c.top + 2; return path(`M${pts(x, c.cy + c.h)}V${n(t)}`, "none", ' stroke-width="2"') + path(roundRect(x - 6, t - 8, 12, 7, 1.5), "#fff8c4") + path(`M${pts(x - 2, t - 8)}v7M${pts(x + 2, t - 8)}v7`, "none", ' stroke-width="0.8"'); } },
    { label: "a homecoming ribbon", layer: "front", draw: (c) => ribbon(c, GOLD) },
    { label: "a megaphone", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.6; return path(`M${pts(x - c.side * 4, y - 2)}L${pts(x + c.side * 5, y - 5)}V${n(y + 5)}L${pts(x - c.side * 4, y + 2)}Z`, RED) + path(`M${pts(x - c.side * 4, y - 2)}v4`, "none", ' stroke-width="1.5"'); } },
  ],
  "golden-age": [
    { label: "a film reel", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.75; const y = c.top + 4; return circle(x, y, 7, "#3a3a3a") + [0, 72, 144, 216, 288].map((a) => circle(x + Math.cos((a * Math.PI) / 180) * 3.8, y + Math.sin((a * Math.PI) / 180) * 3.8, 1.3, "#d9d9d9", ' stroke="none"')).join(""); } },
    { label: "a sidewalk star", layer: "front", draw: (c) => path(starPath(sx(c, 1), c.cy + c.h * 0.7, 5.5), "#f2a0b5") },
    { label: "a top hat", layer: "back", draw: (c) => { const t = c.top + 1; c.top -= 11; return path(`M${pts(c.cx - 7, t - 2)}V${n(t - 12)}H${n(c.cx + 7)}V${n(t - 2)}`, "#222") + path(roundRect(c.cx - 11, t - 3, 22, 3.5, 1.5), "#222") + path(`M${pts(c.cx - 7, t - 5)}h14`, "none", ` stroke="${RED}" stroke-width="1.5"`); } },
    { label: "a searchlight beam", layer: "back", draw: (c) => { const x = c.cx - c.side * (c.w + 2); const y = c.cy + c.h * 0.5; return path(`M${pts(x, y)}L${pts(x - c.side * 8, 6)}H${n(x + c.side * 4)}Z`, "#fff6c7", ' stroke="none" opacity=".7"') + circle(x, y, 3, "#b8c0c8"); } },
  ],
  "mission-control": [
    { label: "a punch card", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 1); const y = c.cy + c.h * 0.45; return path(roundRect(x - 7, y - 4.5, 14, 9, 1), "#f1e3b8") + path(`M${pts(x - 4, y - 2)}h1M${pts(x, y - 2)}h1M${pts(x - 2, y + 1)}h1M${pts(x + 3, y + 1)}h1`, "none", ' stroke-width="1.4"'); } },
    { label: "a crescent moon", layer: "back", draw: (c) => { const x = c.cx + c.side * c.w * 0.75; const y = c.top + 2; return path(`M${pts(x, y - 6)}A6 6 0 1 0 ${pts(x, y + 6)}A4.5 4.5 0 1 1 ${pts(x, y - 6)}Z`, "#fff3b0"); } },
    { label: "ticker tape", layer: "front", draw: (c) => [[sx(c, 3), c.top + 6, "#ff7eb6", 20], [sx(c, 9), c.cy - 4, "#ffd23f", -30], [c.cx - c.side * (c.w + 6), c.cy - c.h * 0.7, "#5fb4ff", 40]].map(([x, y, f, a]) => `<g transform="rotate(${a} ${n(x as number)} ${n(y as number)})">${path(roundRect((x as number) - 3.5, (y as number) - 1.5, 7, 3, 0.5), f as string, ' stroke="none"')}</g>`).join("") },
    { label: "a radio antenna", layer: "back", draw: (c) => { const x = sx(c, -6); const t = c.top; c.top -= 9; return path(`M${pts(x, t + 4)}V${n(t - 9)}M${pts(x - 4, t - 4)}h8M${pts(x - 3, t - 7)}h6`, "none", ' stroke-width="1.5"') + circle(x, t - 10, 1.8, RED); } },
  ],
  "grand-americana": [
    {
      label: "a star-spangled sash",
      layer: "mid",
      draw: (c) => {
        const x0 = c.cx - c.side * c.w * 0.85;
        const x1 = c.cx + c.side * c.w * 0.85;
        const y0 = c.cy - c.h * 0.55;
        const y1 = c.cy + c.h * 0.75;
        const star = (t: number) => starPathRel(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 2.6);
        return tube(`M${pts(x0, y0)}L${pts(x1, y1)}`, BLUE, 6) + path(star(0.25) + star(0.5) + star(0.75), "#fff", ' stroke="none"');
      },
    },
    {
      label: "eagle wings",
      layer: "back",
      draw: (c) => {
        const y = c.cy - c.h * 0.2;
        const wing = (s: number) => {
          const x = c.cx + s * c.w * 0.7;
          return path(`M${pts(x, y + 8)}Q${pts(x + s * 18, y - 22, x + s * 24, y - 8)}L${pts(x + s * 17, y - 2)}L${pts(x + s * 21, y + 4)}L${pts(x + s * 13, y + 7)}L${pts(x + s * 15, y + 13)}Z`, "#7a5230");
        };
        return wing(-1) + wing(1);
      },
    },
    {
      label: "red, white and blue bunting",
      layer: "front",
      draw: (c) => {
        const y = c.cy + c.h * 0.62;
        const sw = c.w * 0.95;
        const drape = (dy: number, col: string) => path(`M${pts(c.cx - sw, y + dy)}Q${pts(c.cx, y + dy + 12, c.cx + sw, y + dy)}`, "none", ` stroke="${col}" stroke-width="3.2"`);
        return drape(0, RED) + drape(3.2, "#fff") + drape(6.4, BLUE);
      },
    },
    {
      label: "a liberty torch",
      layer: "front",
      draw: (c) => {
        const x = sx(c, 3);
        const y = c.cy - c.h * 0.15;
        return path(`M${pts(x - 3, y)}L${pts(x - 1.5, y + 14)}H${n(x + 1.5)}L${pts(x + 3, y)}Z`, GOLD) + path(`M${pts(x - 4, y)}Q${pts(x - 5, y - 8, x, y - 13)}Q${pts(x + 5, y - 8, x + 4, y)}Z`, "#ff9f1a") + path(`M${pts(x - 1.8, y)}Q${pts(x, y - 7, x + 1.8, y)}Z`, "#ffe066", ' stroke="none"');
      },
    },
  ],
  "grudge-match": [
    { label: "a championship belt", layer: "mid", draw: (c) => { const y = c.cy + c.h * 0.55; return path(roundRect(c.cx - c.w * 0.9, y - 3, c.w * 1.8, 6, 2), "#3a2a20") + ellipse(c.cx, y, 7, 5, GOLD) + circle(c.cx, y, 1.8, RED, ' stroke="none"'); } },
    { label: "a folding chair", layer: "front", draw: (c) => { const x = c.cx - c.side * (c.w + 3); const y = c.cy + c.h * 0.5; return path(`M${pts(x - 4, y + 9)}L${pts(x + 4, y - 9)}M${pts(x + 4, y + 9)}L${pts(x - 2, y - 2)}`, "none", ' stroke="#8a939b" stroke-width="2.2"') + path(roundRect(x - 5, y - 1.5, 10, 3, 1), "#b8c0c8"); } },
    { label: "a ring bell", layer: "front", draw: (c) => { const x = sx(c, 1); const y = c.cy + c.h * 0.6; return path(`M${pts(x - 6, y + 3)}Q${pts(x - 6, y - 6, x, y - 6)}Q${pts(x + 6, y - 6, x + 6, y + 3)}Z`, GOLD) + path(`M${pts(x - 7, y + 3)}h14`, "none", ' stroke-width="2"'); } },
    { label: "entrance smoke", layer: "back", draw: (c) => { const y = c.cy + c.h * 0.9; return circle(c.cx - c.w * 0.9, y, 6, "#d8d3e6", ' stroke="none" opacity=".8"') + circle(c.cx + c.w * 0.9, y - 2, 7, "#d8d3e6", ' stroke="none" opacity=".8"') + circle(c.cx + c.side * c.w * 0.4, y + 3, 5, "#e8e4f0", ' stroke="none" opacity=".8"'); } },
  ],
};

/** Body options per family: [body shape, noun for the alt text]. The evolution line picks one. */
export const FAMILY_BODIES: Record<string, [string, string][]> = {
  "soda-pop": [["bottle", "soda bottle"], ["can", "soda can"]],
  "snack-aisle": [["bag", "chip bag"], ["box", "cereal box"]],
  "junk-drawer": [["blob", "junk drawer blob"], ["box", "junk drawer box"]],
  backyard: [["blob", "backyard critter"], ["egg", "backyard sprout"]],
  garage: [["box", "toolbox"], ["can", "oil can"]],
  "road-trip": [["car", "road trip car"], ["blob", "roadside critter"]],
  critters: [["blob", "furry critter"], ["egg", "round critter"]],
  folklore: [["ghost", "campfire spirit"], ["egg", "cryptid"]],
  weather: [["cloud", "cloud"], ["drop", "storm drop"]],
  hometown: [["blob", "hometown pal"], ["egg", "county fair egg"]],
  subway: [["train", "subway car"], ["box", "turnstile box"]],
  bodega: [["shop", "corner store"], ["box", "bodega box"]],
  "county-road": [["bale", "hay bale"], ["blob", "country critter"]],
  "storm-cellar": [["jar", "mason jar"], ["can", "pantry can"]],
  "drive-in": [["speaker", "drive-in speaker"], ["tv", "movie screen"]],
  "video-rental": [["cassette", "video tape"], ["tv", "old TV"]],
  "roadside-legends": [["blob", "roadside legend"], ["egg", "roadside legend"]],
  stargazing: [["egg", "stargazer"], ["blob", "night sky critter"]],
  "science-fair": [["flask", "science flask"], ["box", "poster board"]],
  "space-age-mythics": [["rocket", "rocket"], ["saucer", "flying saucer"]],
  "summer-camp": [["tent", "camp tent"], ["blob", "camper"]],
  "jubilee-mythics": [["blob", "fireworks giant"]],
  laundromat: [["washer", "washing machine"], ["blob", "laundry blob"]],
  "school-days": [["box", "school locker"], ["egg", "schoolyard pal"]],
  "kitchen-drawer": [["pot", "cooking pot"], ["blob", "kitchen gadget"]],
  "mall-arcade": [["cabinet", "arcade cabinet"], ["blob", "mall critter"]],
  "yard-sale": [["lamp", "table lamp"], ["box", "yard sale box"]],
  "main-street": [["hydrant", "fire hydrant"], ["shop", "storefront"]],
  ballpark: [["ball", "baseball"], ["blob", "ballpark critter"]],
  "car-show": [["car", "show car"], ["hubcap", "chrome hubcap"]],
  "honky-tonk": [["jukebox", "jukebox"], ["blob", "dance hall critter"]],
  "friday-night": [["football", "football"], ["egg", "pep rally pal"]],
  "golden-age": [["clapper", "clapperboard"], ["ghost", "film noir shadow"]],
  "mission-control": [["capsule", "space capsule"], ["rocket", "rocket"]],
  "grudge-match": [["ring", "wrestling ring"], ["blob", "wrestler"]],
  "grand-americana": [["shield", "star-spangled shield"], ["blob", "grand giant"]],
};
