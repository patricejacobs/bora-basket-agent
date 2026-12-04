/**
 * THE WARDS THE SHOP HAS CORRECTED BY HAND, and the rule for applying them.
 *
 * `data/streets.csv` is generated and every row in it is a measurement: for
 * each segment of a road, the nearest priced marker within that marker's own
 * reach. The same street turns up once per segment, so a long road comes out
 * in several wards. Regent Street really does run through Lacytown, Stabroek
 * and Bourda, and that is the rule working.
 *
 * A marker is a POINT and a ward is an AREA. Brickdam has 20 segments and the
 * eastern end sits nearer the Bourda marker than the Werk-en-Rust one, so the
 * road came out in both wards and one of them is not a place it runs. That row
 * was never a bug: it was an accurate answer about two points, read as an
 * answer about where a road is.
 *
 * NOTHING THE IMPORTER CAN MEASURE SEPARATES THAT FROM REGENT STREET. There is
 * no figure available to it that tells a road genuinely crossing a boundary
 * from a road whose end is nearer the wrong marker. Local knowledge tells
 * them apart and nothing else does, so the shop says which, in
 * `data/streets-by-hand.csv`, and this applies it.
 *
 * SEPARATE FROM THE IMPORTER ON PURPOSE. `streets.ts` is a script with
 * top-level await that fetches from Overpass when the cache misses, so the
 * suite cannot run it. The judgment below is the part worth checking, so it
 * lives here where the suite can hand it rows and read the answer, and the
 * script keeps only the wiring.
 */

/** One row of the hand-kept file: the wards a street is in, and why. */
export type WardsByHand = { street: string; wards: Set<string>; why: string };

/** A street-and-ward pair as the map gave it. */
export type MappedWard = { street: string; place: string };

export type Narrowed = {
  /** The ids — `street|place` — the corrections take out of the book. */
  drop: Set<string>;
  /** What was dropped, for the run's report. */
  dropped: string[];
  /**
   * Corrections that said something about the map that is no longer true.
   *
   * Printed as a warning on every run. A correction the map has stopped
   * needing is a claim that has gone stale, and a file full of those is a
   * story rather than a record.
   */
  unmatched: string[];
};

/**
 * Which rows the hand-kept corrections take out, and what to say about them.
 *
 * NARROWING ONLY, and that is the whole shape of it. A row lists the wards a
 * street IS in; every other ward the map gave that street is dropped. A ward
 * the file names that the map never gave is reported and ignored, never
 * added, because `km_from_marker` is a measured distance and there would be
 * nothing behind an invented row. The shop picks among the map's answers; the
 * map still supplies the figure.
 *
 * Narrowing rather than an exclusion list because the file has to survive the
 * next `npm run streets`. A row saying "not Bourda" lets a refreshed cache
 * quietly add Stabroek; a row saying "Werk-en-Rust" does not. The correction
 * is about the road, so it is written as what the road IS and not as the one
 * wrong answer that came up today.
 *
 * A ROW THAT WOULD EMPTY A STREET IS REFUSED. If none of the wards it names
 * is one the map gave, obeying it deletes the street from the book and a
 * passenger who types that street then gets NOTHING — a worse answer than a
 * ward the shop disagrees with. So the street is left exactly as the map had
 * it and the row is reported instead.
 */
export function narrowWards(mapped: MappedWard[], byHand: WardsByHand[]): Narrowed {
  const drop = new Set<string>();
  const dropped: string[] = [];
  const unmatched: string[] = [];

  for (const row of byHand) {
    const had = mapped.filter((m) => m.street === row.street);
    if (had.length === 0) {
      unmatched.push(`${row.street} (the map places no street of that name)`);
      continue;
    }
    for (const ward of row.wards) {
      if (had.some((m) => m.place === ward)) continue;
      unmatched.push(`${row.street} in ${ward} (the map does not place it there)`);
    }
    if (!had.some((m) => row.wards.has(m.place))) {
      unmatched.push(
        `${row.street}: none of ${[...row.wards].join(', ')} is a ward the map gave it, ` +
          `so its ${had.length} mapped ward(s) are left alone`,
      );
      continue;
    }
    for (const m of had) {
      if (row.wards.has(m.place)) continue;
      drop.add(`${m.street}|${m.place}`);
      dropped.push(`${m.street} in ${m.place}`);
    }
  }

  return { drop, dropped, unmatched };
}
