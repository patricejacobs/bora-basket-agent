import fs from 'node:fs';
import path from 'node:path';
import { handleOutletMessage } from '../staff.ts';
import { menuPageHtml } from '../menu-page.ts';
import { imagesDirectory } from '../product-images.ts';
import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

/** A one-pixel JPEG, standing in for a cook's photograph of the dish. */
const A_PHOTO = {
  base64:
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a' +
    'HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA' +
    'AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  mediaType: 'image/jpeg',
};

/**
 * A KITCHEN PHOTOGRAPHS ITS OWN FOOD, FROM ITS OWN PHONE.
 *
 * The photo shelf already existed and was reachable only by somebody with a
 * shell on the server: "drop BY-012.jpg into the folder on the persistent
 * disk" is not an instruction you can give a cook. So the menu page showed
 * no pictures at all, of anything, ever.
 *
 * A PHOTO WHERE THERE IS ONE AND A PLAIN ROW WHERE THERE IS NOT. Nobody
 * needs a picture of potato chips, and every photograph is weight on a
 * phone paying for its own data.
 */
export async function aKitchenSendsAPhoto(section: Section, check: Check): Promise<void> {
  section('A kitchen photographs its own food');

  repo.upsertOutlet({
    code: 'ZZSHOT', name: 'Check Photo Kitchen', kind: 'restaurant',
    cuisine: 'Dishes', category: 'Guyanese home cooking', hours: '',
    pickupAddress: 'Georgetown', whatsapp: '5920000333', accepting: 1, active: 1,
  });
  const outlet = repo.getOutlet('ZZSHOT');
  if (!outlet) {
    check('the fixture kitchen exists, or this check proves nothing', false, 'no ZZSHOT');
    return;
  }
  const dishes: [string, string, number][] = [
    ['ZZS-001', 'Check Grilled Salmon', 4500],
    ['ZZS-002', 'Check Beef Burger', 1900],
    ['ZZS-003', 'Check Chicken Burger', 1900],
    ['ZZS-004', 'Check Potato Chips', 800],
  ];
  for (const [sku, name, price] of dishes) {
    repo.upsertProduct({
      sku, name, description: '', category: 'Main Dishes', unit: '',
      price, stock: 0, active: 1, keywords: '', outletId: outlet.id,
    });
  }
  const written: string[] = [];
  const said = async (words: string, photo?: typeof A_PHOTO): Promise<string> =>
    (await handleOutletMessage(outlet, words, photo)).map((m) => ('text' in m ? m.text : '')).join(' ');

  // THE WHOLE POINT: a picture with the dish's name written on it.
  const saved = await said('photo check grilled salmon', A_PHOTO);
  written.push('ZZS-001.jpg');
  check('a photo captioned with the dish is saved against it',
    saved.includes('Check Grilled Salmon') && /saved/i.test(saved), saved.slice(0, 80));
  check('and the file is on the shelf under the dish\'s code',
    fs.existsSync(path.join(imagesDirectory(), 'ZZS-001.jpg')), imagesDirectory());

  // A BETTER PHOTOGRAPH REPLACES THE FIRST. A cook who shoots the salmon
  // twice means the second one; anything else leaves them wondering which
  // the customer is looking at.
  const again = await said('photo check grilled salmon', A_PHOTO);
  check('sending a better one replaces it, and says so',
    /replaced/i.test(again), again.slice(0, 80));

  // NO CAPTION IS A QUESTION, NOT A GUESS.
  const bare = await said('', A_PHOTO);
  check('a photo with no caption asks which dish it is',
    /which dish/i.test(bare), bare.slice(0, 80));

  // AMBIGUOUS IS A QUESTION TOO - the wrong picture on the wrong dish is
  // found out by a customer, at the door, holding the wrong food.
  const two = await said('photo check burger', A_PHOTO);
  check('a name that fits two dishes asks which', /more than one/i.test(two), two.slice(0, 80));
  check('and saves nothing while it asks',
    !fs.existsSync(path.join(imagesDirectory(), 'ZZS-002.jpg')) &&
      !fs.existsSync(path.join(imagesDirectory(), 'ZZS-003.jpg')),
    'an ambiguous caption must write no file');

  // AND THE REPLY STAYS INSIDE A WHATSAPP MESSAGE.
  //
  // This listed the kitchen's WHOLE menu. On Back Yard's 57 dishes that was
  // 2,800 characters - a wall of text on a phone, and close enough to the
  // 4,096-character ceiling that a larger menu would be cut off or refused.
  // It read fine while the only kitchen on the base had five dishes, which
  // is exactly how a fault like this survives.
  for (let n = 5; n <= 60; n += 1) {
    repo.upsertProduct({
      sku: `ZZS-${String(n).padStart(3, '0')}`, name: `Check Filler Dish ${n}`,
      description: '', category: 'Main Dishes', unit: '', price: 1000,
      stock: 0, active: 1, keywords: '', outletId: outlet.id,
    });
  }
  const missing = await said('photo fried rice', A_PHOTO);
  check('a dish they do not have is answered in one short message',
    missing.length < 900, `${missing.length} characters for a ${repo.outletMenu(outlet.id).length}-dish menu`);
  check('and the answer offers the nearest few, not the lot',
    /did you mean|some of what/i.test(missing) && /and \d+ more/i.test(missing),
    missing.slice(0, 100));

  // THE PAGE: A PICTURE WHERE THERE IS ONE, A PLAIN ROW WHERE THERE IS NOT.
  const page = menuPageHtml(outlet, '5920000000', 'https://example.test', true);
  const shots = page.match(/<img class="shot"/gu) ?? [];
  check('the one dish with a photo shows it', shots.length === 1, `${shots.length} photos`);
  check('and every other dish stays a plain row',
    (page.match(/<li class="dish" /gu) ?? []).length === repo.outletMenu(outlet.id).length - 1,
    'a menu with one photo must not look like one missing sixty');
  check('the photo is held back until it is scrolled to',
    page.includes('loading="lazy"'), 'weight on a phone paying for its data');
  check('and is given its size, so the row does not jump',
    page.includes('width="72" height="72"'), 'a row that resizes under a thumb mis-taps');

  for (const file of written) {
    try {
      fs.rmSync(path.join(imagesDirectory(), file));
    } catch {
      // Already gone is the outcome this wanted.
    }
  }
  repo.deleteOutletByCode('ZZSHOT');
}
