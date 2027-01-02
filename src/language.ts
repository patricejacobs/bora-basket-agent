/**
 * The customer's own language, for the messages the model does not write.
 *
 * The conversation itself has always been multilingual — the agent is told to
 * match the customer's language and does. What was not were the fixed
 * messages: the welcome, the four services, and every status notification.
 * They are deliberately fixed so they read identically every time and cannot
 * drift, which is right, and meant a customer could order entirely in Spanish
 * and be thanked in English.
 *
 * So the fixed messages are written out once per language rather than
 * translated at send time. A translation produced on the fly costs a call per
 * message, adds latency to a notification, and — the part that matters — would
 * put text in front of a customer that nobody at the shop can read. A wrong
 * price or a garbled cancellation reason would go out unreviewed.
 */

import { edged } from './word-edge.ts';

export const LANGUAGES = ['en', 'es', 'pt', 'zh'] as const;
export type Language = (typeof LANGUAGES)[number];

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

/* ------------------------------------------------------------- detection */

/**
 * Words that give a language away, chosen for being unambiguous.
 *
 * Spanish and Portuguese share most of a vocabulary, so the markers here are
 * the ones that differ: `quiero` against `quero`, `gracias` against
 * `obrigado`. Words both share — `por favor` — are deliberately absent,
 * because a wrong guess is worse than no guess: it would answer a Brazilian in
 * Spanish with perfect confidence.
 */
const MARKERS: [Language, RegExp][] = [
  // Portuguese first: its markers are the more distinctive of the pair, and a
  // Portuguese sentence is more likely to contain a Spanish-looking word than
  // the other way round.
  [
    'pt',
    // EDGED, NOT BOUNDED, or the accented spellings are dead: `você`, `olá`
    // and `até` could never match, because `\b` is ASCII and an accent is not
    // a word character to it. A Portuguese customer opening with "olá" was
    // not read as Portuguese by the very word that is there to read it.
    new RegExp(`${edged('não|nao|obrigado|obrigada|você|voce|bom dia|boa tarde|boa noite|quero|quanto custa|olá|ola|até|pequeno-almoço|preciso de|onde está|onde esta|tudo bem|o meu pedido|por gentileza').source}|[ãõ]`, 'iu'),
  ],
  [
    'es',
    // Same fault, same fix: `cuánto`, `dónde`, `donde está` and `buenos días`
    // all ended on or carried an accent, and went unread.
    new RegExp(`${edged('hola|gracias|quiero|cuánto|cuanto cuesta|dónde|donde está|donde esta|buenos días|buenos dias|buenas tardes|buenas noches|usted|necesito|quisiera|pedido para|mi pedido|qué tal|que tal|por favor envíe').source}|[ñ¿¡]`, 'iu'),
  ],
  // English last, and detected rather than assumed.
  //
  // It had no markers at all: English was the absence of the others, which
  // returns null, and null never updates the stored language because a one-word
  // reply must not reset somebody who has been writing Portuguese all along.
  //
  // The two rules together were a trap. One "gracias" from an English speaker
  // latched the account to Spanish, and nothing they wrote afterwards could
  // ever unlatch it, because English was unsayable. Their order confirmations,
  // delivery codes and receipts went out in Spanish for good, while the agent's
  // own replies followed the English they were actually writing - so the
  // conversation came back in two languages and only the fixed half was wrong.
  //
  // Checked after the others on purpose, exactly as Portuguese is checked
  // before Spanish: a Spanish sentence carrying one English word is still
  // Spanish, and matches above before it reaches here.
  [
    'en',
    /\b(the|and|is|are|was|you|your|please|thanks|thank you|i want|i need|i would|how much|where|what|when|good morning|good afternoon|good evening|hello|order|delivery|deliver|send|have|can)\b/i,
  ],
];

/** Han characters. Unambiguous in a way no word list can be. */
const HAN = /[㐀-䶿一-鿿豈-﫿]/;

/**
 * The language a message is written in, or null when nothing gives it away.
 *
 * Null rather than a guess of English: "ok" and "👍" are not evidence of
 * anything, and a customer who has been writing Spanish should not be reset to
 * English by a one-word reply.
 */
export function detectLanguage(text: string): Language | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (HAN.test(trimmed)) return 'zh';

  for (const [language, pattern] of MARKERS) {
    if (pattern.test(trimmed)) return language;
  }
  return null;
}

/** What to tell the agent, so its own replies match the fixed messages. */
export const LANGUAGE_NAME: Record<Language, string> = {
  en: 'English',
  es: 'Spanish',
  pt: 'Portuguese',
  zh: 'Chinese',
};

/* ---------------------------------------------------------- translations */

type Dictionary = Record<string, string>;

/**
 * Every fixed message a customer can receive, in each language.
 *
 * `{name}`, `{store}`, `{order}`, `{total}`, `{outlet}` and `{reason}` are
 * filled in at send time. Keeping the placeholders identical across languages
 * is what lets one call site serve all four.
 */
const chr10 = String.fromCharCode(10);

