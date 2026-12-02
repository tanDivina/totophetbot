import { loadSchema, type LoadedSchema } from "@totophetbot/skeleton";
import schemaJson from "../../schema.json";

/**
 * The finca report schema, loaded once. The browser and the server route load the same file, so a
 * session built in one is valid in the other (the schema `$id` is checked on resume).
 */
export const fincaSchema: LoadedSchema = loadSchema(schemaJson as unknown);
