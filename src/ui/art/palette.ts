import { mix, shift } from "./svg";

/** One element's paint: body fill, light belly/highlight, darker shade, and an accent for props. */
export interface Paint {
  body: string;
  light: string;
  shade: string;
  accent: string;
}

/** Hand-picked portrait paints per element (warm, slightly dusty to sit on the diner palette). */
export const ELEMENT_PAINT: Record<string, Paint> = {
  heat: { body: "#f0884a", light: "#ffd6b0", shade: "#c2502a", accent: "#ffd23f" },
  splash: { body: "#4ea4e6", light: "#d2eaff", shade: "#2b6fae", accent: "#ffe066" },
  frost: { body: "#9fe0f2", light: "#f0fbff", shade: "#5aaecb", accent: "#b59ce0" },
  gust: { body: "#b6e19c", light: "#f0fae6", shade: "#78b05e", accent: "#f5c85a" },
  dirt: { body: "#b77b4c", light: "#ecd0ae", shade: "#7d4f2c", accent: "#78c257" },
  spark: { body: "#f8d046", light: "#fff4c4", shade: "#c99a0c", accent: "#4a6cf7" },
  leaf: { body: "#62c24e", light: "#d9f4c9", shade: "#3a862c", accent: "#ff8fab" },
  metal: { body: "#a9b3bc", light: "#eaeef1", shade: "#6c7882", accent: "#f2c443" },
  glow: { body: "#ffeb94", light: "#fffbe2", shade: "#dcb94a", accent: "#ff9adf" },
  spook: { body: "#8c7ce6", light: "#dcd5ff", shade: "#5948b4", accent: "#76f0c4" },
  fizz: { body: "#e27cf2", light: "#f9dcff", shade: "#a948bd", accent: "#78e4ff" },
  grime: { body: "#88b65c", light: "#dfeccc", shade: "#59873a", accent: "#c387fa" },
};

const FALLBACK: Paint = { body: "#c8a97e", light: "#f3e6cf", shade: "#8a6a44", accent: "#e4572e" };

/** A portrait's palette, from up to two elements. */
export interface Palette {
  /** Main body fill. */
  p: string;
  /** Second color: props and patches (the second element, or a shade of the first). */
  s: string;
  /** Accent: small highlights, sparks, caps. */
  a: string;
  /** Light belly / highlight. */
  l: string;
  /** Darker shade for details. */
  d: string;
  /** Background disc. */
  bg: string;
}

export function paintFor(element: string | undefined): Paint {
  return (element && ELEMENT_PAINT[element]) || FALLBACK;
}

/**
 * Builds a palette: the first element paints the body, a second element paints props and the
 * belly, and the body blends a little toward it. `hue` and `light` are the species' small shifts.
 */
export function paletteFor(elements: readonly string[], hue: number, light: number): Palette {
  const a = paintFor(elements[0]);
  const b = elements[1] ? paintFor(elements[1]) : null;
  const body = shift(b ? mix(a.body, b.body, 0.18) : a.body, hue, light);
  return {
    p: body,
    s: b ? shift(b.body, hue / 2, 0) : shift(a.shade, hue, 0.08),
    a: b ? b.accent : a.accent,
    l: b ? mix(a.light, b.light, 0.5) : a.light,
    d: shift(a.shade, hue, light / 2),
    bg: mix(b ? b.light : a.light, "#fdf3dc", 0.55),
  };
}

/** Saturated glow colors for the mutation overlay (catalyst element), brighter than body paints. */
export const MUTATION_GLOW: Record<string, string> = {
  dirt: "#d9802e",
  glow: "#ffd000",
  spark: "#ffb300",
  fizz: "#e040fb",
  metal: "#7f9cb5",
};

export function glowFor(element: string): string {
  return MUTATION_GLOW[element] ?? ELEMENT_PAINT[element]?.body ?? "#e040fb";
}
