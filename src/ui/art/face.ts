import { INK, circle, ellipse, n, path, pick, pts } from "./svg";

export type Tone = "cute" | "cool" | "funny";

export const EYES = ["dot", "sparkle", "happy", "googly", "sleepy", "sharp", "shades", "wink"] as const;
export const MOUTHS = ["smile", "open", "cat", "fang", "smirk", "oh", "wavy"] as const;
export type Eyes = (typeof EYES)[number];
export type Mouth = (typeof MOUTHS)[number];

/** Which eyes and mouths suit each tone. */
const EYE_POOL: Record<Tone, Eyes[]> = {
  cute: ["dot", "sparkle", "happy", "wink", "sparkle"],
  cool: ["sharp", "shades", "sleepy", "dot", "sharp"],
  funny: ["googly", "wink", "sleepy", "happy", "googly"],
};
const MOUTH_POOL: Record<Tone, Mouth[]> = {
  cute: ["smile", "cat", "open", "oh"],
  cool: ["smirk", "fang", "smile"],
  funny: ["open", "wavy", "fang", "oh"],
};

export function pickEyes(tone: Tone, r: () => number): Eyes {
  return pick(r, EYE_POOL[tone]);
}

export function pickMouth(tone: Tone, r: () => number): Mouth {
  return pick(r, MOUTH_POOL[tone]);
}

const NONE = ' stroke="none"';

function eye(style: Eyes, x: number, y: number, e: number, s: 1 | -1, r: () => number): string {
  switch (style) {
    case "dot":
      return circle(x, y, e * 0.85, INK, NONE) + circle(x - e * 0.3, y - e * 0.3, e * 0.32, "#fff", NONE);
    case "sparkle":
      return circle(x, y, e * 1.1, "#fff", ' stroke-width="1.5"') + circle(x, y + e * 0.15, e * 0.8, INK, NONE) + circle(x - e * 0.3, y - e * 0.2, e * 0.32, "#fff", NONE) + circle(x + e * 0.3, y + e * 0.4, e * 0.15, "#fff", NONE);
    case "happy":
      return path(`M${pts(x - e, y + e * 0.35)}Q${pts(x, y - e * 1.1, x + e, y + e * 0.35)}`, "none", ' stroke-width="2.2"');
    case "googly": {
      const g = e * (s < 0 ? 1.15 : 0.9);
      const dx = (r() - 0.5) * g * 0.8;
      return circle(x, y, g, "#fff", ' stroke-width="1.5"') + circle(x + dx, y + g * 0.25, g * 0.5, INK, NONE);
    }
    case "sleepy":
      return circle(x, y, e, "#fff", ' stroke-width="1.5"') + circle(x, y + e * 0.35, e * 0.5, INK, NONE) + path(`M${pts(x - e, y)}A${pts(e, e)} 0 0 1 ${pts(x + e, y)}Z`, "#000", ' stroke-width="1.5" fill-opacity=".35"');
    case "sharp":
      return path(`M${pts(x - e * 1.1, y)}Q${pts(x, y - e * 1.1, x + e * 1.1, y)}Q${pts(x, y + e * 0.9, x - e * 1.1, y)}Z`, "#fff", ' stroke-width="1.5"') + circle(x + s * e * 0.15, y, e * 0.45, INK, NONE) + path(`M${pts(x - s * e * 1.1, y - e * 1.5)}L${pts(x + s * e * 0.9, y - e * 0.9)}`, "none", ' stroke-width="2"');
    case "wink":
      return s < 0 ? eye("dot", x, y, e, s, r) : eye("happy", x, y, e, s, r);
    default:
      return "";
  }
}

function mouth(style: Mouth, x: number, y: number, m: number): string {
  switch (style) {
    case "smile":
      return path(`M${pts(x - m, y)}Q${pts(x, y + m, x + m, y)}`, "none", ' stroke-width="2"');
    case "open":
      return path(`M${pts(x - m, y - m * 0.15)}Q${pts(x, y + m * 1.6, x + m, y - m * 0.15)}Z`, "#8c2f39", ' stroke-width="1.6"') + ellipse(x, y + m * 0.55, m * 0.45, m * 0.22, "#ff8fa3", NONE);
    case "cat":
      return path(`M${pts(x - m, y)}q${pts(m * 0.5, m * 0.6, m, 0)}q${pts(m * 0.5, m * 0.6, m, 0)}`, "none", ' stroke-width="1.8"');
    case "fang":
      return path(`M${pts(x - m, y)}Q${pts(x, y + m * 0.8, x + m, y)}`, "none", ' stroke-width="2"') + path(`M${pts(x + m * 0.2, y + m * 0.35)}l${n(m * 0.25)} ${n(m * 0.5)}l${n(m * 0.25)}-${n(m * 0.55)}`, "#fff", ' stroke-width="1"');
    case "smirk":
      return path(`M${pts(x - m * 0.8, y + m * 0.2)}Q${pts(x + m * 0.2, y + m * 0.6, x + m, y - m * 0.3)}`, "none", ' stroke-width="2"');
    case "oh":
      return ellipse(x, y + m * 0.2, m * 0.38, m * 0.48, "#8c2f39", ' stroke-width="1.4"');
    case "wavy":
      return path(`M${pts(x - m, y)}q${pts(m * 0.25, -m * 0.4, m * 0.5, 0)}t${pts(m * 0.5, 0)}t${pts(m * 0.5, 0)}t${pts(m * 0.5, 0)}`, "none", ' stroke-width="1.8"');
    default:
      return "";
  }
}

/**
 * A face at (x, y), scale s. `rank` grows the eyes a little less than the body so big monsters look
 * a touch fiercer; cute ones get blush.
 */
export function face(x: number, y: number, s: number, tone: Tone, eyes: Eyes, mth: Mouth, blush: boolean, r: () => number): string {
  const ex = 6.5 * s;
  const e = (tone === "cute" ? 4.2 : 3.7) * s;
  let out = "";
  if (eyes === "shades") {
    out += path(`M${pts(x - ex - e * 1.4, y - e * 0.9)}H${n(x + ex + e * 1.4)}L${pts(x + ex + e, y + e)}H${n(x + e * 0.5)}L${pts(x, y - e * 0.2)}L${pts(x - e * 0.5, y + e)}H${n(x - ex - e)}Z`, INK, ' stroke-width="1"') + path(`M${pts(x - ex - e * 0.6, y - e * 0.2)}l${n(e * 0.8)}-${n(e * 0.4)}`, "none", ' stroke="#fff" stroke-width="1.4"');
  } else {
    out += eye(eyes, x - ex, y, e, -1, r) + eye(eyes, x + ex, y, e, 1, r);
  }
  if (blush) out += ellipse(x - ex - e * 0.6, y + e * 1.7, e * 0.8, e * 0.45, "#ff7a9a", ' stroke="none" opacity=".55"') + ellipse(x + ex + e * 0.6, y + e * 1.7, e * 0.8, e * 0.45, "#ff7a9a", ' stroke="none" opacity=".55"');
  out += mouth(mth, x, y + e * 2.1, 3.8 * s);
  return out;
}
