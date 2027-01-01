import {
  ORDER_ADDRESS, ORDER_EDIT, ORDER_PLACE,
  isOrderChoiceId, orderChoiceButtons, withOrderChoices,
} from '../order-choices.ts';
import { endPicker } from '../place-picker.ts';
import { askPlace } from '../delivery-checkout.ts';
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

  // THE RUNNING FIGURE, in every language and with nothing left unfilled.
  for (const lang of LANGS) {
    const line = t('running_total', lang, { place: 'Diamond', fee: '$1,700', total: '$7,300' });
    check(`the running total reads in ${lang}`,
      line.includes('Diamond') && line.includes('$1,700') && line.includes('$7,300')
        && !line.includes('{'),
      line.slice(0, 80));
  }
}
