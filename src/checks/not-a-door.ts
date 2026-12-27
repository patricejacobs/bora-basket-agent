/**
 * An answer that belongs to a different question is not somebody's door.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE, which is the only
 * way it could have been found: every check here passed while it was true.
 * Asked "what is the street address at Werk-en-Rust?", the customer typed
 * "cash" - answering the question before it - and the base wrote it down. The
 * card then read "For Patrice, at cash", and that card is what the associate
 * carries to the door.
 *
 * The same words were accepted as a NAME one question later, so an associate
 * would have knocked asking for Cash.
 */

import { cannotBeADoor } from '../delivery-checkout.ts';
import { t } from '../language.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function notADoorChecks(section: Section, check: Check): Promise<void> {
  section('An answer to a different question is not a door');
  {
    // What put "cash" in the base as somebody's address.
    const refused = [
      'cash', 'Cash', 'cash.', 'card', 'MMG', 'mobile money', 'transfer',
      'yes', 'Yes', 'yes please', 'ok', 'okay', 'sure', 'correct', 'no',
      'taxi', 'grocery', 'parcel', 'food', 'menu',
      'efectivo', 'dinheiro', 'sim', 'claro', '是', '现金',
    ];
    const wrong = refused.filter((w) => !cannotBeADoor(w));
    check(`all ${refused.length} answers to another question are refused as a door`,
      wrong.length === 0, wrong.join(', '));

    // AND THE OTHER HALF, WHICH COSTS MORE IF IT BREAKS. A door refused is a
    // customer asked the same question twice and an order that stalls, so
    // every real shape of a Guyanese address has to get through: a lot and a
    // road, a landmark, a flat, a ward - and the words above where they are
    // part of something longer.
    const doors = [
      '26 Brickdam', 'Lot 14 Lamaha Street', '14 Lamaha St', 'Lamaha Street',
      'opposite the school', 'third gate after the church', 'the blue house',
      'next to Cash Trading', 'Cash Street', '26 Yes Lane', 'Money Street',
      'behind the market', 'Flat 3, Carmichael Street', 'Werk-en-Rust',
      'by the taxi park', 'near the food court', 'the corner shop',
      'frente a la escuela', 'em frente \u00e0 escola', '\u5b66\u6821\u5bf9\u9762',
      'Patrice', 'Ms Fatima', 'Anand', 'Shanta Persaud',
    ];
    const blocked = doors.filter((d) => cannotBeADoor(d));
    check(`and all ${doors.length} real doors and names still get through`,
      blocked.length === 0, blocked.join(', '));

    // Including the one that started it: "by the taxi park" is a landmark and
    // "near the food court" is a landmark, even though a bare "taxi" and a
    // bare "food" are not doors.
    check('a service word inside a landmark is still a landmark',
      !cannotBeADoor('by the taxi park') && cannotBeADoor('taxi'));

    // Not a sweep of the villages and landmarks for the sake of it: a place
    // name refused here is a delivery that cannot be addressed at all.
    const book = await import('../landmark-memory.ts');
    const { tariff } = await import('../zones.ts');
    const places = [
      ...tariff().map((z: { place: string }) => z.place),
      ...book.landmarkNames(),
    ];
    const refusedPlaces = places.filter((n) => cannotBeADoor(n));
    check(`0 of ${places.length} villages and landmarks are refused as a door`,
      refusedPlaces.length === 0, refusedPlaces.slice(0, 5).join(', '));

    // THE WORDS THE CUSTOMER SEES, in all four languages, because a refusal
    // nobody understands is worse than the wrong address.
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const door = t('checkout_not_a_door', lang, { said: 'cash', place: 'Werk-en-Rust' });
      const name = t('checkout_not_a_name', lang, { said: 'cash' });
      check(`${lang}: both say what was heard and ask again`,
        door.includes('cash') && door.includes('Werk-en-Rust') &&
          name.includes('cash') && !door.includes('{') && !name.includes('{'),
        `${door.slice(0, 60)} / ${name.slice(0, 50)}`);
    }
  }
}
