import crypto from 'node:crypto';
import { readButtonId } from '../button-ids.ts';
import { isPickerId } from '../place-picker.ts';
import express, { type Request, type Response } from 'express';
import { config } from '../config.ts';
import * as repo from '../db/repo.ts';
import { claimEvent } from '../db/repo.ts';
import { handleIncoming } from '../conversation.ts';
import { deliver, markReadAndTyping, deliveryStats } from './whatsapp-send.ts';
import { noteDeliveryFailure, noteDeliverySuccess } from '../delivery-watch.ts';
import { downloadMedia, downloadAudio, mediaFailureMessage } from './whatsapp-media.ts';
import { transcribeAudio, transcriptionAvailable } from '../transcribe.ts';
import { parseCoordinates, pinLabel, type LocationPin } from '../location.ts';

// Re-exported so the webhook module stays the single import point for callers.
export {
  chunkText,
  deliver,
  sendText,
  sendButtons,
  sendImage,
  sendTemplate,
  sendLocation,
  sendLocationRequest,
} from './whatsapp-send.ts';

/* ------------------------------------------------------------- inbound API */

type WebhookRequest = Request & { rawBody?: Buffer };

/**
 * Meta signs every webhook body with the app secret. An unsigned or mismatched
 * request means someone other than Meta is posting to this endpoint.
 */
export type SignatureCheck = { valid: true } | { valid: false; reason: string; fix: string };

/**
 * Verifies Meta's X-Hub-Signature-256 over the exact bytes received.
 *
 * Returns *why* a check failed rather than a bare boolean: the four causes need
 * four different fixes and are indistinguishable from outside the server, which
 * made a rejected webhook impossible to diagnose from the logs alone.
 */
export function verifySignature(
  rawBody: Buffer | undefined,
  header: string | undefined,
  secret: string,
): SignatureCheck {
  // Without a configured secret every signature would "match" the empty-key HMAC,
  // so an unconfigured deployment must reject webhooks outright rather than trust them.
  if (!secret) {
    return {
      valid: false,
      reason: 'WHATSAPP_APP_SECRET is not set on this instance',
      fix: 'Add it in Render → Environment, from Meta → App settings → Basic → Show',
    };
  }
  if (!header) {
    return {
      valid: false,
      reason: 'no X-Hub-Signature-256 header on the request',
      fix: 'This did not come from Meta — check what else is posting to this URL',
    };
  }
  if (!rawBody) {
    return {
      valid: false,
      reason: 'raw body was not captured, so there was nothing to verify',
      fix: 'Content-Type was probably not application/json',
    };
  }

  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const received = Buffer.from(header);
  const computed = Buffer.from(expected);

  if (received.length !== computed.length || !crypto.timingSafeEqual(received, computed)) {
    return {
      valid: false,
      // Length is the giveaway when someone pastes the App ID instead of the
      // secret; a Meta app secret is 32 hex characters.
      reason: `signature mismatch over ${rawBody.length} bytes (loaded secret is ${secret.length} chars, ending "${secret.slice(-4)}")`,
      fix: 'The app secret in Render differs from the one in Meta — re-copy it, watching for a trailing space',
    };
  }

  return { valid: true };
}

function signatureIsValid(req: WebhookRequest): SignatureCheck {
  return verifySignature(
    req.rawBody,
    req.get('x-hub-signature-256'),
    config.whatsapp.appSecret,
  );
}

/**
 * In-memory tally of what the webhook endpoint has actually seen, surfaced on
 * /health so a deployment can be diagnosed without log access. Deliberately
 * carries only the *category* of a rejection — the detail that would identify
 * the loaded secret stays in the logs, which are private.
 */
export const webhookStats = {
  received: 0,
  accepted: 0,
  rejected: 0,
  messagesHandled: 0,
  lastRejection: null as string | null,
  lastEventAt: null as string | null,
};

