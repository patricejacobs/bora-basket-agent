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

    // AND NEITHER OF THE TWO IS EVER ANSWERED AS THE OTHER.
    //
    // This is the check that should have existed before the markers were
    // widened, and its absence cost a whole conversation. "Supermercado" is
    // the same word in both languages and it was added to the PORTUGUESE
    // list, which is tried first - so "hola, quiero hacer compras de
    // supermercado" was read as Portuguese and a Spanish customer was taken
    // through a Portuguese shop: "Onde entregamos?", "Qual é a morada",
    // Portuguese buttons, the lot. The Portuguese list is tried first BECAUSE
    // its markers are the more distinctive of the pair, and a word the two
    // share does not belong in it.
    //
    // "Entrega" and "pedido de" came out with them, both Spanish words too
    // and both there from the beginning.
    const spanish = [
      'hola, quiero hacer compras de supermercado', 'necesito ir al supermercado',
      'quiero compras de supermercado', 'necesito entrega hoy',
      'hola buenas, necesito un taxi', 'quiero pedir comida', 'donde esta mi pedido',
      'cuanto cuesta el arroz', 'buenos dias', 'que tal', 'mi pedido no ha llegado',
    ];
    const portuguese = [
      'bom dia, preciso de compras de supermercado', 'quero ir ao supermercado',
      'preciso de um taxi', 'onde esta o meu pedido', 'quanto custa o arroz',
      'boa noite, tudo bem', 'quero arroz e frango', 'obrigado',
      'voc\u00ea tem comida?',
    ];
    const asPortuguese = spanish.filter((m) => detectLanguage(m) === 'pt');
    check(`not one of ${spanish.length} Spanish messages is answered in Portuguese`,
      asPortuguese.length === 0, asPortuguese.join(' | '));

    const asSpanish = portuguese.filter((m) => detectLanguage(m) === 'es');
    check(`and not one of ${portuguese.length} Portuguese messages is answered in Spanish`,
      asSpanish.length === 0, asSpanish.join(' | '));

    // And they are mostly READ, not merely kept apart - a list of markers
    // that matched nothing would pass the two checks above.
    const readRight =
      spanish.filter((m) => detectLanguage(m) === 'es').length +
      portuguese.filter((m) => detectLanguage(m) === 'pt').length;
    check(`and ${readRight} of the ${spanish.length + portuguese.length} are read outright`,
      readRight >= spanish.length + portuguese.length - 2, String(readRight));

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

    // AND THE CHECK'S KITCHEN GOES AWAY AGAIN.
    //
    // It was left on the base, and it is a kitchen with no food: open,
    // named on the card, and an empty menu behind it. The check that asks
    // whether every cooking kitchen can actually be ordered from found it
    // and was right to. A fixture nobody clears is a fixture every later
    // check has to work around.
    repo.deleteOutletByCode('PNT');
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
    for (const word of [
      'desde', 'hasta', 'hacia', 'estoy en', 'estou em', 'vou para', 'voy a', 'para',
      'at\u00e9', 'ate',
    ]) {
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

  section('A size they typed is still the size');
  {
    // Measured from a Portuguese parcel: "uma mala grande" - a large suitcase
    // - was answered with "perfeito, anotado" and the draft's size stayed
    // EMPTY. Two messages later "quanto custa ao todo?" came back as $1,700,
    // the journey alone, with the $1,400 a large one adds nowhere in it. And
    // that figure was AGREED, which `create_parcel_job` will not charge above
    // - so the shop had promised to carry a suitcase at the price of an
    // envelope.
    const { sizeOf, upliftFor } = await import('../parcel-size.ts');
    const repo = await import('../db/repo.ts');
    const { handleIncoming } = await import('../conversation.ts');

    // The reader was never the problem. It reads all four in all four
    // languages and nothing called it.
    //
    // AND BOTH GENDERS, AND THE PLURAL. "Uma caixa m\u00e9dia" read as nothing: only
    // the masculine `m\u00e9dio` was in the books, which nobody writing about a
    // caixa or a maleta would use, and `peque\u00f1a` ended in the one letter the
    // pattern did not allow. A box is feminine in both languages.
    const said: [string, string][] = [
      ['uma mala grande', 'large'], ['mala grande', 'large'], ['a big suitcase', 'large'],
      ['un sobre peque\u00f1o', 'small'], ['uma caixa pequena', 'small'],
      ['uma caixa m\u00e9dia', 'medium'], ['uma caixa media', 'medium'],
      ['una caja mediana', 'medium'], ['duas malas grandes', 'large'],
      ['a barrel', 'extra'], ['extragrande', 'extra'],
      ['\u5c0f\u4ef6', 'small'], ['\u5927\u4ef6', 'large'], ['documents', 'small'],
    ];
    const unread = said.filter(([w, want]) => sizeOf(w) !== want);
    check(`all ${said.length} ways of saying a size are read`,
      unread.length === 0, unread.map(([w]) => `${w} -> ${sizeOf(w)}`).join(', '));

    // AND IT REACHES THE DRAFT, which is the half that was missing.
    const sender = '5920009480';
    repo.chooseLanguage(sender, 'pt');
    await handleIncoming({
      phone: sender, text: 'preciso enviar uma encomenda de Campbellville para Diamond',
      channel: 'smoke',
    } as never);
    const journey = repo.feeAgreed(sender);
    check('a parcel request naming both ends agrees the journey there and then',
      journey === 1700, `${journey} (Campbellville to Diamond is 1700)`);

    await handleIncoming({ phone: sender, text: 'uma mala grande', channel: 'smoke' } as never);
    check('and a size typed in words is written down',
      repo.getParcelDraft(sender).size === 'large', repo.getParcelDraft(sender).size);
    check('and the agreed fee carries the size, not the journey alone',
      repo.feeAgreed(sender) === 1700 + upliftFor('large'),
      `${repo.feeAgreed(sender)} (want ${1700 + upliftFor('large')})`);

    // AND IT DOES NOT HIJACK THE TURN. A tapped size means nothing else, so
    // the tap answers with the new total. Words can be an answer to some
    // other question with a size inside them - "uma mala grande" is also the
    // CONTENTS - so the words are saved quietly and whoever was waiting for
    // that message still gets it.
    const other = '5920009481';
    repo.chooseLanguage(other, 'en');
    await handleIncoming({
      phone: other, text: 'i need to send a parcel from Campbellville to Diamond',
      channel: 'smoke',
    } as never);
    const out = (await handleIncoming({
      phone: other, text: 'a big suitcase', channel: 'smoke',
    } as never)) as { text?: string }[];
    const back = out.map((m) => m.text ?? '').join(' ');
    check('and the words still reach whoever was waiting for them',
      back !== '' && repo.getParcelDraft(other).size === 'large',
      `${repo.getParcelDraft(other).size} | ${back.slice(0, 60)}`);
  }

  section('The note IS the turn, so it carries their words');
  {
    // THE FAULT NO REPLY COULD SHOW. `runAgent(phone, note)` passes the base's
    // note AS the customer's message, so everything the model knows of this
    // turn is whatever that string says. The note told it to "answer what they
    // actually said" and never repeated the words - so it was sent in blind,
    // and three working tools were never called:
    //
    //   "do you all sell Red Bull and cigarettes?" -> the delivery hours
    //   "can you repeat my last order"             -> the delivery hours
    //   "how many points do i have?"               -> "What can I get for you?"
    //
    // The Linden answer looked fine throughout, because there the base had put
    // the ANSWER in the note. Nothing else had an answer to put.
    const { noteForSomebodyTalking } = await import('../conversation.ts');
    const { placesTheyAskedAbout } = await import('../coverage-note.ts');

    const asked = 'do you all sell Red Bull and cigarettes?';
    const note = noteForSomebodyTalking(asked, true, null);
    check('the customer\u2019s own words are in the note, verbatim',
      note.includes(asked), note.slice(0, 80));

    // And the tools it should reach for are NAMED. A model that has been told
    // a question was asked still has to know the base can answer it.
    for (const tool of [
      'search_products', 'delivery_zone', 'taxi_fare', 'list_recent_orders',
      'reward_points', 'repeat_last_order',
    ]) {
      check(`and ${tool} is named as a way to answer one`,
        note.includes(tool), tool);
    }

    check('and the delivery-hours line is ruled out as an answer',
      /not an answer to anything/u.test(note), note.slice(-120));

    // The facts, when the base has them - this is the half that already
    // worked, and it must keep working.
    const withFacts = noteForSomebodyTalking(
      'do you all deliver to Linden?', true,
      placesTheyAskedAbout('do you all deliver to Linden?'),
    );
    check('and what the base knows about the place rides along',
      /15,500/u.test(withFacts) && /Linden/u.test(withFacts), withFacts.slice(-120));

    // AND A QUOTE IN THEIR MESSAGE DOES NOT BREAK THE NOTE. People write
    // quotation marks, and this string wraps their words in them.
    const quoted = noteForSomebodyTalking('do you sell "Red Bull"?', false, null);
    check('and a message with quotation marks in it survives',
      quoted.includes('do you sell "Red Bull"?'), quoted.slice(0, 70));
  }

  section('An answer at the delivery step is never taken in silence');
  {
    // THREE IDENTICAL SCREENS. A customer with $1,900 of shopping answered
    // "8am tomorrow", then "Patrice", then "cash", and got back the same
    // "Where are we delivering?" word for word each time, with nothing said
    // about what had arrived and every one of those facts thrown away.
    //
    // The base could read them perfectly: the time reader gives hour 8 for
    // "8am tomorrow", 5 to 11 for "tomorrow morning", and goes silent for a
    // name, a payment word, an address or a shopping list. It had what it
    // needed to say "8am tomorrow, noted" and said nothing. The same silent
    // repeat as the service menu, one step further in.
    const { timeAsked } = await import('../delivery-time.ts');

    const times = ['8am tomorrow', '8 am tomorrow', 'at 8am', 'tomorrow morning',
      'before 6 this evening', 'as soon as possible', 'around 4'];
    const unread = times.filter((m) => timeAsked(m).silent);
    check(`all ${times.length} ways of naming a time are read at this step`,
      unread.length === 0, unread.join(' | '));

    // And everything that is NOT a time stays silent, or the shop would be
    // writing "wants it Patrice" onto somebody's order.
    const notTimes = ['Patrice', 'cash', 'Lot 12 Sheriff Street, Campbellville',
      '2 kg white rice and a whole chicken', 'thats all', 'skip'];
    const misread = notTimes.filter((m) => !timeAsked(m).silent);
    check(`and none of ${notTimes.length} messages that name no time is read as one`,
      misread.length === 0, misread.join(' | '));

    // THE LINE SAYING WHAT ARRIVED EXISTS IN ALL FOUR LANGUAGES, because a
    // Spanish customer answering with a time deserves the same courtesy.
    const { t } = await import('../language.ts');
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      for (const key of ['drop_heard_time', 'drop_heard_place', 'drop_heard_other',
        'drop_still_need', 'drop_wants_at'] as const) {
        const line = t(key, lang, { said: '8am' });
        // Written, not missing, not the key echoed back, and with nothing
        // left unfilled - a stray {said} on a customer's screen is the kind
        // of thing that only ever shows up in the one language nobody reads.
        check(`${key} is written in ${lang}`,
          line !== '' && line !== key && !line.includes('{'), line);
      }
    }

    // And the read-back actually carries their words.
    check('the time they gave is in the line said back to them',
      t('drop_heard_time', 'en', { said: '8am tomorrow' }).includes('8am tomorrow'),
      t('drop_heard_time', 'en', { said: '8am tomorrow' }));
    check('and the note that travels with the order carries it too',
      t('drop_wants_at', 'en', { said: '8am tomorrow' }).includes('8am tomorrow'),
      t('drop_wants_at', 'en', { said: '8am tomorrow' }));

    // The question still STANDS. An area is the one thing that prices a
    // delivery, so reading their answer back must not look like accepting it.
    check('and the step still says what it needs',
      /AREA|ZONA|地区/u.test(
        t('drop_still_need', 'en') + t('drop_still_need', 'es') +
        t('drop_still_need', 'pt') + t('drop_still_need', 'zh')),
      t('drop_still_need', 'en'));
  }

  section('A place they already named is not asked for again');
  {
    // A KITCHEN PHONING AN ORDER IN said "a customer phoned in an order for
    // delivery to Diamond", gave the dishes, gave the receiver's name and
    // number, gave "Lot 8 Diamond Housing Scheme" - and was then asked "Where
    // are we delivering?" as though none of it had happened. Twice over: the
    // village was in two separate messages. Every word of it was in the books
    // the whole time, and the checkout simply never looked.
    const books = await import('../db/repo.ts');
    const { askPlace } = await import('../delivery-checkout.ts');

    const one = '5929990801';
    books.setService(one, 'restaurant');
    for (const said of [
      'Menu for the kitchen, please.',
      'a customer phoned in an order for delivery to Diamond',
      'b x2',
      'Lot 8 Diamond Housing Scheme',
      'thats it',
    ]) books.logMessage(one, 'in', 'whatsapp', said);

    const asked = askPlace(one, 'en', '', true);
    const words = 'text' in asked ? String(asked.text) : '';
    check('the village they named is priced instead of asked for',
      /Diamond/u.test(words) && !/Where are we delivering/u.test(words), words.slice(0, 90));
    check('and the fee is agreed, so the order cannot be charged above it',
      books.feeAgreed(one) > 0, String(books.feeAgreed(one)));

    // TWO VILLAGES MEAN NOTHING IS ASSUMED. A kitchen with three orders on
    // the go names three places, and picking one would send somebody's food
    // to the wrong door without ever asking.
    const two = '5929990802';
    books.setService(two, 'restaurant');
    for (const said of [
      'one going to Diamond',
      'and another one for Beterverwagting',
      'thats it',
    ]) books.logMessage(two, 'in', 'whatsapp', said);

    const stillAsked = askPlace(two, 'en', '', true);
    const stillWords = 'text' in stillAsked ? String(stillAsked.text) : '';
    check('two different villages in one conversation and it asks',
      /Where are we delivering/u.test(stillWords), stillWords.slice(0, 90));
    check('and nothing was agreed on their behalf',
      books.feeAgreed(two) < 0, String(books.feeAgreed(two)));

    // AND THE DOOR IT IS NOT USED AT. Somebody who asked to CHANGE the place
    // must not have the old one read straight back out of their words - that
    // is a loop with a customer in it.
    const three = '5929990803';
    books.setService(three, 'grocery');
    for (const said of ['going to Diamond', 'actually change it']) {
      books.logMessage(three, 'in', 'whatsapp', said);
    }
    const changed = askPlace(three, 'en');
    const changedWords = 'text' in changed ? String(changed.text) : '';
    check('a change still asks, because the words that named it are still there',
      /Where are we delivering/u.test(changedWords), changedWords.slice(0, 90));
  }

  section('A delivery for somebody else does not say "your door"');
  {
    // A KITCHEN PHONING AN ORDER IN FOR SOMEBODY IN DIAMOND was told "tap
    // below to send YOUR exact spot and the associate will come straight to
    // YOUR door". The kitchen is not the door and nobody is going there. The
    // receiver's name is on the basket by then - it had simply never been
    // asked for.
    const { spotAsk } = await import('../place-picker.ts');

    const ordinary = spotAsk('drop', 'Diamond', 'en', '$1,700');
    const forThem = spotAsk('drop', 'Diamond', 'en', '$1,700', false, 'Shivanie');
    const plain = 'text' in ordinary ? String(ordinary.text) : '';
    const named = 'text' in forThem ? String(forThem.text) : '';

    check('an ordinary delivery still says your own spot',
      /your exact spot/iu.test(plain) && !/Shivanie/u.test(plain), plain.slice(0, 80));
    check('and one for somebody else names them instead',
      named.includes('Shivanie') && !/your door/iu.test(named), named.slice(0, 110));
    check('and still carries the place and the fee',
      named.includes('Diamond') && named.includes('$1,700'), named.slice(0, 80));
    check('and still offers the way past the map',
      /skip/iu.test(named), named.slice(-80));

    // ALL FOUR LANGUAGES, or a Spanish kitchen gets the wrong sentence.
    const { t } = await import('../language.ts');
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const line = t('spot_ask_drop_for', lang, {
        place: 'Diamond', fee: '$1,700', who: 'Shivanie',
      });
      check(`the sentence for somebody else is written in ${lang}`,
        line !== '' && line !== 'spot_ask_drop_for' && !line.includes('{') &&
          line.includes('Shivanie'), line.slice(0, 70));
    }

    // A PARCEL STILL SAYS "THE JOURNEY" when the size is still to come: that
    // word is the difference between a quote and a promise the booking is
    // about to break, and it must not be lost to this branch.
    const journey = spotAsk('drop', 'Diamond', 'en', '$7,900', true, 'Shivanie');
    const journeyWords = 'text' in journey ? String(journey.text) : '';
    check('a journey-only figure keeps saying journey',
      /journey/iu.test(journeyWords), journeyWords.slice(0, 80));
  }

  section('The language screen asked again is not asked in silence');
  {
    // The screen comes back until it is answered, on purpose: somebody who
    // types past it has chosen nothing, and every reply after that is a
    // guess. But it came back WORD FOR WORD. A kitchen wrote "Fatima here, a
    // customer phoned in an order", then the dishes and the village, and got
    // three identical screens with no sign that any of it had arrived - while
    // the message sat parked, waiting, one line away from being mentioned.
    const { languageScreen, shouldAskLanguage } = await import('../language-choice.ts');

    const first = languageScreen('Next Minute Delivery');
    const again = languageScreen('Next Minute Delivery', true);
    const firstWords = 'text' in first ? String(first.text) : '';
    const againWords = 'text' in again ? String(again.text) : '';

    check('the first screen says nothing about a held message',
      !/waiting|esperando|espera/iu.test(firstWords), firstWords.slice(0, 60));

    // Three languages, because the screen is in three. Chinese is not on it
    // and does not need to be: a message with Chinese in it never reaches
    // this screen - the language is read straight off the words.
    for (const [lang, word] of [['English', 'here and waiting'],
      ['Spanish', 'esperando'], ['Portuguese', '\u00e0 espera']] as const) {
      check(`and the second says so in ${lang}`, againWords.includes(word), word);
    }

    check('and still greets them and still offers the three buttons',
      againWords.includes('Welcome to Next Minute Delivery') &&
        'buttons' in again && again.buttons.length === 3,
      String('buttons' in again ? again.buttons.length : 0));

    // AND IT STILL COMES BACK. The line is an addition to the rule, not a
    // replacement for it: a customer who types past the question has still
    // chosen nothing.
    check('somebody who typed past the question is asked again',
      shouldAskLanguage(false, 3, 0, true), 'asked before, nothing chosen');
    check('and somebody who has chosen is not',
      !shouldAskLanguage(true, 3, 0, true), 'chosen');
    check('and nor is somebody with an order on the books',
      !shouldAskLanguage(false, 3, 1, true), 'has an order');
  }

  section('The word the shop offered still means something when it arrives');
  {
    // A SPANISH CUSTOMER TYPED "omitir" - the exact word the shop had put in
    // front of them one message earlier, on the map question - and got the
    // street question back twice, word for word. By then the map WAS skipped,
    // which is why the word did nothing; saying nothing about it made a shop
    // that had just invited a word look broken when it came.
    const { askStreet, saysSkip } = await import('../delivery-checkout.ts');
    const { t } = await import('../language.ts');

    // Every language's own skip word is read, or the invitation is a trap in
    // three of the four.
    for (const word of ['skip', 'omitir', 'saltar', '\u8df3\u8fc7', 'no thanks',
      'ahora no', 'mais tarde', '\u4e0d\u7528\u4e86']) {
      check(`"${word}" is read as skipping`, saysSkip(word), word);
    }

    const bare = askStreet('5929990811', 'Campbellville', 'en');
    const told = askStreet('5929990812', 'Campbellville', 'en', t('street_skip_already', 'en'));
    const bareWords = 'text' in bare ? String(bare.text) : '';
    const toldWords = 'text' in told ? String(told.text) : '';

    check('the first street question says nothing about skipping',
      !/already skipped/iu.test(bareWords), bareWords.slice(0, 60));
    check('and the one after a skip says why the word did nothing',
      /already skipped/iu.test(toldWords) && toldWords.includes('Campbellville'),
      toldWords.slice(0, 80));

    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const line = t('street_skip_already', lang);
      check(`and it is written in ${lang}`,
        line !== '' && line !== 'street_skip_already' && !line.includes('{'),
        line.slice(0, 60));
    }
  }

  section('A size written down takes the money with it');
  {
    // QUOTED $3,100, BOOKED $1,700. A real parcel: a large suitcase from
    // Campbellville to Diamond, priced correctly in the conversation and
    // created as PCL-00061 at the journey-only fee. The agent then read the
    // books rather than its own words and told the customer "one correction
    // in your favour". The shop carried a suitcase at an envelope's price and
    // thanked them for it.
    //
    // The fee is agreed when the PLACE is settled, so a size arriving after
    // it changes what the parcel costs without changing what was agreed - and
    // after it is the order a real conversation goes in.
    const books = await import('../db/repo.ts');
    const { sizeWrittenDown, settleDeliveryPlace } = await import('../delivery-place.ts');
    const UPLIFT = 1400;

    // The order that always worked.
    const before = '5929990831';
    books.setService(before, 'parcel');
    sizeWrittenDown(before, 'large');
    const sized = settleDeliveryPlace(before, 'Diamond');
    check('a size given BEFORE the place is in the agreed fee',
      sized !== null && sized.sizeUplift === UPLIFT && books.feeAgreed(before) === sized.fee,
      JSON.stringify(sized));

    // The order that lost $1,400 of the shop's money, every time.
    const after = '5929990832';
    books.setService(after, 'parcel');
    const journey = settleDeliveryPlace(after, 'Diamond');
    const agreedFirst = books.feeAgreed(after);
    const repriced = sizeWrittenDown(after, 'large');
    check('and a size given AFTER it re-agrees the fee',
      repriced !== null && books.feeAgreed(after) === agreedFirst + UPLIFT,
      `${agreedFirst} -> ${books.feeAgreed(after)}`);
    check('and the journey and the load stay separate figures',
      repriced !== null && journey !== null &&
        repriced.fee - repriced.sizeUplift === journey.fee,
      JSON.stringify(repriced));

    // AND NO PATH WRITES A SIZE WITHOUT IT. Read from the files, because this
    // is exactly what went wrong: both of the base's own paths re-settled and
    // the AGENT's did not, which is the path a conversational "a large
    // suitcase" takes. A fourth writer added one day by somebody who does not
    // know this happened would be the same fault again, and no reply would
    // show it - the quote is right and only the booking is wrong.
    const fs = await import('node:fs');
    const path = await import('node:path');
    const writers: string[] = [];
    for (const file of ['src/conversation.ts', 'src/agent/tools.ts', 'src/delivery-place.ts',
      'src/delivery-checkout.ts', 'src/place-picker.ts', 'src/parcel-size.ts']) {
      const full = path.resolve(file);
      if (!fs.existsSync(full)) continue;
      const text = fs.readFileSync(full, 'utf8');
      const calls = [...text.matchAll(/saveParcelSize\(/g)];
      // One is allowed, and only one: the write inside `sizeWrittenDown`.
      const allowed = file === 'src/delivery-place.ts' ? 1 : 0;
      if (calls.length > allowed) writers.push(`${file} x${calls.length}`);
    }
    check('and the only place that writes a size is the one that re-prices it',
      writers.length === 0, writers.join(' | '));

    /* --- and the BOOKING charges what the quote said ------------------ */
    //
    // The quote was never the problem. It is checked to death in
    // `parcel-by-size`, every size against every uplift, and it was right
    // throughout. The booking computed the journey again, on its own, and
    // added nothing for the load - so the two halves of the same shop
    // disagreed about what a suitcase costs and only the cheaper half ever
    // reached an order.
    const { executeTool } = await import('../agent/tools.ts');
    const { fareBetween } = await import('../zones.ts');
    const { upliftFor } = await import('../parcel-size.ts');

    const sender = '5929990841';
    books.setService(sender, 'parcel');
    books.clearParcelDraft(sender);
    books.saveCustomer(sender, { name: 'Patrice Jacobs' });
    books.saveParcelParty(sender, 'sender', {
      name: 'Patrice Jacobs', address: 'Lot 12 Sheriff Street, Campbellville', phone: '5926767471',
    });
    sizeWrittenDown(sender, 'large');
    const agreed = settleDeliveryPlace(sender, 'Diamond');

    const booked = JSON.parse(executeTool('create_parcel_job', {
      contents: 'clothes and shoes',
      sender_name: 'Patrice Jacobs',
      sender_phone: '5926767471',
      recipient_name: 'Anil Persaud',
      recipient_phone: '5926441122',
      pickup_note: 'Lot 12 Sheriff Street, Campbellville',
      destination_note: 'Lot 8 Diamond Housing Scheme',
    }, { phone: sender, outbound: [] } as never)) as {
      booked?: boolean; job_number?: string; fee?: string; journey?: string; load?: string;
      error?: string;
    };

    check('a suitcase can be booked at all', booked.booked === true,
      booked.error ?? JSON.stringify(booked));

    const made = booked.job_number ? books.findOrder(booked.job_number) : null;
    const journeyFee = fareBetween('Lot 12 Sheriff Street, Campbellville', 'Diamond')?.fee ?? 0;

    check('and the job carries the journey PLUS the suitcase',
      made !== null && journeyFee > 0 &&
        (made.deliveryFee ?? 0) === journeyFee + upliftFor('large'),
      `${made?.deliveryFee} against journey ${journeyFee} + ${upliftFor('large')}`);

    check('and it is the figure they agreed, to the dollar',
      made !== null && agreed !== null && (made.deliveryFee ?? 0) === agreed.fee,
      `${made?.deliveryFee} against agreed ${agreed?.fee}`);

    // AND THE AGENT IS TOLD THE SAME FIGURE. It was handed the journey while
    // the job carried the total, so it told a customer "$1,700, one
    // correction in your favour" about a $3,100 parcel - wrong in the
    // direction that ends in an argument at a gate.
    check('and the agent is told what the job actually charges',
      (booked.fee ?? '').replace(/[^0-9]/gu, '') === String(made?.deliveryFee ?? ''),
      `${booked.fee} against ${made?.deliveryFee}`);
    check('and the load is named apart from the journey, as it is everywhere else',
      (booked.load ?? '').replace(/[^0-9]/gu, '') === String(upliftFor('large')) &&
        (booked.journey ?? '').replace(/[^0-9]/gu, '') === String(journeyFee),
      `journey ${booked.journey}, load ${booked.load}`);
  }
}
