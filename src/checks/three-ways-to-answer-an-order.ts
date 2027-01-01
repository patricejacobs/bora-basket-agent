import {
  ORDER_ADDRESS, ORDER_EDIT, ORDER_PLACE,
  isOrderChoiceId, orderChoiceButtons, withOrderChoices,
} from '../order-choices.ts';
import { endPicker } from '../place-picker.ts';
import { doorWithPlace, accessRouteSaid } from '../delivery-place.ts';
import { tidyPersonName } from '../person-name.ts';
import { askPlace, cancelCheckout, doorSaidWithThePlace, priceGate, rememberTheWayIn, saysCancel } from '../delivery-checkout.ts';
import { t, type Language } from '../language.ts';
import * as repo from '../db/repo.ts';
import type { OutboundMessage } from '../channels/types.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

const LANGS: Language[] = ['en', 'es', 'pt', 'zh'];
const words = (m: OutboundMessage): string =>
  'text' in m && typeof m.text === 'string' ? m.text : '';

/**
 * THREE WAYS TO ANSWER AN ORDER, AND NONE OF THEM TYPED.
 *
 * The reply used to end "reply *go* and we'll get it moving" - one word,
 * read by the model. Before that it ended with an either/or that could not
 * take a yes, and a customer who answered one got the same question back.
 * A tap cannot be misread: WhatsApp hands the id straight back and the base
 * compares it, so all three of these answer in no time at all and without
 * the model being asked anything.
 */
