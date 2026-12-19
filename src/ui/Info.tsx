import { createPortal } from "react-dom";
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { content } from "../content";
import type { Stats } from "../engine/data/schema";
import { ELEMENT_ICONS, STAT_TERMS, glossaryEntry, readableText } from "./glossary";

/**
 * Tap/keyboard help popovers. `Term` shows its children as a dotted-underline button; `Info` is a
 * small "i" button. Either opens a popover with the glossary text: tap or Enter/Space toggles it,
 * Escape or a tap elsewhere closes it. Only one is open at a time.
 */
let openId: string | null = null;
const listeners = new Set<() => void>();
function setOpen(id: string | null) {
  openId = id;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getOpen = () => openId;

function Popover({ id, entryId, extra, anchor, onClose }: { id: string; entryId: string; extra?: string; anchor: HTMLElement; onClose: (refocus: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const entry = glossaryEntry(entryId);

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const h = ref.current?.offsetHeight ?? 80;
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below;
    setPos({ top, left, width });
  }, [anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose(true);
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose(false);
    };
    const onScroll = () => onClose(false);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anchor, onClose]);

  if (!entry && !extra) return null;
  // Rendered at the end of <main> (inside the page's landmark) so it never nests a <div> inside a <p> or heading, or joins its accessible name.
  return createPortal(
    <div
      ref={ref}
      id={id}
      role="note"
      className="popover"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: "hidden", top: 0, left: 0 }}
    >
      {entry && <strong>{entry.term}</strong>}
      {entry && <span> {entry.text}</span>}
      {extra && <span className="popover-extra"> {extra}</span>}
    </div>,
    document.querySelector("main") ?? document.body,
  );
}

function usePopover() {
  const id = useId();
  const open = useSyncExternalStore(subscribe, getOpen, getOpen) === id;
  const btn = useRef<HTMLButtonElement>(null);
  const close = useRef((refocus: boolean) => {
    if (getOpen() === id) setOpen(null);
    if (refocus) btn.current?.focus();
  }).current;
  return { id, open, btn, toggle: () => setOpen(open ? null : id), close };
}

/** Inline help on a word or badge: the children are the visible label. */
export function Term({ id, children, extra, className }: { id: string; children: ReactNode; extra?: string; className?: string }) {
  const p = usePopover();
  const popId = `${p.id}-pop`;
  return (
    <>
      <button
        ref={p.btn}
        type="button"
        className={`term ${className ?? ""}`}
        aria-expanded={p.open}
        aria-describedby={p.open ? popId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          p.toggle();
        }}
      >
        {children}
      </button>
      {p.open && p.btn.current && <Popover id={popId} entryId={id} extra={extra} anchor={p.btn.current} onClose={p.close} />}
    </>
  );
}

/** A small "i" button that explains a system term. */
export function Info({ id, label, extra }: { id: string; label?: string; extra?: string }) {
  const p = usePopover();
  const popId = `${p.id}-pop`;
  const entry = glossaryEntry(id);
  return (
    <>
      <button
        ref={p.btn}
        type="button"
        className="info"
        aria-label={`What is ${label ?? entry?.term ?? id}?`}
        aria-expanded={p.open}
        aria-describedby={p.open ? popId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          p.toggle();
        }}
      >
        i
      </button>
      {p.open && p.btn.current && <Popover id={popId} entryId={id} extra={extra} anchor={p.btn.current} onClose={p.close} />}
    </>
  );
}

/** An element chip: color, icon and name (color is never the only signal), with help. */
export function ElementChip({ id }: { id: string }) {
  const el = content.elements.get(id);
  const bg = el?.color ?? "#ccc";
  return (
    <Term id={`element-${id}`} className="element">
      <span className="element-inner" style={{ background: bg, color: readableText(bg) }}>
        <span aria-hidden="true">{ELEMENT_ICONS[id] ?? ""}</span> {el?.name ?? id}
      </span>
    </Term>
  );
}

/** The six stats with a help popover on each abbreviation. */
export function StatLine({ stats }: { stats: Stats }) {
  return (
    <p className="stats">
      {STAT_TERMS.map(([key, label], i) => (
        <Fragment key={key}>
          {i > 0 ? " · " : ""}
          <span className="stat">
            <Term id={key}>{label}</Term> {stats[key]}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

export function RankBadge({ rank }: { rank: string }) {
  return (
    <Term id={`rank-${rank}`} className="rank-term">
      <span className="rank">
        <span className="sr-only">Rank </span>
        {rank}
      </span>
    </Term>
  );
}

export function StarsBadge({ stars, ascended = 0 }: { stars: number; ascended?: number }) {
  if (!stars && !ascended) return null;
  return (
    <>
      {stars > 0 && (
        <Term id="stars" extra={`This one has ${stars}: +${stars * 5}% stats.`} className="stars-term">
          <span className="stars"> <span aria-hidden="true">{"★".repeat(stars)}</span><span className="sr-only">{stars} star{stars === 1 ? "" : "s"}</span></span>
        </Term>
      )}
      {ascended > 0 && (
        <Term id="ascended" extra={`This one has ${ascended}: +${ascended * 4}% stats.`} className="stars-term">
          <span className="stars ascended"><span aria-hidden="true">{"✪".repeat(ascended)}</span><span className="sr-only">{ascended} ascended star{ascended === 1 ? "" : "s"}</span></span>
        </Term>
      )}
    </>
  );
}

export function PlusBadge({ plus }: { plus: number }) {
  if (!plus) return null;
  return (
    <Term id="plus" extra={`Plus ${plus}: +${plus * 2}% stats.`} className="plus-term">
      <span className="plus-badge">+{plus}</span>
    </Term>
  );
}

export function StatusChip({ id }: { id: string }) {
  const st = content.statuses.get(id);
  return (
    <Term id={`status-${id}`} className="status-term">
      <span className="status-chip">{st?.name ?? id}</span>
    </Term>
  );
}
