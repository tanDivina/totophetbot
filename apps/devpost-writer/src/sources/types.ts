import type { Session } from "@totophetbot/skeleton";

// Shared types for the source readers (design section 3). Type-only import of the
// skeleton: nothing here pulls engine code into the readers.

/** One source text. The shape matches `Session.documents`, so it can seed a session. */
export type SourceDocument = Session["documents"][number];

export type SourceError =
  | { kind: "bad-url" }
  | { kind: "not-found-or-private" }
  /** `retryAfter` is an ISO 8601 time when GitHub told us when to come back. */
  | { kind: "rate-limited"; retryAfter?: string }
  | { kind: "network" };

export type Result<T> = { ok: true; value: T } | { ok: false; error: SourceError };

/** `url` is the canonical form: https://github.com/<owner>/<repo>, no `.git`, no trailing slash. */
export interface RepoRef {
  owner: string;
  repo: string;
  url: string;
}

export interface LicenseFile {
  path: string;
  /** SPDX id reported by GitHub. Absent when GitHub could not identify the license. */
  spdxId?: string;
  /** `true` or `false` only for ids the reader recognizes. Absent means "cannot tell". */
  osiApproved?: boolean;
}

export interface RepoFacts {
  ref: RepoRef;
  /** Only public repos are read, so a successful read means public. */
  isPublic: true;
  defaultBranch: string;
  /** ISO date-time from the repository record. */
  createdAt: string;
  /** Top-level names, as read. */
  fileList: string[];
  licenseFile?: LicenseFile;
  manifest?: { path: string; text: string };
  hasKiroDir: boolean;
  /** Every file path found under .kiro/specs, .kiro/steering and .kiro/hooks, read or not. */
  kiro: { specs: string[]; steering: string[]; hooks: string[] };
  /** Paths whose text was cut at the size limit, or left out because of the size or file-count limit. */
  truncated: string[];
}

export interface RepoRead {
  facts: RepoFacts;
  /** README, LICENSE, manifest and .kiro text files. `name` is the repo path, shown as provenance. */
  documents: SourceDocument[];
}
