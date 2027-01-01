import type Anthropic from '@anthropic-ai/sdk';
import { config, money } from '../config.ts';
import * as repo from '../db/repo.ts';
import { recordTurnedAway } from '../waiting-list.ts';
import {
  proposeDestinationToDriver,
  tellDriverOfNewPickup,
  reofferAfterChange,
} from '../dispatch.ts';
import { pickupLooksWrong, askWhichArea } from '../taxi-pickup.ts';
import { areasForLandmark } from '../landmark-memory.ts';
import { noteCarGoingOut, carDueNear, comingFreeMessage } from '../return-leg.ts';
import { placeFacts, describeWhere } from '../where-is.ts';
import { quoteTrip, quoteMessage } from '../taxi-quote.ts';
import type { OutboundMessage } from '../channels/types.ts';
import {
  announceNewOrder,
  offerNearestFirst,
  tellDriverOfNewDestination,
  tellKitchenCancelled,
} from '../dispatch.ts';
import { notifyStaffOfRequest } from '../notifications.ts';
import { quoteParcel, flatParcelQuote, checkContents } from '../parcels.ts';
import { productImageUrl } from '../product-images.ts';
import { CUSTOMER_STATUS, describeAge } from '../order-status.ts';
import { searchCatalog } from '../catalog/search.ts';
import { hoursStatus } from '../hours.ts';
import { balanceLines, usualDelivery, valueOf, REWARD_POINTS, REWARD_VALUE } from '../rewards.ts';
import { taxiFare, priceableEnd } from '../taxi.ts';
import { numberedOutlets, serviceOpening, languageFor, SERVICES } from '../services.ts';
import { t } from '../language.ts';
import { available, availabilityLabel, refuseQty } from '../availability.ts';
import { parseOptionSpec, describeOptions, applySelection } from '../menu-options.ts';
import { checkRange, formatDistance, saysTheSamePlace } from '../location.ts';
import {
  savedPinIsIn,
  settleDeliveryPlace,
  quoteDeliveryPlace,
  savedStreetIsIn,
  sizeWrittenDown,
  doorWithPlace,
  accessRouteSaid,
} from '../delivery-place.ts';
import { sizeList, sizeOf, isParcelSize, upliftFor } from '../parcel-size.ts';
import { bookingRefusal, warningNote } from '../blocked-numbers.ts';
import { servedSpot, checkPin } from '../pin-check.ts';
import { endPicker } from '../place-picker.ts';
import { proposeAddressToAssociate } from '../dispatch.ts';
import { ADDR_PIN, ADDR_SKIP, askPlace, receiverDoor, rememberTheWayIn } from '../delivery-checkout.ts';
import { tidyPersonName } from '../person-name.ts';
import { asTariffPlace, findZone, zoneCount, describeZone, zoneFeeFor, fareBetween, tariff } from '../zones.ts';
import { fareButtons, fareButtonRow } from '../place-picker.ts';
import { itemLabel, labelPosition } from '../categories.ts';
import { readLocationSync, isDoorstep } from '../maps-link.ts';
import { unaskedTime } from '../delivery-time.ts';
import { lookUp, topics, NOT_LISTED } from '../knowledge.ts';

const chr10 = String.fromCharCode(10);

export type ToolContext = {
  phone: string;
  /** Messages the agent has queued to send via the channel this turn. */
  outbound: OutboundMessage[];
};

/**
 * Tool definitions. Order and content are stable across requests so the prompt
 * cache prefix stays intact — do not build these per-request.
 */
