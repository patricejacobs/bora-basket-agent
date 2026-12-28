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

    /* --- SOMEBODY TALKING IS NOT SOMEBODY CHOOSING ------------------- */

    // "Whats up" was answered with "I did not catch which of these that is
    // for" and the same five numbered lines as everybody else, in a tenth of
    // a second: the base answers a message naming no service by itself, and
    // until now a message naming no service was every message that was not a
    // number. That made a shop that cannot be spoken to.
    //
    // The menu is the right answer to a number, a tap, a photo or a pin. A
    // sentence goes to the agent, so the shop can say good evening back.
    const { isASentence } = await import('../conversation.ts');
    const talking = [
      'whats up', 'you there?', 'how are you doing today?', 'do you all deliver to Linden?',
      'hola, buenas noches', 'is anybody there', 'wah gwan', '\u4f60\u597d\uff0c\u8fd8\u5728\u5417',
    ];
    const unheard = talking.filter((w) => !isASentence(w));
    check(`all ${talking.length} ways of talking to the shop reach the agent`,
      unheard.length === 0, unheard.join(' | '));

    // AND A NUMBER OR A TAP STILL DOES NOT. Those ARE answers to the menu, and
    // handing "2" to the model would spend a call on something the base reads
    // perfectly and would risk the model renumbering the list in the retelling.
    const answers = ['2', '1', '5', 'ok', 'yes', '\ud83d\udc4d'];
    const sentToTheModel = answers.filter((a) => isASentence(a));
    check(`and none of ${answers.length} taps or numbers does`,
      sentToTheModel.length === 0, sentToTheModel.join(' | '));

    // AND THE MODEL BEING UNREACHABLE MUST NOT COST THEM THE MENU. Three
    // checks in this suite caught it: with no key, "whats up" came back as
    // "something went wrong on our side", where the day before it came back
    // as the five services. A shop that cannot reach its agent can still show
    // somebody what it sells.
    const { handleIncoming } = await import('../conversation.ts');
    const theBooks = await import('../db/repo.ts');
    const broke = '5920009470';
    theBooks.chooseLanguage(broke, 'en');
    const fell = (await handleIncoming({
      phone: broke, text: 'whats up', channel: 'smoke',
    } as never)) as { text?: string }[];
    const fellBack = fell.map((m) => m.text ?? '').join(' ');
    check('and an unreachable model falls back to the menu, not an apology',
      /Grocery shopping/iu.test(fellBack) && !/went wrong/iu.test(fellBack),
      fellBack.slice(0, 80));

    /* --- AND THE BASE HANDS OVER WHAT IT KNOWS ABOUT THE PLACE -------- */

    // "Do you all deliver to Linden?" got the list of services and nothing
    // about Linden - while the base held the answer: $15,500 for a car, and
    // taxi only, so no shopping, no restaurant run and no parcel. A brochure
    // where an answer was owed.
    const { placesTheyAskedAbout } = await import('../coverage-note.ts');

    const linden = placesTheyAskedAbout('do you all deliver to Linden?') ?? '';
    check('Linden comes back as a car only, with its figure',
      /Linden/u.test(linden) && /15,500/u.test(linden) && /car only/iu.test(linden),
      linden.slice(0, 90));

    const diamond = placesTheyAskedAbout('do you deliver in Diamond') ?? '';
    check('and a covered village comes back as covered, with its figure',
      /Diamond/u.test(diamond) && /1,700/u.test(diamond) && /all four/u.test(diamond),
      diamond.slice(0, 90));

    // AND SILENCE WHERE THE BASE CANNOT TELL. A span that resolves to nothing
    // is not reported as "we do not go there": the base cannot tell a place it
    // has never heard of from a spelling it did not catch, and telling
    // somebody in Mabaruma that we do not serve them would be a guess with a
    // fare in it. That case is the agent's own rule - ask which area.
    const quiet = ['do you deliver to Mabaruma?', 'whats up', 'how are you', 'you there?'];
    const invented = quiet.filter((q) => placesTheyAskedAbout(q) !== null);
    check(`and nothing is invented for ${quiet.length} messages naming no priced place`,
      invented.length === 0, invented.join(' | '));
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
