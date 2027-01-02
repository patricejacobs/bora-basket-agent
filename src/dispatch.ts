/**
 * Who gets told what, once a restaurant order exists.
 *
 * A grocery order has one audience: the base picks it and drives it. Cooked food
 * has three, and they want different things at different moments:
 *
 *   the kitchen  — what to cook, and nothing about the customer's address
 *   the delivery associate    — where to collect, where to take it, who to ring, what to collect
 *   the base     — all of it, because someone has to notice when a kitchen goes quiet
 *
 * The delivery associate is deliberately told only when the food is actually ready. Sent at
 * order time they stand in a restaurant watching a fryer, which is how delivery
 * companies lose delivery associates.
 */
import { config, money } from './config.ts';
import { spokenName } from './spoken-name.ts';
import { pinForLandmark } from './landmark-memory.ts';
import { coordsFor } from './place-coords.ts';
import * as repo from './db/repo.ts';
import { sendText, sendButtons, sendTemplate, sendLinkButton } from './channels/whatsapp-send.ts';
import { pinPageLink, browserMapKey } from './pin-page.ts';
import {
  acceptButton,
  takeJobButton,
  callCustomerButton,
  describeAge,
  destAnswerButtons,
  liveTripActions,
  nextActions,
  statusLabel,
  wantedBy,
} from './order-status.ts';
import { summariseStored } from './menu-options.ts';
import { checkPin, servedSpot } from './pin-check.ts';
import {
  checkRange,
  describePin,
  mapsLink,
  distanceKm,
  formatDistance,
  saysTheSamePlace,
} from './location.ts';
import { notifyStaffOfNewOrder, warnStaff } from './notifications.ts';
import { jobStartsAt, stagePool, standings, describeStage, type Stage } from './nearby.ts';
import { waitingLine, taxiFare } from './taxi.ts';
import { asTariffPlace, findZone, plain } from './zones.ts';
import { languageFor } from './services.ts';
import { t } from './language.ts';

/** A pause the widening can be driven with, and the tests can shorten. */
const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    // Node waits for pending timers before it exits. A dispatch widening is
    // not a reason to hold a script open, and the suite would hang on it.
    timer.unref?.();
  });

/**
 * The associates near enough to a pickup to be worth telling.
 *
 * Three rules, and the last two matter more than the first.
 *
 * Distance is measured from the last position we know: a pin they shared, or
 * the doorstep of their last delivery. Anyone whose position is unknown, or
 * known but stale, is included — an associate who has not shared a pin would
 * otherwise stop receiving work and nobody would be able to say why.
 *
 * And if the filter leaves nobody at all, everybody is told. A long trip is a
 * complaint; an order nobody hears about is a customer who never gets dinner.
 */
/**
 * The associates who have clocked on.
 *
 * If nobody has, everybody is told instead. An associate who gets a job card
 * while off duty is mildly annoyed; an order nobody hears about is a customer
 * with no dinner and a kitchen with cooling food. Staff are warned, because a
 * shop running with nobody clocked on is something somebody should know.
 *
 * The same rule the distance filter follows: a filter that leaves nobody is a
 * filter that should not have run.
 */
/**
 * What to call the person doing THIS job.
 *
 * One register of people, and the word follows the job rather than the
 * person: the same associate may carry a bag at noon and a passenger at
 * four. The customer-facing strings have said it properly for a while, and
 * the suite sweeps them for it — but staff and associates were told
 * "delivery associate" whatever the job was, so a taxi with nobody to drive
 * it reported no delivery associate, and a handed-over trip arrived from
 * one.
 *
 * In one place, so the two halves of the shop cannot drift apart again.
 */
export function carrierWord(kind: string): string {
  return kind === 'taxi' ? 'chauffeur' : 'delivery associate';
}

