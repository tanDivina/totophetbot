// Entry point bundled with esbuild and imported by skeleton/bin/totophetbot.mjs. Tests import ./main.js instead.
import { main } from "./main.js";

process.exitCode = await main(process.argv.slice(2));
