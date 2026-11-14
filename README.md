# Sancho

Meet Sancho, your AI travel buddy. Tap a feeling or type a wish, answer one quick card, and get a complete trip you can check, change and book. Every plan is checked by code for timing, budget, meals and opening hours, and every rating and booking link traces to a real source.

Open source and self-hostable.

## Try it in two minutes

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

Open http://localhost:5180. The sample trip works even before you add a key. At start-up Sancho prints a checklist of what's switched on and what each missing key would add.

## Keys

| Key | Cost | What it adds |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Pay as you go, required for live planning | The agent, plus web search for sights, restaurants and hours |
| `SERPAPI_KEY` | Free, 250 searches a month | Live flight fares, plus hotel prices, ratings and photos |
| `GEOAPIFY_KEY` | Free, 3,000 credits a day | Coordinates and real routing times |
| `UNSPLASH_ACCESS_KEY` | Free, 50 lookups an hour until approved | Destination and activity photos |
| `PEXELS_API_KEY` | Free, 200 lookups an hour | Backup photos and trailer video clips |

Weather (Open-Meteo) and exchange rates (Frankfurter) need no key. Without the free keys, Sancho uses web search and labels those prices as estimates, or shows colour posters instead of photos.

## Run it in production

```bash
docker compose up -d
```

Before the first run, set `PUBLIC_ORIGIN` (your https address) and `TRUST_PROXY=1` in `.env`, and put HTTPS in front with any reverse proxy. Production refuses to start without an encryption key and an allowed origin. Data lives in the `sancho-data` volume, encrypted.

Without Docker, use `npm run build`, then `npm start`.

## How it works

1. **Intake** (`server/intake.ts`). Up to 3 tap-to-answer questions on one card, at most twice. Anything skipped becomes a visible assumption the traveller can change.
2. **Planner** (`server/agent.ts`). Researches flights, hotels, sights and food with real tools, then submits a structured trip.
3. **Checks** (`shared/engine.ts`). Code, not the model, tests every plan for travel time, opening hours, meals, diet, budget, pace and departure margins. Failures go back to be fixed.
4. **Provenance.** Ratings, booking links, hotel photos and urgency claims must trace to a page the agent actually retrieved, or they're removed.
5. **Swaps, pins and moves.** Instant and model-free. Only what the new timing forces moves, the impact is previewed first, and ⌘Z undoes it. Pinned must-sees survive every re-plan.
6. **Several places.** Name a few cities and Sancho builds the route, splits the nights, and checks every journey between them and every night's bed.
7. **Ideas and compare.** "What if we went luxury?" re-plans a copy beside your plan. Up to three versions, compared on cost, travel time, longest day and what's different. One tap makes an idea the plan, and the old plan is kept.
8. **Trailer.** A 20-second preview of your own stops, with Pexels clips where they help and photos where they don't.
9. **Booking list.** Everything from home and back in the order it happens, each link pre-filled with your dates.
10. **Background jobs.** Planning keeps going if the phone locks or the page reloads.

Booking happens on provider sites. Sancho never takes payment, so it never becomes the legal seller of a package holiday. An agency that holds those licences can connect its own booking supplier per row later.

## Run it as your own brand

Agencies and companies can run their own copy: set `BRAND_NAME`, `BRAND_ACCENT` and your partner ids in `.env` (see `.env.example`). Every stored trip carries a `WORKSPACE` tag, so several brands can later share one server without a data migration. Partner ids only tag links to that partner; they never change rankings.

**Earning on bookings.** Join each programme once and paste its id into `.env`; links are then built per trip, so there's nothing to paste per destination. With `BOOKING_AFFILIATE_ID` set, every stay opens on Booking.com with the dates filled in. With `GETYOURGUIDE_PARTNER_ID`, every ticket opens on GetYourGuide. With `TRAVELPAYOUTS_MARKER`, flights open on Aviasales. Any link the planner found on another site stays on the booking list as a second option.

## Read more

- [Architecture and scaling](docs/ARCHITECTURE.md)
- [Security](SECURITY.md)
- [Privacy](PRIVACY.md)
- [Design system](DESIGN.md)

## Publish a demo

`.github/workflows/pages.yml` publishes a keyless demo with the welcome screen and sample trip. Push to `main`, then set **Settings → Pages → Source** to **GitHub Actions**. Live planning needs the Node server, so it's off in the Pages demo.

## Develop

```bash
npm test
```

```bash
npm run build
```

## Credits

Photos are by the photographers credited beside them, from [Unsplash](https://unsplash.com) and [Pexels](https://www.pexels.com). Weather by [Open-Meteo](https://open-meteo.com), whose free API is for non-commercial use, so commercial deployments need its paid plan.

## Licence

[MIT](LICENSE). Use it, change it and build on it, including commercially.
