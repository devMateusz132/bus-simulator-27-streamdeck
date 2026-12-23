/**
 * Generator ikon. Uruchomienie: npm run icons (Node >= 22.6, ImageMagick z librsvg).
 *
 * Styl i większość symboli pochodzi z pluginu do The Bus:
 *   off / idle   ciemny kafelek, biały symbol
 *   on           cały kafelek w kolorze funkcji
 *   na           prawie czarny kafelek, szary symbol (brak w autobusie albo gra nie działa)
 */
import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOG, GROUPS, PLUGINS, fnsOfGroup, imagePath, variantsOf } from "../src/core/catalog.ts";
import type { Accent, FnDef } from "../src/core/catalog.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = path.join(os.tmpdir(), `bs27-icons-${process.pid}`);
/** Ścieżka do ImageMagick, gdy nie ma go w PATH. */
const MAGICK = process.env.MAGICK ?? "magick";

// ------------------------------------------------------------------ kolory
interface Tile {
	bg: string;
	fg: string;
}
const DARK = "#111111";
const LIGHT = "#FFFFFF";
const OFF: Tile = { bg: "#222326", fg: LIGHT };
const NA: Tile = { bg: "#141517", fg: "#5A5D63" };
const ON: Record<Accent, Tile> = {
	red: { bg: "#D92020", fg: LIGHT },
	green: { bg: "#15873B", fg: LIGHT },
	white: { bg: "#15873B", fg: LIGHT },
	blue: { bg: "#1F66E0", fg: LIGHT },
	amber: { bg: "#FFB400", fg: DARK },
	cyan: { bg: "#1FB6D9", fg: DARK },
	orange: { bg: "#F47A1C", fg: DARK }
};

// ------------------------------------------------------------------ rysowanie
interface Paint {
	c: string;
	bg: string;
	sw: number;
}
const N = (v: number) => String(Math.round(v * 100) / 100);
/** Linia. */
const L = (d: string, p: Paint, w = 1) => `<path d="${d}" fill="none" stroke="${p.c}" stroke-width="${N(p.sw * w)}"/>`;
/** Wypełnienie, wewnętrzne kontury są otworami. */
const F = (d: string, p: Paint) => `<path d="${d}" fill="${p.c}" fill-rule="evenodd" stroke="none"/>`;
const circ = (x: number, y: number, r: number) => `M${N(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const rr = (x: number, y: number, w: number, h: number, r: number) =>
	`M${x + r} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
const T = (x: number, y: number, size: number, txt: string, c: string) =>
	`<text x="${N(x)}" y="${N(y + size * 0.358)}" font-family="Arial, Helvetica, sans-serif" font-weight="bold" font-size="${N(size)}" fill="${c}" stroke="none" text-anchor="middle">${txt}</text>`;

type Box = [number, number, number, number];
interface Glyph {
	box: Box;
	/** Symbol bez obrysu na krawędziach. */
	solid?: boolean;
	draw: (p: Paint) => string;
}
const line = (box: Box, d: string, w = 1): Glyph => ({ box, draw: (p) => L(d, p, w) });
const solid = (box: Box, d: string): Glyph => ({ box, solid: true, draw: (p) => F(d, p) });

const WINDSCREEN = "M8 0H62L70 60H0Z";
const SIDE_WINDOW = "M0 30L26 0H70V60H0Z";
const CAMERA = rr(0, 4, 58, 48, 8) + "M64 23L90 6V50L64 33Z";
const BUS_SIDE = "M6 0H88Q98 0 100 12L104 32V50H0V6Q0 0 6 0Z M8 9H26V24H8Z M31 9H49V24H31Z M54 9H72V24H54Z M78 9H89Q92 9 93 14L95 25H78Z";
const SEAT = "M6 0H20Q26 0 27 7L33 44H58Q66 44 66 52V58H24Q17 58 16 51L6 8Z M20 64H60V72H20Z";
const shade = (outline: string, fabric: string): Glyph => ({ box: [0, 0, 70, 60], draw: (p) => L(outline, p) + F(fabric, p) });

