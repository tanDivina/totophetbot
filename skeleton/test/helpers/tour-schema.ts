/** A small tour-listing schema that exercises nesting, $ref, localized hints and a cross-field rule. */
export function tourSchema(): Record<string, unknown> {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://example.test/tour.schema.json",
    type: "object",
    required: ["name", "tours"],
    properties: {
      name: {
        type: "string",
        title: "Business name",
        minLength: 1,
        maxLength: 40,
        "x-interview": {
          question: { en: "What is your business called?", es: "¿Cómo se llama tu negocio?" },
          examples: { en: ["Casa del Sol Tours"], es: ["Tours Casa del Sol"] },
          order: 1,
        },
      },
      contactEmail: { type: "string", format: "email", "x-interview": { sensitive: true } },
      contactPhone: { type: "string" },
      tours: {
        type: "array",
        minItems: 1,
        items: { $ref: "#/$defs/tour" },
      },
    },
    dependentRequired: { contactPhone: ["contactEmail"] },
    $defs: {
      tour: {
        type: "object",
        required: ["title", "minGroup", "maxGroup"],
        properties: {
          title: { type: "string", minLength: 1 },
          minGroup: { type: "integer", minimum: 1 },
          maxGroup: { type: "integer", minimum: { $data: "1/minGroup" } },
          price: { type: "number", minimum: 0 },
        },
      },
    },
  };
}

export const validTourRecord = () => ({
  name: "Casa del Sol",
  tours: [{ title: "Sunrise hike", minGroup: 2, maxGroup: 8, price: 40 }],
});
