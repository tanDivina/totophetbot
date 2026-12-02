import { describe, expect, it } from "vitest";
import { isReportableDate, localIsoDate } from "../src/web/dates.js";

describe("localIsoDate", () => {
  it("writes the device calendar day as YYYY-MM-DD", () => {
    expect(localIsoDate(new Date(2026, 2, 14, 9, 30))).toBe("2026-03-14");
  });

  it("keeps the local day late in the evening, whatever the UTC day is", () => {
    expect(localIsoDate(new Date(2026, 11, 31, 23, 59, 59))).toBe("2026-12-31");
    expect(localIsoDate(new Date(2026, 0, 1, 0, 0, 1))).toBe("2026-01-01");
  });

  it("pads month and day", () => {
    expect(localIsoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("isReportableDate", () => {
  it("accepts today and earlier days", () => {
    expect(isReportableDate("2026-03-14", "2026-03-14")).toBe(true);
    expect(isReportableDate("2026-03-13", "2026-03-14")).toBe(true);
    expect(isReportableDate("2025-12-31", "2026-03-14")).toBe(true);
  });

  it("refuses a future day", () => {
    expect(isReportableDate("2026-03-15", "2026-03-14")).toBe(false);
  });

  it("refuses text that is not a real date", () => {
    for (const bad of ["", "ayer", "2026-02-30", "2026-3-4", "14/03/2026"]) {
      expect(isReportableDate(bad, "2026-03-14"), bad).toBe(false);
    }
  });
});
