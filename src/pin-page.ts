/**
 * A map the customer can move under a pin, to say exactly where they are.
 *
 * Patrice asked for this first of the taxi pages, and it is the one that
 * fixes a fault we already hit: a pin that lands the wrong side of a canal
 * cannot be nudged. WhatsApp can SEND a location but not correct one, so
 * somebody standing fifty yards from where their phone thinks they are has
 * no way to say so.
 *
 * IT CARRIES NOTHING ABOUT THE CUSTOMER. No token, no name, nothing to
 * look anybody up with - the same rule the menu links are held to, and for
 * the same reason: a link that could fetch somebody's front door is a link
 * that hands it over when it is forwarded. The page takes a pin and gives
 * it straight back to the person holding the phone.
 *
 * AND IT HANDS IT BACK THROUGH WHATSAPP, not through a form post. A page
 * cannot send a WhatsApp location, but it can open the chat with the
 * coordinates written out for the customer to send themselves - which
 * `coordinatesSaid` reads back into a real pin, so every handler that
 * already knows what to do with one works unchanged.
 *
 * THE PIN SITS STILL AND THE MAP MOVES. A marker dragged by a thumb is
 * under the thumb, which is the one place it cannot be seen. Every map
 * that takes a location on a phone does it this way.
 */
import { config } from './config.ts';
import { t, type Language } from './language.ts';

/** Georgetown, for a page opened by somebody whose phone will not say. */
const DEFAULT_AT = { lat: 6.8013, lon: -58.1551, zoom: 15 };

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The browser's own key, which is NOT the server's.
 *
 * A key in a page is public the moment the page is served. The server key
 * that prices roads must never be put here: locked to our own addresses it
 * is a key anyone can read and spend. This one is a second key, restricted
 * to the site's domain, and the page says so plainly when it is missing
 * rather than drawing a grey box nobody can use.
 */
export function browserMapKey(): string {
  return String(process.env.GOOGLE_MAPS_BROWSER_KEY ?? '').trim();
}

/**
 * One end or both.
 *
 * WORDS FIRST, AND THE MAP AS THE WAY OUT WHEN WORDS FAIL. The base
 * prices a trip by zone, so a destination somebody can NAME resolves
 * exactly, while a pin has to be snapped to whatever village is nearest.
 * `priceableEnd` says as much in its own comment: a name typed out is
 * better evidence than a point slid across a map. So the two ends are not
 * symmetrical and the page does not pretend they are - the pickup is
 * where precision decides whether a car reaches the right side of a
 * canal, and the destination is asked in words unless the passenger has
 * no name to give.
 */
export type PinPurpose = 'pickup' | 'trip' | 'delivery' | 'destination';

