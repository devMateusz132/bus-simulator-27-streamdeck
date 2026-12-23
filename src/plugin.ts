import streamDeck from "@elgato/streamdeck";
import path from "node:path";
import { BusButton } from "./actions/BusButton";
import { GROUPS, PLUGINS } from "./core/catalog";

// Ten sam kod działa w obu pluginach. Stream Deck uruchamia go z folderu <uuid>.sdPlugin.
const self = path.basename(process.cwd()).startsWith(PLUGINS.auto.uuid) ? "auto" : "main";

streamDeck.logger.setLevel("info");
for (const group of GROUPS) if (group.plugin === self) streamDeck.actions.registerAction(new BusButton(group));
void streamDeck.connect();
