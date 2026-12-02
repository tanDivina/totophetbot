import type { ChatMessage, Summary } from "@totophetbot/skeleton";

// The story prompt is built by code from the approved summary (design section 5). The model
// sees confirmed values only. Skipped fields are named as absent so it leaves them out.

export interface StoryPrompt {
  system: string;
  messages: ChatMessage[];
}

/** Devpost section order: the order of the confirmed rows in the summary, which follows the schema. */
export function sectionOrder(summary: Summary): { field: string; label: string }[] {
  return summary.rows
    .filter((row) => row.status === "confirmed")
    .map((row) => ({ field: row.path, label: row.label }));
}

/**
 * Build the system prompt and the single user message from the approved summary. Pure. It reads
 * `summary.rows` and `summary.record` only, so nothing outside the approved record can reach
 * the model.
 */
export function buildStoryPrompt(summary: Summary): StoryPrompt {
  const order = sectionOrder(summary);
  const orderLines = order.map((item, index) => `${index + 1}. ${item.label} (field: ${item.field})`);
  const absent = summary.skipped.length > 0 ? summary.skipped.join(", ") : "none";

  const system = [
    "You write the project story for a Devpost submission from an approved record.",
    "",
    "Rules:",
    "- Write only from the record below. Use only the facts it gives.",
    "- Invent nothing. Use no number, name, URL, date or tool that is not in the record.",
    "- If a field is absent from the record, leave that section out. Do not guess it.",
    "- Keep the Devpost section order listed below.",
    "- Write one section per field. Start each section with its label on its own line.",
    "- Use plain, warm words and short sentences.",
    "- Write in the first person plural unless the record says otherwise.",
    "- Do not use em dashes. Use a comma or a full stop instead.",
    "- Reply with the story text only.",
    "",
    "Devpost section order:",
    ...orderLines,
    "",
    `Fields the person skipped (leave out): ${absent}`,
  ].join("\n");

  const user = [
    "Approved record (JSON):",
    JSON.stringify(summary.record, null, 2),
    "",
    "Write the story now.",
  ].join("\n");

  return { system, messages: [{ role: "user", content: user }] };
}
