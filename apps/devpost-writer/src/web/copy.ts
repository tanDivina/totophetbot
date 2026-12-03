import type { ApiErrorCode } from "./api.js";

// Fixed words of the web skin. The interview questions come from the schema hints, the rules
// and the repo come from the person, and the story comes from the model. English only.
// test/web-copy.test.ts checks that no text here contains an em dash.

export const COPY = {
  appName: "Devpost story writer",
  loading: "Loading",
  privacyNote:
    "Your answers stay in this browser. The server keeps nothing. Your repo files and answers go to the AI model only to read replies and write the draft.",
  startOver: "Start over",
  startOverConfirm: "Yes, delete everything and start over",
  startOverCancel: "Keep my work",
  discardedNote: "A saved interview from an older version of the form was removed.",
  storageBlocked: "Your browser would not save this interview. Keep this tab open until you have exported your story.",

  // Steps
  stepsLabel: "Steps",
  stepSources: "Sources",
  stepInterview: "Interview",
  stepReview: "Review",

  // Sources
  sourcesTitle: "Start with your sources",
  sourcesIntro:
    "Give me your public GitHub repo and the hackathon rules. I read them first, so I only ask about what is still missing. You can leave either one blank.",
  heroAlt: "Paper collage of a builder at a laptop late at night, with a paper checklist beside them.",
  repoLabel: "GitHub repo link",
  repoHint: "A public repo, for example https://github.com/owner/repo",
  rulesLabel: "Hackathon rules",
  rulesPaste: "Paste text",
  rulesUrl: "Devpost link",
  rulesTextLabel: "Rules text",
  rulesTextHint: "Pasting the rules page always works, so this is the best way. Headings help me split it into sections.",
  rulesUrlLabel: "Link to the rules",
  rulesUrlHint:
    "A page on devpost.com. Devpost often blocks automatic reading. If it does, paste the text instead. Other sites cannot be read.",
  readSources: "Read my sources",
  startWithout: "Start without sources",
  reading: "Reading",
  readingNote: "This can take up to a minute.",
  resultsTitle: "What I found",
  continueInterview: "Go to the interview",
  inProgressTitle: "You have an interview in progress",
  inProgressNote: "Reading sources again starts a new interview and removes the answers you gave.",
  resume: "Continue where I stopped",

  // Interview
  progress: (done: number, total: number) => `${done} of ${total} required answers`,
  questionsHeading: "Questions",
  replyLabel: "Your answer",
  replyHint: "Answer in your own words. You can answer one, two or all of the questions in one message.",
  send: "Send",
  sending: "Sending",
  skip: "Skip",
  skipped: "Skipped",
  confirmYes: "Yes, that is right",
  confirmOrType: "Or type the right answer below.",
  confirmFrom: (from: string) => `Found in ${from}`,
  confirmAssumption: (text: string) => `Assumption: ${text}`,
  conflictEarlier: "Your earlier answer",
  conflictLater: "Your newer answer",
  currentAnswer: (value: string) => `Your earlier answer: ${value}`,
  examplePrefix: "For example:",
  optionalIntro: "These are optional. Answer what you can, or skip them.",
  checklistIntro: "The rules check these items, and I do not have an answer yet. Answer if you can.",
  nothingToAdd: "Nothing to add here",
  answersSoFar: (count: number) => `Your answers so far (${count})`,
  change: "Change",
  changeFor: (label: string) => `Change ${label}`,
  couldNotRead: "I could not read that reply. Please try again, in other words if you can.",
  nothingFound: "I did not find an answer to the questions in that reply. Try again, or skip the question.",

  // Review
  reviewTitle: "Check your answers",
  reviewIntro: "This is everything I have. Fix anything that is wrong, then approve it. I write the story only from approved answers.",
  approve: "Approve my answers",
  approvedTitle: "Your answers are approved",
  approvedIntro: "Now I can write the story draft. Any change to an answer takes the approval back.",
  approvedChangeNote: "If you change an answer, you approve again before you export.",
  skippedValue: "Skipped",

  // Checklist
  checklistTitle: "Rules checklist",
  checklistNone: "There is no checklist because no rules were read. Add the rules on the first screen to get one.",
  checklistFailed: "I could not turn the rules into a checklist, so there is none.",
  checklistNote: "Built by code from your confirmed answers and your repo. I never decide a status by guessing.",
  statusMet: "Met",
  statusMissing: "Missing",
  statusUnknown: "Unknown",
  quoteFrom: (document: string) => `From ${document}`,

  // Draft
  draftTitle: "Story draft",
  draftIntro: "I write the story from your approved answers only. I check it for numbers, links and names that are not in your answers.",
  draftWrite: "Write my story draft",
  draftWriting: "Writing",
  draftRewrite: "Write it again",
  draftRewriteConfirm: "Yes, replace my edits",
  draftEdit: "Edit the draft",
  draftSave: "Save and check again",
  draftCancel: "Cancel",
  draftLabel: "Story text",
  draftClean: "Nothing in the draft looks invented.",
  flagsTitle: "Check these before you export",
  flagsIntro: "These are not in your approved answers. Edit the draft, or keep the item if it is true.",
  flagKeep: "Keep it",
  flagKept: "Kept",
  flagMark: " (not found in your answers)",
  flagsLeft: (n: number) => (n === 1 ? "1 item still needs a look." : `${n} items still need a look.`),

  // Export
  exportTitle: "Export",
  exportHeld: "The story Markdown is held back until you have looked at every flagged item.",
  exportDraftUse: (used: number) =>
    used === 0
      ? "The Markdown uses your confirmed answers. No text from a story draft is in it."
      : `${used} ${used === 1 ? "section" : "sections"} of the Markdown use your draft. The other sections use your confirmed answers.`,
  exportMarkdownTitle: "Devpost story (Markdown)",
  exportMarkdownNote: "In Devpost section order, ready to paste.",
  exportChecklistTitle: "Rules checklist (Markdown)",
  exportChecklistNote: "A table of every requirement with its status and evidence.",
  exportJsonTitle: "Approved record (JSON)",
  exportJsonNote: "Your confirmed answers only, as they were approved.",
  exportBlocked: "The answers changed after you approved them, so there is nothing to export. Approve them again.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Your browser would not copy. Use Download instead.",
  download: "Download",
  preview: "Preview",

  // Errors, by the code the server route returns
  errorMissingCredentials: "The AI model is not set up on the server yet. The server needs model credentials in its environment.",
  errorBadRequest: "The request was not accepted. Please try again.",
  errorSession: "Your saved interview does not fit this version of the form. Start over to continue.",
  errorNotApproved: "The draft needs approved answers. Approve them again and retry.",
  errorModel: "I could not reach the AI model. Check the model credentials and access on the server, then try again.",
  errorRateLimited: "That is a lot of requests in a short time. Please wait a moment and try again.",
  errorTooManyTurns:
    "This interview has reached the length we allow in one session. Please review and export what you have, or start over.",
  errorNetwork: "I could not reach the app server. Check your connection and try again.",
  errorTryAgain: "Something went wrong. Please try again.",

  // Sources messages
  repoReadFailedServer: "I could not read the repo because the app server did not answer. We will do the interview without it.",
  rulesReadFailedServer: "I could not read the rules because the app server did not answer.",
  rulesEmpty: "I found no text in the rules. Paste the rules page, with its headings.",
  checklistNoCredentials: "I could not build the checklist because the AI model is not set up on the server.",
  checklistModelFailed: "I could not build the checklist because the AI model did not answer.",
  prefillModelFailed: "I could not pre-fill answers from your sources, so I will ask everything in the interview.",
  prefillNothing: "I found no answers in your sources, so I will ask everything in the interview.",
} as const;

/** Plain words for an error code from a route. */
export function apiErrorText(code: ApiErrorCode): string {
  switch (code) {
    case "missing-credentials":
      return COPY.errorMissingCredentials;
    case "bad-request":
      return COPY.errorBadRequest;
    case "invalid-session":
    case "schema-mismatch":
      return COPY.errorSession;
    case "not-approved":
      return COPY.errorNotApproved;
    case "model-unavailable":
      return COPY.errorModel;
    case "rate-limited":
      return COPY.errorRateLimited;
    case "too-many-turns":
      return COPY.errorTooManyTurns;
    case "network":
      return COPY.errorNetwork;
    case "internal":
      return COPY.errorTryAgain;
  }
}