export const TOOL_DEFS: Anthropic.Tool[] = [
  {
    name: 'list_categories',
    description:
      'List every product category in the store with how many items each holds. Use this when the customer asks what you sell or seems unsure where to start.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'switch_service',
    description:
      "Move the customer to a different service when they ask for one — groceries, restaurant food, a parcel, or something a person must handle. Call this instead of telling them to send 'menu'. If they have anything in their cart you must first ask whether to keep it for later or drop it, and pass their answer as cart_action; the tool refuses without it.",
    input_schema: {
      type: 'object',
      properties: {
        service: {
          type: 'string',
          description: "'grocery', 'restaurant', 'parcel' or 'other'.",
        },
        cart_action: {
          type: 'string',
          description:
            "What to do with what is already in the cart: 'keep' sets it aside to come back to, 'cancel' drops it. Required whenever the cart has anything in it. Ask the customer — never choose for them.",
        },
      },
      required: ['service'],
      additionalProperties: false,
    },
  },
  {
    name: 'resume_parked_cart',
    description:
      'Bring back a cart the customer set aside earlier. Only works when the current cart is empty. Pass the outlet code for a restaurant cart, or omit it for the grocery cart.',
    input_schema: {
      type: 'object',
      properties: {
        outlet_code: {
          type: 'string',
          description: 'The outlet whose cart to bring back. Omit for the grocery cart.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_outlets',
    description:
      'List the restaurants and fast-food outlets the customer can order from, with whether each is taking orders right now and how long it typically takes to prepare. Call this when they ask about food, takeaway, or a particular restaurant — never name an outlet or claim it is open without calling this first.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'choose_outlet',
    description:
      "Set which outlet's menu the customer is ordering from. Every search after this returns only that menu, so call it before looking for dishes. Refuses if the outlet is closed or has paused orders. To go back to grocery shopping, call leave_outlet.",
    input_schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The outlet code from list_outlets.' },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'leave_outlet',
    description:
      'Stop ordering from a restaurant and go back to the grocery catalogue. Does not touch the cart — if there is a restaurant order in it, ask the customer what they want to do with it first.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'browse_category',
    description:
      "Everything in one aisle, written out as `lines` with a letter in brackets against each item, so the customer can answer with letters and quantities. Call it when they pick an aisle from the list, by its number or its name. The lettering is remembered: their next reply can be \"a x2, d x1\" or \"two of the first one\" and `add_picks` resolves it.",
    input_schema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: "The aisle name, or the number it had in the list you just sent — \"3\" is as good as \"Dairy & Eggs\".",
        },
      },
      required: ['category'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_picks',
    description:
      "Add items the customer picked by letter from the aisle you last showed them. Use it for any reply that refers to that list — \"a x2, d\", \"two of b\", \"the first and the last\". For anything named rather than lettered, use add_items_to_cart.",
    input_schema: {
      type: 'object',
      properties: {
        picks: {
          type: 'array',
          description: 'One entry per line of the list they referred to.',
          items: {
            type: 'object',
            properties: {
              ref: {
                type: 'string',
                description: 'The letter as it appeared in the list — "a", "d", "aa".',
              },
              quantity: { type: 'integer', description: 'How many. Defaults to 1.' },
              options: {
                type: 'string',
                description: 'For a menu item that needs a choice, e.g. "Large". Leave out for groceries.',
              },
            },
            required: ['ref'],
            additionalProperties: false,
          },
        },
      },
      required: ['picks'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_products',
    description:
      "Search for items by name, keyword, or category. Searches the chosen outlet's menu when one is chosen, and the grocery catalogue otherwise. Always call this before claiming an item is or is not available — never guess at products, prices, or stock.",
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What the customer is looking for, e.g. "chicken", "rice 5kg", "milk".',
        },
        category: {
          type: 'string',
          description: 'Optional exact category name to narrow the search.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum results to return (1-15). Defaults to 8.',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_many',
    description:
      'Search for several different items in one call. Use this whenever the customer gives you a list — typed or photographed — instead of calling search_products once per item. One call is far faster for the customer than ten.',
    input_schema: {
      type: 'object',
      properties: {
        queries: {
          type: 'array',
          description: 'One search phrase per item on the list, in the order they appear.',
          items: { type: 'string' },
        },
      },
      required: ['queries'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_product',
    description: 'Fetch one product by its exact SKU, including live price and stock.',
    input_schema: {
      type: 'object',
      properties: { sku: { type: 'string', description: 'Exact product SKU.' } },
      required: ['sku'],
      additionalProperties: false,
    },
  },
  {
    name: 'show_product_photo',
    description:
      "Send the customer a photo of a product, when they ask what something looks like or which of two similar items they mean. Only some products have photos — this reports plainly when one does not, and you should then describe it in words rather than apologising at length.",
    input_schema: {
      type: 'object',
      properties: {
        sku: { type: 'string', description: 'Exact SKU of the product to show.' },
        caption: { type: 'string', description: 'Short line shown under the photo.' },
      },
      required: ['sku'],
      additionalProperties: false,
    },
  },
  {
    name: 'view_cart',
    description:
      "Read the customer's current cart with line totals, delivery fee, and order total.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'add_to_cart',
    description:
      'Add a quantity of one product to the cart. If the item is already there, this adds to the existing quantity.',
    input_schema: {
      type: 'object',
      properties: {
        sku: { type: 'string', description: 'Exact SKU from search_products or get_product.' },
        quantity: { type: 'integer', description: 'How many units to add (1-99).' },
        choices: {
          type: 'array',
          description:
            'The option choices for a menu item, as the labels the customer picked, e.g. ["Large","Extra cheese","Hot"]. Required where the item lists must_choose options. Omit for groceries.',
          items: { type: 'string' },
        },
      },
      required: ['sku', 'quantity'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_items_to_cart',
    description:
      'Add several products to the cart in one call. Use this after search_many rather than calling add_to_cart repeatedly. Items that cannot be added are reported individually, so a single bad line does not lose the rest.',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'The products to add.',
          items: {
            type: 'object',
            properties: {
              sku: { type: 'string' },
              quantity: { type: 'integer', description: 'How many units (1-99).' },
            },
            required: ['sku', 'quantity'],
            additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_cart_item',
    description:
      'Set the exact quantity of a cart line. Pass quantity 0 to remove the item entirely.',
    input_schema: {
      type: 'object',
      properties: {
        sku: { type: 'string' },
        quantity: { type: 'integer', description: 'New absolute quantity (0-99). 0 removes it.' },
        choices: {
          type: 'array',
          description:
            'For a menu item, the exact choices of the line being changed — a cart can hold the same dish twice with different options.',
          items: { type: 'string' },
        },
      },
      required: ['sku', 'quantity'],
      additionalProperties: false,
    },
  },
  {
    name: 'clear_cart',
    description: 'Empty the cart completely. Only call this when the customer clearly asks for it.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_customer_details',
    description:
      'Check the delivery name, location pin and address already saved for this customer. Call this before asking them for details they have already given.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'where_is_street',
    description:
      "Look up which village or ward a street is in. Use it WHENEVER a street's location comes up — when a customer asks where a street is, when they give one as a pickup or a delivery address, or when you are about to say where one is for any reason. You do not know Guyana's streets and must never say where one is from your own knowledge: street names repeat across the country, the answer decides what a trip costs and where a car is sent, and a confident wrong answer is worse than no answer. This returns what the base actually knows — streets it has delivered to, and streets from the map — with where each answer came from. Say only what it gives you. When it finds nothing, say plainly that you are not sure and ask which area they mean.",
    input_schema: {
      type: 'object',
      properties: {
        street: {
          type: 'string',
          description:
            'The street as they wrote it. A lot number is fine; it is stripped. "Lot 20 Garnet Street", "Regent Street", "garnet st".',
        },
      },
      required: ['street'],
      additionalProperties: false,
    },
  },
  {
    name: 'how_it_works',
    description:
      "The base's written answers about how it works: paying, codes, points, waiting, parcels, cancelling, who sees their details, and the rest listed under topic. Call it whenever a customer asks how something works, whether something is possible, or what happens if — before you answer, every time, even when you think you know. It is not for one order, one price or one street: those have their own tools.",
    input_schema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: [...topics().map((e) => e.id), NOT_LISTED],
          description:
            topics()
              .map((e) => `${e.id}: ${e.title}`)
              .join('\n') + `\n${NOT_LISTED}: none of these answers it`,
        },
        question: {
          type: 'string',
          description: 'What they asked, in their own words.',
        },
      },
      required: ['topic', 'question'],
      additionalProperties: false,
    },
  },
  {
    name: 'request_location',
    description:
      "Send the customer a 'Send location' button so they can share the delivery pin from WhatsApp. Every order needs a pin, so call this as soon as you know they intend to order and none is on file. Keep the body to the request for the pin alone — one short line — and say everything else about their order in your normal reply, which is sent with it. A sentence is appended for you telling them they can move the pin to the destination rather than sending where they are standing, so do not say that yourself and do not paraphrase it. Their pin arrives on its own and is saved automatically; you never record coordinates yourself.",
    input_schema: {
      type: 'object',
      properties: {
        body: {
          type: 'string',
          description:
            'Short message shown above the button, explaining why you need the pin. Max 1024 characters.',
        },
      },
      required: ['body'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_location_link',
    description:
      "Read a location out of something the customer pasted: a Google Maps link, a plus code (like 865RXM2G+MC or XM2G+MC), or bare coordinates. Call this whenever a message contains one, instead of asking them to send a pin again — they believe they have already told you where they are. Pass their message text exactly as they sent it. The result says how precise it is: a 'place' or 'plus_code' is somewhere an associate can be sent, while a town or a map view is only good enough to know roughly where they are, and you must still ask for a pin. Nothing is saved unless you pass save: true.",
    input_schema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'The customer message containing the link, plus code or coordinates.',
        },
        save: {
          type: 'boolean',
          description:
            'Save it as their delivery pin. Only pass true when the result came back precise enough to deliver to AND the customer has confirmed it is the delivery address — never for a town, and never on a guess.',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'confirm_identity',
    description:
      "Record that the customer has confirmed who they are and where to deliver. Call this only after they have actually said yes to the name and delivery point you read back to them — never on an assumption, and never on a name that only came from their WhatsApp profile. An order cannot be placed until this is done.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'customer_record',
    description:
      "The trading history for this phone number: how many orders, total spent, when they first and last ordered, and the orders themselves. Use it to answer questions about past spending or to recognise a regular.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'save_customer_details',
    description:
      'Save or update the delivery name and doorstep details. Only pass a field when the customer has actually stated it. The location pin is never passed here — it is saved automatically when the customer shares it.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Customer name for the delivery.' },
        address: {
          type: 'string',
          description:
            'What the delivery associate needs at the door once the pin has got them to the street: house or gate description, flat or floor, a landmark. Optional — the pin is what the delivery goes to.',
        },
        contact_phone: {
          type: 'string',
          description:
            "The CUSTOMER'S own alternative number — where to ring THEM, when the phone they are writing from is not the one to call. It is saved against them and reused on every future order, so it must never be anybody else's. A number for whoever is receiving a delivery goes in recipient_phone on place_order; a number for a parcel's recipient goes in recipient_phone on create_parcel_job. Only pass this when the customer names a second number for themselves.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'place_order',
    description:
      'Place the order for everything currently in the cart. Only call this after the customer has seen the full itemised total and explicitly confirmed. Requires a saved name and a shared location pin. If the delivery is going to somebody other than the customer, pass recipient_name and recipient_phone so the delivery associate has the right name and number at the door.',
    input_schema: {
      type: 'object',
      properties: {
        delivery_address: {
          type: 'string',
          description:
            "Where THIS order goes, in words, when that is not the address saved against the customer — somebody else's house, their office, a friend's. The address only: no instructions, no explanation, nothing about pins or ringing, all of which the delivery associate's card prints for itself. Leave it out when the delivery goes to the customer's usual address.",
        },
        recipient_name: {
          type: 'string',
          description:
            'Who will receive it, when the customer is ordering for somebody else. Leave it out when the customer is receiving it themselves. The delivery associate needs this: at the door the buyer\'s name is the wrong name.',
        },
        recipient_phone: {
          type: 'string',
          description:
            "The recipient's own number, digits only. Ask for it whenever recipient_name is set — it is the number the associate rings at the door. Leave it out if the customer does not know it; the card then falls back to ringing the customer.",
        },
        recipient_pin_shared: {
          type: 'boolean',
          description:
            "True only when the customer has shared a location pin for the RECIPIENT during this order. Leave it out if the pin on file is the customer's own from a previous delivery — the delivery associate is then told there is no pin and rings instead, which is right, because the saved pin is the buyer's door and not where this one goes.",
        },
        payment_method: {
          type: 'string',
          // Only what the base can actually take, so an unsupported method
          // cannot be selected in the first place.
          enum: config.paymentMethods.map((m) => `${m}_on_delivery`),
          description: 'How the customer will pay the delivery associate.',
        },
        deliver_at: {
          type: 'string',
          description:
            "When the customer asked for it, as a full ISO timestamp in the base's timezone, e.g. \"2026-11-18T17:00:00-04:00\". Work it out from what they said and the local time you were given. Leave it out when they want it as soon as possible — never guess at a time they did not ask for.",
        },
        deliver_note: {
          type: 'string',
          description:
            'Their own words about the time — "before 6", "after work", "any time this evening". Pass it alongside deliver_at whenever they said something rather than named a clock time, because "before six" is not a point in time and the associate needs to read what they actually said. Under 60 characters.',
        },
        use_reward: {
          type: 'boolean',
          description:
            'Spend their reward points on this order. Only when they have asked for it — check reward_points first and tell them what it is worth. Never set it because they have a balance: somebody saving for something must be able to buy a bag of rice without it being spent.',
        },
        delivery_note: {
          type: 'string',
          description:
            'One short line of doorstep detail, and only that: "white fence, upstairs", "blue gate, ring twice". Under 80 characters. It is NOT a place to repeat the address, the names, the phone numbers, or whether there is a pin — the delivery associate\'s card prints all of those itself, and anything repeated here is read twice and trusted less. Leave it out when there is nothing to add.',
        },
        kitchen_note: {
          type: 'string',
          description:
            'What the customer asked of the people MAKING it: "no onion", "well done", "allergic to peanuts", "pick the green plantains". Under 80 characters. This goes on the kitchen or picking ticket, which carries no address and no telephone number — so anything about the door belongs in delivery_note instead, and put here it would never reach the person standing at that door. Where the menu offers the choice properly, set the item\'s options and not this. Pass it in the customer\'s own words: the base puts it into English for the kitchen itself.',
        },
      },
      required: ['payment_method'],
      additionalProperties: false,
    },
  },
  {
    name: 'order_details',
    description:
      "Write down anything about this basket that is not a product or a place: a note for the kitchen or the packer, when they want it, who is receiving it if not them, and whether to use their points. Call it AS SOON AS they say it, not at the end — the checkout can begin without you, and it carries only what is written down here. The customer sees it all on the price before they tap Book it. Pass only what is new; everything already written stands. An empty string takes one back. It works before anything is in the basket: it waits for the first thing they choose.",
    input_schema: {
      type: 'object',
      properties: {
        kitchen_note: {
          type: 'string',
          description:
            'For the people making or packing it, in the customer\'s own words: "no onion", "allergic to peanuts". It replaces the note already there, so include what still stands. Under 120 characters. Nothing about the door.',
        },
        deliver_at: {
          type: 'string',
          description:
            'The time they asked for, as a full ISO timestamp in the base\'s timezone. Never a time they did not ask for.',
        },
        deliver_note: {
          type: 'string',
          description: 'Their own words about the time — "before 6", "after work". Under 60 characters.',
        },
        recipient_name: {
          type: 'string',
          description:
            'Who is receiving it, when it is not the customer. WRITE IT DOWN THE MOMENT THEY ' +
            'GIVE IT, in the same turn, with their number. Saying "noted" without this call ' +
            'loses it: once the basket is ready the base drives the rest of the checkout and ' +
            'places the order itself, and anything you only SAID is gone by then - the ' +
            'associate reaches the door with no name to ask for. This call needs the ' +
            "customer's OWN name saved first, so when somebody is ordering for another " +
            'person, ask for their own name early rather than at the end.',
        },
        recipient_phone: {
          type: 'string',
          description:
            "The receiver's own number, digits only - the number the associate rings at the " +
            'door. Write it down with the name, in the same call.',
        },
        delivery_address: {
          type: 'string',
          description:
            "The RECEIVER's address, if they have given it. Leave it out otherwise: the checkout asks. Never the customer's own.",
        },
        use_reward: {
          type: 'boolean',
          description: 'True only when they have asked to use their points on this order.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'start_delivery',
    description:
      "Hand the order over to the base's own checkout, and stop. For a PARCEL, call it once both halves are agreed with parcel_party and you know what is being sent — the base asks where it is going, for a pin, for anything about the door, and puts the fee to them. For a basket, call it the moment the customer has finished choosing and the basket is right — instead of asking for an address, a pin, a name or a total yourself. The base then asks for all of it in a fixed order and places the order when they tap, so you say NOTHING further about where it is going, what it costs, or whether to confirm: your turn is over. Only for a restaurant or grocery order with something in the basket. If they come back wanting to change what they are buying, the basket is untouched and you carry on as normal.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'delivery_zone',
    description:
      "What the delivery costs, by where it is going. Call it as soon as you have an area or an address, BEFORE quoting any delivery charge or total. Two steps, on purpose: call it with `text` to find out which place the base thinks they mean, read that place back to them in your own words, and only once they have agreed call it again with `place` and `confirmed` true. Never quote a delivery figure you have not confirmed this way — a price the customer did not agree to is one the delivery associate has to argue about at their gate.",
    input_schema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description:
            'What the customer said about where they are — an area, a village, a whole address. Spelling does not matter; the base matches on how a name sounds.',
        },
        place: {
          type: 'string',
          description:
            'The place name EXACTLY as the base gave it back to you, when confirming. Not the customer\'s spelling.',
        },
        confirmed: {
          type: 'boolean',
          description:
            'True only when the customer has been told the place by name and has agreed it is right. Never true on the same turn you first looked it up.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'taxi_fare',
    description:
      "What a trip costs, for somebody asking BEFORE they book. Call it the moment a passenger asks the price of a trip, or whether they can afford one — always, and never put them off until they have booked. The figure comes from the tariff and the base says it in its own words, so you do not repeat it, work it out, or guess at it: both ends are read back as the tariff spells them, which is how a customer who meant the other Golden Grove can see it was not the one priced. Give both ends. If you have only one, ask for the other rather than filling it in from where they usually get deliveries — that is where their shopping goes, not where this trip starts. Nothing is booked by this and no car is sent: it is a question being answered.",
    input_schema: {
      type: 'object',
      properties: {
        from: {
          type: 'string',
          description: 'Where the car would collect them, as they said it. A village or area name.',
        },
        to: { type: 'string', description: 'Where they are going, as they said it.' },
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
  },
  {
    name: 'book_taxi',
    description:
      "Book a car. Call it once you have both ends — where they are collected from and where they are going — each a pin, an address in words, or both. Pins already shared are used automatically; pass the words for whichever end has none. It offers the job to the delivery associates straight away. Never quote a fare: the associate agrees it with the passenger.",
    input_schema: {
      type: 'object',
      properties: {
        pickup_address: {
          type: 'string',
          description:
            'Where to collect them, in words. Required when no pin has been shared for the pickup. The address and the landmark that goes with it — no telephone numbers.',
        },
        destination_address: {
          type: 'string',
          description:
            'Where they are going, in words. Required when no pin has been shared for the destination.',
        },
        passenger_name: {
          type: 'string',
          description:
            'Who is travelling. Leave it out when it is the person you are talking to and you already have their name.',
        },
        passenger_phone: {
          type: 'string',
          description:
            "The number to ring on arrival, digits only. Leave it out to use the number they are writing from. Pass one only when somebody else is travelling.",
        },
        note: {
          type: 'string',
          description:
            'Anything the chauffeur should know: how many passengers, luggage, a wheelchair, a child seat. Their words, short.',
        },
        pick_up_at: {
          type: 'string',
          description:
            'When they want collecting, as a full ISO timestamp, when it is not now. Leave it out for as soon as possible.',
        },
        fare_confirmed: {
          type: 'boolean',
          description:
            'True only after you have told them the fare and they have agreed it. Call book_taxi once without it to get the figure, read it back, and call again with this true. Never set it on the same turn you first saw the fare.',
        },
        pick_up_note: {
          type: 'string',
          description: 'Their own words about the time — "in an hour", "after work".',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'change_destination',
    description:
      "Send a taxi, or a delivery on the road, somewhere else. A TAXI: works whether the car is on its way to them or they are already in it, and the passenger settles it. A DELIVERY: the customer may change where it is going as often as they like, but the ASSOCIATE carrying it has to agree first — this tool puts it to them and nothing moves until they do, so never tell the customer it has changed. Same two calls either way. Two calls, like book_taxi: the first returns the new fare, which you read back; the second, with confirmed true, makes the change and puts it to the chauffeur. Never change a destination they have not agreed the new fare for, and never promise a person will ring about it — this tool is how it is done. This does NOT move the pickup — if they are standing somewhere else, call change_pickup, which re-prices the trip from the new end and tells the chauffeur.",
    input_schema: {
      type: 'object',
      properties: {
        new_destination: {
          type: 'string',
          description: 'Where they want to go instead, in words, as they said it.',
        },
        confirmed: {
          type: 'boolean',
          description:
            'True only once you have told them the new fare and they have agreed it. Never on the same turn you first saw the figure.',
        },
      },
      required: ['new_destination'],
      additionalProperties: false,
    },
  },
  {
    name: 'change_pickup',
    description:
      "Move where a taxi is COLLECTING somebody from, when the passenger says they are standing somewhere else. Two calls, like book_taxi and change_destination: the first returns the new fare, which you read back, and the second with confirmed true makes the change and tells the chauffeur. A fare is built from both ends, so moving the pickup re-prices the trip. Works while the car is on its way to them, whether or not a chauffeur has taken the job yet - NOT once they are in the car, because where somebody was collected from is a fact by then and not a plan; that one needs request_staff_help. This does not move the destination; use change_destination for that.",
    input_schema: {
      type: 'object',
      properties: {
        new_pickup: {
          type: 'string',
          description: 'Where they are standing instead, in words, as they said it.',
        },
        confirmed: {
          type: 'boolean',
          description:
            'True only once you have told them the new fare and they have agreed it. Never on the same turn you first saw the figure.',
        },
      },
      required: ['new_pickup'],
      additionalProperties: false,
    },
  },
  {
    name: 'parcel_party',
    description:
      "Writes down one end of a parcel - the sender or the recipient - once the customer has AGREED it. Call it with `side` and whatever of the name, address and telephone number they gave. It reads the half back for you to show them; call it again with `confirmed` true once they have said it is right. Nothing is booked until both ends are confirmed, so this is how the six facts a parcel needs get collected without asking twice.",
    input_schema: {
      type: 'object',
      properties: {
        side: {
          type: 'string',
          enum: ['sender', 'recipient'],
          description: 'Which end of the journey this is.',
        },
        name: { type: 'string', description: 'Their name, as they gave it.' },
        address: {
          type: 'string',
          description:
            'Where the parcel is collected from, or delivered to, in words. The address only - no telephone number and no instructions.',
        },
        phone: { type: 'string', description: 'Their telephone number, digits only.' },
        confirmed: {
          type: 'boolean',
          description:
            'True only once this half has been read back to the customer and they have agreed it. Never on the same turn you first wrote it down.',
        },
      },
      required: ['side'],
      additionalProperties: false,
    },
  },
  {
    name: 'parcel_status',
    description:
      'Check what you already have for the parcel being arranged: which pins are on file, how far apart they are, and the fee if one can be quoted. Call this before asking the customer for anything, so you do not ask twice.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_parcel_job',
    description:
      "Book the parcel once you know where it is uplifted from, where it is going, the recipient's name and number, and what is being sent. Each end can be a location pin, an address in words, or both — a pin is better, so ask for one first, but take the address when they cannot share one. Creates the job and dispatches it. Call it once, only after reading the whole thing back and getting a clear yes.",
    input_schema: {
      type: 'object',
      properties: {
        contents: {
          type: 'string',
          description:
            "What is in the parcel, in the customer's own words, plus rough size or weight. Required — a delivery associate has to know what they are carrying.",
        },
        size: {
          type: 'string',
          description:
            "How big it is, IN THE CUSTOMER'S OWN WORDS — 'a shoe box', 'two barrels', 'just papers', or the word they tapped. The base reads it and works out what the load adds; do not convert it yourself and never invent a figure for it. Only needed when they said it in words instead of tapping the list.",
        },
        sender_name: {
          type: 'string',
          description:
            'Who the parcel is collected FROM. Required. Ask — it is not necessarily the person you are talking to, and never assume it is.',
        },
        sender_phone: {
          type: 'string',
          description:
            'The number the delivery associate rings to collect it. Required, and asked for every time: never the number they are messaging from unless they have confirmed that is the one, and never a number saved from a past order.',
        },
        recipient_name: { type: 'string', description: 'Who receives it. Required.' },
        recipient_phone: {
          type: 'string',
          description: "The recipient's telephone number, so the delivery associate can ring on arrival.",
        },
        pickup_note: {
          type: 'string',
          description:
            'The uplift address in words, and the doorstep detail that goes with it: street, lot or house number, which gate or floor, who to ask for at the door. Required when no pin has been shared for the uplift, and worth taking alongside a pin — the two together are what gets somebody to a door. NO telephone numbers and no instructions: the card prints the sender\'s name and number on their own line directly beneath this, so a number written in here is the same number twice.',
        },
        destination_note: {
          type: 'string',
          description:
            "The same for the drop-off, under the same rule: the address and doorstep detail only, with no telephone number written into it. The recipient's name and number are printed on their own lines. Required when no pin has been shared for the destination.",
        },
      },
      required: ['contents', 'sender_name', 'sender_phone', 'recipient_name', 'recipient_phone'],
      additionalProperties: false,
    },
  },
  {
    name: 'cancel_my_order',
    description:
      "Cancel one of this customer's own orders - ANY of the four: a taxi trip, a grocery order, a restaurant order or a parcel. Works while it is still waiting to be picked up by a kitchen, a shop or an associate, which is the usual case for somebody cancelling moments after booking. Past that, work has started - food on a stove, a chauffeur on the road - so it needs a person and you should use request_staff_help instead. The tool tells you which case you are in; call it before promising anything, and never offer to 'write it down' or say somebody will come back to them when this tool would have done it there and then.",
    input_schema: {
      type: 'object',
      properties: {
        order_number: {
          type: 'string',
          description: "The order to cancel, e.g. 'ORD-00007' or '7'. Omit to cancel their most recent one.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'request_staff_help',
    description:
      "Hand this conversation to a person. Use it for the 'Other' service, and any time a customer needs something you cannot do — a complaint, a refund, a change to a placed order. Summarise what they want; staff get it with their number and decide for themselves whether to write or ring, so tell the customer it has been passed on and nothing about how or when.",
    input_schema: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description:
            "What the customer needs, in one or two plain sentences. Write what they actually said, not an interpretation.",
        },
        urgency: {
          type: 'string',
          description: "'normal' or 'urgent'. Urgent means someone is waiting on a delivery that has gone wrong.",
        },
      },
      required: ['summary'],
      additionalProperties: false,
    },
  },
  {
    name: 'reward_points',
    description:
      "What this customer has banked, and whether it is enough to take money off an order. Call it the moment they ask about points, rewards, a discount they think they are owed, or 'what do I have saved' - and once an order is agreed, if they have a reward waiting and have not mentioned it. Never guess a balance or do the arithmetic yourself: it returns the words to say.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'repeat_last_order',
    description:
      "Fill the basket with what they bought last time. Use it the moment a returning customer says anything like \"the usual\", \"same as last week\", \"same again\" — and offer it to a regular before walking them through the aisles. It reports what is no longer available and anything whose price has changed, so you can say both before they agree. The cart must be empty.",
    input_schema: {
      type: 'object',
      properties: {
        order_number: {
          type: 'string',
          description:
            "A particular past order, e.g. 'ORD-00007' or '7'. Omit for their last one, which is what they almost always mean.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_recent_orders',
    description:
      "Look up this customer's own recent orders, with where each one has got to. Call this whenever they ask about an order — 'where is my order', 'has it left yet', 'did it go through' — and when they want to reorder the same items. Never answer from memory: a status can change between messages.",
    input_schema: {
      type: 'object',
      properties: {
        order_number: {
          type: 'string',
          description:
            "Optional. A specific order the customer named, e.g. 'ORD-00007' or '7'. Omit to list their recent orders.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'send_buttons',
    description:
      'Send the customer up to 3 tappable reply buttons instead of a plain text reply. Use this for clear yes/no choices such as confirming an order. The body text you pass here IS your reply — do not repeat it afterwards.',
    input_schema: {
      type: 'object',
      properties: {
        body: { type: 'string', description: 'Message text shown above the buttons (max 1024 chars).' },
        buttons: {
          type: 'array',
          description: 'Between 1 and 3 buttons.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short machine id, e.g. "confirm_order".' },
              title: { type: 'string', description: 'Button label, max 20 characters.' },
            },
            required: ['id', 'title'],
            additionalProperties: false,
          },
        },
      },
      required: ['body', 'buttons'],
      additionalProperties: false,
    },
  },
];

/* --------------------------------------------------------------- rendering */

const productView = (p: repo.Product) => {
  const groups = parseOptionSpec(p.options);
  return {
    sku: p.sku,
    name: p.name,
    category: p.category,
    unit: p.unit,
    price: money(p.price),
    available: available(p),
    availability: availabilityLabel(p),
    // Only meaningful where a count is kept. A kitchen holds no quantity, and
    // reporting "0 remaining" for a burger reads as out of stock.
    ...(p.trackStock ? { stock_remaining: p.stock } : {}),
    has_photo: Boolean(productImageUrl(p.sku, p.imageUrl)),
    ...(p.description ? { description: p.description } : {}),
    // Choices the customer has to make before this can be added. Offered to the
    // model as readable lines rather than a spec to interpret.
    ...(groups.length > 0
      ? {
          options: describeOptions(groups),
          must_choose: groups.filter((g) => g.mode === 'one').map((g) => g.name),
        }
      : {}),
  };
};

/**
 * Refuses a tool that does not belong to the service the customer chose.
 *
 * The prompt already says which service this is, but a prompt is guidance and
 * this is a gate. Booking a parcel from inside a grocery conversation would
 * create a job against pins nobody shared.
 */
function requireService(phone: string, needed: string): string | null {
  const current = repo.getService(phone);
  if (current === needed) return null;
  return `This is the ${current ?? 'unchosen'} service, not ${needed}. If the customer wants ${needed}, call switch_service — do not make them send "menu".`;
}

/**
 * Which catalogue this customer's searches should see.
 *
 * The chosen outlet's menu while they are ordering food, and the grocery
 * catalogue otherwise — never both. Someone ordering from a chicken counter who
 * asks for "wings" must not be offered a frozen pack from the freezer aisle.
 */
/**
 * Which shop's shelves a search looks at.
 *
 * Null means no shop is settled on, and a search scoped to null finds nothing
 * at all — every product belongs to a shop now, so "belongs to none" is empty
 * rather than meaning the grocery catalogue. Callers must handle null by asking
 * the customer which shop, not by searching anyway.
 *
 * A customer who has chosen nothing falls back to the single grocery, which is
 * what keeps grocery shopping free of a choosing step while there is only one.
 */
function browsingScope(phone: string): number | null {
  const chosen = repo.getBrowsingOutlet(phone);
  if (chosen) return chosen.id;
  return repo.defaultGrocery()?.id ?? null;
}

/** What to tell the model when there is no shop to search. */
const NO_SHOP_SELECTED =
  'No shop is selected and there is more than one to choose from. Call list_outlets and ask the customer which they want, then choose_outlet, before searching.';

/**
 * Refuses a cart that would span two shops.
 *
 * One order is one collection. A burger from one place and a roti from another
 * are two prep times, two pickups and two delivery associates; a kitchen and a
 * grocery are worse still. So the cart holds one shop, and switching is a
 * deliberate act the customer has to agree to rather than something that
 * happens silently.
 *
 * This used to be three rules, because groceries were not a shop and had to be
 * tested for separately. They are a shop now, so there is one rule.
 */
function refuseMixedCart(phone: string, product: repo.Product): string | null {
  const wanted = product.outletId ?? null;
  const current = repo.cartOutletId(phone);
  if (wanted === null || current === null || current === wanted) return null;

  const from = repo.outletById(current);
  const to = repo.outletById(wanted);
  // Two kitchens, two groceries, and one of each are three different
  // conversations, so the reason given is the real one rather than a generic
  // refusal the customer cannot argue with.
  const why =
    from && to && from.kind !== to.kind
      ? 'Shopping and cooked food go out as separate deliveries'
      : to?.kind === 'restaurant'
        ? 'One order comes from one kitchen'
        : 'One order comes from one shop';
  return `The cart is from ${from?.name ?? 'another shop'} and this item is from ${to?.name ?? 'a different shop'}. ${why} — tell them switching clears what they have so far, and only call clear_cart if they agree.`;
}

/** Validates the customer's option picks against what the item offers. */
function resolveOptions(
  product: repo.Product,
  raw: unknown,
): { normalized: string; summary: string } | { error: string } {
  const groups = parseOptionSpec(product.options);
  const picked = Array.isArray(raw) ? raw.map(asString).filter(Boolean) : [];

  const applied = applySelection(groups, picked);
  if (!applied.ok) return { error: applied.error };
  return { normalized: applied.normalized, summary: applied.summary };
}

/** An outlet's minimum order, or the base's where it sets none. */
function minimumFor(outlet: repo.Outlet | null): number {
  if (outlet && outlet.minOrder > 0) return outlet.minOrder;
  return config.store.minOrderTotal;
}

/** How an outlet is described to the model, with whether it can take an order. */
function outletView(outlet: repo.Outlet) {
  const status = hoursStatus(outlet.hours);
  const open = status.state === 'open' || status.state === 'unknown';
  return {
    code: outlet.code,
    name: outlet.name,
    ...(outlet.cuisine ? { serves: outlet.cuisine } : {}),
    hours: outlet.hours || 'not stated',
    // Two separate reasons a kitchen cannot take an order, and the customer
    // deserves the real one: shut for the night, or open but overwhelmed.
    taking_orders: open && Boolean(outlet.accepting),
    ...(open ? {} : { closed_now: true }),
    ...(open && !outlet.accepting ? { paused: 'Kitchen has paused new orders.' } : {}),
    ...(status.state === 'closed' && status.opensAt ? { opens: status.opensAt } : {}),
    typical_wait: `about ${outlet.prepMinutes} minutes to prepare`,
    delivery_fee: money(outlet.deliveryFee ?? config.store.deliveryFee),
    ...(outlet.minOrder > 0 ? { minimum_order: money(outlet.minOrder) } : {}),
  };
}

function cartView(phone: string) {
  const cart = repo.getCart(phone);
  return {
    ...(cart.outlet ? { ordering_from: cart.outlet.name } : {}),
    items: cart.lines.map((l) => ({
      sku: l.product.sku,
      name: l.product.name,
      unit: l.product.unit,
      ...(l.optionsSummary ? { chosen: l.optionsSummary } : {}),
      quantity: l.qty,
      unit_price: money(l.product.price + l.surcharge),
      line_total: money(l.lineTotal),
    })),
    item_count: cart.itemCount,
    subtotal: money(cart.subtotal),
    delivery_fee: cart.deliveryFee === 0 ? 'free' : money(cart.deliveryFee),
    total: money(cart.total),
    // An outlet may set a higher floor than the base's own, because sending a
    // delivery associate across town for one soft drink costs more than it earns.
    ...(minimumFor(cart.outlet) > 0 && cart.subtotal < minimumFor(cart.outlet)
      ? {
          below_minimum: `Subtotal is under the ${money(minimumFor(cart.outlet))} minimum${
            cart.outlet ? ` for ${cart.outlet.name}` : ' order'
          }.`,
        }
      : {}),
  };
}

/**
 * How a saved pin is described to the model.
 *
 * Deliberately without the coordinates. The model has no use for them — the
 * delivery associate gets the pin itself — and a number in context is a number that ends up
 * read out loud as "I have you at 6.80714, -58.15536", which tells a customer
 * nothing and sounds like surveillance.
 */
function locationView(pin: repo.SavedPin | null) {
  if (!pin) return null;
  const range = checkRange(pin, config.store.serviceArea);
  return {
    on_file: true,
    where: pin.label || 'a pin dropped on the map, with no place name attached',
    shared: pin.pinnedAt ? describeAge(pin.pinnedAt) : 'at an unknown time',
    // A distance is fine to say out loud, unlike coordinates: "about 3 km
    // away" is something a person can picture.
    ...(range.state === 'unchecked' ? {} : { distance_from_shop: formatDistance(range.distanceKm) }),
    ...(range.state === 'outside'
      ? {
          outside_delivery_area: `This pin is ${formatDistance(range.distanceKm)} from the base, beyond the ${range.radiusKm} km delivery area, so an order cannot be placed to it. Say plainly that it looks outside the area and that a staff member will confirm on this chat whether a delivery associate can reach them. Do not promise delivery or invent a surcharge.`,
        }
      : {}),
  };
}

const ok = (data: unknown): string => JSON.stringify(data);
const fail = (message: string): string => JSON.stringify({ error: message });

/**
 * Notes a search that found nothing, for the unmet-demand report.
 *
 * Staff are excluded: a dispatcher checking whether something is in stock is not
 * a customer wanting to buy it, and their probing would drown out the signal.
 *
 * Wrapped because this is bookkeeping. A customer asking for peanut butter must
 * get an answer even if the write fails; losing a row of analytics is nothing,
 * losing the reply is the whole conversation.
 */
function recordMiss(phone: string, query: string): void {
  if (config.staffNumbers.includes(phone)) return;
  try {
    repo.logSearchMiss(phone, query);
  } catch (err) {
    console.error('[demand] could not record a search miss:', err);
  }
}

const asString = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * Models routinely write a literal backslash-n inside a JSON string argument.
 * JSON.parse leaves that as two characters, which WhatsApp then renders as "\n"
 * in the middle of the message. Turn them back into real line breaks.
 */
const unescapeLineBreaks = (s: string): string =>
  s.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
const asInt = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

/* --------------------------------------------------------------- execution */

/**
 * Runs one tool call. Every failure is returned as a JSON `error` string rather
 * than thrown, so the model can read what went wrong and recover in-conversation.
 */
/**
 * The delivery charge for somebody the tariff cannot place.
 *
 * Their own cart's figure where they have one, because an outlet may set a
 * fee of its own and the house rate would be a different number from the one
 * they will be billed. The base's flat rate otherwise — a parcel has no cart.
 */
function unmatchedFee(phone: string): number {
  const cart = repo.getCart(phone);
  return cart.lines.length > 0 ? cart.deliveryFee : config.store.deliveryFee;
}

/**
 * How to say "there is nobody out" without making it the customer's fault.
 *
 * The old wording ended "invite them to message again", and the model did
 * exactly that: "Message me when you are ready and I will check again." The
 * passenger had already given his pickup, his destination, how many of them
 * there were and that they had no luggage. He was ready. The base was not,
 * and the sentence handed him the next move anyway.
 */
/**
 * A held basket in one line, for reading back to somebody twenty minutes
 * later. Counted in things rather than in rows: "1 item" for two bags of
 * rice is the base telling them they have less than they have.
 */
export function basketSummary(phone: string): string {
  const cart = repo.getCart(phone);
  const things = cart.lines.reduce((n, l) => n + l.qty, 0);
  const place = repo.getCustomer(phone).deliveryZone || '';
  return [
    `${things} item${things === 1 ? '' : 's'}, ${money(cart.total)}`,
    place ? `delivery to ${place}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

const SAY_IT_THIS_WAY =
  'The wait is the base\'s, not theirs: they have already told you everything and they ARE ready, so never ask them to say when they are ready and never put the next move on them. Say plainly that there is nobody out yet, say nothing about when, and tell them you will come straight back to them the moment somebody is on the road — which the base will do by itself.';

/**
 * Who pays for a parcel, and when. Said once, so it cannot be said two ways.
 *
 * The booking used to tell the agent "collected on delivery", while the price
 * the sender had just tapped, the associate's card and the takings all have the
 * sender paying at the uplift. The person at the door never agreed to pay.
 */
const PARCEL_PAID =
  'Cash, from the sender, when the associate collects the parcel. Whoever receives it pays nothing.';

/** The time a customer asked for, or the reason it cannot be filed. '' is no time. */
function wantedTime(phone: string, raw: string, note: string): { at: string } | { error: string } {
  if (!raw) return { at: '' };
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) {
    return {
      error:
        'deliver_at is not a time I can read. Pass a full ISO timestamp, or leave it out and say it in deliver_note instead.',
    };
  }
  // Five minutes of slack, for the gap between them saying it and you
  // writing it down.
  if (at.getTime() < Date.now() - 5 * 60_000) {
    return {
      error:
        'That time has already passed. Ask whether they meant later today or tomorrow — do not file an order wanted in the past.',
    };
  }
  if (at.getTime() > Date.now() + 7 * 24 * 3600_000) {
    return {
      error:
        'That is more than a week out, which this base does not take. Say so plainly and offer the nearest day it will take.',
    };
  }
  // AND IS IT THE TIME THEY ASKED FOR? The three checks above are all at the
  // edges - readable, not past, not a fortnight out - and a time nobody
  // mentioned passes every one of them. Their own words are the authority,
  // taken from the recent conversation rather than the last message, because
  // the shop asks when they would like it and the order is placed a turn or
  // two after they answer.
  const unasked = unaskedTime(
    at.toISOString(),
    [note, ...repo.recentCustomerWords(phone)].join(' \n '),
  );
  return unasked ? { error: unasked } : { at: at.toISOString() };
}

/**
 * How to get back to the list, in the words of the place they are in.
 *
 * ONE TOOL SERVES BOTH A SHOP AND A KITCHEN, and for a long time it said
 * "aisles" to everybody. A customer standing in Fatima's Kitchen was told to
 * type *categories* "to see the aisles again" - a kitchen has no aisles, and
 * in Spanish the same line sent them after *categorías*, which answers but
 * does not re-list, while a *Carta* button offering exactly that sat
 * directly beneath it.
 *
 * AND IT ONLY NAMES A BUTTON THAT IS GOING TO BE THERE. The shop's Categories
 * button rides on the aisle messages themselves, so it can always be pointed
 * at. The kitchen's Menu button is a page button, a whole message of its own,
 * sent with the menu and not with everything after it - so where it will not
 * be in the message, this says the word to send instead of promising a button
 * that is not on screen. A pointer to something that is not there is worse
 * than no pointer: it reads as the shop not knowing its own screen.
 */
function wayBackToTheList(phone: string, { withTheMenu = false } = {}): string {
  const outlet = repo.getBrowsingOutlet(phone);
  const lang = languageFor(phone);
  if (outlet && outlet.kind === 'restaurant') {
    // THE WORD IS NEVER "MENU", whatever the line above says.
    //
    // "menu" is this shop's way OUT - it has always answered as Leave, and
    // measured, it took a customer standing in Fatima's Kitchen straight back
    // to the five services. A line reading "send *Menu* to see the list
    // again" sent them out of the kitchen to see it.
    //
    // The kitchen has no button of its own: the page is offered as the word
    // *Menu* and the address beneath it, on the menu message itself, because
    // WhatsApp cannot hang a link on a word. So there is nothing here to
    // point at between menus, and the word that keeps them where they are is
    // the one to give.
    return withTheMenu
      ? 'or open the *Menu* link just under this list to order from the page'
      : 'or send *categories* to see the dishes again';
  }

  // The shop's own button is in the message, so it can be named outright.
  return `or tap the *${t('aisle_back', lang)}* button below to see the aisles again (say TAP, never type - it is a button)`;
}

export function executeTool(name: string, rawInput: unknown, ctx: ToolContext): string {
  const input = (rawInput ?? {}) as Record<string, unknown>;

  switch (name) {
    case 'list_categories': {
      const scope = browsingScope(ctx.phone);
      if (scope === null) return fail(NO_SHOP_SELECTED);
      const cats = repo.listCategories(scope);
      if (cats.length === 0) {
        return fail('This base has nothing in it. No products have been imported for it yet.');
      }

      // A LIST OF ONE IS NOT A CHOICE. Fatima's Kitchen keeps all five of her
      // dishes under one heading, and this handed back the single line
      // "1. Main Dishes" with instructions to send it and wait for a number -
      // so a customer asking what she has was shown the word "Main Dishes"
      // and told to reply with a 1 to see the only thing there was. Reported
      // from a live chat, where the agent named the heading and never listed
      // the food.
      //
      // The aisle itself is what they wanted, so that is what goes back. Done
      // by calling the aisle reader rather than copying it, because the two
      // lists would otherwise drift - the letters, the camera for a photo,
      // the way out and the way to answer all live there.
      if (cats.length === 1) {
        return executeTool('browse_category', { category: cats[0]!.category }, ctx);
      }

      // Numbered by the base, and written down, so the number the customer
      // answers with is the number the base will resolve. A list renumbered
      // in the retelling sends somebody to the wrong aisle.
      repo.rememberNumberedList(
        ctx.phone,
        'category',
        cats.map((c) => ({ value: c.category, label: c.category })),
      );

      return ok({
        // Written out for the same reason as a shelf: the order and the
        // numbering are the base's, and they are what the customer is about
        // to answer with.
        lines: cats.map((c, i) => `${i + 1}. ${c.category}`),
        categories: cats.map((c, i) => ({ number: i + 1, name: c.category, items: c.count })),
        say: 'Send the `lines` exactly as they are, one aisle per line. Do not renumber them, reorder them or add prices or products.',
        next: 'Tell them to reply with a number. When they do, call browse_category with it.',
      });
    }

    /**
     * One aisle, numbered.
     *
     * The numbering is the interface. WhatsApp gives three reply buttons and
     * eleven aisles, so buttons were never going to carry this; a numbered
     * list costs nothing, fits any length, and lets somebody answer three
     * lines of it in one message - "1 x2, 4, 9 x3" - which is how a person
     * writes a shopping list anyway.
     */
    case 'browse_category': {
      const scope = browsingScope(ctx.phone);
      if (scope === null) return fail(NO_SHOP_SELECTED);

      const asked = asString(input.category).trim();
      if (!asked) return fail('category is required — the aisle name or the number it had.');

      // A number means the aisle at that position in the list just sent.
      let name = asked;
      if (/^[0-9]+$/.test(asked)) {
        const pick = repo.numberedPick(ctx.phone, Number(asked));
        if (!pick || pick.kind !== 'category') {
          return fail(
            `There is no aisle ${asked} on their screen — either the last list was a shelf rather than the aisles, or it is more than two hours old. Call list_categories again and send it before taking a number.`,
          );
        }
        name = pick.value;
      }

      const items = repo.productsInCategory(scope, name);
      if (items.length === 0) {
        const aisles = repo.listCategories(scope).map((c) => c.category);
        return fail(
          `Nothing is filed under "${name}". The aisles are: ${aisles.join(', ')}. Do not invent one.`,
        );
      }

      repo.rememberNumberedList(
        ctx.phone,
        'product',
        items.map((p) => ({ value: p.sku, label: p.name })),
      );

      return ok({
        category: name,
        // Numbered here rather than left to the model, so the numbers it
        // sends are the numbers the base will resolve. A list renumbered in
        // the retelling is a customer ordering the wrong thing.
        // The lines, written out, not the parts to build them from.
        //
        // The base used to hand back a letter, a name, a price and a unit,
        // with a sentence asking for "(a) Name — price (unit)". That is a
        // request, and the brackets came and went with it. Formatting a list
        // is the base's job: a letter that is sometimes in brackets and
        // sometimes not is a list that looks different every time it is
        // opened, and the labels are what the customer is about to type back.
        lines: items.map((p, i) => {
          const label = itemLabel(i + 1);
          const note = available(p) ? '' : ` — _${availabilityLabel(p)}_`;
          // A camera against the ones there is a picture of, so a customer
          // knows what they can ask to see. Offering a photo of everything
          // and then not having one for most of it is worse than not
          // offering: the base looks like it is losing things.
          const camera = productImageUrl(p.sku, p.imageUrl) ? ' 📷' : '';
          // A grocery is sold by a measure — 5 kg bag, 400 g tin — and a
          // cooked meal often is not. Printing the brackets regardless gave
          // "Snapper Stew — $3,000 ()", which reads as a thing the base has
          // lost rather than a thing that was never there.
          const size = p.unit.trim() ? ` (${p.unit})` : '';
          return `(${label}) ${p.name} — ${money(p.price)}${size}${note}${camera}`;
        }).concat(
          // How to answer, where the letters actually are. It used to be on
          // the front page of the base, three screens before anybody saw a
          // letter - which is the wrong place to explain lettering, and made
          // a page somebody reads once into a page somebody scrolls past.
          ['', t('aisle_items_how', languageFor(ctx.phone))],
        ),
        // Still itemised, for talking about one of them - "the milk is $780"
        // - but never for rebuilding the list.
        items: items.map((p, i) => ({
          // A letter, not a number. Aisles are numbered; items are lettered,
          // so "1" always means an aisle and "a" always means a thing on a
          // shelf - and a customer who types the first thing they can see
          // cannot land in the wrong list.
          ref: itemLabel(i + 1),
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          price: money(p.price),
          // So a photo can be offered rather than attempted. Without this the
          // only way to find out was to try and be told there wasn't one,
          // which means promising a picture and then taking it back.
          ...(productImageUrl(p.sku, p.imageUrl) ? { photo: true } : {}),
          ...(available(p) ? {} : { note: availabilityLabel(p) }),
        })),
        say: `Send *${name}* as the heading, then the \`lines\` exactly as they are, one per line. Do not reletter them, reorder them, reword them, add to them or leave any out.`,
        // The way back, said on the list itself rather than left to be
        // guessed. Somebody in the wrong aisle with no visible way out
        // scrolls up hunting for the last message, or gives up.
        next: `End the list with both: how to answer it — "Put the quantity beside the letter, like *a x2, d x1*" — and how to get out of it: "${wayBackToTheList(ctx.phone, { withTheMenu: true })}". Say the second one every time you send a list.${
          items.some((p) => productImageUrl(p.sku, p.imageUrl))
            ? ' Some of these have a 📷 against them: add one line saying they can ask to see any of those, and send it with show_product_photo when they do.'
            : ''
        }`,
      });
    }

    /**
     * What they picked, by position.
     *
     * Resolved against the list the base sent rather than against anything
     * the model remembers, because the two can disagree: a model that
     * renumbers a list while retelling it would add the wrong item with
     * complete confidence, and the customer would not find out until a bag
     * arrived.
     */
    case 'add_picks': {
      const scope = browsingScope(ctx.phone);
      if (scope === null) return fail(NO_SHOP_SELECTED);

      const picks = Array.isArray(input.picks) ? (input.picks as Record<string, unknown>[]) : [];
      if (picks.length === 0) return fail('picks is required — the letters they gave.');

      const shown = repo.numberedList(ctx.phone);
      if (shown.length === 0 || shown[0]!.kind !== 'product') {
        return fail(
          'No aisle is on their screen, so a letter means nothing — either none has been shown, or the last one is more than two hours old. Call browse_category, send the list, and let them answer it.',
        );
      }

      const added: Record<string, unknown>[] = [];
      const refused: Record<string, unknown>[] = [];

      for (const raw of picks) {
        const ref = asString(raw.ref).trim();
        const qty = Math.max(1, asInt(raw.quantity) ?? 1);
        // A letter, or a number from somebody who typed one anyway. Both are
        // resolved against the same list rather than one of them being
        // refused on principle - a customer who writes "3 x2" when the list
        // says "c" has told you exactly what they want.
        const at = /^[0-9]+$/.test(ref) ? Number(ref) : labelPosition(ref);
        if (at === null) {
          refused.push({ ref, reason: 'not a letter from the list' });
          continue;
        }
        const pick = repo.numberedPick(ctx.phone, at);
        if (!pick || pick.kind !== 'product') {
          refused.push({
            ref,
            reason: `the list only went up to ${itemLabel(shown.length)}. Ask which one they meant rather than guessing.`,
          });
          continue;
        }
        const product = repo.getProductBySku(pick.value);
        if (!product) {
          refused.push({ ref, reason: 'that product is no longer in the catalogue' });
          continue;
        }
        const refusal = refuseQty(product, qty);
        if (refusal) {
          refused.push({ ref, name: product.name, reason: refusal });
          continue;
        }
        repo.setCartQty(ctx.phone, product.id, repo.getCartQty(ctx.phone, product.id, asString(raw.options)) + qty, asString(raw.options));
        added.push({ ref, name: product.name, quantity: qty });
      }

      const cart = repo.getCart(ctx.phone);
      return ok({
        added,
        ...(refused.length > 0 ? { could_not_add: refused } : {}),
        cart: {
          items: cart.lines.map((l) => `${l.qty} x ${l.product.name}`),
          subtotal: money(cart.subtotal),
        },
        next: `Say what went in, in one short line. Then ask whether that is everything, and remind them of the way back to the list: "${wayBackToTheList(ctx.phone)}". Do not list the whole cart back unless they ask.`,
      });
    }

    case 'search_products': {
      const query = asString(input.query);
      if (!query) return fail('query is required.');
      const limit = Math.min(Math.max(asInt(input.limit) ?? 8, 1), 15);
      const category = asString(input.category) || undefined;
      const scope = browsingScope(ctx.phone);
      if (scope === null) return fail(NO_SHOP_SELECTED);
      const { results, unmatched } = searchCatalog(query, category, limit, scope);
      if (results.length === 0) {
        recordMiss(ctx.phone, query);
        return ok({
          results: [],
          note: `No match for "${query}". Suggest a related item or offer to check a category — do not invent products.`,
        });
      }

      // Something came back, but not the thing they named — "cassava bread"
      // answered with cassava chips. Worth showing, and worth recording: the
      // shop was asked for something it does not sell.
      if (unmatched.length > 0) {
        recordMiss(ctx.phone, query);
        return ok({
          results: results.map(productView),
          note: `No "${query}" in the catalogue. What follows are near matches, not the thing asked for — say plainly that you do not have it, then offer these as alternatives.`,
        });
      }
      return ok({ results: results.map(productView) });
    }

    case 'search_many': {
      const raw = Array.isArray(input.queries) ? input.queries : [];
      const queries = raw.map(asString).filter(Boolean).slice(0, 20);
      if (queries.length === 0) return fail('queries must contain at least one search phrase.');
      const manyScope = browsingScope(ctx.phone);
      if (manyScope === null) return fail(NO_SHOP_SELECTED);

      // Fewer results each than a single search: a list needs breadth, not depth,
      // and a wall of options per line is unreadable on a phone.
      return ok({
        searches: queries.map((query) => {
          const { results, unmatched } = searchCatalog(query, undefined, 3, manyScope);
          if (results.length === 0) {
            recordMiss(ctx.phone, query);
            return { query, results: [], note: 'No match — say so plainly, do not substitute silently.' };
          }
          if (unmatched.length > 0) {
            recordMiss(ctx.phone, query);
            return {
              query,
              results: results.map(productView),
              note: `No "${query}" in the catalogue — these are near matches only. Do not add one without asking.`,
            };
          }
          return { query, results: results.map(productView) };
        }),
      });
    }

    case 'add_items_to_cart': {
      const raw = Array.isArray(input.items) ? input.items : [];
      if (raw.length === 0) return fail('items must contain at least one product.');
      if (raw.length > 30) return fail('Too many items at once. Add up to 30 and repeat.');

      const added: { sku: string; name: string; chosen?: string; quantity: number }[] = [];
      const failed: { sku: string; reason: string }[] = [];

      for (const entry of raw) {
        const obj = (entry ?? {}) as Record<string, unknown>;
        const sku = asString(obj.sku);
        const qty = asInt(obj.quantity);

        if (!sku || qty === null || qty < 1 || qty > 99) {
          failed.push({ sku: sku || '(missing)', reason: 'needs a sku and a quantity of 1-99' });
          continue;
        }
        const product = repo.getProductBySku(sku);
        if (!product) {
          failed.push({ sku, reason: 'no such product' });
          continue;
        }

        const mixing = refuseMixedCart(ctx.phone, product);
        if (mixing) {
          failed.push({ sku, reason: mixing });
          continue;
        }

        // A dish needing a choice cannot be bulk-added: "a burger" is not an
        // order until someone says which size. Sent back for a single
        // add_to_cart once the customer has picked.
        const chosen = resolveOptions(product, obj.choices);
        if ('error' in chosen) {
          failed.push({ sku, reason: chosen.error });
          continue;
        }

        const target = repo.getCartQty(ctx.phone, product.id, chosen.normalized) + qty;
        const refusal = refuseQty(product, target);
        if (refusal) {
          failed.push({ sku, reason: refusal });
          continue;
        }
        repo.setCartQty(ctx.phone, product.id, Math.min(target, 99), chosen.normalized);
        added.push({
          sku: product.sku,
          name: product.name,
          ...(chosen.summary ? { chosen: chosen.summary } : {}),
          quantity: Math.min(target, 99),
        });
      }

      // A partial result is still useful: report what failed so the customer can
      // be told about those lines specifically, rather than losing the whole list.
      return ok({
        added,
        ...(failed.length > 0 ? { could_not_add: failed } : {}),
        cart: cartView(ctx.phone),
      });
    }

    case 'get_product': {
      const sku = asString(input.sku);
      if (!sku) return fail('sku is required.');
      const p = repo.getProductBySku(sku);
      return p ? ok(productView(p)) : fail(`No active product with SKU "${sku}".`);
    }

    case 'show_product_photo': {
      const sku = asString(input.sku);
      if (!sku) return fail('sku is required.');
      const product = repo.getProductBySku(sku);
      if (!product) return fail(`No active product with SKU "${sku}".`);
      const imageUrl = productImageUrl(product.sku, product.imageUrl);
      if (!imageUrl) {
        return ok({
          sent: false,
          reason: `No photo on file for ${product.name}. Describe it in words instead — do not dwell on the missing picture.`,
        });
      }
      const caption =
        asString(input.caption) ||
        `${product.name} — ${money(product.price)}${product.unit.trim() ? ` / ${product.unit}` : ''}`;
      ctx.outbound.push({ kind: 'image', text: caption, imageUrl });
      return ok({ sent: true, product: product.name, note: 'Photo queued — do not repeat the caption.' });
    }

    case 'view_cart':
      return ok(cartView(ctx.phone));

    case 'switch_service': {
      const wanted = asString(input.service).toLowerCase();
      if (!(SERVICES as readonly string[]).includes(wanted)) {
        return fail(`service must be one of: ${SERVICES.join(', ')}.`);
      }
      const current = repo.getService(ctx.phone);
      if (current === wanted) return fail(`They are already in the ${wanted} service.`);

      const cart = repo.getCart(ctx.phone);
      const action = asString(input.cart_action).toLowerCase();

      // The customer's cart is not ours to throw away, and silently carrying it
      // into another service is worse — one order, one source. So the decision
      // is theirs, and this refuses until they have actually made it.
      if (cart.lines.length > 0 && action !== 'keep' && action !== 'cancel') {
        const what = cart.outlet ? `${cart.outlet.name} order` : 'grocery list';
        return fail(
          `They have ${cart.itemCount} item(s) in a ${what}. Ask first: keep it for later, or drop it? Then call this again with cart_action="keep" or "cancel". Do not decide for them.`,
        );
      }

      let parked: repo.ParkedCart | null = null;
      if (cart.lines.length > 0) {
        if (action === 'keep') parked = repo.parkCart(ctx.phone);
        else repo.clearCart(ctx.phone);
      }

      repo.setService(ctx.phone, wanted);
      // Leaving a menu selected would scope the next search to a restaurant the
      // customer has moved away from. Groceries are the exception: they are a
      // shop now, so moving into grocery shopping means moving into one, and
      // with a single grocery that happens without anybody being asked.
      const grocery = wanted === 'grocery' ? repo.defaultGrocery() : null;
      if (wanted === 'grocery') repo.setBrowsingOutlet(ctx.phone, grocery?.id ?? null);
      else if (wanted !== 'restaurant') repo.setBrowsingOutlet(ctx.phone, null);

      return ok({
        now_in: wanted,
        ...(parked
          ? {
              set_aside: `${parked.itemCount} item(s) from their ${parked.label} order are parked. Tell them it is safe and they can pick it up later.`,
            }
          : {}),
        ...(cart.lines.length > 0 && action === 'cancel' ? { dropped: 'Their previous cart was cleared, as they asked.' } : {}),
        ...(wanted === 'restaurant'
          ? { next: 'Call list_outlets and show the kitchens, numbered.' }
          : wanted === 'grocery' && !grocery
            ? { next: 'Call list_outlets and show the grocery shops, numbered — there is more than one.' }
            : { next: serviceOpening(wanted as never, languageFor(ctx.phone)) }),
        ...(grocery ? { shopping_at: grocery.name } : {}),
      });
    }

    case 'resume_parked_cart': {
      const code = asString(input.outlet_code);
      // No code means the grocery cart, which used to be the cart belonging to
      // no shop. It belongs to a shop now, so "the grocery cart" has to be
      // resolved to one rather than left as an absence.
      const outlet = code ? repo.getOutlet(code) : repo.defaultGrocery();
      if (code && !outlet) return fail(`No outlet with code "${code}".`);

      const parkedCarts = repo.listParkedCarts(ctx.phone);
      if (parkedCarts.length === 0) return fail('Nothing is parked for this customer.');

      const target = outlet ? outlet.id : null;
      const match = parkedCarts.find((p) => p.outletId === target);
      if (!match) {
        return fail(
          `Nothing parked for that. They have: ${parkedCarts.map((p) => p.label).join(', ')}.`,
        );
      }

      if (repo.getCart(ctx.phone).lines.length > 0) {
        return fail(
          'Their cart is not empty. Finish or set that aside first — two carts must not merge into one order.',
        );
      }

      const restored = repo.restoreCart(ctx.phone, target);
      if (restored === 0) {
        return fail(
          `Nothing could be brought back — those items are no longer available. Tell them and start fresh.`,
        );
      }

      // Put them back in the right service and menu, or the restored cart would
      // sit in a conversation that cannot add to it.
      //
      // Decided by the base's kind, not by whether there is a shop at all.
      // "Has an outlet" used to mean "is a restaurant order"; a grocery cart
      // has one now, and reading it the old way dropped a customer restoring
      // their shopping into the restaurant service.
      repo.setService(ctx.phone, outlet?.kind === 'restaurant' ? 'restaurant' : 'grocery');
      repo.setBrowsingOutlet(ctx.phone, target);

      return ok({
        restored: `${restored} item(s) back from their ${match.label} order.`,
        cart: cartView(ctx.phone),
        ...(restored < match.itemCount
          ? { note: `${match.itemCount - restored} item(s) were dropped — no longer available. Say which, if they ask.` }
          : {}),
      });
    }

    case 'list_outlets': {
      // A grocery customer is shown groceries and a restaurant customer
      // kitchens. One tool, because to the customer it is one question — which
      // shop? — and the agent should not have to pick between two tools to ask
      // it.
      const kind: repo.OutletKind = repo.getService(ctx.phone) === 'grocery' ? 'grocery' : 'restaurant';
      const numbered = numberedOutlets(kind);
      if (numbered.length === 0) {
        return ok({
          outlets: [],
          note:
            kind === 'grocery'
              ? 'No grocery shop is set up yet. Say the base is not open for grocery orders — do not invent one.'
              : 'No restaurants are set up yet. Offer grocery shopping instead — do not invent outlets.',
        });
      }

      // The numbers come from the same ordering the customer was shown when
      // they picked this service. If the two ever drifted apart, "2" would
      // choose the wrong restaurant and look to everyone like it had worked.
      const views = numbered.map((n) => ({ number: n.number, ...outletView(n.outlet) }));
      return ok({
        outlets: views,
        note: 'The customer has already been shown this list with these numbers. A reply of "2" means the outlet numbered 2 here.',
        ...(views.every((v) => !v.taking_orders)
          ? { closed: 'Nothing is taking orders right now. Say when the nearest one opens rather than listing them all as shut.' }
          : {}),
      });
    }

    case 'choose_outlet': {
      const code = asString(input.code);
      if (!code) return fail('code is required — take it from list_outlets.');

      const outlet = repo.getOutlet(code);
      if (!outlet) return fail(`No outlet with code "${code}". Call list_outlets and use a code from it.`);

      const hours = hoursStatus(outlet.hours);
      if (hours.state === 'closed') {
        return fail(
          `${outlet.name} is not cooking right now${hours.opensAt ? ` — they start at ${hours.opensAt}` : ''}. Say so and offer somewhere that is open.`,
        );
      }
      if (!outlet.accepting) {
        return fail(
          `${outlet.name} has paused new orders — the kitchen is backed up. Tell the customer plainly and offer an alternative.`,
        );
      }

      // Switching away from a part-built order of someone else's food would
      // silently lose it, so the swap is refused until the cart is dealt with.
      const current = repo.cartOutletId(ctx.phone);
      if (current !== null && current !== outlet.id) {
        const from = repo.outletById(current);
        return fail(
          `There is still a ${from?.name ?? 'another shop'} order in the cart. Ask whether to drop it before switching to ${outlet.name}, and only call clear_cart if they say yes.`,
        );
      }

      repo.setBrowsingOutlet(ctx.phone, outlet.id);
      // THE HEADINGS COME FROM THE SHELF, not from a search of it. This read
      // them off a search capped at sixty items, which is a different list
      // whenever a kitchen has more than sixty things: a heading whose dishes
      // all sat past the cap was missing from the menu the agent was handed,
      // and nobody would have known which one. Measured when the one-heading
      // rule went in - a shop with three aisles came back with one, and the
      // note told the agent there was nothing to choose between.
      const headings = repo.listCategories(outlet.id).map((c) => c.category);
      return ok({
        ordering_from: outletView(outlet),
        menu_categories: headings,
        // A KITCHEN WITH ONE HEADING HAS NO CATEGORIES TO SHOW, it has a
        // menu. Reported from a live chat: the agent said "Main Dishes" to
        // somebody asking about Fatima's Kitchen and stopped there, because
        // that was the whole of what this note asked it to do - and Fatima's
        // has exactly one heading over all five of her dishes. The customer
        // was shown the word and not the food.
        note:
          headings.length === 1
            ? `Searches now return this menu only. There is one heading, *${headings[0]}*, so there is nothing to choose between: send the dishes themselves with browse_category rather than naming the heading and waiting.`
            : 'Searches now return this menu only. Show a few categories or ask what they feel like rather than listing everything.',
      });
    }

    case 'leave_outlet': {
      const outlet = repo.getBrowsingOutlet(ctx.phone);
      if (repo.cartOutletId(ctx.phone) !== null) {
        return fail(
          `The cart still holds a ${outlet?.name ?? 'restaurant'} order. Deal with that first — check it out, or ask before clearing it.`,
        );
      }
      // Back to the grocery rather than to nothing. Clearing the selection
      // outright used to mean "the house catalogue"; it now means no shop at
      // all, and the next search would find nothing.
      const grocery = repo.defaultGrocery();
      repo.setBrowsingOutlet(ctx.phone, grocery?.id ?? null);
      return ok({
        left: outlet?.name ?? null,
        note: grocery
          ? `Back to shopping at ${grocery.name}.`
          : 'No shop is selected now. Call list_outlets and ask which grocery they want.',
      });
    }

    case 'add_to_cart':
    case 'update_cart_item': {
      const sku = asString(input.sku);
      const qty = asInt(input.quantity);
      if (!sku) return fail('sku is required.');
      if (qty === null) return fail('quantity must be a whole number.');

      const isAdd = name === 'add_to_cart';
      if (isAdd && qty < 1) return fail('quantity must be at least 1. To remove an item use update_cart_item with quantity 0.');
      if (qty < 0 || qty > 99) return fail('quantity must be between 0 and 99.');

      const product = repo.getProductBySku(sku);
      if (!product) return fail(`No active product with SKU "${sku}".`);

      const mixing = refuseMixedCart(ctx.phone, product);
      if (mixing) return fail(mixing);

      const chosen = resolveOptions(product, input.choices);
      if ('error' in chosen) return fail(chosen.error);

      const target = isAdd ? repo.getCartQty(ctx.phone, product.id, chosen.normalized) + qty : qty;
      if (target > 99) return fail('Cart lines are capped at 99 units. Ask the customer to split the order or call the store.');

      if (target > 0) {
        const refusal = refuseQty(product, target);
        if (refusal) return fail(refusal);
      }

      repo.setCartQty(ctx.phone, product.id, target, chosen.normalized);
      return ok({
        updated: {
          sku: product.sku,
          name: product.name,
          ...(chosen.summary ? { chosen: chosen.summary } : {}),
          quantity: target,
        },
        cart: cartView(ctx.phone),
      });
    }

    case 'clear_cart': {
      repo.clearCart(ctx.phone);
      return ok({ cleared: true, cart: cartView(ctx.phone) });
    }

    case 'get_customer_details': {
      const id = repo.getIdentity(ctx.phone);
      const missing = [!id.name && 'name', !id.location && 'location pin'].filter(Boolean);
      return ok({
        name: id.name,
        // Doorstep detail, not the delivery point. Can be empty on a good order.
        address: id.address,
        location_pin: locationView(id.location),
        contact_phone: id.contactPhone ?? ctx.phone,
        // A hint from WhatsApp, not a fact. Offer it; never deliver on it.
        whatsapp_profile_name: id.profileName,
        identity_confirmed: id.confirmed,
        missing,
        next: !id.location
          ? 'No pin on file. Call request_location — an order cannot be placed without one.'
          : id.confirmed
            ? 'Identity already confirmed in this conversation.'
            : id.name
              ? 'Read the name and the saved place back, get a yes, then call confirm_identity.'
              : 'Ask who the delivery is for, then call confirm_identity.',
      });
    }

    case 'where_is_street': {
      const street = asString(input.street).trim();
      if (!street) return fail('Pass the street as they wrote it.');

      // Both books. The tool is named for streets because that is what it
      // held when it was written; a customer asking "where is queens
      // college" is asking it the same question.
      const asLandmark = areasForLandmark(street);
      const places = asLandmark.length > 0 ? asLandmark : repo.areasForStreet(street);

      // Nothing invented, and the base says so rather than reaching for a
      // guess. A street nobody has driven to and no map carries is a
      // street the base does not know, and the customer is the one who
      // does.
      if (places.length === 0) {
        // Before saying it is unknown: it may not be a street at all.
        //
        // Reported from the live base. A customer asked "where is
        // eldorado" and was told the base had no Eldorado on record and
        // would not guess — about a village it prices at $6,800. This tool
        // searches the STREET index, which holds streets, and a village is
        // not in it. Saying "no record" about something the tariff has
        // carried all along is the base calling itself ignorant of its own
        // price list.
        const asVillage = findZone(street);
        if (asVillage.kind === 'found') {
          // Where it is, not merely which road it is on. "A village on the
          // East Coast Demerara" is true and is not an answer: that
          // corridor runs 184 km, from Plaisance to the Suriname ferry.
          // The distance and the villages either side are measurements, so
          // the base says them and the model repeats them.
          // Handed back, not announced.
          //
          // This used to send the answer itself, and it fired in the middle
          // of a booking: a passenger wrote "Gordon St Kitty to Victoria
          // East Coast Demerara, 4 people travelling", the agent called
          // this to place the street, and the base interrupted with where
          // Kitty is. Nobody had asked. A tool called to RESOLVE something
          // must not take the floor — only the agent knows whether the
          // customer asked a question or was giving an address.
          const facts = placeFacts(asVillage.match.place);
          const said = facts ? describeWhere(facts) : '';
          return ok({
            street,
            known: true,
            is_a_village: true,
            place: asVillage.match.place,
            corridor: asVillage.match.stretch,
            road_km: facts?.roadKm ?? null,
            minutes_by_road: facts?.minutes ?? null,
            between: [facts?.before ?? null, facts?.after ?? null],
            where: said,
            next: said
              ? 'That is a village rather than a street. If they ASKED where it is, say the' +
                ` line in "where" exactly as it reads: ${said} Word for word — the distance and` +
                ' the drive are measurements, not things to round. If they were simply giving' +
                ' an address, say nothing about any of it and carry on with what they were' +
                ' doing. Do not say the base has no record of it, and do not quote the fare:' +
                ' taxi_fare prices a trip when they ask what one costs.'
              : `That is not a street — it is a village the base prices, ${asVillage.match.place}` +
                ` on the ${asVillage.match.stretch}. Say so plainly. Do not say the base has no` +
                ' record of it, and do not quote the fare here.',
          });
        }
        if (asVillage.kind === 'ambiguous') {
          return ok({
            street,
            known: false,
            is_a_village: true,
            candidates: asVillage.candidates.map((c) => c.place),
            next:
              'That is a village name rather than a street, and it means more than one place at' +
              ' different prices. Ask which of these they mean, and name them.',
          });
        }

        // The misses are the worklist: these are the streets customers
        // actually ask for.
        repo.noteStreetMiss(street);
        return ok({
          street,
          known: false,
          next: 'The base does not know where that street is. Say plainly that you are not sure which area it is in and ask them — a village or ward name. Never guess from your own knowledge of Guyana: street names repeat, and the answer decides what a trip costs and where a car is sent.',
        });
      }

      // Where each answer came from, because they are not equally strong:
      // a delivery is proof somebody drove there, a map line is a reading.
      const found = places.map((p) => ({
        place: p.place,
        source: p.seen > 0 ? 'delivered there' : 'from the map',
        ...(p.seen > 0 ? { deliveries: p.seen } : {}),
      }));

      return ok({
        street,
        known: true,
        places: found,
        next:
          found.length === 1
            ? `Say it is in ${found[0]!.place}, and ask them to confirm rather than asserting it — the base can be wrong about a street. Use no other place name.`
            : `That street name means ${found.length} different places: ${found.map((f) => f.place).join(', ')}. Ask which one they mean. Do not pick one for them and do not name any place that is not in this list.`,
      });
    }

    case 'how_it_works': {
      const entry = lookUp(asString(input.topic).trim());
      if (!entry) {
        // Written down before anything is said, because this list is how the
        // base finds out which answer to write next.
        repo.logUnansweredQuestion(ctx.phone, asString(input.question));
        return ok({
          answer: null,
          next: 'There is no written answer to this, so do not make one up, and do not tell them you do not know. If a live fact settles it, use the tool for that. If you are not sure what they are asking, ask one short question. Otherwise offer to put it to a person, and on their yes call request_staff_help with their own words.',
        });
      }
      return ok({
        topic: entry.id,
        facts: entry.facts,
        ...(entry.todo ? { for_you_not_them: entry.todo } : {}),
        next: 'Answer only what they asked, from these facts, in a sentence or two and in their language. Leave the rest out, and add nothing that is not here. If these facts do not settle it, call this again with topic not_listed.',
      });
    }

    case 'request_location': {
      const body = unescapeLineBreaks(asString(input.body));
      if (!body) return fail('body is required — say why you need the pin.');

      // Not for a basket, and not yet.
      //
      // A delivery is settled in one order and only one: the AREA first,
      // because that is what fixes the charge, and the exact spot after,
      // because by then the customer knows what the trip costs. Asked the
      // other way round - which the prompt used to invite, "as soon as it is
      // clear they intend to order" - somebody is asked to pin their house
      // while they are still reading a menu, and the figure that depends on
      // where they live arrives afterwards as a surprise.
      //
      // The base asks for the pin itself, at checkout, directly after the
      // area is agreed. So this refuses rather than advises: a prompt is a
      // request, and the order of two questions is not a thing to request.
      const basket = repo.getService(ctx.phone);
      if (basket === 'grocery' || basket === 'restaurant') {
        return fail(
          'Not this service, and not at this moment. The base asks for the pin itself at checkout, straight after the delivery area is agreed — area first, because that fixes the charge; the exact spot after, when they already know what it costs. Call start_delivery when the basket is right and the whole sequence runs itself.',
        );
      }

      // AND NOT FOR A TAXI, for the same reason and a sharper one.
      //
      // The base asks for the pickup pin itself, in the turn the pickup
      // settles, alongside the next question - `askTheSpotOf` holds the rule
      // and the reasons. Measured while building it: asked "i need a car"
      // with nothing named, this model called request_location and sent a map
      // request of its own. Two halves asking one question is how a passenger
      // gets asked twice, and asking twice is the one thing this shop does
      // not do.
      //
      // It refuses rather than advises. A prompt is a request, and the base
      // already knows the answer to this one: whether a pickup has settled,
      // whether a pin is on file, and whether the question has been put
      // once. A model cannot know the third at all.
      if (basket === 'taxi') {
        return fail(
          'Not for a taxi. The base asks for the pickup pin itself, the moment the pickup settles, in the same message as the next question — so it has either already gone out or it is not wanted. Words are the whole of what a booking needs: take the street, the scheme and a landmark and the base prices it. If they send a pin anyway it is read, priced and passed to the chauffeur, so you lose nothing.',
        );
      }

      const existing = repo.getIdentity(ctx.phone).location;

      // One sentence, appended here rather than left to the model.
      //
      // It is the whole answer to a customer who is not at the address they
      // want delivered to. WhatsApp's location screen is not only "send where
      // I am": the map can be dragged and the pin follows it, and a place can
      // be searched for. Almost nobody knows that unless they are told, and a
      // model that paraphrases it four times out of five loses the fifth
      // order. So it is fixed text, in every language, on every ask.
      const hint = t('pin_elsewhere', languageFor(ctx.phone));
      const asked = body.includes(hint) ? body : `${body}${chr10}${chr10}${hint}`;
      ctx.outbound.push({ kind: 'location_request', text: asked.slice(0, 1024) });
      return ok({
        sent: true,
        ...(existing ? { note_already_on_file: locationView(existing) } : {}),
        next: 'The button has already been sent — do not repeat its text. Carry on with your reply about their order as normal; it goes out alongside the button. Their pin arrives as a separate message and is saved for you, so wait for it rather than asking again.',
      });
    }

    case 'read_location_link': {
      const text = typeof input.text === 'string' ? input.text : '';
      // The base's own centre, used only to recover a short plus code — one
      // that says where somebody is relative to here. Without it those are
      // refused rather than resolved to a place in another region.
      const parsed = readLocationSync(text, { near: config.store.serviceArea ?? null });

      if (!parsed.found) {
        return ok({
          found: false,
          reason: parsed.reason,
          next: 'Nothing usable was in that message. Ask them to share a pin with the location button, or give the address in words — do not guess at a place from the text.',
        });
      }

      const doorstep = isDoorstep(parsed);
      const range = checkRange(parsed.point, config.store.serviceArea);

      if (!doorstep) {
        // A town, or the centre of a map view. Precise-looking coordinates for
        // somewhere nobody can be sent. Saving this would put a map link on an
        // associate's card pointing confidently at the middle of a village.
        return ok({
          found: true,
          precision: parsed.precision,
          place: parsed.label || 'an area, with no place name',
          ...(range.state === 'unchecked' ? {} : { distance_from_shop: formatDistance(range.distanceKm) }),
          // Said here too. An area 35 km out is outside the delivery area
          // whether or not it is a doorstep, and that is the more useful thing
          // to tell somebody before they are asked to pin it exactly.
          ...(range.state === 'outside'
            ? {
                outside_delivery_area: `That area is ${formatDistance(range.distanceKm)} from the base, beyond the ${range.radiusKm} km delivery area. Say that first — asking them to pin it exactly, then refusing the order, wastes their time. Say plainly that it looks outside the area and that a staff member will confirm on this chat. Do not promise delivery or invent a surcharge.`,
              }
            : {}),
          saved: false,
          next: `That points at ${parsed.label || 'a general area'} rather than a doorstep, so it cannot be used as the delivery pin. Tell them you can see roughly where they mean, name it back to them, and ask for the exact spot — the location button, or the house and street in words.`,
        });
      }

      if (input.save === true) {
        const saved = repo.saveLocationPin(ctx.phone, {
          latitude: parsed.point.latitude,
          longitude: parsed.point.longitude,
          label: parsed.label,
        });
        return ok({
          found: true,
          precision: parsed.precision,
          place: parsed.label || 'the point in the link',
          saved: true,
          location_pin: locationView(saved),
          next: 'Saved as their delivery pin. Read the place back to them so they can correct it if it is wrong.',
        });
      }

      return ok({
        found: true,
        precision: parsed.precision,
        place: parsed.label || 'the point in the link',
        ...(range.state === 'unchecked' ? {} : { distance_from_shop: formatDistance(range.distanceKm) }),
        ...(range.state === 'outside'
          ? {
              outside_delivery_area: `That point is ${formatDistance(range.distanceKm)} from the base, beyond the ${range.radiusKm} km delivery area. Say plainly that it looks outside the area and that a staff member will confirm on this chat. Do not promise delivery or invent a surcharge.`,
            }
          : {}),
        saved: false,
        next: 'Read the place back to them and ask whether that is where the delivery goes. Call this again with save: true once they say yes.',
      });
    }

    case 'confirm_identity': {
      const id = repo.getIdentity(ctx.phone);
      if (!id.name) return fail('Nothing to confirm yet — save a delivery name first.');
      if (!id.location) {
        return fail('No location pin on file. Call request_location and wait for the pin first.');
      }
      repo.confirmIdentity(ctx.phone);
      return ok({ confirmed: true, name: id.name, location_pin: locationView(id.location) });
    }

    case 'customer_record': {
      const record = repo.customerRecord(ctx.phone, 20);
      return ok({
        phone: record.phone,
        name: record.name,
        whatsapp_profile_name: record.profileName,
        address: record.address,
        location_pin: locationView(record.location),
        contact_phone: record.contactPhone ?? record.phone,
        order_count: record.orderCount,
        total_spent: money(record.totalSpend),
        first_order: record.firstOrderAt,
        last_order: record.lastOrderAt,
        orders: record.orders.map((o) => ({
          order_number: o.orderNo,
          placed_at: o.placedAt,
          status: o.status,
          total: money(o.total),
          items: o.items.map((i) => `${i.qty} x ${i.name}`),
        })),
      });
    }

    case 'save_customer_details': {
      // TIDIED AT EVERY DOOR, not at the one the fault came in through. A
      // job card read "For *Shawn. Harry*" and any of four writers could
      // have produced it; see `tidyPersonName`.
      const nameField = tidyPersonName(asString(input.name));
      const address = asString(input.address);
      const contactPhone = asString(input.contact_phone);
      if (!nameField && !address && !contactPhone) {
        return fail('Pass at least one of name, address or contact_phone.');
      }
      if (contactPhone && contactPhone.replace(/[^0-9]/g, '').length < 7) {
        return fail('That does not look like a usable telephone number. Ask them to repeat it.');
      }
      // No length floor any more: with a pin carrying the location, "green gate,
      // upstairs" is a complete and useful answer where a street address was
      // once the only thing standing between the delivery associate and the wrong house.
      const saved = repo.saveCustomer(ctx.phone, {
        ...(nameField ? { name: nameField } : {}),
        ...(address ? { address } : {}),
        ...(contactPhone ? { contactPhone } : {}),
      });

      // Details the customer has just stated in their own words are confirmed by
      // definition, and a pin they shared themselves is too. Only details
      // already on file need reading back.
      if (saved.name && saved.location) repo.confirmIdentity(ctx.phone);

      return ok({
        saved: {
          name: saved.name,
          address: saved.address,
          contact_phone: saved.contactPhone,
          location_pin: locationView(saved.location),
        },
        identity_confirmed: repo.getIdentity(ctx.phone).confirmed,
        ...(saved.location
          ? {}
          : { next: 'Still no location pin. Call request_location before trying to place the order.' }),
      });
    }

    case 'place_order': {
      // A NUMBER THAT HAS ALREADY BURNED THIS SHOP, stopped here.
      //
      // Before anything else this booking does, because every other refusal in
      // this handler is about something the customer can fix by answering a
      // question, and this one is not. The same four words guard all four
      // ways a job can be created — here, the taxi, the parcel, and the
      // kitchen's telephoned-in delivery — because a rule that lives in three
      // of the four places a thing can happen is a rule somebody will find
      // the fourth way around.
      const stopped = bookingRefusal(ctx.phone);
      if (stopped) return fail(stopped);

      const paymentMethod = asString(input.payment_method);
      const allowed = config.paymentMethods.map((m) => `${m}_on_delivery`);
      if (!allowed.includes(paymentMethod)) {
        return fail(
          `This base only takes ${config.paymentMethods.join(' or ')} on delivery, so payment_method must be one of: ${allowed.join(', ')}.`,
        );
      }

      // Nobody on the road, so nothing can be delivered.
      //
      // Refused here and not left to the prompt, because this is the one
      // refusal that costs nothing to get right and a great deal to get
      // wrong: an order taken with no associate on duty is food packed for a
      // counter, sitting at `ready` while the customer waits and nobody can
      // tell them why. The base being open is a different fact - it can be
      // wide open with nobody out.
      if (!repo.anyoneOnDuty()) {
        // Written down before the refusal is spoken, so the base can go back
        // to them when somebody clocks on. Being turned away used to be the
        // end of it: nothing was recorded and nobody was ever told.
        const basket = repo.getCart(ctx.phone);
        recordTurnedAway(ctx.phone, repo.getService(ctx.phone) || 'grocery', basketSummary(ctx.phone));
        void basket;
        return fail(
          'Cannot place the order — no delivery associate is on duty, so nothing can be delivered right now. ' +
            SAY_IT_THIS_WAY +
            ' Hold their list with park_cart.',
        );
      }

      // WHAT WAS WRITTEN DOWN AGAINST THE BASKET, read here and nowhere else.
      // The tap on Book it and the agent both arrive at this line, so neither
      // can place an order that has forgotten the allergy.
      const held = repo.basketDetails(ctx.phone);
      const theirDoor = held.recipientName !== '';

      const customer = repo.getIdentity(ctx.phone);
      if (!customer.name) {
        return fail(
          "Cannot place the order yet — still need the customer's name. Ask who the delivery is for, then call save_customer_details.",
        );
      }

      // Somewhere to go. A pin or an address in words - either is an answer,
      // and only having neither is a refusal.
      //
      // This used to demand the pin and accept an address solely as a
      // concession, unlocked by a `without_pin` flag the model could set once
      // the customer had been asked and said no. Somebody who simply typed
      // their address was asked for a pin anyway, again, and the order did not
      // exist until they produced one - so the kitchen had not heard of it and
      // the customer was answering the same question twice.
      //
      // It also disagreed with the card that gets driven from, where a written
      // address BEATS a pin and the pin is not even printed beside it. The
      // shop cannot hold both positions. An address is what the customer meant
      // to say; the pin is where they happened to be standing.
      //
      // The pin is still worth asking for and the prompt still asks, because
      // it is the only thing the delivery radius can be measured against. It
      // is a question now, not a gate.
      if (!customer.location && !(customer.address ?? '').trim() && !held.pin && !held.address) {
        return fail(
          'Cannot place the order with neither a pin nor a written address — the delivery associate would have nowhere to go and nothing to read out on the phone. Ask where it is going, save it with save_customer_details, or call request_location, then try again.',
        );
      }
      // Outside the delivery area. Refused here for the same reason a missing
      // pin is: once the van has gone, nobody can undo it.
      //
      // Unmeasurable without a pin, which is the real cost of allowing one
      // through: a written address cannot be checked against the delivery
      // radius. The associate reading it before setting off is what is left.
      // The pin for THIS order, settled before anything is measured against
      // it or written down.
      //
      // The saved pin is home, and home only answers when the order is going
      // home. Shawn's record held a pin dropped in Uitvlugt and an order
      // going to Mocha: measured, it put the delivery 46 km away and refused
      // the order outright; written down, it would have sent the associate
      // there. A pin from another village is not a worse answer than none —
      // it is a different question being answered confidently.
      //
      // The zone comes from the customer RECORD. `customer` above is the
      // identity — name, address, pin, confirmed — and carries no zone at
      // all, so reading one off it gave undefined, which read as "this base
      // does not price by zone" and let every stale pin straight through.
      const goingTo = repo.getCustomer(ctx.phone).deliveryZone || '';
      const theirs = receiverDoor(ctx.phone, goingTo);
      const theirPin = theirs.pin
        ? { ...theirs.pin, pinnedAt: new Date().toISOString() }
        : input.recipient_pin_shared === true
          ? customer.location
          : null;
      const doorPin = theirDoor
        ? theirPin
        : !goingTo || savedPinIsIn(ctx.phone, goingTo)
          ? customer.location
          : null;

      // A place in the tariff is a place somebody decided to serve, at a
      // figure they worked out. That outranks a circle drawn round the base:
      // 45 of the 185 priced villages sit beyond the radius, so the two
      // rules refused customers the base had deliberately priced — quoted
      // $2,800 for Hope, then refused at the last tap for being 17 km out.
      //
      // The radius keeps the job it is good at: a pin in a place NOBODY
      // priced, where the base does not know whether anyone can get there.
      const served = doorPin ? servedSpot(doorPin) : { served: false, place: '', km: null };
      const range =
        doorPin && !served.served
          ? checkRange(doorPin, config.store.serviceArea)
          : { state: 'unchecked' as const, distanceKm: null, radiusKm: 0 };
      if (range.state === 'outside') {
        return fail(
          `Cannot place the order — the pin is ${formatDistance(range.distanceKm)} from the base, outside the ${range.radiusKm} km delivery area. Tell the customer plainly that it looks outside the area and that a staff member will confirm on this chat whether a delivery associate can reach them. Do not promise delivery, and do not offer a surcharge. If they say the pin is wrong, call request_location for a new one.`,
        );
      }

      // Goods go to a person at a place. Confirming who and where is not
      // something to leave to the model's discretion.
      if (!customer.confirmed) {
        // The door for THIS order, not the one on file: reading back a
        // Diamond address to somebody sending a bag to Beterverwagting
        // asks them to confirm the wrong thing.
        const thisDoor = asString(input.delivery_address).trim() || theirs.address;
        const goingHome = !goingTo || savedStreetIsIn(ctx.phone, goingTo);
        const where =
          thisDoor || doorPin?.label || (goingHome ? customer.address : goingTo) || 'the pin they shared';
        return fail(
          `Identity not confirmed. Read back "${customer.name}, ${where}", get a clear yes, then call confirm_identity before ordering.`,
        );
      }

      const cart = repo.getCart(ctx.phone);
      if (cart.lines.length === 0) return fail('The cart is empty.');

      // Nobody is charged a delivery fee they have not been told.
      //
      // Last of the gates on purpose: a fee cannot be quoted for an address
      // nobody has confirmed, so identity comes first and this comes after
      // the cart is known to have something in it.
      //
      // The prompt has always asked for this, and a prompt is a request. What
      // makes it true is here: the charge is compared with the figure the
      // customer agreed when the place was read back to them, and anything
      // higher is refused. Charging LESS is fine — a basket that crossed the
      // free-delivery line, or a reward — because the promise is a ceiling
      // and not a price list. A charge of nothing needs no agreement at all.
      const agreed = repo.feeAgreed(ctx.phone);
      if (cart.deliveryFee > 0 && (agreed < 0 || cart.deliveryFee > agreed)) {
        return fail(
          agreed < 0
            ? `Cannot place the order — the delivery charge of ${money(cart.deliveryFee)} has not been quoted to them. Call delivery_zone with where it is going, read the place back, confirm it, and tell them the charge before placing anything.`
            : `Cannot place the order — they agreed ${money(agreed)} for delivery and this order charges ${money(cart.deliveryFee)}. Tell them the new figure and confirm it with delivery_zone before placing it.`,
        );
      }
      const minimum = minimumFor(cart.outlet);
      if (minimum > 0 && cart.subtotal < minimum) {
        return fail(`Subtotal ${money(cart.subtotal)} is below the ${money(minimum)} minimum${cart.outlet ? ` for ${cart.outlet.name}` : ' order'}. Invite the customer to add more.`);
      }

      // Settled before the order is written, because both fields are about to
      // be stored and the card is not the only place they are read.
      // The saved door, and only when it is in the village THIS order is
      // going to.
      //
      // The pin has had this test since Shawn's Uitvlugt pin turned up under
      // a Mocha price — `doorPin` above. The written address never got it,
      // so the same record answered the same question the same wrong way in
      // words: a delivery set to Beterverwagting went out as "Shawn, Lot 4
      // Diamond" because Diamond is where he lives. A saved address is HOME,
      // and home answers "where is this going?" only when this one is going
      // home.
      //
      // An address the agent passes IN is this order's own and always wins:
      // that is the customer saying where, today.
      const givenAddress = asString(input.delivery_address).trim() || theirs.address;
      const savedDoorFits = !theirDoor && (!goingTo || savedStreetIsIn(ctx.phone, goingTo));
      const deliveryAddress = givenAddress || (savedDoorFits ? customer.address || '' : '');

      // With a pin and no usable street, the pin IS the address — written
      // down as the label it came with, or the village, so the card never
      // carries an empty line where a door should be.
      // A plus code is not an address. "QWWM+VJF, Beterverwagting, Guyana"
      // is what Google hands back for a spot with no street, and printing
      // it as the door tells somebody at a gate nothing they can use. The
      // village is the honest line; the map link beside it is the precision.
      const pinLabel = (doorPin?.label ?? '').trim();
      const plusCode = /^[A-Z0-9]{4,}\+[A-Z0-9]{2,}/i.test(pinLabel);
      // THE VILLAGE TRAVELS WITH THE DOOR. "opposite the big tree" reached
      // the associate's job card exactly like that, with the village only
      // in the zone the order was priced by - which is not printed as the
      // address. See `doorWithPlace`.
      const addressForCard = doorWithPlace(
        deliveryAddress || (doorPin ? (plusCode ? goingTo : pinLabel || goingTo) : ''),
        goingTo,
      );

      if (!deliveryAddress && !doorPin) {
        return fail(
          theirDoor
            ? `Cannot place the order — there is no address for ${held.recipientName}. Ask for it, a lot number and road or a landmark, and write it down with order_details.`
            : `Cannot place the order — the address on file is their home and this one is going to ${goingTo}, so it is not where this delivery goes. Ask where in ${goingTo} it should go: a lot number and road, or a landmark. Pass it as delivery_address, or save it with save_customer_details, then try again.`,
        );
      }
      // The saved pin, but only when the saved door is in the place this
      // order is going to. Where the base prices by zone and the two
      // disagree, the pin is somebody else's village and is dropped.
      // Capped rather than trusted. A note is a line read at a gate; left open
      // it collected whole briefings, including a second address that
      // contradicted the first.
      const noteAsked = asString(input.delivery_note).slice(0, 120);
      // A note that only repeats the address is dropped here rather than at
      // the card, so it is never in the record either. The tool schema asks
      // the model not to do this; this is what happens when it does anyway.
      const deliveryNote = saysTheSamePlace(deliveryAddress, noteAsked) ? '' : noteAsked;
      // Capped the same way and for the same reason. Kept in the customer's
      // own words: the English is made once, at dispatch, and written down
      // beside this rather than over it.
      const kitchenNote = asString(input.kitchen_note).trim().slice(0, 120) || held.kitchenNote;

      // When they asked for it, checked rather than trusted.
      //
      // A time in the past is the commonest way this goes wrong: a customer
      // says "five o'clock" at six, and the base would file an order wanted
      // an hour ago and sort it to the front of the queue for ever.
      const wantedRaw = asString(input.deliver_at).trim();
      const wantedNote = asString(input.deliver_note).trim().slice(0, 60) || held.deliverNote;
      let deliverAt = '';
      if (wantedRaw) {
        const wanted = wantedTime(ctx.phone, wantedRaw, wantedNote);
        if ('error' in wanted) return fail(wanted.error);
        deliverAt = wanted.at;
      } else if (new Date(held.deliverAt).getTime() > Date.now()) {
        // Checked when it was written down. One that has slipped past while
        // they were choosing is dropped and their own words are kept: the
        // order is late, not refused.
        deliverAt = held.deliverAt;
      }

      try {
        const order = repo.placeOrder({
          phone: ctx.phone,
          customerName: customer.name,
          // This order's own address. Saved per order rather than on the
          // customer, because an order for somebody else goes somewhere else -
          // and writing it to the customer would overwrite the buyer's own
          // address with a friend's.
          //
          // Without this the model had one slot for two different addresses
          // and did the only thing it could: it put one of them in the field
          // and the other in the free-text note, so the card carried two
          // delivery addresses that disagreed.
          address: addressForCard,
          contactPhone: customer.contactPhone ?? ctx.phone,
          deliveryNote,
          kitchenNote,
          deliverAt,
          deliverNote: wantedNote,
          paymentMethod,
          // The pin only where it belongs to the place this order is going.
          //
          // A pin is specific, confident and opens a maps app, which is what
          // makes a stale one worse than none: the associate drives to it.
          // Shawn's order to Mocha carried a pin saved in Uitvlugt, and the
          // card would have printed the link under a Georgetown street.
          // Better NO PIN - ring the customer, which is true.
          location: doorPin,
          recipientName: tidyPersonName(asString(input.recipient_name)) || held.recipientName,
          recipientPhone: asString(input.recipient_phone) || held.recipientPhone,
          recipientPinShared: input.recipient_pin_shared === true || (theirDoor && theirs.pin !== null),
          useReward: input.use_reward === true || held.useReward,
        });
        // Fire-and-forget: the base needs to know immediately, but the customer
        // should not wait on a Graph API round trip to see their confirmation.
        void announceNewOrder(order.orderNo).catch((err) =>
          console.error('[tools] order announcement failed:', err),
        );

        // Deliberately no name, address, pin or telephone number in here.
        //
        // They were all handed back before, and the model did the natural
        // thing with them: read them out. A customer who has just typed their
        // address does not need it recited, and a receipt that repeats where
        // somebody lives is a receipt they would rather not have on a shared
        // phone. The order has them; this reply does not need them.
        // What is deliberately absent matters more here than what is present.
        //
        // No name, address, pin or telephone number: the customer typed those
        // a moment ago and the model read them straight back, which tells them
        // nothing and puts their address on the screen of a shared phone.
        //
        // No money either, and no payment method. Nothing is owed on an order
        // nobody has accepted yet — the base may refuse it, the kitchen may be
        // shut — and a sum quoted beside a payment method reads as a bill. It
        // belongs in the message that says the order is going ahead.
        //
        // The prices were in the question the customer answered to get here,
        // one message earlier, so nothing is hidden by leaving them out.
        // Written here rather than left to the model, and handed over as the
        // words to send rather than as a brief.
        //
        // This is the one message in the conversation that has to be exact.
        // Everything the model was free to add to it was something it did not
        // know: that a kitchen had the order, that it would take twenty
        // minutes, what was owed and where to pay it. None of that is true at
        // the moment an order is placed, and a customer reading it believes
        // the base, not the model.
        //
        // The shop that confirms is named only when the customer chose it by
        // name. With a single grocery they are never shown which shop they are
        // in, so naming it here would introduce one in the same breath as
        // telling them to wait for it. It is the outlet confirming, not the
        // base: a grocery customer is waiting on the shop that holds the rice.
        const whoConfirms =
          cart.outlet && cart.outlet.kind === 'restaurant' ? cart.outlet.name : 'the shop';

        return ok({
          placed: true,
          received_not_confirmed: true,
          order_number: order.orderNo,
          // THE SECOND ONE IS WHERE THEY HEAR ABOUT IT, not the third. A customer
        // who loses the service at three in a row and was never told the first
        // two were counting has been caught by a rule the shop kept to itself.
        ...(warningNote(ctx.phone) ? { warning: warningNote(ctx.phone) } : {}),

          say: `Got it — ${order.orderNo} received, but not yet confirmed. The moment ${whoConfirms} confirms it, we'll let you know.`,
          next: [
            'Send `say` as your whole reply, word for word.',
            'If the customer has been writing in another language, send it in theirs — that is the only thing you may change.',
            'Add nothing to it. Not the total, not the delivery fee, not how or where they pay: nothing is owed on an order nobody has confirmed, and a sum beside a payment method reads as a bill. That comes with the confirmation.',
            'Not their name, address, map pin or telephone number either — they gave you those a moment ago.',
            'And no preparation time and no delivery time. What they are waiting for is the base confirming the order, not the cooking.',
          ].join(' '),
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Could not place the order.');
      }
    }

    /**
     * The delivery price, and the question that has to come before it.
     *
     * Two calls rather than one, and the shape of the tool is what enforces
     * it: looking a place up tells the model what to ASK, and nothing is
     * stored. Only a second call carrying `confirmed` sets the zone, and only
     * then is there a figure to say out loud.
     *
     * The reason is not politeness. Spelling is matched on sound, so the base
     * will cheerfully read "Metin Meer Zorg" as Meten-Meer-Zorg and charge
     * $4,000 — and two villages called Golden Grove sit $800 apart on
     * different corridors. A quote nobody agreed to is a quote the delivery
     * associate has to defend at a gate, with the order already in the bag.
     */
    case 'order_details': {
      const service = repo.getService(ctx.phone);
      if (service === 'taxi' || service === 'parcel') {
        return fail('This is for a grocery or restaurant order. A taxi and a parcel each have their own tools.');
      }
      const said = (key: string): string | undefined =>
        typeof input[key] === 'string' ? asString(input[key]).trim() : undefined;
      const changed: Partial<repo.BasketDetails> = {};

      const kitchen = said('kitchen_note');
      // Written at once, before anything below can turn the rest away: an
      // allergy must not be lost because the time beside it was unreadable.
      if (kitchen !== undefined) {
        repo.saveBasketDetails(ctx.phone, { kitchenNote: kitchen.slice(0, 120) });
      }

      const words = said('deliver_note');
      const at = said('deliver_at');
      // One answer to one question. "Before 5" left beside a new seven o'clock
      // is two times on one card, and the person at the door picks.
      if (words !== undefined || at !== undefined) {
        changed.deliverNote = (words ?? '').slice(0, 60);
        changed.deliverAt = '';
      }
      if (at !== undefined) {
        const wanted = wantedTime(ctx.phone, at, words ?? '');
        if ('error' in wanted) return fail(wanted.error);
        changed.deliverAt = wanted.at;
      }

      const who = said('recipient_name');
      if (who !== undefined) {
        // The order still belongs to the customer, and the door question
        // later asks for one name. Asked with only the receiver known, the
        // receiver's name would be written down as the customer's own.
        if (who && !(repo.getCustomer(ctx.phone).name ?? '').trim()) {
          return fail(
            "The base does not know the customer's own name yet. Ask for it, save it with save_customer_details, then call this again with everything.",
          );
        }
        changed.recipientName = who.slice(0, 60);
        // Somebody else's door does not carry over to the next somebody.
        if (who !== repo.basketDetails(ctx.phone).recipientName) {
          Object.assign(changed, { recipientPhone: '', address: '', pin: null, doorZone: '' });
        }
      }
      const theirs = { ...repo.basketDetails(ctx.phone), ...changed };
      const number = said('recipient_phone');
      const door = said('delivery_address');
      if ((number || door) && !theirs.recipientName) {
        return fail('Whose number or address is that? Ask who is receiving it, and pass recipient_name too.');
      }
      if (number !== undefined) changed.recipientPhone = number.replace(/[^0-9]/g, '');
      if (door !== undefined) Object.assign(changed, { address: door.slice(0, 160), pin: null, doorZone: '' });

      if (input.use_reward === true && valueOf(repo.pointsBalance(ctx.phone)) <= 0) {
        return fail('They have not reached a reward yet, so nothing can come off. Call reward_points and send its lines.');
      }
      if (typeof input.use_reward === 'boolean') changed.useReward = input.use_reward;

      const now = repo.saveBasketDetails(ctx.phone, changed);
      return ok({
        written_down: {
          ...(now.kitchenNote ? { for_the_kitchen: now.kitchenNote } : {}),
          ...(now.deliverAt || now.deliverNote ? { wanted: now.deliverNote || now.deliverAt } : {}),
          ...(now.recipientName
            ? { receiver: now.recipientName, receiver_number: now.recipientPhone || 'not given' }
            : {}),
          ...(now.useReward ? { points: `${money(REWARD_VALUE)} off` } : {}),
        },
        next: 'Say back in a few words what you wrote down. It goes on the order when it is placed, by the checkout or by you, so do not pass it again.',
      });
    }

    case 'start_delivery': {
      // A parcel has no basket. What it must have is both halves agreed and
      // something written down about what is in it - the facts a model is
      // actually needed for, since a name and a telephone number are given
      // in conversation and nowhere else.
      if (repo.getService(ctx.phone) === 'parcel') {
        const draft = repo.getParcelDraft(ctx.phone);
        const missing = [
          draft.sender.name && draft.sender.phone ? '' : 'the sender',
          draft.recipient.name && draft.recipient.phone ? '' : 'the recipient',
          draft.contents ? '' : 'what is in it',
        ].filter(Boolean);
        if (missing.length > 0) {
          return fail(
            `Still needed before the base can take over: ${missing.join(', ')}. Use parcel_party for a name and a number, and ask what is being sent.`,
          );
        }
      } else {
        const cart = repo.getCart(ctx.phone);
        if (cart.lines.length === 0) {
          return fail('Their basket is empty — there is nothing to check out yet.');
        }
        // The minimum, checked HERE rather than at the last tap. It used to
        // be enforced only by place_order, so a basket under it went through
        // the whole sequence - place, pin, name, the price with Book it on
        // it - and was refused on the tap, which the customer reads as the
        // shop breaking. A rule they can do something about belongs in front
        // of them while they are still shopping.
        const least = minimumFor(cart.outlet);
        if (least > 0 && cart.subtotal < least) {
          return fail(
            `Their basket is ${money(cart.subtotal)} and the minimum is ${money(least)} — ${money(least - cart.subtotal)} short. Tell them that figure, warmly, and suggest they add something. Do not call this again until they have.`,
          );
        }
      }
      void 0;

      // `true`: the place they have already named is read out of what they
      // wrote, rather than asked for again. A kitchen that said "delivery to
      // Diamond" and then gave a Diamond street address was still asked
      // "Where are we delivering?" as though neither message had happened.
      ctx.outbound.push(askPlace(ctx.phone, languageFor(ctx.phone), '', true));
      return ok({
        handed_over: true,
        next: "The base has taken it from here and has already asked them where it is going. Say nothing more — not about the address, not about the pin, not about the total, and not about confirming. Your turn ends now.",
      });
    }

    case 'delivery_zone': {
      if (zoneCount() === 0) {
        return ok({
          priced: false,
          note: `This base has no zone tariff, so delivery is the flat ${money(config.store.deliveryFee)}. Nothing to confirm — carry on.`,
        });
      }

      const confirming = input.confirmed === true;
      const place = asString(input.place).trim();

      if (confirming) {
        // Confirming with no place is the customer agreeing the FLAT fee.
        //
        // The tariff knows 185 places and Guyana has more. Somebody whose
        // village is not in it still pays something — the base's flat rate —
        // and that figure has to be agreeable, or the quote guard refuses
        // their order for ever and the only way out is to edit a CSV.
        if (!place) {
          // What THIS order will be charged, not the base's headline rate.
          // A kitchen may set its own delivery fee, and quoting the house
          // figure to somebody whose basket carries the outlet's would be
          // the same broken promise this guard exists to prevent.
          const flat = unmatchedFee(ctx.phone);
          repo.setFeeAgreed(ctx.phone, flat);
          return ok({
            confirmed: true,
            place: null,
            delivery_fee: money(flat),
            say: `Delivery is ${money(flat)}.`,
            next: 'They have agreed the standard charge. Nothing more to confirm — the order can be placed.',
          });
        }
        const known = findZone(place);
        if (known.kind !== 'found') {
          return fail(
            `"${place}" is not a place in the tariff. Look it up with \`text\` first and use the name the base gives back.`,
          );
        }
        // Settled in one place for both routes into it - this, and the
        // customer tapping their village off the list. Two ways to the same
        // answer must price identically, and a parcel's rules (both ends,
        // and the zone belongs to the parcel rather than to the customer)
        // are exactly what gets copied wrong when they live in two files.
        const forParcel = repo.getService(ctx.phone) === 'parcel';
        const settled = settleDeliveryPlace(ctx.phone, known.match.place)!;
        const charge = settled.fee;

        // THE WAY IN, OFF THE CUSTOMER'S OWN WORDS AND NOT THE MODEL'S.
        //
        // "Victoria Through Belfield Road" reached this tool as the single
        // word "Victoria": the model read the village out of the sentence
        // and the rest of it never arrived. The house is in Victoria and
        // the road that reaches it is in Belfield, across a canal - so the
        // thing thrown away was the only fact that gets an associate
        // there. Read here from what was actually typed, because the base
        // resolves and the model only words it.
        const wayIn = accessRouteSaid(repo.recentCustomerWords(ctx.phone, 1)[0] ?? '', settled.place);
        const wroteTheWayIn = wayIn ? rememberTheWayIn(ctx.phone, wayIn) : false;

        // THE JOURNEY IS HALF THE PRICE OF A PARCEL. The other half is what
        // is being carried, and this is the moment to ask it: the village is
        // settled, so the figure on the screen is about to be quoted, and a
        // parcel quoted before anybody asked how big it is gets quoted twice.
        if (forParcel && !isParcelSize(repo.getParcelDraft(ctx.phone).size)) {
          ctx.outbound.push(sizeList(languageFor(ctx.phone), repo.feeAgreed(ctx.phone)));
          return ok({
            confirmed: true,
            place: settled.place,
            zone: settled.zone,
            delivery_fee: money(charge),
            ...(settled.pricedBy ? { priced_by: settled.pricedBy } : {}),
            size_needed: true,
            offered_the_list: true,
            // STILL READ BACK, because a village somebody just confirmed must
            // not be taken in silence - but named as the JOURNEY and not as
            // the delivery, because the load has yet to be added and a figure
            // quoted flat here would be a figure the booking charges more
            // than.
            say:
              (settled.pricedBy
                ? `The journey ${settled.pricedBy} is ${money(charge)}.`
                : `The journey to ${settled.place} is ${money(charge)}.`) +
              (wroteTheWayIn ? ` Coming through ${wayIn}, noted for the associate.` : ''),
            note:
              `${money(charge)} is the SMALL-parcel price — every fare in the tariff was set from their ` +
              `small-parcel ladder. How big it is has ALREADY been asked as a list of four sizes, so say ` +
              `nothing further about size and wait for the tap. Read back the journey figure if you like, ` +
              `but do NOT call it the delivery charge or the total: a shoe box adds $500, a suitcase ` +
              `$1,400, a barrel $2,900, and create_parcel_job will charge the sum of the two.`,
          });
        }

        return ok({
          confirmed: true,
          place: settled.place,
          zone: settled.zone,
          delivery_fee: money(charge),
          ...(settled.pricedBy ? { priced_by: settled.pricedBy } : {}),
          // SAID BACK, as everything a customer says is. It is written
          // down off their own words rather than asked for, so the read
          // back is the only chance they get to catch it wrong - and the
          // card below repeats it before anything is placed.
          way_in: wroteTheWayIn ? wayIn : undefined,
          say: settled.pricedBy
            ? `Delivery ${settled.pricedBy} is ${money(charge)}.`
            : `Delivery to ${settled.place} is ${money(charge)}.`,
          ...(wroteTheWayIn
            ? { note_say: `They told you the way in: coming through ${wayIn}. Say it back in your own words - it is written down for the associate, and it is NOT their street address, which still has to be asked for.` }
            : {}),
          next: forParcel
            ? 'Now you may quote it. create_parcel_job will charge exactly this and will refuse to charge more.'
            : 'Now you may quote it. It is already in the cart total, and place_order will refuse to charge more.',
        });
      }

      const text = asString(input.text).trim();
      if (!text) return fail('Pass `text` — whatever the customer said about where they are.');

      const found = findZone(text);

      // The two ways this fails, and the one answer to both: show them the
      // places. Asking again in words is what used to happen, and it is the
      // worst moment in the conversation - somebody who has already typed
      // their village twice is asked to type it a third time, and the base
      // has no better idea what to do with the third attempt than the first.
      //
      // The list is sent by the BASE, from here, so it cannot be skipped by
      // a turn that decides to ask in words instead. Tapping a row settles
      // the place and the charge together: the figure is printed on the row
      // they chose, which is a clearer agreement than any read-back.
      if (found.kind === 'unknown') {
        ctx.outbound.push(endPicker(ctx.phone, 'drop', languageFor(ctx.phone)));
        return ok({
          priced: false,
          matched: null,
          offered_the_list: true,
          flat_fee: money(unmatchedFee(ctx.phone)),
          note: `Nothing in the tariff is close to "${text}", so they have ALREADY been sent a list of places to tap. Do not ask where they are again and do not name places yourself — say one short line at most, and wait for the tap. If they type something instead of tapping, call delivery_zone again with it. If nothing matches in the end, delivery is the standard ${money(unmatchedFee(ctx.phone))} and they must agree it before you call delivery_zone with confirmed true and no place.`,
        });
      }

      if (found.kind === 'ambiguous') {
        // Not the whole corridor list here: the tariff has already narrowed
        // it to a handful, and a list of four beats a list of five corridors
        // when the only question left is WHICH of the four.
        //
        // A LIST and not buttons, though there are only a few. A button
        // title is cut at twenty characters, and these places are alike by
        // definition - "Golden Grove East Co" and "Golden Grove East Ba"
        // are the same word to anybody reading them. A row gets
        // twenty-four and a line underneath, so the price that makes them
        // different is on the screen beside the names that do not.
        ctx.outbound.push({
          kind: 'list',
          text: t('pick_which_place', languageFor(ctx.phone), { said: text }),
          button: t('pick_button', languageFor(ctx.phone)),
          rows: found.candidates.slice(0, 4).map((c) => ({
            id: `pick:drop:place:${c.place}`,
            title: c.place.slice(0, 24),
            description: `${money(c.fee)} — ${c.zone}`,
          })),
        });
        return ok({
          priced: false,
          offered_the_list: true,
          ask: found.candidates.map((c) => `${c.place} (${describeZone(c)})`),
          note: `More than one place fits "${text}", on different roads out of town. They have ALREADY been sent the choice as buttons — say nothing further about it and wait for the tap.`,
        });
      }

      const m = found.match;
      return ok({
        priced: true,
        matched: m.place,
        zone: m.zone,
        // Deliberately NOT called the delivery fee here. It is what the fee
        // WOULD be, and handing the model a field called `delivery_fee`
        // before the place is agreed is how it ends up in a sentence.
        would_be: money(m.fee),
        spelling: m.exact
          ? 'as they wrote it'
          : 'not what they wrote — a short form such as BV, or a near spelling matched on sound',
        say: `Read the place back and get a yes: "that's ${m.place}, is that right?"`,
        next: `Say nothing about the price yet. When they agree, call delivery_zone again with place "${m.place}" and confirmed true.`,
      });
    }

    /**
     * One end of a parcel, written down and then agreed.
     *
     * A parcel needs six facts - two names, two addresses, two numbers - and
     * nobody gives six facts in one message. They used to live in the model's
     * context until `create_parcel_job` was called, which meant a
     * conversation that wandered, or a reply an hour later, started again.
     *
     * Each half is stored the moment it arrives and marked agreed only when
     * the customer has had it read back. The reason for the second step is
     * that a parcel is the one order where getting a name wrong cannot be
     * undone by apologising: it has already gone somewhere.
     */
    /**
     * A car, booked and offered to the associates.
     *
     * The same two-ended shape as a parcel, and the same tolerance about how
     * each end is given: a pin, words, or both. Somebody standing on a road
     * waiting for a car can usually drop a pin on where they are; nobody can
     * drop one on where they are going until they get there, so an address in
     * words has to be enough for the far end.
     *
     * No fare is quoted here or anywhere. The base does not meter rides, and a
     * figure nobody agreed to is an argument on a kerb.
     */
    /**
     * What a trip costs, asked before anybody books it.
     *
     * The base says the figure itself, as it does when a booking is priced:
     * a number with no judgement in it is a fixed string from the base, not
     * the model's paraphrase of something it was shown. The model's job is
     * to notice the question and ask for the missing end.
     *
     * No service check. A price question is a price question, and somebody
     * halfway through their shopping who asks what a car to Parika costs
     * should be told rather than moved to another counter first.
     */
    case 'taxi_fare': {
      const quote = quoteTrip(String(input.from ?? ''), String(input.to ?? ''));
      const lang = languageFor(ctx.phone);

      // A PRICE WITH NO WAY TO SAY YES is a price somebody has to type their
      // way out of.
      //
      // `book_taxi` has sent the fare as three buttons - Book it, Change
      // destination, Cancel - since the day it got a tariff, and said why:
      // "Is that fare all right?" has two answers and the commonest one is
      // neither of them. This tool sent the same figure as a sentence,
      // because it answers a question rather than taking a booking. But a
      // passenger who asks "how much to Buxton" and likes the answer wants
      // the same one tap as a passenger who asked for a car, and there was
      // none: they had to write something, and what they wrote went to the
      // model to interpret.
      //
      // So both ends are written down and the row goes under the figure. The
      // wording stays this tool's own, because it reads the two places back
      // as well as the money and that is worth keeping.
      if (quote.kind === 'priced') {
        repo.setTaxiPick(ctx.phone, 'from', quote.from);
        repo.setTaxiPick(ctx.phone, 'to', quote.to);
        // The gate's own record of what was SENT, which is what book_taxi
        // checks a claimed `fare_confirmed` against. Without it the tap
        // would be answered by quoting the same figure a second time.
        repo.setTaxiFareShown(ctx.phone, quote.fee);
        ctx.outbound.push({
          kind: 'buttons',
          text: quoteMessage(quote, lang),
          buttons: fareButtonRow(lang),
        });
      } else {
        ctx.outbound.push({ kind: 'text', text: quoteMessage(quote, lang) });
      }

      // And if there is no car to send but one is already going their way,
      // that is said in the same breath as the price.
      //
      // Driving this on WhatsApp: the passenger asked for a car from
      // Crabwood Creek, the agent called THIS tool rather than book_taxi,
      // got the fare, and stopped — because this tool tells it to say
      // nothing further, which is right. The offer was sitting inside
      // book_taxi, so it never ran. Whether a passenger hears about the car
      // coming back cannot depend on which tool the model reaches for
      // first, so both of them say it.
      let alsoDue = '';
      if (quote.kind === 'priced' && !repo.anyoneOnDuty()) {
        const due = carDueNear(quote.from, quote.to);
        if (due) {
          ctx.outbound.push(
            comingFreeMessage(due, lang, config.store.timezone),
          );
          alsoDue =
            ` They have also been told a car is due at ${due.leg.place}, finishing another trip,` +
            ' and asked whether to hold it — in the base\'s own words. Do not promise that car,' +
            ' do not name a time yourself, and wait for their answer.';
        }
      }

      // Said, and said properly, so there is nothing for the model to add.
      // It must not repeat the figure in its own words: a number read back
      // is a number that can come back wrong.
      const sent =
        'The base has told them, in its own words, with *Book it*, *Change destination*' +
        ' and *Cancel* under it. Say nothing further about the figure — do not repeat it,' +
        ' round it or explain it — and do not ask whether it is all right or tell them how' +
        ' to answer: they can see the buttons. Book nothing until they tap.' +
        alsoDue;

      switch (quote.kind) {
        case 'priced':
          return ok({
            quoted: true,
            from: quote.from,
            to: quote.to,
            fare: quote.fee,
            booked: false,
            next: `${sent} Nothing is booked. If they want the car, take it from here as any booking.`,
          });
        case 'unpriced':
          return ok({
            quoted: false,
            from: quote.from,
            to: quote.to,
            reason: 'no fare set for that pair',
            next: `${sent} The chauffeur agrees this one, so do not invent a figure for it.`,
          });
        case 'which':
          return ok({
            quoted: false,
            ambiguous: quote.said,
            candidates: quote.candidates.map((c) => c.place),
            next: `${sent} Wait for them to say which one, then call this again with it.`,
          });
        case 'unknown':
          return ok({
            quoted: false,
            not_in_tariff: quote.missing,
            next: `${sent} The chauffeur agrees a trip the tariff does not carry, so do not invent a figure for it.`,
          });
        case 'need_end':
          return ok({
            quoted: false,
            missing_end: quote.end,
            next: `${sent} Wait for the answer, then call this again with both ends.`,
          });
      }
    }

    case 'book_taxi': {
      const wrong = requireService(ctx.phone, 'taxi');
      if (wrong) return fail(wrong);

      // A NUMBER THAT HAS ALREADY BURNED THIS SHOP, stopped here.
      //
      // Before anything else this booking does, because every other refusal in
      // this handler is about something the customer can fix by answering a
      // question, and this one is not. The same four words guard all four
      // ways a job can be created — here, the taxi, the parcel, and the
      // kitchen's telephoned-in delivery — because a rule that lives in three
      // of the four places a thing can happen is a rule somebody will find
      // the fourth way around.
      const stopped = bookingRefusal(ctx.phone);
      if (stopped) return fail(stopped);


      if (!repo.anyoneOnDuty()) {
        const picks = repo.taxiPicks(ctx.phone);
        const ride = repo.getParcelDraft(ctx.phone);
        const from = asString(input.pickup_address).trim() || picks.from || ride.pickup?.label || '';
        const to =
          asString(input.destination_address).trim() || picks.to || ride.destination?.label || '';
        // Both ends kept with the row, because they were tool arguments and
        // existed only for this call: without them the tap on "Yes, send it"
        // twenty minutes later is answered with "nothing says where to
        // collect them", having been told twice.
        recordTurnedAway(
          ctx.phone,
          'taxi',
          from && to ? `${from} to ${to}` : from || to,
          JSON.stringify({ from, to }),
        );

        // Before saying there is no car: there may be one already going
        // their way, finishing somebody else's trip.
        //
        // This is the only way the far end gets served at all. Nobody is
        // based past Mahaicony, so "nobody is on duty" was the honest and
        // final answer to every passenger in Berbice — while a car booked
        // to Corriverton an hour ago is about to be standing there empty,
        // three hours from home.
        const due = from ? carDueNear(from, to) : null;
        if (due) {
          ctx.outbound.push(
            comingFreeMessage(due, languageFor(ctx.phone), config.store.timezone),
          );
          return ok({
            booked: false,
            nobody_on_duty: true,
            car_due_at: due.leg.place,
            car_due_when: due.leg.freeAt,
            km_from_them: due.km,
            next:
              'The base has told them a car is due near them and asked whether to hold it,' +
              ' in its own words — say nothing further about the time or the place, and do' +
              ' not promise the car. It is somebody else\'s trip finishing and it may run' +
              ' late. Wait for their answer. If they say yes, call request_staff_help so a' +
              ' person can arrange it with the chauffeur; there is no booking to make here.',
          });
        }

        return fail('Cannot book a car — nobody is on duty, so there is no car to send. ' + SAY_IT_THIS_WAY);
      }

      // The pins are filed exactly as a parcel's are: the first one shared is
      // the pickup, the second the destination.
      const draft = repo.getParcelDraft(ctx.phone);

      // What they tapped out of the place picker, used only where the agent
      // passed nothing. A fallback rather than an override on purpose: a
      // passenger who taps Grove and then types "actually, Diamond" has
      // changed their mind, and the words they just wrote are the later
      // answer. What this catches is the agent forgetting to carry a tapped
      // place forward, which would otherwise lose a choice the passenger
      // already made and send the conversation round again.
      const picks = repo.taxiPicks(ctx.phone);
      // Through the tariff's own spelling on the way in, so a trip is booked
      // to a place that exists. Only a misspelling is rewritten - an address
      // with a street on it keeps every word of it, because the zone is how
      // the trip is PRICED and the street is where the driver goes. A tapped
      // place is already canonical and passes through untouched.
      const pickupAddress = asTariffPlace(
        asString(input.pickup_address).trim().slice(0, 160) || picks.from,
      ).place;
      const destinationAddress = asTariffPlace(
        asString(input.destination_address).trim().slice(0, 160) || picks.to,
      ).place;

      if (!draft.pickup && !pickupAddress) {
        return fail(
          'Nothing says where to collect them. Ask for a pin with request_location, or take the address in words and pass it as pickup_address.',
        );
      }
      if (!draft.destination && !destinationAddress) {
        return fail(
          'Nothing says where they are going. Ask for a pin with request_location, or take the address in words and pass it as destination_address.',
        );
      }

      // A pickup nobody can place, with no pin to fall back on.
      //
      // `book_taxi` is satisfied by EITHER a pin or words at each end, and
      // that is right for the destination — nobody can pin where they are
      // going until they get there, so words have to be enough for the far
      // end. It is wrong for the pickup when the words name nothing the
      // tariff knows.
      //
      // Reported from the live base: "pick up from King St and take me to
      // Timehri" booked, with no pin asked for. King Street is a Georgetown
      // street and not one of the 185 places the tariff prices, so the base
      // lost three things at once — no fare, and the driver haggles at the
      // kerb; no pin, and he has no idea where on King Street; no corridor,
      // so the job was offered to every associate rather than the nearest.
      //
      // The prompt has always asked for the pickup pin first. A prompt is a
      // request, not a guard.
      if (!draft.pickup && pickupAddress && tariff().length > 0 && !repo.pickupAsked(ctx.phone)) {
        const placed = findZone(pickupAddress);
        if (placed.kind !== 'found') {
          // Before asking, look at what the base has already delivered.
          //
          // "Garnet Street" is not in the tariff and never will be, but the
          // shop has driven to it: every finished delivery is a street and
          // a village that were right. Asking a regular which ward their
          // own street is in, when an associate went there last Tuesday,
          // is the base forgetting in front of them.
          // The landmark book first, then the streets the base has
          // driven to. A police station is in neither the tariff nor the
          // street index, and it is the thing a passenger says.
          const asLandmark = areasForLandmark(pickupAddress);
          const known = asLandmark.length > 0 ? asLandmark : repo.areasForStreet(pickupAddress);
          if (known.length === 0) repo.noteStreetMiss(pickupAddress);
          if (known.length > 0) {
            repo.notePickupAsked(ctx.phone);
            repo.setTaxiPick(ctx.phone, 'from', pickupAddress);
            if (destinationAddress) repo.setTaxiPick(ctx.phone, 'to', destinationAddress);
            ctx.outbound.push(askWhichArea(pickupAddress, known, languageFor(ctx.phone)));
            return ok({
              asked: true,
              booked: false,
              pickup: pickupAddress,
              known_areas: known.map((k) => k.place),
              next: 'They have ALREADY been asked which area that street is in, with what the base has seen before offered as taps — say nothing more about it and book nothing. Their answer settles it.',
            });
          }

          // Asked once, and once only. A passenger who answers with a
          // landmark — "opposite the market, two lots north of the Regent
          // Street corner" — has given the driver something to find them
          // by, and it is a better answer than a village name they may not
          // use. Asking again would be the base arguing with a man standing
          // on a road, and the second ask is the one that loses the fare.
          repo.notePickupAsked(ctx.phone);
          const lang4 = languageFor(ctx.phone);
          // What they typed is deliberately NOT quoted back at them.
          //
          // "I cannot find *King St* on the map" is the base telling a
          // customer their own address is wrong, in a country where most
          // addresses are landmarks and the tariff is 185 village names. The
          // shop's inability to place a street is the base's business. Ask
          // for what is needed and leave it at that.
          ctx.outbound.push({
            kind: 'location_request',
            text: t('pickup_unplaced', lang4),
          });
          return ok({
            asked: true,
            booked: false,
            pickup: pickupAddress,
            next: 'They have ALREADY been asked where exactly to collect them — say nothing more about it and book nothing yet. Their answer settles it either way: a pin arrives on its own, and if they describe the spot in words instead, pass THOSE WORDS as pickup_address and call book_taxi again. It will book, and the description goes on the chauffeur\'s card.',
          });
        }
      }

      // Two statements of where they are standing, compared before anything
      // is priced.
      //
      // Reported from the live base: a passenger said Timehri and pinned
      // Beterverwagting, 38 km away, and nothing was said to anybody. The
      // fare is priced FROM the pickup, so the base was about to quote
      // $1,200 for a $3,800 ride and send a driver to the wrong end of the
      // coast on a figure it had already promised.
      //
      // `checkPin` has read exactly this for weeks. All five of its callers
      // were delivery-side; a taxi's pin goes in through the parcel draft,
      // which files it and asks nothing.
      if (draft.pickup && pickupAddress) {
        const standoff = checkPin(
          { latitude: draft.pickup.latitude, longitude: draft.pickup.longitude, label: draft.pickup.label },
          pickupAddress,
        );
        if (standoff.state === 'elsewhere') {
          const lang3 = languageFor(ctx.phone);
          // Both ends kept where book_taxi itself looks for them. They
          // arrived as tool arguments and would otherwise exist only for
          // this call: the walkthrough tapped "I am at the pin" and the
          // shop had no idea where the passenger was going, so it said
          // nothing at all back.
          repo.setTaxiPick(ctx.phone, 'from', pickupAddress);
          if (destinationAddress) repo.setTaxiPick(ctx.phone, 'to', destinationAddress);
          ctx.outbound.push(
            pickupLooksWrong(pickupAddress, standoff, destinationAddress || draft.destination?.label || '', lang3),
          );
          return ok({
            asked: true,
            booked: false,
            said: pickupAddress,
            pinned: standoff.looksLike,
            apart: standoff.km === null ? 'unknown' : `${standoff.km} km`,
            next: 'They have ALREADY been asked which of the two they are at, with both fares on it — say nothing more about it and book nothing. Their tap settles it and the base handles both answers.',
          });
        }
      }

      const customer = repo.getIdentity(ctx.phone);
      const passengerName = asString(input.passenger_name).trim() || customer.name || '';
      if (!passengerName) {
        return fail(
          'Still need a name for the passenger — the chauffeur has to ask for somebody. Take it with save_customer_details, or pass passenger_name when it is not the person you are talking to.',
        );
      }
      const passengerPhone =
        asString(input.passenger_phone).replace(/[^0-9]/g, '') || customer.contactPhone || ctx.phone;

      // The same check as a delivery asked for at a time: a car wanted an hour
      // ago would sort to the front of the queue for ever.
      const whenRaw = asString(input.pick_up_at).trim();
      let wantedAt = '';
      if (whenRaw) {
        const at = new Date(whenRaw);
        if (Number.isNaN(at.getTime())) {
          return fail('pick_up_at is not a time I can read. Leave it out and say it in pick_up_note instead.');
        }
        if (at.getTime() < Date.now() - 5 * 60_000) {
          return fail('That time has already passed. Ask whether they meant later today or tomorrow.');
        }
        wantedAt = at.toISOString();
      }

      // The fare, from the same tariff every delivery and parcel is priced
      // from. Both ends, so Georgetown to Farm is the $1,800 a delivery to
      // Farm costs, and Diamond to Mon Repos is the $2,500 that going into
      // town and back out costs.
      //
      // Quoted and agreed before anything is booked, like a delivery: the
      // first call returns the figure and the words to read back, the second
      // books it. A trip the tariff cannot place has no fare and falls back
      // to the driver agreeing it, which is what every taxi did until now.
      // Priced from the pin when the words name nothing the tariff carries.
      // The words themselves are untouched — they are what the driver is
      // told to look for; this decides only the figure.
      const fromEnd = priceableEnd(
        pickupAddress || draft.pickup?.label || '',
        draft.pickup ? { latitude: draft.pickup.latitude, longitude: draft.pickup.longitude } : null,
      );
      const toEnd = priceableEnd(
        destinationAddress || draft.destination?.label || '',
        draft.destination
          ? { latitude: draft.destination.latitude, longitude: draft.destination.longitude }
          : null,
      );
      const quoted = taxiFare(fromEnd.place, toEnd.place);

      // Whether this passenger has SEEN this fare, which is the base's own
      // record and not the model's recollection.
      //
      // `fare_confirmed` is a field the model fills in, and after a long
      // exchange about where somebody is going a model will set it believing
      // the figure came up somewhere. It had not: the quote branch below is
      // the only thing that ever sends a figure, so skipping it meant no
      // price reached the passenger at all — and the booking confirmation,
      // which says nothing about money, never made up for it.
      //
      // So the claim is checked against what was actually sent. Quoted
      // $700 and now booking $700: honoured. Anything else — never quoted,
      // or the trip changed under it — and the fare goes out again.
      const everShown = repo.taxiFareShown(ctx.phone);
      const seenThisFare = quoted !== null && everShown === quoted.fee;

      if (quoted && (input.fare_confirmed !== true || !seenThisFare)) {
        // The figure goes out as three buttons rather than as a sentence the
        // model composes: Book it, Change destination, Cancel.
        //
        // "Is that fare all right?" has two answers and the commonest one is
        // neither of them — somebody who balks at a figure usually wants a
        // different destination, not no taxi. Asked as a yes/no, they have to
        // type their way back to a list they have already used. Asked as
        // three buttons, it is one tap.
        //
        // Sent from here, so the fare cannot be quoted without its answers
        // attached and cannot be skipped by a turn that forgets to ask.
        ctx.outbound.push(
          fareButtons(
            money(quoted.fee),
            languageFor(ctx.phone),
            fromEnd.fromPin ? fromEnd.place : '',
          ),
        );
        // Written down as sent. Nothing books until this matches again.
        repo.setTaxiFareShown(ctx.phone, quoted.fee);
        return ok({
          fare: money(quoted.fee),
          priced_by: quoted.say,
          sent: true,
          ...(input.fare_confirmed === true && !seenThisFare
            ? {
                note: 'You passed fare_confirmed, but this passenger had not been sent this fare. They have it now. Wait for the tap.',
              }
            : {}),
          next: "The passenger is already being shown the fare and how to answer it; it is the next thing they will see. Do not repeat the figure, do not ask whether it is all right, and do not describe what is arriving or how they should answer it — they can see it. Say only what is NEW, such as reading their trip back, or nothing at all. Book nothing until they have agreed.",
        });
      }
      if (quoted) repo.setFeeAgreed(ctx.phone, quoted.fee);

      const job = repo.createTaxiJob({
        phone: ctx.phone,
        fare: quoted?.fee ?? 0,
        passengerName,
        passengerPhone,
        pickup: draft.pickup,
        pickupAddress,
        destination: draft.destination,
        destinationAddress,
        note: asString(input.note).trim().slice(0, 120),
        wantedAt,
        wantedNote: asString(input.pick_up_note).trim().slice(0, 60),
      });

      // Spent, like a parcel's: the next ride must not start with this one's
      // pins already in it. The tapped places go the same way and for the
      // same reason.
      repo.clearParcelDraft(ctx.phone);
      repo.clearTaxiPicks(ctx.phone);

      // AND THEY ARE NOT WAITING FOR A CAR ANY MORE, because they are in one.
      //
      // Found by a check. The waiting row used to be cleared by the tap on
      // "Yes, send it" and nowhere else, so every road to a booking that did
      // not go through that tap left the row standing - and the next
      // associate to clock on was sent back to offer a second car for a trip
      // already booked. Somebody who was turned away at eleven and simply
      // asked again at noon hit it too, long before any of this changed.
      //
      // It belongs here and not at the callers. A booked ride is the one
      // thing that ends a wait for a ride, whichever way the booking came.
      //
      // A RIDE'S WAIT ONLY. The list holds one row a phone, so somebody
      // waiting on a DELIVERY who books a taxi in the meantime would
      // otherwise have the groceries quietly dropped off it, and never hear
      // about the basket again.
      if (repo.waitingRow(ctx.phone)?.service === 'taxi') repo.clearWaiting(ctx.phone);

      void announceNewOrder(job.orderNo).catch((err) =>
        console.error('[tools] taxi announcement failed:', err),
      );
      void offerNearestFirst(job.orderNo).catch((err) =>
        console.error('[tools] could not offer the taxi:', err),
      );

      // A car is now going out there, so the base knows where one will be
      // free and roughly when. That is the only way the far end gets served
      // at all: nobody is based past Mahaicony, so a passenger in Berbice
      // can only be carried by a car that happens to be out that way — and
      // after this booking, one is.
      noteCarGoingOut(job.orderNo);

      // What the passenger is told now the car is booked.
      //
      // This used to say the fare was "to be agreed with the driver" and
      // forbid the model from mentioning one — true when a taxi had no
      // tariff, wrong since it got one, and the reason a priced trip could
      // reach the road without a figure ever being said out loud. A fare the
      // shop quoted and the passenger agreed to is the base's to repeat.
      // The base says it, not the model.
      //
      // Reported from the live base: a passenger booked two cars and was
      // never told either was booked. What they got was the model's own
      // reassurance — "I'll let you know as soon as a car's on it",
      // "Nothing more needed from you", "Right you are" — and no job
      // number, no fare, nothing in writing. This tool handed the model the
      // words and trusted it to pass them on, which is the one thing a
      // message with a right answer and no judgement in it must never
      // depend on. A grocery order has had its own fixed confirmation since
      // the beginning; a taxi had none.
      ctx.outbound.push({
        kind: 'text',
        text: t(quoted ? 'taxi_booked' : 'taxi_booked_unpriced', languageFor(ctx.phone), {
          order: job.orderNo,
          from: fromEnd.place || pickupAddress || 'where you are',
          to: toEnd.place || destinationAddress || 'where you are going',
          fare: quoted ? money(quoted.fee) : '',
          nl: chr10,
        }),
      });

      return ok({
        booked: true,
        job_number: job.orderNo,
        // THE SECOND ONE IS WHERE THEY HEAR ABOUT IT, not the third. A customer
        // who loses the service at three in a row and was never told the first
        // two were counting has been caught by a rule the shop kept to itself.
        ...(warningNote(ctx.phone) ? { warning: warningNote(ctx.phone) } : {}),
        passenger: passengerName,
        confirmation_sent: true,
        ...(quoted
          ? { fare: money(quoted.fee), priced_by: quoted.say }
          : { fare: 'to be agreed with the chauffeur' }),
        next: 'The confirmation has ALREADY gone to them — the job number, both ends and the fare, in writing, from the base itself. Do not repeat any of it and do not describe what is arriving; they can see it. Say only what is NEW, or nothing at all. Never promise a car or a time: neither is yours to give.',
      });
    }

    case 'change_destination': {
      // The service check comes AFTER the search below, not before it. This
      // tool now serves two: a taxi's destination and a delivery's address,
      // and a customer who is in the grocery service with a bag on the road
      // was refused for not being in the taxi one - which is true, and
      // nothing to do with what they asked.
      const wanted = asString(input.new_destination).trim().slice(0, 160);
      if (!wanted) return fail('Ask where they want to go instead, and pass it as new_destination.');

      // The live trip, which is the only one worth changing. A taxi is
      // dispatched the moment it is booked, so this is nearly always
      // 'confirmed' — a driver on the road to a pickup that has not changed.
      // recentOrders is a summary and does not say what KIND a job is, so
      // each one is read in full before it is judged.
      // The tariff's spelling, where what they typed is only a misspelling
      // of one. A fare quoted for Bagotville must be read back as Bagotville,
      // not as the typing it was recognised from. An address with a street on
      // it is left exactly as given - the zone is how it is PRICED, not what
      // the driver is sent to find.
      const { place: named, corrected } = asTariffPlace(wanted);

      const recent = repo
        .recentOrders(ctx.phone, 5)
        .map((o) => repo.findOrder(o.orderNo))
        .filter((o): o is repo.OrderRecord => o !== null);

      // A delivery on the road is changed the other way round from a taxi:
      // the customer raises it and the ASSOCIATE settles it. They may be two
      // streets from the old door or on a run of five drops this would
      // break, and they are the only one who knows. So the new place is put
      // to them, nothing moves until they tap, and the customer is told that
      // is what is happening.
      const live = recent.find(
        (o) =>
          o.kind !== 'taxi' &&
          (o.status === 'confirmed' || o.status === 'ready' || o.status === 'on_the_way'),
      );
      if (live) {
        const quoted = findZone(named);
        if (quoted.kind !== 'found') {
          return fail(
            `The tariff has never heard of "${named}", so it cannot be priced. Ask which village or area it is and pass that.`,
          );
        }
        const newFee = quoted.match.fee;
        const shownFee = repo.taxiFareShown(ctx.phone);

        if (input.confirmed !== true || shownFee !== newFee) {
          repo.setTaxiFareShown(ctx.phone, newFee);
          return ok({
            was: live.address || 'unstated',
            now: quoted.match.place,
            old_delivery: money(live.deliveryFee),
            new_delivery: money(newFee),
            say: `Taking it to ${quoted.match.place} instead makes the delivery ${money(newFee)} rather than ${money(live.deliveryFee)}.`,
            next: 'Read both figures back and get a clear yes, then call change_destination again with the same new_destination and confirmed true. Nothing moves until their associate agrees to it either, and you will be told to say so.',
          });
        }

        repo.setTaxiFareShown(ctx.phone, -1);
        if (!live.driverPhone) {
          return fail(
            `${live.orderNo} has no associate carrying it yet, so there is nobody to agree to a new address. Call request_staff_help.`,
          );
        }

        // Written down, and NOT yet put to anybody.
        //
        // The exact spot is asked for first, so that the person deciding
        // whether they can take it there is looking at the door rather than
        // at a village name. Asked afterwards, as it was, the associate
        // agreed to "Buxton" and found out where in Buxton later.
        const lang = languageFor(ctx.phone);
        repo.proposeDestination(live.orderNo, quoted.match.place, newFee);
        repo.setProposalPin(live.orderNo, null);
        repo.wantPinFor(ctx.phone, live.orderNo);

        ctx.outbound.push({
          kind: 'buttons',
          text: t('addr_pin_first', lang, { place: quoted.match.place }),
          buttons: [
            { id: ADDR_PIN, title: t('spot_send', lang) },
            { id: ADDR_SKIP, title: t('spot_skip', lang) },
          ],
        });

        return ok({
          pin_asked: true,
          job_number: live.orderNo,
          place: quoted.match.place,
          next: 'They have ALREADY been asked for the exact spot — say nothing more about it. Nothing has changed and nothing has been put to their associate yet; that happens once they send the pin or tap Skip, and the base handles both. Do not describe the address as changed.',
        });
      }

      const wrong = requireService(ctx.phone, 'taxi');
      if (wrong) return fail(wrong);

      const theirs = recent.filter((o) => o.kind === 'taxi');

      // Including one already under way. It used to stop at the kerb: a
      // passenger in a moving car was told the fare was running and this was
      // not theirs to change, and the request went into the help queue for a
      // person to ring back — which, at a shop with no staff number set, is
      // a queue with nobody reading it. Meanwhile the driver sitting beside
      // them could change it in two taps. The passenger asking the base
      // directly is the same event as the driver asking on their behalf, and
      // it goes through the same gate: priced, agreed, then the driver told.
      const order = theirs.find(
        (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'on_the_way',
      );

      if (!order) {
        return fail('They have no taxi on the road. If they want a car, book a new one.');
      }

      // The same rule as booking: a pickup the tariff cannot place is
      // priced from its pin. Without this a trip that started on King
      // Street could never be re-priced either — the passenger changed
      // their destination and the fare stayed "agree it with the driver",
      // which is the fault this was meant to end.
      const pickedUpAt = order.pickup;
      const fromWords = pickedUpAt?.address || '';
      const fromEnd2 = priceableEnd(
        fromWords,
        pickedUpAt && pickedUpAt.latitude !== null && pickedUpAt.longitude !== null
          ? { latitude: pickedUpAt.latitude, longitude: pickedUpAt.longitude }
          : null,
      );
      const from = fromEnd2.place;
      const quoted = taxiFare(from, named);

      // The same gate booking has: the base will not act on a figure it has
      // not put in front of them. `confirmed` is a field the model fills in,
      // and after an exchange about where they would rather go it will fill
      // it in believing the fare came up somewhere.
      const shown = repo.taxiFareShown(ctx.phone);
      const seen = quoted !== null && shown === quoted.fee;

      if (quoted && (input.confirmed !== true || !seen)) {
        repo.setTaxiFareShown(ctx.phone, quoted.fee);
        return ok({
          was: order.address || 'unstated',
          now: named,
          ...(corrected ? { read_from: wanted } : {}),
          old_fare: order.quotedFare > 0 ? money(order.quotedFare) : 'not priced',
          new_fare: money(quoted.fee),
          priced_by: quoted.say,
          say: `Going to ${named} instead makes the fare ${money(quoted.fee)} rather than ${money(order.quotedFare)}.`,
          next: corrected
            ? `They typed "${wanted}" and the tariff knows it as ${named}. Read BOTH figures and that name back, so they can catch it if it is the wrong place, then call change_destination again with confirmed true once they have agreed.`
            : 'Read both figures back and get a clear yes, then call change_destination again with the same new_destination and confirmed true. Change nothing until they have agreed the new fare.',
        });
      }

      repo.setTaxiFareShown(ctx.phone, -1);

      if (!order.driverPhone) {
        // Nobody is carrying it yet, so there is nobody to agree: the trip
        // is still the base's to change.
        repo.changeTaxiDestination(order.orderNo, named, quoted?.fee ?? 0);
        repo.clearDestProposal(order.orderNo);
        // The card already in their chats still reads the old destination,
        // and WhatsApp cannot take a sent message back. So the same people
        // are reached again and the NEWEST thing in the chat is correct.
        //
        // Nothing was ever mispriced by this - whoever taps even a stale card
        // is assigned the trip as it stands, because the acceptance path
        // re-reads the order. What was wrong is consent: a driver accepting a
        // short run and finding Moleson Creek agreed to something they could
        // not see.
        void reofferAfterChange(order.orderNo, 'destination').catch((err) =>
          console.error('[tools] could not re-offer after the destination moved:', err),
        );
        return ok({
          changed: true,
          job_number: order.orderNo,
          destination: named,
          fare: quoted ? money(quoted.fee) : 'to be agreed with the chauffeur',
          next: 'Tell them it is changed. No driver has it yet, so promise nothing about when.',
        });
      }

      // Written down and PUT TO THE DRIVER, not applied.
      //
      // It used to change the moment the fare was agreed, and the driver was
      // told afterwards with the ordinary trip buttons under it — informed,
      // never asked, with no way to say they could not take them there. A
      // delivery redirected by the customer has always been a proposal; this
      // is the same gate, and the same gate the DRIVER goes through when the
      // other one of them raises it.
      repo.proposeDestination(order.orderNo, named, quoted?.fee ?? 0);
      void proposeDestinationToDriver(order.orderNo).catch((err) =>
        console.error('[tools] could not put the new destination to the driver:', err),
      );

      const lang2 = languageFor(ctx.phone);
      ctx.outbound.push({
        kind: 'text',
        text: t('dest_asked', lang2, { place: named }),
      });

      return ok({
        asked: true,
        changed: false,
        job_number: order.orderNo,
        destination: named,
        fare: quoted ? money(quoted.fee) : 'to be agreed with the chauffeur',
        next: 'They have ALREADY been told it is with their driver — say nothing more about it, and do not describe the destination as changed. Nothing moves until the driver answers, and the base tells them either way.',
      });
    }

    case 'change_pickup': {
      // There was no way to do this, and the gap had a shape worth keeping
      // written down. `orders.pickup_address` was set by the INSERT that
      // created the trip and had no UPDATE anywhere; `change_destination`
      // said so in its own description and sent the agent to
      // request_staff_help; and that queue has nobody reading it at a shop
      // with no staff number set.
      //
      // So the passenger was answered politely - the model has no tool but
      // it still has manners - and the trip kept the address it was booked
      // with. The chauffeur's offer and job card read the first one, the car
      // went there, and the passenger stood somewhere else believing it was
      // settled. Reported from the live base.
      const wrongService = requireService(ctx.phone, 'taxi');
      if (wrongService) return fail(wrongService);

      const wanted = asString(input.new_pickup).trim().slice(0, 160);
      if (!wanted) {
        return fail('Ask where they are standing instead, and pass it as new_pickup.');
      }

      const { place: namedFrom, corrected: fromCorrected } = asTariffPlace(wanted);

      const mine = repo
        .recentOrders(ctx.phone, 5)
        .map((o) => repo.findOrder(o.orderNo))
        .filter((o): o is repo.OrderRecord => o !== null)
        .filter((o) => o.kind === 'taxi');

      // Only while the car is still on its way to them. `on_the_way` for a
      // taxi means somebody is IN it, and where they were collected from is
      // then a fact rather than a plan - a passenger disputing it is a
      // conversation about the fare, which is a person's job.
      const riding = mine.find((o) => o.status === 'on_the_way');
      const trip = mine.find((o) => o.status === 'pending' || o.status === 'confirmed');
      if (!trip) {
        return fail(
          riding
            ? `${riding.orderNo} already has them in the car, so the pickup is where the trip started and cannot be moved now. If the fare is wrong because of it, call request_staff_help.`
            : 'They have no taxi coming to collect them. If they want a car, book a new one.',
        );
      }

      // Priced the way booking prices it, from the new pickup to the
      // destination the trip already has.
      const goingTo = trip.address || '';
      const repriced = taxiFare(namedFrom, goingTo);

      const shownNow = repo.taxiFareShown(ctx.phone);
      const alreadySeen = repriced !== null && shownNow === repriced.fee;

      if (repriced && (input.confirmed !== true || !alreadySeen)) {
        repo.setTaxiFareShown(ctx.phone, repriced.fee);
        return ok({
          was: trip.pickup?.address || 'unstated',
          now: namedFrom,
          ...(fromCorrected ? { read_from: wanted } : {}),
          old_fare: trip.quotedFare > 0 ? money(trip.quotedFare) : 'not priced',
          new_fare: money(repriced.fee),
          priced_by: repriced.say,
          say: `Collecting you from ${namedFrom} instead makes the fare ${money(repriced.fee)} rather than ${money(trip.quotedFare)}.`,
          next: fromCorrected
            ? `They typed "${wanted}" and the tariff knows it as ${namedFrom}. Read BOTH figures and that name back, so they can catch it if it is the wrong place, then call change_pickup again with confirmed true once they have agreed.`
            : 'Read both figures back and get a clear yes, then call change_pickup again with the same new_pickup and confirmed true. Change nothing until they have agreed the new fare.',
        });
      }

      repo.setTaxiFareShown(ctx.phone, -1);
      repo.changeTaxiPickup(trip.orderNo, namedFrom, repriced?.fee ?? trip.quotedFare);

      // Nobody has taken it yet, so there is nobody to tell. Whoever accepts
      // reads the trip as it stands, which is the whole of the reported bug:
      // the order is right now, so the card is right.
      if (!trip.driverPhone) {
        // Same as a destination change: the cards already sent read the old
        // address, and a sent message cannot be withdrawn. Reach the same
        // people again so the last card in their chat is the job.
        void reofferAfterChange(trip.orderNo, 'pickup').catch((err) =>
          console.error('[tools] could not re-offer after the pickup moved:', err),
        );
        return ok({
          changed: true,
          job_number: trip.orderNo,
          pickup: namedFrom,
          fare: repriced ? money(repriced.fee) : 'to be agreed with the chauffeur',
          next: 'Tell them it is changed. No chauffeur has taken it yet, so promise nothing about when.',
        });
      }

      // Somebody is driving to the old address right now, so they are told
      // at once - and told, not asked: a pickup is where the passenger is,
      // and there is nothing about that for a driver to agree to. What they
      // can still do is decline the trip, and the card under the message
      // carries `Passenger cancelled` as it always does on the way to a kerb.
      void tellDriverOfNewPickup(trip.orderNo).catch((err) =>
        console.error('[tools] could not tell the chauffeur the pickup moved:', err),
      );

      return ok({
        changed: true,
        job_number: trip.orderNo,
        pickup: namedFrom,
        fare: repriced ? money(repriced.fee) : 'to be agreed with the chauffeur',
        chauffeur_told: true,
        next: 'Tell them it is changed and that their chauffeur has been told where to come instead.',
      });
    }

    case 'parcel_party': {
      const side = asString(input.side) === 'recipient' ? 'recipient' : 'sender';
      const draft = repo.getParcelDraft(ctx.phone);
      const other = side === 'sender' ? 'recipient' : 'sender';

      if (input.confirmed === true) {
        const held = draft[side];
        const missing = (['name', 'address', 'phone'] as const).filter((f) => !held[f]);
        if (missing.length > 0) {
          return fail(
            `Nothing to confirm yet for the ${side} — still missing ${missing.join(', ')}. Ask for it, save it, then confirm.`,
          );
        }
        repo.saveParcelParty(ctx.phone, side, {});
        const both = repo.getParcelDraft(ctx.phone);
        const ready = (['name', 'address', 'phone'] as const).every((f) => both[other][f]);
        return ok({
          confirmed: side,
          sender: both.sender,
          recipient: both.recipient,
          next: ready
            ? 'Both ends are agreed. Ask what is in the parcel, then call create_parcel_job.'
            : `Now the ${other}. Ask for their name, address and telephone number in one message.`,
        });
      }

      const saved = repo.saveParcelParty(ctx.phone, side, {
        name: tidyPersonName(asString(input.name)),
        address: asString(input.address),
        phone: asString(input.phone),
      });
      const missing = (['name', 'address', 'phone'] as const).filter((f) => !saved[f]);

      if (missing.length > 0) {
        return ok({
          side,
          have: saved,
          note: `Still need the ${side}'s ${missing.join(' and ')}. Ask for just that - do not ask again for what is already here.`,
        });
      }

      return ok({
        side,
        have: saved,
        // Read back as the base will print it, so what the customer agrees to
        // is what the delivery associate ends up holding.
        read_back: [
          side === 'sender' ? '*From:*' : '*To:*',
          saved.name,
          saved.address,
          `📞 +${saved.phone}`,
        ].join(' '),
        say: `Show them the three lines and ask "is that right?" with a Yes and a Change it button.`,
        next: `When they say yes, call parcel_party again with side "${side}" and confirmed true.`,
      });
    }

    case 'parcel_status': {
      const wrong = requireService(ctx.phone, 'parcel');
      if (wrong) return fail(wrong);

      const draft = repo.getParcelDraft(ctx.phone);
      const quote = draft.pickup && draft.destination ? quoteParcel(draft.pickup, draft.destination) : null;

      // Both halves, so nothing already agreed gets asked for twice. The
      // commonest way to lose a parcel booking is to make somebody repeat
      // themselves at the fourth question.
      const half = (p: repo.ParcelParty): string => {
        const missing = (['name', 'address', 'phone'] as const).filter((f) => !p[f]);
        if (missing.length === 3) return 'nothing yet';
        if (missing.length > 0) return `${p.name || 'unnamed'} — still needs ${missing.join(' and ')}`;
        return `${p.name}, ${p.address}, +${p.phone}`;
      };

      // THROUGH THE ONE FUNCTION THAT PRICES A PARCEL, and not a second sum of
      // its own. This used to ask `fareBetween` directly with the sender's
      // written address, which is a DIFFERENT reading of the sender's end from
      // the one the booking uses - that one goes through the landmark book -
      // and now that the load adds money as well, a second sum here would have
      // quoted a figure the booking would not charge. The whole point of
      // `quoteDeliveryPlace` is that there is one of it.
      const held = draft.zone ? quoteDeliveryPlace(ctx.phone, draft.zone) : null;

      return ok({
        sender: half(draft.sender),
        recipient: half(draft.recipient),
        contents: draft.contents || 'not said yet',
        size: draft.size || 'not said yet',
        ...(held
          ? {
              delivery_fee: money(held.fee),
              payment: PARCEL_PAID,
              priced_by: held.pricedBy || `${held.place} (${held.zone})`,
              ...(held.sizeUplift > 0
                ? { size_adds: money(held.sizeUplift) }
                : {}),
            }
          : {
              delivery_fee:
                "not agreed yet — confirm the recipient's area with delivery_zone",
            }),
        pickup_pin: draft.pickup ? `on file${draft.pickup.label ? ` (${draft.pickup.label})` : ''}` : 'not yet',
        destination_pin: draft.destination
          ? `on file${draft.destination.label ? ` (${draft.destination.label})` : ''}`
          : 'not yet',
        ...(quote === null
          ? { next: 'Ask for whichever pin is missing with request_location, one at a time.' }
          : 'tooFar' in quote
            ? {
                too_far: `${formatDistance(quote.distanceKm)} apart, over the ${quote.limitKm} km limit. Say we cannot cover that distance and offer to pass it to staff.`,
              }
            : quote.priced
              ? { distance: formatDistance(quote.distanceKm), fee: money(quote.fee), how: quote.explanation }
              : { distance: formatDistance(quote.distanceKm), fee: 'not priced', note: quote.reason }),
      });
    }

    case 'create_parcel_job': {
      const wrong = requireService(ctx.phone, 'parcel');
      if (wrong) return fail(wrong);

      // A NUMBER THAT HAS ALREADY BURNED THIS SHOP, stopped here.
      //
      // Before anything else this booking does, because every other refusal in
      // this handler is about something the customer can fix by answering a
      // question, and this one is not. The same four words guard all four
      // ways a job can be created — here, the taxi, the parcel, and the
      // kitchen's telephoned-in delivery — because a rule that lives in three
      // of the four places a thing can happen is a rule somebody will find
      // the fourth way around.
      const stopped = bookingRefusal(ctx.phone);
      if (stopped) return fail(stopped);


      // Same rule as a delivery: a parcel nobody can uplift is a promise the
      // shop cannot keep, and a sender waiting at a door is worse than a
      // customer waiting for groceries.
      if (!repo.anyoneOnDuty()) {
        const draft = repo.getParcelDraft(ctx.phone);
        const who = draft.recipient.name || '';
        const where = draft.recipient.address || draft.zone || '';
        recordTurnedAway(
          ctx.phone,
          'parcel',
          [draft.contents, who && `for ${who}`, where && `at ${where}`].filter(Boolean).join(' '),
        );
        return fail(
          'Cannot book the parcel — nobody is on duty, so nothing can be uplifted. ' + SAY_IT_THIS_WAY,
        );
      }

      const contents = asString(input.contents) || repo.getParcelDraft(ctx.phone).contents;

      // What is inside is checked first, before any question of who or where.
      //
      // Refusing to carry a weapon must not depend on whether a name was
      // supplied: somebody booking one and leaving a field blank would
      // otherwise be told about the field, try again with it filled in, and
      // only then be refused.
      const allowed = checkContents(contents);
      if (!allowed.allowed) return fail(allowed.reason);


      // Whatever was agreed earlier stands in for what is not passed here.
      //
      // The two halves were collected and confirmed one at a time through
      // `parcel_party`, so making the model repeat all six facts in this call
      // is both pointless and a chance to get one of them wrong - and a name
      // retyped from memory is exactly the sort of thing that sends a parcel
      // to the wrong door.
      const held = repo.getParcelDraft(ctx.phone);
      const senderName = asString(input.sender_name) || held.sender.name;
      const senderPhone =
        asString(input.sender_phone).replace(/[^0-9+]/g, '') || held.sender.phone;
      const recipientName = tidyPersonName(asString(input.recipient_name)) || held.recipient.name;
      const recipientPhone =
        asString(input.recipient_phone).replace(/[^0-9+]/g, '') || held.recipient.phone;

      // Both ends are asked for and neither is assumed.
      //
      // Whoever is booking is not necessarily the sender: an office arranges a
      // courier, a daughter sends something from her mother's house, a shop
      // books a run for a customer. Taking the WhatsApp number as the sender's
      // sends an associate to a door where nobody is expecting them, with a
      // number that rings somewhere else entirely.
      if (!senderName) {
        return fail(
          'sender_name is required. Ask who the parcel is being collected from — it is not necessarily the person you are talking to.',
        );
      }
      if (senderPhone.replace(/\D/g, '').length < 7) {
        return fail(
          'sender_phone is required and must be a usable number — the delivery associate rings it to collect. Ask for it rather than assuming the number they are writing from.',
        );
      }
      if (!recipientName) return fail('recipient_name is required — a delivery associate delivers to a person.');
      if (recipientPhone.replace(/\D/g, '').length < 7) {
        return fail('recipient_phone must be a usable number — the delivery associate rings it on arrival.');
      }

      const draft = repo.getParcelDraft(ctx.phone);
      const pickupNote = asString(input.pickup_note) || held.sender.address;
      const destinationNote = asString(input.destination_note) || held.recipient.address;

      // Each end needs a pin or an address in words. A pin is better and is
      // asked for first, but somebody booking a parcel is often standing at
      // neither end of it and cannot drop a pin on a door they are not at.
      // Refusing those bookings loses them; the associate reads the address
      // and rings.
      if (!draft.pickup && !pickupNote) {
        return fail(
          'Nothing says where to uplift it. Ask for a pin with request_location, or take the address in words and pass it as pickup_note.',
        );
      }
      if (!draft.destination && !destinationNote) {
        return fail(
          'Nothing says where it is going. Ask for a pin with request_location, or take the address in words and pass it as destination_note.',
        );
      }

      // AND HOW BIG IT IS, because the journey is only half the price.
      //
      // Taken from the words if they answered in words, from the list if they
      // tapped, and ASKED if neither — with the list sent from here rather
      // than a sentence from the model, so the four sizes and what each adds
      // are the base's own. Booking is refused until it is answered: an
      // unsized parcel adds nothing, which would carry a barrel at an
      // envelope's price and nobody would ever see it happen.
      const saidSize = asString(input.size) || '';
      const readSize = saidSize ? sizeOf(saidSize) : null;
      // THROUGH THE ONE FUNCTION THAT PUTS THE MONEY RIGHT WITH IT. This
      // path wrote the size alone, and a parcel whose destination was
      // already settled kept the journey-only fee: $1,700 collected on a
      // $3,100 suitcase, with no sign of it anywhere.
      if (readSize) sizeWrittenDown(ctx.phone, readSize);
      else if (saidSize) {
        // They said something about size the base could not read. The list
        // goes out rather than a second question in words: asking the same
        // thing twice in a row is what makes somebody put the phone down.
        ctx.outbound.push(sizeList(languageFor(ctx.phone), repo.feeAgreed(ctx.phone)));
        return fail(
          `Cannot book it yet — "${'$'}{saidSize}" is not a size the base can price. The four sizes have ` +
            'ALREADY been sent as a list: say nothing further about size and wait for the tap.',
        );
      }
      if (!isParcelSize(repo.getParcelDraft(ctx.phone).size)) {
        ctx.outbound.push(sizeList(languageFor(ctx.phone), repo.feeAgreed(ctx.phone)));
        return fail(
          'Cannot book it yet — nobody has said how big it is, and the size is part of the price. The ' +
            'four sizes have ALREADY been sent as a list: say nothing further about it and wait for the tap.',
        );
      }

      // The agreed zone first, then distance, then nothing.
      //
      // A parcel used to be priced only by the distance between two pins -
      // which needs two pins, and since an address alone became enough to
      // book one, most parcels have fewer than two. So they went out
      // unpriced, and ORD-00007 was booked with the customer told only that
      // the associate would confirm the cost at the uplift.
      //
      // The zone is the better answer anyway, and it is already agreed: the
      // recipient's address is read back during booking, and that read-back
      // is where a zone comes from. It needs no pins, and it is the same
      // tariff every other delivery is priced from.
      const zoned = held.zone ? zoneFeeFor(held.zone) : null;

      const quote =
        draft.pickup && draft.destination
          ? quoteParcel(draft.pickup, draft.destination)
          : flatParcelQuote();
      // Still refused on distance where both pins exist, zone or no zone: a
      // tariff that happens to name a village thirty kilometres away does not
      // make the trip possible.
      if ('tooFar' in quote) {
        return fail(
          `${formatDistance(quote.distanceKm)} is beyond the ${quote.limitKm} km we cover. Do not book it — offer to pass it to staff instead.`,
        );
      }

      // Priced from BOTH ends where the tariff knows them both.
      //
      // The zone alone prices one journey - out of Georgetown - which is the
      // right answer for a delivery, because the base is always at one end.
      // A parcel is a two-ended job: priced by its destination alone, one
      // collected in Parika and dropped in Diamond cost what a Diamond
      // delivery costs, and nobody was paid for the seventy kilometres
      // between. It cuts both ways - Parika to Vergenoegen, two villages on
      // the same coast, was charged $4,500 for a ten-minute drive.
      //
      // Reduces to exactly the old figure whenever the pickup is in town,
      // which is most of them, so this is the same tariff asked a better
      // question rather than a second set of prices.
      // Only once the destination has been AGREED. A zone is a price, and
      // the one thing allowed to set it is the customer saying yes to the
      // place read back to them - "Golden Grove" is two villages eight
      // hundred dollars apart, and a quiet guess at the wrong one is a
      // figure somebody will be argued with about at a gate. The pickup end
      // is added on top of that agreed destination, never instead of it.
      const bothEnds = zoned ? fareBetween(pickupNote, zoned.place) : null;
      const journey = bothEnds ? bothEnds.fee : zoned ? zoned.fee : quote.priced ? quote.fee : 0;

      // AND WHAT IS BEING CARRIED. The journey says nothing about it, and
      // this line is where the shop's money went: the QUOTE adds the load -
      // "the one function that prices a parcel", which says in its own
      // comment that a figure quoted by one rule and charged by another is
      // the fault that file exists to prevent - and the BOOKING recomputed
      // the journey alone. Measured end to end, twice: a large suitcase from
      // Campbellville to Diamond quoted at $3,100 and booked as PCL-00061 and
      // PCL-00062 at $1,700, with the agent reading the books rather than its
      // own words and telling the customer "one correction in your favour".
      // $1,400 of the shop's money, on every sized parcel, announced as a
      // kindness.
      //
      // `upliftFor` and not a second copy of the figures - a shoe box $500, a
      // suitcase $1,400, a barrel $2,900 - because two copies drift and the
      // day they drift is the day a gate argument starts.
      const uplift = upliftFor(repo.getParcelDraft(ctx.phone).size);

      // Nothing on nothing: an unpriced parcel is one the associate settles
      // at the uplift, and a load charged with no journey under it would be a
      // figure from nowhere.
      const fee = journey > 0 ? journey + uplift : 0;

      // The same ceiling as a delivery. A parcel's fee is agreed when the
      // destination is read back, and an unpriced parcel - the associate
      // settling it at the pickup - charges nothing here and needs no
      // agreement.
      const agreedFee = repo.feeAgreed(ctx.phone);
      if (fee > 0 && (agreedFee < 0 || fee > agreedFee)) {
        return fail(
          agreedFee < 0
            ? `Cannot book it — ${money(fee)} has not been quoted to them. Call delivery_zone with the recipient's area, read it back, confirm it, and tell them the charge first.`
            : `Cannot book it — they agreed ${money(agreedFee)} and this job charges ${money(fee)}. Tell them the new figure and confirm it with delivery_zone before booking.`,
        );
      }
      // Every detail from this booking, and nothing from the customer record.
      //
      // A name or number saved from a past delivery is a different
      // transaction's fact. Falling back to it is how an associate is sent to
      // last month's address with last month's number, confidently.
      const job = repo.createParcelJob({
        phone: ctx.phone,
        senderName,
        pickup: draft.pickup,
        // Capped, like the delivery note. An address is a line read at a gate;
        // left open these collected whole briefings, with numbers and names
        // the card prints for itself immediately below them.
        pickupAddress: pickupNote.slice(0, 160),
        destination: draft.destination,
        destinationAddress: destinationNote.slice(0, 160),
        recipientName,
        recipientPhone,
        contents,
        fee,
        contactPhone: senderPhone,
      });

      // The draft is spent. Left behind, the next parcel would start with the
      // last one's pins already filled in.
      repo.clearParcelDraft(ctx.phone);

      void announceNewOrder(job.orderNo).catch((err) =>
        console.error('[tools] parcel announcement failed:', err),
      );
      // Offered to associates the moment it is booked, rather than waiting for
      // a confirmation step a parcel has nobody to perform. There is no
      // kitchen here: the contents were checked, the distance was checked and
      // the fee is set, so the job is ready by the time it exists.
      void offerNearestFirst(job.orderNo).catch((err) =>
        console.error('[tools] could not offer the parcel:', err),
      );

      return ok({
        booked: true,
        job_number: job.orderNo,
        // THE SECOND ONE IS WHERE THEY HEAR ABOUT IT, not the third. A customer
        // who loses the service at three in a row and was never told the first
        // two were counting has been caught by a rule the shop kept to itself.
        ...(warningNote(ctx.phone) ? { warning: warningNote(ctx.phone) } : {}),
        distance: formatDistance(quote.distanceKm),
        // THE FIGURE THE JOB CARRIES, not the journey under it. This said
        // `bothEnds.fee` - the journey alone - so once the booking started
        // charging for the load as well, the agent was told $1,700 for a
        // $3,100 job and announced "one correction in your favour" to a
        // customer who was about to be asked for $3,100 at the gate. Wrong
        // in the dangerous direction, and wrong because two lines in the same
        // function disagreed about what a parcel costs.
        //
        // The load is named SEPARATELY, as it is everywhere else in this
        // shop: "why is it $3,100?" is answered by "Campbellville to Diamond
        // is $1,700 and a suitcase adds $1,400", and a single total answers
        // nothing.
        ...(bothEnds
          ? {
              fee: money(fee),
              // Both ends named, because the figure only makes sense with
              // both: a customer told "$6,300 to Diamond" will ask why, and
              // "Parika to Diamond" is the answer.
              priced_by: bothEnds.explanation,
              ...(uplift > 0
                ? { journey: money(bothEnds.fee), load: money(uplift) }
                : {}),
              payment: PARCEL_PAID,
            }
          : zoned
            ? {
                fee: money(fee),
                priced_by: `${zoned.place} (${zoned.zone})`,
                ...(uplift > 0 ? { journey: money(zoned.fee), load: money(uplift) } : {}),
                payment: PARCEL_PAID,
              }
            : quote.priced
              ? { fee: money(fee), payment: PARCEL_PAID }
              : {
                  fee: 'to be confirmed',
                  note: 'Tell them the delivery associate will confirm the cost with them before it is uplifted. Do not quote a figure.',
                }),
        next: 'Give them the job number and what happens next: a delivery associate uplifts it, then delivers. No time promise.',
      });
    }

    case 'cancel_my_order': {
      const reference = asString(input.order_number);
      const order = reference
        ? repo.customerOrder(ctx.phone, reference)
        : (() => {
            const recent = repo.recentOrders(ctx.phone, 1)[0];
            return recent ? repo.customerOrder(ctx.phone, recent.orderNo) : null;
          })();

      if (!order) {
        return fail(
          reference
            ? `No order ${reference} on this number. Offer to list their recent orders.`
            : 'They have no orders to cancel.',
        );
      }
      if (order.status === 'cancelled') return fail(`${order.orderNo} is already cancelled.`);
      if (order.status === 'delivered') {
        return fail(
          `${order.orderNo} has already been delivered. If something was wrong with it, use request_staff_help.`,
        );
      }

      // Past 'pending' somebody has started work — food on a stove, or a rider
      // already moving. Undoing that costs money and is a person's decision.
      if (order.status !== 'pending') {
        return fail(
          `${order.orderNo} is already ${CUSTOMER_STATUS[order.status]}, so it cannot be cancelled here — call request_staff_help and tell them the team is on it. Do not say you are unable to do it.`,
        );
      }

      repo.setCancelReason(order.orderNo, 'Customer changed their mind', 'customer');
      repo.setOrderStatus(order.orderNo, 'cancelled');

      // The kitchen was told to cook this when it was placed, and has not
      // answered yet — it must not accept it ten minutes from now.
      // Only reachable while still pending, so the kitchen never accepted it.
      void tellKitchenCancelled(order.orderNo, false).catch((err) =>
        console.error('[tools] could not tell the kitchen about a cancellation:', err),
      );

      return ok({
        cancelled: order.orderNo,
        next: 'Confirm it plainly and say nothing has been charged. Do not apologise — they asked for this.',
      });
    }

    case 'request_staff_help': {
      const summary = asString(input.summary);
      if (!summary) return fail('summary is required — say what the customer needs.');

      const urgent = asString(input.urgency).toLowerCase() === 'urgent';

      // Written down first, so the request survives a failure to deliver it.
      const id = repo.recordHelpRequest(ctx.phone, summary, urgent);

      // Whether there is anybody to tell is known without sending anything,
      // and it is the case that actually happens: a base that has not set
      // STAFF_NUMBERS.
      //
      // This tool used to report `passed_on: true` whatever became of the
      // notification - it was fired off without waiting - so such a shop told
      // the customer their number had gone to the manager while the log said
      // nobody had been told. The base saying something untrue is worse than
      // the setting being missing.
      const somebodyToTell = config.staffNumbers.length > 0;

      // Still fire-and-forget, because the reply to the customer must not wait
      // on a Graph API round trip. The record is what closes the gap: it is
      // marked delivered only when the send actually succeeds, so one that
      // fails stays pending and goes out with the rest at the next boot.
      void notifyStaffOfRequest(ctx.phone, summary, urgent)
        .then((told) => {
          if (told === 'sent') repo.markHelpDelivered(id);
        })
        .catch((err) => console.error('[tools] staff help request failed:', err));

      if (somebodyToTell) {
        return ok({
          passed_on: true,
          next: 'Say only that it has been passed on. Not when, and not where — the manager may ring rather than write, and a customer watching this chat for a reply that comes as a phone call has been told the wrong thing.',
        });
      }

      return ok({
        passed_on: false,
        written_down: true,
        next: 'Nobody could be reached just now, so do not say it has been passed on. Say it is written down and somebody will come back to them — that much is true, the request is saved and goes out the moment there is somebody to send it to. Still no promise of when. Do not explain why, do not mention settings, and do not apologise more than once.',
      });
    }

    /**
     * Last week's shopping, back in the basket.
     *
     * Groceries are the same rice and the same milk every week, and the base
     * already knew it: the prompt has told the agent for months to "greet a
     * regular by name and offer their usual order rather than starting from
     * scratch" - with no tool that could do it. The agent could read a past
     * order out and then had to walk the customer through the aisles anyway.
     *
     * What it will not do is pretend. A product withdrawn since, sold out, or
     * short of stock is named rather than quietly dropped, and a price that
     * has moved is reported, because the one thing worse than a basket
     * missing an item is a basket the customer believes is complete.
     */
    /**
     * The balance, with the words to say it in.
     *
     * The base writes the sentences and the model repeats them, as it does
     * for the aisles and the kitchens. Points are money: a model that is
     * handed "340" and left to describe it will one day call it a discount,
     * and the customer will arrive at the door expecting one.
     */
    case 'reward_points': {
      const points = repo.pointsBalance(ctx.phone);
      const value = valueOf(points);
      const lang = languageFor(ctx.phone);

      return ok({
        points,
        worth: value > 0 ? money(value) : money(0),
        can_use_now: value > 0,
        lines: balanceLines(points, lang, usualDelivery(ctx.phone)),
        rate: `Every ${money(10 * config.currency.minorPerUnit)} of delivery charges earns 1 point. ${REWARD_POINTS} points is ${money(REWARD_VALUE)} off, one reward to an order, on groceries or restaurant food. Never on a taxi or a parcel.`,
        next:
          value > 0
            ? 'Send the lines exactly as they are. If they want it used, call order_details with use_reward true.'
            : 'Send the lines exactly as they are. Do not promise a reward they have not reached.',
      });
    }

    case 'repeat_last_order': {
      const asked = asString(input.order_number).trim();
      const orderNo = asked
        ? repo.findOrder(asked)?.orderNo ?? ''
        : repo.lastRepeatableOrder(ctx.phone);

      if (!orderNo) {
        return fail(
          asked
            ? `No order ${asked} to repeat.`
            : 'They have no past order to repeat. Offer the aisles instead, with list_categories.',
        );
      }

      const past = repo.findOrder(orderNo);
      if (!past || past.phone !== ctx.phone) {
        return fail(`${orderNo} is not theirs to repeat.`);
      }

      const lines = repo.orderLines(orderNo);
      if (lines.length === 0) {
        return fail(`${orderNo} has nothing in it to repeat — a parcel, most likely.`);
      }

      // An existing basket is not quietly doubled. Somebody who has already
      // started shopping and then says "and the usual" means both, and the
      // only honest way to get there is to ask.
      const existing = repo.getCart(ctx.phone);
      if (existing.lines.length > 0) {
        return fail(
          'Their basket is not empty, so repeating an order would mix two shops into one. Read back what is already in it and ask whether to keep that, start again (clear_cart), or set it aside (park_cart).',
        );
      }

      const added: Record<string, unknown>[] = [];
      const missing: Record<string, unknown>[] = [];
      const dearer: Record<string, unknown>[] = [];

      for (const line of lines) {
        const product = repo.getProductBySku(line.sku);
        if (!product) {
          missing.push({ name: line.name, reason: 'not in the catalogue any more' });
          continue;
        }
        const refusal = refuseQty(product, line.qty);
        if (refusal) {
          missing.push({ name: product.name, reason: refusal });
          continue;
        }
        repo.setCartQty(ctx.phone, product.id, line.qty, line.options);
        added.push({ name: product.name, quantity: line.qty });

        // Said out loud rather than absorbed. A customer who agreed to "the
        // usual" and is then charged more for it was not told the truth.
        if (line.wasUnitPrice > 0 && product.price !== line.wasUnitPrice) {
          dearer.push({
            name: product.name,
            was: money(line.wasUnitPrice),
            now: money(product.price),
          });
        }
      }

      const cart = repo.getCart(ctx.phone);
      if (cart.lines.length === 0) {
        return fail(
          `Nothing from ${orderNo} can be had today: ${missing.map((m) => `${String(m.name)} (${String(m.reason)})`).join('; ')}. Say so plainly and offer the aisles.`,
        );
      }

      return ok({
        repeated: orderNo,
        when: describeAge(past.placedAt),
        added,
        ...(missing.length > 0 ? { could_not_add: missing } : {}),
        ...(dearer.length > 0 ? { price_changed: dearer } : {}),
        cart: {
          items: cart.lines.map((l) => `${l.qty} x ${l.product.name}`),
          subtotal: money(cart.subtotal),
          total: money(cart.total),
        },
        say: 'Read the basket back as a short list with the total, and name anything that could not be added and anything that costs more than last time. Then ask whether to change anything before ordering.',
        next: 'Nothing is ordered yet. Carry on as normal from here.',
      });
    }

    case 'list_recent_orders': {
      const reference = asString(input.order_number);

      // A named order is looked up scoped to this phone. Order numbers are
      // sequential and get read aloud, so an unscoped lookup would hand any
      // customer their neighbour's name, address and shopping.
      if (reference) {
        const found = repo.customerOrder(ctx.phone, reference);
        if (!found) {
          return ok({
            orders: [],
            note: `No order ${reference} on this number. Ask them to check the number, or offer to list their recent orders.`,
          });
        }
        return ok({
          orders: [
            {
              order_number: found.orderNo,
              status: found.status,
              status_means: CUSTOMER_STATUS[found.status],
              placed: describeAge(found.placedAt),
              total: money(found.total),
              // Named in words the customer will recognise. Never the pin's
              // numbers, which mean nothing read back over chat.
              delivering_to:
                found.location?.label || found.address || 'the location pin you shared',
              items: found.items.map((i) => `${i.qty} x ${i.name}`),
            },
          ],
        });
      }

      const orders = repo.recentOrders(ctx.phone, 5);
      if (orders.length === 0) return ok({ orders: [], note: 'This customer has no previous orders.' });
      return ok({
        orders: orders.map((o) => ({
          order_number: o.orderNo,
          status: o.status,
          // Spelled out because the raw status is a database word. Left to
          // itself the model says "your order is pending", which sounds to a
          // customer like something has gone wrong.
          status_means: CUSTOMER_STATUS[o.status as repo.OrderStatus] ?? o.status,
          placed: describeAge(o.placedAt),
          status_changed: describeAge(o.statusChangedAt),
          total: money(o.total),
          items: o.items.map((i) => `${i.qty} x ${i.name}`),
        })),
        note: 'Report the status as it is. Do not promise a delivery time — you have no ETA.',
      });
    }

    case 'send_buttons': {
      const body = unescapeLineBreaks(asString(input.body));
      const raw = Array.isArray(input.buttons) ? input.buttons : [];
      if (!body) return fail('body is required.');
      if (raw.length < 1 || raw.length > 3) return fail('Provide between 1 and 3 buttons.');

      const buttons = raw.slice(0, 3).map((b, i) => {
        const obj = (b ?? {}) as Record<string, unknown>;
        return {
          id: (asString(obj.id) || `option_${i + 1}`).slice(0, 256),
          title: asString(obj.title).slice(0, 20),
        };
      });
      if (buttons.some((b) => !b.title)) return fail('Every button needs a non-empty title.');

      ctx.outbound.push({ kind: 'buttons', text: body.slice(0, 1024), buttons });
      return ok({ sent: true, note: 'Buttons queued and already sent to the customer. Do not repeat this text — add another line only if it says something new.' });
    }

    default:
      return fail(`Unknown tool "${name}".`);
  }
}
