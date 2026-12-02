import type { LoadedSchema } from "../schema/index.js";
import type { Session } from "../session/index.js";
import type { Extraction, FieldPath, Proposal } from "./types.js";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isPathList = (v: unknown): v is string[] => Array.isArray(v) && v.every((p) => typeof p === "string");

function isProposal(v: unknown): v is Proposal {
  if (!isRecord(v)) return false;
  if (typeof v["path"] !== "string" || typeof v["quote"] !== "string") return false;
  if (!("value" in v)) return false;
  if (v["origin"] !== "reply" && v["origin"] !== "document") return false;
  if (v["certainty"] !== "stated" && v["certainty"] !== "inferred") return false;
  if (v["documentIndex"] !== undefined && !Number.isInteger(v["documentIndex"])) return false;
  if (v["assumption"] !== undefined && typeof v["assumption"] !== "string") return false;
  return true;
}

/** Check 1: the model output has the Extraction shape. */
export function isExtraction(input: unknown): input is Extraction {
  if (!isRecord(input)) return false;
  const { proposals, skips, unclear, confirms } = input;
  return (
    Array.isArray(proposals) &&
    proposals.every(isProposal) &&
    isPathList(skips) &&
    isPathList(unclear) &&
    isPathList(confirms)
  );
}

/** Check 2: the path is a field the session knows. */
export function isKnownPath(session: Session, path: FieldPath): boolean {
  return Object.hasOwn(session.fields, path);
}

/** Check 3a: a document proposal points at a document that exists. */
export function documentExists(session: Session, proposal: Proposal): boolean {
  if (proposal.origin !== "document") return true;
  const index = proposal.documentIndex;
  return index !== undefined && Number.isInteger(index) && index >= 0 && index < session.documents.length;
}

const normalize = (text: string): string => text.toLowerCase().replace(/\s+/g, " ").trim();

/** Check 3b: the quote appears in the reply or the document. Case and repeated whitespace are ignored. */
export function quoteFound(quote: string, sourceText: string): boolean {
  const q = normalize(quote);
  return q !== "" && normalize(sourceText).includes(q);
}

/** Check 4: the value satisfies the field's subschema. */
export function valueIsValid(schema: LoadedSchema, path: FieldPath, value: unknown): boolean {
  return schema.validateField(path, value).ok;
}
