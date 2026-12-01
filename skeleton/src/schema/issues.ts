import type { ErrorObject } from "ajv";
import { escapeSegment } from "./tree.js";
import type { FieldPath, ValidationIssue } from "./types.js";

function named(error: ErrorObject): string[] | undefined {
  const params = error.params as Record<string, unknown>;
  let names: unknown[] | undefined;
  switch (error.keyword) {
    case "required":
      names = [params["missingProperty"]];
      break;
    case "dependentRequired":
    case "dependencies":
      names = [params["property"], params["missingProperty"]];
      break;
    case "propertyNames":
      names = [params["propertyName"]];
      break;
    case "additionalProperties":
      names = [params["additionalProperty"]];
      break;
    case "unevaluatedProperties":
      names = [params["unevaluatedProperty"]];
      break;
    default:
      // An error raised inside `propertyNames` carries the name it was checking.
      if (typeof error.propertyName === "string") names = [error.propertyName];
  }
  return names?.filter((n): n is string => typeof n === "string");
}

/**
 * Turn Ajv errors into issues. Messages and data are dropped on purpose, since Ajv messages
 * can echo what the person said.
 *
 * - A rule that names properties (required, dependentRequired, ...) gives those fields.
 * - A rule on a leaf field gives that field.
 * - A rule on an object or array that names nothing (anyOf, oneOf, not, minItems) gives no fields.
 * - `if` errors are dropped: Ajv reports them only after the errors of the failing then/else branch.
 */
export function mapIssues(
  errors: readonly ErrorObject[],
  isContainer: (instancePath: FieldPath) => boolean,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();
  for (const error of errors) {
    if (error.keyword === "if") continue;
    const at = error.instancePath;
    const names = named(error);
    const fields = names
      ? names.map((name) => `${at}/${escapeSegment(name)}`)
      : isContainer(at)
        ? []
        : [at];
    const key = JSON.stringify([error.keyword, at, fields]);
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push({ keyword: error.keyword, fields, at });
  }
  return issues;
}
