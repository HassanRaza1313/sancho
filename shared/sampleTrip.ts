import { Trip } from "./types.ts";

const SOURCE = "https://www.visitlisboa.com/";

/** Linked from Unsplash, not stored in this repo, so the public demo needs no key and redistributes nothing. */
const unsplash = (id: string, handle: string, alt: string) => ({
  url: `https://images.unsplash.com/photo-${id}`,
  alt,
  credit: handle,
  creditUrl: `https://unsplash.com/@${handle}?utm_source=sancho&utm_medium=referral`,
  source: "Unsplash",
});

const photos = {
  hero: unsplash("1559597340-f90d0f1db623", "alexandrecpaulo", "Lisbon's hills and rooftops at golden hour"),
  "d1-castle": unsplash("1605641532626-5ab1dab56350", "veronikamartinelli", "Terracotta rooftops of Lisbon's old town"),
  "d1-tiles": unsplash("1762452494443-0583008a3b06", "johnny_slav", "Blue and white tiled wall with ornate patterns"),
  "d1-tram": unsplash("1585208798174-6cedd86e019a", "aayush_gupta", "Yellow tram on a Lisbon street"),
  "d1-sunset": unsplash("1626455613245-066bf428283c", "_karsten", "Lisbon's skyline in silhouette at sunset"),
  "d2-breakfast": unsplash("1774451606210-719a9017212e", "benjamin_chambon", "Rows of golden Portuguese custard tarts"),
  "d2-monastery": unsplash("1592814072894-3be483c61c1c", "thecreativv", "The carved stone facade of Jerónimos Monastery"),
  "d2-surf": unsplash("1575478844777-d8361533206b", "zachpearsonphoto", "Surfers on a Portuguese beach beside a fort"),
  "d3-pena": unsplash("1731273500789-7c9defe5a483", "eisner", "Yellow and red Pena Palace above green hills"),
  "d3-regaleira": unsplash("1696535203558-47e6461fbd8e", "amasiero", "Mossy spiral stairs of the Initiation Well"),
};

