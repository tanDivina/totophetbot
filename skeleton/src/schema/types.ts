/** JSON Pointer to a field of the record, e.g. "/name" or "/tours/0/price". */
export type FieldPath = string;

/** A plain value (used for every language) or a map of BCP 47 tag to value. */
export type Localized<T> = T | Record<string, T>;

/** The `x-interview` extension on a field. These five keys are the only ones allowed. */
export interface InterviewHint {
  question?: Localized<string>;
  examples?: Localized<string[]>;
  language?: string;
  sensitive?: boolean;
  order?: number;
}

export const INTERVIEW_KEYS = ["question", "examples", "language", "sensitive", "order"] as const;

/**
 * The only part of the session that schema code needs: how many items exist so far for
 * each array of objects. The full `Session` type (task 3) satisfies this structurally.
 */
export interface SessionArrays {
  readonly arrays: Readonly<Record<FieldPath, number>>;
}

export interface FieldInfo {
  path: FieldPath;
  /** Last segment of the path (the property name). */
  name: string;
  /** The schema `title`, if any. */
  title?: string;
  /** Required at its own level and in every ancestor object or array. */
  required: boolean;
  /** The raw `x-interview` object, or `{}` when the field has none. Use `pickText` to resolve it. */
  hint: InterviewHint;
}

export interface ValidationIssue {
  /** The failing Ajv keyword, e.g. "minimum", "required", "dependentRequired". */
  keyword: string;
  /** The fields the failing rule is about. Empty when the rule names none (anyOf, oneOf, not). */
  fields: FieldPath[];
  /**
   * The path the rule sits on: the field itself for a field rule, the object or array for
   * a rule on a container. `session.checkRecord` uses it for the fallback when `fields` is empty.
   */
  at: FieldPath;
}

export type ValidationResult = { ok: true } | { ok: false; issues: ValidationIssue[] };

export interface LoadedSchema {
  /** The original JSON Schema. */
  schema: object;
  /** The schema `$id`, or `sha256:<hex>` of its canonical JSON. Stored in sessions and checked on resume. */
  id: string;
  /** Whole-record validation. Collects every failing rule. Issues carry no messages and no values. */
  validate(record: unknown): ValidationResult;
  /** Validate one value against the subschema of one field path. */
  validateField(path: FieldPath, value: unknown): ValidationResult;
  /** True when the path names a field or container of the schema (array indexes may be any integer). */
  hasField(path: FieldPath): boolean;
  /** Leaf fields in ask order. Arrays of objects expand to `arrays[path]` items (default 1). */
  fields(session: SessionArrays): FieldInfo[];
}

export class SchemaError extends Error {
  readonly fieldPath: FieldPath;

  constructor(fieldPath: FieldPath, message: string) {
    super(`${fieldPath === "" ? "(schema root)" : fieldPath}: ${message}`);
    this.name = "SchemaError";
    this.fieldPath = fieldPath;
  }
}
