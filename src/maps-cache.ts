/**
 * Answers Google has already been paid for, kept on disk.
 *
 * `npm run roads` asks Google 429 road distances and 275 geocodes, and it
 * asked for every one of them again on the next run even when nothing had
 * moved. Both SKUs carry ten thousand free calls a month, so that is 23 runs
 * before the free allowance is gone and $3.50 a run after it — a bill for
 * re-asking questions whose answers are already known.
 *
 * And they ARE known. The file this sits beside says it in as many words:
 * these are facts about Guyana's roads, and they do not change between
 * Tuesday and Wednesday. The straight-line distance from Meadow Bank to
 * Vreed-en-Hoop is arithmetic; the twenty-five kilometres round the bridge
 * is a fact about a bridge that was there last year.
 *
 * Same shape as data/overpass-cache, for the same reasons and with the same
 * discipline:
 *
 *   THE RAW BODY, VERBATIM. Not our reading of it. `geocodePlace` refuses an
 *   answer that is merely the country's centroid, and that refusal is OUR
 *   judgement about Google's reply — keeping the reply means the judgement
 *   can be improved without paying for the question twice.
 *
 *   A FAILURE IS NEVER AN ANSWER. A 500, a timeout, a network that will not
 *   let this process out: none of those are cached, because the next run must
 *   be free to ask again. "Google answered, and the answer was no route" is
 *   a different thing, and that one is kept.
 *
 *   THE QUESTION IS PART OF THE KEY. The filename carries a hash of the exact
 *   request — body, field mask, routing preference, everything but the API
 *   key. Change what is asked and the old answer is not reused, because it is
 *   the answer to a different question. The API key is deliberately left out:
 *   it is a secret, it has no business in a filename, and rotating it should
 *   not cost a fresh 429 calls.
 *
 * Working material, not part of the shop: gitignored, like the Overpass
 * cache, so it is the CSVs that get committed. That also keeps Google's
 * replies out of a public repository, which is where they should not be.
 *
 * To re-ask — a new bridge, a road rerouted — `npm run roads --fresh`, or
 * delete data/maps-cache.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// MAPS_CACHE_DIR is for the test suite, which must be able to exercise all of
// this without reaching Google and without writing into the real cache. Set
// before this module is imported, like the dispatch map's own check does.
const DIR = path.resolve(process.env.MAPS_CACHE_DIR?.trim() || './data/maps-cache');

/** Set by `npm run roads --fresh`: ask everything, keep the new answers. */
let ignoring = false;

export function askEverythingAgain(): void {
  ignoring = true;
}

let served = 0;
let paid = 0;

/** How the run went, for a script to print: nobody should guess at a bill. */
export function callsMade(): { served: number; paid: number; oldest: Date | null } {
  let oldest: Date | null = null;
  try {
    for (const f of fs.readdirSync(DIR)) {
      const at = fs.statSync(path.join(DIR, f)).mtime;
      if (!oldest || at < oldest) oldest = at;
    }
  } catch {
    // No cache directory yet, which is not a fault: nothing has been asked.
  }
  return { served, paid, oldest };
}

/** Filesystem-safe, still readable by a person scanning the directory. */
const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'unnamed';

/**
 * A name for this exact question.
 *
 * `label` is for human eyes in a directory listing; `request` is what makes
 * it the same question or a different one.
 */
export function cacheKey(label: string, request: string): string {
  const hash = createHash('sha256').update(request).digest('hex').slice(0, 8);
  return `${slug(label)}-${hash}`;
}

/**
 * One question, asked once ever.
 *
 * Returns Google's parsed reply — from disk if it is there, otherwise over
 * the wire, in which case the body is written down before it is parsed.
 * `null` means the call failed, and nothing was cached.
 */
export async function askJson<T>(
  key: string,
  label: string,
  fetcher: () => Promise<Response>,
): Promise<T | null> {
  const file = path.join(DIR, `${key}.json`);

  if (!ignoring && fs.existsSync(file)) {
    try {
      const had = JSON.parse(fs.readFileSync(file, 'utf8')) as T;
      served++;
      return had;
    } catch {
      // A half-written file from an interrupted run. Say so and ask again
      // rather than treating unreadable as absent and silently re-billing.
      console.log(`[maps] ${key}.json could not be read, asking again`);
    }
  }

  let res: Response;
  try {
    res = await fetcher();
  } catch (err) {
    console.error(`[maps] ${label} did not answer: ${String(err).slice(0, 200)}`);
    return null;
  }

  if (!res.ok) {
    console.error(`[maps] ${label} ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return null;
  }

  const text = await res.text();

  // Parsed before it is kept: a body that is not JSON is not an answer, and
  // writing it would poison every later run with a file that cannot be read.
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch {
    console.error(`[maps] ${label} answered with something that is not JSON`);
    return null;
  }

  paid++;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, text, 'utf8');
  } catch (err) {
    // A cache that cannot be written is a slower, dearer run — not a failed
    // one. The answer is already in hand.
    console.error(`[maps] could not keep ${key}.json: ${String(err).slice(0, 120)}`);
  }

  return parsed;
}
