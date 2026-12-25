# Security

## Reporting a vulnerability

Please report security issues privately through GitHub's **Report a vulnerability** button on this repository, not in a public issue. You'll get a reply within 7 days.

## How Sancho protects travellers

| Threat | Protection | Where |
| --- | --- | --- |
| Someone running up your API bill | Per-session, per-IP and daily message limits; a queue caps how many plans run at once | `server/index.ts`, `server/jobs.ts` |
| Editing or deleting someone else's trip | Every write, including starting or promoting a version, checks the trip belongs to the caller's session. Shared links are read-only | `owned()` in `server/index.ts` |
| A tampered trip, e.g. a phishing link injected through the browser | The server never stores a trip the browser sends. It applies named edits itself with the shared engine | `applyOp()` in `shared/engine.ts` |
| Prompt injection from web pages | Tools only read. Pages are marked as data in the prompt. Every booking link, rating, hotel photo and urgency claim must trace to a page the agent actually retrieved, or it is removed | `Provenance` in `server/agent.ts` |
| Invented ratings or scarcity | Same provenance rule; unsourced ratings are stripped and prices marked as estimates | `stripUnverified()` |
| Cross-site request forgery | Writes must be JSON from our own origin, and the cookie is `SameSite=Lax` | `sameOriginWrites()` in `server/security.ts` |
| Session theft | Random 256-bit token in an `HttpOnly`, `Secure`, `__Host-` cookie that page scripts can't read. Only its SHA-256 hash is stored | `sessionOf()` |
| Being tricked into someone else's session | A handover link asks first and says to accept only your own. It works once, for 10 minutes, travels after the `#` so servers never log it, and is stored only as a hash | `/api/session/join` in `server/index.ts` |
| Guessing the operator token | At least 24 characters, compared in constant time, and wrong guesses are cut off after 10 an hour per address | `isOperator()` in `server/security.ts` |
| A trip's details steering a booking link | Operator links must name a fixed https site; values are always encoded, never part of the address | `link()` in `server/config.ts`, `fillLink()` in `shared/engine.ts` |
| Erased data coming back | Erasing stops any plan in progress, and nothing from it is saved | `startJob()` in `server/jobs.ts` |
| Cross-site scripting | React escapes all text; links must be `http(s)`; a strict Content-Security-Policy blocks inline and third-party scripts, and allows video only from `videos.pexels.com` | `securityHeaders()` |
| Partner IDs leaking to, or being abused by, a lookalike site | An ID is added only when the link's host is that partner's own domain or a subdomain of it | `withAffiliate()` in `shared/engine.ts` |
| Clickjacking, sniffing, downgrade | `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, HSTS | `securityHeaders()` |
| A stolen database file or backup | AES-256-GCM encryption of chats, trips, job events and cached searches, each bound to its own row | `seal()` in `server/store.ts` |
| Leaking internals in errors or logs | Travellers only ever see messages written for them. Logs are structured and never include chat text or request bodies | `friendly()`, `log()` |
| Oversized or malformed requests | 100 KB body limit; every input is validated with Zod at the boundary | `server/index.ts` |

## Out of scope

- **Payments:** Sancho never handles card data, so PCI DSS does not apply. Travellers pay each provider directly.
- **Transport encryption:** terminate HTTPS at your reverse proxy or load balancer. Production refuses to start without `PUBLIC_ORIGIN`, and the cookie is `Secure`.

## Operator checklist

1. Run `npm run setup` and store the generated `DATA_KEY` in a secrets manager. Losing it makes stored data unreadable.
2. Set `PUBLIC_ORIGIN` to your https address and `TRUST_PROXY=1` behind a single proxy.
3. Set a spending limit on your Anthropic account as a final backstop.
4. Back up the `DATA_DIR` volume. Backups stay encrypted.
