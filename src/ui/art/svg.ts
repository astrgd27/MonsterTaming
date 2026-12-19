/**
 * Small helpers shared by the procedural portrait generator: number formatting, seeded random
 * numbers, color math and element builders. Everything here is pure and deterministic.
 */

/** Outline color for every portrait: near-black brown, so outlines pass 3:1 on any fill or background. */
export const INK = "#2b1d16";

/** Rounds to one decimal and drops a trailing ".0" (keeps the markup small). */
export function n(x: number): string {
  const r = Math.round(x * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
}

/** Joins numbers for path data: n(a) n(b) ... */
export function pts(...xs: number[]): string {
  return xs.map(n).join(" ");
}

/** FNV-1a 32-bit hash of a string. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32: a tiny seeded generator returning floats in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(r: () => number, list: readonly T[]): T {
  return list[Math.floor(r() * list.length) % list.length]!;
}

type RGB = [number, number, number];

function toRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB;
}

function toHex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** Mixes two colors: t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as RGB);
}

function rgbToHsl([r, g, b]: RGB): RGB {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]: RGB): RGB {
  const k = (m: number) => (m + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (m: number) => l - a * Math.max(-1, Math.min(k(m) - 3, 9 - k(m), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Rotates hue by dh degrees and shifts lightness by dl (-1..1). */
export function shift(hex: string, dh: number, dl: number): string {
  const [h, s, l] = rgbToHsl(toRgb(hex));
  return toHex(hslToRgb([(h + dh + 360) % 360, s, Math.max(0, Math.min(1, l + dl))]));
}

/** Relative luminance (WCAG), 0..1. */
export function luminance(hex: string): number {
  const c = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** WCAG contrast ratio between two colors. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** A path element; `extra` is raw attributes (e.g. ' stroke="none"'). */
export function path(d: string, fill: string, extra = ""): string {
  return `<path d="${d}" fill="${fill}"${extra}/>`;
}

export function circle(cx: number, cy: number, r: number, fill: string, extra = ""): string {
  return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}"${extra}/>`;
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, fill: string, extra = ""): string {
  return `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${extra}/>`;
}

/** Rounded rectangle as path data (so it can be reused for the mutation glow). */
export function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  r = Math.min(r, w / 2, h / 2);
  return `M${pts(x + r, y)}H${n(x + w - r)}Q${pts(x + w, y, x + w, y + r)}V${n(y + h - r)}Q${pts(x + w, y + h, x + w - r, y + h)}H${n(x + r)}Q${pts(x, y + h, x, y + h - r)}V${n(y + r)}Q${pts(x, y, x + r, y)}Z`;
}

/** Five-point star as path data, centered on (cx, cy) with outer radius r. */
export function starPath(cx: number, cy: number, r: number): string {
  let d = "";
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    d += (i ? "L" : "M") + pts(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  return d + "Z";
}

/** Five-point star as compact relative path data (for rows of star pips). */
export function starPathRel(cx: number, cy: number, r: number): string {
  let d = `M${pts(cx, cy - r)}l`;
  let px = cx;
  let py = cy - r;
  const out: string[] = [];
  for (let i = 1; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    const x = Math.round((cx + Math.cos(a) * rr) * 10) / 10;
    const y = Math.round((cy + Math.sin(a) * rr) * 10) / 10;
    out.push(pts(x - px, y - py));
    px = x;
    py = y;
  }
  d += out.join(" ").replace(/ -/g, "-");
  return d + "Z";
}

/** Four-point sparkle as path data. */
export function sparklePath(cx: number, cy: number, r: number): string {
  const q = r * 0.22;
  return `M${pts(cx, cy - r)}Q${pts(cx + q, cy - q, cx + r, cy)}Q${pts(cx + q, cy + q, cx, cy + r)}Q${pts(cx - q, cy + q, cx - r, cy)}Q${pts(cx - q, cy - q, cx, cy - r)}Z`;
}