/** The same word to open a sentence with. */
export function carrierWordCapped(kind: string): string {
  const word = carrierWord(kind);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function onDuty(associates: string[], kind: string): string[] {
  const working = associates.filter((phone) => repo.isOnDuty(phone));
  if (working.length > 0) return working;

  console.warn('[dispatch] nobody is clocked on - offering the job to everyone');
  void warnStaff(
    `No ${carrierWord(kind)} is clocked on. The job has gone to everyone - check somebody is working.`,
  ).catch(() => {});
  return associates;
}

function withinReach(
  associates: string[],
  pickup: { latitude: number; longitude: number } | null,
): string[] {
  const miles = config.associateRadiusMiles;
  if (miles <= 0 || !pickup) return associates;

  const radiusKm = miles * 1.60934;
  const freshAfter = Date.now() - config.associateLocationTtlMinutes * 60_000;

  const near = associates.filter((phone) => {
    const at = repo.getAssociateLocation(phone);
    if (!at) return true;
    if (new Date(at.updatedAt).getTime() < freshAfter) return true;
    return distanceKm(at, pickup) <= radiusKm;
  });

  if (near.length === 0) {
    console.warn(
      `[dispatch] no associate within ${miles} miles of the pickup — telling everyone instead`,
    );
    return associates;
  }
  return near;
}

/**
 * Tells a kitchen to stop cooking something that has been cancelled.
 *
 * Shared, because three different people can cancel an order and a kitchen
 * that keeps cooking is wasted food however it happened. Returns what to tell
 * whoever cancelled, so they know whether the kitchen actually heard.
 */
export async function tellKitchenCancelled(orderNo: string, hadAccepted = true): Promise<string> {
  const order = repo.findOrder(orderNo);
  if (!order?.outlet) return '';

  const outlet = repo.outletById(order.outlet.id);
  // A grocery needs calling off exactly as much as a kitchen does — somebody
  // is filling a bag — so this runs for both, and only the noun changes.
  const who = outlet?.kind === 'grocery' ? 'Shop' : 'Kitchen';
  if (!outlet?.whatsapp) return `⚠️ ${who} has no WhatsApp number — ring them to stop the order.`;

  const reason = order.cancelReason ? ` — ${order.cancelReason}` : '';
  // A shop that never accepted the ticket has not started, and telling it to
  // "stop" invites a worried phone call about work it never did.
  const what = hadAccepted
    ? 'Stop preparing it if you have started.'
    : 'Do not start it — ignore the ticket.';
  // AND ON A TELEPHONED-IN DELIVERY, THE HANDOFF RIDES ON THIS ONE.
  //
  // The customer has never messaged this base, so the only word that reaches
  // them is one the cook forwards. The block itself follows from
  // `tellTheKitchen`; saying "this delivery has been cancelled" twice - once
  // here with the reason, once there without it - was two messages where the
  // second added nothing. This notice keeps the reason, which is the useful
  // part, and asks for the forward.
  const forward =
    order.kind === 'uplift'
      ? String.fromCharCode(10) + String.fromCharCode(10) +
        'Forward the next message to your customer.'
      : '';
  try {
    await sendText(outlet.whatsapp, `🚫 *${order.orderNo} cancelled*${reason}.

${what}${forward}`);
    return `${who} told to stop.`;
  } catch (err) {
    console.error('[dispatch] could not tell the base about a cancellation:', err);
    return `⚠️ Could not tell the ${who.toLowerCase()} — ring them.`;
  }
}

/**
 * Calls off a job that associates have already been sent.
 *
 * Only matters once the food was cooked, because that is when a job card goes
 * out. Before then nobody has been asked to go anywhere.
 *
 * Sent to whoever is carrying it if that is known, and to everyone otherwise,
 * because the card went to several and there is no record of who read it. An
 * associate who gets a cancellation for a job they never took is mildly
 * confused; one who rides to a cancelled order has wasted a trip and arrives
 * at a kitchen with nothing for them.
 */
export async function tellAssociatesCancelled(orderNo: string): Promise<number> {
  const order = repo.findOrder(orderNo);
  if (!order) return 0;

  const told = order.driverPhone ? [order.driverPhone] : repo.associateNumbers();
  if (told.length === 0) return 0;

  const where = order.outlet?.name ?? 'the base';
  const reason = order.cancelReason ? ` - ${order.cancelReason}` : '';
  const body = [
    `🚫 *${order.orderNo} cancelled*${reason}.`,
    '',
    `Do not uplift it from ${where}. If you are already there, leave it with them.`,
  ].join(String.fromCharCode(10));

  let sent = 0;
  for (const associate of told) {
    try {
      if (await sendText(associate, body)) sent++;
    } catch (err) {
      console.error('[dispatch] could not call off an associate:', err);
    }
  }
  return sent;
}

/**
 * Everyone who needs to know a new order exists.
 *
 * The base always, and the kitchen too when the food is someone else's to cook.
 * One call so a future order path cannot tell one audience and forget the other
 * — which would read, from the customer's side, as a restaurant that never
 * started cooking.
 */
/**
 * A parcel offered to everyone who could take it.
 *
 * Short on purpose. This is a job somebody is deciding whether to accept, not
 * one they are driving to - the addresses, the numbers and the cash all arrive
 * on the uplift card once it is theirs. Everything shown here is something
 * that bears on the decision: how far, how much, and what it is.
 */
/**
 * Offers a job outward in rings, nearest first, widening on a timer.
 *
 * The one entry point for new work. It sends the first ring itself and
 * returns what happened to it; the widening runs on its own afterwards, so
 * the customer's "I am finding you a car" is not held up for thirty-five
 * seconds waiting to find out.
 *
 * Every stage re-reads the order. The commonest outcome by far is that
 * somebody accepted during the wait, and then there is nothing to widen —
 * a second card for a job that is already taken is how two associates end up
 * driving to one pickup.
 *
 * Nothing here can strand a job. If the narrow rings are empty the next one
 * runs immediately, and the last ring is everybody.
 */
export async function offerNearestFirst(orderNo: string): Promise<Dispatch> {
  const order = repo.findOrder(orderNo);
  if (!order) return 'no_drivers';

  const send = (no: string, who: string): Promise<Dispatch> =>
    // An uplift joins the two that need no kitchen: it is already cooked, and
    // `offerParcel` is where its card lives.
    order.kind === 'parcel' || order.kind === 'taxi' || order.kind === 'uplift'
      ? offerParcel(no, who)
      : dispatchToDrivers(no, who);

  const { bandMinutes, bandWaitSeconds, corridorMinutes, corridorWaitSeconds } = config.dispatch;
  const start = jobStartsAt(order);
  const told = new Set<string>();

  // One ring: everybody in it who has not already been told. Returns what to
  // say about it, and whether anybody at all was reached.
  const ring = async (stage: Stage): Promise<Dispatch> => {
    const live = repo.findOrder(orderNo);
    if (!live || live.status !== 'pending' && live.status !== 'ready') return 'sent';
    if (live.driverPhone) return 'sent';

    const pool = stagePool(start, standings(repo.associateNumbers()), stage, {
      bandMinutes,
      corridorMinutes,
    }).filter((phone) => !told.has(phone));

    if (pool.length === 0) return 'all_busy';

    let reached: Dispatch = 'all_busy';
    for (const phone of pool) {
      told.add(phone);
      const how = await send(orderNo, phone);
      // Written down, and only when a card actually arrived. `told` above
      // lives for the length of this call; this outlives it, which is what
      // lets a trip that changes afterwards reach the same people.
      if (how === 'sent') repo.recordOffer(orderNo, phone);
      if (how === 'sent') reached = 'sent';
      else if (how === 'no_drivers' && reached !== 'sent') reached = 'no_drivers';
    }
    console.log(
      `[dispatch] ${orderNo} offered to ${describeStage(stage, start)} — ${pool.length} associate(s), ${reached}`,
    );
    return reached;
  };

  const stages: Stage[] = ['band', 'corridor', 'everyone'];
  // The wait that comes BEFORE each stage: none before the first, then the
  // band's wait, then the corridor's.
  const waits = [0, bandWaitSeconds, corridorWaitSeconds];

  // Rings that reach nobody are not waited on. A wait exists to give the
  // people holding the card time to tap it, and an empty band has nobody
  // holding anything — so it falls straight through to the next ring. This
  // is also what keeps the answer honest: a kitchen marking food ready is
  // told "dispatched" or "waiting" based on what has actually happened by
  // the time it is told, not on what a timer will do half a minute later.
  let outcome: Dispatch = 'all_busy';
  let next = 0;
  for (; next < stages.length; next += 1) {
    outcome = await ring(stages[next]!);
    if (outcome === 'sent') {
      next += 1;
      break;
    }
  }

  // Whatever is left widens on its own. `void` rather than awaited: this is
  // called from the tool that books a job and from a kitchen marking food
  // ready, and neither should sit for half a minute.
  if (next < stages.length) {
    void (async () => {
      try {
        for (let i = next; i < stages.length; i += 1) {
          if (waits[i]! > 0) await wait(waits[i]! * 1000);
          const how = await ring(stages[i]!);
          // Somebody took it, or somebody new is now looking at it. Either
          // way the rings after this one still run: the card is not taken
          // away from anyone, and the order being accepted is checked at the
          // top of every ring.
          void how;
        }
      } catch (err) {
        console.error(`[dispatch] widening ${orderNo} failed:`, err);
      }
    })();
  }

  return outcome;
}

export async function offerParcel(orderNo: string, only = ''): Promise<Dispatch> {
  const order = repo.findOrder(orderNo);
  // Parcels and taxis both. Neither is cooked, so neither waits for a kitchen
  // to say it is ready: the job exists the moment it is booked, and the only
  // question is who takes it.
  // An UPLIFT belongs here too. The restaurant cooks it before it books the
  // job — "the restaurant prepares same then books a delivery agent" — so
  // like a parcel and a taxi there is no kitchen to wait on: the job exists
  // the moment it is booked and the only question is who takes it.
  if (
    !order ||
    (order.kind !== 'parcel' && order.kind !== 'taxi' && order.kind !== 'uplift')
  ) {
    return 'no_drivers';
  }

  // The directory, not the environment variable. A shop that has taken
  // somebody off the road sets `active = 0` and they stop being offered work;
  // a base that has taken somebody on adds them, and they start.
  const associates = repo.associateNumbers();
  if (associates.length === 0) {
    console.warn(
      `[dispatch] ${orderNo} booked but there are no active ${carrierWord(order.kind)}s — nobody was offered it`,
    );
    return 'no_drivers';
  }

  const limit = config.maxJobsPerAssociate;
  const pool = only
    ? associates.filter((phone) => phone === only.replace(/[^0-9]/g, ''))
    : associates;
  const free =
    limit > 0 ? pool.filter((phone) => repo.activeJobsFor(phone).length < limit) : pool;
  if (free.length === 0) return 'all_busy';

  const pickup = order.pickup;
  const pickupPin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;
  const nearby = withinReach(onDuty(free, order.kind), pickupPin);
  if (nearby.length === 0) return 'all_busy';

  for (const associate of nearby) {
    await sendButtons(
      associate,
      order.kind === 'taxi'
        ? taxiOfferCard(order)
        : order.kind === 'uplift'
          ? upliftOfferCard(order)
          : parcelOfferCard(order),
      // THE ACCEPT THAT MATCHES WHAT ACCEPTING MEANS FOR THIS KIND.
      //
      // A parcel and a taxi have nobody else to confirm them, so the
      // associate's tap IS the confirmation and `confirm` is the move. A
      // delivery a restaurant telephoned in was confirmed by the kitchen when
      // it was booked: the tap has to CLAIM it, which is `take`.
      //
      // Every one of these ever offered carried the parcel's button. Tapping
      // it reached the status gate with a word that cannot be applied to one
      // of these, so the answer was the associate help text - "can mark an
      // order uplifted, delivered, or returned" - and the job stayed
      // unclaimed. Nobody could accept a telephoned-in delivery BY TAPPING,
      // ever; the suite never saw it because every check types `take`.
      // Reported by Patrice from the road, twice.
      [order.kind === 'uplift' ? takeJobButton(order.orderNo) : acceptButton(order.orderNo)],
    );
  }
  return 'sent';
}

/**
 * The offer itself, built apart from the sending so it can be read.
 *
 * Short on purpose: this is a job somebody is deciding whether to accept, not
 * one they are driving to. The addresses, the numbers and the cash arrive on
 * the uplift card once it is theirs.
 */
/**
 * The lines about where an end IS, pin or no pin.
 *
 * Three states, and the card has to be honest about which one it is in.
 *
 * The passenger's own pin is the best answer and reads as it always did. When
 * there is none, the words may still name a building the map knows - "Brickdam
 * Police Station" - and the shop has known where that is since the landmark
 * book was imported. A chauffeur is not driving to Werk-en-Rust; he is driving
 * to a gate.
 *
 * But it is the SHOP'S pin and not the passenger's, and the card says so in
 * as many words. That distinction is the whole of the care here, and the
 * reason is already written a few hundred lines down: "a link offered as the
 * new address that is thirty kilometres from it is worse than no link,
 * because it is confident and tappable and somebody will drive to it." A
 * driver who is told this is where the police station is will ring if the
 * passenger is not outside it. A driver who thinks it is where the PASSENGER
 * is will wait.
 *
 * And when neither, what it always said: ring them.
 */
function whereItIs(
  what: 'pickup' | 'drop-off',
  pin: { latitude: number; longitude: number } | null,
  words: string,
): string[] {
  if (pin) return [`Click the link below for the ${what}:`, mapsLink(pin)];

  // THE FIRST LINE CARRIES IT, and a second line repeating it does not.
  //
  // This had a third line: "⚠️ That is the building, not them — ring if they
  // are not outside it". Asked about from the live base, and asking was
  // right.
  //
  // On the DROP-OFF it was meaningless. The passenger is in the car; there is
  // nobody to ring and nobody standing outside it. One warning string was
  // written and used at both ends without asking what it meant at the second
  // one, and it printed twice on a card read on a bike.
  //
  // And on the pickup it repeated itself. "No pin from them — this is the
  // Brickdam Police Station itself" already says both halves: not theirs, and
  // the building. The number to ring is three lines above it with a telephone
  // beside it, which is what a driver who cannot find somebody uses.
  //
  // A warning that fires on every landmark pickup stops being read, which is
  // the thing this file already says about the safety code: "repeating it
  // afterwards teaches a driver it is a decoration rather than a gate".
  const landmark = pinForLandmark(words);
  if (landmark) {
    return [
      // No article. "the Brickdam Police Station itself" reads well and "the
      // Thirst Park itself" does not, and the book holds both kinds — a
      // building takes a "the" in speech and a place name does not. Dropping
      // it is right for one and harmless for the other.
      //
      // AND THE STREET, where the map said one. This is the whole point of
      // carrying it: a tappable pin is useless to a driver who has stopped to
      // ask somebody, and "Skeldon Public Hospital on Public Road" is a thing
      // he can say out loud. It goes on the same line as the name rather than
      // on its own, because a line costs more than a clause on a card read on
      // a bike, and it is left off entirely where the map never said — most
      // of the book — so a blank never reads as a missing field.
      landmark.street
        ? `No pin from them — this is *${landmark.name}* itself, on ${landmark.street}:`
        : `No pin from them — this is *${landmark.name}* itself:`,
      mapsLink({ latitude: landmark.latitude, longitude: landmark.longitude }),
    ];
  }

  // And failing a building, the AREA, which is worth less and worth saying
  // differently.
  //
  // 412 of the tariff's 428 places have a coordinate, so this nearly always
  // has something. What it has is a village marker, which is the middle of a
  // village and not a door — and the coast villages run a kilometre or two
  // along one road, so the marker can be a fair walk from whoever is waiting.
  //
  // Offered anyway, because of who is reading. A driver who knows Kitty
  // ignores the link; a driver sent to a Corentyne hamlet a hundred and fifty
  // kilometres out has the name in words and nothing else, and the marker at
  // least says which stretch of road. The cost of a confident tappable link
  // is bounded by saying what it is, which is why the wording is "around"
  // rather than "here" and why the warning names the village rather than the
  // person.
  //
  // Never above a building and never above a pin the passenger sent: both are
  // more specific claims and both are checked before this.
  const area = coordsFor(words) ?? coordsFor(areaOf(words));
  if (area) {
    const named = areaOf(words) || words;
    // "AROUND HERE" is the hedge, and it is enough of one.
    //
    // A village marker really can be a kilometre from whoever is waiting, so
    // this needs hedging more than the building does — but it needs hedging
    // in the line somebody reads, not in a second line underneath it. The
    // word "around" is doing that work, and "is here" was never written.
    return [
      `No pin from them — *${named}* is around here:`,
      mapsLink(area),
    ];
  }

  return what === 'pickup' ? ['⚠️ No pin for the pickup — ring them'] : [];
}

/**
 * The AREA out of an end that has a street or a building joined to it.
 *
 * An end is stored as the words and then the area — "Lot 20 Garnet Street,
 * Kitty", "Brickdam Police Station, Werk-en-Rust" — because the street is
 * where the driver goes and the area is what prices it. The part after the
 * last comma is the area, and `coordsFor` is keyed by tariff name, so the
 * whole string finds nothing.
 *
 * Empty when there is no comma, in which case the caller has already tried
 * the whole string.
 */
function areaOf(words: string): string {
  const said = String(words ?? '').trim();
  const comma = said.lastIndexOf(',');
  return comma > 0 ? said.slice(comma + 1).trim() : '';
}

/**
 * What an associate is offered when somebody wants a car.
 *
 * A person, not a package, and the card says so in every line: they are
 * collected rather than uplifted, and taken rather than delivered. The number
 * is the passenger's own and is there to be rung on arrival, which is how a
 * driver finds somebody standing on a road with no number on the house.
 */
export function taxiOfferCard(order: repo.OrderRecord): string {
  const pickup = order.pickup;
  const pickupPin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;


  return [
    `🚕 *New taxi job ${order.orderNo}*`,
    order.quotedFare > 0
      ? `*Fare ${money(order.quotedFare)}* — quoted to the passenger, collect it from them`
      : '*Fare not set* — agree it with the passenger',
    // What the base DOES set, on the card where it is needed and in none of
    // the passenger's messages: publishing half a fare invites the question
    // the base cannot answer.
    ...(waitingLine() ? [waitingLine()] : []),
    ...(wantedBy(order) ? [wantedBy(order)] : []),
    '',
    // "FROM", not a comma.
    //
    // Reported from the live base: the card read "Collect: Shawn. Harry, St
    // Stanislaus College", and a comma between a name and a place makes them
    // items in a list rather than a person and where to find them. Worse with
    // a name that has a stop in it — three fragments, and a driver reading on
    // a bike has to work out which is the passenger.
    //
    // The parcel card next to this one has always said "*Uplift from:*". This
    // is the same sentence and now says the same word.
    `*Collect:* ${order.customerName}${pickup?.address ? ` from ${pickup.address}` : ''}`,
    `📞 +${order.contactPhone || order.phone}`,
    // The card somebody decides to ACCEPT from. Said here as well as on the
    // card they get afterwards: whether there is a pin is part of what the
    // job is worth, and a street in words with no map is a different job
    // from a dropped pin.
    ...whereItIs('pickup', pickupPin, pickup?.address ?? ''),
    '',
    `*Take to:* ${order.address || 'they will direct you'}`,
    ...whereItIs('drop-off', order.location ?? null, order.address ?? ''),
    ...(order.parcelDetails ? ['', order.parcelDetails] : []),
  ].join(String.fromCharCode(10));
}

/**
 * The card a taxi job becomes once it is theirs — with the safety code on it.
 *
 * A taxi had no card at this stage at all: accepting it answered "confirmed"
 * and nothing else, so the passenger's name, number and pickup stayed on the
 * offer card somewhere up the chat, under everything that had happened since.
 *
 * The code is the reason this card has to exist. **The driver says it to the
 * passenger before they get in**, and the passenger checks it against the
 * message the base sent them: that is how somebody standing on a road knows
 * this is the car and not a stranger who overheard a name. It is written here
 * as an instruction rather than a number, because four digits on a card with
 * no sentence around them get read out at the end of the trip or not at all.
 *
 * It is never typed back. Nothing in the system verifies it — the check
 * happens between two people at a kerb, which is the only place it can.
 */
export function taxiPickupCard(order: repo.OrderRecord, head?: string): string {
  const pickup = order.pickup;
  const pickupPin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;
  const code = repo.safetyCodeFor(order.orderNo);
  const firstName = spokenName(order.customerName) || 'the passenger';

  return [
    // The caller's own heading where it has one — `7 details` is not the
    // moment the job became theirs, and "is yours" on a card they asked for
    // twenty minutes later reads as a second job arriving.
    head ?? `🚕 *${order.orderNo}* is yours.`,
    '',
    `*Collect:* ${order.customerName}`,
    ...(pickup?.address ? [pickup.address] : []),
    `📞 ${dial(order.contactPhone || order.phone)}`,
    ...whereItIs('pickup', pickupPin, pickup?.address ?? ''),
    '',
    `*Take to:* ${order.address || 'they will direct you'}`,
    ...whereItIs('drop-off', order.location ?? null, order.address ?? ''),
    ...(order.parcelDetails ? ['', order.parcelDetails] : []),
    '',
    ...(code
      ? [
          `🔐 *Safety code ${code}*`,
          `Say it to ${firstName} before they get in — they have the same four digits and will check them.`,
        ]
      : []),
    '',
    order.quotedFare > 0
      ? `*Fare ${money(order.quotedFare)}* — the passenger has been told this. Collect it from them.`
      : '*Fare not set* — agree it with the passenger.',
    ...(waitingLine() ? [waitingLine()] : []),
  ].join(String.fromCharCode(10));
}

/**
 * The same trip, for a driver who already has the passenger in the car.
 *
 * The pickup card is the wrong message once somebody is aboard, and sending
 * it anyway said three things that were no longer true: that the job *is
 * yours* when they have been working it for twenty minutes, who to *collect*
 * and where from when they have already collected them, and — worst — the
 * safety code, with instructions to say it before the passenger gets in.
 *
 * That code is spent. It is the one thing on the card that is checked
 * against the passenger's own screen, and repeating it afterwards teaches a
 * driver it is a decoration rather than a gate. A passenger reading over a
 * shoulder sees four digits they have already used being offered again.
 *
 * What is left is what a driver mid-trip actually needs: where they are
 * going now, and what to collect when they get there.
 */
export function taxiOnboardCard(order: repo.OrderRecord, head?: string): string {
  const firstName = spokenName(order.customerName) || 'the passenger';

  return [
    // The caller's own first line, where it has one, rather than this card's
    // under it. Two headings on one message means the order number twice and
    // the new destination twice, which is how a short message stops being
    // read at all.
    head ?? `🚕 *${order.orderNo}* — ${firstName} is in the car.`,
    '',
    `*Now taking ${firstName} to:* ${order.address || 'wherever they direct you'}`,
    // The card a driver reads WITH THE PASSENGER IN THE CAR, and the one that
    // matters most for a destination: it says "now taking them to" and then
    // has to say where that is.
    //
    // Reported from the live base — the destination pin was not showing for
    // landmarks. It was not: `whereItIs` went onto the offer card and the
    // uplift card and this one was missed, so a driver mid-trip still got a
    // village name in words and nothing to tap. Writing the helper once was
    // supposed to prevent exactly this, and only using it twice did not.
    ...whereItIs('drop-off', order.location ?? null, order.address ?? ''),
    ...(order.parcelDetails ? ['', order.parcelDetails] : []),
    '',
    order.quotedFare > 0
      ? `*Fare ${money(order.quotedFare)}* — the passenger has agreed this. Collect it from them.`
      : '*Fare not set* — agree it with the passenger.',
    ...(waitingLine() ? [waitingLine()] : []),
  ].join(String.fromCharCode(10));
}

/**
 * Tells the driver their trip now ends somewhere else.
 *
 * The record changing is not the point; the driver is. They are on the road
 * holding a card for the old destination, and a job that changed quietly is
 * a car that still goes to the wrong place.
 *
 * The whole card again rather than a line about the change, because that is
 * what they will look at when they arrive, and half a card is worse than the
 * one they already have.
 */
/**
 * Puts a customer's new address to the associate carrying their order.
 *
 * The customer raises it and the associate settles it, which is the mirror
 * of a taxi's destination change and settled for the opposite reason. A
 * passenger cannot be driven somewhere the driver has not agreed to; a bag
 * cannot be taken somewhere the person holding it has not agreed to either
 * - they may be two streets from the old door, or on a run of five drops
 * this would break, and they are the only one who knows.
 *
 * Nothing moves until they tap. Until then the order is exactly as booked,
 * which is what the customer is told.
 */
export async function proposeAddressToAssociate(
  orderNo: string,
  place: string,
  fee: number,
): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || !order.driverPhone) return false;

  repo.proposeDestination(orderNo, place, fee);

  const was = order.address || 'where it was going';
  const pinned = repo.destProposal(orderNo);

  // Whether the pin they sent is anywhere near the place they named. The
  // answer decides both the line on the card and whether a third button is
  // worth a slot.
  const queried =
    pinned?.lat != null && pinned?.lng != null
      ? checkPin({ latitude: pinned.lat, longitude: pinned.lng }, place)
      : { state: 'ok' as const };

  const body = [
    `⚠️ *${order.orderNo} — the customer wants it taken somewhere else.*`,
    '',
    `Now: *${place}*`,
    `Was: ${was}`,
    // The door itself, when they pinned it before this was put to anybody -
    // which is the ordinary case. Somebody deciding whether they can take a
    // bag there should be looking at where, not at a village name.
    // The same rule on the proposal: a link offered as "the new address"
    // that is thirty kilometres from it is worse than no link, because it is
    // confident and tappable and somebody will drive to it.
    ...(pinned?.lat != null && pinned?.lng != null && queried.state !== 'elsewhere'
      ? [
          'Click the link below for the new address:',
          mapsLink({ latitude: pinned.lat, longitude: pinned.lng }),
        ]
      : []),
    // In its place: what the pin actually is, and the only thing that
    // settles it. That the base already asked is of no use to somebody
    // deciding whether to ride there — the customer's answer was `skip`,
    // which settled nothing. A telephone call settles it.
    ...(queried.state === 'elsewhere'
      ? [
          `⚠️ The pin they sent is ${queried.km === null ? 'well away from' : `${queried.km} km from`} ${place}` +
            `${queried.looksLike ? `, in ${queried.looksLike}` : ''} — so it is NOT the new address.`,
          'Ring them and confirm the exact spot before you agree.',
        ]
      : []),
    ...(pinned?.lat == null || pinned?.lng == null ? ['⚠️ No pin for the new address.'] : []),
    ...(fee !== order.deliveryFee
      ? ['', `Delivery ${money(order.deliveryFee)} → *${money(fee)}*`]
      : []),
    '',
    'Nothing has changed yet. Tap *Acknowledged* only if you can take it there.',
  ].join(String.fromCharCode(10));

  return sendButtons(
    order.driverPhone,
    body,
    [
      ...destAnswerButtons(repo.orderDigits(orderNo), 'Acknowledged', 'No, as booked'),
      // Three is WhatsApp's limit, so the third is spent only where there is
      // something to ring about.
      ...(queried.state === 'elsewhere'
        ? [callCustomerButton(repo.orderDigits(orderNo))]
        : []),
    ],
  );
}

