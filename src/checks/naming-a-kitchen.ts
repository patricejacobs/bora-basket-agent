import * as repo from '../db/repo.ts';
import { outletFromWords, outletsFromWords, shortName } from '../outlet-qr.ts';
import { outletListMessage, asksForTheKitchenList } from '../services.ts';
import { handleIncoming } from '../conversation.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A CUSTOMER NAMES A KITCHEN, HOWEVER THEY WRITE IT.
 *
 * Patrice wants the list of kitchens out of the chat, because it grows
 * with every restaurant added, and replaced by a page plus "tell me the
 * name". That only works if naming works. MEASURED before building it:
 * of the obvious ways to write the kitchens then on the base, only the
 * full registered name with its apostrophe matched. "Fatima", "fatimas
 * kitchen", "Back Yard", "backyard", "rahaman", "lotus" - nothing.
 *
 * The danger is not missing. It is matching the WRONG kitchen, which
 * sends somebody to a menu they did not ask for and takes their order
 * there. So the sweep that matters counts wrong matches, and the number
 * has to be zero.
 */
export async function namingAKitchen(section: Section, check: Check): Promise<void> {
  section('Naming a kitchen');

  const made = ['ZKA', 'ZKB', 'ZKC', 'ZKD'];
  for (const code of made) repo.deleteOutletByCode(code);
  // Invented names, shaped like the real ones. NOT "... Test" on the end:
  // the first go at this check did that, and "Test" is not a trade word,
  // so nothing trimmed off the end and "back yard" matched nothing. The
  // check was wrong and the matcher was right, which is the way round it
  // is supposed to be.
  repo.upsertOutlet({ code: 'ZKA', name: "Zelma's Kitchen", active: 1 });
  repo.upsertOutlet({ code: 'ZKB', name: 'Zedford Yard Barbecue & Grill', active: 1 });
  repo.upsertOutlet({ code: 'ZKC', name: "Zinnia's Pot", active: 1 });
  repo.upsertOutlet({ code: 'ZKD', name: 'Zircon Corner', active: 1 });

  const is = (said: string, code: string): boolean => outletFromWords(said)?.code === code;

  // THE FULL NAME, which was the only thing that ever worked.
  check('the name as registered', is("Zelma's Kitchen", 'ZKA'));
  // AND WITHOUT THE APOSTROPHE, which does not survive normalising: the
  // name is held as "fatima s kitchen", so "fatimas kitchen" missed it by
  // a space.
  check('without the apostrophe', is('zelmas kitchen', 'ZKA'));
  check('in lower case', is("zelma's kitchen", 'ZKA'));
  // THE NAME ON THE SIGN, with the trade left off the end.
  check('without the trade after it', is('zelma', 'ZKA'), String(outletFromWords('zelma')?.name));
  check('and for a barbecue', is('zedford yard', 'ZKB'), String(outletFromWords('zedford yard')?.name));
  check('run together, as a phone types it', is('zedfordyard', 'ZKB'));
  // THE NAME BEFORE THE POSSESSIVE. "Aunty's Pot" is held as "aunty s
  // pot", and "Aunty" - what anybody would type - matched nothing.
  check('the name before the possessive', is('zinnia', 'ZKC'), String(outletFromWords('zinnia')?.name));
  check('a one-word name', is('zircon', 'ZKD'), String(outletFromWords('zircon')?.name));

  // A SHORT CODE IS A LABEL, NOT A WORD SOMEBODY CHOOSES.
  //
  // MEASURED on the live set: "by" opened Back Yard Barbecue & Grill,
  // because BY is its code and "by" is an ordinary English word a
  // customer can answer a question with. "tog" opened A Taste of Guyana
  // rather than ToGo, which is what anybody typing those letters means.
  check('two letters do not open a kitchen', outletFromWords('zk') === null,
    String(outletFromWords('zk')?.name));
  // Three letters IS a code - KFH is nobody's word - so it still opens
  // its own kitchen. What it must not do is win over a kitchen whose
  // NAME starts the same way: "tog" is the code of A Taste of Guyana and
  // the first three letters of ToGo, and anybody typing it means ToGo.
  check('three letters still open their own', is('zka', 'ZKA'), String(outletFromWords('zka')?.name));
  repo.upsertOutlet({ code: 'ZKF', name: 'Zkad', active: 1 });
  check('but not over a kitchen whose name starts the same',
    outletFromWords('zka') === null, String(outletFromWords('zka')?.name));
  repo.deleteOutletByCode('ZKF');

  // AND TWO KITCHENS ANSWERING TO ONE WORD IS A QUESTION.
  // A SHARED FIRST WORD is the real collision - "Zircon Corner" and
  // "Zircon Bakery" both answer to "zircon". The full name of either
  // still wins outright, which is why the ambiguous case has to be the
  // word they share and not a longer name that merely starts the same.
  repo.upsertOutlet({ code: 'ZKE', name: 'Zircon Bakery', active: 1 });
  const both = outletsFromWords('zircon');
  check('one word, two kitchens, no silent pick',
    both.length === 2 && outletFromWords('zircon') === null,
    both.map((o) => o.name).join(' | '));
  check('but the full name of one still opens it', is('zircon corner', 'ZKD'),
    String(outletFromWords('zircon corner')?.name));
  repo.deleteOutletByCode('ZKE');

  // NOTHING IS NOT A KITCHEN.
  check('a word that names nothing stays nothing', outletFromWords('pizza hut express') === null,
    String(outletFromWords('pizza hut express')?.name));

  // NO KITCHEN IS LISTED IN THE CHAT, whatever the number of them.
  //
  // Patrice: the list grows with every restaurant added, and he does not
  // want any of them named in the message - all of them under All
  // Kitchens. Built first with a threshold, six kitchens, and he looked
  // at that and said no. One behaviour rather than two, so there is no
  // day when the conversation changes shape under somebody used to it.
  const many = ['ZM1', 'ZM2', 'ZM3', 'ZM4', 'ZM5', 'ZM6', 'ZM7'];
  for (const code of many) repo.deleteOutletByCode(code);

  const few = outletListMessage('en', 'restaurant');
  check('a handful of kitchens are not listed', !/\*1\.\*/u.test(few), few.slice(0, 80));
  check('the name is asked for instead', /Tell me the name/u.test(few), few.slice(0, 80));
  check('with the page alongside', /All kitchens/u.test(few), few.slice(0, 80));

  for (const [i, code] of many.entries()) {
    repo.upsertOutlet({ code, name: `Zephyr ${i + 1} Kitchen`, active: 1, hours: 'always' });
  }
  const long = outletListMessage('en', 'restaurant');
  check('and a long list is not listed either', !/\*1\.\*/u.test(long), long.slice(0, 80));
  check('nor does it claim a number it does not print',
    !/too many/iu.test(long), long.slice(0, 80));
  // AN EXAMPLE IS WHAT TO TYPE, not what is on the paperwork.
  check('the example is the short name',
    shortName('Back Yard Barbecue & Grill') === 'Back Yard' &&
      shortName("Aunty's Pot") === "Aunty's Pot",
    shortName('Back Yard Barbecue & Grill'));

  for (const code of many) repo.deleteOutletByCode(code);

  // AND THE ROAD BACK IS A REAL ROAD.
  //
  // A check written long before this change stopped it cold, and was right
  // to: the numbered list is how a customer on a slow phone eats without
  // opening a browser. Reply "2" and you are in. So asking for the kitchens
  // in words has to hand back the whole thing - every number, and the button
  // with it - and it is checked through the conversation, not the message
  // builder, because a reader nothing calls is no road at all.
  for (const said of ['kitchens', 'what do you have', 'lista', 'cozinhas', '\u5217\u8868']) {
    check(`"${said}" asks for the list`, asksForTheKitchenList(said), 'missed');
  }
  for (const said of ["Fatima's Kitchen", 'backyard', 'menu', 'I want chicken']) {
    check(`"${said}" does not`, !asksForTheKitchenList(said), 'swallowed a name');
  }

  const listPhone = '5920009977';
  repo.chooseLanguage(listPhone, 'en');
  repo.setService(listPhone, 'restaurant');
  const back = (await handleIncoming({
    phone: listPhone, text: 'kitchens', channel: 'whatsapp',
  } as never)) as unknown as { kind: string; text?: string }[];
  const words = back.filter((m) => m.kind === 'text').map((m) => m.text ?? '').join('\n');
  check('asking in the chat brings every kitchen back, numbered',
    /\*1\.\*/u.test(words), words.slice(0, 90));
  check('and the model is not asked to do it', back.length > 0 && back.length <= 2,
    String(back.length));

  for (const code of made) repo.deleteOutletByCode(code);
}
