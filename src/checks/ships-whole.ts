import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * EVERY FILE THE SHOP NEEDS IS IN THE REPOSITORY.
 *
 * The suite reads the working tree, where every file exists whether or not
 * anybody remembered to add it. The server boots from a CLONE, where only
 * what was committed exists. So a new module that is imported and never
 * staged passes six thousand checks on the machine it was written on and
 * cannot start anywhere else.
 *
 * That happened: `coverage-note.ts` was written, imported from three files,
 * and left untracked, because the commit staged named paths one by one -
 * which it has to, another session being at work in the same folder. Three
 * commits went out on top of a tree that could not boot. The live base kept
 * serving the LAST GOOD COMMIT and restarting, so from outside it looked
 * healthy and simply out of date, and I read that as the host not deploying.
 * Nearly an hour of watching the wrong thing, and I nearly sent somebody to
 * their hosting dashboard to fix a fault that was mine.
 *
 * Nothing in a reply can show this. Only the file list can.
 */
export function shipsWhole(section: Section, check: Check): void {
  section('Everything the shop imports is in the repository');

  let tracked: Set<string>;
  try {
    tracked = new Set(
      execFileSync('git', ['ls-files'], { encoding: 'utf8', cwd: path.resolve('.') })
        .split(String.fromCharCode(10))
        .map((line) => line.trim())
        .filter((line) => line !== ''),
    );
  } catch (err) {
    // No git, no answer - and saying so is better than a green tick that
    // means nothing.
    check('the file list can be read', false, String(err));
    return;
  }

  check('the repository has its files', tracked.size > 50, String(tracked.size));

  // Quote to matching quote, no newline between: a `from` at the end of one
  // line and a string at the start of the next is a sentence being built,
  // not an import, and matching across the break invents modules called ".".
  const IMPORTS = /(?:from|import\()\s*(['"])(\.[^'"\n]+)\1/g;

  const sources = [...tracked].filter((f) => f.endsWith('.ts') && fs.existsSync(f));
  const orphans: string[] = [];

  for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8');
    for (const found of text.matchAll(IMPORTS)) {
      const spec = found[2] as string;
      const target = path
        .normalize(path.join(path.dirname(file), spec))
        .split(path.sep)
        .join('/');
      if (!tracked.has(target)) orphans.push(`${file} imports ${spec}`);
    }
  }

  check(`all ${sources.length} of the shop\u2019s files are read`, sources.length > 100,
    String(sources.length));
  check('and every file they import is in the repository too',
    orphans.length === 0, orphans.join(' | '));

  // The entry point especially: the one file the host runs by name.
  check('the file the server starts from is in it',
    tracked.has('src/server.ts'), 'src/server.ts');
  check('and so is the file that answers a customer',
    tracked.has('src/conversation.ts'), 'src/conversation.ts');
}