/**
 * Puts the PASSENGER's new destination to the driver, and waits.
 *
 * A delivery redirected by the customer has always been a proposal: the card
 * says "Nothing has changed yet. Tap Acknowledged only if you can take it
 * there", and the order does not move until somebody answers. A taxi was the
 * odd one out — the destination changed the instant the fare was agreed and
 * the driver was told afterwards, with the ordinary trip buttons under it.
 * There was no way to say "I cannot take them there", and nothing asked.
 *
 * That asymmetry was never argued for. The base already treats a taxi
 * destination as something two people agree: when the DRIVER raises one,
 * `proposeDestinationToPassenger` puts two figures and two buttons in front
 * of the passenger and nothing moves until they tap. This is the same gate
 * from the other side.
 *
 * The fare goes on the card, because a driver agreeing to a new destination
 * is agreeing to what it pays.
 */
export async function proposeDestinationToDriver(orderNo: string): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi' || !order.driverPhone) return false;

  const proposal = repo.destProposal(orderNo);
  if (!proposal) return false;

  const was = order.address || 'where they were going';
  const nl = String.fromCharCode(10);

  const body = [
    `⚠️ *${order.orderNo} — the passenger wants to go somewhere else.*`,
    '',
    `Now: *${proposal.place}*`,
    `Was: ${was}`,
    ...(proposal.fare >= 0 && proposal.fare !== order.quotedFare
      ? [
          '',
          `Fare ${order.quotedFare > 0 ? money(order.quotedFare) : 'to be agreed'} → *${
            proposal.fare > 0 ? money(proposal.fare) : 'to be agreed with them'
          }*`,
        ]
      : []),
    '',
    // The same sentence a delivery carries, for the same reason: a card that
    // merely announces a change reads as settled, and a driver who cannot go
    // there finds out too late to say so.
    'Nothing has changed yet. Tap *Acknowledged* only if you can take them there.',
  ].join(nl);

  return sendButtons(
    order.driverPhone,
    body,
    destAnswerButtons(repo.orderDigits(orderNo), 'Acknowledged', 'No, as booked'),
  );
}

/**
 * Tells everybody holding an out-of-date card that the trip has moved.
 *
 * WhatsApp cannot take a sent message back: there is no edit, and no delete
 * for one a business has sent. So the old card stays in their chat and the
 * most that can be done is to make the NEWEST thing in it correct - which is
 * why this sends a short notice naming what changed and then the job card
 * again, rather than trying to patch what is already there.
 *
 * Only while nobody has taken the job. Once somebody has, they are the only
 * person who needs telling and they get told directly; the others are no
 * longer holding a live card at all.
 *
 * The data was never the problem. Whoever taps even a stale card is assigned
 * the trip AS IT STANDS, because the acceptance path re-reads the order. What
 * was wrong is consent: a driver accepting a short run and finding a hundred
 * and ninety kilometres agreed to something they could not see.
 */
export async function reofferAfterChange(
  orderNo: string,
  what: 'pickup' | 'destination',
): Promise<number> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi' || order.driverPhone) return 0;

  const held = repo.offersFor(orderNo);
  if (held.length === 0) return 0;

  const now = { pickup: order.pickup?.address ?? '', destination: order.address ?? '' };
  const moved =
    what === 'pickup'
      ? `Collect from: *${now.pickup || 'they will tell you'}*`
      : `Going to: *${now.destination || 'they will tell you'}*`;

  let told = 0;
  for (const offer of held) {
    // Nothing to say to somebody whose card already reads the new words -
    // they were offered it after the change, or it never changed for them.
    if (offer.pickup === now.pickup && offer.destination === now.destination) continue;
    const body = [
      `⚠️ *${order.orderNo} — the ${what} has changed.*`,
      '',
      moved,
      '',
      'The card above is out of date. This one is the job.',
    ].join(String.fromCharCode(10));
    try {
      await sendText(offer.phone, body);
      const again = await offerParcel(orderNo, offer.phone);
      if (again === 'sent') {
        repo.recordOffer(orderNo, offer.phone);
        told += 1;
      }
    } catch (err) {
      console.error(`[dispatch] could not re-offer ${orderNo} to +${offer.phone}:`, err);
    }
  }
  if (told > 0) {
    console.log(`[dispatch] ${orderNo} re-offered to ${told} associate(s) after the ${what} moved`);
  }
  return told;
}

/**
 * Tells a chauffeur the passenger is standing somewhere else.
 *
 * Told rather than asked, which is the opposite of a destination change, and
 * on purpose. A destination is a request about where the trip ENDS and a
 * driver may have a reason they cannot go there - so it is put to them and
 * nothing moves until they tap. A pickup is not a request: it is where the
 * passenger IS. They are the only person who knows, the car has not reached
 * them yet, and there is nothing to agree about a fact.
 *
 * What a driver can still do is decline the whole trip, and the card under
 * this says so - `Passenger cancelled` is on it, as it is on every card
 * while the car is on its way to a kerb.
 *
 * Ends in that card for the usual reason: the message a driver gets while
 * they are working has to leave them somewhere to tap, or the next thing
 * they need is unreachable.
 */
export async function tellDriverOfNewPickup(orderNo: string): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi' || !order.driverPhone) return false;

  const where = order.pickup?.address || 'somewhere they will tell you';
  const body = [
    `⚠️ *${order.orderNo} — the PICKUP has changed.*`,
    '',
    `Collect from: *${where}*`,
    '',
    'Go here instead. Where they are going has not changed.',
    '',
    taxiPickupCard(order),
  ].join(String.fromCharCode(10));

  const card = liveTripActions(order);
  return card.length > 0
    ? sendButtons(order.driverPhone, body, card)
    : sendText(order.driverPhone, body);
}

export async function tellDriverOfNewDestination(orderNo: string): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi' || !order.driverPhone) return false;

  const where = order.address || 'somewhere they will tell you';
  const warning = `⚠️ *${order.orderNo} — the destination has changed.*`;

  // Two messages, because the driver is in two different places. On the way
  // to the pickup they have not met the passenger yet and need the whole
  // card, the safety code included. With somebody already in the car they
  // need the new destination and the fare, and nothing that is behind them.
  const body =
    order.status === 'on_the_way'
      ? taxiOnboardCard(order, warning)
      : [
          warning,
          '',
          `Now: *${where}*`,
          '',
          'The pickup has not changed.',
          '',
          taxiPickupCard(order),
        ].join(String.fromCharCode(10));

  // With the card's own buttons on it. This is the message that left a
  // driver stranded: they tapped Change destination, the change went
  // through, and the answer arrived as plain text - so the only way to
  // change it AGAIN had gone with the tap that worked.
  const card = liveTripActions(order);
  return card.length > 0
    ? sendButtons(order.driverPhone, body, card)
    : sendText(order.driverPhone, body);
}

/**
 * Puts the driver's proposed destination to the passenger.
 *
 * The driver heard the request and named the place; the passenger settles
 * it. Nothing on the trip moves here — the proposal is written down and the
 * two figures go out with two buttons, which is the same gate booking has
 * and the same one the passenger's own change has.
 *
 * Returns what to tell the driver, so they know it is with the passenger and
 * not with them.
 */
export async function proposeDestinationToPassenger(
  orderNo: string,
  place: string,
): Promise<string> {
  const order = repo.findOrder(orderNo);
  if (!order || order.kind !== 'taxi') {
    repo.clearDestProposal(orderNo);
    return `${orderNo} is not a trip I can redirect. Nothing changed.`;
  }
  if (order.status !== 'on_the_way') {
    repo.clearDestProposal(orderNo);
    return `${orderNo} is no longer under way, so nothing was changed.`;
  }

  // The tariff's spelling, not the driver's. The near-matcher could always
  // price `Bagotvile` — it is Bagotville and costs what Bagotville costs —
  // but the typing was what got written down and put to the passenger, who
  // was then asked to agree to a place that does not exist.
  const { place: named, corrected } = asTariffPlace(place);

  const from = order.pickup?.address ?? '';
  const quoted = taxiFare(from, named);
  repo.proposeDestination(orderNo, named, quoted?.fee ?? -1);

  const lang = languageFor(order.phone);
  const was = order.quotedFare > 0 ? money(order.quotedFare) : t('taxi_fare_with_driver', lang);
  const now = quoted ? money(quoted.fee) : t('taxi_fare_with_driver', lang);

  await sendButtons(
    order.phone,
    t('dest_ask', lang, { place: named, was, now }),
    // Built where they are read, so the id and the pattern that matches it
    // cannot drift apart in two files.
    destAnswerButtons(repo.orderDigits(orderNo), t('dest_ack', lang), t('dest_keep', lang)),
  );

  return [
    `Asked them about *${named}*${quoted ? ` — ${money(quoted.fee)}` : ''}.`,
    // Said out loud when it is not what they typed, so a wrong guess is
    // caught by the person who knows the answer rather than by the
    // passenger, who has only the base's word for where they are going.
    ...(corrected ? [`(read from "${place}" — raise it again if that is wrong)`] : []),
    '',
    'Carry on to where you were going until they answer.',
  ].join(String.fromCharCode(10));
}

