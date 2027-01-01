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
import type { FnDef } from "../src/core/catalog.ts";
import { LIGHT, NA, OFF, ON, SELECTED_OFF, T, at, full, kneel, place, ramp, side, upper } from "../src/core/draw.ts";
import type { Tile } from "../src/core/draw.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TMP = path.join(os.tmpdir(), `bs27-icons-${process.pid}`);
/** Ścieżka do ImageMagick, gdy nie ma go w PATH. */
const MAGICK = process.env.MAGICK ?? "magick";

// ------------------------------------------------------------------ rysunki przycisków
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

const MAIN_LIGHT = ["bulb", "parking", "lowbeam"];
const VISUALS: Record<string, Draw> = {
	door_all: (s) => upper(s.on ? "doorOpen" : "door", s.t, "WSZ."),
	kneel: (s) => kneel(s.on ? 1 : 0, s.on, s.t),
	ramp: (s) => ramp(s.on ? 1 : 0, s.t),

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

	power: (s) => (s.variant === "half" ? upper("power", s.t, "1/2") : full("power", s.t)),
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
		if (s.variant === "kneel") return kneel(1, true, s.t);
		if (s.variant === "ramp") return ramp(1, s.t);
		const symbols: Record<string, string> = { engine: "engine", door: "doorOpen", brake: "brake:P" };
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
	bus_stop: (s) => {
		const notes: Record<string, [string, string, number]> = { wait: ["people", "CZEKAJ", 24], ticket: ["ticket", "BILET", 29] };
		const note = notes[s.variant];
		return note ? place(note[0], [27, 16, 90, 66], s.t, 7) + T(72, 112, note[2], note[1], s.t.fg) : full("busStop", s.t);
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
	if (variant === "on" && ["main_light_off", "wipers_0", "retarder_0"].includes(def.id)) return { variant, t: SELECTED_OFF, on: true, i: -1 };
	if (variant === "on" || variant === "ready" || variant === "ok") return { variant, t: ON[def.accent], on: true, i: -1 };
	// Makro w trakcie pracy albo stacyjka w połowie drogi.
	if (variant === "run" || variant === "ticket" || variant === "half") return { variant, t: ON.amber, on: false, i: -1 };
	// Makro czeka na pasażerów.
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