const G: Record<string, Glyph> = {
	// drzwi i pasażerowie
	door: solid([0, 0, 66, 84], "M0 0H31V84H0Z M8 9H23V48H8Z M35 0H66V84H35Z M43 9H58V48H43Z"),
	doorOpen: solid([0, 0, 66, 84], "M0 0H66V84H52V7H14V84H0Z"),
	lock: { box: [0, -6, 60, 82], draw: (p) => L("M12 34V22a18 18 0 0 1 36 0V34", p) + F(rr(0, 32, 60, 44, 8) + circ(30, 54, 7), p) },
	unlock: { box: [0, -6, 60, 82], draw: (p) => L("M12 34V13a18 18 0 0 1 36 0V18", p) + F(rr(0, 32, 60, 44, 8) + circ(30, 54, 7), p) },
	wheelchair: {
		box: [10, 0, 68, 90],
		draw: (p) => F(circ(34, 8, 9), p) + L("M34 24V52H58L68 80H77M34 37H54M24 42A25 25 0 1 0 60 71", p)
	},

	// światła
	lowbeam: { box: [26, 34, 82, 76], draw: (p) => F("M80 34C117 34 117 110 80 110Z", p) + L("M66 38L26 50M66 58L26 70M66 78L26 90M66 98L26 110", p) },
	highbeam: { box: [30, 34, 84, 76], draw: (p) => F("M86 34C123 34 123 110 86 110Z", p) + L("M72 42H30M72 62H30M72 82H30M72 102H30", p) },
	parking: {
		box: [20, 42, 104, 60],
		draw: (p) =>
			F("M54 42C74 42 74 102 54 102Z M90 42C70 42 70 102 90 102Z", p) +
			L("M43 52L22 44M43 72H20M43 92L22 100M101 52L122 44M101 72H124M101 92L122 100", p)
	},
	bulb: solid([0, 0, 42, 60], circ(21, 21, 21) + "M11 46H31V52H11Z M13 54H29V60H13Z"),
	warning: { box: [23, 26, 98, 84], draw: (p) => L("M72 26L121 110H23Z", p, 1.1) + L("M72 60L92 94H52Z", p, 0.85) },
	arrowleft: solid([0, 0, 78, 66], "M0 33L38 0V19H78V47H38V66Z"),
	arrowright: solid([0, 0, 78, 66], "M78 33L40 0V19H0V47H40V66Z"),
	schoolbus: solid([0, -14, 66, 96], rr(0, 0, 66, 70, 10) + rr(8, 10, 50, 30, 4) + circ(13, 55, 5) + circ(53, 55, 5) + "M6 69H20V82H6Z M46 69H60V82H46Z" + circ(10, -7, 6) + circ(56, -7, 6)),

	// jazda
	gearshift: line([-3, -5, 62, 70], "M0 0V60M28 0V60M56 0V30M0 30H56", 1.15),
	key: line([0, 0, 94, 40], `${circ(20, 20, 20)}M40 20H94M76 20V38M92 20V36`, 1.1),
	engine: line(
		[36, 34, 72, 54],
		"M46 56H52V48H62V44H82V48H90L96 56H100V82H94L88 88H58L52 80H46ZM72 44V34M60 34H84M36 58V80M36 69H46M108 60V80M100 70H108"
	),
	power: line([0, 0, 72, 76], "M20 14A34 34 0 1 0 52 14M36 0V36", 1.1),
	plug: { box: [8, 0, 48, 80], draw: (p) => L("M20 0V20M44 0V20M32 56V80", p) + F("M6 18H58V36a26 26 0 0 1 -52 0Z", p) },
	"brake:P": { box: [24, 38, 96, 68], draw: (p) => L(circ(72, 72, 31), p) + L("M38 38a48 48 0 0 0 0 68M106 38a48 48 0 0 1 0 68", p) + T(72.5, 72, 42, "P", p.c) },
	retarder: { box: [24, 38, 96, 68], draw: (p) => L(circ(72, 72, 31), p) + L("M38 38a48 48 0 0 0 0 68M106 38a48 48 0 0 1 0 68", p) + T(72.5, 72, 42, "R", p.c) },
	limiter: { box: [0, 0, 100, 62], draw: (p) => L("M6 60A46 46 0 1 1 94 60M50 56L74 26", p) + F(circ(50, 56, 7), p) },
	horn: {
		box: [0, 6, 118, 68],
		draw: (p) =>
			`<ellipse cx="16" cy="40" rx="18" ry="14" fill="${p.c}" stroke="none"/>` +
			F("M30 34H50Q74 30 80 6V74Q74 50 50 46H30Z", p) + L("M94 24a22 22 0 0 1 0 32M107 14a36 36 0 0 1 0 52", p)
	},

	// klimat, szyby
	snow: {
		box: [-41, -46, 82, 92],
		draw: (p) => [0, 60, 120, 180, 240, 300].map((r) => `<g transform="rotate(${r})">${L("M0 0V-46M-12 -39L0 -27L12 -39", p)}</g>`).join("")
	},
	heat: line([0, 0, 72, 80], "M12 0q14 13 0 27q-14 13 0 27q14 13 0 26M36 0q14 13 0 27q-14 13 0 27q14 13 0 26M60 0q14 13 0 27q-14 13 0 27q14 13 0 26"),
	wiper: { box: [0, 10, 70, 54], draw: (p) => L("M0 20Q35 0 70 20L60 64H10Z", p) + L("M40 64L22 28", p, 1.1) },
	windowOpen: { box: [0, 0, 70, 60], draw: (p) => L(SIDE_WINDOW, p) + F("M2 44H68V58H2Z", p) },
	windowClosed: { box: [0, 0, 70, 60], draw: (p) => L(SIDE_WINDOW, p) + F("M15 16H68V58H2V31Z", p) },
	visorFrontUp: shade(WINDSCREEN, "M8 0H62L64 14H6Z"),
	visorFrontDown: shade(WINDSCREEN, "M8 0H62L66 34H4Z"),
	visorSideUp: shade(SIDE_WINDOW, "M26 0H70V14H14Z"),
	visorSideDown: shade(SIDE_WINDOW, "M26 0H70V36H0V30Z"),

	// kabina i kamery
	computer: solid([0, 0, 84, 92], rr(0, 0, 84, 92, 9) + rr(10, 10, 64, 30, 3) + [20, 42, 64].map((x) => circ(x, 56, 6) + circ(x, 76, 6)).join("")),
	seat: solid([6, 0, 60, 72], SEAT),
	leave: line([0, 0, 92, 72], "M40 0H8Q0 0 0 8V64Q0 72 8 72H40M34 36H92M72 16L92 36L72 56"),
	map: line([0, 0, 84, 68], "M0 10L28 0L56 10L84 0V58L56 68L28 58L0 68ZM28 0V58M56 10V68", 0.9),
	camera: solid([0, 4, 90, 48], CAMERA),
	busside: {
		box: [0, 0, 104, 60], solid: true,
		draw: (p) => F(BUS_SIDE, p) + `<path d="${circ(24, 50, 14)}${circ(80, 50, 14)}" fill="${p.bg}" stroke="none"/>` + F(circ(24, 50, 10) + circ(80, 50, 10), p)
	},
	bus: solid([22, 26, 66, 82], rr(22, 26, 66, 70, 10) + rr(30, 36, 50, 30, 4) + circ(35, 81, 5) + circ(75, 81, 5) + "M28 95H42V108H28Z M68 95H82V108H68Z"),
	mirror: line([0, 0, 58, 84], `${rr(0, 16, 40, 68, 12)}M20 16V6Q20 0 27 0H58`),
	zoom: line([0, 0, 74, 74], `${circ(30, 30, 30)}M52 52L74 74M30 17V43M17 30H43`),

	// wskaźniki i makra
	gaugeBig: { box: [0, 0, 100, 62], draw: (p) => L("M6 60A46 46 0 1 1 94 60M50 56L74 26", p) + F(circ(50, 56, 7), p) },
	driveWheel: { box: [0, 0, 84, 84], draw: (p) => L(circ(42, 42, 40), p) + F(circ(42, 42, 11), p) + L("M42 42H4M42 42H80M42 42V80", p, 1.1) },
	roadSign: { box: [0, 0, 80, 80], draw: (p) => L(circ(40, 40, 34), p, 1.7) },
	fuelPump: { box: [0, 0, 74, 84], draw: (p) => F("M4 0H44V84H4Z M11 8H37V32H11Z", p) + L("M44 44H54V66a8 8 0 0 0 16 0V28L56 12", p, 0.9) },
	thermo: { box: [10, 2, 36, 83], draw: (p) => L("M18 52V12a10 10 0 0 1 20 0V52a18 18 0 1 1 -20 0Z", p) + F(circ(28, 67, 8), p) + L("M28 64V32", p, 0.9) },
	busStop: { box: [3, 3, 54, 88], draw: (p) => L(circ(30, 30, 27), p) + T(30, 30, 34, "H", p.c) + L("M30 57V91", p) },
	flag: solid([0, 0, 78, 84], "M0 0H8V84H0Z M12 2H78V50H12Z M28 2H45V18H28Z M61 2H78V18H61Z M12 18H28V34H12Z M45 18H61V34H45Z M28 34H45V50H28Z M61 34H78V50H61Z"),
	bolt: solid([0, 0, 28, 50], "M18 0L0 28H12L8 50L28 19H15Z"),
	quickstart: { box: [36, 6, 72, 82], draw: (p) => L("M46 56H52V48H62V44H82V48H90L96 56H100V82H94L88 88H58L52 80H46ZM36 58V80M36 69H46M108 60V80M100 70H108", p) + F("M78 0L62 24H72L68 42L86 17H75Z", p) },
	ticket: solid([0, 0, 92, 56], "M0 0H92V18a10 10 0 0 0 0 20V56H0V38a10 10 0 0 0 0 -20Z M26 12H32V20H26Z M26 25H32V33H26Z M26 38H32V46H26Z M42 14H78V21H42Z M42 28H70V35H42Z"),
	display: { box: [0, 0, 104, 52], draw: (p) => L(rr(0, 0, 104, 52, 8), p) + F([18, 30, 42, 54, 66, 78].map((x, i) => circ(x + 4, i % 2 ? 20 : 32, 4)).join("") + circ(22, 20, 4) + circ(82, 32, 4), p) },
	people: solid([0, 0, 92, 60], circ(26, 14, 13) + "M0 60V50Q0 32 18 32H34Q52 32 52 50V60Z" + circ(68, 20, 10) + "M58 60V50Q58 40 54 35Q58 33 62 33H74Q92 33 92 48V60Z"),
	assistant: { box: [3, 3, 84, 88], draw: (p) => L(circ(30, 30, 27), p) + T(30, 30, 34, "H", p.c) + L("M30 57V91M62 66L72 76L88 52", p) },
	sun: { box: [-34, -34, 68, 68], draw: (p) => F(circ(0, 0, 15), p) + L([0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const r = (a * Math.PI) / 180; return `M${N(24 * Math.cos(r))} ${N(24 * Math.sin(r))}L${N(34 * Math.cos(r))} ${N(34 * Math.sin(r))}`; }).join(""), p, 0.9) },
	clock: { box: [0, 0, 80, 80], draw: (p) => L(`${circ(40, 40, 38)}M40 16V40L56 52`, p, 1.1) },

	// dodatki
	plus: line([0, 0, 24, 24], "M12 0V24M0 12H24"),
	minus: line([0, 0, 24, 24], "M0 12H24"),
	up: line([0, 0, 26, 50], "M13 50V1M0 15L13 0L26 15"),
	down: line([0, 0, 26, 50], "M13 0V49M0 35L13 50L26 35"),
	left: line([0, 0, 30, 28], "M30 14H1M14 0L0 14L14 28"),
	right: line([0, 0, 30, 28], "M0 14H29M16 0L30 14L16 28"),
	wheel: { box: [0, 0, 40, 40], draw: (p) => L(circ(20, 20, 20), p) + F(circ(20, 20, 6), p) + L("M20 20H1M20 20H39M20 20V39", p) },
	person: solid([0, 0, 40, 46], circ(20, 10, 10) + "M0 46V40Q0 25 14 25H26Q40 25 40 40V46Z"),
	coin: { box: [0, 0, 44, 44], draw: (p) => L(circ(22, 22, 22), p) + T(22, 22, 28, "&#8364;", p.c) },
	gauge: line([0, 0, 50, 34], "M3 34A24 24 0 1 1 47 34M25 30L36 14")
};

