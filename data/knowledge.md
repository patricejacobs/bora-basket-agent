# What the base knows

The answers behind "how does this work?" - the questions a customer asks that
are not about one order, one price or one street. The agent looks an answer up
here with the `how_it_works` tool instead of working one out for itself.

HOW TO EDIT IT
- One answer is one `## name` block. Add a block and the agent has it on the
  next restart. There is no list to update anywhere else.
- `title:` is what the agent reads to choose the block, so write it the way a
  customer would ask. `only if:` hides a block when a setting is off.
- Lines beginning `-` are facts, and may be told to a customer. A `do:` line is
  for the agent alone.
- NEVER TYPE A PRICE, AN HOUR OR A RATE. Write the setting in double braces and
  the live figure is filled in. A figure typed here is wrong the day it changes.
- What is not decided is not written. `questions`, sent from a staff number,
  lists what customers asked that nothing here answers.

## services
title: What does this place do, and what can I order here?
- Four things on one chat: a taxi, grocery shopping, food from a restaurant, and parcel delivery. Anything else goes to a person.
- A customer can move from one to another at any time without starting over.
do: To move them, call `switch_service`.

## hours
title: What hours are you open?
- The base's hours: {{hours}}.
- Each restaurant keeps its own hours, which may be different.
- Being open and having somebody on the road are two different things. If nobody is out, an order cannot be sent until somebody is.
do: For one restaurant's hours call `list_outlets`. Whether anybody is on the road now is in your base context.

## nobody-on-the-road
title: Why can't you take my order right now? What happens when nobody is out?
- With nobody on the road, no order is taken, because it would only sit and wait.
- Somebody who was turned away is written to here when somebody comes on the road, if that is soon enough to still be useful. They do not have to message again.
do: Give no time. Never ask them to say when they are ready.

## where-we-deliver
title: Which areas do you deliver to?
- Groceries, restaurant food and parcels go along these stretches: {{delivery_regions}}.
- What decides it is the village or area, and each one has its own delivery charge.
do: For one place call `delivery_zone`; it knows every village. Do not say yes or no to a village from this list.

## taxi-only-places
title: Do you deliver to Berbice or Linden? Where can only a taxi go?
only if: car_only_places
- These stretches are served by taxi only, with no groceries, food or parcels: {{car_only_regions}}.
- The reason is distance. A passenger can be carried that far, and a bag cannot sensibly be.
do: For the fare call `taxi_fare`.

## delivery-charge
title: How is the delivery charge worked out?
- By the village or area the order goes to. It does not depend on how much is in the bag.
- The customer hears the charge and agrees it before anything is booked, and is never charged more than the figure they agreed.
do: For a figure call `delivery_zone`.

## free-delivery
title: Is there free delivery?
only if: free_delivery
- On grocery orders over {{free_delivery_over}}, delivery is free.
- Groceries only. Restaurant food, parcels and taxis are not included.

## smallest-order
title: Is there a minimum order?
only if: minimum_order
- The smallest order the base takes is {{minimum_order}}, before delivery.
- A restaurant may set its own minimum.

## paying
title: How do I pay? Can I use a card, mobile money or a transfer?
- What is taken: {{payment}}. There is no online payment, and no card details are ever asked for on this chat.
- A shopping or restaurant order is paid at the door, by whoever receives it.
- A taxi is paid to the chauffeur.
- A parcel is paid by the person sending it, when it is collected.
- It helps to have the exact amount ready, because a delivery associate may not have change.

## how-long
title: How long will my delivery or taxi take?
- Nobody can give a time honestly: it depends on who is free, the road and the kitchen.
- What is certain is that the customer is told here when the order is confirmed and when it is on its way.
do: Give no estimate, not even a rough one. For an order already placed call `list_recent_orders`.

## order-for-later
title: Can I order now and have it later, or on another day?
- Groceries can be asked for at a later time, up to a week ahead. The base aims for that time and does not promise it.
- A taxi can be asked for at a later time too, on the same terms.
- Restaurant food is cooked to order and goes when it is ready. A parcel is collected when a delivery associate takes it.
do: For groceries write it down with `order_details`, as `deliver_at` and `deliver_note`. For a taxi use `pick_up_at` on `book_taxi`.

