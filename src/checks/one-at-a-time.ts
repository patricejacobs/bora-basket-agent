/**
 * The checks for the cap on how much one associate may hold at once.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED, on a cap of one. An associate accepts UPL-00059. He is
 * correctly refused the second with "You already have UPL-00059" - and then
 * says "60 on the way" instead, which was allowed. He finished holding both,
 * one pending and one on the road, with two kitchens expecting him and this
 * shop's own record of who is carrying what wrong.
 *
 * The two guards counted differently. Accepting counts everything in their
 * hands; putting a job on the road counted only what was already on the road,
 * so a job accepted and not yet collected counted as nothing at all. These
 * checks take both roads to the same cap, and the third one proves the cap
 * lets go again - a guard that never releases is worse than no guard.
 */

import * as repo from '../db/repo.ts';
import { db } from '../db/index.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function oneAtATimeChecks(section: Section, check: Check): Promise<void> {
  section('One at a time, counted the same way on every road to it');
  {
    const { handleOutletMessage, handleDriverMessage } = await import('../staff.ts');
    const { config } = await import('../config.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    // ANY KITCHEN THAT CAN BOOK, not one named.
    //
    // The second write of this module named A Taste of Guyana, which is in the
    // live book and NOT in the seeded one this suite builds. So it skipped
    // every check in silence for a second time, and the tally never moved:
    // 5,587 before the module and 5,587 after it. A check that cannot fail is
    // not a check, and a module that quietly proves nothing is worse than none.
    const kitchen = repo.listOutlets('restaurant').find((o) => o.whatsapp);

    // AN ASSOCIATE WITH EMPTY HANDS, MADE SO RATHER THAN HOPED FOR.
    //
    // The first write of this module asked for one already carrying nothing,
    // found none this late in the run, and skipped every check in silence -
    // a section header and no checks, which is worse than no module at all.
    const free = repo.listAssociates()[0];
    if (free) {
      db.prepare(
        `UPDATE orders SET driver_phone = '', driver_name = '', driver_vehicle = ''
          WHERE driver_phone = ?
            AND status NOT IN ('delivered','cancelled','returned')`,
      ).run(free.phone.replace(/[^0-9]/g, ''));
    }

    check('there is a kitchen to book from and an associate to carry it',
      Boolean(kitchen) && Boolean(free),
      `kitchen ${JSON.stringify(kitchen?.name ?? null)}, associate ${JSON.stringify(free?.phone ?? null)}`);
    check('and the cap is the one this shop runs on',
      config.maxJobsPerAssociate === 1,
      `MAX_JOBS_PER_ASSOCIATE is ${config.maxJobsPerAssociate}`);

    if (kitchen && free && config.maxJobsPerAssociate === 1) {
      const book = async (who: string): Promise<string> => {
        repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'x');
        const r = await handleOutletMessage(
          kitchen,
          `deliver 592 600 1234 for ${who}, 12 Lamaha Street, Queenstown`,
        );
        await new Promise((res) => setTimeout(res, 250));
        return said(r as unknown[]).match(/UPL-\d{5}/)?.[0] ?? '';
      };
      const n = (no: string): string => String(Number(no.replace(/[^0-9]/g, '')));
      const say = async (t: string): Promise<string> =>
        said((await handleDriverMessage(t, free.phone)) as unknown[]);

      check('the associate under test starts with empty hands',
        repo.openJobsFor(free.phone).length === 0,
        repo.openJobsFor(free.phone).map((o) => o.orderNo).join(', '));

      const one = await book('Shawn Jacobs');
      const two = await book('Marcia Persaud');

      check('both test jobs were booked', Boolean(one) && Boolean(two),
        `${JSON.stringify(one)} / ${JSON.stringify(two)}`);
      if (one && two) {
        await say(`${n(one)} take`);
        const road = await say(`${n(one)} on the way`);
        check('his own job goes on the road as it always did',
          /on the way/i.test(road) && repo.findOrder(one)?.status === 'on_the_way',
          `${one} is ${repo.findOrder(one)?.status}`);

        // THE ROAD THAT WAS OPEN: not accepting a second job, but putting one
        // on the road without accepting it at all.
        const refused = await say(`${n(two)} on the way`);
        const held = repo.openJobsFor(free.phone);
        check('a second job cannot be put on the road by saying "on the way"',
          held.length === 1 && repo.findOrder(two)?.status !== 'on_the_way',
          `holding ${held.map((o) => `${o.orderNo} (${o.status})`).join(', ')}`);
        check('and the refusal says which job he must finish, and where it is going',
          /🛑 Finish/.test(refused) && refused.includes(one) && /Collect/.test(refused),
          refused.split(nl)[0] ?? refused);
        // A REFUSAL THAT STILL HANDED HIM THE JOB would be no refusal: the
        // assignment used to happen before this guard ran.
        check('a refused job is left for somebody else, not quietly assigned to him',
          !(repo.findOrder(two)?.driverPhone ?? ''),
          `${two} driver ${JSON.stringify(repo.findOrder(two)?.driverPhone ?? '')}`);

        // AND THE CAP LETS GO. A guard that never releases strands an
        // associate with an empty evening.
        await say(`${n(one)} ${repo.deliveryCodeFor(one)}`);
        const next = await say(`${n(two)} take`);
        check('once the first is delivered the next one is his',
          repo.findOrder(one)?.status === 'delivered' &&
            repo.findOrder(two)?.driverPhone === free.phone.replace(/[^0-9]/g, ''),
          `${one} ${repo.findOrder(one)?.status}; ${next.split(nl)[0] ?? ''}`);
      }
    }
  }
}
