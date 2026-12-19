/**
 * The game's name, version and logo in one place. Change GAME_TITLE here (and run `npm run icons`
 * to refresh favicon, app icons and the manifest) to rename the game.
 */
import { version } from "../../package.json";

export const GAME_TITLE = "Monster Ranch: Americana";
/** Short name for home screen icons. */
export const GAME_SHORT = "Monster Ranch";
export const GAME_DESCRIPTION = "An idle monster-taming game about small everyday American life: scout, tame, raise, fuse and win the tourneys.";
export const GAME_VERSION: string = version;
/** Theme color (browser bar, manifest): diner red. */
export const THEME_COLOR = "#a8322a";
export const BACKGROUND_COLOR = "#fdf6e3";

export const CREDITS = [
  "Design, code and writing: the Monster Ranch team.",
  "All monster art is procedural: every portrait is drawn in code from the species' family, elements and rank (no image files, no outside art).",
  "Sound effects are synthesized in the browser; there are no audio files.",
  "All places, products and characters are made up. Any resemblance to real brands is a coincidence.",
];

/**
 * The logo: a diner-sign badge with a little ranch monster. `padded` adds room around the badge for
 * maskable home screen icons (the safe zone is the middle 80%).
 */
export function logoSvg({ padded = false }: { padded?: boolean } = {}): string {
  const inner =
    '<rect x="2" y="2" width="60" height="60" rx="14" fill="#a8322a"/>' +
    '<rect x="6" y="6" width="52" height="52" rx="11" fill="none" stroke="#fdf6e3" stroke-width="2.5" stroke-dasharray="4 3"/>' +
    '<g stroke="#2b1d16" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M21 24l-3-9 8 5M43 24l3-9-8 5" fill="#f2c443"/>' +
    '<path d="M32 17c11 0 17 8 17 18s-6 16-17 16-17-6-17-16 6-18 17-18Z" fill="#f6d57a"/>' +
    '<ellipse cx="32" cy="43" rx="10" ry="6" fill="#fff3d0" stroke="none"/>' +
    '<circle cx="26" cy="33" r="3.2" fill="#2b1d16" stroke="none"/><circle cx="38" cy="33" r="3.2" fill="#2b1d16" stroke="none"/>' +
    '<circle cx="25" cy="32" r="1.1" fill="#fff" stroke="none"/><circle cx="37" cy="32" r="1.1" fill="#fff" stroke="none"/>' +
    '<path d="M28 40q4 4 8 0" fill="none"/>' +
    '<ellipse cx="21" cy="39" rx="2.6" ry="1.5" fill="#ff7a9a" stroke="none" opacity=".7"/><ellipse cx="43" cy="39" rx="2.6" ry="1.5" fill="#ff7a9a" stroke="none" opacity=".7"/>' +
    "</g>" +
    '<path d="M50 9l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5Z" fill="#f2c443" stroke="#2b1d16" stroke-width="1"/>';
  if (!padded) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 80 80"><rect x="-8" y="-8" width="80" height="80" fill="#a8322a"/>${inner}</svg>`;
}