export function threeWaysToAnswerAnOrder(section: Section, check: Check): void {
  section('Three ways to answer an order');

  check('the three ids are recognised',
    isOrderChoiceId(ORDER_PLACE) && isOrderChoiceId(ORDER_EDIT) && isOrderChoiceId(ORDER_ADDRESS));
  check('and nothing else is - a street is not a button',
    !isOrderChoiceId('Diamond') && !isOrderChoiceId('order') && !isOrderChoiceId(''));

  // WHATSAPP ALLOWS TWENTY CHARACTERS AND REFUSES THE WHOLE MESSAGE OVER
  // TWENTY-ONE. Not the button: the message. A label that overran would
  // take the order reply down with it, in one language, for one customer.
  for (const lang of LANGS) {
    const rows = orderChoiceButtons(lang, true);
    check(`all three choices exist in ${lang}`,
      rows.length === 3 && rows.every((r) => r.title.trim() !== '' && !r.title.includes('{')),
      rows.map((r) => r.title).join(' | '));
    check(`and none of them overruns WhatsApp's twenty characters in ${lang}`,
      rows.every((r) => r.title.length <= 20),
      rows.map((r) => `${r.title}=${r.title.length}`).join(' | '));
  }

  // NO ADDRESS ON FILE, NO ADDRESS TO CHANGE.
  for (const lang of LANGS) {
    const rows = orderChoiceButtons(lang, false);
    check(`a customer with nothing on file is offered two, not three, in ${lang}`,
      rows.length === 2 && !rows.some((r) => r.id === ORDER_ADDRESS),
      rows.map((r) => r.title).join(' | '));
  }

  const said: OutboundMessage[] = [{ kind: 'text', text: 'Anything else?' }];
  const withThem = withOrderChoices(said, 'en', true);
  check('they go under what the model said',
    withThem.length === 1 && withThem[0]!.kind === 'buttons' && words(withThem[0]!) === 'Anything else?',
    withThem[0]!.kind);

  // A REPLY THAT BROUGHT ITS OWN IS LEFT ALONE. The spot question carries a
  // map request; two sets of buttons on one message is one too many, and
  // the one that matters is the one that was already there.
  const itsOwn: OutboundMessage[] = [
    { kind: 'buttons', text: 'Cancel?', buttons: [{ id: 'x', title: 'Yes' }] },
  ];
  check('a reply with its own buttons is untouched',
    withOrderChoices(itsOwn, 'en', true)[0] === itsOwn[0]);
  check('and a reply with nothing to hang them on is untouched',
    withOrderChoices([], 'en', true).length === 0);

  // AND THE PICKER STOPS OFFERING WHAT THEY JUST REFUSED.
  const who = '5920000555';
  repo.saveCustomer(who, { name: 'Check Customer', address: 'Lot 2 Check Street, Campbellville' });
  repo.setAddressZone(who, 'Campbellville');

  const usual = words(endPicker(who, 'drop', 'en'));
  const instead = words(endPicker(who, 'drop', 'en', t('order_address_where', 'en'), true));
  check('asked where to deliver, the shop offers the address it has',
    usual.includes('Check Street'), usual.slice(0, 90));
  check('asked to send it SOMEWHERE ELSE, it does not offer that address back',
    !instead.includes('Check Street'), instead.slice(0, 120));
  check('but it still asks the question', instead.trim() !== '', instead.slice(0, 60));

  // AND THROUGH `askPlace`, WHICH IS HOW EVERY BUTTON REACHES IT.
  //
  // The endPicker check above proves the row can be suppressed; this proves
  // the suppression survives the journey. It did not: the fault was fixed
  // for the order reply's button and left standing at the price card, whose
  // *Change destination* goes the other way round. Two doors, one of them
  // shut.
  const asked = words(askPlace(who, 'en'));
  const elsewhere = words(askPlace(who, 'en', '', false, true));
  check('asked where to deliver, askPlace offers the address on file',
    asked.includes('Check Street'), asked.slice(0, 90));
  check('asked for SOMEWHERE ELSE, it does not',
    !elsewhere.includes('Check Street'), elsewhere.slice(0, 120));

  // THE WORD THAT REPLACED A BUTTON.
  //
  // Cancel gave up its slot on the price card to *Edit the order*, and the
  // card now tells people to type it instead. Typing it used to work only
  // because `asTypedTap` matches what is typed against the buttons last
  // sent - so removing the button would have removed the word with it, and
  // a customer following the card's own instruction would have typed into
  // silence.
  for (const said of ['cancel', 'Cancel', 'cancel it', 'cancel the order',
    'cancelar', '\u53d6\u6d88', 'never mind', 'forget it']) {
    check(`"${said}" cancels`, saysCancel(said));
  }
  // AND IT IS ANCHORED, because a word inside a sentence is not an answer.
  for (const said of ['I do not want to cancel', 'cancel my soup order please',
    'do you ever cancel orders?', '']) {
    check(`"${said}" does not`, !saysCancel(said));
  }
  for (const lang of LANGS) {
    const line = t('gate_type_cancel', lang);
    check(`the card says how to cancel in ${lang}`,
      line.trim() !== '' && !line.includes('{') && line !== 'gate_type_cancel',
      line.slice(0, 70));
  }

  // THE CARD ITSELF: three buttons, and Edit is one of them.
  const cardPhone = '5920000666';
  repo.saveCustomer(cardPhone, { name: 'Check Customer', address: 'Lot 3 Check Street, Campbellville' });
  repo.setAddressZone(cardPhone, 'Campbellville');
  repo.setDeliveryZone(cardPhone, 'Campbellville');
  repo.setFeeAgreed(cardPhone, 500);
  const dish = repo.getProductBySku('ZZG-001');
  if (dish) repo.setCartQty(cardPhone, dish.id, 1);
  const card = priceGate(cardPhone, 'en');
  const onIt = card.kind === 'buttons' ? card.buttons.map((b) => b.id) : [];
  check('the price card offers a way back to the basket',
    onIt.includes(ORDER_EDIT), onIt.join(', '));
  check('and no longer spends a slot on Cancel',
    !onIt.some((id) => id.includes('cancel')), onIt.join(', '));
  check('it still places and still changes the destination',
    onIt.length === 3, onIt.join(', '));
  check('and it says in words how to stop',
    words(card).includes('cancel'), words(card).slice(-90));

  // A DESCRIPTION AND AN AREA ARE AN ADDRESS. Either half alone is not.
  //
  // Reported live: "opposite the big tree" written down at Bagotville, and
  // both the card and the associate's job read it without the village.
  // Opposite which big tree. Plenty of customers never give a street name,
  // and never will; the area is what makes a description findable.
  // AND THE VILLAGE LEADS, because that is the order somebody drives it in.
  check('a landmark is led by its village',
    doorWithPlace('opposite the big tree', 'Bagotville') === 'Bagotville opposite the big tree',
    doorWithPlace('opposite the big tree', 'Bagotville'));
  check('and so is a bare description',
    doorWithPlace('behind the school', 'Diamond') === 'Diamond behind the school',
    doorWithPlace('behind the school', 'Diamond'));
  // BUT A STREET ADDRESS USUALLY CARRIES ITS OWN, and saying it twice is
  // the fault this guard exists to avoid.
  // BUT AN ADDRESS IS WRITTEN THE WAY THIS COUNTRY WRITES ONE.
  check('a lot and a road takes its village after a comma',
    doorWithPlace('Lot 3 Mosque Road', 'Beterverwagting') === 'Lot 3 Mosque Road, Beterverwagting',
    doorWithPlace('Lot 3 Mosque Road', 'Beterverwagting'));
  check('and so does a street with no lot',
    doorWithPlace('45 Public Road', 'Diamond') === '45 Public Road, Diamond',
    doorWithPlace('45 Public Road', 'Diamond'));
  // A NUMBER IS NOT AN ADDRESS. "3rd gate after the church" is directions.
  check('a numbered description is still a description',
    doorWithPlace('3rd gate after the church', 'Bagotville')
      === 'Bagotville 3rd gate after the church',
    doorWithPlace('3rd gate after the church', 'Bagotville'));

  check('an address that already names the village is left alone',
    doorWithPlace('13 Prince William Street, Plaisance', 'Plaisance')
      === '13 Prince William Street, Plaisance',
    doorWithPlace('13 Prince William Street, Plaisance', 'Plaisance'));
  check('nothing is invented out of an empty door',
    doorWithPlace('', 'Bagotville') === '', doorWithPlace('', 'Bagotville'));
  check('nor out of an empty village',
    doorWithPlace('opposite the big tree', '') === 'opposite the big tree',
    doorWithPlace('opposite the big tree', ''));

  // THE WAY IN IS NOT THE ADDRESS.
  //
  // Reported live: "Victoria Through Belfield Road". The house is in
  // Victoria; the road that reaches it is in Belfield, across a canal.
  // Some villages here are only reachable from the adjoining one. Written
  // down as a street address it would tell the associate the house is on
  // Belfield Road, which is false, and would look like the door question
  // had been answered when nobody has said which house it is.
  check('the way in is read out of the sentence',
    accessRouteSaid('Victoria Through Belfield Road', 'Victoria') === 'Belfield Road',
    String(accessRouteSaid('Victoria Through Belfield Road', 'Victoria')));
  check('however it is worded',
    accessRouteSaid('Victoria, come through Belfield Road', 'Victoria') === 'Belfield Road' &&
    accessRouteSaid('Victoria entrance from Belfield Road', 'Victoria') === 'Belfield Road',
    String(accessRouteSaid('Victoria entrance from Belfield Road', 'Victoria')));
  // AND IT IS NOT A DOOR. The door reader must leave it alone, or the
  // address line claims the house is on a road in the next village.
  check('and the door reader does not take it for an address',
    doorSaidWithThePlace('Victoria Through Belfield Road', 'Victoria') === null,
    String(doorSaidWithThePlace('Victoria Through Belfield Road', 'Victoria')));
  // AND THE ONE THAT CARRIES A NUMBER, which is the case that got past the
  // first build: "Stanleytown Through Canal No. 2 Road" printed as the
  // street address because Canal No. 2 Road has a digit in it.
  check('a route with a number in it is still a route',
    accessRouteSaid('Stanleytown Through Canal No. 2 Road', 'Stanleytown') === 'Canal No. 2 Road',
    String(accessRouteSaid('Stanleytown Through Canal No. 2 Road', 'Stanleytown')));
  check('and the door reader refuses it, digit and all',
    doorSaidWithThePlace('Stanleytown Through Canal No. 2 Road', 'Stanleytown') === null,
    String(doorSaidWithThePlace('Stanleytown Through Canal No. 2 Road', 'Stanleytown')));
  // BUT THE SAME ROAD, SAID AS AN ADDRESS, IS ONE.
  check('the same road with a lot number on it is an address',
    doorSaidWithThePlace('45 Canal No. 2 Road, Stanleytown', 'Stanleytown') === '45 Canal No. 2 Road',
    String(doorSaidWithThePlace('45 Canal No. 2 Road, Stanleytown', 'Stanleytown')));
  check('and carries no routing',
    accessRouteSaid('45 Canal No. 2 Road, Stanleytown', 'Stanleytown') === null);

  check('nothing is read out of a plain village',
    accessRouteSaid('Victoria', 'Victoria') === null);
  check('nor out of a word that routes nobody',
    accessRouteSaid('Victoria through there', 'Victoria') === null,
    String(accessRouteSaid('Victoria through there', 'Victoria')));
  check('nor out of the village said twice',
    accessRouteSaid('Victoria through Victoria', 'Victoria') === null);
  // AN ORDINARY ADDRESS IS STILL AN ADDRESS and carries no routing.
  check('an address is not mistaken for a route',
    accessRouteSaid('Lot 12 Sheriff Street, Campbellville', 'Campbellville') === null);

  // WRITTEN WHERE THE ASSOCIATE READS IT, and merged so nothing is lost.
  const wayPhone = '5926150901';
  repo.saveCustomer(wayPhone, { name: 'Shawn Harry', address: '' });
  repo.setCheckoutNote(wayPhone, '');
  check('the way in is written down',
    rememberTheWayIn(wayPhone, 'Belfield Road') &&
      repo.checkoutNote(wayPhone) === 'Come through Belfield Road',
    repo.checkoutNote(wayPhone));
  check('and is not written twice',
    rememberTheWayIn(wayPhone, 'Belfield Road') === false &&
      repo.checkoutNote(wayPhone) === 'Come through Belfield Road',
    repo.checkoutNote(wayPhone));
  repo.setCheckoutNote(wayPhone, 'Ring twice');
  check('a note they already gave survives it',
    rememberTheWayIn(wayPhone, 'Belfield Road') &&
      repo.checkoutNote(wayPhone) === 'Ring twice. Come through Belfield Road',
    repo.checkoutNote(wayPhone));

  // A NAME IS NOT A SENTENCE.
  //
  // Reported live: a job card reading "For *Shawn. Harry*". Four places
  // write a name and none tidied it. An initial and a title keep their
  // stop, because that is how people write their own names.
  check('a stop after a whole word comes off',
    tidyPersonName('Shawn. Harry') === 'Shawn Harry', tidyPersonName('Shawn. Harry'));
  check('and one on the end',
    tidyPersonName('Shawn Harry.') === 'Shawn Harry', tidyPersonName('Shawn Harry.'));
  check('an initial keeps its stop',
    tidyPersonName('J. Persaud') === 'J. Persaud', tidyPersonName('J. Persaud'));
  check('and so does a title',
    tidyPersonName('Mrs. Anita Persaud') === 'Mrs. Anita Persaud' &&
      tidyPersonName('Dr. Singh') === 'Dr. Singh', tidyPersonName('Mrs. Anita Persaud'));
  check('a trailing comma comes off',
    tidyPersonName('Anita Persaud,') === 'Anita Persaud', tidyPersonName('Anita Persaud,'));
  check('an ordinary name is untouched',
    tidyPersonName('Jean-Paul Khan') === 'Jean-Paul Khan' &&
      tidyPersonName("O'Brien") === "O'Brien", tidyPersonName('Jean-Paul Khan'));

  // AND WHAT IS ALREADY STORED PRINTS CLEAN, without being rewritten.
  // The writers only tidy what arrives from today; a live record already
  // held "Shawn. Harry" and nothing rewrites a name once it is down.
  const namePhone = '5926150902';
  // Written raw on purpose: `saveCustomer` stores what it is handed, and
  // the tidying lives at the call sites - so this is exactly the row a
  // live base already holds.
  repo.saveCustomer(namePhone, { name: 'Shawn. Harry' });
  check('a name already in the database reads clean',
    repo.getCustomer(namePhone).name === 'Shawn Harry',
    String(repo.getCustomer(namePhone).name));
  repo.saveCustomer(namePhone, { name: 'J. Persaud' });
  check('and an initial still survives the read',
    repo.getCustomer(namePhone).name === 'J. Persaud',
    String(repo.getCustomer(namePhone).name));

  // AND CANCELLING LEAVES NO PRICE BEHIND IT.
  //
  // The cart prices delivery from the ZONE; cancelling cleared only the
  // agreed FEE. So a cancelled checkout still carried a delivery charge
  // while the checkout believed nothing was settled - the same two beliefs
  // the cleared fee exists to prevent, the other way round. Measured: a
  // customer cancelled, asked what was in their basket, and was told
  // "$5,600 for the food, and $2,100 delivery", then asked where they were
  // delivering. The basket itself is untouched, which is the promise.
  const before = repo.getCart(cardPhone);
  cancelCheckout(cardPhone);
  const after = repo.getCart(cardPhone);
  check('cancelling forgets the agreed fee', repo.feeAgreed(cardPhone) < 0,
    String(repo.feeAgreed(cardPhone)));
  check('and the destination it was agreed for',
    (repo.getCustomer(cardPhone).deliveryZone ?? '') === '',
    repo.getCustomer(cardPhone).deliveryZone ?? '');
  check('so no delivery is quoted for an order nobody is placing',
    after.deliveryFee === 0, String(after.deliveryFee));
  check('but the food is exactly where they left it',
    after.itemCount === before.itemCount && after.subtotal === before.subtotal,
    `${before.itemCount}/${before.subtotal} -> ${after.itemCount}/${after.subtotal}`);
  // THE ADDRESS ON FILE IS NOT THE DESTINATION OF ONE ORDER. Forgetting
  // where this order was going must not forget where they live.
  check('and the address on file survives it',
    repo.addressZone(cardPhone) === 'Campbellville', repo.addressZone(cardPhone));

  // THE RUNNING FIGURE, in every language and with nothing left unfilled.
  for (const lang of LANGS) {
    const line = t('running_total', lang, { place: 'Diamond', fee: '$1,700', total: '$7,300' });
    check(`the running total reads in ${lang}`,
      line.includes('Diamond') && line.includes('$1,700') && line.includes('$7,300')
        && !line.includes('{'),
      line.slice(0, 80));
  }
}
