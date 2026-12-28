/**
 * A customer chasing a delivery is not choosing a service.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. "Where the hell is
 * my order you useless idiots" got the five-service menu. So did the next
 * message and the one after - byte-identical, three times, nothing said about
 * what had arrived, and the last two never reached the agent at all.
 */

import { chasesAnOrder } from '../chasing-an-order.ts';
import { t } from '../language.ts';

type Section = (title: string) => void;
type Check = (label: string, condition: boolean, detail?: string) => void;

export function chasingChecks(section: Section, check: Check): void {
  section('Chasing an order is not choosing a service');
  {
    // The message that found it, and the ways people write it.
    const chasing = [
      'where the hell is my order you useless idiots',
      'where is my order',
      'wheres my food',
      'where is it',
      'how long more',
      'nobody called me',
      'still waiting for the driver',
      'my order has not arrived',
      'the order i placed an hour ago is not here',
      '\u00bfd\u00f3nde est\u00e1 mi pedido?',
      'no ha llegado',
      'onde est\u00e1 o meu pedido',
      'n\u00e3o chegou',
      '\u6211\u7684\u8ba2\u5355\u5728\u54ea',
      '\u8fd8\u6ca1\u5230',
    ];
    const missed = chasing.filter((w) => !chasesAnOrder(w));
    check(`all ${chasing.length} ways of chasing an order are read as a chase`,
      missed.length === 0, missed.join(' | '));

    /* --- AND STARTING ONE IS NOT CHASING ONE ------------------------- */

    // The half that costs more. Reading "i want to order food" as a chase
    // would send somebody to an order they have not placed.
    const starting = [
      'i want to order food', 'order me a taxi', 'i want to place an order',
      'taxi', 'groceries please', 'hello', 'good morning', 'Bourda Market',
      '2', 'i need a car', 'quiero pedir comida', 'quero fazer um pedido',
      'how much is a taxi to Diamond', 'what food you have today',
    ];
    const wrong = starting.filter((w) => chasesAnOrder(w));
    check(`and none of ${starting.length} ways of starting one reads as a chase`,
      wrong.length === 0, wrong.join(' | '));

    /* --- WHAT THE MENU SAYS WHEN IT CANNOT TELL ---------------------- */

    // The menu is the honest answer when the base cannot tell which service a
    // message is for. Sending it back byte-identical, with nothing said about
    // what arrived, is not.
    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const line = t('menu_did_not_catch', lang);
      check(`${lang}: the menu says what it did not catch`,
        line !== '' && !line.includes('{') && !line.includes('menu_did_not_catch'),
        line.slice(0, 70));
    }
  }
}
