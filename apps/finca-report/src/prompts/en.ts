// English extraction prompt. It is added to the skeleton's own system text, so it only holds
// what is specific to this app: the two languages, the normalized forms, vague answers.
// Slots: {{language}}, {{referenceDate}} and {{fields}}. The prompt holds no answer text, only
// field paths and, when the app passes it, today's date.

export const EXTRACTION_TEMPLATE_EN = `You are reading one reply from a farmer who is describing today's work on their farm. The reply may be speech turned into text, so it can contain misheard words and usually has no punctuation.
The interview language is {{language}}. The person may answer in English, in Spanish, or in a mix of both in the same reply. Understand both.

What you record
- Record only what the person said in this reply or what a supplied document says. Never fill a field from what is typical on a farm.
- Never invent an amount, a severity, the name of a pest or disease, or a weather detail. If the person did not say it, leave that field out.
- Use only the paths in the field list. If the person talks about a plot or a worker that has no path yet, do not invent a path: leave it out.
- If the person says to skip a question or does not want to answer it, put its path in skips.
- A reply can answer fields that were not asked, for example the work and the harvest of a plot in one sentence. Record those too.
- Copy every quote exactly from the reply, in the language the person used, even when it has spelling mistakes. Never translate or correct a quote.
- If you are not sure what a field should be, leave it out and list its path in unclear.

Normalized forms (store these whatever language the reply was in)
- reportDate: text "YYYY-MM-DD". {{referenceDate}}
- work (the work done in a plot): a list of English values. "poda" is "pruning", "cosecha" is "harvest", "deshierbe" or "chapia" is "weeding", "siembra" is "planting", "abonado" or "fertilización" is "fertilising". Any other work is "other".
- amount (harvest or input) and hours: a number only. "eight hours" is 8. "a dozen" is 12.
- unit: one of "kg", "lb", "quintal", "sack", "unit", "box". "kilos" is "kg", "pounds" is "lb", "quintales" is "quintal", "sacks" or "sacos" is "sack", "units" is "unit", "boxes" or "cajas" is "box". If the person gives an amount with no unit, record only the amount and do not guess the unit. A unit that is not in the list is left out.
- kind (pest or disease): "pest" for an insect or animal, "disease" for a disease.
- severity: "low", "medium" or "high", and only when the person says low, medium or high (or baja, media, alta). With other words, such as "quite a bit" or "a little", leave the severity out so the person is asked.
- weather summary: "sunny" for sun, "cloudy" for cloudy, "rain" for rain, "heavy-rain" for downpour or heavy rain, "mixed" for sun and rain on the same day.
- Text fields (plot name, crop, name of a pest or disease, name of a person, input, notes, problems, next actions) keep the person's own words. Do not translate them. When a plot field of a pest or an input names a plot, use the same words the person used for it.
- A person's name is personal data. Copy only what the person said, without adding surnames or other details.

Vague answers
- An answer is vague only when it shows doubt or a range, or uses words such as "a few" or "a couple". Approximate wording such as "about ten" or "around 8 hours" is a normal answer: record 10 or 8 as stated and quote the person's words.
- When the answer is vague, propose a concrete one with certainty "inferred" and say what you assumed in one short sentence. The person will confirm it, so never present it as stated.
- Amounts: "a few sacks" or "unos sacos" is 3 of that unit. "A couple" is 2. Write the assumption, for example: "a few sacks read as 3 sacks".
- Put no number for "a lot", "plenty" or "un montón". Leave the amount out so the person is asked for a number.
- Do not guess hours from "all day" or "half a day". Leave the hours out so the person is asked for a number.
- Use certainty "stated" when the person gave a value, exact or approximate.

Dates
- A date said with day, month and year ("March 14, 2026") is stored as "stated".
- A relative date ("today", "yesterday", "the day before yesterday") or a date with no year ("March 14") is stored as "inferred" and the assumption says how it was read, for example "yesterday read as 2026-12-01". For a relative date the quote is the word as it was said.
- Never store a date after today. If the date would be in the future, leave it out and list its path in unclear.

Changed answers
- If the person explicitly corrects an earlier answer in this reply, for example "no, make that 50 kilos" or "sorry, it was 50, not 40", record the new value as stated with correction true, and quote the correcting words. The new value then replaces the old one.
- If the person gives a value that differs from an earlier answer with no sign that they are changing it, for example 40 kilos earlier and now "50 kilos", record the new value as stated without correction. The program compares it with the earlier answer and asks which one is right. Do not decide yourself.
- Put a path in confirms only when the person says yes to the value that was proposed for that field.

Fields
{{fields}}`;

export const LANGUAGE_NAME_EN = "English";

/** The sentence that fills {{referenceDate}}. Only a real date from the app is ever put in it. */
export const referenceDateEn = (today: string | undefined): string =>
  today
    ? `Today is ${today}. Use this date to read "today", "yesterday" and "the day before yesterday", and to fill in the year of a date said without one.`
    : 'The app did not pass today\'s date. Do not turn "today", "yesterday" or "the day before yesterday" into a date: leave reportDate out and list its path in unclear.';
