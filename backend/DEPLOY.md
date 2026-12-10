# IronLog AI backend — deploy notes

## Import convention (read this before touching imports)

Source files use `.ts` relative import specifiers (keeps local `node --test`
and `tsc` green). Vercel compiles each serverless file separately, so the
deployed code needs `.js` specifiers — `npm run vercel-build` rewrites them
in place during the build (`scripts/fix-imports.js`, covered by
`tests/fix-imports.test.ts`). Never hand-write `.js` imports in source.

Serverless functions in `backend/api/` (`chat`, `research`, `extract`, `providers`),
backed by `backend/lib/` (provider registry, auth, error envelope). Zero runtime
dependencies — only Node built-ins (`fetch`, `AbortController`).

## Vercel settings

- **Root Directory:** `backend` (so `backend/api/*.ts` deploys as `/api/*`).
- Framework preset: Other. No build command needed.

## Redeploy rule

Any change under `backend/` needs a redeploy to take effect: pushes to the
connected branch auto-deploy via the Vercel Git integration, and dashboard
environment-variable edits require a manual Redeploy (variables are baked in at
deploy time).

## Environment variables

| Variable | Required | Used by |
| --- | --- | --- |
| `APP_SHARED_SECRET` | Yes — every route rejects without it | All routes (`x-ironlog-key` header must match) |
| `PROVIDER_<NAME>_BASE_URL` | Yes, per provider | `POST /api/chat`, `GET /api/providers` |
| `PROVIDER_<NAME>_KEY` | Yes, per provider (Bearer upstream) | `POST /api/chat`, `GET /api/providers` |
| `PROVIDER_<NAME>_HEADERS_JSON` | No (extra upstream headers, invalid JSON → `{}`) | `POST /api/chat` |
| `PROVIDER_<NAME>_CHAT_PATH` | No (default `/chat/completions`) | `POST /api/chat` |
| `TAVILY_KEY` | Yes for research | `POST /api/research` |
| `FIRECRAWL_KEY` | Yes for extraction | `POST /api/extract` |

`<NAME>` is the upper-snake provider name (`openai` → `PROVIDER_OPENAI_BASE_URL`).
Only providers with both `BASE_URL` and `KEY` are listed and usable.

## Generate the shared secret

```bash
openssl rand -hex 32
```

(Alternative: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Paste the output as `APP_SHARED_SECRET` in the Vercel dashboard and in the app's
backend config, then Redeploy.)

The server re-checks `url ∈ allowedUrls` but trusts the client-supplied list (single-user design, not a protection against a malicious caller).
