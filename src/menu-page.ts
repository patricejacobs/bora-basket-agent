/**
 * A RESTAURANT'S MENU AS A PAGE A CUSTOMER CAN ORDER FROM.
 *
 * Built from the base on every request, never generated and filed away. A
 * menu page that is a copy is a menu page that drifts, and the thing it
 * drifts from is the price somebody is charged - this shop has already been
 * bitten once by a figure quoted from a stale row.
 *
 * It does not take the order. A page that took orders would need its own
 * checkout, its own idea of where the customer lives and its own way of
 * agreeing a delivery fee - a second shop, beside the one that works. So the
 * page writes the sentence and WhatsApp carries it: the same words a printed
 * code writes, with the dishes on the end. Everything after that - the
 * delivery, the name, the pin, the money - is the shop that already exists.
 *
 * Sizes are listed as their own lines rather than a choice beside one line,
 * because the words that go to the shop carry one size each, and a page that
 * offers what the sentence cannot say is a page that lies about a price.
 */
import type { Outlet, Product } from './db/repo.ts';
import * as repo from './db/repo.ts';
import { describedIn } from './db/repo.ts';
import { parseOptionSpec } from './menu-options.ts';
import { qrMessageFor, orderMessageFor, qrLinkFor, USUAL_ADDRESS_CLAUSE } from './outlet-qr.ts';
import { encodeQr, qrSvg } from './qr.ts';
import { money } from './config.ts';
import { config } from './config.ts';
import { menuLinkFor, inLanguage } from './outlet-qr.ts';
import { imagePathFor } from './product-images.ts';
import { t, type Language } from './language.ts';

export type Orderable = {
  /** Exactly the words the shop reads back: "Chicken Fried Rice (Large)". */
  words: string;
  /** Which dish this line came from, so its photograph can be found. */
  sku: string;
  /** What it says on the page. */
  name: string;
  choice: string;
  price: number;
  description: string;
  category: string;
};

/**
 * The photograph for a dish, or '' when it has none.
 *
 * Reuses the shop's own photo shelf: a file named after the SKU on the
 * persistent disk, served from /images. A URL set in the catalogue CSV
 * still wins, which is how a supplier's picture and a kitchen's own
 * photograph coexist without either knowing about the other.
 */
function photoFor(sku: string): string {
  if (!sku) return '';
  const stored = repo.getProductBySku(sku)?.imageUrl ?? '';
  return stored || imagePathFor(sku);
}

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;');
}

/**
 * Every line a customer could tap, with the words that order it.
 *
 * A dish with one straight choice becomes one line per choice. A dish with
 * anything more complicated becomes NO line at all: it is still printed, so
 * the menu is honest about what the kitchen cooks, but without a price the
 * page cannot promise and a button the sentence cannot carry.
 */
export function orderableLines(
  menu: Product[],
  // Which language to take each dish's description in. The dish's NAME is
  // never translated: it is what the customer types to order, what the base
  // matches on and what goes on the kitchen's job card.
  lang = 'en',
): { lines: Orderable[]; askAbout: Product[] } {
  const lines: Orderable[] = [];
  const askAbout: Product[] = [];

  for (const dish of menu) {
    const groups = parseOptionSpec(dish.options ?? '');
    const simple = groups.length === 0;
    const oneChoice = groups.length === 1 && groups[0]!.mode === 'one';

    if (simple) {
      lines.push({
        words: dish.name,
        sku: dish.sku,
        name: dish.name,
        choice: '',
        price: dish.price,
        description: describedIn(dish, lang),
        category: dish.category || 'Menu',
      });
      continue;
    }
    if (oneChoice) {
      for (const choice of groups[0]!.choices) {
        lines.push({
          words: `${dish.name} (${choice.label})`,
          sku: dish.sku,
          name: dish.name,
          choice: choice.label,
          price: dish.price + choice.surcharge,
          description: describedIn(dish, lang),
          category: dish.category || 'Menu',
        });
      }
      continue;
    }
    askAbout.push(dish);
  }

  return { lines, askAbout };
}

/** The page. Self-contained: no stylesheet, no script, no image fetched. */
/**
 * THE PAGE NEVER HOLDS A CUSTOMER'S ADDRESS, AND THAT IS THE WHOLE DESIGN.
 *
 * A returning customer should not be asked where they live for the
 * fifteenth time. The obvious build is to print their name and street on
 * this page and let them confirm - and it leaks, because a menu link is the
 * single most forwarded thing a happy customer sends. "Look at this place,
 * the soup is good." Whoever taps it would read the sender's full name and
 * front door.
 *
 * So the page is told ONE BIT: whether to offer a tick reading "deliver to
 * my usual address". Nothing identifying travels in the link, nothing
 * personal lands in browser history, and a forwarded link shows a stranger
 * a tick and no information whatsoever.
 *
 * The address itself is resolved by the base from the WhatsApp number the
 * message arrives on - which Meta has verified and no web page can forge -
 * and read back in the chat, where only the customer can see it.
 */
