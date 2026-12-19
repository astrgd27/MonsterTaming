import { memo } from "react";
import type { Species } from "../../engine/data/schema";
import type { Mutation } from "../../engine/state";
import { content } from "../../content";
import { cachedPortrait, lineRoots } from "./portrait";

let roots: Map<string, string> | null = null;

/** First species of each evolution line (computed once from content). */
export function lineOf(id: string): string {
  roots ??= lineRoots(content.bundle.species);
  return roots.get(id) ?? id;
}

/** The catalyst element of a mutation, or null. */
export function mutationElement(mutation: Mutation | null | undefined): string | null {
  if (!mutation) return null;
  return content.items.get(mutation.catalyst)?.catalyst?.element ?? mutation.elements[mutation.elements.length - 1] ?? null;
}

export type PortraitSize = "xs" | "sm" | "md" | "lg";

/** A species portrait (procedural inline SVG) with alt text. */
export const Portrait = memo(function Portrait({ species, mutation, stars, ascended, size = "md", className = "", decorative = false }: {
  species: Species;
  mutation?: Mutation | null;
  stars?: number;
  ascended?: number;
  size?: PortraitSize;
  className?: string;
  /** True when the name is already next to it: hidden from screen readers instead of labeled. */
  decorative?: boolean;
}) {
  const art = cachedPortrait(species, { line: lineOf(species.id), mutation: mutationElement(mutation), stars, ascended });
  const label = decorative ? { "aria-hidden": true } : { role: "img", "aria-label": art.alt };
  return <span className={`portrait-art ${size} ${className}`} {...label} title={art.alt} dangerouslySetInnerHTML={{ __html: art.svg }} />;
});

/** A placeholder for a species not yet discovered. */
export function UnknownPortrait({ size = "md", decorative = false }: { size?: PortraitSize; decorative?: boolean }) {
  return (
    <span className={`portrait-art ${size} unknown`} {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Undiscovered monster" })}>
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle cx="50" cy="52" r="47" fill="#efe6cf" />
        <path d="M50 20c18 0 30 14 30 32s-12 34-30 34-30-16-30-34 12-32 30-32Z" fill="#cdbf9c" stroke="#6b5a3a" strokeWidth="2.5" />
        <text x="50" y="66" textAnchor="middle" fontSize="36" fontWeight="700" fill="#4a3c22">?</text>
      </svg>
    </span>
  );
}
