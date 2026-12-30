import * as repo from '../db/repo.ts';
import { cannotBeADoor, looksLikeAPersonsName } from '../delivery-checkout.ts';
import { zones } from '../zones.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A PERSON'S NAME IS NOT A DOOR.
 *
 * FOUND BY WALKING THE WHOLE THING THROUGH AS A CUSTOMER. Asked for the
 * street at Campbellville, they typed "Anita Persaud" - their own name, one
 * question early. The base saved it as the address IN SILENCE and then asked
 * for the name as though nothing had been said. ORD-00066 was booked reading
 * "For Anita Persaud, at Anita Persaud", and an associate would have been
 * sent to Campbellville with a person's name and no door to look for.
 *
 * The money was right. The door was wrong, which for a delivery is the half
 * that matters.
 *
 * Two ways this can fail, and both are checked here. Missing a name is the
 * old fault coming back. Reading a DOOR as a name is a new one - and the
 * first cut of this did exactly that to "blue gate", "green house", "white
 * fence", "big tree" and "the school", every one of them a perfectly good
 * answer to a question that asks for a landmark.
 */
export function aNameIsNotADoor(section: Section, check: Check): void {
  section('A person\'s name is not a door');

  for (const name of [
    'Anita Persaud',
    'Shivanie Ramdeen',
    'Patrice Jacobs',
    'Mohamed Khan',
    'Fatima Bacchus',
    'Sharda Persaud Singh',
  ]) {
    check(`read as a person: ${JSON.stringify(name)}`, looksLikeAPersonsName(name));
  }

  // A DOOR, AND EVERY ONE OF THESE IS A REAL ANSWER TO THE QUESTION ASKED.
  // The question itself offers a landmark - "opposite the school, the third
  // gate after the church" - so these are not edge cases, they are what
  // people type.
  for (const door of [
    'blue gate', 'green house', 'last house', 'pink building', 'white fence',
    'big tree', 'corner shop', 'Red Bridge', 'the school', 'brown gate',
    'second floor', 'opposite school', 'behind church', 'third gate',
    'blue door', 'Lot 12', '12 Sheriff Street', 'Mandela Avenue',
  ]) {
    check(`left alone as a door: ${JSON.stringify(door)}`, !looksLikeAPersonsName(door));
  }

  // AND A NUMBER IS NEVER A NAME. A lot number is the commonest right
  // answer this question gets.
  check('a lot number is never read as a person', !looksLikeAPersonsName('Lot 45'));
  check('one word is never read as a person', !looksLikeAPersonsName('Persaud'));
  check('four words is not this shape', !looksLikeAPersonsName('a b c d'));

  // THE SHOP'S OWN BUTTON WORDS ARE NOT DOORS EITHER.
  //
  // Found the same way, one conversation later: "Book it" typed while the
  // street was still being asked for went down as the address, and the card
  // read "For Renata Gomes, at Book it". These are words the shop puts in
  // front of people ITSELF, so a mistimed tap is not a rare accident.
  for (const word of [
    'Book it', 'book it', 'Cancel', 'cancel', 'Change destination', 'confirm',
    'Reservar', 'Cancelar', 'Confirmar', '\u4e0b\u5355', '\u53d6\u6d88',
  ]) {
    check(`a button word is not a door: ${JSON.stringify(word)}`, cannotBeADoor(word));
  }

  // AND ONLY WHERE IT IS THE WHOLE ANSWER. A street that happens to carry
  // one of those words is still a street.
  for (const door of ['Book Street', 'Cancel Lane', 'Lot 12 Change Road']) {
    check(`but the street survives it: ${JSON.stringify(door)}`, !cannotBeADoor(door));
  }

  // THE BOOKS GET THE LAST WORD, AND THE WHOLE BOOK IS ASKED.
  //
  // A street the base has never been to is still a street, so this fires
  // only where the zone book, the landmark book and the street book have
  // all never heard of it. Measured across every name the base holds: a
  // village with two plain words in it is a village, and stays one.
  const streets = repo.everyStreetName();
  const places = zones().map((z) => z.place);
  const misread = [...streets, ...places].filter(
    (n) => typeof n === 'string' && n !== '' && looksLikeAPersonsName(n),
  );
  check(`no street or place the base knows reads as a person (${streets.length} streets, ${places.length} places)`,
    misread.length === 0,
    misread.slice(0, 10).join(', '));
}
