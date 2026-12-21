/**
 * The checks for a parcel priced by how big it is.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED. Until this existed the journey was priced and the load
 * was not, so an envelope and a stove cost the same:
 *
 *     to Diamond          ours $1,700    theirs $1,790 small, $4,790 extra
 *     to Beterverwagting  ours $2,700    theirs $2,840 small, $5,840 extra
 *     to Linden          ours $15,500    theirs $16,310 small, $19,310 extra
 *
 * Every oversized parcel in the country was carried at an envelope's price.
 * The tariff was built from their SMALL-parcel ladder, so the journey figure
 * stays exactly as it was and the load is a step on top, at the same 95% of
 * their own published size bases: nothing, $500, $1,400, $2,900.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function parcelBySizeChecks(section: Section, check: Check): Promise<void> {
  section('A parcel priced by how big it is');
  {
    const { upliftFor, sizeOf, SIZES, sizeList, sizeId, readSizeId, isSizeId, isParcelSize } =
      await import('../parcel-size.ts');
    const { quoteDeliveryPlace } = await import('../delivery-place.ts');
    const { fareBetween, tariff } = await import('../zones.ts');
    const book = await import('../landmark-memory.ts');
    const { keysFor } = await import('../language.ts');

    /* --- the step, which is 95% of theirs ----------------------------- */

    // Their published bases cover the same first two kilometres, so the step
    // between them is the whole of what size costs. 95%, rounded to the
    // hundred, like every other figure in the tariff.
    const theirs: Record<string, number> = { small: 500, medium: 1000, large: 2000, extra: 3500 };
    for (const size of SIZES) {
      const step = theirs[size]! - theirs.small!;
      const want = Math.round((step * 0.95) / 100) * 100;
      check(`a ${size} parcel adds ${upliftFor(size)}, which is 95% of their step`,
        upliftFor(size) === want, `${upliftFor(size)} vs ${want}`);
    }
    check('and an envelope adds nothing, because the tariff IS the envelope price',
      upliftFor('small') === 0, String(upliftFor('small')));

    /* --- reading what people actually say ----------------------------- */

    // Nobody says "medium". They say a shoe box.
    const said: [string, string][] = [
      ['just papers', 'small'],
      ['a envelope', 'small'],
      ['an envelope of documents', 'small'],
      ['my passport', 'small'],
      ['a shoe box', 'medium'],
      ['shoebox', 'medium'],
      ['a handbag', 'medium'],
      ['laptop', 'medium'],
      ['a suitcase', 'large'],
      ['big suitcase', 'large'],
      ['a carton', 'large'],
      ['a cooler', 'large'],
      ['a barrel', 'extra'],
      ['two barrels', 'extra'],
      ['a fridge', 'extra'],
      ['extra large', 'extra'],
      ['a mattress', 'extra'],
      ['several boxes', 'extra'],
    ];
    let read = 0;
    const misread: string[] = [];
    for (const [words, want] of said) {
      if (sizeOf(words) === want) read += 1;
      else misread.push(`${words} -> ${sizeOf(words)} (wanted ${want})`);
    }
    check(`all ${said.length} ways somebody says how big it is are read`,
      read === said.length, misread.slice(0, 3).join(' | '));

    // BIGGEST FIRST, because the words nest. "extra large" holds "large", and
    // reading small-to-large would answer `large` to somebody who said extra
    // large - a difference of $1,500.
    check('"extra large" is extra large and not large',
      sizeOf('extra large') === 'extra', String(sizeOf('extra large')));
    check('and a barrel is not a box',
      sizeOf('a barrel') === 'extra' && sizeOf('a carton') === 'large',
      `${sizeOf('a barrel')} / ${sizeOf('a carton')}`);

    /* --- and NOT reading a size out of an address --------------------- */

    // THE WHOLE CLASS, not one example. The size reader is handed whatever
    // the model passes, and an address or a village name arriving in that
    // field must come back as "not a size" rather than as a figure. A village
    // read as `large` is $1,400 on somebody's parcel for a word in their
    // address.
    let fromPlaces = 0;
    const wrongly: string[] = [];
    for (const z of tariff()) {
      if (sizeOf(z.place) !== null) { fromPlaces += 1; wrongly.push(`${z.place} -> ${sizeOf(z.place)}`); }
    }
    check(`none of the ${tariff().length} tariff villages reads as a size`,
      fromPlaces === 0, wrongly.slice(0, 4).join(' | '));

    let fromBook = 0;
    const names = book.landmarkNames();
    const alsoWrongly: string[] = [];
    for (const n of names) {
      if (sizeOf(n) !== null) { fromBook += 1; alsoWrongly.push(`${n} -> ${sizeOf(n)}`); }
    }
    // A landmark MAY name a thing that is also a size word - there are
    // buildings with "Table" and "Fan" in their names - so this is reported
    // rather than demanded at zero, and the figure is held so a widening of
    // the reader cannot pass unnoticed.
    check(`and of ${names.length} landmark names, only ${fromBook} do`,
      fromBook <= 10, alsoWrongly.slice(0, 6).join(' | '));

    check('an empty answer is not a size',
      sizeOf('') === null && sizeOf('   ') === null && !isParcelSize(''));
    check('and neither is a sentence about something else',
      sizeOf('ring the bell twice') === null && sizeOf('lot 12 kitty') === null,
      `${sizeOf('ring the bell twice')} / ${sizeOf('lot 12 kitty')}`);

    /* --- the money on a real parcel ----------------------------------- */

    const phone = '5926120079';
    repo.setService(phone, 'parcel');
    repo.clearParcelDraft(phone);
    repo.saveParcelParty(phone, 'sender', { name: 'Ravi', address: 'Parika', phone: '5926100088' });

    const journey = fareBetween('Parika', 'Diamond');
    const unsized = quoteDeliveryPlace(phone, 'Diamond');
    check('a parcel nobody has sized is quoted the journey alone',
      unsized?.fee === journey?.fee && unsized?.sizeUplift === 0,
      `${unsized?.fee} vs journey ${journey?.fee}`);
    check('which can never overcharge, only ask',
      (unsized?.fee ?? 0) <= (journey?.fee ?? 0));

    for (const size of SIZES) {
      repo.saveParcelSize(phone, size);
      const quoted = quoteDeliveryPlace(phone, 'Diamond');
      check(`a ${size} one from Parika to Diamond is the journey plus ${upliftFor(size)}`,
        quoted?.fee === (journey?.fee ?? 0) + upliftFor(size) &&
          quoted?.sizeUplift === upliftFor(size),
        `${quoted?.fee} (journey ${journey?.fee} + ${quoted?.sizeUplift})`);
      check(`and it still says it was priced Parika to Diamond`,
        (quoted?.pricedBy ?? '').includes('Parika') && (quoted?.pricedBy ?? '').includes('Diamond'),
        String(quoted?.pricedBy));
    }

    repo.saveParcelSize(phone, 'extra');
    const extra = quoteDeliveryPlace(phone, 'Diamond');
    check('a barrel from Parika to Diamond costs $2,900 more than an envelope',
      (extra?.fee ?? 0) - (journey?.fee ?? 0) === 2900,
      `${extra?.fee} against ${journey?.fee}`);

    /* --- and a basket is left alone ----------------------------------- */

    const shopper = '5926120081';
    repo.setService(shopper, 'grocery');
    repo.clearParcelDraft(shopper);
    repo.saveParcelSize(shopper, 'extra');
    const bag = quoteDeliveryPlace(shopper, 'Diamond');
    check('a grocery delivery is not priced by size, whatever is on the draft',
      bag?.sizeUplift === 0 && bag?.fee === 1700, `${bag?.fee} with ${bag?.sizeUplift} added`);

    /* --- the list the customer taps ----------------------------------- */

    const list = sizeList('en') as {
      kind: string;
      rows: { id: string; title: string; description?: string }[];
    };
    check('the question comes as a list, because four sizes will not fit on three buttons',
      list.kind === 'list' && list.rows.length === 4, `${list.kind} with ${list.rows.length}`);
    check('every row survives the width WhatsApp gives it',
      list.rows.every((r) => r.title.length <= 24),
      JSON.stringify(list.rows.map((r) => r.title)));
    check('and each row says what it ADDS, not what the whole thing costs',
      list.rows.every((r) => /nothing added|\+\$/.test(r.description ?? '')),
      JSON.stringify(list.rows.map((r) => r.description)));
    check('the ids read back to the size they stand for',
      SIZES.every((sz) => isSizeId(sizeId(sz)) && readSizeId(sizeId(sz)) === sz),
      JSON.stringify(SIZES.map((sz) => sizeId(sz))));
    check('and a row id is not mistaken for anything else',
      !isSizeId('pick:drop:place:Kitty') && readSizeId('pick:drop:place:Kitty') === null);

    /* --- and never called the delivery before it is one --------------- */

    // A figure named as the whole charge, a moment before the load adds to
    // it, is the quoted-one-charged-another fault told in a single word.
    const { spotAsk } = await import('../place-picker.ts');
    const flat = spotAsk('drop', 'Diamond', 'en', '$7,900');
    const part = spotAsk('drop', 'Diamond', 'en', '$7,900', true);
    check('an unsized parcel is told the JOURNEY is $7,900',
      /the journey is \$7,900/.test((part as { text: string }).text) &&
        !/delivery is/.test((part as { text: string }).text),
      (part as { text: string }).text.slice(0, 70));
    check('while a grocery delivery is still told the delivery is $7,900',
      /delivery is \$7,900/.test((flat as { text: string }).text),
      (flat as { text: string }).text.slice(0, 70));

    /* --- said in four languages --------------------------------------- */

    const keys = [
      'parcel_size_ask', 'parcel_size_button', 'parcel_size_adds_nothing', 'parcel_size_got',
      'spot_ask_drop_journey',
      ...SIZES.flatMap((sz) => [`parcel_size_${sz}`, `parcel_size_${sz}_eg`]),
    ];
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const have = new Set(keysFor(lang));
      const gone = keys.filter((k) => !have.has(k));
      check(`the size question is written in ${lang}`, gone.length === 0, gone.join(', '));
    }
  }
}
