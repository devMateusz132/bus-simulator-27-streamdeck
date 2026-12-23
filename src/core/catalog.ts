/**
 * Katalog wszystkich przycisków z Bus Simulator 27.
 *
 * Nazwy poleceń (cmd) i pól stanu muszą się zgadzać z modem gry:
 * mod/BS27StreamDeck/Scripts/main.lua (tablica COMMANDS i funkcja readState).
 *
 * WAŻNE: plik importują też skrypty z folderu scripts (Node usuwa same typy),
 * dlatego ma zostać czystymi danymi: bez importów, enumów i przestrzeni nazw.
 */

/** Dwa pluginy z jednego kodu, bo w Stream Decku jeden plugin to jedna zakładka na liście akcji. */
export const PLUGINS = {
	main: { uuid: "com.mateusz.bus-simulator-27", name: "Bus Simulator 27" },
	auto: { uuid: "com.mateusz.bus-simulator-27-auto", name: "Bus Simulator 27 - Auto" }
} as const;
export type PluginId = keyof typeof PLUGINS;

export type Accent = "white" | "red" | "amber" | "green" | "blue" | "cyan" | "orange";
export type Macro = "quick_start" | "bus_stop" | "end_of_route" | "auto_weather";
export type StateValue = boolean | number | string | null | undefined;

/** Migawka stanu zapisywana przez mod. */
export interface Snapshot {
	mod: string;
	seq: number;
	/** Nazwa autobusu, null gdy gracz nie siedzi za kierownicą. */
	bus: string | null;
	state: Record<string, StateValue>;
	available: Record<string, StateValue>;
}

export interface FnDef {
	id: string;
	label: string;
	/** Polecenie moda. */
	cmd: string;
	accent: Accent;
	/** Przycisk trzymany: "down" przy wciśnięciu, "up" przy puszczeniu. */
	hold?: boolean;
	/** Klawisz wykonuje kilka kroków (macros.ts) zamiast jednego polecenia. */
	macro?: Macro;
	/** Sam wskaźnik: wciśnięcie nic nie robi. */
	gauge?: boolean;
	/** Klawisz przełącza napis na wyświetlaczu (tekst jest w ustawieniach klawisza). */
	led?: boolean;
	/** Własne warianty obrazka. Który pokazać, decyduje pick(). */
	variants?: string[];
	pick?: (s: Record<string, StateValue>) => string;
	/** Miganie, gdy klawisz wymaga uwagi: wariant na drugą połowę sekundy albo nic. */
	pulse?: (variant: string, s: Record<string, StateValue>) => string | undefined;
	/** Pole stanu. Bez niego przycisk jest chwilowy (bez podświetlenia). */
	state?: string;
	/** Wartości oznaczające "włączone". Domyślnie: true. */
	on?: StateValue[];
	/** Przełącznik wielopozycyjny: kolejne wartości pola to 0, 1, 2... */
	positions?: string[];
	/** Pole wyposażenia, które musi być prawdziwe. */
	needs?: string;
	/** Autobus musi mieć co najmniej tyle drzwi. */
	minDoors?: number;
	/** Miga razem z lampami autobusu, gdy jest włączone. */
	blink?: boolean;
	/** Tekst na dole klawisza. */
	value?: (s: Record<string, StateValue>) => string;
}

const RETARDER = ["0", "1", "2", "3"];
const WIPERS = ["0", "1", "2", "3"];
const MAIN_LIGHT = ["0", "P", "1"];

const fn = (id: string, label: string, accent: Accent, rest: Partial<FnDef> = {}): FnDef => ({ id, label, cmd: id, accent, ...rest });
const binary = (id: string, label: string, accent: Accent, rest: Partial<FnDef> = {}): FnDef => fn(id, label, accent, { state: id, ...rest });

const doors = [1, 2, 3, 4, 5].map((n) => binary(`door${n}`, `Drzwi ${n}`, "red", { minDoors: n }));
const doorLocks = [1, 2, 3, 4, 5].map((n) => binary(`door_lock${n}`, `Blokada drzwi ${n}`, "amber", { minDoors: n }));

