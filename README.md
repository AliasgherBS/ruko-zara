# Ruko Zara

**Read it before you say yes.**

Before you sign, buy, accept or reply, drop the document into Ruko Zara. It shows what the document says, what it leaves out, and what to ask, with the exact line behind every flag.

Built for the Banao Express (17 to 20 December 2026) by team Aalo'es.

## What it does

1. **Share**: a PDF, a screenshot or photo, or pasted text (an offer letter, a bill, a rental agreement, a forwarded message).
2. **Understand**: it works out what kind of decision this is and reads the terms that matter for that kind of decision.
3. **Check**: every quote the model returns is searched for in your document by code. Anything it can't find is never shown as a fact.
4. **Explain**: a decision report with what we found, key risks, missing information and questions you can send as written.
5. **Decide**: confirm, edit or dismiss any finding. Ruko Zara never decides, signs, pays or replies for you.

## How it works

```
INGEST → NORMALISE → EXTRACT → RESOLVE → ANALYSE → VERIFY → REPORT
          (code)      (model)    (code)    (model)   (model)   (code)
```

- **Extract** (model, temperature 0) reads one document and returns typed facts, each with a verbatim quote. Terms the checklist expects but the document doesn't contain come back as `not_stated`.
- **Resolve** (code) runs `ground()` on every quote against the stored text, with a strict fuzzy fallback for scan errors (`lib/ground.ts`). Money, schedules and durations are parsed by code, and derived values such as annual pay and weekly hours are computed and labelled as derived (`lib/parse.ts`). When the model says a term is missing but code finds the word in the document, the row says so instead of calling it missing.
- **Analyse** (model) sees only the checked facts, never the document, so instructions hidden in a document don't reach it. Every finding must cite at least one fact id, or it is dropped.
- **Verify** (model, adversarial) checks each finding against its own quotes. Overstated findings are softened, unsupported ones are moved to a collapsed "unverified" group, and miscited ones are removed.
- **Report** (code) orders by severity and enforces calibrated language: no "scam", "fraud", "you should" or "safe to sign".

Model calls go through one adapter (`lib/model.ts`) with a validate-and-retry loop. The last retry goes to a second provider. Every attempt is logged and shown under "How this was checked".

## Also in the box

- **Compare two offers:** drop in two documents and get a side-by-side table, with differences and gaps highlighted.
- **Ask about the document:** answers come only from the checked facts, with citations, and it says so when the document doesn't answer.
- **Voice:** dictate with the browser's own speech recognition. If `GROQ_API_KEY` is set, browsers without it can record a voice note that Whisper transcribes.
- **Share what it caught:** one tap shares or copies a short summary. Reports also print to PDF.

## Guardrails

- Every model endpoint only accepts requests from the app's own pages (Origin and Sec-Fetch-Site checks).
- Inputs are validated with zod: at most 3 documents and 60,000 characters per review, 4 images per read, 300-character questions.
- Per-IP limits per minute and per hour, a cap on concurrent model calls per instance, and a daily ceiling (`RZ_DAILY_LIMIT`).
- These limits live in memory, so they reset when a new server instance starts. The hard stop is the monthly budget on the model provider's dashboard.
- Ask can't be used as a general chatbot: it only receives the report's checked facts and refuses anything else.

## Privacy

- PDFs are read in the browser with pdf.js. Only the text is sent for analysis. Images are sent once to be read, then discarded.
- Nothing is stored on a server. Reports are saved in the browser on your device, and can be deleted from the report page.
- Document text is never written to server logs.

## Run it

```bash
npm install
npx vercel link                 # pick the team, then the ruko-zara project
npx vercel env pull .env.local  # writes OPENAI_API_KEY and OPENROUTER_API_KEY locally
npm run dev                     # http://localhost:3000
RZ_FIXTURES=1 npm run dev   # local UI work with canned replies for the bundled sample letter only
npm test           # grounding and parsing tests
npm run build      # before pushing
```

Any one of the keys in the table below is enough. Without the Vercel CLI, copy `.env.example`
to `.env.local` and paste a key in yourself. `RZ_FIXTURES=1` needs no key at all.

### Model keys

The server picks a provider from its environment variables, in this order:

| Variable | Provider | Default models |
|---|---|---|
| `OPENAI_API_KEY` | OpenAI | gpt-6.1-terra for Extract and Analyse, gpt-6-luna for the rest (reasoning effort none) |
| `OPENROUTER_API_KEY` | OpenRouter | openai/gpt-5-mini, falling back to google/gemini-2.5-flash |
| neither | Vercel AI Gateway | google/gemini-3-flash, falling back to openai/gpt-5-mini |

Override with `RZ_MODEL` and `RZ_FALLBACK_MODEL`. Every call has an output-token cap, and `RZ_DAILY_LIMIT` (default 40) caps reviews per day so a shared link can't drain a small balance. Keys stay on the server and are never sent to the browser.

## Samples

`public/samples/offer-letter.pdf` is a fictional offer letter used for the demo. It deliberately has no overtime clause.
