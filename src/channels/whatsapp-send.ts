/**
 * Outbound WhatsApp Graph API calls.
 *
 * Deliberately separate from the webhook router: notifications need to send
 * messages without importing the conversation layer, and the router imports the
 * conversation layer. Keeping sending here breaks what would otherwise be a cycle.
 */
import { config } from '../config.ts';
import { typingDelayMs, wait } from '../agent/pacing.ts';
import type { OutboundMessage } from './types.ts';

/** WhatsApp hard-limits a text body to 4096 characters. */
const MAX_TEXT_LENGTH = 4096;

const graphUrl = (): string =>
  `https://graph.facebook.com/${config.whatsapp.graphVersion}/${config.whatsapp.phoneNumberId}/messages`;

/**
 * Outbound tally, surfaced on /health. An inbound webhook can succeed while every
 * reply silently fails on a token or permission problem, which looks identical
 * from outside to a bot that is simply not answering.
 */
export const sendStats = {
  attempted: 0,
  sent: 0,
  failed: 0,
  lastError: null as string | null,
  lastErrorAt: null as string | null,
};

/**
 * What became of those messages, as Meta reports it afterwards.
 *
 * `sendStats.sent` only ever meant "the Graph API accepted it". A number that
 * is not on WhatsApp is accepted with a message id and then silently never
 * delivered, so a shop could read `sent: 11, failed: 0` while an associate sat
 * waiting for a job card that was never going to arrive. These counters are
 * the other half of that sentence, and they only move when Meta says so.
 */
export const deliveryStats = {
  delivered: 0,
  read: 0,
  failed: 0,
  /** The number and reason of the most recent undelivered message. */
  lastFailure: null as string | null,
  lastFailureAt: null as string | null,
};

/** Meta's own error code, which is what distinguishes the failure modes. */
function summariseGraphError(status: number, body: string): string {
  const match = body.match(/"code"\s*:\s*(\d+)/);
  const code = match?.[1];
  if (code === '190') return `${status} (code 190) access token invalid or expired`;
  if (code === '10') return `${status} (code 10) app lacks permission for this action`;
  if (code === '131005') return `${status} (code 131005) token has no access to this phone number`;
  if (code === '131047') return `${status} (code 131047) outside the 24h window — needs a template`;
  return code ? `${status} (code ${code})` : String(status);
}

/** Returns true when the send succeeded, so callers can fall back. */
export async function callGraph(payload: Record<string, unknown>): Promise<boolean> {
  if (!config.whatsapp.accessToken || !config.whatsapp.phoneNumberId) {
    console.warn('[whatsapp] not configured — dropping outbound message:', JSON.stringify(payload));
    sendStats.failed++;
    sendStats.lastError = 'WhatsApp credentials not configured';
    sendStats.lastErrorAt = new Date().toISOString();
    return false;
  }

  sendStats.attempted++;

  const res = await fetch(graphUrl(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.whatsapp.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // Logged rather than thrown: one failed send should not abort the rest of the reply.
    console.error(`[whatsapp] send failed ${res.status}: ${detail}`);
    sendStats.failed++;
    sendStats.lastError = summariseGraphError(res.status, detail);
    sendStats.lastErrorAt = new Date().toISOString();
    return false;
  }

  sendStats.sent++;
  return true;
}

/** Splits on paragraph boundaries where possible so a long reply reads naturally. */
export function chunkText(text: string, limit = MAX_TEXT_LENGTH): string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const cut = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf(' '));
    const at = cut > limit * 0.5 ? cut : limit;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export async function sendText(to: string, text: string): Promise<boolean> {
  let ok = true;
  for (const chunk of chunkText(text)) {
    const sent = await callGraph({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { preview_url: false, body: chunk },
    });
    ok = ok && sent;
  }
  return ok;
}

export async function sendButtons(
  to: string,
  body: string,
  buttons: { id: string; title: string }[],
): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: body.slice(0, 1024) },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: 'reply',
          reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) },
        })),
      },
    },
  });
}

/**
 * Sends a line of words with one tappable bar under it that opens a link.
 *
 * Meta's interactive `cta_url`. A tap opens the page and sends the shop
 * NOTHING - unlike a reply button, there is no inbound to handle, which is
 * why nothing downstream of this knows the button exists.
 *
 * Twenty characters on the label, enforced by Meta rejecting the whole
 * message rather than shortening it, so it is cut here instead.
 */
