import { handleOutletMessage } from '../staff.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/**
 * A KITCHEN SETS ITS OWN PRICES, FROM ITS OWN PHONE.
 *
 * Fatima could take a dish off the menu and put it back, pause the kitchen
 * and open it again - and could not change what anything cost. That came
 * through a CSV in this repository, which means it came through whoever
 * runs this base, which means a shop could not raise a price on the
 * morning the fish did.
 *
 * THE MENU PAGE AND THE CHAT READ THE SAME ROW, so a price set here lands
 * on both the moment it is confirmed - no redeploy, nothing to edit.
 *
 * AND THE OWNER'S PRICE WINS. The product upsert rewrites every column, so
 * a re-import of data/menu.csv would quietly put the old figure back and
 * she would find out from a customer arguing at the door. `sold_out` was
 * kept out of that column list for the same reason; `owner_price_at` now
 * does it for the price.
 */
export async function aKitchenSetsItsPrices(section: Section, check: Check): Promise<void> {
  section('A kitchen sets its own prices');

  repo.upsertOutlet({
    code: 'ZZPRICE', name: 'Check Price Kitchen', kind: 'restaurant',
    cuisine: 'Dishes', category: 'Roti and curry', hours: '',
    pickupAddress: 'Georgetown', whatsapp: '5920000111', accepting: 1, active: 1,
  });
  const outlet = repo.getOutlet('ZZPRICE');
  if (!outlet) {
    check('the fixture kitchen exists, or this check proves nothing', false, 'no ZZPRICE');
    return;
  }
  repo.upsertProduct({
    sku: 'ZZP-001', name: 'Check Dish', description: '', category: 'Main Dishes',
    unit: '', price: 3000, stock: 0, active: 1, keywords: '', outletId: outlet.id,
  });

  const said = async (words: string): Promise<string> =>
    (await handleOutletMessage(outlet, words)).map((m) => ('text' in m ? m.text : '')).join(' ');

  // IT IS READ BACK BEFORE IT TAKES EFFECT, because it is money and a
  // slipped digit is a $3,000 dish sold at $300.
  const asked = await said('price ZZP-001 2800');
  check('the change is read back, both figures', asked.includes('3,000') && asked.includes('2,800'), asked.slice(0, 90));
  check('and NOTHING is written until it is confirmed',
    repo.getProductBySku('ZZP-001')?.price === 3000,
    `already ${repo.getProductBySku('ZZP-001')?.price}`);

  // "no" leaves it alone.
  await said('price ZZP-001 2800');
  const left = await said('no');
  check('"no" leaves the price where it was',
    repo.getProductBySku('ZZP-001')?.price === 3000 && left.includes('3,000'), left.slice(0, 80));

  // ANYTHING THAT IS NOT A YES IS NOT A YES - and is said so, because a
  // kitchen that asked to change a price and got a shrug does not know
  // whether the price changed.
  await said('price ZZP-001 2800');
  const shrug = await said('what is the delivery charge');
  check('a reply that is not yes does not change the price',
    repo.getProductBySku('ZZP-001')?.price === 3000, 'silence is not consent about money');
  check('and it says so, rather than leaving them guessing',
    shrug.includes('still') && shrug.includes('3,000'), shrug.slice(0, 90));

  // The whole thing, confirmed.
  await said('price ZZP-001 2800');
  const done = await said('yes');
  check('confirmed, the price is the kitchen\'s figure',
    repo.getProductBySku('ZZP-001')?.price === 2800, done.slice(0, 80));
  check('and it is stamped as theirs',
    repo.ownerPriceAt('ZZP-001') !== '', 'the stamp is what the import reads');

  // AND AN IMPORT CANNOT TAKE IT BACK. `upsertProduct` is exactly what the
  // menu import calls, so this is the real mechanism and not a stand-in.
  repo.upsertProduct({
    sku: 'ZZP-001', name: 'Check Dish', description: '', category: 'Main Dishes',
    unit: '', price: 3000, stock: 0, active: 1, keywords: '', outletId: outlet.id,
  });
  check('a re-import does NOT put the old price back',
    repo.getProductBySku('ZZP-001')?.price === 2800,
    `the import set it to ${repo.getProductBySku('ZZP-001')?.price}`);

  // But everything else in the row is still the shop's to restate.
  repo.upsertProduct({
    sku: 'ZZP-001', name: 'Check Dish Renamed', description: '', category: 'Main Dishes',
    unit: '', price: 3000, stock: 0, active: 1, keywords: '', outletId: outlet.id,
  });
  check('while the rest of the row still follows the file',
    repo.getProductBySku('ZZP-001')?.name === 'Check Dish Renamed',
    'only the price belongs to the kitchen');

  // A DISH THAT IS NOT THEIRS IS NOT THEIRS. A real second kitchen, because
  // an invented outlet id is refused by the database and would prove only
  // that the database has a foreign key.
  repo.upsertOutlet({
    code: 'ZZOTHER', name: 'Check Other Kitchen', kind: 'restaurant',
    cuisine: 'Dishes', category: 'Roti and curry', hours: '',
    pickupAddress: 'Georgetown', whatsapp: '5920000222', accepting: 1, active: 1,
  });
  const other = repo.getOutlet('ZZOTHER');
  if (other) {
    repo.upsertProduct({
      sku: 'ZZQ-001', name: 'Someone Else Dish', description: '', category: 'Main Dishes',
      unit: '', price: 1000, stock: 0, active: 1, keywords: '', outletId: other.id,
    });
    const notMine = await said('price ZZQ-001 50');
    check('a kitchen cannot price another kitchen\'s dish',
      notMine.includes('No item') && repo.getProductBySku('ZZQ-001')?.price === 1000,
      notMine.slice(0, 60));
  }

  // And a figure that is not a figure.
  const silly = await said('price ZZP-001 0');
  check('zero is refused rather than sold',
    repo.getProductBySku('ZZP-001')?.price === 2800, silly.slice(0, 60));

  repo.deleteOutletByCode('ZZPRICE');
  repo.deleteOutletByCode('ZZOTHER');
}
