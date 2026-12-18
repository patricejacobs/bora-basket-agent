/**
 * The checks for what this shop calls somebody in a sentence.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED. Seventeen messages cut a name to its first word before
 * speaking it, which is right for "Shawn Jacobs" and wrong for every name a
 * cook takes down a telephone: "A. Singh" reached an associate as "Ask A. for
 * the code", and "Mrs. Persaud" as "ring Mrs. before you set off".
 *
 * The four titles are Mr, Mrs, Ms and Dr, chosen by Patrice. Miss, Sir, Rev,
 * Aunty and Uncle were offered and not taken, so "Miss Fraser" is still spoken
 * as "Miss". That is a decision, not an oversight, and the checks below state
 * it out loud so that changing the list is a deliberate act.
 */

import * as repo from '../db/repo.ts';
import { db } from '../db/index.ts';
import { spokenName } from '../spoken-name.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function spokenNameChecks(section: Section, check: Check): Promise<void> {
  section('What this shop calls somebody in a sentence');
  {
    const { handleOutletMessage, handleDriverMessage } = await import('../staff.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    // THE RULE, every shape of it.
    const shapes: [string, string, string][] = [
      ['Shawn Jacobs', 'Shawn', 'an ordinary name is said as a person would'],
      ['Shawn', 'Shawn', 'one word is already the answer'],
      ['A. Singh', 'A. Singh', 'an initial is not a name'],
      ['J Ramnarine', 'J Ramnarine', 'nor is one without a full stop'],
      ['Mr Khan', 'Mr Khan', 'nor is Mr'],
      ['Mrs. Persaud', 'Mrs. Persaud', 'nor Mrs'],
      ['Ms. Lall', 'Ms. Lall', 'nor Ms'],
      ['Dr Persaud', 'Dr Persaud', 'nor Dr'],
      ['  Shawn   Jacobs  ', 'Shawn', 'and spacing is tidied before any of it'],
      ['', '', 'no name is no name, so each line keeps its own words'],
    ];
    for (const [given, want, why] of shapes) {
      check(`${why} — ${JSON.stringify(given)}`, spokenName(given) === want,
        `got ${JSON.stringify(spokenName(given))}, wanted ${JSON.stringify(want)}`);
    }

    // AND THE TITLES DELIBERATELY LEFT OUT, so the list cannot drift silently.
    for (const [given, want] of [['Miss Fraser', 'Miss'], ['Aunty Pat', 'Aunty'],
      ['Sir Clive', 'Sir'], ['Rev Thomas', 'Rev']] as [string, string][]) {
      check(`and ${given.split(' ')[0]} is NOT one of the four titles`,
        spokenName(given) === want,
        `${JSON.stringify(given)} -> ${JSON.stringify(spokenName(given))}`);
    }

    // WHAT ACTUALLY REACHES AN ASSOCIATE AT A GATE, which is the whole point.
    const kitchen = repo.listOutlets('restaurant').find((o) => o.whatsapp);
    const free = repo.listAssociates()[0];
    if (free) {
      db.prepare(
        `UPDATE orders SET driver_phone = '', driver_name = '', driver_vehicle = ''
          WHERE driver_phone = ?
            AND status NOT IN ('delivered','cancelled','returned')`,
      ).run(free.phone.replace(/[^0-9]/g, ''));
    }
    check('there is a kitchen and an associate with empty hands for this',
      Boolean(kitchen) && Boolean(free) && repo.openJobsFor(free?.phone ?? '').length === 0,
      `${JSON.stringify(kitchen?.name ?? null)} / ${JSON.stringify(free?.phone ?? null)}`);

    if (kitchen && free) {
      repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'x');
      const r = await handleOutletMessage(
        kitchen,
        'deliver 592 600 1234 for A. Singh, 12 Lamaha Street, Queenstown',
      );
      await new Promise((res) => setTimeout(res, 250));
      const no = said(r as unknown[]).match(/UPL-\d{5}/)?.[0] ?? '';
      check('a job booked for an initialled name', Boolean(no), said(r as unknown[]).split(nl)[0]);

      if (no) {
        const n = String(Number(no.replace(/[^0-9]/g, '')));
        const card = said((await handleDriverMessage(`${n} take`, free.phone)) as unknown[]);
        const road = said((await handleDriverMessage(`${n} on the way`, free.phone)) as unknown[]);
        const wrong = said((await handleDriverMessage(`${n} 0000`, free.phone)) as unknown[]);
        const all = [card, road, wrong].join(nl);

        // THE PHRASINGS THE FAULT ACTUALLY PRODUCED, and not a letter-shaped
        // pattern. The first write of this check flagged "ring A. Singh before
        // you set off" - the CORRECT line - because a space follows the
        // initial. A guard that cannot tell the fix from the fault is worse
        // than no guard: it fails on the very thing it was written to prove.
        const cutShort = [
          /ring A\.? before you set off/,
          /code from A\.? to close/,
          /A\.? has four digits/,
          /Ask A\.? (?:for|to) /,
          /cash\* from A\.?$/m,
        ];
        check('no line speaks her name as a single letter',
          !cutShort.some((r) => r.test(all)),
          all.split(nl).find((l) => cutShort.some((r) => r.test(l))) ?? 'none');
        check('the door code line says her whole name',
          /code from A\. Singh to close it/.test(road),
          road.split(nl).find((l) => /code from/.test(l)) ?? road);
        check('so does the warning about ringing ahead',
          /ring A\. Singh before you set off/.test(card),
          card.split(nl).find((l) => /before you set off/.test(l)) ?? card);
        check('and the wrong-code line',
          /Ask A\. Singh for the code/.test(wrong),
          wrong.split(nl).find((l) => /^Ask /.test(l)) ?? wrong);

        repo.setOrderStatus(no, 'cancelled');
      }
    }
  }
}