/** Rysuje symbol na środku prostokąta. Grubość linii w pikselach gotowego obrazka (144 px). */
function place(name: string, target: Box, tile: Tile, stroke: number): string {
	const g = G[name];
	if (!g) throw new Error(`nieznany symbol ${name}`);
	const pad = g.solid ? 0 : stroke;
	const [x, y, w, h] = g.box;
	const s = Math.min((target[2] - pad) / Math.max(w, 1), (target[3] - pad) / Math.max(h, 1));
	const tx = target[0] + target[2] / 2 - (x + w / 2) * s;
	const ty = target[1] + target[3] / 2 - (y + h / 2) * s;
	return `<g transform="translate(${N(tx)} ${N(ty)}) scale(${Math.round(s * 10000) / 10000})">${g.draw({ c: tile.fg, bg: tile.bg, sw: stroke / s })}</g>`;
}
const at = (cx: number, cy: number, w: number, h: number): Box => [cx - w / 2, cy - h / 2, w, h];

// ------------------------------------------------------------------ układy (144 x 144)
function modifier(mod: string, cx: number, cy: number, t: Tile): string {
	if (mod.startsWith("#")) return T(cx, cy, /\d/.test(mod) ? 62 : 34, mod.substring(1), t.fg);
	const size: Record<string, [number, number, number]> = { up: [34, 60, 8], down: [34, 60, 8], left: [36, 36, 8], right: [36, 36, 8], plus: [34, 34, 9], minus: [34, 34, 9] };
	const [w, h, stroke] = size[mod] ?? [40, 44, 5];
	return place(mod, at(cx, cy, w, h), t, stroke);
}
const full = (g: string, t: Tile) => place(g, [19, 24, 106, 96], t, 8.5);
const side = (g: string, mod: string, t: Tile) => place(g, [18, 30, 70, 84], t, 7) + modifier(mod, 113, 72, t);
/** Symbol u góry, dół wolny na pozycję przełącznika albo wartość. */
const upper = (g: string, t: Tile, text = "") => place(g, [27, 22, 90, 64], t, 7) + (text ? T(72, 112.5, 32, text, t.fg) : "");