## after-i-order
title: What happens after I place an order?
- The order is received first and is not yet confirmed. The shop or kitchen then confirms it, and the customer is told.
- The next message is that it is on its way, with the total to pay.
- The last says it was delivered, with the receipt.
- A parcel or a taxi has no kitchen. It is offered to the people on the road, and the first to accept takes it.

## delivery-code
title: What is the four-digit delivery code for?
only if: delivery_code
- It proves the right order reached the right person. It comes with the message that the order is on its way.
- Whoever receives the order reads it out at the door, and not before.
- If somebody else is receiving, the customer has to pass the code on to them.
- If shopping or food arrives and the code cannot be found, it can still be handed over. A parcel is stricter: without the right code it may go back to the sender.

## someone-else-receives
title: Can I order for somebody else, or have it received by another person?
- Yes. The base needs the receiver's name, their address and, if possible, their own number, so the delivery associate rings the right person.
- Shopping and food are paid for by whoever is at the door, so the receiver should know the amount.
do: Write down `recipient_name` and `recipient_phone` with `order_details`. The checkout asks where it is going.

## nobody-home
title: What if nobody is home when it arrives?
- The delivery associate rings the number on the order.
- If nobody can take it, the order comes back and the customer is told here. They can message to arrange another delivery.
- A parcel goes back to where it was collected, and its fee is not refunded because the trip was made.
do: If they ask whether a second trip is charged, that is for a person: use `request_staff_help`.

## cancelling
title: Can I cancel my order?
- Yes, straight away, while nobody has confirmed it. Nothing is charged.
- Once it is confirmed, food may be cooking or somebody may be on the road, so a person has to settle it.
do: Call `cancel_my_order` first. It knows which case this is.

## changing-an-order
title: Can I add something to an order, or change what I ordered?
- Before it is placed, anything can be changed.
- Once it is placed, a change to what is in it goes to a person.
do: For a placed order use `request_staff_help`, in their own words.

## changing-the-address
title: Can I send my delivery somewhere else after ordering?
- Yes, once a delivery associate has it. They have to agree that they can take it there, and the charge becomes the one for the new area.
- Nothing moves until they agree, and the customer is told either way.
do: Use `change_destination`. It gives you both figures to read back.

## something-wrong
title: Something is missing, wrong or damaged. Can I get a refund?
- A person at the base looks at each one and decides what is done.
do: There is no written refund rule, so never state one, and never promise money back or a replacement. Take the order number and what is wrong, then use `request_staff_help`.

## not-in-stock
title: What if you do not have what I asked for? Will you send something else?
- Nothing is ever swapped without asking. The customer is told what is not there and chooses.

## food-allergies
title: I have an allergy. Is this dish safe for me?
- A note such as "no onion" or "allergic to peanuts" can go to the kitchen with the order.
- The base does not hold ingredient lists, so it cannot say that a dish is free of anything. Only the kitchen can.
do: Never say a dish is safe. Write their words down as `kitchen_note` with `order_details`, straight away. If the allergy is serious, use `request_staff_help` before ordering.

## two-shops
title: Can I order from two restaurants, or food and groceries together?
- Each order comes from one shop, so two places means two orders and two delivery charges.
- One basket can be set aside while the other is ordered, and it is not lost.
do: To set a basket aside, use `switch_service` with `cart_action` keep. To bring it back, `resume_parked_cart`.

## alcohol-and-tobacco
title: Do you sell beer, rum or cigarettes?
- No. WhatsApp does not allow alcohol or tobacco to be sold over it, and they cannot be sent as a parcel either.

## sending-a-parcel
title: How do I send a parcel?
- The base needs a name, a number and an address at each end, and what is in the parcel.
- A map pin or an address in words will do for either end. The person booking does not have to be the sender or the receiver.
- A delivery associate collects it and takes it to the other end.

## parcel-price
title: How is a parcel priced?
- It is priced on the journey between the two ends, and then on the size.
- Small, such as an envelope or a phone: nothing extra. Medium, such as a shoe box or a backpack: {{parcel_medium}} more. Large, such as a suitcase or a microwave: {{parcel_large}} more. Extra large, such as a barrel or a fridge: {{parcel_extra}} more.
do: Give these as what the size adds, never as the whole price. For the journey use `delivery_zone`.

