import { requireApproved, type LoadedSchema, type ModelProvider, type Session } from "@totophetbot/skeleton";
import { buildStoryPrompt } from "./prompt.js";
import type { StoryDraft } from "./types.js";

const MAX_STORY_TOKENS = 2000;

/**
 * Write the story draft from the approved record (requirement 4).
 *
 * Refuses by throwing the skeleton `ExportError` unless the session is approved and unchanged
 * since approval. The model sees the approved summary only. Its reply is free text and is
 * returned as a draft: it is never written into the session or the record. Claim checking is a
 * separate step (`checkClaims`).
 */
export async function generateStory(
  provider: ModelProvider,
  session: Session,
  schema: LoadedSchema,
): Promise<StoryDraft> {
  const { summary } = requireApproved(session, schema);
  const prompt = buildStoryPrompt(summary);
  const text = await provider.complete({
    system: prompt.system,
    messages: prompt.messages,
    maxTokens: MAX_STORY_TOKENS,
  });
  return { text: text.trim(), recordHash: summary.hash };
}
