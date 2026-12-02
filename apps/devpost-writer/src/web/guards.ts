import { DATE_OPS, NUMBER_OPS, REPO_FACT_KEYS, type Requirement } from "../checklist/index.js";
import type { RepoFacts, RepoRead, SourceDocument, SourceError } from "../sources/types.js";

// Shape checks for JSON that crosses a boundary: a route response, or text read back from
// localStorage. They only check shape, so a damaged value is dropped instead of crashing a screen.

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export function isSourceError(v: unknown): v is SourceError {
  if (!isRecord(v)) return false;
  switch (v["kind"]) {
    case "bad-url":
    case "not-found-or-private":
    case "network":
      return true;
    case "rate-limited":
      return v["retryAfter"] === undefined || typeof v["retryAfter"] === "string";
    default:
      return false;
  }
}

export function isSourceDocuments(v: unknown): v is SourceDocument[] {
  return (
    Array.isArray(v) && v.every((d) => isRecord(d) && typeof d["name"] === "string" && typeof d["text"] === "string")
  );
}

export function isRepoFacts(v: unknown): v is RepoFacts {
  if (!isRecord(v)) return false;
  const ref = v["ref"];
  const kiro = v["kiro"];
  if (!isRecord(ref) || typeof ref["owner"] !== "string" || typeof ref["repo"] !== "string") return false;
  if (typeof ref["url"] !== "string") return false;
  if (!isRecord(kiro) || !isStringList(kiro["specs"]) || !isStringList(kiro["steering"])) return false;
  if (!isStringList(kiro["hooks"])) return false;
  if (v["isPublic"] !== true || typeof v["defaultBranch"] !== "string" || typeof v["createdAt"] !== "string") return false;
  if (!isStringList(v["fileList"]) || typeof v["hasKiroDir"] !== "boolean" || !isStringList(v["truncated"])) return false;

  const license = v["licenseFile"];
  if (license !== undefined) {
    if (!isRecord(license) || typeof license["path"] !== "string") return false;
    if (license["spdxId"] !== undefined && typeof license["spdxId"] !== "string") return false;
    if (license["osiApproved"] !== undefined && typeof license["osiApproved"] !== "boolean") return false;
  }
  const manifest = v["manifest"];
  if (manifest !== undefined) {
    if (!isRecord(manifest) || typeof manifest["path"] !== "string" || typeof manifest["text"] !== "string") return false;
  }
  return true;
}

export function isRepoRead(v: unknown): v is RepoRead {
  return isRecord(v) && isRepoFacts(v["facts"]) && isSourceDocuments(v["documents"]);
}

function isCheck(v: unknown): boolean {
  if (!isRecord(v)) return false;
  switch (v["type"]) {
    case "manual":
      return true;
    case "repoFact":
      return typeof v["fact"] === "string" && (REPO_FACT_KEYS as readonly string[]).includes(v["fact"]);
    case "fieldPresent":
      return typeof v["path"] === "string";
    case "fieldNumber":
      return (
        typeof v["path"] === "string" &&
        typeof v["op"] === "string" &&
        (NUMBER_OPS as readonly string[]).includes(v["op"]) &&
        typeof v["value"] === "number" &&
        Number.isFinite(v["value"])
      );
    case "fieldDate":
      return (
        typeof v["path"] === "string" &&
        typeof v["op"] === "string" &&
        (DATE_OPS as readonly string[]).includes(v["op"]) &&
        typeof v["value"] === "string"
      );
    default:
      return false;
  }
}

export function isRequirement(v: unknown): v is Requirement {
  return (
    isRecord(v) &&
    typeof v["id"] === "string" &&
    typeof v["text"] === "string" &&
    typeof v["quote"] === "string" &&
    typeof v["document"] === "string" &&
    isCheck(v["check"])
  );
}

export const isRequirementList = (v: unknown): v is Requirement[] => Array.isArray(v) && v.every(isRequirement);
