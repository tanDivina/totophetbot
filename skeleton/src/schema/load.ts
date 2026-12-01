import type { ErrorObject } from "ajv";
import AjvModule from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { canonicalJson, sha256Hex } from "../canonical-json.js";
import { readHint } from "./hint.js";
import { mapIssues } from "./issues.js";
import {
  deref,
  escapeSegment,
  isNode,
  isObjectSchema,
  itemsOf,
  kindOf,
  resolvePath,
  unescapeSegment,
  type SchemaNode,
} from "./tree.js";
import {
  SchemaError,
  type FieldInfo,
  type FieldPath,
  type InterviewHint,
  type LoadedSchema,
  type SessionArrays,
  type ValidationIssue,
  type ValidationResult,
} from "./types.js";

// ajv and ajv-formats are CommonJS with a `default` export. Under NodeNext the default import
// type does not describe a constructor, so this file uses these small structural types instead.
interface ValidateFunction {
  (data: unknown): boolean;
  errors?: ErrorObject[] | null;
}
interface AjvLike {
  compile(schema: object): ValidateFunction;
  validateSchema(schema: object): boolean | PromiseLike<unknown>;
  addKeyword(definition: { keyword: string }): unknown;
  errors?: ErrorObject[] | null;
}
type AjvConstructor = new (options: Record<string, unknown>) => AjvLike;
type AddFormats = (ajv: AjvLike) => unknown;

const Ajv2020 = ((AjvModule as unknown as { default?: AjvConstructor }).default ??
  (AjvModule as unknown as AjvConstructor)) as AjvConstructor;
const addFormats = ((addFormatsModule as unknown as { default?: AddFormats }).default ??
  (addFormatsModule as unknown as AddFormats)) as AddFormats;

function createAjv(): AjvLike {
  const ajv = new Ajv2020({
    allErrors: true, // one pass reports every failing rule (R3.4)
    $data: true, // a field can compare itself to a sibling, e.g. maxGroup >= minGroup
    strict: true, // unknown keywords (typos like "x-intervew") fail loading
    strictTypes: false,
    strictTuples: false,
    strictRequired: false,
  });
  addFormats(ajv);
  // `x-interview` is checked by readHint, so Ajv only needs to accept it.
  ajv.addKeyword({ keyword: "x-interview" });
  return ajv;
}

