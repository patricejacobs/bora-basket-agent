/**
 * The checks for the one word a kitchen types to ask for an associate.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED. A Taste of Guyana's own number sending `delivery` was
 * answered "Didn't catch an order number", followed by 798 characters of
 * kitchen help - and so were `pickup`, `pick-up`, `pick up` and a bare
 * `deliver`. All five. The restaurant had said in the plainest word available
 * that it has a cooked order needing an associate, and the base asked for an
 * order number it cannot have: the meal was sold over the restaurant's own
 * telephone and has no number in this shop at all.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function kitchenOneWordChecks(section: Section, check: Check): Promise<void> {
  section('One word from a kitchen with a telephone order to send out');
  {
    const { handleOutletMessage } = await import('../staff.ts');
    const { asksForAnUplift, upliftPromptFor, asksToBook, taxiEndAt,
      wasAskedForTheLine, looksLikeTheLine, noteAskedForTheLine,
      ASKED_WINDOW_MINUTES, UPLIFT_WINDOW_HOURS } = await import('../outlet-uplift.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    // A KITCHEN WITH ITS OWN NUMBER, because that is the only way one of
    // these messages reaches the kitchen handler at all.
    //
    // BORROWED, NEVER MINTED. This section first registered a number of its
    // own on whichever restaurant came first, and broke two checks a long way
    // from here: that number is a WAITER's in another section, and the pair
    // assert a waiter's scan books for the restaurant rather than for the
    // waiter. Registering it as a kitchen's own number made the base route
    // the waiter as the kitchen. A fixture that invents an identity can
    // collide with any other section's, and the collision surfaces nowhere
    // near the cause.
    const kitchen =
      repo.listOutlets().find((o) => o.kind === 'restaurant' && o.whatsapp) ??
      repo.listOutlets().find((o) => o.whatsapp) ??
      null;
    check('a kitchen on file has its own number to be reached on',
      kitchen !== null, repo.listOutlets().map((o) => `${o.code}:${o.whatsapp || '-'}`).join(' '));
    if (!kitchen) return;
    check('a kitchen is reached through its own number',
      repo.outletByWhatsapp(kitchen.whatsapp)?.id === kitchen.id, kitchen.whatsapp);

    /* --- the three that were reported ---------------------------------- */

    for (const word of ['delivery', 'pickup', 'pick-up']) {
      const out = said(await handleOutletMessage(kitchen, word));
      check(`\`${word}\` is answered with the job it is asking about`,
        /an order to collect/.test(out), out.split(nl)[0]?.slice(0, 70));
      // THE FAULT ITSELF, named so it cannot come back quietly.
      check(`and never again with "Didn't catch an order number" (\`${word}\`)`,
        !/Didn't catch an order number/.test(out), out.slice(0, 60));
    }

    /* --- and every word of the same shape ------------------------------ */

    // Not the three that were reported. A kitchen that typed any of these and
    // got the help text would have hit exactly the same fault, and fixing
    // three of eight leaves the same bad evening waiting for somebody else.
    const shapes = ['delivery', 'deliver', 'deliver to', 'pickup', 'pick up',
                    'pick-up', 'collect', 'collection'];
    const deaf = shapes.filter((w) => !asksForAnUplift(w));
    check(`every word of that shape asks for the job (${shapes.length})`,
      deaf.length === 0, deaf.join(' | '));

    // Typed by a person at seven in the evening, not by a machine.
    const sloppy = ['Delivery', 'PICK-UP', 'delivery.', '  pickup  ', 'Pick Up', 'delivery?'];
    const missed = sloppy.filter((w) => !asksForAnUplift(w));
    check('shouted, trailing-stopped and padded all still ask',
      missed.length === 0, missed.join(' | '));

    /* --- one wording of the line, not two ------------------------------ */

    // The scan's own prompt, deliberately. Two promptings of the same line
    // would drift apart, and the one a kitchen sees would depend on whether
    // it walked to the wall.
    const typed = said(await handleOutletMessage(kitchen, 'delivery'));
    check('the word is answered with the same prompt the sticker gives',
      typed === upliftPromptFor(kitchen, true, true),
      `${typed.length} vs ${upliftPromptFor(kitchen, true, true).length}`);
    check('which names the restaurant asking',
      typed.includes(kitchen.name), typed.split(nl)[0]?.slice(0, 70));
    check('says where the associate collects from',
      typed.includes(taxiEndAt(kitchen)), taxiEndAt(kitchen));
    check('shows the one line it wants back',
      /`deliver /.test(typed) && /on one line/.test(typed), typed.slice(0, 120));
    check('and says who holds the money',
      /hands you back the meal money/.test(typed), typed.slice(-90));

    /* --- what must NOT be read as a bare word -------------------------- */

    // THE BOOKING LINE IS NOT A BARE WORD. It carries the job and is read
    // where it has always been read; catching it here would answer a kitchen
    // that had just sent everything with a request for everything.
    const line = 'deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500';
    check('the booking line is not swallowed as a bare word',
      !asksForAnUplift(line) && asksToBook(line), line.slice(0, 40));

    // A SENTENCE WITH THE WORD IN IT IS A SENTENCE. "No pickup today" is a
    // kitchen telling us something, not asking for a car.
    const talking = ['no pickup today', 'we are out of pickup trucks',
                     'delivery to Kitty please', 'is delivery working',
                     'collect the money from him'];
    const grabbed = talking.filter((w) => asksForAnUplift(w));
    check('a sentence that merely contains the word is left alone',
      grabbed.length === 0, grabbed.join(' | '));

    // AND THE OTHER KITCHEN COMMANDS ARE UNTOUCHED.
    const others = ['orders', 'help', 'pause', 'open', '7 confirm', 'ORD-00007 ready'];
    const stolen = others.filter((w) => asksForAnUplift(w));
    check('no other kitchen command is read as a request for a car',
      stolen.length === 0, stolen.join(' | '));

    /* --- the help text has to teach the word --------------------------- */

    const help = said(await handleOutletMessage(kitchen, 'help'));
    check('the kitchen help names the one-word form',
      /`delivery`/.test(help) && /`pickup`/.test(help), help.slice(0, 200));

    /* --- the word, then the line, and a job out the door --------------- */

    await handleOutletMessage(kitchen, 'pick-up');
    const done = said(await handleOutletMessage(
      kitchen,
      // A CUSTOMER OF ITS OWN. "Sharon" belongs to the waiter-scan
      // section, which finds its job by that name - and this section runs
      // first, so a Sharon booked here was the one that section read.
      `deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown, 4500${nl}2 chicken roti and a soda`,
    ));
    check('the word then the line books the delivery',
      /UPL-\d+/.test(done) && /booked/i.test(done), done.split(nl)[0]?.slice(0, 80));
    check('and the money is split out for the kitchen',
      /\$4,500/.test(done) && /\$500/.test(done) && /\$5,000/.test(done),
      done.slice(0, 200));
    check('with a code for the customer at the door',
      /delivery code is \*\d{4}\*/.test(done), done.slice(-200, -60));
    /* --- the answer needs no word in front of it ----------------------- */

    // MEASURED FAULT. A kitchen that answered the prompt with the plain line
    // was told "No order 592 for A Taste of Guyana Roti Shop & Bakery": the
    // base asked for the line, was handed it, and replied about an order
    // number that cannot exist. So the word had to be typed a SECOND time, at
    // the front of the very thing that had just been asked for.
    const plain = `592 600 1234 for Devika, 12 Lamaha Street, Queenstown, 4500${nl}2 chicken roti and a soda`;

    {
      const before = repo.allOrders().length;
      await handleOutletMessage(kitchen, 'delivery');
      check('asking opens a window for the answer',
        wasAskedForTheLine(kitchen), String(wasAskedForTheLine(kitchen)));
      const out = said(await handleOutletMessage(kitchen, plain));
      check('the plain line books, with no word in front of it',
        /UPL-\d+/.test(out) && /booked/i.test(out), out.split(nl)[0]?.slice(0, 80));
      check('and never again with "No order 592"',
        !/No order 592/.test(out), out.slice(0, 70));
      // ONE JOB, THROUGH THE ONE READER. The word is put back rather than a
      // second reader written, so there is one path to this job and one
      // figure at the gate.
      check('and it is one job, not two',
        repo.allOrders().length === before + 1,
        `${before} -> ${repo.allOrders().length}`);
      check('priced exactly as the prefixed line is',
        /\$4,500/.test(out) && /\$500/.test(out) && /\$5,000/.test(out), out.slice(0, 200));
    }

    // AND THE WINDOW STAYS OPEN, because the second order of an evening
    // should cost no more typing than the first.
    check('a booking leaves the window open for the next one',
      wasAskedForTheLine(kitchen), String(wasAskedForTheLine(kitchen)));

    /* --- what the window must NOT swallow ------------------------------ */

    // Every one of these is sent with the window OPEN, which is the only
    // state in which it could do harm.
    {
      const untouched: string[] = [];
      for (const [probe, want] of [
        // Either answer is `orders` working: a list when this kitchen has
        // jobs - which it does by now, this section having booked them - and
        // the empty line when it has none.
        ['orders', /order\(s\) for|Nothing waiting on you/i],
        ['help', /Kitchen commands/],
        ['pause', /Paused/],
        ['open', /taking orders again/],
        ['sold out NO-SUCH-SKU', /No item/],
        ['thanks', /Didn't catch an order number/],
      ] as [string, RegExp][]) {
        noteAskedForTheLine(kitchen);
        const got = said(await handleOutletMessage(kitchen, probe));
        if (!want.test(got)) untouched.push(`${probe} -> ${got.slice(0, 40)}`);
      }
      check('no kitchen command is swallowed while the window is open',
        untouched.length === 0, untouched.join(' | '));
    }

    // THE SHAPE IS THE OTHER HALF OF THE GATE, and it has to be, because the
    // window alone would make any message a job. A sentence a kitchen could
    // easily send - "customer 6001234 says he paid 4500 already" - carries
    // both a telephone and a figure and is not a job.
    {
      const notLines = [
        'customer 6001234 says he paid 4500 already',
        '7', 'ORD-00007 ready', '7 confirm', 'pause', 'orders',
        '592 600 1234', '4500', 'Sharon rang about her 4500 order',
      ];
      const grabbed = notLines.filter((w) => looksLikeTheLine(w));
      check('and a message that is not a line is not read as one',
        grabbed.length === 0, grabbed.join(' | '));
      check('while the line itself is', looksLikeTheLine(plain), plain.split(nl)[0]?.slice(0, 50));
    }

    /* --- and with no ask, a bare line is not a job --------------------- */

    // Either gate alone is unsafe. Shut the window and the same line must go
    // back to meaning nothing, or a line pasted hours later books a delivery
    // nobody asked for.
    {
      repo.noteUpliftOutlet(kitchen.whatsapp, null);
      check('the window can be shut', !wasAskedForTheLine(kitchen));
      const before = repo.allOrders().length;
      const cold = said(await handleOutletMessage(kitchen, plain));
      check('a plain line with nothing asked books nothing',
        repo.allOrders().length === before, `${before} -> ${repo.allOrders().length}`);
      check('and is not answered as though it were a job',
        !/UPL-\d+/.test(cold), cold.slice(0, 70));
    }

    // THE PREFIXED LINE NEVER NEEDED A WINDOW and still does not: it carries
    // the job in itself.
    {
      const before = repo.allOrders().length;
      const still = said(await handleOutletMessage(kitchen, `deliver ${plain}`));
      check('the word still works when it is typed, window or no window',
        /UPL-\d+/.test(still) && repo.allOrders().length === before + 1,
        still.split(nl)[0]?.slice(0, 70));
    }

    /* --- the window is short, and the prompt says so ------------------- */

    // A STRAY MESSAGE IS THE WHOLE RISK, so this closes long before the shift
    // does. The sticker scan's twelve hours would mean a line pasted at
    // eleven booking a delivery nobody asked for.
    check('the waiting window is far shorter than the sticker scan\'s',
      ASKED_WINDOW_MINUTES / 60 < UPLIFT_WINDOW_HOURS && ASKED_WINDOW_MINUTES <= 60,
      `${ASKED_WINDOW_MINUTES} minutes vs ${UPLIFT_WINDOW_HOURS} hours`);

    noteAskedForTheLine(kitchen);
    const told = said(await handleOutletMessage(kitchen, 'delivery'));
    check('the prompt says the word can be left off',
      /Leave `deliver` off/.test(told), told.slice(0, 220));
    // AND NOT TO A WAITER, who is read somewhere this window is not. A
    // promise this shop does not keep is worse than no promise.
    check('but a waiter who scanned the wall is promised no such thing',
      !/Leave `deliver` off/.test(upliftPromptFor(kitchen, true)),
      upliftPromptFor(kitchen, true).slice(0, 80));
    /* --- no job goes out with nobody to ring --------------------------- */

    // MEASURED FAULT. `deliver 12 Lamaha Street Queenstown, 4500` booked
    // UPL-00061 with NO NAME AND NO NUMBER on it. The gate asked for the
    // money and the address and never for the telephone, so an associate was
    // sent to a door with nobody to ring. If the door is locked, or the flat
    // number is wrong, or nobody is in, the job is dead and a cooked meal is
    // in a bag - and the one person who could fix it in ten seconds cannot be
    // reached.
    //
    // It is the field the job least survives without. The address can be
    // corrected by somebody standing at the door; the price is already agreed
    // with the kitchen; the number is the only way to the customer at all,
    // and the base cannot message them first either way - the kitchen
    // forwards that first message - so it has to be right at the moment of
    // booking rather than asked for afterwards.
    {
      const before = repo.allOrders().length;
      const noNumber = said(await handleOutletMessage(
        kitchen, 'deliver 12 Lamaha Street Queenstown, 4500'));
      check('a line with no customer number books nothing',
        repo.allOrders().length === before, `${before} -> ${repo.allOrders().length}`);
      check('and says which field is missing, by name',
        /I still need the customer's number/.test(noNumber), noNumber.split(nl)[0]?.slice(0, 100));
      check('while reading back what it did understand',
        /12 Lamaha Street Queenstown/.test(noNumber) && /4500/.test(noNumber),
        noNumber.split(nl)[0]?.slice(0, 100));
    }

    // WHAT IS MISSING, NAMED - not all three demanded again. A kitchen that
    // gave two of three and is told "I need the number, the address and what
    // the meal costs" has to work out which one it left out, with a bag going
    // cold on the counter.
    {
      const cases: [string, RegExp][] = [
        ['deliver 592 600 1234', /still need the address and what the meal costs/],
        ['deliver 592 600 1234, 12 Lamaha Street Queenstown', /still need what the meal costs/],
        ['deliver 12 Lamaha Street Queenstown, 4500', /still need the customer's number/],
      ];
      const wrong: string[] = [];
      for (const [line, want] of cases) {
        const got = said(await handleOutletMessage(kitchen, line));
        if (!want.test(got)) wrong.push(`${line.slice(8, 40)} -> ${got.split(nl)[0]?.slice(0, 50)}`);
      }
      check('every partial line is told exactly what it lacks',
        wrong.length === 0, wrong.join(' | '));
    }

    // A TELEPHONE NUMBER HAS A CEILING. E.164 stops at fifteen digits, so a
    // longer field is a line somebody forgot the commas in. Without it,
    // `592 600 1234 12 Lamaha Street Queenstown 4500` as one field was read
    // back as "I have the number *592 600 1234 12 Lamaha Street Queenstown
    // 4500*" - nonsense, said confidently.
    {
      const run = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 12 Lamaha Street Queenstown 4500'));
      check('a run-together line is not read back as a telephone number',
        !/the number \*592 600 1234 12/.test(run), run.split(nl)[0]?.slice(0, 90));
      check('and it is still not booked', /still need/.test(run), run.split(nl)[0]?.slice(0, 90));
      check('the shape test agrees there is no number in it',
        !looksLikeTheLine('592 600 1234 12 Lamaha Street Queenstown 4500, 4500'),
        'sixteen digits in one field is not a telephone');
    }

    // AND THE WHOLE LINE STILL BOOKS, which is the thing none of this may
    // break.
    {
      const before = repo.allOrders().length;
      const good = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown, 4500'));
      check('the complete line books exactly as it always did',
        /UPL-\d+/.test(good) && repo.allOrders().length === before + 1,
        good.split(nl)[0]?.slice(0, 70));
      const job = repo.allOrders().at(-1);
      check('and the associate has a number to ring',
        String(job?.recipientPhone ?? '').replace(/[^0-9]/gu, '').length >= 7,
        String(job?.recipientPhone));
      check('which is the customer\'s and not the kitchen\'s',
        String(job?.recipientPhone ?? '').replace(/[^0-9]/gu, '') !== kitchen.whatsapp,
        `${String(job?.recipientPhone)} vs ${kitchen.whatsapp}`);
    }
  }
}
