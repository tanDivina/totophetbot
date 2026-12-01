import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SKELETON_NAME } from "../src/index.js";

describe("workspace setup", () => {
  it("imports the skeleton entry point", () => {
    expect(SKELETON_NAME).toBe("@totophetbot/skeleton");
  });

  it("runs fast-check properties", () => {
    fc.assert(
      fc.property(fc.array(fc.integer()), (xs) => {
        return [...xs].reverse().reverse().join(",") === xs.join(",");
      }),
    );
  });
});
