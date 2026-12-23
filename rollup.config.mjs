import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import terser from "@rollup/plugin-terser";
import typescript from "@rollup/plugin-typescript";

/** Ten sam kod trafia do obu pluginów (patrz src/plugin.ts). */
const PLUGINS = ["com.mateusz.bus-simulator-27", "com.mateusz.bus-simulator-27-auto"];

/** @type {import('rollup').RollupOptions} */
export default {
	input: "src/plugin.ts",
	output: PLUGINS.map((uuid) => ({ file: `${uuid}.sdPlugin/bin/plugin.js`, format: "es" })),
	plugins: [
		typescript(),
		nodeResolve({ browser: false, exportConditions: ["node"], preferBuiltins: true }),
		commonjs(),
		terser(),
		{
			name: "emit-module-package-file",
			generateBundle() {
				this.emitFile({ fileName: "package.json", source: `{ "type": "module" }`, type: "asset" });
			}
		}
	]
};
