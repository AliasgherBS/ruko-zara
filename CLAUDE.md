# Ruko Zara: notes for Claude Code

Read `docs/HANDOFF.md` first: where everything lives, the architecture, decisions made so far and what's left.
Also read `AGENTS.md`: this project uses Next.js 16, which differs from older versions. Check `node_modules/next/dist/docs/` before using a Next.js API you're unsure of.

## Commands
- `npm install`
- `npm run dev` (needs `.env.local`; get it with `npx vercel env pull .env.local`)
- `RZ_FIXTURES=1 npm run dev` for UI work with canned replies (sample letter only, no API cost)
- `npm test` (node:test with --experimental-strip-types; import paths in tests end in `.ts`)
- `npm run build` before pushing

## Ground rules for this codebase
- TypeScript only. Server code is in `app/api/*` and `lib/`; browser-only code is in `lib/client/` and `components/`.
- Every model call goes through `callStage()` in `lib/model.ts` with a zod schema. Don't call providers directly.
- Facts must stay grounded: never show a quote that `ground()` couldn't find in the document.
- Analyse must never receive the raw document text, only grounded facts (this is the prompt-injection defence).
- Keep wording calibrated (`lib/language.ts`): no "scam", "fraud", "safe to sign", "you should", accept or reject advice.
- Never log document text on the server. Never commit `.env*` files or keys.
- Keep model spend low: the OpenAI project has a $4/month budget. Check token caps in `MAX_OUT` before raising them.
- Pushing to `main` deploys production on Vercel (https://ruko-zara-psi.vercel.app).
