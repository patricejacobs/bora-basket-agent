/**
 * Everything about a delivery location pin.
 *
 * A pin is the one piece of delivery information a customer cannot get wrong.
 * Addresses in Georgetown are routinely "the blue house past the mosque, Lot 12
 * Non Pariel" — a delivery associate can find that, eventually, by phone. Coordinates need
 * no interpretation, so once a customer shares them they become the delivery
 * point and anything they type is extra colour for the doorstep.
 *
 * Deliberately pure: no database, no network. The channel validates what Meta
 * sent with `parseCoordinates`, the rest of the app formats what it stored.
 */

export type Coordinates = {
  latitude: number;
  longitude: number;
};

export type LocationPin = Coordinates & {
  /**
   * What WhatsApp sent alongside the coordinates — a place name, a resolved
   * street address, or both. Often empty: a pin dropped on the map by hand
   * carries nothing but numbers.
   */
  label: string;
};

export type SavedPin = LocationPin & {
  /** ISO timestamp of when the customer shared it. */
  pinnedAt: string;
};

/** Accepts the number Meta sends, and the string some payload versions send. */
function toFinite(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Validates a coordinate pair, returning null for anything undeliverable.
 *
 * Out-of-range values would otherwise be stored and handed to a delivery associate as a
 * maps link that opens on nothing. Exactly 0,0 is rejected too: it is a real
 * point in the Gulf of Guinea, but as a delivery address in Guyana it is always
 * an uninitialised field rather than a customer standing in the Atlantic.
 */
export function parseCoordinates(rawLat: unknown, rawLng: unknown): Coordinates | null {
  const latitude = toFinite(rawLat);
  const longitude = toFinite(rawLng);
  if (latitude === null || longitude === null) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

/** Joins WhatsApp's place name and street address into one readable label. */
export function pinLabel(name: unknown, address: unknown): string {
  const parts = [
    ...new Set([name, address].map((p) => (typeof p === 'string' ? p.trim() : '')).filter(Boolean)),
  ];
  // WhatsApp repeats the place name inside the address often enough to be worth
  // collapsing, or staff read "Stabroek Market — Stabroek Market, Water St".
  // The longer of the two survives, since it is the one that says more.
  const unique = parts.filter(
    (p, i) => !parts.some((other, j) => j !== i && other.length > p.length && other.includes(p)),
  );
  return unique.join(' — ').slice(0, 200);
}

/**
 * Does one line about a place already say what the other says?
 *
 * Three different fields can describe the same door — the written address, the
 * doorstep note the customer typed, and the label WhatsApp attaches to a pin —
 * and the card that an associate drives from prints all three. When two of them
 * hold the same words it is the same place twice, which is not extra
 * information: it is a line read, checked against the one above it, and
 * trusted a little less.
 *
 * Contained, not equal. The shorter is usually named inside the longer: a note
 * of "26 Brickdam" under an address of "26 Brickdam, Georgetown", or a pin
 * label of "Diamond" under "Lot 4 Section C, Diamond - white fence". Testing
 * the whole strings for equality finds neither.
 *
 * Padded with spaces so a word is matched whole. Without that, "Bank" would be
 * swallowed by "Meadow Bank Road" — which is right — but so would "Diamond" by
 * "Diamondback Street", which is not the same place at all.
 *
 * Either order, because either one can be the longer.
 */
export function saysTheSamePlace(a: string, b: string): boolean {
  const words = (s: string): string =>
    ' ' + s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  // Nothing is not a repeat of something. Said explicitly because ' ' sits
  // inside every other string, so an empty line would otherwise be "covered"
  // by all of them and silently suppress the line that was there.
  if (a.trim() === '' || b.trim() === '') return false;
  const [x, y] = [words(a), words(b)];
  return x.includes(y) || y.includes(x);
}

/**
 * The area this shop delivers to: a centre and a radius in kilometres.
 *
 * A circle, not a polygon. A real delivery area is never circular — it follows
 * the river, the bridge and the road — but a radius needs two numbers off a map
 * and no GIS, and it catches what it is for: the pin in another region, or
 * another country. Someone 200m outside a sensibly drawn radius is a phone call
 * for staff to make, not a rule to encode.
 */
export type ServiceArea = Coordinates & { radiusKm: number };

/** Mean earth radius (WGS-84), in kilometres. */
const EARTH_RADIUS_KM = 6371.0088;

/**
 * Great-circle distance between two points, in kilometres.
 *
 * Haversine: accurate to a few metres over a delivery area, and short enough to
 * read. Not road distance — a pin across a river is nearer than it can be
 * driven, which is exactly why the radius is a sanity check and not a quote.
 */
export function distanceKm(a: Coordinates, b: Coordinates): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  // asin is clamped because floating point can push h a hair above 1 for
  // antipodal points, which would otherwise come back NaN.
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Whether a pin is somewhere this shop delivers.
 *
 * `unchecked` is a deliberate third state, not an error. A shop that has not
 * set a radius has not told us where it delivers, and refusing every order on
 * that basis would be a configuration mistake taking the shop off the air. No
 * radius means no opinion, exactly as before the fence existed.
 */
export type RangeCheck =
  | { state: 'unchecked' }
  | { state: 'inside'; distanceKm: number }
  | { state: 'outside'; distanceKm: number; radiusKm: number };

/**
 * The range check, as the shop now asks it: against the delivery area only
 * where the TARIFF has nothing to say about the place.
 *
 * A priced village beyond the circle is somewhere the shop chose to serve
 * — 45 of the 185 are — and warning about it on the card, in the staff
 * alert and in the queue is how a warning stops being read.
 *
 * Lives here so the four callers cannot drift apart, and takes the verdict
 * as an argument so this module keeps knowing nothing about tariffs.
 */
export function rangeWorthSaying(
  pin: Coordinates,
  area: ServiceArea | null,
  served: boolean,
): RangeCheck {
  if (served) return { state: 'unchecked' };
  return checkRange(pin, area);
}

export function checkRange(pin: Coordinates, area: ServiceArea | null): RangeCheck {
  if (!area || !(area.radiusKm > 0)) return { state: 'unchecked' };
  const distance = distanceKm(pin, area);
  return distance <= area.radiusKm
    ? { state: 'inside', distanceKm: distance }
    : { state: 'outside', distanceKm: distance, radiusKm: area.radiusKm };
}

/**
 * A distance as someone would say it.
 *
 * Rounded hard on purpose: "about 2.3 km" is a fact a dispatcher can use, and
 * "2.3418 km" is false precision over a straight line that nobody drives.
 */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** Six decimal places is about 10cm — more than a doorstep needs, and all WhatsApp sends. */
/**
 * A pin that arrived as words rather than as a WhatsApp location.
 *
 * THE MAP PAGE HANDS ITS PIN BACK THIS WAY. A page cannot send a WhatsApp
 * location message; what it can do is open WhatsApp with the coordinates
 * written out, which the customer sends themselves. That keeps the page
 * carrying nothing about them - no token, nobody to look up - which is the
 * rule the menu links already follow.
 *
 * READ HERE AND TURNED INTO A REAL PIN, so every handler that already
 * knows what to do with one - the taxi ends, a delivery door, an associate
 * standing at a gate - works unchanged. One reader, not a new road beside
 * the old one.
 *
 * THE MESSAGE MUST BE THE PIN, not merely contain one. The same discipline
 * a kitchen's name is held to: a lead-in is allowed because a page writes
 * one, but a sentence with numbers in it is a sentence.
 *
 * AND IT MUST BE IN GUYANA. That is what stops an order quantity, a price
 * or a phone number being read as a place. In Guyana latitude is always
 * positive and longitude always negative, so a pair written the wrong way
 * round is not ambiguous - it is corrected rather than refused.
 */
/**
 * Both ends of a trip, written out on two lines.
 *
 * The map page cannot send a WhatsApp location and it cannot send two, so
 * a passenger who marks where to collect them AND where they are going
 * hands both back as text. This reads that message, and nothing else:
 * EXACTLY two lines, each one a pin on its own by the rule above, and the
 * two of them apart. Anything else is a sentence that happens to hold
 * numbers, and a sentence is not a journey.
 *
 * Pickup first, because that is the order a person describes a journey in
 * and the order the page asks in.
 */
export function tripPinsSaid(said: string): { from: Coordinates; to: Coordinates } | null {
  const lines = String(said ?? '')
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length !== 2) return null;
  const from = coordinatesSaid(lines[0] ?? '');
  const to = coordinatesSaid(lines[1] ?? '');
  if (!from || !to) return null;
  // THE SAME SPOT TWICE IS STILL TWO ENDS AS FAR AS THIS IS CONCERNED.
  //
  // It used to be refused here, which looked tidy and was wrong: a
  // passenger who tapped through the second step without moving the map
  // sent two identical pins, this returned nothing, and the message fell
  // through to the model as chatter. They marked a journey and were
  // answered about something else.
  //
  // The conversation already holds the rule and the words for it - the
  // fifty-metre guard, which tells them they have marked where they are
  // being collected FROM. Refusing the pair here is what kept that guard
  // from ever seeing the clearest case of the fault it exists for.
  return { from, to };
}

export function coordinatesSaid(said: string): Coordinates | null {
  const whole = String(said ?? '').trim();
  if (whole === '') return null;
  // THE LABEL IN FRONT OF IT IS WRITTEN IN THE CUSTOMER'S LANGUAGE, and
  // for a while this only read three of the four. The Chinese page sent
  // 接人位置：6.8124, -58.1591 and the base did not see a pin in it: the
  // letters were matched as Latin only, and the colon Chinese uses is the
  // full-width one. So a customer reading Chinese marked their spot,
  // tapped send, and the message fell through to the model as chatter -
  // the page built to work in four languages worked in three.
  //
  // CJK and full-width punctuation are allowed in the label for that
  // reason. The guard is unchanged and is the end of the pattern, not the
  // start: the message must BE the pin, so a Chinese sentence with a
  // coordinate inside it is still a sentence.
  const hit = whole.match(
    /^(?:[a-z\u00c0-\u024f\u3000-\u303f\u4e00-\u9fff\uff08-\uff5e \u2019'.,:-]{0,28}?[:\uff1a\s])?\(?\s*(-?\d{1,2}\.\d{3,8})\s*[,\uff0c;]\s*(-?\d{1,3}\.\d{3,8})\s*\)?$/iu,
  );
  if (!hit) return null;
  let lat = Number(hit[1]);
  let lon = Number(hit[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 0 && lon > 0) [lat, lon] = [lon, lat];
  // Guyana, whole country rather than the coast we serve: somebody may pin
  // a place the book has never heard of, and that is worth reading.
  if (lat < 1.1 || lat > 8.7) return null;
  if (lon < -61.5 || lon > -56.4) return null;
  return { latitude: lat, longitude: lon };
}

export function formatCoordinates(c: Coordinates): string {
  const round = (n: number): string => String(Number(n.toFixed(6)));
  return `${round(c.latitude)}, ${round(c.longitude)}`;
}

/**
 * A link that opens the pin in the delivery associate's own maps app.
 *
 * Google's documented URL form, which iOS and Android both hand to the
 * installed maps application rather than a browser.
 */
export function mapsLink(c: Coordinates): string {
  return `https://www.google.com/maps?q=${c.latitude.toFixed(6)},${c.longitude.toFixed(6)}`;
}

/**
 * One line for a staff message or dispatch list: label if there is one, then
 * the link, then how far out it is.
 *
 * The distance is for the dispatcher's benefit, not the fence's — it is the
 * difference between an order round the corner and one across the city when
 * deciding what the delivery associate takes next.
 */
export function describePin(pin: LocationPin, range: RangeCheck = { state: 'unchecked' }): string {
  const where = pin.label ? `${pin.label}\n` : '';
  const how =
    range.state === 'outside'
      ? ` — ⚠️ ${formatDistance(range.distanceKm)} away, OUTSIDE the ${range.radiusKm} km delivery area`
      : range.state === 'inside'
        ? ` — ${formatDistance(range.distanceKm)} away`
        : '';
  return `${where}📍 ${mapsLink(pin)}${how}`;
}

/**
 * What the agent is told when a pin arrives.
 *
 * Written as a note from the system rather than words from the customer,
 * because the customer sent no words at all — a WhatsApp location message
 * carries no caption. It says plainly that the pin is already saved, so the
 * model does not try to record it again, and it tells the model not to read the
 * numbers out: "I have you at 6.80714, -58.15536" means nothing to anyone.
 */
export function locationNote(
  pin: LocationPin,
  range: RangeCheck = { state: 'unchecked' },
): string {
  const where = pin.label ? ` WhatsApp labels it: ${pin.label}.` : '';

  // Out of area is said at the moment the pin arrives, not held back until
  // checkout. Someone who has shopped for ten minutes and is then told the shop
  // cannot reach them has every right to be annoyed about the ten minutes.
  if (range.state === 'outside') {
    return [
      `[The customer shared their location pin: ${formatCoordinates(pin)}.${where}`,
      `It is ${formatDistance(range.distanceKm)} from the shop, outside the ${range.radiusKm} km delivery area, so an order cannot be placed to it.`,
      'Tell them now, warmly and plainly, that it looks outside the usual delivery area, and that a staff member will confirm on this chat whether a delivery associate can reach them.',
      'Do not promise delivery, do not guess at a fee for going further, and do not ask them to re-send the pin as though it had failed. If they say the pin is wrong or they will be somewhere else, take a new one with request_location.]',
    ].join(' ');
  }

  return [
    `[The customer shared their location pin, and it is now saved as the delivery point for this order: ${formatCoordinates(pin)}.${where}`,
    range.state === 'inside'
      ? `It is ${formatDistance(range.distanceKm)} from the shop, inside the delivery area.`
      : '',
    'Confirm it warmly in words — name the area or the label if you have one, never read the coordinates out.',
    "Then ask for the detail a delivery associate still needs at the door: the house or gate, a flat or floor, and anything that makes it easier to spot. Save that with save_customer_details as the address.]",
  ]
    .filter(Boolean)
    .join(' ');
}
