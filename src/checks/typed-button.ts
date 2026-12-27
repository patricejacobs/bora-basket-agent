/**
 * The words on a button are an answer.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE, with a finished
 * order on the screen: the gate said *Book it*, the customer typed "Book it",
 * and the base put the same card up again because those words are not the
 * button's payload. Typed again, same card.
 */

import { typedTheButton } from '../typed-button.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function typedButtonChecks(section: Section, check: Check): Promise<void> {
  section('A button typed is a button tapped');
  {
    const gate = [
      { id: 'drop:gate:book', title: 'Book it' },
      { id: 'drop:gate:change', title: 'Change destination' },
      { id: 'drop:gate:cancel', title: 'Cancel' },
    ];

    // The exact case that got away: the words, as printed.
    check('the words on the gate place the order',
      typedTheButton('Book it', gate) === 'drop:gate:book');

    const ways = ['Book it', 'book it', 'BOOK IT', '  book it  ', 'Book it.', 'book  it'];
    const missed = ways.filter((w) => typedTheButton(w, gate) !== 'drop:gate:book');
    check(`all ${ways.length} ways of typing it are read as the tap`,
      missed.length === 0, missed.join(' | '));

    // Emoji on the title, letters from the customer. A shop button reads
    // "🛒 Check out" and nobody types the trolley.
    const shop = [
      { id: 'shop:aisles', title: '🛒 Categories' },
      { id: 'shop:checkout', title: '✅ Check out' },
      { id: 'shop:leave', title: '⬅️ Leave groceries' },
    ];
    check('an emoji on the button is not something to type',
      typedTheButton('check out', shop) === 'shop:checkout' &&
        typedTheButton('Categories', shop) === 'shop:aisles' &&
        typedTheButton('leave groceries', shop) === 'shop:leave');

    /* --- AND NOT A WORD MORE ----------------------------------------- */

    // THE HALF THAT COSTS MORE IF IT BREAKS. Reading a tap out of the middle
    // of a sentence is the base answering a question nobody asked - and at
    // the gate, that is an order placed because somebody said the word
    // "cancel" while talking about something else.
    const sentences = [
      'I want to check out my beans',
      'can you cancel the other one?',
      'book it for me tomorrow please',
      'no, change destination to Diamond and add bread',
      'what does categories mean',
      'Bookers',
      'booking',
      'it',
    ];
    const swallowed = sentences.filter((x) => typedTheButton(x, [...gate, ...shop]) !== null);
    check(`none of ${sentences.length} sentences is read as a tap`,
      swallowed.length === 0, swallowed.join(' | '));

    check('and an empty message is not a tap',
      typedTheButton('', gate) === null && typedTheButton('   ', gate) === null);

    check('nor is a message when nothing is on the screen',
      typedTheButton('Book it', []) === null);

    /* --- WHAT IS ON THE SCREEN --------------------------------------- */

    const phone = '592checktyped';
    repo.rememberButtons(phone, gate);
    const shown = repo.buttonsShown(phone);
    check('the buttons last sent are what the base remembers',
      shown.length === 3 && shown.some((b) => b.title === 'Book it'),
      JSON.stringify(shown).slice(0, 120));

    // One screen at a time: the gate replaced the aisle buttons, and typing
    // the words of a button three screens back is not a tap.
    repo.rememberButtons(phone, shop);
    const after = repo.buttonsShown(phone);
    check('and only the last screen, not every button ever sent',
      after.length === 3 && !after.some((b) => b.title === 'Book it'),
      JSON.stringify(after).slice(0, 120));

    /* --- NO PLACE NAME IS SWALLOWED BY A BUTTON ---------------------- */

    // A village typed at the place question must reach the place reader. The
    // only way it would not is a button on screen carrying that village's own
    // name - which is the pick list doing exactly what it should.
    const { tariff } = await import('../zones.ts');
    const villages = tariff().map((z: { place: string }) => z.place);
    const eaten = villages.filter((v) => typedTheButton(v, [...gate, ...shop]) !== null);
    check(`0 of ${villages.length} villages read as one of these buttons`,
      eaten.length === 0, eaten.slice(0, 5).join(', '));
  }

  section('A delivery time said while the price is on the screen');
  {
    // The other half of the same conversation: with the card up and *Book it*
    // on it, "bring it before 6 tomorrow evening" was dropped without a word.
    // The card went up again unchanged - heard, unanswered, unkept.
    const { timeAsked } = await import('../delivery-time.ts');

    const times = [
      'bring it before 6 tomorrow evening', 'after 5pm', 'tomorrow morning',
      'any time this evening', 'at 3', 'before noon', 'por la tarde',
      'amanh\u00e3 de manh\u00e3', '\u660e\u5929\u65e9\u4e0a',
    ];
    const deaf = times.filter((w) => timeAsked(w).silent);
    check(`all ${times.length} ways of saying when are heard at the gate`,
      deaf.length === 0, deaf.join(' | '));

    // AND A TAP IS STILL A TAP. If the words on the button read as a time,
    // the order would never be sent.
    const taps = ['Book it', 'Cancel', 'Change destination', 'yes', 'ok', 'go ahead'];
    const misread = taps.filter((w) => !timeAsked(w).silent);
    check('and none of the ways of saying yes reads as a time',
      misread.length === 0, misread.join(' | '));
  }
}
