import { loadSchema, type LoadedSchema } from "@totophetbot/skeleton";
import schemaJson from "../../schema.json";
import { parseRepoUrl } from "../sources/index.js";
import { isRecord } from "./guards.js";

/**
 * The Devpost schema, loaded once. The browser and the server routes load the same file, so a
 * session built in one is valid in the other (the schema id is checked on resume).
 */
export const devpostSchema: LoadedSchema = loadSchema(schemaJson as unknown);

/** The canonical `https://github.com/<owner>/<repo>` form of a link, or `undefined` if it is not one. */
export function canonicalRepoUrl(input: string | undefined): string | undefined {
  if (input === undefined) return undefined;
  const parsed = parseRepoUrl(input);
  return parsed.ok ? parsed.value.url : undefined;
}

/**
 * Copy of the schema where the repo URL must be exactly `url` (design section 1, R2.3). The
 * `repoUrl` subschema keeps its title and hint, and the hint now names the link. The `$id` is
 * dropped, so the copy gets a content-based id and a session made with it cannot be resumed
 * under the plain schema, or under a copy for another repo.
 */
export function pinSchema(url: string): LoadedSchema {
  const copy = structuredClone(schemaJson) as unknown as Record<string, unknown>;
  const properties = copy["properties"];
  const original = isRecord(properties) ? properties["repoUrl"] : undefined;
  if (!isRecord(properties) || !isRecord(original)) throw new Error("schema.json has no repoUrl field");

  const hint = isRecord(original["x-interview"]) ? original["x-interview"] : {};
  const question =
    typeof hint["question"] === "string" ? hint["question"] : "What is the link to your public GitHub repository?";
  properties["repoUrl"] = {
    title: original["title"],
    type: "string",
    format: "uri",
    const: url,
    "x-interview": { ...hint, question: `${question} Use this link: ${url}`, examples: [url] },
  };
  delete copy["$id"];
  return loadSchema(copy);
}

const pinned = new Map<string, LoadedSchema>();

/**
 * The schema for a session. With a repo that was read, the repo URL answer must match that repo.
 * Without one (or with a link that is not a GitHub repo), the plain schema is used.
 */
export function schemaForRepo(repoUrl: string | undefined): LoadedSchema {
  const url = canonicalRepoUrl(repoUrl);
  if (url === undefined) return devpostSchema;
  const known = pinned.get(url);
  if (known !== undefined) return known;
  const built = pinSchema(url);
  pinned.set(url, built);
  return built;
}
