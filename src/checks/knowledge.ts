/**
 * The knowledge base says only what is true, and says it with live figures.
 *
 * `data/knowledge.md` is meant to be edited by hand, so what is checked here is
 * mostly the file: a slip in it is left out at boot with a line in a log nobody
 * reads, and the customer simply stops getting that answer.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as repo from '../db/repo.ts';
import { config, money } from '../config.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function knowledgeChecks(section: Section, check: Check): Promise<void> {
  section('What the base knows about itself');

  const { parseKnowledge, faultsIn, topics, lookUp, CONDITIONS, FIGURES } =
    await import('../knowledge.ts');
  const { TOOL_DEFS, executeTool } = await import('../agent/tools.ts');
  const { SYSTEM_PROMPT } = await import('../agent/system-prompt.ts');
  const file = fs.readFileSync(
    fileURLToPath(new URL('../../data/knowledge.md', import.meta.url)), 'utf8');
  const written = parseKnowledge(file);

  /* --- the file ------------------------------------------------------ */

  const faults = written.flatMap((e) => faultsIn(e).map((f) => `${e.id}: ${f}`));
  check(`all ${written.length} answers are well formed`,
    written.length > 0 && faults.length === 0, faults.join('; '));
  check('no two share a name', new Set(written.map((e) => e.id)).size === written.length);
  check('none is lost between the file and the agent',
    topics().length === written.filter((e) => !e.onlyIf || CONDITIONS[e.onlyIf]!()).length,
    `${topics().length} of ${written.length}`);

  // A `do:` naming a tool that does not exist sends the agent to nothing.
  // `park_cart` is named in this code to this day and has never been a tool.
  const known = new Set(TOOL_DEFS.flatMap((d) => [
    d.name, ...Object.keys((d.input_schema.properties ?? {}) as Record<string, unknown>),
  ]));
  const strangers = written.flatMap((e) =>
    [...e.todo.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!).filter((n) => !known.has(n))
      .map((n) => `${e.id}: ${n}`));
  check('every tool and field an answer names is real', strangers.length === 0, strangers.join('; '));

  // The words the base does not use for the people who do the work.
  const wrongWord = written.filter((e) => /\b(drivers?|riders?|couriers?|cabbie)\b/i.test(e.facts.join(' ')));
  check('nobody is called a driver', wrongWord.length === 0, wrongWord.map((e) => e.id).join(', '));

  /* --- a slip costs one answer, and is noticed ------------------------ */

  const broken = parseKnowledge(
    `## ok\ntitle: Fine?\n- Yes.\n## typed\ntitle: How much?\n- It is ${config.currency.symbol}500.\n` +
    '## misspelt\ntitle: When?\n- At {{huors}}.\n## empty\ntitle: What?\n');
  check('a typed price, a misspelt figure and an empty answer are each caught',
    broken.map((e) => faultsIn(e).length > 0).join() === 'false,true,true,true',
    JSON.stringify(broken.map((e) => faultsIn(e))));
  check('and a file saved on Windows reads the same',
    JSON.stringify(parseKnowledge(file.replace(/\r?\n/g, '\r\n'))) === JSON.stringify(parseKnowledge(file.replace(/\r\n/g, '\n'))));

  /* --- the figures are live ------------------------------------------- */

  const unfilled = topics().filter((e) => {
    const said = lookUp(e.id)!;
    return /\{\{|undefined|NaN/.test([...said.facts, said.todo].join(' '));
  });
  check('every figure is filled in', unfilled.length === 0, unfilled.map((e) => e.id).join(', '));
  check('every figure on offer has something in it',
    Object.entries(FIGURES).every(([, read]) => read().trim() !== ''),
    Object.entries(FIGURES).filter(([, read]) => read().trim() === '').map(([n]) => n).join(', '));
  if (config.taxi.waitPerMinute > 0) {
    check('the waiting rate is the one the meter uses',
      lookUp('taxi-waiting')!.facts.join(' ').includes(money(config.taxi.waitPerMinute)));
  }
  const { deliverablePlacesOn } = await import('../zones.ts');
  const promised = (FIGURES.car_only_regions!()).split(', ').filter((s) => deliverablePlacesOn(s).length > 0);
  check('no stretch is called taxi-only while a delivery can go there',
    promised.length === 0, promised.join(', '));

  // Refused in the code and told to customers in a different file. These two
  // must not part company.
  const { checkContents } = await import('../parcels.ts');
  const listed = lookUp('parcel-not-allowed')!.facts[0]!;
  // What somebody would write, against the word the customer is told.
  const pairs: [string, string][] = [
    ['a handgun', 'weapons'], ['cocaine', 'drugs'], ['cash', 'cash'], ['gold chain', 'gold'],
    ['a puppy', 'live animals'], ['petrol', 'fuel'], ['fuel', 'fuel'], ['gas', 'gas'], ['blood', 'human material'],
    ['rum', 'alcohol'], ['cigarettes', 'tobacco'],
  ];
  const parted = pairs.filter(([thing, word]) =>
    checkContents(thing).allowed || !listed.toLowerCase().includes(word));
  check('what a parcel may not hold is what the base refuses',
    parted.length === 0, parted.map(([thing]) => thing).join(', '));

  // The two words the customer is told and the filter did not know, and the
  // parts and appliances that are why it did not.
  const fuel = ['Fuel', '5 gallons of fuel', 'fuel for the generator', 'a can of fuel', 'fuel can',
    'fuel tank', 'cooking gas', 'gas bottle', '20lb gas cylinder', 'LPG', 'a fuel pump and some fuel'];
  const carried = fuel.filter((w) => checkContents(w).allowed);
  check('fuel and gas are refused however they are said', carried.length === 0, carried.join(' | '));
  const parts = ['a fuel pump', 'fuel filter for a Toyota', 'fuel injectors', 'fuel tank cap', 'fuel-pump',
    'gas stove', 'gas regulator and gas hose', 'gas bill', 'gasket set', 'Vegas shirt'];
  const refused = parts.filter((w) => !checkContents(w).allowed);
  check('and a part or a stove is not', refused.length === 0, refused.join(' | '));

  /* --- what the points sticker promises ------------------------------- */

  // It offered points on a taxi and a parcel. Only `place_order` spends them.
  const { signedUpLines, balanceLines, REWARD_POINTS, REWARD_VALUE } = await import('../rewards.ts');
  const { t } = await import('../language.ts');
  const langs = ['en', 'es', 'pt', 'zh'] as const;
  const sticker = langs.map((l) => signedUpLines('5926990011', l).join('\n'));
  check('the sticker says points are not for a taxi or a parcel',
    /cannot be used on a taxi, a parcel/.test(sticker[0]!) && !/a shop, a taxi or a parcel/.test(sticker[0]!), sticker[0]);
  check('and says it in the customer\'s own language',
    sticker.every((said, i) => said.includes(t('points_where', langs[i]!)) && !/[{}]/.test(said)) &&
      sticker.slice(1).every((said) => !/You're in|Every delivery|Use them/.test(said)),
    sticker.slice(1).join(' | '));
  const taking = TOOL_DEFS.filter((d) => /use_reward/.test(JSON.stringify(d.input_schema))).map((d) => d.name);
  check('and only an order can take points, as it says',
    taking.sort().join() === 'order_details,place_order', taking.join());

  const twice = langs.map((l) => balanceLines(REWARD_POINTS * 2, l)[0]!);
  check('two rewards are not called one discount',
    twice.every((said) => said.includes(money(REWARD_VALUE)) && said.includes(money(REWARD_VALUE * 2)) && !/[{}]/.test(said)),
    twice.join(' | '));

  /* --- the tool -------------------------------------------------------- */

  const phone = '592checkknowledge';
  const ask = (topic: string, question: string): Record<string, unknown> =>
    JSON.parse(executeTool('how_it_works', { topic, question }, { phone, outbound: [] }));

  const before = repo.unansweredCount();
  const paying = ask('paying', 'yall does tek card?');
  check('a question that is written down gets its facts',
    Array.isArray(paying.facts) && paying.facts.join(' ').includes(config.paymentMethods[0]!),
    JSON.stringify(paying).slice(0, 160));

  check('a question that was answered is not recorded as missing', before === repo.unansweredCount());
  const missing = ask('not_listed', 'Do you gift wrap?');
  check('one that is not gets no answer to lean on, and is told not to invent one',
    missing.answer === null && /do not make one up/.test(String(missing.next)));
  ask('not_listed', 'do you gift wrap');
  ask('no-such-topic', 'Do you open a tab?');
  check('and every one is written down, a made-up topic included',
    repo.unansweredCount() === before + 3, String(repo.unansweredCount() - before));
  const wrap = repo.unansweredQuestions().find((q) => /gift wrap/i.test(q.example));
  check('the same question twice from one person is one line',
    wrap?.times === 2 && wrap.people === 1, JSON.stringify(wrap));

  check('the agent is told to look things up', /# How things work, you look up/.test(SYSTEM_PROMPT));

  /* --- and the figure survives the guard on the way out ---------------- */

  // `money-guard.ts` deletes a sentence whose price no tool produced. A
  // knowledge answer IS a tool's answer, so its figure has to get through.
  const { standBehind } = await import('../agent/run.ts');
  const size = lookUp('parcel-price')!.facts.join(' ');
  const prose = `A suitcase adds ${FIGURES.parcel_large!()} to the journey.`;
  check('a price read from here reaches the customer',
    standBehind(prose, phone, 'how much for a suitcase', { phone, outbound: [] }, [size]) === prose);

  /* --- the report, by the command staff type --------------------------- */

  const { handleStaffMessage } = await import('../staff.ts');
  const report = JSON.stringify(await handleStaffMessage('questions 7', '592checkstaff'));
  check('staff can read what is missing', /gift wrap/i.test(report) && /knowledge\.md/.test(report), report.slice(0, 200));
}
