/**
 * Every regex in the base, read against its own words.
 *
 * THE FAULT THIS EXISTS FOR IS SILENT. JavaScript's `\b` is defined against
 * ASCII `\w`, so it does not know that "ã" or "小" is a letter: /\b(小|小件)\b/
 * matches nothing, ever, and never complains. Nothing throws, nothing warns,
 * and every check that happens to use an unaccented word passes.
 *
 * It has now been written three times. `services.ts` documents it for Chinese.
 * It went into `delivery-time.ts` anyway, where Portuguese "amanhã de manhã"
 * was read as nobody having said when. A sweep then found fifteen more terms
 * the base could not read at all - the eight Chinese parcel sizes, so a
 * customer asking for a 小件 was told the shop did not understand its own
 * button, and the Portuguese and Spanish words the base uses to tell WHICH
 * LANGUAGE somebody is writing in, so a customer opening with "olá" was not
 * read as Portuguese by the very word that is there to read it.
 *
 * A comment was not enough, twice. So the rule is measured instead: every
 * non-ASCII word written into a regex in this base must be matched by the
 * regex it is written in.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { edged } from '../word-edge.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/** Simple classes expanded, so `manh[ãa]` is tested as "manhã" and "manha". */
function spellings(alt: string): string[] {
  const out: string[] = [];
  const m = /\[([^\]^]*)\]/u.exec(alt);
  if (m === null) return [alt];
  for (const ch of [...(m[1] ?? '')]) {
    out.push(...spellings(alt.slice(0, m.index) + ch + alt.slice(m.index + m[0].length)));
  }
  return out;
}

export function wordEdgeChecks(section: Section, check: Check): void {
  section('Every word in a regex can be read by it');
  {
    const files = readdirSync('src', { recursive: true })
      .map(String)
      .filter(
        (f) =>
          f.endsWith('.ts') &&
          !f.includes('smoke') &&
          // Its own comment documents the broken patterns on purpose.
          !f.endsWith('word-edge.ts') &&
          !f.includes('checks'),
      );

    const unreadable: string[] = [];
    let tested = 0;

    for (const f of files) {
      const text = readFileSync(`src/${f.split('\\').join('/')}`, 'utf8');
      text.split(String.fromCharCode(10)).forEach((line, i) => {
        for (const lit of line.matchAll(/\/((?:\\.|\[[^\]]*\]|[^/\\\n])+)\/([a-z]*)/g)) {
          const body = lit[1] ?? '';
          const flags = (lit[2] ?? '').replace('g', '');
          if (!/\\b/.test(body) || !/[^\u0000-\u007F]/.test(body)) continue;
          let re: RegExp;
          try {
            re = new RegExp(body, flags);
          } catch {
            continue;
          }
          for (const group of body.matchAll(/\(\?:([^()]*)\)|\(([^()?][^()]*)\)/g)) {
            for (const alt of (group[1] ?? group[2] ?? '').split('|')) {
              for (const spelling of spellings(alt)) {
                const word = spelling
                  .replace(/\\s[*+]/g, ' ')
                  .replace(/\\/g, '')
                  .replace(/[?*+]/g, '');
                // Only words. A bare dash in a separator group is punctuation,
                // and `\b` is not expected to hold either side of it.
                if (!/[^\u0000-\u007F]/.test(word)) continue;
                if (!/\p{L}/u.test(word) || /[[\]{}^$]/.test(word)) continue;
                tested += 1;
                if (!re.test(word)) {
                  unreadable.push(`${f}:${i + 1} "${word}" in /${body.slice(0, 40)}/`);
                }
              }
            }
          }
        }
      });
    }

    check(`all ${tested} non-ASCII words in the base are matched by their own regex`,
      unreadable.length === 0, unreadable.slice(0, 6).join(' | '));

    // AND THAT THE SWEEP ABOVE CAN STILL SEE THE FAULT. A sweep that reports
    // zero because it has stopped looking reads exactly like a sweep that
    // reports zero because the base is clean, which is the more dangerous of
    // the two. So the three shapes that were actually in the base are put
    // back here and the same test applied: each must come back unreadable.
    const wasBroken: [string, RegExp][] = [
      ['小件', /\b(小|小件)\b/u],
      ['você', /\b(não|você|ola)\b/iu],
      ['manhã', /\b(morning|manh[ãa])\b/iu],
    ];
    const seen = wasBroken.filter(([word, re]) => !re.test(word));
    check('and the sweep still catches all 3 shapes that were in the base',
      seen.length === 3, `${seen.length} of 3`);

    // The replacement reads every one of them.
    const reads = [
      ['小件', '小|小件'], ['você', 'não|você|ola'], ['manhã', 'morning|manh[ãa]'],
      ['amanhã de manhã', 'morning|manh[ãa]'], ['olá', 'ol[áa]'], ['até', 'at[ée]'],
    ] as const;
    const missed = reads.filter(([word, words]) => !edged(words).test(word));
    check(`and the edge reads all ${reads.length} of them`,
      missed.length === 0, missed.map(([w]) => w).join(', '));

    // Still a whole word, not a piece of one.
    check('without matching inside a longer word',
      !edged('morning|manh[ãa]').test('morningstar') &&
        !edged('mala').test('malaria') &&
        edged('mala').test('a mala'));
  }
}
