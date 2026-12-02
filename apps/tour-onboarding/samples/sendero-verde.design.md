# Sendero Verde Tours sample: design notes

`sendero-verde.data.json` is the answer set. It validates against `schema.json`.

- Tour 1 ("Sunrise walk to the waterfall") is answered in English.
- Tour 2 ("Tarde de café en la finca") is answered in Spanish. Free text stays in the language the person used.
- Tour 2 skips the optional fitness question, so `fitnessNotes` is absent. Absent means skipped, never null.
- The schema has no website field. The example.com website is part of the `contact` string.
- Phone `+593 99 000 0000` is a clearly fake number. Email and website use example.com.
