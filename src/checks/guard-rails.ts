/**
 * The two rules the agent is told and the base now enforces.
 *
 * In its own file for the reason the other check files give: `src/smoke.ts`
 * is at the type checker's control-flow limit, and `section` and `check` are
 * passed in so there is one tally and not two.
 *
 * WHY THESE TWO AND NOT THE PROMPT'S OTHER THIRTY RULES. The shop's
 * instructions are long and mostly about manners, where being wrong costs a
 * little warmth. These two cost money and reputation: a figure nobody worked
 * out is argued about at somebody's gate with the food already in the bag,
 * and a shop that swears at one customer has told everybody in that
 * customer's contacts what it thinks of them. Both were requests until now.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function guardRailChecks(section: Section, check: Check): Promise<void> {
  section('A figure nobody worked out does not reach a customer');
  {
    const { figuresIn, unverifiedFigures, withoutUnverifiedFigures } =
      await import('../agent/money-guard.ts');

    /* --- what counts as money at all ---------------------------------- */

    check('a price is read however it is written',
      figuresIn('$2,200')[0] === 2200 && figuresIn('$2200')[0] === 2200 &&
      figuresIn('$ 2,200')[0] === 2200 && figuresIn('about $2,200.')[0] === 2200,
      JSON.stringify([figuresIn('$2,200'), figuresIn('$2200'), figuresIn('$ 2,200'), figuresIn('about $2,200.')]));

    check('and two of them in one sentence are both read',
      JSON.stringify(figuresIn('costs $2,200 and $480')) === '[2200,480]',
      JSON.stringify(figuresIn('costs $2,200 and $480')));

    // A BARE NUMBER IS NOT MONEY, and this is why the guard reads only
    // figures written with the currency mark. Sizes, counts, order numbers,
    // house lots and telephone numbers are all bare numbers in ordinary
    // replies, and a guard that ate them would stop more good sentences than
    // bad ones.
    for (const words of ['400 g tin', '2 pieces', 'ORD-00007', 'call 592 676 7471',
      'Lot 14 Lamaha Street', 'about twenty minutes', '440 villages']) {
      check(`"${words}" is not a price`, figuresIn(words).length === 0,
        JSON.stringify(figuresIn(words)));
    }

    /* --- the fault this exists for ------------------------------------ */

    // The base worked out $2,500 and $480 this turn, and nothing else.
    const worked = [2500, 480];

    const invented = "That's Diamond to Georgetown — about $2,200, I'll get that booked for you.";
    check('a fare the base never worked out is stopped',
      unverifiedFigures(invented, worked).length === 1 &&
      withoutUnverifiedFigures(invented, worked).text === '',
      withoutUnverifiedFigures(invented, worked).text);

    // SENTENCE BY SENTENCE, because a reply is usually right apart from the
    // number, and the rest of it is worth sending.
    const half = 'Your order is on its way, should be about twenty minutes. That comes to $4,500.';
    check('and only the sentence carrying it goes',
      withoutUnverifiedFigures(half, worked).text ===
        'Your order is on its way, should be about twenty minutes.',
      withoutUnverifiedFigures(half, worked).text);

    for (const words of ['Your total is $2,500 — shall I place it?',
      'Baked Beans are $480 for the 400 g tin.',
      'Two tins of beans, and the roti. Anything else?']) {
      check(`"${words.slice(0, 34)}..." goes out untouched`,
        withoutUnverifiedFigures(words, worked).text === words,
        withoutUnverifiedFigures(words, worked).text);
    }

    check('a reply with no figure in it is never touched',
      withoutUnverifiedFigures('On its way now.', []).text === 'On its way now.');

    /* --- and it is written down --------------------------------------- */

    /* --- THE WHOLE PATH, as a turn actually runs ---------------------- */

    const { standBehind } = await import('../agent/run.ts');
    const turn = (prose: string, said: string, queued: string[] = [], answers: string[] = []) =>
      standBehind(prose, '592test0002', said,
        { phone: '592test0002', outbound: queued.map((text) => ({ kind: 'text', text })) },
        answers);

    // A FIGURE THE CUSTOMER THEMSELVES NAMED is answerable. Somebody who
    // writes "can you do it for $2,000" must be able to be told no, and a
    // guard that stopped that would make the shop look deaf.
    check('a figure the customer named can be answered',
      turn("I can't do $2,000 on that one, sorry.", 'can you do it for $2,000?')
        === "I can't do $2,000 on that one, sorry.",
      turn("I can't do $2,000 on that one, sorry.", 'can you do it for $2,000?'));

    check('but the same figure out of nowhere is stopped',
      turn("I can't do $2,000 on that one, sorry.", 'how much to Diamond?') === '',
      turn("I can't do $2,000 on that one, sorry.", 'how much to Diamond?'));

    // What a tool answered, and what the base queued for sending, are both
    // the base's own arithmetic.
    check('a figure a tool worked out is the base\'s own',
      turn('That comes to $4,500 altogether.', 'ready to order',
        [], ['{"total":"$4,500"}']) === 'That comes to $4,500 altogether.');

    check('and so is one in a message the base already queued',
      turn('The fare is $1,800.', 'book it', ['Diamond to Georgetown — $1,800'])
        === 'The fare is $1,800.');

    // A FIGURE THE BASE ALREADY SHOWED THEM, which was left out at first and
    // cost a fare the first time a real conversation was run through this.
    // The passenger asked what the trip would cost, the agent answered
    // correctly with the figure the tariff had worked out two turns earlier,
    // and the sentence was deleted - so what reached them was "Want me to put
    // the booking in?", a shop refusing to say a price until they commit.
    //
    // Safe because everything the base has sent passed this guard on the way
    // out: a figure in that log is one the base stood behind, and an invented
    // one never got into it.
    const toldThem = '592test0003';
    repo.logMessage(toldThem, 'out', 'whatsapp', 'Meadow Bank to Belfield — $1,800. Tap Book it.');
    check('a figure the base already showed them can be said again',
      standBehind('Still $1,800, like I said.', toldThem, 'is it the same price?',
        { phone: toldThem, outbound: [] }, []) === 'Still $1,800, like I said.',
      standBehind('Still $1,800, like I said.', toldThem, 'is it the same price?',
        { phone: toldThem, outbound: [] }, []));

    // AND A FIGURE ITS OWN TOOLS WORKED OUT, printed or not. A parcel price
    // the base had in hand - Campbellville to Diamond, $1,700, a small parcel
    // adding nothing - was deleted twice from the agent's answer because the
    // rail could only see the turn it was in. The customer asked what it cost
    // twice and was told about sizes and addresses both times.
    const inHand = '592test0004';
    repo.logBaseFigures(inHand, [1700]);
    check('a figure the base worked out can be said in a later turn',
      standBehind("It's $1,700 all in.", inHand, 'so what is the cost?',
        { phone: inHand, outbound: [] }, []) === "It's $1,700 all in.",
      standBehind("It's $1,700 all in.", inHand, 'so what is the cost?',
        { phone: inHand, outbound: [] }, []));

    check('and a figure no tool of the base ever produced is not',
      standBehind('That one is $4,100.', inHand, 'and to Mocha?',
        { phone: inHand, outbound: [] }, []) === '',
      standBehind('That one is $4,100.', inHand, 'and to Mocha?',
        { phone: inHand, outbound: [] }, []));

    check('but one it never showed them is still stopped',
      standBehind('That one is $9,900.', toldThem, 'and the other trip?',
        { phone: toldThem, outbound: [] }, []) === '',
      standBehind('That one is $9,900.', toldThem, 'and the other trip?',
        { phone: toldThem, outbound: [] }, []));

    check('and foul language is stopped on the same path',
      turn('Your order is on the way. Stop being an idiot about it.', 'where is my order')
        === 'Your order is on the way.',
      turn('Your order is on the way. Stop being an idiot about it.', 'where is my order'));

    const before = repo.stoppedFigureCount();
    repo.logStoppedFigure('592test0001', 2200, invented);
    check('a stopped figure is written down so the rule can be seen working',
      repo.stoppedFigureCount() === before + 1);
    const last = repo.stoppedFigures(1)[0];
    check('and the whole sentence is kept, because the wording shows how it arose',
      last?.said === invented && last?.figure === 2200, JSON.stringify(last));
  }

  section('A delivery time the customer did not ask for');
  {
    const { unaskedTime, timeAsked, localHour } = await import('../delivery-time.ts');

    /** A timestamp for a given hour where the shop is, today or tomorrow. */
    const at = (hour: number): string => {
      const d = new Date();
      d.setUTCHours(hour + 4, 0, 0, 0); // the base keeps UTC-4
      if (d.getTime() < Date.now()) d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString();
    };
    check('an hour reads back as the hour where the shop is',
      localHour(at(17)) === 17 && localHour(at(5)) === 5,
      `${localHour(at(17))} / ${localHour(at(5))}`);

    const filed = (hour: number, words: string): boolean => unaskedTime(at(hour), words) === '';

    /* --- the fault this exists for ------------------------------------ */

    // "Five in the evening" is five in the evening. Filing five in the
    // MORNING against it passed every check the base had: a readable time,
    // not in the past, not a fortnight out.
    check('five in the evening does not file as five in the morning',
      !filed(5, '5 in the evening') && filed(17, '5 in the evening'));

    check('nor does this evening file as nine in the morning',
      !filed(9, 'any time this evening') && filed(19, 'any time this evening'));

    check('nor tomorrow morning as eight at night',
      !filed(20, 'tomorrow morning please') && filed(8, 'tomorrow morning please'));

    // NOBODY MENTIONED A TIME, so the field should have been left empty.
    check('a time against a customer who never mentioned one is refused',
      !filed(17, 'two tins of beans and a roti'));
    check('and so is one against somebody who asked for it as soon as possible',
      !filed(17, 'send it as soon as it is packed'));

    /* --- A NUMBER IS A QUANTITY FAR MORE OFTEN THAN AN HOUR ----------- */

    // This file's version of the carrot. "Two tins of beans" names no time,
    // and reading the two as two o'clock would quietly permit an hour nobody
    // asked for - which is the guard weakening itself.
    check('"two tins of beans" is not two o\'clock',
      !filed(14, 'two tins of beans and a roti') && timeAsked('two tins of beans').silent);
    check('"three pieces of bara" is not three o\'clock',
      !filed(15, 'three pieces of bara please'));
    check('but "by 5" is, in either reading, because they named it',
      filed(17, 'can you bring it by 5') && filed(5, 'can you bring it by 5'));

    /* --- a vague answer is still an answer ---------------------------- */

    // The instructions tell the agent to work a clock time out of "after
    // work" and keep their words beside it, which is the right design. So
    // this permits a working day and refuses the small hours.
    check('"after work" permits an evening',
      filed(18, 'after work') && filed(17, 'after work'));
    check('and refuses three in the morning',
      !filed(3, 'after work'));

    /* --- and one this base will not guess at -------------------------- */

    check('"half five" is asked about rather than guessed',
      !filed(17, 'half five') &&
      /half past the hour before/.test(unaskedTime(at(17), 'half five')),
      unaskedTime(at(17), 'half five'));
    check('while "half past five" is a time they named',
      filed(17, 'half past five'));

    /* --- generous wherever it is unsure ------------------------------- */

    // Every refusal costs a real order, so an hour either side is allowed:
    // "before six" and half past five are the same arrangement.
    check('an hour either side of what they said is allowed',
      filed(17, 'before six') && filed(18, 'before six') && filed(19, 'before six'));
    check('and nothing is refused when no time was filed at all',
      unaskedTime('', 'two tins of beans') === '');

    /* --- all four languages ------------------------------------------- */

    check('the afternoon is read in Spanish',
      filed(15, 'por la tarde por favor') && !filed(9, 'por la tarde por favor'));
    check('and the evening in Portuguese',
      filed(19, 'hoje a noite') && !filed(9, 'hoje a noite'));
    // The lesson this file had to learn twice: a word boundary cannot hold
    // Chinese, so the Chinese terms sit in a list of their own.
    check('and in Chinese, which a word boundary cannot hold',
      filed(19, '晚上送过来') && !filed(9, '晚上送过来'),
      unaskedTime(at(19), '晚上送过来'));

    /* --- the refusal is an instruction, not a complaint ---------------- */

    // These sentences are read by the model mid-order, so each one has to say
    // what to DO. "Ask them" is the only useful thing any of them can say.
    for (const [label, words, hour] of [
      ['a contradicted hour', '5 in the evening', 5],
      ['a time nobody mentioned', 'two tins of beans', 17],
      ['as soon as possible', 'as soon as possible', 17],
      ['a half hour', 'half five', 17],
    ] as [string, string, number][]) {
      const note = unaskedTime(at(hour), words);
      check(`the refusal for ${label} tells the agent to ask`,
        note !== '' && /\bask\b/i.test(note), note);
    }
  }

  section('The eight that are the standard of service');
  {
    const { SYSTEM_PROMPT } = await import('../agent/system-prompt.ts');

    // THE TEST READS THE FILE, as the suite does for every rule that lives in
    // words rather than in code. Patrice approved these eight; an edit that
    // drops one is an edit that quietly lowers the standard, and nothing else
    // in the build would notice.
    const eight: [string, RegExp][] = [
      ['a reply always leaves them something to do next',
        /Never leave a customer with nothing to do next/],
      ['nothing extra is suggested to somebody complaining or waiting',
        /Do not suggest anything extra to a customer who is complaining/],
      ['bad news goes first and whole, never in instalments',
        /Bad news goes first and whole/],
      ['nobody is blamed — not the customer, the kitchen or the associate',
        /Never blame the customer, the kitchen or the delivery associate/],
      ['one apology, then the fix', /One apology, then the fix/],
      ['their words go to the person who picks it up',
        /Their words, not yours, when you hand it to a person/],
      ['no time is quoted that was not given', /Never quote a time you were not given/],
      ['a regular is treated as one', /Say what a regular would be told/],
    ];
    for (const [label, pattern] of eight) {
      check(label, pattern.test(SYSTEM_PROMPT), pattern.source);
    }
    check('and all eight are under one heading, so none is read as advice',
      /# The standard of service/.test(SYSTEM_PROMPT));

    // The register line was narrowed when the swearing rule went in, and the
    // narrowing is the part that matters: a shop told to match a customer's
    // register could read that as licence to match their cursing.
    check('matching their register means their language, not their temper',
      /their LANGUAGE, never their temper and never their swearing/.test(SYSTEM_PROMPT));
    check('and the agent is told plainly that it never swears',
      /You never swear and you never insult anybody/.test(SYSTEM_PROMPT));
  }

  section('The shop does not swear at anybody');
  {
    const { carriesFoulLanguage, withoutFoulLanguage } = await import('../agent/clean-words.ts');
    const { tariff } = await import('../zones.ts');
    const book = await import('../landmark-memory.ts');

    /* --- NO REAL NAME MAY TRIP IT ------------------------------------- */

    // The same sweep the service words get, and for the same reason: a guard
    // that fires on a village or a dish is worse than no guard, because it
    // eats a good answer and nobody can see why.
    const villages = tariff().map((z: { place: string }) => z.place);
    const badVillages = villages.filter(carriesFoulLanguage);
    check(`not one of the ${villages.length} tariff villages trips it`,
      badVillages.length === 0, badVillages.slice(0, 4).join(' | '));

    const names = book.landmarkNames();
    const badNames = names.filter(carriesFoulLanguage);
    check(`nor any of the ${names.length} landmark names`,
      badNames.length === 0, badNames.slice(0, 4).join(' | '));

    const products: string[] = [];
    for (const o of repo.listOutlets()) {
      for (const { category } of repo.listCategories(o.id)) {
        for (const p of repo.productsInCategory(o.id, category)) products.push(p.name);
      }
    }
    const badProducts = products.filter(carriesFoulLanguage);
    check(`nor any of the ${products.length} products and dishes`,
      badProducts.length === 0, badProducts.slice(0, 4).join(' | '));

    /* --- AN APOLOGY MUST SURVIVE -------------------------------------- */

    // Mild words are deliberately absent from the list. A customer associate
    // saying "that was a damn shame" is apologising, and a guard that eats an
    // apology costs more than it saves.
    for (const words of ['Sorry about that — the delay is on us.',
      'That was a damn shame, let me fix it.',
      'The roti shop is closed right now.',
      'I will pass it to my manager straight away.',
      'Lo siento mucho, ya lo arreglo.']) {
      check(`"${words.slice(0, 32)}..." still goes out`,
        !carriesFoulLanguage(words) && withoutFoulLanguage(words).text === words,
        withoutFoulLanguage(words).text);
    }

    /* --- and what does not go out ------------------------------------- */

    const rude = 'Your order is on the way. Stop being an idiot about it.';
    check('an insult is taken out and the answer survives',
      withoutFoulLanguage(rude).text === 'Your order is on the way.',
      withoutFoulLanguage(rude).text);

    check('a reply that is nothing but abuse leaves nothing',
      withoutFoulLanguage('What the hell do you want, you bastard?').text === '');

    check('and it is caught in Spanish and Portuguese too',
      withoutFoulLanguage('Claro, puedo ayudarle. No sea pendejo.').text === 'Claro, puedo ayudarle.' &&
      carriesFoulLanguage('que merda é essa'),
      withoutFoulLanguage('Claro, puedo ayudarle. No sea pendejo.').text);

    // The lesson from the service words, which cost a working feature once:
    // a word boundary is defined against the English alphabet, so a Chinese
    // term written inside the bounded group would match nothing, for ever,
    // and never complain about it.
    check('and in Chinese, which a word boundary cannot hold',
      carriesFoulLanguage('你这个白痴') && carriesFoulLanguage('混蛋'));

    const beforeWords = repo.stoppedWordCount();
    repo.logStoppedWords('592test0001', 'Stop being an idiot about it.');
    check('a stopped sentence is written down as well',
      repo.stoppedWordCount() === beforeWords + 1);
  }
}
