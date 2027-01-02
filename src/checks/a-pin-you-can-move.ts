/**
 * The map a customer moves under a pin, and the pin that comes back as words.
 *
 * Patrice asked for this first of the taxi pages, and it is the one that
 * fixes a fault we already hit: WhatsApp can SEND a location but not
 * correct one, so a pin that lands the wrong side of a canal cannot be
 * nudged.
 */
import fs from 'node:fs';
import { coordinatesSaid, formatCoordinates, tripPinsSaid } from '../location.ts';
import { pinPageHtml, pinPageLink, PIN_PATH } from '../pin-page.ts';
import { LANGUAGES, t, type Language } from '../language.ts';
import { withTheMapBeside, mapPinOffer, deliveryPinOffer } from '../conversation.ts';
import { spotAsk, endPicker, taxiMapAsk } from '../place-picker.ts';
import { priceableEnd } from '../taxi.ts';
import { settleDeliveryPlace } from '../delivery-place.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * Runs `body` with the browser map key set to `value` - or to nothing, for
 * `undefined` - and puts the environment back afterwards, whatever happens.
 *
 * Three blocks in here read that key and want DIFFERENT answers from it:
 * one wants a card, the next wants none. A check that leaves it to
 * whatever the shell happens to hold is a check that passes by luck, and
 * this file is the one that went green while the live page was broken.
 */
