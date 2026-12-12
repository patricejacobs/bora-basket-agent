/**
 * The checks for a patron's taxi code, in their own file.
 *
 * WHY THIS IS NOT IN `src/smoke.ts` LIKE EVERY OTHER SECTION. It was, and
 * adding it put that file over a limit of the type checker's: "the containing
 * function or module body is too large for control flow analysis". Past that
 * point TypeScript stops inferring inside the module and every unannotated
 * parameter in 27,000 lines becomes an implicit `any` - 60-odd errors, none
 * of them about anything that had changed. `tsc` was clean on the commit
 * before.
 *
 * So the suite grows sideways from here. `section` and `check` are passed in
 * rather than imported, because `check` counts passes and collects failures
 * into the one tally the runner prints - two copies of that would be two
 * tallies, and the suite would report a number that was not the number.
 */

import fs from 'node:fs';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function patronTaxiChecks(section: Section, check: Check): Promise<void> {
  section('The code on a restaurant table, which gets a patron a car and nothing else');
  {
    const {
      patronTaxiMessage, patronTaxiScan, pickupFor, pinFromText, pinSegment,
      pinIsInGuyana, nameFromSlug, GUYANA_BOX,
    } = await import('../patron-taxi.ts');
    const { serviceLinkFor, scanMessage, serviceMessageFor, placeSlug } =
      await import('../outlet-qr.ts');
    const { encodeQr, decodeQr } = await import('../qr.ts');
    const { handleIncoming: asPatron } = await import('../conversation.ts');
    const { quoteTrip: priceTrip } = await import('../taxi-quote.ts');
    const { resolveEnd: endOf } = await import('../taxi-ends.ts');
    const { collectMessageFor: kitchenSays } = await import('../outlet-uplift.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    // THE RESTAURANT THIS WAS MEASURED ON, written in with the pin the live
    // book holds. Its NAME is the whole fault: it prices nowhere, in any book.
    const TOG = 'A Taste of Guyana Roti Shop & Bakery';
    const AT = { latitude: 6.8124, longitude: -58.1591 };
    repo.upsertOutlet({
      code: 'PTX', name: TOG, kind: 'restaurant', whatsapp: '5926767471',
      pickupAddress: 'Lot 14 Lamaha Street, Queenstown, Georgetown',
      pickupLat: AT.latitude, pickupLng: AT.longitude, accepting: 1, active: 1,
    } as never);

    /* --- the fault this was built for, still true ------------------------ */

    // A TAXI STICKER NAMING THE RESTAURANT PRICES NOWHERE. This is the
    // measurement the whole module rests on, and it is checked rather than
    // recorded in a comment: if a book ever learns this name the module can be
    // simplified, and this check is how anybody would find out.
    check('the restaurant\'s own name places nothing in any book',
      endOf(TOG)?.kind === 'unknown', JSON.stringify(endOf(TOG)));
    check('and its coordinates place it, which is why they are in the square',
      (() => {
        const got = pickupFor(TOG, AT);
        return got !== null && got.place === 'Alberttown';
      })(), JSON.stringify(pickupFor(TOG, AT)));

    /* --- what is in the printed square ----------------------------------- */

    {
      const link = serviceLinkFor('TAXI', TOG, 'https://example.com', AT);
      check('the printed address carries the name and the coordinates',
        link === `https://example.com/r/TAXI/${placeSlug(TOG)}/6.8124,-58.1591`, link);
      const square = encodeQr(link);
      check('and the square reads back as itself',
        decodeQr(square.modules).text === link);
      // PRINTED SIZE IS NOT A DETAIL, and it is measured on the address the
      // shop actually serves on rather than this suite's short example host.
      // Each extra version is four more modules across in the same square of
      // paper, and a code that has to be held closer is a code nobody scans.
      // Pinned so a longer printed form cannot creep in unnoticed.
      const real = encodeQr(
        serviceLinkFor('TAXI', TOG, 'https://bora-basket-agent.onrender.com', AT),
      );
      check('and on the shop\'s own address fits 41 modules across',
        real.version === 6 && real.size === 41, `v${real.version}, ${real.size}`);

      // A PIN WITH NO PLACE WOULD SLIDE INTO THE PLACE'S OWN SLOT and be read
      // back as a place nobody knows. The route reads by position.
      check('a coordinate with no place to sit after is not printed',
        serviceLinkFor('TAXI', '', 'https://example.com', AT) === 'https://example.com/r/TAXI',
        serviceLinkFor('TAXI', '', 'https://example.com', AT));
      check('and nothing about the other printed forms moved',
        serviceLinkFor('TAXI', 'Stabroek Market', 'https://example.com') ===
          'https://example.com/r/TAXI/stabroek-market');
    }

    /* --- the words it writes, which are the words that were asked for ---- */

    {
      const words = patronTaxiMessage(TOG, AT);
      check('the message is the sentence asked for, to the word',
        words === `I am at ${TOG} (6.8124, -58.1591), I require a taxi please.`, words);
      // UNDER 140, which is the cap Meta's own generated codes put on a
      // prefilled message. Every printed form in this shop stays inside it so
      // the wording never has to change to move off paper.
      check('and stays inside the 140 characters a generated code allows',
        words.length <= 140, String(words.length));
      check('it is read back as a printed code\'s own words',
        scanMessage(words) && patronTaxiScan(words) !== null);
      const read = patronTaxiScan(words);
      check('carrying the place and the pin it was printed with',
        read?.place === TOG && read?.pin.latitude === AT.latitude &&
          read?.pin.longitude === AT.longitude,
        JSON.stringify(read));
    }

    /* --- the two ways a coordinate goes wrong ---------------------------- */

    // A SWAPPED PAIR AND A DROPPED MINUS. These are not hypothetical: the
    // shop's own pickup parser drops the minus sign off this very sentence -
    // measured - so a reader that merely found two numbers would have sent a
    // car to the Java Sea. The box is the whole of the defence.
    {
      const hazards: [string, string][] = [
        ['a swapped pair', `I am at ${TOG} (-58.1591, 6.8124), I require a taxi please.`],
        ['a dropped minus', `I am at ${TOG} (6.8124, 58.1591), I require a taxi please.`],
        ['no coordinate at all', `I am at ${TOG}, I require a taxi please.`],
        ['a customer talking', 'I am at my cousin house, I require a taxi please.'],
        ['one number only', `I am at ${TOG} (6.8124), I require a taxi please.`],
      ];
      for (const [label, text] of hazards) {
        check(`${label} is not a patron's scan`,
          patronTaxiScan(text) === null && !scanMessage(text),
          JSON.stringify(patronTaxiScan(text)));
      }
      check('the box is Guyana and not the world',
        pinIsInGuyana(AT) && !pinIsInGuyana({ latitude: -58.1591, longitude: 6.8124 }) &&
          !pinIsInGuyana({ latitude: 6.8124, longitude: 58.1591 }) &&
          GUYANA_BOX.west < 0 && GUYANA_BOX.east < 0);
      check('and a coordinate that is not two numbers and a comma is nothing',
        pinFromText('6.8124 -58.1591') === null && pinFromText('') === null &&
          pinFromText('6.8124,-58.1591,0') === null);
      check('a coordinate travels in the address without a space in it',
        pinSegment(AT) === '6.8124,-58.1591' && !pinSegment(AT).includes(' '),
        pinSegment(AT));
    }

    /* --- a name whose own brackets must not be mistaken for the pin's ---- */

    // LAST BRACKET, NOT FIRST. A restaurant may perfectly well be called
    // "Bakery (The Old Mill)", and reading the sentence from the first bracket
    // would take the pin out of the middle of its name.
    {
      const tricky = 'Bakery (The Old Mill)';
      const read = patronTaxiScan(patronTaxiMessage(tricky, AT));
      check('a place with brackets in its own name still reads back whole',
        read?.place === tricky && read?.pin.latitude === AT.latitude,
        JSON.stringify(read));
    }

    /* --- a place no book holds, which is what the pin buys --------------- */

    {
      const kiosk = 'Mikes Corner Kiosk';
      check('a printed slug comes back readable for a place no book holds',
        nameFromSlug('mikes-corner-kiosk') === kiosk &&
          nameFromSlug('a-taste-of-guyana-roti-shop-and-bakery') ===
            'A Taste of Guyana Roti Shop and Bakery',
        nameFromSlug('a-taste-of-guyana-roti-shop-and-bakery'));
      check('and nothing comes back from nothing',
        nameFromSlug('') === '' && nameFromSlug('---') === '');
      const got = pickupFor(kiosk, { latitude: 6.8155, longitude: -58.1399 });
      check('a location in no book is still placed, by its pin',
        got !== null && got.place !== '' && got.words.startsWith(kiosk),
        JSON.stringify(got));
    }

    /* --- the pin is never allowed to invent a place ---------------------- */

    // BEYOND THE SHOP'S OWN TOLERANCE the nearest village is not where somebody
    // is, it is merely the closest the tariff comes - and a fare built on that
    // would be invented. `priceableEnd` holds that rule for every end in the
    // shop and this is the patron code obeying it rather than keeping its own.
    {
      const far = pickupFor('Somebody’s Camp', { latitude: 4.5, longitude: -59.5 });
      check('a pin in the deep interior places nobody',
        far === null, JSON.stringify(far));
    }

    /* --- the slate, which is what the chauffeur is told to look for ------ */

    {
      const got = pickupFor(TOG, AT);
      check('the slate names the building and the ward together',
        got?.words === `${TOG}, Alberttown`, String(got?.words));
      // AND THE JOIN PRICES AS THE WARD. The tariff matches on whole words and
      // the longest match wins, so appending the ward must not read as some
      // third place. Checked rather than assumed.
      const priced = priceTrip(got?.words ?? '', 'Diamond') as { kind: string; fee?: number };
      check('and prices exactly as the bare ward does',
        priced.kind === 'priced' &&
          priced.fee === (priceTrip('Alberttown', 'Diamond') as { fee?: number }).fee,
        JSON.stringify(priced));
    }

    /* --- a patron, the whole way through -------------------------------- */

    {
      const patron = '5926009401';
      const out = await asPatron(
        { phone: patron, text: patronTaxiMessage(TOG, AT), channel: 'whatsapp' } as never,
      );
      const reply = said(out);
      check('a patron who scans is told where they are, in the words on the sign',
        reply.includes(TOG), reply.slice(0, 160));
      check('and never meets the language screen',
        !/select your language|elija su idioma/i.test(reply), reply.slice(0, 160));
      check('and is asked one thing only: where they are going',
        /where are you going/i.test(reply), reply.slice(0, 200));
      // THE ONE QUESTION THEY MUST NOT BE ASKED. They scanned the table they
      // are sitting at; asking where they are is the shop not listening.
      check('never where they are being collected from',
        !/collecting you from|where are you now/i.test(reply), reply.slice(0, 200));
      // AND ONE SERVICE. The Delivery tap beside this was a door into the
      // kitchen's own booking form, where whoever types the line sets the MEAL
      // price. A patron code that offers one service offers no way in.
      check('and is offered no second service to tap',
        !out.some((o) => (o as { kind?: string }).kind === 'buttons'),
        JSON.stringify(out.map((o) => (o as { kind?: string }).kind)));

      check('the booking is a taxi from that moment',
        repo.getService(patron) === 'taxi', String(repo.getService(patron)));
      check('the pickup is on the slate, so the next thing they say is the destination',
        repo.taxiPicks(patron).from === `${TOG}, Alberttown`,
        JSON.stringify(repo.taxiPicks(patron)));
      // THE PIN SURVIVES THE SERVICE CHANGE, and the order is why. `setService`
      // clears the pin draft on a real change, deliberately - so pinning before
      // it wipes the pin. Measured in this exact branch: the pickup read back
      // `null` and the patron would have been asked for a location the shop was
      // already holding.
      const pinned = repo.getParcelDraft(patron).pickup;
      check('and the door is pinned, which answers the spot question unasked',
        pinned !== null && pinned.latitude === AT.latitude &&
          pinned.longitude === AT.longitude,
        JSON.stringify(pinned));

      const next = await asPatron({ phone: patron, text: 'Diamond', channel: 'whatsapp' } as never);
      check('and the destination lands in the destination\'s slot',
        repo.taxiPicks(patron).to === 'Diamond' &&
          repo.taxiPicks(patron).from === `${TOG}, Alberttown`,
        JSON.stringify(repo.taxiPicks(patron)));
      check('with the pickup never asked about a second time',
        !/collecting you from/i.test(said(next)), said(next).slice(0, 200));
    }

    /* --- and it is not any of the other printed forms -------------------- */

    // NO CROSSOVER. Four printed sentences now, and each has to be itself: a
    // patron's is not a kitchen's collection, and a kitchen's is not a
    // patron's. They arrive from phones with no history behind them and are
    // told apart by nothing but their words.
    {
      check('a patron\'s sentence is not the kitchen\'s collection',
        patronTaxiScan(kitchenSays(TOG)) === null &&
          patronTaxiMessage(TOG, AT) !== kitchenSays(TOG));
      check('nor the taxi sticker\'s own sentence',
        patronTaxiScan(serviceMessageFor('TAXI', 'Stabroek Market')) === null);
      check('nor a parcel\'s',
        patronTaxiScan(serviceMessageFor('PARCEL', 'Stabroek Market')) === null);
    }

    /* --- the route, and the print script's one refusal ------------------- */

    {
      const server = fs.readFileSync('./src/server.ts', 'utf8');
      check('the redirect carries a third segment for the coordinate',
        /\$\{QR_PATH\}\/:code\/:place\/:spot`/.test(server), 'no coordinate segment');
      // THE ASSIGNMENT ITSELF, not the words anywhere in the file. This read
      // `/service === 'TAXI' && spot/`, and the warning line two lines below
      // the fix says the same thing - so removing the guard from the
      // assignment left the check passing on its own neighbour. A sabotage
      // that made the redirect read a pin for a PARCEL code failed nothing.
      check('and reads it only for a taxi',
        /const pin = service === 'TAXI' && spot \? pinFromText/.test(server),
        'the pin is read without checking the service');
      // ONLY A TAXI CODE CARRIES ONE, and the print script is where that is
      // caught. It read `!isServiceCode(code)` and PARCEL is a service code, so
      // `PARCEL <place> --at <pin>` printed a square holding a parcel path
      // under the words "I require a taxi please." The redirect reads the pin
      // only for TAXI, so that sticker would have written the parcel sentence -
      // a printed code saying one thing and doing another.
      const printer = fs.readFileSync('./src/qr-print.ts', 'utf8');
      check('the print script refuses a coordinate on anything but a taxi code',
        /pin && code !== 'TAXI'/.test(printer), 'the guard is not on the code itself');
      // AND THE FLAGS ARE TAKEN BY POSITION. `indexOf` returns -1 when a flag
      // is absent, so `args[baseAt + 1]` was `args[0]` - the first positional
      // argument - and `npm run qr -- TOG` printed every restaurant instead of
      // the one asked for.
      // READ OFF THE FILTER ITSELF, not off the absence of the old line. The
      // first draft of this check looked for the broken comparison being gone
      // - and the paragraph above the fix QUOTES it, so the check failed on
      // its own explanation.
      check('and reads its flags by position, not by value',
        /args\.filter\(\(a, i\) =>/.test(printer) && /!taken\.has\(i\)/.test(printer),
        'the positional filter is gone from the print script');
    }

    repo.upsertOutlet({ code: 'PTX', name: TOG, active: 0 } as never);
  }
}
