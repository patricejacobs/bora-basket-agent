import type { LocationPin } from '../location.ts';

/**
 * Channel-neutral outbound message. The agent produces these; each channel
 * (WhatsApp, the browser simulator) decides how to render them.
 */
export type OutboundMessage =
  | { kind: 'text'; text: string }
  | {
      kind: 'buttons';
      text: string;
      /**
       * `title` is what the person reads; `command` is what the tap means.
       *
       * They were the same thing until the titles had to carry an order number
       * to stay unambiguous, which spent most of WhatsApp's 20 characters on
       * bookkeeping. The order now rides in the button's id, which the person
       * never sees, so the title can be a plain word.
       */
      buttons: { id: string; title: string; command?: string }[];
    }
  /** A product photo. `text` is the caption shown beneath it. */
  | { kind: 'image'; text: string; imageUrl: string }
  /**
   * A tappable list, for the one question that needs more than three answers.
   *
   * WhatsApp caps reply buttons at three, which is enough for yes/no/maybe and
   * not enough for a five-point scale. A list opens a sheet of up to ten rows
   * from a single button, so five stars are one tap rather than a typed digit.
   *
   * `button` is the word on the thing they tap to open it, and WhatsApp allows
   * it twenty characters.
   */
  | {
      kind: 'list';
      text: string;
      button: string;
      rows: { id: string; title: string; description?: string }[];
      /**
       * Which end of a job this list is asking about, where it asks
       * about one. Only `drop` is read, by `withTheMapBeside`: the
       * village question for a delivery is a LIST, and the map has to
       * go beside that one as well as beside the spot request, or a
       * customer can never answer with a pin alone.
       */
      side?: 'drop' | 'from' | 'to';
    }
  /**
   * A prompt with WhatsApp's own "Send location" button. The customer taps it
   * and their phone shares a pin — far more reliable than asking in words and
   * hoping they find the paperclip menu.
   */
  /**
   * A line of words with ONE tappable bar under it that opens a link.
   *
   * Meta calls it a call-to-action URL button. Unlike a reply button, a tap
   * sends the shop nothing at all - it just opens the page - so there is no
   * answer to read and nothing to remember about it.
   *
   * The label is capped at 20 characters by Meta, which rejects the message
   * rather than shortening it. `url` is sent as written.
   */
  | { kind: 'link_button'; text: string; label: string; url: string }
  | {
      kind: 'location_request';
      text: string;
      /**
       * Which end this asks about, where the asker knows.
       *
       * Only so the map can be offered beside the right ask. The channel
       * ignores it: WhatsApp's location request carries one button and no
       * room for anything else, which is the whole reason the map has to
       * travel as a second message.
       */
      side?: 'drop' | 'from';
    }
  /**
   * A pin we send out, for the delivery associate. Arrives in WhatsApp as a map card that
   * opens straight in their maps app. `text` is what a channel without map
   * support falls back to showing.
   */
  /**
   * A map card. WhatsApp allows it a name and an address and nothing else -
   * no body, no buttons - so anything that must be read or tapped travels in
   * its own message. `name` and `address` are what the card itself shows.
   */
  | { kind: 'location'; text: string; pin: LocationPin; name?: string; address?: string };

/** A photo the customer sent, already fetched and base64-encoded. */
export type IncomingImage = { base64: string; mediaType: string };

export type IncomingMessage = {
  /** E.164 digits without '+', e.g. "5926001234". The stable customer key. */
  phone: string;
  text: string;
  channel: 'whatsapp' | 'simulator';
  /** Display name from the channel, if it offers one. */
  profileName?: string;
  /** A photographed shopping list, if one came with the message. */
  image?: IncomingImage;
  /** A shared location pin, if the customer sent one instead of text. */
  location?: LocationPin;
};