export async function sendLinkButton(
  to: string,
  body: string,
  label: string,
  url: string,
): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      body: { text: body.slice(0, 1024) },
      action: {
        name: 'cta_url',
        parameters: { display_text: label.slice(0, 20), url },
      },
    },
  });
}

/**
 * Sends a tappable list: one button that opens a sheet of rows.
 *
 * The only way to put more than three answers in front of somebody on
 * WhatsApp. Meta's limits, which it enforces by rejecting the message rather
 * than truncating: ten rows, 24 characters of title, 72 of description, 20 on
 * the button, and every row id unique within the message.
 */
export async function sendList(
  to: string,
  body: string,
  button: string,
  rows: { id: string; title: string; description?: string }[],
): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: body.slice(0, 1024) },
      action: {
        button: button.slice(0, 20),
        sections: [
          {
            rows: rows.slice(0, 10).map((r) => ({
              id: r.id.slice(0, 200),
              title: r.title.slice(0, 24),
              ...(r.description ? { description: r.description.slice(0, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
}

/**
 * Sends an image by URL. WhatsApp fetches the address itself, so it must be
 * publicly reachable HTTPS — a link behind auth or on localhost silently fails.
 */
export async function sendImage(to: string, imageUrl: string, caption: string): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'image',
    image: { link: imageUrl, ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
  });
}

/**
 * Asks for a location pin with WhatsApp's own "Send location" button.
 *
 * Worth a dedicated message type rather than asking in words: tapping the
 * button opens the map picker directly, where "please share your location"
 * leaves the customer hunting through the attachment menu. Customers who cannot
 * find it send a typed address instead, and the order stalls at checkout.
 */
export async function sendLocationRequest(to: string, body: string): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'location_request_message',
      body: { text: body.slice(0, 1024) },
      action: { name: 'send_location' },
    },
  });
}

/**
 * Sends a pin out — to the delivery associate, as a map card they can tap and navigate to.
 *
 * Meta caps `name` and `address` at 1000 characters each, but these are read on
 * a phone while driving: anything long is noise.
 */
export async function sendLocation(
  to: string,
  pin: { latitude: number; longitude: number; name?: string; address?: string },
): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'location',
    location: {
      latitude: pin.latitude,
      longitude: pin.longitude,
      ...(pin.name ? { name: pin.name.slice(0, 200) } : {}),
      ...(pin.address ? { address: pin.address.slice(0, 200) } : {}),
    },
  });
}

const mediaUrl = (): string =>
  `https://graph.facebook.com/${config.whatsapp.graphVersion}/${config.whatsapp.phoneNumberId}/media`;

/**
 * Uploads a file and returns Meta's media id, or null.
 *
 * Two steps are unavoidable: a document message carries an id or a public URL,
 * and a public URL for a file holding every customer's address is not something
 * this shop should be creating. So the bytes go up to Meta first and the message
 * references them.
 */
