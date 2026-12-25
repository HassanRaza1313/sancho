import { sampleTrip } from "./sampleTrip.ts";
import { Trip } from "./types.ts";

const SOURCE = "https://visitporto.travel/";

const unsplash = (id: string, handle: string, alt: string) => ({
  url: `https://images.unsplash.com/photo-${id}`,
  alt,
  credit: handle,
  creditUrl: `https://unsplash.com/@${handle}?utm_source=sancho&utm_medium=referral`,
  source: "Unsplash",
});

const [out] = sampleTrip.legs;
const [lisbon] = sampleTrip.stays;
const [day1, day2, day3, day4] = sampleTrip.days;

/** The public demo: the Lisbon weekend, then a train north to Porto, so routes and journeys between cities show too. */
export const sampleRoute: Trip = Trip.parse({
  ...sampleTrip,
  title: "Lisbon to Porto by train",
  destination: "Portugal",
  summary: "Three days of tiled streets and river light in Lisbon, then north by train for bookshops, bridges and port.",
  heroQuery: "Porto bridge sunset",
  photos: {
    ...sampleTrip.photos,
    hero: unsplash("1730589993301-0b583f79b808", "lemosphotographypt", "Porto's hillside and the Dom Luís bridge at sunset"),
    "d5-lello": unsplash("1532682908332-165811c1f832", "ivoafr", "Carved shelves and the red stairs of Livraria Lello"),
    "d5-saobento": unsplash("1597182960573-113aa81d68e9", "ross_savchyn", "The tiled entrance hall of São Bento station"),
    "d5-cellars": unsplash("1717319617441-c58100979e92", "alizeynalli", "Boats on the Douro river in Porto"),
    "d6-ribeira": unsplash("1697096910974-dacdef90bf36", "threelions", "Tiled houses with iron balconies in Ribeira"),
  },
  highlights: [
    { itemId: "d3-pena", moment: "You reach the palace as the mist lifts off the hills", when: "Day 3, 10:30am" },
    { itemId: "d5-lello", moment: "You climb the red stairs before the crowds find them", when: "Day 5, 10am" },
    { itemId: "d6-ribeira", moment: "You wander tiled lanes down to the river one last time", when: "Day 6, 11am" },
  ],
  endDate: "2027-04-21",
  budget: 2600,
  assumptions: [...sampleTrip.assumptions, "Three nights in Lisbon, two in Porto"],
  legs: [
    { ...out, fromCode: "LON", toCode: "LIS" },
    {
      id: "leg-north",
      from: "Lisbon",
      to: "Porto",
      selectedId: "north-train",
      options: [
        { id: "north-train", mode: "train", carrier: "Sample Rail", travelClass: "Second class", depart: "2027-04-19T16:30", arrive: "2027-04-19T19:30", stops: 0, price: 62, priceBasis: "estimate", why: "City centre to city centre, with the coast out of the window." },
        { id: "north-bus", mode: "bus", carrier: "Sample Coaches", travelClass: "Standard", depart: "2027-04-19T16:15", arrive: "2027-04-19T19:45", stops: 0, price: 28, priceBasis: "estimate", why: "Half the price for half an hour more." },
        { id: "north-flight", mode: "flight", carrier: "Sample Air", travelClass: "Economy", depart: "2027-04-19T18:30", arrive: "2027-04-19T19:30", stops: 0, price: 120, priceBasis: "estimate", why: "An hour in the air, but longer door to door." },
      ],
    },
    {
      id: "leg-home",
      from: "Porto",
      to: "London",
      fromCode: "OPO",
      toCode: "LON",
      selectedId: "home-a",
      options: [
        { id: "home-a", mode: "flight", carrier: "Sample Air", travelClass: "Economy", depart: "2027-04-21T18:40", arrive: "2027-04-21T21:00", stops: 0, price: 190, priceBasis: "estimate", why: "Leaves most of a last day." },
      ],
    },
  ],
  stays: [
    lisbon,
    {
      id: "stay-2",
      city: "Porto",
      checkIn: "2027-04-19",
      checkOut: "2027-04-21",
      selectedId: "p1",
      options: [
        { id: "p1", name: "Casa da Ribeira (sample)", area: "Ribeira", why: "On the river, a flat walk from the first morning's stops.", nightly: 130, priceBasis: "estimate", rating: 4.7, reviewCount: 980, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 41.1409, lng: -8.6130 },
        { id: "p2", name: "Hotel dos Clérigos (sample)", area: "Clérigos", why: "Top of the hill, closest to the bookshop and cafés.", nightly: 155, priceBasis: "estimate", rating: 4.8, reviewCount: 1430, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 41.1458, lng: -8.6146 },
        { id: "p3", name: "Quarto Azul (sample)", area: "Bonfim", why: "The best value here, in a quiet local quarter.", nightly: 88, priceBasis: "estimate", rating: 4.5, reviewCount: 520, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 41.1490, lng: -8.5980 },
        { id: "p4", name: "Solar do Douro (sample)", area: "Gaia", why: "The view of the city across the water, for a treat.", nightly: 230, priceBasis: "estimate", rating: 4.9, reviewCount: 610, ratingSource: "Sample data", sourceUrl: SOURCE, lat: 41.1370, lng: -8.6140 },
      ],
    },
  ],
  days: [
    { ...day1, city: "Lisbon" },
    { ...day2, city: "Lisbon" },
    { ...day3, city: "Lisbon" },
    {
      ...day4,
      city: "Porto",
      title: "Monday, north to Porto",
      items: [
        ...day4.items.slice(0, 3),
        { id: "d4-station", kind: "transfer", title: "Collect bags and head to Santa Apolónia", why: "Leaves time for a coffee before the train.", start: "15:10", durationMin: 30, travelMin: 8, cost: 12, priceBasis: "estimate", lat: 38.7138, lng: -9.1226, alternatives: [] },
        { id: "d4-dinner", kind: "meal", meal: "dinner", title: "Tasca do Cais (sample)", why: "A late, easy vegetarian supper by the river.", start: "20:15", durationMin: 75, travelMin: 30, cost: 46, priceBasis: "estimate", lat: 41.1406, lng: -8.6122, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
      ],
    },
    {
      id: "day-5",
      date: "2027-04-20",
      city: "Porto",
      title: "Tuesday among tiles and books",
      weather: "18°C, sunny (sample)",
      items: [
        { id: "d5-breakfast", kind: "meal", meal: "breakfast", title: "Padaria do Bairro (sample)", why: "Good coffee and warm bread on the way up the hill.", start: "09:00", durationMin: 40, travelMin: 12, cost: 14, priceBasis: "estimate", lat: 41.1450, lng: -8.6135, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d5-lello", kind: "activity", title: "Livraria Lello", why: "Timed entry, and the first slots are the calmest.", start: "10:00", durationMin: 60, travelMin: 6, cost: 20, priceBasis: "estimate", lat: 41.1469, lng: -8.6149, fixed: true, openFrom: "09:00", openTo: "19:30", sourceUrl: SOURCE, alternatives: [] },
        { id: "d5-saobento", kind: "activity", title: "São Bento station", why: "Twenty thousand painted tiles in a working station, and free.", start: "11:20", durationMin: 40, travelMin: 10, cost: 0, priceBasis: "estimate", lat: 41.1456, lng: -8.6103, sourceUrl: SOURCE, alternatives: [] },
        { id: "d5-lunch", kind: "meal", meal: "lunch", title: "Mercado Verde (sample)", why: "Market plates with plenty for vegetarians.", start: "12:30", durationMin: 75, travelMin: 10, cost: 32, priceBasis: "estimate", lat: 41.1490, lng: -8.6070, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d5-cellars", kind: "activity", title: "Port cellars in Gaia", why: "Walk over the bridge, then taste in the cool of the lodges.", start: "14:30", durationMin: 120, travelMin: 25, cost: 44, priceBasis: "estimate", lat: 41.1373, lng: -8.6120, openFrom: "10:00", openTo: "18:30", sourceUrl: SOURCE, alternatives: [
          { id: "d5-serralves", kind: "activity", title: "Serralves museum and gardens", why: "Modern art and a treetop walk, if you'd rather skip the wine.", start: "14:30", durationMin: 135, travelMin: 25, cost: 40, priceBasis: "estimate", lat: 41.1597, lng: -8.6597, openFrom: "10:00", openTo: "19:00", sourceUrl: SOURCE },
          { id: "d5-foz", kind: "activity", title: "Tram to the sea at Foz", why: "An old tram along the river to the Atlantic.", start: "14:30", durationMin: 150, travelMin: 15, cost: 12, priceBasis: "estimate", lat: 41.1480, lng: -8.6750, sourceUrl: SOURCE },
        ] },
        { id: "d5-dinner", kind: "meal", meal: "dinner", title: "Cozinha da Ponte (sample)", why: "Plant-led cooking with the bridge lit up outside.", start: "19:30", durationMin: 90, travelMin: 15, cost: 56, priceBasis: "estimate", lat: 41.1402, lng: -8.6110, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
      ],
    },
    {
      id: "day-6",
      date: "2027-04-21",
      city: "Porto",
      title: "Wednesday, one last wander",
      weather: "19°C, light cloud (sample)",
      items: [
        { id: "d6-breakfast", kind: "meal", meal: "breakfast", title: "Café do Rio (sample)", why: "Slow coffee on the quay.", start: "09:45", durationMin: 60, travelMin: 5, cost: 14, priceBasis: "estimate", lat: 41.1407, lng: -8.6140, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d6-ribeira", kind: "activity", title: "Ribeira's back lanes", why: "Steep, tiled and quieter one street up from the water.", start: "11:00", durationMin: 105, travelMin: 5, cost: 0, priceBasis: "estimate", lat: 41.1415, lng: -8.6135, sourceUrl: SOURCE, alternatives: [] },
        { id: "d6-lunch", kind: "meal", meal: "lunch", title: "Mesa do Douro (sample)", why: "A last long lunch by the river.", start: "13:00", durationMin: 75, travelMin: 8, cost: 38, priceBasis: "estimate", lat: 41.1404, lng: -8.6155, dietary: ["vegetarian"], sourceUrl: SOURCE, alternatives: [] },
        { id: "d6-airport", kind: "transfer", title: "Collect bags and take the metro to the airport", why: "Direct, and leaves a comfortable margin.", start: "14:50", durationMin: 60, travelMin: 10, cost: 6, priceBasis: "estimate", lat: 41.2370, lng: -8.6700, alternatives: [] },
      ],
    },
  ],
});
