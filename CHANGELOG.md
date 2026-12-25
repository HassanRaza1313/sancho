# Changelog

## Unreleased

**New**

- **Use on another device:** a one-time link carries the chat and trips to another phone or laptop, with no account.
- **Your own booking links:** `LINK_FLIGHT`, `LINK_TRAIN`, `LINK_BUS`, `LINK_STAY` and `LINK_TICKET` send bookings to an agency's system or any partner.
- **Operator page:** `/admin` lists a workspace's trips when `ADMIN_TOKEN` is set. No chats or diets.
- **Two-city demo:** the sample now runs from Lisbon to Porto by train.
- Flight links carry children and the cabin. Journeys in the booking list show a train, bus, car or ferry icon.
- Journey tests over HTTP and in a browser, and CI that also builds and runs the Docker image.

**Fixed**

- Erasing your data while a plan was being made crashed the server for everyone, and could save the chat again.
- A new idea on a freshly planned trip didn't appear until the page was reloaded.
- Making several quick edits could undo one of them.
- Edits made while a chat request was replanning the trip were silently overwritten.
- A booked tick stayed on after switching to a different hotel or journey, or promoting an idea.
- Removing a highlighted stop could make the next chat request fail, and the highlight stayed on show.
- The hotel in the next city was listed before the journey there.
- Every small database write waited for the disk, slowing everyone on a slow drive.
- Updated Vite to fix a critical vulnerability in its development server.

## 1.0.2 (25 December 2026)

Documentation only. The app is unchanged.

- Product, design, security, privacy and architecture documents now cover versions, multi-city trips, the trailer, the booking list and partner links.
- `.env.example` lists every setting, including `PORT`, `DATA_DIR` and `ANTHROPIC_AUTH_TOKEN`.
- Added this changelog.

## 1.0.1 (25 December 2026)

Documentation only. The app is unchanged.

- Added [HANDOFF.md](HANDOFF.md): status, design decisions, known gaps and next steps.

## 1.0.0 (7 December 2026)

First public release.

- **Planning:** a short intake, then a whole trip with transport, hotels, timed days, meals and a budget, for one city or several.
- **Checks:** code verifies travel time, opening hours, meals, diet, pace, departure margins, a bed every night and budget. Ratings, links and claims must trace to a page the planner read.
- **Editing:** swap, pin, move, remove, change hotel or transport, and undo.
- **Versions:** try up to two ideas beside the plan, compare them and promote one.
- **Trailer:** a short preview of the traveller's own stops.
- **Booking list:** journey order, pre-filled links and optional partner IDs.
- **Running your own:** brand settings, encrypted storage, no accounts, a Docker setup and a keyless demo.
