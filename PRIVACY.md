# Privacy

Sancho is built to know as little about travellers as possible. If you run Sancho for others, you are the data controller; this page describes what the software does so you can write your own notice.

## What is collected

- **What travellers type**: destination, dates, party size, budget, trip style and, if they mention it, diet. Diet can reveal religion or health, which the GDPR treats as special-category data, so it is only used to plan meals and never for anything else.
- **The trips Sancho builds.**
- **A random session cookie.** It is the only cookie, it's strictly necessary, and it holds no personal data, so no cookie banner is needed.

Sancho never asks for a name, email, phone number, account or payment details.

## Where it goes

To plan a trip, the relevant parts are sent to:

| Processor | Purpose | What it receives |
| --- | --- | --- |
| Anthropic | Planning and conversation | The conversation and trip |
| SerpApi | Flight and hotel prices | Airports, dates, party size, city |
| Geoapify | Places and travel times | Place names and coordinates |
| Open-Meteo | Weather | Coordinates and dates |
| Frankfurter | Exchange rates | Currency codes |
| Unsplash, Pexels | Photos and trailer video clips | Place names. Photos and clips load directly from them, so they see the visitor's IP address. Clips only load when the traveller opens the trailer, and never with Save-Data or reduced motion on |

**The people running a copy** can switch on an operator page listing trips: title, destination, dates, number of people, cost and how much is booked. It shows no chats, diets or notes. The privacy sheet tells travellers when it's on. If you switch it on, say so in your own notice.

No analytics, advertising or tracking services are used inside Sancho.

**Booking links** open the provider's own site, such as Booking.com or Aviasales. Links carry the search details needed to pre-fill it, such as the city, dates and party size. If the operator has set partner IDs, the link also carries the operator's ID, which identifies the operator and not the traveller. The provider may set its own cookies to credit the booking, under its own privacy policy. Nothing is sent until the traveller opens a link.

## How long it's kept

- **Conversations:** deleted after 30 days without activity.
- **Trips:** deleted 30 days after the trip ends, or 30 days after creation if that's later.
- **Cached searches:** fares after 6 hours, photos after 30 days.
- **Planning progress events:** deleted a day after the job finishes.

Everything is encrypted at rest with AES-256-GCM.

## Traveller controls

- **Delete trip** erases a trip, its history and any ideas made from it immediately.
- **Use on another device** makes a one-time link that lets a second device into the same session. Both can then change and erase everything. The link lasts 10 minutes and works once.
- **Privacy, then "Erase everything about me"** stops any plan in progress and deletes the session, the conversation and every trip it made, and clears the cookie. It applies to every device that shares the session.
- Anyone with a trip's link can view it, but only its creator can change or delete it.
