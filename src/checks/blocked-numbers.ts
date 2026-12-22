/**
 * The checks for three undelivered jobs in a row stopping a number.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED BEFORE THIS. An associate standing at an empty gate could
 * already report it — `7 nobody there` has parsed to the `returned` status with
 * `nobody_there` written against the order since long before this — and the
 * customer was already told, in four languages, that their order came back with
 * nobody at the door. None of it was ever counted. On the live base: of 110
 * orders, not one had ever been marked returned, and a number could have
 * emptied a door ten times with the eleventh booking treated like a first
 * customer's.
 *
 * THE ONE THING THESE CHECKS EXIST TO PREVENT is a number blocked for somebody
 * else's doing. A kitchen that sells out, a staff member who cancels, a parcel
 * refused at a door on a bad code — none of those is the customer, and each one
 * has a check below holding it out of the count.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function blockedNumberChecks(section: Section, check: Check): Promise<void> {
  section('Three undelivered in a row stops the number');
  {
    const { standing, bookingRefusal, warningNote, shouldWarn, isOurOwn } = await import(
      '../blocked-numbers.ts'
    );
    const { config } = await import('../config.ts');
    const { db } = await import('../db/index.ts');

    const limit = config.noShow.limit;
    check('the shop stops at three in a row', limit === 3, String(limit));
    check('and warns at two', config.noShow.warnAfter === 2, String(config.noShow.warnAfter));

    /* --- a number with a run of three --------------------------------- */

    // Written straight into the orders, because that is what the rule reads.
    // A job's own ending is tested elsewhere; what is under test here is the
    // arithmetic over a number's history.
    const prankster = '5926140001';
    let madeUp = 0;
    const give = (status: string, reason = '', by = ''): string => {
      madeUp += 1;
      const no = `TST-${prankster.slice(-4)}-${madeUp}`;
      db.prepare(
        `INSERT INTO orders (order_no, phone, customer_name, address, subtotal, delivery_fee,
                             total, payment_method, status, return_reason, cancelled_by, created_at)
         VALUES (?, ?, 'Test', 'Kitty', 0, 0, 0, 'cash_on_delivery', ?, ?, ?, ?)`,
      ).run(no, prankster, status, reason, by, new Date().toISOString());
      return no;
    };

    db.prepare(`DELETE FROM orders WHERE phone = ?`).run(prankster);
    repo.setBlocked(prankster, '');

    check('a number with nothing against it may book',
      standing(prankster).mayBook && bookingRefusal(prankster) === '',
      JSON.stringify(standing(prankster)));

    const one = give('returned', 'nobody_there');
    check('one empty door is not a pattern, and does not stop anybody',
      standing(prankster).run === 1 && standing(prankster).mayBook,
      JSON.stringify(standing(prankster).why));
    check('and nothing is said to them about it yet',
      !shouldWarn(prankster) && warningNote(prankster) === '');

    const two = give('cancelled', '', 'customer');
    check('their own cancellation counts towards the run',
      standing(prankster).run === 2, JSON.stringify(standing(prankster).jobs));
    check('two is where they are warned, and still allowed to book',
      shouldWarn(prankster) && standing(prankster).mayBook && /be at the door/i.test(warningNote(prankster)),
      warningNote(prankster).slice(0, 80));

    const three = give('returned', 'nobody_there');
    const now = standing(prankster);
    check('three in a row stops the number',
      now.run === 3 && !now.mayBook, JSON.stringify(now).slice(0, 120));
    check('and the three jobs are named, newest first',
      now.jobs.join(',') === [three, two, one].join(','), now.jobs.join(','));
    check('the refusal tells the model to send them to a person',
      /somebody to clear the number/i.test(bookingRefusal(prankster)),
      bookingRefusal(prankster).slice(0, 90));
    check('and forbids it overriding the block itself',
      /cannot/i.test(bookingRefusal(prankster)), bookingRefusal(prankster).slice(-60));

    /* --- and it is LISTED, not merely refused -------------------------- */

    // The rule says blocked *and listed for review*. A block nobody can see is
    // a customer lost in silence.
    repo.blockIfRunIsUp(prankster);
    const listed = repo.blockedNumbers().find((b) => b.phone === prankster);
    check('the block is written down, so staff can see it',
      Boolean(listed), JSON.stringify(listed));
    check('with the job numbers beside it as evidence',
      (listed?.reason ?? '').includes(three) && (listed?.reason ?? '').includes(one),
      listed?.reason);
    check('and marked for review',
      /for review/i.test(listed?.reason ?? ''), listed?.reason);

    /* --- a person clearing it means a clean slate ---------------------- */

    // MEASURED, and it was wrong the first time: the run is counted from the
    // orders, so a number a staff member had just cleared still carried three
    // undelivered jobs behind it and the very next failure stopped it again.
    // That is no clean slate, and it would have been felt hardest by the
    // customer who was caught unfairly to begin with.
    repo.setBlocked(prankster, '');
    const cleared = standing(prankster);
    check('clearing a number by hand wipes the run behind it',
      cleared.run === 0 && cleared.mayBook, JSON.stringify(cleared).slice(0, 110));
    check('so it has three fresh chances, not one',
      repo.blockIfRunIsUp(prankster) === '', repo.blockReason(prankster));

    /* --- one delivered job clears the run ------------------------------ */

    give('delivered');
    repo.setBlocked(prankster, '');
    const after = standing(prankster);
    check('a delivered job ends the run and the number starts clean',
      after.run === 0 && after.mayBook, JSON.stringify(after).slice(0, 110));

    // AND THE OLDER FAILURES ARE NOT FORGOTTEN, only no longer consecutive:
    // the lifetime figure staff read beside a number still holds them.
    check('though the empty doors are still on the record for staff to read',
      repo.noShowCount(prankster) === 2, String(repo.noShowCount(prankster)));

    /* --- WHAT MUST NEVER BLOCK A CUSTOMER ------------------------------ */

    const unlucky = '5926140002';
    db.prepare(`DELETE FROM orders WHERE phone = ?`).run(unlucky);
    repo.setBlocked(unlucky, '');
    const giveTo = (phone: string, status: string, reason = '', by = ''): void => {
      madeUp += 1;
      db.prepare(
        `INSERT INTO orders (order_no, phone, customer_name, address, subtotal, delivery_fee,
                             total, payment_method, status, return_reason, cancelled_by, created_at)
         VALUES (?, ?, 'Test', 'Kitty', 0, 0, 0, 'cash_on_delivery', ?, ?, ?, ?)`,
      ).run(`TST-U-${madeUp}`, phone, status, reason, by, new Date().toISOString());
    };

    // Three cancellations in a row, every one of them the KITCHEN selling out.
    giveTo(unlucky, 'cancelled', '', 'outlet');
    giveTo(unlucky, 'cancelled', '', 'outlet');
    giveTo(unlucky, 'cancelled', '', 'outlet');
    check('a kitchen selling out three times never blocks the customer',
      standing(unlucky).run === 0 && standing(unlucky).mayBook,
      JSON.stringify(standing(unlucky)).slice(0, 110));

    giveTo(unlucky, 'cancelled', '', 'staff');
    giveTo(unlucky, 'cancelled', '', 'staff');
    giveTo(unlucky, 'cancelled', '', 'staff');
    check('nor does the shop cancelling its own orders',
      standing(unlucky).run === 0, JSON.stringify(standing(unlucky).jobs));

    giveTo(unlucky, 'returned', 'wrong_code');
    giveTo(unlucky, 'returned', 'wrong_code');
    giveTo(unlucky, 'returned', 'wrong_code');
    check('nor a parcel turned away on a bad code, which may be our own wrong door',
      standing(unlucky).run === 0, JSON.stringify(standing(unlucky).jobs));

    giveTo(unlucky, 'pending');
    giveTo(unlucky, 'on_the_way');
    giveTo(unlucky, 'ready');
    check('and a job still in flight is not an outcome to be judged',
      standing(unlucky).run === 0 && standing(unlucky).mayBook,
      JSON.stringify(standing(unlucky)).slice(0, 110));

    /* --- the shop's own people are never stopped ----------------------- */

    // 29 of the 110 orders on the live base are cancellations from the
    // administrator's own number, testing the agent. A rule that counted those
    // would have locked the owner out of their own shop.
    const ours = repo.listAssociates().find((a) => repo.isActiveAssociate(a.phone))?.phone ?? '';
    if (ours) {
      db.prepare(`DELETE FROM orders WHERE phone = ?`).run(ours);
      for (let i = 0; i < 5; i += 1) giveTo(ours, 'cancelled', '', 'customer');
      check('an associate testing the base five times over is never blocked',
        isOurOwn(ours) && standing(ours).mayBook && bookingRefusal(ours) === '',
        `${ours}: ${JSON.stringify(standing(ours)).slice(0, 90)}`);
      check('and the base refuses to write a block against one of its own',
        repo.blockIfRunIsUp(ours) === '' && repo.blockReason(ours) === '',
        repo.blockReason(ours));
      db.prepare(`DELETE FROM orders WHERE phone = ?`).run(ours);
    } else {
      check('an associate is on the roster to test the exemption with', false, 'none');
    }

    /* --- a block put on by hand ---------------------------------------- */

    const byHand = '5926140003';
    repo.setBlocked(byHand, 'ringing the kitchen for fun');
    check('staff can stop a number themselves, with their reason on file',
      !standing(byHand).mayBook && repo.blockReason(byHand) === 'ringing the kitchen for fun',
      repo.blockReason(byHand));
    check('and the customer is not told why',
      !/fun/i.test(bookingRefusal(byHand)) && /do not say why/i.test(bookingRefusal(byHand)),
      bookingRefusal(byHand).slice(0, 80));
    repo.setBlocked(byHand, '');
    check('and a person can lift it again',
      standing(byHand).mayBook && repo.blockReason(byHand) === '');

    /* --- tidy up ------------------------------------------------------- */

    db.prepare(`DELETE FROM orders WHERE phone IN (?, ?)`).run(prankster, unlucky);
    for (const p of [prankster, unlucky, byHand]) repo.setBlocked(p, '');
  }
}
