import {
  approveSession,
  change,
  checkRecord,
  createSession,
  type FieldPath,
  type LoadedSchema,
  type Session,
  type Source,
} from "@totophetbot/skeleton";
import type { RepoFacts, RepoRead, SourceDocument } from "../../src/sources/types.js";
import { devpostSchema, pinSchema } from "../../src/web/schema.js";

// Shared by the web tests: a fictional repo, and a session taken through approval with the
// skeleton's own transitions. Nothing here touches the network.

export const REPO_URL = "https://github.com/example/lantern-guide";
export const APPROVED_AT = "2026-12-01T00:00:00.000Z";
export const SOURCE: Source = { kind: "reply", turn: 0, quote: "said by the person" };

export const FACTS: RepoFacts = {
  ref: { owner: "example", repo: "lantern-guide", url: REPO_URL },
  isPublic: true,
  defaultBranch: "main",
  createdAt: "2026-11-12T10:00:00Z",
  fileList: ["README.md", "LICENSE", ".kiro", "package.json"],
  licenseFile: { path: "LICENSE", spdxId: "MIT", osiApproved: true },
  manifest: { path: "package.json", text: '{ "name": "lantern-guide" }' },
  hasKiroDir: true,
  kiro: {
    specs: [".kiro/specs/guide/requirements.md"],
    steering: [".kiro/steering/product.md"],
    hooks: [],
  },
  truncated: [],
};

export const DOCUMENTS: SourceDocument[] = [
  { name: "README.md", text: "# Lantern Guide\n\nA guide for night hikers. Built with TypeScript." },
  { name: "LICENSE", text: "MIT License\n\nCopyright (c) 2026 Example" },
];

export const REPO_READ: RepoRead = { facts: FACTS, documents: DOCUMENTS };

/** Required answers of a small fictional project. */
export const VALUES: Record<FieldPath, unknown> = {
  "/projectName": "Lantern Guide",
  "/tagline": "A guide for night hikers",
  "/inspiration": "We got lost on a trail after dark",
  "/whatItDoes": "Shows safe trails at night",
  "/howBuilt": "A small TypeScript app",
  "/challenges": "Keeping the maps small",
  "/accomplishments": "It works offline",
  "/learned": "Plain words help",
  "/whatsNext": "More trails",
  "/builtWith": ["TypeScript", "Next.js"],
  "/repoUrl": REPO_URL,
  "/license": "MIT",
  "/category": "Skeleton Crew",
};

/** The schema a session uses after the repo was read: the repo URL answer is pinned. */
export const pinnedSchema = (): LoadedSchema => pinSchema(REPO_URL);

/**
 * Confirm the given values and check the record. With no `extra`, only the required fields are
 * confirmed, so the step is "approval" and every optional field is still empty.
 */
export function checkedSession(
  schema: LoadedSchema = devpostSchema,
  extra: Record<FieldPath, unknown> = {},
  documents: SourceDocument[] = [],
): Session {
  let session = createSession(schema, { language: "en", documents });
  const values = { ...VALUES, ...extra };
  for (const [path, value] of Object.entries(values)) session = change(session, path, value, SOURCE);
  return checkRecord(session, schema);
}

export function approvedSession(
  schema: LoadedSchema = devpostSchema,
  extra: Record<FieldPath, unknown> = {},
  documents: SourceDocument[] = [],
): Session {
  const session = checkedSession(schema, extra, documents);
  if (session.step !== "approval") {
    throw new Error(`test session did not reach approval (step ${session.step})`);
  }
  return approveSession(session, schema, APPROVED_AT);
}