type S = Record<string, StateValue>;
export const anyDoorOpen = (s: S): boolean => [1, 2, 3, 4, 5].some((n) => s[`door${n}`] === true);
export const engineOn = (s: S): boolean => [1, 2, 3].includes(Number(s.ignition));

/** Pierwsza rzecz, która przeszkadza w ruszeniu, albo "ready". */
export function departureProblem(s: S): string {
	if (s.ignition !== 3) return "engine";
	if (anyDoorOpen(s)) return "door";
	if (s.ramp !== 0) return "ramp";
	if (s.raised !== true) return "kneel";
	return s.parking_brake === true ? "brake" : "ready";
}

/** Stany kursu z gry: 0 w trasie, 1 otwórz drzwi, 2 drzwi otwarte, 3 można odjeżdżać. */
export function stopAdvice(s: S): string {
	// Pasażer przy kierowcy blokuje kolejkę, więc bilet ma pierwszeństwo.
	if (s.ticket && s.speed === 0) return "ticket";
	if (s.trip === 1) return "open";
	if (s.trip === 2) {
		if (s.wheelchair === true && s.ramp !== 3) return "ramp";
		return Number(s.waiting) > 0 ? "wait" : "close";
	}
	if (s.trip === 3) return "depart";
	return s.logged_in === true && s.next_stop ? "drive" : "idle";
}

const ZONES = ["M1", "M1+M2", "MRUL", "A", "ARUL", "REG"];
const DISCOUNTS = ["student", "normalny", "senior"];
/** Zamówienie pasażera z moda: "strefa/ulga/sztuki". */
function ticketText(s: S): string {
	if (!s.ticket) return "";
	const [zone, discount, quantity] = String(s.ticket).split("/").map(Number);
	return `${ZONES[zone] ?? "?"} x${quantity}\n${DISCOUNTS[discount] ?? "?"}`;
}

/** Łamie długą nazwę na wiersze mieszczące się na klawiszu. */
export function wrap(text: string, width = 11): string {
	const lines: string[] = [];
	for (const word of text.split(" ").filter(Boolean)) {
		const last = lines.at(-1);
		if (last !== undefined && `${last} ${word}`.length <= width) lines[lines.length - 1] = `${last} ${word}`;
		else lines.push(word);
	}
	return lines.slice(0, 4).join("\n");
}

