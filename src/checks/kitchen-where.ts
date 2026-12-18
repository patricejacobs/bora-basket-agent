/**
 * The checks for a kitchen asking where its delivery has got to.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED, with a $500 delivery of this kitchen's on the road: the
 * four digits it had forwarded, the order number, the order number inside a
 * question, and the plain question all answered "I did not catch a number in
 * that. Who is it for, and what is their number?" - a cook with a customer on
 * the telephone was asked to book ANOTHER delivery. And `orders`, the one
 * command that does answer, said "Nothing waiting on you right now 🎉",
 * because it took twenty rows off the dispatcher's global queue before
 * filtering by outlet and they were all older taxis.
 *
 * These checks take every one of those roads, and the two that must stay shut:
 * four digits belonging to nobody, and another outlet's order number.
 */

import * as repo from '../db/repo.ts';
import { db } from '../db/index.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function kitchenWhereChecks(section: Section, check: Check): Promise<void> {
  section('A kitchen asking where its delivery has got to');
  {
    const { handleOutletMessage, handleDriverMessage } = await import('../staff.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    const kitchen = repo.listOutlets('restaurant').find((o) => o.whatsapp);
    const free = repo.listAssociates()[0];
    check('there is a kitchen and an associate for this', Boolean(kitchen) && Boolean(free),
      `${JSON.stringify(kitchen?.name ?? null)} / ${JSON.stringify(free?.phone ?? null)}`);

    // EMPTY HANDS, for the same reason `one-at-a-time.ts` needs them.
    //
    // Measured when this was left out: the cap - correctly - refused this
    // associate the job, so it never went on the road, and three checks
    // expecting "on the way" failed while reporting "Nobody has taken it yet".
    // I read that as four digits colliding between two orders. It was not: the
    // order named in every answer WAS the one booked. The lesson is the one
    // this suite keeps teaching - a premise left unstated is read as a result.
    if (free) {
      db.prepare(
        `UPDATE orders SET driver_phone = '', driver_name = '', driver_vehicle = ''
          WHERE driver_phone = ?
            AND status NOT IN ('delivered','cancelled','returned')`,
      ).run(free.phone.replace(/[^0-9]/g, ''));
    }

    if (kitchen && free) {
      check('the associate under test starts with empty hands',
        repo.openJobsFor(free.phone).length === 0,
        repo.openJobsFor(free.phone).map((o) => o.orderNo).join(', '));

      const ask = async (t: string): Promise<string> => {
        repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'x');
        return said((await handleOutletMessage(kitchen, t)) as unknown[]);
      };

      // THE QUESTION IS ANSWERED AS A QUESTION, whatever this kitchen has out.
      //
      // The first write of this check assumed an empty kitchen and failed with
      // "*20 of yours are still out*" - the seeded book has this restaurant
      // busy, which is the normal case and not a problem. What matters is that
      // the question is never turned back into a booking.
      const before = await ask('where is my delivery?');
      const busy = repo.liveOrdersForOutlet(kitchen.id).length;
      check('the question is answered as a question, not turned into a booking',
        !/Who is it for/.test(before) &&
          (busy === 0
            ? /Nothing of yours is out right now/.test(before)
            : /UPL-|ORD-/.test(before)),
        `${busy} out — ${before.split(nl)[0] ?? before}`);

      const booked = await ask('deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown');
      await new Promise((r) => setTimeout(r, 250));
      const no = booked.match(/UPL-\d{5}/)?.[0] ?? '';
      check('a delivery was booked to ask about', Boolean(no), booked.split(nl)[0] ?? booked);

      if (no) {
        const code = repo.deliveryCodeFor(no);
        const n = String(Number(no.replace(/[^0-9]/g, '')));
        check('and it has four digits the kitchen can quote', /^\d{4}$/.test(code), code);

        // WAITING. The honest answer is that nobody has it yet.
        const waiting = await ask('where is my delivery?');
        check('before anybody takes it, the cook is told exactly that',
          /Nobody has taken it yet/.test(waiting) && waiting.includes(no),
          waiting.split(nl)[1] ?? waiting);

        await handleDriverMessage(`${n} take`, free.phone);
        await handleDriverMessage(`${n} on the way`, free.phone);

        // THE FOUR DIGITS, which is the road that was fully shut.
        //
        // Both outcomes are checked because both are correct conduct: one
        // order holding those digits is answered, and two of them - possible,
        // since the digits are random and a busy kitchen has many out - must
        // be said out loud rather than guessed between. NOT a fault anybody
        // has observed: I claimed it was, off this very check failing for an
        // unrelated reason, and the claim was wrong.
        const sharing = repo.outletOrdersByCode(kitchen.id, code);
        const byCode = await ask(code);
        check('four digits are never answered as if they were unique when they are not',
          sharing.length > 1
            ? new RegExp(`${sharing.length} of yours are holding`).test(byCode) &&
                sharing.every((o) => byCode.includes(o.orderNo))
            : byCode.includes(no) && /on the way/i.test(byCode),
          `${sharing.length} order(s) hold ${code} — ${byCode.split(nl)[0] ?? byCode}`);
        check('and either way it is not turned into a booking',
          !/Who is it for/.test(byCode), byCode.split(nl)[0] ?? byCode);

        // THE ORDER NUMBER, which IS unique - so the whole answer is read here.
        const byNumber = await ask(`where is ${no}?`);
        check('an order number inside a question names that very order',
          byNumber.includes(no) && /on the way/i.test(byNumber), byNumber.split(nl)[0] ?? byNumber);
        check('and names who has it, so the cook can say so on the telephone',
          byNumber.includes(free.name), byNumber.split(nl)[1] ?? byNumber);
        check('and what is owed at the door',
          /at the door for the delivery/.test(byNumber), byNumber);

        // AND THE QUESTION WITH NOTHING IN IT, which is how a cook asks. On a
        // busy kitchen that is a list, and this order has to be in it.
        const byWords = await ask('how far is the delivery?');
        check('the bare question reaches this order too',
          byWords.includes(no), byWords.split(nl)[0] ?? byWords);

        // AND A DISPATCHER'S STAGE NAME IS NOT READ BACK AT A KITCHEN.
        check('a telephoned-in job is not labelled "not yet confirmed" at the kitchen',
          !/not yet confirmed/.test(byNumber), byNumber.split(nl)[0] ?? byNumber);

        // `orders` FINDING ITS OWN WORK, which the global queue hid.
        const list = await ask('orders');
        check('`orders` now finds the kitchen\'s own delivery',
          list.includes(no) && !/Nothing waiting on you/.test(list),
          list.split(nl)[0] ?? list);

        // THE DOORS THAT STAY SHUT.
        const nobody = await ask('where is 1111?');
        check('four digits belonging to nobody are refused without hinting',
          /nothing of yours/i.test(nobody) && !/UPL-/.test(nobody), nobody.split(nl)[0] ?? nobody);

        const other = repo
          .allOrders()
          .find((o) => o.outlet !== null && o.outlet.id !== kitchen.id);
        if (other) {
          const probed = await ask(`where is ${other.orderNo}?`);
          check('and another outlet\'s order number tells this kitchen nothing about it',
            !probed.includes(other.orderNo) || /nothing of yours/i.test(probed),
            probed.split(nl)[0] ?? probed);
        }
      }
    }
  }
}
