/**
 * Writes the four exports of the approved Sendero Verde session to samples/out/.
 * Offline. From the repo root:
 *   node node_modules/.bin/vite-node apps/tour-onboarding/samples/make-exports.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchema, resume } from "@totophetbot/skeleton";
import { exportJson, exportJsonLd, exportMarkdown, exportWhatsApp } from "../src/export/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const schema = loadSchema(JSON.parse(readFileSync(join(here, "../schema.json"), "utf8")) as unknown);
const session = resume(readFileSync(join(here, "sendero-verde.session.json"), "utf8"), schema);

const out = join(here, "out");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "listing.json"), exportJson(session, schema));
writeFileSync(join(out, "listing.md"), exportMarkdown(session, schema));
writeFileSync(join(out, "whatsapp.json"), JSON.stringify(exportWhatsApp(session, schema), null, 2) + "\n");
writeFileSync(join(out, "json-ld.json"), JSON.stringify(exportJsonLd(session, schema), null, 2) + "\n");