function withBrowserKey(value: string | undefined, body: () => void): void {
  const held = process.env.GOOGLE_MAPS_BROWSER_KEY;
  const put = (v: string | undefined): void => {
    if (v === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = v;
  };
  put(value);
  try {
    body();
  } finally {
    put(held);
  }
}

export function aPinYouCanMove(section: Section, check: Check): void {
  section('A pin the customer can move');

  // A PIN WRITTEN OUT IS STILL A PIN. A page cannot send a WhatsApp
  // location; it opens the chat with the coordinates written out, and this
  // reads them back into a real pin so every handler that already knows
  // what to do with one works unchanged.
  const gt = { latitude: 6.8124, longitude: -58.1591 };
  for (const said of [
    '6.8124, -58.1591',
    'Pickup pin: 6.8124, -58.1591',
    '(6.8124,-58.1591)',
    'Ponto de recolha: 6.8124, -58.1591',
  ]) {
    const got = coordinatesSaid(said);
    check(`"${said.slice(0, 26)}" is read as a pin`,
      got !== null && Math.abs(got.latitude - gt.latitude) < 1e-6 &&
        Math.abs(got.longitude - gt.longitude) < 1e-6,
      JSON.stringify(got));
  }

  // IN GUYANA LATITUDE IS POSITIVE AND LONGITUDE NEGATIVE, so a pair the
  // wrong way round is not ambiguous. It is corrected, not refused.
  const swapped = coordinatesSaid('-58.1591, 6.8124');
  check('a pair written back to front is put right',
    swapped !== null && Math.abs(swapped.latitude - gt.latitude) < 1e-6,
    JSON.stringify(swapped));

  // AND THE MESSAGE MUST BE THE PIN, not merely contain one. The same
  // discipline a kitchen's name is held to: numbers in a sentence are a
  // sentence. This is what keeps an order quantity, a price or a phone
  // number from being read as a place.
  for (const said of [
    'I am at 6.8124, -58.1591 near the school by the bridge',
    '2 x rice and 3 x dhal',
    '5926184477',
    'Lot 3 Mosque Road',
    '6.8, -58.1',
  ]) {
    check(`"${said.slice(0, 30)}" is not a pin`, coordinatesSaid(said) === null,
      JSON.stringify(coordinatesSaid(said)));
  }
  // Outside Guyana is not a pin either: London is a typo, not a pickup.
  check('a place outside Guyana is refused',
    coordinatesSaid('51.5074, -0.1278') === null, 'London');
  check('and what the base writes, the base can read back',
    JSON.stringify(coordinatesSaid(formatCoordinates(gt))) === JSON.stringify(gt),
    formatCoordinates(gt));

  // THE PAGE WITHOUT A KEY SAYS SO. A browser key is the user's to make,
  // and until it exists the page must apologise in words rather than draw
  // a grey box nobody can use.
  const was = process.env.GOOGLE_MAPS_BROWSER_KEY;
  delete process.env.GOOGLE_MAPS_BROWSER_KEY;
  try {
    const bare = pinPageHtml('5926184477', 'en');
    check('with no map key the page says so plainly',
      /not set up yet/u.test(bare), bare.slice(0, 80));
    check('and asks no map of Google at all',
      !/maps\.googleapis\.com/u.test(bare), 'a key-less map call is a broken page');
    // AND NO DEAD BUTTON. "Send this spot" is filled in by the map as it
    // settles, so on a page with no map it would sit there doing nothing.
    // Caught by this check: the page offered it anyway.
    check('and still offers the way back to the chat',
      /href="https:\/\/wa\.me\/5926184477"/u.test(bare), 'the way back');
    check('with no dead "send" button under the apology',
      !/id="send"/u.test(bare), 'a button that spends a tap and does nothing');

    // A KEY IN A PAGE IS PUBLIC. The server key that prices roads must
    // never be the one here; this page takes its own, and the check is
    // that the page never prints a key it was not given.
    process.env.GOOGLE_MAPS_BROWSER_KEY = 'ZZ-test-browser-key';
    const keyed = pinPageHtml('5926184477', 'en');
    check('with a key the map is asked for',
      /maps\.googleapis\.com\/maps\/api\/js\?key=ZZ-test-browser-key/u.test(keyed),
      'the map script');
    check('the pin sits still and the map moves under it',
      /#pin \{ position:absolute; left:50%; top:50%/u.test(keyed),
      'a marker under a thumb is a marker nobody can see');
    check('a dragged pin survives a reload',
      /replaceState/u.test(keyed) && /localStorage/u.test(keyed),
      'a pin lost to a refresh at the kerb is worse than none offered');

    // FOUR LANGUAGES, like everything else a customer reads.
    for (const lang of LANGUAGES as readonly Language[]) {
      const page = pinPageHtml('5926184477', lang);
      check(`the ${lang} page is written in ${lang}`,
        page.includes(`<html lang="${lang}">`) &&
          (lang === 'en' || page !== pinPageHtml('5926184477', 'en')),
        `lang=${lang}`);
    }
    const es = pinPageHtml('5926184477', 'es');
    check('the Spanish page asks in Spanish',
      es.includes('recogemos'), es.slice(0, 70));
    // The words the customer SENDS are in their language too, and the
    // coordinates are the same numbers whoever reads them.
    check('and the message it sends back is in their language',
      es.includes('Punto de recogida'), 'the sent line');
  } finally {
    if (was === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = was;
  }

  /* ------------------------------------------- both ends of a trip */

  // A JOURNEY ARRIVES AS TWO LINES, pickup first, and nothing else counts.
  const trip = tripPinsSaid('Pickup pin: 6.8124, -58.1591\nDrop-off pin: 6.7580, -58.1040');
  check('two marked ends are read as a trip',
    trip !== null && Math.abs(trip.from.latitude - 6.8124) < 1e-6 &&
      Math.abs(trip.to.longitude - (-58.104)) < 1e-6, JSON.stringify(trip));
  check('and the pickup is the first line, not the second',
    trip !== null && trip.from.latitude > trip.to.latitude,
    'pickup first is the order a person describes a journey in');
  check('bare coordinates on two lines are a trip too',
    tripPinsSaid('6.8124, -58.1591\n6.7580, -58.1040') !== null, 'no labels needed');
  check('the Spanish page\'s own wording is read back',
    tripPinsSaid('Punto de recogida: 6.8124, -58.1591\nPunto de destino: 6.7580, -58.1040') !== null,
    'a page in four languages is four messages');
  check('one line is not a trip', tripPinsSaid('Pickup pin: 6.8124, -58.1591') === null, 'one end');
  // THE SAME SPOT TWICE IS STILL READ, and answered. Refusing it here
  // looked tidy and was wrong: somebody who tapped through the second
  // step without moving the map was not told anything at all, because
  // the message fell through to the model as chatter. The conversation's
  // fifty-metre guard holds the words for it, and could never see the
  // clearest case of the fault it exists for.
  check('the same spot twice is still read, so it can be answered',
    tripPinsSaid('6.8124, -58.1591\n6.8124, -58.1591') !== null,
    'being ignored is worse than being corrected');
  check('a pin and a sentence is not a trip',
    tripPinsSaid('Pickup pin: 6.8124, -58.1591\nI am by the blue gate') === null, 'half words');
  check('and a shopping list is not a trip',
    tripPinsSaid('2 x rice\n3 x dhal') === null, 'numbers in a message are not places');

  // THE TWO-ENDED PAGE IS A SECOND PAGE, not the default. A destination a
  // passenger can NAME prices exactly; a pin has to be snapped to the
  // nearest village. The map is the way out when words fail, which is why
  // the plain address stays the pickup alone.
  withBrowserKey('ZZ-test-browser-key', () => {
    const one = pinPageHtml('5926184477', 'en', 'pickup');
    const two = pinPageHtml('5926184477', 'en', 'trip');
    check('the plain map page asks for the pickup only',
      one.includes('var BOTH = false'), 'one end');
    check('and the two-ended one asks for both',
      two.includes('var BOTH = true'), 'both ends');
    check('the two-ended page carries the words for the second step',
      two.includes('Where are you going?') && two.includes('Send both spots'),
      'step two');
    check('it shows the pickup while the second is marked',
      two.includes('id="from"'), 'a trip sent from the wrong kerb is not visibly wrong');
    check('and its message is the shape the base reads',
      two.includes('Drop-off pin:') && two.includes('Pickup pin:'), 'two lines');
    // The page stops it before the base has to correct it: the passenger
    // is looking at the very map that would fix it.
    check('the send button waits until the drop-off moves off the pickup',
      two.includes("coords === pickedUpAt"), 'no sending the same spot twice');
  });
  check('the two-ended page has its own address',
    pinPageLink('https://example.test', 'trip') === 'https://example.test/pin?trip=1',
    String(pinPageLink('https://example.test', 'trip')));

  /* ------------------ what each page sends, in the reader's language */

  // SHIPPED BROKEN IN CHINESE AND CAUGHT AFTERWARDS. The page sent
  // \u63a5\u4eba\u4f4d\u7f6e\uff1a6.8124, -58.1591 and the reader saw no pin in it: Latin
  // letters only, and the colon Chinese uses is the full-width one. The
  // page built for four languages worked in three, live, for two hours.
  //
  // So this asks the question the right way round: not "does the reader
  // handle Chinese" but "does the base read back what each page actually
  // sends" - every language, both pages. A probe written with an English
  // prefix is what missed it the first time.
  for (const lang of LANGUAGES as readonly Language[]) {
    const one = t('pin_said', lang, { coords: '6.8124, -58.1591' });
    check(`the ${lang} page's own message is read back as a pin`,
      coordinatesSaid(one) !== null, one);
    const both = `${one}\n${t('pin_said_to', lang, { coords: '6.7580, -58.1040' })}`;
    check(`and the ${lang} two-ended message is read back as a trip`,
      tripPinsSaid(both) !== null, both.replace('\n', ' | '));
  }
  // The widening must not have loosened the rule that the message IS the
  // pin: a Chinese sentence with a coordinate in it is still a sentence.
  check('a Chinese sentence holding a coordinate is still not a pin',
    coordinatesSaid('\u6211\u5728 6.8124, -58.1591 \u9644\u8fd1\u7684\u84dd\u8272\u5927\u95e8') === null,
    'by the blue gate near 6.8124, -58.1591');

  /* ------------------------------------------- the door, not the kerb */

  // A DELIVERY PIN IS A DIFFERENT THING FROM A PICKUP PIN, and is asked
  // for in its own words. A passenger marks where a car can reach them;
  // somebody expecting food marks the door it is handed to. The same
  // sentence for both is how a rider ends up at the roadside of a yard
  // with six houses in it.
  const wasDrop = process.env.GOOGLE_MAPS_BROWSER_KEY;
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'ZZ-test-browser-key';
  try {
    const door = pinPageHtml('5926184477', 'en', 'delivery');
    check('the delivery page asks about the door',
      door.includes('Where should we deliver?') && door.includes('on your door'),
      'the door, not the kerb');
    check('and it is one spot, not a journey',
      door.includes('var BOTH = false'), 'a delivery has one end to mark');
    check('its message says delivery, so the base files it as one',
      door.includes('Delivery pin:'), 'the label');

    // EVERY LANGUAGE, BOTH WAYS ROUND - the lesson from shipping the
    // Chinese page broken: ask whether the base reads what the page sends.
    for (const lang of LANGUAGES as readonly Language[]) {
      const line = t('pin_said_drop', lang, { coords: '6.8124, -58.1591' });
      check(`the ${lang} delivery message is read back as a pin`,
        coordinatesSaid(line) !== null, line);
    }
  } finally {
    if (wasDrop === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = wasDrop;
  }
  check('the delivery page has its own address',
    pinPageLink('https://example.test', 'delivery') === 'https://example.test/pin?drop=1',
    String(pinPageLink('https://example.test', 'delivery')));

  /* ------------------------------------ the page's own script parses */

  // SHIPPED BROKEN, AGAIN, AND BY THE SAME KIND OF MISTAKE.
  //
  // The page's script is built inside a template literal, so a '\n'
  // written in the source became a REAL newline inside a quoted
  // JavaScript string. The whole script failed to parse, startPinMap was
  // never defined, and the map never drew: a beige rectangle with a send
  // button that did nothing. It went live and took the working pickup
  // page down with it, because both pages share the script.
  //
  // Every check above reads the page as TEXT, and text is exactly what a
  // broken script still looks like. So this one asks the only question
  // that would have caught it: DOES IT PARSE.
  const wasParse = process.env.GOOGLE_MAPS_BROWSER_KEY;
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'ZZ-test-browser-key';
  try {
    for (const purpose of ['pickup', 'trip', 'delivery', 'destination'] as const) {
      for (const lang of LANGUAGES as readonly Language[]) {
        const page = pinPageHtml('5926184477', lang, purpose);
        // The page's own inline script, the one the browser runs.
        const body = /<script>([\s\S]*?)<\/script>/u.exec(page)?.[1] ?? '';
        let parses = false;
        let why = '';
        try {
          // eslint-disable-next-line no-new-func
          new Function(body);
          parses = true;
        } catch (err) {
          why = err instanceof Error ? err.message : String(err);
        }
        check(`the ${purpose} page in ${lang} has a script a browser can run`,
          body !== '' && parses, why || 'no script found');
      }
    }
  } finally {
    if (wasParse === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = wasParse;
  }

  /* --------------------------- the map reaches the ask people travel */

  // WIRED TO THE WRONG ASKS THE FIRST TIME. There are four ways the shop
  // asks for a door and the offer was hung on three of them: somebody who
  // scanned a door code, and a customer an associate had queried. Never
  // an ordinary checkout, which is the path almost every delivery
  // travels. Patrice tested it and saw nothing, which is how it was
  // found - no check of mine was looking.
  //
  // So the rule lives at the funnel every outbound message goes through,
  // and this asks it there: an ask for the DOOR carries the map, an ask
  // for a taxi PICKUP does not, and neither gets it twice.
  const wasFunnel = process.env.GOOGLE_MAPS_BROWSER_KEY;
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'ZZ-test-browser-key';
  try {
    const door = withTheMapBeside(
      [{ kind: 'location_request', text: 'Where does it go?', side: 'drop' }],
      'en',
    );
    check('an ask for the door carries the map beside it',
      door.length === 2 && door[1]?.kind === 'link_button',
      door.map((m) => m.kind).join(' + '));

    const pickup = withTheMapBeside(
      [{ kind: 'location_request', text: 'Where are you?', side: 'from' }],
      'en',
    );
    check('a taxi pickup ask does not, having its own beside the picker',
      pickup.length === 1, pickup.map((m) => m.kind).join(' + '));

    const already = withTheMapBeside(
      [
        { kind: 'location_request', text: 'Where does it go?', side: 'drop' },
        { kind: 'link_button', text: 'a map', label: 'Map', url: 'https://example.test/pin' },
      ],
      'en',
    );
    check('and a path that already offered one is left alone',
      already.length === 2, 'never two maps for one question');

    // THE ASK ITSELF MUST SAY WHICH END, or the rule above sees nothing.
    // This is the link that was missing, checked where it breaks.
    const dropAsk = spotAsk('drop', 'Kitty', 'en', '$1,300');
    check('the checkout spot ask names itself as the door',
      dropAsk.kind === 'location_request' && dropAsk.side === 'drop', dropAsk.kind);
    const fromAsk = spotAsk('from', 'Kitty', 'en');
    check('and the taxi pickup ask names itself as the pickup',
      fromAsk.kind === 'location_request' && fromAsk.side === 'from', fromAsk.kind);
  } finally {
    if (wasFunnel === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = wasFunnel;
  }

  /* ------------------------------- one button, beside the taxi picker */

  // THE TAXI'S MAP GOES TO THE TWO-ENDED PAGE, not the pickup one.
  //
  // The obvious next move was a second map beside the destination
  // question. Patrice chose the simpler shape: two maps in one booking
  // is two notifications, two pages and two chances to send the wrong
  // end. It also sidesteps a real trap - a lone destination pin is
  // ambiguous, because a single pin fills the PICKUP when none is held,
  // so somebody who named their pickup and then marked a destination
  // would have had the car sent to where they were going.
  const wasTaxi = process.env.GOOGLE_MAPS_BROWSER_KEY;
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'ZZ-test-browser-key';
  try {
    for (const lang of LANGUAGES as readonly Language[]) {
      const offer = mapPinOffer(lang);
      const one = offer[0];
      check(`the ${lang} taxi offer opens the two-ended map`,
        offer.length === 1 && one?.kind === 'link_button' && one.url.endsWith('/pin?trip=1'),
        one && 'url' in one ? one.url : String(offer.length));
      // AND NO RAW ADDRESS IN THE CARD. It carried one as insurance
      // against a button that opens WhatsApp's own browser; Patrice
      // tested it on a real phone and took it out, because a bare
      // https://... sitting in a card is noise to a customer.
      check(`and the ${lang} card shows no raw address`,
        one !== undefined && 'text' in one && !one.text.includes('http'),
        one && 'text' in one ? one.text : '');
    }
  } finally {
    if (wasTaxi === undefined) delete process.env.GOOGLE_MAPS_BROWSER_KEY;
    else process.env.GOOGLE_MAPS_BROWSER_KEY = wasTaxi;
  }
  // THE PICKUP ASKS FOR THE WHOLE ADDRESS. A village prices the trip,
  // which is why this line asked for no more than one - but a chauffeur
  // has to reach a door, and "Diamond" is four thousand people.
  for (const lang of LANGUAGES as readonly Language[]) {
    const from = endPicker('59200000000', 'from', lang);
    const to = endPicker('59200000000', 'to', lang);
    check(`the ${lang} pickup question asks for the full address`,
      'text' in from && from.text.includes(t('pick_or_type_from', lang)),
      'lot, street and village');
    check(`and the ${lang} destination question keeps the shorter line`,
      'text' in to && to.text.includes(t('pick_or_type', lang)),
      'priced by village, and they are in the car to direct the last of it');
  }

  // AND THE DELIVERY CARD IS BARE TOO, in both the places it is sent:
  // beside the door question, and after a scanned code.
  //
  // THE KEY IS SET AND CLEARED HERE RATHER THAN ASSUMED. Both of these
  // read the environment and want OPPOSITE answers from it - one wants
  // a card, the next wants none - so leaving either to whatever the
  // shell happens to hold is a check that passes by luck.
  withBrowserKey('ZZ-test-browser-key', () => {
    for (const lang of LANGUAGES as readonly Language[]) {
      const card = deliveryPinOffer(lang)[0];
      check(`the ${lang} delivery map card shows no raw address`,
        card !== undefined && 'text' in card && !card.text.includes('http'),
        card && 'text' in card ? card.text : 'no card at all');
    }
    const sent = fs.readFileSync('./src/dispatch.ts', 'utf8');
    check('and the scanned-code one writes no address either',
      !/\$\{t\('pin_on_map', lang\)\}\\n\\n\$\{mapLink\}/u.test(sent), 'dispatch.ts');

  });

  withBrowserKey(undefined, () => {
    check('and with no key the taxi is offered no map at all',
      mapPinOffer('en').length === 0, 'a button to an apology spends a tap');
    check('nor is a delivery door', deliveryPinOffer('en').length === 0,
      'same reason, same silence');
  });

  /* ------------------------- what the two steps say for themselves */

  // FOUR FAULTS PATRICE SAW IN TWO SCREENSHOTS, none of which any check
  // of mine was asking about. The page was correct and unreadable.
  withBrowserKey('ZZ-test-browser-key', () => {
    const trip = pinPageHtml('5926184477', 'en', 'trip');

    // 1. TWO IDENTICAL NUMBERS, ONE LABELLED. Step two printed a bare
    // coordinate under a line reading "Pickup: 6.803022, -58.1286" - and
    // before the map was moved they were the same number, so the page
    // showed the pickup twice and nothing said which the button sends.
    check('the readout is labelled for the step it is on',
      trip.includes("WORDS.toIs.replace") && trip.includes("WORDS.fromIs.replace"),
      'never two bare numbers');
    check('and the drop-off label is a label, not a bare figure',
      t('pin_to_is', 'en').includes('{coords}') && t('pin_to_is', 'en') !== '{coords}',
      t('pin_to_is', 'en'));

    // 2. A PALE BUTTON THAT SAID NOTHING. The same-spot guard was
    // working and silent, which reads as broken rather than as a guard.
    check('the waiting button says why it is waiting',
      trip.includes('WORDS.moveIt'), 'a silent guard reads as a fault');

    // 3. THE BUTTON NAMED THE NEXT SCREEN, not the thing being done.
    check('step one confirms the pickup rather than announcing step two',
      trip.includes('Pickup is here') && !/id="send"[^>]*>Next: where to/u.test(trip),
      'name the action, not the destination screen');

    // AND THE TWO STEPS READ AS A PAIR. Step one said "Pickup is here"
    // and step two said "Send both spots" - one naming a spot, the
    // other an action, which is the mismatch Patrice spotted. Step two
    // names its spot too, and the line above the button carries what
    // the tap does, because leaving the page for WhatsApp is not a
    // thing to spring on anybody.
    check('step two confirms the destination the same way',
      trip.includes('Destination is here'), 'the pair should read alike');
    check('and the line above says the tap opens WhatsApp',
      trip.includes('WORDS.sendsBoth') &&
        t('pin_sends_both', 'en').toLowerCase().includes('whatsapp'),
      t('pin_sends_both', 'en'));

    // 4. ONE SLOT, TWO JOBS. "Use my location" became "Back to pickup"
    // between steps - a button a thumb learns wrong.
    check('back to pickup has its own control',
      trip.includes('id="stepback"'), 'out of the action row');
    check('and use my location keeps its slot on both steps',
      !trip.includes("back.dataset.back") && !trip.includes("here.dataset.back"),
      'no button changes identity between steps');
  });

  /* ------------------ the taxi asks with a map, not a list of villages */

  // PATRICE, LOOKING AT THE PICKER: "remove this from the taxi
  // conversation altogether and only use the location pin for pickup
  // and destination."
  withBrowserKey('ZZ-test-browser-key', () => {
    check('the destination has a page of its own',
      pinPageLink('https://example.test', 'destination') === 'https://example.test/pin?to=1',
      String(pinPageLink('https://example.test', 'destination')));

    for (const lang of LANGUAGES as readonly Language[]) {
      // IT NEEDED NO NEW WORDS. The two-ended page's second step has
      // been saying this in four languages since it was built.
      const page = pinPageHtml('5926184477', lang, 'destination');
      // The page escapes what it prints, so the comparison is made on
      // the part of the line that has nothing to escape in it.
      const plainest = (said: string): string =>
        (said.split('{')[0] ?? '').replace(/[&<>"']/gu, '').trim();
      check(`the ${lang} destination page asks where they are going`,
        page.includes(plainest(t('pin_title_to', lang))), t('pin_title_to', lang));
      check(`and reads its pin back as a drop-off in ${lang}`,
        page.includes(plainest(t('pin_said_to', lang))), t('pin_said_to', lang));

      // THE OPENING IS THE MAP. One message, one button, both ends.
      const opening = taxiMapAsk('from', lang, 'LEAD');
      const one = opening[0];
      check(`the ${lang} taxi opens with one map message`,
        opening.length === 1 && one !== undefined && one.kind === 'link_button',
        JSON.stringify(opening.map((o) => o.kind)));
      check(`and it carries the lead it was given in ${lang}`,
        one !== undefined && 'text' in one && one.text.startsWith('LEAD'),
        one && 'text' in one ? one.text : '');
      check(`and goes to the two-ended page in ${lang}`,
        one !== undefined && 'url' in one && String(one.url).endsWith('/pin?trip=1'),
        one && 'url' in one ? String(one.url) : '');

      // A MISSING DESTINATION GETS ITS OWN MAP, not the two-ended one:
      // re-marking a pickup already given is the "I put in my pickup
      // and it still asks" complaint wearing a map.
      const going = taxiMapAsk('to', lang)[0];
      check(`a missing destination is asked for with its own map in ${lang}`,
        going !== undefined && 'url' in going && String(going.url).endsWith('/pin?to=1'),
        going && 'url' in going ? String(going.url) : '');
    }
  });

  // AND THE PICKER IS STILL THERE WHEN THE MAP CANNOT BE. The page needs
  // a Google key on a billing account, and a taxi that can only be
  // booked through a map is a taxi nobody can book the day it lapses.
  withBrowserKey(undefined, () => {
    check('with no key the taxi asks in words again',
      taxiMapAsk('from', 'en').length === 0 && taxiMapAsk('to', 'en').length === 0,
      'the picker is the fallback, not decoration');
  });

  /* ------------------- and a delivery can be answered with a pin alone */

  // PATRICE: "for restaurant orders create the opportunity for the
  // customer to only use a pin, similar to that used for taxi booking,
  // to select destination for the delivery." They could not. A pin was
  // read only at the SPOT step, which comes AFTER the village has been
  // named in words, and the village question is a list that carried no
  // map at all - so every delivery needed words first.
  withBrowserKey('ZZ-test-browser-key', () => {
    const village = endPicker('59200000001', 'drop', 'en');
    check('the delivery village question says which end it asks about',
      'side' in village && village.side === 'drop', JSON.stringify(village.kind));
    const withMap = withTheMapBeside([village], 'en');
    check('so the map goes beside it, not only beside the spot request',
      withMap.some((m) => m.kind === 'link_button'),
      withMap.map((m) => m.kind).join(' '));
    check('and that map is the delivery page',
      withMap.some((m) => 'url' in m && String(m.url).endsWith('/pin?drop=1')),
      JSON.stringify(withMap.map((m) => ('url' in m ? m.url : m.kind))));

    // A TAXI PICKER MUST NOT DRAG THE DELIVERY MAP ALONG WITH IT.
    const pickupAsk = endPicker('59200000002', 'from', 'en');
    check('a pickup question gets no delivery map',
      !withTheMapBeside([pickupAsk], 'en').some((m) => m.kind === 'link_button'),
      withTheMapBeside([pickupAsk], 'en').map((m) => m.kind).join(' '));
  });

  // AND THE PIN NAMES A VILLAGE THE TARIFF CAN PRICE, which is what
  // lets it answer the question at all.
  const door = priceableEnd('', { latitude: 6.784293, longitude: -58.033601 });
  check('a delivery pin snaps to a priced village', door.place !== '', door.place);
  const priced = door.place ? settleDeliveryPlace('59200000003', door.place) : null;
  check('and that village carries a delivery charge',
    priced !== null && typeof priced.fee === 'number',
    JSON.stringify(priced));

  // THE CHARGE MAY NOT BE THE ONE THEY WOULD HAVE TYPED, and that is
  // written down rather than discovered later. Measured: a door in Mon
  // Repos snaps to Le Ressouvenir - $2,600 against $2,700. The
  // associate navigates by the pin so the door is exact either way, but
  // the NAME and the CHARGE both reach the customer on the card before
  // anything is placed, which is where a wrong snap is caught.
  const monRepos = priceableEnd('', { latitude: 6.8124, longitude: -58.0745 });
  check('a pinned village is read back, because it can differ from the typed one',
    monRepos.place !== '', monRepos.place);

  check('the page has one address and it is /pin', PIN_PATH === '/pin', PIN_PATH);
  check('with no public address there is no link to it',
    pinPageLink('') === null, String(pinPageLink('')));
  check('and with one, the link is whole',
    pinPageLink('https://example.test/') === 'https://example.test/pin',
    String(pinPageLink('https://example.test/')));
}
