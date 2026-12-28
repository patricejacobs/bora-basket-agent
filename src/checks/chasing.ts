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

export async function chasingChecks(section: Section, check: Check): Promise<void> {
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

    // AND NOT OVER A GREETING. "Hola, buenas noches" was answered with "I did
    // not catch which of these that is for", which is a cold thing to say to
    // somebody who has only said good evening: the menu under it IS the
    // welcome. Both are sentences, so the two are told apart by the greeting
    // reader the agent already uses.
    const { greetedFirst } = await import('../agent/run.ts');
    const hellos = ['hola, buenas noches', 'good morning', 'boa noite', '\u4f60\u597d', 'hi'];
    const cold = hellos.filter((h) => !greetedFirst(h));
    check(`all ${hellos.length} greetings are spared the apology`,
      cold.length === 0, cold.join(', '));

    const notHellos = ['where is my order', 'i want food please', 'how much to Diamond'];
    const spared = notHellos.filter((h) => greetedFirst(h));
    check('and a message that is not a greeting still gets the line',
      spared.length === 0, spared.join(', '));
  }

  section('A customer writing in Chinese can get in');
  {
    // WhatsApp allows three buttons and the shop answers in four languages, so
    // the language screen carries English, Spanish and Portuguese. A customer
    // writing in Chinese was shown a screen with no answer on it - and, their
    // message parked, the same screen again for every message after. Four
    // messages into a real conversation the base had said nothing but "please
    // select your language", in three languages they had not written in,
    // while holding a full set of Chinese words for every reply it makes.
    const { detectLanguage } = await import('../language.ts');
    const { readTypedLanguage } = await import('../language-choice.ts');

    const chinese = [
      '\u4f60\u597d\uff0c\u6211\u8981\u53eb\u51fa\u79df\u8f66', '\u6211\u8981\u5bc4\u4e00\u4e2a\u5305\u88f9', '\u591a\u5c11\u94b1\uff1f', '\u6211\u7684\u8ba2\u5355\u5728\u54ea',
    ];
    const unread = chinese.filter((w) => detectLanguage(w) !== 'zh');
    check(`all ${chinese.length} Chinese messages are read as Chinese`,
      unread.length === 0, unread.join(' | '));

    // And the way back out, which is the other half: a language the base
    // ASSUMED must be undoable in words, since there is no button for it.
    const named = ['chinese', '\u4e2d\u6587', 'english', 'espa\u00f1ol', 'portugu\u00eas'];
    const deaf = named.filter((w) => readTypedLanguage(w) === null);
    check(`and all ${named.length} language names are accepted in words`,
      deaf.length === 0, deaf.join(', '));
  }

  section('The way out offers the languages they are not in');
  {
    // One fixed line used to offer Spanish and Portuguese, which was right
    // while English was the only language the base ever assumed. With Chinese
    // assumed from the words, a Chinese customer was offered Spanish and
    // Portuguese and NO WAY BACK TO ENGLISH - the one language nobody was
    // offered was the one the shop opens in.
    const repo = await import('../db/repo.ts');
    const { languageWayOut } = await import('../outlet-qr.ts');

    for (const lang of ['en', 'es', 'pt', 'zh'] as const) {
      const phone = `592wayout${lang}`;
      repo.chooseLanguage(phone, lang);
      repo.markLanguageAssumed(phone);
      const line = languageWayOut(phone) ?? '';
      const others = (['en', 'es', 'pt', 'zh'] as const).filter((l) => l !== lang);
      const words: Record<string, string> = {
        en: 'english', es: 'espa\u00f1ol', pt: 'portugu\u00eas', zh: '\u4e2d\u6587',
      };
      check(`${lang}: the other three are offered and not their own`,
        others.every((l) => line.includes(words[l]!)) && !line.includes(`*${words[lang]}*`),
        line.slice(0, 110));
    }

    // And nothing at all for somebody who CHOSE their language: they tapped
    // it, so a line telling them how to change it every time is noise.
    const chose = '592wayoutchose';
    repo.chooseLanguage(chose, 'en');
    check('and a language they chose themselves gets no footnote',
      languageWayOut(chose) === null, String(languageWayOut(chose)));
  }
}
