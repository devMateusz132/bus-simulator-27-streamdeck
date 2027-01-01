/**
 * Tworzy manifest.json i strony ustawień (ui/<grupa>.html) obu pluginów z katalogu przycisków.
 * Uruchomienie: npm run ui
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOG, GROUPS, PLUGINS, allowsLongPress, fnsOfGroup, imagePath, variantsOf } from "../src/core/catalog.ts";
import type { Field, FnGroup, PluginId } from "../src/core/catalog.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")) as { version: string };
const dirOf = (id: PluginId) => path.join(ROOT, `${PLUGINS[id].uuid}.sdPlugin`);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const save = (file: string, text: string) => writeFileSync(file, text.replace(/\r?\n/g, "\r\n"), "utf8");

const longOptions = GROUPS.map((g) => {
	const fns = fnsOfGroup(g.id).filter(allowsLongPress);
	if (fns.length === 0) return "";
	return `            <optgroup label="${esc(g.label)}">\n${fns.map((f) => `                <option value="${f.id}">${esc(f.label)}</option>`).join("\n")}\n            </optgroup>\n`;
}).join("");

const FIELDS: Record<Field, string> = {
	auto: `    <sdpi-item label="Automat">
        <sdpi-checkbox setting="Auto" default="false" label="Cały przystanek po jednym wciśnięciu, razem z biletami"></sdpi-checkbox>
    </sdpi-item>
`,
	pulse: `    <sdpi-item label="Miganie">
        <sdpi-checkbox setting="Pulse" default="true" label="Migaj, gdy klawisz wymaga uwagi"></sdpi-checkbox>
    </sdpi-item>
`,
	doors: `    <sdpi-item label="Otwieraj drzwi">
        <sdpi-select setting="Doors" default="all">
            <option value="all">wszystkie</option>
            <option value="1">tylko 1</option>
            <option value="2">tylko 2</option>
            <option value="3">tylko 3</option>
            <option value="12">1 i 2</option>
            <option value="13">1 i 3</option>
            <option value="23">2 i 3</option>
            <option value="234">wszystkie poza 1</option>
        </sdpi-select>
    </sdpi-item>
`,
	wait: `    <sdpi-item label="Odjazd">
        <sdpi-checkbox setting="Wait" default="true" label="Czekaj, aż pasażerowie wsiądą i wysiądą"></sdpi-checkbox>
    </sdpi-item>
`,
	led: `    <sdpi-item label="Napis">
        <sdpi-textfield setting="LedText" placeholder="np. Wesołych Świąt" maxlength="40"></sdpi-textfield>
    </sdpi-item>
`
};

/** Pole widać tylko wtedy, gdy wybrany przycisk (także pod długim wciśnięciem) ma animację. */
function animation(group: FnGroup): string {
	const fns = fnsOfGroup(group.id);
	if (!fns.some((f) => f.animated || allowsLongPress(f))) return "";
	const ids = CATALOG.filter((f) => f.animated).map((f) => f.id);
	return `    <div id="animation" hidden>
        <sdpi-item label="Animacja">
            <sdpi-checkbox setting="Animate" default="true" label="Ruszaj ikoną zgodnie z grą"></sdpi-checkbox>
        </sdpi-item>
    </div>
    <script>
        const animated = ${JSON.stringify(ids)};
        const client = SDPIComponents.streamDeckClient;
        const refresh = (settings) => {
            const chosen = [settings.Function ?? "${fns[0].id}", settings.LongFunction];
            document.getElementById("animation").hidden = !chosen.some((id) => animated.includes(id));
        };
        client.didReceiveSettings.subscribe((ev) => refresh(ev.payload.settings));
        const save = client.setSettings.bind(client);
        client.setSettings = (settings) => (refresh(settings), save(settings));
    </script>
`;
}

function page(group: FnGroup): string {
	const fns = fnsOfGroup(group.id);
	const choice = fns.length < 2 ? "" : `    <sdpi-item label="Przycisk">
        <sdpi-radio setting="Function" columns="2" default="${fns[0].id}">
${fns.map((f) => `            <option value="${f.id}">${esc(f.label)}</option>`).join("\n")}
        </sdpi-radio>
    </sdpi-item>
`;
	const long = !fns.some(allowsLongPress) ? "" : `    <sdpi-item label="Długie wciśnięcie">
        <sdpi-select setting="LongFunction" default="none">
            <option value="none">(nic)</option>
${longOptions}        </sdpi-select>
    </sdpi-item>
`;
	const fields = (group.fields ?? []).map((f) => FIELDS[f]).join("");
	return `<!DOCTYPE html>
<html lang="pl">

<head>
    <title>${esc(group.label)}</title>
    <meta charset="utf-8" />
    <script src="sdpi-components.js"></script>
</head>

<body>
    <!-- Plik tworzy scripts/generate-ui.ts, nie edytuj go ręcznie. -->
${choice}${fields}${long}${animation(group)}    <sdpi-item label="Nazwa">
        <sdpi-checkbox setting="ShowLabel" label="Pokaż nazwę na klawiszu"></sdpi-checkbox>
    </sdpi-item>
    <sdpi-item label="Własna nazwa">
        <sdpi-textfield setting="Label" placeholder="(nazwa przycisku)"></sdpi-textfield>
    </sdpi-item>
</body>

</html>
`;
}

const DESCRIPTION: Record<PluginId, string> = {
	main: "Wszystkie przyciski kokpitu Bus Simulator 27 z odczytem stanu na żywo. Wymaga moda BS27StreamDeck w grze.",
	auto: "Jeden klawisz, kilka czynności: szybki start, przystanek i koniec kursu w Bus Simulator 27. Wymaga moda BS27StreamDeck w grze."
};

for (const id of Object.keys(PLUGINS) as PluginId[]) {
	const { uuid, name } = PLUGINS[id];
	const dir = dirOf(id);
	const ui = path.join(dir, "ui");
	mkdirSync(ui, { recursive: true });
	for (const f of readdirSync(ui)) if (f.endsWith(".html")) rmSync(path.join(ui, f));
	if (id !== "main") copyFileSync(path.join(dirOf("main"), "ui", "sdpi-components.js"), path.join(ui, "sdpi-components.js"));
	const groups = GROUPS.filter((g) => g.plugin === id);
	for (const g of groups) save(path.join(ui, `${g.id}.html`), page(g));
	const manifest = {
		$schema: "https://schemas.elgato.com/streamdeck/plugins/manifest.json",
		Name: name,
		Version: `${version}.0`,
		Author: "Mateusz",
		Category: name,
		CategoryIcon: "imgs/plugin/category_icon",
		CodePath: "bin/plugin.js",
		Description: DESCRIPTION[id],
		Icon: "imgs/plugin/marketplace",
		SDKVersion: 3,
		Software: { MinimumVersion: "7.6" },
		OS: [{ Platform: "windows", MinimumVersion: "10" }],
		Nodejs: { Version: "24" },
		UUID: uuid,
		Actions: groups.map((g) => {
			const first = fnsOfGroup(g.id)[0];
			return {
				Name: g.label,
				UUID: `${uuid}.${g.id}`,
				Icon: `imgs/actionlist/${g.id}`,
				Tooltip: g.tooltip,
				PropertyInspectorPath: `ui/${g.id}.html`,
				Controllers: ["Keypad"],
				States: [{ Image: imagePath(first, variantsOf(first)[0]), TitleAlignment: "bottom", FontSize: g.fontSize ?? 9 }]
			};
		})
	};
	save(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, "\t") + "\n");
	console.log(`${name}: ${groups.length} akcji, wersja ${version}`);
}