/** Przód autobusu nad krawężnikiem, przechylony przy przyklęku. */
function kneel(tilted: boolean, t: Tile): string {
	const p: Paint = { c: t.fg, bg: t.bg, sw: 6 };
	const body = F(rr(22, 26, 66, 70, 10) + rr(30, 36, 50, 30, 4) + circ(35, 81, 5) + circ(75, 81, 5), p);
	return (
		(tilted ? `<g transform="rotate(9 35 100)">${body}</g>` : body) +
		F(`M28 92H42V108H28Z M68 ${tilted ? 98 : 92}H82V108H68Z`, p) + L("M20 116H124", p) + modifier("down", tilted ? 116 : 112, 64, t)
	);
}

interface State {
	variant: string;
	t: Tile;
	on: boolean;
	/** Pozycja przełącznika wielopozycyjnego, -1 gdy nieznana. */
	i: number;
}
type Draw = (s: State) => string;
const vFull = (g: string): Draw => (s) => full(g, s.t);
const vSide = (g: string, mod: string): Draw => (s) => side(g, mod, s.t);
/** Inny symbol dla stanu włączonego. */
const vSwap = (off: string, on: string, mod?: string): Draw => (s) => (mod ? side(s.on ? on : off, mod, s.t) : full(s.on ? on : off, s.t));
const vText = (txt: string): Draw => (s) => T(72, 72, 96, txt, s.t.fg);
const vPosition = (g: string, labels: string[]): Draw => (s) => upper(g, s.t, labels[s.i] ?? "");
const vFixed = (g: string, label: string): Draw => (s) => upper(g, s.t, label);