async function uploadMedia(
  bytes: Uint8Array,
  filename: string,
  mime: string,
): Promise<string | null> {
  if (!config.whatsapp.accessToken || !config.whatsapp.phoneNumberId) return null;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mime);
  form.append('file', new Blob([bytes], { type: mime }), filename);

  const res = await fetch(mediaUrl(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.whatsapp.accessToken}` },
    body: form,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`[whatsapp] media upload failed ${res.status}: ${detail}`);
    return null;
  }
  const body = (await res.json().catch(() => null)) as { id?: string } | null;
  return body?.id ?? null;
}

/**
 * Sends a file as a WhatsApp document.
 *
 * Meta publishes a list of document types it accepts and a CSV is not reliably
 * on it, so a rejected upload is retried once as plain text under a `.txt`
 * name. A backup that arrives needing to be renamed is still a backup; one that
 * silently never arrives is not. Which route was taken is logged, because the
 * difference matters to whoever opens it.
 */
export async function sendDocument(
  to: string,
  file: { bytes: Uint8Array; filename: string; mime: string; caption?: string },
): Promise<boolean> {
  let id = await uploadMedia(file.bytes, file.filename, file.mime);
  let filename = file.filename;

  if (!id && file.mime !== 'text/plain') {
    const fallback = `${file.filename.replace(/\.[^.]+$/, '')}.txt`;
    console.warn(`[whatsapp] ${file.mime} refused — retrying as text/plain (${fallback})`);
    id = await uploadMedia(file.bytes, fallback, 'text/plain');
    if (id) filename = fallback;
  }

  if (!id) {
    sendStats.failed++;
    sendStats.lastError = 'media upload failed';
    sendStats.lastErrorAt = new Date().toISOString();
    return false;
  }

  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'document',
    document: {
      id,
      filename,
      ...(file.caption ? { caption: file.caption.slice(0, 1024) } : {}),
    },
  });
}

/**
 * Sends a pre-approved template. This is the only way to reach a customer more
 * than 24 hours after their last message — plain text is rejected by Meta there.
 */
export async function sendTemplate(
  to: string,
  templateName: string,
  params: string[],
): Promise<boolean> {
  return callGraph({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: templateName,
      language: { code: config.templates.language },
      components:
        params.length > 0
          ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }]
          : [],
    },
  });
}

/** Marks the message read and shows the typing indicator while the agent thinks. */
export async function markReadAndTyping(messageId: string): Promise<void> {
  await callGraph({
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: messageId,
    typing_indicator: { type: 'text' },
  });
}

export async function deliver(to: string, messages: OutboundMessage[]): Promise<void> {
  for (const [index, msg] of messages.entries()) {
    // The first message needs no delay — the model has already spent a few
    // seconds thinking, which reads as typing. Later ones would otherwise all
    // land in the same instant, which nothing human does. The typing indicator
    // raised when the message arrived runs for ~25s, covering these pauses.
    if (index > 0) await wait(typingDelayMs(msg.text));
    if (msg.kind === 'buttons') await sendButtons(to, msg.text, msg.buttons);
    else if (msg.kind === 'list') await sendList(to, msg.text, msg.button, msg.rows);
    else if (msg.kind === 'image') await sendImage(to, msg.imageUrl, msg.text);
    else if (msg.kind === 'link_button') {
      // AND THE WORDS GO OUT EVEN IF THE BUTTON WILL NOT.
      //
      // `cta_url` is a shape this shop had never sent before. If Meta
      // refuses it - a field renamed, a number not approved for it - the
      // customer must still be told where the menu is, so the link is sent
      // as plain words instead. A welcome that fails because of a button is
      // a worse fault than a button that does not appear.
      const sent = await sendLinkButton(to, msg.text, msg.label, msg.url);
      if (!sent) await sendText(to, `${msg.text}\n\n${msg.url}`);
    } else if (msg.kind === 'location_request') await sendLocationRequest(to, msg.text);
    else if (msg.kind === 'location') {
      // The map card carries no message of its own, so the line that explains
      // it goes first — a pin arriving unannounced reads as a misdirected chat.
      if (msg.text) await sendText(to, msg.text);
      await sendLocation(to, {
        latitude: msg.pin.latitude,
        longitude: msg.pin.longitude,
        ...(msg.name || msg.pin.label ? { name: msg.name || msg.pin.label } : {}),
        ...(msg.address ? { address: msg.address } : {}),
      });
    } else await sendText(to, msg.text);
  }
}

/* ------------------------------------------- the shop's own dialable number */

/**
 * Asks Meta what the shop's own number is, so a printed QR code works before
 * the first customer message rather than after it.
 *
 * `noteWhatsappNumber` learns the number off every inbound webhook, which is
 * free and needs no setting - but it only fills in once somebody messages the
 * business, and until then `/r/<code>` has nowhere to send a scanner. A
 * sticker goes on a wall before the traffic does, so waiting for traffic is
 * the wrong way round.
 *
 * One read of the shop's own phone number, with the token it already sends
 * every message with. It writes nothing at Meta and creates nothing. Failure
 * is not worth a retry or a crash: the webhook path still learns the number,
 * and `STORE_WHATSAPP_NUMBER` still overrides both.
 */
export async function learnOwnNumber(): Promise<string | null> {
  const { phoneNumberId, accessToken, graphVersion } = config.whatsapp;
  if (!phoneNumberId || !accessToken) return null;

  try {
    const res = await fetch(
      `https://graph.facebook.com/${graphVersion}/${phoneNumberId}?fields=display_phone_number`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    const body = await res.text();
    if (!res.ok) {
      console.warn(
        `[shop] could not read its own WhatsApp number: ${summariseGraphError(res.status, body)}` +
          ` — it will be learned from the first inbound message instead.`,
      );
      return null;
    }
    const shown = (JSON.parse(body) as { display_phone_number?: string }).display_phone_number;
    if (!shown) return null;
    const repo = await import('../db/repo.ts');
    repo.noteWhatsappNumber(shown);
    return repo.whatsappNumber();
  } catch (err) {
    console.warn(`[shop] could not read its own WhatsApp number: ${(err as Error).message}`);
    return null;
  }
}