/**
 * Tells the driver the passenger left it as booked.
 *
 * Said plainly, because the driver asked on the passenger's behalf and is
 * owed an answer either way — silence reads as the base ignoring them, and
 * a driver who thinks a change went through drives somewhere else.
 */
export async function tellDriverDestKept(orderNo: string): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order || !order.driverPhone) return false;
  const body = `${order.orderNo} — they left it as booked. Still going to *${order.address || 'the booked destination'}*.`;
  const card = liveTripActions(order);
  return card.length > 0
    ? sendButtons(order.driverPhone, body, card)
    : sendText(order.driverPhone, body);
}

/**
 * Puts the customer's two notes into English, once, and writes them down.
 *
 * Never throws and never blocks anything that matters: a failure leaves the
 * cards exactly as they are today, carrying the customer's own words alone.
 */
export async function englishNotesFor(orderNo: string): Promise<void> {
  const order = repo.findOrder(orderNo);
  if (!order) return;

  const lang = languageFor(order.phone);
  if (lang === 'en') return;
  if (!order.deliveryNote && !order.kitchenNote) return;
  // Done already - a re-sent card must not pay for the same translation
  // twice, and must not overwrite one that is already right.
  if (order.deliveryNoteEn || order.kitchenNoteEn) return;

  const { noteInEnglish } = await import('./translate-notes.ts');
  const [delivery, kitchen] = await Promise.all([
    noteInEnglish(order.deliveryNote, lang),
    noteInEnglish(order.kitchenNote, lang),
  ]);
  if (delivery || kitchen) repo.setEnglishNotes(orderNo, { delivery, kitchen });
}

/**
 * WHOEVER IS STANDING AT THE PICKUP, AND THE NUMBER TO REACH THEM ON.
 *
 * Three different cards describe one uplift - the offer, the card that comes
 * back on accepting it, and the details card - and only the last of them
 * printed a number for the kitchen. Measured on UPL-00060: an associate who
 * accepted a roti job was given "Uplift from: A Taste of Guyana, Lot 14
 * Lamaha Street" and nothing to ring, on the one card they are looking at
 * while they set off. The offer card went further and said "No number for
 * the door - ring the restaurant" without printing the restaurant's number
 * anywhere on it.
 *
 * One function, used by all three, so a number cannot be on one card and
 * missing from the next.
 *
 * THE NUMBER THAT BOOKED IT, which on an uplift is the restaurant's own and
 * on a parcel is the sender's - and never when it is the same digits the
 * drop block is about to print under the customer's name.
 */
export function pickupContact(order: repo.OrderRecord, doorShown?: string): string[] {
  // WHAT THE OTHER END OF THIS CARD IS ABOUT TO PRINT, so one party's digits
  // never appear twice under two different names.
  //
  // Passed in rather than guessed, because the cards differ: the offer says
  // "No number for the door" and prints nothing where a job carries no
  // customer number, while the drop block falls back to the number that
  // booked it. Guessing the fallback suppressed the kitchen's number on a job
  // that was printing no door number at all - so the card said "ring the
  // restaurant" with no restaurant number anywhere on it.
  const door = doorShown ?? (order.recipientPhone || order.contactPhone || order.phone);
  const at =
    (order.kind === 'parcel' || order.kind === 'uplift') &&
    (door === '' || !sameNumber(order.phone, door))
      ? order.phone
      : '';
  // AND NOTHING AFTER THE NUMBER SAYING WHOSE IT IS.
  //
  // Asked about from the live base, on UPL-00108: "it gives the restaurant
  // telephone number then said the restaurant afterwards, is this really
  // necessary?" It is not. One line above this is `*Uplift from:* A Taste of
  // Guyana Roti Shop & Bakery` - on a parcel, `*Collect:*` and the sender's
  // own name - so the words repeated the heading they were printed under.
  //
  // What the card keeps is a tail that says WHEN to ring: "ring at the door"
  // on the drop block, and the door warning further down, which now names the
  // person it means. Who a number belongs to is the heading's job; when to
  // dial it is the only thing an associate decides with it.
  return at ? [`📞 ${dial(at)}`] : [];
}

/** The pin for that counter, labelled, in the one wording every card uses. */
export function pickupPinLines(order: repo.OrderRecord): string[] {
  const p = order.pickup;
  return p && p.latitude !== null && p.longitude !== null
    ? [
        'Click the link below for the pickup:',
        mapsLink({ latitude: p.latitude, longitude: p.longitude }),
      ]
    : [];
}

export function parcelOfferCard(order: repo.OrderRecord): string {
  const pickup = order.pickup;
  const pickupPin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;


  return [
    `📦 *New parcel job ${order.orderNo}*`,
    ...(order.total > 0
      ? [`*${money(order.total)}*, collected from the sender`]
      : ['*Fee not set* — agree it with the sender at the pickup']),
    '',
    `📦 ${order.parcelDetails || 'Contents not described'}`,
    '',
    `*Uplift from:* ${order.customerName}${
      addsToTheName(pickup?.address ?? '', order.customerName) ? `, ${pickup?.address}` : ''
    }`,
    ...pickupContact(order),
    // The same words as every other card for this job. An associate reading
    // four messages about one parcel should not have to work out that "Take
    // to" and "Deliver to" mean the same thing.
    `*Deliver to:* ${order.recipientName}${order.address ? `, ${order.address}` : ''}`,
  ].join(String.fromCharCode(10));
}

/**
 * A meal a restaurant sold and booked an associate to carry.
 *
 * The card has to answer the only two money questions the associate has, in
 * the order they will be asked at the door and afterwards:
 *
 *   COLLECT the meal and the delivery charge together, as one figure, because
 *   that is what the customer hands over once.
 *   RETURN the meal money to the restaurant. The delivery charge is the
 *   base's and stays where every other delivery charge stays.
 *
 * Nothing is fronted. An earlier reading of this had the associate paying the
 * restaurant for the food first and being refunded at the door, which needs
 * cash in their pocket before they can accept a job — and would have meant
 * printing a float on the card so nobody accepted a $9,000 order with $2,000
 * on them. Patrice settled it the other way: the restaurant releases the food
 * and the associate collects everything at the door.
 */
export function upliftOfferCard(order: repo.OrderRecord): string {
  const pickup = order.pickup;
  const meal = order.subtotal;
  const fee = order.deliveryFee;

  // IN THE ORDER THE ASSOCIATE ACTS, which this card had backwards.
  //
  // It opened with the money and finished with the address, so the first
  // thing read was the sum to collect and the last was the one thing needed
  // first - which kitchen, which counter. Reported from the road on
  // UPL-00084: "the card looks back to front".
  //
  // Go here, ask for this, take it there, collect this much. The bag's
  // description sits under the uplift because it is what they say at the
  // counter, not something they need on the way.
  const nl = String.fromCharCode(10);
  const from = order.outlet?.name || order.customerName;

  // THE NUMBER FOR THE DOOR, AND NEVER THE KITCHEN'S BY ACCIDENT.
  //
  // On an uplift `order.phone` is the number that BOOKED the job - the
  // restaurant's own. The usual fallback chain ends there, so a job with no
  // customer number would print the kitchen's digits under the customer's
  // name and send an associate to ring the people they just collected from.
  // No job should reach here without a number since the booking gate began
  // requiring one, but old jobs predate that gate.
  const door = order.recipientPhone || order.contactPhone || '';
  const toRing = door && !sameNumber(door, order.phone) ? dial(door) : '';

  return [
    `🍲 *New delivery ${order.orderNo}*`,
    '',
    `*Uplift from:* ${from}${pickup?.address ? ',' : ''}`,
    ...(pickup?.address ? [pickup.address] : []),
    // THE PIN, RIGHT AFTER THE ADDRESS IT BELONGS TO.
    //
    // The offer carried no pin at all: an associate deciding whether to take
    // a job could read the name of a kitchen and not know whether it was two
    // streets away or across the river. The card they get AFTER accepting has
    // always had one, which is too late to decide by.
    ...(pickup && pickup.latitude !== null && pickup.longitude !== null
      ? [mapsLink({ latitude: pickup.latitude, longitude: pickup.longitude })]
      : []),
    // AND THE NUMBER FOR THAT COUNTER. Below the pin rather than above it,
    // so the address and its pin stay glued together, and above the bag
    // because ringing the kitchen is a pickup question.
    //
    // `door` is what this card prints at the other end - empty where there is
    // no customer number - so a job with none shows the restaurant's, which
    // is the number the line below it tells them to ring.
    ...pickupContact(order, door),
    `🍲 ${order.parcelDetails || 'Meal not described'}`,
    '',
    // NO "THE CUSTOMER" IN FRONT OF THE ADDRESS.
    //
    // Reported on UPL-00087, which read "Deliver to: the customer Shawn
    // Jacobs, 12 Lamaha Street" - the words only ever printed when the job
    // carried no name at all, and here the name had landed in the address,
    // so the card announced a nameless customer and then named them. Where
    // there is no name, the address says enough on its own.
    `*Deliver to:* ${[order.recipientName, order.address].filter((p) => p).join(', ') || 'ring for the address'}`,
    toRing ? `📞 ${toRing}` : '📞 *No number for the door* — ring the restaurant',
    // AND THE PIN FOR THAT DOOR, where one was sent. Same function the card
    // after accepting reads, so the two cannot disagree about where the
    // house is - or about whether the pin may be trusted at all.
    ...doorPinLines(order, Boolean(order.recipientName) && order.recipientName !== order.customerName),
    '',
    // THE MONEY LAST, and it says which kind of money it is.
    //
    // "Meal price not given - ask the kitchen before you take it" was right
    // when a missing price meant the kitchen forgot. No price is asked for any
    // more, so it now means a DELIVERY-ONLY job and there is nothing to ask
    // about - and that line was sending associates to interrogate a busy
    // kitchen over money nobody is collecting.
    // PATRICE'S WORDING, 13 December: one sentence - the total, who it comes
    // from, and what each part of it is for. It went through two shapes first
    // (a labelled pair of lines, then two columns); columns were dropped
    // because WhatsApp sets this in a proportional font and collapses runs of
    // spaces, so they line up on no phone and wrap into each other on a
    // narrow one.
    //
    // The card no longer says in words that the meal money goes back to the
    // kitchen - the sentence says what each part IS, and the associate hands
    // the restaurant's share over at the counter they collected from.
    ...(meal > 0
      ? [
          `Collect a total of *${money(order.total)}* from the customer of which ${money(meal)} is for the meal and ${money(fee)} is for the delivery charge.`,
        ]
      : [`Collect *${money(order.total)}* from the customer for the delivery charge.`]),
  ].join(nl);
}

export async function announceNewOrder(orderNo: string): Promise<void> {
  // Before any card is built, and only here. This path is already talking to
  // WhatsApp, so the wait costs a customer nothing - their confirmation went
  // out the moment the order was written down, and this runs behind it.
  await englishNotesFor(orderNo);
  await notifyStaffOfNewOrder(orderNo);
  // One call for every shop. A grocery used to need a second route of its own,
  // because it was not an outlet and had nowhere for a ticket to go; it is one
  // now, so a kitchen and a grocery are told the same way.
  const outcome = await notifyOutletOfOrder(orderNo);
  if (outcome === 'no_number') {
    console.warn(`[dispatch] ${orderNo} needs preparing but the base cannot be reached`);
  }
  if (outcome === 'nudged') {
    console.log(`[dispatch] ${orderNo}: shop nudged by template, ticket held until they reply`);
  }
}

/**
 * What is being carried, as a kitchen or a delivery associate wants to read it.
 *
 * A parcel has no line items — it is one bag with a description — so it gets
 * the sender's own words instead. Anything reading an order has to cope with
 * both, or a parcel prints as an empty list.
 */
/**
 * One of the customer's notes, as a card prints it.
 *
 * The English on top because it is the line that will be acted on, the
 * original underneath in brackets because it is the one that is certainly
 * right. Nothing but the original where there is no translation - no key, no
 * network, or a customer who wrote in English to begin with.
 */
export function noteLines(note: string, english: string): string[] {
  const said = note.trim();
  if (!said) return [];
  const translated = english.trim();
  return translated ? [translated, `_(${said})_`] : [said];
}

function itemLines(order: repo.OrderRecord): string[] {
  if (order.kind === 'parcel') {
    return [`📦 ${order.parcelDetails || 'Parcel (contents not described)'}`];
  }
  // A taxi carries a person, so what is "being carried" is who, and whatever
  // they said about the journey. Without this it printed an empty list: a
  // card with a blank where the job should be.
  if (order.kind === 'taxi') {
    return [`🚕 ${order.customerName}${order.parcelDetails ? ` — ${order.parcelDetails}` : ''}`];
  }
  return order.items.map((i) => {
    const chosen = summariseStored(i.options);
    return `${i.qty} x ${i.name}${chosen ? ` — _${chosen}_` : ''}`;
  });
}

/**
 * The kitchen ticket.
 *
 * No address and no customer phone number. The kitchen's job is to cook; handing
 * a restaurant the home address and number of every customer who orders through
 * you gives away the relationship and tells them nothing they need.
 */
