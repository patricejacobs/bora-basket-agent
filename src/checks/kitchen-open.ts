/**
 * The checks for a kitchen saying it is open, and for the base hearing when
 * one has said nothing.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length.
 *
 * WHAT WAS MEASURED. A paused kitchen wrote "Good morning, we are open and
 * ready to take orders", was told "Didn't catch an order number", and stayed
 * paused. Only the bare word `open` started it again.
 */
import * as repo from '../db/repo.ts';
import { db } from '../db/index.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function kitchenOpenChecks(section: Section, check: Check): Promise<void> {
  const open = await import('../kitchen-open.ts');
  const { handleOutletMessage } = await import('../staff.ts');
  const { config: live } = await import('../config.ts');
  // Read-only everywhere else; a check has to be able to turn the watch off.
  const config = live as { silentKitchenHour: number; staffNumbers: string[] };
  const { opensTodayAt } = await import('../hours.ts');
  const said = (out: unknown[]): string =>
    out.map((o) => (o as { text?: string }).text ?? '').join('\n');
  /** A clock time in Guyana on Wednesday 16 December 2026. */
  const at = (clock: string, day = '2026-12-16'): Date => new Date(`${day}T${clock}:00-04:00`);

  section('A kitchen saying it is open, in a sentence');
  const NAME = 'A Taste of Guyana';
  {
    const opening = [
      'open', 'Open.', 'OPEN!', 'We are open', "We're open", 'We\u2019re open', 'were open', 'We open',
      'We are open and ready', 'We are open and ready to take orders',
      'We are open & ready to take orders', 'We are open for orders', 'We are open today',
      'we are now open', 'We are open for business', 'we are open for delivery',
      'Good morning, we are open', 'Good morning, we are open and ready to take orders',
      'Good morning team, we are open today. Thank you!', 'Hello, good morning. We are open',
      'Morning, we open', 'Hi, we are open 😊', 'open today', 'Now open',
      'Good morning, A Taste of Guyana is open', 'A Taste of Guyana is now open',
      'This is A Taste of Guyana, we are open', 'We at A Taste of Guyana are open and ready',
      'The kitchen is open', 'We are ready to take orders', 'We are taking orders',
      'We are open and taking orders now', 'Good evening, we are open tonight',
    ];
    const missed = opening.filter((s) => !open.saysItIsOpen(s, NAME));
    check(`all ${opening.length} ways of saying it are read`, missed.length === 0,
      missed.length ? `missed ${JSON.stringify(missed)}` : 'none missed');

    const notOpening = [
      'Are we open?', 'we are open?', 'We are not open today', "We aren't open", 'We not open',
      'We open at 10', 'We are open from 10', 'We will be open later', 'We are opening soon',
      'We were open yesterday', 'we are open tomorrow', 'We are open but no chicken',
      'We are closed', 'not open', 'Open at 10', 'is the base open', 'when are you open',
      '7 ready', 'ready', '7 confirm', 'ORD-00007 ready', 'we are ready', 'orders', 'pause',
      'Good morning', 'Thank you', 'open Sunday', 'we are open till 9', 'open the gate',
      'the gate is open', 'we never open', 'deliver 592 600 1234, 12 Open Street, Kitty',
      '', '?',
    ];
    const wrongly = notOpening.filter((s) => open.saysItIsOpen(s, NAME));
    check(`and none of the ${notOpening.length} lookalikes is`, wrongly.length === 0,
      wrongly.length ? `wrongly read ${JSON.stringify(wrongly)}` : 'none read');
  }

  section('What it does, and what the kitchen hears');
  const kitchen = repo.listOutlets('restaurant').find((o) => o.whatsapp);
  check('there is a kitchen to try it on', Boolean(kitchen));
  if (!kitchen) return;

  const before = { hours: kitchen.hours, accepting: kitchen.accepting };
  const fresh = (): repo.Outlet => repo.outletById(kitchen.id)!;
  const setHours = (h: string): void => {
    db.prepare(`UPDATE outlets SET hours = ? WHERE id = ?`).run(h, kitchen.id);
  };
  const unmet = (): void => {
    db.prepare(
      `UPDATE outlets SET opened_on = '', open_greetings_used = '', silence_told_on = '' WHERE id = ?`,
    ).run(kitchen.id);
  };
  const staffBefore = [...config.staffNumbers];
  const hourBefore = config.silentKitchenHour;

  try {
    setHours('24 hours');
    unmet();
    const say = async (t: string): Promise<string> => said(await handleOutletMessage(fresh(), t));

    await say('pause');
    check('a paused kitchen is paused', fresh().accepting === 0);
    const asked = await say('Are we open?');
    check('a question leaves it paused', fresh().accepting === 0, asked.slice(0, 80));
    await say('We are not open today');
    check('and so does saying they are not', fresh().accepting === 0);

    const first = await say('Good morning, we are open and ready to take orders');
    check('the sentence switches orders back on', fresh().accepting === 1, first);
    check('the fact comes first',
      first.startsWith(`Thank you, ${kitchen.name}. You are now taking orders. ✅`), first);
    check('with one greeting under it',
      open.OPEN_GREETINGS.some((g) => first.endsWith(`\n${g.text}`)), first);

    await say('pause');
    const again = await say('open');
    check('the second time that day is short',
      again === `Thank you. ${kitchen.name} is taking orders again. ✅`, again);
    check('and `open` switches it on as it always did', fresh().accepting === 1);

    unmet();
    await say('pause');
    const word = await say('open');
    check('the bare word is greeted exactly as the sentence is',
      word.startsWith(`Thank you, ${kitchen.name}. You are now taking orders. ✅\n`), word);
    check('`7 ready` is still about an order', !/taking orders/.test(await say('999999 ready')));

    // BEFORE ITS OWN HOURS, saying "now" would be untrue.
    setHours('Mon-Sat 10am-9pm');
    unmet();
    const early = open.openTheKitchen(fresh(), at('08:30'));
    check('a kitchen writing before its hours is told when orders begin',
      /set to take orders from 10:00am today/.test(early) && !/now taking orders/.test(early), early);
    const late = open.openTheKitchen(fresh(), at('21:30'));
    check('and one writing after them, the next time',
      /10:00am tomorrow/.test(late) && !/now taking/.test(late), late);

    // THE GREETINGS.
    section('Twenty-one greetings, and none of them twice too soon');
    check('there are twenty-one', open.OPEN_GREETINGS.length === 21, String(open.OPEN_GREETINGS.length));
    check('with no id used twice', new Set(open.OPEN_GREETINGS.map((g) => g.id)).size === 21);
    setHours('24 hours');
    unmet();
    const morning: string[] = [];
    for (let d = 1; d <= 28; d += 1) {
      const day = `2026-11-${String(d).padStart(2, '0')}`;
      morning.push(open.openTheKitchen(fresh(), at('09:00', day)).split('\n').at(-1) ?? '');
    }
    check('fourteen mornings bring fourteen different greetings',
      new Set(morning.slice(0, 14)).size === 14, morning.slice(0, 14).join(' | '));
    check('and no two mornings running bring the same one',
      morning.every((m, i) => i === 0 || m !== morning[i - 1]));

    const wordsAt = (clock: string, kind: repo.OutletKind = 'restaurant'): string =>
      open.greetingsFor(Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)), kind)
        .map((g) => g.text).join(' | ');
    check('nobody is wished a good morning in the evening', !/morning|lunch|the day/i.test(wordsAt('18:00')), wordsAt('18:00'));
    check('nor a good evening in the morning', !/evening|night|afternoon/i.test(wordsAt('09:00')));
    check('nor a busy lunch at four', !/lunch/i.test(wordsAt('16:00')) && /lunch/i.test(wordsAt('12:30')));
    check('and there is something to say at every hour',
      Array.from({ length: 24 }, (_, h) => h).every((h) =>
        open.greetingsFor(h * 60, 'restaurant').length > 0 && open.greetingsFor(h * 60, 'grocery').length > 0));
    check('a grocery is not wished hot pots', !/pots|cook|kitchen|dinner/i.test(wordsAt('09:00', 'grocery') + wordsAt('19:00', 'grocery')));

    // THE ALERT.
    section('The base is told when a kitchen has not written in');
    const staff = '5926009911';
    config.staffNumbers.splice(0, config.staffNumbers.length, staff);
    config.silentKitchenHour = 8;
    // Every other shop has written in, so this is about one kitchen.
    for (const o of repo.listOutlets()) if (o.whatsapp) repo.logMessage(o.whatsapp, 'in', 'whatsapp', 'x');
    repo.logMessage(staff, 'in', 'whatsapp', 'x');
    const quietFor = (phone: string, hours: number): void => {
      db.prepare(`UPDATE message_log SET created_at = ? WHERE phone = ? AND direction = 'in'`)
        .run(new Date(Date.now() - hours * 3_600_000).toISOString(), phone);
    };
    const sent: { to: string; body: string }[] = [];
    const sweep = (when: Date, works = true): Promise<number> =>
      open.sweepSilentKitchens(when, async (to, body) => {
        sent.push({ to, body });
        return works;
      });

    setHours('Mon-Sat 10am-9pm');
    unmet();
    check('a kitchen that has written in disturbs nobody', (await sweep(at('10:05'))) === 0 && sent.length === 0);

    quietFor(kitchen.whatsapp, 30);
    check('one that has not is left alone before it opens', (await sweep(at('09:59'))) === 0 && sent.length === 0);
    check('a send that failed is not counted as told',
      (await sweep(at('10:00'), false)) === 0 && repo.silenceToldOn(kitchen.id) === '');
    sent.length = 0;
    check('at opening time the base is told', (await sweep(at('10:02'))) === 1 && sent.length === 1 && sent[0]?.to === staff);
    const body = sent[0]?.body ?? '';
    check('by name, with the number to ring and what to ask for',
      body.includes(kitchen.name) && body.includes(`+${kitchen.whatsapp}`) && body.includes('*open*'), body);
    // `at` is a fixed day and the silence is measured back from today, so the
    // wording is read off the notice itself.
    const now = new Date();
    const notice = open.silentNotice(fresh(), new Date(now.getTime() - 30 * 3_600_000), now);
    check('and how long it has been', notice.includes('30 hours'), notice);
    check('it says so when they are paused as well',
      open.silentNotice({ ...fresh(), accepting: 0 }, null).includes('still paused')
        && !open.silentNotice({ ...fresh(), accepting: 1 }, null).includes('still paused'));
    check('once a day, not every two minutes', (await sweep(at('10:04'))) === 0 && sent.length === 1);
    check('and again the next day if they are still silent', (await sweep(at('10:02', '2026-12-17'))) === 1);

    unmet();
    sent.length = 0;
    check('nothing on a day it does not trade', (await sweep(at('11:00', '2026-12-20'))) === 0);
    check('nor after it has closed', (await sweep(at('21:30'))) === 0);
    setHours('24 hours');
    check('a kitchen open round the clock is asked about from eight',
      (await sweep(at('07:59'))) === 0 && (await sweep(at('08:00'))) === 1);

    unmet();
    sent.length = 0;
    quietFor(staff, 30);
    check('with no staff phone in reach nothing is written down as told',
      (await sweep(at('12:00'))) === 0 && sent.length === 0 && repo.silenceToldOn(kitchen.id) === '');
    repo.logMessage(staff, 'in', 'whatsapp', 'orders');
    check('so it arrives once the base writes in', (await sweep(at('12:02'))) === 1);

    unmet();
    config.silentKitchenHour = -1;
    check('and the whole watch can be switched off', (await sweep(at('12:00'))) === 0);

    check('opening times are read out of the hours',
      JSON.stringify(opensTodayAt('6pm-2am', at('20:00'))) === '{"opens":1080,"closes":1560}'
        && opensTodayAt('24 hours', at('20:00')) === null
        && opensTodayAt('Mon-Sat 8am-8pm', at('09:00', '2026-12-20')) === 'shut');
  } finally {
    unmet();
    setHours(before.hours);
    repo.setOutletAccepting(kitchen.code, Boolean(before.accepting));
    config.staffNumbers.splice(0, config.staffNumbers.length, ...staffBefore);
    config.silentKitchenHour = hourBefore;
    repo.logMessage(kitchen.whatsapp, 'in', 'whatsapp', 'x');
  }
}
