import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "../src/canonical-json.js";
import { ExportError, requireApproved, toJson, toMarkdown, type ExportErrorCode } from "../src/export/index.js";
import { loadSchema } from "../src/schema/index.js";
import { addItem, answer, buildRecord, change, checkRecord, createSession, skip, type Session } from "../src/session/index.js";
import { approveSession } from "../src/summary/index.js";
import {
  APPROVED_AT,
  approvedSession,
  baseConfig,
  readySession,
  schema,
  src,
  type TourConfig,
} from "./helpers/ready-session.js";
import { tourSchema } from "./helpers/tour-schema.js";

const exporters = {
  toJson: (s: Session) => toJson(s, schema),
  toMarkdown: (s: Session) => toMarkdown(s, schema),
};

/** The code of the ExportError a call throws, "none" if it does not throw, "other" for any other error. */
function exportCode(fn: () => unknown): ExportErrorCode | "none" | "other" {
  try {
    fn();
    return "none";
  } catch (e) {
    return e instanceof ExportError ? e.code : "other";
  }
}

/** Replace one field's value without going through a transition, so the session still says "approved". */
function tamper(session: Session, path: string, value: unknown): Session {
  return {
    ...session,
    fields: { ...session.fields, [path]: { status: "confirmed", value, source: src("tampered") } },
  };
}

