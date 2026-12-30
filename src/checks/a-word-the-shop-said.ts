import { thingsTheShopSays, isSomethingTheShopSays, LANGUAGES, t, type Language } from '../language.ts';
import { looksLikeAPersonsName, cannotBeADoor } from '../delivery-checkout.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A WORD THE SHOP SAID IS NOT THE CUSTOMER'S NAME.
 *
 * Measured in a walkthrough: asked what name the delivery was for, a
 * customer typed "Book it" - the shop's own button - and the shop wrote
 * "Book it" down as their name. The same morning the street question had
 * been given a list of command words for exactly this reason; the name
 * question never got one. And the label added an hour earlier, "All
 * kitchens", walked straight into it.
 *
 * So the guard is not a written list. It is every short thing the shop says
 * in any language, gathered from the dictionary itself, because a written
 * list goes stale the first time somebody adds a button - which is precisely
 * how this fault was introduced.
 *
 * THE SWEEP IS THE CHECK. Every label the shop ships is tried as a name, and
 * a set of ordinary Guyanese names is tried alongside, because a guard that
 * rejects everything is not a guard, it is a wall.
 */
export function aWordTheShopSaid(section: Section, check: Check): void {
  section('A word the shop said is not the customer\'s name');

  const labels = [...thingsTheShopSays()];

  check('the shop knows what it says, in some quantity',
    labels.length > 150,
    `${labels.length} labels gathered`);

  const taken = labels.filter((l) => looksLikeAPersonsName(l));
  check('NOT ONE of them is read as a customer name',
    taken.length === 0,
    taken.join(', ') || `${labels.length} tried`);

  // The ones that actually bit, named so a regression says which.
  for (const said of ['Book it', 'All kitchens', 'Place it', 'Fix the address']) {
    check(`"${said}" is the shop talking, not a person`,
      !looksLikeAPersonsName(said),
      'it was put in front of them; handing it back names nobody');
  }

  // Every language, because a customer answers in theirs.
  for (const lang of LANGUAGES as readonly Language[]) {
    const label = t('kitchens_page_button', lang);
    check(`the ${lang} card button is not a name either`,
      !looksLikeAPersonsName(label),
      label);
  }

  // A GUARD THAT REJECTS EVERYTHING IS A WALL. Ordinary names must survive.
  const NAMES = [
    'Anita Persaud', 'Mohamed Khan', 'Shanta Singh', 'Delon Fraser',
    'Ravi Narine', 'Pamela Adams', 'Maria da Silva', 'Dwayne Scott',
    'Esther Bacchus', 'Kwame Thomas', 'Indra Ramsaroop', 'Jorge Luis Mendez',
  ];
  const lost = NAMES.filter((n) => !looksLikeAPersonsName(n));
  check('and every ordinary name is still read as one',
    lost.length === 0,
    lost.join(', ') || `${NAMES.length} tried`);

  // Spelling must not be a way round it.
  check('case and punctuation do not get a label past the guard',
    !looksLikeAPersonsName('BOOK IT') && !looksLikeAPersonsName('book it.') &&
      !looksLikeAPersonsName('All  Kitchens'),
    'somebody typing with the caps lock on is still answering with a button');

  check('the gatherer and the guard agree with one another',
    isSomethingTheShopSays('Book it') && isSomethingTheShopSays('all kitchens') &&
      !isSomethingTheShopSays('Anita Persaud'),
    'two tests of the same thing must not drift apart');

  // The street question keeps its own guard, and this does not weaken it.
  check('the street question still turns a button away',
    cannotBeADoor('Book it') && cannotBeADoor('cancel'),
    'the question before this one is guarded separately and must stay so');
  check('and a real street is still a street',
    !cannotBeADoor('Lot 12 Sheriff Street') && !looksLikeAPersonsName('Lot 12 Sheriff Street'),
    'the commonest right answer must not be swept up');
}