function rejectionCategory(reason: string): string {
  if (reason.includes('not set')) return 'app secret not configured';
  if (reason.includes('no X-Hub-Signature-256')) return 'no signature header';
  if (reason.includes('raw body')) return 'body not captured';
  if (reason.includes('mismatch')) return 'signature mismatch (wrong app secret)';
  return 'unknown';
}

type ParsedInbound = {
  phone: string;
  text: string;
  messageId: string;
  profileName?: string;
  /** Set when the customer sent a photo; the bytes are fetched separately. */
  imageId?: string;
  /** Set when the customer sent a voice note. */
  audioId?: string;
  /** Set when the customer shared a location pin. */
  location?: LocationPin;
};

/**
 * What Meta later says happened to a message we sent.
 *
 * `sent` from the Graph API means Meta ACCEPTED the message, not that anybody
 * got it. A syntactically valid number that is not on WhatsApp is accepted
 * with a message id and then silently never delivered - which is how a job
 * card for a cooked order went out, counted as a success, and reached nobody.
 * The only signal is this callback, and nothing was reading it.
 */
export type DeliveryReport = {
  /** The number it was addressed to. */
  phone: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  /** Meta's own reason, on a failure. */
  reason: string;
  /**
   * Meta's error code, kept as a number.
   *
   * The same block read "unsettled payments" at one moment and "one or more
   * errors related to your payment method" twenty minutes later. The words
   * move; 131042 does not.
   */
  code: number;
};

export function parseStatuses(body: unknown): DeliveryReport[] {
  const out: DeliveryReport[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;

    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      const statuses = value?.statuses;
      if (!Array.isArray(statuses)) continue;

      for (const raw of statuses) {
        const s = raw as Record<string, any>;
        const phone: string = String(s.recipient_id ?? '').replace(/[^0-9]/g, '');
        const status: string = String(s.status ?? '');
        if (!phone) continue;
        if (status !== 'sent' && status !== 'delivered' && status !== 'read' && status !== 'failed') {
          continue;
        }
        // Meta nests the useful part differently depending on the error, so
        // take whichever of the three is present rather than insisting on one.
        const err = (Array.isArray(s.errors) ? s.errors[0] : undefined) as
          | { code?: number; title?: string; message?: string; error_data?: { details?: string } }
          | undefined;
        const reason = err
          ? [err.code ? `(${err.code})` : '', err.error_data?.details || err.title || err.message || '']
              .filter(Boolean)
              .join(' ')
          : '';
        out.push({ phone, status, reason, code: Number(err?.code ?? 0) });
      }
    }
  }
  return out;
}

