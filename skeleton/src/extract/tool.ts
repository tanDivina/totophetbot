/**
 * The single tool the extractor forces the model to call (design section 5).
 * The model's input is not trusted. Code checks it before anything is applied.
 */

export const RECORD_EXTRACTION_TOOL_NAME = "record_extraction";

export const RECORD_EXTRACTION_TOOL_DESCRIPTION =
  "Record what the person's reply or the supplied documents say about the interview fields. " +
  "Use only the reply and the documents. Copy each quote exactly. Leave a field out when unsure. " +
  "Approximate wording such as 'about three hours' or 'around 5:30' is a normal answer: record the value as stated. " +
  "Only an answer with doubt or a range, such as '2 or 3 hours', 'I think' or 'maybe', is vague. " +
  "For a vague answer, propose a concrete value with certainty 'inferred' and state the assumption. " +
  "Set correction to true only when the person explicitly changes an earlier answer.";

const fieldPathList = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});

// Strict tool use (Anthropic) needs every object closed with `additionalProperties: false`, every
// schema typed, and no numeric bounds. Field values in the interview schemas are text, numbers,
// booleans, or lists of those, so `value` lists exactly these. Bedrock accepts the same schema.
const scalarValue = [{ type: "string" }, { type: "number" }, { type: "boolean" }] as const;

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
          value: {
            description: "The proposed value. It must fit the field's schema.",
            anyOf: [...scalarValue, { type: "array", items: { anyOf: scalarValue } }],
          },
          quote: {
            type: "string",
            description: "Exact text copied from the reply or a document that supports the value.",
          },
          origin: { type: "string", enum: ["reply", "document"] },
          documentIndex: {
            type: "integer",
            description: "Zero-based index of the document. Required when origin is 'document'.",
          },
          certainty: { type: "string", enum: ["stated", "inferred"] },
          assumption: {
            type: "string",
            description: "Short note on what was assumed, for inferred values.",
          },
          correction: {
            type: "boolean",
            description:
              "True only when the person explicitly corrects an earlier answer in this reply, " +
              "such as 'make that 5' or 'no, it was Tuesday'. The quote must hold the correcting words.",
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