export type TicketOutcome = 'sent' | 'nudged' | 'unreachable' | 'no_number' | 'not_a_restaurant';

/**
 * The picking ticket for a grocery order.
 *
 * The counterpart to the kitchen ticket above, and missing until now: a
 * restaurant order reaches the people who make it, a grocery order reached
 * only the staff broadcast — which is a dispatch alert carrying an address, a
 * telephone number and a map pin. None of that helps somebody filling a bag
 * off a shelf, and all of it has to be read past to find the list.
 *
 * So: what to pick, what it comes to, when it was ordered. No address, no
 * customer number, no map. Not for the kitchen ticket's reason — the base
 * already knows its own customers — but because a picking list with a
 * doorstep in it is a picking list somebody has to read twice.
 *
 * Restaurant orders are left alone: those are not the base's to pack.
 */
export function pickingTicket(order: repo.OrderRecord): string {
  const goods = order.items.reduce((sum, i) => sum + i.lineTotal, 0);
  return [
    `🛒 *Order ${order.orderNo}* — please pick`,
    '',
    ...itemLines(order),
    ...(order.kitchenNote
      ? ['', '📝 *Note:*', ...noteLines(order.kitchenNote, order.kitchenNoteEn)]
      : []),
    '',
    // What the goods come to, not the order total. The delivery fee is not
    // theirs to collect and not theirs to be asked about.
    `Goods total ${money(goods)}`,
    ...(wantedBy(order) ? [wantedBy(order)] : []),
    `Ordered ${new Date(order.placedAt).toLocaleTimeString('en-GB', {
      timeZone: config.store.timezone,
      hour: 'numeric',
      minute: '2-digit',
    })}`,
  ].join(String.fromCharCode(10));
}

/* `notifyGroceryOfOrder` stood here.
 *
 * It existed because a grocery had no record and therefore nowhere for a
 * ticket to be addressed: the number came from GROCERY_NUMBER, the 24-hour
 * window had to be checked separately, and there was no template to fall back
 * on. A grocery is an outlet now, so `notifyOutletOfOrder` does all of that,
 * including the window and the nudge. The ticket it wrote survives as
 * `pickingTicket` above, which is the part that was worth keeping.
 */

export async function notifyOutletOfOrder(orderNo: string): Promise<TicketOutcome> {
  const order = repo.findOrder(orderNo);
  if (!order?.outlet) return 'not_a_restaurant';

  const outlet = repo.outletById(order.outlet.id);
  if (!outlet?.whatsapp) {
    console.warn(`[dispatch] ${orderNo} is for ${order.outlet.name}, which has no WhatsApp number`);
    return 'no_number';
  }

  const packing = outlet.kind === 'grocery';

  // The 24-hour window. A ticket is a plain message with buttons, and Meta
  // refuses those outside it — silently, as far as the kitchen is concerned.
  // Sending anyway is how an order sits at pending with nobody wondering why.
  if (!repo.serviceWindowOpen(outlet.whatsapp)) {
    return nudgeOutlet(order, outlet.whatsapp);
  }

  // Two shapes, one send path.
  //
  // A kitchen is told to cook; a grocery is told to pick. The picking list is
  // the better message for somebody at a shelf — items, goods total, and
  // nothing about where it is going — and it was already written for the old
  // GROCERY_NUMBER route, so this chooses between the two rather than making a
  // grocery read a ticket that tells it to start cooking.
  //
  // Neither is shown the delivery fee. It is not theirs to collect, and
  // showing it invites an argument about the split.
  const body = packing
    ? [
        pickingTicket(order),
        '',
        `Tap *Confirm* to accept, then *${order.orderNo} ready* when the bag is packed and a delivery associate will come.`,
      ].join('\n')
    : [
        `👨‍🍳 *Order ${order.orderNo}* — please prepare`,
        '',
        ...itemLines(order),
        // What the customer asked of the people making it. A kitchen is
        // shown no address and no telephone number, which is right, and
        // which meant "no onion" and "allergic to peanuts" reached nobody.
        ...(order.kitchenNote
          ? ['', '📝 *Note:*', ...noteLines(order.kitchenNote, order.kitchenNoteEn)]
          : []),
        '',
        `Food total ${money(order.items.reduce((sum, i) => sum + i.lineTotal, 0))}`,
        ...(wantedBy(order) ? [wantedBy(order)] : []),
    `Ordered ${new Date(order.placedAt).toLocaleTimeString('en-GB', {
          timeZone: config.store.timezone,
          hour: 'numeric',
          minute: '2-digit',
        })}`,
        '',
        `Tap *Confirm* to accept, then *${order.orderNo} ready* when the food is up and a delivery associate will come.`,
      ].join('\n');

  const ok = await sendButtons(
    outlet.whatsapp,
    body,
    nextActions(order.orderNo, order.status, 'outlet'),
  );
  // A send can still be refused for a reason the window check cannot see — a
  // clock that disagrees with Meta's, or a number that has blocked the base.
  // Falling back rather than trusting the check keeps one rule: a ticket is
  // only ever marked delivered when Meta actually took it.
  if (!ok) return nudgeOutlet(order, outlet.whatsapp);

  repo.markOutletNotified(order.orderNo);
  return 'sent';
}

/**
 * What to do when the real ticket cannot get through.
 *
 * The template carries no detail beyond the order number, and does not need
 * any: its whole job is to make somebody tap. A tap is an inbound message, the
 * window opens, and the ticket they can actually act on follows at once.
 *
 * With no template configured there is nothing to send, and the honest answer
 * is to tell staff to pick up the phone. That alone is most of the value here —
 * the failure used to be invisible.
 */
async function nudgeOutlet(order: repo.OrderRecord, whatsapp: string): Promise<TicketOutcome> {
  const name = order.outlet?.name ?? 'the kitchen';
  const template = config.templates.kitchenNewOrder;

  if (template && (await sendTemplate(whatsapp, template, [order.orderNo]))) {
    console.warn(`[dispatch] ${order.orderNo}: ${name} is outside the 24h window — template sent`);
    return 'nudged';
  }

  console.error(
    `[dispatch] ${order.orderNo} could not reach ${name}` +
      (template ? ' — the template was refused too' : ' — no TEMPLATE_KITCHEN_NEW_ORDER is set'),
  );
  await warnStaff(
    `⚠️ *${order.orderNo}* could not reach *${name}*.

` +
      `They are outside WhatsApp's 24-hour window${template ? ' and the template was refused' : ' and no template is set up'}. ` +
      `Ring them — the order is waiting and they have not seen it.`,
  );
  return 'unreachable';
}

/**
 * Hands a kitchen the tickets it never received, the moment it messages.
 *
 * Called on any inbound message from an outlet, because any message at all
 * reopens the window — a tapped template button, a question, a thumbs up.
 *
 * Only live orders are handed over, and every order that existed before this
 * was recorded as already delivered, so switching it on cannot bury a kitchen
 * under a month of history for saying hello.
 */
export async function flushOutletTickets(outletId: number): Promise<number> {
  const owed = repo.ordersAwaitingTicket(outletId);
  let delivered = 0;
  for (const order of owed) {
    if ((await notifyOutletOfOrder(order.orderNo)) === 'sent') delivered++;
  }
  if (delivered > 0) {
    console.log(`[dispatch] window reopened — ${delivered} held ticket(s) delivered`);
  }
  return delivered;
}

/**
 * Where it is going, who to ring, and what to take off them.
 *
 * Shared, because an associate reads it twice: once on the job card, and
 * again the moment they have the food and the only thing left is the drop.
 * Repeating it there is the point - WhatsApp cannot retire the old card, so
 * the newest message has to be worth more than scrolling back to it.
 */
/**
 * A number with no country code is a local one.
 *
 * Printing it with a `+` says it is international, which it is not, and an
 * associate copying that into a dialler gets nowhere.
 */
function dial(n: string): string {
  return n.replace(/[^0-9]/g, '').length >= 10 ? `+${n}` : n;
}

/** The same telephone number, written two different ways. */
function sameNumber(a: string, b: string): boolean {
  const x = a.replace(/[^0-9]/g, '');
  const y = b.replace(/[^0-9]/g, '');
  // Seven digits is the shortest a Guyanese number goes. Below that this is
  // comparing house numbers, and every address would match something.
  if (x.length < 7 || y.length < 7) return false;
  // One may carry a country code the other leaves off.
  return x.endsWith(y) || y.endsWith(x);
}

/**
 * An address with the telephone number taken back out of it.
 *
 * The card prints the number on its own line directly beneath the address, so
 * one written into the address as well is the same number twice - which on a
 * card read at a gate reads as two numbers, and invites somebody to try the
 * wrong one.
 *
 * Only a run that IS the number is removed, never a house or lot number:
 * matched on at least seven digits, against the very number about to be
 * printed. "Lot 677" survives; "ring 677 1234" does not.
 */
