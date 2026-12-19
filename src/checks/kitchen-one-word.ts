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
      wasAskedForTheLine, looksLikeTheLine, noteAskedForTheLine, upliftQuestion, upliftDraftFor, openingLine, againLine,
      ASKED_WINDOW_MINUTES, UPLIFT_WINDOW_HOURS } = await import('../outlet-uplift.ts');
    const { greetingForTheHour, dayAtTheShop } = await import('../config.ts');
    const nl = String.fromCharCode(10);
    const said = (out: unknown[]): string =>
      out.map((o) => (o as { text?: string }).text ?? '').join(nl);

    // EVERY MESSAGE THAT ACTUALLY LEAVES, read from the send path itself.
    //
    // A sabotage pass cut the send out of five different places tonight and
    // this suite reported nothing wrong, because the checks all read the
    // SENTENCE each one builds and nothing watched it go anywhere. A message
    // written and never sent is a cook standing over a cold bag.
    //
    // With no credentials every outbound message is logged before being
    // dropped, which is the one place that sees all of them - including the
    // ones no reply carries back.
    const watching = async (
      run: () => Promise<unknown>,
    ): Promise<{ to: string; body: string }[]> => {
      const went: { to: string; body: string }[] = [];
      const realWarn = console.warn;
      console.warn = (...a: unknown[]): void => {
        const line = a.map((x) => String(x)).join(' ');
        const at = line.indexOf('dropping outbound message:');
        if (at < 0) return;
        try {
          const q = JSON.parse(line.slice(at + 26).trim()) as {
            to?: string;
            text?: { body?: string };
            interactive?: { body?: { text?: string } };
          };
          if (q.to) went.push({ to: q.to, body: q.text?.body ?? q.interactive?.body?.text ?? '' });
        } catch {
          /* not one of ours */
        }
      };
      try {
        await run();
      } finally {
        console.warn = realWarn;
      }
      return went;
    };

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
        out.includes(kitchen.name) &&
          (/I need three things/.test(out) || /who is it for/i.test(out)),
        out.replace(new RegExp(nl, 'g'), ' / ').slice(0, 110));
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

    /* --- what the word is answered with -------------------------------- */

    // IT ASKS FOR WHAT THE JOB NEEDS, BY NAME. The prompt used to give one
    // sentence and an example to decode. It now names the four things, and
    // offers both ways of answering: all at once for a kitchen that knows the
    // line, one at a time for one that does not.
    // PUT BACK TO UNMET FIRST, so this is the first request of its day and
    // the full greeting is what comes back.
    repo.forgetTheGreeting(kitchen.id);
    const typed = said(await handleOutletMessage(kitchen, 'delivery'));
    check('and no longer offers one at a time, which was asked for',
      !/one at a time/i.test(typed) && !/if you like, name first/.test(typed),
      typed.replace(new RegExp(nl, 'g'), ' / ').slice(-110));
    check('the word is answered with the question, not a form to decode',
      typed === upliftQuestion(kitchen, 'who', { greeting: 1 }),
      `${typed.length} vs ${upliftQuestion(kitchen, 'who', { greeting: 1 }).length}`);
    check('which names the restaurant asking',
      typed.includes(kitchen.name), typed.split(nl)[0]?.slice(0, 70));
    check('and asks for the three things the job needs, by name',
      /recipient's \*name\*/.test(typed) && /\*telephone number\*/.test(typed) &&
        /the \*address\*/.test(typed),
      typed.replace(new RegExp(nl, 'g'), ' / ').slice(0, 200));
    // AND NOT FOR THE MEAL COST. This is a delivery job: the associate
    // collects the bag and takes it to the door, and the delivery charge is
    // what they collect for doing it. Whatever the customer owes the kitchen
    // for the food is the kitchen's own arrangement with them.
    check('and never for the meal cost',
      !/meal/i.test(typed) && !/cost/i.test(typed) && !/4500/.test(typed),
      typed.replace(new RegExp(nl, 'g'), ' / ').slice(0, 200));
    check('offers the one line, name first',
      /All on one line, name first/.test(typed) && /`Sharon, 592 600 1234/.test(typed),
      typed.slice(0, 260));
    // THE GREETING GOES STRAIGHT INTO THE THREE THINGS. Nothing sits between
    // them: no thanks for the business, and no offer of one question at a
    // time, both of which were asked for and then asked to come out again.
    check('and nothing sits between the greeting and the three things',
      new RegExp(`your business\\.${nl}${nl}I need three things:`).test(typed) &&
        !/one at a time/i.test(typed),
      typed.replace(new RegExp(nl, 'g'), ' / ').slice(0, 140));

    // THE STICKER'S PROMPT STILL SAYS WHERE AND WHO HOLDS THE MONEY. A waiter
    // who scanned the wall is read somewhere the kitchen's question is not,
    // and still gets the fuller wording.
    check('the sticker prompt still says where the associate collects from',
      upliftPromptFor(kitchen).includes(taxiEndAt(kitchen)), taxiEndAt(kitchen));
    check('and that the delivery charge is what is collected',
      /collects the delivery charge at the door/.test(upliftPromptFor(kitchen)) &&
        /between you and them/.test(upliftPromptFor(kitchen)),
      upliftPromptFor(kitchen).slice(-120));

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
    // THE CODE NO LONGER TRAVELS WITH THE BOOKING. It used to, alongside
    // "your order is on its way" - both sent while the food was still on the
    // counter. The digits now ride with the on-the-way block, which goes when
    // an associate actually has the bag; the section further down follows a
    // whole evening through and checks the code arrives there.
    // The promise itself was reworded on 13 December - "we're now assigning a
    // delivery associate and will let you know as soon as one is confirmed" -
    // but what is tested is the same: no code at the booking, and something
    // said about what happens next.
    check('the booking promises word of an associate instead of the code',
      !/delivery code is \*\d{4}\*/.test(done) && /as soon as one is confirmed/.test(done),
      done.slice(-200));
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
        ['open', /taking orders|set to take orders|orders are switched on/],
        ['Good morning, we are open', /taking orders|set to take orders|orders are switched on/],
        ['sold out NO-SUCH-SKU', /No item/],
        // CHANGED DELIBERATELY, and this is the reasoning. `thanks` used to
        // fall through to "Didn't catch an order number" and 798 characters
        // of help - a non-sequitur to a question the base had just asked
        // itself, and the very thing this shop was told to stop doing. With a
        // question open, the useful reply to anything without a number in it
        // is the question again.
        ['thanks', /I did not catch a number in that/],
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
    repo.forgetTheGreeting(kitchen.id);
    const told = said(await handleOutletMessage(kitchen, 'delivery'));
    // THE PROMISE IS NOW KEPT BY THE EXAMPLE ITSELF. The prompt used to say
    // "Leave `deliver` off if you like"; it now shows a line with no such
    // word anywhere in it, which says the same thing without asking anybody
    // to take it on trust.
    check('the example the prompt shows carries no word in front of it',
      /`Sharon, 592 600 1234/.test(told) && !/`deliver/.test(told), told.slice(0, 260));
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
      // A NUMBER AND AN ADDRESS IS THE WHOLE OF IT NOW, so the line that used
      // to be short of the meal cost books instead of being sent back.
      const cases: [string, RegExp][] = [
        ['deliver 592 600 1234', /still need the address/],
        ['deliver 592 600 1234, 12 Lamaha Street Queenstown', /UPL-\d+/],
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
    /* --- one business addressing another -------------------------------- */

    // IT GREETS THEM BY THEIR TRADING NAME and thanks them for the work, and
    // promises nothing about how soon somebody will arrive - on a quiet night
    // there may be nobody on the road, and a promise this shop does not keep
    // is worse than no promise.
    {
      repo.forgetTheGreeting(kitchen.id);
      const first = said(await handleOutletMessage(kitchen, 'delivery'));
      const hour = greetingForTheHour();
      // TO YOU ALL, because a restaurant is not one person: the kitchen's own
      // number is answered by whoever is nearest it, and a greeting addressed
      // to the shop rather than to a name is right every time.
      check('the first request of the day is greeted by the hour',
        first.includes(`${hour} to you all at *${kitchen.name}*`),
        first.split(nl)[0]?.slice(0, 100));
      check('and thanked for the business in the same breath',
        /and thank you for your business\./.test(first.split(nl)[0] ?? ''),
        first.split(nl)[0]?.slice(-60));
      check('and the greeting is the whole of the opening line',
        first.split(nl)[0] ===
          `\u{1F372} ${hour} to you all at *${kitchen.name}* and thank you for your business.`,
        first.split(nl)[0]);
      check('and promises nothing about how soon somebody arrives',
        !/shortly|right away|minutes|on the way to you/i.test(first),
        first.replace(new RegExp(nl, 'g'), ' / ').slice(0, 200));

      // THE GREETING IS SPENT ONCE A DAY. A kitchen on a busy Friday sends
      // the word eight times, and the full greeting eight times reads like a
      // machine that does not remember them - a fault this shop already knows
      // from the night it said "Good evening, Shawn" six taps into a booking.
      const second = said(await handleOutletMessage(kitchen, 'delivery'));
      check('the second request of the day opens short',
        /Hello again, \*/.test(second) && /who is it for/i.test(second),
        second.replace(new RegExp(nl, 'g'), ' / ').slice(0, 120));
      // ALL THREE ASKED AT ONCE, for a kitchen that has already read the list
      // today - and BOTH kinds of reply have to be taken, or the base would
      // ask for an address the kitchen had just given it.
      check('the short question asks for the address as well',
        /Who is it for, and what is their address and telephone number\?/.test(second),
        second.replace(new RegExp(nl, 'g'), ' / ').slice(0, 130));
      {
        const before = repo.allOrders().length;
        const whole = said(await handleOutletMessage(
          kitchen, 'Sharon, 592 600 1234, 12 Lamaha Street, Queenstown'));
        check('a whole line answers it in one message and books',
          /UPL-\d+/.test(whole) && repo.allOrders().length === before + 1,
          whole.split(nl)[0]?.slice(0, 70));

        await handleOutletMessage(kitchen, 'delivery');
        const partly = said(await handleOutletMessage(kitchen, 'Devika 592 600 9876'));
        check('and a bare name and number is still taken',
          /Got it — \*Devika\*/.test(partly) && /Where is it going/i.test(partly),
          partly.replace(new RegExp(nl, 'g'), ' / ').slice(0, 90));
        const finished = said(await handleOutletMessage(kitchen, '14 Light Street, Alberttown'));
        check('with the address asked for after, not before',
          /UPL-\d+/.test(finished), finished.split(nl)[0]?.slice(0, 70));
      }

      check('with no greeting and no list to read again',
        !second.includes(hour) && !/I need three things/.test(second) &&
          !/Thank you for the business/.test(second),
        second.replace(new RegExp(nl, 'g'), ' / ').slice(0, 120));
      check('and it still books',
        /UPL-\d+/.test(said(await handleOutletMessage(
          kitchen, 'Devika, 592 600 9876, 14 Light Street, Alberttown'))),
        'the short opening takes the same line');

      // ASKED AND MARKED IN ONE CALL, because two steps invite a road that
      // greets and forgets to write it down - and then every request of the
      // evening is a first one.
      repo.forgetTheGreeting(kitchen.id);
      check('the first greeting of the day happens once and once only',
        repo.greetingDueToday(kitchen.id) >= 1 &&
          repo.greetingDueToday(kitchen.id) === 0 &&
          repo.greetingDueToday(kitchen.id) === 0,
        'asking marks it');
    }

    /* --- twelve openings, so it is not the same sentence for ever ------- */

    {
      // EVERY ONE OF THEM CARRIES THE THREE THINGS that have to be there: the
      // hour, the restaurant's own trading name, and the thanks. What varies
      // is the shape of the sentence around them.
      const hour = greetingForTheHour();
      const all = Array.from({ length: 12 }, (_x, i) => openingLine(kitchen, i + 1));
      check('every opening greets by the hour',
        all.every((line) => line.startsWith(`\u{1F372} ${hour}`)),
        all.find((line) => !line.startsWith(`\u{1F372} ${hour}`)) ?? 'all twelve');
      check('every opening names the restaurant',
        all.every((line) => line.includes(`*${kitchen.name}*`)),
        all.find((line) => !line.includes(`*${kitchen.name}*`)) ?? 'all twelve');
      check('and every opening thanks them for the business',
        all.every((line) => /thank|appreciat|grateful|pleasure/i.test(line)),
        all.find((line) => !/thank|appreciat|grateful|pleasure/i.test(line)) ?? 'all twelve');

      // NO RESTAURANT SEES THE SAME OPENING TWICE RUNNING. This is the whole
      // reason it is a counter and not a random pick: random can draw the
      // same sentence three days together, which reads as a machine
      // pretending to vary itself.
      const consecutive = all.filter((line, i) => i > 0 && line === all[i - 1]);
      check('no two in a row are the same sentence',
        consecutive.length === 0, consecutive.join(' | '));
      check('and the twelve are twelve different sentences',
        new Set(all).size === 12, String(new Set(all).size));

      // THE APPROVED WORDING IS STILL THE FIRST ONE a restaurant ever reads.
      check('the first greeting a restaurant ever gets is the approved one',
        openingLine(kitchen, 1) ===
          `\u{1F372} ${hour} to you all at *${kitchen.name}* and thank you for your business.`,
        openingLine(kitchen, 1));
      check('and the thirteenth comes round to it again',
        openingLine(kitchen, 13) === openingLine(kitchen, 1), openingLine(kitchen, 13));
    }

    // THE TWO THAT CLAIM A HISTORY ARE HELD BACK UNTIL THERE IS ONE. "always
    // a pleasure" and "choosing us again" are untrue on a restaurant's very
    // first request, and a shop that notices gets the impression nobody is
    // really reading.
    {
      const fresh = repo.listOutlets().find((o) => !repo.outletHasHistory(o.id));
      if (fresh) {
        const theirs = Array.from({ length: 12 }, (_x, i) => openingLine(fresh, i + 1));
        check('a restaurant with no history is never told "always" or "again"',
          !theirs.some((line) => /always a pleasure|choosing us again/i.test(line)),
          theirs.find((line) => /always a pleasure|choosing us again/i.test(line)) ?? 'none of ten');
        check('and it still gets ten different openings',
          new Set(theirs.slice(0, 10)).size === 10, String(new Set(theirs.slice(0, 10)).size));
      } else {
        check('a restaurant with no history is never told "always" or "again"',
          repo.outletHasHistory(kitchen.id),
          'every restaurant in the book has a history, so the gate cannot be read here');
      }
      check('and a restaurant that HAS a history can be told both',
        repo.outletHasHistory(kitchen.id) &&
          Array.from({ length: 12 }, (_x, i) => openingLine(kitchen, i + 1))
            .some((line) => /always a pleasure/i.test(line)),
        String(repo.outletHasHistory(kitchen.id)));
    }

    /* --- and twelve short openings, which is the line seen most --------- */

    {
      // THE DAILY GREETING SHOWS ONCE. A restaurant sending eight jobs on a
      // Friday reads this one seven times in a single evening, so monotony
      // bites harder here than on the greeting.
      const all = Array.from({ length: 12 }, (_x, i) => againLine(kitchen, i + 1));
      check('every short opening names the restaurant',
        all.every((line) => line.includes(`*${kitchen.name}*`)),
        all.find((line) => !line.includes(`*${kitchen.name}*`)) ?? 'all twelve');
      check('the twelve are twelve different sentences',
        new Set(all).size === 12, String(new Set(all).size));
      const consecutive = all.filter((line, i) => i > 0 && line === all[i - 1]);
      check('and no two in a row are the same',
        consecutive.length === 0, consecutive.join(' | '));

      // NO WORD FOR THE TIME OF DAY IN ANY OF THEM. "Busy evening" was
      // written and thrown out: any such word has to come off the shop's
      // clock, and this line deliberately carries no hour, so at ten in the
      // morning it would simply be wrong.
      check('none of them names a time of day it cannot know',
        !all.some((line) => /morning|afternoon|evening|tonight/i.test(line)),
        all.find((line) => /morning|afternoon|evening|tonight/i.test(line)) ?? 'none of twelve');
      // AND NONE SAYS "SAME AGAIN?", which reads as the same CUSTOMER when
      // the question underneath is asking for a different one.
      check('and none of them asks if it is the same again',
        !all.some((line) => /same again/i.test(line)),
        all.find((line) => /same again/i.test(line)) ?? 'none of twelve');

      check('the first of them is the approved wording',
        againLine(kitchen, 1) === `\u{1F372} Hello again, *${kitchen.name}*.`,
        againLine(kitchen, 1));
      check('and the thirteenth comes round to it again',
        againLine(kitchen, 13) === againLine(kitchen, 1), againLine(kitchen, 13));

      // THE COUNT STARTS OVER WITH EACH DAY'S GREETING, so the second job of
      // any evening always opens "Hello again" rather than wherever last
      // night happened to leave it.
      repo.forgetTheGreeting(kitchen.id);
      for (let i = 0; i < 5; i += 1) await handleOutletMessage(kitchen, 'delivery');
      const deepIn = said(await handleOutletMessage(kitchen, 'delivery'));
      check('the openings move on through one evening',
        !/Hello again, \*/.test(deepIn), deepIn.split(nl)[0]?.slice(0, 80));
      repo.forgetTodaysGreeting(kitchen.id);
      await handleOutletMessage(kitchen, 'delivery'); // tomorrow's greeting
      const tomorrow = said(await handleOutletMessage(kitchen, 'delivery'));
      check('and start over with the next day\'s greeting',
        /Hello again, \*/.test(tomorrow), tomorrow.split(nl)[0]?.slice(0, 80));
    }

    /* --- the shop's own clock, not the server's ------------------------- */

    // Guyana runs four hours behind UTC. In UTC the date turns over at eight
    // in the evening Guyana time, so a restaurant would be greeted afresh in
    // the middle of its busiest hour and never greeted at all next morning.
    {
      // 01:00 UTC on the 13th is 21:00 on the 12th where the shop is.
      const lateHere = new Date('2026-12-13T01:00:00Z');
      check('nine in the evening is still the same day at the shop',
        dayAtTheShop(lateHere) === '2026-12-12', dayAtTheShop(lateHere));
      check('and it is still the evening, not the small hours',
        greetingForTheHour(lateHere) === 'Good evening', greetingForTheHour(lateHere));
      // Noon and five o'clock, which is where the wording turns.
      check('the boundaries are noon and five',
        greetingForTheHour(new Date('2026-12-12T15:30:00Z')) === 'Good morning' &&
          greetingForTheHour(new Date('2026-12-12T16:30:00Z')) === 'Good afternoon' &&
          greetingForTheHour(new Date('2026-12-12T21:30:00Z')) === 'Good evening',
        [
          greetingForTheHour(new Date('2026-12-12T15:30:00Z')),
          greetingForTheHour(new Date('2026-12-12T16:30:00Z')),
          greetingForTheHour(new Date('2026-12-12T21:30:00Z')),
        ].join(' / '));
    }

    /* --- one thing at a time, for a kitchen that does not know the line -- */

    // MEASURED TRAP. Asked for the recipient's name, number and address the
    // way anybody would list them, the base answered "I cannot price a
    // delivery to *Sharon, 12 Lamaha Street Queenstown*": everything that was
    // not the money or the telephone became the address, so the name joined
    // the street and the job died on a place that does not exist.
    {
      const before = repo.allOrders().length;
      await handleOutletMessage(kitchen, 'delivery');

      const who = said(await handleOutletMessage(kitchen, 'Sharon 592 600 1234'));
      check('a name and a number together are read back',
        /Sharon/.test(who) && /5926001234/.test(who), who.split(nl)[0]?.slice(0, 70));
      check('and the next question is where it is going',
        /Where is it going/i.test(who), who.slice(-60));

      check('and the bag is invited along with it',
        /second line/.test(who), who.slice(-140));

      // THE ADDRESS IS THE LAST THING ASKED, so answering it books the job.
      // No price is asked anywhere, which is why the bag moved up to here.
      const done = said(await handleOutletMessage(
        kitchen, `12 Lamaha Street, Queenstown${nl}2 chicken roti and a soda`));
      check('the address books it, with no price asked for at all',
        /UPL-\d+/.test(done) && repo.allOrders().length === before + 1,
        done.split(nl)[0]?.slice(0, 70));
      const job = repo.allOrders().at(-1);
      const full = repo.findOrder(String(job?.orderNo));
      check('with the name, the number, the address and the bag all on it',
        job?.recipientName === 'Sharon' &&
          String(job?.recipientPhone) === '5926001234' &&
          full?.address === '12 Lamaha Street, Queenstown' &&
          /chicken roti/i.test(String(full?.parcelDetails)),
        JSON.stringify({ n: job?.recipientName, p: job?.recipientPhone,
          a: full?.address, b: full?.parcelDetails }));
      check('and the associate collects the delivery charge and nothing more',
        full?.subtotal === 0 && full?.total === full?.deliveryFee,
        `${full?.subtotal} + ${full?.deliveryFee} = ${full?.total}`);
      check('which is what the kitchen is told',
        /Delivery charge to your customer/.test(done) && !/for the meal/.test(done),
        done.replace(new RegExp(nl, 'g'), ' / ').slice(0, 180));
      check('and the draft is spent, so the next order starts clean',
        upliftDraftFor(kitchen).phone === '' && upliftDraftFor(kitchen).address === '',
        JSON.stringify(upliftDraftFor(kitchen)));
    }

    /* --- the name in front of the number, in one line ------------------ */

    {
      const before = repo.allOrders().length;
      await handleOutletMessage(kitchen, 'delivery');
      const one = said(await handleOutletMessage(
        kitchen, 'Devika, 592 600 9876, 14 Light Street, Alberttown, 3000'));
      check('all four on one line books in one go',
        /UPL-\d+/.test(one) && repo.allOrders().length === before + 1,
        one.split(nl)[0]?.slice(0, 70));
      const job = repo.allOrders().at(-1);
      check('and the name in front of the number is the name, not the street',
        job?.recipientName === 'Devika' && String(job?.recipientPhone) === '5926009876',
        JSON.stringify({ n: job?.recipientName, p: job?.recipientPhone }));
    }

    // DELIBERATELY NARROW. Nothing in front of the number means both fields
    // stay the address, exactly as they always did - and a name is never
    // taken from AFTER the number, because `592 600 1234, Kitty, 4500` has
    // always meant an address of Kitty.
    {
      await handleOutletMessage(kitchen, 'delivery');
      const plainAddr = said(await handleOutletMessage(
        kitchen, '592 600 1234, Lamaha Street, Queenstown, 4500'));
      check('with nothing before the number, both fields stay the address',
        /UPL-\d+/.test(plainAddr), plainAddr.split(nl)[0]?.slice(0, 70));
      const job = repo.allOrders().at(-1);
      check('and no name is invented for it',
        (job?.recipientName ?? '') === '', JSON.stringify(job?.recipientName));

      await handleOutletMessage(kitchen, 'delivery');
      const after = said(await handleOutletMessage(kitchen, '592 600 1234, Kitty, 4500'));
      check('a word after the number is still an address, not a name',
        /UPL-\d+/.test(after), after.split(nl)[0]?.slice(0, 70));
      const job2 = repo.allOrders().at(-1);
      check('so Kitty is where it goes, not who it is for',
        (job2?.recipientName ?? '') === '', JSON.stringify(job2?.recipientName));
    }

    // THE SUITE CAUGHT THIS, and it is the reason the rule is narrow. In
    // `deliver 3000, Kitty, 592 600 9876` - a line this shop has always taken
    // - the telephone comes LAST, so Kitty sits in front of it. Read as a
    // name, the job is left with no address at all. The address is what the
    // job cannot do without and a name is a courtesy, so a name is never
    // taken at the address's expense.
    {
      await handleOutletMessage(kitchen, 'delivery');
      const moneyFirst = said(await handleOutletMessage(
        kitchen, 'deliver 3000, Kitty, 592 600 9876'));
      check('a name is never taken at the address\'s expense',
        /UPL-\d+/.test(moneyFirst), moneyFirst.split(nl)[0]?.slice(0, 70));
      const job = repo.allOrders().at(-1);
      check('so the one field left over is still the address',
        job?.address === 'Kitty' && (job?.recipientName ?? '') === '',
        JSON.stringify({ a: job?.address, n: job?.recipientName }));
    }

    // A LINE THAT CARRIES A PRICE ANYWAY IS STILL TAKEN. A kitchen that knows
    // the longer form must not find it broken: give a figure and the
    // associate collects the meal and the delivery together and hands the
    // meal money back, exactly as before. Nothing asks for it; everything
    // still takes it.
    {
      await handleOutletMessage(kitchen, 'delivery');
      const withPrice = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500'));
      check('a line that still carries a price is still taken',
        /UPL-\d+/.test(withPrice), withPrice.split(nl)[0]?.slice(0, 70));
      const paid = repo.findOrder(String(repo.allOrders().at(-1)?.orderNo));
      const { toMinorUnits } = await import('../config.ts');
      check('and the meal money is collected and handed back as it always was',
        paid?.subtotal === toMinorUnits(4500) &&
          paid?.total === toMinorUnits(4500) + (paid?.deliveryFee ?? 0) &&
          /hands it back to you/.test(withPrice),
        `${paid?.subtotal} + ${paid?.deliveryFee} = ${paid?.total}`);
    }

    // A TELEPHONE NUMBER IS NEVER THE MONEY. Measured: with no price on the
    // line, `deliver 5926001234, 12 Lamaha Street, Queenstown` had the money
    // scan - which reads from the end - claim the bare number itself, and the
    // kitchen was told "I have *12 Lamaha Street, Queenstown* and
    // *5926001234* for the meal". It never showed before because a line
    // always ended in a real price, which the scan reached first.
    {
      await handleOutletMessage(kitchen, 'delivery');
      const bare = said(await handleOutletMessage(
        kitchen, 'deliver 5926001234, 12 Lamaha Street, Queenstown'));
      check('a bare telephone number is not read as the meal price',
        /UPL-\d+/.test(bare), bare.split(nl)[0]?.slice(0, 80));
      const b = repo.findOrder(String(repo.allOrders().at(-1)?.orderNo));
      check('so the number is the number and the address is the address',
        String(repo.allOrders().at(-1)?.recipientPhone) === '5926001234' &&
          b?.subtotal === 0 && b?.address === '12 Lamaha Street, Queenstown',
        JSON.stringify({ p: repo.allOrders().at(-1)?.recipientPhone, m: b?.subtotal, a: b?.address }));
    }

    // AND A LOT NUMBER IS NOT A MEAL PRICE EITHER. With the money no longer
    // required, a stray numeric field would be read as one: `592 600 1234,
    // 14, Queenstown` would put $14 of food on the job and send somebody to
    // collect it at the door. No restaurant delivery in this country costs a
    // hundred dollars - and the field stays in the ADDRESS, because `14` is
    // plainly the number of the house.
    {
      await handleOutletMessage(kitchen, 'delivery');
      const lot = said(await handleOutletMessage(kitchen, 'deliver 592 600 1234, 14, Queenstown'));
      check('a lot number is not read as the meal price',
        /UPL-\d+/.test(lot), lot.split(nl)[0]?.slice(0, 70));
      const l = repo.findOrder(String(repo.allOrders().at(-1)?.orderNo));
      check('and it stays in the address rather than vanishing',
        l?.subtotal === 0 && l?.address === '14, Queenstown',
        JSON.stringify({ m: l?.subtotal, a: l?.address }));
    }

    /* --- the associate's card, the right way round --------------------- */

    // REPORTED FROM THE ROAD on UPL-00084: "the card looks back to front".
    // It opened with the money and finished with the address, so the first
    // thing read was the sum to collect and the last was the one thing needed
    // first - which kitchen, which counter.
    //
    // Go here, ask for this, take it there, collect this much.
    {
      const { upliftOfferCard } = await import('../dispatch.ts');
      await handleOutletMessage(kitchen, 'delivery');
      const out = said(await handleOutletMessage(
        kitchen, `deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown${nl}2 roti`));
      const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
      check('the job booked, so there is a card to read', job !== null, out.slice(0, 60));
      if (!job) return;
      const card = upliftOfferCard(job);
      const line = (what: RegExp): number => card.split(nl).findIndex((l) => what.test(l));

      check('the card opens with the order number',
        /^\u{1F372} \*New delivery UPL-\d{5}\*$/u.test(card.split(nl)[0] ?? ''),
        card.split(nl)[0]);
      check('then where to uplift from, before anything else',
        line(/\*Uplift from:\*/) > 0 && line(/\*Uplift from:\*/) < line(/\*Deliver to:\*/),
        `uplift at ${line(/\*Uplift from:\*/)}, deliver at ${line(/\*Deliver to:\*/)}`);
      check('with the bag under it, which is what they say at the counter',
        line(/roti/) > line(/\*Uplift from:\*/) && line(/roti/) < line(/\*Deliver to:\*/),
        `bag at ${line(/roti/)}`);
      // THE PIN, RIGHT AFTER THE ADDRESS IT BELONGS TO. The offer carried no
      // pin at all: somebody deciding whether to take a job could read the
      // name of a kitchen and not know whether it was two streets away or
      // across the river. The card they get AFTER accepting has always had
      // one, which is too late to decide by.
      // THE BORROWED KITCHEN'S OWN ADDRESS, not a literal - this section
      // books through whichever restaurant in the book has a number, and its
      // street is not A Taste of Guyana's.
      const onCard = card.split(nl);
      const addressAt = onCard.findIndex((l) => l === (job.pickup?.address ?? '\u0000'));
      check('the pickup pin is on the offer, under the uplift address',
        addressAt > 0 && line(/google\.com\/maps\?q=/) === addressAt + 1,
        `address at ${addressAt}, pin at ${line(/google\.com\/maps\?q=/)}`);
      check('and above the bag, not buried under the money',
        line(/google\.com\/maps\?q=/) < line(/roti|Meal not described/) &&
          line(/google\.com\/maps\?q=/) < line(/^Collect /),
        `pin at ${line(/google\.com\/maps\?q=/)}`);

      check('and the money LAST, not first',
        line(/^Collect /) > line(/\*Deliver to:\*/),
        `money at ${line(/^Collect /)}, deliver at ${line(/\*Deliver to:\*/)}`);

      // THE CUSTOMER'S NUMBER IS ON IT, which it never was.
      check("the customer's number is on the card",
        /\u{1F4DE} \+5926001234/u.test(card), card.split(nl).find((l) => /\u{1F4DE}/u.test(l)));
      // THE CUSTOMER'S OWN, named. There are two numbers on this card now -
      // the kitchen's at the pickup and the customer's at the door - so a
      // check for "the first telephone line" found the wrong one.
      check('under the name and address it belongs to',
        line(/\u{1F4DE} \+5926001234/u) === line(/\*Deliver to:\*/) + 1,
        `number at ${line(/\u{1F4DE} \+5926001234/u)}, deliver at ${line(/\*Deliver to:\*/)}`);

      // A DELIVERY-ONLY JOB SAYS WHAT KIND OF MONEY IT IS. "Meal price not
      // given - ask the kitchen before you take it" was right when a missing
      // price meant the kitchen forgot. No price is asked for any more, so it
      // now means a delivery-only job and there is nothing to ask about -
      // that line was sending associates to interrogate a busy kitchen over
      // money nobody is collecting.
      check('a delivery-only job names the delivery charge',
        /Collect \*\$500\* from the customer for the delivery charge\./.test(card),
        card.split(nl).at(-1));
      check('and never sends them to ask the kitchen for a price',
        !/Meal price not given/.test(card) && !/ask the kitchen/.test(card),
        card.split(nl).slice(-2).join(' / '));

      // AND A JOB THAT CARRIES A PRICE STILL SPLITS THE MONEY TWO WAYS.
      const paid = repo.findOrder(
        said(await handleOutletMessage(
          kitchen, 'deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown, 700'))
          .match(/UPL-\d{5}/)?.[0] ?? '');
      const paidCard = paid ? upliftOfferCard(paid) : '';
      check('a job with a meal price says what each part of the money is for',
        /Collect a total of \*\$1,200\* from the customer/.test(paidCard) &&
          /\$700 is for the meal/.test(paidCard) &&
          /\$500 is for the delivery charge/.test(paidCard),
        paidCard.split(nl).slice(-2).join(' / '));

      // THE KITCHEN'S OWN NUMBER NEVER STANDS IN FOR THE DOOR. On an uplift
      // `order.phone` is the number that BOOKED the job - the restaurant's
      // own - and the usual fallback chain ends there. A job with no customer
      // number would print the kitchen's digits under the customer's name and
      // send an associate to ring the people they just collected from.
      const blanked = upliftOfferCard({ ...job, recipientPhone: '', contactPhone: '' });
      // NEVER AS THE DOOR, which is the fault - the kitchen's digits under
      // the customer's name, sending an associate to ring the people they
      // just collected from. Printed AT THE PICKUP and labelled, it is the
      // number the line below tells them to ring; this check read "not on
      // the card at all" and had to be made exact when it went on there.
      const dialled = blanked.split(nl).filter((l) => /\u{1F4DE}/u.test(l));
      // SAID BY WHERE IT SITS, not by a label after it. The kitchen's digits
      // belong in the pickup block; the fault being guarded against is them
      // being printed under the customer's name as though they were the door.
      const dropAt = blanked.split(nl).findIndex((l) => /\*(Deliver|Take) to:\*/.test(l));
      check("a job with no customer number does not print the kitchen's as the door",
        blanked.split(nl).every((l, i) =>
          !l.includes(String(kitchen.whatsapp)) || dropAt < 0 || i < dropAt),
        dialled.join(' / '));
      check('and says plainly there is none',
        /No number for the door/.test(blanked),
        blanked.split(nl).find((l) => /\u{1F4DE}/u.test(l)));
      // AND THEN IT HAS TO GIVE THEM THE NUMBER IT SENDS THEM TO. "Ring the
      // restaurant" with no restaurant number was the fault this card was
      // fixed for; on a job with no customer number it came straight back,
      // because the kitchen's digits were being suppressed as a duplicate of
      // a door number that was never printed.
      // The number and the instruction, no longer required to be on one line:
      // "ring the restaurant" is the instruction, and the digits sit in the
      // pickup block above it rather than repeating the word beside them.
      check('and still gives them the restaurant to ring',
        blanked.includes(String(kitchen.whatsapp)) && /ring the restaurant/.test(blanked),
        blanked.split(nl).filter((l) => /\u{1F4DE}/u.test(l)).join(' / '));

      // --- THE PIN FOR THE DOOR, WHERE ONE WAS SENT ---------------------
      //
      // Asked for on 13 December: the card should carry the pickup pin and
      // the delivery pin. It carried the pickup and never the delivery, on
      // any offer, even with a pin on the order - measured on UPL-00059,
      // where the customer's spot and their own words for it ("the blue
      // gate") were on the details card and nowhere else.
      const { jobDetailsCard: detailsOf } = await import('../dispatch.ts');
      check('a job with no pin for the door shows no link to one',
        !/delivery address/.test(card) &&
          (card.match(/maps\?q=/g) ?? []).length === 1,
        `${(card.match(/maps\?q=/g) ?? []).length} link(s)`);
      repo.setOrderPin(job.orderNo, {
        latitude: 6.8095, longitude: -58.1562, label: 'the blue gate',
      });
      const pinned = repo.findOrder(job.orderNo)!;
      const withPin = upliftOfferCard(pinned);
      check('and once they send one, the offer carries it',
        /Click the link below for the delivery address:/.test(withPin) &&
          /maps\?q=6\.809500,-58\.156200/.test(withPin),
        withPin.split(nl).slice(-6).join(' / '));
      check('with what they called the place, in their words',
        withPin.includes('the blue gate'), withPin);
      check('and the pickup pin still on it, both ends on one card',
        (withPin.match(/maps\?q=/g) ?? []).length === 2,
        `${(withPin.match(/maps\?q=/g) ?? []).length} link(s)`);
      check('and the offer and the details card agree about the door',
        (detailsOf(pinned).match(/maps\?q=6\.809500,-58\.156200/g) ?? []).length === 1 &&
          (withPin.match(/maps\?q=6\.809500,-58\.156200/g) ?? []).length === 1,
        'they disagree');
      // A PIN THAT IS NOT THAT DOOR IS NOT SHOWN AS ONE. The same rule the
      // drop block has always had, now read from the same function: a pin
      // well away from the village the trip was priced for is confident,
      // tappable and wrong.
      const elsewhere = upliftOfferCard({
        ...pinned,
        location: { ...pinned.location!, latitude: 6.4, longitude: -58.6 },
      });
      check('but a pin away from the priced village is not offered as the door',
        !/Click the link below for the delivery address:/.test(elsewhere) &&
          /NOT the delivery address/.test(elsewhere),
        elsewhere.split(nl).slice(-5).join(' / '));
    }

    /* --- and the card they get once they accept it --------------------- */

    {
      const { jobDetailsCard } = await import('../dispatch.ts');
      await handleOutletMessage(kitchen, 'delivery');
      const out = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown'));
      const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
      if (!job) {
        check('a job to read the accepted card from', false, out.slice(0, 60));
        return;
      }
      const card = jobDetailsCard(job);

      // WHICH PIN. Reported on UPL-00084's card: a maps link for the pickup,
      // and directly underneath a warning that there is no pin. The banner is
      // about the DOOR, and nothing on the line said so - on a bike at a
      // kitchen counter that reads as the pickup having no pin, which is the
      // one thing on the card that plainly does.
      check('a missing door pin says it is the DOOR that has none',
        !/\*NO PIN\* /.test(card) &&
          (!/NO PIN/.test(card) || /\*NO PIN FOR THE DOOR\*/.test(card)),
        card.split(nl).find((l) => /NO PIN/.test(l)) ?? 'this job has a door pin');

      // "$0 GOODS + $500 DELIVERY" on every delivery-only job, which is most
      // of them now. Nought of something is not a breakdown; it is a sum that
      // invites the question of where the rest went.
      check('a job with no meal money has no nought in its breakdown',
        !/\$0 /.test(card), card.split(nl).find((l) => /\$0 /.test(l)) ?? 'no nought on it');
      check('and says the whole of it is the delivery charge',
        /all of it the delivery charge/.test(card),
        card.split(nl).find((l) => /delivery charge/.test(l)));

      // A COOKED MEAL IS FOOD, not goods, which is what a crate of groceries
      // is.
      const paid = repo.findOrder(
        said(await handleOutletMessage(
          kitchen, 'deliver 592 600 1234 for Devika, 12 Lamaha Street, Queenstown, 700'))
          .match(/UPL-\d{5}/)?.[0] ?? '');
      const paidCard = paid ? jobDetailsCard(paid) : '';
      check('a meal collected from a kitchen is called food, not goods',
        /\$700 food \+ \$500 delivery/.test(paidCard) && !/goods/.test(paidCard),
        paidCard.split(nl).find((l) => /food|goods/.test(l)));

      // THE SAME RESTAURANT UNDER TWO HEADINGS. Measured on UPL-00084:
      // "*Pick up:* A Taste of Guyana" at the top and "*Ordered by:* A Taste
      // of Guyana" with its number in the middle - and that number printed
      // ABOVE the customer's, so the first number the eye reached on a card
      // about delivering to Sharon was the kitchen being collected from.
      const names = card.split(nl).filter((l) => l.includes(kitchen.name));
      check('the restaurant is named once, not twice',
        names.length === 1 && /\*Pick up:\*/.test(names[0] ?? ''), names.join(' | '));
      check('and never under a second heading of its own',
        !/\*Ordered by:\*/.test(card),
        card.split(nl).find((l) => /Ordered by/.test(l)) ?? 'no second heading');

      // ONE PARTY, ONE NUMBER, each labelled by where it is used. Taking the
      // heading away must not leave the kitchen unreachable, so its number
      // comes up to the counter it belongs to.
      const numbers = card.split(nl).filter((l) => /\u{1F4DE}/u.test(l));
      // THE BORROWED KITCHEN'S OWN NUMBER, not a literal: this section books
      // through whichever restaurant in the book already has a number, and
      // hard-coding one made the check fail on a true card.
      // A TAIL SAYS WHEN TO RING, NEVER WHOSE NUMBER IT IS. Asked from the
      // live base about UPL-00108: the card gave the restaurant's number and
      // then said "the restaurant" after it, one line under "*Pick up:* A
      // Taste of Guyana". The heading identifies; the only thing an associate
      // decides is when to dial.
      check('there are two numbers, neither repeating whose it is',
        numbers.length === 2 &&
          numbers[0] === `\u{1F4DE} +${kitchen.whatsapp}` &&
          numbers[1] === '\u{1F4DE} +5926001234 — ring at the door',
        numbers.join(' | '));
      check("and the restaurant's sits with the pickup, not above the customer",
        card.split(nl).findIndex((l) => l.includes(`+${kitchen.whatsapp}`)) <
          card.split(nl).findIndex((l) => /\*Deliver to:\*/.test(l)),
        numbers.join(' | '));

      // AND THE DOOR WARNING NAMES WHO TO RING. It is printed at the top of
      // the drop block on purpose - it changes how the trip is planned, and
      // under the phone number it would be read too late - which lands it
      // directly beneath the PICKUP block's number. "Ring before you set
      // off", with the kitchen's digits the nearest thing above it, sends an
      // associate to ask a roti shop where a customer's gate is.
      {
        const warn = card.split(nl).find((l) => /NO PIN FOR THE DOOR/.test(l)) ?? '';
        const who = /ring (\S+) before you set off/.exec(warn)?.[1] ?? '';
        const to = card.split(nl).find((l) => /\*Deliver to:\*/.test(l)) ?? '';
        check('the door warning names who to ring, not just "ring"',
          who !== '' && to.includes(who), warn || 'no warning on the card');
      }

      // NOTHING ELSE CHANGED. A parcel's sender is still named at the uplift,
      // and an ordinary restaurant order still says who ordered it - there
      // the customer and the outlet are different people, so there is no
      // repeat to suppress.
      const parcel = repo.allOrders().filter((o) => o.kind === 'parcel').at(-1);
      if (parcel) {
        const pc = jobDetailsCard(repo.findOrder(String(parcel.orderNo))!);
        // The sender's number is still THERE, which is what this was about -
        // it is no longer labelled "the sender", because "*Collect:* Marcia
        // Persaud" one line above it already is the label.
        // A LABEL IS A TAIL ON A NUMBER, not the words "the sender" anywhere
        // on the card: written the loose way, this failed on the sentence
        // "Nothing to collect - the sender paid at the uplift", which is
        // prose and belongs there.
        check("a parcel's sender is still reachable at the uplift",
          /\u{1F4DE}/u.test(pc) && !/\u{1F4DE}[^\n]*— the (sender|restaurant)\b/u.test(pc),
          pc.split(nl).find((l) => /\u{1F4DE}/u.test(l)) ?? 'no number on it');
      }
      const bought = repo.allOrders().filter((o) => o.kind === 'restaurant').at(-1);
      if (bought) {
        const bc = jobDetailsCard(repo.findOrder(String(bought.orderNo))!);
        const them = repo.findOrder(String(bought.orderNo))!;
        check('an ordinary restaurant order is unaffected',
          them.customerName !== (them.outlet?.name ?? ''),
          `${them.customerName} vs ${them.outlet?.name}`);
        void bc;
      }
    }

    /* --- a name on either side of the number, a place on neither ------ */

    {
      const { jobDetailsCard, upliftOfferCard } = await import('../dispatch.ts');
      const book = async (line: string) => {
        await handleOutletMessage(kitchen, 'delivery');
        const out = said(await handleOutletMessage(kitchen, line));
        const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
        return job
          ? { name: job.recipientName, address: job.address,
              offer: upliftOfferCard(job), card: jobDetailsCard(job) }
          : null;
      };

      // REPORTED ON UPL-00087: the card read "Deliver to: the customer Shawn
      // Jacobs, 12 Lamaha Street". Those words only print when the job has NO
      // name on it, so the name had landed in the address - the kitchen wrote
      // it AFTER the number, and only the field BEFORE was ever read.
      const after = await book('deliver 592 600 1234, Shawn Jacobs, 12 Lamaha Street, Queenstown');
      check('a name written after the number is read as the name',
        after?.name === 'Shawn Jacobs' && after?.address === '12 Lamaha Street, Queenstown',
        `${after?.name} | ${after?.address}`);
      check('and no card says "the customer" in front of it',
        Boolean(after) && !after!.offer.includes('the customer Shawn'),
        after?.offer.split(nl).find((l) => l.startsWith('*Deliver to:*')));

      // AND THE SAME FAULT RAN THE OTHER WAY: the field before the number was
      // taken as a name on nothing but "it has no digits", making a person
      // called Kitty out of a village in Georgetown. The test is whether the
      // shop's own price book knows the words as a place.
      for (const [where, line] of [
        ['after', 'deliver 592 600 1234, Kitty'],
        ['before', 'deliver Kitty, 592 600 9876'],
      ] as const) {
        const v = await book(line);
        check(`a village ${where} the number stays the address`,
          v?.name === '' && v?.address === 'Kitty', `${v?.name} | ${v?.address}`);
      }

      // A STREET PRICES AS NOWHERE TOO, exactly as a person does, so the book
      // alone cannot tell them apart.
      const street = await book('deliver 592 600 1234, Lamaha Street, Queenstown');
      check('a street after the number stays the address',
        street?.name === '' && street?.address === 'Lamaha Street, Queenstown',
        `${street?.name} | ${street?.address}`);

      // AND THE DESTINATION IS NEVER THE RESTAURANT. With no recipient the
      // card fell back to who placed the order, which on an uplift is the
      // kitchen - so it sent an associate to deliver to the counter they had
      // just collected from.
      const none = await book('deliver 592 600 1234, 12 Lamaha Street, Queenstown');
      const to = none?.card.split(nl).find((l) => l.startsWith('*Deliver to:*')) ?? '';
      check('a job with no name is not addressed to the restaurant',
        to === '*Deliver to:* 12 Lamaha Street, Queenstown' && !to.includes(kitchen.name), to);
      check('and the heading is never left with nothing after it',
        to.trim() !== '*Deliver to:*', to);
    }

    /* --- "on its way" waits until it is true --------------------------- */

    {
      const { customerOnTheWay } = await import('../dispatch.ts');
      const { notifyCustomerOfStatus } = await import('../notifications.ts');
      const { handleDriverMessage } = await import('../staff.ts');
      await handleOutletMessage(kitchen, 'delivery');
      const out = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown'));
      const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
      if (!job) {
        check('a job to follow through the evening', false, out.slice(0, 60));
        return;
      }

      // BOTH HALVES OF THE CUSTOMER'S MESSAGE USED TO GO OUT AT BOOKING, so a
      // cook forwarded "your order is on its way" with the roti on the
      // counter, nobody having accepted, and nobody coming. Eleven minutes of
      // an unclaimed job is eleven minutes of a customer believing something
      // untrue - and they cannot ask, having never messaged this base.
      check('nothing at booking says the food is moving',
        !/on its way/i.test(out), out.split(nl).find((l) => /on its way/i.test(l)));
      check('and the code does not go out before anybody has it',
        !/code is \*\d/.test(out), out.split(nl).find((l) => /code is/.test(l)));

      // AND THE BOOKING SENDS ONE MESSAGE, not two.
      //
      // A block written for the customer used to follow it, forwarded by the
      // cook: "has your order. $500 at the door." The charge is now named to
      // the kitchen in the message above, and the on-the-way block repeats it
      // in writing when the food leaves, so that forward bought nothing and
      // cost a busy kitchen a step on every order.
      check('the booking says one thing and asks for no forward',
        !/has your order/.test(out) && !/Forward the next message/.test(out),
        out.replace(new RegExp(nl, 'g'), ' / ').slice(0, 120));

      // THE ONE THAT MATTERS SAYS IT, with the code, at the first moment it
      // is true.
      const second = customerOnTheWay(job);
      check('the on-the-way block says so and carries the code',
        /is on its way/.test(second) && /code is \*\d{4}\*/.test(second),
        second.split(nl)[0]);
      check('and names the money at the door',
        /at the door/.test(second) && /\$/.test(second), second);

      // THE KITCHEN HAS TO BE REACHABLE FIRST, or none of what follows is a
      // test of anything. The window is measured from the last message IN and
      // this scratch book has none from this shop, so every send below was
      // being dropped before it was made - which is how a pass that cut the
      // sends out of this evening's work drew no failures at all.
      repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'delivery');

      // THE KITCHEN WAS BEING ADDRESSED AS THE CUSTOMER. On an uplift the
      // order's phone is the KITCHEN'S, so the status notice arrived as "A,
      // your order is on its way" - the shop called by the first word of its
      // own name, as though it were the person waiting for the food.
      //
      // Both halves: that it says it skipped, and that nothing went. With the
      // window shut this returned "skipped" whatever the code did.
      // AFTER THE BOOKING'S OWN FAN-OUT HAS SETTLED, and counting only what
      // is addressed to the shop. The offer goes out unawaited - deliberately,
      // so a cook is not held while cards reach a band - and its sends land a
      // moment later, inside whatever is watching.
      await new Promise((r) => setTimeout(r, 200));
      let how: string = '';
      const onStatus = await watching(async () => {
        how = await notifyCustomerOfStatus(job, 'on_the_way');
      });
      check('the old status notice no longer goes to the kitchen',
        how === 'skipped', `it answered ${how}`);
      check('and nothing at all leaves on that route',
        onStatus.filter((m) => m.to === kitchen.whatsapp).length === 0,
        onStatus.map((m) => `${m.to}: ${m.body.slice(0, 40)}`).join(' | '));

      // AND AN ASSOCIATE MAY COLLECT A JOB THE KITCHEN ITSELF BOOKED, which
      // was refused: "wait for the kitchen to mark it ready", about an order
      // that kitchen had booked minutes earlier with the food already made.
      // The gate held the whole job shut.
      const rider = repo.listAssociates()[0];
      if (rider) {
        // AND THE CARD COMES BACK WITH A BUTTON ON IT.
        //
        // Asked for: once accepted, one of these should run exactly as an
        // order placed through the app does, with Uplifted to tap when the
        // food is collected. The words were there - "Tap *Uplifted* when you
        // have it" - and the button was not, on every one of these ever
        // accepted. A telephoned-in delivery is cooked before it is booked,
        // so it sits at `pending` and never passes through `ready`, and the
        // associate's button ladder had no case for `pending` at all.
        const accepted = (await handleDriverMessage(`${job.orderNo} take`, rider.phone)) as {
          text?: string;
          buttons?: { id: string; title: string; command: string }[];
        }[];
        const tappable = accepted.flatMap((o) => o.buttons ?? []);
        check('accepting a telephoned-in delivery offers Uplifted to tap',
          tappable.some((b) => b.title === 'Uplifted'),
          `${tappable.length} button(s): ${tappable.map((b) => b.title).join(', ')}`);
        check('and the tap is the move that puts it on the way',
          tappable.find((b) => b.title === 'Uplifted')?.command.endsWith('on the way') === true,
          tappable.find((b) => b.title === 'Uplifted')?.command);
        // AND NOTHING ELSE AT THAT STAGE GAINS ONE. An order placed through
        // the base and not yet confirmed by its kitchen is raw food: a button
        // there would offer a move the ready-gate then refuses.
        const { nextActions } = await import('../order-status.ts');
        check('an order still waiting on its kitchen offers the associate nothing',
          nextActions(job.orderNo, 'pending', 'driver', { mine: true }).length === 0,
          nextActions(job.orderNo, 'pending', 'driver', { mine: true }).map((b) => b.title).join(', '));
        // HOW ONE OF THESE ENDS, WRITTEN TO WHOEVER CAN ACT ON IT.
        //
        // Measured on 13 December, at the end of a job: the kitchen was sent
        // a loyalty block - "+50 points on this delivery, 950 to go for $500
        // off" - about a meal it cooked for somebody else, and then asked
        // "how did we do?" about a doorstep nobody there stood at. A
        // cancellation sent NOBODY anything at all.
        const madeHere: string[] = [];
        const ended = async (
          upto: 'accepted' | 'on_the_way',
        ): Promise<{ no: string; who: { phone: string } }> => {
          // ONLY THE JOBS THIS HELPER MADE. Settling every open job to free
          // somebody up closed the section's own uplift out from under the
          // checks that follow it - five failures, none of them about the
          // thing being checked.
          for (const made of madeHere) repo.setOrderStatus(made, 'delivered');
          madeHere.length = 0;
          const booked = await handleOutletMessage(
            kitchen,
            'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown',
          );
          const no =
            (booked as { text?: string }[])
              .map((o) => o.text ?? '')
              .join(' ')
              .match(/UPL-\d{5}/)?.[0] ?? '';
          await new Promise((r) => setTimeout(r, 200));
          madeHere.push(no);
          const who = repo.listAssociates().find((a) => repo.openJobsFor(a.phone).length === 0)!;
          const short = String(Number(no.replace(/[^0-9]/g, '')));
          await handleDriverMessage(`${short} take`, who.phone);
          if (upto === 'on_the_way') await handleDriverMessage(`${short} on the way`, who.phone);
          return { no, who };
        };

        const done = await ended('on_the_way');
        let closingReply = '';
        const atTheDoor = await watching(async () => {
          const back = (await handleDriverMessage(
            `${String(Number(done.no.replace(/[^0-9]/g, '')))} ${repo.deliveryCodeFor(done.no)}`,
            done.who.phone,
          )) as { text?: string }[];
          closingReply = back.map((o) => o.text ?? '').join(nl);
        });
        const shopGot = atTheDoor.filter((m) => m.to === kitchen.whatsapp);
        check('a finished job sends the kitchen its receipt',
          shopGot.some((m) => /Receipt/i.test(m.body)), String(shopGot.length));
        check('and no shopper loyalty block to a business',
          !shopGot.some((m) => /points/i.test(m.body)),
          shopGot.find((m) => /points/i.test(m.body))?.body.split(nl)[0] ?? '');
        // AND THE ASSOCIATE IS NOT TOLD THE CUSTOMER WAS WRITTEN TO.
        //
        // The receipt goes to the shop, which is right, and the note under it
        // said "Customer notified." about somebody who had heard nothing from
        // this base at all. Spotted in the walkthrough, same wording as the
        // "NOT notified" warning fixed beside it.
        check('and the closing note says who was actually told',
          /Restaurant told/.test(closingReply) && !/Customer notified/.test(closingReply),
          closingReply.split(nl).filter(Boolean).join(' / '));
        check('and nobody is asked to rate a doorstep they never stood at',
          !shopGot.some((m) => /How did we do/i.test(m.body)),
          shopGot.find((m) => /How did we do/i.test(m.body))?.body ?? '');

        const back = await ended('on_the_way');
        const returned = await watching(async () => {
          await handleDriverMessage(
            `${String(Number(back.no.replace(/[^0-9]/g, '')))} returned`,
            back.who.phone,
          );
        });
        const onReturn = returned.filter((m) => m.to === kitchen.whatsapp);
        check('a job that came back tells the kitchen, and gives it words to pass on',
          onReturn.length === 2 && /Forward the next message/.test(onReturn[0]?.body ?? ''),
          String(onReturn.length));
        check('and those words are written to the person who ordered the food',
          /could not be delivered/.test(onReturn[1]?.body ?? '') &&
            /restaurant will be in touch/.test(onReturn[1]?.body ?? ''),
          (onReturn[1]?.body ?? '').split(nl)[0]);

        const called = await ended('accepted');
        const cancelled = await watching(async () => {
          // Cancelled the way it is really cancelled: a staff member taps a
          // reason. A bare `cancel` asks which one, and the reason is what
          // the kitchen's notice carries.
          const { handleStaffMessage } = await import('../staff.ts');
          const { config } = await import('../config.ts');
          await handleStaffMessage(
            `${String(Number(called.no.replace(/[^0-9]/g, '')))} cust changed`,
            config.staffNumbers[0] ?? '',
          );
        });
        const onCancel = cancelled.filter((m) => m.to === kitchen.whatsapp);
        check('a cancelled job is announced to the kitchen exactly once',
          onCancel.filter((m) => /cancelled/i.test(m.body)).length === 2,
          onCancel.map((m) => m.body.split(nl)[0]).join(' | '));
        check('and the notice asks for the forward, so the block has a reason to follow',
          /Forward the next message/.test(onCancel[0]?.body ?? ''),
          (onCancel[0]?.body ?? '').split(nl).join(' / '));
        check('and the block tells them nothing is owed at the door',
          /Nothing is owed/.test(onCancel[1]?.body ?? ''),
          (onCancel[1]?.body ?? '').split(nl)[0]);

      // --- WHOSE POINTS THEY ARE ----------------------------------------
      //
      // Measured on the live book: UPL-00059 delivered, $500 collected at the
      // door, and the RESTAURANT 50 points better off while the woman who
      // handed over the cash held none. The award was keyed on the number
      // that booked the job, which on every other kind is the payer and here
      // is a kitchen booking for somebody else. Twenty of them and that
      // kitchen has $500 off, earned entirely with other people's money.
      {
        const { no: paid, who: ran } = await ended('on_the_way');
        const kitchenHad = repo.pointsBalance(kitchen.whatsapp);
        const doorHad = repo.pointsBalance('5926001234');
        await handleDriverMessage(
          `${String(Number(paid.replace(/[^0-9]/g, '')))} ${repo.deliveryCodeFor(paid)}`,
          ran.phone,
        );
        const fee = repo.findOrder(paid)?.deliveryFee ?? 0;
        check('a telephoned-in delivery pays its points to the door',
          repo.findOrder(paid)?.status === 'delivered' &&
            repo.pointsBalance('5926001234') === doorHad + Math.floor(fee / 10),
          `door ${doorHad} -> ${repo.pointsBalance('5926001234')} on a $${fee} charge`);
        check('and the kitchen that booked it earns nothing from it',
          repo.pointsBalance(kitchen.whatsapp) === kitchenHad,
          `kitchen ${kitchenHad} -> ${repo.pointsBalance(kitchen.whatsapp)}`);
      }

      // AND NOT BY HANDING THEM TO WHOEVER OPENED THE DOOR, which is the fix
      // that walks into the next trap. On an order somebody buys for another
      // person the buyer paid, so the buyer keeps them.
      {
        const forSomebodyElse = repo
          .allOrders()
          .map((o) => repo.findOrder(o.orderNo)!)
          .find((o) => o.kind !== 'uplift' && o.recipientPhone && o.recipientPhone !== o.phone);
        if (forSomebodyElse) {
          check('an order bought for somebody else still pays the buyer',
            repo.paidTheDelivery(forSomebodyElse) === forSomebodyElse.phone.replace(/[^0-9]/g, ''),
            `${forSomebodyElse.orderNo}: buyer ${forSomebodyElse.phone}, ` +
              `door ${forSomebodyElse.recipientPhone}, paid ${repo.paidTheDelivery(forSomebodyElse)}`);
        }
      }

        // --- THE RECEIPT FOR A JOB NOBODY HERE TOOK AN ORDER FOR ---------
        //
        // The kitchen took the order and priced the food. The only money this
        // base handled is the charge collected at the door - so the receipt
        // printed the blank line belonging above a list of items and the one
        // belonging below it, one on top of the other, and "Goods $0" under
        // them announcing a meal to the cook who had priced it.
        {
          const { receiptLines } = await import('../notifications.ts');
          const settled = repo.allOrders().filter((o) => o.kind === 'uplift').at(-1);
          if (settled) {
            const lines = receiptLines(repo.findOrder(String(settled.orderNo))!, 'en');
            check('a telephoned-in receipt says nothing about goods it never sold',
              !lines.some((l) => /Goods/.test(l)), lines.join(' / '));
            check('and leaves no gap where the items would have been',
              !lines.some((l, i) => l === '' && lines[i + 1] === ''),
              lines.map((l) => (l === '' ? '(blank)' : l)).join(' / '));
            check('and still carries the charge and the total',
              lines.some((l) => /Delivery/.test(l)) && lines.some((l) => /Total/.test(l)),
              lines.join(' / '));
          }
          // AND THE ORDINARY ONES ARE UNTOUCHED: a shop with four things in
          // the bag still itemises them and still splits the figure.
          const shopped = repo
            .allOrders()
            .map((o) => repo.findOrder(o.orderNo)!)
            .find((o) => o.items.length > 0 && o.deliveryFee > 0);
          if (shopped) {
            const lines = receiptLines(shopped, 'en');
            check('a shop with goods in it still shows the goods',
              lines.some((l) => /Goods/.test(l)) &&
                lines.some((l) => new RegExp(` x `).test(l)),
              lines.join(' / '));
          }
        }

        // --- A KITCHEN THAT NAMES NOBODY AT THE DOOR ----------------------
        //
        // Reported from the live base about UPL-00109: "Type the four-digit
        // code from A to close it." A is the restaurant - the first word of
        // "A Taste of Guyana Roti Shop & Bakery" - because that booking named
        // no recipient and every one of these lines fell back to the name on
        // the order, which on a telephoned-in job is the KITCHEN. Eight places
        // read a receiver's name that way; on an ordinary order the fallback
        // is right, and on one booked for somebody else it is a stranger.
        {
          const nameless = await handleOutletMessage(
            kitchen,
            'deliver to 592 600 1234, 12 Lamaha Street, Queenstown',
          );
          const un =
            (nameless as { text?: string }[])
              .map((o) => o.text ?? '')
              .join(' ')
              .match(/UPL-\d{5}/)?.[0] ?? '';
          await new Promise((r) => setTimeout(r, 200));
          if (un) {
            madeHere.push(un);
            const job = repo.findOrder(un)!;
            check('a kitchen that names nobody leaves the receiver unnamed, not borrowed',
              repo.atTheDoorName(job) === '',
              `recipient ${JSON.stringify(job.recipientName ?? '')}, ` +
                `order name ${JSON.stringify(job.customerName)}, ` +
                `at the door ${JSON.stringify(repo.atTheDoorName(job))}`);

            const who = repo.listAssociates().find((x) => repo.openJobsFor(x.phone).length === 0);
            if (who) {
              const short = String(Number(un.replace(/[^0-9]/g, '')));
              await handleDriverMessage(`${short} take`, who.phone);
              const leaving = (
                (await handleDriverMessage(`${short} on the way`, who.phone)) as { text?: string }[]
              )
                .map((o) => o.text ?? '')
                .join(nl);
              // THE RESTAURANT'S FIRST WORD, which is what was on the card.
              const borrowed = kitchen.name.split(/\s+/)[0] ?? '';
              check('and the card asks for the code from the customer, not from "A"',
                /code from the customer to close it/.test(leaving) &&
                  !new RegExp(`code from ${borrowed} to close`).test(leaving),
                leaving.split(nl).find((l) => /code from/.test(l)) ?? leaving);

              // AND THE NINTH PLACE, which UPL-00110 was still showing after
              // the other eight were repointed: a wrong code typed at a gate
              // must not send him asking a roti shop to read it out.
              const wrong = (
                (await handleDriverMessage(`${short} 0000`, who.phone)) as { text?: string }[]
              )
                .map((o) => o.text ?? '')
                .join(nl);
              check('a wrong code asks the customer to read it, never the kitchen',
                /Ask the customer to read it from our message/.test(wrong) &&
                  !new RegExp(`Ask ${borrowed} to read it`).test(wrong),
                wrong.split(nl).find((l) => /^Ask /.test(l)) ?? wrong);
            }
          }
        }

        // AND A JOB THAT DOES NAME HER STILL USES HER NAME, which is the half
        // of this that was already right and had to stay right.
        {
          const named = repo
            .allOrders()
            .map((o) => repo.findOrder(o.orderNo)!)
            .find((o) => o.kind === 'uplift' && (o.recipientName ?? '').trim() !== '');
          if (named) {
            check('a job booked with a name still names her',
              repo.atTheDoorName(named) === named.recipientName?.trim(),
              `${named.orderNo}: ${JSON.stringify(repo.atTheDoorName(named))}`);
          }
        }

        // --- WHAT SHE HAS EARNED, IN THE ONLY MESSAGE THAT REACHES HER ---
        //
        // The sticker says the scheme exists, once. After that the base may
        // not write to her at all, so the reply to her four digits is the only
        // place a balance can ever be said - and a balance with nowhere to be
        // said is one she never learns she has.
        {
          const { handleIncoming } = await import('../conversation.ts');
          const hers = '5926001234';
          const live = await ended('accepted');
          const held = repo.pointsBalance(hers);
          repo.setService(hers, null);
          const toldHer = (
            (await handleIncoming({
              phone: hers,
              text: repo.deliveryCodeFor(live.no),
              channel: 'whatsapp',
            })) as { text?: string }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);

          check('her four digits come back with the points she holds',
            held > 0 && toldHer.includes(`*${held} points*`),
            `${held} held, said: ${toldHer.split(nl).find((l) => /points/.test(l)) ?? '(nothing about points)'}`);
          // THE LAST LINE IS THE ONE SHE HAS TO ACT ON. A balance printed
          // under the code would leave the screen showing what she has earned
          // rather than the four digits she reads out at a gate.
          check('and the code she reads out at the door is still the last thing said',
            toldHer.lastIndexOf('delivery code') > toldHer.lastIndexOf('points'),
            toldHer.split(nl).filter((l) => l.trim() !== '').at(-1) ?? '');

          // AND NOTHING WHERE THERE IS NOTHING. "You have 0 points" to
          // somebody who has never heard of the scheme is a question rather
          // than news.
          repo.spendPoints(hers, live.no, held);
          repo.setService(hers, null);
          const quiet = (
            (await handleIncoming({
              phone: hers,
              text: repo.deliveryCodeFor(live.no),
              channel: 'whatsapp',
            })) as { text?: string }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);
          check('and an empty balance is not mentioned at all',
            !/points/.test(quiet) && /delivery code/.test(quiet),
            quiet.split(nl).find((l) => /points/.test(l)) ?? '(said nothing about points)');

          // AND WHAT THIS CHECK SPENT, IT EARNS BACK. Proving the empty case
          // means emptying her, and the checks after this one are about a
          // woman with a balance: left spent, this block made the sticker
          // section fail on a customer it had quietly robbed. Earned back the
          // way the first one was - a job delivered - rather than written
          // straight into the ledger, so the balance here is always one the
          // shop would really have given her.
          const refill = await ended('on_the_way');
          await handleDriverMessage(
            `${String(Number(refill.no.replace(/[^0-9]/g, '')))} ${repo.deliveryCodeFor(refill.no)}`,
            refill.who.phone,
          );
          check('and the points spent in proving that are earned back',
            repo.pointsBalance(hers) > 0, `${repo.pointsBalance(hers)} after a fresh delivery`);
        }

        // --- THE STICKER ON THE BAG -------------------------------------
        //
        // The only moment this shop can tell a telephoned-in customer that a
        // scheme exists. She has no record of her own here, her number was
        // dictated to a cook, and nothing may be sent to her until she writes
        // first - so the scan is both the introduction and the proof that the
        // number is really hers.
        {
          const { pointsMessageFor } = await import('../outlet-qr.ts');
          // Its own, because the section imports one further down and a check
          // block cannot reach a binding declared after it.
          const { handleIncoming } = await import('../conversation.ts');
          const hers = '5926001234';
          const said = pointsMessageFor();
          const held = repo.pointsBalance(hers);
          const first = (
            (await handleIncoming({ phone: hers, text: said, channel: 'whatsapp' })) as {
              text?: string;
            }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);

          check('the sticker on the bag is read as a scan, not as a stranger talking',
            !/What can we help you with/i.test(first) && /You're in/.test(first),
            first.split(nl)[0]);
          // HER REAL FIGURE. The deliveries her restaurant telephoned in have
          // been earning against this number already, so "you're in" over a
          // made-up balance would be the shop's first sentence to her being
          // untrue.
          check('and it tells her the balance she actually holds',
            held > 0 && first.includes(`*${held} points*`),
            `${held} held, said: ${first.split(nl).find((l) => /points/.test(l)) ?? '(no balance line)'}`);
          check('and greets her by the name her restaurant gave',
            /You're in, Shawn\./.test(first), first.split(nl)[0]);
          check('and chooses no service for her',
            repo.getService(hers) === null, String(repo.getService(hers)));

          // SCANNED TWICE IS WORTH WHAT ONCE IS. A code that pays per scan
          // makes the bag worth more than the dinner inside it.
          const again = (
            (await handleIncoming({ phone: hers, text: said, channel: 'whatsapp' })) as {
              text?: string;
            }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);
          check('scanning it again credits nothing and says the same thing',
            repo.pointsBalance(hers) === held && /You're in, Shawn\./.test(again),
            `${held} -> ${repo.pointsBalance(hers)}`);

          // AND HONEST WHERE THERE IS NOTHING. Somebody who finds the sticker
          // before their first delivery is told so, rather than shown a
          // balance that was invented to fill the line.
          const stranger = '5924400991';
          const fresh = (
            (await handleIncoming({ phone: stranger, text: said, channel: 'whatsapp' })) as {
              text?: string;
            }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);
          check('and a first-time scanner is told there is nothing on it yet',
            /Nothing on it yet/.test(fresh) && repo.pointsBalance(stranger) === 0,
            fresh.split(nl).find((l) => /Nothing|points/.test(l)) ?? fresh.split(nl)[0]);

          // TYPED OFF THE BAG BY HAND, which is the rule every printed form
          // here follows: the words are a sentence so that the people who
          // never scan anything get the same answer.
          const byHand = (
            (await handleIncoming({
              phone: '5924400992',
              text: 'sign me up for delivery points',
              channel: 'whatsapp',
            })) as { text?: string }[]
          )
            .map((o) => o.text ?? '')
            .join(nl);
          check('and the same words typed by hand do the same thing',
            /You're in/.test(byHand), byHand.split(nl)[0]);
        }

        // THE WAY IN, WHICH A BASKET LEFT LYING HAD SHUT.
        //
        // The block a kitchen forwards promises "send those four digits to
        // this number and I can tell you where the order is". Measured on a
        // real number: she had nine items added weeks before, the door-code
        // branch was gated on an EMPTY cart, and her own code returned the
        // welcome menu - "1. Taxi 2. Grocery shopping..." - to somebody
        // asking where her dinner was. The gate now asks whether a shop is in
        // progress, which is a basket touched within the hour.
        const waiting = await ended('on_the_way');
        const hers = '5926001234';
        const { handleIncoming } = await import('../conversation.ts');
        repo.clearCart(hers);
        const answered = (await handleIncoming({
          phone: hers,
          text: repo.deliveryCodeFor(waiting.no),
          channel: 'whatsapp',
        })) as { kind?: string; text?: string }[];
        let toHerAboutThePin = '';
        const toHer = answered.map((o) => o.text ?? '').join(nl);
        check('her own four digits reach her order, not the welcome menu',
          toHer.includes(waiting.no) && !/What can we help you with/i.test(toHer),
          toHer.split(nl)[0]);
        check('and the answer names who is bringing it',
          /On the way to you now — /.test(toHer),
          toHer.split(nl).find((l) => /on the way/i.test(l)) ?? '');
        // AND THE SPOT SHE IS ASKED FOR IS ACTUALLY TAKEN.
        //
        // Measured in the test run of 15 December: the base asked her for her
        // exact spot, she tapped it, and the pin was answered with the service
        // menu and "pick a number first and then send that again" - while the
        // associate's card read "NO PIN FOR THE DOOR - ring before you set
        // off" and she was holding the answer. Nothing had recorded WHICH
        // order the asking was about, and a pin with no owner belongs to no
        // conversation.
        check('asking her for her spot writes down which order it is for',
          repo.pinWantedFor(hers) === waiting.no, repo.pinWantedFor(hers));
        const pinned = await watching(async () => {
          const got = (await handleIncoming({
            phone: hers,
            text: '',
            channel: 'whatsapp',
            location: { latitude: 6.8094, longitude: -58.1561, label: 'the blue gate' },
          })) as { text?: string }[];
          toHerAboutThePin = got.map((o) => o.text ?? '').join(nl);
        });
        check('and her tap lands on the order rather than the service menu',
          repo.findOrder(waiting.no)?.location !== null &&
            !/What can we help you with/i.test(toHerAboutThePin),
          toHerAboutThePin.split(nl)[0]);
        check('and goes to the associate carrying it, in her own words for the place',
          pinned.some((m) => /the new address is pinned/i.test(m.body) && /the blue gate/.test(m.body)),
          pinned.map((m) => m.body.split(nl)[0]).join(' | '));

        // AND A SHOP ACTUALLY IN PROGRESS STILL WINS. Four digits from
        // somebody adding to a basket right now are an aisle or a quantity
        // before they are anybody's door code.
        const shopper = repo.searchProducts('', undefined, 1)[0];
        if (shopper) {
          repo.setCartQty(hers, shopper.id, 1);
          const midShop = (await handleIncoming({
            phone: hers,
            text: repo.deliveryCodeFor(waiting.no),
            channel: 'whatsapp',
          })) as { text?: string }[];
          check('but a basket being added to right now still comes first',
            !midShop.map((o) => o.text ?? '').join(' ').includes(waiting.no));
          repo.clearCart(hers);
        }

        // AND THE BUTTON ITSELF HAS TO WORK, WHICH IS NOT THE SAME CHECK.
        //
        // Every check here types `take`. The CARD carried `confirm_N` - the
        // parcel's Accept, which a telephoned-in job cannot take - so tapping
        // Accept reached the status gate with a word that does not apply to
        // one of these and answered with the associate help text, leaving the
        // job unclaimed. Nobody could ever accept one of these BY TAPPING.
        // Reported twice from the road before it was found, because a typed
        // `take` works and that is all the suite ever sent.
        //
        // So this one reads the id off the card that was actually sent and
        // puts it through the translator a real tap goes through.
        const { readButtonId } = await import('../button-ids.ts');
        const offers: { id: string; title: string }[] = [];
        const realWarn2 = console.warn;
        console.warn = (...a: unknown[]): void => {
          const line = a.map((x) => String(x)).join(' ');
          const at = line.indexOf('dropping outbound message:');
          if (at < 0) return;
          try {
            const q = JSON.parse(line.slice(at + 26).trim()) as {
              to?: string;
              interactive?: { action?: { buttons?: { reply?: { id?: string; title?: string } }[] } };
            };
            if (q.to === kitchen.whatsapp) return;
            for (const b of q.interactive?.action?.buttons ?? []) {
              if (b.reply?.id) offers.push({ id: b.reply.id, title: b.reply.title ?? '' });
            }
          } catch { /* not one of ours */ }
        };
        let tapJob = '';
        try {
          const bookedTap = await handleOutletMessage(
            kitchen,
            'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown',
          );
          tapJob =
            (bookedTap as { text?: string }[])
              .map((o) => o.text ?? '')
              .join(' ')
              .match(/UPL-\d{5}/)?.[0] ?? '';
          await new Promise((r) => setTimeout(r, 200));
        } finally {
          console.warn = realWarn2;
        }
        const theAccept = offers.find((b) => b.title === 'Accept');
        check('the Accept on the offer is the one that claims the job',
          theAccept?.id.startsWith('take_') === true,
          `${theAccept?.title ?? '(no Accept button)'} = ${theAccept?.id ?? ''}`);
        const asTyped = theAccept ? readButtonId(theAccept.id) : null;
        check('and the tap translates to a command the base acts on', asTyped !== null, String(asTyped));
        if (tapJob && asTyped) {
          const taker = repo.listAssociates().find((a) => repo.openJobsFor(a.phone).length === 0);
          if (taker) {
            const back = (await handleDriverMessage(asTyped, taker.phone)) as { text?: string }[];
            check('and TAPPING it - not typing - makes the job theirs',
              repo.findOrder(tapJob)?.driverPhone === taker.phone.replace(/[^0-9]/g, ''),
              (back[0]?.text ?? '').split(nl)[0]);
            repo.setOrderStatus(tapJob, 'cancelled');
          }
        }

        // AND THE WORD ON THAT BUTTON HAS TO WORK AS A WORD.
        //
        // Patrice found this one: an associate typing `accept` - the word
        // printed on the button they were looking at - was told "a delivery
        // associate can mark an order uplifted, delivered, or returned",
        // which lists three moves, none of them the one the job was waiting
        // for, and never mentions accepting at all.
        const booked2 = await handleOutletMessage(
          kitchen,
          'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown',
        );
        const no2 = (booked2 as { text?: string }[])
          .map((o) => o.text ?? '')
          .join(' ')
          .match(/UPL-\d{5}/)?.[0];
        if (no2) {
          const short2 = String(Number(no2.replace(/[^0-9]/g, '')));
          const other = repo.listAssociates().find((a) => repo.openJobsFor(a.phone).length === 0);
          if (other) {
            const byWord = (await handleDriverMessage(`${short2} accept`, other.phone)) as {
              text?: string;
            }[];
            check('the word on the button works as a word',
              repo.findOrder(no2)?.driverPhone === other.phone.replace(/[^0-9]/g, ''),
              (byWord[0]?.text ?? '').split(nl)[0]);
            // AND A REFUSAL IS NEVER READ AS AN ACCEPTANCE. The moment
            // "accept" claims a job, "I can't take it" claims it too - and a
            // job quietly assigned to somebody who just refused it is a
            // customer waiting on a bag nobody is carrying. The apostrophe is
            // the CURLY one a telephone keyboard types.
            repo.setOrderStatus(no2, 'cancelled');
          }
        }
        const booked3 = await handleOutletMessage(
          kitchen,
          'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown',
        );
        const no3 = (booked3 as { text?: string }[])
          .map((o) => o.text ?? '')
          .join(' ')
          .match(/UPL-\d{5}/)?.[0];
        const free = repo.listAssociates().find((a) => repo.openJobsFor(a.phone).length === 0);
        if (no3 && free) {
          const short3 = String(Number(no3.replace(/[^0-9]/g, '')));
          // The curly apostrophe is the one a telephone keyboard actually
          // types, and `can'?t` does not match it.
          const refused = (await handleDriverMessage(
            `${short3} I can\u2019t take it`,
            free.phone,
          )) as { text?: string }[];
          check('a refusal typed with a telephone\'s apostrophe does not claim the job',
            repo.findOrder(no3)?.driverPhone === '',
            (refused[0]?.text ?? '').split(nl)[0]);
          // AND A WORD IT CANNOT APPLY NAMES THE MOVE THAT EXISTS, rather
          // than reciting the three words the parser knows.
          const stuck = (await handleDriverMessage(`${short3} confirm`, free.phone)) as {
            text?: string;
          }[];
          check('an unusable word points at the move the job is waiting for',
            /not yours yet/.test(stuck[0]?.text ?? '') && /Accept/.test(stuck[0]?.text ?? ''),
            (stuck[0]?.text ?? '').split(nl)[0]);
          await handleDriverMessage(`${short3} take`, free.phone);
          const mineNow = (await handleDriverMessage(`${short3} confirm`, free.phone)) as {
            text?: string;
          }[];
          check('and once it is theirs it points at Uplifted instead',
            /is yours/.test(mineNow[0]?.text ?? '') && /Uplifted/.test(mineNow[0]?.text ?? ''),
            (mineNow[0]?.text ?? '').split(nl)[0]);
          repo.setOrderStatus(no3, 'cancelled');
        }
        // AND THE SAME APOSTROPHE ON THE CUSTOMER'S SIDE. "that's all" is the
        // one thing a basket waits for, and typed on a telephone it ended no
        // shop at all.
        const { doneShopping } = await import('../aisles.ts');
        check('a shop ends on "that\'s all" however the apostrophe is typed',
          doneShopping('that\u2019s all') && doneShopping("that's all") && doneShopping('thats all'));
        check('and on "I am done" the same way',
          doneShopping('I\u2019m done') && doneShopping("I'm done"));
        check('but not on a sentence that merely contains the words',
          !doneShopping('that\u2019s all I need from the fresh produce'));
        check('and an unclaimed telephoned-in one offers Accept, not Uplifted',
          nextActions(job.orderNo, 'pending', 'driver', { alreadyMade: true, mine: false })
            .map((b) => b.title).join() === 'Accept',
          nextActions(job.orderNo, 'pending', 'driver', { alreadyMade: true, mine: false })
            .map((b) => b.title).join());
        let took = '';
        // AND THE PAIR REACHES THE KITCHEN. Cutting this send left the suite
        // silent: the words were still built, and read by the checks above,
        // and went nowhere.
        const atUplift = await watching(async () => {
          took = said(await handleDriverMessage(`${job.orderNo} uplifted`, rider.phone));
        });
        check('an associate can uplift a telephoned-in delivery',
          !/wait for the kitchen/i.test(took) &&
            repo.findOrder(job.orderNo)?.status === 'on_the_way',
          took.replace(/\n/g, ' ').slice(0, 70));
        const mine = atUplift.filter((m) => m.to === kitchen.whatsapp);
        check('and the kitchen is sent two messages at that moment',
          mine.length === 2, `${atUplift.length} out, ${mine.length} to the shop`);
        check('the first telling the cook the food has gone',
          /has it and is on the way/.test(mine[0]?.body ?? '') &&
            /Forward the next message/.test(mine[0]?.body ?? ''),
          (mine[0]?.body ?? 'nothing').split(nl)[0]);
        check('and the second being the one to forward, with the code',
          /is on its way/.test(mine[1]?.body ?? '') &&
            /code is \*\d{4}\*/.test(mine[1]?.body ?? ''),
          (mine[1]?.body ?? 'nothing').split(nl)[0]);
        // THE RECORD, read where it is actually kept. This check used to cast
        // the order record to something with a `codeSentAt` and compare it to
        // an empty string. No such field is on that record - it is on the
        // archive row - so it compared `undefined` and was true under any
        // code at all. It occupied the slot and tested nothing.
        check('and the code is recorded as having reached them',
          Boolean(repo.allOrders().find((o) => o.orderNo === job.orderNo)?.codeSentAt),
          JSON.stringify(repo.allOrders().find((o) => o.orderNo === job.orderNo)?.codeSentAt));
      }
    }

    /* --- and when nobody takes the job at all -------------------------- */

    {
      const { nobodyAskedYet, reportTheOffer } = await import('../staff.ts');
      const { chase, unclaimedNotice, tellTheShop } = await import('../stalls.ts');
      await handleOutletMessage(kitchen, 'delivery');
      const out = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown'));
      const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
      if (!job) {
        check('a job to leave unclaimed', false, out.slice(0, 60));
        return;
      }

      // THE BOOKING THREW THE OUTCOME AWAY, so a kitchen was told "looking for
      // somebody now" whether the offer reached the whole band or nobody was
      // asked at all. A cook cannot tell a job being carried from one nobody
      // ever saw.
      const busy = nobodyAskedYet(job.orderNo, true);
      const none = nobodyAskedYet(job.orderNo, false);
      check('a queued job and an unasked one are different messages',
        busy !== none && busy.includes(job.orderNo) && none.includes(job.orderNo),
        `${busy.split(nl)[0]} || ${none.split(nl)[0]}`);
      check('queued says it goes out when somebody finishes',
        /every delivery associate is out/.test(busy) && /moment somebody finishes/.test(busy),
        busy.split(nl)[0]);
      check('and nobody on duty says to ring the base',
        /nobody could be asked/.test(none) && /Ring the base/.test(none),
        none.split(nl)[0]);
      check('and both say the customer has not been told',
        /reached your customer/.test(busy) && /reached your customer/.test(none),
        `${busy.includes('customer')} ${none.includes('customer')}`);

      // AND IT REACHES THE KITCHEN. The booking does not wait for the offer -
      // a cook should not be held while cards go out to a band - so this was
      // written inline in a `.then` no check could call, and a pass that
      // replaced the send with a discard drew nothing. It is a named function
      // now, and this is it being run.
      repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'delivery');
      // The booking above fans the offer out without waiting for it; those
      // cards are addressed to associates and land a moment later, so they
      // are let settle and then not counted.
      await new Promise((r) => setTimeout(r, 200));
      const toShop = (m: { to: string }): boolean => m.to === kitchen.whatsapp;
      const queued = (await watching(() =>
        reportTheOffer(kitchen.whatsapp, job.orderNo, 'all_busy'))).filter(toShop);
      check('a queued job is reported to the kitchen, not swallowed',
        queued.length === 1 && /every delivery associate is out/.test(queued[0]?.body ?? ''),
        queued.map((m) => m.body.slice(0, 40)).join(' | ') || 'nothing sent');
      const unasked = (await watching(() =>
        reportTheOffer(kitchen.whatsapp, job.orderNo, 'no_drivers'))).filter(toShop);
      check('and so is a job nobody could be asked about',
        unasked.length === 1 && /nobody could be asked/.test(unasked[0]?.body ?? ''),
        unasked.map((m) => m.body.slice(0, 40)).join(' | ') || 'nothing sent');
      const fine = (await watching(() =>
        reportTheOffer(kitchen.whatsapp, job.orderNo, 'sent'))).filter(toShop);
      check('and an offer that reached somebody says nothing at all',
        fine.length === 0, fine.map((m) => m.body.slice(0, 30)).join(' | '));

      // AND AFTER THAT, NOTHING, however the evening went. The sweep that
      // finds the stall told the base - the one party not standing over a bag
      // of food going cold.
      const waited = unclaimedNotice(job, 10);
      check('an unclaimed job is reported to the kitchen itself',
        waited.includes(job.orderNo) && /nobody has taken it yet, 10 minutes on/.test(waited),
        waited.split(nl)[0]);
      check('and tells them what they can do about it',
        /Hold the food back/.test(waited) && waited.includes(`${job.orderNo} cancel`),
        waited.split(nl).at(-1));
      check('and that their customer still knows nothing',
        /not been told it is coming/.test(waited), waited);

      // AND THE SWEEP PUTS IT IN FRONT OF THEM. Inverting the one guard below
      // - so the shop with food going cold was the only party not told - drew
      // no failure at all while these checks read the words and nothing else.
      const swept = await watching(() => tellTheShop({ order: job, minutes: 12 }));
      check('the sweep sends that notice to the shop itself',
        swept.length === 1 && swept[0]?.to === kitchen.whatsapp &&
          /nobody has taken it yet, 12 minutes on/.test(swept[0]?.body ?? ''),
        swept.map((m) => `${m.to}: ${m.body.slice(0, 40)}`).join(' | ') || 'nothing sent');

      // THE BASE WAS BEING TOLD TO CHASE A KITCHEN FOR ITS OWN TELEPHONE
      // CALL: "A Taste of Guyana has not accepted it. Ring the kitchen - they
      // may not have seen the ticket", about an order that kitchen booked.
      const unclaimed = chase(job);
      check('the base is not sent to chase the kitchen that booked it',
        !/has not accepted it/.test(unclaimed) && /Nobody has taken it/.test(unclaimed),
        unclaimed);
      repo.assignDriver(job.orderNo, repo.listAssociates()[0]?.phone ?? '5926001111');
      check('and once taken it points at the associate',
        /not collected yet/.test(chase(repo.findOrder(job.orderNo)!)),
        chase(repo.findOrder(job.orderNo)!));
      // AND THE SHOP IS NOT TOLD IT IS UNCLAIMED once somebody has it. The
      // notice says "nobody has taken it yet", which about a job on a bike
      // would send a cook chasing a delivery that is already moving.
      const carried = await watching(() =>
        tellTheShop({ order: repo.findOrder(job.orderNo)!, minutes: 20 }));
      check('but a job somebody is carrying is not reported as unclaimed',
        carried.length === 0, carried.map((m) => m.body.slice(0, 40)).join(' | '));

      // AN ORDER PLACED THROUGH THE BASE IS UNTOUCHED: there the kitchen
      // really has not accepted a ticket, and ringing it is the right move.
      const theirs = repo.allOrders().filter((o) => o.kind === 'restaurant' && o.outlet).at(-1);
      if (theirs) {
        const t = repo.findOrder(String(theirs.orderNo))!;
        const old = chase({ ...t, status: 'pending' });
        check('a ticket the kitchen has not accepted still says to ring them',
          /has not accepted it/.test(old) && /may not have seen the ticket/.test(old), old);
      }
    }

    /* --- an accept is the restaurant's business and nobody else's ------ */

    {
      const { handleDriverMessage } = await import('../staff.ts');
      const { config } = await import('../config.ts');
      await handleOutletMessage(kitchen, 'delivery');
      const out = said(await handleOutletMessage(
        kitchen, 'deliver 592 600 1234 for Shawn Jacobs, 12 Lamaha Street, Queenstown'));
      const job = repo.findOrder(out.match(/UPL-\d{5}/)?.[0] ?? '');
      const band = repo.listAssociates();
      // WITH FREE HANDS. This base runs one job at a time and by this point
      // the first associate in the book is holding one, so the tap came back
      // "finish that one first" and nothing was sent anywhere - which read as
      // the accept telling nobody.
      const free = band.find((a) => repo.openJobsFor(a.phone).length === 0);
      if (!job || !free) {
        check('a job and a free associate to accept it', false,
          `job ${job?.orderNo ?? 'none'}, ${band.length} associates, none free`);
        return;
      }

      // ONLY THE RESTAURANT HEARS THAT A JOB WAS ACCEPTED.
      //
      // Asked for outright, and measured as already true - but nothing held
      // it in place. The offer fans out to everybody in the band, so the
      // tempting thing to add later is a "taken" notice to the others, or a
      // line to the base; both would put this moment in front of people who
      // cannot act on it, and the second would start the kitchen wondering
      // why the base is in its chat.
      //
      // Read from the send path itself rather than from a wrapper: with no
      // credentials every outbound message is logged before being dropped,
      // which is the only place that sees ALL of them.
      //
      // AFTER THE BOOKING'S OWN FAN-OUT HAS SETTLED. The offer goes out
      // without being awaited - deliberately, so a cook is not held while
      // messages reach a band - which means its sends land a moment later.
      // Captured naively, this check caught the OFFER going to two
      // associates and reported it as the accept messaging the wrong people.
      await new Promise((r) => setTimeout(r, 150));
      // And the kitchen has to be reachable, or the one send worth counting
      // is dropped before it is made: the window is measured from the last
      // message IN, and this scratch book has none from this shop.
      repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'delivery');

      let took = '';
      const went = (
        await watching(async () => {
          took = ((await handleDriverMessage(`${job.orderNo} take`, free.phone)) as {
            text?: string;
          }[])
            .map((o) => o.text ?? '')
            .join(nl);
        })
      ).map((m) => m.to);

      check('the tap is accepted', /is yours/.test(took), took.slice(0, 90));
      check('accepting messages exactly one party',
        went.length === 1, `${went.length}: ${went.join(', ')} — told ${took.slice(0, 50)}`);
      check('and that party is the restaurant',
        went[0] === kitchen.whatsapp, `${went[0]} vs ${kitchen.whatsapp}`);
      check('the rest of the band is not told it has gone',
        !went.some((p) => band.some((a) => a.phone === p)), went.join(', '));
      check('and neither is the base',
        !went.some((p) => config.staffNumbers.includes(p)), went.join(', '));

      // --- ONE JOB, THREE CARDS, A NUMBER ON EVERY ONE OF THEM ----------
      //
      // Measured on UPL-00060, walking the evening through as a restaurant
      // would read it: the card that comes back on accepting carried the
      // kitchen's name and street and nothing else. No number to ring and no
      // pin to follow - both sitting on the details card, which is a card
      // nobody opens unless something has already gone wrong.
      //
      // The offer card was worse: it printed "No number for the door - ring
      // the restaurant" without the restaurant's number anywhere on it.
      //
      // All three now read the pickup block from one pair of functions, so a
      // number cannot be on one card and missing from the next.
      const { upliftOfferCard, jobDetailsCard } = await import('../dispatch.ts');
      const live = repo.findOrder(job.orderNo)!;
      const cards: [string, string][] = [
        ['the offer', upliftOfferCard(live)],
        ['the card that comes back on accepting', took],
        ['the details card', jobDetailsCard(live)],
      ];
      for (const [which, card] of cards) {
        check(`${which} prints a number for the kitchen`,
          card.includes(kitchen.whatsapp), card.replace(/\n/g, ' / ').slice(0, 90));
        // WHERE IT SITS IS WHAT SAYS WHOSE IT IS. The label after the digits
        // is gone - it repeated the heading one line above it - so what has
        // to hold on all three cards is that the kitchen's number is in the
        // pickup block and not down among the customer's.
        const dropLine = card.split(nl).findIndex((l) => /\*(Deliver|Take) to:\*/.test(l));
        const numAt = card.split(nl).findIndex((l) => l.includes(kitchen.whatsapp));
        check(`and the kitchen's number sits in the pickup block on ${which}`,
          numAt >= 0 && (dropLine < 0 || numAt < dropLine),
          card.split(nl).find((l) => l.includes(kitchen.whatsapp)));
      }
      check('and the accepted card carries the pin for that counter',
        /Click the link below for the pickup:/.test(took) && /maps\?q=/.test(took),
        took.split(nl).slice(0, 6).join(' / '));
      // NOT THE CUSTOMER'S NUMBER UNDER THE COUNTER. The two numbers on these
      // cards are for different ends of the journey and a wrong call is made
      // by reading one as the other.
      check('and the customer is not the one printed at the pickup',
        !new RegExp(`${live.recipientPhone}[^\\n]*the restaurant`).test(took),
        live.recipientPhone);
    }

    /* --- a question does not take over the kitchen --------------------- */

    // A kitchen half way through a booking that types `pause` means `pause`.
    {
      const wrong: string[] = [];
      for (const [probe, want] of [
        ['pause', /Paused/],
        ['open', /taking orders|set to take orders|orders are switched on/],
        ['Good morning, we are open', /taking orders|set to take orders|orders are switched on/],
        ['help', /Kitchen commands/],
        ['orders', /order\(s\) for|Nothing waiting on you/i],
      ] as [string, RegExp][]) {
        await handleOutletMessage(kitchen, 'delivery');
        const got = said(await handleOutletMessage(kitchen, probe));
        if (!want.test(got)) wrong.push(`${probe} -> ${got.slice(0, 40)}`);
      }
      check('a command beats an open question every time',
        wrong.length === 0, wrong.join(' | '));
    }

    // AND A WAY OUT. A kitchen that started on the wrong customer must be
    // able to drop it, or the next number is collected against this address.
    {
      await handleOutletMessage(kitchen, 'delivery');
      await handleOutletMessage(kitchen, 'Sharon 592 600 1234');
      const dropped = said(await handleOutletMessage(kitchen, 'cancel'));
      check('cancel drops a half-finished booking',
        /Dropped it/.test(dropped) && /nothing booked/.test(dropped), dropped.slice(0, 70));
      check('and takes the customer with it',
        upliftDraftFor(kitchen).phone === '', JSON.stringify(upliftDraftFor(kitchen)));
    }

    // A NEW ASK STARTS CLEAN, or a new number would be collected against
    // last night's address.
    {
      await handleOutletMessage(kitchen, 'delivery');
      await handleOutletMessage(kitchen, 'Sharon 592 600 1234');
      await handleOutletMessage(kitchen, '12 Lamaha Street, Queenstown');
      await handleOutletMessage(kitchen, 'delivery');
      check('asking again wipes whatever was half-written',
        upliftDraftFor(kitchen).phone === '' && upliftDraftFor(kitchen).address === '',
        JSON.stringify(upliftDraftFor(kitchen)));
    }

    /* --- an answer that is not an answer ------------------------------- */

    {
      await handleOutletMessage(kitchen, 'delivery');
      const notANumber = said(await handleOutletMessage(kitchen, 'the lady from Kitty'));
      check('words with no number are not taken as a telephone',
        /I did not catch a number in that/.test(notANumber) &&
          /who is it for/i.test(notANumber),
        notANumber.replace(new RegExp(nl, 'g'), ' / ').slice(0, 90));
      const before = repo.allOrders().length;
      await handleOutletMessage(kitchen, 'cancel');
      check('and nothing was booked along the way',
        repo.allOrders().length === before, String(repo.allOrders().length));
    }
  }
}
