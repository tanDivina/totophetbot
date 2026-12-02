import { isIsoDate } from "../labels.js";

// Dates of the web skin. The device date is read once per action by the page and passed in, so
// everything here is pure and tests need no clock.

/** The device's own calendar day as `YYYY-MM-DD`. Local time, so late evening is still today. */
export function localIsoDate(now: Date): string {
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** A real `YYYY-MM-DD` date that is not after `today`. A report cannot be about a future day. */
export function isReportableDate(date: string, today: string): boolean {
  return isIsoDate(date) && isIsoDate(today) && date <= today;
}