export function withoutPhone(address: string, phone: string): string {
  if (!address || !phone) return address;
  return address
    .replace(/[+(]?\d[\d\s().-]{5,}\d/g, (run) => (sameNumber(run, phone) ? '' : run))
    // Whatever introduced it - "ring", "call", "tel" - and the punctuation
    // around the hole it left.
    .replace(/\b(ring|call|tel|phone|contact|mobile|cell)\b[\s:,.-]*(?=[,;]|$)/gi, '')
    .replace(/\s*[,;:–—-]\s*(?=[,;]|$)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '')
    .trim();
}

/**
 * Whether an uplift address says anything the sender's name has not.
 *
 * A parcel collected from a business holds THE SAME WORDS in both fields, and
 * on purpose: the sender is the shop and the place to collect it is the shop.
 * `noteParcelUplift` writes the sticker's business into both, so every card
 * for one of those jobs had "Stabroek Market, Stabroek Market" on it, or the
 * name on a line of its own underneath itself.
 *
 * The rule is already written in `whereItIs` a few hundred lines up, about a
 * warning that printed twice: "THE FIRST LINE CARRIES IT, and a second line
 * repeating it does not." A card read on a bike cannot afford a line that
 * says nothing, and anything repeated on it is read twice and trusted less.
 *
 * Only on the SAME WORDS. "Stabroek Market, Croal Street" is more than the
 * name and goes on, which is why this asks the question that way round.
 */
export function addsToTheName(address: string, name: string): boolean {
  const written = plain(String(address ?? ''));
  if (!written) return false;
  const whose = plain(String(name ?? ''));
  if (!whose) return true;
  return written !== whose;
}

/**
 * What the money on a card is FOR, in the one word the associate would use.
 *
 * A cooked meal collected from a kitchen is food whether the order came
 * through the shop or was telephoned to the restaurant - it was being called
 * "goods", which is what a crate of groceries is.
 */
function carrying(kind: repo.OrderRecord['kind']): string {
  return kind === 'restaurant' || kind === 'uplift' ? 'food' : 'goods';
}

/**
 * What the customer owes at the door, in the one wording both their messages
 * use.
 *
 * Said twice now - once when the kitchen books, once when the food leaves -
 * and the one thing worse than no price at the door is two different ones.
 */
function dueAtTheDoor(order: repo.OrderRecord): string {
  const meal = order.subtotal;
  return meal > 0
    ? `*${money(order.total)}* at the door \u2014 ${money(meal)} for the food and ${money(order.deliveryFee)} delivery.`
    : `*${money(order.deliveryFee)}* at the door for the delivery.`;
}


/**
 * The second, for the kitchen to forward when an associate has the bag in
 * hand. This is the one that says the food is moving, and it says so at the
 * first moment in the evening that it is true.
 *
 * The code travels with it rather than with the booking: it is read out at
 * the door, so it is worth most when it arrives shortly before the knock -
 * and four digits typed back to this number is a message the CUSTOMER
 * started, which is what opens the twenty-four hours in which the base may
 * answer them at all.
 */
export function customerOnTheWay(order: repo.OrderRecord): string {
  const nl = String.fromCharCode(10);
  return [
    `Your order from ${order.outlet?.name || 'the shop'} is on its way.`,
    '',
    dueAtTheDoor(order),
    '',
    `Your delivery code is *${repo.deliveryCodeFor(order.orderNo)}* \u2014 read it to the associate at the door, so we know your order reached the right hands.`,
    '',
    // HER WORDS, NOT THE BASE'S. "Take a better address" is this shop talking
    // to itself; what she is being offered is to say where her own door is.
    // And the offer is only worth making because both halves now work - the
    // digits reach her order, and her pin reaches the associate carrying it.
    // "back to" is deliberately not in this line: a sibling check forbids it
    // in a block that goes to a customer, so she is never told the restaurant
    // hands anything back, and the word was carrying nothing here.
    'Message these four digits to this number any time — I can tell you where your order has got to, or you can send your exact spot so the associate comes straight to your door.',
  ].join(nl);
}

/**
 * The block a kitchen forwards when the delivery is called off.
 *
 * A telephoned-in customer has never messaged this base, so the only way a
 * word reaches them is a cook holding one down and forwarding it. Until now
 * there was no such word for a cancellation: the base told nobody at all, and
 * a cook was left on the telephone to somebody asking where their food was.
 *
 * It says to expect the restaurant rather than us, because the restaurant is
 * who holds their order and their money - and it says nothing is owed, which
 * is the question anybody asks next about food they paid cash for at a door.
 */
export function customerCancelled(order: repo.OrderRecord): string {
  const nl = String.fromCharCode(10);
  return [
    `Your delivery from ${order.outlet?.name || 'the restaurant'} has been cancelled.`,
    '',
    'Nothing is owed at the door.',
    '',
    'The restaurant will be in touch about your order.',
  ].join(nl);
}

/**
 * The block a kitchen forwards when the bag came back.
 *
 * Nobody at the door, or a code that would not verify. The food exists, it is
 * on its way back to the shop, and the person who ordered it is the last to
 * know - so this is written to be read by them and nobody else.
 */
export function customerNotDelivered(order: repo.OrderRecord): string {
  const nl = String.fromCharCode(10);
  return [
    `Your order from ${order.outlet?.name || 'the restaurant'} could not be delivered.`,
    '',
    'There was nobody at the door to take it, so it is going back to the restaurant.',
    '',
    'The restaurant will be in touch to arrange another delivery.',
  ].join(nl);
}

/**
 * THE PIN FOR THE DOOR, AND WHO IS ALLOWED TO SEE IT AS ONE.
 *
 * Asked for on 13 December: the associate's card should carry the pickup pin
 * and the delivery pin where one was sent. The pickup pin was there; the
 * delivery pin was not, on any offer, even with a pin sitting on the order -
 * measured on UPL-00059, where the customer's own spot and their words for it
 * ("the blue gate") appeared on the details card and nowhere else. An
 * associate deciding whether to take a job was reading a lot number for a
 * house they could have been driven to.
 *
 * The rule is not "print it if it exists", which is why this is one function
 * and not two copies of a condition:
 *
 *   - ON AN ORDER FOR SOMEBODY ELSE the buyer's own saved pin is not the
 *     recipient's door, so the link is shown only when a pin was shared for
 *     that door during that order.
 *   - A PIN THAT DISAGREES WITH THE VILLAGE the trip was priced for is the
 *     most misleading thing a card can carry - confident, tappable and
 *     wrong - so in its place the card says what it actually is.
 */
export function doorPinLines(order: repo.OrderRecord, toSomebodyElse: boolean): string[] {
  const pinIsForThisDoor = order.location !== null && (!toSomebodyElse || order.recipientPin);
  const mismatch =
    pinIsForThisDoor && order.location && order.deliveryZone
      ? checkPin(order.location, order.deliveryZone)
      : { state: 'ok' as const };

  if (mismatch.state === 'elsewhere') {
    return [
      `⚠️ The pin they sent is ${mismatch.km === null ? 'well away from' : `${mismatch.km} km from`} ${order.deliveryZone}` +
        `${mismatch.looksLike ? `, in ${mismatch.looksLike}` : ''} — so it is NOT the delivery address.`,
      'Ring them and confirm the exact spot before you set off.',
    ];
  }
  if (!pinIsForThisDoor || !order.location) return [];

  // The pin's own label, which WhatsApp attaches to a shared location, and
  // only where it says something the address and the doorstep note do not.
  const pinLabel = order.location.label ?? '';
  const labelAdds =
    pinLabel !== '' &&
    !saysTheSamePlace(order.address, pinLabel) &&
    !saysTheSamePlace(order.deliveryNote, pinLabel);
  return [
    ...(labelAdds ? [pinLabel] : []),
    'Click the link below for the delivery address:',
    mapsLink(order.location),
  ];
}

export function dropLines(order: repo.OrderRecord): string[] {
  const isParcel = order.kind === 'parcel';
  const isTaxi = order.kind === 'taxi';

  // The number they are messaging from, which is the one fact about the buyer
  // that cannot be wrong.
  //
  // This used to read `contact_phone`, which means "the best number for this
  // delivery" - and on an order for somebody else that is naturally the
  // RECIPIENT's. So the card printed Jenny's number under "Ordered by:
  // Patrice", and then printed the same digits again lower down under Jenny's
  // name. One number, two people, both labelled with confidence.
  const ordererPhone = order.phone;

  // Who is actually at the door. A recipient on the order means somebody else
  // is receiving it, whatever kind of order it is - parcels have always worked
  // this way and a food order sent to a friend is the same journey.
  //
  // AND NOT THE RESTAURANT, which it used to be. `customerName` is who placed
  // the order, and on an uplift that is the kitchen itself - so a job with no
  // recipient on it produced "*Deliver to:* A Taste of Guyana Roti Shop &
  // Bakery": the card sent an associate to deliver to the counter they had
  // just collected from. Where the orderer is the pickup there is no name to
  // fall back to, and the address below stands alone.
  const ordererIsThePickup =
    order.outlet !== null && order.customerName === order.outlet.name;
  const receiverName =
    order.recipientName || (ordererIsThePickup ? '' : order.customerName);
  // `contact_phone` belongs here, at the door, which is what it was named for.
  const receiverPhone = order.recipientPhone || order.contactPhone || order.phone;
  const toSomebodyElse = Boolean(order.recipientName) && order.recipientName !== order.customerName;

  // Named only when it is a third name on the card. On a parcel the sender is
  // already the *Uplift from:* block above, so repeating them here would be
  // the same person twice; on a self-delivery it would be the same name and
  // number already on screen, pushing the address further down a card that is
  // read on a bike.
  // AND NOT WHEN THE ORDERER IS THE PICKUP, which is every uplift.
  //
  // Measured on UPL-00084's card: "*Pick up:* A Taste of Guyana Roti Shop &
  // Bakery" at the top, and then "*Ordered by:* A Taste of Guyana Roti Shop &
  // Bakery" with its number in the middle. The same restaurant under two
  // headings, and - worse - its number printed ABOVE the customer's, so the
  // first number an associate's eye reaches on a card about delivering to
  // Sharon is the kitchen they are collecting from.
  //
  // This is the reasoning the line above already used for a parcel, where the
  // sender is the *Uplift from:* block. On an uplift the restaurant that
  // booked the job IS the pickup: `customerName` holds the outlet's own name
  // and `phone` its own number. By name rather than by kind, because what
  // makes it a repeat is that the same party is printed twice - and on an
  // ordinary restaurant order the customer and the outlet are different
  // people, so nothing changes there. The test itself sits further up, where
  // the destination name needs it for the same reason.
  const orderedBy = toSomebodyElse && !isParcel && !ordererIsThePickup;

  // Two numbers on one card is exactly where a wrong call comes from, so each
  // says what it is for rather than leaving the associate to work it out at a
  // gate.
  // Never the same digits twice under two names. When the only number anybody
  // gave is the buyer's own, say so once rather than printing it as though it
  // were two different people.
  const sameNumber = receiverPhone === ordererPhone;
  const atTheDoor = toSomebodyElse
    ? sameNumber
      ? `📞 no number for ${spokenName(receiverName) || 'them'} — ring ${order.customerName} above`
      : `📞 ${dial(receiverPhone)} — ring at the door`
    : `📞 ${dial(receiverPhone)}`;

  // The pin's own label, which WhatsApp attaches to a shared location. Shown
  // only when it says something the two lines above do not: more often than
  // not it is the same text as the address, printed twice. That test moved
  // into `doorPinLines` with the rest of the pin's rules.
  //
  // Whose pin is it?
  //
  // Every order copies the buyer's saved pin at checkout. On a delivery to
  // somebody else that pin is the buyer's own door - so a link built from it
  // sends an associate confidently to the wrong house, with a written address
  // directly above it saying somewhere different. A confident wrong answer is
  // worse than no answer: the associate trusts it and drives there.
  //
  // So a third-party order shows a link only when the buyer actually shared a
  // pin for the recipient during that order.
  const pinIsForThisDoor = order.location !== null && (!toSomebodyElse || order.recipientPin);

  // Both, where both exist.
  //
  // The address used to win and the link was printed only when there was
  // nothing written to go on - on the reasoning that two ways to one door
  // leave an associate deciding which to believe, the address being what the
  // customer MEANT and the pin being where they happened to be standing.
  //
  // That reasoning is spent. Checkout now asks for the pin as the door, in
  // those words - "send your exact spot so the associate comes straight to
  // your door" - so a pin on an order is a deliberate answer to that
  // question rather than an accident of where somebody stood. Suppressing it
  // threw away the better of the two directions, and the associate was left
  // reading a lot number for a house they could have been driven to.
  const written = withoutPhone(order.address, receiverPhone);

  // Does the pin agree with the village this order was priced for?
  //
  // It decides whether the link is shown AT ALL, not merely whether a line
  // is added under it. "Click the link below for the delivery address" over
  // a map pin thirty kilometres from the address is the most misleading
  // thing the card can say: it is confident, it is tappable, and it is
  // wrong. An associate who follows it has been sent there by us.
  const mismatch =
    pinIsForThisDoor && order.location && order.deliveryZone
      ? checkPin(order.location, order.deliveryZone)
      : { state: 'ok' as const };
  const showPin = pinIsForThisDoor && order.location !== null && mismatch.state !== 'elsewhere';

  // The note earns its line by adding something the address does not.
  //
  // Order 93's card read "26 Brickdam, Georgetown", and then, on the next
  // line, "26 Brickdam, Georgetown". The schema for `delivery_note` forbids
  // repeating the address in as many words - but a prompt is a request, not a
  // guard, and when the single line a customer types is both their address
  // and their only landmark, the model has no reason to put it in one slot
  // rather than both.
  //
  // Checked against what is actually printed above rather than the stored
  // address, since the phone number is stripped out of that line; and only
  // when something IS printed above, because with no address line the note is
  // everything the associate has to go on.
  const noteAdds = order.deliveryNote !== '' && !saysTheSamePlace(written, order.deliveryNote);

  return [
    // A missing pin goes first, not last. It changes how the trip is planned -
    // ring before setting off, rather than after arriving at a street you
    // cannot find - and a warning printed under the phone number is a warning
    // read too late.
    // AND IT SAYS WHICH PIN, which it did not.
    //
    // Reported on UPL-00084's card: a Google Maps link for the pickup, and
    // directly underneath it a warning that there is no pin. This banner is
    // about the DOOR - `pinIsForThisDoor` above is the destination - but
    // nothing on the line said so, and a card read on a bike at a kitchen
    // counter cannot be expected to work that out. The pickup has a banner of
    // its own further up, so the two have to name themselves apart.
    ...(pinIsForThisDoor
      ? []
      : [
          // AND WHO TO RING, which it did not say.
          //
          // The banner sits at the top of the drop block deliberately - it
          // changes how the trip is planned, and under the phone number it
          // would be read too late - but that puts it directly beneath the
          // PICKUP block's number and its map link. "Ring before you set
          // off", read on a bike, points at the nearest number above it: the
          // kitchen's. The number it means is three lines below.
          //
          // Naming them fixes that without moving the line and without
          // printing a second number beside it. "Ring Shawn" can only be the
          // number under Shawn's name.
          `⚠️ *NO PIN FOR THE DOOR* — ring ${
            spokenName(receiverName) || 'them'
          } before you set off`,
          '',
        ]),
    ...(orderedBy
      // The number, and nothing telling them to use it. The buyer is who the
      // order came from, not somebody to call: the only instruction on this
      // card should be the one the associate is meant to act on, and a second
      // "ring" beside a second number is how the wrong one gets dialled.
      ? [`*Ordered by:* ${order.customerName}`, `📞 ${dial(ordererPhone)}`, '']
      : []),
    ...(wantedBy(order) ? [wantedBy(order), ''] : []),
    // The address on the heading itself when there is no name for it, rather
    // than a heading with nothing after it.
    ...(receiverName
      ? [`*Deliver to:* ${receiverName}`, ...(written ? [written] : [])]
      : [`*Deliver to:* ${written || 'ring for the address'}`]),
    // What the customer said about finding the door. It was going to staff
    // and not to the person standing outside, which is the wrong way round.
    //
    // In English first where the customer wrote in something else, with
    // their own words underneath. Both, because a translation nobody can
    // check is worse than no translation: the driver reads the English, and
    // if it makes no sense the line beneath it is what to show somebody or
    // read down the telephone.
    ...(noteAdds ? noteLines(order.deliveryNote, order.deliveryNoteEn) : []),
    atTheDoor,
    ...doorPinLines(order, toSomebodyElse),
    // And where there is no pin at all, the building or the village, which a
    // delivery wants as much as a taxi does. Only when `showPin` says this
    // card is the one that carries the address, and only when there is no pin
    // of the customer's own — the mismatch branch below owns the case where
    // there IS one and it is somewhere else.
    ...(showPin && !order.location ? whereItIs('drop-off', null, order.address ?? '') : []),
    // The "it is not this door" case is `doorPinLines` above, which prints
    // what the pin actually is in place of a link to it. It sits beside the
    // address rather than below the village line, and the two can never both
    // appear: one needs a pin on the order and the other needs none.
    // Outside the delivery area, said whether or not the link is shown.
    //
    // It is not navigation, so it does not belong to the link: it is the one
    // fact on the card that changes whether the trip should be made at all.
    // Suppressing the pin in favour of a written address must not take this
    // with it — an associate riding thirty kilometres and finding out there is
    // the worst version of this card.
    ...(() => {
      if (!pinIsForThisDoor || !order.location) return [];
      // Only where the tariff has nothing to say. A priced village beyond
      // the radius is a place the base chose to serve, and warning about 30
      // per cent of its own orders is how a warning stops being read.
      if (servedSpot(order.location).served) return [];
      const range = checkRange(order.location, config.store.serviceArea);
      return range.state === 'outside'
        ? [`⚠️ ${formatDistance(range.distanceKm)} away, OUTSIDE the ${range.radiusKm} km delivery area — and in no village we price`]
        : [];
    })(),

    '',
    // What it is made of, so the cash can be checked against the bag rather
    // than taken on trust at the door - and WHO hands it over, because
    // "collect $235,000" with two names on the screen is the same confusion
    // in a more expensive form.
    // A parcel was paid for at the pickup, by the person who sent it. Asking
    // the recipient for the same money again is how somebody pays twice for
    // one journey - and the person at the door never agreed to pay at all.
    ...(isTaxi
      // The fare the passenger was quoted, where the tariff could price the
      // trip. Where it could not, the driver settles it and the card says so
      // rather than printing "Collect $0" over a ride nobody priced.
      ? order.quotedFare > 0
        ? [`*Collect ${money(order.quotedFare)}* — the fare they were quoted.`]
        : ['*Fare not set* — agree it with the passenger.']
      : isParcel
      ? ['Nothing to collect — the sender paid at the uplift.']
      : order.total > 0
        ? [
            `*Collect ${money(order.total)} cash* from ${toSomebodyElse ? receiverName : 'the customer'}`,
            // The figure broken down, because the associate is the one asked
            // to justify it. "Two items plus delivery" was a description of
            // the receipt rather than the receipt: somebody at a gate saying
            // "why is it four thousand four hundred and eighty" got an
            // answer that did not add up to anything.
            //
            // The split, not the item prices. The customer's own receipt
            // itemises it afterwards, and a card held in one hand at a gate
            // should answer the question actually asked - what is the
            // delivery costing me - in one line.
            // WHAT IS BEING CARRIED IS FOOD ON AN UPLIFT TOO. A cooked meal
            // collected from a kitchen was being called "goods", which is
            // what a crate of groceries is.
            //
            // AND THERE IS NO SPLIT WHEN THERE IS NOTHING TO SPLIT. With the
            // meal price no longer asked for, most uplifts carry none - and
            // this line printed "$0 goods + $500 delivery" on every one of
            // them. Nought of something is not a breakdown; it is a sum that
            // invites the question of where the rest went.
            ...(order.subtotal <= 0
              ? [order.deliveryFee > 0 ? 'all of it the delivery charge' : 'nothing to collect']
              : [
                  order.deliveryFee > 0
                    ? `${money(order.subtotal)} ${carrying(order.kind)} + ${money(order.deliveryFee)} delivery`
                    : `${money(order.subtotal)} ${carrying(order.kind)}, delivery free`,
                ]),
          ]
        : ['*Fee not set* - agree it with the sender at the pickup']),
  ];
}

/**
 * Everything about one job, on demand: `7 details`.
 *
 * The job card is sent once, at the moment the job becomes theirs, and then
 * WhatsApp buries it. An associate three drops later who needs the customer's
 * telephone number has to scroll back past every message since — and the card
 * they find that way may be the one from BEFORE the address changed. So this
 * answers the question at the bottom of the chat, where they are typing, from
 * the record as it stands now.
 *
 * Deliberately fuller than the card, because this one was asked for. The card
 * is read one-handed at a gate and earns its brevity: it gives the split, not
 * the item prices, on the grounds that the question at a door is "what is the
 * delivery costing me". Somebody who types `details` has stopped and wants the
 * lot — what is in the bag included, which is the line that answers "is the
 * roti in there?" without ringing the base.
 */
export function jobDetailsCard(order: repo.OrderRecord): string {
  const nl = String.fromCharCode(10);
  const head =
    `📋 *${order.orderNo}* — ${statusLabel(order.status, order.kind)}` +
    `, booked ${describeAge(order.placedAt)}`;

  // A taxi's details are its trip: who is in the car, where they are going,
  // and the fare. The two existing cards already say exactly that, in the
  // right words for each end of the journey — and the difference between them
  // is the safety code, which is spent once the passenger is aboard and must
  // not be printed again. Rebuilding that judgement here would be a second
  // place for it to be got wrong.
  if (order.kind === 'taxi') {
    return order.status === 'on_the_way'
      ? taxiOnboardCard(order, head)
      : taxiPickupCard(order, head);
  }

  const pickup = order.pickup;
  const isParcel = order.kind === 'parcel';

  // Where it comes from, named by what it is: a kitchen or a shop has a name
  // over the door, and a parcel's pickup is a person's house.
  const fromWho = isParcel ? order.customerName : order.outlet?.name ?? '';

  // The sender's number on a parcel, which the delivery card does not carry.
  //
  // That is right on the card — the person at the door is who the associate
  // is going to ring, and two numbers on one card is where a wrong call comes
  // from. But it is wrong here: the sender is who they collect from and the
  // only person who can say what the parcel is, and `details` is the message
  // somebody opens when something has gone sideways.
  //
  // `phone` and not `contact_phone`, because on a parcel addressed to
  // somebody else the contact number IS the recipient's, and printed up here
  // it would be the same digits under two different names. And only when it
  // differs from the number the drop block is about to print - the test that
  // now lives in `pickupContact`, which every card asks.
  const body = [
    head,
    '',
    ...(fromWho || pickup?.address
      ? [
          `*${isParcel ? 'Uplift from' : 'Pick up'}:* ${fromWho || pickup?.address}`,
          ...(fromWho && addsToTheName(pickup?.address ?? '', fromWho)
            ? [pickup!.address]
            : []),
          // Beside the counter it belongs to. One party, one number, each
          // labelled by where it is used - and now from the same function
          // the offer and the accepted card read. The drop block below falls
          // back to the booking number where a job carries no customer
          // number, so that is what this is told it sits beside.
          ...pickupContact(order, order.recipientPhone || order.contactPhone || order.phone),
          // The money, which belongs at this end of a parcel's journey.
          //
          // The drop block says "nothing to collect — the sender paid at the
          // uplift", and that is right at the door and useless here: an
          // associate who has not reached the pickup yet still has to take
          // the fee, and a details card that mentions the payment only to
          // say it is not theirs to collect leaves out the figure.
          ...(isParcel
            ? [
                order.total > 0
                  ? order.status === 'on_the_way'
                    ? `Fee ${money(order.total)}, paid by them at the uplift.`
                    : `*Collect ${money(order.total)} cash from ${order.customerName} when you take it.*`
                  : '*Fee not set* — agree it with the sender at the pickup.',
              ]
            : []),
          ...pickupPinLines(order),
          '',
        ]
      : []),
    // Who, where, the number to ring, the pin, and the money: the drop block
    // itself, unchanged, so that what they read here and what they read on
    // the card cannot drift apart.
    ...dropLines(order),
    '',
    `*What it is:*`,
    ...itemLines(order),
    // The four digits are not reprinted — the associate does not have them,
    // the customer does. What is worth repeating is that one is coming, and
    // the way out when the customer cannot produce it.
    ...(repo.deliveryCodeExpected(order.orderNo)
      ? [
          '',
          `🔐 ${spokenName(repo.atTheDoorName(order)) || 'The customer'} has four digits — type them to close it.`,
          isParcel
            ? 'Wrong code, or nobody there? Reply *nobody there* and bring it back.'
            : 'No code? Reply *no code*.',
        ]
      : []),
  ].join(nl);

  // The blocks above each end in their own blank line and some of them are
  // empty, which left a card with holes in it.
  return body.replace(new RegExp(`${nl}{3,}`, 'g'), nl + nl).trim();
}

/**
 * What an associate gets when they say they have the food.
 *
 * One line and a button. Everything needed on the doorstep - the address, the
 * link, the door description, the phone, the cash - is on the job card they
 * accepted, and repeating it here only buries that card further up the chat.
 */
/**
 * What an associate gets the moment a parcel becomes theirs.
 *
 * Where to go, who to find, and - the line that matters - how much to take
 * from the sender. A parcel is paid at the pickup, by the person sending it,
 * which is the opposite end of the journey from a food order and the one fact
 * an associate used to a restaurant round will not assume.
 */
export function parcelUpliftCard(order: repo.OrderRecord): string {
  const pickup = order.pickup;
  const pin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;

  return [
    `📦 *${order.orderNo}* is yours.`,
    '',
    `*Uplift from:* ${order.customerName}`,
    ...(() => {
      const written = withoutPhone(pickup?.address ?? '', order.contactPhone || order.phone);
      return addsToTheName(written, order.customerName) ? [written] : [];
    })(),
    // The sender's own number, asked for when the job was booked and carried
    // on the order rather than on the customer.
    //
    // Not the number they are messaging from: whoever books a parcel is not
    // necessarily the sender. An office arranges a courier, a daughter sends
    // something from her mother's house. `contact_phone` is safe to read here
    // because a parcel now fills it from that booking and never from the
    // customer record, where a past delivery's number used to leak in.
    `📞 ${dial(order.contactPhone || order.phone)}`,
    // The same three states as every other end on every other card. This
    // said "ring them" where it could have said which building.
    ...whereItIs('pickup', pin ?? null, order.pickup?.address ?? ''),
    '',
    `📦 ${order.parcelDetails || 'Contents not described'}`,
    '',
    order.total > 0
      ? `*Collect ${money(order.total)} cash from ${order.customerName} when you take it.*`
      : '*Fee not set* — agree it with the sender at the pickup.',
  ].join(String.fromCharCode(10));
}

export function onTheWayCard(
  order: repo.OrderRecord,
  /**
   * False when the drop block follows in the same message, since that block
   * carries its own NO PIN banner - and the same warning twice in one message
   * is read as two problems.
   */
  warnAboutPin = true,
): string {
  // A taxi is a car with somebody in it, not a scooter with a bag on it.
  const head =
    order.kind === 'taxi'
      ? `🚕 *${order.orderNo}* — passenger onboard`
      : `🛵 *${order.orderNo}* on the way`;
  // A passenger in the car needs neither a pin nor a telephone number.
  //
  // Both exist for the same purpose on a delivery: finding somebody who is
  // not with you. The taxi's are the passenger's own, and they are sitting
  // in the car — so "⚠️ No pin — ring +592..." tells a driver to telephone
  // the person beside them. What is worth saying at this moment is where
  // they are going, which is the only thing still unknown.
  if (order.kind === 'taxi') {
    const where = order.address || order.location?.label || '';
    return [head, ...(where ? [`*Take to:* ${where}`] : [])].join(String.fromCharCode(10));
  }

  // No pin: the one fact worth repeating here, because it is the difference
  // between navigating and telephoning.
  const noPin =
    order.location || !warnAboutPin
      ? ''
      : `${String.fromCharCode(10)}⚠️ No pin — ring ${dial(order.contactPhone || order.phone)}`;
  if (!repo.deliveryCodeExpected(order.orderNo)) return head + noPin;

  // The instruction replaces the button, so it has to carry its own weight:
  // what to do, and what to do when the customer cannot do it. This is the
  // last message in their chat and the one they come back to at the door.
  return [
    head + noPin,
    '',
    `🔐 Type the four-digit code from ${spokenName(repo.atTheDoorName(order)) || 'the customer'} to close it.`,
    order.kind === 'parcel'
      ? 'Wrong code, or nobody there? Reply *nobody there* and bring it back.'
      : 'No code? Reply *no code*.',
  ].join(String.fromCharCode(10));
}

/**
 * Tells both associates a job has changed hands.
 *
 * The one taking it gets the whole job, not a notice about it: they are about
 * to drive somewhere, and the card they were handed was sent to somebody
 * else's phone.
 */
export async function tellTransferred(
  orderNo: string,
  from: string,
  to: string,
): Promise<boolean> {
  const order = repo.findOrder(orderNo);
  if (!order) return false;

  const giver = repo.getAssociate(from.replace(/[^0-9]/g, ''));
  const head =
    `🤝 *${order.orderNo}* has been handed to you by ` +
    `${giver?.name || `another ${carrierWord(order.kind)}`}.`;

  const body = [
    head,
    '',
    ...dropLines(order),
    // A handed-over taxi carries its safety code to whoever is driving now.
    // Without this the new driver pulls up knowing nothing about it, says
    // nothing, and the passenger does the right thing and refuses to get in.
    ...(() => {
      const code = repo.safetyCodeFor(order.orderNo);
      if (!code) return [];
      const firstName = spokenName(order.customerName) || 'the passenger';
      return [
        '',
        `🔐 *Safety code ${code}*`,
        `Say it to ${firstName} before they get in.`,
      ];
    })(),
    ...(repo.deliveryCodeExpected(order.orderNo)
      ? [
          '',
          `🔐 Type the four-digit code from ${spokenName(repo.atTheDoorName(order)) || 'the customer'} to close it.`,
          order.kind === 'parcel'
            ? 'Wrong code, or nobody there? Reply *nobody there* and bring it back.'
            : 'No code? Reply *no code*.',
        ]
      : []),
  ].join(String.fromCharCode(10));

  const actions = nextActions(order.orderNo, order.status, 'driver', {
    codeExpected: repo.deliveryCodeExpected(order.orderNo),
    selfAccepted: order.kind === 'parcel' || order.kind === 'taxi',
    // Cooked before it was booked, so it sits at `pending` with nothing to
    // wait for.
    alreadyMade: order.kind === 'uplift',
    // This card goes to the person whose job it is, so the ladder shows
    // their next step rather than offering them a job they already hold.
    mine: order.driverPhone !== '',
  });

  return actions.length > 0
    ? sendButtons(to, body, actions)
    : sendText(to, body);
}

/**
 * Offers an associate the oldest job still waiting, if they can take it.
 *
 * The other half of the one-at-a-time rule. Holding somebody to one delivery
 * means a job can be cooked with nobody free to fetch it - and nothing used to
 * re-offer it, so the order sat at `ready` until an associate happened to send
 * `jobs`. Food on a counter does not keep.
 *
 * Called at the only two moments capacity appears: when an associate finishes a
 * delivery, and when one clocks on.
 */
export async function offerWaitingWork(phone: string): Promise<string> {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits || !repo.isActiveAssociate(digits)) return '';

  const limit = config.maxJobsPerAssociate;
  if (limit > 0 && repo.activeJobsFor(digits).length >= limit) return '';
  // Somebody who has clocked off, or been stopped by the day's hours cap, is
  // not offered more work however much is waiting.
  if (!repo.isOnDuty(digits)) return '';

  const waiting = repo.ordersAwaitingPickup(1)[0];
  if (!waiting) return '';

  // A parcel is offered, not dispatched: it has its own short card with an
  // Accept button, because the associate is deciding whether to take it
  // rather than driving to something already theirs.
  const how =
    waiting.kind === 'parcel' || waiting.kind === 'taxi'
      ? await offerParcel(waiting.orderNo, digits)
      : await dispatchToDrivers(waiting.orderNo, digits);
  return how === 'sent' ? waiting.orderNo : '';
}

