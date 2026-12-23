/**
 * Tworzy gotowy profil Stream Decka na 15 klawiszy (5 x 3, trzy strony) w dist/profile.
 * Dane urządzenia bierze z istniejącego profilu użytkownika.
 * Uruchomienie: npm run profile
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS, PLUGINS, allowsLongPress, findFn } from "../src/core/catalog.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STORE = path.join(process.env.APPDATA ?? "", "Elgato", "StreamDeck", "ProfilesV3");
const NAME = "Bus Simulator 27 - Ready";
const { version } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string };

/** "przycisk" albo "krótkie/długie". */
const PAGES: string[][][] = [
	[
		["quick_start/end_of_route", "stop_assistant", "next_stop", "speed", "stop_request"],
		["door1/door_lock1", "door2/door_lock2", "door_all", "kneel/ramp", "parking_brake"],
		["main_light_cycle/high_beam", "indicator_left", "warning_lights", "indicator_right", ">"]
	],
	[
		["sell_ticket", "passengers", "ready", "road_limit", "fuel"],
		["wipers_cycle/wipers_0", "punctuality", "air_condition/heating", "passenger_light/cabin_light", "temperature"],
		["horn", "onboard_computer", "led_text", "<", ">"]
	],
	[
		["gear_d", "gear_n", "gear_r", "bus_stop", "door3/door_lock3"],
		["ignition", "power", "speed_limiter", "driver_window", "visor_front/visor_side"],
		["camera_cycle/camera_driver", "dashboard_zoom", "map", "charging", "<"]
	]
];

function action(spec: string): object {
	const base = { ActionID: randomUUID(), LinkedTitle: true, Resources: null, State: 0 };
	if (spec === ">" || spec === "<") {
		const next = spec === ">";
		return {
			...base, Name: next ? "Next Page" : "Previous Page", Plugin: { Name: "Pages", UUID: "com.elgato.streamdeck.page", Version: "1.0" },
			Settings: {}, States: [{}], UUID: `com.elgato.streamdeck.page.${next ? "next" : "previous"}`
		};
	}
	const [short, long] = spec.split("/");
	const group = GROUPS.find((g) => g.fns.includes(short));
	if (!group) throw new Error(`nieznany przycisk ${short}`);
	if (long && ![short, long].every((id) => { const def = findFn(id); return def && allowsLongPress(def); })) throw new Error(`długie wciśnięcie niemożliwe: ${spec}`);
	const plugin = PLUGINS[group.plugin];
	return {
		...base, Name: group.label, Plugin: { Name: plugin.name, UUID: plugin.uuid, Version: `${version}.0` },
		Settings: long ? { Function: short, LongFunction: long } : { Function: short },
		States: [{ FontFamily: "", FontSize: group.fontSize ?? 9, FontStyle: "", FontUnderline: false, OutlineThickness: 2, ShowTitle: true, TitleAlignment: "bottom", TitleColor: "#ffffff" }],
		UUID: `${plugin.uuid}.${group.id}`
	};
}

const profiles = readdirSync(STORE)
	.filter((d) => existsSync(path.join(STORE, d, "manifest.json")))
	.map((folder) => ({ folder, ...JSON.parse(readFileSync(path.join(STORE, folder, "manifest.json"), "utf8")) }));
const device = profiles[0]?.Device;
if (!device) throw new Error("brak profilu, z którego można odczytać urządzenie");
// Ten sam folder co poprzednia wersja profilu: instalator podmieni ją, a Stream Deck zapamięta wybór.
const previous = profiles.find((p) => p.Name === NAME)?.folder as string | undefined;

const out = path.join(ROOT, "dist", "profile");
rmSync(out, { recursive: true, force: true });
const dir = path.join(out, previous ?? `${randomUUID().toUpperCase()}.sdProfile`);
const save = (id: string, data: object) => {
	const target = path.join(dir, "Profiles", id.toUpperCase());
	mkdirSync(target, { recursive: true });
	writeFileSync(path.join(target, "manifest.json"), JSON.stringify(data), "utf8");
};
const pages = PAGES.map((rows) => {
	const id = randomUUID();
	const actions = Object.fromEntries(rows.flatMap((row, y) => row.map((spec, x) => [`${x},${y}`, action(spec)])));
	save(id, { Controllers: [{ Actions: actions, Type: "Keypad" }], Icon: "", Name: "" });
	return id;
});
const empty = randomUUID();
save(empty, { Controllers: [{ Actions: null, Type: "Keypad" }], Icon: "", Name: "" });
writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ AppIdentifier: "*", Device: device, Name: NAME, Pages: { Current: pages[0], Default: empty, Pages: pages }, Version: "3.0" }), "utf8");
console.log(`profil "${NAME}": ${pages.length} strony, ${dir}`);
