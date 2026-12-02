import { loadSchema } from "../../src/schema/index.js";
import { answer, checkRecord, createSession, skip, type Session, type Source } from "../../src/session/index.js";
import { approveSession } from "../../src/summary/index.js";
import { tourSchema } from "./tour-schema.js";

/** Shared by the summary and export tests: a session that is ready for approval, and an approved one. */
export const schema = loadSchema(tourSchema());

export const src = (quote: string): Source => ({ kind: "reply", turn: 0, quote });

export const APPROVED_AT = "2026-12-01T00:00:00.000Z";

export interface TourConfig {
  name: string;
  title: string;
  minGroup: number;
  maxGroup: number;
  /** null: the optional price is never answered. */
  price: number | null;
  /** true: the optional contactPhone is skipped; false: it stays empty. */
  skipPhone: boolean;
}

export const baseConfig: TourConfig = {
  name: "Casa del Sol",
  title: "Sunrise hike",
  minGroup: 2,
  maxGroup: 8,
  price: 40,
  skipPhone: false,
};

/** Every required field confirmed, step "approval" (the result of `checkRecord`). */
export function readySession(config: TourConfig = baseConfig): Session {
  let s = createSession(schema, { language: "en" });
  s = answer(s, "/name", config.name, src(config.name));
  s = answer(s, "/tours/0/title", config.title, src(config.title));
  s = answer(s, "/tours/0/minGroup", config.minGroup, src(String(config.minGroup)));
  s = answer(s, "/tours/0/maxGroup", config.maxGroup, src(String(config.maxGroup)));
  if (config.price !== null) s = answer(s, "/tours/0/price", config.price, src(String(config.price)));
  if (config.skipPhone) s = skip(s, "/contactPhone");
  const checked = checkRecord(s, schema);
  if (checked.step !== "approval") throw new Error("test helper: the session is not ready for approval");
  return checked;
}

export function approvedSession(config: TourConfig = baseConfig): Session {
  return approveSession(readySession(config), schema, APPROVED_AT);
}
