/**
 * The single tool the extractor forces the model to call (design section 5).
 * The model's input is not trusted. Code checks it before anything is applied.
 */

export const RECORD_EXTRACTION_TOOL_NAME = "record_extraction";

export const RECORD_EXTRACTION_TOOL_DESCRIPTION =
  "Record what the person's reply or the supplied documents say about the interview fields. " +
  "Use only the reply and the documents. Copy each quote exactly. Leave a field out when unsure. " +
  "For a vague answer, propose a concrete value with certainty 'inferred' and state the assumption.";

const fieldPathList = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});

export const RECORD_EXTRACTION_INPUT_SCHEMA = {
  type: "object",
  properties: {
    proposals: {
      type: "array",
      description: "Values found for any known field path, not only the fields asked this turn.",
      items: {
        type: "object",
        properties: {
          path: { type: "string", description: "A known field path." },
          value: { description: "The proposed value. It must fit the field's schema." },
          quote: {
            type: "string",
            description: "Exact text copied from the reply or a document that supports the value.",
          },
          origin: { type: "string", enum: ["reply", "document"] },
          documentIndex: {
            type: "integer",
            minimum: 0,
            description: "Required when origin is 'document'.",
          },
          certainty: { type: "string", enum: ["stated", "inferred"] },
          assumption: {
            type: "string",
            description: "Short note on what was assumed, for inferred values.",
          },
        },
        required: ["path", "value", "quote", "origin", "certainty"],
        additionalProperties: false,
      },
    },
    skips: fieldPathList("Paths the person explicitly declined to answer."),
    unclear: fieldPathList("Asked fields the reply did not answer or answered ambiguously."),
    confirms: fieldPathList("Proposed fields the person accepted in this reply."),
  },
  required: ["proposals", "skips", "unclear", "confirms"],
  additionalProperties: false,
} as const;

/** Ready to pass as `ToolRequest.tool`. */
export const recordExtractionTool = {
  name: RECORD_EXTRACTION_TOOL_NAME,
  description: RECORD_EXTRACTION_TOOL_DESCRIPTION,
  inputSchema: RECORD_EXTRACTION_INPUT_SCHEMA as object,
};
