// Request limits shared by the server route and the answer box. A file of its own, so the browser
// bundle does not pull in the turn code.

/** Largest request the route accepts. A recipe with many ingredients is well under this. */
export const MAX_SESSION_CHARS = 1_000_000;
export const MAX_REPLY_CHARS = 4_000;