const STRINGS: Record<Language, Dictionary> = {
  en: {
    welcome: 'Welcome to {store}! 👋',
    welcome_back: 'Welcome back to {store}, {name}! 👋',
    how_can_we_help: 'What can we help you with today?',
    reply_with_number: 'Just reply with the number.',
    kitchens_page: '\uD83C\uDF7D\uFE0F *All kitchens* \u2014 see them all on one page:{nl}{link}',

    service_taxi: 'Taxi',
    service_grocery: 'Grocery shopping',
    service_restaurant: 'Restaurant ordering',
    service_parcel: 'Parcel delivery',
    service_other: 'Other',
    here_at: "📍 You're at *{place}*.",
    named_a_place:
      "📍 *{place}* — got it. I cannot tell yet whether you want a car there, food, shopping, or something sent.",
    menu_did_not_catch:
      "I did not catch which of these that is for — tell me the number and I will take it from there.",
    here_car_only: '🚕 A car from here, then.',
    here_which: 'Do you want a car from here, or something collected from here and delivered?',
    here_taxi_btn: 'Taxi',
    here_delivery_btn: 'Delivery',

    confirmed: "Thanks {name} — order {order} is confirmed. We'll let you know when it's on the way.",
    on_the_way:
      '{name}, your order {order} is on its way 🛵\nTotal {total}, payable to the delivery associate.',
    delivered: 'Order {order} delivered.',
    // The thanks, split out of the three lines above so each kind of order can
    // be thanked for what the customer actually did. "Shopping" is only true
    // of a grocery order, and nothing was bought at all on a parcel job.
    thanks_grocery: 'Thank you for shopping with us!',
    // One thanks for everything the shop carries, in the shop's own name.
    // A kitchen's food is the kitchen's; the delivery is the shop's, and the
    // shop is who the customer is talking to.
    thanks_store: 'Thank you for choosing {store}!',

    // The receipt, printed above the three lines of thanks. Labels only - the
    // figures and the item lines are built from the order itself.
    receipt_title: 'Receipt',
    receipt_goods: 'Goods',
    receipt_delivery: 'Delivery',
    receipt_total: 'Total',
    receipt_paid_cash: 'paid in cash',
    receipt_paid_card: 'paid by card',
    // A parcel bought nothing, and its fee was handed over at the uplift by
    // the person who sent it - so neither the goods line nor "paid at the
    // door" is true of one.
    receipt_parcel_fee: 'Delivery fee',
    receipt_paid_at_pickup: 'paid at pickup',
    pin_elsewhere: 'Not where you are now? Drag the map, or search for the place, before you send it.',
    returned_wrong_code: 'Parcel {order} is coming back to you — the delivery code {name} gave did not match, so the delivery associate did not hand it over. Check with {name} that they had the code you passed on. The fee covers the trip, which was made, so it is not refunded.',
    parcel_on_the_way: 'Parcel {order} has been collected and is on its way to {name}.',
    // A taxi quotes no figure anywhere. The shop never priced the trip — the
    // chauffeur and the passenger agree it between them — so every line here is
    // written to say what is happening without naming money the shop does
    // not know. "Total $0" was the alternative, and it was a lie.
    taxi_confirmed: 'Thanks {name} — your chauffeur is on the way to collect you. Trip {order}. 🚕',
    fare_quote:
      '🚕 *{from}* to *{to}* is *{fare}*, payable to the chauffeur.{nl}Waiting after pickup is charged separately.',
    fare_quote_unpriced:
      '🚕 We have no set fare for *{from}* to *{to}*, so you agree it with the chauffeur before you set off.',
    fare_quote_which: '🚕 *{said}* is more than one place. Which one?{nl}{options}',
    fare_quote_unknown:
      '🚕 We have no set fare for {missing}, so you agree that one with the chauffeur before you set off.',
    fare_quote_need_from: '🚕 Where would the car collect you from?',
    fare_quote_need_to: '🚕 And where are you going?',
    taxi_booked: '✅ Booked — trip *{order}*.{nl}{from} to {to}{nl}*Fare {fare}*, payable to the chauffeur. Waiting after pickup is charged separately.{nl}{nl}I am looking for a car now and will tell you the moment one is on the way.',
    taxi_booked_unpriced: '✅ Booked — trip *{order}*.{nl}{from} to {to}{nl}The fare is agreed with the chauffeur.{nl}{nl}I am looking for a car now and will tell you the moment one is on the way.',
    taxi_on_the_way: '{name}, you are on your way 🚕',
    taxi_fare_with_driver: 'The fare is agreed with the chauffeur.',
    taxi_fare_quoted: 'Your fare is *{fare}*, payable to the chauffeur. Waiting after pickup is charged separately.',
    taxi_fare_from: 'Your fare is *{fare}*, payable to the chauffeur — priced from *{place}*, the nearest area to the spot you sent. Waiting after pickup is charged separately.',
    taxi_dropped_off: 'Trip {order} complete — you have arrived. 🚕',
    // A passenger who was not at the pickup. The parcel wording has nothing
    // coming back to them and the delivery wording has nobody at a door, and
    // neither is what happened: the car waited and left.
    taxi_no_show: 'Trip {order} was closed — the chauffeur could not find you at the pickup. Message us when you are ready and we will send another car.',
    // The safety code, which runs the opposite way to a delivery code: the
    // chauffeur says it, the passenger checks it. Written so the one line that
    // matters - do not get in if it does not match - is the one they read.
    taxi_driver_outside:
      '🚕 Your chauffeur is outside and will say your safety code *{code}* before you get in.',
    taxi_driver_outside_nocode: '🚕 Your chauffeur is outside.',
    taxi_car_due:
      '🚕 Nobody is out your way at the moment — but a car is due at *{place}* around *{clock}*, finishing another trip.{nl}{nl}Shall I ask them to pick you up after? I will come straight back to you either way.',
    taxi_car_due_nofare:
      '🚕 Nobody is out your way at the moment — but a car is due at *{place}* around *{clock}*, finishing another trip.{nl}{nl}Shall I ask them to pick you up after?',
    taxi_safety_code: '🔐 Your safety code is *{code}*. The chauffeur will say these four digits to you before you get in. If they say anything else, do not get into the car — message us.',
    // Reward points. Said in points, because that is what the shop promised,
    // with the money beside it so nobody has to work out what a point is.
    points_earned: '⭐ *+{points} points* on this delivery.',
    points_welcome: '🎁 *+{points} points* to welcome you — thank you for your first order.',
    // Counted in points to go, never in money still to spend. The base is
    // the delivery charge, so "spend more" would read as "pay us more in
    // fees" - and a customer cannot go and acquire points anyway. What they
    // can do is order again, which is what the deliveries line says.
    points_to_go: 'You have *{points} points* — *{togo} to go* for {value} off.',
    points_ready: 'You have *{points} points* — that is *{value}* off an order, whenever you want it.',
    points_joined: "⭐ You're in.",
    points_joined_named: "⭐ You're in, {name}.",
    points_how: 'Every delivery to this number earns points — {earn} on a {fee} delivery, and {reward} points is {value} off.',
    points_none_yet: 'Nothing on it yet — your next delivery starts it off.',
    points_where: 'Use them on groceries or restaurant food you order here with me. They cannot be used on a taxi, a parcel, or a delivery a restaurant sends you.',
    points_ready_many: 'You have *{points} points* — that is *{value}*, *{each}* off each order, whenever you want it.',
    points_use_hint: 'Just say *use my points*.',
    points_deliveries: 'About {n} more deliveries to {zone}.',
    points_one_delivery: 'About 1 more delivery to {zone}.',
    points_used: 'Reward used: *{points} points* — *{value}* off.',
    receipt_reward: 'Reward',
    receipt_fare: 'Fare',
    receipt_waiting: 'Waiting',
    receipt_trip: 'Trip',
    receipt_points: 'You earned *{points} points* on this trip.',

    opening_taxi_picked:
      'A car it is. 🚕 I will tell you the fare before anything is booked.',
    fare_book: 'Book it',
    // PLACE AN ORDER, BOOK A RIDE. In a restaurant "book" means
    // reserve a table, and this button is the last screen before the
    // money. `fare_book` keeps the taxi and the parcel, where you do
    // book a car and a collection.
    fare_place_order: 'Place order',
    usual_address_unknown: "I do not have an address on file for you yet — so just this once:",
    usual_address_read_back: "Using your usual address — *{who}*, {door}.",
    usual_address_read_back_door: "Using your usual address — {door}.",
    door_read_back: "Delivering to *{who}*, {door}.",
    door_read_back_alone: "Delivering to {door}.",
    checkout_order_not_a_door: "That reads like another order rather than an address — I have kept the one you have. What I still need is the door at {place}: lot number and road, or a landmark.",
    fare_change: 'Change destination',
    fare_cancel: 'Cancel',
    taxi_cancelled: 'No problem — nothing has been booked. Send *menu* when you need us.',
    spot_ask_from: '*{place}* — got it. Tap below to send your exact pickup spot and the chauffeur will come straight to you instead of hunting around. Not there yet, or would rather not? Just carry on answering below — the booking does not wait on it.',
    spot_ask_drop: '*{place}* — got it, delivery is {fee}. Tap below to send your exact spot and the associate will come straight to your door. No map? Reply *skip* — or type anything they should know (a gate, a floor, a landmark).',
    spot_ask_drop_again: 'Tap below to send your exact spot and the associate will come straight to your door. No map? Reply *skip* — or type anything they should know (a gate, a floor, a landmark).',
    order_btn_place: 'Place the order',
    gate_type_cancel: 'Changed your mind? Type *cancel* and nothing is ordered — your basket stays as it is.',
    running_total: 'Delivery to *{place}* is {fee}, so the order comes to {total}.',
    order_btn_edit: 'Edit the order',
    order_btn_address: 'Change destination',
    order_edit_how: 'Tell me what to change — for example *take off the snapper*, or *make it two soups*.',
    order_address_where: 'No problem.',
    order_place_lead: 'Right, let us get it moving.',
    street_took_as_name: '*{said}* — I have put that down as the name for the delivery.',
    order_page_tap: 'Or tap here to open it:',
    kitchens_page_button: 'All kitchens',
    kitchens_many: '{count} kitchens are cooking right now.{nl}{nl}*Tell me the name* of the one you want, like _{a}_ or _{b}_, and I will open its menu.',
    page_order_title: 'Order',
    page_all_kitchens: 'All kitchens',
    page_ask_about: 'Ask us about',
    page_message_us: 'message us',
    page_one_fewer: 'One fewer {dish}',
    page_one_more: 'One more {dish}',
    page_take_menu: 'Take this menu with you',
    page_scan: 'Scan the code to open this menu on your phone.',
    page_or_whatsapp: 'Or send us a WhatsApp message saying',
    page_prices_food: 'Prices are for the food only. Delivery depends on where you are and is added when you give your address.',
    page_usual: 'Deliver to my usual address',
    page_usual_small: 'We will read it back in the chat before anything is sent.',
    page_order_wa: 'Order on WhatsApp',
    page_copy: 'Copy',
    page_copy_title: 'Copy the order to paste in the chat',
    page_copied: 'Copied. Paste it in the chat and send.',
    page_copy_prompt: 'Copy this and paste it in the chat:',
    page_not_taking: 'Not taking orders at the moment',
    page_view_menu: 'View menu',
    page_coming_soon: 'Coming soon',
    page_closed: 'Closed',
    page_kitchens_today: 'Kitchens delivering today',
    page_tap_kitchen: 'Tap a kitchen to see its menu and build your order.',
    pin_title: 'Where should we collect you?',
    pin_drag: 'Move the map until the pin is on the spot. Pinch to zoom in close.',
    pin_send: 'Send this spot',
    pin_here: 'Use my location',
    pin_said: 'Pickup pin: {coords}',
    pin_no_map: 'The map is not set up yet. Send your location in the chat instead, using the paperclip.',
    pin_back: 'Back to the chat',
    pin_there_is: 'Destination is here',
    pin_sends_both: 'Tapping this opens WhatsApp with both spots.',
    pin_here_is: 'Pickup is here',
    pin_to_is: 'Drop-off: {coords}',
    pin_move_it: 'Move the map to where you are going.',
    pin_both_offer: 'Or mark both spots on a map — where we collect you, and where you are going.',
    pin_both_label: 'Open the map',
    taxi_map_both: 'Mark both spots on a map — where we collect you, and where you are going.',
    taxi_map_to: 'Now mark where you are going on the map.',
    pin_title_drop: 'Where should we deliver?',
    pin_drag_drop: 'Move the map until the pin is on your door. Pinch to zoom in close.',
    pin_send_drop: 'Send this spot',
    pin_said_drop: 'Delivery pin: {coords}',
    pin_on_map: 'Or mark it on a map',
    pin_title_to: 'Where are you going?',
    pin_drag_to: 'Move the map until the pin is on where you want to be dropped.',
    pin_next: 'Next: where to',
    pin_step_back: 'Back to pickup',
    pin_send_both: 'Send both spots',
    pin_said_to: 'Drop-off pin: {coords}',
    pin_from_is: 'Pickup: {coords}',
    shelf_home_cooking: 'Guyanese home cooking',
    shelf_roti_curry: 'Roti and curry',
    shelf_chinese: 'Chinese and chowmein',
    shelf_barbecue: 'Barbecue and grill',
    shelf_bakery: 'Bakery and sweets',
    shelf_snacks: 'Snacks and fast food',
    shelf_more: 'More kitchens',
    kitchens_tap: 'Tap a kitchen above to open its menu and order.',
    order_page_button: 'Menu',
    order_page_body: '\uD83D\uDCCB *Menu* — build the order on the page and send it in one go:{nl}{link}',
    spot_ask_drop_for: '*{place}* — got it, delivery is {fee}. Tap below to send the exact spot for {who} and the associate will go straight there. No map? Reply *skip* — or type anything they should know (a gate, a floor, a landmark).',
    spot_ask_drop_journey: '*{place}* — got it, the journey is {fee}. Tap below to send your exact spot and the associate will come straight to your door. No map? Reply *skip* — or type anything they should know (a gate, a floor, a landmark).',
    spot_ask_to: '*{place}* — got it. If you know the exact spot, send it on the map and the chauffeur will take you right there.',
    end_noted: '*{place}* — got it.',
    spot_same_as_pickup: 'That is the spot you are being collected FROM — about {km} from it.{nl}{nl}WhatsApp sends where you are standing unless you move the map. If you are going somewhere else, drag the map or search for the place before you send it — or just tell me the area.',
    spot_saved_both: 'Both spots marked.',
    spot_send: '📍 Send location',
    spot_skip: 'Skip',
    // Asked, never refused: they know their own address better than a
    // geocoded village centre does, and the figure is there so they can
    // judge it rather than take our word for it.
    pin_far: 'That spot is about {km} from *{place}*, and the delivery is priced for {place}.',
    pin_far_named: 'That spot is {km} from *{place}* — it is in *{near}*. The delivery is priced for {place}.',
    // One answer, and a way through for somebody who genuinely cannot pin
    // their own door. Saying "that one is right" is not an option: it costs
    // an associate a ride across the country.
    pin_send_again: 'Tap below and send the spot at *{place}*. No map? Reply *skip* and tell me the street instead.',
    pin_keep: 'Yes, that is right',
    pin_again: 'Send it again',
    street_elsewhere: '⚠️ You chose *{place}*, but that address reads like *{named}*.',
    street_elsewhere_km: '⚠️ You chose *{place}*, but that address reads like *{named}* — about {km} away.',
    street_which: 'Which is it? Tap *{move}* to send it to {named} for {fee}, or *{again}* to give me the {place} address.',
    street_move: 'Change the village',
    street_again: 'Fix the address',
    menu_intro_food: "Here's what {name} is cooking:",
    menu_intro_shop: "Here's what we stock:",
    nobody_out: "One thing to know: there's nobody out on deliveries, so I can't get an order to you right now.",
    nobody_out_held: 'Your list is held exactly as it is — {what}.',
    nobody_out_back: "I'll come straight back as soon as someone is available.",
    wait_taxi: '🚕 There is a car on the road now.{nl}{nl}{what} — still on?',
    wait_taxi_trip: '🚕 There is a car on the road now.{nl}{nl}*{from}* to *{to}*',
    wait_taxi_no_fare: 'Your chauffeur will agree the fare with you — it is not a trip the tariff prices.',
    wait_order: '🛵 Somebody is on the road now.{nl}{nl}{what}{nl}{nl}Shall I place it?',
    wait_parcel: '📦 Somebody is on the road now.{nl}{nl}{what}{nl}{nl}Shall I get it moving?',
    wait_go_taxi: 'Yes, send it',
    wait_go_order: 'Place it',
    wait_go_parcel: 'Book it',
    wait_no: 'Not now',
    wait_dropped: 'No problem — message me whenever you are ready and I will check again.',
    wait_gone: 'Sorry — that one has just been taken. You are still first in line, and I will come back the moment there is another.',
    spot_prompt_from: 'Tap below to send where exactly you are.',
    spot_prompt_to: 'Tap below to send the exact spot you are going to.',
    spot_saved_from: 'Got it — that is where the chauffeur will collect you. 📍',
    spot_saved_to: 'Got it — that is where the chauffeur will take you. 📍',
    spot_late: '📍 Got it — that spot is on *{order}* now and your chauffeur has been told. They will come to the pin rather than hunt around {where}.',
    spot_late_waiting: '📍 Got it — that spot is on *{order}* now. Whoever takes it will come to the pin rather than hunt around {where}.',
    dest_ask: 'Your chauffeur says you are now going to *{place}*. That makes the fare *{now}* rather than *{was}*.',
    dest_gone: 'That one is already settled — nothing further to answer.',
    dest_ack: 'Acknowledged',
    dest_keep: 'No, as booked',
    dest_changed: 'Done — you are going to *{place}*, *{fare}*. Your chauffeur has been told.',
    dest_kept: 'No change — you are going to *{place}* as booked, *{fare}*. Your chauffeur has been told.',
    dest_asked: 'Asked your chauffeur about *{place}* — nothing changes until they say they can take you there. I will tell you either way.',
    dest_refused: 'Your chauffeur cannot take you there, so you are going to *{place}* as booked, *{fare}*. Message us if that does not work.',
    pickup_far: '⚠️ You said *{said}*, but the spot you sent looks like *{pinned}*.',
    pickup_far_named: '⚠️ You said *{said}*, but the spot you sent is {km} away, in *{pinned}*.',
    pickup_fares: 'It matters for the fare: from {said} it is {said_fare}, from {pinned} it is {pin_fare}.',
    pickup_which: 'Which one are you at? If you are at {pinned}, tap below and I will price it from there. If you are at {said}, send me the spot again.',
    pickup_here: 'I am at the pin',
    pickup_again: 'Send it again',
    pickup_area_one: '*{said}* — the one in *{place}*?',
    pickup_area_many: 'There is more than one *{said}*. Which one do you mean?',
    pickup_area_lots:
      'There is more than one *{said}* — {count} of them:\n\n{list}\n\nTap *{button}* below to pick one, or just type the number.',
    pickup_area_region:
      '*{said}* is in {count} places around the country. Which part are you in?\n\n{list}\n\nTap *{button}* below, or just type the number.',
    pickup_area_pick: 'Choose a place',
    pickup_area_pick_area: 'Choose an area',
    pickup_area_elsewhere: 'Elsewhere',
    pickup_area_no: 'Somewhere else',
    pickup_unplaced: 'Tap below to send your exact pickup point, so the chauffeur comes straight to you — or tell me where to look for you and which area it is in (Kitty, Diamond, Parika): opposite which place, or how far from which corner, and which way. The area is what lets me price it.',
    pick_button: 'Choose a place',
    pick_which_place: 'There is more than one *{said}*, on different roads out of town. Which one?',
    parcel_size_ask: '📦 How big is it? The journey is already priced — this is what the load adds.',
    parcel_size_ask_priced:
      '📦 How big is it? The journey itself is *{fee}* — this is what the load adds on top of it.',
    parcel_size_button: 'Choose a size',
    parcel_size_small: 'Small',
    parcel_size_small_eg: 'Documents, envelope, phone — {adds}',
    parcel_size_medium: 'Medium',
    parcel_size_medium_eg: 'Shoe box, handbag, laptop — {adds}',
    parcel_size_large: 'Large',
    parcel_size_large_eg: 'Suitcase, carton, cooler — {adds}',
    parcel_size_extra: 'Extra large',
    parcel_size_extra_eg: 'Barrel, fridge, more than one — {adds}',
    parcel_size_adds_nothing: 'nothing added',
    parcel_size_got: '{size} — got it. Delivery is {fee}.',
    checkout_street_ask: 'What is the street address at {place}? Lot number and road — or a landmark, like opposite the school or the third gate after the church. Whatever gets them to the right door.',
    street_skip_already: 'The map is already skipped — an address or a landmark is the one thing left that gets somebody to the right door.',
    checkout_not_a_door:
      "*{said}* answers a different question — I have that noted. What I still need is the door at {place}: lot number and road, or a landmark like opposite the school.",
    checkout_not_a_name:
      "*{said}* answers a different question — I have that noted. What should I call you? The associate asks for a name at the door.",
    checkout_time_noted:
      "*{said}* — noted, and it goes on the order for your associate. Tap *{book}* when you are ready and I will send it.",
    checkout_name_ask: 'And what name is the delivery in?',
    checkout_name_ask_welcome:
      'And what name is the delivery in? First order with us, so we will put *{points} points* on your account once this delivery arrives — *{reward} points* is *{value}* off an order.',
    checkout_gate_parcel: '📦 {contents}{nl}To *{to}* at {where}{nl}*Delivery {fee}*, collected from you when it is picked up.{nl}{nl}Shall I book it?',
    checkout_gate: '{items}{nl}Delivery to {place} — {fee}{nl}*Total {total}*, cash to the associate at your door.{nl}{nl}For *{name}*, at {where}.{spot}{nl}{nl}Shall I place it?',
    // Printed in place of a pin, because silence here reads as "they have
    // my exact spot" to somebody who skipped it three messages ago.
    checkout_no_spot: 'No exact spot sent — your associate will ring when they are close.',
    checkout_note_back: 'For the associate: _{note}_',
    checkout_kitchen_note: '📝 For the kitchen: {note}',
    checkout_wanted: '🕒 Wanted: {when}',
    checkout_points_off: '⭐ Points −{value}',
    checkout_receiver_pays: '💵 {name} pays at the door.',
    checkout_at_pin: 'the spot you pinned in {place}',
    checkout_failed: 'Something went wrong placing that, and nothing has been ordered. Let me take another look — one moment.',
    lost_thread: 'Sorry, I lost my train of thought there. Could you say that again?',
    checkout_the_shop: 'The shop',
    checkout_booked_parcel: 'Parcel {order} is booked. I will tell you the moment an associate takes it.',
    addr_pin_first: 'Before I ask your associate: send your exact spot at *{place}* on the map, so they can see the door when they answer — or tap Skip and I will ask them anyway.',
    pin_asked_by_rider: 'Your delivery associate is on the way with {order} and cannot find the door. Send your exact spot on the map and they will come straight to it — or tap Skip and they will ring you.',
    addr_pin_ask: 'Now send your exact spot at *{place}* on the map and your associate will come straight to the door — or tap Skip and they will ring when they are close.',
    spot_skipped: 'No problem — your associate will ring when they are close.',
    addr_pinned: 'Got it — your associate has the new spot on their map.',
    addr_changed: 'Done — {order} is going to *{place}* instead. New total *{total}*. Your associate has been told.',
    addr_kept: 'Your associate cannot take it there, so {order} is going to *{place}* as booked. Message us if that does not work.',
    addr_asked: 'Asked your associate about *{place}* — nothing changes until they say they can take it there. I will tell you either way.',
    checkout_placed: 'Order {order} is in. {kitchen} will confirm shortly, and I will tell you the moment it is on its way.',
    checkout_cancelled: 'Left it there — nothing has been ordered. Your basket is still here when you want it.',
    aisles_head: '🛒 *The shop* — {n} aisles. Here is everything we carry:',
    aisle_items_how: '_Reply with a letter and how many — *a x2* — or just type what you want. A number is always an aisle and a letter is always a thing on a shelf._',
    aisle_basket: '🛒 Basket · {total}',
    aisle_checkout: '✅ Check out',
    basket_head: '🛒 *Your basket*',
    basket_total: '*Goods {goods}* — delivery is worked out when you say where it goes.',
    basket_how: 'To change something: *a x3* makes it three, *a x0* takes it out. Or just say it.',
    basket_minimum: '🛒 Your basket is *{goods}*, and the smallest order we can send out is *{least}* — *{short}* to go. Add anything and we are away.',
    basket_empty: 'Your basket is empty. Pick an aisle, or type what you want.',
    aisles_how: 'Reply with an aisle number — *1* to *{last}* — to see what is in it.{nl}{nl}Tap *Leave groceries* at any point to go back to the main menu; from inside an aisle there is a *Categories* button to bring this page back.',
    aisles_empty: 'Nothing has been put on the shelves yet. Message us and somebody will sort it out.',
    aisle_back: '🛒 Categories',
    aisle_leave: '⬅️ Leave groceries',
    pick_drop_ask: 'Where are we delivering?',
    pick_from_ask: 'Where are we collecting you from?',
    pick_to_ask: 'And where are you going?',
    // Under every one of the three questions above, and the most valuable
    // words on the screen: they show in the chat BEFORE anybody opens the
    // list. The 'Type the name' row lives INSIDE the list, which is no use
    // to somebody deciding whether to open it. The examples are doing work
    // too — they say what counts as a place here, and that BV is understood.
    pick_or_type: 'Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.',
    pick_or_type_from: 'Type the full address — lot or house number, street and village. Or mark the exact spot on the map below. You can also tap to browse the list.',
    // WHAT ARRIVED, SAID BACK, above the same question asked again.
    // Three identical screens in a row is what a customer got for
    // answering with a time and then with their name.
    drop_heard_time: '{said} — noted, that goes on the order.',
    drop_wants_at: 'Wants it {said}.',
    drop_heard_place: 'I know {said} — I just need the area it is in to price the delivery.',
    drop_heard_other: 'I have {said} written down.',
    drop_still_need: 'What I need first is the AREA, so I can work out the delivery.',
    pick_corridor_ask: 'Which part of {corridor}?',
    pick_saved: 'Your saved address',
    pick_saved_door: "Your usual address — {door} · {fee}",
    pick_usual_line: "Same place as last time? Your usual address is *{door}* — tap the first row below, or just say *usual address*.",
    pick_recent: 'You have used this before',
    pick_usual_trip: 'from {from} · {fare}',
    pick_did_you_mean: '🚕 I don’t know *{said}*. Did you mean one of these?',
    pick_in_place: 'in {place}',
    pick_back: '⬅️ Back to the areas',
    pick_menu: '⬅️ Main menu',
    pick_type: '✏️ Type the name',
    pick_more: 'More places',
    pick_more_hint: '{n} more places, nearest first',
    pick_more_plain: '{n} more places on this road',
    pick_type_hint: 'Quicker than scrolling — any spelling will do',
    pick_corridor_help_from: 'Just type the name instead — any spelling will do, and I will find it.',
    pick_corridor_help_to: 'Nearest first. Tap More places, or just type the name — that is quicker.',
    pick_fare_unknown: 'Fare agreed with the chauffeur',
    returned_to_sender: 'Parcel {order} is coming back to you — {name} could not take it. The delivery associate will bring it to where it was collected. The fee covers the trip, which was made, so it is not refunded.',
    // The customer IS the one who was not there, so none of the parcel
    // wording fits: nothing is "coming back to you", and nobody else needs
    // checking with. Nothing is said about money either, because nothing was
    // paid - it is collected at the door, and there was no door.
    returned_nobody_home: 'Order {order} has come back — there was nobody at the door to take it. Message us when you are ready and we will arrange another delivery.',
    delivered_confirmed: 'Order {order} delivered.' + chr10 + 'Delivery code: confirmed.',
    delivered_unverified: 'Order {order} delivered.' + chr10 + 'Delivery code: not confirmed.',
    delivered_check: chr10 + chr10 + 'Anything wrong with this order? Just message us.',
    door_code_for: chr10 + chr10 + 'The delivery code is *{code}* \u2014 give it to {name}, who reads it to the delivery associate at the door, so we know the order reached the right hands.',
    door_code: chr10 + chr10 + 'Your delivery code is *{code}* — read it to the delivery associate at the door, so we know your order reached the right hands.',

    cancel_sorry: 'Sorry about this {name} —',
    cancel_done: 'Done {name} —',
    cancel_by_outlet: '*{outlet}* has cancelled your order',
    cancel_plain: 'Order {order} has been cancelled',
    cancel_plain_taxi: 'Trip {order} has been cancelled',
    cancel_with_reason: '{opening} {subject}: {reason}. Nothing has been charged.',
    cancel_no_reason: '{opening} {subject}. Nothing has been charged.',

    reason_sold_out: 'the kitchen has run out of something on it',
    reason_too_busy: 'the kitchen is too backed up to take it right now',
    reason_closing: 'the kitchen is closing for the day',
    reason_customer: 'you asked us to cancel it',
    reason_undeliverable: 'we could not get to the address',

    opening_taxi:
      'A car it is. 🚕 Where are we collecting you from, where are you going, and when? Tell me how many of you as well, and I will find you a car.' +
      chr10 +
      chr10 +
      'I will tell you the fare before anything is booked.',
    opening_grocery:
      'Groceries it is. Tell me what you need — type a list, send a photo of one, or just say it.',
    opening_parcel:
      "Parcel delivery. I'll need to know where it's coming from, where it's going, and who's receiving it.",
    opening_other:
      "No problem — tell me what you need and I'll pass it straight to the team with your number.",

    outlets_cooking_now: 'Kitchens cooking right now:',
    outlets_none_cooking: 'Nothing is cooking right now:',
    outlets_switch_groceries: 'Send *menu* if you would rather shop groceries.',
    outlets_none_setup:
      'No restaurants are set up yet, so there is nothing to order from — but I can help you with groceries. Send *menu* to switch.',
    outlet_minutes: '{n} min',
    outlet_delivery: '{total} delivery',
    outlet_min_order: 'min {total}',
    outlet_paused: 'kitchen paused',
    outlet_opens: 'opens {time}',
    outlet_closed: 'closed',

    signoff_order_again: 'Enjoy your meal! Message us any time to order again. 💬',
    signoff_next_time: 'Enjoy your meal, see you next time! 👋',
    signoff_meal: 'Enjoy your meal! 🍽️',
    signoff_food: 'Enjoy your food! 😋',
    signoff_enjoy: 'Enjoy! 😊',
    signoff_every_bite: 'Enjoy every bite! 😋',
    signoff_appetit: 'Bon appétit! 🥘',
    // Groceries. Not "enjoy your meal" — a bag of rice and bleach is not a
    // meal, and a wish about eating it reads as a message meant for somebody
    // else.
    signoff_just_right: 'Hope it’s all just right! 😊',
    signoff_see_you_next: 'See you next time! 👋',
    signoff_next_order: 'Message any time for your next order. 💬',
    signoff_here_for_you: 'We’re here whenever you need us. 🙌',
    signoff_rest_of_day: 'Enjoy the rest of your day! ☀️',
    // Parcels. Nothing was bought, so there is nothing to enjoy — what was
    // given was trust, and the sender is the one being thanked.
    signoff_moved_any_time: 'Message any time you need something moved. 💬',
    signoff_trusting_us: 'Thanks for trusting us with it. 📦',
    signoff_next_one: 'We’re here for the next one. 🙌',
    signoff_carried: 'Any time you need something carried, you know where we are. 💬',
    signoff_good_to_help: 'Good to have helped. 👋',
  },

  es: {
    welcome: '¡Bienvenido a {store}! 👋',
    welcome_back: '¡Bienvenido de nuevo a {store}, {name}! 👋',
    how_can_we_help: '¿En qué podemos ayudarle hoy?',
    reply_with_number: 'Responda con el número.',
    kitchens_page: '\uD83C\uDF7D\uFE0F *Todas las cocinas* \u2014 véalas todas en una página:{nl}{link}',

    service_taxi: 'Taxi',
    service_grocery: 'Compra de supermercado',
    service_restaurant: 'Pedido de restaurante',
    service_parcel: 'Envío de paquetes',
    service_other: 'Otro',
    here_at: '📍 Estás en *{place}*.',
    named_a_place:
      '📍 *{place}* — anotado. Todavía no sé si quiere un coche hasta allí, comida, compras o enviar algo.',
    menu_did_not_catch:
      'No alcancé a ver para cuál de estos es — dígame el número y sigo desde ahí.',
    here_car_only: '🚕 Un carro desde aquí, entonces.',
    here_which: '¿Quieres un carro desde aquí, o que recojamos algo de aquí?',
    here_taxi_btn: 'Taxi',
    here_delivery_btn: 'Entrega',

    confirmed:
      'Gracias {name} — el pedido {order} está confirmado. Le avisaremos cuando vaya en camino.',
    on_the_way:
      '{name}, su pedido {order} va en camino 🛵\nTotal {total}, a pagar al asociado de entrega.',
    delivered: 'Pedido {order} entregado.',
    thanks_grocery: '¡Gracias por comprar con nosotros!',
    thanks_store: '¡Gracias por elegir {store}!',

    receipt_title: 'Recibo',
    receipt_goods: 'Productos',
    receipt_delivery: 'Entrega',
    receipt_total: 'Total',
    receipt_paid_cash: 'pagado en efectivo',
    receipt_paid_card: 'pagado con tarjeta',
    receipt_parcel_fee: 'Costo de entrega',
    receipt_paid_at_pickup: 'pagado al recoger',
    pin_elsewhere: '¿No está ahí ahora? Mueva el mapa, o busque el lugar, antes de enviarlo.',
    returned_wrong_code: 'El paquete {order} vuelve a usted — el código que dio {name} no coincidió, así que el asociado de entrega no lo entregó. Confirme con {name} que tenía el código que usted le pasó. La tarifa cubre el viaje, que sí se hizo, por lo que no se reembolsa.',
    parcel_on_the_way: 'El paquete {order} ha sido recogido y va camino a {name}.',
    taxi_confirmed: 'Gracias {name} — su chófer va en camino a recogerle. Viaje {order}. 🚕',
    fare_quote:
      '🚕 De *{from}* a *{to}* son *{fare}*, que se pagan al chófer.{nl}La espera después de la recogida se cobra aparte.',
    fare_quote_unpriced:
      '🚕 No tenemos tarifa fija de *{from}* a *{to}*, así que la acuerda con el chófer antes de salir.',
    fare_quote_which: '🚕 *{said}* es más de un lugar. ¿Cuál?{nl}{options}',
    fare_quote_unknown:
      '🚕 No tenemos tarifa fija para {missing}, así que la acuerda con el chófer antes de salir.',
    fare_quote_need_from: '🚕 ¿De dónde le recogería el coche?',
    fare_quote_need_to: '🚕 ¿Y a dónde va?',
    taxi_booked: '✅ Reservado — viaje *{order}*.{nl}De {from} a {to}{nl}*Tarifa {fare}*, a pagar al chófer. La espera después de la recogida se cobra aparte.{nl}{nl}Estoy buscando un coche y le aviso en cuanto haya uno en camino.',
    taxi_booked_unpriced: '✅ Reservado — viaje *{order}*.{nl}De {from} a {to}{nl}La tarifa se acuerda con el chófer.{nl}{nl}Estoy buscando un coche y le aviso en cuanto haya uno en camino.',
    taxi_on_the_way: '{name}, ya va en camino 🚕',
    taxi_fare_with_driver: 'La tarifa se acuerda con el chófer.',
    taxi_fare_quoted: 'Su tarifa es *{fare}*, a pagar al chófer. La espera después de la recogida se cobra aparte.',
    taxi_fare_from: 'Su tarifa es *{fare}*, a pagar al chófer — calculada desde *{place}*, la zona más cercana al punto que envió. La espera después de la recogida se cobra aparte.',
    taxi_dropped_off: 'Viaje {order} completado — ha llegado. 🚕',
    taxi_no_show: 'El viaje {order} se cerró — el chófer no pudo encontrarle en el punto de recogida. Escríbanos cuando esté listo y enviaremos otro coche.',
    taxi_driver_outside:
      '🚕 Su chófer está afuera y le dirá su código de seguridad *{code}* antes de que suba.',
    taxi_driver_outside_nocode: '🚕 Su chófer está afuera.',
    taxi_car_due:
      '🚕 Por ahora no hay nadie por su zona, pero un coche llega a *{place}* hacia las *{clock}*, terminando otro viaje.{nl}{nl}¿Le pido que le recoja después? De cualquier modo le aviso.',
    taxi_car_due_nofare:
      '🚕 Por ahora no hay nadie por su zona, pero un coche llega a *{place}* hacia las *{clock}*, terminando otro viaje.{nl}{nl}¿Le pido que le recoja después?',
    taxi_safety_code: '🔐 Su código de seguridad es *{code}*. El chófer le dirá estas cuatro cifras antes de que suba. Si dice otras, no suba al coche — escríbanos.',
    points_earned: '⭐ *+{points} puntos* por esta entrega.',
    points_welcome: '🎁 *+{points} puntos* de bienvenida — gracias por su primer pedido.',
    points_to_go: 'Tiene *{points} puntos* — *faltan {togo}* para {value} de descuento.',
    points_ready: 'Tiene *{points} puntos* — son *{value}* de descuento en un pedido, cuando quiera.',
    points_joined: '⭐ Ya está dentro.',
    points_joined_named: '⭐ Ya está dentro, {name}.',
    points_how: 'Cada entrega a este número suma puntos: {earn} en una entrega de {fee}, y {reward} puntos son {value} de descuento.',
    points_none_yet: 'Todavía no tiene puntos — su próxima entrega será la primera en sumar.',
    points_where: 'Úselos en compras o comida de restaurante que pida aquí conmigo. No sirven para un taxi, un paquete ni una entrega que le envíe un restaurante.',
    points_ready_many: 'Tiene *{points} puntos* — son *{value}*, *{each}* de descuento en cada pedido, cuando quiera.',
    points_use_hint: 'Solo diga *usar mis puntos*.',
    points_deliveries: 'Unas {n} entregas más a {zone}.',
    points_one_delivery: 'Una entrega más a {zone}.',
    points_used: 'Recompensa usada: *{points} puntos* — *{value}* de descuento.',
    receipt_reward: 'Recompensa',
    receipt_fare: 'Tarifa',
    receipt_waiting: 'Espera',
    receipt_trip: 'Viaje',
    receipt_points: 'Ha ganado *{points} puntos* en este viaje.',

    opening_taxi_picked:
      'Un coche entonces. 🚕 Le diré la tarifa antes de reservar nada.',
    fare_book: 'Reservar',
    // PLACE AN ORDER, BOOK A RIDE. In a restaurant "book" means
    // reserve a table, and this button is the last screen before the
    // money. `fare_book` keeps the taxi and the parcel, where you do
    // book a car and a collection.
    fare_place_order: 'Hacer pedido',
    usual_address_unknown: "Todavía no tengo una dirección suya guardada, así que solo esta vez:",
    usual_address_read_back: "Usamos su dirección habitual — *{who}*, {door}.",
    usual_address_read_back_door: "Usamos su dirección habitual — {door}.",
    door_read_back: "Entrega para *{who}*, {door}.",
    door_read_back_alone: "Entrega en {door}.",
    checkout_order_not_a_door: "Eso parece otro pedido y no una dirección — he guardado el que ya tenía. Lo que necesito es la puerta en {place}: número de lote y calle, o una referencia.",
    fare_change: 'Cambiar destino',
    fare_cancel: 'Cancelar',
    taxi_cancelled: 'Sin problema — no se ha reservado nada. Envíe *menu* cuando nos necesite.',
    spot_ask_from: '*{place}* — listo. Toque abajo para enviar su punto exacto de recogida y el chófer irá directo a usted en vez de buscarle. ¿Aún no está ahí, o prefiere no enviarlo? Siga respondiendo abajo — la reserva no se detiene por eso.',
    spot_ask_drop: '*{place}* — listo, el envío cuesta {fee}. Toque abajo para enviar su punto exacto y el asociado llegará a su puerta. ¿Sin mapa? Responda *omitir* — o escriba algo que deba saber (un portón, un piso, una referencia).',
    spot_ask_drop_again: 'Toque abajo para enviar su punto exacto y el asociado llegará a su puerta. ¿Sin mapa? Responda *omitir* — o escriba algo que deba saber (un portón, un piso, una referencia).',
    order_btn_place: 'Hacer el pedido',
    gate_type_cancel: '¿Cambió de idea? Escriba *cancelar* y no se pide nada — su cesta queda igual.',
    running_total: 'El envío a *{place}* cuesta {fee}, así que el pedido suma {total}.',
    order_btn_edit: 'Editar pedido',
    order_btn_address: 'Cambiar destino',
    order_edit_how: 'Dígame qué cambiar — por ejemplo *quite el pargo*, o *que sean dos sopas*.',
    order_address_where: 'Sin problema.',
    order_place_lead: 'Bien, vamos a ponerlo en marcha.',
    street_took_as_name: '*{said}* — lo he anotado como el nombre para la entrega.',
    order_page_tap: 'O toque aquí para abrirla:',
    kitchens_page_button: 'Todas las cocinas',
    kitchens_many: 'Ahora mismo cocinan {count} cocinas.{nl}{nl}*Dígame el nombre* de la que quiere, como _{a}_ o _{b}_, y le abro su carta.',
    page_order_title: 'Pedido',
    page_all_kitchens: 'Todas las cocinas',
    page_ask_about: 'Pregúntenos por',
    page_message_us: 'escríbanos',
    page_one_fewer: 'Uno menos de {dish}',
    page_one_more: 'Uno más de {dish}',
    page_take_menu: 'Llévese esta carta',
    page_scan: 'Escanee el código para abrir esta carta en su teléfono.',
    page_or_whatsapp: 'O envíenos un mensaje de WhatsApp que diga',
    page_prices_food: 'Los precios son solo de la comida. El reparto depende de dónde esté y se añade cuando nos dé su dirección.',
    page_usual: 'Entregar en mi dirección de siempre',
    page_usual_small: 'Se la repetiremos en el chat antes de enviar nada.',
    page_order_wa: 'Pedir por WhatsApp',
    page_copy: 'Copiar',
    page_copy_title: 'Copiar el pedido para pegarlo en el chat',
    page_copied: 'Copiado. Péguelo en el chat y envíelo.',
    page_copy_prompt: 'Copie esto y péguelo en el chat:',
    page_not_taking: 'Ahora mismo no toma pedidos',
    page_view_menu: 'Ver la carta',
    page_coming_soon: 'Muy pronto',
    page_closed: 'Cerrado',
    page_kitchens_today: 'Cocinas que reparten hoy',
    page_tap_kitchen: 'Toque una cocina para ver su carta y armar su pedido.',
    pin_title: '¿Dónde lo recogemos?',
    pin_drag: 'Mueva el mapa hasta que el marcador esté en el punto exacto. Pellizque para acercar.',
    pin_send: 'Enviar este punto',
    pin_here: 'Usar mi ubicación',
    pin_said: 'Punto de recogida: {coords}',
    pin_no_map: 'El mapa aún no está configurado. Envíe su ubicación por el chat, con el clip.',
    pin_back: 'Volver al chat',
    pin_there_is: 'El destino es aquí',
    pin_sends_both: 'Al tocar esto se abre WhatsApp con los dos puntos.',
    pin_here_is: 'La recogida es aquí',
    pin_to_is: 'Destino: {coords}',
    pin_move_it: 'Mueva el mapa hasta adónde va.',
    pin_both_offer: 'O marque los dos puntos en un mapa — dónde lo recogemos y adónde va.',
    pin_both_label: 'Abrir el mapa',
    taxi_map_both: 'Marque los dos puntos en un mapa — dónde lo recogemos y adónde va.',
    taxi_map_to: 'Ahora marque en el mapa adónde va.',
    pin_title_drop: '¿Dónde entregamos?',
    pin_drag_drop: 'Mueva el mapa hasta que el pin esté en su puerta. Pellizque para acercar.',
    pin_send_drop: 'Enviar este punto',
    pin_said_drop: 'Punto de entrega: {coords}',
    pin_on_map: 'O márquelo en un mapa',
    pin_title_to: '¿Adónde va?',
    pin_drag_to: 'Mueva el mapa hasta que el pin esté donde quiere bajarse.',
    pin_next: 'Siguiente: adónde',
    pin_step_back: 'Volver a la recogida',
    pin_send_both: 'Enviar los dos puntos',
    pin_said_to: 'Punto de destino: {coords}',
    pin_from_is: 'Recogida: {coords}',
    shelf_home_cooking: 'Cocina casera guyanesa',
    shelf_roti_curry: 'Roti y curry',
    shelf_chinese: 'Chino y chowmein',
    shelf_barbecue: 'Barbacoa y parrilla',
    shelf_bakery: 'Panadería y dulces',
    shelf_snacks: 'Aperitivos y comida rápida',
    shelf_more: 'Más cocinas',
    kitchens_tap: 'Toque una cocina arriba para abrir su carta y pedir.',
    order_page_button: 'Carta',
    order_page_body: '\uD83D\uDCCB *Carta* — arme el pedido en la página y envíelo de una vez:{nl}{link}',
    spot_ask_drop_for: '*{place}* — listo, el envío cuesta {fee}. Toque abajo para enviar el punto exacto de {who} y el asociado irá directo allí. ¿Sin mapa? Responda *omitir* — o escriba algo que deba saber (un portón, un piso, una referencia).',
    spot_ask_drop_journey: '*{place}* — listo, el viaje cuesta {fee}. Toque abajo para enviar su punto exacto y el asociado llegará a su puerta. ¿Sin mapa? Responda *omitir* — o escriba algo que deba saber (un portón, un piso, una referencia).',
    spot_ask_to: '*{place}* — listo. Si sabe el punto exacto, envíelo en el mapa y el chófer le llevará justo ahí.',
    end_noted: '*{place}* — listo.',
    spot_same_as_pickup: 'Ese es el punto donde le recogen — a unos {km} de él.{nl}{nl}WhatsApp envía donde usted está parado si no mueve el mapa. Si va a otro sitio, mueva el mapa o busque el lugar antes de enviarlo — o dígame la zona.',
    spot_saved_both: 'Los dos puntos quedaron marcados.',
    spot_send: '📍 Enviar ubicación',
    spot_skip: 'Omitir',
    pin_far: 'Ese punto está a unos {km} de *{place}*, y el envío está calculado para {place}.',
    pin_far_named: 'Ese punto está a {km} de *{place}* — está en *{near}*. El envío está calculado para {place}.',
    pin_send_again: 'Toque abajo y envíe el punto en *{place}*. ¿Sin mapa? Responda *omitir* y dígame la calle.',
    pin_keep: 'Sí, es correcto',
    pin_again: 'Enviar de nuevo',
    street_elsewhere: '⚠️ Usted eligió *{place}*, pero esa dirección parece ser de *{named}*.',
    street_elsewhere_km: '⚠️ Usted eligió *{place}*, pero esa dirección parece ser de *{named}* — a unos {km}.',
    street_which: '¿Cuál es? Toque *{move}* para enviarlo a {named} por {fee}, o *{again}* para darme la dirección en {place}.',
    street_move: 'Cambiar el pueblo',
    street_again: 'Corregir dirección',
    menu_intro_food: 'Esto es lo que está cocinando {name}:',
    menu_intro_shop: 'Esto es lo que tenemos:',
    nobody_out: 'Una cosa que debe saber: no hay nadie repartiendo ahora mismo, así que no puedo llevarle un pedido en este momento.',
    nobody_out_held: 'Su lista queda tal cual — {what}.',
    nobody_out_back: 'Le escribo en cuanto haya alguien disponible.',
    wait_taxi: '🚕 Ya hay un carro en la calle.{nl}{nl}{what} — ¿sigue en pie?',
    wait_taxi_trip: '🚕 Ya hay un carro en la calle.{nl}{nl}*{from}* a *{to}*',
    wait_taxi_no_fare: 'Su chófer acordará la tarifa con usted — no es un viaje que la tarifa cubra.',
    wait_order: '🛵 Ya hay alguien en la calle.{nl}{nl}{what}{nl}{nl}¿Lo hago?',
    wait_parcel: '📦 Ya hay alguien en la calle.{nl}{nl}{what}{nl}{nl}¿Lo pongo en marcha?',
    wait_go_taxi: 'Sí, envíelo',
    wait_go_order: 'Hacer el pedido',
    wait_go_parcel: 'Reservar',
    wait_no: 'Ahora no',
    wait_dropped: 'Sin problema — escríbame cuando quiera y vuelvo a mirar.',
    wait_gone: 'Lo siento — ese acaba de tomarse. Usted sigue primero en la fila y le aviso en cuanto haya otro.',
    spot_prompt_from: 'Toque abajo para enviar dónde está exactamente.',
    spot_prompt_to: 'Toque abajo para enviar el punto exacto al que va.',
    spot_saved_from: 'Listo — ahí es donde le recogerá el chófer. 📍',
    spot_saved_to: 'Listo — ahí es donde le llevará el chófer. 📍',
    spot_late: '📍 Listo — ese punto ya está en *{order}* y su chófer fue avisado. Irá al punto exacto en vez de buscar por {where}.',
    spot_late_waiting: '📍 Listo — ese punto ya está en *{order}*. Quien lo tome irá al punto exacto en vez de buscar por {where}.',
    dest_ask: 'Su chófer dice que ahora va a *{place}*. Eso hace la tarifa *{now}* en vez de *{was}*.',
    dest_gone: 'Eso ya está resuelto — no hay nada que responder.',
    dest_ack: 'Entendido',
    dest_keep: 'No, como estaba',
    dest_changed: 'Listo — va a *{place}*, *{fare}*. Su chófer ya lo sabe.',
    dest_kept: 'Sin cambios — va a *{place}* como estaba, *{fare}*. Su chófer ya lo sabe.',
    dest_asked: 'Le pregunté a su chófer por *{place}* — nada cambia hasta que diga que puede llevarlo. Le aviso igualmente.',
    dest_refused: 'Su chófer no puede llevarlo allí, así que va a *{place}* como estaba, *{fare}*. Escríbanos si eso no le sirve.',
    pickup_far: '⚠️ Usted dijo *{said}*, pero el punto que envió parece ser *{pinned}*.',
    pickup_far_named: '⚠️ Usted dijo *{said}*, pero el punto que envió está a {km}, en *{pinned}*.',
    pickup_fares: 'Importa para la tarifa: desde {said} son {said_fare}, desde {pinned} son {pin_fare}.',
    pickup_which: '¿En cuál está? Si está en {pinned}, toque abajo y lo calculo desde allí. Si está en {said}, envíeme el punto otra vez.',
    pickup_here: 'Estoy en el punto',
    pickup_again: 'Enviar de nuevo',
    pickup_area_one: '*{said}* — ¿el de *{place}*?',
    pickup_area_many: 'Hay más de un *{said}*. ¿Cuál de ellos?',
    pickup_area_lots:
      'Hay más de un *{said}* — {count} en total:\n\n{list}\n\nToca *{button}* abajo para elegir, o escribe el número.',
    pickup_area_region:
      '*{said}* está en {count} sitios del país. ¿En qué zona estás?\n\n{list}\n\nToca *{button}* abajo, o escribe el número.',
    pickup_area_pick: 'Elegir un sitio',
    pickup_area_pick_area: 'Elegir una zona',
    pickup_area_elsewhere: 'Otra zona',
    pickup_area_no: 'Otro sitio',
    pickup_unplaced: 'Toque abajo para enviar su punto exacto de recogida, así el chófer llega directo a usted — o dígame dónde buscarlo y en qué zona está (Kitty, Diamond, Parika): frente a qué lugar, o a cuántas casas de qué esquina, y hacia qué lado. La zona es lo que me permite calcular el precio.',
    pick_button: 'Elegir lugar',
    pick_which_place: 'Hay más de un *{said}*, en caminos distintos al salir de la ciudad. ¿Cuál es?',
    parcel_size_ask: '📦 ¿De qué tamaño es? El viaje ya está cotizado — esto es lo que añade la carga.',
    parcel_size_ask_priced:
      '📦 ¿De qué tamaño es? El viaje en sí es *{fee}* — esto es lo que añade la carga encima.',
    parcel_size_button: 'Elija un tamaño',
    parcel_size_small: 'Pequeño',
    parcel_size_small_eg: 'Documentos, sobre, teléfono — {adds}',
    parcel_size_medium: 'Mediano',
    parcel_size_medium_eg: 'Caja de zapatos, bolso, portátil — {adds}',
    parcel_size_large: 'Grande',
    parcel_size_large_eg: 'Maleta, cajón, nevera portátil — {adds}',
    parcel_size_extra: 'Extra grande',
    parcel_size_extra_eg: 'Barril, nevera, más de uno — {adds}',
    parcel_size_adds_nothing: 'no añade nada',
    parcel_size_got: '{size} — anotado. El envío es {fee}.',
    checkout_street_ask: '¿Cuál es la dirección en {place}? Número de lote y calle — o una referencia, como frente a la escuela o el tercer portón después de la iglesia. Lo que sirva para llegar a la puerta correcta.',
    street_skip_already: 'El mapa ya está omitido — una dirección o una referencia es lo único que falta para llegar a la puerta correcta.',
    checkout_not_a_door:
      '*{said}* responde a otra pregunta — ya lo tengo anotado. Lo que me falta es la puerta en {place}: número de lote y calle, o una referencia como frente a la escuela.',
    checkout_not_a_name:
      '*{said}* responde a otra pregunta — ya lo tengo anotado. ¿Cómo lo llamo? El asociado pregunta por un nombre en la puerta.',
    checkout_time_noted:
      '*{said}* — anotado, y va en el pedido para su asociado. Toque *{book}* cuando esté listo y lo envío.',
    checkout_name_ask: '¿A nombre de quién va la entrega?',
    checkout_name_ask_welcome:
      '¿A nombre de quién va la entrega? Es su primer pedido, así que le abonamos *{points} puntos* cuando llegue esta entrega — *{reward} puntos* son *{value}* de descuento en un pedido.',
    checkout_gate_parcel: '📦 {contents}{nl}Para *{to}* en {where}{nl}*Envío {fee}*, se cobra a usted en la recogida.{nl}{nl}¿Lo reservo?',
    checkout_gate: '{items}{nl}Envío a {place} — {fee}{nl}*Total {total}*, en efectivo al asociado en su puerta.{nl}{nl}A nombre de *{name}*, en {where}.{spot}{nl}{nl}¿Hago el pedido?',
    checkout_no_spot: 'No envió la ubicación exacta — su asociado le llamará cuando esté cerca.',
    checkout_note_back: 'Para el asociado: _{note}_',
    checkout_kitchen_note: '📝 Para la cocina: {note}',
    checkout_wanted: '🕒 Lo quiere: {when}',
    checkout_points_off: '⭐ Puntos −{value}',
    checkout_receiver_pays: '💵 {name} paga en la puerta.',
    checkout_at_pin: 'el punto que marcó en {place}',
    checkout_failed: 'Algo falló al registrar el pedido y no se ha pedido nada. Déjeme revisarlo — un momento.',
    lost_thread: 'Perdón, me perdí ahí. ¿Puede repetirlo?',
    checkout_the_shop: 'La tienda',
    checkout_booked_parcel: 'Paquete {order} reservado. Le aviso en cuanto un asociado lo tome.',
    addr_pin_first: 'Antes de preguntar a su asociado: envíe su punto exacto en *{place}* en el mapa, para que vea la puerta al responder — o pulse Omitir y le pregunto igual.',
    pin_asked_by_rider: 'Su asociado va en camino con {order} y no encuentra la puerta. Envíe su punto exacto en el mapa y llegará directo — o pulse Omitir y le llamará.',
    addr_pin_ask: 'Ahora envíe su punto exacto en *{place}* en el mapa y el asociado llegará a la puerta — o pulse Omitir y le llamarán al acercarse.',
    spot_skipped: 'Sin problema — el asociado le llamará al acercarse.',
    addr_pinned: 'Listo — su asociado ya tiene el punto en su mapa.',
    addr_changed: 'Listo — {order} va a *{place}*. Nuevo total *{total}*. Su asociado ya lo sabe.',
    addr_kept: 'Su asociado no puede llevarlo allí, así que {order} va a *{place}* como se reservó. Escríbanos si eso no le sirve.',
    addr_asked: 'Le pregunté a su asociado por *{place}* — nada cambia hasta que diga que puede llevarlo. Le aviso igualmente.',
    checkout_placed: 'Pedido {order} registrado. {kitchen} lo confirmará en breve y le aviso en cuanto salga.',
    checkout_cancelled: 'Lo dejamos ahí — no se ha pedido nada. Su cesta sigue aquí cuando quiera.',
    aisles_head: '🛒 *La tienda* — {n} secciones. Esto es todo lo que tenemos:',
    aisle_items_how: '_Responda con una letra y cuántos — *a x2* — o escriba directamente lo que quiere. Un número es siempre una sección y una letra siempre algo del estante._',
    aisle_basket: '🛒 Cesta · {total}',
    aisle_checkout: '✅ Pagar',
    basket_head: '🛒 *Su cesta*',
    basket_total: '*Productos {goods}* — el envío se calcula cuando diga a dónde va.',
    basket_how: 'Para cambiar algo: *a x3* lo pone en tres, *a x0* lo quita. O simplemente dígalo.',
    basket_minimum: '🛒 Su cesta es de *{goods}*, y el pedido mínimo que podemos enviar es *{least}* — faltan *{short}*. Añada algo y listo.',
    basket_empty: 'Su cesta está vacía. Elija una sección, o escriba lo que quiere.',
    aisles_how: 'Responda con el número de una sección — *1* a *{last}* — para ver qué hay en ella.{nl}{nl}Pulse *Salir de víveres* para volver al menú principal; dentro de una sección hay un botón *Secciones* para volver a esta página.',
    aisles_empty: 'Todavía no hay nada en los estantes. Escríbanos y alguien lo resolverá.',
    aisle_back: '🛒 Secciones',
    aisle_leave: '⬅️ Salir de víveres',
    pick_drop_ask: '¿Dónde entregamos?',
    pick_from_ask: '¿De dónde le recogemos?',
    pick_to_ask: '¿Y a dónde va?',
    pick_or_type: 'Solo escríbalo — Diamond, Beterverwagting, BV. O toque abajo para ver la lista.',
    pick_or_type_from: 'Escriba la dirección completa — número de lote o casa, calle y pueblo. O marque el punto exacto en el mapa de abajo. También puede tocar para ver la lista.',
    drop_heard_time: '{said} — anotado, va en el pedido.',
    drop_wants_at: 'Lo quiere {said}.',
    drop_heard_place: 'Conozco {said} — solo necesito la zona en la que está para calcular la entrega.',
    drop_heard_other: 'Tengo anotado {said}.',
    drop_still_need: 'Lo que necesito primero es la ZONA, para calcular la entrega.',
    pick_corridor_ask: '¿Qué parte de {corridor}?',
    pick_saved: 'Su dirección guardada',
    pick_saved_door: "Su dirección habitual — {door} · {fee}",
    pick_usual_line: "¿El mismo sitio que la última vez? Su dirección habitual es *{door}* — toque la primera fila, o escriba *usual address*.",
    pick_recent: 'Ya ha usado este lugar',
    pick_usual_trip: 'desde {from} · {fare}',
    pick_did_you_mean: '🚕 No conozco *{said}*. ¿Quiso decir uno de estos?',
    pick_in_place: 'en {place}',
    pick_back: '⬅️ Volver a las zonas',
    pick_menu: '⬅️ Menú principal',
    pick_type: '✏️ Escribir el nombre',
    pick_more: 'Más lugares',
    pick_more_hint: '{n} lugares más, los más cercanos primero',
    pick_more_plain: '{n} lugares más en esta zona',
    pick_type_hint: 'Más rápido que buscar — escríbalo como quiera',
    pick_corridor_help_from: 'Mejor escríbalo — como quiera escribirlo, yo lo encuentro.',
    pick_corridor_help_to: 'De más cerca a más lejos. Toque Más lugares, o escriba el nombre — es más rápido.',
    pick_fare_unknown: 'Tarifa acordada con el chófer',
    returned_to_sender: 'El paquete {order} vuelve a usted — {name} no pudo recibirlo. El asociado de entrega lo llevará al lugar donde lo recogió. La tarifa cubre el viaje, que sí se hizo, por lo que no se reembolsa.',
    returned_nobody_home: 'El pedido {order} ha regresado — no había nadie en la puerta para recibirlo. Escríbanos cuando pueda y organizamos otra entrega.',
    delivered_confirmed: 'Pedido {order} entregado.' + chr10 + 'Código de entrega: confirmado.',
    delivered_unverified: 'Pedido {order} entregado.' + chr10 + 'Código de entrega: no confirmado.',
    delivered_check: chr10 + chr10 + '¿Algo va mal con este pedido? Escríbanos.',
    door_code_for: chr10 + chr10 + 'El código de entrega es *{code}* \u2014 déselo a {name}, quien se lo dirá al asociado de entrega en la puerta, para que sepamos que el pedido llegó a las manos correctas.',
    door_code: chr10 + chr10 + 'Su código de entrega es *{code}* — dígaselo al asociado de entrega en la puerta, para que sepamos que su pedido llegó a las manos correctas.',

    cancel_sorry: 'Lo sentimos {name} —',
    cancel_done: 'Listo {name} —',
    cancel_by_outlet: '*{outlet}* ha cancelado su pedido',
    cancel_plain: 'El pedido {order} ha sido cancelado',
    cancel_plain_taxi: 'El viaje {order} ha sido cancelado',
    cancel_with_reason: '{opening} {subject}: {reason}. No se ha cobrado nada.',
    cancel_no_reason: '{opening} {subject}. No se ha cobrado nada.',

    reason_sold_out: 'a la cocina se le ha acabado algo del pedido',
    reason_too_busy: 'la cocina está demasiado ocupada para aceptarlo ahora',
    reason_closing: 'la cocina está cerrando por hoy',
    reason_customer: 'usted nos pidió cancelarlo',
    reason_undeliverable: 'no pudimos llegar a la dirección',

    opening_taxi:
      'Un coche. 🚕 ¿De dónde le recogemos, a dónde va y a qué hora? Dígame también cuántas personas son y le buscaré un coche.' +
      chr10 +
      chr10 +
      'Le diré la tarifa antes de reservar nada.',
    opening_grocery:
      'Supermercado entonces. Dígame qué necesita — escriba una lista, envíe una foto, o simplemente dígamelo.',
    opening_parcel:
      'Envío de paquetes. Necesito saber de dónde sale, a dónde va y quién lo recibe.',
    opening_other:
      'Sin problema — dígame qué necesita y lo paso directamente al equipo con su número.',

    outlets_cooking_now: 'Cocinas abiertas ahora mismo:',
    outlets_none_cooking: 'Ninguna cocina está abierta ahora mismo:',
    outlets_switch_groceries: 'Envíe *menu* si prefiere hacer la compra del supermercado.',
    outlets_none_setup:
      'Todavía no hay restaurantes disponibles, así que no hay de dónde pedir — pero puedo ayudarle con el supermercado. Envíe *menu* para cambiar.',
    outlet_minutes: '{n} min',
    outlet_delivery: 'envío {total}',
    outlet_min_order: 'mínimo {total}',
    outlet_paused: 'cocina en pausa',
    outlet_opens: 'abre {time}',
    outlet_closed: 'cerrado',

    signoff_order_again: '¡Buen provecho! Escríbanos cuando quiera para pedir de nuevo. 💬',
    signoff_next_time: '¡Buen provecho, hasta la próxima! 👋',
    signoff_meal: '¡Buen provecho! 🍽️',
    signoff_food: '¡Que aproveche! 😋',
    signoff_enjoy: '¡Que lo disfrute! 😊',
    signoff_every_bite: '¡Disfrute cada bocado! 😋',
    signoff_appetit: '¡Buen provecho! 🥘',
    signoff_just_right: '¡Espero que todo esté tal como lo quería! 😊',
    signoff_see_you_next: '¡Hasta la próxima! 👋',
    signoff_next_order: 'Escríbanos cuando quiera para su próximo pedido. 💬',
    signoff_here_for_you: 'Estamos aquí cuando nos necesite. 🙌',
    signoff_rest_of_day: '¡Que tenga un buen día! ☀️',
    signoff_moved_any_time: 'Escríbanos cuando necesite enviar algo. 💬',
    signoff_trusting_us: 'Gracias por confiarnos el envío. 📦',
    signoff_next_one: 'Aquí estamos para el próximo. 🙌',
    signoff_carried: 'Cuando necesite llevar algo, ya sabe dónde estamos. 💬',
    signoff_good_to_help: 'Un gusto poder ayudar. 👋',
  },

  pt: {
    welcome: 'Bem-vindo a {store}! 👋',
    welcome_back: 'Bem-vindo de volta a {store}, {name}! 👋',
    how_can_we_help: 'Em que podemos ajudar hoje?',
    reply_with_number: 'Responda com o número.',
    kitchens_page: '\uD83C\uDF7D\uFE0F *Todas as cozinhas* \u2014 veja todas numa página:{nl}{link}',

    service_taxi: 'Táxi',
    service_grocery: 'Compras de supermercado',
    service_restaurant: 'Pedido de restaurante',
    service_parcel: 'Entrega de encomendas',
    service_other: 'Outro',
    here_at: '📍 Você está em *{place}*.',
    named_a_place:
      '📍 *{place}* — anotado. Ainda não sei se quer um carro até lá, comida, compras ou enviar algo.',
    menu_did_not_catch:
      'Não percebi para qual destes é — diga-me o número e eu trato do resto.',
    here_car_only: '🚕 Um carro daqui, então.',
    here_which: 'Quer um carro daqui, ou algo recolhido daqui?',
    here_taxi_btn: 'Táxi',
    here_delivery_btn: 'Entrega',

    confirmed:
      'Obrigado {name} — o pedido {order} está confirmado. Avisaremos quando estiver a caminho.',
    on_the_way:
      '{name}, o seu pedido {order} está a caminho 🛵\nTotal {total}, a pagar ao associado de entrega.',
    delivered: 'Pedido {order} entregue.',
    thanks_grocery: 'Obrigado por comprar connosco!',
    thanks_store: 'Obrigado por escolher {store}!',

    receipt_title: 'Recibo',
    receipt_goods: 'Produtos',
    receipt_delivery: 'Entrega',
    receipt_total: 'Total',
    receipt_paid_cash: 'pago em dinheiro',
    receipt_paid_card: 'pago com cartão',
    receipt_parcel_fee: 'Taxa de entrega',
    receipt_paid_at_pickup: 'pago na coleta',
    pin_elsewhere: 'Não está lá agora? Arraste o mapa, ou procure o local, antes de enviar.',
    returned_wrong_code: 'A encomenda {order} está a voltar para si — o código que {name} deu não coincidiu, por isso o associado de entrega não a entregou. Confirme com {name} que tinha o código que lhe passou. A taxa cobre a viagem, que foi feita, por isso não é reembolsada.',
    parcel_on_the_way: 'A encomenda {order} foi recolhida e está a caminho de {name}.',
    taxi_confirmed: 'Obrigado {name} — o seu chofer está a caminho para o recolher. Viagem {order}. 🚕',
    fare_quote:
      '🚕 De *{from}* para *{to}* são *{fare}*, a pagar ao chofer.{nl}A espera depois da recolha é cobrada à parte.',
    fare_quote_unpriced:
      '🚕 Não temos tarifa fixa de *{from}* para *{to}*, por isso acerta com o chofer antes de partir.',
    fare_quote_which: '🚕 *{said}* é mais do que um lugar. Qual deles?{nl}{options}',
    fare_quote_unknown:
      '🚕 Não temos tarifa fixa para {missing}, por isso acerta essa com o chofer antes de partir.',
    fare_quote_need_from: '🚕 De onde é que o carro o apanharia?',
    fare_quote_need_to: '🚕 E para onde vai?',
    taxi_booked: '✅ Reservado — viagem *{order}*.{nl}De {from} para {to}{nl}*Tarifa {fare}*, a pagar ao chofer. A espera após a recolha é cobrada à parte.{nl}{nl}Estou a procurar um carro e aviso assim que houver um a caminho.',
    taxi_booked_unpriced: '✅ Reservado — viagem *{order}*.{nl}De {from} para {to}{nl}A tarifa é combinada com o chofer.{nl}{nl}Estou a procurar um carro e aviso assim que houver um a caminho.',
    taxi_on_the_way: '{name}, está a caminho 🚕',
    taxi_fare_with_driver: 'A tarifa é combinada com o chofer.',
    taxi_fare_quoted: 'A sua tarifa é *{fare}*, a pagar ao chofer. A espera após a recolha é cobrada à parte.',
    taxi_fare_from: 'A sua tarifa é *{fare}*, a pagar ao chofer — calculada a partir de *{place}*, a zona mais próxima do ponto que enviou. A espera após a recolha é cobrada à parte.',
    taxi_dropped_off: 'Viagem {order} concluída — chegou ao destino. 🚕',
    taxi_no_show: 'A viagem {order} foi encerrada — o chofer não o encontrou no local de recolha. Escreva-nos quando estiver pronto e enviaremos outro carro.',
    taxi_driver_outside:
      '🚕 O seu chofer está lá fora e vai dizer-lhe o seu código de segurança *{code}* antes de entrar.',
    taxi_driver_outside_nocode: '🚕 O seu chofer está lá fora.',
    taxi_car_due:
      '🚕 Por agora não há ninguém na sua zona, mas um carro chega a *{place}* por volta das *{clock}*, a terminar outra viagem.{nl}{nl}Quer que lhe peça para o apanhar depois? De qualquer maneira eu aviso.',
    taxi_car_due_nofare:
      '🚕 Por agora não há ninguém na sua zona, mas um carro chega a *{place}* por volta das *{clock}*, a terminar outra viagem.{nl}{nl}Quer que lhe peça para o apanhar depois?',
    taxi_safety_code: '🔐 O seu código de segurança é *{code}*. O chofer vai dizer-lhe estes quatro algarismos antes de entrar. Se disser outros, não entre no carro — escreva-nos.',
    points_earned: '⭐ *+{points} pontos* por esta entrega.',
    points_welcome: '🎁 *+{points} pontos* de boas-vindas — obrigado pelo seu primeiro pedido.',
    points_to_go: 'Tem *{points} pontos* — *faltam {togo}* para {value} de desconto.',
    points_ready: 'Tem *{points} pontos* — são *{value}* de desconto num pedido, quando quiser.',
    points_joined: '⭐ Já faz parte.',
    points_joined_named: '⭐ Já faz parte, {name}.',
    points_how: 'Cada entrega para este número soma pontos: {earn} numa entrega de {fee}, e {reward} pontos são {value} de desconto.',
    points_none_yet: 'Ainda não tem pontos — a sua próxima entrega será a primeira a somar.',
    points_where: 'Use-os em compras ou comida de restaurante que pedir aqui comigo. Não servem para um táxi, uma encomenda nem uma entrega que um restaurante lhe envie.',
    points_ready_many: 'Tem *{points} pontos* — são *{value}*, *{each}* de desconto em cada pedido, quando quiser.',
    points_use_hint: 'Basta dizer *usar os meus pontos*.',
    points_deliveries: 'Mais cerca de {n} entregas para {zone}.',
    points_one_delivery: 'Mais uma entrega para {zone}.',
    points_used: 'Recompensa usada: *{points} pontos* — *{value}* de desconto.',
    receipt_reward: 'Recompensa',
    receipt_fare: 'Tarifa',
    receipt_waiting: 'Espera',
    receipt_trip: 'Viagem',
    receipt_points: 'Ganhou *{points} pontos* nesta viagem.',

    opening_taxi_picked:
      'Um carro então. 🚕 Digo-lhe a tarifa antes de reservar seja o que for.',
    fare_book: 'Reservar',
    // PLACE AN ORDER, BOOK A RIDE. In a restaurant "book" means
    // reserve a table, and this button is the last screen before the
    // money. `fare_book` keeps the taxi and the parcel, where you do
    // book a car and a collection.
    fare_place_order: 'Fazer pedido',
    usual_address_unknown: "Ainda não tenho um endereço seu guardado, então só desta vez:",
    usual_address_read_back: "A usar a sua morada habitual — *{who}*, {door}.",
    usual_address_read_back_door: "A usar a sua morada habitual — {door}.",
    door_read_back: "Entrega para *{who}*, {door}.",
    door_read_back_alone: "Entrega em {door}.",
    checkout_order_not_a_door: "Isso parece outro pedido e não um endereço — guardei o que já tinha. O que preciso é da porta em {place}: número do lote e rua, ou um ponto de referência.",
    fare_change: 'Mudar destino',
    fare_cancel: 'Cancelar',
    taxi_cancelled: 'Sem problema — não foi reservado nada. Envie *menu* quando precisar de nós.',
    spot_ask_from: '*{place}* — certo. Toque abaixo para enviar o seu ponto exato de recolha e o chofer vai direto ter consigo em vez de o procurar. Ainda não está aí, ou prefere não enviar? Continue a responder abaixo — a reserva não fica à espera.',
    spot_ask_drop: '*{place}* — certo, a entrega custa {fee}. Toque abaixo para enviar o seu ponto exato e o associado vai direito à sua porta. Sem mapa? Responda *ignorar* — ou escreva algo que ele deva saber (um portão, um andar, uma referência).',
    spot_ask_drop_again: 'Toque abaixo para enviar o seu ponto exato e o associado vai direito à sua porta. Sem mapa? Responda *ignorar* — ou escreva algo que ele deva saber (um portão, um andar, uma referência).',
    order_btn_place: 'Fazer o pedido',
    gate_type_cancel: 'Mudou de ideia? Escreva *cancelar* e nada é pedido — o seu cesto fica como está.',
    running_total: 'A entrega para *{place}* custa {fee}, então o pedido fica em {total}.',
    order_btn_edit: 'Editar pedido',
    order_btn_address: 'Mudar destino',
    order_edit_how: 'Diga-me o que mudar — por exemplo *tire o pargo*, ou *que sejam duas sopas*.',
    order_address_where: 'Sem problema.',
    order_place_lead: 'Certo, vamos pôr isto a andar.',
    street_took_as_name: '*{said}* — anotei isso como o nome para a entrega.',
    order_page_tap: 'Ou toque aqui para abrir:',
    kitchens_page_button: 'Todas as cozinhas',
    kitchens_many: 'Agora mesmo há {count} cozinhas a cozinhar.{nl}{nl}*Diga-me o nome* da que quer, como _{a}_ ou _{b}_, e abro o cardápio.',
    page_order_title: 'Pedido',
    page_all_kitchens: 'Todas as cozinhas',
    page_ask_about: 'Pergunte-nos sobre',
    page_message_us: 'fale connosco',
    page_one_fewer: 'Menos um {dish}',
    page_one_more: 'Mais um {dish}',
    page_take_menu: 'Leve este cardápio consigo',
    page_scan: 'Digitalize o código para abrir este cardápio no seu telemóvel.',
    page_or_whatsapp: 'Ou envie-nos uma mensagem de WhatsApp a dizer',
    page_prices_food: 'Os preços são só da comida. A entrega depende de onde está e é somada quando der a sua morada.',
    page_usual: 'Entregar na minha morada habitual',
    page_usual_small: 'Vamos repeti-la no chat antes de enviar seja o que for.',
    page_order_wa: 'Pedir pelo WhatsApp',
    page_copy: 'Copiar',
    page_copy_title: 'Copiar o pedido para colar no chat',
    page_copied: 'Copiado. Cole no chat e envie.',
    page_copy_prompt: 'Copie isto e cole no chat:',
    page_not_taking: 'De momento não aceita pedidos',
    page_view_menu: 'Ver o cardápio',
    page_coming_soon: 'Em breve',
    page_closed: 'Fechado',
    page_kitchens_today: 'Cozinhas a entregar hoje',
    page_tap_kitchen: 'Toque numa cozinha para ver o cardápio e montar o seu pedido.',
    pin_title: 'Onde o vamos buscar?',
    pin_drag: 'Mova o mapa até o pino ficar no sítio certo. Junte os dedos para aproximar.',
    pin_send: 'Enviar este ponto',
    pin_here: 'Usar a minha localização',
    pin_said: 'Ponto de recolha: {coords}',
    pin_no_map: 'O mapa ainda não está configurado. Envie a sua localização no chat, com o clipe.',
    pin_back: 'Voltar ao chat',
    pin_there_is: 'O destino é aqui',
    pin_sends_both: 'Ao tocar aqui abre o WhatsApp com os dois pontos.',
    pin_here_is: 'A recolha é aqui',
    pin_to_is: 'Destino: {coords}',
    pin_move_it: 'Mova o mapa até onde vai.',
    pin_both_offer: 'Ou marque os dois pontos num mapa — onde o recolhemos e para onde vai.',
    pin_both_label: 'Abrir o mapa',
    taxi_map_both: 'Marque os dois pontos num mapa — onde o recolhemos e para onde vai.',
    taxi_map_to: 'Agora marque no mapa para onde vai.',
    pin_title_drop: 'Onde entregamos?',
    pin_drag_drop: 'Mova o mapa até o pin estar na sua porta. Junte os dedos para aproximar.',
    pin_send_drop: 'Enviar este local',
    pin_said_drop: 'Ponto de entrega: {coords}',
    pin_on_map: 'Ou marque num mapa',
    pin_title_to: 'Para onde vai?',
    pin_drag_to: 'Mova o mapa até o pin estar onde quer descer.',
    pin_next: 'Seguinte: para onde',
    pin_step_back: 'Voltar à recolha',
    pin_send_both: 'Enviar os dois pontos',
    pin_said_to: 'Ponto de destino: {coords}',
    pin_from_is: 'Recolha: {coords}',
    shelf_home_cooking: 'Comida caseira guianense',
    shelf_roti_curry: 'Roti e caril',
    shelf_chinese: 'Chinês e chowmein',
    shelf_barbecue: 'Churrasco e grelhados',
    shelf_bakery: 'Padaria e doces',
    shelf_snacks: 'Petiscos e comida rápida',
    shelf_more: 'Mais cozinhas',
    kitchens_tap: 'Toque numa cozinha acima para abrir o cardápio e pedir.',
    order_page_button: 'Cardápio',
    order_page_body: '\uD83D\uDCCB *Cardápio* — monte o pedido na página e envie de uma vez:{nl}{link}',
    spot_ask_drop_for: '*{place}* — certo, a entrega é {fee}. Toque abaixo para enviar o ponto exacto de {who} e o associado vai directo até lá. Sem mapa? Responda *saltar* — ou escreva algo que deva saber (um portão, um andar, uma referência).',
    spot_ask_drop_journey: '*{place}* — certo, a viagem custa {fee}. Toque abaixo para enviar o seu ponto exato e o associado vai direito à sua porta. Sem mapa? Responda *ignorar* — ou escreva algo que ele deva saber (um portão, um andar, uma referência).',
    spot_ask_to: '*{place}* — certo. Se sabe o local exato, envie-o no mapa e o chofer leva-o mesmo até lá.',
    end_noted: '*{place}* — certo.',
    spot_same_as_pickup: 'Esse é o ponto onde o vão buscar — a cerca de {km} dele.{nl}{nl}O WhatsApp envia onde está parado se não mexer no mapa. Se vai para outro sítio, arraste o mapa ou procure o lugar antes de enviar — ou diga-me a zona.',
    spot_saved_both: 'Os dois pontos ficaram marcados.',
    spot_send: '📍 Enviar local',
    spot_skip: 'Ignorar',
    pin_far: 'Esse ponto fica a cerca de {km} de *{place}*, e a entrega está calculada para {place}.',
    pin_far_named: 'Esse ponto fica a {km} de *{place}* — está em *{near}*. A entrega está calculada para {place}.',
    pin_send_again: 'Toque abaixo e envie o ponto em *{place}*. Sem mapa? Responda *ignorar* e diga-me a rua.',
    pin_keep: 'Sim, está certo',
    pin_again: 'Enviar outra vez',
    street_elsewhere: '⚠️ Escolheu *{place}*, mas essa morada parece ser de *{named}*.',
    street_elsewhere_km: '⚠️ Escolheu *{place}*, mas essa morada parece ser de *{named}* — a cerca de {km}.',
    street_which: 'Qual é? Toque *{move}* para enviar para {named} por {fee}, ou *{again}* para me dar a morada em {place}.',
    street_move: 'Mudar a aldeia',
    street_again: 'Corrigir morada',
    menu_intro_food: 'Isto é o que {name} está a cozinhar:',
    menu_intro_shop: 'Isto é o que temos:',
    nobody_out: 'Uma coisa a saber: não há ninguém a fazer entregas neste momento, por isso não consigo levar-lhe um pedido agora.',
    nobody_out_held: 'A sua lista fica tal como está — {what}.',
    nobody_out_back: 'Volto a falar consigo assim que houver alguém disponível.',
    wait_taxi: '🚕 Já há um carro na estrada.{nl}{nl}{what} — ainda quer?',
    wait_taxi_trip: '🚕 Já há um carro na estrada.{nl}{nl}*{from}* para *{to}*',
    wait_taxi_no_fare: 'O seu chofer combina a tarifa consigo — não é uma viagem que a tabela cubra.',
    wait_order: '🛵 Já há alguém na estrada.{nl}{nl}{what}{nl}{nl}Faço o pedido?',
    wait_parcel: '📦 Já há alguém na estrada.{nl}{nl}{what}{nl}{nl}Ponho isto a andar?',
    wait_go_taxi: 'Sim, mande',
    wait_go_order: 'Fazer o pedido',
    wait_go_parcel: 'Reservar',
    wait_no: 'Agora não',
    wait_dropped: 'Sem problema — escreva quando quiser e volto a ver.',
    wait_gone: 'Desculpe — esse acabou de ser tomado. Continua a ser o primeiro e aviso assim que houver outro.',
    spot_prompt_from: 'Toque abaixo para enviar onde está exatamente.',
    spot_prompt_to: 'Toque abaixo para enviar o local exato para onde vai.',
    spot_saved_from: 'Certo — é aí que o chofer o vai buscar. 📍',
    spot_saved_to: 'Certo — é para aí que o chofer o vai levar. 📍',
    spot_late: '📍 Certo — esse ponto já está em *{order}* e o chofer foi avisado. Ele vai ao ponto exato em vez de procurar por {where}.',
    spot_late_waiting: '📍 Certo — esse ponto já está em *{order}*. Quem pegar vai ao ponto exato em vez de procurar por {where}.',
    dest_ask: 'O seu chofer diz que agora vai para *{place}*. Isso faz a tarifa *{now}* em vez de *{was}*.',
    dest_gone: 'Isso já ficou resolvido — não há nada a responder.',
    dest_ack: 'Entendido',
    dest_keep: 'Não, como reservado',
    dest_changed: 'Pronto — vai para *{place}*, *{fare}*. O seu chofer já sabe.',
    dest_kept: 'Sem alteração — vai para *{place}* como reservado, *{fare}*. O seu chofer já sabe.',
    dest_asked: 'Perguntei ao seu chofer sobre *{place}* — nada muda até ele dizer que consegue lá ir. Aviso de qualquer forma.',
    dest_refused: 'O seu chofer não consegue levá-lo lá, por isso vai para *{place}* como reservado, *{fare}*. Escreva-nos se isso não servir.',
    pickup_far: '⚠️ Disse *{said}*, mas o ponto que enviou parece ser *{pinned}*.',
    pickup_far_named: '⚠️ Disse *{said}*, mas o ponto que enviou fica a {km}, em *{pinned}*.',
    pickup_fares: 'Conta para o preço: de {said} são {said_fare}, de {pinned} são {pin_fare}.',
    pickup_which: 'Em qual está? Se está em {pinned}, toque abaixo e calculo a partir daí. Se está em {said}, envie-me o ponto outra vez.',
    pickup_here: 'Estou no ponto',
    pickup_again: 'Enviar outra vez',
    pickup_area_one: '*{said}* — o de *{place}*?',
    pickup_area_many: 'Há mais de um *{said}*. Qual deles?',
    pickup_area_lots:
      'Há mais de um *{said}* — {count} no total:\n\n{list}\n\nToque em *{button}* abaixo para escolher, ou escreva o número.',
    pickup_area_region:
      '*{said}* fica em {count} lugares do país. Em que zona está?\n\n{list}\n\nToque em *{button}* abaixo, ou escreva o número.',
    pickup_area_pick: 'Escolher um lugar',
    pickup_area_pick_area: 'Escolher uma zona',
    pickup_area_elsewhere: 'Outra zona',
    pickup_area_no: 'Outro sítio',
    pickup_unplaced: 'Toque abaixo para enviar o seu ponto exato de recolha, para o chofer ir direito a si — ou diga-me onde o procurar e em que zona fica (Kitty, Diamond, Parika): em frente a que lugar, ou a quantas casas de que esquina, e para que lado. A zona é o que me deixa calcular o preço.',
    pick_button: 'Escolher local',
    pick_which_place: 'Há mais do que um *{said}*, em estradas diferentes à saída da cidade. Qual deles?',
    parcel_size_ask: '📦 Qual é o tamanho? A viagem já está cotada — isto é o que a carga acrescenta.',
    parcel_size_ask_priced:
      '📦 Qual é o tamanho? A viagem em si é *{fee}* — isto é o que a carga acrescenta por cima.',
    parcel_size_button: 'Escolha o tamanho',
    parcel_size_small: 'Pequeno',
    parcel_size_small_eg: 'Documentos, envelope, telemóvel — {adds}',
    parcel_size_medium: 'Médio',
    parcel_size_medium_eg: 'Caixa de sapatos, mala de mão, portátil — {adds}',
    parcel_size_large: 'Grande',
    parcel_size_large_eg: 'Mala, caixa, geleira — {adds}',
    parcel_size_extra: 'Muito grande',
    parcel_size_extra_eg: 'Barril, frigorífico, mais do que um — {adds}',
    parcel_size_adds_nothing: 'não acrescenta nada',
    parcel_size_got: '{size} — anotado. A entrega é {fee}.',
    checkout_street_ask: 'Qual é a morada em {place}? Número do lote e rua — ou uma referência, como em frente à escola ou o terceiro portão depois da igreja. O que servir para chegarem à porta certa.',
    street_skip_already: 'O mapa já foi saltado — uma morada ou uma referência é a única coisa que falta para chegar à porta certa.',
    checkout_not_a_door:
      '*{said}* responde a outra pergunta — já está anotado. O que me falta é a porta em {place}: número do lote e rua, ou uma referência como em frente à escola.',
    checkout_not_a_name:
      '*{said}* responde a outra pergunta — já está anotado. Como o devo tratar? O associado pergunta por um nome à porta.',
    checkout_time_noted:
      '*{said}* — anotado, e vai no pedido para o seu associado. Toque em *{book}* quando estiver pronto e eu envio.',
    checkout_name_ask: 'E em que nome fica a entrega?',
    checkout_name_ask_welcome:
      'E em que nome fica a entrega? É o seu primeiro pedido, por isso creditamos *{points} pontos* quando esta entrega chegar — *{reward} pontos* são *{value}* de desconto num pedido.',
    checkout_gate_parcel: '📦 {contents}{nl}Para *{to}* em {where}{nl}*Entrega {fee}*, cobrada a si no levantamento.{nl}{nl}Reservo?',
    checkout_gate: '{items}{nl}Entrega para {place} — {fee}{nl}*Total {total}*, em dinheiro ao associado à sua porta.{nl}{nl}Em nome de *{name}*, em {where}.{spot}{nl}{nl}Faço o pedido?',
    checkout_no_spot: 'Não enviou o local exato — o seu associado liga quando estiver perto.',
    checkout_note_back: 'Para o associado: _{note}_',
    checkout_kitchen_note: '📝 Para a cozinha: {note}',
    checkout_wanted: '🕒 Para quando: {when}',
    checkout_points_off: '⭐ Pontos −{value}',
    checkout_receiver_pays: '💵 {name} paga à porta.',
    checkout_at_pin: 'o ponto que marcou em {place}',
    checkout_failed: 'Algo correu mal ao registar o pedido e nada foi pedido. Deixe-me ver outra vez — um momento.',
    lost_thread: 'Desculpe, perdi-me aqui. Pode repetir?',
    checkout_the_shop: 'A loja',
    checkout_booked_parcel: 'Encomenda {order} reservada. Aviso assim que um associado a aceitar.',
    addr_pin_first: 'Antes de perguntar ao seu associado: envie o seu ponto exato em *{place}* no mapa, para ele ver a porta quando responder — ou toque em Saltar e pergunto na mesma.',
    pin_asked_by_rider: 'O seu associado vai a caminho com {order} e não encontra a porta. Envie o seu ponto exato no mapa e ele vai direito lá — ou toque em Saltar e ele liga-lhe.',
    addr_pin_ask: 'Agora envie o seu ponto exato em *{place}* no mapa e o associado vai direito à porta — ou toque em Saltar e ele liga quando estiver perto.',
    spot_skipped: 'Sem problema — o associado liga quando estiver perto.',
    addr_pinned: 'Certo — o seu associado já tem o ponto no mapa dele.',
    addr_changed: 'Feito — {order} vai para *{place}*. Novo total *{total}*. O seu associado já sabe.',
    addr_kept: 'O seu associado não consegue levar lá, por isso {order} vai para *{place}* como reservado. Escreva-nos se isso não servir.',
    addr_asked: 'Perguntei ao seu associado sobre *{place}* — nada muda até ele dizer que consegue lá ir. Aviso de qualquer forma.',
    checkout_placed: 'Pedido {order} registado. {kitchen} confirma em breve e aviso assim que sair.',
    checkout_cancelled: 'Ficamos por aqui — nada foi pedido. O seu cesto continua à espera.',
    aisles_head: '🛒 *A loja* — {n} secções. Isto é tudo o que temos:',
    aisle_items_how: '_Responda com uma letra e quantos — *a x2* — ou escreva directamente o que quer. Um número é sempre uma secção e uma letra é sempre algo da prateleira._',
    aisle_basket: '🛒 Cesto · {total}',
    aisle_checkout: '✅ Finalizar',
    basket_head: '🛒 *O seu cesto*',
    basket_total: '*Produtos {goods}* — a entrega é calculada quando disser para onde vai.',
    basket_how: 'Para mudar algo: *a x3* põe três, *a x0* tira. Ou basta dizer.',
    basket_minimum: '🛒 O seu cesto está em *{goods}*, e o pedido mínimo que conseguimos enviar é *{least}* — faltam *{short}*. Junte alguma coisa e seguimos.',
    basket_empty: 'O seu cesto está vazio. Escolha uma secção, ou escreva o que quer.',
    aisles_how: 'Responda com o número de uma secção — *1* a *{last}* — para ver o que tem lá dentro.{nl}{nl}Toque em *Sair da mercearia* para voltar ao menu principal; dentro de uma secção há um botão *Secções* para voltar a esta página.',
    aisles_empty: 'Ainda não há nada nas prateleiras. Escreva-nos e alguém trata disso.',
    aisle_back: '🛒 Secções',
    aisle_leave: '⬅️ Sair da mercearia',
    pick_drop_ask: 'Onde entregamos?',
    pick_from_ask: 'Onde o vamos recolher?',
    pick_to_ask: 'E para onde vai?',
    pick_or_type: 'É só escrever — Diamond, Beterverwagting, BV. Ou toque abaixo para ver a lista.',
    pick_or_type_from: 'Escreva a morada completa — número do lote ou da casa, rua e povoado. Ou marque o local exato no mapa abaixo. Também pode tocar para ver a lista.',
    drop_heard_time: '{said} — anotado, vai no pedido.',
    drop_wants_at: 'Quer {said}.',
    drop_heard_place: 'Conheço {said} — só preciso da zona onde fica para calcular a entrega.',
    drop_heard_other: 'Tenho {said} anotado.',
    drop_still_need: 'O que preciso primeiro é a ZONA, para calcular a entrega.',
    pick_corridor_ask: 'Que parte de {corridor}?',
    pick_saved: 'A sua morada guardada',
    pick_saved_door: "A sua morada habitual — {door} · {fee}",
    pick_usual_line: "O mesmo sítio da última vez? A sua morada habitual é *{door}* — toque na primeira linha, ou escreva *usual address*.",
    pick_recent: 'Já usou este local',
    pick_usual_trip: 'de {from} · {fare}',
    pick_did_you_mean: '🚕 Não conheço *{said}*. Queria dizer um destes?',
    pick_in_place: 'em {place}',
    pick_back: '⬅️ Voltar às zonas',
    pick_menu: '⬅️ Menu principal',
    pick_type: '✏️ Escrever o nome',
    pick_more: 'Mais locais',
    pick_more_hint: 'Mais {n} locais, os mais próximos primeiro',
    pick_more_plain: 'Mais {n} locais nesta zona',
    pick_type_hint: 'Mais rápido do que procurar — escreva como quiser',
    pick_corridor_help_from: 'Prefira escrever o nome — como quiser escrevê-lo, eu encontro-o.',
    pick_corridor_help_to: 'Do mais perto ao mais longe. Toque em Mais locais, ou escreva o nome — é mais rápido.',
    pick_fare_unknown: 'Tarifa combinada com o chofer',
    returned_to_sender: 'A encomenda {order} está a voltar para si — {name} não a pôde receber. O associado de entrega levá-la-á ao local onde a recolheu. A taxa cobre a viagem, que foi feita, por isso não é reembolsada.',
    returned_nobody_home: 'O pedido {order} voltou — não estava ninguém à porta para o receber. Escreva-nos quando puder e combinamos outra entrega.',
    delivered_confirmed: 'Pedido {order} entregue.' + chr10 + 'Código de entrega: confirmado.',
    delivered_unverified: 'Pedido {order} entregue.' + chr10 + 'Código de entrega: não confirmado.',
    delivered_check: chr10 + chr10 + 'Algo errado com este pedido? Envie-nos uma mensagem.',
    door_code_for: chr10 + chr10 + 'O código de entrega é *{code}* \u2014 dê-o a {name}, que o informará ao associado de entrega à porta, para sabermos que o pedido chegou às mãos certas.',
    door_code: chr10 + chr10 + 'O seu código de entrega é *{code}* — informe-o ao associado de entrega à porta, para sabermos que o seu pedido chegou às mãos certas.',

    cancel_sorry: 'Lamentamos {name} —',
    cancel_done: 'Pronto {name} —',
    cancel_by_outlet: '*{outlet}* cancelou o seu pedido',
    cancel_plain: 'O pedido {order} foi cancelado',
    cancel_plain_taxi: 'A viagem {order} foi cancelada',
    cancel_with_reason: '{opening} {subject}: {reason}. Não foi cobrado nada.',
    cancel_no_reason: '{opening} {subject}. Não foi cobrado nada.',

    reason_sold_out: 'a cozinha ficou sem um dos itens',
    reason_too_busy: 'a cozinha está cheia demais para aceitar agora',
    reason_closing: 'a cozinha está a fechar por hoje',
    reason_customer: 'você pediu para cancelar',
    reason_undeliverable: 'não conseguimos chegar ao endereço',

    opening_taxi:
      'Um carro. 🚕 De onde o buscamos, para onde vai e a que horas? Diga-me também quantas pessoas são e vou procurar-lhe um carro.' +
      chr10 +
      chr10 +
      'Digo-lhe a tarifa antes de reservar seja o que for.',
    opening_grocery:
      'Compras, então. Diga-me o que precisa — escreva uma lista, envie uma foto, ou diga por voz.',
    opening_parcel:
      'Entrega de encomendas. Preciso de saber de onde sai, para onde vai e quem a recebe.',
    opening_other:
      'Sem problema — diga-me o que precisa e passo diretamente à equipa com o seu número.',

    outlets_cooking_now: 'Cozinhas a trabalhar agora:',
    outlets_none_cooking: 'Nenhuma cozinha está aberta agora:',
    outlets_switch_groceries: 'Envie *menu* se preferir fazer compras de supermercado.',
    outlets_none_setup:
      'Ainda não há restaurantes disponíveis, por isso não há onde pedir — mas posso ajudar com as compras. Envie *menu* para mudar.',
    outlet_minutes: '{n} min',
    outlet_delivery: 'entrega {total}',
    outlet_min_order: 'mínimo {total}',
    outlet_paused: 'cozinha em pausa',
    outlet_opens: 'abre {time}',
    outlet_closed: 'fechado',

    signoff_order_again: 'Bom apetite! Escreva-nos quando quiser para pedir novamente. 💬',
    signoff_next_time: 'Bom apetite, até à próxima! 👋',
    signoff_meal: 'Bom apetite! 🍽️',
    signoff_food: 'Aproveite a refeição! 😋',
    signoff_enjoy: 'Aproveite! 😊',
    signoff_every_bite: 'Aproveite cada garfada! 😋',
    signoff_appetit: 'Bom apetite! 🥘',
    signoff_just_right: 'Espero que esteja tudo como queria! 😊',
    signoff_see_you_next: 'Até à próxima! 👋',
    signoff_next_order: 'Escreva-nos quando quiser para o próximo pedido. 💬',
    signoff_here_for_you: 'Estamos aqui sempre que precisar. 🙌',
    signoff_rest_of_day: 'Tenha um bom resto de dia! ☀️',
    signoff_moved_any_time: 'Escreva-nos sempre que precisar de enviar algo. 💬',
    signoff_trusting_us: 'Obrigado por nos confiar a entrega. 📦',
    signoff_next_one: 'Estamos aqui para o próximo. 🙌',
    signoff_carried: 'Quando precisar de levar algo, já sabe onde estamos. 💬',
    signoff_good_to_help: 'Foi um gosto ajudar. 👋',
  },

  zh: {
    welcome: '欢迎来到 {store}！👋',
    welcome_back: '{name}，欢迎回到 {store}！👋',
    how_can_we_help: '今天需要什么服务？',
    reply_with_number: '请回复数字。',
    kitchens_page: '\uD83C\uDF7D\uFE0F *所有餐厅* \u2014 一个页面全部看完：{nl}{link}',

    service_taxi: '出租车',
    service_grocery: '超市代购',
    service_restaurant: '餐厅订餐',
    service_parcel: '包裹递送',
    service_other: '其他',
    here_at: '📍 您在 *{place}*。',
    named_a_place:
      '📍 *{place}* — 收到。我还不确定您是要叫车、点餐、购物，还是寄送东西。',
    menu_did_not_catch:
      '我没看出这是其中哪一项 —— 告诉我序号，我接着办。',
    here_car_only: '🚕 好的，从这里给您叫车。',
    here_which: '您需要从这里叫车，还是从这里取件寄送？',
    here_taxi_btn: '出租车',
    here_delivery_btn: '送货',

    confirmed: '谢谢{name}，订单 {order} 已确认。出发时我们会通知您。',
    on_the_way: '{name}，您的订单 {order} 已出发 🛵\n共计 {total}，请付给配送专员。',
    delivered: '订单 {order} 已送达。',
    thanks_grocery: '感谢您在我们这里购物！',
    thanks_store: '感谢您选择 {store}！',

    receipt_title: '收据',
    receipt_goods: '商品',
    receipt_delivery: '配送',
    receipt_total: '合计',
    receipt_paid_cash: '现金支付',
    receipt_paid_card: '刷卡支付',
    receipt_parcel_fee: '配送费',
    receipt_paid_at_pickup: '取件时已付',
    pin_elsewhere: '现在不在那里？发送前请拖动地图，或搜索该地点。',
    returned_wrong_code: '包裹 {order} 正在退回给您 — {name} 提供的收货码不正确，配送专员因此没有交付。请与 {name} 核对您转告的收货码。费用已用于本次行程，故不予退还。',
    parcel_on_the_way: '包裹 {order} 已提取，正在送往 {name}。',
    taxi_confirmed: '谢谢{name}，您的专车司机正在前往接您。行程 {order}。🚕',
    fare_quote:
      '🚕 *{from}* 到 *{to}* 的车费是 *{fare}*，上车后付给专车司机。{nl}接到您之后的等待时间另行计费。',
    fare_quote_unpriced:
      '🚕 *{from}* 到 *{to}* 没有固定车费，出发前请与专车司机商定。',
    fare_quote_which: '🚕 *{said}* 有不止一个地方，请问是哪一个？{nl}{options}',
    fare_quote_unknown: '🚕 {missing} 没有固定车费，出发前请与专车司机商定。',
    fare_quote_need_from: '🚕 请问车要到哪里接您？',
    fare_quote_need_to: '🚕 您要去哪里呢？',
    taxi_booked: '✅ 已预订 — 行程 *{order}*。{nl}{from} 到 {to}{nl}*车费 {fare}*，请付给专车司机。上车后的等候另行收费。{nl}{nl}我正在为您找车，一有车出发我就立刻通知您。',
    taxi_booked_unpriced: '✅ 已预订 — 行程 *{order}*。{nl}{from} 到 {to}{nl}车费请与专车司机商定。{nl}{nl}我正在为您找车，一有车出发我就立刻通知您。',
    taxi_on_the_way: '{name}，您已出发 🚕',
    taxi_fare_with_driver: '车费请与专车司机商定。',
    taxi_fare_quoted: '您的车费为 *{fare}*，请付给专车司机。上车后的等候另行收费。',
    taxi_fare_from: '您的车费为 *{fare}*，请付给专车司机 — 按离您发送位置最近的地区 *{place}* 计算。上车后的等候另行收费。',
    taxi_dropped_off: '行程 {order} 已完成，您已到达。🚕',
    taxi_no_show: '行程 {order} 已结束，专车司机在接您的地点没有找到您。您准备好后请告诉我们，我们会再派一辆车。',
    taxi_driver_outside:
      '🚕 专车司机已在外面等候，上车前会先告知您安全码 *{code}*。',
    taxi_driver_outside_nocode: '🚕 专车司机已在外面等候。',
    taxi_car_due:
      '🚕 目前您附近没有车，但有一辆车在跑另一趟，约 *{clock}* 会到 *{place}*。{nl}{nl}要我请他们之后来接您吗？无论如何我都会回覆您。',
    taxi_car_due_nofare:
      '🚕 目前您附近没有车，但有一辆车在跑另一趟，约 *{clock}* 会到 *{place}*。{nl}{nl}要我请他们之后来接您吗？',
    taxi_safety_code: '🔐 您的安全码是 *{code}*。上车前专车司机会把这四位数字告诉您。如果数字不符，请不要上车，并立即联系我们。',
    points_earned: '⭐ 本次配送获得 *+{points} 积分*。',
    points_welcome: '🎁 欢迎您 *+{points} 积分*——感谢您的首次下单。',
    points_to_go: '您现有 *{points} 积分*——再 *{togo} 分*即可减 {value}。',
    points_ready: '您现有 *{points} 积分*——相当于订单减 *{value}*，随时可用。',
    points_joined: '⭐ 您已加入。',
    points_joined_named: '⭐ {name}，您已加入。',
    points_how: '送到这个号码的每次配送都能累积积分——{fee} 的配送得 {earn} 分，{reward} 积分可减 {value}。',
    points_none_yet: '目前还没有积分——下一次配送就开始累积。',
    points_where: '在这里向我订购杂货或餐厅食品时可以使用。出租车、包裹，以及餐厅为您安排的配送不能使用积分。',
    points_ready_many: '您现有 *{points} 积分*——共值 *{value}*，每单可减 *{each}*，随时可用。',
    points_use_hint: '告诉我们*使用积分*即可。',
    points_deliveries: '大约再送 {n} 次到{zone}。',
    points_one_delivery: '再送 1 次到{zone}。',
    points_used: '已使用奖励：*{points} 积分*，减 *{value}*。',
    receipt_reward: '奖励',
    receipt_fare: '车费',
    receipt_waiting: '等候',
    receipt_trip: '行程',
    receipt_points: '本次行程获得 *{points} 积分*。',

    opening_taxi_picked: '好的，为您叫车。🚕 预订前我会先告诉您车费。',
    fare_book: '确认预订',
    // PLACE AN ORDER, BOOK A RIDE. In a restaurant "book" means
    // reserve a table, and this button is the last screen before the
    // money. `fare_book` keeps the taxi and the parcel, where you do
    // book a car and a collection.
    fare_place_order: '下单',
    usual_address_unknown: "我还没有您的地址记录，所以这一次：",
    usual_address_read_back: "使用您的常用地址 — *{who}*，{door}。",
    usual_address_read_back_door: "使用您的常用地址 — {door}。",
    door_read_back: "送给 *{who}*，{door}。",
    door_read_back_alone: "送到 {door}。",
    checkout_order_not_a_door: "这看起来像另一份订单，而不是地址 — 原来的订单我已保留。我还需要 {place} 的具体门牌：地段号和路名，或一个标志建筑。",
    fare_change: '更改目的地',
    fare_cancel: '取消',
    taxi_cancelled: '没问题，尚未预订任何行程。需要时请发送 *menu*。',
    spot_ask_from: '*{place}* — 好的。点击下方发送您的确切上车地点，专车司机会直接来找您，不用四处寻找。还没到，或不方便发送？直接回答下面的问题即可 — 预订不会因此等待。',
    spot_ask_drop: '*{place}* — 好的，配送费 {fee}。点击下方发送您的准确位置，配送员会直接送到您家门口。没有地图？回复 *跳过* — 或输入需要告知的信息（门、楼层、地标）。',
    spot_ask_drop_again: '点击下方发送您的准确位置，配送员会直接送到您家门口。没有地图？回复 *跳过* — 或输入需要告知的信息（门、楼层、地标）。',
    order_btn_place: '下单',
    gate_type_cancel: '改主意了？输入 *取消*，就不下单 — 购物篮保持不变。',
    running_total: '配送到 *{place}* 为 {fee}，订单合计 {total}。',
    order_btn_edit: '修改订单',
    order_btn_address: '更改目的地',
    order_edit_how: '请告诉我要改什么 — 例如 *去掉红鲤鱼*，或 *改成两份汤*。',
    order_address_where: '没问题。',
    order_place_lead: '好的，我们现在就安排。',
    street_took_as_name: '*{said}* — 已记作收货人姓名。',
    order_page_tap: '或点这里打开：',
    kitchens_page_button: '所有餐厅',
    kitchens_many: '现在有 {count} 家餐厅开火。{nl}{nl}*请告诉我名字*，比如 _{a}_ 或 _{b}_，我就打开它的菜单。',
    page_order_title: '点餐',
    page_all_kitchens: '所有餐厅',
    page_ask_about: '欢迎咨询',
    page_message_us: '请咨询',
    page_one_fewer: '少一份{dish}',
    page_one_more: '多一份{dish}',
    page_take_menu: '带走这份菜单',
    page_scan: '扫码即可在手机上打开菜单。',
    page_or_whatsapp: '或在 WhatsApp 上发消息给我们：',
    page_prices_food: '标价仅含食品。配送费视您的位置而定，告知地址后再加上。',
    page_usual: '送到我常用的地址',
    page_usual_small: '发出前我们会在聊天中请您确认。',
    page_order_wa: '在 WhatsApp 下单',
    page_copy: '复制',
    page_copy_title: '复制订单，粘贴到聊天里',
    page_copied: '已复制。粘贴到聊天里发送。',
    page_copy_prompt: '复制这段文字，粘贴到聊天里：',
    page_not_taking: '暂不接单',
    page_view_menu: '查看菜单',
    page_coming_soon: '即将开业',
    page_closed: '歇业',
    page_kitchens_today: '今日配送的餐厅',
    page_tap_kitchen: '点击餐厅查看菜单并下单。',
    pin_title: '我们到哪里接您？',
    pin_drag: '移动地图，让标记对准位置。双指缩放可以看得更清楚。',
    pin_send: '发送这个位置',
    pin_here: '使用我的位置',
    pin_said: '接人位置：{coords}',
    pin_no_map: '地图尚未配置。请在聊天中用回形针发送您的位置。',
    pin_back: '返回聊天',
    pin_there_is: '目的地就在这里',
    pin_sends_both: '点击后会打开 WhatsApp，并带上两个地点。',
    pin_here_is: '就在这里上车',
    pin_to_is: '下车点：{coords}',
    pin_move_it: '请移动地图到您要去的地方。',
    pin_both_offer: '或者在地图上标出两个地点 — 接您的地方和您要去的地方。',
    pin_both_label: '打开地图',
    taxi_map_both: '请在地图上标出两个地点 — 接您的地方和您要去的地方。',
    taxi_map_to: '请在地图上标出您要去的地方。',
    pin_title_drop: '送到哪里？',
    pin_drag_drop: '移动地图，让标记对准您家门口。双指缩放可以看得更清楚。',
    pin_send_drop: '发送这个地点',
    pin_said_drop: '送货地点：{coords}',
    pin_on_map: '或者在地图上标记',
    pin_title_to: '您要去哪里？',
    pin_drag_to: '移动地图，让标记对准您要下车的地方。',
    pin_next: '下一步：去哪里',
    pin_step_back: '返回上车点',
    pin_send_both: '发送两个地点',
    pin_said_to: '下车点：{coords}',
    pin_from_is: '上车点：{coords}',
    shelf_home_cooking: '圭亚那家常菜',
    shelf_roti_curry: 'Roti 与咖喆',
    shelf_chinese: '中餐与炒面',
    shelf_barbecue: '烧烤',
    shelf_bakery: '烘焙与甜点',
    shelf_snacks: '小吃与快餐',
    shelf_more: '更多餐厅',
    kitchens_tap: '点击上方的餐厅打开菜单并下单。',
    order_page_button: '菜单',
    order_page_body: '\uD83D\uDCCB *菜单* — 在网页上选好，一次发送：{nl}{link}',
    spot_ask_drop_for: '*{place}* —好的，配送费 {fee}。点击下方发送 {who} 的具体位置，配送员会直接前往。没有地图？回复 *跳过* — 或输入需要知道的信息（门、楼层、地标）。',
    spot_ask_drop_journey: '*{place}* — 好的，路程费 {fee}。点击下方发送您的准确位置，配送员会直接送到您家门口。没有地图？回复 *跳过* — 或输入需要告知的信息（门、楼层、地标）。',
    spot_ask_to: '*{place}* — 好的。如果您知道确切地点，请在地图上发送，专车司机会直接送您过去。',
    end_noted: '*{place}* — 好的。',
    spot_same_as_pickup: '那是接您的地点 — 距离它约 {km}。{nl}{nl}如果不移动地图，WhatsApp 发送的是您当前所在位置。如果您要去别的地方，请先拖动地图或搜索该地点再发送 — 或直接告诉我地区。',
    spot_saved_both: '两个地点都已标记。',
    spot_send: '📍 发送位置',
    spot_skip: '跳过',
    pin_far: '这个位置距离 *{place}* 约 {km}，而配送费是按 {place} 计算的。',
    pin_far_named: '这个位置距离 *{place}* {km}，位于 *{near}*。配送费是按 {place} 计算的。',
    pin_send_again: '请点击下方发送 *{place}* 的位置。没有地图？回复 *跳过* 并告诉我街道地址。',
    pin_keep: '是的，没错',
    pin_again: '重新发送',
    street_elsewhere: '⚠️ 您选择的是 *{place}*，但这个地址看起来在 *{named}*。',
    street_elsewhere_km: '⚠️ 您选择的是 *{place}*，但这个地址看起来在 *{named}* — 相距约 {km}。',
    street_which: '是哪一个？点击 *{move}* 改送 {named}，费用 {fee}；或点击 *{again}* 告诉我 {place} 的地址。',
    street_move: '改送那个地区',
    street_again: '修改地址',
    menu_intro_food: '{name} 正在做的菜：',
    menu_intro_shop: '这是我们有的货：',
    nobody_out: '有一件事要告知您：现在没有配送员在送货，所以暂时无法为您送单。',
    nobody_out_held: '您的清单原样保留 — {what}。',
    nobody_out_back: '一有人可以配送，我就马上回复您。',
    wait_taxi: '🚕 现在路上有车了。{nl}{nl}{what} — 还需要吗？',
    wait_taxi_trip: '🚕 现在路上有车了。{nl}{nl}*{from}* 到 *{to}*',
    wait_taxi_no_fare: '车费由司机与您当面谈定 — 这段行程不在费用表内。',
    wait_order: '🛵 现在有人上路了。{nl}{nl}{what}{nl}{nl}要下单吗？',
    wait_parcel: '📦 现在有人上路了。{nl}{nl}{what}{nl}{nl}要安排吗？',
    wait_go_taxi: '好，派车',
    wait_go_order: '下单',
    wait_go_parcel: '预订',
    wait_no: '暂时不用',
    wait_dropped: '没问题 — 您随时发消息，我再帮您查。',
    wait_gone: '抱歉 — 那位刚被别人约走了。您仍排在第一位，一有新的我就通知您。',
    spot_prompt_from: '点击下方发送您的确切位置。',
    spot_prompt_to: '点击下方发送您要前往的确切地点。',
    spot_saved_from: '好的 — 专车司机会到那里接您。📍',
    spot_saved_to: '好的 — 专车司机会送您到那里。📍',
    spot_late: '📍 好的 — 该位置已加入 *{order}*，已通知专车司机。他们会直接到该位置，而不是在{where}寻找。',
    spot_late_waiting: '📍 好的 — 该位置已加入 *{order}*。接单的司机会直接到该位置，而不是在{where}寻找。',
    dest_ask: '专车司机说您现在要去 *{place}*。车费将从 *{was}* 变为 *{now}*。',
    dest_gone: '该事项已经处理完毕，无需再回复。',
    dest_ack: '已知悉',
    dest_keep: '不，按原订单',
    dest_changed: '好了 — 您前往 *{place}*，*{fare}*。已告知专车司机。',
    dest_kept: '不更改 — 按原订单前往 *{place}*，*{fare}*。已告知专车司机。',
    dest_asked: '已向专车司机确认 *{place}* — 在他确认可以前往之前不会有任何变动。无论结果如何我都会通知您。',
    dest_refused: '专车司机无法前往那里，所以按原订单前往 *{place}*，*{fare}*。如不合适请告诉我们。',
    pickup_far: '⚠️ 您说的是 *{said}*，但您发送的位置看起来在 *{pinned}*。',
    pickup_far_named: '⚠️ 您说的是 *{said}*，但您发送的位置在 {km} 外的 *{pinned}*。',
    pickup_fares: '这会影响车费：从 {said} 出发是 {said_fare}，从 {pinned} 出发是 {pin_fare}。',
    pickup_which: '您在哪一个？如果在 {pinned}，请点击下方，我按那里计算。如果在 {said}，请重新发送位置。',
    pickup_here: '我在定位处',
    pickup_again: '重新发送',
    pickup_area_one: '*{said}* — 是 *{place}* 那条吗？',
    pickup_area_many: '有多个 *{said}*。你指的是哪一个？',
    pickup_area_lots:
      '有多个 *{said}* — 共 {count} 个：\n\n{list}\n\n点击下方的 *{button}* 选择，或直接输入编号。',
    pickup_area_region:
      '*{said}* 在全国 {count} 个地方都有。你在哪一带？\n\n{list}\n\n点击下方的 *{button}*，或直接输入编号。',
    pickup_area_pick: '选择地点',
    pickup_area_pick_area: '选择区域',
    pickup_area_elsewhere: '其他区域',
    pickup_area_no: '其他地方',
    pickup_unplaced: '请点击下方发送您的准确上车地点，专车司机就能直接到您那里 — 或告诉我在哪里接您以及属于哪个地区（Kitty、Diamond、Parika）：在哪个地方对面，或离哪个路口几间房，朝哪个方向。有了地区我才能报价。',
    pick_button: '选择地点',
    pick_which_place: '有多个 *{said}*，分别在出城的不同道路上。是哪一个？',
    parcel_size_ask: '📦 包裹有多大？路程费用已经算好 — 这是按大小加的部分。',
    parcel_size_ask_priced:
      '📦 包裹多大？路程本身是 *{fee}* —— 下面是载重额外加收的部分。',
    parcel_size_button: '选择大小',
    parcel_size_small: '小件',
    parcel_size_small_eg: '文件、信封、手机 — {adds}',
    parcel_size_medium: '中件',
    parcel_size_medium_eg: '鞋盒、手提包、笔记本电脑 — {adds}',
    parcel_size_large: '大件',
    parcel_size_large_eg: '行李箱、纸箱、冰桶 — {adds}',
    parcel_size_extra: '超大件',
    parcel_size_extra_eg: '桶装、冰箱、多件 — {adds}',
    parcel_size_adds_nothing: '不加收',
    parcel_size_got: '{size} — 收到。配送费 {fee}。',
    checkout_street_ask: '{place} 的详细地址是？门牌号和街道 — 或者一个地标，比如学校对面，或教堂过去第三个门。只要能送到正确的门口就行。',
    street_skip_already: '地图已跳过 — 还需要一个地址或地标，配送员才能找到正确的门。',
    checkout_not_a_door:
      '*{said}* 回答的是另一个问题 — 我已经记下了。我还需要 {place} 的门牌：门牌号和街道，或者一个地标，比如学校对面。',
    checkout_not_a_name:
      '*{said}* 回答的是另一个问题 — 我已经记下了。请问怎么称呼您？配送员到门口时会问名字。',
    checkout_time_noted:
      '*{said}* — 已记下，会写在订单上给配送员。准备好就点 *{book}*，我马上发出去。',
    checkout_name_ask: '这次配送用什么名字？',
    checkout_name_ask_welcome:
      '这次配送用什么名字？首次下单，本单送到后即为您存入 *{points} 积分*——*{reward} 积分* 可抵订单 *{value}*。',
    checkout_gate_parcel: '📦 {contents}{nl}送给 *{to}*，地址 {where}{nl}*运费 {fee}*，取件时向您收取。{nl}{nl}要下单吗？',
    checkout_gate: '{items}{nl}配送至 {place} — {fee}{nl}*合计 {total}*，到门后以现金支付给配送员。{nl}{nl}收件人 *{name}*，地址 {where}。{spot}{nl}{nl}要下单吗？',
    checkout_no_spot: '未发送精确位置 — 配送员快到时会打电话给您。',
    checkout_note_back: '给配送员：_{note}_',
    checkout_kitchen_note: '📝 给厨房的备注：{note}',
    checkout_wanted: '🕒 希望送达：{when}',
    checkout_points_off: '⭐ 积分抵扣 −{value}',
    checkout_receiver_pays: '💵 由 {name} 在门口付款。',
    checkout_at_pin: '您在 {place} 标记的位置',
    checkout_failed: '下单时出了点问题，什么都没有订。让我再看一下 — 请稍候。',
    lost_thread: '抱歉，我这边没跟上。您可以再说一次吗？',
    checkout_the_shop: '本店',
    checkout_booked_parcel: '包裹 {order} 已下单。配送员接单后我会马上通知您。',
    addr_pin_first: '在我询问配送员之前：请在地图上发送您在 *{place}* 的准确位置，让他回复时能看到门口 — 或点击跳过，我照样询问。',
    pin_asked_by_rider: '配送员正在送 {order}，但找不到门。请在地图上发送您的准确位置，他会直接过去 — 或点击跳过，他会给您打电话。',
    addr_pin_ask: '现在在地图上发送您在 *{place}* 的准确位置，配送员会直接到门口 — 或点击跳过，他们快到时会打电话。',
    spot_skipped: '没问题 — 配送员快到时会打电话给您。',
    addr_pinned: '好的 — 配送员的地图上已经有新位置了。',
    addr_changed: '好了 — {order} 改送到 *{place}*。新的合计 *{total}*。已通知配送员。',
    addr_kept: '配送员无法送到那里，所以 {order} 仍按原地址 *{place}* 配送。如不合适请告诉我们。',
    addr_asked: '已向配送员确认 *{place}* — 在他确认可以送达之前不会有任何变动。无论结果如何我都会通知您。',
    checkout_placed: '订单 {order} 已收到。{kitchen} 会尽快确认，出发时我会通知您。',
    checkout_cancelled: '那就先这样 — 没有下单。您的购物篮还在。',
    aisles_head: '🛒 *本店* — 共 {n} 个分类。以下是我们所有的货品：',
    aisle_items_how: '_回复字母和数量 — *a x2* — 或直接输入您要的东西。数字永远代表分类，字母永远代表货架上的东西。_',
    aisle_basket: '🛒 购物篮 · {total}',
    aisle_checkout: '✅ 结账',
    basket_head: '🛒 *您的购物篮*',
    basket_total: '*商品 {goods}* — 配送费会在您说明送货地址后计算。',
    basket_how: '要修改：*a x3* 改成三份，*a x0* 移除。或直接告诉我们。',
    basket_minimum: '🛒 您的购物篮是 *{goods}*，我们的最低订单金额是 *{least}* — 还差 *{short}*。再加一点就可以了。',
    basket_empty: '购物篮是空的。选一个分类，或直接输入您要的东西。',
    aisles_how: '回复分类编号 — *1* 到 *{last}* — 查看里面有什么。{nl}{nl}随时点击*离开超市*回到主菜单；在分类里面有*分类*按钮可以回到这一页。',
    aisles_empty: '货架上还没有东西。给我们留言，会有人处理。',
    aisle_back: '🛒 分类',
    aisle_leave: '⬅️ 离开超市',
    pick_drop_ask: '送到哪里？',
    pick_from_ask: '请问在哪里接您？',
    pick_to_ask: '您要去哪里？',
    pick_or_type: '直接输入地名 — Diamond、Beterverwagting、BV。或点击下方浏览列表。',
    pick_or_type_from: '请输入完整地址 — 门牌号、街道和村镇。或者在下方地图上标出准确位置。也可以点击浏览列表。',
    drop_heard_time: '{said} — 已记下，会写在订单上。',
    drop_wants_at: '希望 {said} 送达。',
    drop_heard_place: '我知道 {said} — 只需要它所在的地区就能算配送费。',
    drop_heard_other: '已记下 {said}。',
    drop_still_need: '我先需要的是地区，以便计算配送费。',
    pick_corridor_ask: '{corridor} 的哪一带？',
    pick_saved: '您保存的地址',
    pick_saved_door: "您的常用地址 — {door} · {fee}",
    pick_usual_line: "和上次一样吗？您的常用地址是 *{door}* — 点击下方第一行，或直接输入 *usual address*。",
    pick_recent: '您之前用过',
    pick_usual_trip: '从 {from} · {fare}',
    pick_did_you_mean: '🚕 我不知道 *{said}*。您是指以下其中一个吗？',
    pick_in_place: '在{place}',
    pick_back: '⬅️ 返回地区列表',
    pick_menu: '⬅️ 主菜单',
    pick_type: '✏️ 输入地名',
    pick_more: '更多地点',
    pick_more_hint: '还有 {n} 个地点，由近到远',
    pick_more_plain: '这一带还有 {n} 个地点',
    pick_type_hint: '比翻找更快 — 怎么写都行',
    pick_corridor_help_from: '直接输入地名就好 — 怎么写都行，我帮您找。',
    pick_corridor_help_to: '按由近到远排列。可点「更多地点」，或直接输入地名，这样更快。',
    pick_fare_unknown: '车费由专车司机商定',
    returned_to_sender: '包裹 {order} 正在退回给您 — {name} 无法签收。配送专员会将其送回取件地点。费用已用于本次行程，故不予退还。',
    returned_nobody_home: '订单 {order} 已退回 — 门口无人接收。方便时请联系我们，我们会再安排一次配送。',
    delivered_confirmed: '订单 {order} 已送达。' + chr10 + '收货码：已确认。',
    delivered_unverified: '订单 {order} 已送达。' + chr10 + '收货码：未确认。',
    delivered_check: chr10 + chr10 + '这笔订单有任何问题吗？请给我们发消息。',
    door_code_for: chr10 + chr10 + '收货码是 *{code}* — 请转告 {name}，在门口告知配送专员，以确认订单送到正确的人手中。',
    door_code: chr10 + chr10 + '您的收货码是 *{code}* — 配送专员到达时请告知对方，以确认订单送到正确的人手中。',

    cancel_sorry: '很抱歉{name}，',
    cancel_done: '好的{name}，',
    cancel_by_outlet: '*{outlet}* 取消了您的订单',
    cancel_plain: '订单 {order} 已取消',
    cancel_plain_taxi: '行程 {order} 已取消',
    cancel_with_reason: '{opening}{subject}：{reason}。未收取任何费用。',
    cancel_no_reason: '{opening}{subject}。未收取任何费用。',

    reason_sold_out: '厨房的某样食材已用完',
    reason_too_busy: '厨房太忙，暂时无法接单',
    reason_closing: '厨房今天即将打烊',
    reason_customer: '您要求取消',
    reason_undeliverable: '我们无法到达该地址',

    opening_taxi:
      '好的，出租车。🚕 请问在哪里接您、去哪里、什么时间？也请告知几位乘客，我这就为您找车。' +
      chr10 +
      chr10 +
      '预订前我会先告知您车费。',
    opening_grocery:
      '好的，超市代购。请告诉我您需要什么——可以打字列清单、发照片，或者直接说。',
    opening_parcel:
      '包裹递送。我需要知道从哪里取件、送到哪里，以及由谁接收。',
    opening_other:
      '没问题——告诉我您需要什么，我会连同您的号码直接转给团队。',

    outlets_cooking_now: '现在营业的餐厅：',
    outlets_none_cooking: '现在没有餐厅在营业：',
    outlets_switch_groceries: '如果您想改为超市代购，请发送 *menu*。',
    outlets_none_setup:
      '目前还没有餐厅可供订餐——不过我可以帮您代购超市商品。发送 *menu* 切换。',
    outlet_minutes: '{n} 分钟',
    outlet_delivery: '配送费 {total}',
    outlet_min_order: '最低 {total}',
    outlet_paused: '暂停接单',
    outlet_opens: '{time} 开始营业',
    outlet_closed: '已打烊',

    signoff_order_again: '请慢用！随时可以给我们发消息再次订餐。💬',
    signoff_next_time: '请慢用，期待下次光临！👋',
    signoff_meal: '请慢用！🍽️',
    signoff_food: '祝您用餐愉快！😋',
    signoff_enjoy: '请享用！😊',
    signoff_every_bite: '每一口都好好享受！😋',
    signoff_appetit: '祝您胃口大开！🥘',
    signoff_just_right: '希望一切都合您心意！😊',
    signoff_see_you_next: '下次再见！👋',
    signoff_next_order: '下次需要下单，随时给我们发消息。💬',
    signoff_here_for_you: '随时需要，我们都在。🙌',
    signoff_rest_of_day: '祝您今天愉快！☀️',
    signoff_moved_any_time: '需要寄送物品时，随时给我们发消息。💬',
    signoff_trusting_us: '感谢您把它交给我们。📦',
    signoff_next_one: '下一件，我们同样为您效劳。🙌',
    signoff_carried: '需要送东西时，您知道去哪儿找我们。💬',
    signoff_good_to_help: '很高兴能帮上忙。👋',
  },
};

