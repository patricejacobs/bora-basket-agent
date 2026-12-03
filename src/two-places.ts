/**
 * The names that mean two places in Guyana.
 *
 * A village whose name is on this list never gets the bare name in the
 * tariff. It gets its own name plus its road — "Java Corentyne", "Hermitage
 * Canje" — measured from its own coordinates, so the two places that share a
 * name get two rows and two fares.
 *
 * These are not missing villages. They are LIVE MISPRICINGS: the tariff holds
 * the name, so a customer at the other place is quoted the fare of the one it
 * happens to carry, confidently and with nothing in the exchange to show it.
 *
 *   a passenger at Hermitage on the Linden highway, 19 km out, was quoted
 *   $10,800 — the fare for the Hermitage in Canje, 91 km away
 *
 *   a passenger at Kitty in Berbice, 90 km out, was quoted $500 — the fare
 *   for Kitty in Georgetown, which is the shop's own money
 *
 * Found by `scripts/splits.mjs` and listed in `data/unfinished-splits.csv`.
 *
 * ONE LIST, in one file, because there were two and they had diverged.
 * `src/berbice.ts` held seven names and `scripts/road-distances.mjs` held
 * twelve under another name, and the two do different halves of one job: the
 * measuring script works out the road distance for "<name> <region>" and the
 * generator asks for it. A name on one list and not the other is either a
 * distance measured that nothing wants, or — the way that bites — a name the
 * generator qualifies and has no distance for, so the village silently keeps
 * the wrong fare and the run reports nothing.
 *
 * It is the fault the whole split exercise is about, one layer up: the thing
 * being compared has to be the thing that gets used.
 *
 * Written out rather than detected. Two rounds of spotting repeats by rule
 * produced two hundred and forty names like "Albion Canje" for villages that
 * are not ambiguous at all — see `ALSO_TWO_PLACES` in the measuring script's
 * history. A name earns its place here by being found at two coordinates.
 */
export const TWO_PLACES: ReadonlySet<string> = new Set([
  // The first round, measured and shipped.
  'java',
  'hermitage',
  'voorburg',
  'resource',
  'sans souci',
  'rising sun',
  'union',
  // Carried by the measuring script's own list from before this one existed.
  // `bush lot`, `mary's hope`, `friendship` and `noitgedacht` are all in the
  // tariff twice already; they are here so the two halves agree.
  'adventure',
  'bush lot',
  "mary's hope",
  'friendship',
  'noitgedacht',
  // The second round, and the bare row went with each one.
  //
  // These four held the bare name in the HAND-WRITTEN tariff, which is why
  // naming them here alone did nothing: the generated Berbice village was
  // already qualified by `already`, and the mispricing was at the Demerara
  // end. Both ends are qualified now - the hand-written row renamed, and the
  // name listed here so the generated one cannot pick the bare name up as
  // soon as the rename frees it.
  //
  // Chosen by measuring whose fare the bare name was protecting, with named
  // streets on the map as the proxy: 18 at the Georgetown ward against 86 at
  // the New Amsterdam one, so the bare name was guarding the smaller side.
  // It asks now, between $2,000 and $18,900.
  //
  // AND ONLY ONE OF THE FOUR SURVIVED, which is the lesson. Providence,
  // Unity and Philadelphia were renamed the same way and put back: a rename
  // only makes a name ambiguous when a SECOND row carries it. Queenstown had
  // Queenstown Corentyne. Those three have no counterpart - the Berbice place
  // is in no road survey - so the bare name resolved to the single qualified
  // row exactly as it had to the bare one, and the passenger at the Berbice
  // Providence was still quoted $1,300 for a 95 km trip under a longer name.
  // Renaming without a counterpart buys nothing and costs two things: every
  // message grows a qualifier, and the landmark book silently loses the
  // landmarks filed under the old name.
  //
  // `Kitty` is deliberately NOT here. 22 streets in the Georgetown ward
  // against one at the Berbice hamlet: making every Kitty passenger answer a
  // question to protect that one is the wrong trade. Nor are Paradise,
  // Enterprise, Foulis, Good Hope or Hope, where the Demerara side is the
  // larger or the two are close enough that it is a judgement for the shop.
  'queenstown',
  // Both Sisters. The West Bank row is qualified below and the Canje one is
  // generated, so nothing may claim the bare name as the rename frees it.
  'sisters',
  // Both Providences, and this is the second attempt.
  //
  // The first renamed the East Bank row alone and was correctly backed out:
  // a rename only makes a name ambiguous when a SECOND row carries it, and
  // the Canje village was not priced, so `Providence` still resolved to the
  // one remaining row and every Demerara customer paid in extra words for
  // nothing. The Canje row exists now, at $11,200 - Patrice's figure, the
  // fare its nearest village already charges 2.12 km away - so the bare
  // name is ambiguous and the shop asks.
  //
  // 61 named streets at the Canje node, more than any other unfinished
  // split, quoted $1,200 for a 95 km trip.
  'providence',
  // HOPE, and this file already argued the case for it.
  //
  // "The mispricing is at the other end. The hand-written section still
  // holds a BARE `Hope` for the East Coast village, so a passenger at the
  // Berbice one who types `Hope` matches that row exactly and is quoted
  // $2,800 for a 62 km trip." That is done: the row is `Hope East Coast`
  // now, no bare name exists, and the matcher asks.
  //
  // Cheaper than every other split so far, because nothing had to be
  // priced. `Hope West Coast Berbice` has existed at $7,100 all along - the
  // counterpart Providence lacked and the reason its first attempt failed.
  // 26 named streets at the Berbice node, and this file called protecting
  // them the call that "may well be the right one".
  'hope',
  // AND THE REST OF THE SPLITS ARE NOT FIXED BY THIS LIST. I added twelve
  // more here — Queenstown, Hope, Paradise, Supply, Unity, Enterprise and
  // the others — measured it, and every one was a no-op. The reason is worth
  // writing down, because it is not what the list looks like it does.
  //
  // This list only decides what a GENERATED village is called. All twelve
  // already had their Berbice row: the hand-written tariff holds the bare
  // name, so `already` qualified them long ago. "Hope West Coast Berbice"
  // exists and is priced correctly.
  //
  // The mispricing is at the other end. The hand-written section still holds
  // a BARE `Hope` for the East Coast village, so a passenger at the Berbice
  // one who types "Hope" matches that row exactly and is quoted $2,800 for a
  // 62 km trip. Nothing a generator does can help: the fix is to qualify the
  // hand-written row too — `Hope East Coast` beside `Hope West Coast
  // Berbice` — so that no bare name exists and the matcher ASKS, which is
  // exactly how Golden Grove and Java already behave.
  //
  // That is a decision and not a mechanism, which is why it is not done
  // here. Qualifying the bare name taxes whoever types it today: `Kitty`
  // means the Georgetown ward to almost everybody, and the Berbice Kitty has
  // one street near it. Making every Kitty passenger answer a question to
  // protect that one is the wrong trade, and making every Hope passenger
  // answer one — 26 streets at the Berbice Hope — may well be the right
  // one. The line between them is whose fare to protect, and that belongs to
  // the shop rather than to this file.
]);

/** Whether this bare name must carry its road. */
export const meansTwoPlaces = (name: string): boolean =>
  TWO_PLACES.has(String(name ?? '').trim().toLowerCase());
