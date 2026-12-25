# Sancho handoff

A complete picture of Sancho 1.0.2 for whoever picks it up next, human or agent. Read the [README](README.md) first for what the product does, then this for its state, the decisions behind it and what to do next.

- **Repository:** https://github.com/HassanRaza1313/sancho (public, MIT)
- **Live demo:** https://hassanraza1313.github.io/sancho/ (keyless, static, sample trip only)
- **Release:** v1.0.2 (the app is unchanged since v1.0.0; see [CHANGELOG.md](CHANGELOG.md))
- **Owner:** Hassan Raza Mahmood

---

## 1. What Sancho is

An AI travel planner that turns a vague wish into a complete, checked, bookable trip. It covers transport there and back and between cities, 4 or 5 hotels per city, timed days of sights and meals, a budget, and a booking list.

The founding rule is **"the model proposes, code verifies"**:
- A deterministic engine checks every plan.
- Every factual claim must trace to a page the planner actually read in that session.

**Positioning**, from competitive research done in November 2026:
- Booking.com, Agoda and Expedia sell single bookings and rank partly by commission.
- AI planners (Mindtrip, Layla, Gemini, Agoda's AI Assistant) write itineraries but don't verify them.
- Sancho's wedges:
  1. Verified plans.
  2. Comparing whole trips as versions.
  3. Neutral ranking: commission never changes recommendations.
  4. Open source and self-hostable, with white-label settings for agencies.

**Business model, as agreed with the owner:** affiliate links first, licensing to agencies and companies later. The code is already shaped for licensing (brand settings and a workspace tag), so that won't need a rebuild.

## 2. Status at handoff

| Area | State |
| --- | --- |
| Engine, checks, edits | Done, unit-tested |
| Intake and planner agent | Done. Provenance rules unit-tested. **No end-to-end run with real keys yet** |
| Multi-city routes, pins, move | Done, unit-tested. UI checked on desktop and phone |
| Versions (ideas, compare, promote) | Done. Store and engine tested. UI checked with the sample's ready-made idea. **Live "Try an idea" not run end to end** |
| Trailer | Done. Checked in the browser with photos. **Pexels clip search not called** (no key here); file selection is unit-tested with mocked responses |
| Booking list and partner links | Done, unit-tested. **Link formats for Aviasales and GetYourGuide are from public examples**, not official docs |
| White-label settings | Done. Not tested with a custom brand in the browser |
| Security hardening | Done and attack-tested earlier (cross-site write 403, non-JSON 415, stranger edit 403, forged op 400, oversize 413, `__Host-` cookie) |
| Docker image | Written. **Never built here** (no Docker on the dev machine) |
| Tests | 57 passing (`npm test`) |
| GitHub Pages demo | Deploys on every push to `main`, verified live |

## 3. Running it

Run each of these in order:

```bash
git clone https://github.com/HassanRaza1313/sancho.git
```

```bash
cd sancho
```

```bash
npm install
```

```bash
npm run setup
```

```bash
npm run dev
```

1. `npm run setup` creates `.env` with a fresh `DATA_KEY`.
2. Add `ANTHROPIC_API_KEY` to `.env` to switch on live planning.
3. `npm run dev` serves on http://localhost:5180. Vite runs as middleware inside Express; there's no separate front-end server.
4. `.claude/launch.json` defines the preview server, named `sancho`, on port 5180.

The other commands:

```bash
npm test
```

```bash
npm run build
```

```bash
npm start
```

- **`npm test`:** runs with `--env-file=test.env`, which sets `DATA_DIR=:memory:` and a throwaway key.
- **`npm run build`:** type-checks, then builds with Vite into `dist`.
- **`npm start`:** production mode (`--prod`). It refuses to start without `DATA_KEY` and `PUBLIC_ORIGIN`.

Node 22.13 or later is required, for `node:sqlite`.

## 4. Architecture in one page

```
Browser (React)  ──►  Express  ──►  job queue  ──►  intake / planner (Claude Opus 5.5)
shared engine         routes         stored events      tools: web search, SerpApi, Geoapify,
(instant edits)       ownership      SSE replay         Open-Meteo, Frankfurter
                      Zod at edge                       media: Unsplash, Pexels (photos + clips)
                         │
                         ▼
                SQLite WAL, AES-256-GCM sealed rows
```

**Key design decisions and why:**

1. **One engine in two places.** `shared/engine.ts` runs in the browser for instant feedback and on the server as the source of truth. The server never stores a trip the browser sends; it re-applies named ops through `applyOp`. This blocks tampered trips, such as an injected phishing link.
2. **Provenance.** `Provenance` in `server/agent.ts` records every URL the agent saw in tool results.
   - `stripUnverified` and `withTracedLink` remove any rating, `bookUrl`, hotel `imageUrl` or `whyNow` that can't be traced to one.
   - Unsourced hotels are refused outright, so the agent has to redo them.
3. **Background jobs.** `POST /api/messages` returns a job id at once. Events are stored encrypted and streamed over SSE. Reconnecting with `Last-Event-ID` replays what was missed, so a locked phone loses nothing.
4. **Encryption.** `seal` and `unseal` use AES-256-GCM with the row id as associated data, so ciphertext can't be moved between rows.
   - Cache keys are SHA-256 hashes, because search terms reveal destinations and dates.
   - Session cookies are random tokens; only their hash is stored.
5. **Versions are rows.**
   - An idea is its own trip with `versionOf` in its JSON and a `version_of` column for lookup.
   - Promoting swaps the contents of the two plans and keeps their ids, so a shared link keeps pointing at whichever plan was chosen. It also clears undo history on both, so ⌘Z can't half-undo a swap.
   - Deleting the main plan deletes its ideas.
6. **Intake limits in code.** `MAX_ROUNDS = 2` is enforced after the model replies, not only in the prompt.
7. **Media never blocks planning.** `collectMedia` fetches photos and clips in parallel after the plan is ready. A failed lookup never fails a plan.

## 5. Data model essentials (`shared/types.ts`)

- **`Trip`** is a `TripBody` from the planner, plus `id`, `sample`, `booked[]`, `photos`, `clips`, `pricedAt`, `label` and `versionOf`.
- **`legs[]`:** journeys, each with options and a selected id. They carry optional `fromCode`/`toCode` (IATA codes), which the Aviasales link needs.
- **`stays[]`:** one per city, with `checkIn`, `checkOut` and 1 to 5 hotel options.
- **`days[]`:** a date, an optional `city`, and `items`.
- **Items:** stops, each with up to 3 `alternatives`.
  - `fixed` marks timed tickets.
  - `pinned` marks must-sees.
  - `openFrom` and `openTo` give opening hours.
  - `dietary` lists the diets a restaurant serves.
  - Provenance fields: `sourceUrl`, `rating`, `reviewCount`, `ratingSource`.
- **`highlights`:** 1 to 3 "moments" tied to stop ids. They drive the Moments strip and the trailer.
- **`Op`:** `swap`, `remove`, `hotel`, `transport`, `booked`, `pin` and `move`. Undo goes through the same route as `{ undo: true }`.
- **`ChatEvent`:** `reply`, `questions`, `destination`, `status`, `trip`, `version`, `error` and `done`.

**Engine functions worth knowing:**
- `audit`: all the checks.
- `fitInSlot`: the "move only what's forced" rule behind swap and move.
- `stats` and `route`: the compare view and the route strip.
- `promoteVersion`.
- `bookingSteps`: journey order, plus the partner-link choice through `pick`.
- `withAffiliate`: tags only exact partner domains.
- `diffTrips`: plain-language change lists.

## 6. Configuration

Every setting is in `.env.example` with comments, and validated by Zod in `server/config.ts`. A blank value means "not set".

| Group | Settings |
| --- | --- |
| Required for planning | `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`) |
| Free data | `SERPAPI_KEY`, `GEOAPIFY_KEY`, `UNSPLASH_ACCESS_KEY`, `PEXELS_API_KEY` |
| Security | `DATA_KEY` (32 bytes, base64), `PUBLIC_ORIGIN`, `TRUST_PROXY` |
| Commission | `BOOKING_AFFILIATE_ID`, `AGODA_AFFILIATE_ID`, `GETYOURGUIDE_PARTNER_ID`, `TRAVELPAYOUTS_MARKER` |
| Brand | `BRAND_NAME`, `BRAND_ACCENT`, `WORKSPACE` |
| Capacity | `MAX_CONCURRENT_PLANS` (4), `MESSAGES_PER_HOUR` (30), `MESSAGES_PER_DAY` (1000), `HOST`, `PORT`, `DATA_DIR` |

