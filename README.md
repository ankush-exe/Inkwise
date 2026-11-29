# Correspond AI

Professional email and college communication assistant built with Next.js App Router, TypeScript, Tailwind CSS, Zod, Lucide, and Google's official `@google/genai` SDK.

## Local development

1. Use Node.js 22.x and run `npm install`.
2. Copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` (create one in [Google AI Studio](https://aistudio.google.com/app/apikey)). The default model is `gemini-3.8-flash`; set `GEMINI_MODEL` only to a model enabled for your Google AI project.
3. Run `npm run dev` and open http://localhost:3000.
4. For REST API access, configure `CIA_API_KEYS` as JSON. Example:

   ```json
   [{"id":"local-client","key":"replace-with-a-random-secret-at-least-32-bytes","scopes":["generate","improve","reply","summarize","webhooks:test"]}]
   ```

5. For outgoing hooks, configure an HTTPS `WEBHOOK_URL` that resolves only to public IP addresses and a high entropy `WEBHOOK_SECRET`. See [/docs](/docs) for endpoint and signature details.

## API and data

External API endpoints require `x-api-key`. See `/docs` for schemas, curl examples, scopes, webhook contract, error codes, and signature verification. `GET /api/v1/health` is public and reports whether an AI key is configured; it does not validate the key.

The app stores up to 200 drafts in browser localStorage only. Text submitted for AI help is sent server-side to Google Gemini; Correspond AI does not store prompt history on a server. No database is used. Webhook deliveries are synchronous, retried once for transient failures with the same event ID, and reported in external API responses. Receivers should verify the HMAC over the exact raw body and deduplicate event IDs.

The authenticated API is limited to 30 requests per minute per client address; browser-facing `/api/ai/*` routes are limited to 10. In production both use the shared Upstash Redis REST limiter. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; production returns 503 when shared limiting is unavailable. In local development, leaving both unset uses a bounded in-memory fallback for convenience. `RATE_LIMIT_REQUIRE_SHARED=true` opts local or preview environments into the same fail-closed requirement. These browser routes do not require an API key, so their rate limit is their abuse control; use a trusted proxy that overwrites `x-real-ip`.

## Vercel deployment

Vercel detects the Next.js App Router application automatically. Import the project and use the default Next.js build command. Set the following server-side environment variables in each environment that needs them:

- `GEMINI_API_KEY` (required for AI generation)
- `GEMINI_MODEL` (optional; defaults to `gemini-3.8-flash`)
- `CIA_API_KEYS` (required only for `/api/v1/*` integrations; JSON array of `{id,key,scopes}` records)
- `WEBHOOK_URL` and `WEBHOOK_SECRET` (optional; configure both to enable webhooks)
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (required in production for shared rate limiting; create a Redis database with REST access in Upstash)
- `RATE_LIMIT_REQUIRE_SHARED` (optional; set to `true` in preview/local environments that must fail closed like production)

Never prefix credentials with `NEXT_PUBLIC_`. Configure preview and production values separately. Vercel uses the standard Next.js build (`npm run build`); API routes declare bounded durations for Gemini and webhook requests. Set `GEMINI_API_KEY` and both Upstash values for a full production deployment; add `CIA_API_KEYS` if REST integrations are enabled. Webhooks remain disabled unless both webhook values are set. The health endpoint reports Gemini key presence and does not validate the credential.

### Vercel deployment checklist

1. Import the repository as a Next.js project; `package.json` selects Node.js 22.x and `vercel.json` sets `npm ci` plus `npm run build` (`next build`).
2. In Vercel project settings, set `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` for Production. Set the same values for Preview if those deployments serve traffic.
3. Set `GEMINI_MODEL` only when overriding the default with a model enabled for the Google AI project.
4. Set `CIA_API_KEYS` when external `/api/v1/*` calls are needed. Use JSON records with unique high-entropy keys and the narrowest scopes.
5. Set both `WEBHOOK_URL` and `WEBHOOK_SECRET` only when outgoing webhooks are needed. The destination must be HTTPS and resolve only to public addresses.
6. Keep all credentials server-side, never use a `NEXT_PUBLIC_` prefix, and configure separate secrets for Preview and Production.
7. After deployment, check `GET /api/v1/health` for server configuration status, then verify authenticated routes with a scoped API key. This health check confirms key presence only; it does not make a Gemini request.

## Checks

Run `npm run typecheck`, `npm run lint`, `npm run build`, and `npm test`. The test command builds the app and runs offline route/security tests with an in-process webhook receiver mock. Tests do not call Gemini or require external network access.
