/**
 * The checks for a parcel being priced from both of its ends.
 *
 * In its own file for the reason `src/checks/patron-taxi.ts` gives at length:
 * `src/smoke.ts` is at the type checker's control-flow limit, and `section`
 * and `check` are passed in so there is one tally and not two.
 *
 * WHAT WAS MEASURED. `fareBetween` asks the tariff directly, and the tariff
 * holds 440 villages - not the named buildings people send parcels from. Of
 * the 1,229 names in this shop's landmark book, the tariff reads a village out
 * of 412; the other 817 arrived as words it could not place, and for 782 of
 * them the book knew exactly where to look. Every one of those parcels was
 * priced from the recipient's end alone, as though it had started at this
 * shop's own door:
 *
 *     Agape Ministries (Scottsburg) -> Kitty         charged $500, both ends $17,100
 *     Al Falah Hifz Madrasa (No. 78) -> Kitty        charged $500, both ends $17,200
 *     All Saints Anglican (Vryman's Erven) -> Kitty  charged $500, both ends $11,100
 *
 * Against four ordinary destinations: 1,324 undercharged, 209 overcharged,
 * 1,595 identical because both ends sat in the same band.
 */

import * as repo from '../db/repo.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export async function parcelBothEndsChecks(section: Section, check: Check): Promise<void> {
  section('A parcel priced from both of its ends');
  {
    const { quoteDeliveryPlace } = await import('../delivery-place.ts');
    const { fareBetween, findZone } = await import('../zones.ts');
    const { priceableEnd } = await import('../taxi.ts');
    const book = await import('../landmark-memory.ts');

    const phone = '5926120077';
    repo.setService(phone, 'parcel');
    const senderIs = (address: string): void => {
      repo.saveParcelParty(phone, 'sender', { name: 'Sender', address, phone: '5926001234' });
    };

    // A NAMED BUILDING THE TARIFF HAS NEVER HEARD OF.
    const landmark = 'Brickdam Police Station';
    check('the tariff cannot place the building itself',
      findZone(landmark).kind !== 'found', findZone(landmark).kind);
    check('but this shop\'s book can', Boolean(book.placeOfLandmark(landmark)),
      JSON.stringify(book.placeOfLandmark(landmark)));

    senderIs(landmark);
    const quoted = quoteDeliveryPlace(phone, 'Kitty');
    const village = priceableEnd(landmark, null).place;
    const two = fareBetween(village, 'Kitty');
    check('a parcel from it is priced from both ends',
      Boolean(quoted) && Boolean(two) && quoted?.fee === two?.fee,
      `${JSON.stringify(quoted?.fee)} vs both-ends ${JSON.stringify(two?.fee)}`);
    check('and the quote says which two places it was priced between',
      (quoted?.pricedBy ?? '').includes(village) && (quoted?.pricedBy ?? '').includes('Kitty'),
      JSON.stringify(quoted?.pricedBy ?? ''));

    // AND A FAR ONE, where the undercharge was thousands rather than nothing.
    senderIs('Agape Ministries');
    const far = quoteDeliveryPlace(phone, 'Kitty');
    const farVillage = priceableEnd('Agape Ministries', null).place;
    const farTwo = fareBetween(farVillage, 'Kitty');
    check('a parcel from the Corentyne is no longer priced as a city hop',
      Boolean(far) && far!.fee === farTwo?.fee && far!.fee > 10000,
      `${farVillage} -> Kitty is ${JSON.stringify(far?.fee)}`);

    // AN ORDINARY ADDRESS, which must keep working exactly as it did.
    senderIs('26 Brickdam');
    const plain = quoteDeliveryPlace(phone, 'Kitty');
    check('an ordinary address still prices from both ends',
      Boolean(plain?.pricedBy), JSON.stringify(plain?.pricedBy ?? ''));

    // NOTHING SAID YET: the destination alone, as before.
    //
    // A FRESH CUSTOMER, because writing an empty address to a draft KEEPS the
    // one already there - a parcel being built does not forget its sender.
    // The first write of this check cleared the address and was answered
    // "Werk-en-Rust to Kitty", which is the draft behaving correctly.
    const nobody = '5926120078';
    repo.setService(nobody, 'parcel');
    const bare = quoteDeliveryPlace(nobody, 'Kitty');
    check('with no sender yet, the destination alone is quoted',
      Boolean(bare) && (bare?.pricedBy ?? '') === '', JSON.stringify(bare?.pricedBy ?? ''));

    // A PIN RESCUES WORDS THE TARIFF READS AS AMBIGUOUS.
    senderIs('12 Lamaha Street, Queenstown');
    const unpinned = quoteDeliveryPlace(phone, 'Diamond');
    check('ambiguous words alone leave the sender end unpriced, which is still open',
      (unpinned?.pricedBy ?? '') === '', JSON.stringify(unpinned?.pricedBy ?? ''));
    repo.addParcelPin(phone, { latitude: 6.8094, longitude: -58.1561, label: 'the blue gate' }, 'pickup');
    const pinned = quoteDeliveryPlace(phone, 'Diamond');
    check('but the pickup pin resolves them and both ends are priced',
      Boolean(pinned?.pricedBy), JSON.stringify(pinned?.pricedBy ?? ''));

    // AND A SERVICE THAT IS NOT A PARCEL IS UNTOUCHED.
    repo.setService(phone, 'grocery');
    const shopping = quoteDeliveryPlace(phone, 'Kitty');
    check('a basket is still priced by where it is going, and nothing else',
      Boolean(shopping) && (shopping?.pricedBy ?? '') === '',
      JSON.stringify(shopping?.pricedBy ?? ''));
  }
}
