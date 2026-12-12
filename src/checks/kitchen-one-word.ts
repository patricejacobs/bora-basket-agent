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
    const { asksForAnUplift, upliftPromptFor, asksToBook, taxiEndAt } =
      await import('../outlet-uplift.ts');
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
      typed === upliftPromptFor(kitchen), `${typed.length} vs ${upliftPromptFor(kitchen).length}`);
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
  }
}
