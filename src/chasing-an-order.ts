/**
 * Somebody asking after an order they have already placed.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. "Where the hell is
 * my order you useless idiots" got the five-service menu. So did the next
 * message, and the one after that - byte-identical, three times, with nothing
 * said about what had arrived. The last two never reached the agent at all.
 *
 * A complaint names no service, so the base could not tell which of the five
 * it belonged to, and the honest answer to a message naming no service is the
 * menu. It is not the honest answer to a customer chasing a delivery: they
 * have an order on this base, the base knows which, and the one thing they
 * asked - where is it - is a question it can answer.
 *
 * READ ONLY ALONGSIDE AN ORDER THAT EXISTS. "Where is my order" from somebody
 * who has never ordered is a different conversation, and guessing an order
 * for them would be worse than the menu.
 */

import { edged } from './word-edge.ts';

/**
 * Words that chase something already sent, in all four languages.
 *
 * Deliberately narrow. A word like "order" on its own is how somebody starts
 * one as often as how they chase one - "i want to order food" is not a
 * complaint - so it is the asking that is read here: where, how long, still
 * waiting, nobody came.
 */
const CHASING = edged(
  [
    'where\\s*(?:is|are|s)?\\s*(?:my|the|our)\\s*(?:order|delivery|parcel|package|food|taxi|car|driver|associate)',
    'wh?ere\\s*(?:is|s)?\\s*it',
    'how\\s*(?:much\\s*)?long',
    'still\\s*(?:waiting|not|no)',
    'not\\s*(?:here|arrived|come|came|delivered)',
    'nobody\\s*(?:called|came|answered|turned\\s*up)',
    'no\\s*(?:one|body)\\s*(?:has\\s*)?(?:called|came|come)',
    'my\\s*order',
    'the\\s*order\\s*i',
    'd[óo]nde\\s*est[áa]',
    'cu[áa]nto\\s*(?:falta|tarda)',
    'no\\s*(?:ha\\s*)?lleg(?:[óo]|ado)',
    'mi\\s*pedido',
    'onde\\s*est[áa]',
    'quanto\\s*(?:falta|tempo)',
    'n[ãa]o\\s*cheg(?:ou|ado)',
    'o\\s*meu\\s*pedido',
  ].join('|'),
);

const CHASING_CJK = /我的(?:订单|訂單|外卖|外賣|包裹)|订单在哪|訂單在哪|还没到|還沒到|多久|没人来|沒人來/u;

/** Whether these words chase something, rather than start it. */
export function chasesAnOrder(text: string): boolean {
  const said = String(text ?? '');
  if (said.trim() === '') return false;
  return CHASING.test(said) || CHASING_CJK.test(said);
}
