import { readFileSync } from "node:fs";
import path from "node:path";
import type { FnDef } from "./catalog";

/** Rysunki klawiszy jako SVG, zapisane przez scripts/generate-icons.ts: "<przycisk>/<wariant>" -> kafelek. */
interface Tile {
	bg: string;
	body: string;
}
let tiles: Record<string, Tile> | undefined;
/** Stream Deck uruchamia plugin z jego głównego folderu. */
const load = () => (tiles ??= JSON.parse(readFileSync(path.join(process.cwd(), "imgs", "keys.json"), "utf8")) as Record<string, Tile>);

/**
 * Klawisz z dwiema funkcjami: krótkie wciśnięcie to duży symbol,
 * długie to mały kafelek w prawym dolnym rogu. Oba pokazują swój stan.
 */
export function dualImage(short: FnDef, shortVariant: string, long: FnDef, longVariant: string): string {
	const a = load()[`${short.id}/${shortVariant}`];
	const b = load()[`${long.id}/${longVariant}`];
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
		`<rect width="144" height="144" fill="#000000"/><rect x="4" y="4" width="136" height="136" rx="20" fill="${a.bg}"/>` +
		`<g transform="translate(2 0) scale(0.76)" stroke-linecap="round" stroke-linejoin="round">${a.body}</g>` +
		`<rect x="82" y="82" width="62" height="62" rx="14" fill="#000000"/>` +
		`<g transform="translate(86 86) scale(0.375)"><rect x="0" y="0" width="144" height="144" rx="28" fill="${b.bg}"/>` +
		`<g stroke-linecap="round" stroke-linejoin="round">${b.body}</g></g></svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}
