"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Lang } from "../../src/labels.js";
import { isReportableDate, localIsoDate } from "../../src/web/dates.js";
import { STRINGS } from "../../src/web/strings.js";
import { Hero } from "./Hero";

interface Props {
  onStart: (lang: Lang, date: string) => void;
}

/**
 * The first screen: the language of the questions and the day of the report. Spanish comes first
 * and is the default. The day starts as the device date and can be set to an earlier day. It is
 * only a proposal: the first question asks the person to confirm it.
 */
export function StartScreen({ onStart }: Props) {
  const [lang, setLang] = useState<Lang>("es");
  // The device date is read after the page loads, so the server and the browser render the same.
  const [today, setToday] = useState<string | undefined>(undefined);
  const [date, setDate] = useState("");
  const t = STRINGS[lang];

  useEffect(() => {
    const now = localIsoDate(new Date());
    setToday(now);
    setDate(now);
  }, []);

  const ready = today !== undefined && isReportableDate(date, today);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (ready) onStart(lang, date);
  }

  return (
    <form className="start" onSubmit={submit} aria-labelledby="start-title">
      <Hero />
      <h1 className="page-title" id="start-title" lang={lang}>
        {t.startTitle}
      </h1>
      <p className="lead" lang={lang}>
        {t.startIntro}
      </p>

      <fieldset className="field">
        <legend className="field-label" lang={lang}>
          {t.startLanguageLabel}
        </legend>
        <div className="pick-buttons">
          {(["es", "en"] as const).map((option) => (
            <button
              type="button"
              key={option}
              className={`button big ${option === lang ? "primary" : "secondary"}`}
              aria-pressed={option === lang}
              lang={option}
              onClick={() => setLang(option)}
            >
              {option === "es" ? "Español" : "English"}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label className="field-label" htmlFor="report-date" lang={lang}>
          {t.startDateLabel}
        </label>
        <input
          id="report-date"
          className="date-input"
          type="date"
          value={date}
          max={today}
          required
          lang={lang}
          onChange={(event) => setDate(event.target.value)}
          aria-describedby="report-date-help"
        />
        <p className="small muted" id="report-date-help" lang={lang}>
          {t.startDateHelp}
        </p>
      </div>

      <button type="submit" className="button primary big wide" disabled={!ready} lang={lang}>
        {t.startButton}
      </button>

      <p className="small muted" lang={lang}>
        {t.privacyNote}
      </p>
    </form>
  );
}