export function menuPageHtml(
  outlet: Outlet,
  waNumber: string,
  baseUrl = '',
  knownBefore = false,
  // THE PAGE ANSWERS IN THE CUSTOMER'S LANGUAGE.
  //
  // The chat has answered in four languages from the start; the pages were
  // English whoever opened them, so a Spanish speaker was answered in
  // Spanish right up to the moment they tapped the menu. The link the chat
  // sends carries the language; a code printed on a counter carries none
  // and opens in English, with a row on the page to change it.
  //
  // THE KITCHEN'S OWN WORDS ARE NOT TRANSLATED - its name, how it describes
  // itself, its dishes and their descriptions. Those are the shop's words
  // about itself, and putting them through a translator is putting words in
  // somebody's mouth. Only the furniture the shop wrote is turned over.
  lang: Language = 'en',
): string {
  const menu = repo.outletMenu(outlet.id).filter((p) => p.active !== 0 && !p.soldOut);
  const { lines, askAbout } = orderableLines(menu, lang);
  const sentence = qrMessageFor(outlet);
  // Two sentences, because the message has two jobs: asking to see the menu
  // and sending an order. See orderMessageFor.
  const ordering = orderMessageFor(outlet);

  // THE CODE ON A MENU PAGE HOLDS THAT MENU'S OWN ADDRESS, and nothing else.
  //
  // This block is hidden on a phone: it only ever shows to somebody at a
  // laptop or a desk, and what they want is this menu in their hand. So the
  // code carries /menu/<CODE> and a scan opens the page on the phone, where
  // they can tap the dishes and send the order from the number they actually
  // message with.
  //
  // It used to carry /r/<CODE>, which bounces a scan to WhatsApp with "Menu
  // for <shop>, please." typed out - right for a STICKER on a door, where
  // there is no page to open and starting a conversation is the whole point,
  // and still what a sticker does. On the menu page it answered a question
  // nobody was asking: the person scanning is LOOKING AT the menu.
  //
  // Each code is its own restaurant's address, so two kitchens never share
  // one. A grocery has no menu page, so it keeps the short link.
  const codeHolds = baseUrl ? (menuLinkFor(outlet, baseUrl) ?? qrLinkFor(outlet, baseUrl)) : '';
  const qr = codeHolds
    ? qrSvg(encodeQr(codeHolds), { moduleSize: 6, quiet: 3, label: outlet.name })
    : '';

  const byCategory = new Map<string, Orderable[]>();
  for (const line of lines) {
    const got = byCategory.get(line.category) ?? [];
    got.push(line);
    byCategory.set(line.category, got);
  }

  let i = 0;
  const sections = [...byCategory.entries()]
    .map(([category, rows]) => {
      const items = rows
        .map((r) => {
          const id = i++;
          const label = r.choice ? `${esc(r.name)} <span class="ch">${esc(r.choice)}</span>` : esc(r.name);
          const note = r.description ? `<p class="note">${esc(r.description)}</p>` : '';
          // A PHOTOGRAPH WHERE THERE IS ONE, AND A PLAIN ROW WHERE THERE IS
          // NOT. Nobody needs a picture of potato chips, and every photo on
          // the page is weight on a phone paying for its data - so the
          // kitchen photographs the dishes worth showing and the rest stay
          // as they are. `loading="lazy"` keeps the ones further down the
          // page off the wire until somebody scrolls to them.
          const shot = photoFor(r.sku);
          const photo = shot
            ? `<img class="shot" src="${esc(shot)}" alt="" loading="lazy" decoding="async" width="72" height="72">`
            : '';
          return `      <li class="dish${shot ? ' with-shot' : ''}" data-i="${id}">
        ${photo}
        <div class="dish-head">
          <span class="dish-name">${label}</span>
          <span class="dots" aria-hidden="true"></span>
          <span class="dish-price">${esc(money(r.price))}</span>
        </div>
        ${note}
        <div class="pick no-print">
          <button type="button" class="step less" data-i="${id}" aria-label="${esc(t('page_one_fewer', lang, { dish: r.words }))}">&minus;</button>
          <span class="qty" id="q${id}">0</span>
          <button type="button" class="step more" data-i="${id}" aria-label="${esc(t('page_one_more', lang, { dish: r.words }))}">+</button>
        </div>
      </li>`;
        })
        .join('\n');
      return `    <h2>${esc(category)}</h2>\n    <ul class="menu">\n${items}\n    </ul>`;
    })
    .join('\n\n');

  const ask = askAbout.length
    ? `    <h2>${esc(t('page_ask_about', lang))}</h2>\n    <ul class="menu">\n` +
      askAbout
        .map(
          (d) =>
            `      <li class="dish"><div class="dish-head"><span class="dish-name">${esc(d.name)}</span>` +
            `<span class="dots" aria-hidden="true"></span>` +
            `<span class="dish-price muted">${esc(t('page_message_us', lang))}</span></div></li>`,
        )
        .join('\n') +
      `\n    </ul>`
    : '';

  const data = lines.map((l) => ({ w: l.words, p: l.price }));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(outlet.name)} — ${esc(t('page_order_title', lang))}</title>