## parcel-not-allowed
title: What can't I send in a parcel?
- Weapons or explosives; drugs, or medicines that cannot be checked; cash, gold or jewellery; live animals; fuel, gas or anything corrosive or flammable; medical or human material; alcohol or tobacco.
- The delivery associate is told what is in the parcel, because they are carrying it.
do: Suggest no way around it.

## booking-a-taxi
title: How does the taxi work?
- The base needs where to collect them, where they are going, and how many are travelling.
- The fare is given and agreed before a car is booked. The customer is told here when a chauffeur has accepted and when the car is outside.
- Luggage, a wheelchair or a child seat can be written on the booking for the chauffeur to read. It is a request, and nobody has promised it.
do: For a fare alone call `taxi_fare`. To book, `book_taxi`.

## taxi-fare
title: How is a taxi fare worked out? Can the chauffeur charge me more?
- From the base's own price list, by where the trip starts and where it ends. The passenger agrees it before booking.
- A new pickup or destination changes the fare, and the new figure is agreed first.
- Where the list cannot price a trip, the chauffeur agrees the fare with the passenger.
do: If they say they were charged more than they agreed, use `request_staff_help`.

## taxi-waiting
title: Does it cost extra if the taxi waits for me?
only if: waiting_charge
- Yes. Waiting is {{waiting_rate}} a minute, {{waiting_from}}, added to the fare.
- It counts only stops the passenger asks for once they are in the car. Time before they are collected is not charged.
- Only whole minutes count, and the stops are added together.

## taxi-safety-code
title: How do I know the car is really mine? What is the safety code?
- When a chauffeur accepts the trip, the passenger is sent four digits. The chauffeur says those digits to the passenger before they get in.
- If the digits are different, or the chauffeur does not know them, do not get in. Message here.
- It is the other way round from a delivery code: the passenger listens and does not read it out.

## changing-a-taxi
title: Can I change my pickup or destination after booking a taxi?
- The destination can change at any time, even in the car. The pickup can change until they have been collected.
- Either one gives a new fare, which is agreed first.
do: Use `change_destination` or `change_pickup`.

## left-in-the-car
title: I left something in the taxi. How do I get it back?
- A person at the base follows it up with the chauffeur who drove them.
do: Ask what it is and which trip, then use `request_staff_help` marked urgent. Do not promise it will be found.

## reward-points
title: How do reward points work?
- Every {{per_point}} paid in delivery charges, parcel fees or taxi fares earns 1 point. The shopping itself does not earn.
- {{reward_points}} points is {{reward_value}} off a grocery or restaurant order, once per order. Fewer than that cannot be used yet, and they cannot be used on a taxi or a parcel.
- Points are added when the order arrives, not when it is placed, and are used only when the customer asks.
do: For their own balance call `reward_points`. To use them, pass `use_reward` to `order_details`.

## welcome-points
title: Do new customers get anything?
only if: welcome_points
- A new customer who gives their name gets {{welcome_points}} points, once, when their first order arrives.
do: Do not put a money value on them. On their own they are not enough for a reward.

## ratings
title: Why am I being asked to rate my order?
- It is one tap, from one to five stars, and it is optional.
- A low rating goes to the people who run the base, with whatever the customer writes.

## languages
title: What languages do you speak? How do I change the language?
- English, Spanish, Portuguese and Chinese.
- To change it, send the one word *language* and choose. For Chinese, just write in Chinese.

## voice-and-photos
title: Can I send a voice note or a photo of my list?
- A photo of a shopping list can be read, handwritten or typed.
- {{voice_notes}}

## my-details
title: What do you do with my details? Who sees my number and address?
- The base keeps a customer's name, number, address, map pin and orders, so they are not asked again.
- The delivery associate or chauffeur who takes the job sees the name, number and place, so they can find the door and ring.
- The kitchen's order ticket shows what to cook, not the customer's address or number.
- Card numbers and PINs are never asked for.
do: If they want their details corrected, use `save_customer_details`. If they want them removed, use `request_staff_help`.

## working-with-us
title: Can I work with you, or put my restaurant or shop on here?
- A person at the base handles that.
do: Ask for their name, what they do or the name of their business, and which area they are in, then use `request_staff_help`. State no pay, fee or requirement.
