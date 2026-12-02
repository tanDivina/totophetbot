// GitHub's license endpoint gives an SPDX id but no OSI flag, so the reader keeps its own
// list. An id in neither list yields `undefined`, and the checklist then reports `unknown`
// instead of guessing (design section 4).

const OSI_APPROVED = new Set([
  "0BSD",
  "AFL-3.0",
  "AGPL-3.0",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  "Apache-2.0",
  "Artistic-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "BSL-1.0",
  "CDDL-1.0",
  "EPL-1.0",
  "EPL-2.0",
  "EUPL-1.2",
  "GPL-2.0",
  "GPL-2.0-only",
  "GPL-2.0-or-later",
  "GPL-3.0",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "ISC",
  "LGPL-2.1",
  "LGPL-2.1-only",
  "LGPL-2.1-or-later",
  "LGPL-3.0",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "MIT",
  "MIT-0",
  "MPL-2.0",
  "MS-PL",
  "PostgreSQL",
  "UPL-1.0",
  "Unlicense",
  "Zlib",
]);

const NOT_OSI_APPROVED = new Set([
  "BUSL-1.1",
  "CC-BY-4.0",
  "CC-BY-NC-4.0",
  "CC-BY-NC-SA-4.0",
  "CC-BY-ND-4.0",
  "CC-BY-SA-4.0",
  "CC0-1.0",
  "SSPL-1.0",
]);

/** `true` or `false` for ids the reader knows, `undefined` when it cannot tell. */
export function osiStatus(spdxId: string): boolean | undefined {
  if (OSI_APPROVED.has(spdxId)) return true;
  if (NOT_OSI_APPROVED.has(spdxId)) return false;
  return undefined;
}
