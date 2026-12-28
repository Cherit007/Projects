# ExamPulse AI worker

A Cloudflare Worker that powers **Explain with AI** on the practice review screen.
API keys stay in the worker. The website only knows the worker's public URL.

## Provider order

Requests go to **Grok → Gemini → Groq → OpenRouter**. Providers without a key are skipped.
If a provider is rate-limited, out of credit, down, or returns nothing, the next one is tried.
A provider that hit its limit is skipped for a short while before being tried again.

Change the order or models in `wrangler.toml` (`AI_PROVIDER_ORDER`, `GROK_MODEL`, …).

## Setup

Run these from `exam-tracker/ai-worker`:

```bash
npx wrangler login
npx wrangler deploy
npx wrangler secret put AI_ALLOWED_USERS   # your Google sign-in email
npx wrangler secret put XAI_API_KEY        # Grok
npx wrangler secret put GEMINI_API_KEY     # Google AI Studio
npx wrangler secret put GROQ_API_KEY       # optional
npx wrangler secret put OPENROUTER_API_KEY # optional
```

`AI_ALLOWED_USERS` takes comma-separated emails or Firebase uids. Nobody can use the worker until it is set.

Then connect the website:

1. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and add
   `VITE_AI_WORKER_URL` with the worker URL printed by `wrangler deploy`
   (for example `https://exampulse-ai.<account>.workers.dev`).
2. Re-run the **Deploy ExamPulse to GitHub Pages** workflow.

For local development, put the same `VITE_AI_WORKER_URL` in `exam-tracker/.env.local`.

## Tests

```bash
cd exam-tracker
npm run test:ai
```