describe.each(Object.entries(exporters))("%s refuses unless the approved record is unchanged (R5.2)", (_name, run) => {
  it("refuses a session that is still interviewing", () => {
    expect(exportCode(() => run(createSession(schema, { language: "en" })))).toBe("not-approved");
  });

  it("refuses a session that is ready but not approved yet", () => {
    expect(readySession().step).toBe("approval");
    expect(exportCode(() => run(readySession()))).toBe("not-approved");
  });

  it("refuses after an edit made through a transition, which drops the approval", () => {
    const edited = change(approvedSession(), "/name", "Other", src("Other"));
    expect(exportCode(() => run(edited))).toBe("not-approved");
  });

  it("refuses a session that says approved but has no approval record", () => {
    const { approval: _approval, ...rest } = approvedSession();
    expect(exportCode(() => run(rest as Session))).toBe("not-approved");
  });

  it("refuses when a confirmed value changed behind the approval", () => {
    expect(exportCode(() => run(tamper(approvedSession(), "/name", "Other")))).toBe("changed-since-approval");
  });

  it("refuses when a field was skipped behind the approval", () => {
    const approved = approvedSession();
    const skipped: Session = { ...approved, fields: { ...approved.fields, "/contactPhone": { status: "skipped" } } };
    expect(exportCode(() => run(skipped))).toBe("changed-since-approval");
  });

  it("refuses when the stored hash is not the hash of the record", () => {
    const approved = approvedSession();
    const forged: Session = { ...approved, approval: { hash: "0".repeat(64), at: APPROVED_AT } };
    expect(exportCode(() => run(forged))).toBe("changed-since-approval");
  });

  it("refuses when the record no longer passes the schema", () => {
    // maxGroup below minGroup breaks the cross-field rule, so no summary can be built
    const broken = tamper(approvedSession(), "/tours/0/maxGroup", 1);
    expect(exportCode(() => run(broken))).toBe("changed-since-approval");
  });

  it("refuses when a field is left proposed behind the approval", () => {
    const approved = approvedSession();
    const proposed: Session = {
      ...approved,
      fields: {
        ...approved.fields,
        "/contactEmail": {
          status: "proposed",
          value: "a@b.co",
          source: src("a@b.co"),
          reason: "inferred",
        },
      },
    };
    expect(exportCode(() => run(proposed))).toBe("changed-since-approval");
  });

  it("never puts answer text in the error", () => {
    const errors = [
      () => run(readySession()),
      () => run(tamper(approvedSession(), "/name", "Secret Name")),
      () => run(tamper(approvedSession(), "/tours/0/maxGroup", 1)),
    ];
    for (const attempt of errors) {
      let error: unknown;
      try {
        attempt();
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(ExportError);
      const text = `${(error as ExportError).message} ${(error as ExportError).fields.join(" ")}`;
      for (const secret of ["Casa del Sol", "Sunrise hike", "Secret Name"]) expect(text).not.toContain(secret);
    }
  });

  it("does not change the session it reads", () => {
    const approved = approvedSession();
    const before = JSON.stringify(approved);
    run(approved);
    expect(JSON.stringify(approved)).toBe(before);
  });
});

describe("requireApproved", () => {
  it("returns the summary and the approval for an approved, unchanged session", () => {
    const approved = approvedSession();
    const { summary, approval } = requireApproved(approved, schema);
    expect(approval).toEqual({ hash: summary.hash, at: APPROVED_AT });
    expect(summary.record).toEqual(buildRecord(approved));
  });

  it("refuses when the session was made for a different schema", () => {
    const other = loadSchema({ ...tourSchema(), $id: "https://example.test/other.schema.json" });
    const approved = approvedSession();
    expect(approved.schemaId).not.toBe(other.id);
    expect(exportCode(() => requireApproved(approved, other))).toBe("schema-mismatch");
    expect(exportCode(() => toJson(approved, other))).toBe("schema-mismatch");
    expect(exportCode(() => toMarkdown(approved, other))).toBe("schema-mismatch");
  });

  it("names no answer text when it refuses a different schema", () => {
    const other = loadSchema({ ...tourSchema(), $id: "https://example.test/other.schema.json" });
    let error: unknown;
    try {
      requireApproved(approvedSession(), other);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ExportError);
    const text = `${(error as ExportError).message} ${(error as ExportError).fields.join(" ")}`;
    for (const secret of ["Casa del Sol", "Sunrise hike"]) expect(text).not.toContain(secret);
  });

  it("still reports not-approved first for a session that is not approved, whatever the schema", () => {
    const other = loadSchema({ ...tourSchema(), $id: "https://example.test/other.schema.json" });
    expect(exportCode(() => requireApproved(readySession(), other))).toBe("not-approved");
  });

  it("sets the code on the error", () => {
    let error: unknown;
    try {
      requireApproved(readySession(), schema);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ExportError);
    expect((error as ExportError).code).toBe("not-approved");
    expect((error as ExportError).name).toBe("ExportError");
  });
});

describe("toJson", () => {
  it("returns the approved record as JSON text", () => {
    const approved = approvedSession();
    const text = toJson(approved, schema);
    expect(JSON.parse(text)).toEqual({
      name: "Casa del Sol",
      tours: [{ title: "Sunrise hike", minGroup: 2, maxGroup: 8, price: 40 }],
    });
    expect(text).toBe(JSON.stringify(JSON.parse(text), null, 2));
  });

  it("returns a record that is valid against the schema", () => {
    expect(schema.validate(JSON.parse(toJson(approvedSession(), schema)))).toEqual({ ok: true });
  });

  it("leaves out skipped fields, including a skipped required field (R2.2)", () => {
    let s = createSession(schema, { language: "en" });
    for (const path of ["/name", "/tours/0/title", "/tours/0/minGroup", "/tours/0/maxGroup"]) s = skip(s, path);
    const approved = approveSession(checkRecord(s, schema), schema, APPROVED_AT);
    expect(JSON.parse(toJson(approved, schema))).toEqual({});
  });
});

describe("toMarkdown", () => {
  it("renders top-level fields, then one section per array item, then the approval", () => {
    const approved = approvedSession({ ...baseConfig, skipPhone: true });
    const hash = approved.approval?.hash;
    expect(toMarkdown(approved, schema)).toBe(
      [
        "# Summary",
        "",
        "- **Business name:** Casa del Sol",
        "- **contactPhone:** _skipped_",
        "",
        "## tours 1",
        "",
        "- **title:** Sunrise hike",
        "- **minGroup:** 2",
        "- **maxGroup:** 8",
        "- **price:** 40",
        "",
        "---",
        "",
        `Approved ${APPROVED_AT}. Content hash: \`${hash}\`.`,
        "",
      ].join("\n"),
    );
  });

  it("puts a multi-line answer in a block quote", () => {
    const approved = approvedSession({ ...baseConfig, title: "First line\n\nThird line" });
    const text = toMarkdown(approved, schema);
    expect(text).toContain("- **title:**\n  > First line\n  >\n  > Third line\n");
  });

  it("numbers array items from 1", () => {
    let s = addItem(readySession(), schema, "/tours");
    s = answer(s, "/tours/1/title", "Night walk", src("Night walk"));
    s = answer(s, "/tours/1/minGroup", 1, src("1"));
    s = answer(s, "/tours/1/maxGroup", 4, src("4"));
    const approved = approveSession(checkRecord(s, schema), schema, APPROVED_AT);
    const text = toMarkdown(approved, schema);
    expect(text).toContain("## tours 1\n");
    expect(text).toContain("## tours 2\n");
    expect(text).toContain("- **title:** Night walk");
  });

  it("uses the schema title as the heading, and a skipped required field shows as skipped", () => {
    const small = loadSchema({
      title: "Field report",
      type: "object",
      required: ["note"],
      properties: { note: { type: "string", title: "Note" } },
    });
    const s = checkRecord(skip(createSession(small, { language: "en" }), "/note"), small);
    const approved = approveSession(s, small, APPROVED_AT);
    const text = toMarkdown(approved, small);
    expect(text.startsWith("# Field report\n\n- **Note:** _skipped_\n")).toBe(true);
  });

  it("writes an object or array value as canonical JSON on one line", () => {
    const listing = loadSchema({
      type: "object",
      required: ["languages"],
      properties: { languages: { type: "array", items: { type: "string" } } },
    });
    let s = createSession(listing, { language: "en" });
    s = answer(s, "/languages", ["en", "es"], src("English and Spanish"));
    const approved = approveSession(checkRecord(s, listing), listing, APPROVED_AT);
    expect(toMarkdown(approved, listing)).toContain('- **languages:** ["en","es"]\n');
  });
});

// ---------------------------------------------------------------- properties (R6.3)

const nameArb = fc.string({ minLength: 1, maxLength: 40 });
const configArb: fc.Arbitrary<TourConfig> = fc.record({
  name: nameArb,
  title: fc.string({ minLength: 1, maxLength: 30 }),
  minGroup: fc.integer({ min: 1, max: 10 }),
  maxGroup: fc.integer({ min: 10, max: 30 }),
  price: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: null }),
  skipPhone: fc.boolean(),
});
const changeArb: fc.Arbitrary<readonly [string, unknown]> = fc.oneof(
  fc.tuple(fc.constant("/name"), nameArb),
  fc.tuple(fc.constant("/tours/0/title"), fc.string({ minLength: 1, maxLength: 30 })),
  fc.tuple(fc.constant("/tours/0/minGroup"), fc.integer({ min: 1, max: 10 })),
  fc.tuple(fc.constant("/tours/0/maxGroup"), fc.integer({ min: 10, max: 30 })),
  fc.tuple(fc.constant("/tours/0/price"), fc.integer({ min: 0, max: 1000 })),
);