export function pinPageHtml(
  waNumber: string,
  lang: Language = 'en',
  purpose: PinPurpose = 'pickup',
): string {
  const key = browserMapKey();
  const number = String(waNumber ?? '').replace(/[^0-9]/gu, '');
  const bothEnds = purpose === 'trip';
  const drop = purpose === 'delivery';
  // WHERE THE PASSENGER IS GOING, on its own.
  //
  // The two-ended page asks for both at once and is what the taxi opens
  // with; this one is for the trip that already has a pickup and wants
  // only the other end. It needs no words of its own: the two-ended
  // page's SECOND STEP has been saying exactly this in four languages
  // since it was built.
  const going = purpose === 'destination';
  const title = going ? 'pin_title_to' : drop ? 'pin_title_drop' : 'pin_title';
  const how = going ? 'pin_drag_to' : drop ? 'pin_drag_drop' : 'pin_drag';
  const sendIt = going ? 'pin_there_is' : drop ? 'pin_send_drop' : 'pin_send';
  const readBack = going ? 'pin_said_to' : drop ? 'pin_said_drop' : 'pin_said';
  // THE DOOR IS NOT THE KERB. A delivery pin is asked for in its own
  // words because the thing being marked is different: a passenger marks
  // where a car can reach them, and somebody expecting food marks the
  // door it is handed to. The same sentence for both is how a rider ends
  // up at the roadside of a yard with six houses in it.
  const said = t(readBack, lang, { coords: '__COORDS__' });
  const saidTo = t('pin_said_to', lang, { coords: '__COORDS__' });

  const noMap = `<p class="none">${esc(t('pin_no_map', lang))}</p>`;

  const map = `
  <div id="map" aria-label="${esc(t(title, lang))}"></div>
  <div id="pin" aria-hidden="true">
    <svg viewBox="0 0 24 34" width="34" height="48">
      <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 22 12 22s12-13 12-22c0-6.6-5.4-12-12-12z" fill="#8c3b1e"/>
      <circle cx="12" cy="12" r="4.5" fill="#fbf7f1"/>
    </svg>
  </div>`;

  return `<!DOCTYPE html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${esc(t('pin_title', lang))}</title>
<style>
  :root { --ink:#1a1512; --soft:#6b5d52; --rule:#d9cec2; --paper:#fbf7f1; --accent:#8c3b1e; --go:#1f7a3d; }
  * { box-sizing:border-box; }
  html, body { height:100%; margin:0; }
  body { font:16px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
         color:var(--ink); background:var(--paper); display:flex; flex-direction:column; }
  header { padding:.9rem 1rem .6rem; }
  h1 { margin:0; font:600 1.15rem/1.3 ui-serif, Georgia, serif; }
  .how { margin:.35rem 0 0; color:var(--soft); font-size:.9rem; }
  .wrap { position:relative; flex:1 1 auto; min-height:16rem; }
  #map { position:absolute; inset:0; background:#e8e2d9; }
  /* The pin sits still in the middle and the map moves under it: a marker
     dragged by a thumb is under the thumb, where it cannot be seen. */
  #pin { position:absolute; left:50%; top:50%; transform:translate(-50%,-100%);
         pointer-events:none; filter:drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
  .none { margin:0; padding:1.25rem; color:var(--soft); }
  footer { padding:.8rem 1rem 1.1rem; border-top:1px solid var(--rule); background:var(--paper); }
  .at { margin:0 0 .6rem; font-size:.8rem; color:var(--soft); font-variant-numeric:tabular-nums; }
  .from { margin:.35rem 0 0; font-size:.8rem; color:var(--accent); font-variant-numeric:tabular-nums; }
  /* Out of the action row on purpose: the slot beside the send button
     belongs to "Use my location", and a button that changes identity
     between steps is one a thumb learns wrong. */
  .goback { margin:.3rem 0 0; }
  .goback button { background:none; border:0; padding:0; font:inherit; font-size:.85rem;
                   color:var(--soft); text-decoration:underline; cursor:pointer; }
  .why { margin:0 0 .6rem; font-size:.8rem; color:var(--accent); }
  .row { display:flex; gap:.6rem; }
  a.send, button.here {
    flex:1 1 auto; display:block; text-align:center; padding:.85rem 1rem; border-radius:.6rem;
    font:600 1rem/1 ui-sans-serif, system-ui, sans-serif; text-decoration:none; cursor:pointer;
  }
  a.send { background:var(--go); color:#fff; }
  button.here { flex:0 0 auto; background:transparent; color:var(--soft);
                border:1px solid var(--rule); }
  a.send[aria-disabled="true"] { opacity:.5; pointer-events:none; }
</style>
</head>
<body>
  <header>
    <h1 id="title">${esc(t(title, lang))}</h1>
    <p class="how" id="how">${esc(t(how, lang))}</p>
    ${bothEnds
      ? `<p class="from" id="from" hidden></p>
    <p class="goback" id="goback" hidden><button type="button" id="stepback">${esc(t('pin_step_back', lang))}</button></p>`
      : ''}
  </header>
  <div class="wrap">${key ? map : noMap}</div>
  <footer>
    <p class="at" id="at"></p>
    <p class="why" id="why" hidden></p>
    <div class="row">
      ${key
        // WITHOUT A MAP THERE IS NOTHING TO SEND. The send button is filled
        // in by the map as it settles, so on a page with no map it would sit
        // there dead - a button that spends a tap and does nothing, under an
        // apology that has already said what to do instead. A plain way back
        // to the chat is the honest thing in its place.
        ? `<a class="send" id="send" href="#" aria-disabled="true">${esc(t(bothEnds ? 'pin_here_is' : sendIt, lang))}</a>
      <button class="here" id="here" type="button">${esc(t('pin_here', lang))}</button>`
        : `<a class="send" href="https://wa.me/${esc(number)}">${esc(t('pin_back', lang))}</a>`}
    </div>
  </footer>
<script>
(function () {
  var NUMBER = ${JSON.stringify(number)};
  var SAID = ${JSON.stringify(said)};
  var BOTH = ${bothEnds ? 'true' : 'false'};
  var SAID_TO = ${JSON.stringify(saidTo)};
  var WORDS = ${JSON.stringify({
    titleTo: t('pin_title_to', lang),
    howTo: t('pin_drag_to', lang),
    sendBoth: t('pin_send_both', lang),
    stepBack: t('pin_step_back', lang),
    fromIs: t('pin_from_is', lang),
    toIs: t('pin_to_is', lang),
    moveIt: t('pin_move_it', lang),
    sendBothLabel: t('pin_send_both', lang),
    titleFrom: t('pin_title', lang),
    howFrom: t('pin_drag', lang),
    nextLabel: t('pin_here_is', lang),
    thereIs: t('pin_there_is', lang),
    sendsBoth: t('pin_sends_both', lang),
  })};
  var step = 'from';
  var pickedUpAt = '';
  var at = document.getElementById('at');
  var why = document.getElementById('why');
  var send = document.getElementById('send');
  var here = null;
  if (!send || !at) return;
  if (!why) why = { hidden: true, textContent: '' };

  function round(n) { return Math.round(n * 1e6) / 1e6; }

  function settle(lat, lon) {
    var coords = round(lat) + ', ' + round(lon);
    // LABELLED, ALWAYS, AND PER STEP. On the second step this used to
    // print a bare number under a line reading "Pickup: 6.803022,
    // -58.1286" - and before the map was moved the two were the same
    // number, so the page showed the pickup twice and nothing said
    // which one the button would send.
    at.textContent = BOTH && step === 'to'
      ? WORDS.toIs.replace('{coords}', coords)
      : WORDS.fromIs.replace('{coords}', coords);
    if (BOTH && step === 'from') {
      // Step one of two: the button carries no message yet, because the
      // trip is not a trip until both ends are marked.
      send.setAttribute('href', '#next');
    } else if (BOTH && coords === pickedUpAt) {
      // AND IT SAYS WHY IT IS WAITING. A pale button with no
      // explanation reads as broken; this is a guard, so it speaks.
      why.hidden = false;
      why.textContent = WORDS.moveIt;
      // AND THE PAGE DOES NOT LET THEM SEND IT IN THE FIRST PLACE.
      //
      // The base now answers two identical pins properly, but being told
      // off is worse than being stopped: the passenger is looking at the
      // map that would fix it. So the button waits until the drop-off
      // has moved off the pickup.
      send.setAttribute('href', '#');
      send.setAttribute('aria-disabled', 'true');
      return;
    } else {
      // BOTH ENDS IN ONE MESSAGE, pickup first, each on its own line -
      // which is the only shape the base reads as a journey.
      var body = BOTH
        ? SAID.replace('__COORDS__', pickedUpAt) + '\\n' + SAID_TO.replace('__COORDS__', coords)
        : SAID.replace('__COORDS__', coords);
      send.setAttribute('href', 'https://wa.me/' + NUMBER + '?text=' + encodeURIComponent(body));
    }
    // THE LINE SPEAKS EITHER WAY ON STEP TWO. Waiting, it says what is
    // missing; ready, it says what the tap will do - because the button
    // now names the spot rather than the sending, and leaving the page
    // for WhatsApp is not a thing to spring on somebody.
    if (why) {
      if (BOTH && step === 'to') {
        why.hidden = false;
        why.textContent = WORDS.sendsBoth;
      } else {
        why.hidden = true;
      }
    }
    send.setAttribute('aria-disabled', 'false');
    // SURVIVES A RELOAD. A dragged pin lost to a stray refresh, at the
    // kerb, waiting for a car, is worse than never having offered one.
    try {
      window.history.replaceState(null, '', '#' + round(lat) + ',' + round(lon));
      window.localStorage.setItem('pin', coords);
    } catch (err) { /* a browser with storage switched off still works */ }
  }

  function saved() {
    var hash = (window.location.hash || '').replace('#', '');
    var from = hash || (function () {
      try { return window.localStorage.getItem('pin') || ''; } catch (err) { return ''; }
    })();
    var bits = from.split(',');
    if (bits.length !== 2) return null;
    var lat = parseFloat(bits[0]), lon = parseFloat(bits[1]);
    if (!isFinite(lat) || !isFinite(lon)) return null;
    return { lat: lat, lon: lon };
  }

  window.startPinMap = function () {
    var was = saved();
    var centre = was || { lat: ${DEFAULT_AT.lat}, lon: ${DEFAULT_AT.lon} };
    var map = new google.maps.Map(document.getElementById('map'), {
      center: { lat: centre.lat, lng: centre.lon },
      zoom: ${DEFAULT_AT.zoom},
      disableDefaultUI: true,
      zoomControl: true,
      gestureHandling: 'greedy',
      clickableIcons: false,
    });
    settle(centre.lat, centre.lon);
    map.addListener('idle', function () {
      var c = map.getCenter();
      settle(c.lat(), c.lng());
    });
    if (BOTH) {
      send.addEventListener('click', function (ev) {
        if (step !== 'from') return; // step two: let the wa.me link open
        ev.preventDefault();
        var c = map.getCenter();
        pickedUpAt = round(c.lat()) + ', ' + round(c.lng());
        step = 'to';
        document.getElementById('title').textContent = WORDS.titleTo;
        document.getElementById('how').textContent = WORDS.howTo;
        var from = document.getElementById('from');
        // THE PICKUP STAYS ON SCREEN. Somebody marking a second spot
        // has no way to check the first one otherwise, and a trip sent
        // from the wrong kerb is not visibly wrong until the car comes.
        from.textContent = WORDS.fromIs.replace('{coords}', pickedUpAt);
        from.hidden = false;
        send.textContent = WORDS.thereIs;
        // USE MY LOCATION KEEPS ITS SLOT. It used to be overwritten with
        // "Back to pickup" - one button doing two unrelated jobs between
        // steps, which is a button a thumb learns wrong.
        document.getElementById('goback').hidden = false;
        settle(c.lat(), c.lng());
      });

      document.getElementById('stepback').addEventListener('click', function () {
        // Back to step one with the pickup under the pin, to be
        // corrected rather than started again.
        var was = pickedUpAt.split(',');
        step = 'from';
        document.getElementById('goback').hidden = true;
        document.getElementById('from').hidden = true;
        document.getElementById('title').textContent = WORDS.titleFrom;
        document.getElementById('how').textContent = WORDS.howFrom;
        send.textContent = WORDS.nextLabel;
        map.setCenter({ lat: parseFloat(was[0]), lng: parseFloat(was[1]) });
        settle(parseFloat(was[0]), parseFloat(was[1]));
      });
    }

    here = document.getElementById('here');
    if (here && navigator.geolocation) {
      here.addEventListener('click', function () {
        navigator.geolocation.getCurrentPosition(function (pos) {
          map.setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          map.setZoom(18);
        }, function () { /* refused or unavailable: the map still works */ },
        { enableHighAccuracy: true, timeout: 8000 });
      });
    } else if (here) {
      here.style.display = 'none';
    }
    // Only asked for once the map is up, so a customer is not prompted for
    // their location by a page that cannot yet show them where they are.
    if (!was && here) here.click();
  };
})();
</script>
${key
    ? `<script async defer src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&callback=startPinMap&loading=async"></script>`
    : ''}
</body>
</html>`;
}

export const PIN_PATH = '/pin';

/**
 * The address of the map page, or null when the shop has no public one.
 *
 * `bothEnds` asks for the two-ended version, which the shop offers only
 * when a passenger cannot name where they are going.
 */
export function pinPageLink(
  baseUrl = config.publicBaseUrl,
  purpose: PinPurpose = 'pickup',
): string | null {
  const base = String(baseUrl ?? '').replace(/\/+$/u, '');
  if (!base) return null;
  const query =
    purpose === 'trip'
      ? '?trip=1'
      : purpose === 'delivery'
        ? '?drop=1'
        : purpose === 'destination'
          ? '?to=1'
          : '';
  return `${base}${PIN_PATH}${query}`;
}
