/**
 * A request must survive having its places taken out of it.
 *
 * `service-words.ts` sweeps the other way: no place may read as a request,
 * which is how "Bourda Market" stopped sending people shopping. This is its
 * mirror, and it was missing - so the stripping that protects against the
 * first fault was free to commit the second.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. "I need to send a
 * small parcel from Campbellville to my sister in Diamond" came back as the
 * five-service menu. The end reader understands "a car from Campbellville"
 * and cuts the words off the front of it; it does not understand "a parcel
 * from Campbellville", so it handed that span back whole, the span resolved,
 * and the whole of it was removed - the word "parcel" with it. What was left
 * to judge was "i need to send to".
 *
 * Measured over fourteen ordinary requests: EIGHT lost their service word.
 * The taxi ones survived only because the reader was written around them.
 */

import { namesOneService } from '../services.ts';
import { withoutNamedPlaces } from '../taxi-ends.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function serviceSurvivesChecks(section: Section, check: Check): Promise<void> {
  section('A request survives having its places taken out');
  {
    // The conversation that found it, and the shapes around it.
    const asked: readonly (readonly [string, string])[] = [
      ['parcel', 'i need to send a small parcel from Campbellville to my sister in Diamond'],
      ['parcel', 'send a parcel from Campbellville to Diamond'],
      ['parcel', 'a package from Diamond to Campbellville please'],
      ['parcel', 'i want to send a parcel from Beterverwagting to Georgetown'],
      ['parcel', 'uplift a parcel from Stabroek Market to Diamond'],
      ['taxi', 'i need a taxi from Campbellville to Diamond'],
      ['taxi', 'a car from Beterverwagting to Georgetown please'],
      ['taxi', 'can you carry me from Diamond to Campbellville'],
      ['taxi', 'taxi from Georgetown to Timehri'],
      ['taxi', 'pick me up from Campbellville and take me to Diamond'],
      ['grocery', 'i want groceries delivered from Georgetown to Diamond'],
      ['grocery', 'grocery shopping delivered to Beterverwagting'],
      ['restaurant', 'i want a restaurant order from Campbellville to Diamond'],
    ];

    const lost = asked.filter(
      ([want, text]) => namesOneService(withoutNamedPlaces(text)) !== want,
    );
    check(`all ${asked.length} requests keep their service word through the stripping`,
      lost.length === 0,
      lost.map(([w, t]) => `${w}: ${JSON.stringify(withoutNamedPlaces(t))}`).join(' | '));

    /* --- THE SWEEP, over real villages ------------------------------- */

    // Not a handful of sentences but every phrasing against a slice of the
    // tariff, because one village behaving differently from another is how
    // this stayed hidden: the taxi phrasings worked, so the fault looked
    // like it did not exist.
    const { tariff } = await import('../zones.ts');
    const places = tariff()
      .map((z: { place: string }) => z.place)
      .filter((p: string) => p.split(/\s+/u).length <= 3)
      .slice(0, 40);

    const forms: readonly (readonly [string, (a: string, b: string) => string])[] = [
      ['parcel', (a, b) => `send a parcel from ${a} to ${b}`],
      ['parcel', (a, b) => `i need to send a package from ${a} to ${b}`],
      ['taxi', (a, b) => `i need a taxi from ${a} to ${b}`],
      ['taxi', (a, b) => `a car from ${a} to ${b} please`],
      ['grocery', (a, b) => `groceries from ${a} delivered to ${b}`],
      ['restaurant', (a, b) => `a restaurant order from ${a} to ${b}`],
    ];

    let swept = 0;
    const broke: string[] = [];
    for (let i = 0; i + 1 < places.length; i += 2) {
      const a = places[i]!;
      const b = places[i + 1]!;
      for (const [want, form] of forms) {
        const text = form(a, b);
        swept += 1;
        if (namesOneService(withoutNamedPlaces(text)) !== want) {
          broke.push(`${text} -> ${JSON.stringify(withoutNamedPlaces(text))}`);
        }
      }
    }
    check(`and all ${swept} phrasings across ${places.length} villages keep theirs`,
      broke.length === 0, broke.slice(0, 3).join(' | '));

    /* --- WITHOUT UNDOING THE FAULT IT GUARDS AGAINST ----------------- */

    // The reason the stripping exists. A place whose name carries a service
    // word must still not read as a request for that service.
    const places2 = [
      'Bourda Market', 'Bourda Market taxi', 'New Market', 'Kamboat Restaurant',
      'Andrews Supermarket', 'E and M Car Wash',
    ];
    const wrong = places2.filter((p) => {
      const service = namesOneService(withoutNamedPlaces(p));
      return p.endsWith('taxi') ? service !== 'taxi' : service !== null;
    });
    check(`and none of ${places2.length} places carrying a service word reads as one`,
      wrong.length === 0, wrong.join(', '));
  }

  section('The size question says what the journey costs');
  {
    // It said the journey "is already priced" and never what the price was.
    // In a real conversation it had not been priced out loud at all: the
    // customer asked what it would cost twice and was told how the pricing
    // works both times. Nobody should have to commit to find out.
    const { sizeList } = await import('../parcel-size.ts');

    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const priced = sizeList(lang, 1700) as { text: string; rows: { description: string }[] };
      check(`${lang}: the journey's own price is on the size question`,
        priced.text.includes('1,700'), priced.text.slice(0, 80));

      // And still not a total. The rows carry what each size ADDS, so the two
      // figures can never read as one charge taken twice.
      check(`${lang}: and the rows still carry what the load adds, not a total`,
        priced.rows.every((r) => !r.description.includes('1,700')),
        priced.rows.map((r) => r.description).join(' | ').slice(0, 90));
    }

    const unknown = sizeList('en') as { text: string };
    check('and a journey nobody has priced yet says so without a figure',
      !/\$\d/.test(unknown.text), unknown.text.slice(0, 80));
  }
}