- `/api/status` exposes only public values: live on or off, brand, and partner IDs.
- The brand accent is applied through the CSSOM, which the strict CSP allows. It overrides `--sun`.

## 7. Product and design rules to keep

These were decided with the owner and should not be undone casually.

- **No false urgency.**
  - No "only 2 left", no fake viewers, no invented testimonials.
  - `whyNow` must cite a page that was actually retrieved.
  - The UK's DMCC Act, the CMA's undertakings with Booking.com and the FTC's fake-review rule make this a legal matter as well as an ethical one.
- **No AI-generated people or scenery.** Putting a traveller's face into a scene counts as biometric data under GDPR and needs labelling under the EU AI Act's Article 50, in force since August 2026. Generated scenery misrepresents the destination.
- **Photos and clips are linked, never stored.** The repo holds no image files, only IDs and links, so it redistributes nothing.
- **At most 3 versions**, compared as numbers only, to avoid choice overload.
- **Intake is short:** at most 2 cards of 3 questions.
- **Sancho never takes payment.** A single checkout for flight and hotel can make the seller a package organiser under the EU's package-travel rules (amended by Directive 2026/1024), or bring in the UK's ATOL. Licensed agencies can plug in their own booking supplier later.
- **Design system: `DESIGN.md` and `PRODUCT.md`** (written for the Impeccable design workflow).
  - Two zones: a cobalt "dream" zone and a bright working zone.
  - Luggage-label stop labels.
  - Fonts: Sansita and Figtree.
