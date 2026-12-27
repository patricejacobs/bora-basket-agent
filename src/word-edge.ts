/**
 * A word edge that holds for every language the shop answers in.
 *
 * JavaScript's `\b` is defined against ASCII `\w`, so it does not know that
 * "ã" or "小" is a letter. Three consequences, all of them silent:
 *
 *   /\b(manh[ãa])\b/u   never matches "manhã"     - the ã is not a word char,
 *                                                   so there is no edge after it
 *   /\b(小|小件)\b/u    never matches anything    - no edge either side
 *   /\b(você)\b/u       never matches "você"      - same as the first
 *
 * None of them throws, none of them warns, and every check that does not
 * happen to use an accented word passes. `services.ts` documents this for
 * Chinese and keeps its CJK terms outside the bounded group. It was then
 * written again in `delivery-time.ts`, and a sweep of every regex in the base
 * against its own words found fifteen more terms that could never match - the
 * eight Chinese parcel sizes, and the Portuguese and Spanish words the base
 * uses to tell WHICH LANGUAGE somebody is writing in. A Portuguese customer
 * opening with "olá" was not read as Portuguese by the word that is there to
 * read it.
 *
 * So: an edge is "not a letter and not a digit, in any script".
 */

/** Nothing lettered or numbered either side, whatever the alphabet. */
export function edged(words: string, flags = 'iu'): RegExp {
  const f = flags.includes('u') ? flags : `${flags}u`;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`, f);
}

/** The same, for a regex that is already built. */
export function edgedSource(re: RegExp): RegExp {
  const bare = re.source.replace(/^\\b/u, '').replace(/\\b$/u, '');
  return edged(bare, re.flags);
}
