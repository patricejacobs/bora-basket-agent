/**
 * The checks for a passenger taking back something they already said.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED. `changingTheirMind` is the one thing stopping a corrected
 * place from dropping into whichever blank is still empty. Against 24 ordinary
 * ways of taking something back, the five words it started with read SEVEN.
 * Each of the seventeen misses is "make it Diamond" becoming a PICKUP in
 * Diamond - a car sent to a village the passenger is not standing in.
 *
 * The costs are not symmetrical, which is why the list is generous: a miss
 * sends a car to the wrong place, while a false reading only means the shop
 * asks which end they meant instead of guessing.
 *
 * But not so generous that it eats a village name. `flat` turns "No. 78 Eliza
 * and Mary" into "no 78 eliza and mary", and this country has many villages
 * called No. something. The sweep below reads every name in both books.
 */


type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function takingItBackChecks(section: Section, check: Check): Promise<void> {
  section('A passenger taking back something they already said');
  {
    const { changingTheirMind } = await import('../which-end.ts');
    const zones = await import('../zones.ts');
    const book = await import('../landmark-memory.ts');

    // EVERY ORDINARY WAY OF TAKING IT BACK.
    const corrections = [
      'campbellville instead', 'no, Kitty', 'sorry, 14 Light Street', 'actually Diamond',
      'make it Diamond', 'change it to Kitty', 'rather Kitty', 'no wait, Diamond',
      'I meant Kitty', 'sorry I meant Diamond', 'not Kitty, Campbellville',
      'scratch that, Diamond', 'correction: Kitty', 'my mistake, Diamond',
      'change to Kitty', "let's say Diamond", 'better make it Kitty',
      'on second thought Diamond', 'forget Kitty, Diamond', 'ignore that, Kitty',
      'wrong, it is Diamond', 'oops Kitty', 'I said Kitty not Diamond', 'no no Diamond',
    ];
    const missed = corrections.filter((said) => !changingTheirMind(said));
    check(`all ${corrections.length} ways of taking it back are read`, missed.length === 0,
      missed.length === 0 ? 'none missed' : `missed ${JSON.stringify(missed)}`);

    // AND THE ANSWERS THAT ARE NOT CORRECTIONS AT ALL.
    const ordinary = [
      'Kitty', 'Diamond', 'Beterverwagting', 'No. 78 Eliza and Mary', 'Number 41 Java',
      'No. 63 Village', 'No. 2 Canal Polder', 'Nonpareil', 'North Ruimveldt',
      'from Kitty to Diamond', 'I want to go to Campbellville',
      'pick me up at Bourda Market', 'I am at the blue gate', 'Brickdam Police Station',
      'not far from Kitty', 'no problem', 'no rush',
    ];
    const falsely = ordinary.filter((said) => changingTheirMind(said));
    check('and an ordinary answer is left alone', falsely.length === 0,
      falsely.length === 0 ? 'none read' : `wrongly read ${JSON.stringify(falsely)}`);

    // THE WHOLE OF BOTH BOOKS, because a village of this country read as a
    // passenger changing their mind would take its own fare with it.
    const places = zones.tariff().map((z) => z.place);
    const eaten = places.filter((p) => changingTheirMind(p));
    check(`none of the ${places.length} priced places is read as a correction`,
      eaten.length === 0, eaten.slice(0, 6).join(', ') || 'none');

    const withLot = places.filter((p) => changingTheirMind(`12 ${p}`));
    check('nor any of them with a lot number in front of it',
      withLot.length === 0, withLot.slice(0, 6).join(', ') || 'none');

    const names = book.landmarkNames().map((k) => book.landmarkAsAName(k) || k);
    const buildings = names.filter((n) => changingTheirMind(n));
    check(`nor any of the ${names.length} names in the landmark book`,
      buildings.length === 0, buildings.slice(0, 6).join(', ') || 'none');

    // AND THE ONE THE WHOLE THING WAS BUILT FOR, still read.
    check('"campbellville instead" is still what it always was',
      changingTheirMind('i want to go to campellville instead'),
      'the sentence from the live base');

  }
}
