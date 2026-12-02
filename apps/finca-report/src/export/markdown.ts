import type { LoadedSchema, Session } from "@totophetbot/skeleton";
import { LABELS, formatNumber, languageOf, oneLine, type Lang } from "../labels.js";
import {
  capitalize,
  harvestText,
  harvestTotalTexts,
  inputText,
  pestText,
  sentences,
  titleText,
  totalHoursText,
  workText,
} from "./format.js";
import { approvedRecord } from "./guard.js";
import { readReport, type PlotData, type ReportData } from "./report.js";

const defined = <T>(value: T | undefined): value is T => value !== undefined;

const bullets = (items: readonly string[]): string[] => items.map((item) => `- ${oneLine(item)}`);

/** A value inside a table cell: one line, and no pipe that would end the cell. */
const cell = (value: string | undefined): string => (value === undefined ? "" : oneLine(value).replace(/\|/g, "\\|"));

/** One plot: a heading and a bullet per confirmed fact. No blank line at the end. */
function plotLines(plot: PlotData, position: number, lang: Lang): string[] {
  const l = LABELS[lang];
  const out: string[] = [`### ${plot.name === undefined ? l.plotFallback(position) : oneLine(plot.name)}`];
  const facts: string[] = [];
  const work = workText(plot, lang);
  if (work !== undefined) facts.push(`- ${l.work}: ${work}`);
  if (plot.workNotes !== undefined) facts.push(`- ${l.notes}: ${oneLine(plot.workNotes)}`);
  for (const harvest of plot.harvest) {
    const text = harvestText(harvest, lang);
    if (text !== undefined) facts.push(`- ${l.harvest}: ${text}`);
  }
  return facts.length === 0 ? out : [...out, "", ...facts];
}

/** A section is its heading, a blank line, its lines and a blank line. No lines, no section. */
function section(heading: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [`## ${heading}`, "", ...lines, ""];
}

/**
 * The dated field report as Markdown, built from the approved record by a template.
 *
 * A line is printed only when its field exists in the record, and a section with no lines is
 * left out with its heading. Values are the person's own words and are not translated. The date
 * comes from `reportDate`, never from the clock.
 */
export function markdownForReport(data: ReportData, lang: Lang): string {
  const l = LABELS[lang];
  const out: string[] = [`# ${titleText(data, lang)}`, ""];

  const weather = sentences([
    data.weather.summary === undefined ? undefined : capitalize(l.weather[data.weather.summary]),
    data.weather.notes === undefined ? undefined : oneLine(data.weather.notes),
  ]);
  out.push(...section(l.weatherHeading, weather === undefined ? [] : [weather]));

  // One block per plot, a blank line between blocks.
  const plotBlocks = data.plots.map((plot, i) => plotLines(plot, i + 1, lang));
  out.push(...section(l.plotsHeading, plotBlocks.flatMap((block, i) => (i === 0 ? block : ["", ...block]))));

  out.push(...section(l.pestsHeading, bullets(data.pests.map((pest) => pestText(pest, lang, true)).filter(defined))));

  const rows = data.workers.map(
    (w) => `| ${cell(w.name)} | ${w.hours === undefined ? "" : formatNumber(w.hours, lang)} |`,
  );
  out.push(...section(l.workersHeading, rows.length === 0 ? [] : [`| ${l.person} | ${l.hours} |`, "|---|---|", ...rows]));

  out.push(...section(l.inputsHeading, bullets(data.inputs.map((input) => inputText(input, lang)).filter(defined))));
  out.push(...section(l.problemsHeading, bullets(data.problems)));
  out.push(...section(l.nextActionsHeading, bullets(data.nextActions)));

  const hours = totalHoursText(data, lang);
  out.push(
    ...section(l.dayTotalsHeading, [
      ...(hours === undefined ? [] : [`- ${l.totalHours}: ${hours}`]),
      ...harvestTotalTexts(data, lang).map((text) => `- ${l.harvest}: ${text}`),
    ]),
  );

  return out.join("\n").trimEnd() + "\n";
}

/** The dated Markdown report of an approved session. Throws `ExportError` otherwise. */
export function exportMarkdown(
  session: Session,
  schema: LoadedSchema,
  lang: Lang = languageOf(session.language),
): string {
  return markdownForReport(readReport(approvedRecord(session, schema)), lang);
}
