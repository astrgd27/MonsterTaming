import type { Palette } from "./palette";
import { INK, circle, ellipse, n, path, pts, roundRect } from "./svg";

/** A drawn body: its outline path, where the face goes, its top edge, and optional details. */
export interface Body {
  /** Outline path data (filled with the body color, reused for the mutation glow). */
  d: string;
  /** Face center and scale. */
  face: [number, number, number];
  /** Top edge y at the center line, where hats and caps sit. */
  top: number;
  /** Details drawn over the body fill and under the face. */
  extra?: (p: Palette) => string;
}

export type BodyFn = (cx: number, cy: number, w: number, h: number, r: () => number) => Body;

const line = (d: string) => path(d, "none");
const RED_KNOB = "#d64a3a";

export const BODIES: Record<string, BodyFn> = {
  blob(cx, cy, w, h, r) {
    const k = 0.56 + r() * 0.08;
    const kb = 0.7;
    const lean = (r() - 0.5) * w * 0.12;
    const t = cy - h;
    return {
      d: `M${pts(cx + lean, t)}C${pts(cx + lean + w * k, t, cx + w, cy - h * k, cx + w, cy)}C${pts(cx + w, cy + h * kb, cx + w * kb, cy + h, cx, cy + h)}C${pts(cx - w * kb, cy + h, cx - w, cy + h * kb, cx - w, cy)}C${pts(cx - w, cy - h * k, cx + lean - w * k, t, cx + lean, t)}Z`,
      face: [cx + lean * 0.4, cy - h * 0.12, w / 24],
      top: t,
      extra: (p) => ellipse(cx, cy + h * 0.45, w * 0.55, h * 0.35, p.l, ' stroke="none" opacity=".7"'),
    };
  },
  egg(cx, cy, w, h) {
    const t = cy - h;
    return {
      d: `M${pts(cx, t)}C${pts(cx + w * 0.6, t, cx + w, cy - h * 0.2, cx + w, cy + h * 0.25)}C${pts(cx + w, cy + h * 0.8, cx + w * 0.55, cy + h, cx, cy + h)}C${pts(cx - w * 0.55, cy + h, cx - w, cy + h * 0.8, cx - w, cy + h * 0.25)}C${pts(cx - w, cy - h * 0.2, cx - w * 0.6, t, cx, t)}Z`,
      face: [cx, cy + h * 0.05, w / 24],
      top: t,
      extra: (p) => ellipse(cx, cy + h * 0.55, w * 0.5, h * 0.28, p.l, ' stroke="none" opacity=".7"'),
    };
  },
  box(cx, cy, w, h, r) {
    const rad = w * (0.18 + r() * 0.15);
    return {
      d: roundRect(cx - w, cy - h, w * 2, h * 2, rad),
      face: [cx, cy - h * 0.1, w / 24],
      top: cy - h,
      extra: (p) => path(roundRect(cx - w * 0.65, cy + h * 0.35, w * 1.3, h * 0.45, 3), p.l, ' stroke="none" opacity=".7"'),
    };
  },
  bottle(cx, cy, w, h) {
    const nw = w * 0.36;
    const t = cy - h;
    const st = cy - h * 0.55;
    const ys = cy - h * 0.05;
    const rr = w * 0.3;
    return {
      d: `M${pts(cx - nw, t)}H${n(cx + nw)}V${n(st)}C${pts(cx + nw, st + h * 0.2, cx + w, ys - h * 0.25, cx + w, ys)}V${n(cy + h - rr)}Q${pts(cx + w, cy + h, cx + w - rr, cy + h)}H${n(cx - w + rr)}Q${pts(cx - w, cy + h, cx - w, cy + h - rr)}V${n(ys)}C${pts(cx - w, ys - h * 0.25, cx - nw, st + h * 0.2, cx - nw, st)}Z`,
      face: [cx, cy + h * 0.38, w / 22],
      top: t,
      extra: () => line(`M${pts(cx - w * 0.6, ys + h * 0.15)}V${n(cy + h * 0.75)}`) .replace("/>", ' stroke="#fff" stroke-width="2.5" opacity=".6"/>'),
    };
  },
  can(cx, cy, w, h) {
    const cw = w * 0.88;
    return {
      d: roundRect(cx - cw, cy - h, cw * 2, h * 2, w * 0.25),
      face: [cx, cy + h * 0.1, w / 24],
      top: cy - h,
      extra: (p) => line(`M${pts(cx - cw, cy - h * 0.72)}H${n(cx + cw)}M${pts(cx - cw, cy + h * 0.72)}H${n(cx + cw)}`) + path(roundRect(cx - cw, cy - h * 0.45, cw * 2, h * 0.3, 0), p.s, ' stroke="none" opacity=".8"'),
    };
  },
  bag(cx, cy, w, h) {
    const t = cy - h;
    const b = cy + h;
    let top = `M${pts(cx - w, t)}`;
    let bot = "";
    const steps = 6;
    for (let i = 1; i <= steps; i++) top += `L${pts(cx - w + (w * 2 * i) / steps, i % 2 ? t + 4 : t)}`;
    for (let i = steps - 1; i >= 0; i--) bot += `L${pts(cx - w + (w * 2 * i) / steps, i % 2 ? b - 4 : b)}`;
    return {
      d: `${top}Q${pts(cx + w * 1.12, cy, cx + w, b)}${bot}Q${pts(cx - w * 1.12, cy, cx - w, t)}Z`,
      face: [cx, cy - h * 0.05, w / 24],
      top: t,
      extra: (p) => line(`M${pts(cx - w * 0.95, t + 8)}H${n(cx + w * 0.95)}`) + ellipse(cx, cy + h * 0.5, w * 0.55, h * 0.25, p.l, ' stroke="none" opacity=".75"'),
    };
  },
  jar(cx, cy, w, h) {
    const lidH = h * 0.32;
    return {
      d: roundRect(cx - w, cy - h + lidH * 0.8, w * 2, h * 2 - lidH * 0.8, w * 0.35),
      face: [cx, cy + h * 0.15, w / 24],
      top: cy - h,
      extra: (p) =>
        path(roundRect(cx - w * 0.82, cy - h, w * 1.64, lidH, 3), "#c9b26a") +
        line(`M${pts(cx - w * 0.82, cy - h + lidH * 0.5)}H${n(cx + w * 0.82)}`) +
        line(`M${pts(cx + w * 0.62, cy - h * 0.25)}V${n(cy + h * 0.45)}`).replace("/>", ' stroke="#fff" stroke-width="2.5" opacity=".7"/>') +
        ellipse(cx, cy + h * 0.6, w * 0.6, h * 0.22, p.l, ' stroke="none" opacity=".6"'),
    };
  },
  cloud(cx, cy, w, h) {
    const yb = cy + h * 0.6;
    const rs = w * 0.42;
    return {
      d: `M${pts(cx - w, yb)}H${n(cx + w)}A${pts(rs, rs)} 0 0 0 ${pts(cx + w * 0.45, cy - h * 0.25)}A${pts(w * 0.5, w * 0.5)} 0 0 0 ${pts(cx - w * 0.45, cy - h * 0.2)}A${pts(rs, rs)} 0 0 0 ${pts(cx - w, yb)}Z`,
      face: [cx, cy + h * 0.1, w / 24],
      top: cy - h * 0.25 - w * 0.5,
    };
  },
  ghost(cx, cy, w, h) {
    const rr = Math.min(w, h);
    const y0 = cy - h + rr;
    const b = cy + h;
    const sw = (w * 2) / 3;
    return {
      d: `M${pts(cx - w, b)}V${n(y0)}A${pts(rr, rr)} 0 0 1 ${pts(cx + w, y0)}V${n(b)}Q${pts(cx + w - sw / 2, b - 7, cx + w - sw, b)}Q${pts(cx - sw / 2 + w - sw, b - 7, cx - w + sw, b)}Q${pts(cx - w + sw / 2, b - 7, cx - w, b)}Z`,
      face: [cx, cy - h * 0.15, w / 24],
      top: cy - h,
    };
  },
  drop(cx, cy, w, h) {
    const yc = cy + h - w;
    return {
      d: `M${pts(cx, cy - h)}Q${pts(cx + w * 0.9, yc - w * 0.6, cx + w, yc)}A${pts(w, w)} 0 0 1 ${pts(cx - w, yc)}Q${pts(cx - w * 0.9, yc - w * 0.6, cx, cy - h)}Z`,
      face: [cx, yc, w / 24],
      top: cy - h,
    };
  },
  flask(cx, cy, w, h) {
    const nw = w * 0.3;
    const neck = cy - h * 0.3;
    const rr = w * 0.25;
    return {
      d: `M${pts(cx - nw, cy - h)}H${n(cx + nw)}V${n(neck)}L${pts(cx + w, cy + h - rr)}Q${pts(cx + w, cy + h, cx + w - rr, cy + h)}H${n(cx - w + rr)}Q${pts(cx - w, cy + h, cx - w, cy + h - rr)}L${pts(cx - nw, neck)}Z`,
      face: [cx, cy + h * 0.45, w / 23],
      top: cy - h,
      extra: (p) => path(`M${pts(cx - w * 0.62, cy + h * 0.2)}Q${pts(cx, cy + h * 0.08, cx + w * 0.62, cy + h * 0.2)}L${pts(cx + w * 0.92, cy + h * 0.85)}H${n(cx - w * 0.92)}Z`, p.s, ' stroke="none" opacity=".55"') + line(`M${pts(cx - nw - 2, cy - h)}H${n(cx + nw + 2)}`),
    };
  },
  rocket(cx, cy, w, h) {
    return {
      d: `M${pts(cx, cy - h)}C${pts(cx + w, cy - h * 0.55, cx + w, cy + h * 0.3, cx + w * 0.7, cy + h)}H${n(cx - w * 0.7)}C${pts(cx - w, cy + h * 0.3, cx - w, cy - h * 0.55, cx, cy - h)}Z`,
      face: [cx, cy + h * 0.15, w / 24],
      top: cy - h,
      extra: (p) => path(`M${pts(cx - w * 0.5, cy - h * 0.55)}Q${pts(cx, cy - h * 0.7, cx + w * 0.5, cy - h * 0.55)}`, "none", ` stroke="${p.s}" stroke-width="3"`),
    };
  },
  saucer(cx, cy, w, h) {
    const dw = w * 0.58;
    const yd = cy + h * 0.15;
    return {
      d: `M${pts(cx - w, yd + h * 0.2)}A${pts(w, h * 0.42)} 0 0 0 ${pts(cx + w, yd + h * 0.2)}Q${pts(cx + w, yd, cx + dw, yd)}A${pts(dw, h * 0.98)} 0 0 0 ${pts(cx - dw, yd)}Q${pts(cx - w, yd, cx - w, yd + h * 0.2)}Z`,
      face: [cx, cy - h * 0.25, w / 30],
      top: cy - h * 0.85,
      extra: (p) => line(`M${pts(cx - w * 0.95, yd + h * 0.22)}Q${pts(cx, yd + h * 0.45, cx + w * 0.95, yd + h * 0.22)}`) + [-0.6, -0.2, 0.2, 0.6].map((k) => circle(cx + w * k, yd + h * 0.38, 2.2, p.a)).join(""),
    };
  },
  tent(cx, cy, w, h) {
    return {
      d: `M${pts(cx, cy - h)}Q${pts(cx + w * 0.3, cy - h * 0.2, cx + w, cy + h)}H${n(cx - w)}Q${pts(cx - w * 0.3, cy - h * 0.2, cx, cy - h)}Z`,
      face: [cx, cy + h * 0.3, w / 26],
      top: cy - h,
      extra: (p) => path(`M${pts(cx - w * 0.2, cy + h)}Q${pts(cx, cy + h * 0.6, cx + w * 0.2, cy + h)}Z`, p.d),
    };
  },
  car(cx, cy, w, h) {
    const lo = cy + h * 0.55;
    const mid = cy - h * 0.15;
    return {
      d: `M${pts(cx - w, lo - 4)}V${n(mid + 6)}Q${pts(cx - w, mid, cx - w * 0.7, mid)}L${pts(cx - w * 0.45, cy - h)}H${n(cx + w * 0.45)}L${pts(cx + w * 0.7, mid)}Q${pts(cx + w, mid, cx + w, mid + 6)}V${n(lo - 4)}Q${pts(cx + w, lo, cx + w - 4, lo)}H${n(cx - w + 4)}Q${pts(cx - w, lo, cx - w, lo - 4)}Z`,
      face: [cx, cy - h * 0.38, w / 28],
      top: cy - h,
      extra: (p) => circle(cx - w * 0.6, lo, h * 0.26, INK) + circle(cx + w * 0.6, lo, h * 0.26, INK) + circle(cx - w * 0.6, lo, h * 0.1, p.l) + circle(cx + w * 0.6, lo, h * 0.1, p.l) + circle(cx - w * 0.82, mid + 10, 3, p.a) + circle(cx + w * 0.82, mid + 10, 3, p.a),
    };
  },
  train(cx, cy, w, h) {
    return {
      d: `M${pts(cx - w, cy + h)}V${n(cy - h * 0.4)}Q${pts(cx - w, cy - h, cx, cy - h)}Q${pts(cx + w, cy - h, cx + w, cy - h * 0.4)}V${n(cy + h)}Z`,
      face: [cx, cy - h * 0.25, w / 26],
      top: cy - h,
      extra: (p) =>
        path(roundRect(cx - w * 0.72, cy - h * 0.6, w * 1.44, h * 0.62, 5), p.l) +
        path(`M${pts(cx - w, cy + h * 0.5)}H${n(cx + w)}`, "none", ` stroke="${p.s}" stroke-width="4"`) +
        circle(cx - w * 0.6, cy + h * 0.78, 2.6, p.a) + circle(cx + w * 0.6, cy + h * 0.78, 2.6, p.a),
    };
  },
  speaker(cx, cy, w, h) {
    return {
      d: roundRect(cx - w, cy - h * 0.85, w * 2, h * 1.6, w * 0.2),
      face: [cx, cy - h * 0.25, w / 24],
      top: cy - h * 0.85,
      extra: (p) => path(roundRect(cx - w * 0.7, cy + h * 0.3, w * 1.4, h * 0.32, 4), p.d) + [-0.4, 0, 0.4].map((k) => circle(cx + w * k, cy + h * 0.46, 1.8, p.l, ' stroke="none"')).join(""),
    };
  },
  tv(cx, cy, w, h) {
    return {
      d: roundRect(cx - w, cy - h * 0.8, w * 2, h * 1.65, w * 0.25),
      face: [cx - w * 0.12, cy - h * 0.05, w / 28],
      top: cy - h * 0.8,
      extra: (p) => path(roundRect(cx - w * 0.82, cy - h * 0.62, w * 1.4, h * 1.25, 8), p.l) + circle(cx + w * 0.8, cy - h * 0.3, 2.5, p.a) + circle(cx + w * 0.8, cy + h * 0.1, 2.5, p.a) + line(`M${pts(cx - w * 0.6, cy + h * 0.85)}L${pts(cx - w * 0.75, cy + h)}M${pts(cx + w * 0.6, cy + h * 0.85)}L${pts(cx + w * 0.75, cy + h)}`),
    };
  },
  cassette(cx, cy, w, h) {
    const cw = w * 1.12;
    const ch = h * 0.72;
    return {
      d: roundRect(cx - cw, cy - ch, cw * 2, ch * 2, 5),
      face: [cx, cy + ch * 0.05, w / 26],
      top: cy - ch,
      extra: (p) =>
        path(roundRect(cx - cw * 0.8, cy - ch * 0.78, cw * 1.6, ch * 0.36, 2), p.l, ' stroke="none"') +
        path(roundRect(cx - cw * 0.55, cy - ch * 0.25, cw * 1.1, ch * 0.62, 6), "#3a2c26", ' opacity=".25"') +
        path(`M${pts(cx - cw * 0.5, cy + ch)}L${pts(cx - cw * 0.4, cy + ch * 0.65)}H${n(cx + cw * 0.4)}L${pts(cx + cw * 0.5, cy + ch)}`, p.d),
    };
  },
  bale(cx, cy, w, h) {
    return {
      d: roundRect(cx - w, cy - h * 0.85, w * 2, h * 1.75, w * 0.3),
      face: [cx, cy - h * 0.05, w / 24],
      top: cy - h * 0.85,
      extra: (p) =>
        path(`M${pts(cx - w * 0.55, cy - h * 0.85)}V${n(cy + h * 0.9)}M${pts(cx + w * 0.55, cy - h * 0.85)}V${n(cy + h * 0.9)}`, "none", ` stroke="${p.d}" stroke-width="2.5"`) +
        line(`M${pts(cx - w * 0.95, cy - h * 0.2)}h4M${pts(cx - w * 0.95, cy + h * 0.3)}h5M${pts(cx + w * 0.95, cy)}h-4M${pts(cx + w * 0.95, cy + h * 0.5)}h-5`),
    };
  },
  shop(cx, cy, w, h) {
    return {
      d: roundRect(cx - w, cy - h * 0.7, w * 2, h * 1.7, 4),
      face: [cx, cy - h * 0.12, w / 24],
      top: cy - h * 0.7,
      extra: (p) => path(roundRect(cx - w * 0.22, cy + h * 0.62, w * 0.44, h * 0.38, 2), p.d),
    };
  },
  washer(cx, cy, w, h) {
    const pr = Math.min(w, h) * 0.6;
    const py = cy + h * 0.18;
    return {
      d: roundRect(cx - w, cy - h, w * 2, h * 2, w * 0.2),
      face: [cx, py, w / 30],
      top: cy - h,
      extra: (p) => line(`M${pts(cx - w, cy - h * 0.55)}H${n(cx + w)}`) + circle(cx + w * 0.55, cy - h * 0.78, 2.2, p.a) + circle(cx + w * 0.25, cy - h * 0.78, 2.2, p.s) + circle(cx, py, pr, p.d) + circle(cx, py, pr * 0.8, p.l),
    };
  },
  pot(cx, cy, w, h) {
    const rim = cy - h * 0.45;
    return {
      d: `M${pts(cx - w, rim)}H${n(cx + w)}V${n(cy + h * 0.45)}Q${pts(cx + w, cy + h, cx + w * 0.55, cy + h)}H${n(cx - w * 0.55)}Q${pts(cx - w, cy + h, cx - w, cy + h * 0.45)}Z`,
      face: [cx, cy + h * 0.25, w / 25],
      top: rim - h * 0.4,
      extra: (p) => ellipse(cx, rim, w * 1.05, h * 0.16, p.s) + path(roundRect(cx - 3.5, rim - h * 0.38, 7, h * 0.24, 2), p.d) + line(`M${pts(cx - w, rim + h * 0.25)}h-5v${n(h * 0.3)}h5M${pts(cx + w, rim + h * 0.25)}h5v${n(h * 0.3)}h-5`),
    };
  },
  cabinet(cx, cy, w, h) {
    const cw = w * 0.86;
    return {
      d: roundRect(cx - cw, cy - h, cw * 2, h * 2, 4),
      face: [cx, cy - h * 0.12, w / 30],
      top: cy - h,
      extra: (p) => path(roundRect(cx - cw, cy - h, cw * 2, h * 0.3, 4), p.a) + path(roundRect(cx - cw * 0.72, cy - h * 0.6, cw * 1.44, h * 0.95, 4), p.l) + line(`M${pts(cx - cw, cy + h * 0.55)}H${n(cx + cw)}M${pts(cx - cw * 0.4, cy + h * 0.55)}v-6`) + circle(cx - cw * 0.4, cy + h * 0.55 - 7, 2.4, RED_KNOB) + circle(cx + cw * 0.3, cy + h * 0.55 - 3, 2, p.s),
    };
  },
  lamp(cx, cy, w, h) {
    const st = cy - h * 0.1;
    return {
      d: `M${pts(cx - w * 0.4, st)}H${n(cx + w * 0.4)}C${pts(cx + w * 1.05, st + h * 0.3, cx + w, cy + h, cx + w * 0.5, cy + h)}H${n(cx - w * 0.5)}C${pts(cx - w, cy + h, cx - w * 1.05, st + h * 0.3, cx - w * 0.4, st)}Z`,
      face: [cx, cy + h * 0.5, w / 26],
      top: cy - h,
      extra: (p) => path(`M${pts(cx - w * 0.5, cy - h)}H${n(cx + w * 0.5)}L${pts(cx + w * 0.95, st + 2)}H${n(cx - w * 0.95)}Z`, p.s) + path(`M${pts(cx - w * 0.85, st + 5)}h4m3 0h4m3 0h4m3 0h4m3 0h4`, "none", ` stroke="${p.a}" stroke-width="2.5"`),
    };
  },
  hydrant(cx, cy, w, h) {
    const cw = w * 0.68;
    const cap = cy - h * 0.35;
    return {
      d: `M${pts(cx - w * 0.85, cy + h)}V${n(cy + h * 0.78)}H${n(cx - cw)}V${n(cap)}Q${pts(cx - cw, cy - h, cx, cy - h)}Q${pts(cx + cw, cy - h, cx + cw, cap)}V${n(cy + h * 0.78)}H${n(cx + w * 0.85)}V${n(cy + h)}Z`,
      face: [cx, cy + h * 0.15, w / 30],
      top: cy - h,
      extra: (p) => line(`M${pts(cx - cw, cap)}H${n(cx + cw)}`) + path(roundRect(cx - w - 1, cy + h * 0.05, w - cw + 2, h * 0.36, 2), p.d) + path(roundRect(cx + cw - 1, cy + h * 0.05, w - cw + 2, h * 0.36, 2), p.d) + path(roundRect(cx - 3, cy - h - 4, 6, 5, 1.5), p.d),
    };
  },
  ball(cx, cy, w, h) {
    const r = Math.min(w, h) * 1.02;
    return {
      d: `M${pts(cx - r, cy)}A${pts(r, r)} 0 1 1 ${pts(cx + r, cy)}A${pts(r, r)} 0 1 1 ${pts(cx - r, cy)}Z`,
      face: [cx, cy + r * 0.05, r / 25],
      top: cy - r,
      extra: () => path(`M${pts(cx - r * 0.62, cy - r * 0.78)}Q${pts(cx - r * 0.25, cy, cx - r * 0.62, cy + r * 0.78)}M${pts(cx + r * 0.62, cy - r * 0.78)}Q${pts(cx + r * 0.25, cy, cx + r * 0.62, cy + r * 0.78)}`, "none", ` stroke="${RED_KNOB}" stroke-width="2" stroke-dasharray="3 2"`),
    };
  },
  hubcap(cx, cy, w, h) {
    const r = Math.min(w, h) * 1.02;
    return {
      d: `M${pts(cx - r, cy)}A${pts(r, r)} 0 1 1 ${pts(cx + r, cy)}A${pts(r, r)} 0 1 1 ${pts(cx - r, cy)}Z`,
      face: [cx, cy + r * 0.1, r / 26],
      top: cy - r,
      extra: (p) => circle(cx, cy, r * 0.78, p.l, ' stroke="none" opacity=".6"') + line(`M${pts(cx, cy - r)}V${n(cy - r * 0.6)}M${pts(cx - r, cy)}H${n(cx - r * 0.75)}M${pts(cx + r, cy)}H${n(cx + r * 0.75)}M${pts(cx, cy + r)}V${n(cy + r * 0.75)}`),
    };
  },
  jukebox(cx, cy, w, h) {
    const sh = cy - h * 0.25;
    return {
      d: `M${pts(cx - w, cy + h)}V${n(sh)}A${pts(w, h * 0.75)} 0 0 1 ${pts(cx + w, sh)}V${n(cy + h)}Z`,
      face: [cx, cy + h * 0.05, w / 26],
      top: cy - h,
      extra: (p) => path(`M${pts(cx - w * 0.78, cy + h)}V${n(sh)}A${pts(w * 0.78, h * 0.58)} 0 0 1 ${pts(cx + w * 0.78, sh)}V${n(cy + h)}`, "none", ` stroke="${p.a}" stroke-width="3"`) + path(roundRect(cx - w * 0.5, cy + h * 0.5, w, h * 0.3, 3), p.d),
    };
  },
  football(cx, cy, w, h) {
    const rx = w * 1.05;
    const ry = h * 0.78;
    return {
      d: `M${pts(cx - rx, cy)}Q${pts(cx - rx * 0.6, cy - ry * 1.3, cx, cy - ry * 1.3)}Q${pts(cx + rx * 0.6, cy - ry * 1.3, cx + rx, cy)}Q${pts(cx + rx * 0.6, cy + ry * 1.3, cx, cy + ry * 1.3)}Q${pts(cx - rx * 0.6, cy + ry * 1.3, cx - rx, cy)}Z`,
      face: [cx, cy + ry * 0.2, w / 26],
      top: cy - ry * 1.3,
      extra: () => path(`M${pts(cx - rx * 0.3, cy - ry * 0.8)}H${n(cx + rx * 0.3)}M${pts(cx - rx * 0.18, cy - ry * 0.95)}v5M${pts(cx, cy - ry * 0.95)}v5M${pts(cx + rx * 0.18, cy - ry * 0.95)}v5`, "none", ' stroke="#fff" stroke-width="1.8"'),
    };
  },
  clapper(cx, cy, w, h) {
    const top = cy - h * 0.55;
    return {
      d: roundRect(cx - w, top, w * 2, h * 1.55, 3),
      face: [cx, cy + h * 0.3, w / 26],
      top: top - h * 0.38,
      extra: () => `<g transform="rotate(-10 ${n(cx - w)} ${n(top)})">${path(roundRect(cx - w, top - h * 0.36, w * 2, h * 0.3, 1.5), "#fff")}${path(`M${pts(cx - w * 0.7, top - h * 0.36)}l-5 ${n(h * 0.3)}M${pts(cx - w * 0.2, top - h * 0.36)}l-5 ${n(h * 0.3)}M${pts(cx + w * 0.3, top - h * 0.36)}l-5 ${n(h * 0.3)}M${pts(cx + w * 0.8, top - h * 0.36)}l-5 ${n(h * 0.3)}`, "none", ` stroke="${INK}" stroke-width="3"`)}</g>`,
    };
  },
  capsule(cx, cy, w, h) {
    const tw = w * 0.42;
    return {
      d: `M${pts(cx - tw, cy - h)}H${n(cx + tw)}L${pts(cx + w, cy + h * 0.6)}Q${pts(cx + w, cy + h, cx, cy + h)}Q${pts(cx - w, cy + h, cx - w, cy + h * 0.6)}Z`,
      face: [cx, cy + h * 0.2, w / 26],
      top: cy - h,
      extra: (p) => path(roundRect(cx - w * 0.22, cy - h * 0.72, w * 0.44, h * 0.3, 3), p.l) + line(`M${pts(cx - w * 0.92, cy + h * 0.55)}H${n(cx + w * 0.92)}`),
    };
  },
  ring(cx, cy, w, h) {
    const t = cy - h * 0.7;
    return {
      d: roundRect(cx - w, t, w * 2, h * 1.7, 4),
      face: [cx, cy - h * 0.02, w / 26],
      top: t - 5,
      extra: (p) =>
        path(`M${pts(cx - w, t + h * 0.3)}H${n(cx + w)}M${pts(cx - w, t + h * 0.6)}H${n(cx + w)}M${pts(cx - w, t + h * 0.9)}H${n(cx + w)}`, "none", ` stroke="${p.a}" stroke-width="2.2"`) +
        path(roundRect(cx - w - 3, t - 5, 6, h * 1.3, 2), p.d) + path(roundRect(cx + w - 3, t - 5, 6, h * 1.3, 2), p.d),
    };
  },
  /** A heraldic shield (Grand Americana): flat top with notched corners, tapering to a point, with a chief stripe. */
  shield(cx, cy, w, h) {
    const t = cy - h;
    const b = cy + h * 1.05;
    return {
      d: `M${pts(cx - w, t + 4)}L${pts(cx - w + 4, t)}H${n(cx + w - 4)}L${pts(cx + w, t + 4)}V${n(cy + h * 0.15)}C${pts(cx + w, cy + h * 0.7, cx + w * 0.4, b - 6, cx, b)}C${pts(cx - w * 0.4, b - 6, cx - w, cy + h * 0.7, cx - w, cy + h * 0.15)}Z`,
      face: [cx, cy + h * 0.05, w / 25],
      top: t,
      extra: (p) =>
        path(`M${pts(cx - w + 1, t + h * 0.42)}H${n(cx + w - 1)}`, "none", ` stroke="${p.a}" stroke-width="4"`) +
        path(`M${pts(cx - w * 0.45, cy + h * 0.55)}L${pts(cx, b - 3)}L${pts(cx + w * 0.45, cy + h * 0.55)}`, "none", ` stroke="${p.l}" stroke-width="2.5"`),
    };
  },
};
