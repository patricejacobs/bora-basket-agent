/**
 * What a real conversation found the day the shop learned to be spoken to.
 *
 * Three faults, each measured from a conversation against the live model and
 * none of them visible to the 5,995 checks that were passing at the time:
 *
 *   a Portuguese customer got the language screen three times running, in
 *     plain Portuguese, with a Portuguese button on the screen
 *   "i want to order from Fatima's Kitchen" got five replies of pleasantries
 *     and never a dish, while the base held that kitchen's menu
 *   every price over a thousand came out broken for anybody not writing
 *     English, because Portuguese and Spanish group thousands with a stop and
 *     the money rail read the stop as a decimal point
 */

import { detectLanguage } from '../language.ts';
import { figuresIn, withoutUnverifiedFigures } from '../agent/money-guard.ts';
import { outletNamedAfterAPointingWord } from '../outlet-qr.ts';
import { resolveEnds } from '../taxi-ends.ts';
import { tariff } from '../zones.ts';
import { landmarkNames } from '../landmark-memory.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function talkingChecks(section: Section, check: Check): Promise<void> {
  section('The language comes from the words, in all four');
  {
    // "Bom dia, preciso de compras de supermercado" got the screen, and the
    // screen again, and the screen again. Chinese was the loud case - no
    // button at all - and Spanish and Portuguese were the quiet one.
    const english = [
      'hi', 'hello', 'good morning', 'i need a taxi', 'how much to Diamond', 'whats up',
      'you there?', 'i want to order food', 'send a parcel to Grove', 'where is my order',
      'do you all deliver to Linden?', 'thanks', 'ok', 'how much for groceries',
      'can you bring KFC', 'i need rice and chicken', 'what time you open', 'is anybody there',
      'my name is Patrice', 'Lot 12 Sheriff Street', 'cash on delivery', 'yes book it',
      '2 pieces chicken please', 'tomorrow morning please', 'no thanks', 'good night',
      'how are you doing today?', 'please come now', 'i am at Beterverwagting',
      'Stabroek Market to Diamond', 'order from fatimas kitchen', 'do you sell Red Bull',
      'my order has not arrived', 'where is the driver', 'i want to cancel',
    ];
    // THIS IS THE CHECK THAT MAKES THE REST SAFE. Taking the language from
    // the words takes the choice away from the customer, so it may only
    // happen on positive evidence of a language the shop speaks.
    const misread = english.filter((m) => {
      const d = detectLanguage(m);
      return d !== null && d !== 'en';
    });
    check(`not one of ${english.length} English messages is read as another language`,
      misread.length === 0, misread.join(' | '));

    const others: Record<string, string[]> = {
      es: [
        'hola, buenas noches', 'quiero pedir comida', 'cuanto cuesta a Diamond',
        'necesito un taxi', 'donde esta mi pedido', 'buenos dias', 'que tal',
        'mi pedido no ha llegado',
      ],
      pt: [
        'bom dia, preciso de compras de supermercado', 'quero arroz e frango',
        'quanto custa para Diamond', 'preciso de um taxi', 'onde esta o meu pedido',
        'tudo bem', 'boa noite', 'quero fazer compras no supermercado',
      ],
      zh: ['\u4f60\u597d\uff0c\u6211\u8981\u53eb\u51fa\u79df\u8f66', '\u6211\u8981\u5bc4\u4e00\u4e2a\u5305\u88f9', '\u591a\u5c11\u94b1\uff1f'],
    };
    for (const [want, list] of Object.entries(others)) {
      // ACCENT-FREE, half of them, because that is how a phone types. "Donde
      // esta mi pedido" and "onde esta o meu pedido" both went unread, and
      // both are what somebody actually sends.
      const missed = list.filter((m) => detectLanguage(m) !== want);
      check(`all ${list.length} ${want} messages are read as ${want}`,
        missed.length === 0, missed.join(' | '));
    }

    // AND "ONDE ESTA" DOES NOT EAT "DONDE ESTA". The Portuguese markers are
    // tried first, and the Spanish phrase contains the Portuguese one letter
    // for letter - it is the word edge that keeps them apart.
    check('Spanish "donde esta mi pedido" is not read as Portuguese',
      detectLanguage('donde esta mi pedido') === 'es',
      String(detectLanguage('donde esta mi pedido')));

    // And nothing at all where there is nothing to go on: "hi" and "ok" are
    // not evidence, and no evidence is what the screen is for.
    const noEvidence = ['hi', 'ok', 'yes book it', '\ud83d\udc4d', '2'];
    const guessed = noEvidence.filter((m) => detectLanguage(m) !== null);
    check(`and ${noEvidence.length} messages with nothing to go on still get the screen`,
      guessed.length === 0, guessed.join(' | '));
  }

  section('A shop they named themselves is a shop they have chosen');
  {
    // "Good evening, i want to order from Fatima's Kitchen" got pleasantries
    // five times and never a dish. The whole-message reader would not have it,
    // rightly - it is anchored at the start so that "do you have taste of
    // guyana sauce" stays a question about a jar - so the name must follow a
    // word that can only be pointing at a shop.
    // ITS OWN KITCHEN, not whichever shop happens to be on the base. Measured
    // the hard way: all six of these passed against the live outlets and all
    // six failed in the suite, because the suite's base holds different
    // shops. A check that reads the shop list is a check about the shop list.
    const repo = await import('../db/repo.ts');
    repo.upsertOutlet({
      code: 'PNT', name: "Mariam's Kitchen", kind: 'restaurant',
      cuisine: 'A check, not a kitchen', hours: '', accepting: 1,
      pickupAddress: 'Beterverwagting',
    } as never);

    const named = [
      "good evening, i want to order from Mariam's Kitchen",
      'order from mariams kitchen',
      "quiero pedir de Mariam's Kitchen",
      "Mariam's Kitchen please",
      'eu quero comida do mariams kitchen',
      "food from Mariam's Kitchen",
    ];
    const unread = named.filter((m) => outletNamedAfterAPointingWord(m) === null);
    check(`all ${named.length} ways of naming a shop open it`,
      unread.length === 0, unread.join(' | '));

    // THE JAR ON THE SHELF, which is the whole reason the reader below is
    // anchored. A name inside a sentence is not a shop unless something
    // points at it.
    const notAShop = [
      'do you have taste of guyana sauce', 'a taste of guyana sauce please', 'whats up',
      'i need groceries', 'i want to order food', 'how much to Diamond',
      'send a parcel to Grove', 'do you all deliver to Linden?', 'i want chicken curry',
      'order a car from Kitty', 'i want to order from the supermarket',
      'my kitchen sink is broken', 'do you have mariam sauce',
    ];
    const wrong = notAShop
      .map((m) => ({ m, o: outletNamedAfterAPointingWord(m) }))
      .filter((r) => r.o !== null);
    check(`and none of ${notAShop.length} messages that name no shop opens one`,
      wrong.length === 0, wrong.map((r) => `${r.o?.name} <- ${r.m}`).join(' | '));
  }

  section('A price written the Portuguese way is still a price');
  {
    // Measured from a Portuguese conversation: the agent wrote "$1.850", the
    // rail read $1, could not stand behind $1, and cut the sentence at the
    // stop. What went out was a shopping list with a bare "850" where the
    // name, the letter and the price should have been - four times over.
    const read: [string, number][] = [
      ['$1.850', 1850], ['$1,850', 1850], ['$1850', 1850], ['$620', 620], ['$12.345', 12345],
    ];
    const misread = read.filter(([t, want]) => (figuresIn(t)[0] ?? -1) !== want);
    check(`all ${read.length} ways of writing a figure read the same`,
      misread.length === 0, misread.map(([t]) => `${t} -> ${figuresIn(t)[0]}`).join(', '));

    check('and two prices in one Portuguese sentence both read',
      JSON.stringify(figuresIn('$2.500 e $780')) === JSON.stringify([2500, 780]),
      JSON.stringify(figuresIn('$2.500 e $780')));

    // AND THE SENTENCE IS NOT CUT INSIDE THE NUMBER. A stop with a digit
    // after it is inside a figure, not at the end of a sentence - which is
    // how "$1." and "850 (saco 5 kg)" came to be two sentences.
    const list =
      '(a) White Rice \u2014 $780 (saco 2 kg)\n' +
      '(b) Karibee Parboiled Rice \u2014 $1.850 (saco 5 kg)\n' +
      '(c) Brown Rice \u2014 $620';
    const out = withoutUnverifiedFigures(list, [780, 1850, 620]);
    check('a Portuguese shopping list survives the rail whole',
      out.blocked.length === 0 && out.text.includes('Karibee') && out.text.includes('$1.850'),
      `blocked ${JSON.stringify(out.blocked)} | ${out.text.slice(0, 70)}`);

    // AND AN INVENTED FIGURE IS STILL REFUSED, whichever way it is written:
    // this widened what the rail can READ, and must not have widened what it
    // lets through.
    const madeUp = withoutUnverifiedFigures('That comes to $9.999 all in.', [780, 1850]);
    check('and an invented price in Portuguese form is still stopped',
      madeUp.blocked.includes(9999) && !madeUp.text.includes('9.999'),
      `${JSON.stringify(madeUp.blocked)} | ${madeUp.text}`);
  }

  section('A trip has two ends in all four languages');
  {
    // THE DANGEROUS ONE. "Estoy en Kitty, voy a Diamond" was read as a pickup
    // in DIAMOND - the destination taken for the pickup - so a Spanish
    // passenger standing in Kitty would have been quoted the fare from
    // Diamond and had a car sent there. Chinese was worse: it resolved to
    // LITTLE DIAMOND, which is neither end of that trip. Six of six
    // non-English phrasings were wrong and three of them silently.
    const trips = [
      'from Kitty to Diamond',
      'i am at Kitty going to Diamond',
      'to Diamond from Kitty',
      'estoy en Kitty, voy a Diamond',
      'desde Kitty hasta Diamond',
      'salgo de Kitty hacia Diamond',
      'necesito un taxi desde Kitty hasta Diamond',
      'estou em Kitty, vou para Diamond',
      'saio de Kitty para o Diamond',
      '\u6211\u5728Kitty\uff0c\u8981\u53bbDiamond',
      '\u6211\u5728Kitty\u8981\u53bbDiamond',
      '\u4eceKitty\u5230Diamond',
      '\u6211\u73b0\u5728\u5728Kitty\uff0c\u60f3\u53bbDiamond',
    ];
    const misread = trips.filter((t) => {
      const r = resolveEnds(t);
      const from = r.from && r.from.kind === 'settled' ? r.from.place : null;
      const to = r.to && r.to.kind === 'settled' ? r.to.place : null;
      return from !== 'Kitty' || to !== 'Diamond';
    });
    check(`all ${trips.length} ways of saying Kitty to Diamond read both ends`,
      misread.length === 0, misread.join(' | '));

    // AND THE WORDS GO BACK CLEAN. The fare was right and the read-back was
    // "*Estoy En Kitty* - listo", the verb title-cased as though it were part
    // of the village, which is the one thing this shop promises not to do
    // with a place somebody typed.
    const echoed = trips.filter((t) => {
      const r = resolveEnds(t);
      const said = r.from && r.from.kind === 'settled' ? (r.from.said ?? '') : '';
      return said !== '' && said.toLowerCase() !== 'kitty';
    });
    check('and every one of them reads back as the village alone',
      echoed.length === 0, echoed.join(' | '));

    // WHY THE SHORT WORDS ARE NOT IN THE LISTS, and it is a measurement, not
    // caution. Guyana's place book is full of Dutch: De Kinderen, Den Amstel,
    // Vreed-en-Hoop. A bare " de ", " a ", " en ", " no " or " na " as a
    // connective would split those villages in half.
    const names = [...tariff().map((z) => z.place), ...landmarkNames()].map(
      (n) => ` ${n.toLowerCase()} `,
    );
    for (const word of ['de', 'a', 'en', 'no', 'na']) {
      const inNames = names.filter((n) => n.includes(` ${word} `)).length;
      check(`"${word}" is still inside ${inNames} place names, so it stays out of the lists`,
        inNames > 0, String(inNames));
    }
    for (const word of ['desde', 'hasta', 'hacia', 'estoy en', 'estou em', 'vou para', 'voy a']) {
      const inNames = names.filter((n) => n.includes(` ${word} `)).length;
      check(`and "${word}" is in none of the ${names.length}, so it is safe to split on`,
        inNames === 0, String(inNames));
    }
  }

  section('Cancelling is not only about food');
  {
    // Measured from a real conversation: a passenger booked TXI-00059, said
    // "actually i need to cancel that, something came up", and was told the
    // base had WRITTEN IT DOWN and somebody would come back to them - while
    // the trip sat pending, which is the one state `cancel_my_order` cancels.
    // The trip was never cancelled and a car was still being offered it.
    //
    // The tool was never the problem: a check in the suite has proved it
    // cancels a pending taxi since the day it was written. What stopped it
    // was every word around it talking about kitchens and stoves, so a model
    // reading its own tool list had no reason to think a taxi qualified.
    const { TOOL_DEFS } = await import('../agent/tools.ts');
    const cancel = (TOOL_DEFS as { name: string; description: string }[]).find(
      (t) => t.name === 'cancel_my_order',
    );
    const says = (cancel?.description ?? '').toLowerCase();
    check('the cancel tool names a taxi trip, not only a kitchen',
      says.includes('taxi') && says.includes('parcel') && says.includes('chauffeur'),
      says.slice(0, 90));
    check('and tells the model not to promise a call-back instead',
      says.includes('come back to them') || says.includes('write it down'),
      says.slice(-90));

    const { SYSTEM_PROMPT } = await import('../agent/system-prompt.ts');
    const page = String(SYSTEM_PROMPT);
    check('and the page about cancelling says a chauffeur as well as a stove',
      /chauffeur/iu.test(page) && /TXI-000/u.test(page), String(page.length));
  }
}