/** Pulls the customer-authored messages out of a webhook payload, ignoring status events. */
export function parseWebhook(body: unknown): ParsedInbound[] {
  const out: ParsedInbound[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;

    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      const messages = value?.messages;
      if (!Array.isArray(messages)) continue;

      const contacts = value?.contacts as { profile?: { name?: string } }[] | undefined;
      const profileName = contacts?.[0]?.profile?.name;

      // THE SHOP'S OWN NUMBER, which was in every one of these all along.
      //
      // Meta puts the number the message was sent TO in the payload's
      // metadata, and nothing read it - so the base knew the id Meta files
      // its number under and not the number itself, which is the one form a
      // `wa.me` link needs. A QR code on a restaurant counter redirects to
      // such a link, and the number in it had nowhere to come from but a
      // setting somebody would have to maintain.
      //
      // Read here rather than asked for: it arrives with the first message
      // anybody sends, free and already correct. `repo.noteWhatsappNumber`
      // writes it only when it changes.
      const metadata = value?.metadata as { display_phone_number?: string } | undefined;
      if (metadata?.display_phone_number) {
        repo.noteWhatsappNumber(String(metadata.display_phone_number));
      }

      for (const raw of messages) {
        const m = raw as Record<string, any>;
        const phone: string = m.from ?? '';
        const messageId: string = m.id ?? '';
        if (!phone || !messageId) continue;

        let text = '';
        let imageId: string | undefined;
        let audioId: string | undefined;
        let location: LocationPin | undefined;

        switch (m.type) {
          case 'text':
            text = m.text?.body ?? '';
            break;
          case 'interactive':
            {
              // A tapped button sends back both what it said and the id we
              // gave it. Which one is acted on is decided in button-ids.ts,
              // in one place, because an id with nothing behind it is a
              // button that looks right and does nothing — and that has
              // shipped three times.
              const reply = m.interactive?.button_reply;
              const row = m.interactive?.list_reply;
              text =
                (reply?.id ? readButtonId(reply.id) : null) ??
                reply?.title ??
                // A tapped LIST row is the same story with one exception.
                // Its title is the answer nearly everywhere — a rating row's
                // title is a run of stars, and that IS the rating — so the
                // title wins, and the id is read only for the place picker,
                // whose ids carry a corridor and a page.
                (row?.id && isPickerId(row.id) ? row.id : null) ??
                row?.title ??
                '';
            }
            break;
          case 'button':
            text = m.button?.text ?? '';
            break;
          case 'image':
            // A photographed shopping list. The caption, if any, is the customer's
            // own words about it; the bytes are fetched before the agent runs.
            imageId = m.image?.id;
            text = m.image?.caption ?? '';
            break;
          case 'audio':
            // A spoken shopping list. Transcribed before the agent runs.
            audioId = m.audio?.id;
            break;
          case 'location': {
            // Where to deliver. Taken as structured data and saved before the
            // agent runs, so the coordinates never pass through the model.
            const coords = parseCoordinates(m.location?.latitude, m.location?.longitude);
            if (coords) {
              location = { ...coords, label: pinLabel(m.location?.name, m.location?.address) };
            } else {
              console.warn(`[whatsapp] unusable location on ${messageId}:`, JSON.stringify(m.location));
              text =
                '[The customer tried to share their location, but the pin did not come through. Apologise briefly and ask them to send it again with the paperclip, then Location.]';
            }
            break;
          }
          default:
            // Contacts, documents, stickers and the rest: acknowledge rather than ignore.
            text = `[The customer sent a ${m.type} message, which you cannot open. Ask them to type what they need.]`;
        }

        if (text || imageId || audioId || location) {
          out.push({
            phone,
            text,
            messageId,
            ...(profileName ? { profileName } : {}),
            ...(imageId ? { imageId } : {}),
            ...(audioId ? { audioId } : {}),
            ...(location ? { location } : {}),
          });
        }
      }
    }
  }
  return out;
}

export const whatsappRouter = express.Router();

// Meta's one-time subscription handshake.
whatsappRouter.get('/webhook', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === config.whatsapp.verifyToken && config.whatsapp.verifyToken) {
    console.log('[whatsapp] webhook verified');
    res.status(200).send(String(challenge ?? ''));
    return;
  }
  console.warn('[whatsapp] webhook verification rejected');
  res.sendStatus(403);
});

whatsappRouter.post('/webhook', (req: Request, res: Response) => {
  webhookStats.received++;
  webhookStats.lastEventAt = new Date().toISOString();

  const check = signatureIsValid(req as WebhookRequest);
  if (!check.valid) {
    webhookStats.rejected++;
    webhookStats.lastRejection = rejectionCategory(check.reason);
    console.warn(`[whatsapp] REJECTED webhook — ${check.reason}`);
    console.warn(`[whatsapp] fix: ${check.fix}`);
    res.sendStatus(401);
    return;
  }

  webhookStats.accepted++;

  // Meta retries anything that is not a prompt 200, so acknowledge before working.
  res.sendStatus(200);

  // What became of what we sent, before what has just arrived. A webhook
  // carries one or the other, never both.
  recordDelivery(parseStatuses(req.body));

  const inbound = parseWebhook(req.body);
  webhookStats.messagesHandled += inbound.length;
  for (const msg of inbound) {
    if (!claimEvent(msg.messageId)) {
      console.log(`[whatsapp] duplicate delivery ${msg.messageId} ignored`);
      continue;
    }
    void processInbound(msg);
  }
});

