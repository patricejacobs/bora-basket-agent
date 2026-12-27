/**
 * Parcel delivery: a delivery associate collects something from one address and takes it to
 * another. No catalogue, no cart, no kitchen.
 *
 * Two things here are not like the rest of the app.
 *
 * Pricing, because a parcel's cost depends on how far it goes rather than what
 * is in it. Unpriced by default: with no fee configured the job is still taken
 * and the associate confirms the cost at the pickup, rather than the agent
 * inventing a figure. A quoted
 * price is a promise, and a wrong one is an argument on a doorstep.
 *
 * And what may be carried. A shop chooses what to stock, but a courier is handed
 * a closed bag, so what is inside has to be asked about and some answers have to
 * be refused.
 */
import { config, money } from './config.ts';
import { distanceKm, type Coordinates } from './location.ts';
import { restrictedReason } from './restricted.ts';

/* ----------------------------------------------------------------- pricing */

export type ParcelQuote =
  | { priced: true; fee: number; distanceKm: number; explanation: string }
  | { priced: false; distanceKm: number; reason: string }
  | { tooFar: true; distanceKm: number; limitKm: number };

/**
 * The fee when the trip cannot be measured.
 *
 * Either end of a parcel may be an address in words rather than a pin, and
 * two addresses give no distance to charge by. The base fee is a configured
 * number, not an invented one, so quoting it is honest - but it is said to be
 * flat, because a per-km rate nobody can compute is not a price, it is a
 * guess dressed as one.
 *
 * With no base fee configured there is nothing honest to say, and the job
 * goes through unpriced exactly as it always did.
 */
export function flatParcelQuote(): ParcelQuote {
  const { baseFee } = config.parcel;
  if (baseFee <= 0) {
    return {
      priced: false,
      distanceKm: 0,
      reason:
        'No parcel pricing is configured and the distance cannot be measured without both pins, so you cannot quote a fee. Take the job and say the delivery associate will confirm the cost with them before it is uplifted — never guess a price.',
    };
  }
  return {
    priced: true,
    fee: baseFee,
    distanceKm: 0,
    explanation: `${money(baseFee)} flat — the distance cannot be measured without a pin at both ends`,
  };
}

export function quoteParcel(from: Coordinates, to: Coordinates): ParcelQuote {
  const km = distanceKm(from, to);

  if (config.parcel.maxKm > 0 && km > config.parcel.maxKm) {
    return { tooFar: true, distanceKm: km, limitKm: config.parcel.maxKm };
  }

  const { baseFee, perKm } = config.parcel;
  if (baseFee <= 0 && perKm <= 0) {
    return {
      priced: false,
      distanceKm: km,
      reason:
        'No parcel pricing is configured, so you cannot quote a fee. Take the job and say the delivery associate will confirm the cost with them before it is uplifted — never guess a price.',
    };
  }

  // Rounded up to the kilometre: a courier price that varies by the metre is
  // impossible to say out loud and impossible to check afterwards.
  const chargeableKm = Math.max(0, Math.ceil(km));
  const fee = baseFee + perKm * chargeableKm;

  const explanation =
    perKm > 0
      ? `${money(baseFee)} base + ${money(perKm)} x ${chargeableKm} km`
      : `${money(baseFee)} flat`;

  return { priced: true, fee, distanceKm: km, explanation };
}

/* -------------------------------------------------------------- what is in it */

/**
 * What makes "fuel" or "gas" the name of a part or an appliance instead.
 *
 * The customer is told "no fuel, gas" and both words were missing from the
 * filter, because on their own they would refuse a fuel pump and a gas stove.
 * So the word is refused unless the thing it belongs to comes straight after.
 * A tank, a can and a bottle are not here: those are what fuel is carried in.
 */
const NOT_THE_FUEL =
  'pumps?|filters?|injectors?|injection|lines?|hoses?|pipes?|caps?|tank\\s*caps?|ga?uges?|sensors?|senders?|rails?|valves?|regulators?|stoves?|cookers?|ovens?|burners?|grills?|rings?|masks?|detectors?|bills?|receipts?|cards?';

/**
 * Things a delivery associate must not be asked to carry.
 *
 * Alcohol and tobacco come from the same Commerce Policy rule that filters
 * menus — moving them is still selling them over this channel. The rest is the
 * ordinary refusal list of any courier: nothing illegal, nothing that can hurt
 * the delivery associate, nothing alive, and no cash, because a bag of money on a motorbike
 * is a robbery waiting to happen and an argument about who lost it afterwards.
 */
const FORBIDDEN: [RegExp, string][] = [
  [
    // The compounds are listed because a word boundary before "gun" does not
    // match inside "handgun", and that is exactly how somebody would say it.
    /\b(guns?|handguns?|shotguns?|airguns?|firearms?|ammunition|ammo|bullets?|rifles?|pistols?|revolvers?|weapons?|knives|knife|machete|explosives?|fireworks?|grenades?)\b/i,
    'weapons or explosives',
  ],
  [
    /\b(drug|drugs|cocaine|ganja|weed|marijuana|cannabis|heroin|pills?|narcotics?)\b/i,
    'drugs or medicines we cannot verify',
  ],
  [
    /\b(cash|money|currency|notes|gold|jewel(le)?ry|diamonds?|bullion)\b/i,
    'cash, gold or jewellery',
  ],
  [
    /\b(animal|animals|puppy|puppies|kitten|kittens|dog|dogs|cat|cats|bird|birds|fish|chicks?|livestock|pet|pets)\b/i,
    'live animals',
  ],
  [
    new RegExp(`\\b(?:fuels?|gas|lpg)\\b(?!\\s*-?\\s*(?:${NOT_THE_FUEL})\\b)`, 'i'),
    'fuel, gas or anything corrosive or flammable',
  ],
  [
    /\b(petrol|gasoline|diesel|kerosene|propane|butane|gas\s*cylinder|acid|bleach\s*drum|corrosive|flammable|poison|pesticide)\b/i,
    'fuel, gas or anything corrosive or flammable',
  ],
  [/\b(human|blood|organ|organs|specimen|medical\s*sample)\b/i, 'medical or human material'],
];

export type ContentsCheck = { allowed: true } | { allowed: false; reason: string };

/**
 * Whether this parcel can be carried, judged on the sender's description.
 *
 * It cannot see inside a bag, and is not meant to: it catches the person who
 * tells you honestly, which is most people. What it must never do is let the
 * agent accept something it has just been told is a gun.
 */
export function checkContents(description: string): ContentsCheck {
  const text = description.trim();
  if (!text) {
    return {
      allowed: false,
      reason: 'Ask what is in the parcel before taking the job — a delivery associate has to know what they are carrying.',
    };
  }

  const banned = restrictedReason(text);
  if (banned) {
    return {
      allowed: false,
      reason: `We cannot carry that — ${banned.split('—')[0]?.trim() ?? 'it is not permitted on this channel'}. Say so plainly and do not create the job.`,
    };
  }

  for (const [pattern, label] of FORBIDDEN) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: `We cannot carry ${label}. Tell the customer plainly, do not suggest a way around it, and do not create the job.`,
      };
    }
  }

  return { allowed: true };
}
