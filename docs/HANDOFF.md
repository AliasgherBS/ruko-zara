# Ruko Zara: handoff for Claude Code

**Read it before you say yes.** Ruko Zara reads a job offer, rental agreement, bill or forwarded message. It shows what the document says, what it leaves out, what to watch out for and what to ask, and every flag links to the exact line it came from.

Built Dec 19, 2026 in one Claude Duet session for the **Banao Express** hackathon (team Aalo'es). This file covers where everything lives, how the app works, what was decided along the way, what's left, and how to carry on in Claude Code.

> **Deadline:** Banao Express submissions close **Sunday, Dec 20, 2026 at 10 PM Pakistan time**. Submitting on the Banao dashboard needs the team code, so it's Ali's step. The fields to paste are in section 9.

---

## 1. Where everything lives

| What | Where | Notes |
|---|---|---|
| **Source code (the real copy)** | GitHub: https://github.com/AliasgherBS/ruko-zara (public, branch `main`) | Every change was committed and pushed. Latest commit `7cacd12`. |
| **Live app** | https://ruko-zara-psi.vercel.app | Vercel team "aliasgherbs-projects", project `ruko-zara`. Each push to `main` deploys to production. |
| **API keys** | Vercel → ruko-zara → Settings → Environment Variables | `OPENAI_API_KEY` and `OPENROUTER_API_KEY`, added by Ali. Not in the code or in this pack (see section 3). |
| **This handoff pack** | Claude Duet project files: `ruko-zara-handoff/` and `ruko-zara-handoff.zip` | Holds this guide, the transcript, the spec PDF, the code snapshot and the images. |
| **Build spec (the brief)** | `spec/RukoZara_Technical_Build_Spec.pdf` in this pack | The 8-page technical build spec Ali uploaded. It defined the pipeline, the stages and the report. |
| **Product brief** | Canva: https://www.canva.com/d/wbetvtX2JX1DzCV | Ali's earlier Ruko Zara product brief. Not used directly in the build. |
| **Images** | `images/` in this pack; the source is code in the repo | The favicon, Apple icon and share images are drawn by code (`app/icon.tsx`, `app/apple-icon.tsx`, `app/opengraph-image.tsx`, `app/twitter-image.tsx`), so the PNGs here are rendered copies. `logo.svg` is also in `public/`. |
| **Sample document** | `public/samples/offer-letter.pdf` in the repo | A fictional offer letter from "Saffron Grid Technologies" with no overtime clause on purpose. The sketchy message sample is text inside `components/Home.tsx`. |
| **Font for share images** | `assets/inter-latin-800-normal.woff` in the repo | Bundled because fetching Google Fonts at build time failed. |
| **Conversation** | `TRANSCRIPT.md` in this pack | Every message from the session, with pasted secrets removed. |
| **Organizers' rules** | Ali's Gmail, Team Banao mail of Dec 14 | Rules summary in section 9. The team code is in that mail and is deliberately not copied anywhere. |

The cloud computer that built the app gets wiped, so GitHub plus this pack are the copies that last.

---

## 2. Moving to Claude Code: step by step

You need Node.js 22 or newer, git, and Claude Code installed (`npm install -g @anthropic-ai/claude-code`).

```bash
# 1. Get the code
git clone https://github.com/AliasgherBS/ruko-zara.git
cd ruko-zara
npm install

# 2. Link the folder to the Vercel project and pull the keys into .env.local
npx vercel login
npx vercel link                 # pick team "aliasgherbs-projects", project "ruko-zara"
npx vercel env pull .env.local  # writes OPENAI_API_KEY and OPENROUTER_API_KEY locally

# 3. Check it runs
npm test          # 9 unit tests: grounding, money, schedules, wording
npm run dev       # http://localhost:3000, then press "Try a job offer"

# 4. Bring the context in, then start Claude Code in this folder
mkdir -p docs && cp /path/to/ruko-zara-handoff/HANDOFF.md docs/HANDOFF.md
cp /path/to/ruko-zara-handoff/CLAUDE.md ./CLAUDE.md
claude
```

**Open Claude Code in the `ruko-zara` folder,** the one with `package.json` in it. `CLAUDE.md` is read automatically at the start of every session and points Claude Code to `docs/HANDOFF.md`.

A good first message for Claude Code:

> Read docs/HANDOFF.md and AGENTS.md, then run npm test and npm run build. Tell me what you'd tackle first from the "What's left" list.

Notes:
- `.env*` is already in `.gitignore`, so `.env.local` stays off GitHub.
- `docs/HANDOFF.md` and `CLAUDE.md` are safe to commit: they hold no secrets. The repo is public, though, so leave `TRANSCRIPT.md` out of it.
- With `vercel link` done, `npx vercel` deploys a preview and `git push` to `main` deploys production.
- If you'd rather not use the Vercel CLI, copy `.env.example` to `.env.local` and paste the keys in yourself.

---

## 3. Keys and secrets

- **Where the keys are:** only in Vercel's environment variables, added by Ali. The code reads them on the server and never sends them to the browser.
- **Why they aren't in this pack:** Claude doesn't write API keys into files, even when asked. `vercel env pull .env.local` puts the same values on your own machine in one step, and they never pass through a chat or a shared folder.
- **`.env.example`** in this pack lists every variable the app reads, with blank values.
- **Rotate these:** during the session an OpenAI key, an OpenRouter key and Qonvo's full production `.env` (database passwords, JWT secret, OpenAI/Groq/Gemini keys, Polar tokens, SMTP password, Google OAuth secret) were pasted into the chat. The chat keeps them. None were used or copied, but they're worth replacing, and the Qonvo ones matter most.

| Variable | Needed? | What it does |
|---|---|---|
| `OPENAI_API_KEY` | Yes (main provider) | OpenAI: gpt-6.1-terra for Extract and Analyse, gpt-6-luna for everything else |
| `OPENROUTER_API_KEY` | Recommended | Backup provider; the last retry of every step goes here (openai/gpt-5-mini, then google/gemini-2.5-flash) |
| `RZ_DAILY_LIMIT` | Optional | Reviews allowed per day across the whole app (default 40) |
| `RZ_MODEL`, `RZ_FALLBACK_MODEL` | Optional | Force one model for every step, or for the backup |
| `GROQ_API_KEY` | Optional | Turns on server-side voice notes with Whisper for browsers without speech recognition. Not set; use a new key, not Qonvo's |
| `RZ_FIXTURES=1` | Dev only | Canned model replies for the sample letter, so UI work costs nothing. Ignored in production |
| `AI_GATEWAY_API_KEY` | Only without the two keys above | Vercel AI Gateway fallback |

---

## 4. Architecture

### Stack

- **Language:** TypeScript everywhere. There's no Python.
- **Framework:** Next.js 16 (App Router) with React 19. One project holds both the web pages and the server code.
- **"Backend":** there's no separate server or database. The server part is a few Next.js API routes in `app/api/`, which Vercel runs as serverless functions when a request comes in. That's where the AI calls happen, because keys must stay off the browser.
- **AI:** the Vercel AI SDK (`ai` v7 with `@ai-sdk/openai`) calls OpenAI directly, or OpenRouter through the same OpenAI-compatible client. Every model reply must match a zod schema.
- **PDF reading:** pdf.js (`pdfjs-dist`) runs in the browser, so the file itself never leaves the device. Only its text is sent.
- **Storage:** none on the server. Reports are saved in the browser's localStorage.
- **Hosting:** Vercel, deployed from GitHub on every push to `main`.
- **No UI library:** hand-written CSS in `app/globals.css` (cream, ink, blue and orange palette, Inter font, dot-grid background).

### The big picture

```mermaid
flowchart LR
  subgraph Browser["User's browser"]
    UI["Next.js pages<br/>Home · Progress · Report"]
    PDF["pdf.js<br/>reads the PDF locally"]
    LS[("localStorage<br/>saved reports")]
    MIC["Web Speech API<br/>dictation"]
  end
  subgraph Vercel["Vercel serverless functions (Node.js)"]
    G["Guard<br/>same-site · size · rate limits · daily cap"]
    A["/api/analyses<br/>the review pipeline"]
    T["/api/transcribe<br/>photos and scans to text"]
    Q["/api/ask<br/>questions about a report"]
    V["/api/voice<br/>optional Whisper"]
  end
  subgraph AI["Model providers"]
    OA["OpenAI<br/>gpt-6.1-terra · gpt-6-luna"]
    OR["OpenRouter (backup)<br/>gpt-5-mini · gemini-2.5-flash"]
    GQ["Groq Whisper<br/>only if GROQ_API_KEY"]
  end
  UI --> PDF
  UI -- "text, never the file" --> G
  MIC --> UI
  G --> A & T & Q & V
  A & T & Q --> OA
  A & T & Q -. "last retry" .-> OR
  V -.-> GQ
  A -- "streams stage progress, then the report" --> UI
  UI --> LS
```

### The review pipeline (`lib/pipeline.ts`)

Seven stages, as in the spec. The model never gets the last word: code sits between the AI steps and checks them.

```mermaid
flowchart TD
  I["1 · Ingest<br/>file, photo or pasted text"] --> N["2 · Normalise (code)<br/>pages and character offsets rebuilt on the server<br/>photos go through /api/transcribe first"]
  N --> C["Classify (luna)<br/>what kind of decision is this?"]
  C --> E["3 · Extract (terra)<br/>typed facts, each with a word-for-word quote<br/>checklist terms it can't find come back as not_stated"]
  E --> R["4 · Resolve (code)<br/>ground(): search the document for every quote; unfound quotes are dropped<br/>parse money, schedules, durations; compute yearly pay and weekly hours"]
  R --> AN["5 · Analyse (terra)<br/>sees ONLY the checked facts, never the document<br/>risks, gaps, questions; each must cite fact ids"]
  AN --> VE["6 · Verify (luna)<br/>challenges each finding against its own quotes<br/>supported · overstated (toned down) · unsupported (hidden) · miscited (removed)"]
  VE --> RP["7 · Report (code)<br/>calibrated wording, severity order, de-duplication,<br/>tidy questions, the 'look at this first' item"]
```

Why it's built this way:
- **Grounding:** a fact only appears if its quote is really in your document (`lib/ground.ts`: exact match first, then a strict fuzzy match for scan errors). That's the "exact line behind every flag" promise.
- **Prompt-injection defence:** Analyse never sees the document, only facts that passed grounding, so instructions hidden in a document can't steer the analysis.
- **Arithmetic by code, not AI:** `lib/parse.ts` handles PKR, Rs, ₨, lakh, monthly and yearly amounts, day ranges, times and durations. Computed values are labelled "worked out by Ruko Zara".
- **Calibrated language:** `lib/language.ts` softens "scam", "fraud", "fake", "illegal" and "you should", and drops "safe to sign" and "accept/reject the offer". Ruko Zara describes and flags; it never decides.

### How a model call works (`lib/model.ts`)

```mermaid
sequenceDiagram
  participant P as Pipeline step
  participant M as callStage()
  participant O as OpenAI
  participant R as OpenRouter
  P->>M: system prompt + input + zod schema
  M->>O: try 1 (terra or luna, reasoning effort "none", capped output)
  alt valid JSON matching the schema
    O-->>M: object
    M-->>P: data (attempt logged)
  else schema mismatch
    M->>O: try 2, with the validation errors added
  else model retired or unknown
    M->>R: skip straight to the backup
  end
  M->>R: try 3 (always the backup provider)
  R-->>M: object or failure
  M-->>P: data, or StageFailed with the provider's message
```

Every attempt (model, tokens, time, success) is logged and shown under "How this was checked" in the report. Output caps per step: Classify 1,500 tokens, Extract 8,000, Analyse 7,000, Verify 5,000, Ask 1,500, Normalise 8,000.

**Cost:** about 1.5 US cents and about 30 seconds per review on the current models (measured on Dec 19 with the sample offer letter).

### Guardrails (`lib/ratelimit.ts`, `lib/input.ts`)

| Check | Limit |
|---|---|
| Same-site only | Requests must come from the app's own page (Origin and Sec-Fetch-Site), so scripts on other sites can't use the API |
| Review | 2 a minute and 8 an hour per IP; 3 documents, 40 pages and 60,000 characters at most |
| Photo reading | 4 a minute and 16 an hour per IP; 4 images of up to 2.8 MB |
| Ask | 6 a minute and 30 an hour per IP; 300-character questions; answers only from the report's facts |
| Voice | 4 a minute and 20 an hour per IP; 5 MB |
| Whole app | `RZ_DAILY_LIMIT` reviews a day (default 40); at most 6 model calls at once per server instance |
| Headers | nosniff, no-referrer, frame-deny (`next.config.ts`) |

These limits live in memory, so they reset when Vercel starts a fresh instance. The hard money stop is the $4 monthly budget on the OpenAI project.

### Folder map

```
app/
  page.tsx               state machine: home → progress → report; reads #r=<id> to reopen a report
  layout.tsx             metadata, fonts, share-image tags
  globals.css            all styling, motion and print styles
  icon.tsx, apple-icon.tsx, opengraph-image.tsx, twitter-image.tsx   images drawn by code
  not-found.tsx
  api/analyses/route.ts  POST: runs the pipeline, streams NDJSON progress, returns the report
  api/transcribe/route.ts POST: photo or scanned page → text (vision model)
  api/ask/route.ts       POST: a question about one report, answered from its facts only
  api/voice/route.ts     GET: is Whisper on? POST: audio → text through Groq (only with GROQ_API_KEY)
components/
  Home.tsx               upload, paste, dictate, type picker, samples, saved reviews
  Progress.tsx           the seven stages with a live clock and timer
  Report.tsx             tally, facts, risks, gaps, questions, ask, receipts, compare, share
  Clock.tsx, Logo.tsx    the brand mark (a clock face with a raised palm)
lib/
  pipeline.ts            the seven-stage engine
  model.ts               provider choice, model per step, validate-and-retry
  prompts.ts             every system prompt
  schemas.ts             zod schemas for model replies
  checklists.ts          the terms each decision type should contain (job offer, rental, bill, ...)
  ground.ts              quote matching
  parse.ts               money, schedule and duration parsing
  language.ts            calibrated wording, question tidying
  ratelimit.ts, input.ts guardrails and input validation
  types.ts               the data model (Fact, Finding, Analysis, RunLog, ...)
  fixtures.ts            canned replies for RZ_FIXTURES=1
  client/pdf.ts          browser PDF reading (scanned pages become images)
  client/store.ts        localStorage save, list, delete
  client/voice.ts        dictation hook
tests/core.test.ts       node:test unit tests
public/samples/offer-letter.pdf, public/logo.svg
assets/inter-latin-800-normal.woff
AGENTS.md                Next.js 16 notes (the framework changed a lot; read before coding)
```

### Data model, briefly (`lib/types.ts`)

- **Source:** one uploaded document, with pages and character offsets.
- **Fact:** a key (for example `salary`), a label, the raw value, a status (`present`, `not_stated`, or unclear), evidence (the quote, page and offsets, and whether it matched exactly or fuzzily), and derived values with how they were computed.
- **Finding:** a category (`risk`, `contradiction`, `missing_info`, `question`), severity, the fact ids it cites, the verifier's verdict, and the user's status (confirmed, edited or dismissed).
- **Analysis:** the whole report: decision type, title, one-line verdict, sources, facts, findings and the run log.

---

## 5. How the session went

All times Pakistan time, Saturday Dec 19, 2026. The full conversation is in `TRANSCRIPT.md`.

1. **6:00 AM:** a morning brief turned Team Banao's Dec 14 mail into a submission checklist: name, one line, live link and a new public repo, due Sun Dec 20 at 10 PM.
2. **6:01 AM:** Ali sent the Ruko Zara Technical Build Spec and said "Work on this idea".
3. **6:12 AM:** the first build was done: upload, the seven-stage pipeline, grounding, parsing, the report, confirm/edit/dismiss, Ask, saved reports and a sample offer letter.
4. **6:17 AM:** Ali said "Repo and deploy". GitHub wouldn't let Claude create a repo, so Ali created `AliasgherBS/ruko-zara`, and the code was pushed (6:33 AM).
5. **6:20 to 7:18 AM:** Ali wanted to use their own OpenAI credit ($2.06, $4 monthly cap) and an OpenRouter key rather than Vercel credits. Ali pasted keys and a Qonvo `.env` into the chat. Claude didn't use or enter any of them and asked Ali to add the two keys in Vercel directly.
6. **8:38 AM:** Ali added `OPENAI_API_KEY` and `OPENROUTER_API_KEY` in Vercel. The project was created, its production link was made public, and the app went live (8:44 AM).
7. **8:49 AM:** both samples failed on the live link ("could not classify", "fact extraction failed"). Output caps were raised, provider errors were surfaced, a cross-provider fallback was added, and the prompts were sharpened (overtime wrongly shown as present, raw field names, fact ids leaking into text). Both samples then passed in a real browser (8:58 AM).
8. **9:10 AM:** Ali asked for a finished-product pass: test thoroughly, design audit, a fluid minimal UI, logo and favicon, guardrails and rate limits, the optional features, voice, and better copy. Delivered by 9:29 AM: new brand and copy, report redesign, compare, ask suggestions, share, save as PDF, voice, guardrails, and phone layout fixes, all tested live.
9. **8:12 PM:** a check-in found in Vercel's logs that OpenAI had retired `gpt-5-mini` on Dec 11, so every OpenAI call was failing and reviews only finished on the OpenRouter backup. The app was moved to gpt-6.1-terra and gpt-6-luna, and a retired model now skips straight to the backup. Retested live: about 30 seconds and 1.5 cents per review.
10. **Sun Dec 20, 1:47 AM:** Ali asked for this handoff to continue in Claude Code.

Commits, oldest first: `58d710e` grounding and pipeline · `7d05dfd` upload, progress and report · `a1897c5` pdf.js worker · `0b5db77` own keys · `f537d5e` daily cap 40 · `a4fc30a` provider errors and fallback · `3c831be` sharper extraction · `2eb8198` ask the real organisation · `72d525e` finished-product pass · `3615d4e` phone layout and tidy questions · `7cacd12` current OpenAI models.

---

## 6. Decisions and assumptions

- **No database or accounts.** Reports live in the browser, which keeps it private and simple, but reports don't follow you to another device and can't be shared by link. The share button shares a text summary.
- **The browser reads PDFs; only text goes to the server.** Scanned PDFs (pages without text) are turned into up to 4 page images and read by the vision model.
- **Pakistan first.** Money parsing understands PKR, Rs, ₨ and lakh, and the checklists and samples are written for Pakistani offers, rentals and bills. Other currencies parse, but the checklists aren't tuned for them.
- **The AI is never trusted alone.** Facts must be grounded in the document, numbers are computed by code, the analyst only sees checked facts, and a verifier challenges every flag.
- **No verdicts.** It never says "scam", "safe to sign" or "accept the offer". It describes, flags and suggests questions. The footer says it isn't a lawyer or financial adviser.
- **Cheap by design.** terra only for the two quality-critical steps, luna for the rest, reasoning effort "none", output caps, a daily cap, and the OpenAI budget as the hard stop.
- **Two providers.** OpenAI is the main one, and OpenRouter always gets the last retry, so one provider failing doesn't sink a review.
- **No UI library.** 21st.dev-style ideas (motion, cards, tally, chips) were done in plain CSS to keep the app small. No component libraries were installed.
- **No URL checking.** Pasting a link to fetch was left out on purpose: fetching outside pages would let a malicious page feed instructions into the app, and it opens server-side request risks.
- **Voice** uses the browser's own speech recognition (free). Server Whisper only turns on with a new `GROQ_API_KEY`.
- **The sample letter's acceptance date is Dec 18, 2026**, which has passed. It doesn't matter for the demo, but you could move it later.

---

## 7. What's left

**Before submitting (today):**
1. Submit on the Banao dashboard before 10 PM (section 9). It's Ali's step, because it needs the team code.
2. Optional but weighted by judges: a 60-second demo video, and the daily vlog clips.

**Tested on the new models (Dec 20, live, in a browser):**
3. ~~Photo and scanned-PDF reading.~~ Done. A tilted, warm, slightly blurred photo of page 1 of the
   sample offer was read correctly (employer, role, PKR 150,000/month, yearly figure computed), and the
   report carried the "read from an image, double-check numbers against the original" banner.
4. ~~Compare (two documents at once).~~ Done. The sample offer against a second, invented offer gave a
   13-row side-by-side with differing rows highlighted, gaps in orange, and 33 quotes matched.

**Known gaps and small issues:**
5. Rate limits are in memory per server instance. For a firm limit, add a Vercel Firewall rate-limit rule on `/api/*` (Vercel → ruko-zara → Firewall). Claude's attempt was refused by Vercel's API. Upstash Redis or Vercel KV would also work.
6. **Still open, and first in the queue.** `generateObject` is deprecated in AI SDK v7. The move to
   `generateText` with `output: Output.object({ schema })` was written and type-checked on Dec 20, then
   reverted unshipped: `OPENAI_API_KEY` and `OPENROUTER_API_KEY` exist only in Vercel's **Production**
   environment, so a preview deploy falls back to AI Gateway and fails, and `vercel env pull` writes
   `[SENSITIVE]` placeholders rather than the real values. There was no way to prove the new call works
   against either provider before production, and judging was hours away. To finish it: add the two keys
   to the Preview environment, redeploy a preview, run both samples there, then ship. See the note in
   `lib/model.ts`.
7. ~~Backup provider led with the retired `openai/gpt-5-mini`.~~ Fixed Dec 20: the OpenRouter backup now
   leads with `google/gemini-2.5-flash`, with gpt-5-mini kept as the last resort.
8. The same idea can show up as both a risk and a gap. A de-duplication rule covers the exact case; looser repeats still slip through sometimes.
9. ~~Severity was mild for scam-like messages (everything "medium").~~ Fixed Dec 20. The Verifier was
   demanding that the document prove its own consequence, so it toned down true findings. It now judges
   only whether the document says what the finding claims, and the Analyst rates identity, passcode,
   account and up-front-fee requests in a message as high. The sample message went from 2 flags, all
   medium, to 4 flags with 3 high, and every finding now passes the verifier cleanly.
10. ~~README's "Run it" said local runs need AI Gateway.~~ Fixed Dec 20.
10a. The Analyst and Verifier were leaking their own prompt wording into the report ("the supplied facts
   do not state notice during probation"). Fixed Dec 20: all three prompts now forbid describing the
   input and require naming the document instead. Worth re-checking if you rewrite a prompt.

**Ideas for after the hackathon:**
11. Accounts with shareable report links, which would need a database such as Postgres on Neon or Supabase.
12. Urdu and Roman Urdu input and output.
13. More decision types and checklists: loans, insurance, school admissions.
14. A WhatsApp forward-to-check flow.
15. A custom domain.
16. Rotate every key pasted in the chat, especially the Qonvo ones.

---

## 8. Running costs and limits to watch

- OpenAI project budget: $4 a month, with $2.06 of credit as of Dec 19. At about 1.5 cents a review, that's well over 100 reviews.
- The daily cap of 40 reviews protects the balance if the link is shared widely. Raise `RZ_DAILY_LIMIT` in Vercel if judging traffic needs it.
- OpenRouter spend: check the balance at openrouter.ai. It was the provider for all reviews before the Dec 19 model fix.
- Vercel: Hobby plan; serverless functions have a 300-second maximum (`maxDuration` in the analyses route).

---

## 9. Banao Express submission

Read from the live team dashboard on Dec 20 (team **Aalo'es**, ticket **No. 0146**, seat **Coach 146**,
members Aliasghar Huzaifa and Alefiyah Aliasghar). Sign in at
https://www.banao.pk/express/team/ — the team code is on that page under "Sign out".

**Save** keeps a draft; **Submit** hands it to the judges and puts the app on your coach's window on the
public train at https://banao.pk/express. Either can be changed until Sun 20 Dec, 10 PM PKT; at the
close, a saved draft with a name, a line and a link is submitted for you. 265 teams are entered.

**Two apps go in.** The rules allow up to 2 per team (`docs/banao/rules-and-regulations.md`, line 26), and
Ruko Zara is one. The second is **Picksy** — https://picksy-amber.vercel.app — decided Dec 20 by scoring
all five apps on idea merit against the rubric. What settled it: Problem and market (20) plus Potential
(10) outweigh Originality (20), which caps any app that doesn't solve a real problem. That put Picksy
(77) ahead of One of Us Is AI (74) despite the latter scoring highest of the five on Originality.
Ruko Zara scored 84. Not entered: One of Us Is AI, Roast My, Ugaao.

The form, field by field. Three are required:

| Field | Required | What to paste |
|---|---|---|
| App name | yes | `Ruko Zara` |
| Live link | yes | `https://ruko-zara-psi.vercel.app` |
| In one line | yes | `Paste a job offer, bill or forwarded message, and Ruko Zara shows what is risky, what is missing and what to ask, with the exact line from your document behind every flag.` |
| Screenshot | no | `local/media/banao-coach-screenshot-1600x1000.png`. Must be landscape; 1600 × 1000 is the stated best size. The TOP of it is what shows in the coach window, so the report header leads. |
| Demo video | no | 2 to 3 minutes, shorter is better. It plays on the team's screen on the train, so it wants to be landscape. The existing vertical reel does not fit this slot well (see below). |
| Code repository | no | `https://github.com/AliasgherBS/ruko-zara` — public, with history from Thu 17 Dec 10 PM. |
| Who would pay for this, and how much? | no | Read for the "Shut up and take my money" category. The honest answer is not the job seeker: it is people who read documents repeatedly — freelancers on client contracts, SMEs on supplier agreements, property agents on society files. |
| Notes for the judges | no | `No login needed. Press "Try a job offer", "Try a sketchy message" or "Compare two offers" for a full review in about 30 seconds. Every flag links to the exact line it came from — tap a page tag. Nothing is stored on our side: PDFs are read in your browser and reports stay on your device.` |

### The second entry: Picksy

Same form, filled again with **+ Add a second app**. Verified live on Dec 20: the store is real
(`/api/health` returns `"store":"upstash"`), and a user-created pick survives across function
instances — an owner's tab, open and never reloaded, picked up a visitor's vote on its own.

| Field | Required | What to paste |
|---|---|---|
| App name | yes | `Picksy` |
| Live link | yes | `https://picksy-amber.vercel.app` |
| In one line | yes | `Photograph the things you are choosing between, send one link, and everyone taps the one they like — no account, no app, and the answers arrive while you are still standing in the shop.` |
| Screenshot | no | None prepared. The share page `/s/picksydemo` shoots well: photos, prices and vote counts in one frame. Landscape, 1600 × 1000. |
| Demo video | no | Same slot as Ruko Zara's: landscape, 2 to 3 minutes. |
| Code repository | no | `https://github.com/AliasgherBS/picksy` — public, scanned clean of keys across all 41 commits. |
| Who would pay for this, and how much? | no | Not the one-off shopper. People who decide with others repeatedly: families furnishing a home, small retailers choosing stock, event and wedding planners showing vendor options, interior designers putting choices to a client. |
| Notes for the judges | no | `No login needed. On the home page, press "look at one that is already running" for a live board with votes and reasons already in it — or snap two photos and send yourself a link. Anyone with the link can vote; nobody needs an account.` |

**Where its Originality marks are.** Group polls exist; the rubric allows "a new idea, **or clearly
better than existing options**", and that is the claim to make. It is better for the shop case
specifically: photos of the actual things rather than typed names, the price beside each one, voice
instead of typing while your hands are full, and no account for the people voting. A judge who opens
the demo link sees all of that on the first screen without reading a word of the write-up — which is
worth more than any sentence arguing for it.

**Pics or it didn't happen** (separate box, lower down): three daily clips, 20 to 30 seconds each, filmed
on a phone, no editing, posted to YouTube (Unlisted or Public, never Private), Instagram (a post or reel
from a public account, not a story) or LinkedIn (set to Anyone), with the link pasted in. Day 1 was due
Fri 18 Dec 10 PM and Day 2 Sat 19 Dec 10 PM, both now passed; **Day 3 is open until Sun 20 Dec, 10 PM**.
Best vlog wins Rs 7,500, and the page says judges give the clips a lot of weight because they are proof
the app was built inside the 72 hours.

Judging: Execution 30, Problem and market 20, Originality 20, Design 20, Potential 10.

Before submitting, the dashboard asks you to open the live link in a private window and on a phone. Both
were checked on Dec 20: a fresh browser with no stored reports works, and the phone layout holds at
375 px with no sideways scroll.

### What was tested live on production, Dec 20

Every input path and every guardrail, in a browser and against the API. Nothing below is inferred.

| Path | Result |
|---|---|
| Job offer sample | 4 flags, 18 quotes matched, ~30 s |
| Sketchy message sample | 4 flags, 3 of them high, no "toned down" verdicts |
| Compare two offers (one click) | 13-row side-by-side, 33 quotes matched, gaps named by document |
| Phone photo of a page | Read correctly from a tilted, warm, blurred shot; honesty banner shown |
| Pasted text, type picker set to Rental | 5 flags, quotes cited by clause number |
| Pasted bill, type left on "Work it out for me" | Classified as Bill unaided; computed the Rs 346 late increase and PKR 18,000/year; caught the auto-renewing add-on; flagged Rs 3,745 of the total as unexplained |
| Ask a question the document can't answer | Said so plainly instead of guessing |
| Junk text ("asdf lorem banana") | 0 quotes matched, every field "not stated", nothing invented |
| Oversized noise image | Refused: "We couldn't find readable text in that." |
| Fresh browser, no stored data | Full review in ~28 s |
| Phone at 375 px | No sideways scroll |

Guardrails, checked with curl against production:

| Guard | Result |
|---|---|
| Request with no `Origin` | 403 |
| Request from another site's origin | 403 |
| Fifth `/api/transcribe` call in a minute (cap 4) | 429, "Easy, one at a time." |
| Body over the 400 KB review cap | 413 |
| `/api/voice` without a Groq key | 404, and the mic falls back to the browser's own speech recognition |

Reading one page as a picture costs **1,875 input and 326 output tokens** on `gpt-6-luna`, about 1.6 s
(measured, from the transcribe log). An unreadable image costs the input tokens and returns 17 output
tokens rather than inventing text. One picture per page, up to four at a time.

Two known rough edges, both left as they are: the model works out a percentage rent rise itself rather
than code doing it (the figure was right, but it carries no "worked out by Ruko Zara" tag), and a gap
finding can still come back "toned down" when the verifier wants the document to prove its own absence.
Neither invents anything; both are conservative in the reader's favour.
