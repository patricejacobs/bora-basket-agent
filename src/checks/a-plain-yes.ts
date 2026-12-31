import { saidYes } from '../said-yes.ts';
import { thingsTheShopSays } from '../language.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A BASE THAT ASKS YES OR NO AND THEN IGNORES YES.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. The order was
 * built, priced and read back, the gate went up asking "Shall I place it?"
 * - and the customer typed "yes". The card went up again. "ok" - the same
 * card. "sure, go ahead" - the same card. Only the literal words printed on
 * the button got through.
 *
 * That is worse than never asking. The customer has done everything right,
 * in the plainest words there are, and watches the same screen come back at
 * them with nothing said about what is wanted.
 */
export function aPlainYes(section: Section, check: Check): void {
  section('A plain yes places the order');

  const plainly: string[] = [
    'yes', 'YES', 'Yeah', 'yep', 'ok', 'OK!', 'Okay', 'sure', 'sure thing',
    'go ahead', 'do it', 'send it', 'confirm', 'correct', 'yes please',
  ];
  for (const said of plainly) {
    check(`"${said}" is an answer, not noise`, saidYes(said), 'the gate asked a yes-or-no question');
  }

  // ALL FOUR LANGUAGES, because an order that can only be confirmed in
  // English is not finished.
  const everyTongue: [string, string][] = [
    ['es', 'si'], ['es', 's\u00ed'], ['es', 'claro'], ['es', 'vale'], ['es', 'adelante'],
    ['pt', 'sim'], ['pt', 'pode'], ['pt', 'confirmo'], ['pt', 'perfeito'],
    ['zh', '\u662f'], ['zh', '\u597d\u7684'], ['zh', '\u786e\u8ba4'], ['zh', '\u53ef\u4ee5'], ['zh', '\u4e0b\u5355'],
  ];
  for (const [language, said] of everyTongue) {
    check(`${language}: "${said}" places it too`, saidYes(said), 'four languages or the line is not finished');
  }

  // EXACT WORDS ONLY. A sentence with a time or another dish in it is still
  // a sentence - the gate already knows how to file those against the
  // order, and placing one early is the one mistake worse than ignoring it.
  const notYes: string[] = [
    'no', 'not yet', 'nope', 'no thanks', 'cancel', 'change', 'wait', 'later',
    'yes but make it 6pm', 'ok change the address', 'sure, add a drink',
    'place order please add rice', '2x Snapper Stew', 'yes i moved to Diamond',
  ];
  for (const said of notYes) {
    check(`"${said}" does NOT place an order`, !saidYes(said),
      'an order placed over somebody still talking cannot be taken back');
  }

  check('and empty words are not a yes', !saidYes('') && !saidYes('   '), 'silence is not consent');

  // THE SHOP'S OWN WORDS ARE NOT THE CUSTOMER'S. A button title that reads
  // as a yes is handled by `typedTheButton`, which matches titles exactly;
  // this list must not quietly swallow a word the shop says for its own
  // reasons - "Cancel" and "Change destination" above all.
  for (const said of ['Cancel', 'Change destination', 'All kitchens', 'skip']) {
    check(`the shop's own "${said}" is never read as a yes`, !saidYes(said),
      `${thingsTheShopSays().size} phrases the shop says`);
  }
}
