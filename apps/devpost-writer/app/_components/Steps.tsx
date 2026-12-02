import Link from "next/link";
import { COPY } from "../../src/web/copy.js";

export type Screen = "sources" | "interview" | "review";

interface Props {
  screen: Screen;
  /** An interview exists, so its screen can be opened. */
  hasSession: boolean;
  /** The interview is complete, so the review can be opened. */
  canReview: boolean;
}

/** The three steps, in order. The current one is marked for screen readers and by its style. */
export function Steps({ screen, hasSession, canReview }: Props) {
  const steps: { id: Screen; href: string; label: string; open: boolean }[] = [
    { id: "sources", href: "/", label: COPY.stepSources, open: true },
    { id: "interview", href: "/interview", label: COPY.stepInterview, open: hasSession },
    { id: "review", href: "/review", label: COPY.stepReview, open: canReview },
  ];
  return (
    <nav className="steps" aria-label={COPY.stepsLabel}>
      <ol>
        {steps.map((step, index) => (
          <li key={step.id}>
            {step.id === screen ? (
              <span className="step current" aria-current="step">
                <span className="step-number">{index + 1}</span>
                {step.label}
              </span>
            ) : step.open ? (
              <Link className="step" href={step.href}>
                <span className="step-number">{index + 1}</span>
                {step.label}
              </Link>
            ) : (
              <span className="step off">
                <span className="step-number">{index + 1}</span>
                {step.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
