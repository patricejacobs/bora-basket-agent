/**
 * The map a customer moves under a pin, and the pin that comes back as words.
 *
 * Patrice asked for this first of the taxi pages, and it is the one that
 * fixes a fault we already hit: WhatsApp can SEND a location but not
 * correct one, so a pin that lands the wrong side of a canal cannot be
 * nudged.
 */
import { coordinatesSaid, formatCoordinates } from '../location.ts';
import { pinPageHtml, pinPageLink, PIN_PATH } from '../pin-page.ts';
import { LANGUAGES, type Language } from '../language.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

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

  check('the page has one address and it is /pin', PIN_PATH === '/pin', PIN_PATH);
  check('with no public address there is no link to it',
    pinPageLink('') === null, String(pinPageLink('')));
  check('and with one, the link is whole',
    pinPageLink('https://example.test/') === 'https://example.test/pin',
    String(pinPageLink('https://example.test/')));
}