/** Synthetic demonstration data: hotels are invented and every price and rating is illustrative. */
export const sampleTrip: Trip = Trip.parse({
  id: "sample",
  sample: true,
  photos,
  title: "Long weekend in Lisbon",
  destination: "Lisbon, Portugal",
  summary: "Three unhurried days of tiled streets, river light and very good food.",
  heroQuery: "Lisbon rooftops golden hour",
  highlights: [
    { itemId: "d3-pena", moment: "You reach the palace as the mist lifts off the hills", when: "Day 3, 10:30am" },
    { itemId: "d2-breakfast", moment: "You eat a custard tart still warm from the oven", when: "Day 2, 9:30am" },
    { itemId: "d3-regaleira", moment: "You spiral down a mossy well into the tunnels below", when: "Day 3, 2:45pm" },
  ],
  whyNow: { text: "Mid-April: warm days, before the summer crowds (sample)", sourceUrl: SOURCE },
  startDate: "2027-04-16",
  endDate: "2027-04-19",
  currency: "EUR",
  budget: 1800,
  party: { adults: 2, children: 0 },
  prefs: { vibes: ["Culture", "Food"], pace: "balanced", dietary: ["vegetarian"] },
  assumptions: ["Two adults", "Economy flights", "Mid-range hotel", "Leaving from London"],
  beforeYouGo: [
    "Many tiled streets are steep and slippery after rain, so pack shoes with grip.",
    "Check whether your passport needs six months of validity for your nationality.",
  ],
  legs: [
    {
      id: "leg-out",
      from: "London",
      to: "Lisbon",
      selectedId: "out-a",
      options: [
        { id: "out-a", mode: "flight", carrier: "Sample Air", travelClass: "Economy", depart: "2027-04-16T07:10", arrive: "2027-04-16T10:00", stops: 0, price: 210, priceBasis: "estimate", why: "Direct and lands in time for lunch." },
        { id: "out-b", mode: "flight", carrier: "Budget Sample", travelClass: "Economy", depart: "2027-04-16T13:40", arrive: "2027-04-16T18:30", stops: 1, price: 140, priceBasis: "estimate", why: "Cheapest, but you lose the first afternoon." },
      ],
    },
    {
      id: "leg-back",
      from: "Lisbon",
      to: "London",
      selectedId: "back-a",
      options: [
        { id: "back-a", mode: "flight", carrier: "Sample Air", travelClass: "Economy", depart: "2027-04-19T19:05", arrive: "2027-04-19T21:50", stops: 0, price: 210, priceBasis: "estimate", why: "Leaves a full last day." },
      ],
    },
  ],
  stays: [
    {
      id: "stay-1",
      city: "Lisbon",
      checkIn: "2027-04-16",
      checkOut: "2027-04-19",
      selectedId: "h1",
      options: [
        { id: "h1", name: "Casa do Azulejo (sample)", area: "Alfama", why: "Best reviewed in budget, a short walk from the first day's stops.", nightly: 145, priceBasis: "estimate", rating: 4.8, reviewCount: 1240, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 38.7118, lng: -9.1308 },
        { id: "h2", name: "Hotel Rio Claro (sample)", area: "Baixa", why: "Central and flat, the easiest base if hills are a concern.", nightly: 165, priceBasis: "estimate", rating: 4.6, reviewCount: 2310, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 38.7106, lng: -9.1366 },
        { id: "h3", name: "Pensão da Graça (sample)", area: "Graça", why: "Lowest price here with a real view, but uphill from everything.", nightly: 110, priceBasis: "estimate", rating: 4.5, reviewCount: 640, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 38.7167, lng: -9.1303 },
        { id: "h4", name: "Quinta Verde Suites (sample)", area: "Príncipe Real", why: "A garden and a pool, worth it if this is the treat trip.", nightly: 240, priceBasis: "estimate", rating: 4.9, reviewCount: 410, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 38.7172, lng: -9.1488 },
      ],
    },
  ],
  days: [
    {
      id: "day-1",
      date: "2027-04-16",
      title: "Friday in Alfama",
      weather: "19°C, light cloud (sample)",
      items: [
        { id: "d1-transfer", kind: "transfer", title: "Metro to Alfama and drop bags", why: "The red and blue lines take you most of the way for a few euros.", start: "10:45", durationMin: 60, travelMin: 0, cost: 8, priceBasis: "estimate", lat: 38.7118, lng: -9.1308, alternatives: [] },
        { id: "d1-lunch", kind: "meal", meal: "lunch", title: "Tasca da Esquina (sample)", why: "Vegetarian plates in a small family room.", start: "12:30", durationMin: 75, travelMin: 6, cost: 34, priceBasis: "estimate", lat: 38.7125, lng: -9.1297, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d1-castle", kind: "activity", title: "São Jorge Castle", why: "The best first view of the city, and you are already nearby.", start: "14:15", durationMin: 120, travelMin: 12, cost: 30, priceBasis: "estimate", lat: 38.7139, lng: -9.1334, openFrom: "09:00", openTo: "21:00", sourceUrl: SOURCE, alternatives: [
          { id: "d1-tiles", kind: "activity", title: "National Tile Museum", why: "Quieter and indoors, a good call if it rains.", start: "14:15", durationMin: 105, travelMin: 20, cost: 16, priceBasis: "estimate", lat: 38.7247, lng: -9.1136, openFrom: "10:00", openTo: "18:00", sourceUrl: SOURCE },
          { id: "d1-tram", kind: "activity", title: "Walk the Tram 28 route", why: "Free, and a lively way to see the old quarters.", start: "14:15", durationMin: 150, travelMin: 8, cost: 0, priceBasis: "estimate", lat: 38.7131, lng: -9.1369, sourceUrl: SOURCE },
        ] },
        { id: "d1-fado", kind: "activity", title: "Fado evening in Alfama", why: "A small, seated show in the district where fado began.", start: "17:30", durationMin: 90, travelMin: 10, cost: 50, priceBasis: "estimate", lat: 38.7110, lng: -9.1290, sourceUrl: SOURCE, alternatives: [
          { id: "d1-sunset", kind: "activity", title: "Sunset at Miradouro da Senhora do Monte", why: "The highest viewpoint in the city, and free.", start: "17:30", durationMin: 75, travelMin: 15, cost: 0, priceBasis: "estimate", lat: 38.7193, lng: -9.1326, sourceUrl: SOURCE },
        ] },
        { id: "d1-dinner", kind: "meal", meal: "dinner", title: "Horta do Beco (sample)", why: "Vegetarian tasting menu near your hotel.", start: "19:45", durationMin: 90, travelMin: 8, cost: 62, priceBasis: "estimate", lat: 38.7116, lng: -9.1319, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
      ],
    },
    {
      id: "day-2",
      date: "2027-04-17",
      title: "Saturday in Belém",
      weather: "21°C, sunny (sample)",
      items: [
        { id: "d2-breakfast", kind: "meal", meal: "breakfast", title: "Pastéis at Belém", why: "Worth the queue, and it thins out before ten.", start: "09:30", durationMin: 45, travelMin: 30, cost: 12, priceBasis: "estimate", lat: 38.6975, lng: -9.2030, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d2-monastery", kind: "activity", title: "Jerónimos Monastery", why: "Timed entry skips the longest line in the city.", start: "10:30", durationMin: 105, travelMin: 5, cost: 36, priceBasis: "estimate", lat: 38.6979, lng: -9.2068, fixed: true, openFrom: "09:30", openTo: "18:00", sourceUrl: SOURCE, alternatives: [] },
        { id: "d2-lunch", kind: "meal", meal: "lunch", title: "Jardim do Rio (sample)", why: "A vegetarian-friendly riverside terrace.", start: "12:45", durationMin: 75, travelMin: 8, cost: 38, priceBasis: "estimate", lat: 38.6950, lng: -9.2050, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d2-maat", kind: "activity", title: "MAAT museum and riverfront", why: "Modern art, then a flat river walk back.", start: "14:15", durationMin: 120, travelMin: 12, cost: 22, priceBasis: "estimate", lat: 38.6959, lng: -9.1935, openFrom: "10:00", openTo: "19:00", sourceUrl: SOURCE, alternatives: [
          { id: "d2-tower", kind: "activity", title: "Belém Tower", why: "An icon, and close to lunch.", start: "14:15", durationMin: 60, travelMin: 10, cost: 16, priceBasis: "estimate", lat: 38.6916, lng: -9.2160, openFrom: "09:30", openTo: "18:00", sourceUrl: SOURCE },
          { id: "d2-surf", kind: "activity", title: "Surf lesson at Costa da Caparica", why: "Swap culture for adventure on a warm afternoon.", start: "14:15", durationMin: 270, travelMin: 45, cost: 90, priceBasis: "estimate", lat: 38.6443, lng: -9.2392, sourceUrl: SOURCE },
        ] },
        { id: "d2-dinner", kind: "meal", meal: "dinner", title: "Mesa Verde (sample)", why: "Plant-led Portuguese cooking in Bairro Alto.", start: "19:30", durationMin: 90, travelMin: 25, cost: 58, priceBasis: "estimate", lat: 38.7133, lng: -9.1456, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
      ],
    },
    {
      id: "day-3",
      date: "2027-04-18",
      title: "Sunday in Sintra",
      weather: "17°C, showers (sample)",
      items: [
        { id: "d3-train", kind: "transfer", title: "Train from Rossio to Sintra", why: "Forty minutes, frequent, and far easier than parking.", start: "09:00", durationMin: 45, travelMin: 15, cost: 10, priceBasis: "estimate", lat: 38.8000, lng: -9.3817, alternatives: [] },
        { id: "d3-pena", kind: "activity", title: "Pena Palace", why: "Book the first slot to beat the coach parties.", start: "10:30", durationMin: 150, travelMin: 25, cost: 40, priceBasis: "estimate", lat: 38.7876, lng: -9.3906, fixed: true, openFrom: "09:30", openTo: "18:30", sourceUrl: SOURCE, alternatives: [] },
        { id: "d3-lunch", kind: "meal", meal: "lunch", title: "Café da Vila (sample)", why: "Soups and vegetarian plates by the station.", start: "13:30", durationMin: 60, travelMin: 25, cost: 28, priceBasis: "estimate", lat: 38.7975, lng: -9.3885, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d3-regaleira", kind: "activity", title: "Quinta da Regaleira", why: "Gardens, tunnels and a spiral well.", start: "14:45", durationMin: 120, travelMin: 12, cost: 24, priceBasis: "estimate", lat: 38.7964, lng: -9.3958, openFrom: "09:30", openTo: "18:00", sourceUrl: SOURCE, alternatives: [] },
        { id: "d3-dinner", kind: "meal", meal: "dinner", title: "Taberna da Sé (sample)", why: "An easy vegetarian dinner close to your hotel.", start: "19:00", durationMin: 75, travelMin: 45, cost: 44, priceBasis: "estimate", lat: 38.7097, lng: -9.1330, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
      ],
    },
    {
      id: "day-4",
      date: "2027-04-19",
      title: "Monday by the river",
      weather: "20°C, clear (sample)",
      items: [
        { id: "d4-market", kind: "meal", meal: "breakfast", title: "Coffee at Time Out Market", why: "Open early, and a short ride from your hotel.", start: "10:00", durationMin: 60, travelMin: 15, cost: 16, priceBasis: "estimate", lat: 38.7070, lng: -9.1458, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d4-lx", kind: "activity", title: "LX Factory", why: "Bookshops and studios for last-minute gifts.", start: "11:30", durationMin: 120, travelMin: 20, cost: 0, priceBasis: "estimate", lat: 38.7036, lng: -9.1787, sourceUrl: SOURCE, alternatives: [] },
        { id: "d4-lunch", kind: "meal", meal: "lunch", title: "Prato Cheio (sample)", why: "A long last lunch before the airport.", start: "13:45", durationMin: 75, travelMin: 8, cost: 36, priceBasis: "estimate", lat: 38.7040, lng: -9.1770, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d4-airport", kind: "transfer", title: "Collect bags and head to the airport", why: "Leaves a comfortable margin for your evening flight.", start: "15:30", durationMin: 60, travelMin: 20, cost: 18, priceBasis: "estimate", lat: 38.7742, lng: -9.1342, alternatives: [] },
      ],
    },
  ],
});
