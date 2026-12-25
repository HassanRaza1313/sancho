# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + TypeScript front end, small Node + TypeScript server (user's choice). The plan engine is shared by both.

## Users

Leisure travellers planning a whole trip: couples, families, friend groups, solo adventurers. They start with a vague wish, usually on a phone in a spare moment, and finish on whichever screen is nearest. They will not fill in a long form and they do not want fifty hotel tabs open.

## Product Purpose

Turn an open-ended travel wish into a fully executable plan, for one city or several: transport, stays, timed days, food, costs, and a booking list in journey order. Success is a traveller reaching a plan they trust and clicking through to book.

## Positioning

The model proposes, code verifies. Every plan passes a deterministic practicality check on time, money, opening hours and diet, and a swap changes only what it must and shows exactly what moved. Travellers compare whole trips, not single bookings, and commission never changes a recommendation.

## Operating Context

One chat that hands over to one living plan. Phone: chat and plan are two views of one flow. Laptop: side by side. Booking happens on partner sites through deep links; Sancho never takes payment.

## Capabilities and Constraints

- Intake asks at most two rounds of tappable questions, then plans on stated assumptions the traveller can edit.
- Recommendations are shortlists of 4 to 5, never open-ended catalogues, and each must trace to a source seen in this session.
- Trips can cover several cities, with nights split between them and a journey for each hop. Must-sees are pinned and survive re-planning.
- Versions: a traveller can try up to two ideas beside the main plan, compare all three on numbers, and make any one the plan. Three is the ceiling, to avoid choice overload.
- Trip trailer: a short preview built only from the traveller's own stops, using real photos and Pexels clips. No AI-generated people or scenery.
- Data sources: Claude web search, SerpApi (Google Flights and Hotels, free tier), Geoapify (geocoding and routing, free tier), Open-Meteo, Frankfurter. Photos: Unsplash, with Pexels as backup; trailer clips: Pexels. All free. Paid data services are out of scope.
- Open-source, self-hostable product for individuals and companies. The repo holds no keys and no photo files, only links. A keyless demo also runs on a static host.
- No sign-up by design: a private cookie identifies the traveller, shared links are read-only, and travellers can erase everything themselves.
- Prices are quotes at search time or labelled estimates, never guarantees.
- Revenue: optional partner IDs add commission to booking links, disclosed beside the links. Companies can run their own copy under their own name and accent colour, send bookings to their own booking system, and see a list of planned trips without chats or diets.
- No accounts, by choice: a one-time link carries a session to another device without asking for a name, email or password.
- No payments or in-app booking in version 1.

## Brand Commitments

Name: Sancho, after Sancho Panza, Don Quixote's loyal and down-to-earth companion: the original travel buddy. Sancho is a character, not a logo: he speaks as "I", and people ask him for things by name. He always says he's an AI and never pretends to be a person.

Voice: Sancho, a well-travelled, practical friend who is excited for you. Warm, specific, never pushy.

Persuasion rule: desire plus true urgency. Sell anticipation in the second person, from the traveller's own plan. Urgency is allowed only when it is true and traceable: real seasons, real fare check times, real timed tickets. Never invented scarcity, demand or deadlines.

## Evidence on Hand

No customers, testimonials, benchmarks or press exist. None may be implied. People in photos set the scene and are never presented as customers. Traveller stories wait for real trips. A hotel shows only its own photo. The built-in sample trip uses synthetic data and must stay labelled as such.

## Product Principles

- Value before effort: show a draft plan before asking for more.
- Curate, don't catalogue: a short ranked list beats endless choice, and three versions beat ten.
- Neutral advice: what earns commission never affects what is recommended.
- Never present a guess as a fact: every price and rating shows where it came from.
- Smallest possible change: a swap never disturbs what it does not have to.
- The plan must work on the ground: travel time, meals and rest are part of the plan.
- Dream, then do: full colour and photos while imagining the trip, bright and readable while working on it.

## Accessibility & Inclusion

WCAG 2.2 AA. Every action works by keyboard and screen reader, touch targets are at least 44px, and motion respects reduced-motion settings.
