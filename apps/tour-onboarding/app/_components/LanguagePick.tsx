import type { Lang } from "../../src/labels.js";
import { STRINGS } from "../../src/web/strings.js";
import { Hero } from "./Hero";

interface Props {
  onPick: (lang: Lang) => void;
}

/** The first screen. It speaks both languages, because the person has not chosen yet. */
export function LanguagePick({ onPick }: Props) {
  return (
    <section className="pick" aria-labelledby="pick-title">
      <Hero />
      <h1 className="page-title" id="pick-title">
        {STRINGS.en.pickTitle}
        <span className="page-title-alt" lang="es">
          {STRINGS.es.pickTitle}
        </span>
      </h1>
      <p className="lead">{STRINGS.en.pickIntro}</p>
      <p className="lead" lang="es">
        {STRINGS.es.pickIntro}
      </p>
      <div className="pick-buttons">
        <button type="button" className="button primary big" lang="en" onClick={() => onPick("en")}>
          {STRINGS.en.pickEnglish}
        </button>
        <button type="button" className="button primary big" lang="es" onClick={() => onPick("es")}>
          {STRINGS.es.pickSpanish}
        </button>
      </div>
      <p className="small muted">{STRINGS.en.privacyNote}</p>
      <p className="small muted" lang="es">
        {STRINGS.es.privacyNote}
      </p>
    </section>
  );
}
