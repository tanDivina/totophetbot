/**
 * Array items named in one reply (design section 5). A person may list several items at once
 * ("una taza de arroz, un litro de leche y un puñito de sal"), so the model proposes values for
 * item 1, 2 and 3 while the session holds only item 0. This step adds the missing items with
 * `addItem` before the proposals are applied, so every check still runs on the new fields.
 *
 * Rules, all in code:
 * - An item is added only for a proposal that passes every check that does not depend on the field
 *   state (known path, valid value, quote found, document source). A rejected proposal never
 *   creates an item.
 * - Only a contiguous run is added. Item `k` is added only when items 0 to `k - 1` exist or are
 *   added in the same step. A gap stops the run. The model writing index 7 never creates item 7.
 * - The parent item of a nested array must already exist, or be added in this same step (arrays are
 *   handled from the outermost to the innermost). A proposal for a nested item whose parent does not
 *   exist adds nothing.
 * - At most `MAX_NEW_ITEMS_PER_ARRAY` items are added to one array in one turn.
 */

import type { LoadedSchema } from "../schema/index.js";
import { resolvePath, type SchemaNode } from "../schema/tree.js";
import { addItem, type FieldPath, type Session } from "../session/index.js";
import { checkProposal } from "./checks.js";
import type { Proposal } from "./types.js";

/** Most items one reply may add to one array. Proposals beyond that are rejected as unknown paths. */
export const MAX_NEW_ITEMS_PER_ARRAY = 10;

const depthOf = (path: FieldPath): number => path.split("/").length;

/**
 * The array item a field path sits in, innermost first: "/plots/1/harvest/3/amount" gives array
 * "/plots/1/harvest" and index 3. Undefined for a path outside every array of objects.
 */
function innermostItem(schema: LoadedSchema, path: FieldPath): { arrayPath: FieldPath; index: number } | undefined {
  const resolved = resolvePath(schema.schema as SchemaNode, path);
  if (!resolved) return undefined;
  const segments = path.slice(1).split("/");
  for (let i = resolved.steps.length - 1; i >= 0; i--) {
    const step = resolved.steps[i];
    if (step?.kind === "index") return { arrayPath: `/${segments.slice(0, i).join("/")}`, index: Number(step.raw) };
  }
  return undefined;
}

/** Add the array items the proposals name, within the rules above. Returns the session unchanged when none is needed. */
export function addProposedItems(
  session: Session,
  schema: LoadedSchema,
  proposals: readonly Proposal[],
  reply: string,
): Session {
  // Item indexes asked for, per array, by proposals that pass the state-independent checks and
  // name a field the session does not hold yet.
  const wanted = new Map<FieldPath, Set<number>>();
  for (const proposal of proposals) {
    if (Object.hasOwn(session.fields, proposal.path)) continue;
    if (!checkProposal(proposal, session, schema, reply).ok) continue;
    const item = innermostItem(schema, proposal.path);
    if (!item) continue;
    const indexes = wanted.get(item.arrayPath) ?? new Set<number>();
    indexes.add(item.index);
    wanted.set(item.arrayPath, indexes);
  }

  // Outer arrays first, so an item added to "/plots" is there when "/plots/1/harvest" is handled.
  const arrayPaths = [...wanted.keys()].sort((a, b) => depthOf(a) - depthOf(b) || (a < b ? -1 : a > b ? 1 : 0));
  let next = session;
  for (const arrayPath of arrayPaths) {
    const indexes = wanted.get(arrayPath);
    if (!indexes) continue;
    // addItem needs the parent item to exist: its first item's fields are in the session.
    const parentHeld = Object.keys(next.fields).some((p) => p.startsWith(`${arrayPath}/0/`));
    if (!parentHeld) continue;
    const count = Object.hasOwn(next.arrays, arrayPath) ? (next.arrays[arrayPath] ?? 1) : 1;
    let added = 0;
    for (let index = count; indexes.has(index) && added < MAX_NEW_ITEMS_PER_ARRAY; index++) {
      next = addItem(next, schema, arrayPath);
      added++;
    }
  }
  return next;
}