/** Podpowiedzi asystenta przystanku: symbol i napis. */
const ADVICE: Record<string, [string, string]> = {
	idle: ["busStop", "BRAK"],
	drive: ["driveWheel", "JEDŹ"],
	open: ["doorOpen", "OTWÓRZ"],
	wait: ["people", "CZEKAJ"],
	ticket: ["ticket", "BILET"],
	ramp: ["wheelchair", "RAMPA"],
	close: ["door", "ZAMKNIJ"],
	depart: ["driveWheel", "ODJAZD"],
	run: ["busStop", "CHWILA"]
};
const ADVICE_COLOR: Record<string, Accent> = { drive: "green", open: "red", ticket: "amber", wait: "orange", ramp: "blue", close: "red", depart: "green" };

const MAIN_LIGHT = ["bulb", "parking", "lowbeam"];
const VISUALS: Record<string, Draw> = {
	door_all: (s) => upper(s.on ? "doorOpen" : "door", s.t, "ALL"),
	kneel: (s) => kneel(s.on, s.t),
	ramp: vFull("wheelchair"),

	main_light_cycle: (s) => upper(MAIN_LIGHT[s.i] ?? "bulb", s.t, s.i < 0 ? "" : String(s.i)),
	main_light_off: vFixed("bulb", "OFF"),
	main_light_parking: vFull("parking"),
	main_light_on: vFull("lowbeam"),
	high_beam: vFull("highbeam"),
	indicator_left: vFull("arrowleft"),
	indicator_right: vFull("arrowright"),
	warning_lights: vFull("warning"),
	amber_lights: vFull("schoolbus"),
	cabin_light: vSide("bulb", "wheel"),
	cashier_light: vSide("bulb", "coin"),
	passenger_light: vSide("bulb", "person"),
	dashboard_light: vSide("bulb", "gauge"),

	power: vFull("power"),
	ignition: vFull("engine"),
	charging: vFull("plug"),
	gear_d: vText("D"),
	gear_n: vText("N"),
	gear_r: vText("R"),
	gear_up: vSide("gearshift", "plus"),
	gear_down: vSide("gearshift", "minus"),

	parking_brake: vFull("brake:P"),
	speed_limiter: (s) => upper("limiter", s.t),
	retarder_cycle: vPosition("retarder", ["0", "1", "2", "3"]),
	wipers_cycle: vPosition("wiper", ["0", "1", "2", "3"]),

	air_condition: vFull("snow"),
	heating: vFull("heat"),
	driver_window: vSwap("windowClosed", "windowOpen"),
	visor_front: vSwap("visorFrontUp", "visorFrontDown"),
	visor_side: vSwap("visorSideUp", "visorSideDown"),

	horn: vFull("horn"),
	onboard_computer: vFull("computer"),
	seat_adjust: vFull("seat"),
	seat_up: vSide("seat", "up"),
	seat_down: vSide("seat", "down"),
	seat_left: vSide("seat", "left"),
	seat_right: vSide("seat", "right"),
	leave_seat: vFull("leave"),
	map: vFull("map"),

	camera_cycle: vSide("camera", "right"),
	camera_driver: vSide("camera", "wheel"),
	camera_outside: (s) => place("camera", at(72, 48, 62, 34), s.t, 0) + place("busside", at(72, 98, 78, 44), s.t, 0),
	camera_mirror: vFull("mirror"),
	dashboard_zoom: vFull("zoom"),

	ready: (s) => {
		if (s.variant === "kneel") return kneel(true, s.t);
		const symbols: Record<string, string> = { engine: "engine", door: "doorOpen", ramp: "wheelchair", brake: "brake:P" };
		return full(symbols[s.variant] ?? "driveWheel", s.t);
	},
	speed: vFixed("gaugeBig", ""),
	road_limit: vFixed("roadSign", ""),
	fuel: vFixed("fuelPump", ""),
	temperature: vFixed("thermo", ""),
	stop_request: (s) => T(72, 72, 44, "STOP", s.t.fg),
	passengers: vFixed("people", ""),

	next_stop: (s) => place("busStop", [54, 8, 36, 40], s.t, 5),
	punctuality: vFixed("clock", ""),
	sell_ticket: (s) => place("ticket", [38, 12, 68, 42], s.t, 0),
	led_text: (s) => place("display", [34, 14, 76, 40], s.t, 5),

	quick_start: vFull("quickstart"),
	bus_stop: (s) => (s.variant === "wait" ? place("people", [27, 16, 90, 66], s.t, 7) + T(72, 112, 24, "CZEKAJ", s.t.fg) : full("busStop", s.t)),
	stop_assistant: (s) => {
		const [glyph, text] = ADVICE[s.variant.replace("_dim", "")] ?? ADVICE.idle;
		return place(glyph, [27, 16, 90, 66], s.t, 7) + T(72, 112, text.length > 5 ? 24 : 29, text, s.t.fg);
	},
	auto_weather: (s) => place("sun", at(44, 72, 62, 62), s.t, 6) + place("wiper", at(103, 72, 56, 48), s.t, 6),
	end_of_route: vFull("flag")
};
for (const n of [1, 2, 3, 4, 5]) {
	VISUALS[`door${n}`] = vSwap("door", "doorOpen", `#${n}`);
	VISUALS[`door_lock${n}`] = vSwap("unlock", "lock", `#${n}`);
}
for (const n of [0, 1, 2, 3]) {
	VISUALS[`retarder_${n}`] = vFixed("retarder", n ? String(n) : "OFF");
	VISUALS[`wipers_${n}`] = vFixed("wiper", n ? String(n) : "OFF");
}