- **Motion** follows Emil Kowalski's guidance:
  - Ease-out curves, under 300 ms, scale 0.97 on press, hover only on mouse devices.
  - Reduced motion is respected.
  - **Never animate content in from opacity 0.** Entrances use movement only, because a skipped animation once left content invisible.
- **CSP has no inline styles or scripts.** Dynamic widths use SVG attributes and the accent uses the CSSOM. Don't add `style=` attributes.

## 8. Deployment

**GitHub Pages demo:**
- `.github/workflows/pages.yml` installs, tests, builds and deploys on every push to `main`.
- Pages **Source must be "GitHub Actions"**; it already is here. In a fork, set it under Settings → Pages.
- Vite uses `base: "./"`.
- The two 404s in the console for `api/status` and `api/session` are expected: they're how the static demo detects there's no server.

**Self-hosting:**
- `docker compose up -d`, behind any HTTPS reverse proxy.
- The image is built in two stages, runs as a non-root user, has a `/healthz` health check, and keeps data in the `sancho-data` volume.
- Never built on the dev machine, so build it once before relying on it.

**What isn't in the repository:** `.env` (API keys and `DATA_KEY`) and `data/` (the local database). Never commit either. A new developer makes their own `.env` with `npm run setup` and brings their own API keys.

## 9. Known gaps and risks

1. **No end-to-end run of live planning.** That covers intake, planning, chat edits, "Try an idea" and "Something else" with a real Anthropic key. Do this first.
2. **Partner link formats are unconfirmed.** Aviasales (`/search/LON1604LIS2?marker=`) and GetYourGuide (`/s/?q=`) come from public examples. Click one of each with real IDs, then confirm bookings show in each programme's dashboard.
3. **Aviasales counts adults only** in the route code, so families add children on its site. Marked with a `shortcut:` comment in `bookingSteps`.
4. **Trains and buses earn nothing.** They link to a Google search, because Travelpayouts' train partners need a programme number per brand.
5. **Agoda has no link builder.** Only Agoda links the planner finds get tagged.
6. **The sample trip covers one city,** so the demo never shows the route strip or the multi-city checks. A multi-city sample would make a better portfolio piece.
7. **No end-to-end test of the version routes** (`/versions`, `/promote`). The underlying store and engine are unit-tested.
8. **Open-Meteo's free API is non-commercial.** Commercial deployments need its paid plan.
9. **The Amadeus Self-Service APIs shut down in July 2026,** so don't plan around them. For in-app booking later, the candidates are Duffel (flights, about $3 an order plus 1% on some fares, from a third-party snapshot) and LiteAPI (hotels, set your own margin).
10. **Scale.** One server with SQLite is fine for thousands of travellers. The growth path is in `docs/ARCHITECTURE.md`: Postgres, a shared queue, Redis, a CDN.