/**
 * One fixed message, in one language, with its blanks filled.
 *
 * Falls back to English for a key a language is missing rather than printing
 * the key itself: an untranslated sentence is a small embarrassment, and
 * `signoff_appetit` appearing in a customer's chat is a broken shop.
 */
export function t(key: string, language: Language, vars: Record<string, string> = {}): string {
  const text = STRINGS[language]?.[key] ?? STRINGS.en[key] ?? '';
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => vars[name] ?? whole);
}

/** Every key, for the test that proves no language has gaps. */
export function keysFor(language: Language): string[] {
  return Object.keys(STRINGS[language]);
}

/**
 * EVERY SHORT THING THE SHOP SAYS TO A CUSTOMER, in every language.
 *
 * A button title, a one-word command, the name of a language. What they have
 * in common is that the shop PUT THEM IN FRONT OF SOMEBODY, so a customer
 * repeating one back is answering with the shop's own word and not with
 * their name, their street or their order.
 *
 * It is gathered from the dictionary rather than written out, because a
 * written list goes stale the first time somebody adds a button. "All
 * kitchens" was added and read as a customer's name within the hour. The
 * test is the shape of a label - short, one line, no blanks to fill in, not
 * a sentence - so a label added next month is covered by having been added.
 *
 * Built once. Called on the checkout path, which a customer walks with their
 * food going cold.
 */
let shopSaysCache: Set<string> | null = null;

export function flattenSaid(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2019']/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function thingsTheShopSays(): Set<string> {
  if (shopSaysCache) return shopSaysCache;
  const found = new Set<string>();
  const keep = (said: string): void => {
    const flat = flattenSaid(said);
    if (flat !== '') found.add(flat);
  };
  for (const lang of LANGUAGES) {
    for (const value of Object.values(STRINGS[lang])) {
      if (typeof value !== 'string') continue;
      // A LABEL, not a sentence: short, one line, nothing to fill in, and
      // no full stop or question mark, which only prose carries.
      if (value.length > 24) continue;
      if (value.includes('\n') || value.includes('{')) continue;
      // Chinese closes a sentence with its own marks, so they are here too.
      if (/[.?!:\u3002\uff1f\uff01\uff1a]/u.test(value)) continue;
      keep(value);
    }
  }
  for (const name of Object.values(LANGUAGE_NAME)) keep(name);
  shopSaysCache = found;
  return found;
}

/** Did the customer just hand back a word the shop gave them? */
export function isSomethingTheShopSays(text: string): boolean {
  return thingsTheShopSays().has(flattenSaid(text));
}
