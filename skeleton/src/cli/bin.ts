// Entry point run by skeleton/bin/totophetbot.mjs through vite-node. Tests import ./main.js instead.
import { main } from "./main.js";

process.exitCode = await main(process.argv.slice(2));