## 10. Suggested next steps, in order

1. Run live planning end to end with real keys, including a multi-city trip (e.g. "10 days in Japan, must see Tokyo and Kyoto"), an idea and a promote.
2. Build the Docker image once and run it behind a proxy.
3. Sign up to Travelpayouts and the Booking.com affiliate programme, set the IDs and verify tracking.
4. Add a multi-city sample trip to the demo.
5. Add partner links for trains and buses, and an Agoda link builder.
6. Include children in the flight link, through the Travelpayouts search API.
7. For licensing:
   - A booking-supplier adapter per booking row, for agencies with their own contracts.
   - An admin view that lists trips by `workspace`.
   - Optional accounts.

## 11. Gotchas from development

- **Windows PowerShell `Set-Content` adds a BOM,** which broke `package.json`. Use the editor or Node to write files.
- **`tsx watch` and `node --watch` loop forever** because Vite rewrites its temp config. Dev runs without a watcher; restart the server after server changes. Front-end changes hot-reload.
- **Git warns that LF will be replaced by CRLF.** This is harmless on Windows.
- **Bash heredocs containing `'''` Python strings sometimes failed to parse** in the agent's shell. Writing a script file first worked reliably.
- **Changing public settings is the owner's job.** Turning on GitHub Pages or changing its source was blocked for the agent, and the owner made those changes in GitHub's settings. Leave such settings to the owner.

## 12. File map

| Path | Purpose |
| --- | --- |
| `shared/types.ts` | Zod schemas for everything |
| `shared/engine.ts` | Checks, edits, totals, stats, versions, booking list, partner links |
| `shared/sampleTrip.ts` | Keyless Lisbon sample, synthetic hotels and prices, real photos |
| `server/index.ts` | Routes, ownership, versions, promote, errors, static serving |
| `server/agent.ts` | Planner agent loop, system prompt, provenance, `revisePlan`, `findAlternatives` |
| `server/intake.ts` | Question card with structured output |
| `server/tools.ts` | SerpApi flights and hotels, Geoapify, Open-Meteo, Frankfurter (fares cached 6 h) |
| `server/photos.ts` | Unsplash, then Pexels photos; Pexels clips; cached 30 days |
| `server/jobs.ts` | Concurrency-limited queue and SSE event store |
| `server/store.ts` | SQLite, sealing, sessions, trips, versions, cache, rate limits, retention sweep |
| `server/security.ts` | Headers, CSP, same-origin writes, session cookies |
| `server/config.ts` | Env validation, public config, start-up checklist |
| `src/App.tsx` | Session restore, optimistic edits, undo, versions state |
| `src/Plan.tsx` | Hero, moments, route strip, budget, checks, tabs, booking list |
| `src/Versions.tsx` | Version bar, idea sheet, compare sheet |
| `src/Trailer.tsx` | Stories-style trailer with clip and data rules |
| `src/SwapSheet.tsx` | Swap, find alternatives, pin, move, remove |
| `src/Chat.tsx`, `src/Picture.tsx`, `src/Privacy.tsx` | Welcome and chat, responsive images, privacy sheet |
| `src/styles.css` | Tokens, components, dark mode, responsive and reduced-motion rules |
| `README.md`, `HANDOFF.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `SECURITY.md`, `PRIVACY.md`, `DESIGN.md`, `PRODUCT.md` | Public docs |
