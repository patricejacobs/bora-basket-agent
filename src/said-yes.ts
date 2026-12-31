import { bare } from './typed-button.ts';

/**
 * PLAIN YES, SAID TO A QUESTION THE BASE ITSELF ASKED.
 *
 * FOUND BY RUNNING A REAL CONVERSATION THROUGH THE BASE. The order was
 * built, priced and read back, the gate went up asking *"Shall I place
 * it?"* - and the customer typed "yes". The card went up again. "ok" - the
 * same card. "sure, go ahead" - the same card. Only the literal words on
 * the button got through, because `typedTheButton` compares titles and
 * nothing else.
 *
 * A base that asks a yes-or-no question and then ignores yes is worse than
 * one that never asked. The customer has done everything right, in the
 * plainest words there are, and is watching the same screen come back at
 * them with no explanation of what is wanted.
 *
 * EXACT WORDS ONLY, folded the same way a typed button title is. "yes" is a
 * tap; "yes but make it six o'clock" is a sentence with a time in it, and
 * the gate already knows how to file that against the order. Reading a tap
 * out of the middle of a sentence would place an order the customer was
 * still adding to - which is the one mistake worse than ignoring them.
 *
 * All four languages, because an order that can only be confirmed in
 * English is not finished.
 */
const YES = [
  // English
  'yes', 'yeah', 'yeh', 'yep', 'yup', 'ya', 'yes please', 'yes do it',
  'ok', 'okay', 'okey', 'k', 'sure', 'sure thing', 'alright', 'all right',
  'go ahead', 'do it', 'send it', 'place it', 'send the order',
  'place the order', 'confirm', 'confirmed', 'correct', 'agreed', 'deal',
  'perfect', 'please do', 'thats right', 'that is right', 'thats correct',
  'that is correct',
  // Spanish
  'si', 'si por favor', 'claro', 'claro que si', 'vale', 'de acuerdo',
  'confirmar', 'confirmo', 'adelante', 'hazlo', 'envialo', 'correcto',
  'perfecto', 'esta bien', 'si claro',
  // Portuguese
  'sim', 'sim por favor', 'pode', 'pode ser', 'pode mandar', 'pode enviar',
  'confirmo', 'faca', 'manda', 'mande', 'correto', 'perfeito', 'esta bem',
  'isso mesmo', 'claro que sim',
  // Chinese
  '\u662f', '\u662f\u7684', '\u597d', '\u597d\u7684', '\u597d\u5427', '\u5bf9', '\u5bf9\u7684',
  '\u786e\u8ba4', '\u786e\u5b9a', '\u53ef\u4ee5', '\u4e0b\u5355', '\u6ca1\u9519',
].map(bare);

const YES_SET = new Set(YES);

/** Whether these words, and only these words, mean yes. */
export function saidYes(text: string): boolean {
  const said = bare(text);
  return said !== '' && YES_SET.has(said);
}
