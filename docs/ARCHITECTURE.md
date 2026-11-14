# Architecture

## The shape of it

```
Browser (React)          Node server (Express)                        Outside services
───────────────          ─────────────────────                        ────────────────
Welcome, Chat, Plan  ──► /api/messages ──► job queue ──► intake ──► Anthropic (+ web search)
  EventSource ◄──────── /api/jobs/:id/events     │       planner ──► SerpApi, Geoapify,
  shared engine          /api/trips/:id/ops ──► shared engine        Open-Meteo, Frankfurter
  (instant edits)                                │       photos  ──► Unsplash, Pexels
                                                 ▼
                                      SQLite (WAL), encrypted rows
```

- **One engine, two places.** `shared/engine.ts` holds every rule: timings, budget, swaps, checks. The browser runs it for instant feedback; the server runs the same code as the source of truth.
- **The model proposes, code verifies.** The planner's output is validated with Zod, checked by the engine, and traced to real sources before anyone sees it.
- **Plans are background jobs.** A message returns a job id at once. Progress events are stored, so a locked phone or a reload resumes exactly where it left off.

## Capacity today

One server with SQLite in WAL mode. Reads and writes are small and indexed, so the database is not the constraint. The constraint is how many plans run at once, set by `MAX_CONCURRENT_PLANS` and your Anthropic rate limits; extra plans queue rather than fail.

A single modest server comfortably handles thousands of travellers and hundreds of trips a day.

## Growing past one server

Each piece has one place to change:

1. **Database.** Move the functions in `server/store.ts` to Postgres. The interface (`sessions`, `trips`, `jobs`, `cache`, `allow`) stays the same.
2. **Job queue.** Replace the in-process queue in `server/jobs.ts` with a shared queue (Postgres `SKIP LOCKED`, Redis or a cloud queue), and fan events out with Postgres `LISTEN/NOTIFY` or Redis pub/sub. Then any number of web servers and workers can run.
3. **Rate limits and cache.** Move `allow()` and `cache` to Redis for speed at high volume.
4. **Static assets.** `dist/assets` files are content-hashed and served `immutable`, so put a CDN in front with no extra configuration.
5. **Fares and availability.** Free SerpApi tiers suit a demo or a small audience. At scale, contract with a fares and inventory provider and swap `search_flights` and `search_hotels` in `server/tools.ts`.

Booking.com-scale traffic also needs multi-region deployment and dedicated operations. That's beyond any codebase alone, but nothing here blocks it.

## Files

| Path | Responsibility |
| --- | --- |
| `shared/types.ts` | Every data shape, validated with Zod |
| `shared/engine.ts` | Trip rules, checks, edits and booking order |
| `server/index.ts` | HTTP routes, ownership and error handling |
| `server/agent.ts` | The planning agent and provenance checks |
| `server/intake.ts` | The short question card |
| `server/tools.ts` | Flights, hotels, maps, weather and money |
| `server/photos.ts` | Destination photos, and Pexels clips for the trailer |
| `server/jobs.ts` | Background work and progress streaming |
| `server/store.ts` | Database, encryption, retention and rate limits |
| `server/security.ts` | Headers, origin checks and session cookies |
| `server/config.ts` | Settings, validated at start-up |
| `src/` | The web app |