const speeding = (s: S): string => (s.speeding === true ? "on" : "off");
const blinkOn = (variant: string): string | undefined => (variant === "on" ? "off" : undefined);
const hasSchedule = (s: S): boolean => typeof s.seconds_left === "number";
/** Zapas albo spóźnienie jak w grze: "-10 s", "+1:25". */
function timeText(seconds: number): string {
	const sign = seconds < 0 ? "-" : "+";
	const abs = Math.abs(seconds);
	return abs < 60 ? `${sign}${abs} s` : `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

export const CATALOG: FnDef[] = [
	// drzwi i pasażerowie
	...doors,
	binary("door_all", "Wszystkie drzwi", "red", { needs: "door_all" }),
	...doorLocks,
	binary("kneel", "Przyklęk", "amber", { needs: "kneel" }),
	binary("ramp", "Rampa dla wózków", "blue", { on: [1, 2, 3], needs: "ramp" }),

	// światła zewnętrzne
	fn("main_light_cycle", "Przełącznik świateł", "green", { state: "main_light", positions: MAIN_LIGHT }),
	fn("main_light_off", "Światła wyłączone", "white", { state: "main_light", on: [0] }),
	fn("main_light_parking", "Światła postojowe", "green", { state: "main_light", on: [1] }),
	fn("main_light_on", "Światła mijania", "green", { state: "main_light", on: [2] }),
	binary("high_beam", "Światła drogowe", "blue"),
	binary("indicator_left", "Kierunkowskaz lewy", "green", { blink: true }),
	binary("indicator_right", "Kierunkowskaz prawy", "green", { blink: true }),
	binary("warning_lights", "Światła awaryjne", "red", { blink: true }),
	binary("amber_lights", "Światła autobusu szkolnego", "amber", { needs: "amber_lights" }),

	// światła wewnątrz
	binary("cabin_light", "Światło kabiny", "amber"),
	binary("cashier_light", "Światło przy kasie", "amber"),
	binary("passenger_light", "Światło pasażerów", "amber"),
	binary("dashboard_light", "Podświetlenie deski", "amber"),

	// zasilanie i silnik
	binary("power", "Zasilanie", "green", { on: [1, 2] }),
	binary("ignition", "Silnik start / stop", "green", { on: [1, 2, 3] }),
	fn("charging", "Ładowanie / tankowanie", "green"),

	// biegi
	fn("gear_d", "Bieg D", "green", { state: "gear", on: [1] }),
	fn("gear_n", "Bieg N", "green", { state: "gear", on: [0] }),
	fn("gear_r", "Bieg R", "red", { state: "gear", on: [2] }),
	fn("gear_up", "Bieg wyżej", "white"),
	fn("gear_down", "Bieg niżej", "white"),

	// hamulce i prędkość
	binary("parking_brake", "Hamulec postojowy", "red"),
	binary("speed_limiter", "Ogranicznik prędkości", "green", { needs: "speed_limiter", value: (s) => String(s.speed_limit ?? "") }),
	fn("retarder_cycle", "Retarder", "orange", { state: "retarder", positions: RETARDER, needs: "retarder" }),
	...RETARDER.map((n) => fn(`retarder_${n}`, n === "0" ? "Retarder wyłączony" : `Retarder stopień ${n}`, "orange", { state: "retarder", on: [Number(n)], needs: "retarder" })),

	// wycieraczki
	fn("wipers_cycle", "Wycieraczki", "cyan", { state: "wipers", positions: WIPERS }),
	...WIPERS.map((n) => fn(`wipers_${n}`, n === "0" ? "Wycieraczki wyłączone" : `Wycieraczki bieg ${n}`, "cyan", { state: "wipers", on: [Number(n)] })),

	// klimat, szyba i osłony
	binary("air_condition", "Klimatyzacja", "cyan", { needs: "air_condition" }),
	binary("heating", "Ogrzewanie", "orange", { needs: "heating" }),
	binary("driver_window", "Szyba kierowcy", "green", { needs: "driver_window" }),
	binary("visor_front", "Osłona przednia", "green", { needs: "visor_front" }),
	binary("visor_side", "Osłona boczna", "green", { needs: "visor_side" }),

	// kabina
	binary("horn", "Klakson", "amber", { hold: true }),
	binary("onboard_computer", "Komputer pokładowy", "green"),
	binary("seat_adjust", "Regulacja fotela", "green"),
	fn("seat_up", "Fotel w górę", "white", { hold: true }),
	fn("seat_down", "Fotel w dół", "white", { hold: true }),
	fn("seat_left", "Fotel w lewo", "white", { hold: true }),
	fn("seat_right", "Fotel w prawo", "white", { hold: true }),
	fn("leave_seat", "Wstań z fotela", "white"),
	fn("map", "Mapa", "white"),

	// kamery
	fn("camera_cycle", "Następna kamera", "white"),
	fn("camera_driver", "Kamera kierowcy", "blue", { state: "camera", on: [0] }),
	fn("camera_outside", "Kamera zewnętrzna", "blue", { state: "camera", on: [1] }),
	fn("camera_mirror", "Lusterko pasażerów", "blue", { state: "camera", on: [2] }),
	binary("dashboard_zoom", "Zbliżenie deski", "blue"),

	// wskaźniki
	fn("ready", "Gotowy do jazdy", "green", {
		gauge: true, variants: ["ready", "engine", "door", "ramp", "kneel", "brake"], pick: departureProblem
	}),
	fn("speed", "Prędkość", "red", { gauge: true, variants: ["off", "on"], pick: speeding, value: (s) => String(s.speed ?? "") }),
	fn("road_limit", "Ograniczenie na drodze", "red", {
		gauge: true, variants: ["off", "on"], pick: speeding, value: (s) => (Number(s.road_limit) > 0 ? String(s.road_limit) : "-")
	}),
	fn("fuel", "Paliwo / bateria", "red", {
		gauge: true, variants: ["off", "on"], pick: (s) => (Number(s.fuel) < 15 ? "on" : "off"), value: (s) => `${s.fuel ?? "?"}%`
	}),
	fn("temperature", "Temperatura w środku", "green", {
		gauge: true, variants: ["off"], pick: () => "off", value: (s) => `${s.temperature ?? "?"}°`
	}),
	fn("stop_request", "STOP pasażera", "red", { gauge: true, state: "stop_request", pulse: blinkOn }),
	fn("passengers", "Liczba pasażerów", "amber", {
		gauge: true, variants: ["off", "on"], pick: (s) => (Number(s.waiting) > 0 ? "on" : "off"), value: (s) => String(s.passengers ?? "?")
	}),

	// kurs
	fn("next_stop", "Następny przystanek", "green", {
		gauge: true, variants: ["off", "on"], pick: (s) => (s.at_stop === true ? "on" : "off"),
		value: (s) => (s.next_stop ? `${wrap(String(s.next_stop))}\n${s.next_time ?? ""}` : "-")
	}),
	fn("punctuality", "Punktualność", "green", {
		gauge: true, variants: ["off", "ok", "late"], pick: (s) => (!hasSchedule(s) ? "off" : Number(s.seconds_left) < 0 ? "late" : "ok"),
		value: (s) => (hasSchedule(s) ? timeText(Number(s.seconds_left)) : "-")
	}),
	fn("sell_ticket", "Sprzedaj bilet", "amber", { variants: ["off", "on"], pick: (s) => (s.ticket ? "on" : "off"), pulse: blinkOn, value: ticketText }),
	fn("led_text", "Własny napis", "amber", { led: true, state: "led_custom", value: (s) => wrap(String(s.led ?? "")) }),

	// kilka rzeczy naraz
	fn("quick_start", "Szybki start", "green", { macro: "quick_start", variants: ["off", "on", "run"], pick: (s) => (engineOn(s) ? "on" : "off") }),
	fn("bus_stop", "Przystanek", "red", { macro: "bus_stop", variants: ["off", "on", "run", "wait"], pick: (s) => (anyDoorOpen(s) || s.kneel === true ? "on" : "off") }),
	fn("stop_assistant", "Asystent przystanku", "green", {
		macro: "bus_stop", variants: ["idle", "drive", "ticket", "ticket_dim", "open", "wait", "ramp", "close", "depart", "depart_dim", "run"], pick: stopAdvice,
		pulse: (variant, s) => (s.speed === 0 && (variant === "ticket" || variant === "depart") ? `${variant}_dim` : undefined)
	}),
	fn("end_of_route", "Koniec kursu", "white", { macro: "end_of_route", variants: ["off", "on", "run"], pick: (s) => (s.power === 0 && s.parking_brake === true ? "on" : "off") }),
	fn("auto_weather", "Światła i wycieraczki", "green", {
		macro: "auto_weather", variants: ["off", "on", "run"], pick: (s) => (s.main_light === s.want_lights && s.wipers === s.want_wipers ? "on" : "off")
	})
];

/** Dodatkowe pola na stronie ustawień. */
export type Field = "auto_on" | "auto_off" | "doors" | "wait" | "led" | "pulse";

/** Jedna akcja na liście Stream Decka: grupa przycisków, konkretny wybiera się w ustawieniach. */
export interface FnGroup {
	/** Część UUID akcji. Zmiana zepsułaby klawisze, które użytkownik już ma. */
	id: string;
	plugin: PluginId;
	label: string;
	listGlyph: string;
	tooltip: string;
	fns: string[];
	/** Rozmiar tekstu na klawiszu (wskaźniki mają większy). */
	fontSize?: number;
	fields?: Field[];
}

const main = (id: string, label: string, listGlyph: string, tooltip: string, fns: string[], rest: Partial<FnGroup> = {}): FnGroup => ({ id, plugin: "main", label, listGlyph, tooltip, fns, ...rest });
const auto = (id: string, label: string, listGlyph: string, tooltip: string, fnId: string, fields?: Field[]): FnGroup => ({ id, plugin: "auto", label, listGlyph, tooltip, fns: [fnId], fields });

export const GROUPS: FnGroup[] = [
	main("doors", "Drzwi", "door", "Drzwi 1-5 i wszystkie naraz.", ["door1", "door2", "door3", "door4", "door5", "door_all"]),
	main("door-locks", "Blokady drzwi", "lock", "Blokuje zamknięte drzwi przed pasażerami.", ["door_lock1", "door_lock2", "door_lock3", "door_lock4", "door_lock5"]),
	main("passengers", "Przyklęk i rampa", "wheelchair", "Przyklęk i rampa dla wózków.", ["kneel", "ramp"]),
	main("headlights", "Światła zewnętrzne", "lowbeam", "Przełącznik świateł, postojowe, mijania i drogowe.",
		["main_light_cycle", "main_light_off", "main_light_parking", "main_light_on", "high_beam", "amber_lights"]),
	main("indicators", "Kierunkowskazy i awaryjne", "warning", "Migają równo z lampami autobusu.", ["indicator_left", "indicator_right", "warning_lights"]),
	main("interior-lights", "Światła wewnętrzne", "bulb", "Kabina, kasa, pasażerowie i deska.", ["cabin_light", "cashier_light", "passenger_light", "dashboard_light"]),
	main("engine", "Zasilanie i silnik", "key", "Prąd, silnik i ładowanie.", ["ignition", "power", "charging"]),
	main("gears", "Biegi", "gearshift", "D / N / R oraz bieg wyżej i niżej.", ["gear_d", "gear_n", "gear_r", "gear_up", "gear_down"]),
	main("brakes", "Hamulce i ogranicznik", "brake:P", "Hamulec postojowy, ogranicznik prędkości i retarder.",
		["parking_brake", "speed_limiter", "retarder_cycle", "retarder_0", "retarder_1", "retarder_2", "retarder_3"]),
	main("wipers", "Wycieraczki", "wiper", "Przełącznik albo wybrany bieg wycieraczek.", ["wipers_cycle", "wipers_0", "wipers_1", "wipers_2", "wipers_3"]),
	main("climate", "Klimat, szyba i osłony", "snow", "Klimatyzacja, ogrzewanie, szyba kierowcy i osłony przeciwsłoneczne.", ["air_condition", "heating", "driver_window", "visor_front", "visor_side"]),
	main("cabin", "Kabina", "horn", "Klakson, komputer pokładowy, fotel i mapa.",
		["horn", "onboard_computer", "seat_adjust", "seat_up", "seat_down", "seat_left", "seat_right", "leave_seat", "map"]),
	main("cameras", "Kamery", "camera", "Kamera kierowcy, zewnętrzna, lusterko i zbliżenie deski.", ["camera_cycle", "camera_driver", "camera_outside", "camera_mirror", "dashboard_zoom"]),
	main("info", "Wskaźniki i ostrzeżenia", "gaugeBig", "Gotowość do jazdy, prędkość, ograniczenie, paliwo, temperatura, STOP i liczba pasażerów.",
		["ready", "speed", "road_limit", "fuel", "temperature", "stop_request", "passengers"], { fontSize: 18, fields: ["pulse"] }),
	main("next-stop", "Następny przystanek", "busStop", "Nazwa i godzina następnego przystanku na linii.", ["next_stop"], { fontSize: 10 }),
	main("punctuality", "Punktualność", "clock", "Zapas albo spóźnienie na następnym przystanku, takie samo jak w grze. Czerwony oznacza spóźnienie.", ["punctuality"], { fontSize: 13 }),
	main("ticket", "Sprzedaj bilet", "ticket", "Miga, gdy pasażer chce bilet. Jedno wciśnięcie sprzedaje dokładnie ten, o który prosi.", ["sell_ticket"], { fontSize: 11, fields: ["pulse"] }),
	main("led", "Własny napis", "display", "Twój tekst na wyświetlaczu autobusu. Drugie wciśnięcie przywraca nazwę linii.", ["led_text"], { fields: ["led"] }),
	auto("quick-start", "Szybki start", "quickstart", "Prąd i silnik jednym wciśnięciem. Drugie wszystko gasi.", "quick_start"),
	auto("bus-stop", "Przystanek", "busStop", "Hamulec, przyklęk i drzwi. Drugie wciśnięcie czeka na pasażerów, zamyka drzwi i zwalnia hamulec.", "bus_stop", ["auto_off", "doors", "wait"]),
	auto("stop-assistant", "Asystent przystanku", "assistant", "Pokazuje, co teraz zrobić na przystanku. Jedno wciśnięcie obsługuje cały przystanek, razem z biletami.", "stop_assistant", ["auto_on", "doors", "wait", "pulse"]),
	auto("end-of-route", "Koniec kursu", "flag", "N, hamulec, światła, wycieraczki, silnik i zasilanie.", "end_of_route"),
	auto("auto-weather", "Światła i wycieraczki", "wiper", "Ustawia światła i wycieraczki do pory dnia i deszczu.", "auto_weather")
];

export const findFn = (id: string | undefined): FnDef | undefined => CATALOG.find((f) => f.id === id);

export const fnsOfGroup = (groupId: string): FnDef[] =>
	(GROUPS.find((g) => g.id === groupId)?.fns ?? []).map((id) => {
		const def = findFn(id);
		if (!def) throw new Error(`nieznana funkcja ${id} w grupie ${groupId}`);
		return def;
	});

/** Czy funkcję można dać pod długie wciśnięcie. */
export const allowsLongPress = (def: FnDef): boolean => !def.hold && !def.gauge && !def.led;

/** Warianty obrazka klawisza: nazwy plików bez rozszerzenia. */
export function variantsOf(def: FnDef): string[] {
	if (def.variants) return [...def.variants, "na"];
	if (def.positions) return [...def.positions.map((_, i) => `s${i}`), "na"];
	return def.state ? ["off", "on", "na"] : ["idle", "na"];
}

export const imagePath = (def: FnDef, variant: string): string => `imgs/keys/${def.id}/${variant}`;

/** Czy bieżący autobus ma ten przycisk. */
export function isAvailable(def: FnDef, snap: Snapshot): boolean {
	if (snap.bus === null) return false;
	if (def.minDoors !== undefined && Number(snap.available.doors ?? 0) < def.minDoors) return false;
	return !def.needs || snap.available[def.needs] === true;
}

/** Obrazek i podpis klawisza dla danej migawki (null: gra nie działa). */
export function resolve(def: FnDef, snap: Snapshot | null): { variant: string; value: string } {
	if (!snap || !isAvailable(def, snap)) return { variant: "na", value: "" };
	const value = def.value?.(snap.state) ?? "";
	if (def.pick) return { variant: def.pick(snap.state), value };
	if (!def.state) return { variant: "idle", value };
	const raw = snap.state[def.state];
	if (def.positions) return { variant: typeof raw === "number" && raw < def.positions.length ? `s${raw}` : "na", value };
	const on = (def.on ?? [true]).includes(raw);
	// Kierunkowskazy: w ciemnej fazie migania klawisz gaśnie razem z lampą.
	return { variant: on && (!def.blink || snap.state.blink === true) ? "on" : "off", value };
}