describe("export properties", () => {
  it("exports every approved, unchanged session, and the JSON is the record that was approved", () => {
    fc.assert(
      fc.property(configArb, (config) => {
        const approved = approvedSession(config);
        expect(JSON.parse(toJson(approved, schema))).toEqual(buildRecord(approved));
        expect(toMarkdown(approved, schema)).toContain(`\`${approved.approval?.hash}\``);
      }),
      { numRuns: 100 },
    );
  });

  it("refuses to export once any confirmed value differs from the approved one", () => {
    fc.assert(
      fc.property(configArb, changeArb, (config, [path, value]) => {
        const approved = approvedSession(config);
        const state = approved.fields[path];
        const old = state?.status === "confirmed" ? state.value : undefined;
        fc.pre(canonicalJson(old) !== canonicalJson(value));

        const tampered = tamper(approved, path, value);
        expect(exportCode(() => toJson(tampered, schema))).toBe("changed-since-approval");
        expect(exportCode(() => toMarkdown(tampered, schema))).toBe("changed-since-approval");
      }),
      { numRuns: 200 },
    );
  });

  it("refuses to export after any edit made through a transition", () => {
    fc.assert(
      fc.property(configArb, changeArb, (config, [path, value]) => {
        const edited = change(approvedSession(config), path, value, src("edited"));
        expect(exportCode(() => toJson(edited, schema))).toBe("not-approved");
        expect(exportCode(() => toMarkdown(edited, schema))).toBe("not-approved");
      }),
      { numRuns: 100 },
    );
  });
});