function stateOf(def: FnDef, variant: string): State {
	if (variant === "na") return { variant, t: NA, on: false, i: -1 };
	// Ciemna faza migania.
	if (variant.endsWith("_dim")) return { variant, t: OFF, on: false, i: -1 };
	if (variant === "on" || variant === "ready" || variant === "ok") return { variant, t: ON[def.accent], on: true, i: -1 };
	// Makro w trakcie pracy.
	if (variant === "run") return { variant, t: ON.amber, on: false, i: -1 };
	if (def.id === "stop_assistant" && ADVICE_COLOR[variant]) return { variant, t: ON[ADVICE_COLOR[variant]], on: true, i: -1 };
	if (variant === "wait") return { variant, t: ON.orange, on: true, i: -1 };
	if (variant === "off" || variant === "idle") return { variant, t: OFF, on: false, i: -1 };
	if (/^s\d$/.test(variant)) {
		const i = Number(variant.substring(1));
		return { variant, t: i > 0 ? ON[def.accent] : OFF, on: i > 0, i };
	}
	// Powód, dla którego nie można ruszyć.
	return { variant, t: ON.red, on: true, i: -1 };
}

// ------------------------------------------------------------------ zapis
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${body}</svg>`;
const strokes = (content: string) => `<g stroke-linecap="round" stroke-linejoin="round">${content}</g>`;
const keySvg = (content: string, t: Tile) =>
	svg(`<rect width="144" height="144" fill="#000000"/><rect x="4" y="4" width="136" height="136" rx="20" fill="${t.bg}"/>${strokes(content)}`);
const listSvg = (name: string) => svg(strokes(place(name, [8, 8, 128, 128], { bg: "none", fg: LIGHT }, 12)));

const jobs: { svg: string; out: string; size: number }[] = [];
/** Rysunki do składania klawiszy z krótkim i długim wciśnięciem (dualImage.ts). */
const tiles: Record<string, { bg: string; body: string }> = {};
const dirs = Object.fromEntries(Object.entries(PLUGINS).map(([id, p]) => [id, path.join(ROOT, `${p.uuid}.sdPlugin`)]));

for (const def of CATALOG) {
	const draw = VISUALS[def.id];
	if (!draw) throw new Error(`brak rysunku dla ${def.id}`);
	const owner = GROUPS.find((g) => g.fns.includes(def.id));
	if (!owner) throw new Error(`${def.id} nie należy do żadnej grupy`);
	for (const v of variantsOf(def)) {
		const s = stateOf(def, v);
		const body = draw(s);
		tiles[`${def.id}/${v}`] = { bg: s.t.bg, body };
		jobs.push({ svg: keySvg(body, s.t), out: path.join(dirs[owner.plugin], imagePath(def, v)), size: 72 });
	}
}
for (const g of GROUPS) jobs.push({ svg: listSvg(g.listGlyph), out: path.join(dirs[g.plugin], "imgs/actionlist", g.id), size: 20 });
for (const [id, glyph] of [["main", "bus"], ["auto", "quickstart"]]) {
	jobs.push({ svg: listSvg(glyph), out: path.join(dirs[id], "imgs/plugin/category_icon"), size: 28 });
	jobs.push({ svg: keySvg(full(glyph, ON.green), ON.green), out: path.join(dirs[id], "imgs/plugin/marketplace"), size: 256 });
}

const run = (args: string[]) =>
	new Promise<void>((resolve, reject) =>
		execFile(MAGICK, args, { windowsHide: true }, (err, _out, se) => (err ? reject(new Error(`${err.message}\n${se}`)) : resolve()))
	);

for (const dir of Object.values(dirs)) {
	rmSync(path.join(dir, "imgs"), { recursive: true, force: true });
	mkdirSync(path.join(dir, "imgs"), { recursive: true });
	writeFileSync(path.join(dir, "imgs", "keys.json"), JSON.stringify(tiles), "utf8");
}
mkdirSync(TMP, { recursive: true });
let next = 0;
await Promise.all(
	Array.from({ length: Math.max(2, Math.min(12, os.cpus().length)) }, async () => {
		while (next < jobs.length) {
			const i = next++;
			const { svg: text, out: target, size } = jobs[i];
			const src = path.join(TMP, `${i}.svg`);
			writeFileSync(src, text, "utf8");
			mkdirSync(path.dirname(target), { recursive: true });
			for (const [scale, suffix] of [[1, ""], [2, "@2x"]] as const) {
				await run(["-background", "none", "-density", "384", `RSVG:${src}`, "-resize", `${size * scale}x${size * scale}`, "-strip", `PNG32:${target}${suffix}.png`]);
			}
		}
	})
);
rmSync(TMP, { recursive: true, force: true });
console.log(`gotowe: ${jobs.length} ikon`);
