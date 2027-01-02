import { resolveEnds, endsNote, type Wanted } from '../taxi-ends.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A fallback fills a blank, and with both ends settled there is no blank.
 *
 * REPORTED FROM THE LIVE BASE, with a screenshot. Both ends marked on the
 * map, read back correctly as Annandale to Bachelor's Adventure, and then
 * the shop asked how many were travelling. The passenger answered
 *
 *     3
 *
 * and the base told the model:
 *
 *     PICKUP: "3" - the base could not place this, so there is NO fare for
 *     it yet. Ask which area or village it is in ...
 *     WHAT TO ASK FOR, and nothing else: the pickup.
 *
 * So the shop asked how many people were travelling, was told three, and
 * replied by asking which village "3" is in - with both ends of the trip
 * already settled and a fare already priceable from them.
 *
 * `readEnds` has a documented fallback: no connective, so the WHOLE MESSAGE
 * is the one place it names. `wanted` was added to aim that fallback at the
 * end the base is asking about, which cured a passenger's "Bloomfield"
 * being read as a pickup. What nobody wrote down is what the fallback
 * should do when NO end is being asked about. It went on aiming at the
 * pickup, which is the oldest guess in the module.
 *
 * IT IS A WHOLE CLASS, not one message. Measured before the fix: "3", "3 of
 * us", "two adults and a child", "just me", "one, with a big suitcase" and
 * "no luggage" were every one of them reported as an unplaceable pickup.
 * Six of the eight things a person says in answer to that question.
 *
 * AND IT WAS WORSE THAN A SILLY QUESTION. A settled end is written to
 * `taxiPicks`. A bare placeable word - "Ogle", from somebody wondering
 * about a second trip - would QUIETLY CHANGE where their car was coming
 * from, with no question asked and nothing said.
 */
export function aFallbackFillsABlank(section: Section, check: Check): void {
  section('A fallback fills a blank, and a settled trip has none');

  // The pins from the screenshot: Annandale to Bachelor's Adventure.
  const settled = {
    from: { latitude: 6.784293, longitude: -58.033601 },
    to: { latitude: 6.77462, longitude: -57.998539 },
  };
  const afterBoth = (said: string): string => endsNote(said, settled, 'none') ?? '';

  // EVERY ANSWER TO "how many are travelling, and is there anything the
  // chauffeur should know" - which is the question that was on screen.
  for (const answer of [
    '3',
    '3 of us',
    'two adults and a child',
    'just me',
    'one, with a big suitcase',
    'no luggage',
    'a child seat please',
    'my mother uses a wheelchair',
  ]) {
    const note = afterBoth(answer);
    check(`"${answer}" is not read as a pickup once both ends are settled`,
      !note.includes(`PICKUP: "${answer}"`), note);
    check(`and the shop is not sent to ask for the pickup again after "${answer}"`,
      !/WHAT TO ASK FOR[^\n]*pickup/u.test(note), note);
  }

  // BOTH ENDS STILL HANDED OVER. Saying nothing would be its own fault:
  // the model would have lost the trip it is in the middle of.
  const passengers = afterBoth('3');
  check('both ends are still reported while they answer about passengers',
    passengers.includes('Annandale') && passengers.includes("Bachelor's Adventure"),
    passengers);
  check('and the fare with them, so nothing has to be asked twice',
    /THE FARE IS/u.test(passengers), passengers);

  /* ----------- and an announced place still lands, or this is worse */

  const ends = (said: string, wanted: Wanted) => {
    const got = resolveEnds(said, {}, wanted) as {
      from: { kind: string; place?: string } | null;
      to: { kind: string; place?: string } | null;
    };
    return {
      from: got.from?.kind === 'settled' ? got.from.place : null,
      to: got.to?.kind === 'settled' ? got.to.place : null,
    };
  };

  const instead = ends('take me to ogle instead', 'none');
  check('an announced destination still lands with no end outstanding',
    instead.to === 'Ogle', JSON.stringify(instead));

  const spelt = ends('kitty to diamond', 'none');
  check('and a connective still names both ends',
    spelt.from === 'Kitty' && spelt.to === 'Diamond', JSON.stringify(spelt));

  const standing = ends("i'm at bloomfield", 'none');
  check('and their own words still name a pickup',
    standing.from === 'Bloomfield', JSON.stringify(standing));

  // THE BARE GUESS IS WHAT GOES, and it is the one that could change a
  // settled end without saying so.
  const bare = ends('ogle', 'none');
  check('but a bare word no longer overwrites a settled end',
    bare.from === null && bare.to === null, JSON.stringify(bare));

  // AND THE QUESTION BEING ASKED STILL AIMS IT, which is what `wanted` was
  // written for and must not be undone here.
  const asDest = ends('bloomfield', 'to');
  check('a bare place answering the destination question is still the destination',
    asDest.to === 'Bloomfield' && asDest.from === null, JSON.stringify(asDest));
  const asPickup = ends('diamond', 'from');
  check('and answering the pickup question is still the pickup',
    asPickup.from === 'Diamond' && asPickup.to === null, JSON.stringify(asPickup));
}
