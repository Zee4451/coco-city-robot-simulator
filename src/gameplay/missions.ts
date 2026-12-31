import type { Place } from "./locations";

export type Stage = "offer" | "to_pickup" | "pickup" | "preparing" | "loading" | "to_customer" | "arrived" | "waiting_customer" | "handoff";
export type CargoAction = "unlock" | "open" | "load" | "unload" | "close" | "lock";

export interface Cargo { locked: boolean; open: boolean; loaded: boolean }
export interface Mission {
  restaurant: Place; customer: Place; items: string; weight: number; pay: number; stage: Stage;
  timer: number; elapsed: number; limit: number; condition: number; collisions: number; distance: number;
}
export interface Result { restaurant: string; customer: string; rating: number; pay: number; tip: number; time: number; condition: number; collisions: number; onTime: boolean }

export const STAGE_TEXT: Record<Stage, string> = {
  offer: "New order available", to_pickup: "Drive to the restaurant", pickup: "Check in with restaurant staff", preparing: "Order is being prepared…",
  loading: "Load and secure the order", to_customer: "Deliver to the customer", arrived: "Notify the customer", waiting_customer: "Customer is coming out…", handoff: "Complete the handoff",
};

const MENU = ["2 poke bowls + miso soup", "Margherita pizza + salad", "3 tacos al pastor + horchata", "Burrito bowl + chips", "Pad thai + spring rolls", "Iced lattes + pastries", "Sushi platter for two", "Veggie burger + fries"];

export function makeMission(restaurants: Place[], customers: Place[], from: { x: number; z: number }, maxLeg = 260): Mission {
  if (!restaurants.length || !customers.length) {
    throw new Error("Cannot create mission: missing restaurant or customer locations");
  }
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const near = restaurants.filter((r) => dist(r, from) < maxLeg && dist(r, from) > 20);
  const r = (near.length ? near : restaurants)[Math.floor(Math.random() * (near.length || restaurants.length))];
  const cs = customers.filter((c) => dist(c, r) > 60 && dist(c, r) < maxLeg);
  const c = (cs.length ? cs : customers)[Math.floor(Math.random() * (cs.length || customers.length))];
  const total = dist(from, r) + dist(r, c);
  return {
    restaurant: r, customer: c, items: MENU[Math.floor(Math.random() * MENU.length)], weight: Math.round((2 + Math.random() * 7) * 10) / 10,
    pay: Math.round((3.5 + total * 0.018) * 100) / 100, stage: "offer", timer: 0, elapsed: 0, limit: Math.round(total * 1.35 / 1.8 + 90), condition: 100, collisions: 0, distance: total,
  };
}

export function score(m: Mission): Result {
  const onTime = m.elapsed <= m.limit;
  let rating = 5 - (100 - m.condition) / 22 - m.collisions * 0.25 - (onTime ? 0 : Math.min(2, (m.elapsed - m.limit) / 60 + 0.5));
  rating = Math.max(1, Math.round(rating * 10) / 10);
  const tip = Math.round(Math.max(0, rating - 3) * 2 * 100) / 100;
  return { restaurant: m.restaurant.name, customer: m.customer.name, rating, pay: m.pay, tip, time: m.elapsed, condition: Math.round(m.condition), collisions: m.collisions, onTime };
}

export interface Challenge {
  id: string; name: string; desc: string; time: "morning" | "afternoon" | "sunset" | "night"; weather: "clear" | "cloudy" | "heavy rain" | "fog";
  battery?: number; limit?: number; setup?: "crowd" | "blocked" | "narrow" | "surprise";
}
export const CHALLENGES: Challenge[] = [
  { id: "crowd", name: "Crowded Sidewalk", desc: "Lunch rush. Thread through groups of pedestrians without bumping anyone.", time: "afternoon", weather: "clear", setup: "crowd" },
  { id: "rain", name: "Heavy Rain Delivery", desc: "Low traction and poor visibility after dusk. Keep the food intact.", time: "night", weather: "heavy rain" },
  { id: "blocked", name: "Blocked Route", desc: "Unmapped construction closes your path. Find a way around.", time: "morning", weather: "cloudy", setup: "blocked" },
  { id: "battery", name: "Limited Battery", desc: "Start at 14 %. Drive efficiently or detour to a charger.", time: "sunset", weather: "clear", battery: 0.14 },
  { id: "narrow", name: "Narrow Squeeze", desc: "Street works leave narrow gaps along the route. Precision driving.", time: "afternoon", weather: "clear", setup: "narrow" },
  { id: "surprise", name: "Sudden Obstruction", desc: "Someone will step right into your path. Stay alert in the fog.", time: "morning", weather: "fog", setup: "surprise" },
];
