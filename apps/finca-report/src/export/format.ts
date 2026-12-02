import { LABELS, formatDate, formatNumber, oneLine, type Lang, type Unit } from "../labels.js";
import type { HarvestData, InputData, PestData, PlotData, ReportData } from "./report.js";

// Small pure helpers shared by the Markdown and WhatsApp templates. Nothing here calls a model,
// reads the clock or writes a placeholder: a line exists only when its field exists.

/** Words the labels table does not carry. Report title without a date, and "of" in "40 kg of cacao". */
const PHRASES: Record<Lang, { title: string; of: string }> = {
  es: { title: "Informe de campo", of: "de" },
  en: { title: "Field report", of: "of" },
};

const defined = <T>(value: T | undefined): value is T => value !== undefined;

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "a" + "b" as "a. b", without doubling the full stop when "a" already ends a sentence. */
export function sentence(first: string, second: string): string {
  return /[.!?:]$/.test(first) ? `${first} ${second}` : `${first}. ${second}`;
}

/** Join parts as sentences. Returns undefined when no part is given. */
export function sentences(parts: readonly (string | undefined)[]): string | undefined {
  const present = parts.filter(defined);
  const [head, ...rest] = present;
  if (head === undefined) return undefined;
  return rest.reduce(sentence, head);
}

/** The report title. It carries the report date, never today's date. */
export function titleText(data: ReportData, lang: Lang): string {
  return data.reportDate === undefined
    ? PHRASES[lang].title
    : LABELS[lang].reportTitle(formatDate(data.reportDate, lang));
}

/** "40 kg" or "3 sacks". Without a unit (not possible in an approved record) only the number. */
export function amountText(amount: number | undefined, unit: Unit | undefined, lang: Lang): string | undefined {
  if (amount === undefined) return undefined;
  return unit === undefined ? formatNumber(amount, lang) : LABELS[lang].formatAmount(amount, unit);
}

/** "40 kg of cacao", "40 kg" or "cacao", from whatever of the three was confirmed. */
export function harvestText(harvest: HarvestData, lang: Lang): string | undefined {
  const amount = amountText(harvest.amount, harvest.unit, lang);
  const crop = harvest.crop === undefined ? undefined : oneLine(harvest.crop);
  if (amount !== undefined && crop !== undefined) return `${amount} ${PHRASES[lang].of} ${crop}`;
  return amount ?? crop;
}

export function workText(plot: PlotData, lang: Lang): string | undefined {
  return plot.work === undefined ? undefined : plot.work.map((w) => LABELS[lang].workTypes[w]).join(", ");
}

/** "monilia (disease) in upper plot. Severity: medium. Notes". Notes only when asked for. */
export function pestText(pest: PestData, lang: Lang, withNotes: boolean): string | undefined {
  const l = LABELS[lang];
  const kind = pest.kind === undefined ? undefined : l.pestKinds[pest.kind];
  const who =
    pest.name === undefined ? kind : kind === undefined ? oneLine(pest.name) : `${oneLine(pest.name)} (${kind})`;
  const where = pest.plot === undefined ? undefined : `${l.inPlot} ${oneLine(pest.plot)}`;
  const head = [who, where].filter(defined).join(" ");
  return sentences([
    head === "" ? undefined : head,
    pest.severity === undefined ? undefined : `${l.severity}: ${l.severities[pest.severity]}`,
    withNotes && pest.notes !== undefined ? oneLine(pest.notes) : undefined,
  ]);
}

/** "organic fertiliser: 2 sacks in river plot". */
export function inputText(input: InputData, lang: Lang): string | undefined {
  const l = LABELS[lang];
  const name = input.name === undefined ? undefined : oneLine(input.name);
  const rest = [
    amountText(input.amount, input.unit, lang),
    input.plot === undefined ? undefined : `${l.inPlot} ${oneLine(input.plot)}`,
  ]
    .filter(defined)
    .join(" ");
  if (name !== undefined && rest !== "") return `${name}: ${rest}`;
  return name ?? (rest === "" ? undefined : rest);
}

// ---------------------------------------------------------------- day totals

/** Sum of the confirmed hours, rounded to two decimals so the sum shows no float noise. */
export function totalHours(data: ReportData): number | undefined {
  const hours = data.workers.map((w) => w.hours).filter(defined);
  if (hours.length === 0) return undefined;
  return Math.round(hours.reduce((sum, h) => sum + h, 0) * 100) / 100;
}

export function totalHoursText(data: ReportData, lang: Lang): string | undefined {
  const total = totalHours(data);
  return total === undefined ? undefined : formatNumber(total, lang);
}

/**
 * One text per crop and unit, such as "90 kg of cacao". Amounts are added only when crop and
 * unit are the same: 40 kg and 2 sacks of cacao stay two lines, because the conversion differs
 * by crop and region. An entry without an amount and a unit adds nothing.
 */
export function harvestTotalTexts(data: ReportData, lang: Lang): string[] {
  const groups = new Map<string, { crop: string | undefined; unit: Unit; sum: number }>();
  for (const plot of data.plots) {
    for (const { crop, amount, unit } of plot.harvest) {
      if (amount === undefined || unit === undefined) continue;
      const name = crop === undefined ? undefined : oneLine(crop);
      const key = `${(name ?? "").toLowerCase()}\u0000${unit}`;
      const group = groups.get(key);
      if (group) group.sum += amount;
      else groups.set(key, { crop: name, unit, sum: amount });
    }
  }
  return [...groups.values()].map(({ crop, unit, sum }) => {
    const total = amountText(Math.round(sum * 100) / 100, unit, lang) as string;
    return crop === undefined ? total : `${total} ${PHRASES[lang].of} ${crop}`;
  });
}