/**
 * The delivery associate's job card: where to collect, where to go, who to ring, what to collect.
 *
 * This is the message that has to be complete, because a delivery associate reading it is
 * on a bike and will not scroll back through a conversation. Both ends get a
 * tappable maps link, and both pins follow as map cards.
 */
export type Dispatch = 'sent' | 'no_drivers' | 'all_busy';

export async function dispatchToDrivers(
  orderNo: string,
  /** One associate to offer it to, rather than everybody who is free. */
  only = '',
): Promise<Dispatch> {
  const order = repo.findOrder(orderNo);
  if (!order) return 'no_drivers';

  const associates = repo.associateNumbers();
  if (associates.length === 0) {
    console.warn(`[dispatch] ${orderNo} is ready but there are no active delivery associates — nobody was told`);
    return 'no_drivers';
  }

  const pickup = order.pickup;
  const pickupPin =
    pickup && pickup.latitude !== null && pickup.longitude !== null
      ? { latitude: pickup.latitude, longitude: pickup.longitude }
      : null;

  // A parcel goes to its recipient, not to the person who sent it - which
  // dropLines handles. All this needs it for is the sender's number on the
  // uplift half, since a parcel is fetched from a person rather than a shop.
  const isParcel = order.kind === 'parcel';

  const body = [
    // Just the order number. The card already says *Uplift from:* with the
    // address under it, so a verb in the heading repeats what the next line
    // says and stops being true the moment the food is in the bag.
    isParcel ? `📦 *Parcel ${order.orderNo}*` : `🛵 *${order.orderNo}*`,
    '',
    ...(pickup
      ? [
          `*Uplift from:* ${order.outlet?.name ?? order.customerName}`,
          ...(pickup.address ? [pickup.address] : []),
          // Announced, like the one on the delivery card. A bare URL in a
          // message reads as something to ignore unless it says what it opens.
          ...(pickupPin ? ['Click the link below for the uplift address:', mapsLink(pickupPin)] : []),
          ...(isParcel ? [`📞 sender +${order.contactPhone || order.phone}`] : []),
          '',
        ]
      : ['*Uplift from:* the base', '']),
    ...itemLines(order),
    '',
    ...dropLines(order),
  ].join('\n');

  // Nobody has taken it yet, so the card offers the one move that matters:
  // taking it. Everybody on duty gets this message, and the first tap wins.
  const actions = nextActions(order.orderNo, 'ready', 'driver', { mine: false });

  // Somebody already carrying a delivery is not offered another. Sending it
  // anyway means a card they cannot act on, and a tap that gets refused.
  const limit = config.maxJobsPerAssociate;
  const pool = only
    ? associates.filter((phone) => phone === only.replace(/[^0-9]/g, ''))
    : associates;
  const free = limit > 0 ? pool.filter((phone) => repo.activeJobsFor(phone).length < limit) : pool;

  // Everybody is out. Its own outcome rather than folded into 'no_drivers',
  // because the two are nothing alike: an empty directory is a base that
  // cannot deliver at all and somebody must fix it, while everyone being busy
  // is an ordinary queue. Told they are the same thing, a kitchen rings a shop
  // that can do nothing about it, at the busiest moment of their day.
  //
  // Unlike the two filters below, this one does NOT fall back to everybody -
  // the point of it is to avoid offering a job that would be refused. Which is
  // exactly why the order has to be re-offered when somebody finishes, and
  // `offerWaitingWork` above is that half of the rule. Without it this filter
  // silently strands the order.
  if (free.length === 0) {
    console.warn(
      `[dispatch] ${orderNo} is ready but every delivery associate is already carrying one`,
    );
    return 'all_busy';
  }

  const nearby = withinReach(onDuty(free, order.kind), pickupPin);
  if (nearby.length === 0) return 'all_busy';

  for (const associate of nearby) {
    await sendButtons(associate, body, actions);

    // No map cards. The addresses travel as links in the card itself, which
    // is one message instead of three and keeps everything about the job in
    // the place they will come back to. A link also opens in whatever maps
    // app they actually navigate with, where a WhatsApp map card opens
    // WhatsApp's own.
  }

  return 'sent';
}

