/**
 * A kitchen saying it is open, and the base hearing when one has said nothing.
 *
 * `open` was the only word that started a paused kitchen again, matched on its
 * own and nothing else. A restaurant that paused last night and writes "Good
 * morning, we are open and ready to take orders" was told "Didn't catch an
 * order number", stayed paused, and believed it was trading.
 *
 * The same message matters for a second reason. WhatsApp only carries an
 * order ticket to a number that has written in during the last 24 hours, so a
 * kitchen that says nothing in the morning does not see its first order. The
 * second half of this file tells the base, so that somebody can ring.
 */
import { config, dayAtTheShop } from './config.ts';
import * as repo from './db/repo.ts';
import { hoursStatus, opensTodayAt, minutesIntoTheDay } from './hours.ts';
import { sendText } from './channels/whatsapp-send.ts';

/* ------------------------------------------------------- reading the words */

/** Lower case, no accents on the apostrophe, no decoration. `?` is kept. */
function plain(said: string): string {
  return String(said ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}?\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HELLO =
  /^(?:(?:a )?(?:very )?(?:good|happy|blessed) (?:morning|afternoon|evening|night|day|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|morning|afternoon|evening|hi|hello|hey|greetings|yes|ok|okay)(?: (?:all|everyone|everybody|team|base|there|guys|family|next minute(?: delivery)?))?(?: |$)/;

const GOODBYE =
  /(?:^| )(?:thank you|thanks|many thanks|please|have a (?:good|great|nice|lovely|blessed|productive) (?:day|one|morning|afternoon|evening|night))$/;

/** Everything that may follow "we are open" without changing what it says. */
const AFTER = [
  'now', 'today', 'again', 'this morning', 'this afternoon', 'this evening', 'tonight',
  'for orders', 'for business', 'for the day', 'for delivery', 'for deliveries',
  '(?:and )?(?:now )?(?:ready|available|able)(?: (?:to (?:take|receive|accept|start taking)(?: your| new)? orders|for (?:orders|business|the day)|to (?:go|serve|start|cook)))?',
  '(?:and )?(?:now )?(?:taking|accepting|receiving)(?: new)? orders',
  'to (?:take|receive|accept|start taking)(?: new)? orders',
].join('|');

// "were" is "we're" with its apostrophe dropped. "we were open" is yesterday,
// and does not fit: nothing may stand between the subject and `open`.
const WHO = '(?:we are|we re|were|we|(?:the |our )?(?:restaurant|kitchen|shop|store)(?: is|s)?)';
const HOW = '(?:(?:now|already|officially|also|back|both) )?';

const SAYS_OPEN = new RegExp(
  `^(?:(?:${WHO} )?${HOW}open(?:ed)?(?: (?:${AFTER}))*` +
    `|${WHO} ${HOW}(?:ready|taking|accepting|receiving)(?: (?:to (?:take|receive|accept)|for))?(?: new)? orders(?: (?:now|today|again))?)$`,
);

/**
 * Is this kitchen saying, plainly, that it is open now?
 *
 * The WHOLE message has to be accounted for, which is what keeps the
 * lookalikes out without a list of them: "we are not open", "we open at 10",
 * "we will be open later" and "we are open but no chicken" each leave a word
 * over, and a word left over means no. A kitchen switched on by mistake is
 * customers ordering food nobody is cooking, so anything unclear changes
 * nothing.
 */
export function saysItIsOpen(said: string, outletName = ''): boolean {
  let t = plain(said);
  if (!t || t.includes('?')) return false;

  // The restaurant calling itself by its own name is "we".
  const name = plain(outletName);
  if (name && ` ${t} `.includes(` ${name} `)) {
    t = ` ${t} `.replace(` ${name} `, ' the restaurant ').replace(/\s+/g, ' ').trim();
    // "We at A Taste of Guyana are open" and "this is A Taste of Guyana, we are open".
    t = t
      .replace(/\bwe at the restaurant are\b/, 'we are')
      .replace(/\bthis is the restaurant (?=we\b|were\b)/, '')
      .replace(/^the restaurant (?:here )?(?=we\b|were\b)/, '')
      .replace(/(^| )the restaurant are\b/, '$1the restaurant is');
  }

  // Twice, for "Hello, good morning".
  for (let i = 0; i < 2; i += 1) t = t.replace(HELLO, '').trim();
  t = t.replace(/^(?:this is )?the restaurant (?:here )?(?=we\b|were\b)/, '');
  for (let i = 0; i < 2; i += 1) t = t.replace(GOODBYE, '').trim();
  return SAYS_OPEN.test(t);
}

/* ----------------------------------------------------------- what it hears */

type Part = 'any' | 'morning' | 'lunch' | 'afternoon' | 'evening';

/**
 * The greetings, chosen by Patrice on 19 December 2026.
 *
 * `cooks` marks the ones about pots and food, which a grocery is not sent.
 * The `id` is what is remembered, so a line may be reworded or moved without
 * anybody being sent it again early. Never reuse one.
 */
export const OPEN_GREETINGS: { id: string; when: Part; text: string; cooks?: true }[] = [
  { id: 'a1', when: 'any', cooks: true, text: 'You cook, we carry. Let\u2019s have a good day!' },
  { id: 'a2', when: 'any', cooks: true, text: 'Your kitchen, our wheels. Ready when you are.' },
  { id: 'a3', when: 'any', cooks: true, text: 'Good food makes a good day. Thank you for yours.' },
  { id: 'a4', when: 'any', text: 'Thank you for the work you and your team put in.' },
  { id: 'a5', when: 'any', cooks: true, text: 'Wishing you hot pots and happy customers.' },
  { id: 'a6', when: 'any', text: 'May everything come out just right today.' },
  { id: 'm1', when: 'morning', text: 'Have a productive day!' },
  { id: 'm2', when: 'morning', text: 'Morning, morning! Have a good one.' },
  { id: 'm3', when: 'morning', text: 'Good to hear from you. Have a lovely day!' },
  { id: 'm4', when: 'morning', text: 'Thank you for starting the day with us.' },
  { id: 'm5', when: 'morning', text: 'Wishing you and the team a smooth day.' },
  { id: 'm6', when: 'morning', text: 'Wishing you a sweet day\u2019s business.' },
  { id: 'm7', when: 'morning', text: 'Here\u2019s to a good day\u2019s business.' },
  { id: 'm8', when: 'morning', cooks: true, text: 'May the pots stay hot and the orders keep coming!' },
  { id: 'p1', when: 'lunch', cooks: true, text: 'Good afternoon! Wishing you a busy lunch.' },
  { id: 'p2', when: 'afternoon', text: 'Hope the day is going well. Let\u2019s keep it moving.' },
  { id: 'p3', when: 'afternoon', text: 'Good afternoon! All the best for the rest of the day.' },
  { id: 'e1', when: 'evening', text: 'Good evening! Wishing you a smooth night.' },
  { id: 'e2', when: 'evening', cooks: true, text: 'Good evening! Dinner time is our time.' },
  { id: 'e3', when: 'evening', text: 'Wishing you a steady evening.' },
  { id: 'e4', when: 'evening', cooks: true, text: 'Have a good evening, and thank you for cooking for our customers.' },
];

/** Which greetings suit this hour, where the shop is. */
export function greetingsFor(minutes: number, kind: repo.OutletKind): typeof OPEN_GREETINGS {
  const hour = Math.floor(minutes / 60);
  const parts: Part[] =
    hour >= 4 && hour < 12
      ? ['any', 'morning']
      : hour >= 12 && hour < 14
        ? ['any', 'lunch', 'afternoon']
        : hour >= 14 && hour < 17
          ? ['any', 'afternoon']
          : ['evening'];
  return OPEN_GREETINGS.filter((g) => parts.includes(g.when) && (kind !== 'grocery' || !g.cooks));
}

/**
 * Switches the kitchen on and says so.
 *
 * The fact first, always, because it is the one thing they need: are orders on
 * or not? The greeting is for the first time in a day. "Have a productive day"
 * to somebody coming off a two o'clock pause reads like a machine.
 *
 * A kitchen writing before its own opening time is told when orders begin
 * rather than that they have: its hours still hold customers back until then.
 */
export function openTheKitchen(outlet: repo.Outlet, now = new Date()): string {
  repo.setOutletAccepting(outlet.code, true);

  const status = hoursStatus(outlet.hours, now);
  const later = status.state === 'closed' ? status.opensAt : null;
  const shut = status.state === 'closed';
  const first = repo.openedFirstToday(outlet.id, dayAtTheShop(now));

  if (!first && !shut) return `Thank you. ${outlet.name} is taking orders again. ✅`;

  const fact = !shut
    ? `Thank you, ${outlet.name}. You are now taking orders. ✅`
    : later
      ? `Thank you, ${outlet.name}. You are set to take orders from ${later}, when your hours begin. ✅`
      : `Thank you, ${outlet.name}. Your orders are switched on, but your hours say you are closed.`;
  // Different hours today is the base's to change, and they should know to ask.
  const ask = shut ? 'If you are open now, ring the base to change your hours.' : '';

  const greeting = first
    ? repo.nextOpenGreeting(
        outlet.id,
        greetingsFor(minutesIntoTheDay(now) ?? 0, outlet.kind).map((g) => g.id),
      )
    : '';
  const line = OPEN_GREETINGS.find((g) => g.id === greeting)?.text ?? '';
  return [fact, ask, line].filter(Boolean).join('\n');
}

/* ------------------------------------------------- the one that said nothing */

/** "5 hours", "2 days". Rounded down: it must never claim more than is true. */
function howLongSince(last: Date, now: Date): string {
  const hours = Math.floor((now.getTime() - last.getTime()) / 3_600_000);
  if (hours < 48) return `${hours} hours`;
  return `${Math.floor(hours / 24)} days`;
}

export function silentNotice(outlet: repo.Outlet, last: Date | null, now = new Date()): string {
  return [
    last
      ? `📵 *${outlet.name}* has not written to us for ${howLongSince(last, now)}.`
      : `📵 *${outlet.name}* has never written to us.`,
    '',
    'WhatsApp will hold their order tickets until they do.',
    ...(outlet.accepting ? [] : ['They are also still paused, so customers cannot order from them.']),
    '',
    `Ring them on +${outlet.whatsapp} and ask them to send *open*.`,
  ].join('\n');
}

/**
 * Has this kitchen's working day begun, with the day not yet over?
 *
 * A kitchen open round the clock, or whose hours nobody can read, has no
 * opening time to wait for, so it is asked about from a set hour instead.
 */
export function workingDayHasBegun(hours: string, now: Date): boolean {
  const minutes = minutesIntoTheDay(now);
  if (minutes === null) return false;
  const today = opensTodayAt(hours, now);
  if (today === 'shut') return false;
  if (today === null) return minutes >= config.silentKitchenHour * 60;
  return minutes >= today.opens && minutes < today.closes;
}

/**
 * One pass. Returns how many kitchens the base was told about.
 *
 * Once a day for each, remembered in the database so a restart does not say it
 * again. It is written down only when somebody was actually reached: the base
 * has a 24-hour window of its own, and an alert nobody received must still be
 * owed when they next write in.
 */
export async function sweepSilentKitchens(
  now = new Date(),
  tell: (to: string, body: string) => Promise<boolean> = sendText,
): Promise<number> {
  if (config.silentKitchenHour < 0) return 0;
  const today = dayAtTheShop(now);
  if (!today) return 0;

  let told = 0;
  for (const outlet of repo.listOutlets()) {
    if (!outlet.whatsapp || config.staffNumbers.includes(outlet.whatsapp)) continue;
    if (!workingDayHasBegun(outlet.hours, now)) continue;
    if (repo.serviceWindowOpen(outlet.whatsapp)) continue;
    if (repo.silenceToldOn(outlet.id) === today) continue;

    const reachable = config.staffNumbers.filter((n) => repo.serviceWindowOpen(n));
    if (reachable.length === 0) {
      warnOnce(`${today} ${outlet.code}`, outlet.name);
      continue;
    }

    const body = silentNotice(outlet, repo.lastInboundAt(outlet.whatsapp), now);
    let reached = false;
    for (const staff of reachable) {
      try {
        reached = (await tell(staff, body)) || reached;
      } catch (err) {
        console.error(`[silent] could not tell ${staff} about ${outlet.name}:`, err);
      }
    }
    if (!reached) continue;
    repo.markSilenceTold(outlet.id, today);
    told += 1;
    console.log(`[silent] base told that ${outlet.name} has not written in`);
  }
  return told;
}

const warned = new Set<string>();
function warnOnce(key: string, name: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(
    `[silent] ${name} has not written in, and no staff number can be reached to say so — send any message to the base number from a staff phone`,
  );
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startSilentKitchenWatch(): void {
  if (timer) return;
  if (config.silentKitchenHour < 0) {
    console.log('[silent] not watching for kitchens that have not written in (SILENT_KITCHEN_HOUR=-1)');
    return;
  }
  const look = (): void => {
    void sweepSilentKitchens().catch((err) => console.error('[silent] sweep failed:', err));
  };
  timer = setInterval(look, 120_000);
  timer.unref?.();
  console.log('[silent] telling the base when a kitchen opens without having written in');
}

export function stopSilentKitchenWatch(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
