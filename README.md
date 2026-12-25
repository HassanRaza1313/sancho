# Sancho

**Your AI travel buddy. Tell it where you dream of going, answer one quick card, and get a whole trip you can check, compare, change and book.**

[Live demo](https://hassanraza1313.github.io/sancho/) · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Privacy](PRIVACY.md) · [Design system](DESIGN.md) · [Handoff](HANDOFF.md) · [Changelog](CHANGELOG.md) · MIT licence

Sancho plans the whole journey, from leaving home to getting back: flights, trains or buses, a shortlist of 4 or 5 well-reviewed hotels in each city, timed days of sights and meals that suit your diet, a budget, and a booking list. Then code, not the model, checks that every day actually works.

Open source and self-hostable, by one traveller or by a whole travel agency under its own brand.

---

## Why it's different

Booking sites sell you one room at a time and leave the planning to you. AI chat planners write itineraries that sound right but are rarely checked. Sancho does three things neither does:

1. **Every plan is checked by code.** A deterministic engine tests travel time between stops, opening hours, meals, diet, pace, children's bedtimes, departure margins, a bed for every night and the budget. Failed checks go back to the model to be fixed before you see anything.
2. **You compare whole trips, not hotel rooms.** "What if we went luxury?" or "Swap Kyoto for Osaka" re-plans a copy beside your plan, and you compare them on cost, time spent travelling, longest day and what's different.
3. **Nothing is made up.** Every rating, booking link, hotel photo and "why now" claim must trace to a page the planner actually read in that session, or it is removed. No invented scarcity, no fake reviews, and commission never changes what gets recommended.

## The journey

| Step | What the traveller does | What Sancho does |
| --- | --- | --- |
| **1. Wish** | Taps a mood ("Run into the sea with the kids") or types a wish | Starts a private session, with no sign-up |
| **2. One card** | Answers up to 3 tap-to-answer questions, at most twice | Asks only what changes the plan (who, budget, style, must-sees). Anything skipped becomes a visible assumption |
| **3. Plan** | Watches a destination photo while it plans (about 1 to 2 minutes) | Researches real fares, hotels, sights and food, builds the route and days, and checks it all |
| **4. Change it** | Swaps a stop, pins a must-see, moves a stop to another day, picks another hotel or flight | Moves only what the new timing forces, previews the impact first, and undoes with ⌘Z |
| **5. Try ideas** | Taps "Try an idea" | Re-plans a copy around the idea and keeps the must-sees. Up to three versions side by side |
| **6. Watch** | Taps "Watch your trip" | Plays a 20-second trailer of their own stops, ending with "This is you in N days" |
| **7. Book** | Works down the booking list | Lists every booking from home and back, in order, each link with dates filled in |

## Features

**Planning**
- Single-city and multi-city trips. Name a few places and Sancho orders them geographically, splits the nights, gives each city its own hotel, and adds a journey between each with train, bus and flight options where they make sense.
- A shortlist of 4 or 5 hotels per city, each rated 4.0 or more with at least 50 reviews from a source it actually read, spread across the budget.
- Each main activity comes with two alternatives of a different flavour, ready to swap in instantly.
- Meals planned around where you already are, matching your diet.
- Real data where you've added free keys: Google Flights and Hotels fares through SerpApi, routing times through Geoapify, weather through Open-Meteo, and exchange rates through Frankfurter.

**Checks** (`shared/engine.ts`)
- Enough time to reach each stop from the one before.
- Opening and closing times.
- Lunch and dinner on every full day.
- Restaurants confirmed for your diet.
- Day length against your chosen pace.
- Late evenings when children are travelling.
- Arrival and departure margins: 2.5 hours before a flight, 45 minutes before a train or bus.
- Nothing scheduled during a journey between cities.
- Somewhere to sleep every night.
- Total cost against budget.

**Editing**
- **Swap:** instant and model-free. Only the stops the new timing forces move, the sheet shows exactly what will change before you tap, and the old stop stays offered so every swap can be reversed.
- **Something else:** describe what you'd prefer and Sancho finds three real replacements that fit the slot.
- **Must-see pins:** a pinned stop survives every re-plan. A re-plan that drops one is rejected and sent back.
- **Move to another day:** slots the stop in by time and pushes later stops only as far as needed.
- **Chat edits:** "make it cheaper" or "add a beach day" re-plans while keeping every id and choice the request doesn't touch. The reply lists what changed.
- **Undo:** up to 20 steps, with ⌘Z or Ctrl+Z.

**Versions**
- Up to three per trip: your plan and two ideas, switched with a segmented control.
- Compare shows numbers only (total, route, hours travelling, longest day, things to do, what's different). Only a clear winner gets a "Lowest" or "Easiest" tag.
- "Make this the plan" swaps them, and your old plan is kept as an idea. The shared link always shows the chosen plan.

**Trailer**
- Your hero photo and three best moments, stories-style.
- Pexels clips where available: 360p on phones (about 1 MB each), 720p on large screens.
- Still photos with a slow zoom when the traveller has asked for less motion or less data, or when no clip exists.

**Booking**
- Every booking from leaving home to getting back, in the order it happens, with progress and a total.
- Links open with dates and party filled in, and only the next booking gets the bright button.
- Optional partner IDs or your own booking links earn commission. Any link found elsewhere stays as a second option.
- A tick belongs to the booking, not the slot: change the hotel and the new one shows as not booked yet.
- Sancho never takes payment, so travellers pay each provider directly.

**Sharing and privacy**
- "Send to your group" shares a read-only link. Viewers can tap "Make it mine" to get their own copy.
- No accounts. A private cookie identifies the traveller, who can delete a trip or erase everything with one tap.
- "Use on another device" makes a one-time link, good for 10 minutes, that opens the same chat and trips on another phone or laptop.
- Chats, trips and cached searches are encrypted at rest.

**Experience**
- Phone first: chat and plan are two views of one flow. On a laptop they sit side by side.
- Plans keep going when the phone locks or the page reloads, and the progress picks up where it left off.
- Light and dark mode follow the system. Motion is short and purposeful, and reduced motion is respected throughout.

## Try it

**In your browser:** the [live demo](https://hassanraza1313.github.io/sancho/) runs a sample trip from Lisbon to Porto with no keys. Swap stops, follow the route, compare the ready-made idea, watch the trailer and see the booking list. Live planning needs the server below.

**On your machine** (Node 22.13 or later):

```bash
npm install
```

```bash
npm run setup
```

Add your `ANTHROPIC_API_KEY` to `.env`, then:

```bash
npm run dev
```

Open http://localhost:5180. The sample trip works before you add any key. At start-up Sancho prints a checklist of what's switched on and what each missing key would add.

## Keys

| Key | Cost | What it adds |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Pay as you go, required for live planning | The planner, plus web search for sights, restaurants, hours, trains and buses |
| `SERPAPI_KEY` | Free, 250 searches a month | Live flight fares, plus hotel prices, ratings and photos |
| `GEOAPIFY_KEY` | Free, 3,000 credits a day | Coordinates and real routing times |
| `UNSPLASH_ACCESS_KEY` | Free, 50 lookups an hour until approved | Destination and activity photos |
| `PEXELS_API_KEY` | Free, 200 lookups an hour | Backup photos and the trailer's video clips |

Weather and exchange rates need no key. Without the free keys, Sancho uses web search and labels those prices as estimates, or shows colour posters instead of photos.

## Earning on bookings

Join each partner programme once and paste its ID into `.env`. Links are then built for every trip, so there is nothing to paste per destination.

| Setting | Effect |
| --- | --- |
| `BOOKING_AFFILIATE_ID` | Every hotel opens on Booking.com with the hotel, dates and party filled in |
| `AGODA_AFFILIATE_ID` | Agoda links the planner finds carry your ID |
| `GETYOURGUIDE_PARTNER_ID` | Ticketed sights open on GetYourGuide, searched by place and city |
| `TRAVELPAYOUTS_MARKER` | Flights open on Aviasales with route, date, cabin, adults and children filled in |

**Trains, buses, or your own booking system.** For any partner without a built-in ID, set a link with placeholders. It comes first for that kind of booking:

| Setting | Placeholders it can use |
| --- | --- |
| `LINK_FLIGHT` | `{from}` `{to}` `{fromCode}` `{toCode}` `{date}` |
| `LINK_TRAIN`, `LINK_BUS` | `{from}` `{to}` `{date}` |
| `LINK_STAY` | `{name}` `{city}` `{checkIn}` `{checkOut}` |
| `LINK_TICKET` | `{name}` `{city}` `{date}` |

All of them can also use `{adults}` and `{children}`. For example, an agency's own hotel search:

```
LINK_STAY=https://book.example-agency.com/hotels?city={city}&in={checkIn}&out={checkOut}&adults={adults}
```

Partner networks often wrap the real address inside their own, such as `https://tp.media/r?marker=…&u=https%3A%2F%2F…`. Paste the link your partner generates, swap in the placeholders, and Sancho encodes the values correctly. If a booking lacks a detail the link needs, the usual link is used instead.

- **Rankings stay neutral.** IDs only change the Book link, never which option is recommended.
- **Disclosure is automatic.** The booking list says links can earn a commission whenever any ID or link is set.
- **Commission is tracked by the partner,** and reported in each programme's own dashboard.
- **The GitHub Pages demo never earns.** It doesn't read `.env`.

## Run it as your own brand

Agencies and companies can run their own copy with no code changes:

| Setting | Effect |
| --- | --- |
| `BRAND_NAME` | Replaces "Sancho" in the app, the browser tab and the planner's voice |
| `BRAND_ACCENT` | Your accent colour as a hex value, e.g. `#ffb800` |
| `WORKSPACE` | A tag stored on every trip, so several brands can later share one server without a data migration |
| `LINK_…` | Sends bookings to your own booking system. See [Earning on bookings](#earning-on-bookings) |
| `ADMIN_TOKEN` | Opens `/admin`: this workspace's newest 200 trips with dates, people, cost and how much is booked. At least 24 characters |

The operator page never shows chats, diets or notes, and the privacy sheet tells travellers it exists whenever it's on.

**Why booking happens on provider sites.** Selling a flight and hotel together in one checkout can make you the legal organiser of a package holiday, liable for the whole trip, under the EU's package-travel rules (the UK adds ATOL). An agency that already holds those licences can point the booking list at its own booking system with the `LINK_…` settings.

## Run it in production

```bash
docker compose up -d
```

Before the first run, set these in `.env`:

| Setting | Why |
| --- | --- |
| `DATA_KEY` | Required. Encrypts stored data; `npm run setup` writes one. Keep it in a secrets manager, because losing it makes stored trips unreadable |
| `PUBLIC_ORIGIN` | Required. Your https address. Writes from any other site are refused |
| `TRUST_PROXY=1` | Behind one reverse proxy, so rate limits see real visitor IPs |

Put HTTPS in front with any reverse proxy, and set a spending limit on your Anthropic account as a final backstop. Production refuses to start without its safeguards.

- **Where data lives:** the encrypted `sancho-data` volume.
- **Image:** built in two stages, running as a non-root user with a health check at `/healthz`.
- **Without Docker:** `npm run build`, then `npm start`.

**Tuning**

| Setting | Default | Meaning |
| --- | --- | --- |
| `MAX_CONCURRENT_PLANS` | 4 | Plans running at once; extra plans queue rather than fail |
| `MESSAGES_PER_HOUR` | 30 | Per traveller (three times this per IP address) |
| `MESSAGES_PER_DAY` | 1000 | Across the whole server |
| `HOST`, `PORT`, `DATA_DIR` | `127.0.0.1`, `5180`, `data` | Where it listens and stores data |

## How it works

```
Browser (React)          Node server (Express)                     Outside services
───────────────          ─────────────────────                     ────────────────
Welcome, Chat, Plan  ──► /api/messages ──► job queue ──► intake ──► Claude (+ web search)
  EventSource ◄──────── /api/jobs/:id/events      │      planner ──► SerpApi, Geoapify,
  shared engine          /api/trips/:id/ops ──► shared engine       Open-Meteo, Frankfurter
  (instant edits)                                 │      media   ──► Unsplash, Pexels
                                                  ▼
                                       SQLite (WAL), encrypted rows
```

1. **Intake** (`server/intake.ts`). A quick structured call that asks at most two cards of up to three questions. The limit is enforced in code, not just the prompt.
2. **Planner** (`server/agent.ts`). A streaming tool-use agent on Claude Opus 5.5. It researches with web search and the data tools, then submits a trip that must pass schema validation, provenance tracing and the engine's checks. It gets up to two repair rounds.
3. **Engine** (`shared/engine.ts`). One set of rules shared by browser and server. The browser runs it for instant feedback; the server re-applies every named edit itself and never stores a trip the browser sends.
4. **Jobs** (`server/jobs.ts`). Each message returns a job id at once. Progress events are stored and streamed over Server-Sent Events, so a reconnect replays what was missed.
5. **Store** (`server/store.ts`). SQLite in WAL mode. Rows are sealed with AES-256-GCM and bound to their own id. Session tokens are stored only as hashes.

**API**

| Route | Purpose |
| --- | --- |
| `GET /api/status` | Whether live planning is on, plus brand and partner IDs (all public) |
| `GET /api/session`, `POST /api/session/reset`, `DELETE /api/session` | Restore, restart, or erase everything |
| `POST /api/session/handover`, `POST /api/session/join` | Make a one-time link for another device, or use one |
| `GET /api/admin/trips` | The operator's list of trips. Needs `ADMIN_TOKEN` as a bearer token |
| `POST /api/messages` | Send a message; returns a job id |
| `GET /api/jobs/:id/events` | Stream a job's progress |
| `GET /api/trips/:id` | View a trip (anyone with the link) |
| `POST /api/trips/:id/ops` | Edit: `swap`, `remove`, `hotel`, `transport`, `booked`, `pin`, `move`, or `{ "undo": true }` |
| `POST /api/trips/:id/alternatives` | Find replacements for one stop |
| `GET`/`POST /api/trips/:id/versions` | List versions, or start an idea |
| `POST /api/trips/:id/promote` | Make an idea the plan |
| `POST /api/trips/:id/copy` | Copy a shared trip into your own |
| `DELETE /api/trips/:id` | Delete a trip and its ideas |

Every write is checked against the caller's session, must be JSON from your own origin, and is validated with Zod.

## Security and privacy

- **Owners only:** only the person who made a trip can change it. Shared links are read-only.
- **Encrypted at rest:** chats, trips, job events and cached searches.
- **Strict headers:** a Content-Security-Policy with no inline code, HSTS and clickjacking protection in production.
- **Abuse limits:** rate limits per session, per IP and per day, and a 100 KB request limit.
- **Clean logs:** they never contain chat text or request bodies.
- **Retention:** sessions are deleted after 30 days unused, trips 30 days after they end, cached fares after 6 hours and photos after 30 days.

See [SECURITY.md](SECURITY.md) for the threat model and an operator checklist, and [PRIVACY.md](PRIVACY.md) for what each outside service sees.

## Project layout

| Path | What's there |
| --- | --- |
| `shared/types.ts` | Every data shape, validated with Zod |
| `shared/engine.ts` | Checks, edits, totals, versions and the booking list |
| `shared/sampleRoute.ts`, `shared/sampleTrip.ts` | The keyless Lisbon to Porto demo, and the Lisbon weekend it builds on |
| `server/index.ts` | Routes, ownership, versions and error handling |
| `server/agent.ts` | The planning agent and provenance rules |
| `server/intake.ts` | The question card |
| `server/tools.ts` | Flights, hotels, maps, weather and money |
| `server/photos.ts` | Photos and trailer clips |
| `server/jobs.ts`, `server/store.ts`, `server/security.ts`, `server/config.ts` | Background work, storage, security and settings |
| `src/` | The React app: `App`, `Chat`, `Plan`, `SwapSheet`, `Versions`, `Trailer`, `Handover`, `Admin` |
| `e2e/` | Whole journeys, through the real server and in a browser |

## Develop

Picking the project up? Start with [HANDOFF.md](HANDOFF.md): current status, design decisions, known gaps and suggested next steps.

```bash
npm test
```

```bash
npm run test:journeys
```

```bash
npm run test:browser
```

The browser tests need Chromium once: `npx playwright install chromium`.

- **`npm test`:** fast unit tests for the engine, store, jobs, config, provenance rules and photo selection.
- **`npm run test:journeys`:** starts the real server in production mode and walks through whole journeys over HTTP: planning, editing, ideas, sharing, handover, erasing mid-plan.
- **`npm run test:browser`:** builds the app and does the same in Chromium at laptop and phone sizes, with the strict security policy on.
- **What's real:** everything except Anthropic's API. `e2e/fakeAnthropic.ts` stands in for it and behaves like a fallible planner, so the tests prove Sancho catches bad plans. They don't measure how good Claude's plans are.
- **CI:** every pull request runs all three, then builds the Docker image, starts it and checks its data survives a restart.
- **Demo deploys:** `.github/workflows/pages.yml` tests, builds and publishes the keyless demo on every push to `main`. Set **Settings → Pages → Source** to **GitHub Actions** once.

## Known limits

- The planner's live runs depend on your API keys and on the free tiers' limits. Prices are quotes at search time or labelled estimates, never guarantees.
- Trains and buses link to a web search until you set `LINK_TRAIN` or `LINK_BUS`.
- Agoda has no built-in search link, because its search needs an internal city number. Use `LINK_STAY` with a link from your Agoda account.
- Booking.com asks for children's ages on its own page, because Sancho doesn't collect them.
- A device that already has trips can't join another device's session, so nothing gets buried.
- One server with SQLite comfortably handles thousands of travellers. See [Architecture](docs/ARCHITECTURE.md) for moving to Postgres and a shared queue.

## Credits

Photos and clips are by the photographers credited beside them, from [Unsplash](https://unsplash.com) and [Pexels](https://www.pexels.com). Weather by [Open-Meteo](https://open-meteo.com), whose free API is for non-commercial use, so commercial deployments need its paid plan. Exchange rates by [Frankfurter](https://frankfurter.dev).

## Licence

[MIT](LICENSE). Use it, change it and build on it, including commercially.