/**
 * The associate's answer, applied.
 *
 * Both outcomes end with everybody holding the same story: the order says
 * where it is going, the customer is told what was decided, and the
 * associate gets the card again rather than being left to remember what
 * changed. A delivery where two people believe two different addresses is
 * the one failure this whole exchange exists to prevent.
 *
 * Returns what to tell the associate, which is the reply to their tap.
 */
/**
 * The new pin, once the customer sends it.
 *
 * Onto the ORDER and not onto them: an address that changed for this
 * delivery is not where they live, and saving it as their own would
 * redirect next week's shopping to a friend's house.
 *
 * Returns what to tell the customer; the associate gets the card again,
 * because the line that changed is the only one they will drive by.
 */
export async function pinTheNewAddress(
  phone: string,
  pin: { latitude: number; longitude: number; label?: string },
): Promise<string> {
  const orderNo = repo.pinWantedFor(phone);
  repo.wantPinFor(phone, '');
  const order = orderNo ? repo.findOrder(orderNo) : null;
  if (!order) return '';

  repo.setOrderPin(orderNo, pin);
  const fresh = repo.findOrder(orderNo)!;

  if (fresh.driverPhone) {
    await sendText(
      fresh.driverPhone,
      [`📍 *${fresh.orderNo} — the new address is pinned.*`, '', ...dropLines(fresh)].join(
        String.fromCharCode(10),
      ),
    );
  }
  return t('addr_pinned', languageFor(phone));
}

/**
 * The associate asking the customer where exactly, for one job.
 *
 * Until now the only thing an associate could do with "NO PIN - ring before
 * you set off" was ring. That is a telephone call from a bike, to somebody
 * who may be cooking, to be told a landmark they then have to remember -
 * when the customer is holding the one device that can answer the question
 * properly in two taps.
 *
 * Returns what to tell the associate. The customer's answer comes back
 * through the ordinary pin path and lands on THIS order, and they get the
 * card again with the link on it.
 */
export async function askCustomerForPin(orderNo: string): Promise<string> {
  const order = repo.findOrder(orderNo);
  if (!order) return `No order ${orderNo}.`;
  if (order.status === 'delivered' || order.status === 'cancelled') {
    return `${order.orderNo} is ${order.status}. Nothing to find any more.`;
  }

  // Who is at the door, which on a parcel or a gift is not the person who
  // ordered it - and the pin has to come from whoever is standing there.
  const who = order.recipientPhone || order.phone;
  const lang = languageFor(who);

  if (!repo.withinServiceWindow(who)) {
    return [
      `${order.orderNo} — I cannot message them just now.`,
      '',
      'WhatsApp only lets the base write within 24 hours of their last message,',
      `and theirs is older than that. Ring ${dial(who)}.`,
    ].join(String.fromCharCode(10));
  }

  const { ADDR_PIN, ADDR_SKIP } = await import('./delivery-checkout.ts');
  repo.wantPinFor(who, orderNo);
  await sendButtons(who, t('pin_asked_by_rider', lang, { order: order.orderNo }), [
    { id: ADDR_PIN, title: t('spot_send', lang) },
    { id: ADDR_SKIP, title: t('spot_skip', lang) },
  ]);

  // AND THE MAP, because this is the ask where it earns most.
  //
  // Somebody is already at the door and cannot find it. WhatsApp sends
  // where the phone THINKS you are and gives no way to correct it, so a
  // customer whose phone puts them on the main road when they live up a
  // dam can tap Send spot all day and send the same wrong point. The
  // rider stands at the roadside of a yard with six houses and rings.
  //
  // A SECOND MESSAGE, since WhatsApp will not put a link button in the
  // same bubble as Send spot and Skip. Two notifications for one
  // question is a real cost, paid here because it buys the only
  // correction the customer has.
  const mapLink = pinPageLink(config.publicBaseUrl, 'delivery');
  if (mapLink && browserMapKey() !== '') {
    await sendLinkButton(
      who,
      // No raw address beside the button, as on every other map card.
      t('pin_on_map', lang),
      t('pin_send_drop', lang),
      mapLink,
    );
  }

  return [
    `${order.orderNo} — asked them for the exact spot.`,
    '',
    'You will get the card again with the link on it as soon as they send it.',
    `Carry on; if nothing comes, ring ${dial(who)}.`,
  ].join(String.fromCharCode(10));
}

export async function settleProposedAddress(orderNo: string, agreed: boolean): Promise<string> {
  const order = repo.findOrder(orderNo);
  const proposal = order ? repo.destProposal(orderNo) : null;
  if (!order || !proposal) return 'That one is already settled.';

  const lang = languageFor(order.phone);
  repo.clearDestProposal(orderNo);

  // A taxi is settled as a taxi: a fare rather than a basket total, a
  // destination rather than a door, and no pin to carry across. Same gate,
  // different trip.
  if (order.kind === 'taxi') {
    const fareNow = (): string =>
      order.quotedFare > 0 ? money(order.quotedFare) : t('taxi_fare_with_driver', lang);

    if (!agreed) {
      await sendText(
        order.phone,
        t('dest_refused', lang, { place: order.address || '', fare: fareNow() }),
      );
      return `${order.orderNo} — left as booked. The passenger has been told.`;
    }

    repo.changeTaxiDestination(orderNo, proposal.place, proposal.fare >= 0 ? proposal.fare : 0);
    const now = repo.findOrder(orderNo)!;
    await sendText(
      order.phone,
      t('dest_changed', lang, {
        place: now.address,
        fare: now.quotedFare > 0 ? money(now.quotedFare) : t('taxi_fare_with_driver', lang),
      }),
    );
    // And the live card again, with the new destination on it, so the trip
    // they are driving matches the trip they just agreed to.
    await tellDriverOfNewDestination(orderNo);
    return `${order.orderNo} — now going to ${proposal.place}. The passenger has been told.`;
  }

  if (!agreed) {
    await sendText(
      order.phone,
      t('addr_kept', lang, { place: order.address || '', order: order.orderNo }),
    );
    return `${order.orderNo} — left as booked. The customer has been told.`;
  }

  const zone = findZone(proposal.place);
  repo.changeDeliveryAddress(
    orderNo,
    proposal.place,
    zone.kind === 'found' ? zone.match.place : '',
    proposal.fare >= 0 ? proposal.fare : order.deliveryFee,
  );

  // The pin travels with the address it belongs to. changeDeliveryAddress
  // drops the old one - it pointed at a door nobody is going to - and this
  // puts the new one in its place, already agreed by both of them.
  if (proposal.lat != null && proposal.lng != null) {
    repo.setOrderPin(orderNo, { latitude: proposal.lat, longitude: proposal.lng });
  }

  const now = repo.findOrder(orderNo)!;
  await sendText(
    order.phone,
    t('addr_changed', lang, {
      place: now.address,
      order: now.orderNo,
      total: money(now.total),
    }),
  );

  // And then the pin, because the old one went with the old door.
  //
  // Without this the associate is handed a village and told to find a house
  // in it: the words were confirmed by the customer and the map was not, so
  // the one thing on the card that gets somebody to a gate is missing from
  // exactly the delivery that just became harder to find.
  // Only when it is still missing. The pin is asked for BEFORE the associate
  // is asked now, so the ordinary path arrives here with one already on the
  // order; this is the fallback for somebody who skipped.
  if (!now.location) {
    const { ADDR_PIN, ADDR_SKIP } = await import('./delivery-checkout.ts');
    repo.wantPinFor(order.phone, orderNo);
    await sendButtons(order.phone, t('addr_pin_ask', lang, { place: now.address }), [
      { id: ADDR_PIN, title: t('spot_send', lang) },
      { id: ADDR_SKIP, title: t('spot_skip', lang) },
    ]);
  }

  // The card again, in full, because it is what they will work from at the
  // door and half a card is worse than the one they already have.
  return [
    `${now.orderNo} — changed to *${now.address}*. The customer has been told.`,
    '',
    ...dropLines(now),
  ].join(String.fromCharCode(10));
}
