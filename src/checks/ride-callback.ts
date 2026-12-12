/**
 * The checks for a ride's callback — the message that goes out when a car
 * comes free for somebody the shop had to turn away.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS REPORTED. Nobody was on the road, so the base held a trip from
 * Kitty to Diamond. A car came back and the passenger was asked "there is a
 * car on the road now — Kitty to Diamond, still on?" with Yes and Not now. He
 * tapped Yes. ONLY THEN was he shown $1,800 with Book it, Change destination
 * and Cancel. Two messages and two taps to answer one question, and the first
 * question could not honestly be answered at all: "still on?" at a figure
 * nobody has quoted is not a thing a person can agree to.
 *
 * So the fare goes with the news. Book it is the yes, Cancel is the no, and
 * Change destination is the answer the two-button version had no room for -
 * which is the commonest one, because somebody who balks at a figure usually
 * wants a nearer destination rather than no taxi at all.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function rideCallbackChecks(section: Section, check: Check): Promise<void> {
  section('A car comes free, and the fare comes with the news');
  {
    const { callbackMessage, recordTurnedAway, WAIT_GO } = await import('../waiting-list.ts');
    const { handlePick } = await import('../place-picker.ts');
    const { executeTool } = await import('../agent/tools.ts');
    const nl = String.fromCharCode(10);
    const textOf = (m: unknown): string => String((m as { text?: string } | undefined)?.text ?? '');
    const titles = (m: unknown): string =>
      ((m as { buttons?: { title?: string }[] }).buttons ?? []).map((b) => b.title).join('|');

    // A ROAD WITH SOMEBODY ON IT, put back exactly as found. The rest of the
    // suite assumes the shop can deliver.
    // ONE CAR AND ONLY ONE, so "the car has gone" below can actually be
    // true. Whoever else the suite left out there is put back at the end.
    const wereOut = repo.associateNumbers().filter((p) => repo.isOnDuty(p));
    for (const p of wereOut) repo.setDuty(p, false);
    const CAR = '5926100901';
    repo.upsertAssociate({ phone: CAR, name: 'Callback Car', vehicle: 'PAA 9', active: true });

    // THE FIXTURE LEAVES BEHIND WHAT THE CALLBACK IS SUPPOSED TO SUPPLY, and
    // that is the whole point of writing it this way.
    //
    // Caught by a sabotage. It used to set the service to taxi and leave it
    // there, so "and the service with it" below was reading the fixture's own
    // setting: deleting the line the check exists for changed nothing it
    // could see, and the sabotage walked straight past. A check that passes
    // on its own setup is worse than no check, because it reports cover that
    // is not there.
    //
    // Cleared instead, which is also the real case the line exists for:
    // somebody refused a car at eleven whose conversation then ended, met by
    // a callback at noon. The row holds the trip; nothing else does.
    const held = (phone: string, from: string, to: string): repo.WaitingCustomer => {
      repo.chooseLanguage(phone, 'en');
      repo.saveCustomer(phone, { name: 'Sharon Ally', contactPhone: phone });
      repo.setService(phone, 'taxi');
      recordTurnedAway(phone, 'taxi', `${from} to ${to}`, JSON.stringify({ from, to }));
      // AFTER the row is written, so `book_taxi`'s own service gate is not
      // what is being tested here - only what the callback puts back.
      repo.setService(phone, null);
      repo.clearTaxiPicks(phone);
      repo.clearParcelDraft(phone);
      return repo.waitingRow(phone)!;
    };

    // ---- 1. One message, carrying the figure. ----
    repo.setDuty(CAR, true);
    const sharon = '5926004701';
    const one = callbackMessage(held(sharon, 'Kitty', 'Diamond'), 'en');
    check('the news and the fare arrive together',
      /car on the road now/.test(textOf(one)) && /\$1,800/.test(textOf(one)),
      textOf(one).replace(nl, ' / ').slice(0, 120));
    check('with both ends read back so nobody has to remember them',
      /\*Kitty\* to \*Diamond\*/.test(textOf(one)), textOf(one).slice(0, 80));
    check('and who the money goes to',
      /payable to the chauffeur/i.test(textOf(one)), textOf(one).slice(0, 160));
    check('three answers, not two',
      titles(one) === 'Book it|Change destination|Cancel', titles(one));
    check('and never the old question, which could not be answered honestly',
      !/still on/i.test(textOf(one)), textOf(one).slice(0, 80));

    // ---- 2. What the tap will need, written down before it goes out. ----
    check('the trip is on the slate, so the tap has one to book',
      repo.taxiPicks(sharon).from === 'Kitty' && repo.taxiPicks(sharon).to === 'Diamond',
      JSON.stringify(repo.taxiPicks(sharon)));
    check('and the service with it, which was not set before the callback ran',
      repo.getService(sharon) === 'taxi', String(repo.getService(sharon)));
    // THE HINGE. `book_taxi` books only a figure this passenger has SEEN.
    // Show one without recording it and the tap puts the same figure up a
    // second time - which is the exact fault this was written to remove,
    // reappearing at the other end.
    check('and the figure is recorded as seen, or the tap would quote it again',
      repo.taxiFareShown(sharon) === 1800, String(repo.taxiFareShown(sharon)));

    // ---- 3. Book it books, once, with no second price. ----
    const tapped = handlePick(sharon, 'pick:fare:book', 'en') as { kind?: string; note?: string };
    check('Book it is read as the fare being agreed', tapped?.kind === 'note',
      String(tapped?.kind));
    check('and the agent is told not to quote it again',
      /Do not quote the fare again/.test(tapped?.note ?? ''), tapped?.note?.slice(0, 60));
    const ctx = { phone: sharon, outbound: [] as unknown[] };
    const done = JSON.parse(
      executeTool(
        'book_taxi',
        { pickup_address: 'Kitty', destination_address: 'Diamond', fare_confirmed: true },
        ctx as never,
      ),
    ) as { booked?: boolean; fare?: string; error?: string };
    check('the car is booked at the figure that was shown',
      done.booked === true && done.fare === '$1,800',
      JSON.stringify({ booked: done.booked, fare: done.fare, error: done.error?.slice(0, 60) }));
    check('and the price does not go up a second time',
      !ctx.outbound.some((o) => /Your fare is/i.test(textOf(o))),
      ctx.outbound.map((o) => textOf(o).slice(0, 40)).join(' | '));
    check('they are off the list', repo.waitingRow(sharon) === null,
      JSON.stringify(repo.waitingRow(sharon)));

    // ---- 4. Change destination keeps the pickup. ----
    const reeaz = '5926004702';
    callbackMessage(held(reeaz, 'Kitty', 'Diamond'), 'en');
    const changed = handlePick(reeaz, 'pick:fare:change', 'en') as { outbound?: unknown[] };
    check('Change destination asks only where they are going',
      /where are you going/i.test(textOf((changed.outbound ?? [])[0])),
      textOf((changed.outbound ?? [])[0]).slice(0, 60));
    check('and leaves the pickup where it was',
      repo.taxiPicks(reeaz).from === 'Kitty' && repo.taxiPicks(reeaz).to === '',
      JSON.stringify(repo.taxiPicks(reeaz)));

    // ---- 5. Cancel. ----
    const ann = '5926004703';
    callbackMessage(held(ann, 'Kitty', 'Diamond'), 'en');
    const off = handlePick(ann, 'pick:fare:cancel', 'en') as {
      kind?: string;
      outbound?: unknown[];
    };
    check('Cancel books nothing and says so without blame',
      off?.kind === 'cancelled' && /nothing has been booked/i.test(textOf((off.outbound ?? [])[0])),
      textOf((off.outbound ?? [])[0]).slice(0, 70));

    // ---- 6. The car gone between the message and the tap. ----
    //
    // The one thing the old two-step bought. It had to move onto Book it when
    // the fare moved into the first message, and `book_taxi` refusing is not
    // enough on its own: the model would be left to word it, and the sentence
    // somebody is owed here is not "nobody is on duty" - they were promised a
    // car thirty seconds ago.
    const shawn = '5926004704';
    callbackMessage(held(shawn, 'Kitty', 'Diamond'), 'en');
    repo.setDuty(CAR, false);
    const vanished = handlePick(shawn, 'pick:fare:book', 'en') as { outbound?: unknown[] };
    check('a car that has gone by the time they tap is said so, kindly',
      /just been taken/i.test(textOf((vanished.outbound ?? [])[0])),
      textOf((vanished.outbound ?? [])[0]).slice(0, 80));
    check('and they keep their place rather than being dropped',
      repo.waitingRow(shawn) !== null, JSON.stringify(repo.waitingRow(shawn)));
    check('with both ends still held, so the next car can be offered the same trip',
      JSON.parse(repo.waitingRow(shawn)?.payload || '{}').from === 'Kitty' &&
        JSON.parse(repo.waitingRow(shawn)?.payload || '{}').to === 'Diamond',
      repo.waitingRow(shawn)?.payload);
    check('and waiting to be told again rather than counted as told',
      repo.waitingRow(shawn)?.toldAt === '', repo.waitingRow(shawn)?.toldAt);
    repo.setDuty(CAR, true);

    // ---- 7. A trip the tariff cannot place. ----
    const odd = '5926004705';
    const noFigure = callbackMessage(held(odd, 'Somebody\u2019s Camp', 'Diamond'), 'en');
    check('a trip with no figure still gets the news and the three answers',
      /car on the road now/.test(textOf(noFigure)) &&
        titles(noFigure) === 'Book it|Change destination|Cancel',
      titles(noFigure));
    check('and says the chauffeur will agree it, rather than inventing one',
      /agree the fare with you/i.test(textOf(noFigure)) && !/\$/.test(textOf(noFigure)),
      textOf(noFigure).slice(0, 160));
    check('with no figure recorded as seen', repo.taxiFareShown(odd) < 0,
      String(repo.taxiFareShown(odd)));

    // ---- 8. Not over the top of something else they are doing. ----
    //
    // The callback writes the service down, and `setService` forgets the
    // positions on a real change - right when a customer changes service
    // themselves, wrong for a message the SHOP sends hours later. A
    // half-built parcel would be wiped by a taxi callback about a trip its
    // owner asked for before lunch.
    const busy = '5926004706';
    const row = held(busy, 'Kitty', 'Diamond');
    repo.setService(busy, 'parcel');
    repo.addParcelPin(busy, { latitude: 6.81, longitude: -58.15, label: 'Kitty' }, 'pickup');
    const careful = callbackMessage(row, 'en');
    check('somebody half way through a parcel gets the old question instead',
      /still on/i.test(textOf(careful)), textOf(careful).replace(nl, ' / ').slice(0, 90));
    check('and their parcel is still there afterwards',
      repo.getParcelDraft(busy).pickup !== null,
      JSON.stringify(repo.getParcelDraft(busy).pickup));
    check('and they are still on the parcel, not moved onto a taxi',
      repo.getService(busy) === 'parcel', String(repo.getService(busy)));

    // ---- 9. A delivery is untouched: its charge was agreed at the gate. ----
    const shopper = '5926004707';
    repo.chooseLanguage(shopper, 'en');
    repo.setService(shopper, 'grocery');
    recordTurnedAway(shopper, 'grocery', '2 chicken curry, $500 delivery');
    const basket = callbackMessage(repo.waitingRow(shopper)!, 'en');
    check('a delivery still asks whether to place it',
      /Shall I place it/i.test(textOf(basket)) && /Place it\|/.test(titles(basket)),
      `${titles(basket)} :: ${textOf(basket).replace(nl, ' / ').slice(0, 60)}`);
    repo.clearWaiting(shopper);

    // ---- 9b. A row that knows only half the trip. ----
    //
    // Caught by a sabotage: loosening the two ends to "either end" cost
    // nothing, because no check ever handed it a row with one. A trip the
    // base knows half of cannot be priced, and a fare message with one end
    // missing would be read out to somebody as though it were their trip.
    const halfRow = '5926004709';
    repo.chooseLanguage(halfRow, 'en');
    repo.setService(halfRow, 'taxi');
    repo.clearTaxiPicks(halfRow);
    repo.noteWaiting(halfRow, 'taxi', 'Kitty to somewhere', JSON.stringify({ from: 'Kitty' }));
    const onlyHalf = callbackMessage(repo.waitingRow(halfRow)!, 'en');
    check('a row that knows only one end is not priced as a whole trip',
      !/\$/.test(textOf(onlyHalf)) && /still on/i.test(textOf(onlyHalf)),
      textOf(onlyHalf).replace(nl, ' / ').slice(0, 90));
    check('and nothing is written onto the slate from it',
      repo.taxiPicks(halfRow).from === '' && repo.taxiPicks(halfRow).to === '',
      JSON.stringify(repo.taxiPicks(halfRow)));
    check('nor any figure recorded as seen', repo.taxiFareShown(halfRow) < 0,
      String(repo.taxiFareShown(halfRow)));
    repo.clearWaiting(halfRow);

    // ---- 10. A row written before any of this still works. ----
    const older = '5926004708';
    repo.chooseLanguage(older, 'en');
    repo.setService(older, 'taxi');
    repo.clearTaxiPicks(older);
    repo.noteWaiting(older, 'taxi', 'Kitty to Diamond');
    const legacy = callbackMessage(repo.waitingRow(older)!, 'en');
    check('a row with no ends kept falls back to the question it can answer',
      /still on/i.test(textOf(legacy)) && titles(legacy).includes('Yes, send it'),
      titles(legacy));
    check('and writes nothing onto the slate it could not rebuild',
      repo.taxiPicks(older).from === '' && repo.taxiPicks(older).to === '',
      JSON.stringify(repo.taxiPicks(older)));
    check('the old answers still survive the channel on it', WAIT_GO === 'wait:go', WAIT_GO);
    repo.clearWaiting(older);

    /* --- 11. a shopper waiting on groceries who books a taxi ----------- */

    // CAUGHT BY A SABOTAGE, which is the only reason this is here.
    //
    // A booked ride clears the waiting row, and it is deliberately only a
    // RIDE's row: the list holds one row a phone, so clearing whatever is
    // there would quietly drop a shopper off it for the unrelated act of
    // booking a taxi. They would never hear about the basket again - no
    // message, no error, and nothing to tell them the shop had stopped
    // looking.
    //
    // That guard shipped with nothing to hold it in place. Removing the
    // condition drew ZERO failures: every check here books a taxi for
    // somebody whose row is a taxi's, so clearing the row unconditionally
    // looked identical to clearing it carefully. The behaviour was asserted
    // and the guard around it was not.
    {
      const shopper = '5926004710';
      repo.chooseLanguage(shopper, 'en');
      repo.saveCustomer(shopper, { name: 'Ann Persaud', contactPhone: shopper });
      // On the list for a DELIVERY, which is the thing that must survive.
      recordTurnedAway(shopper, 'grocery', '2 items, $5,500, delivery to Diamond');
      check('a shopper is on the list for their groceries',
        repo.waitingRow(shopper)?.service === 'grocery',
        JSON.stringify(repo.waitingRow(shopper)));

      // And in the meantime they want a car, which has nothing to do with it.
      repo.setService(shopper, 'taxi');
      repo.clearTaxiPicks(shopper);
      const ctx2 = { phone: shopper, outbound: [] as unknown[] };
      // THE FARE GATE FIRST. A car is booked only at a figure this passenger
      // has been shown, so the first call quotes it and the second agrees it.
      // Asking once and expecting a booking reads the quote as a failure.
      executeTool(
        'book_taxi',
        { pickup_address: 'Kitty', destination_address: 'Diamond' },
        ctx2 as never,
      );
      const ride = JSON.parse(
        executeTool(
          'book_taxi',
          { pickup_address: 'Kitty', destination_address: 'Diamond', fare_confirmed: true },
          ctx2 as never,
        ),
      ) as { booked?: boolean; error?: string };
      check('and the car is booked',
        ride.booked === true, JSON.stringify({ booked: ride.booked, error: ride.error?.slice(0, 50) }));

      // THE WHOLE POINT.
      check('their groceries are still on the waiting list afterwards',
        repo.waitingRow(shopper) !== null, JSON.stringify(repo.waitingRow(shopper)));
      check('and still the delivery they were waiting for, untouched',
        repo.waitingRow(shopper)?.service === 'grocery' &&
          repo.waitingRow(shopper)?.summary === '2 items, $5,500, delivery to Diamond',
        JSON.stringify(repo.waitingRow(shopper)));
      check('and still waiting to be told, not counted as told',
        repo.waitingRow(shopper)?.toldAt === '', repo.waitingRow(shopper)?.toldAt);
      repo.clearWaiting(shopper);
    }

    // Put the road back.
    for (const p of [sharon, reeaz, ann, shawn, odd, busy]) repo.clearWaiting(p);
    repo.setDuty(CAR, false);
    repo.upsertAssociate({ phone: CAR, name: 'Callback Car', vehicle: 'PAA 9', active: false });
    for (const p of wereOut) repo.setDuty(p, true);
    check('the road is as it was', repo.anyoneOnDuty() === (wereOut.length > 0),
      `${repo.anyoneOnDuty()} vs ${wereOut.length}`);
  }
}