/** Schema pointer in an Ajv error ("/properties/tours/items/...") to a field path ("/tours/*"). */
function fieldPathOfSchemaPointer(pointer: string): FieldPath {
  const segments = pointer.split("/").slice(1);
  let path = "";
  for (let i = 0; i < segments.length; ) {
    const segment = segments[i];
    if (segment === "properties" && i + 1 < segments.length) {
      path += `/${segments[i + 1]}`;
      i += 2;
    } else if (segment === "items") {
      path += "/*";
      i += 1;
    } else {
      break;
    }
  }
  return path;
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Walk the schema once, checking every `x-interview` object. Paths use "*" for array items. */
function checkHints(root: SchemaNode, node: SchemaNode, path: FieldPath, seen: readonly string[]): void {
  const { node: resolved, refs } = deref(root, node, path, seen);
  if ("x-interview" in resolved) readHint(resolved["x-interview"], path);

  if (isNode(resolved["properties"])) {
    for (const [name, child] of Object.entries(resolved["properties"])) {
      if (isNode(child)) checkHints(root, child, `${path}/${escapeSegment(name)}`, refs);
    }
  }
  if (isNode(resolved["items"])) checkHints(root, resolved["items"], `${path}/*`, refs);
}

export function loadSchema(raw: unknown): LoadedSchema {
  if (!isNode(raw)) throw new SchemaError("", "the schema must be a JSON object");
  const root: SchemaNode = raw;

  const rootNode = deref(root, root, "", []).node;
  if (!isObjectSchema(rootNode)) {
    throw new SchemaError("", "the root must be an object schema with a `properties` object");
  }
  checkHints(root, root, "", []);

  const ajv = createAjv();
  let valid: boolean;
  try {
    valid = ajv.validateSchema(root) as boolean;
  } catch (e) {
    throw new SchemaError("", `not a usable JSON Schema 2020-12 schema: ${errorMessage(e)}`);
  }
  if (!valid) {
    const first = ajv.errors?.[0];
    throw new SchemaError(
      first ? fieldPathOfSchemaPointer(first.instancePath) : "",
      `invalid JSON Schema 2020-12: ${first?.message ?? "unknown problem"}`,
    );
  }

  let compiled: ValidateFunction;
  try {
    compiled = ajv.compile(root);
  } catch (e) {
    throw new SchemaError("", `the schema does not compile: ${errorMessage(e)}`);
  }

  const isContainer = (instancePath: FieldPath): boolean => {
    const resolved = resolvePath(root, instancePath);
    return resolved !== undefined && kindOf(root, resolved.node, instancePath) !== "leaf";
  };

  const toResult = (errors: readonly ErrorObject[] | null | undefined, rebase: (p: FieldPath) => FieldPath): ValidationResult => {
    const issues: ValidationIssue[] = mapIssues(errors ?? [], isContainer).map((issue) => ({
      keyword: issue.keyword,
      fields: issue.fields.map(rebase),
      at: rebase(issue.at),
    }));
    // Every failing validation has at least one non-`if` error; this keeps the type honest.
    if (issues.length === 0) issues.push({ keyword: "unknown", fields: [], at: "" });
    return { ok: false, issues };
  };

  const wrappers = new Map<string, ValidateFunction>();

  const validate = (record: unknown): ValidationResult =>
    compiled(record) ? { ok: true } : toResult(compiled.errors, (p) => p);

  return {
    schema: root,
    id: typeof root["$id"] === "string" ? root["$id"] : `sha256:${sha256Hex(canonicalJson(root))}`,

    validate,

    validateField(path, value) {
      const resolved = resolvePath(root, path);
      if (!resolved) return { ok: false, issues: [{ keyword: "unknown-path", fields: [path], at: path }] };
      if (resolved.steps.length === 0) return validate(value);

      // Validate the value inside a wrapper that mirrors its position in the record. This keeps
      // relative `$data` pointers (e.g. "1/minGroup") resolvable: a missing sibling means "no constraint".
      const prefix = `/${resolved.steps.map((s) => (s.kind === "index" ? "0" : s.raw)).join("/")}`;
      let validateWrapped = wrappers.get(prefix);
      if (!validateWrapped) {
        let inner: SchemaNode = resolved.node;
        for (const step of [...resolved.steps].reverse()) {
          inner = step.kind === "index" ? { items: inner } : { properties: { [unescapeSegment(step.raw)]: inner } };
        }
        const wrapper: SchemaNode = { ...inner };
        if (root["$defs"] !== undefined) wrapper["$defs"] = root["$defs"];
        if (root["definitions"] !== undefined) wrapper["definitions"] = root["definitions"];
        validateWrapped = ajv.compile(wrapper);
        wrappers.set(prefix, validateWrapped);
      }

      let data: unknown = value;
      for (const step of [...resolved.steps].reverse()) {
        data = step.kind === "index" ? [data] : { [unescapeSegment(step.raw)]: data };
      }
      if (validateWrapped(data)) return { ok: true };

      const rebase = (p: FieldPath): FieldPath =>
        p === prefix || p.startsWith(`${prefix}/`) ? path + p.slice(prefix.length) : p;
      return toResult(validateWrapped.errors, rebase);
    },

    hasField(path) {
      return resolvePath(root, path) !== undefined;
    },

    fields(session) {
      return listFields(root, session);
    },
  };
}

function listFields(root: SchemaNode, session: SessionArrays): FieldInfo[] {
  const out: FieldInfo[] = [];

  const countFor = (path: FieldPath): number => {
    const count = Object.hasOwn(session.arrays, path) ? session.arrays[path] : undefined;
    return count !== undefined && Number.isInteger(count) && count >= 0 ? count : 1;
  };

  const visitObject = (node: SchemaNode, path: FieldPath, parentRequired: boolean): void => {
    const properties = node["properties"];
    if (!isNode(properties)) return;
    const requiredNames = Array.isArray(node["required"]) ? node["required"] : [];

    const children = Object.entries(properties)
      .filter((entry): entry is [string, SchemaNode] => isNode(entry[1]))
      .map(([name, child], index) => {
        const childPath = `${path}/${escapeSegment(name)}`;
        const resolved = deref(root, child, childPath, []).node;
        const hint: InterviewHint = "x-interview" in resolved ? readHint(resolved["x-interview"], childPath) : {};
        return { name, index, childPath, resolved, hint };
      })
      // Sibling order: lower `order` first, fields without one after them, ties keep schema order.
      .sort((a, b) => {
        const ao = a.hint.order ?? Number.POSITIVE_INFINITY;
        const bo = b.hint.order ?? Number.POSITIVE_INFINITY;
        return ao < bo ? -1 : ao > bo ? 1 : a.index - b.index;
      });

    for (const child of children) {
      const required = parentRequired && requiredNames.includes(child.name);
      const kind = kindOf(root, child.resolved, child.childPath);
      if (kind === "object") {
        visitObject(child.resolved, child.childPath, required);
      } else if (kind === "array-of-objects") {
        const item = itemsOf(root, child.resolved, child.childPath);
        const count = countFor(child.childPath);
        for (let i = 0; item && i < count; i++) visitObject(item, `${child.childPath}/${i}`, required);
      } else {
        const info: FieldInfo = { path: child.childPath, name: child.name, required, hint: child.hint };
        if (typeof child.resolved["title"] === "string") info.title = child.resolved["title"];
        out.push(info);
      }
    }
  };

  visitObject(deref(root, root, "", []).node, "", true);
  return out;
}