<style>
  :root { --ink:#1a1512; --soft:#6b5d52; --rule:#d9cec2; --paper:#fbf7f1; --accent:#8c3b1e; --go:#1f7a3d; }
  * { box-sizing:border-box; }
  body { margin:0; padding:2rem 1.25rem 7rem; background:var(--paper); color:var(--ink);
    font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif; line-height:1.5; }
  .sheet { max-width:34rem; margin:0 auto; }
  .tongues { margin:0 0 1.25rem; font-size:.85rem; color:var(--soft); }
  .tongues a { color:var(--soft); text-decoration:none; border-bottom:1px solid var(--rule); }
  .tongues a:hover { color:var(--ink); }
  .tongues strong { color:var(--ink); font-weight:600; }
  @media print { .tongues { display:none; } }
  .elsewhere { margin:0 0 1rem; font-size:.9rem; }
  .elsewhere a { color:var(--soft); text-decoration:none; border-bottom:1px solid var(--rule); }
  .elsewhere a:hover { color:var(--ink); }
  @media print { .elsewhere { display:none; } }
  header { text-align:center; border-bottom:2px solid var(--ink); padding-bottom:1.25rem; }
  h1 { margin:0; font-size:clamp(2rem,7vw,2.9rem); line-height:1.1; letter-spacing:-.01em; }
  .trade { margin:.5rem 0 0; color:var(--soft); font-size:.95rem; font-style:italic; }
  .where { margin:.75rem 0 0; font-family:system-ui,sans-serif; font-size:.8rem;
    letter-spacing:.08em; text-transform:uppercase; color:var(--soft); }
  h2 { margin:2rem 0 .5rem; font-size:.85rem; letter-spacing:.18em; text-transform:uppercase;
    font-family:system-ui,sans-serif; color:var(--accent); }
  ul.menu { list-style:none; margin:0; padding:0; }
  .dish { padding:.7rem 0; border-bottom:1px solid var(--rule); break-inside:avoid; }
  /* A DISH WITH A PHOTOGRAPH lays out as a row: the picture on the left,
     everything that was already there to the right of it, unchanged. A
     dish without one is untouched, so a menu with four photographs on it
     does not look like a menu that is missing fifty-three. */
  .dish.with-shot { display:grid; grid-template-columns:72px 1fr; gap:.75rem; align-items:start; }
  .dish.with-shot .dish-head, .dish.with-shot .note, .dish.with-shot .pick { grid-column:2; }
  .shot { grid-row:1 / span 3; width:72px; height:72px; object-fit:cover; border-radius:8px;
          background:var(--rule); }
  .dish:last-child { border-bottom:none; }
  .dish-head { display:flex; align-items:baseline; gap:.5rem; }
  .dish-name { font-size:1.1rem; }
  .ch { font-size:.82rem; color:var(--soft); font-style:italic; margin-left:.3rem; }
  .dots { flex:1 1 auto; min-width:1.5rem; border-bottom:1px dotted var(--rule); transform:translateY(-.25rem); }
  .dish-price { font-variant-numeric:tabular-nums; font-weight:600; white-space:nowrap; font-size:1.1rem; }
  .muted { color:var(--soft); font-weight:400; font-size:.9rem; font-style:italic; }
  .note { margin:.15rem 0 0; font-size:.85rem; color:var(--soft); }
  .pick { display:flex; align-items:center; gap:.6rem; margin-top:.5rem; }
  .step { width:2.4rem; height:2.4rem; border-radius:50%; border:1px solid var(--rule); background:#fff;
    color:var(--ink); font-size:1.3rem; line-height:1; cursor:pointer; font-family:system-ui,sans-serif; }
  .step:disabled { opacity:.35; cursor:default; }
  .qty { min-width:1.6rem; text-align:center; font-variant-numeric:tabular-nums; font-weight:600; font-size:1.1rem; }
  .dish.on { background:#f4ece1; margin:0 -.6rem; padding-left:.6rem; padding-right:.6rem; border-radius:6px; }
  .bar { position:fixed; left:0; right:0; bottom:0; background:#fff; border-top:1px solid var(--rule);
    padding:.85rem 1.25rem calc(.85rem + env(safe-area-inset-bottom)); box-shadow:0 -6px 20px rgba(26,21,18,.08); }
  .bar-in { max-width:34rem; margin:0 auto; display:flex; align-items:center; gap:1rem; }
  .tally { flex:1 1 auto; font-family:system-ui,sans-serif; font-size:.9rem; color:var(--soft); }
  .tally strong { display:block; font-size:1.25rem; color:var(--ink); font-variant-numeric:tabular-nums; }
  .send { flex:0 0 auto; background:var(--go); color:#fff; border:none; border-radius:999px; padding:.85rem 1.5rem;
    font-size:1rem; font-weight:600; font-family:system-ui,sans-serif; text-decoration:none; }
  /* Inside the bar now, above the send row. */
  .usual { max-width:34rem; margin:0 auto .7rem; display:flex; align-items:flex-start; gap:.6rem;
           font-size:.95rem; cursor:pointer; padding-bottom:.7rem;
           border-bottom:1px solid var(--rule); }
  .usual input { width:1.15rem; height:1.15rem; margin-top:.1rem; accent-color:var(--go); flex:0 0 auto; }
  .usual small { display:block; font-size:.78rem; color:var(--soft); margin-top:.1rem; }
  .copy { flex:0 0 auto; background:none; border:1.5px solid var(--soft); color:var(--soft);
    border-radius:999px; padding:.8rem 1rem; font-size:.85rem; font-family:system-ui,sans-serif;
    cursor:pointer; }
  .copied { position:fixed; left:50%; bottom:5.5rem; transform:translateX(-50%); background:var(--ink);
    color:#fff; padding:.7rem 1.1rem; border-radius:999px; font-size:.9rem;
    font-family:system-ui,sans-serif; max-width:90vw; text-align:center; }
  .order { margin-top:2.5rem; padding-top:1.75rem; border-top:2px solid var(--ink); text-align:center; break-inside:avoid; }
  .order svg { width:170px; height:auto; max-width:100%; }
  .say { margin:.5rem auto 0; max-width:24rem; }
  footer { margin-top:2rem; color:var(--soft); font-size:.85rem; font-family:system-ui,sans-serif;
    text-align:center; line-height:1.7; }
  /* A CODE YOU CANNOT SCAN WITH THE SCREEN SHOWING IT.
     Every way to this page arrives through WhatsApp already - the link in
     the chat, the card of kitchens, or the sticker on the counter - so on a
     phone "or just message us" is advice the reader has already taken, and
     the code is one they physically cannot use. It sat three inches above
     the footer, lengthening the page exactly where somebody is deciding
     whether to order.
     It stays on a big screen, where a laptop reader's phone can scan it,
     and it stays in PRINT, which is what it was drawn for: a menu on
     Fatima's counter is how a person standing there starts a chat. Hence
     "screen and" - a narrow printout must not lose it. */
  @media screen and (max-width: 700px) { .on-a-big-screen { display:none; } }

  /* TWO COLUMNS WHERE THERE IS ROOM FOR TWO, and never otherwise.
     A 57-dish menu in one 34rem column is a very long scroll on a laptop
     while two thirds of the screen sit empty. The threshold is deliberately
     high: 940px is wider than any phone held upright and wider than most
     held sideways, so a customer on a phone keeps the single column the
     rest of this page was built around. A dish is already marked
     break-inside:avoid, so none is split down the middle, and each section
     keeps its own heading across the full width rather than being cut in
     half by a column boundary. */
  @media screen and (min-width: 940px) {
    .sheet, .bar-in, .usual { max-width:56rem; }
    ul.menu { display:grid; grid-template-columns:1fr 1fr; column-gap:2.5rem; }

    /* A line down the middle, so the eye knows which column it is in.
       IT TOUCHES NOTHING. Drawn as its own mark in the empty gap between
       the columns, not as an edge of the dish: a dish's underline stops
       at the edge of its own column, 1.25rem short of the line on either
       side, so the two never meet and the page gets no ladder of little
       crossings down its middle. (Done first by widening the right-hand
       dish into the gap to carry a left border, which dragged its
       underline out with it and ran it into the line at every row.)

       It still hangs on the right-hand dishes, so it stops where they do:
       in a section with an odd number, the last dish sits alone on the
       left and no line is drawn beside the empty half. Consecutive
       segments meet exactly, top to bottom, so it reads as one unbroken
       line rather than a column of dashes. */
    ul.menu > .dish:nth-child(even) { position:relative; }
    ul.menu > .dish:nth-child(even)::before {
      content:''; position:absolute; top:0; bottom:0; left:-1.25rem;
      width:1px; background:var(--rule);
    }

    /* The bottom rule belongs to the row, not to the last dish. In one
       column the last dish IS the last row, so dropping its underline was
       enough. In two, an even-numbered section leaves the left-hand dish
       of the final row still underlined while its neighbour is not. */
    ul.menu > .dish:nth-last-child(2):nth-child(odd) { border-bottom:none; }
  }

  @media print {
    body { background:#fff; padding:0; font-size:11pt; }
    .no-print, .bar { display:none !important; }
    .dish.on { background:none; margin:0; padding:0.7rem 0; }
    @page { margin:16mm; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <!-- THE WAY BACK TO THE OTHER KITCHENS.
         Patrice: from here a customer should be able to get to All
         Kitchens. Without it this page is a dead end - the only road to
         another kitchen was back to WhatsApp to type one.
         ABOVE THE MENU, NOT BELOW IT. The page keeps nothing: quantities
         typed here live in the page and nowhere else, so a link near the
         order button is a link that can cost somebody the order they just
         built. At the top it is read before anything is built, which is
         also when somebody on the wrong menu wants it.
         Small and quiet, and it does not print: on paper there is no
         page to go back to. -->
    ${baseUrl ? `<p class="elsewhere"><a href="${esc(inLanguage(`${baseUrl.replace(/\/+$/u, '')}/menu`, lang))}">\u2190 ${esc(t('page_all_kitchens', lang))}</a></p>` : ''}
${baseUrl ? languageRow(`${baseUrl.replace(/\/+$/u, '')}/menu/${outlet.code}`, lang) : ''}
    <header>
      <h1>${esc(outlet.name)}</h1>
      ${outlet.cuisine ? `<p class="trade">${esc(outlet.cuisine)}</p>` : ''}
      ${outlet.pickupAddress ? `<p class="where">${esc(outlet.pickupAddress)}</p>` : ''}
    </header>

${sections}

${ask}

    <section class="order on-a-big-screen">
      <h2>${esc(t('page_take_menu', lang))}</h2>
      ${qr}
      <p class="say">${esc(t('page_scan', lang))}</p>
      <p class="say">${esc(t('page_or_whatsapp', lang))}<br>
        <strong>&ldquo;${esc(sentence)}&rdquo;</strong></p>
    </section>

    <footer>
      ${esc(t('page_prices_food', lang))}
    </footer>
  </div>

  <div class="bar no-print" id="bar" hidden>
    ${
      // IT RIDES WITH THE BUTTON IT BELONGS TO.
      //
      // It used to sit in the page, above the footer. The order bar is
      // FIXED to the bottom of the screen from the moment a first dish is
      // added, so a customer could choose two dishes and send them without
      // ever scrolling to the end of the menu - and never see this at all.
      // At the bottom of a page it was not merely low down, it was
      // skippable.
      //
      // The top of the page was the other candidate and is worse: it asks
      // "deliver to my usual address?" of somebody who has not chosen a
      // dish, about an order that does not exist. Here the question arrives
      // at the moment the order becomes real, and cannot be missed, because
      // it is attached to the thing they are about to press.
      knownBefore
        ? `<label class="usual" id="usual-wrap">
      <input type="checkbox" id="usual" checked>
      <span>${esc(t('page_usual', lang))}<small>${esc(t('page_usual_small', lang))}</small></span>
    </label>`
        : ''
    }
    <div class="bar-in">
      <div class="tally"><span id="count">0</span><strong id="total">$0</strong></div>
      <a class="send" id="send" href="#">${esc(t('page_order_wa', lang))}</a>
      <button class="copy" id="copy" type="button" title="${esc(t('page_copy_title', lang))}">${esc(t('page_copy', lang))}</button>
    </div>
  </div>

<script>
  var LINES = ${JSON.stringify(data)};
  var SENTENCE = ${JSON.stringify(sentence)};
  var ORDERING = ${JSON.stringify(ordering)};
  var NUMBER = ${JSON.stringify(String(waNumber ?? ''))};
  var MOST = 20;
  var qty = LINES.map(function () { return 0; });

  function sentenceNow() {
    var parts = [];
    for (var i = 0; i < LINES.length; i++) if (qty[i] > 0) parts.push(qty[i] + 'x ' + LINES[i].w);
    // Nothing chosen is a request to SEE the menu, and keeps the sticker's
    // words. Something chosen is an order, and says so.
    var said = parts.length ? ORDERING + ' ' + parts.join(', ') : SENTENCE;
    // PLAIN WORDS, NOT A CODE. The customer sees this in their own sent
    // message, so it has to read like something a person would write. A
    // token would work for the base and look like a bug to them.
    var box = document.getElementById('usual');
    if (box && box.checked) said += '. ${USUAL_ADDRESS_CLAUSE}';
    return said;
  }

  function draw() {
    var n = 0, total = 0;
    for (var i = 0; i < LINES.length; i++) {
      n += qty[i];
      total += qty[i] * LINES[i].p;
      var cell = document.getElementById('q' + i);
      if (!cell) continue;
      cell.textContent = qty[i];
      var li = document.querySelector('.dish[data-i="' + i + '"]');
      li.classList.toggle('on', qty[i] > 0);
      li.querySelector('.less').disabled = qty[i] === 0;
    }
    document.getElementById('count').textContent = n + (n === 1 ? ' item' : ' items');
    document.getElementById('total').textContent = '$' + total.toLocaleString('en-US');
    document.getElementById('bar').hidden = n === 0;
    document.getElementById('send').href =
      'https://wa.me/' + NUMBER + '?text=' + encodeURIComponent(sentenceNow());
  }

  // A SECOND WAY OUT, FOR WHEN THE FIRST ONE DOES NOTHING.
  //
  // This page is opened from WhatsApp and its whole job is to hand the order
  // BACK to WhatsApp, through a wa.me link. Measured on a real phone: the
  // menu button opens the page INSIDE WhatsApp's own browser, so that link
  // is WhatsApp being sent into itself - and Meta's own notes say the in-app
  // browser is coming for every interactive message, so the plain link in
  // the chat will land there too before long.
  //
  // Where a wa.me link does nothing in an embedded browser, an order built
  // dish by dish is stuck on the page, and a stuck order is a lost sale. So
  // the words can be copied and pasted into the chat instead. The clipboard
  // API is not there in every embedded browser either, hence the textarea
  // underneath it: one of the two always works.
  document.getElementById('copy').addEventListener('click', function () {
    var words = sentenceNow();
    function told() {
      var note = document.createElement('div');
      note.className = 'copied';
      note.textContent = ${JSON.stringify(t('page_copied', lang))};
      document.body.appendChild(note);
      setTimeout(function () { note.remove(); }, 3200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(words).then(told, function () { oldWay(words, told); });
    } else {
      oldWay(words, told);
    }
  });

  function oldWay(words, told) {
    var box = document.createElement('textarea');
    box.value = words;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, words.length);
    var done = false;
    try { done = document.execCommand('copy'); } catch (err) { done = false; }
    box.remove();
    if (done) told();
    // AND IF EVEN THAT FAILS, THE WORDS ARE PUT ON SCREEN TO BE READ. Nobody
    // is left with an order they cannot send and no idea what it said.
    else window.prompt(${JSON.stringify(t('page_copy_prompt', lang))}, words);
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.step') : null;
    if (!b) return;
    var i = Number(b.dataset.i);
    if (b.classList.contains('more')) qty[i] = Math.min(qty[i] + 1, MOST);
    else qty[i] = Math.max(qty[i] - 1, 0);
    draw();
  });

  draw();
</script>
</body>
</html>
`;
}

/**
 * The shelves kitchens stand on, in the order a customer reads them.
 *
 * A SHORT FIXED LIST, not free text. Two kitchens filed as "Roti & Curry" and
 * "roti and curry" are two headings with one kitchen each, which is a worse
 * page than no headings at all. The CSV is matched against this list, loosely
 * enough that case and an ampersand do not matter, and anything it does not
 * recognise falls to the end under its own heading rather than being dropped
 * - a kitchen nobody has filed still has to be orderable.
 */
export const KITCHEN_SHELVES = [
  'Guyanese home cooking',
  'Roti and curry',
  'Chinese and chowmein',
  // The sixth shelf, added for Back Yard Barbecue & Grill. A grill with an
  // $11,500 seafood platter is not "Snacks and fast food", and filing it
  // there to avoid a new heading would put it where nobody looking for a
  // steak would read. Checked against flattenShelf, as the note below that
  // function asks: it collapses to "barbecueandgrill", which collides with
  // none of the other five.
  'Barbecue and grill',
  'Bakery and sweets',
  'Snacks and fast food',
] as const;

const UNFILED = 'More kitchens';

/**
 * The row that lets a reader change the language of the page.
 *
 * A LINK THE CHAT SENDS KNOWS THE LANGUAGE. A code printed on a counter
 * does not, and neither does one somebody forwarded, so without this row a
 * Spanish speaker who scanned a sticker would be stuck on an English page
 * with no way off it.
 *
 * Each language in its OWN name - "Espanol", not "Spanish" - because the
 * person who needs the row is by definition not reading the language the
 * page is in. The one being read is marked and not a link.
 *
 * It does not print: a sheet of paper has one language, the one it was
 * printed in.
 */
function languageRow(here: string, lang: Language): string {
  const tongues: [Language, string][] = [
    ['en', 'English'],
    ['es', 'Espa\u00f1ol'],
    ['pt', 'Portugu\u00eas'],
    ['zh', '\u4e2d\u6587'],
  ];
  const links = tongues
    .map(([code, name]) =>
      code === lang
        ? `<strong>${esc(name)}</strong>`
        : `<a href="${esc(inLanguage(here, code))}">${esc(name)}</a>`,
    )
    .join(' \u00b7 ');
  return `    <p class="tongues">${links}</p>`;
}

const SHELF_KEYS: Record<string, string> = {
  'Guyanese home cooking': 'shelf_home_cooking',
  'Roti and curry': 'shelf_roti_curry',
  'Chinese and chowmein': 'shelf_chinese',
  'Barbecue and grill': 'shelf_barbecue',
  'Bakery and sweets': 'shelf_bakery',
  'Snacks and fast food': 'shelf_snacks',
  'More kitchens': 'shelf_more',
};

/**
 * A shelf heading in the reader's language, or exactly as written.
 *
 * The six shelves and the catch-all are the shop's own filing, so they are
 * translated. Anything else came out of a spreadsheet somebody else keeps
 * and is printed untouched - a heading invented tomorrow still reads, in
 * whatever language it was typed, rather than vanishing.
 */
function shelfHeading(shelf: string, lang: Language): string {
  const key = SHELF_KEYS[shelf];
  return key ? t(key, lang) : shelf;
}

/**
 * Loose enough that case, "&", punctuation AND SPACING do not make a second shelf.
 *
 * Spacing is in that list because of chow mein. Somebody filing a kitchen
 * writes "Chinese & Chow Mein"; the shelf is spelled "Chinese and chowmein";
 * and a matcher that only forgave the ampersand would have made two headings
 * with one kitchen under each - the exact failure the fixed list exists to
 * prevent. So the comparison throws away everything that is not a letter or a
 * digit. The five shelves stay distinct under that treatment; a sixth added
 * one day should be checked against it.
 */
function flattenShelf(x: string): string {
  return x.toLowerCase().replace(/&/gu, 'and').replace(/[^a-z0-9]+/gu, '');
}

function sameShelf(a: string, b: string): boolean {
  return flattenShelf(a) === flattenShelf(b);
}

export function shelfFor(outlet: Pick<Outlet, 'category'>): string {
  const said = String(outlet.category ?? '').trim();
  if (said === '') return UNFILED;
  return KITCHEN_SHELVES.find((s) => sameShelf(s, said)) ?? said;
}

/**
 * What a kitchen says about itself, with the heading above it not said twice.
 *
 * Fatima's cuisine reads "Guyanese home cooking: soups, stews, cook-up and
 * chowmein", and she stands under the heading GUYANESE HOME COOKING. Printed
 * whole, the customer reads the same four words twice and learns nothing from
 * the second time; the dishes after the colon are the part worth the line. So
 * a description that merely restates its own shelf loses that prefix - and a
 * description that IS only its shelf, with nothing after, is dropped rather
 * than left as an empty line.
 */
function saysBeyondTheShelf(cuisine: string, shelf: string): string {
  const said = cuisine.trim();
  const flat = flattenShelf;
  const head = flat(shelf);
  if (flat(said) === head) return '';
  // Only a leading repeat, and only when a separator follows it: "home cooking
  // for the family" must keep every word it has.
  const cut = said.replace(/^(.*?)\s*[:\u2014\u2013-]\s*/u, (whole, front: string) =>
    flat(front) === head ? '' : whole);
  const out = cut.trim();
  return out === '' ? '' : out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * Every kitchen, under its shelf, each one through to its own menu.
 *
 * CLOSED KITCHENS ARE SHOWN, GREYED AND WITHOUT A LINK. A customer who knows
 * a place and cannot find it on the page concludes the shop does not carry
 * it; greyed out, they learn it exists and will be back. What is never shown
 * is a link to a page that cannot take their order.
 */
export function kitchensPageHtml(
  outlets: Outlet[],
  baseUrl = config.publicBaseUrl,
  // See menuPageHtml for why the page answers in four languages and what
  // is deliberately left in the kitchen's own words.
  lang: Language = 'en',
): string {
  const kitchens = outlets.filter((o) => o.kind === 'restaurant');
  const shelves: { shelf: string; on: Outlet[] }[] = [];
  for (const name of [...KITCHEN_SHELVES, UNFILED]) {
    const on = kitchens.filter((o) => shelfFor(o) === name);
    if (on.length > 0) shelves.push({ shelf: name, on });
  }
  // A shelf nobody chose from the list, filed by hand, still gets a heading.
  for (const o of kitchens) {
    const mine = shelfFor(o);
    if (!shelves.some((s) => s.shelf === mine)) {
      shelves.push({ shelf: mine, on: kitchens.filter((k) => shelfFor(k) === mine) });
    }
  }

  const rows = shelves
    .map(({ shelf, on }) => {
      const lines = on
        .map((o) => {
          const link = menuLinkFor(o, baseUrl);
          const where = o.pickupAddress.split(',')[0]?.trim() ?? '';
          // THREE STATES, AND THEY SAY DIFFERENT THINGS.
          //
          // Cooking: its dishes, its district, and a link into its menu.
          //
          // Coming soon: its dishes and its district, because that is what
          // the row is for, but a word instead of a link. It has never
          // cooked here, so "Closed" would be a lie about a kitchen that was
          // never open.
          //
          // Switched off: it cooked yesterday and may cook tomorrow, so it
          // says so, and its dishes are not advertised while nobody can
          // have them.
          const soon = Boolean(o.comingSoon);
          const dishes = [esc(saysBeyondTheShelf(o.cuisine, shelf)), esc(where)]
            .filter(Boolean)
            .join(' · ');
          const says = soon
            ? dishes
            : o.active
              ? dishes
              : t('page_not_taking', lang);
          const open = Boolean(o.active && !soon && link);
          const tag = open
            ? `<a class="go" href="${esc(link ?? '')}">${esc(t('page_view_menu', lang))}</a>`
            : soon
              ? `<span class="shut">${esc(t('page_coming_soon', lang))}</span>`
              : `<span class="shut">${esc(t('page_closed', lang))}</span>`;
          // AN ACTION GOES UNDER THE KITCHEN; A STATUS STAYS IN THE CORNER.
          //
          // "View menu" is the only way into a kitchen, and on a phone a
          // pill squeezed beside a name that wraps onto two lines is a
          // small target for the most important tap on the page. Under the
          // description it has the full width of the card.
          //
          // "Coming soon" and "Closed" stay small and quiet where they are,
          // and that difference is deliberate: a status drawn like a
          // full-width button invites the tap it cannot honour.
          return open
            ? `      <div class="k down">
        <div class="who"><div class="nm">${esc(o.name)}</div><div class="says">${says}</div></div>
        ${tag}
      </div>`
            : `      <div class="k${soon ? ' soon' : ' off'}">
        <div class="who"><div class="nm">${esc(o.name)}</div><div class="says">${says}</div></div>
        ${tag}
      </div>`;
        })
        .join('\n');
      return `    <h2>${esc(shelfHeading(shelf, lang))}</h2>\n    <div class="ks">\n${lines}\n    </div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t('page_kitchens_today', lang))}</title>
<style>
  :root { --ink:#1a1512; --soft:#6b5d52; --rule:#d9cec2; --paper:#fbf7f1; --accent:#8c3b1e; --go:#1f7a3d; }
  * { box-sizing:border-box; }
  body { margin:0; padding:2rem 1.25rem 3rem; background:var(--paper); color:var(--ink);
    font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif; line-height:1.5; }
  .page { max-width:34rem; margin:0 auto; }
  .tongues { margin:0 0 1.25rem; font-size:.85rem; color:var(--soft); }
  .tongues a { color:var(--soft); text-decoration:none; border-bottom:1px solid var(--rule); }
  .tongues a:hover { color:var(--ink); }
  .tongues strong { color:var(--ink); font-weight:600; }
  @media print { .tongues { display:none; } }
  header { text-align:center; border-bottom:2px solid var(--ink); padding-bottom:1.1rem; }
  h1 { margin:0; font-size:clamp(1.8rem,6vw,2.4rem); line-height:1.1; }
  .where { margin:.75rem 0 0; font-family:system-ui,sans-serif; font-size:.8rem;
    letter-spacing:.08em; text-transform:uppercase; color:var(--soft); }
  h2 { margin:2rem 0 .5rem; font-size:.85rem; letter-spacing:.18em; text-transform:uppercase;
    font-family:system-ui,sans-serif; color:var(--accent); }
  .k { display:flex; align-items:flex-start; gap:1rem; padding:.85rem 0;
    border-top:1px solid var(--rule); }
  .k.off { opacity:.55; }
  .k.soon { opacity:.8; }
  /* The open kitchens: the link drops under the name and takes the width. */
  .k.down { display:block; }
  .k.down .who { margin-bottom:.6rem; }
  /* At least 44px tall. The argument for moving it under the name was the
     size of the target; a pill the same height as before would have moved
     it and won nothing. */
  .k.down .go { display:inline-block; padding:.75rem 1.4rem; font-size:.9rem; }
  .who { flex:1 1 auto; min-width:0; }
  .nm { font-size:1.15rem; }
  .says { font-size:.85rem; color:var(--soft); }
  .go { flex:0 0 auto; font-family:system-ui,sans-serif; font-size:.8rem; color:var(--go);
    border:1px solid var(--go); border-radius:999px; padding:.45rem .9rem; text-decoration:none; }
  .shut { flex:0 0 auto; font-family:system-ui,sans-serif; font-size:.8rem; color:var(--soft);
    border:1px solid var(--rule); border-radius:999px; padding:.45rem .9rem; }
  /* TWO COLUMNS WHERE THERE IS ROOM FOR TWO, and never otherwise. The
     same rule, the same threshold and the same line as a kitchen's own
     menu page - a customer moving between the two pages should not find
     the layout changing under them.

     940px is wider than any phone held upright and wider than most held
     sideways, so a phone keeps the single column this page was built
     around. The heading sits outside the group, so a shelf keeps its
     name across the full width rather than being cut in half by a column
     boundary. */
  @media screen and (min-width: 940px) {
    .page { max-width:56rem; }
    .ks { display:grid; grid-template-columns:1fr 1fr; column-gap:2.5rem; }

    /* A line down the middle, so the eye knows which column it is in. IT
       TOUCHES NOTHING: drawn as its own mark in the empty gap, not as an
       edge of a kitchen, so the rules above each kitchen stop 1.25rem
       short of it on either side and the page gets no ladder of little
       crossings down its middle.

       It hangs on the right-hand kitchens, so it stops where they do: a
       shelf with an odd number leaves the last kitchen alone on the left
       and no line is drawn beside the empty half. */
    .ks > .k:nth-child(even) { position:relative; }
    .ks > .k:nth-child(even)::before {
      content:''; position:absolute; top:0; bottom:0; left:-1.25rem;
      width:1px; background:var(--rule);
    }
  }

  footer { margin-top:2rem; padding-top:1.5rem; border-top:1px solid var(--rule);
    color:var(--soft); font-size:.85rem; font-family:system-ui,sans-serif;
    text-align:center; line-height:1.7; }
</style>
</head><body>
  <div class="page">
${baseUrl ? languageRow(`${String(baseUrl).replace(/\/+$/u, '')}/menu`, lang) : ''}
    <header>
      <h1>Next Minute Delivery</h1>
      <p class="where">${esc(t('page_kitchens_today', lang))}</p>
    </header>
${rows}
    <footer>
      ${esc(t('page_tap_kitchen', lang))}
    </footer>
  </div>
</body></html>`;
}