/**
 * Files Meta's verdict on messages already sent.
 *
 * A failure here is not the same animal as a failed send: the Graph API took
 * the message, said yes, and only afterwards did Meta find there was nobody to
 * give it to. Logged with the number, because the number is the fault - a
 * card addressed to a phone that is not on WhatsApp counts as `sent` for ever
 * otherwise, and a shop reads "11 sent, 0 failed" while an associate waits
 * for a job that was never going to arrive.
 */
function recordDelivery(reports: DeliveryReport[]): void {
  for (const r of reports) {
    if (r.status === 'delivered') {
      deliveryStats.delivered++;
      // Which is also how the shop learns a fault has cleared.
      void noteDeliverySuccess().catch((err) =>
        console.error('[delivery] could not record a delivery:', err),
      );
    } else if (r.status === 'read') deliveryStats.read++;
    else if (r.status === 'failed') {
      deliveryStats.failed++;
      deliveryStats.lastFailure = `+${r.phone}${r.reason ? ` — ${r.reason}` : ''}`;
      deliveryStats.lastFailureAt = new Date().toISOString();
      console.error(`[whatsapp] undelivered to +${r.phone}: ${r.reason || 'no reason given'}`);
      // Counted AND said out loud. The counter was there the whole time a
      // nineteen-hour outage was building, and a number nobody is watching
      // is not a warning.
      void noteDeliveryFailure(r.phone, r.code, r.reason).catch((err) =>
        console.error('[delivery] could not raise the alarm:', err),
      );
    }
  }
}

/**
 * Turns a voice note into the words the agent will act on.
 *
 * The transcript is marked as spoken rather than typed, because that changes how
 * it should be treated: speech recognition mishears product names, and a
 * misheard item silently added to a cart is worse than one confirmed aloud.
 */
async function transcribeVoiceNote(audioId: string): Promise<string> {
  if (!transcriptionAvailable()) {
    return '[The customer sent a voice note, but this shop cannot listen to recordings. Apologise briefly and ask them to type or photograph their list.]';
  }

  const downloaded = await downloadAudio(audioId);
  if (!downloaded.ok) {
    console.warn(`[voice] could not fetch ${audioId}: ${downloaded.reason}`);
    return '[The customer sent a voice note that could not be opened. Apologise briefly and ask them to send it again or type the list.]';
  }

  const result = await transcribeAudio(downloaded.audio.bytes, downloaded.audio.mediaType);
  if (!result.ok) {
    console.error(`[voice] transcription failed: ${result.reason}`);
    return '[The customer sent a voice note that could not be understood. Apologise briefly and ask them to type the list or send it again.]';
  }

  const { text, language } = result.transcription;
  console.log(`[voice] transcribed ${language ?? 'unknown language'}: ${text.slice(0, 80)}`);
  return `[Voice note, transcribed${language ? ` from ${language}` : ''}] ${text}`;
}

async function processInbound(msg: ParsedInbound): Promise<void> {
  try {
    await markReadAndTyping(msg.messageId);

    let text = msg.text;
    let image: { base64: string; mediaType: string } | undefined;

    if (msg.imageId) {
      const result = await downloadMedia(msg.imageId);
      if (result.ok) {
        image = result.media;
        // A photo with no caption still needs a prompt, or the turn has no words.
        if (!text) text = 'I sent a photo of my shopping list.';
      } else {
        text = mediaFailureMessage(result.reason);
      }
    }

    if (msg.audioId) {
      text = await transcribeVoiceNote(msg.audioId);
    }

    const outbound = await handleIncoming({
      phone: msg.phone,
      text,
      channel: 'whatsapp',
      ...(msg.profileName ? { profileName: msg.profileName } : {}),
      ...(image ? { image } : {}),
      ...(msg.location ? { location: msg.location } : {}),
    });
    await deliver(msg.phone, outbound);
  } catch (err) {
    console.error('[whatsapp] failed to handle inbound message:', err);
  }
}
