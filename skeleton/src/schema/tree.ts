import { SchemaError, type FieldPath } from "./types.js";

export type SchemaNode = Record<string, unknown>;

export function isNode(value: unknown): value is SchemaNode {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function escapeSegment(name: string): string {
  return name.replace(/~/g, "~0").replace(/\//g, "~1");
}

export function unescapeSegment(segment: string): string {
  return segment.replace(/~1/g, "/").replace(/~0/g, "~");
}

function lookupRef(root: SchemaNode, ref: string): SchemaNode | undefined {
  if (ref === "#") return root;
  if (!ref.startsWith("#/")) return undefined;
  let current: unknown = root;
  for (const raw of ref.slice(2).split("/")) {
    let segment = raw;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      // keep the raw segment
    }
    if (!isNode(current)) return undefined;
    current = current[unescapeSegment(segment)];
  }
  return isNode(current) ? current : undefined;
}

/**
 * Follow local `$ref`s (siblings of the `$ref` win over the target, as in draft 2020-12).
 * `seen` holds the refs already followed on the way down, so a recursive schema is reported.
 */
export function deref(
  root: SchemaNode,
  node: SchemaNode,
  path: FieldPath,
  seen: readonly string[],
): { node: SchemaNode; refs: string[] } {
  let current = node;
  const refs = [...seen];
  while (typeof current["$ref"] === "string") {
    const ref = current["$ref"];
    if (refs.includes(ref)) {
      throw new SchemaError(path, "recursive $ref is not supported, an interview needs a finite set of fields");
    }
    refs.push(ref);
    const target = lookupRef(root, ref);
    if (!target) throw new SchemaError(path, `cannot resolve $ref ${JSON.stringify(ref)} (only local "#/..." refs work)`);
    const { $ref: _dropped, ...siblings } = current;
    current = { ...target, ...siblings };
  }
  return { node: current, refs };
}

export function isObjectSchema(node: SchemaNode): boolean {
  return isNode(node["properties"]);
}

/** The resolved item schema when the node is an array of objects. */
export function itemsOf(root: SchemaNode, node: SchemaNode, path: FieldPath): SchemaNode | undefined {
  const items = node["items"];
  if (!isNode(items)) return undefined;
  const resolved = deref(root, items, path, []).node;
  return isObjectSchema(resolved) ? resolved : undefined;
}

export type NodeKind = "object" | "array-of-objects" | "leaf";

export function kindOf(root: SchemaNode, node: SchemaNode, path: FieldPath): NodeKind {
  if (isObjectSchema(node)) return "object";
  if (itemsOf(root, node, path)) return "array-of-objects";
  return "leaf";
}

export interface PathStep {
  kind: "prop" | "index";
  /** The segment as written in the path (still escaped). */
  raw: string;
}

export interface ResolvedPath {
  node: SchemaNode;
  steps: PathStep[];
}

/** Walk a concrete path ("/tours/3/price") through the schema. */
export function resolvePath(root: SchemaNode, path: FieldPath): ResolvedPath | undefined {
  let current = deref(root, root, "", []).node;
  if (path === "") return { node: current, steps: [] };
  if (!path.startsWith("/")) return undefined;

  const steps: PathStep[] = [];
  for (const raw of path.slice(1).split("/")) {
    const itemSchema = itemsOf(root, current, path);
    if (itemSchema) {
      if (!/^(0|[1-9]\d*)$/.test(raw)) return undefined;
      current = itemSchema;
      steps.push({ kind: "index", raw });
      continue;
    }
    const properties = current["properties"];
    const name = unescapeSegment(raw);
    if (!isNode(properties) || !Object.hasOwn(properties, name)) return undefined;
    const child = properties[name];
    if (!isNode(child)) return undefined;
    current = deref(root, child, path, []).node;
    steps.push({ kind: "prop", raw });
  }
  return { node: current, steps };
}
