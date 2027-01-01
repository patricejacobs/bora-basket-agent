import type { OutboundMessage } from './channels/types.ts';
import { t, type Language } from './language.ts';

/**
 * THE THREE THINGS SOMEBODY CAN WANT WHEN THEY SEE THEIR ORDER.
 *
 * The reply used to end "reply *go* and we'll get it moving", which works
 * and depends on the model reading one word correctly. A tap cannot be
 * misread: WhatsApp sends the button's id back, the base compares it, and
 * nothing is interpreted. The question stays in words above the buttons -
 * the house pattern, and the only one that works for somebody who types
 * their answer anyway.
 *
 * Three is also WhatsApp's ceiling, which is exactly how many there are.
 */
export const ORDER_PLACE = 'order:place';
export const ORDER_EDIT = 'order:edit';
export const ORDER_ADDRESS = 'order:address';

export function isOrderChoiceId(id: string): boolean {
  return id === ORDER_PLACE || id === ORDER_EDIT || id === ORDER_ADDRESS;
}

/**
 * The buttons, in their language.
 *
 * `withAddress` is false when the shop has no address on file: a button
 * offering to change an address that was never known offers nothing, and
 * the customer is about to be asked for one anyway.
 */
export function orderChoiceButtons(
  lang: Language,
  withAddress: boolean,
): { id: string; title: string }[] {
  const rows = [
    { id: ORDER_PLACE, title: t('order_btn_place', lang) },
    { id: ORDER_EDIT, title: t('order_btn_edit', lang) },
  ];
  if (withAddress) rows.push({ id: ORDER_ADDRESS, title: t('order_btn_address', lang) });
  return rows;
}

/**
 * Puts them under the last thing the model said.
 *
 * The same shape as `withWayOut`: the model writes the words, the base
 * attaches what can be tapped, and a reply that already carries buttons or
 * a list is left exactly as it is.
 */
export function withOrderChoices(
  outbound: OutboundMessage[],
  lang: Language,
  withAddress: boolean,
): OutboundMessage[] {
  if (outbound.some((m) => m.kind === 'buttons' || m.kind === 'list' || m.kind === 'location_request')) {
    return outbound;
  }
  const last = outbound.map((m) => m.kind).lastIndexOf('text');
  if (last === -1) return outbound;
  const said = outbound[last] as { kind: 'text'; text: string };
  return outbound.map((m, i) =>
    i === last
      ? { kind: 'buttons', text: said.text, buttons: orderChoiceButtons(lang, withAddress) }
      : m,
  );
}
