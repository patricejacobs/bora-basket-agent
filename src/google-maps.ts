/**
 * The two Google Maps calls this shop has any use for, and nothing else.
 *
 * Both are asked ONCE, by hand, from a script a person runs — never from the
 * path a customer or a driver is waiting on. A delivery that cannot be
 * priced because somebody else's API is slow is a worse shop than one whose
 * prices are a little rough, and the answers these give are facts about
 * Guyana's roads: they do not change between Tuesday and Wednesday.
 *
 *   roadDistance()  how far it really is by road, round the river rather
 *                   than across it
 *   geocodePlace()  where a village is, for the ones OpenStreetMap had
 *                   never heard of
 *
 * No key, no calls. Every caller is a script that prints what it would
 * change and writes a file for a person to read, so a missing key is an
 * explanation rather than a failure.
 *
 * And asked ONCE EVER, not once per run: both go through ./maps-cache.ts,
 * which keeps Google's reply on disk. A second run of `npm run roads` costs
 * nothing, which is the whole point — the answers are facts about Guyana's
 * roads, and a bill for asking the same question twice buys nothing.
 */
import fs from 'node:fs';
import { config } from './config.ts';
import * as repo from './db/repo.ts';
import { askJson, cacheKey } from './maps-cache.ts';

const KEY = process.env.GOOGLE_MAPS_KEY?.trim() ?? '';

export function mapsKeySet(): boolean {
  return KEY.length > 20;
}

export type Point = { latitude: number; longitude: number };

/** The grocery's pickup pin as data/outlets.csv has it, when the row has none. */
function groceryPinFromFile(): Point | null {
  try {
    const text = fs.readFileSync('./data/outlets.csv', 'utf8');
    for (const line of text.split(/\r?\n/)) {
      if (!/^GROCERY,/i.test(line)) continue;
      // The address is quoted and holds commas, so the coordinates are taken
      // from the END of the row rather than by counting from the front.
      const nums = line.match(/,(-?\d+\.\d+),(-?\d+\.\d+),/);
      if (!nums) return null;
      return { latitude: Number(nums[1]), longitude: Number(nums[2]) };
    }
  } catch {
    return null;
  }
  return null;
}

/** Metres and seconds by road, or null when Google cannot route it. */
export async function roadDistance(
  from: Point,
  to: Point,
): Promise<{ metres: number; seconds: number } | null> {
  if (!mapsKeySet()) return null;

  // Asking for two fields and no more. The bill and the payload are both
  // charged by what you ask for, and a route's geometry is a kilobyte of
  // polyline nobody here reads. It is also what keeps this call in Routes
  // ESSENTIALS — $5 per thousand with ten thousand free a month — rather
  // than Pro, which is twice the price with half the free allowance.
  const fieldMask = 'routes.distanceMeters,routes.duration';
  const ask = JSON.stringify({
    origin: { location: { latLng: from } },
    destination: { location: { latLng: to } },
    travelMode: 'DRIVE',
    // Not TRAFFIC_AWARE: Guyana has no live traffic worth the name, and
    // the mode costs more. What is wanted is the road, not the hour.
    routingPreference: 'TRAFFIC_UNAWARE',
    units: 'METRIC',
  });

  // Five decimal places is about a metre, which is finer than any pin this
  // shop holds — two requests that round to the same key are the same
  // question about the same two doorsteps.
  const where = (p: Point): string => `${p.latitude.toFixed(5)}_${p.longitude.toFixed(5)}`;
  const key = cacheKey(`route_${where(from)}__${where(to)}`, `${fieldMask}|${ask}`);

  const body = await askJson<{ routes?: { distanceMeters?: number; duration?: string }[] }>(
    key,
    'routes',
    () =>
      fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': KEY,
          'X-Goog-FieldMask': fieldMask,
        },
        body: ask,
      }),
  );
  if (!body) return null;

  const route = body.routes?.[0];
  if (!route?.distanceMeters) return null;

  return {
    metres: route.distanceMeters,
    seconds: Number(String(route.duration ?? '0s').replace(/[^0-9]/g, '')) || 0,
  };
}

/** Where a place is, asked by name, biased to this country. */
export async function geocodePlace(
  name: string,
): Promise<{ latitude: number; longitude: number; formatted: string; kind: string } | null> {
  if (!mapsKeySet()) return null;

  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', `${name}, Guyana`);
  // Guyana only. Without it "Buxton" is in Norfolk and "Georgetown" is in
  // Washington DC, and both answer confidently.
  url.searchParams.set('components', 'country:GY');

  // Keyed on the question without the API key, which is both a secret and
  // not part of what was asked. Built before the key is attached so there is
  // no chance of it reaching a filename.
  const key = cacheKey(`geocode_${name}`, url.toString());
  url.searchParams.set('key', KEY);

  const body = await askJson<{
    status?: string;
    results?: {
      geometry?: { location?: { lat: number; lng: number } };
      formatted_address?: string;
      types?: string[];
    }[];
  }>(key, 'geocode', () => fetch(url));
  if (!body) return null;

  const hit = body.results?.[0];
  const at = hit?.geometry?.location;
  if (!at) return null;

  const formatted = hit?.formatted_address ?? '';
  const kinds = hit?.types ?? [];

  // "Guyana" is not an answer.
  //
  // Asked for a village it has never heard of, the geocoder does not say so
  // - it widens until something matches and hands back the COUNTRY, whose
  // centroid is 4.86, -58.93, in the forest. Thirteen places came back at
  // that one point, each looking like a result. A wrong coordinate that
  // reads as a success is worse than no coordinate at all: nobody checks
  // it, and a shop would price deliveries to the middle of the jungle.
  const tooBroad =
    kinds.some((k) => k === 'country' || k === 'administrative_area_level_1') ||
    formatted.trim().toLowerCase() === 'guyana';
  if (tooBroad) return null;

  return { latitude: at.lat, longitude: at.lng, formatted, kind: kinds.join('/') };
}

/**
 * Where deliveries start from, for measuring against.
 *
 * The SHOP's own door first, because that is where a bag is picked up and
 * what an associate's trip actually begins at - Lot 9 Meadow Bank Road, in
 * this case, which is not the middle of Georgetown. The service centre is
 * the fallback, and the Stabroek clock the last resort: a tariff measured
 * from a guess is still better than one measured in straight lines.
 */
export function shopCentre(): Point | null {
  // The shop's own row first, then the file it was seeded from - a local
  // database may never have been given the pin that outlets.csv carries,
  // and measuring a whole tariff from two kilometres off is the sort of
  // quiet wrongness this exercise exists to remove.
  const shop = repo.defaultGrocery();
  if (shop?.pickupLat && shop?.pickupLng) {
    return { latitude: shop.pickupLat, longitude: shop.pickupLng };
  }

  const fromFile = groceryPinFromFile();
  if (fromFile) return fromFile;

  const area = config.store.serviceArea;
  if (area) return { latitude: area.latitude, longitude: area.longitude };

  return { latitude: 6.8013, longitude: -58.1551 };
}
