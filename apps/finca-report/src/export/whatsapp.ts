import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { LABELS, languageOf, oneLine, type Lang } from "../labels.js";
import {
  harvestText,
  harvestTotalTexts,
  inputText,
  pestText,
  titleText,
  totalHoursText,
  workText,
} from "./format.js";
import { approvedRecord } from "./guard.js";
import { readReport, type PlotData, type ReportData } from "./report.js";

const defined = <T>(value: T | undefined): value is T => value !== undefined;

const list = (heading: string, items: readonly string[]): string[] =>
  items.length === 0 ? [] : [heading, ...items.map((item) => `- ${oneLine(item)}`)];

function plotBlock(plot: PlotData, position: number, lang: Lang): string[] {
  const l = LABELS[lang];
  const out: string[] = [plot.name === undefined ? l.plotFallback(position) : oneLine(plot.name)];
  const work = workText(plot, lang);
  if (work !== undefined) out.push(`${l.work}: ${work}`);
  for (const harvest of plot.harvest) {
    const text = harvestText(harvest, lang);
    if (text !== undefined) out.push(`${l.harvest}: ${text}`);
  }
  return out;
}

/**
 * A short plain text for a chat, built from the approved record by a template.
 *
 * It holds the date, weather, one block per plot (work and harvest), pests, inputs, the day
 * totals, problems and next actions. It leaves out the free-text notes and the worker names, to
 * stay short and because names are personal data that the person did not choose to share in a
 * chat. The full report keeps them. The template adds no Markdown characters.
 */
export function whatsAppForReport(data: ReportData, lang: Lang): string {
  const l = LABELS[lang];
  const blocks: string[][] = [[titleText(data, lang)]];

  if (data.weather.summary !== undefined) blocks.push([`${l.weatherHeading}: ${l.weather[data.weather.summary]}`]);
  data.plots.forEach((plot, i) => blocks.push(plotBlock(plot, i + 1, lang)));

  blocks.push(list(l.pestsHeading, data.pests.map((pest) => pestText(pest, lang, false)).filter(defined)));
  blocks.push(list(l.inputsHeading, data.inputs.map((input) => inputText(input, lang)).filter(defined)));

  const hours = totalHoursText(data, lang);
  const totals = [
    ...(hours === undefined ? [] : [`${l.totalHours}: ${hours}`]),
    ...harvestTotalTexts(data, lang).map((text) => `${l.harvest}: ${text}`),
  ];
  if (totals.length > 0) blocks.push([l.dayTotalsHeading, ...totals]);

  blocks.push(list(l.problemsHeading, data.problems));
  blocks.push(list(l.nextActionsHeading, data.nextActions));

  return (
    blocks
      .filter((block) => block.length > 0)
      .map((block) => block.join("\n"))
      .join("\n\n") + "\n"
  );
}

/** The short WhatsApp text of an approved session. Throws `ExportError` otherwise. */
export function exportWhatsApp(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): string {
  return whatsAppForReport(readReport(approvedRecord(session, schema)), lang);
}
