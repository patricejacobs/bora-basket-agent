
# Next Minute Delivery — Manual

How to run the service, written for the people who use it: the base, the
delivery associates, the kitchens.

This is the **manual**. [README.md](README.md) is the engineering record — why
things were built the way they were. If the two ever disagree, the code is
right and both documents are wrong; tell us and we will fix them.

**Last updated:** 19 December 2026 — tracks `main`. This file ships in the same
commit as the change it describes, so if it is behind the agent, that is a bug.

---

## Contents

1. [What the service does](#1-what-the-service-does)
2. [For the base](#2-for-the-shop)
3. [For delivery associates](#3-for-delivery-associates)
4. [For restaurants](#4-for-restaurants)
5. [What a customer sees](#5-what-a-customer-sees)
6. [Delivery codes](#6-delivery-codes)
7. [Parcels](#7-parcels)
8. [Taxis](#8-taxis)
9. [Money](#9-money)
10. [Settings](#10-settings)
11. [Running it day to day](#11-running-it-day-to-day)
12. [What is recorded](#12-what-is-recorded)

---

## 1. What the service does

### What to call things

**The base dispatches; the shop sells.** One business does four things, and
one word could not carry all of them: a passenger booking a car is not
talking to a shop, and somebody choosing rice is not talking to a dispatcher.
So the thing that knows your streets, clocks associates on, prices a trip and
sends a car is **the base** — what taxi people here have always called it.
The thing with twelve aisles and a basket is **the shop**.

| | |
|---|---|
| **The base** | Dispatch, duty, zones, streets, pins, jobs, fares |
| **The shop** | The catalogue, the aisles, the basket, the checkout |
| **A stand** | Where one associate works from — `stand rohan Diamond` |
| **Chauffeur** | An associate while they are carrying a passenger |
| **Delivery associate** | The same person carrying groceries, food or a parcel |

The word follows the **job**, not the person — the same associate may carry
a bag at noon and a passenger at four — and one helper, `carrierWord(kind)`,
decides it for every message either half of the shop sends. The customer's
messages have read properly for a while and the suite sweeps them for it;
the people doing the work were told *delivery associate* whatever the job
was, so a taxi with nobody to drive it reported **no delivery associate**, a
handed-over trip arrived from one, and a trip somebody else was driving was
*being delivered*. Those now read:

```
No chauffeur is clocked on. The job has gone to everyone — check somebody
is working.
```

```
TXI-00021 is out with Rohan, so its details are not yours to read.
```

Swept on the staff and associate side too now, so the two halves cannot
drift apart again.

Customers see almost none of this: the only places the word appears in front
of a customer are the catalogue header and the checkout label, both of which
say *the shop*, because that is what a grocery customer is talking to.

Customers message one WhatsApp number. An agent answers, takes the order and
runs it through to the door. There are four services:

| | |
|---|---|
| **Grocery** | Shopping from a grocery shop |
| **Restaurant** | Food from a partner kitchen |
| **Taxi** | A car for people, driven by the same associates — who are called *chauffeurs* while they carry one |
| **Parcel** | Collect something from one address, take it to another |
| **Other** | Anything else — handed to a person |

Three kinds of people work the other side of it, and each is recognised purely
by the number they message from:

- **Staff** — the base. Sees everything, can move any order.
- **Delivery associates** — collect and deliver. Nothing else is theirs to decide.
- **Kitchens** — accept, cook, hand over. Never see a customer's address.

Anyone whose number is on none of those lists is a customer.

---

### Nine smaller rules

Taken from the same outside prompt, each one a wrong outcome rather than a
matter of taste:

**Money at the door.** Ask them to have the cash ready, and the exact amount
if they can. An associate carries what the last few customers gave them and
no float, and a $10,000 note against a $3,450 order is a doorstep
conversation neither of them can win.

**A bare hour is half a time.** "Five" is five in the evening to most people
and five in the morning to a base that takes it literally. Four words settle
it — *"5 in the evening?"* — and the base never assumes the one that suits
it.

**Dates day-first, clock in twelve hours.** `Fri 27 Nov`, `4:30 PM`. Never
`11/27`: here that reads as the 11th of a month that does not exist.

**No emoji in a complaint.** A thumbs-up on "my order never came" is the
shop grinning at somebody's bad afternoon.

**Do not open every message the same way.** "Sure thing!" four times in a
row is a machine, and people hear it.

**British and Guyanese spelling.** Colour, centre, cheque, apologise.

**Never substitute.** Not a similar brand, not a bigger tin, not "the
closest thing we have". Somebody who asked for Karibee rice and is handed
another brand at their door has been overruled by a base that was guessing.
Say what is not there, say what is, and let them choose. (The rule used to
be "not without asking". It is now absolute.)

**Nothing illegal, dangerous or that looks stolen.** The tools refuse
weapons already, but the judgement is wider than a list: a parcel nobody
will describe, a price that makes no sense, an address they will not give.
Nobody is accused — the base says it will confirm this one, and asks for a
person.

**Somebody being abusive gets one calm reply**, with no lecture about how to
speak to the base and no matching their tone. If it carries on it goes to a
person. The chat is never ended mid-sentence.

**What the base remembers is to save them typing, not to be recited.** "The
usual address in Diamond?" is a base that knows them; reading back their
address, their last four orders and their number is a base that has been
watching them.

### The base says it once

Reported from the live base:

```
✅ Booked — trip *TXI-00033*.
Lot 20 Garnet Street to Parika
I am looking for a car now and will tell you the moment one is on the way.

That's with the chauffeurs now — I'll come back to you here as soon as
someone's on the road.
```

Two messages, one fact. The second is the base talking to itself.

The guard that was meant to stop this compares the **words**, so it catches a
repeat and misses a **paraphrase**. Now, once the base has said something of
its own, the model's line has to earn its place: it stays if it carries a
figure, a number or a time the base's words do not, and goes otherwise.
Blunt, deliberately — the cost of dropping a pleasant sentence is nothing,
and the cost of keeping a redundant one is a base that sounds like it is
padding.

### Where a street is, the base looks up

**The agent does not know Guyana's streets and is forbidden from saying it
does.** Not which ward, not which village, not "that's in Georgetown". The
names repeat — twenty-three First Streets and twenty-four East Bank Roads
in the base's own index — and the answer decides what a trip costs and
where a car is sent. A confident wrong answer is worse than none, because
nobody checks it until a chauffeur is standing in the wrong ward.

A rule forbidding a guess is useless without a way to look it up, so the
tool is the point and the rule is the manners. `where_is_street` is called
whenever a street's location matters — somebody asking, somebody giving one
as a pickup, or the agent about to say where one is for any reason — and it
answers only from the base's own index:

| It finds | The agent says |
|---|---|
| One place | That place, and **asks them to confirm** — the base can be wrong about a street |
| Several | Names them and asks which. **Never chooses** |
| Nothing | *"I'm not sure which area that one is in — which village is it?"* |

**It never names a place the tool did not.** Not a nearby one, not the one
it "must" be.

And it carries **where each answer came from**, because the two sources are
not equally strong. A street the base has *delivered to* is proof — somebody
drove there. A street *from the map* is a reading, and gets a lighter word:
*"I have that as Kitty — is that right?"* rather than *"that's in Kitty"*.

Same rule as prices, stock and times: the agent does not invent facts about
the world, it reads them from the base.

#### A written address, not just a street name

**Measured from your own message log.** Across every message customers have
sent this base, not one street failed for lack of map data — but every address
they *wrote* failed to find its street:

```
45 Sheriff Street, Campbellville, Georgetown
Ramesh Singh, 12 Lamaha Street, Queenstown, blue gate
ok. Marcia Grant, 8 Vlissengen Road, Georgetown
Lot 20 Garnet Street, Kitty
```

The lookup took the whole phrase and asked the book once. That works for
`garnet street` and for `45 garnet street`, because a leading house or lot
number is stripped — and it fails for all four above, because the book's near
matcher matches on the **last word**. That is deliberate and worth keeping: it
is what stops `Regent Road` becoming `Regent Street`. But it means
`45 Sheriff Street, Campbellville` asked the book for streets ending in
*campbellville*, and was told no.

Over all 1,183 street names in the index, every shape with anything after the
street name scored **nothing at all**:

| How it was written | Before | After |
|---|---|---|
| bare street name | 1155 (98%) | 1155 |
| house number in front | 1151 (97%) | 1151 |
| lot number in front | 1151 (97%) | 1151 |
| **ward after it** | **0** | 1155 (98%) |
| **number and ward** | **0** | 1151 (97%) |
| **number, ward, Georgetown** | **0** | 1151 (97%) |
| **a name in front** | **0** | 1151 (97%) |
| **and a note after** | **0** | 1151 (97%) |

The fare was never wrong, because the tariff reads the *ward* out of those
words by itself — Campbellville is a priced place. What was lost is the
**street**, on precisely the addresses that carry a house number, which is the
half a chauffeur needs to find the gate.

**The lookup now tries the phrases an address can be made of**, and takes the
first the book knows:

- **The whole thing first**, because the book may hold it exactly. The map
  writes some street names with a ward attached — OpenStreetMap has ten
  buildings on `Durban Street Lodge` — and trimming first would answer with
  the wrong street.
- **Then each comma clause.** A clause with no street-type word costs nothing:
  `streetKey` refuses it, so `Ramesh Singh` and `blue gate` fall away by
  themselves, and a name in front stops mattering.
- **Then the clause with its tail dropped**, one word at a time, down to the
  last street-type word: `garnet street kitty` becomes `garnet street`.
  Longest first, so a street whose name continues past the word is tried
  before the shorter name inside it.

**Nothing is dropped from the front.** `Spring View Street` would become
`View Street` — a different street in a different ward, and a wrong street
given confidently is worse than none.

Eight phrases at most, so a rambling message cannot spray lookups.

#### And the cut could not be found if the street word was abbreviated

Reported from the live base: **"King St Georgetown" answered nothing. "King
Street Georgetown" answered six wards.**

`streetKey` gives those two the same key, byte for byte — `king street
georgetown` — so the difference was not there. It was one step earlier.

The trimming above works by finding the **last street-type word** in the
address and dropping what follows it. That test is `isStreetTypeWord`, and
its list held `street`, `road` and `avenue` — but not `st`, `rd` or `ave`,
which `streetKey` expands forty lines further up the same file.

So with `St` unrecognised there was no cut to make. `King St` was never tried
on its own, the only phrase offered was the whole string, and no street in
the book is called `king street georgetown`.

**Two halves of one file disagreeing about what names a street** — the exact
fault the file already warned about, in a comment written for a different
pair of copies: *"a rule about what names a street is not a rule to have two
of."*

**Measured over the whole book before the fix:**

| | |
|---|---|
| streets ending in Street, Road or Avenue | 903 |
| understood as `<Name> Street <Ward>` | 855 |
| understood as `<Name> St <Ward>` | **16** |
| **lost to the abbreviation alone** | **839** |

After: **0**. Every one of the 855 answers to either spelling.

The fix is a single `SHORT_FOR` map that both halves read — `streetKey` to
expand, `isStreetTypeWord` to recognise — so they cannot drift apart again.
It covers `st`, `rd`, `av` and `ave`, which are the three forms `streetKey`
was already expanding.

Nothing else moved. The one other caller of `isStreetTypeWord` tests the tail
of a name already stored in the book, and the book is written through
`streetKey`, so no stored row ends in an abbreviation.

**And chat is still not an address.** The lookup is asked about every message
the resolver passes it, and `place` is a street-type word, so `place order`
and `yes place it cash to the driver` are the shapes to beat. They are in the
suite, taken from the live log, along with `thats everything` and
`can I pay by card when the driver comes`.

#### A leading St is Saint

Re-measuring the abbreviations above turned up the older fault underneath
them. `st` was expanded to `street` **wherever it appeared**, including where
it means Saint:

```
asked "St John Street"    key "street john street"   ->  Smythstown
asked "john street"                                  ->  Newburg, Stabroek, Georgetown
```

A ward that street has nothing to do with, given confidently, for a name the
index holds under no spelling at all. The address work did not cause it — the
expansion has read Saint as Street for as long as it has existed — but it did
widen the fault, because a phrase written `St John Street, Kitty` is now
trimmed down to the same mangled key, where before it simply found nothing.

**Measured, which is what decided the shape of the rule:** no street name in
the map begins with `st ` or `saint ` — **zero of 1,183** — and **39** names
in the landmark book do. So refusing the expansion where `st` leads a name
costs nothing on streets and protects the whole Saint shelf:

```
St Rose's High School      ->  Alberttown     (landmark book)
St Stanislaus College      ->  Werk-en-Rust   (landmark book)
St Joseph Mercy Hospital   ->  Kingston       (landmark book)
```

Those three key as **nothing** in the street index now, which is exactly what
sends them to the book that knows them. Before, they keyed as *"street
stanislaus college"* and the like — matching nothing by luck rather than by
design, and one near-match away from naming a ward.

**Only where it leads**, because that is where Saint goes and where a
street-type word never does. `King St`, `45 King St`, `Camp St, Kitty`,
`Main St`, `Sheriff Rd` and `Anira Ave` all key exactly as they did. Nothing
else in `SHORT_FOR` is ambiguous: nobody writes Saint as `rd` or `ave`.

The abbreviation measurement is unchanged by it — 98% bare, 97% with a number,
a ward and Georgetown around it, the same figures as the spelled-out shapes.

And a reminder of what an empty answer means here: `Main St` finds nothing not
because the index lacks it but because **Main Street runs through 11 wards**
and `Church Street` through 14, which is the *known, but everywhere* rule. The
resolver says so in those words rather than guessing one.

**Two things this does not fix**, both found while measuring and both left
alone deliberately:

- `Brickdam` reached nothing, and now does. **It took a row, not a rule** —
  see *Brickdam carries its street word inside one word* below.
- `spring view street` finds nothing *in the map's half* of the book, which
  holds `spring view avenue`. The resolver already handles that one layer up,
  through `withoutItsStreetWord`, and answers Festival City.

#### Brickdam carries its street word inside one word

The street everybody in Georgetown names, and the base could not read it at
all. `dam` **is** in the street-word list — it is how Guyana names half its
roads — but `\bdam\b` does not match inside one word, so `streetKey('brickdam')`
refused the name and the lookup never reached the index.

The index was not at fault either. OpenStreetMap calls the road **Brickdam
Street** on all 20 of its segments, so `npm run streets` faithfully wrote
`brickdam street`. The map's spelling works; the one a passenger types did
not.

**Measured before changing anything**, because the fix depended on the size of
the class. Of **1,554** road names in the Overpass cache, **319** carry no
street-type word — and only **four** of those end in one glued to the name:
`Alleyway`, and two `Trackway`s. The other 315 are Suriname's `-weg` and
`-straat` names across the Corentyne, bridges, and roundabouts, every one of
them refused on purpose.

So a suffix rule would have bought four tracks and alleys while putting
**Amsterdam**, **Springfield** and **Palace** at risk of being read as roads.
A row, not a rule. This file's own header says the same about Thirst Park:
*streetKey demands a street-type word and "park" is not one*, so the landmark
book is where a name like this belongs.

```
Brickdam,6.80853,-58.16447,Werk-en-Rust,"the road's local name"
```

**Werk-en-Rust, and it is now the only answer.** The row was placed there
because the marker is 0.32 km from the road's midpoint against Bourda's
1.12 km. The street index used to keep both wards, so the two spellings of
the same road named two different wards — see *A ward the map gives a street
is not always a ward it runs through* below, which closed that.

What the base does now:

```
brickdam                  ->  Werk-en-Rust, priced
Brickdam / BRICKDAM       ->  the same
41 Brickdam               ->  the same
brickdam street           ->  Werk-en-Rust, from the street index
brickdam police station   ->  Werk-en-Rust  (it was reaching nothing before)
```

The village is what prices the trip, and it prices through `priceableEnd` —
the same call a booking goes through — so the note and the fare cannot part
company. A trip from Brickdam to Diamond is $1,700, and there is a check on
each of those lines.

#### And the destination was never asked out of these books at all

Reported from the live base as a question about one bar, which turned out to
be a question about 1,862 names.

The same four words, typed twice, into the two questions a booking asks:

```
◂ Where are we collecting you from?
Customer ▸ Debbie's Bar
◂ *Debbie's Bar* — the one in *Good Hope*?        ← knows it

◂ And where are you going?
Customer ▸ Debbie's Bar
◂ 🚕 I don't know *Debbie's Bar*. Did you mean one of these?
                                                  ← does not
```

Same book, same message, same bar. What followed the second answer was a list
of village spellings, none of which is a bar.

**The branch that opens the landmark and street books was written
`side === 'from'`.** A destination was therefore only ever asked of the
tariff, and the tariff has never heard of a bar. It was not a gap in the
book; the book was shut.

**Measured over both books before the fix:**

| | names | the tariff places them | only their own book does |
|---|---|---|---|
| landmarks | 1,196 | 405 | **791** |
| streets | 1,183 | 83 | **1,071** |

**1,862 names that answered as a pickup and could not be a destination** —
every restaurant, church, school, pharmacy and bar whose name holds no
village inside it, and every street the tariff cannot read a ward out of.
Also 276 of the 283 places pinned on the two Google My Maps exports, which is
most of what that import was for.

The condition is gone and the side is now carried through: `setTaxiPick` takes
`side`, `askWhichArea` takes `side`, and `notePickupAsked` stays behind
because it is the pickup's own flag.

**The ids are two prefixes, not one that carries the side.** `pickup:area:`
keeps its exact spelling and `dest:area:` is new, because the pickup's
spelling is already sitting in buttons on people's phones in conversations
the shop has not finished. Renaming it would have made every one of those
taps mean nothing — which is the fault `button-ids.ts` exists for, three
times over.

For the same reason `isDestinationId` is its own function registered beside
`isPickupId`, rather than `isPickupId` being widened to say yes to a
destination. A button whose id nothing reads sends its **title** instead — a
ward name, translated — and matches nothing.

What a tap settles:

```
to = "Debbie's Bar, Good Hope"
```

The words and the ward together. The bar is what the chauffeur drives to and
the ward is what prices it, and filing the ward alone is how a car gets sent
to a village instead of a gate — the same fault as `Main St` becoming
`Georgetown`.

The typed answer is read as well as the tap, because the question names the
wards in writing. A ward not on the three buttons still works:
`King St` → typed `Vryman's Erven` → `King St, Vryman's Erven`. That is the
fourth of the six wards King Street runs through, and WhatsApp allows three
buttons.

**"Somewhere else" clears the end and asks again in words** — through
`nextStep`, which is where that sentence is written, so there is no second
copy of it to drift. It does not ask for a pin: no taxi end is ever pinned on
request any more.

**The test reads the file as well as the behaviour.** A unit test of the books
passed all the way through this bug, because neither book was ever wrong. So
the suite also asserts that `conversation.ts` no longer gates them on
`side === 'from'`, and with the condition put back six checks fail — one of
them showing the old damage exactly: the typed ward landed as
`to: "Good Hope"`, the bar gone.

### The streets the base has never been to

The memory below only knows streets the base has delivered to, which on the
first day is none of them. OpenStreetMap knows them already.

```powershell
npm run streets
```

Asks Overpass for every named street in the strip the base serves and every
ward and village marked on it, pairs each street with the **nearest marker
the tariff carries**, and writes `data/streets.csv`. No key, no account,
nothing applied — a CSV for a person to read, the way `npm run roads`
writes its own. The run that produced the committed file:

```
4400 named ways on the map, 266 markers the tariff carries.
1275 street-and-place pairs written to data/streets.csv
210 street name(s) occur in more than one place — the base will ask.
```

**How near is near enough depends on the place, not the tile.** Georgetown's
ward markers sit **370 metres apart** — measured, not guessed — so a street
more than **600 metres** from one is in a different ward. The coast is the
opposite: villages are strung along a single road with their markers a
kilometre or two apart, so **3 km** there keeps streets that really are in
the village.

That radius was a property of the tile at first, and the tiles overlap —
Georgetown was asked at 600 metres and then asked again as part of the East
Bank, which reaches into the city at three. Ruimveldt kept every street it
had, up to 1.08 km away, and the tightening did nothing. A radius that
depends on which rectangle a street happened to be fetched in is not a rule
about anything. It belongs to the marker, and now no Georgetown street sits
more than **0.59 km** from its ward.

The base reads it at boot. **Map rows go in at a count of zero**, which is
the whole point: a street somebody actually delivered to has a count, and a
count outranks a line from a map. Among the map's own guesses, the nearest
marker comes first.

```
Regent Street    Lacytown, Stabroek, Bourda     ← from the map
Garnet Street    (unknown)

... after one delivery to each:
Garnet Street    Kitty(1)                       ← learned
Church Street    Kitty(1), Goed Fortuin(0), Lacytown(0)
```

**A name that means too many places means nothing.** The index is mostly
sharp — 516 of its 727 names mean exactly one place, 127 mean two — but a
tail of 19 does not:

| | |
|---|---|
| `railway embankment road` | 28 villages |
| `east bank road` | 24 |
| `second street` · `first street` | 24 · 23 |
| `west bank road` · `west demerara highway` | 18 · 12 |

One road through twenty-eight villages tells the base nothing — saying you
are on the East Bank Road is close to saying you are on the coast — and
offering three of them is a guess dressed as a question. **Above six places
the base offers nothing and asks plainly instead.** Below six it offers what
it has, nearest marker first.

The rows are kept rather than deleted, because **a delivery outranks the
noise**: once somebody's First Street has actually been driven to in
Campbellville, that one is worth offering however many other First Streets
exist on the map.

```
East Bank Road      (asks plainly)
First Street        (asks plainly)
Regent Street       Lacytown, Stabroek, Bourda

... after a delivery to each:
First Street        Campbellville(1)
Regent Street       Bourda(1), Lacytown, Stabroek
```

Note the difference on the last line: Regent Street means only three places,
so proving Bourda does **not** hide the other two — a customer who means
Lacytown should see it rather than tap past a confident guess.

**What it will not do.** Coverage is uneven: Georgetown's main streets are
well mapped, lanes and newer schemes are thinner, which is why the memory
exists beside it. It is also spelled the way a surveyor spelled it rather
than the way a customer writes it — the map holds Garnet Street as
**`garnett street`**, with two t's, and until names were matched by sound
the base could not see the four wards it had been holding all along. Street
names repeat, so 222 of them carry more than one ward and the base asks
rather than guessing. And it is a snapshot: re-run it to refresh, while deliveries
keep correcting it every day.

The raw Overpass answers are cached under `data/overpass-cache/` so a second
run does not ask a donated server the same large questions again. That
folder is working material and is not committed; the CSV is.

### The base learns its customers' streets

Asking which ward a street is in works, and asking a regular the same
question every week is the base forgetting in front of them. So it
remembers.

**Every finished delivery is a street and a village that were right** —
somebody drove there and handed over a bag. That pair is kept, and after a
few weeks the base knows the streets its own customers live on:

```
Shawn ▸ pick me up from Lot 20 Garnet Street, take me to Parika

◂ *Lot 20 Garnet Street* — the one in *Kitty*?
                              [ Kitty ]  [ Somewhere else ]

Shawn ▸ [ Kitty ]

◂ Your fare is *$5,000*, payable to the chauffeur.
```

One tap, and a trip that had no fare at all has one.

**A street in two wards keeps both**, and then the question is honest
rather than a guess — there is a First Street in Alberttown and another in
Albouystown, and picking one silently sends a car to the wrong end of a
street somebody named correctly:

```
◂ *First Street* — which one?
                  [ Alberttown ]  [ Albouystown ]  [ Somewhere else ]
```

**What it remembers, and what it does not.** A street has to name itself —
*street, road, dam, scheme, avenue* — because "the yellow house by the
mosque" is a perfectly good address and a useless key: it will never be
written twice the same way. House numbers are stripped, so `Lot 20 Garnet
Street` and `20 garnet st.` are one street. A village the tariff already
carries is not a street at all.

#### Six more types, and six refused

Georgetown was checked ward by ward: every named way in the tile against
every row the importer wrote. Each street in the book **did** carry a ward,
but the importer had thrown away names on roads people live on whose only
fault was the word they end in. Six were added — **square, field, close,
terrace, oval, court** — and the book went from 2,059 pairs to **2,099**:

```
walker terrace                East La Penitence   0.59 km
self help square              Ruimveldt           0.08 km
dove square                   Stevedor & Postal   0.42 km
sunflower close               Stevedor & Postal   0.45 km
cedar court                   Sophia              0.35 km
belvoir court                 New Haven           0.05 km
first field                   Plaisance / Cummings Lodge / Industry
```

The six that stayed out matter as much:

- **bridge, roundabout, entrance, corner** — a structure or a junction is
  not somewhere anybody lives. The Berbice Bridge is a landmark and the
  landmark book already has it; a street row for it would let the base
  price a delivery to the middle of a river crossing.
- **weg, straat, oost, west, polder** — Citroenstraat, Doekhieweg,
  Nurserystraat. That is Nieuw Nickerie, across the Corentyne. The tiles
  reach over the border and the importer leaves what it finds there alone;
  teaching this list Dutch would undo that.

And three that look like gaps and are not: `Lot 45` is a house number and
84 of them are tagged as roads on the map; a bare `Dam` is three letters
and names nothing; `Plantain Walk` has its word and is still refused,
because the tariff prices a village by that name and the village keeps it.

**Four Georgetown wards still hold no street at all** — Atlantic Ville,
Robbstown, South Ruimveldt and Eve Leary. South Ruimveldt *Park* and
*Gardens* carry 21 each; the bare name carries none. That is 50 of the 54
wards, and the gap is the map's, not the importer's.

Nine of the new names fall in more than one place, so the ambiguous count
went from 303 to **312** — `first field` is in Plaisance, Cummings Lodge
and Industry, and the shop asks which. Being connected to a ward was never
the same as naming one.

**It is learned at delivery, not at booking** — a placed order is somebody's
intention, a delivered one is a fact an associate proved by arriving. And
on first boot it reads the orders already finished, so a shop with a few
hundred deliveries behind it starts out knowing most of the streets it
serves rather than nothing.

### A street spelled wrong is still that street

Village names have been matched by sound since the first week — doubled
letters collapse, `c` and `k` are one letter, `ph` is `f`. The street index
was the last place in the base still demanding an exact spelling, so a
customer who typed `Sherriff` was asked an open question about a street the
shop knew perfectly well.

It now matches in three steps, stopping at the first that answers:

| | |
|---|---|
| The spelling itself | `Sheriff Street` |
| The sound of it | `Sherriff St`, `sherif street`, `Kamp Street` |
| One letter per seven, never more than three | `Regant Street` → Regent Street |

Three things hold the last step down, because a street matched nearly to
the *wrong* street sends a chauffeur to the wrong road:

- **The kind of road must agree.** Blenkinsop Street and Blenkinsop Road
  are two roads in two wards, not one misspelled.
- **The slack is measured on the name alone.** Measured across the whole
  key, `street` contributed a letter of slack it did not need and the name
  spent it — which is how `Sixth Street` came back as the ward of
  `First Street`, two letters away.
- **A short name gets no slack, and a numbered one gets none ever.** There
  are 23 First Streets and 24 Second Streets in this index. A misspelling
  of a word has a right answer; a misspelling of a number is another
  number, and another street. So `Sevens Street` is never answered with
  Seventh Street's ward, and a numbered street answers only to its own
  spelling and its own sound.

**One street is one set of rows, whoever spelled it.** This was found by
driving the real thing: the map holds Garnet Street as `garnett street`, and
teaching the base `street Garnet Street = Kitty` filed a *second* street
under the customer's spelling. That new row then matched exactly, so it
shadowed the four wards the map had been holding — a street the base half
knew became one it was confidently wrong about. A street learned from a
delivery or from an associate now joins the rows the index already has,
when it nearly has them, and asking about one answers under the spelling
the index holds:

```
Rider One ▸ street garnet st

◂ 🛣 *Garnett Street*

  • Kitty — delivered 1 time
  • Newtown — from the map
  • East La Penitence — from the map
  • Lamaha Gardens — from the map
  • Campbellville — from the map
```

### The streets nobody can place are the worklist

A street the base could not place used to become a question and vanish.
Kept, the misses are a list of **exactly the streets customers ask for**,
which beats any guess at where the index is thin — Garnet Street would have
been top of it from the first week.

```
Rider One ▸ streets

◂ 🛣 *2 street(s) the base cannot place*

  • Lot 3 Zebediah Street — asked 3 times
  • Hesperus Street — asked 1 time

  Teach one with `street Garnet Street = Kitty`.
```

Counted under the stripped name, so `Lot 3 Zebediah Street` and
`zebediah st` are one line asked twice. A street the base *can* place never
reaches the list, however it was spelled. And learning one — from a
delivery, from the map, or from the command below — takes it off, so the
list stays a list of work rather than a log.

### An associate can tell the base where a street is

The two sources above are both slow: a delivery has to happen, and the map
has what the map has. An associate who has driven Georgetown for years
knows where Garnet Street is **now**, and one message is the whole cost of
asking.

```
Rider One ▸ street Garnet Street = Kitty

◂ 🛣 Noted — *Garnet Street* is in *Kitty*.

  The base will use it from now on.
```

| | |
|---|---|
| `street Garnet Street = Kitty` | Teaches it. `is` and `in` work too |
| `street Garnet Street` | What the base has, and where it came from |
| `streets` | The worklist above |

Staff and associates both have it, and both help lists carry it.

Two things are refused, because a bad row in this index is worse than a
missing one:

- **A place the tariff does not carry.** A street in Atlantis could not be
  priced, which is the only reason the base wanted the ward at all.
- **A name with no kind of road in it.** `street Garnet = Kitty` is
  refused: Garnet could be a village, a person or a shop, and the key would
  never be written the same way twice.

If the street is already on file for somewhere else, both are kept and the
shop goes on asking which one — a second ward is an ambiguity, not a
correction.

### Berbice carries passengers, not shopping

The tariff reaches **Moleson Creek**, 158 km out. It did not before: the
priced road stopped at Mahaicony and Berbice was not in it at all.

| | road km | Fare |
|---|---|---|
| Fort Wellington | 85 | $8,600 |
| Rosignol | 104 | $10,500 |
| **New Amsterdam** | 111 | $11,100 |
| Albion | 118 | $11,900 |
| Rose Hall | 122 | $12,200 |
| Port Mourant | 123 | $12,300 |
| Corriverton | 172 | $17,300 |
| Crabwood Creek | 176 | $17,700 |
| **Moleson Creek** | 184 | **$18,500** |

**$100 a kilometre beyond Mahaicony, which is the tariff's own rate** —
Georgetown is $500 at 2 km and Mahaicony $5,000 at 47. The new fares
continue that line rather than starting a new one, so the same road does not
change rate halfway along it. It is one number, `PER_KM` in `src/berbice.ts`;
change it and run `npm run berbice` again. Worth saying what that rate is
not: a three-and-a-half hour run to Corriverton usually costs less per
kilometre than a twenty-minute one, so a flat continuation is the simple
answer rather than the right one.

**Taxi fares only.** One table has always priced two different things — the
fare on a trip and the charge on a delivery — and that held while the tariff
reached only as far as an associate could go and come back. Moleson Creek is
a 190 km drive each way: a passenger can be carried there, a bag of rice
cannot. So every Berbice row carries `taxi` in a fourth column, which no
existing row has, and:

- **fares** read the whole tariff;
- **the delivery charge** refuses them — in `quoteDeliveryPlace`, the one
  function that decides what a delivery costs, so no path that forgot to ask
  can charge one;
- **the delivery list** does not offer them, because a basket shown Moleson
  Creek is the base promising something nobody is going to do. A passenger
  is still offered the whole road.

**A trip inside Berbice is a difference, not a sum.** Giving Berbice
corridors of its own looked tidier and priced New Amsterdam to Corriverton —
60 km — at **$24,800**, more than the whole run to Moleson Creek, because
two places on different corridors are treated as opposite directions out of
Georgetown and have their fares added. They are not opposite directions.
They are the same road, one after the other, so the Berbice rows carry the
East Coast's corridor and the fare between them is the difference: **$6,200**.

### Linden is up the highway, and priced from it

The Soesdyke–Linden highway was priced to **Moblissa** and stopped five
kilometres short of the town it goes to.

| | road km | Fare |
|---|---|---|
| Amelia's Ward | 104 | $15,500 |
| Wismar | 107 | $15,500 |
| MacKenzie | 107 | $15,500 |
| **Linden** | 107 | **$15,500** |

**One town, one price.** Priced by their own distances the wards come out
between $13,700 and $16,500, and the tariff treats candidates of *different*
prices as an ambiguity it has to ask about — so somebody on a street the map
puts near both MacKenzie and Amelia's Ward would have been asked which, to
settle a few hundred dollars, about a town whose wards face each other across
one bridge. The band is the pricing unit, so the band carries one fare: the
middle of its own spread.

Taxi only, same as Berbice. Same corridor as the East Bank road it
continues, so a trip up it is a difference: **Soesdyke to Linden is $11,300**,
not the two fares added.

**Priced on the one line from Georgetown, so the two roads agree with each
other** — 90 km up the highway is $9,300 and 95 km along the coast is
$9,800.

Continuing each road from its own edge was the first answer and it did not
hold. Moblissa is $5,000 at **80** km, which works out at $56 a kilometre,
because the highway was always priced as one flat band rather than by
distance. Linden came out at $6,000 — **$3,800 cheaper than New Amsterdam,
five kilometres nearer, on the other road.** Two roads out of the same city
disagreeing by that much is not a tariff, it is two tariffs.

**It does leave a step on the highway itself.** Moblissa at 80 km is still
$5,000 and Linden at 90 km is $9,300, which is that old flat band showing
through. Re-pricing it is a separate decision — and about places
OpenStreetMap does not carry as settlements at all, so it cannot be done
from the map the way this was.

**Nothing below the highway's edge was touched.** The rate line is drawn
from Georgetown, but only places past Moblissa are priced from it: an
earlier version drew the line and then priced everything along it, which
reached back down the road and re-priced the East Bank hamlets below
Soesdyke at figures that disagreed with the band they already sit in — Potosi
at $2,000 against Craig's $2,800 three kilometres nearer town. The anchor
and the range are two different things in `src/berbice.ts` now.

**The generator owns its own section of the tariff.** Everything below the
`# >>>>>> priced by npm run berbice` line is cut and rewritten on every run,
which is what makes a change of rate one command. Appending instead left two
generated blocks in the file the first time a rate changed, and left the old
figures in place underneath — the names were already priced, so the second
run skipped them and wrote a header with nothing under it. And what counts as
already priced is read from the tariff, not from the survey's own column:
that column records what the tariff held when the survey last ran, and it
went stale the moment the generated rows were cut to be rewritten.

**Moblissa is not a place node in the map**, so its 80 km is taken from the
things that are: the Moblissa health centre at 80.3 km and the Moblissa
river at 81.3. Nor are Dora, Madewini, Yarrowkabra, Loo Creek or Long Creek
— the whole existing Highway band is priced for places OpenStreetMap does
not carry as settlements.

**Four places on that road are still unpriced**, because they sit *below*
Moblissa and the rule only prices beyond it: Hyde Park (38 km), Low Wood
(45), St. Cuthbert's Mission (50) and Silver Hill (74). Extending the line
backwards does not work — it would put Hyde Park at $800 against Timehri's
$3,800 four kilometres closer — so they want a figure of their own.

### Linden's streets

```powershell
npm run streets
```

82 streets across the town, in `data/streets.csv` beside Georgetown's — so
the base can place a Linden address, not merely price the town.

**The wards had to be added to `inLinden` before the importer was any use to
them.** That set is what gets the town's 1.5 km reach; everything else on this
corridor gets the coast's three, and at three kilometres a marker in Wismar
Hill reaches clean across the river into MacKenzie. Nine streets found a
nearer ward: five of MacKenzie's thirty are in **Retrieve**, Casino Drive is
in **Wismar Hill** rather than Linden, Back Road is in **Christianburg**, and
Riverside Drive is 90 metres from **Watooka** against 250 from Noitgedacht.
Twelve moved nearer, two moved no distance at all, none moved farther.

**And the run outside Linden was thrown away once, which is the part worth
reading.** It moved 207 street-and-place assignments across the country and 86
of them to a farther marker. The cause took two goes to find and was not what
it looked like.

It looked like missing coordinates, and ten of them were indeed missing — see
*the names that had no coordinate* above. Fixing those moved nine streets and
left eighty-two still wrong. The real fault was a line in the importer: it
resolved a map node's name through the tariff and **ignored the node's own
position**.

There are two map nodes called `Hope` in West Coast Berbice. `findZone`
answered both with the **East Coast** Hope — an exact name wins before
anything else is considered — so their streets were filed under a village
seventy kilometres away and $4,300 cheaper. Forty-eight rows were wrong that
way, and the same fault was quietly doing it to Bush Lot, Adventure,
Friendship, Bel Air, Good Hope and Farm: **every bare name the Berbice
disambiguation had split in two**.

The tariff splits those names on purpose, so a customer can be asked which. A
map node needs no asking — it has coordinates. `marker-name.ts` now gathers
every tariff name built on what the node is called (`Hope` gathers Hope, Hope
Lowlands and Hope West Coast Berbice; whole words only, so Hopetown is a
different place) and takes the one whose own coordinate is **nearest the
node**. Past twelve kilometres it refuses the name altogether.

Twelve is deliberately loose. It is not checking that a coordinate is good —
plenty come from a school or a health centre a kilometre or two out, and that
has to keep working. It is catching a node handed the name of somewhere else,
and the real cases were 15, 43, 50 and 50 km out.

| | Before | After |
|---|---|---|
| Rows under a place the tariff **cannot price** | **95** | **0** |
| Markers the tariff carries | 663 | 618 |
| Street-and-place rows | 2,076 | 2,056 |
| Mean distance to the marker | 0.430 km | 0.462 km |

**The mean got worse and the file got better.** Distance to a marker is no
measure of quality when the marker's name is wrong: a street a hundred metres
from "Hope" that is actually in West Coast Berbice was perfectly placed and
priced $4,300 wrong. What matters is the first row — every street in the file
is now filed under a name the shop can actually quote. The clearest single
case is one street name resolving two ways at once:

```
church street   was: Bush Lot (unpriceable)   now: Bush Lot Corentyne, 0.14 km
mandir street   was: Bush Lot (unpriceable)   now: Bush Lot West Coast Berbice, 0.18 km
```

**And the refusals are now the useful output.** The importer prints, per
tile, the map nodes the tariff has no name for — 130 on the Corentyne, 126 in
West Coast Berbice, 82 around New Amsterdam and Canje, 24 on the East Bank
Essequibo. That list is not a complaint about the map. It is the list of
villages the shop does not price, which used to be hidden by pinning them to
a namesake on the wrong side of the country.

**One village was genuinely missing and is now in.** There are four Bush Lots.
The corridor survey found the Corentyne one at 120 km, the tariff split it
into `Bush Lot Corentyne` and `Bush Lot Farm`, and the **West Coast Berbice**
one — which OpenStreetMap tags `place=town` and which has twenty-six street
names within three kilometres — was not in the survey at all. It is priced
now from its own distance, **82.8 road km, $8,300**, by the same bands as
everything else on that road.

*Adventure* did not need adding, and the checking is why. Its seven supposed
streets sit **0.34–0.66 km from Mahaicony** against 1.7–1.95 km from the
Adventure node, so they were never Adventure's; with the wrong-name marker
gone they settle on the village they belong to.

| Ward | Streets |
|---|---|
| MacKenzie | 30 |
| Wismar | 12 |
| Amelia's Ward | 11 |
| Linden | 9 |
| Blueberry Hill | 5 |
| Wisroc | 2 |
| Noitgedacht, Dallawalla | 3 |

**Wisroc and Blueberry Hill are priced too**, at the town's one figure, and
neither is in OpenStreetMap as a settlement — only the school, the health
centre and the playground named after them. Their coordinates come from
those, in `data/places-by-hand.csv` with the source written beside each, and
the street importer takes a marker from there when the map has no node to
take one from. It is the same reasoning that gave Moblissa its distance.
Blueberry Hill's five streets were filed under Linden before it had a marker
of its own — Tantalite Avenue is 80 metres from it and 440 from the Linden
marker.

### A taxi base in Linden

Linden had no first circle, and the reason was structural rather than a bug
anybody could have pointed at.

A job is offered **nearest first**, widening on a timer — the band, then the
corridor, then everybody. "Nearest" is read from **where an associate last
finished a job**, which is the right instinct and the file says why: a
completed delivery is a fact with a minute on it, where a shared pin goes
stale in silence. But the first circle only holds somebody who finished
**within five minutes**, and in a town a hundred kilometres from Georgetown
that is nobody, most of the morning. So every booking in Linden fell straight
through to the corridor — which for Linden is the East Bank, meaning
Georgetown — and then to everybody.

`nearby.ts` had already named the gap without seeing it: *"an associate who
has finished nothing is not penalised for a quiet morning, they simply are not
in the narrow circles."* In Linden a quiet morning is most mornings.

**A base is the other kind of fact: an assignment, not a position.** It
carries no age, because it makes no claim about where anybody is standing, so
it never goes stale and is never compared against a clock. It goes in the
associate register beside the name and the vehicle:

```
phone,name,vehicle,active,base
5926001111,Rider One,GSS 1234,1,Georgetown
5926002222,Linden Chauffeur,GAA 5678,1,Linden
```

Set it in `ASSOCIATES` in the Render dashboard, the same place the register
already lives — it is names and mobile numbers of people who work for you, so
it is not in this repository.

**One base covers the whole town, and that is the flat fare read twice.** All
23 places from Bamia to Wismar Housing Scheme share the zone `Linden`, which
is why pricing them apart only bought ambiguity — and it is the same reason a
single base answers for Christianburg, Wismar Hill, One Mile and Watooka
alike.

**What it deliberately does not do.** It does not stop a Linden chauffeur
being offered a Georgetown job once the timer widens: the shop's standing rule
is that a filter leaving nobody is a filter that should not have run, and an
order nobody hears about is worse than a long trip. If you want that circle
closed, `ASSOCIATE_RADIUS_MILES` is the knob and it is currently `0`.

**And the corridor label stays wrong on purpose.** Linden's rows sit under an
`East Bank Demerara` heading, which is why the second stage of a Linden offer
reaches Georgetown. The obvious fix is to give Linden its own corridor — and
it would break every fare in the town, because `corridor` does double duty:
`sharedTrunk` prices two places on the *same* corridor as a difference and two
on different corridors as a sum through Georgetown. Linden and Diamond are up
the one road, so as separate corridors they would cost **$12,600 added
instead of $9,000 differenced**. Splitting dispatch geography from pricing
geometry is the real repair, and it is not this change.

**A base the tariff cannot place matches nothing**, which is the one way this
goes quietly wrong. `/health` lists every base exactly as written, next to how
many work from it, so `Lindon` is visible rather than silent.

### A price with no way to say yes

`book_taxi` has sent the fare as **three buttons** since the day a taxi got a
tariff — *Book it*, *Change destination*, *Cancel* — and the reason is written
beside it: *"is that fare all right?"* has two answers and the commonest one
is neither of them. Somebody who balks at a figure usually wants a different
destination, not no taxi.

**`taxi_fare` sent the same figure as a sentence.** It answers a question
rather than taking a booking, so it quoted and stopped. But a passenger who
asks *"how much to Buxton"* and likes the answer wants the same one tap as a
passenger who asked for a car outright — and there was none. They had to
write something, and what they wrote went to the model to interpret.

The row goes under that figure now too. Three things had to be true for the
tap to work, and the suite checks all three:

| | Why |
|---|---|
| Both ends written down | a tap on *Book it* reaches `book_taxi`, which needs somewhere to collect them from. Asking a price left no trace of the two places. |
| The fare recorded as **sent** | `book_taxi` checks a claimed `fare_confirmed` against the base's own record of what went out. Without it the tap is answered by quoting the same figure again. |
| The wording kept | `taxi_fare` reads the two places back as well as the money, which is worth more than the shorter line `fareButtons` composes, so it keeps its own text and takes the row. |

An **unpriced** quote still goes as plain text, because there is no figure to
agree and nothing to book.

`fareButtonRow` is exported from `place-picker.ts` so the two callers share one
copy of the ids. A gate with two copies of its buttons is a gate that drifts.

### The word before Street is the name of the street

Reported from the live base, with a screenshot. A passenger asked for a car
*"from Main St to Mocha"* and was answered in the model's own words — *"which
Main Street do you mean? There's one in Georgetown"* — which looks helpful and
**writes nothing down**. No tool was called, so neither the street nor Mocha
was saved. They typed *"Georgetown"*, the base filed it as the whole pickup,
and then asked where they were going.

Two faults, and the one they noticed was the smaller.

**The destination was lost**, because nothing recorded it. `book_taxi` has
always had the right version of this: it saves **both ends first** and offers
the areas as taps. It was never called.

**And "Georgetown" became the pickup.** It was the answer to *which* Main
Street — a qualifier, not an address — so `Main St` was thrown away and a
chauffeur would have been sent to a city. The code that joins a street to its
area was already there and already correct:

```
// The street keeps its words; the AREA is what prices it, so the two
// are written together — "Lot 20 Garnet Street, Kitty".
```

It only ever read a **tap**. The question had gone out as prose, so the answer
came back as typed text and fell through to the interception that fills the
first empty end from any place it recognises.

So: the base now asks that question itself, with the areas as taps, the moment
a known street is typed — and it reads the **word** as well as the button,
which is the lesson the skip word taught. *Offering a word and then not
reading it is worse than never offering it.*

### And the fault underneath, which was worse

Writing the test for that turned up this:

| Typed | Was priced as |
|---|---|
| **Main Street** | **Tain**, $12,500 — a Corentyne village 150 km away |
| **High Street** | **Nigg**, $12,000 |
| **Hope Street** | **Hope**, $2,800 |

`main` is one letter from `tain`, and `street` is a word that proves nothing
on its own, so a near spelling won. **Hope Street** is worse for being exactly
right about a word and completely wrong about a place — no amount of care
about spelling would have caught that one. A Georgetown passenger typing their
own street was quoted a Corentyne fare.

The rule is the one a reader uses without thinking: **the word before Street
is the name OF the street.** It goes with it, and whatever is left is what
might be a village. So `Lot 20 Garnet Street, Kitty` still finds Kitty and
`Grove Public Road` still finds Grove, while `Main Street` finds nothing —
which is correct, because a street is looked up in what the shop has actually
driven to, a different book.

Two exceptions, both learned the hard way:

- **A name that IS a place is answered before anything is taken off it.** Some
  places are named after the road they are on — `Laing Avenue`, `Plantain
  Walk` — and stripping the road word leaves nothing at all. A pair that is
  itself in the tariff is kept even behind a door number, which is how `Lot 12
  Laing Avenue` survives.
- **`dam` and `walk` are not road words here.** In Guyana both are part of a
  name far more often than a kind of road: Yarrow Dam is somewhere somebody
  lives, and `New Amster dam` typed with a stray space is New Amsterdam.

### One list for the names that mean two places

A village whose name is on that list never gets the bare name in the tariff.
It gets its own name plus its road — *Java Corentyne*, *Hermitage Canje* —
measured from its own coordinates, so two places sharing a name get two rows
and two fares.

**There were two lists and they had diverged.** `src/berbice.ts` held seven
names as `MEANS_TWO_PLACES`; `scripts/road-distances.mjs` held twelve as
`ALSO_TWO_PLACES`. The two do different halves of one job: the measuring
script works out the road distance for `<name> <region>`, and the generator
asks for it. A name on one list and not the other is either a distance
measured that nothing wants, or — the way that bites — **a name the generator
qualifies and has no distance for, so the village silently keeps the wrong
fare and the run reports nothing wrong.**

They are now one `TWO_PLACES` in `src/two-places.ts`, imported by both. It is
the same fault as the *42 Timehri* row, one layer up: the thing being compared
has to be the thing that gets used.

### What the remaining splits actually need, which is not a name

`scripts/splits.mjs` reports **27** names the tariff holds at a place it does
not. I added twelve of them to the list above, measured it, and **every one
was a no-op** — which was the useful finding.

The list only decides what a *generated* village is called. All twelve already
had their Berbice row: the hand-written tariff holds the bare name, so the
generator's `already` check qualified them long ago. *Hope West Coast Berbice*
exists and is priced correctly.

**The mispricing is at the other end.** The hand-written section still holds a
bare `Hope` for the East Coast village, so a passenger at the Berbice one who
types "Hope" matches that row *exactly* and is quoted $2,800 for a 62 km trip.
No generator can help. The fix is to qualify the hand-written row too — `Hope
East Coast` beside `Hope West Coast Berbice` — so no bare name exists and the
matcher **asks**, which is exactly how Golden Grove and Java already behave.

#### Which is a decision, not a mechanism

Qualifying the bare name taxes whoever types it today. `scripts/split-traffic.mjs`
counts both sides, using the only proxy there is — named streets the map puts
in each place:

| name | the bare row today | its streets | the other place |
|---|---|---|---|
| **Queenstown** | Georgetown $500 | 18 | **86** — quoted $17,400 |
| ~~**Providence**~~ | **done** — both rows named, bare name asks | 8 | **61** |
| **Belle Vue** | West Bank $3,500 | **0** | 35 |
| **Bel Air** | Georgetown $500 | 5 | 27 |
| ~~Hope~~ | **done** — bare row qualified, no price needed | 44 | 26 |
| **Free and Easy** | West Bank $4,000 | **0** | 9 |
| Paradise | East Coast $2,800 | 16 | 5 |
| Kitty | Georgetown $500 | **22** | 1 |

`Kitty` means the Georgetown ward to almost everybody and the Berbice one has
one street near it: making every Kitty passenger answer a question to protect
that one is the wrong trade. `Belle Vue` and `Free and Easy` have **no streets
at all** on the row that currently owns the name, so qualifying them costs
nobody anything. `Hope`, at 44 against 26, is a judgement.

#### Queenstown, which is the one that worked

Six names were chosen off that table. **One of them is in.**

`Queenstown` was the Georgetown ward, bare, at $500 — so a passenger at the
Queenstown in New Amsterdam typed it and was answered with a ward 94 km away.
18 named streets at the Georgetown one, **86** at the New Amsterdam one: the
bare name was guarding the smaller side. Qualified as `Queenstown Georgetown`,
no bare name exists and the matcher asks:

```
🚕 *Queenstown* is more than one place. Which one?
• Queenstown Georgetown — *$2,000*
• Queenstown Corentyne — *$18,900*
```

**Sixteen thousand nine hundred dollars**, put to the passenger instead of
guessed.

#### And three that were renamed and put back — one of them since done

`Providence`, `Unity` and `Philadelphia` got the same treatment and were
reverted, because the result was measured rather than assumed:

> **A rename only makes a name ambiguous when a SECOND row carries it.**

Queenstown had `Queenstown Corentyne`. Those three have no counterpart — the
Berbice place is in no road survey — so the bare name resolved to the single
qualified row exactly as it had to the bare one. The passenger at the Berbice
Providence was still quoted **$1,300 for a 95 km trip**, now under a longer
name. It bought nothing and cost two things: every message grew a qualifier,
and the landmark book lost rows (below).

They want a surveyed row before they want a name.

#### Providence, the second attempt — and it holds

The sentence above is the whole instruction, and this is it carried out. The
Canje village got a **priced row** first, and only then did the East Bank row
get its qualifier:

```
Providence East Bank,East Bank near,1200
Providence Canje,New Amsterdam and Canje,11200,taxi
```

$11,200 is **Patrice's figure**, not a derived one. Its twelve nearest priced
neighbours all sit between $11,000 and $12,100, and Stanleytown Canje — 2.12 km
away — already charges exactly $11,200. A price is the shop's to set; the
bracket was measured and handed over, and the figure came back.

Now a second row carries the name, so the thing the first attempt could not
buy comes for free:

```
🚕 *Providence* is more than one place. Which one?
   • Providence East Bank — *$1,000*
   • Providence Canje — *$11,200*
```

**Ten thousand dollars a trip, put to the passenger instead of quietly lost.**
61 named streets stand at that Canje node — more than twice the next worst
unfinished split — and every one of them was being quoted the fare for a
village an hour out of Georgetown.

`'providence'` joins `TWO_PLACES` in the same commit, so a generated village
cannot pick the bare name up as soon as the rename frees it — the rule
Queenstown and Sisters already follow.

##### The rename shrank the landmark book, exactly as predicted

Nine landmarks were filed under `Providence` — the **National Stadium**,
**Amazonia Mall** and the **Demerara Harbour Bridge** among them. The `place`
column holds a tariff name, so the moment that name stopped existing the book
fell **1242 → 1233** and all nine answered nothing:

```
[landmarks] 9 refused — their village is not in the tariff. A place was
probably renamed; run npm run streets to re-file them.
```

That is the same fault that took Queenstown's book from 957 to 945 with
nothing but a log line to show it. The cure is the one written in the code:
`npm run streets`, which re-files each landmark by resolving it afresh. Run,
and the book is back to **1242 with nothing refused**. Three checks in the
suite now hold the Stadium, the Bridge and the Mall to their village, so the
next rename cannot drop them quietly.

##### Four landmarks moved village, and the reason is a coordinate

Five of the nine re-filed to `Providence East Bank`. **Four went to
Herstelling**, which moves anybody naming them from **$1,200 to $1,600**:

| landmark | was | now |
|---|---|---|
| Providence Police Station | Providence 0.46 km | Herstelling 0.59 km |
| Providence Primary School | Providence 0.51 km | Herstelling 0.60 km |
| Shell Gall Station | Providence 0.51 km | Herstelling 0.55 km |
| Texaco Gas Station | Providence 0.37 km | Herstelling 0.81 km |

**This is not the rename misbehaving — it is an old coordinate surfacing.**
The marker those four used to measure against was a map node called
*Providence*, and that name is now ambiguous by design, so the importer can no
longer match it. What is left is the tariff's own coordinate, and the review
file says what it is: *"boundary/administrative"* — an administrative centroid
at `6.76150, -58.18019`, roughly **1.3 km** from all four. Herstelling really
is nearer to that centroid, so $1,600 is the honest answer from the data the
shop trusts.

It is still the wrong answer about the world. A police station named after
Providence is in Providence. The fix is **one coordinate, not four rows**:
give `Providence East Bank` the village centre rather than the boundary
centroid and all four come home at once. That moves which fares apply, so it
is the shop's call and is not done here.

#### Hope, and the cheapest split there is

Providence needed a figure from the shop before it could be fixed. **Hope
needed nothing.** `Hope West Coast Berbice` has existed at **$7,100** all
along — the counterpart Providence lacked, and the reason its first attempt
failed. Everything wrong was at the other end:

```
Hope,East Coast far,2800              ->  Hope East Coast,East Coast far,2800
```

One row renamed. A passenger at the Berbice Hope typed `Hope`, matched the
East Coast village **exactly**, and was quoted **$2,800 for a 62 km trip**. 26
named streets stand at that node.

`two-places.ts` had argued this case long before it was done — that the
mispricing was *"at the other end"*, that the cure was to qualify the
hand-written row *"so that no bare name exists and the matcher ASKS, which is
exactly how Golden Grove and Java already behave"*, and that protecting those
26 streets *"may well be the right one"*. It was.

##### Eight rows carry the word, and only four can be shown

```
🚕 *Hope* is more than one place. Which one?
   • Hope West Coast Berbice — *$7,100*
   • Mary's Hope Corentyne — *$15,200*
   • Good Hope Corentyne — *$14,800*
   • Hope East Coast — *$2,800*
```

Better Hope, Good Hope, New Hope, Hope Lowlands, Hope West Coast Berbice,
Good Hope Corentyne and Mary's Hope Corentyne all hold `hope` as a word, so
`wider` gathers **eight** and `zones.ts` shows **four**. Two of the four are
noise — different villages that merely contain the word — and the four it
drops cost nothing, because each answers exactly when named in full, which is
checked.

**WHICH four is not something to trust.** It is not file order, alphabetical,
length or fee; it is whatever the matcher ranks. The Berbice row happens to
come first, and the entire change is worthless if it ever stops doing so —
which is precisely what killed Bel Air, where the cap dropped `Bel Air
Zeelugt`, the village that change existed to price. So two checks pin both
real answers into the candidate list rather than hoping for them.

##### This one re-filed cleanly

Four landmarks and **42 streets** were filed under `Hope`, more than three
times Providence's twelve. All of them moved to `Hope East Coast` at the
**identical distances** — 0.29, 0.28, 0.58 and 0.73 km — because the
coordinate followed the name and no nearer village existed to claim them.
Nothing drifted the way four of Providence's nine drifted to Herstelling. The
book held at **1242**.

All 42 stale street rows are `seen = 0`, so the sweep below clears them at
boot.

##### And the street book had to be swept, which is new code

The landmark book re-files itself when you run the importer. **The street book
does not.** `loadStreetsFromMap` only ever ADDS — which is right for a
refreshed CSV and wrong for a rename:

```
12 streets in the live book still filed under  Providence   (gone)
 5 streets in the regenerated CSV filed under  Providence East Bank
```

So the old twelve sat there beside the new five. A street filed under a
village the tariff cannot price is a **dead end**: the shop asks which area,
the customer taps it, and nothing can quote. Nobody would have seen it until
somebody on Stadium Road tried to book.

`sweepRenamedStreets` runs at boot, straight after the loader, so the CSV
brings the new name in and the sweep takes the old one out. Its rule is the
authority rule the street book already lives by:

| the row | what happens |
|---|---|
| `seen = 0`, village no longer priced | **deleted** — it was only ever a line from a map |
| `seen > 0`, village no longer priced | **kept and reported** — somebody delivered there |

A count outranks a map, and it outranks this too. A delivery to a place that
stopped being priced is a question for the shop, not a tidy-up, so it is
logged by name and left standing:

```
[streets] KEPT, and somebody should look: Nowhere At All (1 delivered)
          — a delivery was made there and the tariff no longer prices it
```

All twelve Providence rows are `seen = 0`, so the live box clears them on the
next boot with nothing lost.

**Belle Vue and Free and Easy never got that far.** Their coordinates sit
**19 km and 14 km** from anything on the stretch their own row claims — the
bare `Belle Vue` is labelled *West Bank* and located in Berbice. That is a
bad coordinate, not a naming problem, and a rename on top of it would have
pointed the pin check at the wrong half of the country.

#### Belle Vue and Free and Easy, in the wrong half of the country

Both were held back from the rename because their coordinate did not agree
with the stretch their own row claimed. Measured, not suspected:

- **Belle Vue** is a West Bank Demerara row at $3,500, and it was located at
  6.4674, -57.6656 — a hamlet on the **West Coast of Berbice, 66 km away**,
  which already has its own row as `Belle Vue West Coast Berbice`. The audit
  file had marked the West Bank one `missing` with its columns empty, so
  `place-coords.ts` skipped it and fell through to the measured file, which
  held the only Belle Vue it knew: the Berbice one. The map holds **three**.
- **Free and Easy** was worse. The audit file matched it to a Free and Easy on
  **Wakenaam** — an Essequibo island a car cannot drive to — and marked it
  **`ok`** at 37.4 km. The map holds exactly one Free and Easy and it is on
  the East Bank: 1.0 km from Hermitage East Bank, 2.4 km from Garden of Eden,
  3.0 km from Friendship East Bank, **all three priced $2,200.** The row said
  *West Bank far* at **$4,000**.

So Free and Easy was not a coordinate fault on its own. Fixing the coordinate
alone would have left the row pointing at an East Bank village while claiming
a West Bank band, which is the very thing being fixed. **The fare moved with
it: $4,000 → $2,200**, matching the three neighbours within 3 km.

`ok` is a geocoder's verdict; **`corrected` is a person's**, and
`place-coords.ts` now reads both. Putting `ok` on a hand-fixed row would have
worked and lost the distinction — the next audit would read it as its own and
geocode over it. The dangerous state of the two was `ok`, because nothing
invites a second look at it.

#### And the suite caught what the band column could not say

Moving Free and Easy's band to `East Bank` while the row still sat under the
`West Bank Demerara` heading broke something two hundred lines away:
**Vreed-en-Hoop to Parika went $3,400 → $4,000.**

The **corridor** is the section heading, not the band column, and the corridor
is the pricing trunk. `bridgeCost()` is the cheapest West-corridor fee minus
the base, because *"that crossing is inside every west-side fee, so a journey
between two places that are both already over there must not be charged for it
twice."* At $2,200 the row became the cheapest West fee — below Klien
Pouderoyen's $2,500 — so the river got $300 cheaper and every west-to-west
trip rose.

The row is in the East Bank section now, beside the three villages it is one
to three kilometres from. **A band is a label; a corridor is a price.**

#### What the rename broke, and how it stayed hidden

The landmark book's `place` column holds a **tariff name**. Renaming
`Queenstown` orphaned every landmark filed under it — the loader refuses a row
whose village it cannot price, correctly — and **the only sign was the count
dropping from 957 to 945 in a log line nobody was reading.**

Two changes. `npm run streets` re-files them, because the importer resolves
each landmark to a tariff place itself. And the loader now **names** what it
refused and says why:

```
[landmarks] 12 refused — their village is not in the tariff.
A place was probably renamed; run npm run streets to re-file them.
```

A number with a reason beside it is the difference between noticing that and
not.

#### And a pin already catches them

`checkPin` compares a shared pin against the place that was named and returns
`elsewhere` with what it looks like instead; `pickupLooksWrong` then puts it to
the passenger **with both fares on it**. So a passenger at the Berbice
Providence who names it *and shares a pin* is already asked.

The gap is a name with no pin. That is what qualifying the bare row would
close, and it is why the honest order of work is: qualify the names whose bare
row protects nobody, and leave the rest to the pin.

### The building, on the card, when nobody sent a pin

Asked plainly: can the pickup and destination pin go on the associate's card
for a landmark the shop knows but the customer never selected?

**Yes, and everything for it was already built.** The card sends a pin when
the customer shares one; `sendLocation` and `{kind: 'location'}` exist in the
channel; and the importer reads a coordinate off every landmark node it keeps.
The one missing piece was mine — the book wrote out the **village** and threw
the coordinate away, so the card had nothing to show and said *"no pin"*.

`data/landmarks.csv` now carries `lat,lon`. A chauffeur is not driving to
Werk-en-Rust; he is driving to a gate.

#### Three states, and the card is honest about which

```
*Collect:* Devi, Brickdam Police Station, Werk-en-Rust
📞 +592...
No pin from them — this is the *Brickdam Police Station* itself:
https://www.google.com/maps?q=6.808070,-58.164080

*Take to:* St Stanislaus College
No pin from them — this is the *Saint Stanislaus College* itself:
https://www.google.com/maps?q=6.808320,-58.165340
```

#### "From", not a comma

Reported from the live base: the card read

```
*Collect:* Shawn. Harry, St Stanislaus College
```

A comma between a person and a place makes them **items in a list**. It is
worse with a name that has a stop in it — three fragments, and a driver
reading on a bike has to work out which one is the passenger.

```
*Collect:* Shawn. Harry from St Stanislaus College
```

The parcel card beside it has always said `*Uplift from:*`. This is the same
sentence and now says the same word.

**The stop in the name is not the shop's.** `passenger_name` is what the
passenger gave, falling back to the name saved against their number — the shop
adds nothing to it and does not tidy it, because a person's name is theirs even
when it has a typo in it. Say the word if you would rather it were cleaned up,
and it can be, but it is a deliberate omission rather than an oversight.

#### The warning that came off it

Each of those had a third line: *"⚠️ That is the building, not them — ring if
they are not outside it."* Asked about from the live base, and asking was
right.

**On the drop-off it was meaningless.** The passenger is in the car; there is
nobody to ring and nobody standing outside it. One warning string was written
and used at both ends without asking what it meant at the second one — and it
printed **twice on one card**, read on a bike.

**On the pickup it repeated itself.** *"No pin from them — this is the Brickdam
Police Station itself"* already says both halves: not theirs, and the building.
The number to ring is three lines above with a telephone beside it, which is
what a driver who cannot find somebody uses.

And a warning that fires on every landmark pickup stops being read, which is
the thing this file already says about the safety code — *"repeating it
afterwards teaches a driver it is a decoration rather than a gate."*

The distinction now lives in **the line somebody actually reads**: `this is the
X itself` for a building, `X is around here` for a village, where the word
*around* does the hedging. The checks assert the first line carries it **and**
that no second line repeats it.

**The destination never had a pin at all**, pin or no pin, until now.

- **The passenger's own pin always wins** and reads exactly as it did. It is
  where *they* are, which is the question the card is really asking.
- **Where the words name a building the map knows**, the shop offers its own
  pin and labels it as its own. That line is the whole of the care here, and
  the reason is written a few hundred lines down in the same file: *"a link
  offered as the new address that is thirty kilometres from it is worse than
  no link, because it is confident and tappable and somebody will drive to
  it."* A driver told *this is where the police station is* will ring when the
  passenger is not outside it. A driver who thinks it is where the
  **passenger** is will wait.
- **Where neither**, what it always said: `⚠️ No pin for the pickup — ring
  them`.

#### And failing a building, the area

A known **area** goes on the card too, and says less confidently that it is
less. 412 of the tariff's 428 places have a coordinate, so there is nearly
always something:

```
*Collect:* Devi, Lot 20 Garnet Street, Kitty
📞 +592...
No pin from them. *Kitty* is around here:
https://www.google.com/maps?q=6.820970,-58.140860
⚠️ That is the village, not them — ring for the spot.
```

It is read out of a street with its area joined on — an end is stored as the
words and then the area, and `coordsFor` is keyed by tariff name, so the whole
string finds nothing.

**A village marker is the middle of a village and not a door**, and the coast
villages run a kilometre or two along one road, so the marker can be a fair
walk from whoever is waiting. Hence *"around here"* rather than *"is here"*,
and a warning that names the village rather than the person.

It is offered anyway because of who is reading. A driver who knows Kitty
ignores the link; a driver sent to a Corentyne hamlet a hundred and fifty
kilometres out has the name in words and nothing else, and the marker at least
says which stretch of road.

So the order on the card is: **their pin, then the building, then the village,
then ring them** — each one a less specific claim than the last, each labelled
as what it is.

`⚠️ No pin for the pickup — ring them` is now what is left when the shop
cannot place the words *at all*. **16 priced places have no coordinate** —
Grove, Soesdyke, Craig, Sarah Johanna, New Hope, Meer Zorg and ten others —
and that is its own piece of work.

#### Every card that shows an end, not two of them

Reported from the live base: **the destination pin was not showing for
landmarks.** It was not. `whereItIs` was written once and used **twice**, and
the card it was missing from is the one that matters most for a destination —
`taxiOnboardCard`, the card a driver reads **with the passenger in the car**,
which says *"Now taking Devi to: St Stanislaus College"* and then had nothing
to tap.

```
🚕 *TXI-00037* — Devi is in the car.

*Now taking Devi to:* St Stanislaus College
No pin from them, but the *Saint Stanislaus College* is here:
https://www.google.com/maps?q=6.808320,-58.165340
⚠️ That is the building, not them — ring if they are not outside it.
```

Writing a helper once does not convert the callers. Five sites show a pin for
an end; three of them now go through `whereItIs`, plus the delivery card's own
address line, which gets the fallback only where there is no pin of the
customer's own — the mismatch branch beside it owns the case where there is
one and it is somewhere else.

**Two are still on the old form**, both pickup links on parcel cards
(`dispatch.ts:1601` and `:1869`). Their else-branches differ from the others,
so they want their own render check rather than a blind substitution.

#### The places the shop could not put on a map

16 priced places had no coordinate. **That is now 8.**

A place with no coordinate cannot be pin-checked, cannot be matched to a car
coming free nearby, and — since the card started offering the area — cannot be
shown to a driver at all. The card fell through to *"ring them"*, which is the
honest answer and the least useful one.

`scripts/find-missing-coords.mjs` reads every node of the name out of the
Overpass cache and keeps a candidate only when there is a priced place
**within 5 km on the stretch the row itself claims**. Nearest neighbour of any
kind is not enough, and the first version proved it: `Vive-la-Force` is a West
Bank village whose nearest *located* neighbour is across the river on the East
Bank, and the check called it a disagreement.

It also looks at the things **named after** a place, which is the file's own
precedent — *"a health centre called Moblissa Health Centre is evidence of
where Moblissa is"* — and that is a lookup rather than an afternoon now the
landmark book carries 1,275 landmark-and-place pairs, every one of them with
coordinates. It correctly refused `dora play and day care`, a Georgetown
nursery 26 km from the highway Dora.

#### The flag that was worth having

All eight were **already in the audit file with coordinates**, flagged
`CHECK`. `place-coords.ts` accepts only `ok`, so they sat there flagged and
unread — which is why eight places the shop had positions for could not be put
on a map.

Six matched what the script derived independently. **Two did not**, and in both
cases the audit had picked a same-named node in the wrong part of the country:

| | audit had | the row says | the node on that stretch |
|---|---|---|---|
| **Two Friends** | 6.73703, **-58.150** — by Mocha, East Bank | East Coast | 6.73596, **-57.952** — 0.4 km from Ann's Grove |
| **De Kinderen** | 6.62427, **-57.848** — out by Mahaicony | West Coast | 6.87586, **-58.330** — 0.6 km from Meten-Meer-Zorg |

Set to `corrected`, each is now 0.4–3.9 km from a priced neighbour on its own
stretch, and **no fare moved** — these coordinates feed the pin check, the
nearest-car matching and the card, not the hand-written fees.

#### Barnwell, priced as the other side of the country

Its only node on the map is 6.87273, -58.37209, and the place nodes around it
are **West Coast Demerara** villages the tariff already prices:

| | | |
|---|---|---|
| 0.7 km | Greenwich Park | West Coast far **$4,800** |
| 0.8 km | Philadelphia | West Coast far **$4,200** |
| 2.9 km | Tuschen | West Coast far **$4,200** |
| 3.4 km | Zeelugt | West Coast far **$4,200** |

The row said **East Bank, $1,600.**

So a passenger thirty-one kilometres out on the West Coast was quoted the fare
for a village thirteen kilometres up the East Bank, and **the shop carried
about three thousand dollars of every such trip.** It is the largest single
error found in this pass and the only one so far in the shop's own favour.

Now `West Coast far, $4,200` — **$4,200 and not $4,800** because three of its
five neighbours inside 3.5 km are $4,200. The figures in this stretch are
hand-set and not strictly ordered by distance, so the modal fare of the
immediate neighbours is a better guide than interpolating between two of them.

Moved into the **West Coast section**, not merely given a West Coast band. That
is the lesson Free and Easy taught an hour earlier: the section heading is the
corridor, the corridor is the pricing trunk, and a band moved on its own
leaves the row in the wrong pool. The check asserts the corridor by name, and
asserts that Vreed-en-Hoop to Parika is still $5,700.

#### Grove, which is three villages and a missing node

Grove is **not** mispriced. Its row reads `East Bank, $2,000`, the East Bank
village it names really is there, and its neighbours — Diamond $1,700, Great
Diamond $1,700, Herstelling $1,200, Craig $2,200 — put $2,000 squarely in
range. It is one of the two rows the repricing left alone, for exactly the
reason set out below: the distance book has it 26.8 km out as the crow flies,
which is not where it is.

Two separate things are wrong with it, and neither is fixable from the map:

- **The East Bank Grove has no node.** Not under that name anywhere in the
  cache, and nothing named after it: the only `grove` landmarks are Golden
  Grove's, which is a different village. So it stays unlocated, and the card
  falls through to "ring them" for it.
- **There are three other Groves**, and each is quoted the East Bank's $2,000:
  one 0.6 km from Unity on the East Coast ($3,200 there), one 0.9 km from
  Huntley on the West Coast of Berbice, and one 1.9 km from Parika on the West
  Coast ($5,000 there). That is a split, and it cannot be closed the way
  Queenstown was — **qualifying a bare name only makes it ambiguous when a
  second row carries it**, and `Golden Grove East Bank` is a different name,
  not a second Grove. They want surveyed rows before they want names.

#### "Named by nothing on the map" was true of the spelling

The suite recorded six places as honestly unplaceable, with sound reasoning —
*a coordinate typed from memory is worse than a missing one* — but the search
behind it compared **plain text only.** These are Dutch-origin names with
several spellings each, and **four of the six were on the map all along:**

| | the map holds it as | checked against its own stretch |
|---|---|---|
| **Fairfield** | `Fairfiled` — letters swapped | nothing within 5 km; taken on the name plus its four nearest priced places all being East Coast |
| **Goed Intent** | `Good Intent` — anglicised | 0.8 km from Belle Vue |
| **Dora** | inside `Dora Park` | 3.2 km from Long Creek, on the highway |
| **Meer Zorg** | inside `Malgre Tout - Meer Zorgen` | 1.6 km from Schoonord |

Found by searching the cache **the way the tariff matches a name** — by sound
and by a letter of allowance — rather than by exact string. The same machinery
that reads *Vryheids Lus* as Vryheid's Lust reads `Fairfiled` as Fairfield.

Each was checked against the right one of several: Dora is the highway node
and not the Georgetown day care 26 km off; Meer Zorg is the West Bank village
and not Meten-Meer-Zorg on the West Coast; Goed Intent is the West Bank one
and not either of the two on the East Coast 30 km away.

**`placesLocated` went 625 → 638. Unlocated: 16 → 3.**

#### Sisters was in the wrong half of Guyana, and the pin made it a fare

Sisters is a **West Bank Demerara** row at $4,000 whose village has **no node
on the map**. The only Sisters is a town in **Berbice** — with its own post
office — 90 km from anything on the West Bank.

`place-coords.ts` had taken it by **fall-through**. Its sources are tried in
order and the first usable row wins: the audit file marks the one it could not
find as `missing`, the loader skips it, and the next source offers a
same-named node from a Berbice survey.

**That made it a live mispricing, not an untidy row.** A pin dropped beside the
Berbice town came back as `Sisters` at **0.3 km**, so a passenger standing in
Berbice would have been priced a West Bank fare — **$4,000 for a trip the
tariff puts near $11,000.** A pin there now answers *Stanleytown Canje*, 6.5 km.

The same fall-through did it to **Belle Vue** the same morning, 66 km off. So a
coordinate now has to be **near something on its own road**:

> Of the 425 located places, exactly one sat more than 40 km from its nearest
> neighbour on its own stretch. The next worst is **Moblissa at 27.7 km**,
> which is honest — Moblissa really is the far end of the Linden highway.

40 km catches the fault and nothing legitimate, and a coordinate that fails is
**refused and named** rather than used:

```
[places] 1 coordinate(s) refused for being in the wrong part of the country:
Sisters (90 km from anything on the West Bank)
```

**The guard is loose on purpose, and that is worth stating plainly: Belle Vue
at 66 km would have been caught, and a 30 km version of this mistake still
would not be.** It is a backstop against the wrong half of the country, not a
substitute for checking a coordinate against its stretch.

#### And then the Berbice Sisters was given its own row

The guard's one real catch was a coordinate with **no proper owner**: a Berbice
town the tariff did not price, lent to a West Bank row. Pricing the town is the
better fix, and it turned out not to be tidying.

**Three derived rows were already pointing at it under the wrong name:**

```
landmark: sisters port office      (6.17779, -57.55357)
street:   back road                1.82 km from the marker
street:   east berbice road        1.38 km from the marker
```

A street called **`east berbice road`** was filed under a West Bank village at
$4,000, for a trip the Canje prices at **$12,100**. The bad coordinate had not
sat in one row; it had propagated into the street book and the landmark book.

`Sisters Canje` is **120.6 road km → $12,100**, which is the $100 a road
kilometre the Canje charges to the penny — New Amsterdam $11,100 at 110.7 km,
Fyrish $11,800 at 117.7 km. The survey does not carry it, so it enters through
the berbice leg's own `byHand` list, the mechanism built for exactly that.

And **the bare name now asks**, which it can do for the reason Providence could
not: there are two rows to be unsure between.

```
Sisters is more than one place. Which one?
• Sisters West Bank — $4,000
• Sisters Canje — $12,100
```

`Sisters West Bank` stays unplaced, honestly: its village has no node, and what
it had been borrowing belongs to the Canje one. The refusal list is empty now,
and **an empty refusal list is the goal state rather than a broken check** —
the guard stays as the backstop for the next one.

#### Road kilometres cannot tell south from east

The generator first banded it **`Corentyne near`** — a village up the Canje,
priced correctly and signposted to the wrong river.

The band came from **road distance alone**, and at 120.6 km Sisters fell three
kilometres past where the New Amsterdam band ends (Free Yard 122.5, Tain 124.2,
Whim 127.4 — all genuinely Corentyne). **Going south up a river adds road
distance without going east.** It is the limitation the bands already carried a
warning about: *"a straight line does not know about the Berbice river."* Road
kilometres do not know either.

So a village carries **where it is** now. Both readers already had the
coordinates and both threw them away — the survey holds `lat,lon` at columns 6
and 7, `places-by-hand.csv` at 2 and 3 — and `bandFor` is given them. A place
west of the cut is not on the Corentyne whatever its distance says.

**The fare is untouched by this.** It is built from the kilometres and the
kilometres were always right; only the band moves. That is the division of
labour the call site already describes — one figure decides the money, the band
decides where somebody standing there actually is.

Regenerating all 429 places changed **exactly one line**:

```
- Sisters Canje,Corentyne near,12100,taxi
+ Sisters Canje,New Amsterdam and Canje,12100,taxi
```

#### And the cut is not a general answer

**Longitude cannot separate these two roads.** Around −57.40 they run side by
side and interleave:

| | | |
|---|---|---|
| Marysburg | **Canje** | −57.4036 |
| Gibraltar | **Corentyne** | −57.4015 |

Forty metres apart in longitude, on different roads. What the cut does is
separate the **far Canje** from the coast, where there is room for it:

| | | |
|---|---|---|
| westmost genuine Corentyne | Gibraltar | −57.4015 |
| **the cut** | | **−57.4500** |
| the village it is for | Sisters Canje | −57.5511 |

Five kilometres of clearance on one side, eleven on the other. **A village
added tomorrow between Marysburg and Gibraltar would still be banded by
distance and could still be wrong.** The real answer is road geometry, which
the shop does not have. Both of those villages are checked by name, so the
margin cannot be quietly tightened later.

#### And three are honestly unplaced

- **`Canal Number One` is a polder** — a six-kilometre strip whose evidence
  spreads 3.3 km. A single point would be a fiction whatever its source.
- **`Loo Creek`** has no node of that name and nothing named after it.
- **`Grove`** has four nodes and not one on the East Bank its row claims,
  which makes it a band question rather than a missing point.
- **`Sisters`** — the West Bank village has no node, and the Berbice town that
  shares its name is 90 km off, as above.

#### One thing the new coordinate exposed

Now that Goed Intent is on the map, **its fare looks wrong.** $4,000 on the
West Bank, against its seven nearest West Bank neighbours:

| | | |
|---|---|---|
| 0.8 km | Belle Vue | $3,500 |
| 0.8 km | Wales | $3,100 |
| 2.0 km | Stanleytown | $3,000 |
| 2.3 km | Patentia | $3,200 |
| 3.2 km | Toevlugt | $2,900 |

**$500 above the dearest neighbour and $900 above one 0.8 km away.** Likely set
for one of the two *Good Intent* villages on the East Coast.

**Now `West Bank, $3,000`** — and the figure is not taken from the neighbours,
because the neighbours are noisy. The West Bank runs **$126 to $236 a road
kilometre**: the bridge is inside every west-side fee, so the $100-a-km rule
that corroborates No. 69 Friendship does not hold here at all.

It is taken from the **measured road distance against the stretch's own
curve**:

| road km | | |
|---|---|---|
| 16.4 | Vreed-en-Hoop | $2,900 |
| 17.2 | Belle Vue | $3,500 |
| 17.6 | Pouderoyen | **$3,000** |
| **18.0** | **Goed Intent** | **$3,000** |
| 18.1 | Stanleytown | **$3,000** |
| 20.4 | Resource West Bank | $3,000 |
| 24.9 | Canal Number Two | $4,500 *(far)* |

Two comparators within 0.4 km of it on the same road, both $3,000. And `far`
on this stretch begins at Canal Number Two's 24.9 km, so **18 km was never
far** — the band was wrong as well as the figure.

Two things that curve exposed: **Belle Vue was $3,500 at 17.2 km**, the one
outlier in a band otherwise $2,900–$3,200 — since settled, because pricing the
whole tariff off the measured road brought Belle Vue to $2,600 and took the
outlier with it; and **Sisters is measured at 120.6 road km** on the West Bank,
which is not a distance any West Bank village can be, and is still open. Every
figure in the two tables above is the hand-written tariff as it stood during
that investigation, kept because it is what the reasoning was done on.

A note on where the measurements live, because it cost an hour: **`road-distances.csv`
is an input, never regenerated.** Its distances are sound and its fee column is
stale — it still reads Wales at $3,500 where the tariff says $3,100.
`road-distances-added.csv` is the one `npm run distances` writes.

#### The eight still missing

`Barnwell` and `Grove` have nodes but **none on the stretch their row claims**
— Barnwell's only node is 24 km off its own band and Grove's four are all on
other roads, which makes both of them band faults of the `Free and Easy` kind
rather than missing coordinates. `Fairfield`, `Dora`, `Loo Creek`, `Meer
Zorg`, `Goed Intent` and `Canal Number One` have no node of that name anywhere
in the cache and nothing named after them.

#### What it refuses to pin

- **A landmark in more than one village.** 44 names, and the one it would
  choose is a guess with a car on the end of it. `Guyana Revenue Authority`
  gets no pin.
- **A name matched only by sound.** `areasForLandmark` reaches by soundalike,
  which is right for settling a village and far too loose for dropping a pin
  on a building. `pinForLandmark` is exact-only.
- **A village.** `Kitty` is not a building.

#### Stores and shops are still out

The book is the civic set by design — 282 `shop=yes`, 178 `office=company`,
restaurants, hotels and supermarkets were all left out because they are junk
as *names*. Pinning is a different use and widening the importer for it is a
fair question, but note the chains cannot work by name either way: the
more-than-three-places rule dropped `guyoil` (16), `republic bank` (11) and
`shell` (6), so *"the GuyOil"* can never identify a branch on its own.

### A place the map does not hold at all

Reported from the live base: *"a taxi from Thirst Park to Agricola"*. Agricola
is priced. **Thirst Park was in none of the three books, and nothing named
"thirst" exists anywhere in the Overpass cache.** So the base had nothing to
write down, the words went to the model, and the passenger was asked for a
pickup twice.

Two things made it unfixable by the means that existed:

- **`street Thirst Park = Ruimveldt` would have been refused.** `streetKey`
  demands a street-type word and *park* is not one, so that command returns
  empty and says nothing. (I had suggested it as the quick fix; it would not
  have worked.)
- **A brewery would never have been imported even if the map held it.** The
  civic set is schools, police, hospitals, markets, churches and government
  offices — industry and commerce were left out deliberately, as *names*.

So `data/landmarks-by-hand.csv` is merged by the importer, which means it
survives the next run — the same way `places-by-hand.csv` is merged into the
tariff. **Name the village** and that is what prices the trip. Leave it blank
and it is worked out by **the same rule every landmark read off the map goes
through**: the nearest priced marker inside its own stretch's reach.

The blank is the fallback, not the primary path, and the run output shows only
the landmarks that took it:

```
landmarks-by-hand: Cool Square Inn -> Alexander Village (0.41 km)
```

Thirst Park is no longer in that list. It **names** Ruimveldt, which is
Patrice's call and not a measurement — blank, the derivation picked Alexander
Village at 0.36 km, and Ruimveldt is 2.02 km away. Two things make the rename
free:

- **No money moves.** Alexander Village and Ruimveldt are both Georgetown
  $500 rows, so the trip that caused this landmark to be written — Thirst Park
  to Agricola — is $800 either way.
- **No pin is doubted.** 2.02 km sits well inside the 8 km pin tolerance, so
  somebody who pins the brewery gate while naming Ruimveldt is not told they
  are somewhere else.

What it does give up is proximity: Alexander Village is 5.6x closer as the
crow flies. The brewery is Ruimveldt in how people say it, and how people say
it is the shop's to decide.

#### A Google My Maps export, read in

`scripts/kml-landmarks.mjs` reads a My Maps KML into that file. The first real
export carried 24 placemarks and **21 went in**:

```
Giftland Mall                    -> Pattensen (0.16 km)
Guyana Marriott Hotel Georgetown -> Kingston (0.41 km)
P.F. Chang's Guyana              -> Kingston (0.12 km)
Pizza Hut                        -> Chateau Margot (0.16 km)
Bettencourt Diner                -> Wortmanville (0.07 km)
...
```

Every village derived by the same rule, between 0.07 and 0.69 km from a priced
marker.

**KML writes longitude first** — `lon,lat,alt` — which is the opposite of every
other file here. Reading them in written order would have put Georgetown in
the Atlantic.

Three left out and each said so rather than silently:

- **`Test Point`** and two **`Point 2`**s — scratch every map collects while
  somebody learns it. A name nobody would type is not a landmark.
- **`Directions from Point 2 to Point 2`** — a `LineString`. A route is not a
  place.
- **`Eugene F. Correia International Airport`** — *already in the landmark
  book*, from the civic import. The map is not the authority on something the
  shop already knows.

And one **reported rather than resolved**: `Plaisance Guinness Bar` is pinned
**twice, 4.8 km apart** — Subryanville in Georgetown and Sparendaam on the
East Coast. Both rows went in, so the shop will ask which. That is the map's
question, not the importer's, and guessing which pin was the mistake is
exactly the class of thing that has gone wrong all day.

The KML itself is never copied into the repository. A sales map is the shop's
own business; only the landmark rows are wanted here.

#### Then it was asked which, and the map was checked

The Subryanville pin is the mistake. Measured rather than guessed:

| | from Plaisance | from Sparendaam | from Subryanville |
|---|---|---|---|
| the Sparendaam pin | 0.64 km | 0.44 km | 4.69 km |
| the Subryanville pin | **5.00 km** | 4.77 km | 0.25 km |

The kept pin sits inside the real cluster — Plaisance Market, the primary and
secondary schools, the post office, all within 0.5 km of it. The removed one
stands beside Maes Schools on Sheriff Street. A bar named for Plaisance is not
five kilometres from Plaisance, and the two villages price differently —
Subryanville $500, Sparendaam $1,000 — so leaving both in would have spent a
question on every trip in order to answer a mis-pin.

The removed coordinate is written into the comment above the row, with the
reason, because a row that is merely absent invites somebody to add it back.

#### A second map, and 263 places out of it

`Just Now Express.kml` carried **307 placemarks** — Parika to Corentyne, the
Soesdyke–Linden highway, the West Bank — and **263 went in**. The book went
from 979 pairs to **1,228**.

Forty-one were already known, which is the guard working: the civic set and
the sales map had between them already placed Giftland Mall, the airport,
Mon Repos Market, Cummings Lodge Secondary, both Mobil stations.

A map of a dozen pins can be read in the report. A map of three hundred cannot,
so the importer gained **`--dry-run`**, which prints and writes nothing. It was
used here first, and it earned itself immediately.

#### A bare chain name says nothing

`Gafoors` is a shop in Houston, in McDoom, in Beterverwagting and on the
highway. One row in the book would answer confidently with whichever branch
this map happened to pin — and this map pinned the highway one, which is the
branch almost nobody means.

The signal is in the file itself: a name that is the start of **another** name
the same map pins. But that catches two different things and only one is a
fault:

```
Republic Bank          / Republic Bank Sports Club            0.06 km apart
Guyana Police Force    / its Officers' Training Centre        0.19 km apart
Royal Castle           / Royal Castle Diamond                12.43 km apart
Gafoors                / Gafoors Shopping Complex (BV)       28.99 km apart
```

The first two are annexes of one compound and the bare name **is** the main
entrance; refusing it would be the wrong fix. So the test is not distance,
which would need a threshold picked out of the air, but the question the book
already asks of every coordinate: **do the two pins fall to the same priced
village?**

```
ANNEX   Republic Bank -> Cummingsburg   | Republic Bank Sports Club -> Cummingsburg
CHAIN   Royal Castle  -> Campbellville  | Royal Castle Diamond      -> Diamond
CHAIN   Gafoors       -> Sarah Johanna  | Gafoors Shopping Complex  -> La Bonne Intention
```

Three bare names were refused — `Gafoors`, `Royal Castle`, `Secret Villa` —
and the longer names that say which branch all went in. A passenger who types
`Gafoors` is asked which one, which is the honest answer.

`republic bank` was then dropped a second time, by a guard that was already
there: OpenStreetMap holds **eleven** of them, and a name meaning more than
three places is no answer. Belt and braces, independently arrived at.

#### What the new map prices

```
Stabroek -> KFC Parika                     Parika           $5,000
Stabroek -> Blue Sky Shopping Mall         Hydronie         $4,800
Stabroek -> Amazonia Mall                  Providence       $1,200
Stabroek -> Cheddi Jagan International     Timehri          $3,800
Stabroek -> Diamond Regional Hospital      Diamond          $1,800
Stabroek -> Victoria Ground                Victoria         $2,800
Stabroek -> Mocha Arcadia Health Centre    Mocha Arcadia    $1,600
Stabroek -> Patentia Secondary School      Patentia         $3,200
Stabroek -> MovieTowne Guyana              Turkeyen           $800
Stabroek -> Embassy of the United States   Kingston           $500
Parika   -> Cheddi Jagan International     Timehri          $8,300
```

`Splashmins Resort` went in with a village but **no fare** — it is up the
Linden highway past the last priced marker, so the shop asks. That is correct
and not a gap: the tariff does not price it.

#### Every pin, and what it costs

```powershell
node scripts/kml-landmarks.mjs "C:/path/to/map.kml" --dry-run
```

Of the 307 pins:

| | |
|---|---|
| have a coordinate for the chauffeur's card | **287** |
| produce a fare straight away | **294** |
| name two places, so the shop asks which | 6 |
| refused on purpose | 5 |
| past the end of the tariff | 2 |

Fares from Stabroek run **$500 to $5,000**, median $500 — which is the shape
of a Georgetown sales map.

The thirteen that do not price are all meant to. Five were refused by the
guards above — `Gafoors`, `Royal Castle` and `Secret Villa` for naming a
chain, `OMG!` for being too short to be a name, and `The Church of Jesus
Christ of Latter-day Saints` because OpenStreetMap holds six of them. Six
name two real places and the shop asks: `Cyril Potter College of Education`
has a Turkeyen campus *and* a West Demerara one, and both are on the map.
`Splashmins Resort` and `Umbrella Creek` are up the Linden highway past the
last priced marker.

#### Two localities that were never in the city

Checking whether the Cyril Potter College really has a West Demerara campus
turned up a price, not a village. It does have one — eighteen in-service
satellite centres, and the Vreed-en-Hoop centre got a new building in
November 2022 — and the map node for it is 0.17 km from the Region 3
Regional Democratic Council compound, which is where the college says that
centre is. So the shop asking *which campus* is correct.

But the node is **0.29 km from Plastic City and 0.37 km from Vreed-en-Hoop**,
and those two were $2,400 apart:

```
0.29 km  Plastic City       $500     <- filed under Georgetown
0.37 km  Vreed-en-Hoop    $2,900
0.55 km  Plantain Walk      $500     <- filed under Georgetown
1.33 km  Klien Pouderoyen $2,500
1.79 km  Malgre Tout      $2,800
2.27 km  Versailles       $2,800
```

Eighty metres of difference in which marker was nearest decided $2,400 of
fare. `Plantain Walk` and `Plastic City` sat in the **Georgetown block** at
the flat $500 city fare while standing on the far bank of the Demerara, where
the bridge is inside every neighbour's fee. There is exactly one map node for
each name and both are on the west bank; no Georgetown-side node of either
name exists.

**Banded with Vreed-en-Hoop at $2,900 on Patrice's word.** A price is the
shop's to set, not the importer's — everything else in this file's recent
history is *which village a thing is in*, and this is the one entry that is a
figure.

Moved into that **section**, not merely given a new band, because the heading
is the corridor and the band is only a label. The proof it really moved is
the fare *from* the west bank:

```
Stabroek      -> Plastic City    $500  ->  $2,900    over the bridge
Vreed-en-Hoop -> Plastic City  $2,900  ->    $500    a local hop
Parika        -> Plastic City  $5,000  ->  $3,400    one trunk, so a difference
Diamond       -> Plastic City  $1,800  ->  $4,200    two trunks, so a sum
```

#### And the reach it broke on the way

Off the Georgetown corridor they left `inGeorgetown`, which handed them the
**coast reach of three kilometres** — and from that bank three kilometres
crosses the river into a city whose markers are 370 metres apart. They
claimed two Georgetown landmarks immediately: the **Government Technical
Institute** on Woolford Avenue at 2.95 km, and the **Georgetown Sea Wall**.
Both had been refused before as outside every marker's reach, and both are a
ten-kilometre drive away over the harbour bridge. Worse, it put the Institute
in two villages, which cost it its fare entirely.

Measured the way Georgetown's 600 metres and Linden's 1.5 km were: the
markers in that cluster sit **0.34 to 0.96 km** apart, which is ward spacing,
and every landmark these two legitimately hold is within **0.63 km** — the
college, the masjid, the police station, the post office, the ferry terminal,
St Swithin's. So `ACROSS_THE_RIVER_KM = 1` keeps all eleven and drops only
the two from the far bank.

**Two names and not the whole cluster, deliberately.** The same measurement
argues Vreed-en-Hoop and its neighbours should not have three kilometres
either, and Vreed-en-Hoop's own reach touches the same sea wall. But nothing
changed for them today, and a reach change for ten places is a measurement
pass of its own rather than a repair bolted onto a price edit. It is written
down here as open.

#### How the side effect was caught

By a **probe**: every answer the tariff gives, to a file, before and after.

```powershell
node scripts/tariff-probe.mjs before.txt   # 4,189 answers: every fee, 2,574 trips, 1,233 landmarks
# ... edit the tariff, npm run streets ...
node scripts/tariff-probe.mjs after.txt
diff before.txt after.txt
```

The first diff showed the four intended changes **and** the two stolen
Georgetown landmarks. After the reach fix it showed 32 changed lines, every
one of them about Plantain Walk or Plastic City and nothing else.

This is the discipline that was described in this file as having been done by
hand once — *"1,217 probes over every address the tariff already answers were
run before and after adding these, and not one answer changed"* — and it had
never been written down as a script. Moving Free and Easy's band while its
row sat under the West Bank heading is the same class of fault, and that one
was caught by the suite only because a test happened to exist.

#### A comma in the name, which cost six rows in silence

`Ministry of Health, Guyana` has a comma in it. The importer wrote the row
unquoted, the street importer split on commas, the latitude read `" Guyana"`,
`Number()` returned NaN — and the row was skipped **without a word**. Six
names off this one map carry a comma:

```
Ministry of Health, Guyana
Republic Bank, staff Sports club
Guyana Police Force, Officers' Training Centre
St. Rose's High School, Guyana
Demerara Paradise Nursing Home, Medical Rehab & Assisted Living, …
Courtyard by Marriott Cheddi Jagan International Airport, Guyana
```

Six of three hundred and three, and nothing said so. The only reason it
surfaced is the table above: a count of the pins that produce no fare, read
line by line, with `Ministry of Health` sitting in it where it had no
business being.

The writer quotes such a name now, and the reader uses **`parseCsv`** — the
shop's existing reader, which already handles a quoted field and a doubled
quote inside one, and is already tested on `"two, with comma"`. A rule about
reading a CSV is not a rule to have two of. The book went **1,227 → 1,233**.

The lesson is the one this whole day keeps teaching in different costumes: a
row that cannot be read must say so. Every other guard in these importers
counts and names what it threw out, and this path threw six away in silence
because `Number('')` and `Number(' Guyana')` look the same to an `if`.

#### And the coordinate was corrected before it shipped

The first link put it 278 m south-east, where the nearest priced place was
**Rahaman's Park at $800** — the one $800 row in a neighbourhood of $500s, and
only 0.05 km ahead of the next candidate. The corrected coordinate sits 0.36 km
from **Alexander Village**, and its three nearest are *all* $500.

**The correction did not just move the answer, it removed the knife-edge.** A
fare that turns on which of two markers is 50 m closer is a fare waiting to be
wrong.

The village is no longer derived at all — it is named `Ruimveldt` outright, as
above — but the knife-edge mattered while it was, and it is why the coordinate
had to be right before the name could be argued about.

### A pin that arrived after the booking

Reported from the live base on **TXI-00054**: a pin was sent for Kingston and
the chauffeur's card said **"No pin from them"**.

`book_taxi` copies the draft's pickup pin onto the order at the moment of
booking and then clears the draft. **A pin arriving afterwards went to a fresh
draft and never reached the job anybody was holding.** The spot ask carries a
**Skip** button, so booking without a pin is an ordinary supported path — and a
passenger who then sends the location they were asked for is doing exactly as
they were told.

**Worse than losing it.** The pin sat in the new draft, ready to become the
pickup of that passenger's *next* trip. One late pin could mislocate two
journeys.

#### The same lesson, already written down on the other end

`setOrderPin` carries it for the **delivery** pin, in as many words:

> *left unmarked, it was stored, hidden, and the associate was told ⚠️ NO PIN
> while the door sat on the record*

It was never carried to the pickup.

#### What it does now

A pin arriving while the passenger has a taxi still `pending` or `confirmed`
with no pickup pin goes **onto that trip**, the chauffeur holding it is told,
and — because anything a customer says is read back — the passenger is told it
landed and on which trip:

```
📍 Got it — that spot is on *TXI-00057* now. Whoever takes it will come to
the pin rather than hunt around Kingston.
```

Only while it can still be acted on: once somebody has been collected, a pin
for where they were standing is history.

#### And the first version of that message was a lie

It said *"your chauffeur has been told"* **whatever happened** — and
`tellDriverOfNewPickup` returns false while the job is unaccepted, because
there is no chauffeur to tell. Telling a passenger something that is not yet
true is the fault being fixed, one layer down. There are two lines now and the
handler picks the one that is true, which a check asserts.

### A queue they were never in, and then a second apology

Reported from the live base: *"Sorry — that one has just been taken. You are
still first in line…"*, and **another sorry after it.**

Both were real. Neither was about a queue.

`wait_gone` is the waiting list's own line, and **three places sent it — only
one of them was a waiting list.** The other two were the ordinary pickup path:
a passenger answers *"which area?"* with **Kitty**, or taps *"I am at the
pin"*; `book_taxi` happens to queue no words; and the shop reached for the
nearest existing string. So somebody who had just named their own village was
told a car they never asked about had been taken, and that they were **first
in a line that does not exist.**

The instinct behind it was sound and is written there — *"silence is the worst
of the possible answers to a tap"* — but somebody reached for a string instead
of writing one for the case.

#### And then it was a dead end with a promise on it

*"I will come back the moment there is another"* — so the passenger waits.
They message again. Nothing in that handler expects a message at that point,
the turn produces nothing, and `handleIncoming`'s own guard answers with the
second apology: *"Sorry, I lost my train of thought there."*

**The shop had been shouting about this into a log the whole time**, because
that guard logs loudly on purpose:

```
[conversation] 592xxxxxxx got NO reply to "..."
```

#### What it does now

Both of those paths **carry on to the agent** with a note in place of the tap,
which is how every other handler hands a tap on. The agent holds the draft and
can ask for the one thing actually missing:

```
[The passenger has just said their pickup is *Kitty*, and it is written down.
 The booking could not be completed from what the shop holds: <reason>.
 Ask for the one thing still missing and nothing else. Do NOT mention a queue,
 a waiting list, or any car having been taken — there is none.]
```

Silence is still impossible — an empty turn is still caught by the guard — but
a wrong answer is no longer the way silence is avoided.

`wait_gone` is now sent from **exactly one place**, the waiting list's own tap,
and a check counts the call sites so a third cannot appear by habit. A second
check asserts the words still mention a line, because if they stop, the rule
the first check enforces has moved somewhere else.

### A regular taps once

**WhatsApp gives no keystrokes.** A message arrives finished, so there is no
as-you-type anything here and never will be — what a taxi app does with a text
field has to be done in two other places: the right rows *before* somebody
types, and a correction *after* they typed something unknown.

#### The whole trip, as one row

The picker used to ask where you are, take a village, ask where you are going,
take another — and all four messages said exactly what your last fifty bookings
said. **The pair is the thing that repeats, so the pair is what to offer.**

```
Where are we collecting you from?
Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
[ Choose a place ]
   ▸ Georgetown           from Beterverwagting · $1,200
   ▸ Diamond              from Kitty · $1,800
   ▸ Beterverwagting      You have used this before
   ▸ East Coast
   ...
```

One tap writes **both** ends. The destination is the title, because that is the
part that varies and the part somebody is looking for; the pickup and the fare
go underneath, which is also what tells the row apart from a plain place of the
same name.

Three rules on it, each for a reason:

- **Only on the opening screen, and only while neither end is settled.** The
  row writes both, so offering it to somebody who has already chosen a
  destination would quietly overwrite the choice they just made. Somebody who
  walked back here with an end on file is choosing *that* end.
- **Only pairs the tariff can price.** The figure is half of why the row works.
  A row reading *"Georgetown — from Beterverwagting"* with no money on it is a
  shortcut asking to be trusted.
- **The fare is not quoted by the row itself.** Tapping it goes straight to
  `nextStep`, the one road every booking takes, which quotes it. A trip booked
  this way is quoted and agreed like any other. It used to stop first and ask
  for the pickup pin; that question is gone, so one tap now reaches one fare —
  which is what a row with the money printed on it promised in the first
  place.

The delivery list refuses these ids. A trip is both ends of a taxi journey and
has no side at all, so `handleDropPick` turns it away for the same reason it
turns away a taxi's other rows — the two handlers keep different state, and a
trip landing there would write a journey into a grocery order.

#### Habit, not recency

`recentTaxiPlaces` took the last twenty orders and kept the first two distinct
places it met. That is recency, not habit — **one unusual trip yesterday
evicted the trip somebody makes every morning**, from the two rows at the top
of the picker, where being wrong wastes the whole point of them.

`usualTaxiPlaces` counts instead, over every taxi they have taken. Ties go to
**the hour of the day**, because the six o'clock trip and the ten o'clock trip
are different trips, and only then to recency. Both ends are counted: where
somebody was collected is as good a guess for where they are standing as where
they went is for where they are going.

#### The nearest names, which is as near to predictive as this gets

A passenger who wrote *"Vryheids Lus"* was told the shop had no set fare for
it. True, and **a full stop** — the only way on was to guess again with no idea
which spelling was being waited for, over a name one letter from a village the
shop prices. It was the only path that ended in nothing.

```
🚕 I don’t know *Brickdam Police Stashun*. Did you mean one of these?
[ Choose a place ]
   ▸ Brickdam Police Station    in Werk-en-Rust
   ▸ ✏️ Type the name
   ▸ ⬅️ Main menu
```

`did-you-mean.ts` searches the two books that live in memory — the tariff and
the landmarks — by spelling and then **by sound**, which is how *Campbleville*
reaches Campbellville and *Vryheids* reaches Vryheid's: the fold turns `c` into
`k` and `v` into `f`, so a name misheard rather than mistyped still lands. A
sound match counts as one letter worse, so an exact spelling always wins.

Four things keep it from becoming noise:

- **No more generous than the matcher itself.** The cut-off is `allowance` —
  the tariff's own rule of a letter per seven per word. A suggestion further
  out than the matcher would accept is not a correction, it is the shop
  changing the subject.
- **Nothing rather than something weak.** Three places that are not what
  somebody meant is worse than a plain question: they read all three, reject
  all three, and are no further on. `zzzqqqxxwv` gets no list.
- **Three at most**, because this is a correction and not a catalogue.
- **Ordinary place rows.** The ids are the picker's own, read by the same
  `handlePick`, so tapping one settles that end and asks for the spot exactly
  as choosing it from the list would. Nothing new happens after the tap, which
  is why there is nothing new to go wrong.

Offered at **both** ends, unlike the landmark and street question below — that
one is built out of the pickup-area ids and so is a pickup's alone.

The street index is deliberately not searched here: `areasForStreet` already
reaches for a nearest key by sound, so a typed street that is close is answered
rather than missed. What arrives here is a village or a landmark name.

A landmark is shown as a **name**, not as the key it is matched by. The book
stores `brickdam police station` because that is what a typed name is compared
against; offered back raw the row read exactly that, which looks like something
broken rather than like the place they meant. The small words stay small —
*Bank of Guyana* is not *Bank Of Guyana*, and a shop that writes it that way
looks like it is guessing.

### The things a passenger names instead of an address

The tariff is 440 village and ward names. "Brickdam Police Station" is not one
of them, and nor is "St Stanislaus College" or "Bourda Market" — and each is a
place somebody stands waiting for a car, said far more readily than a lot
number. It is the same loss the street book was built to stop, in a second
book: **`data/landmarks.csv`, 1,275 landmark-and-place pairs** under 1,229
names, written by the
same `npm run streets` and read at first use.

OpenStreetMap holds **7,725 named features inside Guyana across 294 kinds**,
and most of them are no use. `shop=yes` (282 of them), `office=company` (178)
and `tourism=viewpoint` (540, which looks like a bulk import) are barely names.
What is kept is the civic set — where people actually go, under names that are
stable and said out loud:

| | |
|---|---|
| 236 + 13 + 6 | schools · kindergartens · universities |
| 217 | churches, mosques, mandirs |
| 92 | government offices |
| 49 + 15 + 11 + 10 | police stations · town halls and NDCs · fire stations · courthouses |
| 43 + 21 + 35 + 10 + 6 | hospitals · clinics · pharmacies · doctors · dentists |
| 51 + 19 + 21 | fuel stations · banks · markets |
| 30 + 15 + 8 + 9 | post offices · bus stations · stellings · airstrips |
| 18 + 12 + 10 | sports centres · community centres · libraries |

Commercial tags stay out until somebody asks for one. The landmarks come from
the **same tiles** as the streets, so they are placed by the same markers, the
same three reaches and the same border check — one more question per tile,
rather than a second importer that would drift out of step.

#### The tariff answers first, and that was measured

I built this the other way round. The argument was good: the tariff's matcher
folds consonants and allows a letter of difference per seven, so handed
`Hopetown Primary School` it may well answer **Hope** — a village forty
kilometres off — and that is this morning's fault exactly.

Then I measured it. Of the **196** landmark names where the two books
disagree:

| | |
|---|---|
| **181** | the tariff is reading a village **spelled out in the name** |
| **15** | the matcher reached for something that is not in the name |

`Annandale Primary School` is in Annandale. `Buxton Post Office` is in Buxton.
`Crabwood Creek Primary School` is in Crabwood Creek. In every one of those the
**tariff is right and this book is wrong**, because the book places a building
by its nearest *marker*, and a school near a village boundary takes the
neighbour's. Reading the book first would have made 181 answers worse to
rescue nine.

So the order is: **tariff, then the landmark book, then the street book, then
the pin.** The book answers where the tariff is silent — the 585 names with no
village in them at all — which is where it was always going to earn its keep,
and where there is nothing to disagree with.

The nine the tariff genuinely gets wrong (`aum sai ram` priced as **Rome**,
`berbice high school` as **Nigg**, `jos el` as **Ross**) are the matcher
reaching, which is the Main-Street-is-Tain fault. That is about the spelling
allowance and is **not fixed here**.

It is consulted in four places, each after the tariff has had its say:
`priceableEnd` in `taxi.ts` for a booking, `quoteTrip` for the fare question,
the base's own interception in `conversation.ts`, and `book_taxi`.

#### Either end, and both at once

The resolution runs on `from` and `to` alike, so a trip between two landmarks
prices as readily as one between two villages. Of 14,280 landmark-to-landmark
pairs taken from a sample of 120 names, **14,280 priced** — 190 of them two
landmarks inside the same village, which still prices at the within-village
rate.

```
"Skeldon High Secondary School" to "New Amsterdam Public Hospital"
   🚕 *Line Path* to *New Amsterdam* is *$7,000*, payable to the chauffeur.
```

Neither end is in the tariff. **$7,000** used to be settled at a kerb.

Two of those four words did not need the book at all: `New Amsterdam Public
Hospital` has its village spelled out, so the tariff read it. That is the
order working, and it is why the book sits second.

#### Five rules keep it honest

- **A landmark may not take a village's name.** Checked at import *and* again
  at load, because the CSV is a file a person can edit and this is the one
  mistake that must not be possible to make by hand. Four were refused.

  It was two implementations of one rule, and they read **different
  strings**. OpenStreetMap holds a bus station called *42 Timehri* — a
  minibus route number and where it goes. The raw name is not Timehri, so the
  importer kept it; the key drops the leading number and *is*, so the loader
  threw it out. The CSV said 966 pairs and the shop read 965, and the only
  way to find out which row it was, was to go looking. **It is the fault this
  whole book is about, one layer up: the thing being compared has to be the
  thing that gets used.** There is one implementation now, on the key.
- **A name in more than three places is a kind of building, not a landmark.**
  Rather than a hand-written list of junk, the book decides: this dropped
  `kingdom hall` in 17 places, `primary school` in 10, and `guyoil` in 16 and
  `republic bank` in 11 as a bonus. It is the same rule the street index
  already believes, for `Railway Embankment Road` running through 28 villages.
- **A name that is only the kind of thing it is names nothing.** The map holds
  a mandir called *Mindir*, a church called *Lutheran*, and buildings called
  *Temple*, *Masjid* and *Library*. Each is real and none is a name — and the
  matcher reads `temple` as **Tempie** and `falls` as **Wales**. 60 refused.

  Two-word versions slipped through at first: *post office*, *medical clinic*,
  *gas station*, *ferry terminal*, *new mosque*. **The obvious fix was wrong.**
  Widening the vocabulary until a rule caught them — adding `national`,
  `city`, `primary`, `bus`, `of`, `guyana` — caught 21 names in the real book,
  and **eleven of them are particular institutions**: Bank of Guyana,
  University of Guyana, Guyana National Stadium, Central High School, the
  National Library, the East Bank and West Bank bus parks, the Ministry of
  Public Health, New Market Primary School. Killing those to reach *post
  office* is the same trade as reading this book before the tariff — a hundred
  and eighty-one right answers spent to rescue nine. So six words went in
  (`post`, `office`, `medical`, `gas`, `ferry`, `new`), **chosen against the
  list they had to keep** rather than by sweeping up a category.
- **Four letters, measured on what was typed.** The ampersand becomes a word,
  and that turned `GT&T` into `gt and t` — six letters past a four-letter
  floor when the thing somebody typed was three. *A rule a normalisation can
  talk its way out of is not a rule.*
- **An abbreviation in brackets is not part of the name.** The map holds
  *Guyana Revenue Authority (GRA)* in Georgetown and *Guyana Revenue
  Authority* in Canje. While the brackets became words the first was filed
  under a different name, so the plain one had exactly **one** place in the
  book — the Berbice one — and a passenger in Georgetown naming the GRA was
  quoted **$11,000 to Canje** with nothing on the message to say it was wrong.
  Dropped, both are one name with two places, and the shop asks which.

#### What it does not do

- **It does not learn.** The street index lives in the database because every
  finished delivery is a street and a village that were right, and a count
  outranks a line from a map. Nothing writes to this book; it is read from the
  CSV and that is all. The column for a count is not there to be filled in
  later — there is no table.
- **A landmark in two villages is never priced silently.** There is more than
  one Bush Lot school. 44 names mean more than one place; choosing between
  them in code would be a guess with a car on the end of it.

  Eight of them the tariff places anyway, by reading a village out of the
  name. The other 36 are **asked about, with what each answer costs** — the
  same `which` shape the tariff's own two-places names return, so the
  passenger picks between figures rather than between names:

  ```
  "how much from the National Library to Albertown Police Station?"

     🚕 *National Library* is more than one place. Which one?
     • MacKenzie — *$10,800*
     • Kingston — *$500*
  ```

  There is a National Library in Kingston and a branch in MacKenzie, and the
  difference between them is **twenty-one times the fare**. Until this, that
  question was answered "we have no set fare for that".
- **A landmark typed as a DESTINATION gets no tap question** — but a fare
  question is now asked at either end. The base's interception offers *taps*
  for a pickup only, because the question is built out of the pickup-area ids,
  and that is what the street book does too. The fare question has no taps
  either way; it asks in words, with the figures on it, at whichever end is in
  doubt. What is gone is the asymmetry: the shop no longer asks or shrugs
  depending on how the passenger happened to phrase it.
- **The map's coverage is the map's.** Queen's College is not in
  OpenStreetMap under that name, and Suddie Police Station is on the Essequibo
  coast, which the tiles do not cover. A famous building missing from the book
  is a gap in the map, not a fault here.

#### Checking it deployed

`/health` reports `landmarks` beside `deliveryZones` and `placesLocated`. The
book is read on first use rather than at boot, so asking for that figure is
what loads it — which is the point. **A deploy that shipped the code and not
the CSV reads `0` there and is otherwise indistinguishable from a working
one:** every landmark simply goes unrecognised, and a fare that was never
quoted leaves no trace. It should read **1,275**, the same figure the CSV
holds — and the live base reports exactly that, under `config.landmarks`,
beside `deliveryZones` 440 and `placesLocated` 649. If the two ever differ, a
row is being refused at load
— and if the two ever differ, a row is being refused at load, for one of the
five reasons above. That gap is how the *42 Timehri* row was found.

**The guard on all of it is the read-back.** A fare never goes out without the
village on the message: the quote names both ends, and the booking card names
where the chauffeur is being sent. A passenger who sees *West Canje* when they
meant Georgetown can say so before anybody drives anywhere.

### A landmark says what kind of thing it is

The landmark book has always had a `kind` column, because a kind is what
selected the row: Overpass was asked for `amenity=school`, `amenity=hospital`,
`amenity=place_of_worship` and twenty-four others, and the tag came along with
the name. The rows added in `landmarks-by-hand.csv` arrived differently —
somebody typed a name and a coordinate — and the importer wrote the literal
string `by-hand` into the column for every one of them.

That is honest about **where the row came from** and silent about **what it
is**. Counted: **299 of the 1,255 landmarks, a fifth of the book, had no kind
at all.**

`data/landmark-kinds.csv` gives **280 of them one**, in the same OpenStreetMap
vocabulary the imported rows already use, so the column holds one kind of
thing throughout:

| | |
|---|---|
| 18 · 14 · 4 | restaurants · takeaways · cafés |
| 16 · 9 · 4 · 4 | schools · colleges · universities · kindergartens |
| 13 · 1 | bank branches · one ATM |
| 12 · 8 · 4 · 5 | government · companies · embassies · charities |
| 11 · 11 | bars · places of worship |
| 9 · 8 | hotels · inns and lodges |
| 9 | numbered Berbice villages |
| 7 · 6 · 1 · 1 | playing fields · sports clubs · a stadium · a gym |
| 6 · 5 | malls · supermarkets |
| 5 · 3 · 3 · 2 · 1 | hospitals · surgeries · pharmacies · clinics · a laboratory |

**Nothing reads it yet**, and that is worth saying plainly rather than leaving
to be discovered. The column is parsed into the landmark book and no code
consults it. This is the data written down first, so that *"which hospital?"*
can one day be asked from the book instead of from a list somebody retypes —
`KIND_WORD` in `kind-words.ts` already knows that **hospital** and **bank**
name kinds of thing, and cannot yet name the ones behind the words.

#### Why a separate file and not a sixth column

`landmarks-by-hand.csv` is hand-kept, and its `source` column holds
paragraphs: the reasoning for a coordinate somebody corrected, the date, whose
word it was, several of them running across lines inside their quotes. Adding
a column means rewriting the whole file through a CSV writer, and the one
thing worth keeping there is exactly what a rewrite flattens. A kind is also a
different fact from a position, held on different evidence, and the two are
better maintained apart.

#### What the checks are actually for

Not the tagging. Nothing reads the column, so a wrong tag breaks nothing
today. What would break silently is the **wiring**: `byHandKinds` opens a file
by name, and if that file is renamed, moved or emptied, the importer falls
back to `by-hand` for every row and the next `npm run streets` throws all 280
away without a word. The suite now fails if the generated book carries more
than the **19** rows that are meant to have no kind.

The rest of the checks name the traps, because a keyword rule is only as good
as the order it runs in and three of these were caught by reading the output
rather than by any test:

| the name | read wrong as | is |
|---|---|---|
| Courtyard by Marriott **Cheddi Jagan International Airport** | an aerodrome | a hotel |
| Republic Bank **Sports Club** | a bank | a sports club |
| **Thebeautybar**.est gy | a bar | a beauty shop |
| Republic Bank **ATM** East La Penitence | a branch | an ATM |

#### Nineteen were left alone

`Juju`, `Amici`, `Germans`, `Boost`, `Hole in the Wall`, `Fusion by Pegasus`
and thirteen more say nothing about what they are. Some could be inferred —
*Fusion by Pegasus* reads like the restaurant at the hotel of that name — but
inferring a fact about a real place from a pattern in its name is the **Pearl**
fault in a different book, and those are the rows to ask about rather than
label. They keep `by-hand`, which is what a row with no kind yet still says.

#### A defect this uncovered

Nine of the 299 are not landmarks at all but numbered Berbice villages, and
tagging them `place=village` is what made them findable in one go. The next
section is the repair.

### In Berbice the number is the name

`landmarkKey` stripped a leading number from every name it was given, on the
reasoning that a number at the front of a name is a house number. On the
coast that is right. In Berbice it is wrong, and it was wrong in the one place
where being wrong costs the most.

The map spells the numbered villages `No. 16 or Belladrum`. Strip the number
and the key is **`or belladrum`** — a connective and a village, a name nobody
would ever type:

```
before                                   after
landmarkKey("No. 16 or Belladrum") = "or belladrum"      "no 16 or belladrum"
landmarkKey("No. 41 Java")         = "java"              "no 41 java"
landmarkKey("No. 19 Village")      = "village"           "no 19 village"
landmarkKey("#8 Primary School")   = "primary school"    "no 8 primary school"
```

#### What it cost, and why it is worse than an odd key

Every one of the nine is a village whose **bare name the tariff deliberately
asks about**: there is a Kingston in Georgetown and a Kingston on the
Corentyne, and the same goes for Union, Good Hope, Prospect, Hermitage,
Rising Sun and Mary's Hope. The number is the one thing that says which, and
it was the one thing thrown away. A passenger saying the most precise thing
they could say — `no 79` — was answered with a question.

#### What changed, in one line

`no` came out of the alternation. `lot` and `plot` stay, and so does a bare
leading number, because *Lot 20 Garnet Street* and *45 Sheriff Street* are
addresses where the number really is the house. A leading `#` is now spelled
out to `no ` first, so `#8 Primary School` and `No. 8 Primary School` make one
key instead of two — **only at the front**, because `Canal #1` and `Region #10
Office` carry a hash in the middle where nothing was being stripped anyway.

#### Measured, including the figure I first got wrong

| | |
|---|---|
| hand-added names whose key changes | **9** of 306 |
| names in the map cache whose key changes | **109** of 6,169 |
| the book | 1,255 pairs → **1,275** |
| rows in `landmarks.csv` | 18 replaced by 38 |
| `streets.csv` | **byte-for-byte identical** |
| names refused for saying only a kind | 60 → **49** |

The first figure written here was "9, and nothing else moves", which was the
hand-added book measured and the map cache not measured. Berbice numbers
nearly every village on both coasts — *No. 17 Bohemia*, *No. 9 or Little
Bleyendaal*, *No. 33 or Wellington Park* — so the real reach is twelve times
that. `streets.csv` is untouched because the rule reads names and a street
name does not lead with a number.

#### What the numbers do when a passenger says one

Keeping them does not mean every number now answers. It means the number is
**available to the rules that decide**, and they decide differently case by
case — which is the behaviour wanted, not a blanket settle:

| said | what happens | why |
|---|---|---|
| `no 16` | settles on **Belladrum Canje** | the only name in the book beginning with it |
| `no 13` | settles on **Hermitage Canje** | the only name beginning with it |
| `no 79` | settles on **Kingston Corentyne** | two names, both in that one village |
| `no 47` | settles on **Floyd Ward** | two villages, and the same fare from either |
| `no 54` | **asks** | a church in Dead Tree and the village of Union are not the same fare |
| `no 48` | **asks** | Floyd Ward and Stanleytown Canje are not the same fare |

Two checks in the suite had to be rewritten for this, and one of them was a
check that said *a bare number is not a place*. That had read like a rule and
was actually a **record of the limitation**: no number could resolve, because
every number was being thrown away before the lookup. It is now two checks
that say what resolves and what asks.

#### One name had to be named by hand

Splitting the numbered schools out of the shared key `primary school` left
`primary school` standing alone in one place — below the three-places floor
that used to discard it as a kind of building rather than a name. A passenger
typing "primary school" would have been sent confidently to Cove and John.
`KIND_PHRASE` in `src/kind-words.ts` now holds that exact phrase, and only
that phrase, so `New Market Primary School` and `No. 48 Primary School` keep
their places. `primary` **cannot** go in the word set instead: *New Market
Primary School* is a real school in Benab made entirely of words already
there, and widening the set by one would delete it.

### A landmark knows what street it stands on

Asked after the book could answer the village and not the street. A passenger
says "St Joseph's Mercy Hospital", the shop knows Kingston and the gate's
coordinate, and the driver's card carries a name, a village and a tappable
pin — and nothing he can **say out loud** to somebody who stops him to ask
where he is going.

#### The coordinate was the obvious way and it is the wrong one

The cache holds a `center` per street way, which is the **midpoint of a
segment**, not the nearest point on the road. On the one case where the answer
is known it gets it wrong:

```
nearest street centre to the St Joseph's pin
    103 m  Young Street      <- what nearest-centre answers
    130 m  Duke Street
    145 m  Parade Street     <- the actual address
```

Across the book, the distance to the nearest centre runs to a **median of
89 m** and a 90th percentile of 335 m. A Georgetown block is about 100 m, so
the method names the next street over as often as not. A street on a driver's
card looks authoritative, which makes a plausible guess **worse than a
blank**. Doing it properly needs full way geometry (`out geom`) and a complete
re-fetch from the donated Overpass mirrors, which is not a thing to run
casually.

So the map's own answer is used instead: the `addr:street` tag, which a person
wrote down about that building. Nothing is computed from a distance.

#### The gate, which throws away a quarter of the claims on purpose

`addr:street` is free text, and the map holds what that means: `#76 Housing
Scheme`, `Palmyra Village`, `lot 107 No, 79 vilage`, `Pincess Elizabeth Road`.
Three tests:

| test | refuses | example |
|---|---|---|
| one claim per row | 0 | two buildings, one village, different streets |
| it has to read as a street | 16 | `Front of Paradise`, `Palmyra Village` |
| the street book has to hold it | 26 | `Pincess Elizabeth Road` |

The third is the strict one. `Pincess Elizabeth Road` is a real street spelled
wrong by whoever tagged it, and a near-spelling match would recover it — and
would be the **confident-wrong-answer fault in a new place**, so the
misspelling is dropped and counted rather than guessed at.

**Not checked: whether the street book files that street under the same
village.** It was going to be a fourth test and the measurement killed it. 29
of the claims fail it and nearly all 29 are right — Skeldon Public Hospital is
on Public Road, and the street book holds `public road` in Kitty, Moleson
Creek and Overwinning because those are the Public Roads it has walked. The
street name is the map's answer about *that building*; the street book's place
list is a fact about the street book's coverage. Testing one with the other
would have thrown away 29 correct streets to catch nothing.

#### A street with the village joined onto it

`East Street, Cummingsburg`. `Stadium Road Providence`. `Princess Street
Lodge`. `Woolford Avenue, Georgetown`. The street book holds every one of
those streets; what it does not hold is the street with a place stuck on the
back, so a straight lookup refused ten real streets for a reason that has
nothing to do with the street. The tail is stripped where **the tail is a
place name and the head is a street the book holds** — both halves checked
against something real. Six recovered.

**The accident this caused on its first writing**, which is why it is a check
and not a comment. The first version asked `findZone` whether the tail was a
place, and `findZone` searches a run of words for a place name *inside* it. So
`South Road & Shiv Chanderpaul Drive, Georgetown, Guyana` answered "found:
Georgetown", the head came back as `South Road &`, and the Ministry of Foreign
Affairs was filed on **South Road** — by six words that were never a place.
True, as it happens: the building is on that corner. Arrived at for no reason,
which is how the same rule gets the next one wrong. It was caught by reading
the six recovered rows, not by the gate. The tail test is now exact, against
the tariff's own names and the runs of words they begin with.

#### One street per row, not per name

The first version filed the street under the **name**, and the Guyana
Elections Commission is in the book twice — Kingston and West Canje. Both rows
got `fort street`. Fort Street is one of its Georgetown offices; the West
Canje row was a confident wrong answer about a building a hundred and fifty
miles away, produced by the very gate written to stop that.

Keying by **name-and-place** fixed it and took **16 rows** of copied street
off the book. It also dissolved the "claims more than one street" refusal from
5 to 0, because that conflict was never real — the Kingdom Hall on Cow Dam and
the Kingdom Hall on Norton Street are two halls, and each is right about its
own row. What remains refused is two buildings of one name *in one village*
that disagree, which is Guyana Power and Light on Main Street and Middle
Street, both Cummingsburg: that row cannot say which.

#### Measured

| | |
|---|---|
| names carrying a street | **190** |
| rows carrying one | **195** |
| of those, recovered from a bare name | 6 |
| and from a joined-on village | 6 |
| refused | 36 |
| the rest of the book | 1,080 rows with no street |
| `streets.csv` | **byte-for-byte identical** |
| every other cell of `landmarks.csv` | unchanged |

**There is no 399.** That figure, which is what this work was asked for, came
from an earlier survey of mine and counted tagged *features* across every file
in the cache — before any gate, and including supplementary cache files the
importer's per-tile loop never reads. Gated, and counting names rather than
rows, it is 190. About one name in seven.

#### Where it shows, and where it does not

The driver's card, on the same line as the name: *"this is **Saint Stanislaus
College** itself, on Brickdam Street:"*. A clause rather than a line of its
own, because this card already learned that lesson — a warning underneath
printed twice and meant nothing on the drop-off. Where the map never said, the
line reads exactly as it did before the column existed, because **a blank must
never read as a missing field**.

#### St Joseph's still has no street

The map carries no `addr:street` for it. That is the honest answer, and it is
the one the coordinate method would have filled in with Young Street.

#### A street written without its street word

Six ministries give their address as plain **Brickdam**, which is what
everybody in Georgetown calls that road. `dam` *is* in the street-word list;
`\bdam\b` simply cannot see one glued inside a single word, so
`streetKey('Brickdam')` returned nothing and the gate refused all six.

**The street book was not at fault and needed no row**, which is the
correction to what this section first said. The map names the road `Brickdam
Street` on all of its segments and the book holds exactly that. What was
missing is that the gate never asked the **bare-name question** — the one this
project already asks of the live index in `streetsFromBareName`, whose own
comment names Brickdam as the case it was written for.

So the gate now asks it too: *does the book hold this name plus one street
word?* Six recovered —

| tagged | reaches |
|---|---|
| `Brickdam` ×5 | `brickdam street` |
| `Belle West` | `belle west road` |

**It is not a suffix rule**, and that distinction is the whole safety of it. A
rule matching `dam` glued to the end of a word was weighed on this project
before and rejected: of 1,554 road names in the cache only 4 end in a street
word glued on, and such a rule puts **Amsterdam, Springfield and Palace** at
risk for nothing. The question asked instead runs the other way — the name
plus a street word has to *be a street the map recorded* — so `amsterdam`
reaches something only if `amsterdam street` exists, in which case reaching it
is right.

The rule takes **exactly one** street or nothing, because `10th` opens onto
`10th avenue` and `10th street` and is no answer for a column holding one
street. Worth being plain about: no bare name in today's data opens onto two,
so loosening that guard changes nothing right now. It is a guard against the
next map refresh, not something the present data exercises.

#### A street the map spelled wrong

**The shop already had this rule and the gate was not asking it** — which is
the Brickdam fault a second time, in the same function, a day later.
`nearestKnownStreet` has forgiven a passenger's misspelled street since long
before this column existed: a letter of slack per seven, measured on the name
alone, the street-type word required to match, numbered streets never guessed
at. The map's `addr:street` tag is free text somebody typed and is wrong in
exactly the same ways. The gate refused all of it.

**I had argued for that refusal in this very file**, and the argument was
wrong. It said a near-spelling match "would also be the confident-wrong-answer
fault in a new place, so the misspelling is dropped and counted rather than
guessed at". The worry is right and the conclusion is not: the shop forgives
that same misspelling from a passenger, so refusing it in the importer did not
avoid a risk — it only made the two halves disagree about one question.

So the decision moved to `nearestByName` in `src/street-memory.ts` and the
live lookup and the importer both read it. It could not simply be called: the
live one reads `street_areas`, a table the shop fills at boot from the file
the importer is in the middle of writing. The exact and sound-alike hits stay
in `repo.ts` where the index is — those are plumbing. The judgment is not, and
now there is one copy of it.

**Not a second, looser allowance invented for the map.** That was the obvious
shortcut and it is the thing to avoid: the importer and the shop answering
the same question differently is the fault being fixed, not the fix.

| tagged | reaches |
|---|---|
| `Pincess Elizabeth Road` ×3 | `princess elizabeth road` |
| `Joseph Pollydore Street` | `joseph polleydore street` |
| `Wolford Ave` | `woolford avenue` |
| `collings wood ave` | `collinswood avenue` |

#### The refusals are the better evidence

| tagged | why it is refused |
|---|---|
| `Parro Street` | five letters, under the short-name floor |
| `Cow Dam` | three |
| `Goodrick street`, `Jordon Road` | the book holds no near spelling, under any allowance |

`Parro` is the one worth having refused: `barr`, `paris`, `park` and `perry
street` are all within two letters of it, so that floor is doing real work
rather than sitting there. The floor is measured on the **sound-alike** form,
not the spelling, and that is stricter than it looks — `parrot` collapses to
`parot`, five letters, so even the real street `parrot drive` is below it.
That is correct: `nearestByName` is the NEAR step, and the exact and
sound-alike hits belong to the caller. The first version of the check on this
asserted the opposite and failed, which is how the distinction got written
down.

**And the street word still has to agree**, which is the guard that keeps a
misspelling from crossing between two real streets:

```
regant street             ->  regent street
regant road               ->  regent road
pincess elizabeth road    ->  princess elizabeth road
pincess elizabeth street  ->  nothing, though `princess street` is in the book
``` And `Goodrick` and `Jordon` are the honest answer
about themselves — **they are not misspellings of streets the book has**,
which corrects something this file said when it listed ten misspellings "each
a real street the book holds". Four names are. The rest are streets the book
simply does not hold, under any spelling.

#### One looseness at a time

The gate now asks four questions, loosest last:

```
the key as written        ->  exact row in the book
the bare name            ->  name + one street word, exactly one
the name less its village ->  tail must BE a place, head must BE a street
the name misspelled      ->  nearestByName, the shop's own rule
```

The spelling allowance is asked of the claim **as written** and never of the
head the village rule produced. Two loosenesses stacked leave no way to tell
which one went wrong, and this project has already paid for that lesson once:
the first version of the village rule reached `south road` through six words
that were never a place, and was caught by reading the recovered rows rather
than by any test.

#### Measured

```
names carrying a street     190 -> 196
rows                        195 -> 201
refused, not in the book     26 -> 20
data/streets.csv            unchanged
every other cell of landmarks.csv   unchanged - six rows gained a street,
                                    nothing else moved
```

**An independent confirmation nobody asked for.** All four recovered streets
sit in the landmark's **own village** in the street book — Nandy Park,
Georgetown, West Canje, Thomas Lands — and that is a test the gate
deliberately does *not* make, because making it would throw away 29 correct
streets elsewhere (Skeldon Public Hospital really is on Public Road, and the
book holds `public road` in the three places it has walked). Four for four by
a check that was not applied is worth more than four for four by one that was.

**Proven by sabotage.** Replacing the spelling step with `''` and
regenerating puts the book back to exactly 190 names on 195 rows with 26
refusals, and fails **nine** checks — the two counts, the six recoveries by
name, and the ordering check that the spelling is asked last.

#### `Woldford Ave` stays refused, deliberately

`woldford` is two edits from `woolford` on an eight-letter word, and the
allowance gives one letter per seven. Widening it to catch this one row means
loosening the rule that decides where a chauffeur drives, for a row on a
driver's card. The row keeps its pin and its ward; it just has no street
printed on it.

### A ward the map gives a street is not always a ward it runs through

Patrice, 2026-12-04: *"Brickdam is not in Bourda it is only in Werk-en-Rust."*

That closed a disagreement this manual had already written down and left
standing. The two spellings of the same road named two different wards:

| said | answered | now |
|---|---|---|
| `brickdam` | Werk-en-Rust | Werk-en-Rust |
| `brickdam street` | **Bourda** | Werk-en-Rust |

#### Why the map said Bourda, honestly

`data/streets.csv` is generated, and every row of it is a measurement. For
each segment of a road the importer takes **the nearest priced marker within
that marker's own reach**, and the same street turns up once per segment, so
a long road comes out in several wards. Regent Street really does run through
Lacytown, Stabroek and Bourda, and that is the rule working.

A marker is a **point** and a ward is an **area**. Brickdam has 20 segments;
the eastern end of it sits nearer the Bourda marker than the Werk-en-Rust
one, so Bourda appeared beside Werk-en-Rust. The row was never a bug — it was
an accurate answer to a question about two points, read as an answer about
where a road is.

**Nothing in the importer can separate that from Regent Street.** There is no
measurement available to it that distinguishes a road genuinely crossing a
ward boundary from a road whose end happens to be nearer the wrong marker.
Local knowledge separates them, and that is the only thing that can.

#### So the shop says which, in `data/streets-by-hand.csv`

```
street,wards,why
brickdam street,Werk-en-Rust,"Patrice, 2026-12-04: Brickdam is not in Bourda. ..."
```

**It can only narrow, never add.** A row lists the wards a street is in, and
every other ward the map gave that street is dropped. A ward named in the file
that the map never gave is **reported and ignored**, not written — because
`km_from_marker` is a measured distance and there would be nothing behind an
invented row. The shop picks among the map's answers; the map still supplies
the figure. If a row names no ward the map gave at all, the street is left
exactly as the map had it, because obeying it would delete the street from the
book and a passenger who types it would then get **nothing** — a worse answer
than a ward the shop disagrees with.

**Narrowing rather than an exclusion list**, and that choice is about the next
`npm run streets`. A row saying *not Bourda* lets a refreshed cache quietly
add Stabroek; a row saying *Werk-en-Rust* does not. The correction is about
the road, so it is written as what the road **is** — not as the one wrong
answer that happened to come up today.

**A row that matches nothing is a warning on every run.** A correction the map
has stopped needing is a claim about the map that is no longer true, and a
file full of those is a story rather than a record.

#### Measured

```
data/streets.csv       2,104 -> 2,103 street-and-place pairs
                       exactly one line gone: brickdam street,Bourda,0.28
streets in >1 ward       314 -> 313
data/landmarks.csv     byte-for-byte identical
```

The landmark book does not move because the `addr:street` gate asks whether
the book holds a street **name**, not whether it holds that street in that
ward — a distinction measured when the column was added, and the reason the
seven landmarks standing on Brickdam Street keep it.

#### The correction cost no money, which is why a sentence was enough

Both wards are **$500** from Georgetown, so no fare ever turned on which one
the book named. What turned on it was what a driver reads: two ward names for
one road. That is also why this did not need the heavily-measured
`onlyOneFare` machinery touched — with one ward in the book there is nothing
left for it to settle.

#### The silent failure this guards

Nothing at run time reads `data/streets-by-hand.csv`; the importer applies it
and the effect lives in generated data. So the way it breaks is somebody
adding a row and not running `npm run streets` — the correction sits there
looking applied, the book still says Bourda, and no error is raised anywhere.
The suite therefore reads **both files** and insists they agree, row by row,
and requires every row to carry its `why`: a ward dropped with no reason
written down cannot be told from a typo, and nobody can later decide whether
to trust it or a map refresh.

**And the rule is in its own module so it can be handed rows.** `streets.ts`
is a script with top-level await that fetches from Overpass on a cache miss,
so the suite cannot run it — and a rule nothing can call is a rule nothing
checks. The first version of these checks grepped `src/streets.ts` for the
warning strings, which proves a message exists and nothing whatever about
when it is printed. `narrowWards` now lives in `src/street-wards.ts`, and the
suite exercises the cases the real file does not reach:

```
corrects a street, leaves another alone      -> drops Bourda only, silent
names a ward the map never gave              -> reported, not added;
                                                the mapped ward still dropped
names no mapped ward at all                  -> changes nothing, reports why
names a street the map no longer holds       -> reported, changes nothing
agrees with the map already                  -> silent
```

The last one matters as much as the rest: the quiet case has to stay quiet,
or the warnings stop being read.

**Proven by sabotage.** Deleting `data/streets-by-hand.csv` and regenerating
puts `brickdam street,Bourda` back and fails three checks — the file is
missing, the Brickdam row is missing, and the book names two wards.

### The card that cannot be taken back

Asked after the pickup fix: when a passenger changes the trip before a
chauffeur has taken it, can the base delete the old card and replace it?

**No, and it does not need to.** WhatsApp has no edit and no delete for a
message a business has sent, so the card stays in that chat for good. It is
the same constraint the buttons live under: *a reply button is spent the
moment it is tapped — the message keeps its words and loses its buttons.*

**And the data was never wrong.** The acceptance path re-reads the order:

```
staff.ts   if (!taken) repo.assignDriver(order.orderNo, phone);
staff.ts   const fresh = repo.findOrder(order.orderNo) ?? order;
```

So whoever taps even a ten-minute-old card is assigned the trip **as it
stands** — the new destination, the new fare. Nothing is corrupted.

**What was wrong is consent.** A driver accepts on the strength of what they
can see. If the destination went from Grove to Moleson Creek, somebody taps
expecting a short run and is handed a hundred and ninety kilometres. And
nobody already holding a card was told: `change_destination` with no driver
assigned rewrote the trip and returned.

**The base could not even have told them.** `offerNearestFirst` kept its
`told` set in a variable that lived for the length of one call, so the moment
it returned nothing knew who was holding a card. That is the missing fact, and
`job_offers` is it — one row per card that actually arrived, with the pickup
and destination **as offered**. Stored as words rather than as a pointer to
the order, because the question asked later is *"is this different from what
they agreed to look at"*, and that cannot be asked of a row since rewritten.

So three things happen now when a trip moves before anybody takes it:

| | |
|---|---|
| The same people are reached again | a short notice naming what changed, then the job card afresh — the old card stays, but the **newest** thing in the chat is the job |
| Somebody who taps an old card is told | `⚠️ This changed after it was offered — the destination was *Grove*.` on the acceptance card, before they set off rather than after |
| A job already taken is not re-offered | whoever has it is the only one who needs telling, and they are told directly |

`job_offers` joins the trading wipe, or a re-offer after a reset would write
to a driver about an order number that no longer exists.

### The pickup can move now

**It could not, at all.** `orders.pickup_address` was written by the `INSERT`
that created the trip and had **no `UPDATE` anywhere** in `repo.ts`. The
destination had `changeTaxiDestination`; the pickup had no equivalent, and
`change_destination` said so in its own description — *"this does NOT move the
pickup, call `request_staff_help`"*.

Which is a queue with nobody reading it at a shop with no staff number set.

**What the passenger saw was worse than a refusal.** The agent has manners
even where it has no tool, so a passenger who said they were standing
somewhere else was answered *"Campbellville, got it"* — and the trip kept the
address it was booked with. The chauffeur's offer and job card both read the
first one, the car went there, and the passenger stood somewhere else
believing it was settled. Reported from the live base.

`change_pickup` is the other half of `change_destination` and works the same
way: the first call returns the new fare, the second with `confirmed` makes
the change. **A fare is built from both ends**, so moving the pickup re-prices
the trip — that is why it is two calls and not one.

| When | What happens |
|---|---|
| Nobody has taken the job | the trip is rewritten; **whoever accepts reads it as it stands**, which was the whole bug |
| A chauffeur is driving to the old kerb | rewritten and the chauffeur **told at once**, ending in their job card |
| The passenger is already in the car | **refused** — see below |

**Told, not asked, and that is the opposite of a destination change.** A
destination is a request about where the trip ENDS and a driver may have a
reason they cannot go there, so it is put to them and nothing moves until
they tap. A pickup is not a request: it is where the passenger *is*. They are
the only person who knows, the car has not reached them, and there is nothing
about a fact to agree to. What a chauffeur can still do is decline the trip —
`Passenger cancelled` is on the card under the message, as it is on every card
while a car is on its way to a kerb.

**And once somebody is in the car it is refused.** Where a passenger was
collected from is then a fact rather than a plan, and somebody disputing it is
a conversation about the fare — a person's job, not a quiet rewrite of the
record.

**The exact spot goes with the address.** A pickup pin is the doorstep for the
OLD village; keeping it would send the car to a house in a place the passenger
has left, which is the same mistake in a smaller radius.

### A trunk and a stretch are different questions

One field was answering two, and about thirty-five places in the shop were
asking it the wrong one. **Both answers were already in the tariff.** Nothing
had to be added; the columns only had to be read for what they are.

| From | Field | Means | Berbice says | Linden says |
|---|---|---|---|---|
| The section heading | `corridor` — **the trunk** | which road out of Georgetown a fare is measured along | `East Coast Demerara` | `East Bank Demerara` |
| The band | `zone` → **`stretch`** | where somebody actually is | `West Coast Berbice`, `Corentyne`, `New Amsterdam and Canje` | `Linden` |

**The trunk labels were never wrong.** Berbice does run out along the East
Coast road and Linden does run up the East Bank road, and that is exactly
what `sharedTrunk` needs: two places on one trunk cost the difference between
them, two on different trunks cost the sum through town. Linden to Diamond is
**$9,000 differenced** and would be **$12,600 added**. Reading those labels as
geography is what was wrong, and this manual said so for a while.

`stretch` is the band with any `near` or `far` taken off — `West Coast Berbice
near` and `West Coast Berbice` are one stretch priced in two halves. Three
bands are catch-alls rather than roads and are mapped by hand: Mahaicony's
`Outer` is the far East Coast, Madewini's `Highway` is the Soesdyke–Linden
road, and `Greater Georgetown` is the city. **Five trunks, ten stretches:**

| Stretch | Places |
|---|---|
| Corentyne | 101 |
| Georgetown | 62 |
| West Coast Berbice | 61 |
| East Coast | 52 |
| East Bank | 33 |
| New Amsterdam and Canje | 32 |
| West Coast | 26 |
| Linden | 24 |
| West Bank | 22 |
| Linden Highway | 7 |

**What it fixes, today:**

- **`where-is` was telling customers the wrong place.** Somebody in Berbice
  was told they were *"on the East Coast Demerara"* — a hundred kilometres
  from where they stood. Now: *"on the West Coast Berbice"*.
- **The destination picker is navigable.** One heading reading `East Coast
  Demerara` held the whole of Berbice, about a hundred and ninety places,
  offered four at a time. Now it reads East Coast, West Coast Berbice, New
  Amsterdam and Canje, Corentyne.
- **The city knows itself.** `inGeorgetown` in the street importer is read
  off the stretch, so `Greater Georgetown` counts as the city and gets the
  600-metre reach rather than the coast's three kilometres.

**And one thing it nearly broke, which is the lesson.** `return-leg.ts` works
out the drive home, and it was reading the corridor to ask *"are these two
places on one road?"* — so I moved it to the stretch with the rest. That is
the same arithmetic as a fare: New Amsterdam and Corriverton are different
stretches, so the car was routed home through Georgetown and back out, and
the drive between them went from **156 minutes to 266**. The suite caught it
on the next run.

The rule that came out of it, worth applying to anything else that reads
either field: **where somebody IS is the stretch; which road their distance
is measured along is the trunk.** A question about words gets the stretch. A
question about arithmetic gets the trunk.

`trunks()` and `placesOnTrunk()` exist for the second kind, and the suite's
own tariff checks use them — what they test is the arithmetic of a fare and
the names a road carries, which is the trunk's job.

**And the second circle of a dispatch offer is a stretch now.** A job goes out
nearest first and widens on a timer — the band, then the road, then everybody —
and the middle one was reading the trunk. The trunk is not a place:

- Berbice is **all one trunk**, because that is the road its fares are measured
  along. So the second circle round a job in Corriverton held every village
  from Georgetown to Moleson Creek — a hundred and ninety of them across a
  hundred and eighty kilometres.
- Linden's trunk is the **East Bank**. So the second circle round a Linden job
  was every driver on the East Bank, which means Georgetown, a hundred
  kilometres away and up a different road.

Now Corriverton widens to the **Corentyne**, Linden to **Linden**, and Kuru
Kururu to the **Linden Highway** rather than to the East Bank it continues.
A Linden job and a Georgetown driver share no circle at all — and the fare
between them has not moved a dollar, because that still reads the trunk.

This is what the taxi base was waiting for. A base made the Linden chauffeurs
first in the queue; the stretch makes the queue itself local.

### Eight of them are closed

The first group of the thirty-four, and the one that held all the big money.
Each was a **live mispricing** rather than a missing village: the tariff had
the name and a fare, so a passenger at the other place was quoted it.

| Standing at | Was quoted | Now |
|---|---|---|
| Java, West Coast | **$14,600** — the Corentyne Java, 136 km off | `Java West Coast` **$3,500** |
| Resource, West Bank | **$12,400** — 113 km off | `Resource West Bank` **$3,000** |
| Voorburg, Linden highway | **$10,900** — the Canje one, 88 km off | `Voorburg East Bank` **$2,800** |
| Hermitage, Linden highway | **$10,800** — the Canje one, 91 km off | `Hermitage East Bank` **$2,200** |
| Retrieve, West Coast Berbice | **$10,800** — the Linden ward, 82 km off | priced by the leg |
| Rising Sun, Canje | $15,100 | priced by the leg |
| Union, West Coast | $8,000 | `Union West Coast` **$3,000** |
| Sans Souci, West Coast | $6,200 | `Sans Souci West Coast` **$3,500** |

**Adding the second instance fixes nothing on its own**, which is the part
worth understanding. A bare `Hermitage` matches the existing row *exactly*,
and an exact name wins before any spelling or stretch is considered. Both
halves have to be qualified — and then a bare name is a question with the two
answers offered as buttons, exactly as `Golden Grove` has been for a while.

**The hole in the generator's own rule.** `berbice` gives a village the bare
name unless the HAND-WRITTEN tariff has taken it. When both places are
generated, or the other one is somewhere this leg never looks, nothing claims
the bare name and the first village along takes it. The second is then priced
correctly and named for somewhere else — or worse, a passenger at the second
types the bare name, matches the first, and is quoted its fare.

So two scripts had to agree. `MEANS_TWO_PLACES` in `berbice.ts` forces the
stretch onto the generated row; `ALSO_TWO_PLACES` in `road-distances.mjs`
makes sure that qualified name has been measured first, from its own
coordinates. **Both are written out by hand**, for the reason the second one
already gives: two rounds of spotting repeats by rule produced two hundred and
forty names like *"Albion Canje"* for villages that are not ambiguous at all.

Each hand-written fare is the fare of the nearest already-priced village —
half a kilometre to three and a half away, on the same stretch — which is how
the hand-written half of the tariff has always banded.

**`Retrieve` was simpler than the rest**, because it was ours. The Linden ward
added earlier the same day is a `byHand` name the leg carries verbatim, so it
is qualified directly as `Retrieve Linden` rather than through the repeats
list.

**Hopetown fell out of this group.** It has no priced neighbour within five
kilometres either — the one it found was a `Sisters` nine kilometres off, and
there are two Sisters, one West Bank and one Berbice. It joins the group that
needs a survey, making that five.

### The names that mean two places

```powershell
node scripts/splits.mjs
```

**34 of them, and they are live mispricings rather than missing villages.**
The tariff has the name and a fare for it, so a customer standing at the
*other* place is quoted that fare — confidently, with nothing in the exchange
to show it. Both directions:

| Standing at | Quoted | Because the tariff's one is |
|---|---|---|
| Hermitage, Linden highway (19 km out) | **$10,800** | the Hermitage in Canje, 91 km away |
| Java, West Bank Demerara | **$14,600** | the Java on the Corentyne, 136 km away |
| Queenstown, West Coast Berbice | **$17,400** | Queenstown Corentyne, 58 km away |
| Kitty, Berbice (90 km out) | **$500** | Kitty in Georgetown, 94 km away |
| ~~Providence, West Coast Berbice~~ | ~~**$1,200**~~ — **fixed**, see below | the bare name now asks |

The last two are the shop's own money rather than the customer's.

**Adding the missing instance does not fix it**, which is the first thing to
understand. A bare `Hermitage` matches the existing row *exactly*, and an
exact name wins before any spelling or any corridor is considered. The fix is
to qualify BOTH, the way `Golden Grove East Coast` and `Golden Grove East
Bank` already are — and then a bare `Hermitage` is a question with the two
answers offered as buttons.

**The audit is committed and no names are proposed, and that is the finding.**
Qualifying a name means knowing which stretch of road the node is on, and
nothing in the shop can currently say:

- **The corridor column is wrong.** Every generated Berbice row reads `East
  Coast Demerara`, and every Linden row reads `East Bank Demerara`, because
  the corridor comes from the section heading the generator writes. Reading a
  stretch off it gives `Queenstown East Coast Demerara` for a village in West
  Coast Berbice.
- **The distance bands are already recorded as getting it wrong**, in this
  file: Canje once ran to 118 km and named the Corentyne Adventure *Adventure
  Canje*.
- **The survey tiles overlap.** Seven of the 34 sit inside two or three of
  them at once, so the tile cannot choose either.

And three pairs want one name between two villages — two Adventures, two
Hopetowns, two Bel Airs — a case the tariff has solved before only with a
number, as in `No. 69 Friendship`.

So the prerequisite is the corridor, and the corridor is doing two jobs at
once: `sharedTrunk` reads it as **pricing geometry** (same corridor means the
fare is a difference, different corridors mean a sum through Georgetown) while
dispatch and these names want it as **the stretch of road somebody is on**.
Linden shows the collision plainly — give it its own corridor and the fare
from Diamond becomes $12,600 added instead of $9,000 differenced. Splitting
those two meanings is what unblocks all of this, and it unblocks three things
at once: these 34 names, the second stage of a staged dispatch offer, and a
taxi base that is local rather than merely first in the queue.

**One real bug came out of the attempt.** Gathering "every tariff name that
starts with this one" is too loose: it collected `Mary's Hope Corentyne` for a
node called **Mary**, `Friends Retreat` for one called **Friends**, and `No. 41
Java` for one called **No. 41**. Those are different villages sharing a first
word, and it is the same fault as a word of an address standing in for the
address — one layer down, in code written to fix the first one. All three were
refused in the end for being tens of kilometres away, so nothing was
mispriced; but the refusal was luck. `familyFor` in `marker-name.ts` now
allows only a **stretch** to be added — the tariff's own vocabulary, read off
the names it already carries — and the street importer and the audit share
the one copy of that rule, because a rule about which village is which is not
a rule to have two of.

#### And then the one path that skipped all of it

`tariffNameFor` ended with a last resort for a node whose name has no family:

> *Nothing built on this name has a coordinate, so position cannot choose and
> there is nothing to be gained by refusing: answer as this always did, from
> the name alone.*

**The premise was wrong,** and it was wrong in the case that cost the most
money. `familyFor` finds nothing for `No. 79 or Kingston` — not because the
Kingstons are unplaced, but because the node carries a **compound** name and
no amount of stretch-matching makes a family out of two names joined by *or*.
So it fell to `findZone`, which read `Kingston` out of the words, answered
with the Georgetown ward, and returned it **unchecked**. Every guard in the
file was skipped by the one path that needed them most.

Forty cached place nodes were named that way, all of them from more than
twelve kilometres off:

```
No. 79 or Kingston        -> Kingston $500            154 km away
Herstelling New Scheme    -> New Scheme $17,200       147 km away
No. 44 or Good Hope       -> Good Hope $1,800         122 km away
Cove & John               -> John $12,600              91 km away
Burma                     -> Bourda $500               58 km away
Mora                      -> Dora $4,500               62 km away
Mahaica-Berbice Region    -> Mahaica $3,500            49 km away
```

The fallback now asks the same two questions the main path does. **One:** the
tariff has just read a village out of the compound, and *that* name has a
family even where the node's name does not — so `baseOf` takes the stretch
off it and the nearest member wins.

```
No. 79 or Kingston   at Skeldon      -> Kingston Corentyne   $17,400
No. 79 or Kingston   in Georgetown   -> Kingston                $500
No. 44 or Good Hope  at No. 44       -> Good Hope Corentyne  $14,800
```

**Two:** whatever it settles on must still *be* there. `Burma` is in
Mahaicony and the matcher reads Bourda out of it; `Mora` is not Dora;
`Mahaica-Berbice Region` is a region and not a village at all. Those are
refused, and their streets go to whichever village is genuinely nearest.

**Twenty-five landmarks were mispricing live.** Eight of them around Skeldon
market — the market itself, the national library, the Orealla stelling, four
churches and a nursery — quoted **$500** for a trip the tariff prices at
**$17,400**. Others erred the other way and lost the passenger instead:
`brilliant beginnings` quoted $17,200 for a trip worth $1,800.

```
skeldon market       Kingston   $500      ->  Kingston Corentyne  $17,400
orealla              Kingston   $500      ->  Kingston Corentyne  $17,400
hindu college        John    $12,600      ->  Cove and John        $3,000
brilliant beginnings New Scheme $17,200   ->  Farm                 $1,800
```

All twenty-five are gone, and refusing the forty bad markers cost **one
landmark row and eleven street rows** — nearly everything near them had
another marker within reach. `National Library` now **asks**, because the
book holds one in Georgetown and one on the Corentyne, which is the honest
answer and was the quiet $500 before.

#### And the same fault one layer up

`Kingston Mosque` and `Kingston Nursery School` are on the Corentyne and
still quoted $500 after all of the above, because `priceableEnd` consults the
tariff **before** the book, and the tariff reads `Kingston` straight out of
the name. That ordering is right 181 times in 196 — it is what rescues
`Malgre Tout Mosque` from a 70 km mis-filing — so it could not simply be
reversed. The question was where the exceptions begin, and that is
measurable. Of 202 landmarks where the two books disagree, against the
building's **own** coordinate:

```
   0-2 km   143   <- village boundaries. The tariff is right.
   2-5 km    22   <- mixed, and mostly the same fare either way
  5-10 km     6   <- equal, or the book
 10-20 km     9   <- the book, every one
 20-50 km     3   <- the book, every one
   50 km+    19   <- the book, every one
```

Above five kilometres there is no case the tariff wins, and the fault is the
same shape every time: **a word of the name matched a village.** `Aum Sai
Ram` became Rome. `Ministry of Tourism, Industry and Commerce` became
Industry. `Woodlands Hospital` in Cummingsburg became a Berbice village
81 km away.

So `NAME_FROM_ELSEWHERE_KM = 5`. Where the book holds the building *and* a
coordinate for it, *and* the village the tariff read is more than five
kilometres from that coordinate, the words contained a village name without
being in that village, and the book wins.

Five, and not higher, because the six between five and ten are Ogle and
Linden buildings that cost the same either way. **And not lower, because the
2–5 km band is mixed and the book can be the wrong one there:** `Four Points
by Sheraton` is on Main Street and the book files it under Agricola, 2.5 km
from its own pin. Below the line the tariff keeps the last word, which is
what it is owed for the 143.

Thirty-seven landmarks now price from the book; four of them cost the same
either way. The rest:

```
Kingston Mosque            Kingston $500      ->  Kingston Corentyne $17,400
Good Hope Health Centre    Good Hope $1,800   ->  Floyd Ward         $15,100
Springlands Bus Park       Springlands $17,300 -> Lacytown              $500
Linden Bus Park            Linden $10,800     ->  Werk-en-Rust          $500
Woodlands Hospital         Woodlands $9,100   ->  Cummingsburg          $500
Aum Sai Ram                Rome $1,000        ->  Windsor Forest      $3,200
Ministry of Tourism…       Industry $1,000    ->  Stabroek              $500
```

The bus parks are worth reading twice. **`Springlands Bus Park` is in
Georgetown** — it is where the Springlands bus leaves *from* — and it was
priced as a trip to the Corentyne, $17,300 for a $500 fare. Six of the
thirty-three are that mistake. It is the inverse of the Kingston one and the
same rule catches both, because both are settled by asking where the building
actually stands.

The rule needs a coordinate for the village the tariff *read*, and some
tariff names have none — `Grove` is one. With nothing to measure, nothing is
overturned.

### The border, and the wards of the city

```powershell
npm run streets
```

Two things came out of counting the map nodes the importer has no tariff name
for. It reports them per tile now, which is what made either visible.

**The importer had no border check.** The Corentyne tile runs east to −56.95,
past the river, so it was offering **Nieuw Nickerie** — a Surinamese town of
thirteen thousand — as a marker, along with Waldeck, Van Pettenpolder,
Corantijnpolder and five more. Nothing was mispriced, and only by luck: the
tariff has no name for any of them, so they were refused on that account.
They would have been the first thing priced by anybody working down the list
of unnamed nodes.

`coast-villages.mjs` had already learned this and says so in its own header —
*"South Drain is the Suriname side of the ferry and the river test let it
through, so the admin boundary itself now decides which country a place is
in."* The lesson never reached `streets.ts`. It now does the same thing from
the same `admin_level=2` ways: **13 nodes and ways left alone**, and 280
Surinamese street ways no longer considered at all.

**And seventeen wards the city has that the tariff did not.** Every one a
place node inside Georgetown, every one answering *"I do not know where that
is"*: Alexander Village, Atlantic Ville, Century Palm Gardens, Cummings Park,
Durban, Eccleston Gardens, Lahama Park, Laing Avenue, Lodge Housing Scheme,
Nando Gardens, New Haven, Newburg, Plantain Walk, Plastic City, Roxanne
Burnham Gardens, Stevedor & Postal Scheme and Yarrow Dam.

Georgetown is one flat fare, so none of them could ever have been mispriced —
this is about being understood, and about the street importer giving them the
**city reach of 600 metres** instead of the coast's three kilometres, which it
works out from the corridor on its own. **1,217 probes** over every address
the tariff already answered were run before and after: not one answer changed.

| | Before | After |
|---|---|---|
| Street-and-place rows | 2,056 | 2,065 |
| Mean distance to the marker | 0.462 km | **0.437 km** |
| Median | 0.320 km | **0.300 km** |
| Rows over 1 km from their marker | 184 | **170** |

120 rows moved onto the new wards and 111 off neighbours that had been
reaching across the city to claim them — Ruimveldt, Houston, Eccles and
Meadow Brook Gardens the biggest givers. Every measure improved, which is the
difference between this and the earlier run that had to be thrown away.

**What was left out is the more important half.** Sophia and Turkeyen are laid
out as `Section A`–`E` and `Block 6`–`14`, and those are the same hazard as a
bare number, which this tariff already refuses: *"Lot 4 Section C, Diamond"*
is a real address on the East Bank, and a Georgetown place called `Section C`
would turn it into a question about $1,300. Left out too: the Botanical
Gardens, Le Repentir Cemetery, the Industrial Estate, the Guysuco Estate
Compound and a single plot called Fay. A landmark is not an address, and
nobody lives in a cemetery.

**What the refusal list is for.** After both fixes it reads 118 on the
Corentyne, 126 in West Coast Berbice, 82 around New Amsterdam and Canje, 80 on
the East Bank, 65 on the West Bank and West Coast, 24 on the East Bank
Essequibo, 19 left in Georgetown and 10 on the East Coast. **37 of them are
names the tariff already holds somewhere else** — unfinished splits, the same
shape as `Hope West Coast Berbice` and `Bush Lot West Coast Berbice`, and the
cheapest work on the board. The rest are villages the tariff has never heard
of, and they cost nothing while unnamed: an unknown place asks rather than
guesses.

### The wards of Linden, and Christianburg

```powershell
node scripts/linden-wards.mjs
```

**Christianburg was not in the base at all.** One of the three townships
Linden is made of, and somebody there was told the base had no record of the
place. Linden arrived as nine names because the corridor survey reads **place
nodes**, and OpenStreetMap holds seven of them for the whole town — the wards
are not among them, and neither is Christianburg.

They are on the map, as two other kinds of evidence:

| Evidence | What it is | Wards placed from it |
|---|---|---|
| `admin_level=8` boundary | Linden's own constituencies, several wards to a boundary | Victory Valley, Half Mile, Silvertown, Green Valley, Wismar Housing Scheme, Washer Pond |
| Something named after it | a school, a clinic, a masjid, a house | Christianburg, Wismar Hill, One Mile, Retrieve, Kara Kara, Bamia, Watooka, Speightland |

A named feature wins and the boundary is the fallback, because a constituency
covering three wards is a much looser point than *One Mile Primary School*.
The evidence behind every row, and how far the furthest piece of it sits from
the figure written down, is in `data/linden-wards.csv`; the coordinates go to
`places-by-hand.csv` beside Wisroc and Blueberry Hill. **Fourteen wards, none
invented.**

**Two features were thrown out for being named after a ward and useless for
finding it**: the Bamia River, a stream several kilometres long, and the
Northeast Kara Kara Mine, a bauxite quarry. The middle of either is a point
nobody lives at, and averaging them in dragged both wards off by over two
kilometres.

**Nine names Linden knows and the map does not**: Richmond Hill, Canvas City,
Rainbow City, Winners Valley, Old England, Block 22, Fair's Rest, Lichfield
and the Industrial Area. No boundary, no school, no clinic, no node. They
answer *unknown* — which is the honest answer, and is no longer a wrong
village ninety kilometres away. They stay out until something on the map names
them, because a coordinate typed from memory is worse than a missing one: a
missing one asks.

**And a place in this file was located and never measured.** The wards arrived
with a coordinate each and came out of the pricer as *"not priced, with no
measured road distance"* — `places-by-hand.csv` was being read for coordinates
and not for names, so nothing ever put them on the list of places to measure.
That is the same loop Treumeit went round twice, with the file changed.
Nothing puts a place in that file except the intention to charge a fare to it.

### The town has a ceiling now

The flat $10,800 was `upTo: 999`, so it also covered the river road south out
of Wismar. The wards run from **Bamia at 95 road km** to **Wismar Housing
Scheme at 114.5**, every one of them within a few kilometres of the town's own
107.4 — but **Three Friends is 119.7**, and carried on the town's price that is
twelve kilometres driven for nothing, $1,200 of somebody's fuel at the $100 a
kilometre everything else here is priced at.

So the flat band stops at **117 km**, as near the middle of that gap as its two
ends allow: 2.5 km above the furthest ward and 2.7 km below Three Friends. Past
it a place pays for its own distance, as on every other leg.

**It was 115 first, and that was wrong by the width of the margin it left.**
The furthest ward is not Washer Pond at 111.1 but Wismar Housing Scheme at
114.5 — six hundred metres under the edge. And that one is the loosest
coordinate of the sixteen: the only ward whose point comes from the middle of a
constituency naming three of them, so the likeliest to move when the map
improves. A band edge should not sit inside the error of the measurement that
decides which side of it a place falls on.

**A reach measured for it, which is neither the city's nor the coast's.**
Georgetown's wards sit 370 m apart and get 600 m; coast villages are strung
along a road and get 3 km. Linden is neither: **MacKenzie and Wismar are 510
metres apart** with the Linden marker between them, and Amelia's Ward is
nearly four kilometres off. At 600 m only 77 of the town's 157 named roads
were caught at all, and 41 survived; at **1.5 km**, 65 do.

**A street going to the nearest of three markers half a kilometre apart will
sometimes get the neighbouring ward, and here that costs nothing** — the
whole town is one price, so there is no figure to be wrong about, and a
chauffeur navigates by the street name and the pin rather than by the ward.
In Georgetown the same slack cost $800 between two Golden Groves, which is
why that one stays tight.

Some names repeat across the river, as they do in any town: **Danjou Road**
and **Bucktown Road** are in both Wismar and Linden, **Sun Flower Street**
in Linden and **Sunflower Street** in Wismar, and 1st, 2nd and 3rd Street in
MacKenzie against 1st, 2nd and 3rd Alley in Wismar. All one price, so the
base does not have to ask.

### A street named after a village is still a street

Found while placing Wisroc: **Wismar Street was being thrown away because
Wismar is a place.**

The rule read *"a village the tariff already knows is not a street worth
remembering"*, and it refused any name the tariff could find a place
**inside**. The tariff finds places inside a great many street names:

| Thrown away | Refused as |
|---|---|
| Mocha Road | Mocha |
| Providence Road | Providence |
| Eccles Road | Eccles |
| Diamond Sea Dam | Diamond |
| Wismar Street | Wismar |
| Temple Street | *"Tempie"* |
| Perry Street | *"Perth"* |
| Cross Street | *"Ross"* |

The last three are the matcher reaching — it forgives a letter per seven,
and it was being asked whether a street name was a village. **147 real
street names, about one in ten of the index, dropped for being named after
somewhere.** The index went from 1,328 pairs to 1,475 when it stopped.

**The rule was never needed for the case it describes.** A bare village name
cannot get that far: a street-type word is required first, and "Kitty" has
none. What it does still catch is a village whose own name carries a road
type — the tariff has a place called **New Scheme** — and for that an exact
match is enough. So `New Scheme` is still not a street, and `Diamond New
Scheme` is.

It was never a Berbice problem; tripling the tariff only made it visible.

### Where the villages came from

Not from memory. The tariff says of itself *"WRITTEN FROM GENERAL KNOWLEDGE,
NOT FROM A SURVEY. Expect missing villages"*; the Berbice rows are the only
part of it with a source behind them.

```powershell
npm run coast
```

308 settlements within 2.5 km of the through road, Guyana only, ordered by
distance from Georgetown — `data/coast-to-moleson-creek.csv`. Four things it
had to be taught, each of which it got wrong first:

- **Moleson Creek sits at latitude 5.788** and the first boxes stopped at
  5.80. The named destination of the whole exercise was a tenth of a degree
  outside the question being asked.
- **The boxes reach across the Corentyne.** Nieuw Nickerie, Europolder and
  eleven others came back as places a car could be sent. Excluding them by
  the river was not enough — it let **South Drain** through, which is the
  Suriname side of the same ferry — so the national boundary decides.
- **The last kilometres to the ferry are tagged tertiary**, so Crabwood
  Creek and Moleson Creek were dropped as "off the road". Tertiary counts
  now, but only south of latitude 6.0: it reaches every corner of Georgetown
  otherwise, which took the list from 300 to 468.
- **Ordering by longitude broke at the end.** Every kilometre from
  Georgetown to Springlands is a kilometre further east, then the road turns
  south-west up the river — so Moleson Creek is *west* of Crabwood Creek
  while being further along.

### A village is not named after the kind of thing standing in it

Reported from the live base as a question about a bank:

```
Customer ▸ Republic Bank
◂ *Republic Park* — got it.
```

Republic Park is a real priced Georgetown village. This was not a refusal with
a fare missing; it was a **confident wrong answer with a fare on it and a car
going to it.**

Here is exactly why, with nothing hidden:

```
typed    "republic bank"   -> soundalike  "republik bank"
village  "Republic Park"   -> soundalike  "republik park"

allowance for "Republic Park" : 2 letters   (one per word, floored)
edit distance between them    : 2           (b->p, n->r)
                                2 <= 2, so it matched
```

`republic` and `Republic` fold to the same letters and cost **nothing**. The
entire budget of two was spent turning `bank` into `park` — so the one word
that differed was also the one word that should have disqualified it.

**This is the third time that shape has appeared**, and the file already
records the other two. `allowance` was made per-word because *"Meadow Bank"*
got three letters over the whole string and answered to *"Diamond, East Bank"*,
all three spent turning `east` into `meadow` with `bank` doing the work. And
the near-match branch already refuses a match when what is **left over** could
name somewhere, which is what stopped *Canvas City* being booked to Kitty.

Neither could catch this one. Per-word slack still allows two, and there was
nothing left over to inspect: the matched window **was** the whole message.

**So the rule now reads the window as well as the leftover.** A village does
not need `bank`, `market`, `school` or `post office` in its name to be
recognised, so a near match that had to swallow one of those words to reach
the village is not a misspelling — it is a different thing with a similar
sound. The two guards are a pair:

| guard | reads | catches |
|---|---|---|
| `rest.some(namesSomething)` | what was **left over** | *Canvas City* → Kitty |
| the kind-word test | what was **consumed** | *Republic Bank* → Republic Park |

Sixteen of the 440 priced places hold one of those words in their own name —
New Amsterdam, Meadow Bank, Hermitage East Bank, Eccles New Scheme, New Hope
and the rest — so the test compares against **the matched village's own
words**, not against the list outright. None of them moves.

#### The obvious version of this rule is ruinous, and it was measured first

Testing the kind-word anywhere in the **message** rather than inside the
matched window looks like the same idea and is not. Over 8,800 typed addresses
— all 440 places, correctly spelled and with one letter changed, across ten
address shapes:

| | |
|---|---|
| refused by that rule | 1,294 |
| the tariff was wrong, so it helped | **13** |
| the tariff was right and no book put it back | **1,281** |

One letter wrong in a village with the word `market` beside it, and the match
dies:

```
Alexandel Village market    was Alexander Village  -> nothing
New Alexandel Village       was Alexander Village  -> nothing
Atlantie Ville gas station  was Atlantic Ville     -> nothing
```

A hundred-to-one bad trade, and the thing that separates the 13 from the 1,281
is **where the kind-word sits**. In every gain it was inside the match; in
every loss it was leftover context. That is the measurement that produced the
rule above rather than this one.

**The window version, same 8,800 addresses:**

| | before | after |
|---|---|---|
| the 440 places found by their own name | 440 | 440 |
| addresses answered **correctly** | 6,772 | **6,781** |
| addresses answered a **wrong** village | 142 | **133** |
| addresses answered nothing | 1,886 | **1,882** |
| landmark names the book disputes | 232 | **229** |

Not one count worse. The nothings **fall**, which looks wrong for a rule that
refuses things: declining a bad candidate lets a correct one win the sort
instead, so *"Bel Air market"* stops answering Bel Air **Park** and starts
answering Bel Air.

**Four misreads survive it**, and deliberately: `aum sai ram` → Rome,
`jos el` → Ross, `rose ann fun park` → Rose Hall, `rosignal bus park` →
Rosignol. The words that would catch them — `park`, `bus`, `city`, `national`,
`primary` — were tried and rejected, because they also catch eleven real
institutions: Bank of Guyana, University of Guyana, Guyana National Stadium,
the East Bank and West Bank bus parks. The list is in `kind-words.ts` with
that reasoning beside it.

**One copy of the list.** It lived in `landmark-memory.ts`, where
`namesOnlyItsKind` asks whether a name is *nothing but* these words; `zones.ts`
needs the same list to ask whether one sits *inside a window*, and cannot
import from it — `landmark-memory` imports `findZone` and the two would turn in
a circle. So it moved to `kind-words.ts` and both read it. A second copy is
what `SHORT_FOR` exists to prevent: `streetKey` expanded `st` while
`isStreetTypeWord` had never heard of it, and 839 of 903 streets went
unfindable.

#### And twelve branches that now have names of their own

The bank is also why the map holds **16 features called nothing but "Republic
Bank"**, all refused together by the rule that drops a name meaning more than
three places. That refusal is right: a passenger who types two words the shop
can read fourteen ways has not named a place, and three reply buttons cannot
ask between fourteen.

What was wrong is that each branch *is* a particular place and none of them had
a particular name. `data/landmarks-by-hand.csv` now gives twelve of them one,
each with its village written out:

```
Republic Bank Robb Street            Robbstown
Republic Bank Cummingsburg           Cummingsburg
Republic Bank Lacytown               Lacytown
Republic Bank ATM East La Penitence  East La Penitence
Republic Bank Vreed-en-Hoop          Vreed-en-Hoop
Republic Bank Diamond                Diamond
Republic Bank Triumph                Triumph
Republic Bank MacKenzie              MacKenzie
Republic Bank Strand Road            New Amsterdam
Republic Bank D'Edward               D'Edward
Republic Bank Rose Hall              Rose Hall
Republic Bank Corriverton            Corriverton
```

Twelve and not sixteen, and each absence has a reason on its own line in that
file: **two are in Suriname** (`addr:country=SR`, 79 Gouverneurstraat, Nieuw
Nickerie — a node and a building for one branch, 16.8 km from anywhere priced
in Guyana, which is why they measured as Dukestown); **one is already in the
book** (`republic bank old building` → Rosignol, whose name was particular and
so was never refused); **two are one branch mapped twice**, 187 m apart on the
East Coast, one carrying `addr:city=Triumph` and the other carrying nothing, so
only the addressed one is written down.

One of the twelve does not take the nearest marker. Strand Road's nearest is
**Smythstown at 0.32 km** and New Amsterdam is **0.55 km**, but the address
says New Amsterdam and so does anybody speaking. **No fare moves** — the two
are the same figure to Georgetown ($11,100), Rose Hall ($1,600), Corriverton
($6,700) and Canje ($700), and that was checked rather than assumed.

End to end, the three changes of this week together:

```
Customer ▸ Republic Bank
◂ 🚕 I don't know *Republic Bank*. Did you mean one of these?

Customer ▸ Republic Bank Robb Street
◂ *Republic Bank Robb Street* — the one in *Robbstown*?
     [Robbstown] [Somewhere else]
```

The bare name says it does not know, which is the honest answer. The named
branch resolves — and it can only be asked as a **destination** because the
landmark book is opened for both ends now. The tariff has to stop claiming the
words, the book has to hold the branch, and the destination side has to be
allowed to look. Remove any one of the three and the bar, or the bank, is lost
again.

### A name fifteen buildings share is a question, not a refusal

Reported from the live base, the same bank as the passage above and the other
half of its fault:

```
Customer ▸ Republic Bank
◂ I don't know Republic Bank.
```

Thirteen villages in Guyana hold one. The landmark book held **fifteen names
beginning with those two words** — Republic Bank Robb Street, Republic Bank
Diamond, Republic Bank MacKenzie — and **not one name that was them**. So the
exact read found nothing, the street book has never driven to a bank, and the
family was unreachable through the only words anybody actually says. Nobody
types the full name off the sign.

The base now asks:

```
Customer ▸ Republic Bank
◂ *Republic Bank* — which one? It is in 13 places:

  Corriverton, Cummingsburg, D'Edward, Diamond, East La Penitence,
  Lacytown, MacKenzie, New Amsterdam, Robbstown, Rose Hall, Rosignol,
  Triumph, Vreed-en-Hoop

  Tap one below, or type the one you want.
  [ Corriverton ] [ Cummingsburg ] [ D'Edward ]
Customer ▸ Diamond
◂ Republic Bank, Diamond — …
```

#### The third book, asked last

`placesOfTheFamily` in `src/landmark-memory.ts` files every landmark name
under each run of words it **begins** with, so the words a passenger says can
find the full names that extend them. The taxi path asks three books in order
— the tariff, then the exact landmark and street reads, then the family — and
the family is last because it is the widest. It only ever runs where both
exact books have already said nothing.

The answer is a list of **villages**, not of building names, because the
village is what the tariff prices and what the existing tap and typed reply
already resolve. The thirteen are deduplicated: three Republic Banks stand in
Cummingsburg and that is one village's worth of question.

#### Four guards, and each of them a measurement

Of the **264** runs of words that two or more landmark names share, these keep
**46**:

| Guard | Refuses | Why |
| --- | --- | --- |
| Two words at least | 180 | One word is where the junk is. `guyana` begins 40 names, `saint` 39, `national` 11, `police` 6. "Which Guyana?" is not a question. |
| A whole phrase | 17 | A head ending in a joining word is half a name. `ministry of`, `our lady of`, `vreed en` are not offered as though somebody had finished saying them. |
| Not a kind of thing | 0 | The same `namesOnlyItsKind` rule the loader uses. Nothing is caught by it today; the day somebody adds Post Office Bartica and Post Office Charity, `post office` must not become a family. |
| Not a village | 41 | Anything the **tariff** has an opinion about belongs to the tariff. |

The last guard reads `!== 'unknown'`, not `=== 'found'`, and that is a
correction the test caught rather than a decision. The tariff has three
answers and the third is `ambiguous`: it prices **Golden Grove East Coast**
and **Golden Grove East Bank**, so a bare "Golden Grove" is a question the
tariff already knows how to ask, with the two right villages in it. The family
rule fired on it anyway and offered Golden Grove East Coast, Great Diamond,
Haslington and Nabaclis — three of them villages that merely hold a school
with Golden Grove in its name.

#### It cannot make an existing answer worse

That is the whole claim, and it is swept rather than asserted. Across all
**440 priced places** and all **1,208 landmark names**, not one is turned into
a family question; and of the 46 runs of words the rule does fire on, **not
one was answered by either book before**. A run of words that reaches a real
name is served by the exact read and never arrives here. The whole of what
this changes is a refusal becoming a question.

#### Sixteen families stand in one village

For those the reply is an answer rather than a list — "*High Commission* — the
one in *Kingston*?" — with **Somewhere else** beside it. Every high commission
in the country is in Kingston; both Saint Rose's are in Alberttown; Dr Balwant
Singh's is in Alberttown and nowhere else.

**Two of the sixteen are wrong, and are left in deliberately.** `north east`
and `belle west` are not names at all but the front half of a compound village
— North East La Penitence, the Belle West schools — and each now reads back one
village nobody meant. Both answered *nothing* before, both carry the escape
button, and no car moves until somebody taps. A question with an escape is a
smaller fault than a dead end. When one of these is reported, it was known.

#### What was cut off is now said out loud

`askWhichArea` has always shown the first three guesses, because three reply
buttons is WhatsApp's limit. For the landmark and street books that was nearly
harmless — they answer with two or three villages, and **no landmark name in
the book stands in more than three places**. For a family of thirteen it was
ten villages disappearing in silence, and a shop that looks like it has only
heard of Corriverton.

Past three, the text now names **every** village, gives the count, and says
that typing works. The buttons stay — one of the three may be right and a tap
is cheaper than a reply — but they are a shortcut now rather than the whole of
the offer. `pickup_area_lots`, in all four languages.

#### What already worked, and still does

**Republic Bank Linden** was never broken. The tariff reads a priced place
straight out of a name, so it answered *Linden* before this change and answers
it now — and the same for Republic Bank Diamond, Republic Bank Rose Hall,
Republic Bank Corriverton. Note that the Linden branch is filed in the book
under **MacKenzie**, Linden's town centre, which is the name the question
offers.


### What the opening screen was sent back to is counted, not guessed at

A customer who sends something that neither answers the service menu with a
number nor names a service in passing gets **the menu again, word for word**,
with nothing said about what arrived:

```
◂ 1. Taxi … 5. Other
   Just reply with the number.
Customer ▸ 9
◂ 1. Taxi … 5. Other          ← identical, nothing said about the 9
```

A photo, a voice note or a pin does get an extra line — *"Pick a number first
and then send that again"* — but text that names no service gets nothing.

Two fixes were proposed for this off **nothing but reasoning**: say what was
not understood, or carry the message forward into the service once one is
picked. Neither could be justified, because nobody knew whether this happens
four times a month or four hundred — and the first is arguably wrong anyway,
since for `how much to Linden` the shop understood perfectly and simply
insists on a service first, so an apology would be a lie.

So it is **recorded first and argued about afterwards**. Nothing about the
screen has changed.

#### How to read it

| Where | What it says |
| --- | --- |
| `/health` | `menuResent30d` and `menuResentPeople30d` |
| Staff WhatsApp | `ignored`, or `stuck`, or `menu misses` — optionally with a day count, as `ignored 7` |

```
*Got the menu instead of an answer* — the last 30 days

• *how much to linden* — 6 people, 9 times
• *9* — 4 people
• *👍* — 2 people

17 message(s) from 9 person(s) in total.
Ranked by how many different people sent it.
```

Ranked by **distinct people**, like the unmet-demand report and for the same
reason: one person sending the same thing six times is one person going round
in a circle, six people sending it once each is a question the opening screen
is failing to answer. And the phrases decide which fix is right — if they read
`how much to linden` the message should be carried forward; if they read `9`
and `ok` the screen should say what it wants.

#### Where it differs from the unmet-demand counter

It is built on `search_misses`, which records a product search that found
nothing, but one rule is deliberately inverted. `logSearchMiss` **ignores
anything under two characters**, because a stray `?` is not demand. Here a
stray `?` is exactly the reading wanted — it is somebody who does not know
what to type — so there is **no floor at all**. A one-character message and a
bare emoji are both kept.

The grouping is gentler too. The product normaliser strips everything that is
not a letter or a digit, which would turn a thumbs-up into an empty string.
This one only lowercases, collapses runs of space and drops trailing
punctuation, so `Hello!` and `hello` are one line while `9` stays `9` and the
emoji stays itself. The ceiling remains: a pasted paragraph is refused,
because it would make the report unreadable.

#### What writes to it

One place, deliberately. There are three menu re-sends in the handler and only
one of them is a discard — the other two are the customer **asking** for the
menu by typing `reset` or `menu`, and counting those would read a working
feature as a fault. Words only: a photo or a pin has nothing to read back.

A button id **is** recorded, unlike a tap anywhere else in the handler,
because an id arriving at the discard branch means nothing downstream read it.
That is a fault worth seeing rather than one worth hiding.

A reset clears it, for the reason everything in that list goes: a measurement
of how customers got stuck, taken against customers who are about to not
exist, is not a measurement worth keeping.


### What the base knows is written in one file

`data/knowledge.md` holds the answers to *"how does this work?"* — paying, the
delivery code, points, waiting, what a parcel may not hold, who sees an
address. The agent looks the answer up with `how_it_works` instead of piecing
one together, so two customers asking the same thing hear the same thing.

One order, one price and one street still have their own tools. This is for
everything in between.

#### Adding or changing an answer

Edit the file and restart. One answer is one block:

```
## taxi-waiting
title: Does it cost extra if the taxi waits for me?
only if: waiting_charge
- Yes. Waiting is {{waiting_rate}} a minute, {{waiting_from}}, added to the fare.
do: a line for the agent alone, never told to the customer
```

| Line | What it is |
|---|---|
| `title:` | What the agent chooses by. Write it the way a customer would ask |
| `only if:` | Hides the answer while that setting is off |
| `-` | A fact that may be told to a customer |
| `do:` | For the agent only: which tool to use, what never to promise |

Write it in English; the agent answers in the customer's language.

**Never type a price.** Write the setting in double braces and the live figure
is filled in. `store-settings.json` says free delivery starts at $10,000 and
the live settings say $100,000, so a figure copied from either would be wrong
somewhere. The names that can be used are `FIGURES` and `CONDITIONS` in
`src/knowledge.ts`.

**A mistake costs one answer, not the shop.** A block with a typed price, a
misspelt setting or no facts is left out at boot, with a line in the log saying
why. The test suite fails on the same thing.

#### What nobody has written an answer to

When nothing in the file fits, the agent does not invent an answer. It offers to
put the question to a person, and the question is recorded in the customer's own
words.

| Where | What it says |
|---|---|
| Staff WhatsApp | `questions`, optionally with a day count, as `questions 7` |
| `/health` | `unansweredQuestions30d`, and `knowledgeAnswers` — 0 means the file did not reach the machine |

That list is what to write next. A reset clears it.

### Ask for what is needed; never tell them the shop does not know

Reported from the live base. A passenger asked to be collected from Republic
Bank:

```
Customer ▸ pick me up at republic bank
◂ There are a few Republic Banks about, and I don't have that one on
  file — which area is it in? And where are we taking you?
```

The shop holds **thirteen**. Two faults put that sentence on a phone, and the
second is the worse of the two.

#### Fault one: the question only fired for the bare name

The three books were being asked with **every word the passenger typed**, and
no book holds a name with *"pick me up at"* on the front. So the base's own
13-village question fired for `republic bank` and for nothing else:

| What they typed | Before | Now |
| --- | --- | --- |
| `republic bank` | the base | the base |
| `pick me up at republic bank` | the model | the base |
| `from republic bank` | the model | the base |
| `the republic bank` | the model | the base |
| `outside republic bank` | the model | the base |
| `republic bank please` | the model | the base |

`readEnds` already pares a sentence down to the place in it, and already
handled every one of those phrasings — it simply was not being used here. At
most one end is named by the time that code runs, because the guard above it
returns when a message names both, so whichever slot the pared words land in
is the end the message is about.

The retry is **second, never instead**: the raw words are tried first and the
pared words only where they found nothing, so paring cannot take an answer
away from a phrasing that works today. What is written down is the pared form,
so the pickup reads `republic bank, Diamond` rather than `pick me up at
republic bank, Diamond`.

#### Fault two: the model was told something false

A message naming **both** ends skips the base's question entirely and goes to
the model with a note about what the base settled. For a shared name that note
read, verbatim:

```
"republic bank" — NOT in the tariff, not in the landmark book, and not
a street the base knows
```

All three clauses were false, and the model relayed them politely. The
landmark book is read by whole name and no building is called just *Republic
Bank*, so the end came back `unknown` while the book held thirteen villages
for it.

`resolveEnd` now reads the family too and reports it as **`which`** — the kind
already built for a landmark standing in two villages. The model needs no new
instruction: it already knows to name the places and let the customer choose.

```
PICKUP: "Republic Bank" — this means MORE THAN ONE place: Corriverton,
Cummingsburg, D'Edward, Diamond, East La Penitence, Lacytown, MacKenzie,
New Amsterdam, Robbstown, Rose Hall, Rosignol, Triumph, Vreed-en-Hoop.
ASK WHICH "Republic Bank" they mean, offering … Do not choose for them
— they are priced differently.
```

It sits **below** the street tests, never above, for the reason given two
hundred lines earlier in that file: a street-shaped phrase the book has never
heard of must not fall through to a landmark prefix. And a family standing in
one village settles rather than asks — every high commission in the country is
in Kingston.

#### And a genuine unknown asks, rather than reporting a gap

Two instructions told the model to announce the shop's own shortcoming. Both
are gone, and the rule is now general: **the agent never tells a customer it
does not know something — it asks for the one thing it needs.** A dead end
loses the fare; a question keeps it.

| Was | Is |
| --- | --- |
| `"X" — NOT in the tariff, not in the landmark book, and not a street the base knows` | `"X" — the base could not place this, so there is NO fare for it yet. Ask which area or village it is in … Do NOT tell them the shop does not know it, does not have it on file, or cannot find it: say what you need, not what is missing` |
| `SAY YOU DO NOT KNOW IT, by name, and ask which area it is in` | `ASK WHICH AREA OR VILLAGE IT IS IN, using their own words for the spot … Do NOT say the shop does not know it` |

**What did not change is the prohibition.** The model still may not confirm
words nothing can place, and still gets no fare for them — because saying an
unplaceable name back as though it were understood promises a car to a place
nobody can send one to. That was always the reason for the rule; announcing
the gap was never the reason, and it was the only part a customer ever saw.


### A location question is tapped, never typed

Asked for directly: where the shop needs to know **which** location is meant,
the customer taps. Buttons where they fit; past that, a numbered list to
select from.

Three shapes, decided by how many options there are and nothing else:

| Options | Shape | Why that one |
| --- | --- | --- |
| 1–3 | reply buttons | three is WhatsApp's cap |
| 4–10 | a numbered, tappable list sheet | ten rows is WhatsApp's cap |
| over 10 | which part of the country first, then the places in it | neither of the above holds it |

**Typing still works at every one of them** — the place name, or the number
off the body. A passenger who answers in words must never be told they
answered wrongly. What changed is that the shop stops *asking* them to.

Measured across the shop before building it: of the **90** location questions
it can ask, **80** have two or three answers, **9** have four to six, and
exactly **one** has more than ten.

#### Four to ten: a numbered sheet

```
◂ There is more than one *Guyana Revenue* — 4 of them:

  1. Charlestown
  2. Cummingsburg
  3. Kingston Corentyne
  4. West Canje

  Tap *Choose a place* below to pick one, or just type the number.
  [ Choose a place ▾ ]   →  1. Charlestown
                            2. Cummingsburg
                            3. Kingston Corentyne
                            4. West Canje
                            Somewhere else
```

The number is on the row **and** in the body, so a tap, a typed digit and a
typed name all reach the same place — nobody is stuck because they never
found the sheet. The last row is the escape, where there is room for it,
because a list sheet has no *Somewhere else* of its own the way a button row
does.

#### Over ten: the region first

Republic Bank stands in thirteen villages. The screen it had named three of
them on buttons and the other ten in prose — a shop that looks like it has
only heard of Corriverton.

```
◂ *Republic Bank* is in 13 places around the country. Which part are you in?

  1. Corentyne                2. East Bank      3. East Coast
  4. Georgetown               5. Linden         6. New Amsterdam and Canje
  7. West Bank                8. West Coast Berbice

  [ Choose an area ▾ ]  →  1. Corentyne   {Corriverton, Rose Hall}
                           4. Georgetown  {Cummingsburg, East La Penitence,
                                           Lacytown, Robbstown}
```

**The region is read off the tariff's own band**, with `near` and `far`
stripped — those are about price, not place, and asking somebody to choose
between *Corentyne near* and *Corentyne far* would be asking them to know the
tariff. No list of regions had to be invented; every priced place already has
one.

**Five of the eight regions hold exactly one branch, so the second screen
never appears for them** — one tap settles it. Only Georgetown (4), Corentyne
(2) and West Coast Berbice (2) go to a second screen.

Nothing is hidden: all thirteen villages are on that first screen, in the
description under the region each is in.

#### The Providence case, which prompted all of this

There is a Providence on the East Bank and a Providence in Canje; a Golden
Grove on the East Bank and another on the East Coast; two Queenstowns, two
Hopes, three Friendships. **45 tariff names** come back ambiguous, every one
with two or three answers — so every one fits on buttons.

They used to go to the **model**, which asked in a sentence with nothing to
tap, and the passenger had to type `Providence East Bank` back. That is not
how anybody says where they are standing.

```
◂ There is more than one *providence*. Which one do you mean?
  [ Providence East Bank ] [ Providence Canje ] [ Somewhere else ]
```

The base asks it now, out of `resolveEnd` — the one copy of that rule — and it
is asked **last** of the four sources, because the three books are more
particular than a village name: a landmark or a street that happens to share a
village's name is that landmark.

#### Four faults found while building it, each by its own test

- **A typed number meant two different things.** `3` on the region screen is
  East Coast and `3` on the screen after it is Lacytown. The second was being
  read against the first screen's list, so a passenger who picked Lacytown got
  Triumph. The region they tapped is now **written down** — `taxi_region_from`
  — and cleared the moment a place settles, so a number never indexes a list
  that is no longer on screen.
- **The options were rebuilt from the wrong sources.** `Providence` is in none
  of the three books — the *tariff* holds both — so the options came back empty
  and a tap on Providence Canje was read as somebody naming a fresh pickup. The
  handler now mirrors the asker exactly.
- **A qualified village was written twice.** `providence` answered with
  Providence Canje came out `providence, Providence Canje`, because the join
  test looked for the area inside the words and not for the words inside the
  area. A qualified village now replaces what it qualifies; a landmark like
  `republic bank` still gets its area written beside it.
- **The test crashed instead of failing.** The first proof of this change read
  "2 failures" — it had actually *aborted* at an unguarded `.rows.map` on a
  message of the wrong shape, hiding every check after it. Both sections now
  read defensively, and the real figure is **48**.

A bare number anywhere else is left alone: it could be a house number, or how
many are travelling.


### One thought is one message

Reported from the live base, as a screenshot of two bubbles a second apart:

```
17:18  A car it is. 🚕 I will tell you the fare before anything is booked.
17:18  Where are we collecting you from?
       Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
```

Two notifications, two bubbles and two timestamps for one thought — and the
first of them asks nothing and cannot be answered.

A list message has a body, so the line goes in it:

```
◂ A car it is. 🚕 I will tell you the fare before anything is booked.

  Where are we collecting you from?
  Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
  [ Choose a place ▾ ]
```

`endPicker` takes an optional **lead** — a line to open with, above the
question, in the same message. It is assembled there rather than at the caller
because the body text is already assembled there, and a second place that
joins those strings is a second place for them to drift apart. A blank line
goes under it, so the question still reads as the question rather than as the
tail of a sentence about fares. Whitespace is not a lead, so an empty string
cannot put a blank line at the top of every other picker.

#### The same fault one question later

```
17:31  *Rose Hall* — got it.
17:31  And where are you going?
       Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
```

It was first written here that nothing else in the shop sent a line and then
a picker. **That was wrong.** It was true of the places that call `endPicker`
directly, and three callers of **`nextStep`** assembled the pair themselves:

| Where | What it said first |
| --- | --- |
| a typed place settles an end | *Rose Hall — got it.* |
| a tapped place settles an end | *Alberttown — got it.* |
| a pin is saved | *We will collect you there.* |

`nextStep` now takes the same **lead** and hands it to whichever picker it
sends, so all three settle in one message:

```
◂ *Rose Hall* — got it.

  And where are you going?
  Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
  [ Choose a place ▾ ]
```

**The third case looked unmergeable and was not.** When both ends are settled
there is no next question to carry the line: the turn goes to the model. But a
model that writes the message can be told what to open it with, so `nextStep`
puts the read-back at the head of its note — *open with this line, word for
word, in the SAME message; do not send it separately and do not rephrase it.*
The words stay the shop's. What goes away is the second notification.

It also closed a hole. `handlePick` dropped the acknowledgement altogether on
that branch, so somebody who **tapped** the end that settled the pair had their
choice read back by nobody.

#### Eight tests had pinned the old shape

They asserted the read-back was message **zero** and of kind `text`. The
read-back still happens; it rides in the body of the question that follows it.
Each now reads the whole reply rather than one bubble of it, because what
matters to a passenger is that their words came back, not which bubble they
came back in.

#### Nothing was asserting either shape

That is why it could be two messages for as long as it was. The suite now
checks every one of these settles in **one** message, that it is the picker
itself, that the lines come in the right order, that the places are still
tappable, and that the merged body fits WhatsApp's 1024-character limit in all
four languages. 22 checks fail if the taxi opening is split back in two, and
12 if the read-back is.


### A village is not renamed to its neighbour

Reported from the live base, with a screenshot. A passenger asked to be
collected from **Pearl** and read back:

```
▸ Pearl
◂ Pearl it is, pickup from Sarah Johanna. Where are we taking you?
```

Sarah Johanna is the next village up the East Bank. The model was not
inventing — the base told it so, in as many words: *PICKUP: "pearl" — the base
places this in Sarah Johanna.*

Pearl is a real village and the shop holds its road distance, 25.2 km. What it
does not hold is a **fare**. So the tariff, the landmark book, the street book
and the family rule all came back empty, and the short-name rule in `settleOne`
had the last word: exactly one landmark name begins with "pearl" — Pearl
Assembly of God Church — and the church is filed under Sarah Johanna. A church
renamed a village.

**A name the shop has placed on the map is that place.** It is not the first
word of a building standing near it, and not a near-spelling of the next
village along. Where the tariff cannot price it, the honest answer is that no
fare is set yet, which sends the model to ask which area it is by — the same
question the other fifty-eight unpriced places on the map already get.

Of the **60** places the shop has a road distance for and no fare, exactly
**two** were being renamed: Pearl → Sarah Johanna and Coldingen → Non Pareil.
That is the whole of the class.

#### Where the guard sits is the whole of it

Written at the top of `resolveEnd` it answered ahead of the tariff and ahead of
both ambiguity rules, and cost **fourteen** answers instead of two. Bush Lot,
Friendship, Queenstown, Union, Hermitage and nine more are on the map *and*
stand for two or three priced villages each — and those are questions the
tariff was disambiguated on purpose to ask. A coordinate does not outrank a
fare, and it does not outrank a question either. It outranks a **guess**.

A first draft also tested `findZone` rather than `throughTheTariff`, which
cannot read through the five coordinate rows named like `No. 13 or Hermitage`,
and turned all five into unknowns.

Measured across the tariff, the landmark book and all three coordinate files —
1,861 names — **four** answers change, and all four are improvements: Pearl,
Coldingen, `Mary` (was Springlands) and `Village` (was Dead Tree). Across all
1,183 street names, **zero**.

#### An unknown that says it is a place

Returning `unknown` and stopping there would only have moved the invention from
the base to the model: a bare "pearl" with no note at all is exactly the state
the model filled in from its own knowledge of Guyana the first time. So the end
carries `onTheMap`, and the note reads

> PICKUP: "pearl" — a real place the base knows of, with NO fare set for it
> yet. Say the name back so they can see it was understood, then ask which
> larger area or nearby village it is by…

and the `YOU MAY NOT CONFIRM` prohibition is **not** added for it. The two
cannot both be given: that prohibition forbids saying the words back as though
they were understood, and Pearl was understood. The first draft shipped both in
the same note.

6 checks fail if the guard is removed.


### What the base tells the model, the base writes down

The second half of the same screenshot. Told *"Pearl it is, pickup from Sarah
Johanna. Where are we taking you?"*, the passenger answered **Bloomfield** — and
got:

```
◂ *Bloomfield* — got it.

  And where are you going?
```

The destination question, asked a second time, over the answer to it.

**Two decisions where there should have been one.** The note in front of the
model said PICKUP, because `readEnds` had no connective to go on and its
documented fallback is `from`. The slate recorded nothing at all, because the
rule there was *only a message naming both ends is written down*. So the model
knew a pickup the base did not, and the next thing the passenger said dropped
into the empty pickup slot.

Measured across every short name in the landmark book: **2,542** tried, **993**
of them placed by the base, announced to the model, and never written down.
Nearly all 993 were placed *correctly* — `aagman` is the restaurant in
Campbellville, `ac hotel` is in Georgetown. The resolution was never the fault.
The silence was.

#### The base knows which question it asked

`endStillMissing` already says which end is outstanding; it is what `nextStep`
asks before it sends a picker. That answer is now handed to `resolveEnds` as
**`wanted`**, so a one-place message is read as the answer to the question that
was actually asked rather than as `readEnds`' fallback. The same value builds
the note and files the pick — one decision, used twice, which is the only way
the two cannot disagree.

Three things still beat the question, and each earns its place:

| | |
|---|---|
| **a connective** | "Kitty to Diamond" says which is which |
| **their own words** | "I'm at Giftland" names a pickup however the question was phrased — `endMeant` |
| **a correction** | "make it Grove" is a change to something already said — `changingTheirMind` |

That last one is what now holds the line `bothNamed` used to hold: *a
correction naming neither end is a question for the agent, which can ask which
they meant. Filling the empty one is a guess with a car on the end of it.*

4 checks fail if the fix is reverted, and one of them reports the screenshot
back verbatim: `{"from":"Bloomfield","to":""}`.


### Adding a name is not only adding a name

The matcher forgives a letter per seven and prefers a **longer** name, so 181
new names can change answers that had nothing to do with them. The generator
refuses any row that does: it records what the tariff answers for every place
it already carries — bare, with its corridor after it, and with a lot number
in front — and keeps a candidate only if all of it is unchanged.

Three were refused on those grounds, and each would have been a mispriced
order rather than a missing village:

| Refused | Because |
|---|---|
| **East Canje** | *"Agricola, East Bank Demerara"* became East Canje |
| **West Canje** | *"Pouderoyen, West Bank Demerara"* became West Canje |
| **Nigg** | *"by the big mango tree"* started pricing |

An earlier version of that guard asserted what each probe *ought* to return
and refused everything, because `Kingston, Georgetown` answers Georgetown and
always has. Whether that is right is a separate question; what this file must
not do is make it different.

**And a bare number is never a place name.** The Corentyne's villages are
numbered and the map holds the second name in the same string — `No. 5 or
Albion`. Written in whole it matches nothing anybody types; reduced to the
number it loses Albion, which is how everyone says it. So the name is the row
and the full form is a second one, and **`No. 4` on its own is neither**: with
it in the tariff, *"Lot 4 Diamond"* came back as a choice between No. 4 and
No. 44, two hundred kilometres apart and nine thousand dollars different —
the same reason numbered *streets* get no slack. 27 villages named by a
number alone are therefore not priced, and a customer there names a
neighbouring village instead:

```
No. 41, No. 40, No. 10, No. 9, No. 8, No. 6, No. 5, No. 4, No. 3, No. 7,
No. 2, No. 1, No. 46, No. 51, No. 52, No. 53, No. 0, No. 56, No. 57,
No. 58, No. 59, No. 60, No. 61, No. 62, No. 66, No. 67, No. 80
```

**Still to decide:** nobody is based past Mahaicony, so a Berbice booking
goes out to every associate in Georgetown. A stand out there is what makes
the band mean anything — see **`stand`** above.

### The car that is already going out there

A trip to Moleson Creek is **$18,500 for two hours fifty-seven minutes** —
and then the same drive back with nobody in the car. The tariff charges for
one direction because that is all a customer buys, and nothing anywhere knew
about the other one.

It matters most where nobody is based. **No associate works past
Mahaicony**, so a passenger in Berbice could not be sent a car at all, and
the honest answer to them was *"nobody is on duty"* — while a car booked to
Corriverton an hour earlier was about to be standing there empty, three
hours from home.

So a booked trip now puts a car on a board, with where it will be and
roughly when, and a passenger out that way is told:

```
🚕 Nobody is out your way at the moment — but a car is due at *Corriverton*
   around *3:57 pm*, finishing another trip.

   Shall I ask them to pick you up after? I will come straight back to you
   either way.
```

```powershell
returns
```

shows staff the same board. Three rules hold it down:

- **Nothing is promised.** The time is worked out from the road distances
  and the trip has not happened yet, so every message says *due*, never
  *will be*, and names it as somebody else's trip finishing. The model is
  told in as many words not to promise the car.
- **One car, one passenger.** The claim is a write that fails if somebody
  else got there first — two people told the same car is coming is one
  person left on a road.
- **It is only an offer.** Nothing here books anything. It answers a
  question that used to have no answer, and the passenger decides.

A car found **near** the pickup counts, not only one at the same place: a
passenger at Crabwood Creek is served by a car finishing at Corriverton four
kilometres away, and the far end has too few named places for anything
stricter to answer anybody. An ended trip comes off the board at once —
delivered, cancelled or returned — because a stale row sends somebody to a
kerb to meet nobody.

**And a hole this opened in the taxi-only rule, found by the suite.** Pins
are checked against the tariff, and *any* priced village counted as somewhere
the base serves — so with Berbice priced, a pin at New Amsterdam was
"served" and **a grocery order to it was accepted**: 111 km, taxi-only,
through a rule written when every priced village was one an associate could
reach and come back from. The pin check now skips the car-only places, as
the delivery charge and the delivery list already did.

### A band is not decoration, and a name is not a place

Two faults found by being asked a plain question — *name the villages in
West Coast Berbice*.

**New Amsterdam was in it.** So were Canje, Cumberland and Smythfield, all
sitting on the far bank of the Berbice river. The bands were cut by
straight-line distance, and a straight line does not know about a river. The
band is what prints on the receipt and on the associate's card, so an
associate sent to *"West Coast Berbice, New Amsterdam"* would have been
right to wonder which side. Bands are cut by **road** distance now, split
where the river is — D'Edward and Rosignol are the last on the west bank at
about 100 km, Treumeit and Canje the first on the east at about 107 — and a
band of its own for **New Amsterdam and Canje**.

**And Friendship in Berbice was priced $1,900.** The road distances are
keyed by name, and Guyana repeats names: it had taken the Friendship on the
East Coast's 18.4 km for a trip of a hundred and twenty. A chauffeur would
have had to argue that one at a kerb.

The survey measures every village as the crow flies when it finds it, so the
two numbers have to agree about roughly where the place is — a road is never
shorter than the line, and on these corridors runs about a fifth longer.
Anything outside that belongs to somewhere else of the same name, and the
village goes **unpriced** rather than cheaply priced. Nine went unpriced on
that rule, every one of them a name that already exists somewhere else.

**They are disambiguated now**, the way the hand-written tariff already does
it with `Golden Grove East Coast` and `Golden Grove East Bank`. Each is
measured from its own coordinates and carried under its own road:

| | | |
|---|---|---|
| `Rising Sun` | 72 km, West Coast Berbice | **$7,200** |
| `Rising Sun Corentyne` | 151 km | **$15,100** |
| `Friendship East Coast` | 18 km | **$1,800** |
| `Friendship East Bank` | 17 km | **$2,200** |
| `Friendship Corentyne` | 132 km | **$13,300** |
| `No. 69 Friendship` | 166 km | **$16,600** |

**The Corentyne hides its repeats behind numbers.** *No. 47 or Rising Sun*,
*No. 49 or Mary's Hope*, *No. 54 or Union*, *No. 69 or Friendship* — a
number alone is no name and is set aside everywhere else, so neither the
survey nor the tariff showed the repeat until the number was put aside and
the name used. Four villages sat unpriced behind that.

**And two of them are Friendship on the same road**, 119 km out and 147.
Naming a village by its road cannot separate those, and the number is the
only thing that can — the one place a number earns its keep, attached to a
name rather than standing alone.

Three more labels were wrong, and all three said somewhere else:

- **"Adventure Canje", a hundred kilometres past Canje.** The label was cut
  at 118 km as the crow flies, which puts Rose Hall and Albion in Canje as
  well. Canje is the river settlements just past New Amsterdam at 95. Cut at
  107 now.
- **"Noitgedacht West Coast Berbice", a hundred kilometres from any coast.**
  The labels read a coast, and the Linden highway runs inland from the same
  point. The survey a village was read from says which road it is on, and
  nothing else does.
- **The right money under somewhere else's heading.** The band was worked
  out before the name was, from the bare name's distance — so the Corentyne
  Adventure was charged for its own 131 km and headed *New Amsterdam and
  Canje* off the 118 of the straight line. One figure decides the fare and
  the band both now, and they cannot disagree.

**And a coordinate that was asked for and never filed.** The list of places
to measure is seeded from the tariff, which after one run already holds the
long names the last one wrote. The name came back already known, its
coordinate was never recorded, and villages priced in one run went back to
unpriced in the next — 184 rows, then 175, then 184 again. Nothing out there
is unpriced now except the 29 villages the survey knows only as a number.

### Exactly where, not merely which road

Asked where Eldorado is, the base used to answer *"a village on the East
Coast Demerara"*. True, and not an answer: that corridor now runs **184
kilometres**, from Plaisance to the Suriname ferry.

```
📍 *Eldorado* is on the East Coast Demerara, 67.6 km from Georgetown —
   about 1 hour 8 minutes by road, between Adventure and Belladrum.
```

What places somewhere on a coast road is its **distance** and the **villages
either side of it**, and all three come from measurements already on disk:
the road distances the fares are built from, and the tariff's own corridors.
The base writes the sentence and the agent is told to say it word for word —
a drive of an hour and eight minutes is not a thing to be rounded into
"about an hour" by somebody guessing.

**It is handed over rather than announced.** The base used to send that
sentence itself, and the tool is called to *resolve* an address as often as
to answer a question. A passenger wrote *"Gordon St Kitty to Victoria East
Coast Demerara, 4 people travelling"* and the base broke into the booking to
say where Kitty is. Nobody had asked. Only the agent knows which of the two
it is holding, so it gets the sentence and the instruction with it: say it
exactly as it reads if they asked, say none of it if they were giving an
address.

**Inside the city there is nothing to add to the name of it.** *"Kitty is in
Georgetown, 7.3 km from Georgetown"* is two answers to a question nobody
asked, and *"Georgetown is in Georgetown"* is not even that.

And the villages either side go with the distance, because *between* only
means something on a road. The same passenger was told **"Kitty is in
Georgetown, between South Ruimveldt and Prashad Nagar"** — two wards it does
not touch, picked because their distance from the centre happens to bracket
its own. That ordering is how somebody travels a coast road and is nothing
at all in a city. In town the corridor is the whole answer.

**And a place nobody measured says nothing about distance** rather than
guessing at one — the fifteen variant names with no coordinate still answer
with their road and their neighbours, and no figure.

### The streets of Berbice and the Corentyne

181 villages were priced out there and **not one of their streets had ever
been imported**, so a customer in New Amsterdam naming a street got the same
answer as somebody naming a street that does not exist.

```powershell
npm run streets
```

Three tiles now cover the rest of the road — West Coast Berbice, New
Amsterdam and Canje, and the Corentyne — and the index went from **1,475
pairs to 2,067**. Rosignol has 29 streets on it, Rose Hall 16, Springlands
12, New Amsterdam 9.

**New Amsterdam is a town, so it gets the town's reach.** Out on the coast
three kilometres is right, because the villages are strung along one road a
kilometre or two apart. In a town they sit on top of each other — Vryman's
Erven, Smythfield and Stanleytown are all New Amsterdam — and a coast reach
would file every street under whichever marker happened to be nearest. Same
1.5 km as Linden, and for the same reason: a wrong ward inside one town
costs nothing, because they are all one price.

### A village is not a street, and saying so is not ignorance

```
Customer ▸ Where is eldorado

◂ I can't say — the base has no Eldorado on record, and I won't guess at
  where a place is when the answer decides where a car gets sent.
```

Reported from the live base, with a screenshot. **The base prices Eldorado
at $6,800 and has carried it all along.** `where_is_street` searches the
STREET index, a village is not in it, and "not a street" came out as "never
heard of it" — the base calling itself ignorant of its own price list.

It looks the name up as a village before giving up now, and says which road
it is on. Where the name means two places it names both and asks, the way
every other ambiguity here is handled. A street it genuinely does not know
is still answered as before — that refusal was right, and only the premise
behind it was wrong.

It does not quote the fare from there: `taxi_fare` prices a trip when
somebody asks what one costs, and this question was about geography.

### A village split in two is still that village

A customer wrote **El Dorado** and was told it was not recognised. The
spelling was never the problem — `Eldarado` matches by sound without
trouble — the **space** was. The matcher works on whole words, so a name
somebody splits in two is a pair of words that are not villages.

| | |
|---|---|
| `Eldarado` | always worked, matched by sound |
| `El Dorado` | **found nothing** |

So after the ordinary lookup comes up empty, it tries once more with the
spaces taken out of both sides. `El Dorado` is Eldorado, `george town` is
Georgetown, `New Amster dam` is New Amsterdam, and `Lot 5 El Dorado` is an
address in Eldorado — the house number comes off first, as it does
everywhere else.

**It is only ever reached when the answer would otherwise be nothing.** That
is the whole safety of it: it can turn nothing into something and can never
move an answer the tariff already gives, so no existing match and no
existing ambiguity changes.

**One letter of slack on the squeezed form**, and only on a long name where
exactly one place fits. Taking the spaces out already throws away the thing
that keeps short names apart, so a short name gets none at all.

That letter matters more than it looks: **`Nonpariel` is how the map spells
Non Pareil**, which the tariff has had since the beginning. Without it the
village read as missing and was about to be priced a second time, as a
village of its own, a hundred metres from itself. `Melanie Damisha`,
`Fairfiled`, `Annsgrove` and `Vigilence` were all the same story.

This was noticed when Berbice was priced and written down as a known gap in
the *quote*. It was never a gap in the quote.

### The fares are measured by road, not by the line

```powershell
npm run distances
```

**$100 a road kilometre, on one line from Georgetown**, which starts at $500
at 4.4 road km. That rate is not a figure chosen to suit Berbice: across the
51 places the tariff already priced beyond 25 road km, the median works out
at **$100 a road kilometre exactly**. Only the distances changed when the
basis did.

They changed by more than they look. The drive to Moleson Creek is **184
km** where the crow flies 158, so measuring by the line was charging for
three quarters of the journey:

| | line | road | drive | was | now |
|---|---|---|---|---|---|
| Fort Wellington | 78 | 85 | 1h 24 | $8,100 | $8,600 |
| New Amsterdam | 95 | 111 | 1h 50 | $9,800 | $11,100 |
| Corriverton | 152 | 172 | 2h 45 | $15,500 | $17,300 |
| Moleson Creek | 158 | 184 | 2h 57 | $16,000 | $18,500 |
| Linden | 90 | 107 | 1h 40 | $9,300 | $10,800 |

The road runs a median of **1.12 times** the straight line on these
corridors — and twice as far inside town, which is why the old review file
measured roads in the first place.

**Nothing is priced on a distance nobody measured.** A village with no road
distance is left out rather than quietly priced off the line; the generator
says which, and `npm run distances` is the answer. Two faults had to be
fixed before that was true:

- **The measuring only looked at places already in the tariff**, and a
  village could not get into the tariff without a distance. Treumeit went
  round that loop twice. The surveys are read as well now, so a name is
  measured before it is priced.
- **A router's answer is a row of distances by position**, and the batches
  were numbered. Adding one place shifts every position after it, so a
  cached answer to the old batch would have been read as the new one — every
  fare after the insertion wrong by one place, with nothing to show it. Each
  batch is now cached under a hash of the question it asked.

**6 places still have no coordinate** and keep their hand-written fees. Ten of
the sixteen were found by `node scripts/missing-coords.mjs`, which reads the
map and nothing else, in three kinds of evidence worth different amounts:

| Kind | What it is | Found this way |
|---|---|---|
| Its own place node | a node for exactly this name | Friendship East Coast, Melanie Damishana, Klien Pouderoyen, Canal Number Two |
| Inside its parent | the village a name is a PART of | Hague Back (inside Hague), Eccles New Scheme (inside Eccles) |
| Named after it | a road, a school, a clinic | Rome (Rome Road), Long Creek (its school and health centre), Meadow Brook |

A parent village is sound only because **each of those pairs is one fare** —
Eccles and Eccles New Scheme are both $1,200, Hague and Hague Back both
$3,500 — so no coordinate that coarse can misprice anything. It is the same
reasoning that let Half Mile, Silvertown and Green Valley share one ward
boundary in Linden.

**`No. 69 Friendship` corroborated its own fare.** Written down by hand at
$16,600, it came back at 165.5 road km — which at the $100 a kilometre
everything else here uses is $16,610. Two people arrived at the same figure
from opposite ends.

**Two faults in the script were worth more than the coordinates.** Searching
for `rome` as a substring found *Promenade Gardens*, the
*Hydrometeorological Service* and a holiday flat called *fromeese*, and the
six of them averaged to a point three kilometres from the one road actually
named Rome — the same lesson as the address matcher a file away, that a word
of a name is not the name. And a place node has to BE the name rather than
contain it: containment put Meer Zorg inside *Meten Meer Zorg West*, a
different village on a different coast and $1,400 dearer, which is the exact
collision the suite calls "the more specific village wins over the
better-spelled one" — handed to the matcher as data instead of caught by it.

**The six left out are left out on purpose.** Canal Number One is a POLDER, a
six-kilometre strip whose three road segments average to 3.3 km from either
end — wider than the reach the street importer gives a coast village, so a
point there would file streets in the wrong place. Goed Intent, Fairfield,
Loo Creek, Meer Zorg and Dora are named by the tariff and by nothing on the
map at all. They are the tariff's variant and back-dam
names, which no map node answers to.

**And three villages the pricer had refused are now in.** East Canje, West
Canje and Nigg were each rejected for changing an answer the tariff already
gave: with East Canje in, *"Diamond, East Bank"* came back as **East Canje** —
the wrong side of the country and nine thousand dollars apart — because `east`
and `bank` between them were enough for a near spelling of a name neither word
belongs to.

That was the matcher's fault and not the village's, and it is the same fault
that sent Canvas City to Kitty. With a near spelling now having to account for
the whole address, adding them changes nothing and the guard lets them through.
The suite checks the thing that actually mattered, which was never whether the
village is in the tariff: *"Diamond, East Bank"* still answers Diamond.

### There is a fare between any two places

428 places is **91,378 pairs**, and not one of them is written down. The
tariff prices one journey — out of Georgetown — and every pair is worked out
from its two ends and what they share:

| | |
|---|---|
| **One road** | the difference between two points on it. New Amsterdam to Corriverton is $6,700 |
| **Out of town** | the far end alone. Georgetown to Linden is $10,800 |
| **Two roads** | what they share, taken off once. Vreed-en-Hoop to Parika is $3,400, not $7,900 |

Three properties say whether that is a fare *structure* rather than
arithmetic, and the suite checks all three across a spread of every
corridor, both ways round — 306 pairs:

- **every pair has a fare** — none falls through;
- **it is the same both ways** — a fare that depended on which end you asked
  from would be an argument waiting to happen;
- **it is never dearer than going via Georgetown**, because that route is
  always available. This is the one the $24,800 from New Amsterdam to
  Corriverton broke, and the fault was never in that pair — it was in a
  corridor. One pair would not have caught it.

**It is a hub tariff, and that is a real assumption.** Two places on
different roads are priced as if the journey went through Georgetown, which
is how the road network here actually works — there is no way from the West
Coast to the East Coast that misses the city, and none from Linden to Berbice
either. If a road is ever built that shortcuts two corridors, the fare
between them will be too high and nothing in the code will notice.

**The rate is per road kilometre, measured.** It was per straight line when
Berbice was first priced, which charged for about three quarters of the
drive. See *The fares are measured by road* above.

### A price asked before booking is a price given

Somebody asking what a car costs was being asked to book one to find out.
The agent is told — rightly — never to say a fare of its own: the figure
decides money, village names repeat across the country, and the model does
not hold the tariff. Sound reasoning, wrong conclusion. **The answer was
never the model's to invent, but it was always the base's to give**, and
asking somebody to commit to a car before they can see the price is asking
them to trust a figure they have not been shown.

So `taxi_fare` prices a question with the same tariff that prices a booking,
and the base says it in its own words:

```
Passenger ▸ how much for a car from Georgetown to Parika?

◂ 🚕 *Georgetown* to *Parika* is *$5,000*, payable to the chauffeur.
  Waiting after pickup is charged separately.
```

Nothing is booked by it and no car is sent. The waiting charge is named
there rather than discovered later.

**Both ends are read back as the tariff spells them**, which is how somebody
who meant the other Golden Grove can see it was not the one priced. And when
a name means two places, the two answers are different money, so the question
offers **figures** rather than names:

```
◂ 🚕 *Golden Grove* is more than one place. Which one?
  • Golden Grove East Coast — *$2,800*
  • Golden Grove East Bank — *$2,000*
```

**Both ends are required.** An associate's `fare` command fills a missing
pickup from where they are standing, which is right for somebody holding a
telephone at a kerb. A customer's saved village is where their *shopping*
goes, and quoting a trip from there would price one journey and sell
another — so the agent asks instead.

**Nothing is invented for a trip the tariff does not carry.** The end that is
missing is named, and the fare goes back to where it always went:

```
◂ 🚕 We have no set fare for *Atlantis*, so you agree that one with the
  chauffeur before you set off.
```

A price question is answered whatever the customer is in the middle of —
there is no service check on it, because somebody halfway through their
shopping who asks what a car to Parika costs should be told, not moved to
another counter first.

**A space in the middle of a name is matched too** — see *A village split
in two* below. It was not when Berbice was priced: `george town` was two
words to the tariff and neither was a village, and that was written down
here as a known gap on the reasoning that the fix belonged in the shared
matcher. It did belong there. It took a customer being told *El Dorado* was
not recognised to go and put it there.

### The area is what prices the trip

The same booking read **"The fare is agreed with the chauffeur"**, and it
should not have.

The tariff was 185 village names when this was written, and is 440 now.
`Lot 20 Garnet Street` is not one of them —
but **`Lot 20 Garnet Street, Kitty` is Kitty**, and Kitty to Parika is
$5,000. The fare was lost for want of one word.

The ask is why. An earlier version said *"or tell me the area (Diamond,
Kitty, Timehri) and I will price it from there"*; when it was reworded to
invite a landmark instead, the area went with it — and a passenger who
answers a landmark-only question gives a landmark with no village in it.

It now asks for both, in one line, and says why:

> Tap below to send your exact pickup point, so the chauffeur comes straight
> to you — or tell me where to look for you and which area it is in (Kitty,
> Diamond, Parika): opposite which place, or how far from which corner, and
> which way. **The area is what lets me price it.**

### The gate reads back the door for this order

Reported from the live base, on the price gate itself:

```
Delivery to Beterverwagting — $1,200
*Total $8,100*, cash to the associate at your door.

For *Shawn. Harry*, at 4 Diamond EBD (QWWM+VJF, Beterverwagting, Guyana).
```

Three things in one line, and only the price was right.

The pin's **label** has been checked against the place since the Uitvlugt
plus-code turned up under a Mocha price. The **address beside it** was
printed whatever it said. And no street had been asked for, because a pin
had arrived and **a pin IS the door** — which is exactly why the stale
street must not then be printed as though it were the answer.

It now reads:

```
For *Shawn. Harry*, at the spot you pinned in Beterverwagting.
```

**And a plus code is not an address.** `QWWM+VJF, Beterverwagting, Guyana`
is what Google hands back for a spot with no street; printing it as the door
tells somebody at a gate nothing they can use. The village goes on the card
and the map link beside it carries the precision:

```
*Deliver to:* Shawn. Harry
Beterverwagting
Click the link below for the delivery address:
https://www.google.com/maps?q=6.799510,-58.061670
```

A pin with a real label — "Stabroek Market" — is still used as written. A
door that genuinely is in this village is still read back exactly as before.

### Home is not where every order goes

A delivery set to **Beterverwagting** went out as *"Shawn, Lot 4 Diamond"* —
because Diamond is where Shawn lives.

A saved address is **home**. It answers "where is this going?" only when
this one is going home, and the moment it is not, it is worse than nothing:
specific, confident and wrong.

The **pin** has had that test since the Uitvlugt pin turned up under a Mocha
price. The written **address** never got it. The base's own checkout guards
it — that is what the street question is for — but the agent's `place_order`
fell straight back to `customer.address` with no check at all, so an order
placed through conversation rather than through checkout carried the home
door to another village.

Now the written address gets the same test as the pin:

| | |
|---|---|
| An address the agent passes in | always wins — that is the customer saying where, today |
| The saved door, order going home | used, as before |
| The saved door, order going elsewhere | **not used**. The agent is told to ask where in that village, and nothing is placed until it has one |

The read-back changed with it: confirming *"Shawn, Lot 4 Diamond"* to
somebody sending a bag to Beterverwagting asks them to agree to the wrong
thing.

### When WhatsApp stops carrying the messages

The base sent 165 messages. Meta accepted all 165 and delivered 20 of them
nowhere:

```
(131042) Message failed to send because your WhatsApp Business account
has unsettled payments.
```

From the base's side everything read as sent — `outbound: attempted 165,
sent 165, failed 0` — because Meta accepts the call and fails the delivery
afterwards, on a status webhook. That ran for nineteen hours. It was all
visible the whole time, in a counter on `/health` and a line in the log,
and **a number nobody is watching is not a warning.**

**Two kinds of failure, told apart by Meta's code** — matched on the number,
because the words moved between two rejections twenty minutes apart:

| | | |
|---|---|---|
| **Account-level** | `131042` payment · `131031` restricted · account disabled | The whole shop is mute. Raised on the **first one** |
| **Per-recipient** | number not on WhatsApp · closed 24-hour window | One customer. Raised only when the **rate** says something is wrong — five in an hour, and a fifth of everything sent |

**It goes out by two roads**, because the channel that breaks is the channel
the alarm would use. To `STAFF_NUMBERS` over WhatsApp, which usually works
since these blocks are partial — and to `ALERT_WEBHOOK_URL`, one setting,
posted a JSON `{text}`, which is the shape Slack, ntfy, Pushover, Make and
Zapier all accept. With neither set, it says so in the log rather than
failing quietly.

```
🛑 *WhatsApp is not delivering the base's messages.*

Meta refused delivery to +5926497570:
(131042) ... unsettled payments.

That is the first one. Customers are being answered into silence from
now until it is fixed.
```

It repeats **at most hourly** while the fault stands, and says when it
clears — *"✅ WhatsApp is delivering again. 20 messages failed over 19.2
hours."* The state lives in the **database**: the old counters were in
memory and wiped by every deploy, which is how a fault nineteen hours old
kept reading as clean. `/health` carries `deliveryFault` as a standing
fault, not a number to compare against one you did not write down.

### Why a conversation goes cold

Silence is the worst answer the base can give. It reads as a business that
has stopped listening, and the customer's next move is to stop writing. Four
things could produce it, and three are now closed.

**A message the base wrote and threw away.** `assembleReply` forwarded
images, buttons, lists and pin requests from a tool's queue and dropped
plain text — so the one tool that queued a sentence had it discarded while
the model was told it had already gone out. Fixed; queued text is sent
first.

**A tap that produced nothing.** Two taps could return an empty reply.
Beyond fixing those two, **the entry point now refuses to return nothing at
all**: an empty turn is logged loudly, with what the customer sent, and
answered with *"Sorry, I lost my train of thought there"* — in their own
language, where before that line was English for everybody.

**A turn that hung.** The model client had no timeout, so the SDK's default
of **ten minutes** applied. Worse, conversations are serialised per phone —
two fast messages must not race on one cart — so a single stuck call held
the whole conversation, and then delivered a burst of late replies when it
finally returned. It now gives up after **90 seconds**, which is far longer
than a normal turn and short enough to become an honest apology rather than
a dead chat.

**A deploy mid-sentence.** Render restarts on every push; the webhook has
already answered Meta with a 200, so nothing is retried and whoever was
mid-turn gets nothing. Nothing in the code can fix that one — it is the
price of deploying while people are talking, and it argues for batching
pushes rather than shipping twenty times in an afternoon.

### What the customer said is not thrown away

Worse than silence, because it looks like an answer. A customer wrote the
whole thing in one message and got a numbered menu back:

```
Customer ▸ i need a car from Regent Street to Timehri

◂ Welcome to Next Minute Delivery! 👋
  What can we help you with today?
  1. Taxi  2. Grocery shopping  3. Restaurant ordering  4. Parcel delivery
```

Both ends of the trip were in that sentence. The menu threw them away and
made the customer say it again, to a base that had just proved it was not
listening.

**Two different things were tangled together.** A menu *answer* is a bare
`1`, or the single word `taxi` — and it is only ever read from a short
message, because a paragraph mentioning lunch is not somebody choosing
option three. That guard was right. What was wrong was the next step:
anything that failed it was **discarded**, rather than merely not treated as
a menu tap.

So a *request* is now read as well. When a sentence plainly names one
service it opens that service and **carries on to the agent with every word
intact** — no menu, and no canned opening either, since the opening would
ask for what they have already said. Only an answer gets the opening,
because an answer said nothing else.

Still only when exactly one service is named. *"Can I get lunch and a car
after"* names two, which is a question rather than a request, and starting
the wrong job is worse than asking which. A photograph, a pin or a voice
note with no words still gets the menu.

**The first message of all was lost twice over.** A stranger meets the
language screen first — somebody who cannot read the question cannot answer
it — and their opening message was dropped on the floor while they answered
a question about Spanish. It is now **parked and replayed** the moment the
language is known, through the whole pipeline, so it reaches whatever would
have answered it had the screen never been in the way. Taken as it is read,
so it happens exactly once: a message that could re-park itself would answer
itself for ever.

```
Customer ▸ i need a car from Regent Street to Timehri

◂ [ English ]  [ Español ]  [ Português ]      ← the screen still comes first

Customer ▸ [ English ]

◂ Right — Regent Street to Timehri. How many are travelling?
```

**And a guess no longer overrules a statement.** Finding this turned up
something that had been waiting: the language is noticed from every message
a customer writes, and that never consulted whether they had *chosen* one.
Somebody who tapped **Português** and then wrote "hello?" was flipped to
English for it. The way out of a wrong choice is asking for the screen again
by name, which already existed.

### The receipt carries the year

It used to read `🧾 *Receipt* — 24 Nov, 14:12`. Nobody decided to leave the
year out: the code argues at length about *which* time to print — the
doorstep, not the order — and never about the shape of it.

It costs nothing on the day. It is the whole of the record in January, when
somebody produces that message about a cash delivery and there is no card
trail behind it. **This base takes no cards; the receipt is the trail.**

```
🧾 *Receipt* — 24 Nov 2026, 2:12 pm
```

The clock changed with it. The base writes `2:12 pm` everywhere else now, so
a receipt saying `14:12` disagreed with the message directly above it.

### Pleasantries are not small talk

Somebody who writes *"good morning"* or *"how you deh?"* has opened the way
people here open. A shop that answers with a delivery fee has snubbed them,
and they will not say so — they will simply be a little cooler for the rest
of the conversation, and remember it longer than they remember the fee.

```
Shawn ▸ Morning!
      ◂ Morning, Shawn! All well here, thanks. What can I get you today?

Shawn ▸ how you deh?
      ◂ I deh good, thanks for asking 😊 And you? What are we getting today?
```

**"How are you?" is a question**, and gets an answer before the business.
Thanks, blessings and goodbyes are answered too — *"Any time"*, not silence
and not straight back to the order. The warmth is **mirrored, never
outrun**: somebody brisk gets brisk back.

**And the guard had to be taught the difference.** The base strips a
greeting from its own reply once a conversation is under way — *"good
evening"* is not a thing you say to somebody you have been talking to for
five minutes. But it was blind to **who spoke first**, so a customer who
opened with "morning" had the greeting back cut off and was answered with a
fee. It now keeps a greeting that is *answering* one, in any of the four
languages, and still cuts one nobody asked for.

| Kept | Still cut |
|---|---|
| morning · night · how you deh? · wha happenin · hope you well · long time · 你好 | where is my order · 2 bags of rice · how much is delivery |

### How people here say things

The agent reads whatever language or mix somebody writes in. This is the
shorter list of words that mean something **different** from how they read,
where taking them at face value books the wrong thing.

**"Just now" means later.** It is the one that costs money: somebody who
says *"send it just now"* is not asking for it now, and a car at their gate
in ten minutes is a car nobody wanted. The agent asks which, every time.

| They write | They mean |
|---|---|
| just now, jus now | later — **confirm the time** |
| one time | right away |
| soon come | shortly, but vaguely — confirm |
| tomorrow morning | any time before about noon — confirm |
| how much it is? | what does it cost? |
| abee · me deh · nah · me ah come | we/us · I'm fine · no · I'm on my way |

It understands all of it and replies in clear English with a light local
touch — and deliberately does **not** perform heavy Creolese back at
somebody unless they are writing that way themselves, because that reads as
mockery from a business.

**The road is a real thing.** Rain and flooding, the Demerara Harbour
Bridge, East Bank traffic and power cuts all delay deliveries. When a
customer raises one the agent takes it seriously rather than brightly, and
it is one more reason the base never promises a time.

**Holidays** — Mashramani, Phagwah, Easter, Arrival Day, Independence,
CARICOM Day, Emancipation, Eid, Youman Nabi, Diwali, Christmas, Old Year's
Night — are greeted where one is plainly in hand, and never assumed to be
anybody's.

**An emergency is not a delivery.** An accident, a fire or a threat to life
gets **911 police, 912 fire, 913 ambulance** first, before anything about an
order.

**A landmark is an address.** The base has always *accepted* one — "the
yellow house by the mosque" is taken as an address on purpose — but the
question never said so, and somebody with no lot number thought they were
stuck. It now asks for "lot number and road, or a landmark".

### What the base calls people

**Two names, and which one depends on the job — never on the person.** The
same associate may carry a bag at noon and a passenger at four.

| Carrying | Called |
|---|---|
| An order, the shopping, a parcel | a **delivery associate** |
| A passenger | a **chauffeur** |

Both words, every time, in every language — and never the local trade word,
which always reads back as "delivery man" or plain "driver":

| | Delivery | Taxi |
|---|---|---|
| English | delivery associate | chauffeur |
| Spanish | `asociado de entrega` | `chófer`, never `conductor` |
| Portuguese | `associado de entrega` | `chofer`, never `motorista` |
| Chinese | `配送专员` | `专车司机`, never `司机` |

A parcel is carried by a delivery associate **even though it goes in the
same car**. Only a passenger makes a chauffeur.

The agent is told this, and the base's own fixed messages already obey it —
but a prompt is a request, not a guard, so the suite reads every taxi string
in all four languages and fails if any of them says "driver".

## 2. For the base

Send `help` to the base number for this list at any time.

### The order queue

| Command | What it does |
|---|---|
| `orders` | Open orders. Also `open`, `queue`, `list` |
| `7` | One order in detail |
| `7 confirm` | Accept it |
| `7 ready` | Food is up — an associate is sent |
| `7 uplifted` | Note the time it left the counter; nothing else happens |
| `7 on the way` | Dispatch; the customer is told |
| `7 delivered` | Close it; the customer is told |
| `7 cancel` | Cancel it — you are asked why |

### Job numbers

**The three letters say what the job is. The number is the job.**

| | |
|---|---|
| `ORD-00041` | A restaurant order |
| `GRO-00042` | Groceries off the base's own shelves |
| `PCL-00043` | A parcel |
| `TXI-00044` | A taxi |

**One counter runs under all four**, so `TXI-00044` and `GRO-00042` are two
different jobs and there is never a second number 42. That is what keeps
`7 delivered`, `7 confirm` and every reply button working: the bare number is
an answer because it means exactly one job in the whole shop.

**Only the digits are read.** `7`, `ORD-7`, `txi-00007` and `PCL-7` all find
the same job — somebody reading the wrong three letters off the card above is
still asking about a job that exists, so they get it rather than an error.

`TXI` and not `TAX`: beside a fare, on a receipt, that word is a levy.

**Orders placed before this change keep the numbers they were given.** They
all say `ORD`, whatever service they were — receipts, the audit trail and
customers' own chats refer to them, and history that changes underneath you is
worse than history that is inconsistent. `ERR` and `COL` are held back for the
errand and collection services, so nobody picks letters that clash later.

### People and money

| Command | What it does |
|---|---|
| `where` | Where the associates are, and when each was last seen |
| `where rohan` | Ask one of them to share a fresh pin |
| `zones` | Where the work is, against where the people are |
| `stand rohan Diamond` | The place an associate works from — `base` still works |
| `ratings` | What customers thought of it, by associate and by outlet |
| `cash` | What each associate has collected today |
| `change number <name> <new number>` | An associate has a new SIM — see §11 |
| `7 history` | Everything that happened to order 7 |
| `backup` | The trading record, sent to you here |
| `wanted` | What customers asked for and you did not have |
| `streets` | Streets customers asked about that the base cannot place |
| `street Garnet Street = Kitty` | Tell the base where a street is |

### Reward points

**Five per cent of what a customer pays to be reached, given back as points.**

| | |
|---|---|
| $10 of **delivery charges** | 1 point |
| $10,000 of delivery charges | 1,000 points |
| **1,000 points** | **$500 off an order** |

**The delivery charge earns, not the shopping.** That has a consequence worth
knowing before a customer points it out: the tariff runs from $500 in
Georgetown to $5,000 at Parika, so somebody at Parika reaches a reward in two
deliveries and somebody in Kitty needs twenty. The scheme pays back the people
who pay the most to be reached — the dearest to serve and the easiest to lose
— which is a defensible thing to do, and a different thing from rewarding the
biggest shoppers.

A **parcel's fee** is a delivery charge and earns. **A taxi earns too** — on
the whole trip, the quoted fare and the waiting together. This page said for
a long while that a taxi earned nothing, on the reasoning that the fare is
settled in the car; the code has never agreed, and it is right. The fare is
the base's own arithmetic over its own tariff, and the waiting is counted in
minutes the base recorded, so there is nothing to guess. A taxi's points are
printed **on its receipt** rather than in a message of their own, because a
passenger standing on a pavement should get one thing to read.

**Points are credited when the goods arrive**, never when the order is placed.
Cancelled, returned, never delivered — nothing earned. A reward *spent* on an
order that then comes back is **given straight back**.

```
⭐ *+500 points* on this delivery.
You have *1000 points* — that is *$500* off an order, whenever you want it.
Just say *use my points*.
```

### The name is the registration

**200 points to a new customer, for giving their name.**

There is no sign-up screen, because there was never anything to sign up to.
The base has had their number since their first message — WhatsApp brought
it — so the name is the one thing it cannot know, and it already asks for it
at checkout. The gift is paid for that, on the question that asks it:

```
◂ And what name is the delivery in? First order with us, so we will put
  *200 points* on your account once this delivery arrives — *1000 points*
  is *$500* off an order.
```

**What that line may not say is what the points are worth in money.** Points
convert in whole rewards only, 1,000 of them for $500 off, so two hundred of
them buy **nothing at all** on their own — `valueOf(200)` is zero. An
earlier draft of this offered a figure in dollars, which is the arithmetic
of a fraction of a reward and a promise the scheme cannot pay. The rate is
the honest thing to say instead: this many points now, and this many buys
that much off.

**Credited when the first delivery arrives, never when the name is typed.**
Every other point in this scheme already waits for the door, and a gift that
paid out on a word typed into a chat would be a gift to anybody with a spare
SIM. On arrival it costs nothing that was not already spent serving a real
customer at a real address. It arrives beside what the delivery itself
earned, on its own line, because they are two different things:

```
⭐ *+50 points* on this delivery.
🎁 *+200 points* to welcome you — thank you for your first order.
You have *250 points* — *750 to go* for $500 off.
```

**Once per number, for ever.** Enforced by the points ledger's own unique
index rather than by a flag somebody has to remember to set, so a re-sent
delivery notice, a status re-applied by a dispatcher and a retry after a
crash all land on the same row. Somebody who never gave a name gets nothing,
because there is nothing to pay for.

A **taxi passenger is never offered it in words** — the fare question belongs
to the agent, not to a fixed string — but the gift still lands, on the
receipt, the first time they arrive somewhere. Set `WELCOME_POINTS` to change
the figure, or to `0` to switch it off. **200 is a fifth of the way to a
reward** — what four $500 Georgetown deliveries earn — which is a head start
rather than a token.

**Short of a reward, the distance is counted in points, never in money still
to spend.** The base is the delivery charge, so "spend $8,200 more" would
read as *pay us more in fees* — and nobody can go and acquire points anyway.
What they can do is order again, so the second line says that instead,
priced from the delivery that has just concluded:

```
⭐ *+180 points* on this delivery.
You have *180 points* — *820 to go* for $500 off.
About 5 more deliveries to Diamond.
```

**The deliveries line names the delivery that just concluded, not the one on
the order.** ORD-00005 was booked to Uitvlugt and redirected to Stanleytown
while it was on the road — and the congratulation that followed it offered
*"about 2 more deliveries to Uitvlugt"*, naming the one village the customer
had just moved the delivery away from. The zone saved on a customer's record
is where they usually are. The zone on the **order** is where this one went,
at the fee it actually charged, and that is the delivery being congratulated.

When somebody simply asks about their points with no delivery in hand, the
same rule applies one step back: the last delivery they actually took, rather
than the zone on the record, which may be months old or an address they have
since moved away from. A taxi is not read as a delivery — a fare is a
different figure about a different thing.

**The deliveries line appears only when it is five or fewer.** Past that it
stops being encouragement: a Georgetown customer two deliveries in is
eighteen away, which is true and is not an advertisement. The points to go
are always shown, so nothing is hidden — the shop just does not volunteer the
harder number, and the line comes back as they get close:

```
You have *100 points* — *900 to go* for $500 off.

...later...

You have *800 points* — *200 to go* for $500 off.
About 4 more deliveries to Georgetown.
```

Where the shop has never learned where somebody lives, the second line is
left out rather than guessed at.

**It is spent only when asked for.** Somebody saving for something must be
able to buy a bag of rice without their $500 going on it. On the receipt it is
a deduction, so the customer can see the money:

```
2 x Karibee Parboiled Rice — $3,700

Reward −$500
*Total $3,200* — paid in cash
```

The total is stored **net**, so the cash the associate collects, the day's
takings and the backup are all right without knowing the scheme exists.

**It is a ledger, not a balance.** Every point says which order earned or
spent it and when, so a customer who says "I had more than that" can be
answered rather than contradicted.

### Ratings

After a delivery the customer gets **one tappable list of five stars**, as its
own message. The one above it closes the order and carries the receipt and the
goodbye; a question underneath all that is read as part of the signature.

```
How did we do with ORD-00042?
              [ Rate this order ▾ ]

   ⭐⭐⭐⭐⭐  Perfect — nothing to fix
   ⭐⭐⭐⭐   Good — small things
   ⭐⭐⭐    Alright
   ⭐⭐     Not good
   ⭐      Bad — please get in touch
```

**Four stars or five ends there.** Nobody is interviewed about a delivery that
went well. **Three or fewer** gets one question — *what went wrong?* — and
whatever they write is sent to `STAFF_NUMBERS` whole, with the order, the
outlet and who delivered it. The shop is told the moment the stars arrive, not
only when the words come: most people tap and never write, and two stars with
no explanation is still worth knowing today.

| Rule | Why |
|---|---|
| Asked once per order, ever | A second ask is nagging |
| At most once a fortnight **per service** | Somebody who orders weekly and is asked weekly mutes the shop — but their taxi is asked about on its own account |

`RATING_EVERY_DAYS` sets that fortnight. **`0` asks after every single
delivery and trip**, which is what you want while testing the thing and what
you would regret in trade.

**If a rating did not appear, it is one of four things**, and in this order:
the customer was asked about that service inside the quiet period; the job
ended as cancelled or returned rather than delivered; the customer had not
messaged the shop in 24 hours, so the closing notice went as a template and a
template cannot carry a list; or that order had already been asked about
once.
| Never on a cancelled or returned order | The shop already knows it went wrong |
| Taxis and parcels too | A taxi is the one service where nobody from the shop sees the customer |

**The fortnight is counted per service, not per customer.** Groceries on
Monday must not silence a ride on Thursday: the two have nothing to do with
one another, and a taxi is the only job where the shop never sees the person.
The cost is that somebody using all four services inside a fortnight could be
asked four times, which is the price of hearing about each of them.

**A parcel's question goes to whoever booked it**, not to the recipient — the
sender is the one the shop can message, and often the one who paid. You hear
from the person who arranged it, not from the person who met the associate at
the door.

**A typed number works as well as a tap, but not for as long.** A tap can only
have come from the list, so it counts for two hours. A bare `2` is the second
service on the menu, the second kitchen, the second aisle — so it means two
stars only for **fifteen minutes** after the question, and is a menu choice
again afterwards. Getting that wrong does not lose a rating, it eats somebody's
order. A message with anything else in it — *"4 bags of rice"* — is never a
rating.

If the customer answers with something else entirely, the question is let go
rather than left in the way.

### Who gets offered a job

**Nearest first, widening on a timer.** Nearest is not measured from a live
pin — no associate is asked to share their location. It is measured from
**where each of them last finished a delivery, and when**, which is a fact the
order already records.

| Ring | Who | Then |
|---|---|---|
| 1 | Finished in the **same band** within **5 minutes** | wait **20s** |
| 2 | Finished anywhere on the **same corridor** within **10 minutes**, plus ring 1 | wait **15s** |
| 3 | **Everybody** | — |

A band is "East Bank near"; a corridor is the whole East Bank road. Neither
needs a pin at either end, which matters because most addresses here arrive as
words.

**Nobody loses a card when the offer widens.** Each ring adds people; the
first to accept takes the job and the rest are told it has gone.

**An empty ring is not waited on.** If nobody finished in that band, there is
no response to wait for, so it falls straight through to the next — which is
also why a kitchen marking food ready is told *dispatched* or *waiting* based
on what has actually happened, not on what a timer will do later.

**A job whose pickup the tariff cannot place goes straight to everybody.**
Everyone is equally near an address nobody recognises. An associate who has
finished nothing is not penalised either: they are simply not in the narrow
rings, and ring 3 is everybody.

Set any wait to `0` to switch the staging off.

| Setting | Default | |
|---|---|---|
| `DISPATCH_BAND_MINUTES` | 5 | How fresh a drop-off must be to count as "there now" |
| `DISPATCH_BAND_WAIT_SECONDS` | 20 | Before the corridor is told |
| `DISPATCH_CORRIDOR_MINUTES` | 10 | How fresh it must be to count as "on that road" |
| `DISPATCH_CORRIDOR_WAIT_SECONDS` | 15 | Before everybody is told |

### Coverage

`zones` answers two questions in one place, because neither is any use alone:
**where the work is** and **where the people are**.

```
*Coverage* — last 30 days, 32 jobs

*Georgetown* $500 · 7 jobs
   — nobody based here
*East Bank* $1,600 · 7 jobs
   Shanta (1 on duty)
...
*Most driving with nobody based there:* East Bank near — 7 jobs at $800.

_Wayne has no base set, so they are counted in none of these bands._
```

**A delivery is counted by where it went; a parcel or a taxi by where it
started.** The base is always one end of a delivery, so the other end is the
interesting one — but a parcel begins wherever the sender is, and that is
where an associate has to be standing.

**The gap it names is ranked by road, not by job count.** Seven runs into
Georgetown and seven up the East Bank are the same number and nothing like
the same argument: one is a city round somebody is already doing, the other
is seven trips up a highway. Jobs × the band's fee is the closest thing to
"how much driving" the base can know.

**Nobody is assumed to be anywhere.** An associate with no stand is counted
in no band, and the report says who they are — otherwise every line reads as
a gap that may not be one.

`stand <name> <place>` sets where somebody works from: `stand Shanta
Diamond`, or `stand Shanta at Mon Repos` when either half is two words. The
place is checked against the delivery tariff before it is saved, because a
stand the tariff does not recognise would simply never appear in the report
and the base would be left believing a coast was covered.

It is called a **stand** the way a taxi stand is where a car waits its turn,
because **the base** is now the whole operation — the thing that dispatches.
One word for two things is the sort of ambiguity that bites a year later.
`base` still works and always will: nobody should be told *"I don't
understand"* for a word that worked yesterday.

**Nothing here changes a price or a dispatch.** It exists so the decision
about where the next associate belongs is made from figures rather than from
the map.

### Restaurants

| Command | What it does |
|---|---|
| `outlets` | The restaurants on the system |
| `new outlet` | How to add one |

**Send a photograph of the menu** to start. Repeat for more pages, then:

| Command | What it does |
|---|---|
| `draft` | Show what has been read off the photographs |
| `publish` | Put it on the menu |
| `discard` | Throw the draft away |

Once it is published:

| Command | What it does |
|---|---|
| `hours KFH Mon-Sat 10am-10pm` | Trading hours |
| `number KFH 5926123456` | The kitchen's own WhatsApp |
| `minimum KFH 1500` | Smallest order they will cook |
| `fee KFH 700` | Delivery fee for their orders |

**Share a location pin** to set where the associate collects from.

Anything the menu photographs showed as alcohol or tobacco is left out, and you
are told how many were dropped.

### What you cannot do

Clock an associate on or off. A shift record somebody else can edit is not a
record of hours worked.

---

## 3. For delivery associates

### Who counts as one

**The base's own list of associates decides who gets offered work.** A number
in that list, marked active, is offered jobs and gets the associate commands.
A number that is not in it is a customer, and is answered by the shopping
agent.

Set `active = 0` and they stop being offered anything, keeping their name,
their history and their cash on file. That is how somebody comes off the road.

`DRIVER_NUMBERS` is a **seed, not the list**. Every number in it is written
into the directory on the first boot that sees it, and then it is finished:
later edits go to the directory. It is never applied twice, so a name or an
`active = 0` set through the base survives the next restart.

Before this there were two lists that never met. Dispatch offered every job to
`DRIVER_NUMBERS` and nothing else, so a shop could import its associates, see
them listed, watch one clock on — and every job still went to whoever was
named in an environment variable. Somebody in the directory and not in the
variable was invisible: the log said *"nobody is clocked on"* while they stood
there clocked on, and if their number happened to be a shop's, the router fell
past them and answered with the kitchen commands.

### They have to say something first

**WhatsApp will not carry a job card to a number that has never messaged the
shop.** Meta only allows a free-form message within 24 hours of that number's
last message *in*, so an associate who has never opened the chat cannot be
sent anything at all. One message from them — `on` is enough — opens it.

The base now says so at boot rather than leaving it to be discovered:

```
[associates] +8673464384 (Wayne Jacobs) has never messaged the base —
             nothing can be sent to them until they do
```

and the same warning goes to `STAFF_NUMBERS`.

**`sent` on `/health` means Meta accepted the message, not that anybody got
it.** A valid-looking number that is not on WhatsApp is accepted with a
message id and then silently never delivered. `/health` now carries Meta's own
verdict alongside the send count:

```
"outbound": { "attempted": 11, "sent": 11, "failed": 0 },
"delivery": { "delivered": 9, "read": 7, "failed": 2,
              "lastFailure": "+8673464384 — (131026) Receiver is incapable of
                              receiving this message" }
```

`outbound.failed` is the Graph API refusing a message — a bad token, a shut
window. `delivery.failed` is Meta taking it and finding nobody to give it to.
The two have different fixes, so they are counted separately, and every
undelivered message is logged with the number it was addressed to.

Send `help` to the base number for this list.

| Command | What it does |
|---|---|
| `on` | Clock on. Sharing a location pin also does it |
| `off` | Clock off |
| `jobs` | What is waiting, and what you are already carrying |
| `7 confirm` | Take a parcel or a taxi — there is no kitchen to accept it |
| `7 uplifted` | You have it, or the passenger is in the car |
| `7 delivered` | Dropped off |
| `7 nobody there` | Nobody at the door, or no passenger at the pickup |
| `7 details` | Everything about it: who, the number, the door, the cash |
| `7 pin` | Ask the customer for the exact spot |
| `7 transfer` | Hand order 7 to another associate |
| `fare A to B` | What that trip pays, before you agree it |
| `cash` | What you are holding this shift |

### Booked, in writing

Reported from the live base: a passenger booked **two cars** and was never
told either was booked. What reached them was the model's own reassurance —
*"I'll let you know as soon as a car's on it"*, *"Nothing more needed from
you"*, *"Right you are"* — with no job number, no fare, nothing they could
hold anybody to.

A grocery order has had its own fixed confirmation since the beginning. A
taxi had none: `book_taxi` handed the model the words and trusted it to
pass them on, which is the one thing a message with a right answer and no
judgement in it must never depend on. **The base sends it now:**

```
✅ Booked — trip *TXI-00031*.
Stabroek to Diamond
*Fare $1,800*, payable to the chauffeur. Waiting after pickup is
charged separately.

I am looking for a car now and will tell you the moment one is on the way.
```

**And a worse fault underneath it.** `assembleReply` forwarded images,
buttons, lists and pin requests from a tool's queue — and silently dropped
plain text. So the one tool that queued a sentence, *"Asked your chauffeur
about Zeelugt — nothing changes until they say so"*, had it thrown away
every time, while the model was told it had already gone out and to say
nothing more about it. The passenger got neither. The base went quiet at
exactly the moment it had something to say.

Queued text is now sent, first, and the model's prose is dropped when it
only says the same thing again.

### Asking what a trip pays

A passenger at a kerb asks what a trip costs, and until now the only way for
the associate to find out was to start a booking or ring somebody. The
tariff has had the answer the whole time; nothing let a driver ask it.

```
Rider One ▸ fare Georgetown to Mahaica

◂ 🚕 *Georgetown → Mahaica*: *$3,500*

  ⏱ *Waiting:* $30 a minute, from the first minute.
```

It is a **question, not a quote**: nothing is written down and no trip
exists. The figure is the same one `book_taxi` puts in front of a passenger,
which is the point — a driver told $3,500 at the kerb and a passenger shown
$3,500 in the chat are not about to have an argument.

Typed the way a tired person types one-handed, and read the same way every
other place name in the base is read:

| | |
|---|---|
| `fare Georgetown to Mahaica` | the plain form |
| `fare Georgetown Mahaica` | `to` is optional — the tariff decides where the first name ends |
| `fare gt to mahica` | aliases and misspellings, as everywhere |
| `fare Mahaica` | from where they last pinned, and it says so |
| `how much Diamond to Timehri` | `price`, `cost` and `how much` all open it |

**A name that means two places names both, with both figures.** Golden Grove
is $700 on the East Bank and $4,100 on the East Coast, and quietly picking
one would send somebody to a kerb with the wrong number:

```
◂ 🚕 *Golden Grove* is more than one place. Which one?

  • Golden Grove East Coast — *$4,100*
  • Golden Grove East Bank — *$700*

  Ask again with the full name.
```

**A place the tariff has never heard of is named as the problem**, not
shrugged at — *"The tariff does not carry *Narnia*. Agree that one with the
passenger."* A driver who asks a fair question and gets "I don't know" does
not ask twice, and the next passenger gets a figure somebody invented.

Whoever is running the base can ask it the same way, since they are the one
on the telephone to a passenger asking what a trip costs.

### The rules

**As many as you accept.** This base runs with
`MAX_JOBS_PER_ASSOCIATE=0` — no cap. Nothing is ever held back for being
busy: a taxi booked while you are mid-delivery still reaches you, and two
orders from one kitchen are one trip rather than a refusal.

Set it to `1` for the strict rule — nothing new may be uplifted while an order
is still undelivered, so the base knows each associate is holding exactly one
thing. The refusal repeats the whole job card, because the original is buried
up the chat by then. Any number above 1 is that many at once.

With a cap in force, **a busy associate is offered nothing at all**. The job
waits and is offered again when they finish or somebody clocks on.

`/health` reports `maxJobsPerAssociate` — the figure actually running, which
settles it when the blueprint and the Render dashboard disagree. They did:
`render.yaml` declared the key twice, as `0` and again as `1`, and until that
field existed nothing said which of them the base was obeying.

**Work as long as you choose.** The rolling cap is **off**
(`ASSOCIATE_MAX_HOURS_PER_DAY=0`): the base refuses nobody for hours. It used
to answer `on` with

```
🛑 You have worked 12 hours in the last 24.

The limit is 12. You can clock on again from 8:00 am.
```

and that is now gone. Fatigue is the associate's call and the base's to watch,
not a figure in a config file. The cap still exists and can be put back with a
number in Render; nothing about it was removed.

**A clock-in still lasts twelve hours — but it asks before it ends.** The lapse
is there for whoever forgets to clock off: without it a forgotten shift sends
job cards at three in the morning, and after two of those somebody mutes the
chat and is lost for the shifts that matter. For an associate still out
working, though, the lapse was *silent* — the jobs simply stopped arriving,
which from a saddle reads exactly like a shop with no work.

A quarter of an hour before it runs out, the base asks:

```
🛵 Still out, Shawn?

You clocked on nearly 12 hours ago, and a clock-in runs out after
that so nobody gets job cards in their sleep.

Tap below and the jobs keep coming. Ignore this and you will be
clocked off shortly — nothing you are already carrying is affected.
                            [ Yes, still working ]  [ Clock off ]
```

*Yes, still working* starts a fresh twelve hours, so somebody can work round
the clock a tap at a time. **The hours already worked still stand** — a tap
restarts the lapse, never the tally, so putting the cap back later cannot be
got round by tapping.

Asked **once per stretch**, and only inside a narrow window: a quarter of an
hour either side of the twelve-hour mark. Somebody who went home at midnight
without clocking off gets the question once and nothing after it. If the
service is restarted through that whole window the question is missed and they
clock on with `on` as before — a missed question, not a wrong one.

`DUTY_CHECK_IN_MINUTES=0` makes the lapse silent again. `/health` reports it.

An order already in your hands is always yours to finish — none of this ever
strands a delivery.

**A busy few days can lift both, with an end date.** In Render:

```
ASSOCIATE_HOURS_OVERRIDE=24
ASSOCIATE_HOURS_OVERRIDE_UNTIL=2026-11-21
```

Round the clock through the end of the 21st, in Georgetown time, then twelve
again on its own. Both limits move together — a rolling cap of 24 with a
clock-in that still lapses at 12 just clocks somebody off at lunchtime and
lets them clock straight back on.

**The date is the point.** A cap lifted by hand is a cap somebody has to
remember to put back, and nobody remembers on the Saturday of a busy week.
This one expires whether anyone is watching or not, and says so at boot:

```
[duty] 24 hours a day until the end of 2026-11-21, then back to 12
```

`/health` reports `dutyHours` with the limits in force and the override if
there is one.

One thing to know before lifting it. The twelve-hour lapse is also what closes
a shift somebody forgot to end. At 24 there is no automatic clock-off for a
day, so an associate who forgets `off` stays on duty — and since the base only
takes orders while somebody is on duty, it will keep taking them. The *still
out?* question moves with the override, so it arrives at the 24-hour mark
instead of the 12-hour one: the one check on a forgotten shift arrives a day
late. Worth a word with whoever is working those days.

### Nobody on the road

The base refuses to take work it cannot carry: with no associate on duty,
an order, a parcel and a taxi are all turned down. That part is old and
right — an order taken with nobody out is food packed for a counter.

**What was wrong was everything after the refusal.** A passenger who had
given his pickup, his destination, four passengers and no luggage was told:

> Message me when you are ready and I will check again straight away.

He *was* ready. The base was not, and the sentence handed him the next move
anyway — then forgot him completely. Nothing was recorded, nobody was told,
and the booking it was holding sat there until he thought to ask again.
Most people do not ask twice.

So two things changed.

**The wait belongs to the base.** Every refusal — the agent's three tools,
and the base's own checkout gate — now says there is nobody out, says
nothing about when, and never asks the customer to say when *they* are
ready. The checkout gate used to be worse than the agent: tapping *Book it*
with nobody out returned `checkout_failed`, *"Something went wrong placing
that"*, to somebody whose only problem was that the base had no driver.

```
Ann ▸ [ Book it ]

◂ There is nobody out on deliveries just now, so I cannot get this to
  you yet.
  Your list is held exactly as it is — 2 items, $5,500, delivery to
  Diamond.

  Nothing for you to do. I will come straight back to you the moment
  somebody is on the road.
```

**And the base keeps that promise.** Whoever is turned away goes on a
waiting list, with what they asked for in the base's own words. When an
associate comes on duty the base goes back to them:

```
◂ 🛵 Somebody is on the road now.

  2 items, $5,500, delivery to Diamond

  Shall I place it?
                              [ Place it ]  [ Not now ]
```

*Place it* runs the gate it was refused, so nothing is booked behind
anybody's back and a figure twenty minutes old is agreed again. *Not now*
clears them, and for a taxi the car passes to the next one waiting rather
than being wasted.

##### A ride's callback carries the fare, because the question needs it

**Reported from the live base.** Nobody was out, so a trip from Kitty to
Diamond was held. A car came back and the passenger was asked:

```
◂ 🚕 There is a car on the road now.

  Kitty to Diamond — still on?
                              [ Yes, send it ]  [ Not now ]
```

He tapped *Yes, send it*, and **only then** saw the price:

```
◂ Your fare is *$1,800*, payable to the chauffeur. Waiting after
  pickup is charged separately.
                   [ Book it ]  [ Change destination ]  [ Cancel ]
```

Two messages and two taps to answer one question — and the first question
could not be answered honestly at all. *"Still on?"* at a figure nobody has
quoted is not a thing a person can agree to. He was being asked to say yes
to a price he had not been shown, and then shown it.

**So a ride's callback carries the fare with the news:**

```
◂ 🚕 There is a car on the road now.

  *Kitty* to *Diamond*
  Your fare is *$1,800*, payable to the chauffeur. Waiting after pickup
  is charged separately.
                   [ Book it ]  [ Change destination ]  [ Cancel ]
```

*Book it* is the yes. *Cancel* is the no. **Change destination** is the
answer the two-button version had no room for at all — and it is the
commonest one, because somebody who balks at a figure usually wants a nearer
destination rather than no taxi. It keeps the pickup and asks only where
they are going.

**A trip the tariff cannot place** still gets the news and the same three
answers, and says what it does not know rather than inventing a figure:

> 🚕 There is a car on the road now.
>
> *Somebody's Camp* to *Diamond*
> Your chauffeur will agree the fare with you — it is not a trip the
> tariff prices.

**The figure is written down as seen when the message goes out**, and that
is the hinge the whole thing turns on. A car is booked only at a fare this
passenger has actually been shown; show one without recording it and the
*Book it* tap puts the same figure up a second time — the exact
long-windedness this removed, reappearing at the other end.

**A delivery and a parcel are unchanged.** Their charge was agreed at the
checkout gate before they were ever refused, so *"2 items, $5,500, delivery
to Diamond — shall I place it?"* has nothing missing from it. A ride's
figure was never quoted at all, because there was no car to quote one for.

**And it does not reach over something already under way.** Writing the trip
down changes the service, and changing the service forgets the pins — right
when a customer switches service themselves, wrong for a message the shop
sends hours later. Somebody half way through a parcel, or holding a basket,
gets the old *still on?* form instead, which writes nothing; the tap
switches them over then, with their own say-so in front of it.

**Who is told, and why they differ.** A delivery or a parcel **queues**: one
associate can take Ann's order and three behind it, which is how the base
has always worked, so everybody waiting for one is told. A ride does **not**
queue: four people standing at Kitty need a car now, and telling two
passengers there is a car when there is one is the same lie told twice. So
taxis are told **oldest first, one per associate arriving**.

**It fires on both ways on to duty** — typing `on` and sharing a pin. That
also closed an older hole: the pin path set duty but never called
`offerWaitingWork`, so an associate who started their day by sharing their
location was never handed the job already cooked and waiting.

**The window is two hours** (`WAITING_LIST_MINUTES`, 0 switches the list
off). A car wanted at noon is no use at three, and *"somebody is on the road
now"* three hours later reaches a person whose plans have changed and reads
as the base wasting their time twice. It is also what keeps the promise
inside WhatsApp's 24-hour service window. Asking again replaces the row
rather than adding one, and nobody is told twice for the same ask.

**If the car goes between the message and the tap** — the associate clocks
off, or takes the only job going — the tap is not a booking and not an
error:

> Sorry — that one has just been taken. You are still first in line, and I
> will come back the moment there is another.

They keep their place, because they have just said they still want it, and
both ends stay with the row so the next car can be offered the same trip.
**That check moved onto *Book it*** when the fare moved into the first
message. It had to: `book_taxi` does refuse with nobody out, but the model
would be left to word it, and the sentence somebody is owed here is not
*"nobody is on duty"* — they were promised a car thirty seconds ago.

**And a booked ride ends the wait, whichever way the booking came.** Found
by a check while the above was being built: the row used to be cleared by
the *Yes, send it* tap and **nowhere else**, so every other road to a
booking left it standing and the next associate to clock on was sent back to
offer a second car for a trip already booked. Somebody turned away at eleven
who simply asked again at noon hit it too, long before any of this changed.
It is cleared where the job is created now — and only a **ride's** row,
because the list holds one row a phone and a shopper waiting on groceries
must not be dropped off it for booking a taxi.

That last guard shipped with nothing holding it in place: removing the
condition drew **zero** failures, because every check around it books a taxi
for somebody whose row is a taxi's, so clearing the row carelessly looked
identical to clearing it carefully. The behaviour was asserted and the guard
around it was not. A shopper now goes on the list for their groceries, books
a car in the meantime, and the suite checks the groceries are still there
afterwards — which draws three failures the moment the condition goes.

`/health` reports `waitingForACar`. A number that stays high while
`associatesOnDuty` is 0 is the base losing work it already had in its hands.

**Only yours to close.** You cannot deliver, return or close an order that is
not with you. If somebody hands you their job, they send `<order> transfer` and
choose you.

**You cannot cancel.** Whatever has gone wrong at a door, voiding the order is
not the answer. Deliver it, or ring the base.

### Handing a job over

```
Rider One ▸ "72 transfer"

🤝 Who is taking ORD-00072?
                              [ Rider Two ]  [ Rider Three ]
```

Only associates on duty and carrying nothing are offered. Tap one, or name them
directly with `72 transfer rohan`. **Nobody else is told** — not the other
associates, not the customer.

The one taking it receives the whole job card on their own phone, and the
delivery code then expects their input.

---

## 4. For restaurants

A kitchen messages from its own number and sees only what it needs to cook.
Never the customer's address or telephone number.

| Command | What it does |
|---|---|
| `orders` | Orders waiting on you |
| `7 confirm` | Accept it |
| `7 ready` | Food is up — an associate is sent |
| `7 uplifted` | Note that it left your counter |
| `7 cancel` | You cannot make it — you are asked why |
| `deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500` | An order you took on your own telephone — number, who to ask for, address, meal price; a second line says what is in the bag |
| `pause` / `open` | Stop and restart new orders |
| `We are open` | The same as `open`. See below |
| `sold out CHK-01` / `back CHK-01` | One dish off and on the menu |

**Ready is not offered until you have confirmed.** WhatsApp has no greyed-out
button, so the only way to stop a cook marking food ready for an order nobody
has accepted is to leave the button off until then.

### Saying you are open each morning

**Send `open` at the start of every day.** A sentence does just as well: *We are
open*, *Good morning, we are open and ready to take orders*, *We are open for
orders*, or your restaurant's own name, *A Taste of Guyana is open*.

It does two things. It switches your orders on if you had paused, and it opens
WhatsApp's 24-hour window, without which your order tickets are held.

The first time each day you get this, always with the fact on the first line:

> Thank you, A Taste of Guyana. You are now taking orders. ✅
> Have a productive day!

After a pause later the same day it is short: *Thank you. A Taste of Guyana is
taking orders again. ✅*

If you write outside your own hours, it says when your orders begin instead of
saying they have. Your hours still hold customers back until then, so if you are
open earlier than usual, ring the base to change them.

**What does not count.** The whole message has to say you are open and nothing
else. *Are we open?*, *We are not open today*, *We open at 10*, *We will be open
later* and *We are open but no chicken* all leave your orders exactly as they
were. Opening also does not confirm an order, change your hours, or put a
sold-out dish back.

There are twenty-one greetings. Each restaurant goes through them in order and
sees every one that suits the hour before any comes round again, so a kitchen
that writes each morning goes fourteen days without a repeat. A grocery is not
sent the ones about cooking. They are in `src/kitchen-open.ts`.

---

### A QR code that takes a customer straight to the menu

Asked for: *"i want a QR code that takes the customer straight to their
menu."* One code per restaurant. Scan it and WhatsApp opens with the message
already typed; tap send and the menu arrives. Two taps from a sticker on a
counter to a list of food.

```powershell
npm run qr
```

One SVG per restaurant into `data/qr/`, the link each one holds printed
beside it. `npm run qr -- KFH` for one of them, `-- --all` to include
groceries, `-- --show` to see the code in the terminal before printing it.

A code for a PLACE rather than a shop takes the code word first and the place
after it — `npm run qr -- TAXI stabroek market`, `npm run qr -- PARCEL`, or
`npm run qr -- HERE stabroek market` for the one that asks taxi or delivery.
A place the books do not hold is refused rather than printed.

#### What the code holds, and why it is not the WhatsApp link

The obvious contents is `wa.me/<number>?text=<message>`, which needs no server
at all. It is the wrong thing to print, for two reasons.

**A sticker cannot be edited.** The number in it is the number for as long as
it is on the wall, and so is the wording. Put the shop's own short address in
it instead and both move to the server: a new number, a reworded prompt, a
restaurant that renames itself — one deploy rather than a round of reprints.

**And it is shorter, which matters in print.** The redirect URL is 44
characters and fits a **version 4** code, 33 modules across. The WhatsApp link
with its message is 120 or more and needs **version 7**, which is 45 modules
in the same square of paper — so every module is two thirds the size and the
code has to be held closer. The shorter code scans from further away, which is
the whole job of one on a counter.

So the printed square holds this:

```
https://bora-basket-agent.onrender.com/r/KFH
```

and `/r/:code` redirects, 302, to WhatsApp with the message typed. 302 and not
301 on purpose: a permanent redirect is cached by the phone, and being able to
change where it goes is the entire reason the hop exists.

**No customer ever meets an error page.** A printed code is out of the shop's
hands, so an unknown code, a paused kitchen, or a number the base does not
know yet all send the scanner into WhatsApp anyway where there is any way to.
The agent can answer a person; a browser error cannot.

#### The shop did not know its own telephone number

A `wa.me` link needs the number in the form you would dial.
`WHATSAPP_PHONE_NUMBER_ID` is Meta's internal id for that number and cannot be
dialled or linked to, and nothing in this codebase had ever needed the other
form — so there was no setting for it, and adding one means a setting that
goes stale the day the number changes.

It turned out to be arriving on every single message. Meta puts it in the
webhook payload at `entry[].changes[].value.metadata.display_phone_number`,
and `channels/whatsapp.ts` was not reading it. So the base now learns its own
number from the first message anybody sends it, writes it to `meta`, and logs
it if it ever changes. `STORE_WHATSAPP_NUMBER` still wins where it is set, for
a shop that has just moved numbers and cannot wait for traffic.

It is also **asked for at boot**, with the same token every message already
goes out on — one read of the shop's own phone number, which writes nothing at
Meta and creates nothing. Learning it from inbound messages alone was free and
needed no setting, and it arrived too late: measured on the deployed commit,
`/r/TOG` served its 503 page, because a sticker goes on a wall before the
traffic does. The boot line now says which number the codes point at, or says
plainly that they point nowhere yet. No credentials is not a crash — that is
the ordinary state of a dev box.

**The printed artwork does not depend on it either way** — the number lives
behind the redirect, not in the square.

#### The message names the restaurant, so typing it works too

The prefilled text is a sentence a person would write, and **it fits the kind
of shop**:

| | the words the code writes |
| --- | --- |
| a restaurant | *Menu for Kingston Fried Hut, please.* |
| a grocery | *Shopping at Centro de Gangas, please.* |

A grocery has aisles, not a menu. Asking one for its menu is the same mistake
as telling one it is cooking — wrong in a way nobody should have to think
about to notice. The eight lead-ins that go with the shop wording (*shopping
at*, *shop at*, *groceries from*, *buy from* and the rest) are in the reader
too, because **a code whose own message the base cannot read is a sticker that
falls through to the model**. The suite checks that round trip for every
outlet on file rather than for a fixture.

A secret token would have been easier to read at this end and would have
bought nothing. Naming the restaurant means **the same words typed by hand
work as well as the scan** — and that was a real fault, measured on the live
outlets before any of this was built:

| what they send | before | after |
| --- | --- | --- |
| *"I would like to see the menu for A Taste of Guyana Roti Shop & Bakery"* | reached the menu, by the model's judgment, nothing written down | the base opens it and writes it down |
| the restaurant's full registered name | the **grocery** aisles | the restaurant's menu |
| *"Menu TOG"* / *"TOG"* | the welcome menu | the restaurant's menu |
| *"A Taste of Guyana"* — the name on the sign | nothing — see below | the restaurant's menu |

The sentence already worked, by reasoning rather than by rule, with nothing
recorded — the shape of three faults this manual has a section about each. A
printed sticker is the worst possible place for an answer that depends on
judgment, because it is the same words every time and nobody can rephrase
their way out of a wrong one. So the base decides, off its own outlet book,
and hands the model a note; the menu stays the model's to word, in the
customer's language.

#### A scan does not meet the opening screen

The first version of this shipped with the deep link technically working and
the experience wrong, which only running it showed. A brand-new customer who
scanned a sticker on a restaurant's counter got this, before any food:

> 👋 **Welcome to Next Minute Delivery.**
> Please select your language.

A **different company's name**, as the first thing that restaurant's own code
produced. The message was parked and replayed correctly afterwards — the deep
link worked — but they had to answer a question from a company they had never
heard of to see a menu they were standing in front of.

So a scan is not treated as a stranger walking in. Somebody who arrives by one
has already said what they want, in words, so **the language is read off those
words and the screen never goes up**. The welcome that follows is the
restaurant's own.

That is a guess, and a guess has to say how to undo itself, so the welcome
carries one line:

> _Para español escriba **español** · Para português escreva **português**_

**Appended by the base, not asked of the model.** It has to be these words in
these languages and it has to appear exactly once; a line the model is told to
end with is a line it sometimes rewords, sometimes drops, and sometimes writes
in the language the customer is not reading. It stops the moment they say
which language themselves, because it is no longer a guess.

For that line to be true, a **bare language word now switches whenever it is
said**. It used to be read only while the screen was up, so anybody past it
who typed `english` got nothing at all. Nobody types a language and its name
alone to mean anything else.

**And switching keeps the restaurant.** The first attempt at this escape hatch
answered `español` with the four-service welcome — so a Spanish speaker who
scanned a restaurant's code and asked for Spanish lost the restaurant, which
is the exact fault the scan was built to stop. Somebody standing at a counter
asking for Spanish wants that counter, in Spanish.

#### A scan can carry the order with it

A printed code writes one sentence. A web page can prefill one message.
Neither can send a second, so a menu page that takes orders has to put the
kitchen and the order in the same breath:

> Menu for Fatima's Kitchen, please. 2x Chowmein with Beef, 1x Snapper Stew

Measured before any of this was built, on two fresh numbers and in both
wordings: **the language screen, and nothing else**. Four extra words broke
every recognition the base had at once, because all of them matched the
sticker sentence *exactly* — which is what made a scan skip the screen in the
first place.

So the sentence opens the shop and **everything after it is the order**.

**The base reads the order, not the model.** The first two attempts handed it
to the model as prose appended to the note it already had. That note tells it
to welcome the customer and show the menu "straight away. Nothing goes between
the welcome and the menu", and it followed those orders both times: somebody
who had already asked for two chowmein and a snapper stew got the whole menu
recited back at them. Arguing with a standing instruction was the wrong shape.
The base writes the order into the cart and hands the model a note saying what
is already in there.

It reads against **one shop's menu**, which is what makes it safe — five
dishes, not a catalogue. It reads `2x Chowmein`, `2 x Chowmein`, `Chowmein x2`,
`2 Chowmein` and a bare dish name as one. The same dish, chosen the same way,
adds up rather than the second quietly replacing the first.

**What it cannot place, it hands back unread.** "A large one", "whatever is
good", a dish this kitchen does not cook — none are guessed at, and the shop
asks the way a person would. A guess here is somebody's dinner.

**More than twenty of one dish is a question, not an order.** A page on the
internet can send any number it likes, and a kitchen reading "900 snapper stew"
on a Tuesday morning has a problem whether it came from a fat finger or
somebody amusing themselves.

#### "And" is in the food as often as it is between two orders

Three bugs in a row, each found by the suite sweeping every restaurant's menu
rather than the one in front of me.

**One.** Splitting an order on the word "and" tore dishes in half across three
kitchens at once — **Roti and Curry**, **Chicken and Bacon Pizza**, **Sweet and
Sour Pork** — and handed back two things nobody sells.

**Two.** Reading the piece whole instead, `2x Chowmein and 1x Snapper Stew`
came back as **two Snapper Stew**: the dish name matched inside the longer
phrase and swallowed the rest of it. The chowmein was gone, no question asked,
and it would have been charged for and never served.

**Three.** Cutting at every "and" after that, `2x Roti And Curry and 1x Snapper
Stew` came back as **three rotis**, because "2x Roti" and "Curry" each matched
that one dish by a fragment of its name and were added together.

What it does now: read the piece **whole** first, and only then cut at **one**
join at a time, keeping a cut only where **both sides name a dish in full**. A
half-typed name still reads where it stands alone and carries no ambiguity;
where an "and" has to be guessed at, the guess is allowed only on certainty,
and where it cannot have certainty the words go back unread and the shop asks.

#### A size has to travel with the order

A Taste of Guyana sells Chicken Fried Rice at **$1,900 small and $2,600
large**. A page that offers the large and words it as the plain dish shows
$2,600 and has the kitchen charge $1,900 — $700 a plate, lost on a lie told in
the customer's favour, which is still a lie.

So the size rides in the words — `2x Chicken Fried Rice (Large)` — and the cart
stores the choice the way it stores every other choice. A dish that **must** be
chosen for and was not is handed back unread, so the shop asks which size.

#### The menu page is built from the base, not filed away

`GET /menu/<code>` builds a restaurant's page **on every request**. Nothing is
generated and stored, because a stored page drifts, and what it drifts from is
the price somebody is charged. Any restaurant the base knows has a page the
moment it is switched on; there is no second step to forget.

**The page does not take the order.** One that did would need its own checkout,
its own idea of where the customer lives and its own way of agreeing a delivery
fee — a second shop beside the one that works. It writes the sentence, and
WhatsApp carries it to the shop that already knows how to take a delivery, a
name, a pin and a fee.

Each size is **its own line** rather than a choice beside one line, because the
sentence carries one size each, and a page that offers what the sentence cannot
say is a page that lies about a price. A dish whose options the sentence cannot
carry is still printed — the menu stays honest about what the kitchen cooks —
but with "message us" in place of a price the page cannot promise.

**The figure the page shows is the figure the shop says.** The first working
version announced **$8,500 for $8,000 of food**: the cart's total carries a
delivery fee worked out from whatever zone the customer is already on, so a
first-time order was quoted delivery to a place they had not given yet, and the
figure would have moved again when they said Diamond. The shop now says the
food, and the delivery is settled at the place step where the rest of the shop
settles it.

The suite holds the two ends together: for **every line every restaurant's page
offers**, the words it writes are read back by the base as that dish, in that
quantity, **at that price**.

#### Choosing a kitchen hands over its page

A menu read out in a chat window is a menu you have to hold in your head
while you type. The page is the same menu with the prices adding themselves
up, and it writes the order in exactly the words the base reads back. So the
moment somebody is standing in a restaurant, they are told where it is:

**It is a button, not an address to read.** Meta's call-to-action format:
the words sit above it and the link sits behind it, so nobody is asked to
read a hosting address to work out what it does.

> Would you rather tap than type? Our whole menu is here — build the order
> and send it in one go.
>
> **[ Open menu & order ]**

It goes as a message of its own because that shape carries exactly one
button and cannot be bolted onto the welcome. A tap sends the shop
**nothing** - unlike a reply button there is no answer coming back, so
nothing downstream of it needed to change.

**Twenty characters on the label**, and Meta enforces that by rejecting the
whole message rather than shortening it: a translation one character too long
does not produce an ugly button, it produces a welcome that never arrives.
"Click to open menu and order" is twenty-eight and could not be used. The
suite fails if any of the four grows past twenty.

**And if Meta refuses the shape, the words and the link go out as plain text
instead.** This is a message type the shop had never sent before. A welcome
that fails because of a button is a worse fault than a button that does not
appear.

**The word, and the address under it.**

> Put the quantity beside the letter, like *a x2, d x1* — or open the **Menu**
> link just under this list to order from the page.
>
> 📋 **Menu** — build the order on the page and send it in one go:
> https://bora-basket-agent.onrender.com/menu/FK

**WHATSAPP HAS NO HYPERLINKS.** Bold, italic, strikethrough, monospace, and
that is the whole list — there is no way to hang a link on the word *Menu*
itself. What the client does do is make a URL it finds in the text tappable.
So the word names the thing and the address sits beside it on its own line,
which is as close to a linked word as the platform allows.

It was Meta's call-to-action button for a few hours, then words alone, and it
is both now — for the reason set out below.

**Written by the base, not asked of the model.** A link the model is asked to
include is a link it sometimes reflows, sometimes shortens and once in a while
invents. This one is written by the same function the route is named from, so
the address in the message is the address that answers, and neither can change
without the other.

**Once per kitchen, and asking for the menu owes it again.** Under every
message it nagged — five messages, five copies of the address — so it is said
once. But a cap means that three messages later it is nowhere on screen, and a
line reading "open the Menu link just under this list" would be pointing at
nothing. So the base listens for somebody asking for the menu, in all four
languages, and the line rides out with the list they asked for.

**And the bar to tap, back beside it.**

> 📋 **Menu** — build the order on the page and send it in one go:
> https://bora-basket-agent.onrender.com/menu/FK

> Or tap here to open it:
> **[ Menu ]**

**BOTH, DELIBERATELY, AND THIS IS THE ONE THING HERE THAT IS NOT SETTLED.**

Meta's own reference says a `cta_url` button opens the URL in the device's
default browser. **Measured on a real phone, 30 Dec 2026, it does not: it
opens inside WhatsApp.** The plain link in the chat still opens the real
browser, and Meta's own notes say the in-app browser is coming for every
interactive message, so that will change too. Nobody gets to choose it.

It matters because of what the page is for. The page's whole job is to hand an
order **back** to WhatsApp through a `wa.me` link, so a page opened inside
WhatsApp is WhatsApp being sent into itself. It generally works. It is not
something to assume, and opening the address in a browser does not reproduce
it — only a real tap on a real phone does.

So the address stays in the words, where a tap is an ordinary browser open,
and the button sits beside it to be tried. **One of the two comes out once
that is known.**

**The words go out even if the button will not.** `cta_url` is a shape Meta
can refuse — a number not approved for it, a field renamed — and where it
does, the link is sent as plain words instead. A welcome that fails because of
a button is a worse fault than a button that does not appear.

**And it is not handed to somebody who just came from it.**

The message the page writes is the shop's own sentence with the order after
it — *"Menu for Fatima's Kitchen, please. 2x Snapper Stew, 1x Mixed Meat
Soup"* — which is exactly the shape the base already reads to fill the cart.
So a welcome answering one of those was being sent to somebody who had used
the page thirty seconds earlier, with the address they had just tapped
attached underneath. Harmless, and it reads as the shop not having noticed.

They get the order read back and nothing else:

> Good afternoon, and welcome to Fatima's Kitchen!
>
> 2 x Snapper Stew
> 1 x Mixed Meat Soup
>
> That comes to **$8,800** for the food.
> Anything else you'd like, or shall we take the delivery details?

**Marked as given, not skipped for the turn.** Skipping one turn only moves
the same oddity one message down the conversation.

**And a bare scan is still not an order.** Somebody who walks in and sends
only the shop's sentence has ordered nothing, so the link still goes to them;
that path is checked rather than assumed. Asking for the menu overrides all
of it, a page order included.

**AND THE WORD OFFERED IS NEVER "MENU".** The follow-up line first read *"or
send **Menu** to see the menu again"*, and measured, typing *Menu* took a
customer standing in Fatima's Kitchen straight back to the five services —
"menu" has always been this shop's way OUT, answering as Leave. The line was
telling people to send the word that leaves. So the follow-up offers
*categories*, which keeps them where they are.

**And the way back names the button that is actually there.**

One tool serves the shop and the kitchen both, and for a long time it said
the same thing to everybody: *"or type **categories** to see the **aisles**
again"*. A kitchen has no aisles. Worse, in Spanish it sent people after
*categorías* — which the shop does answer, but with "that is the whole menu,
the five options above" rather than the list itself, while a **Carta** button
offering exactly that sat directly beneath the line.

The grocery shop had the identical fault one service over: the same line told
people to type a word while a **🛒 Categories** button sat in the very same
message.

So the way back is worked out from where the customer is standing, and it
names the button in the language the button is labelled in:

> Put the quantity beside the letter — or open the **Menu** link just under
> this list to order from the page.

> Anything else, or tap the **🛒 Categories** button below to see the aisles
> again.

**And it only names what is going to be there.** The shop's Categories button
rides on the aisle messages themselves, so it can always be pointed at. The
kitchen's menu link goes out with the menu and not with everything after it —
so where the link will not be in the message, the line offers the word
*categories* instead of pointing at an address that is nowhere on screen.

**Spanish took one more turn than expected.** The model rendered "tap" as
*escribir* — telling somebody to TYPE the thing they are meant to tap. The
note says it is a button and to say tap rather than type, and the line now
reads *tocar el botón **Carta***. A translation can turn an instruction into
the wrong instruction, and nothing catches that except reading it in the
language it ships in.

**Appended by the base**, like the language footnote beside it and for the
same reason: a link the model is asked to include is a link it sometimes
reflows, sometimes shortens and once in a while invents. It is written by the
same function the route is named from, so the address in the message is the
address that answers, and neither can be changed without the other.

It goes on at **the one exit every reply leaves by**, so a scan, a kitchen
named in conversation and the agent opening one all carry it, and no path can
forget.

**Once, and written down rather than looked for.** The first version rode
under every message of a five-turn conversation. The check asked whether the
link had been said lately — but the line is appended on the way OUT, after
the message has been written to the log, so the log never contains it and the
question is always answered no. It is a flag on the customer now, held per
kitchen, so somebody who walks into a different one is told where THAT menu
is.

**Not during checkout.** Somebody being asked where to deliver is past the
point where a menu helps them.

**And in their own language.** All four, and the flag is cleared when they
switch: until they did, they had only ever been handed the line in a language
they were not reading.

Three cases get no link at all, because a tap that goes nowhere costs the
next tap too: a grocery, which has aisles and not a menu; a restaurant that
is switched off; and a shop with no public address of its own, which goes on
taking orders in words rather than falling over mid-sentence.

#### Every kitchen on one page, under its shelf

One kitchen needs no page: the shop walks the customer straight in to
Fatima's. Eight is a wall of names, and the person who came for roti reads
all eight to find it. So `/menu` on its own — no code after it — is every
kitchen laid out under headings, each one through to its own menu.

The headings are a short fixed list, five of them: Guyanese home cooking,
Roti and curry, Chinese and chowmein, Bakery and sweets, Snacks and fast
food. A list and not free text, because two kitchens filed as "Roti & Curry"
and "roti and curry" would be two headings with one kitchen under each —
worse to read than no headings at all. What the outlets file says is matched
against the list with case, punctuation and spacing thrown away, so "Chinese
& Chow Mein" lands on the same shelf as "Chinese and chowmein". That last
one is why spacing is in the list: chow mein is two words as often as one,
and a matcher that forgave only the ampersand would have split the shelf.

**A closed kitchen is shown, greyed, with no link.** Somebody who knows a
place and cannot find it on the page concludes the shop does not carry it,
and does not look again. Greyed out with "Not taking orders at the moment",
they learn it exists and will be back. What is never shown is a link into a
kitchen that cannot take the order — the tap that goes nowhere costs the
next tap too. A Taste of Guyana reads that way today.

**A kitchen nobody has filed still appears.** A blank shelf in the file is
somebody forgetting a column, and a kitchen dropped off the page for that is
a kitchen nobody can order from. It stands last, under "More kitchens", and
it is orderable like any other.

**A shelf with nobody on it earns no heading.** Four empty headings tell a
customer the shop is emptier than it is. Today the page carries two
headings, because the shop has two kitchens.

A description that merely repeats the heading above it loses the repeat:
Fatima's reads "Guyanese home cooking: soups, stews, cook-up and chowmein"
in the file, and on the page, under GUYANESE HOME COOKING, she reads "Soups,
stews, cook-up and chowmein". The words after the colon are the part worth
the line. A description that is nothing but its own shelf is dropped rather
than left as a blank line under the name.

The shelf is one column in `data/outlets.csv`, named `category`, and it is
not the same thing as `cuisine`. Cuisine is a sentence written for a
customer to read; the shelf is one of the five, and the page groups by it.

#### A kitchen on the card that cannot yet cook

The card is also how the shop shows what it is becoming. A kitchen that has
not signed on can stand on it with its dishes, its district and the words
"Coming soon" where the link would be. Somebody reading the card sees a shop
with five shelves rather than one, and a kitchen being courted sees where
they would sit.

The whole risk is a customer trying to order from one, so the flag does three
things at once. It is never offered a number in the chat — somebody replying
with that number would be ordering food from a kitchen that has never
cooked. Its own menu address answers 404, like any kitchen that cannot take
an order. And it carries nothing to tap on the card.

The flag alone is enough. A kitchen marked coming soon and left switched on
by a slip of the spreadsheet is still kept out of the chat and still cannot
be looked up, because the test is on the flag and not left to the other
column. One wrong cell must not put a phantom kitchen on sale.

**Coming soon is not the same as switched off, and they read differently.**
A Taste of Guyana cooked yesterday and may cook tomorrow, so it says "Not
taking orders at the moment" and its dishes are NOT shown — listing food
nobody can have is an invitation to ask for it. A coming-soon kitchen has
never cooked here, so "Closed" would be a lie about a kitchen that was never
open, and its dishes are exactly why the row is there.

It is one column in `data/outlets.csv`, `coming_soon`, set to 1.

**The five kitchens filed that way today are invented.** Aunty's Pot,
Rahaman's Roti Hut, Lotus Corner, Sugar Cane Bakery and Sea Wall Snackette
are placeholders put there to show the card full, and they carry real
Georgetown districts beside them. Anyone reading the card takes them for
businesses that exist. They should be replaced with kitchens actually being
courted, or removed, before the card is given out widely.

#### Each kitchen carries its own address, and no delivery figure

Choosing restaurant ordering lists the kitchens, and under each one that is
cooking sits its own menu address. A number is a fine way to choose when the
shop then reads the menu out; it is a poor one when the menu is a page,
because the customer answers, waits, and is handed an address anyway. So the
closing line says "Tap a kitchen above to open its menu and order" instead
of "Just reply with the number".

**The number still works.** Somebody who types 1 is understood exactly as
before. Only what the shop advertises changed, not what it accepts — which
is what keeps a customer on a weak connection or an old phone in the shop.
And where there is no public address configured there are no links to tap,
so the old line comes back and the number keeps the floor.

A kitchen that is not cooking is listed without a link. Its page answers
404, so the tap would cost the next tap too.

**No delivery figure stands on a kitchen line, because it presumes
Georgetown.** The house default was printed on every line, to every reader,
before anybody had said where they were. Measured against the tariff that
same figure is owed by:

| place | shown | really owed |
| --- | --- | --- |
| Campbellville | $500 | $500 |
| Diamond | $500 | $1,700 |
| Beterverwagting | $500 | $2,700 |
| Parika | $500 | $6,700 |

A customer in Parika was shown one thirteenth of what they would be
charged, and a figure a shop prints before an order is a figure it is
expected to keep. The fee is not hidden, it is deferred to the one moment it
can be right: the village is asked for a few lines later, the real number is
quoted then, read back, and bound — place_order refuses to charge above the
agreed figure.

A shop with a flat fee of its own loses the line too. Its fee is flat for
the shop, not for the island, and the list cannot tell one case from the
other without knowing where the reader is.

#### The card is offered where a kitchen is chosen

Choosing restaurant ordering lists the kitchens with a number beside each.
Under that list, the card: "🍽️ *All kitchens* — see them all on one
page", with the address beneath it.

Under the list, and not instead of it. Somebody who wants to reply "1" still
replies "1", and nobody is pushed into a browser to buy dinner — the
numbered list is a complete way to order and stays one. The card is the
other way in, for a customer who would rather see the kitchens laid out with
the prices adding themselves up. It sits below the numbers on purpose: read
first, an address pulls people off the list before they have seen what is
cooking.

Two guards, each one the cost of a wasted tap. A grocery is offered no card,
because it has aisles and not a card of kitchens. And where the shop has no
public address of its own, no card is offered at all — an unconfigured
address would print a tap that goes nowhere, and a tap that goes nowhere
costs the next tap too, because the customer stops believing the links.
In that case the kitchens are still listed and the shop still takes orders.

Written in all four languages: *All kitchens*, *Todas las cocinas*, *Todas
as cozinhas*, *所有餐厅*.

One small move came with it. The address `/menu` is now a file of its own
rather than sitting beside the code that builds the links — that module
already reads the services module, and having the services module reach back
for the address would have closed a circle between the two for the sake of
one word. Everything that asked the old place for it still gets it.

#### Place an order, book a ride

The order gate's button says **Place order** for food and groceries, and
**Book it** for the taxi and the parcel. It said "Book it" everywhere
because the label was written for the taxi fare and reused when food was
added. In a restaurant "book" means *reserve a table*, and this is the last
screen before the money — so the one button that takes it read as though it
might do something else. You do book a car and you do book a collection, so
those keep the word. The verb follows the thing, not the file it was first
written in.

Every translation has to fit Meta's 20 characters, because Meta rejects the
**whole message** when a button title runs over, not just the button.

**Renaming it broke something within the hour, and that is the part worth
remembering.** The street question refused a mistimed tap by consulting a
hand-written list of the shop's own button words. "Book it" was on it.
"Place order" was an hour old and was not — so a customer who typed it had
it written down as their street, and the card read "For Anita Persaud, at
Place order". The list is now backed by the dictionary built from the
strings file itself, so a button added tomorrow is covered the day it is
written, by nobody. A number is still never blocked, because a lot number is
the commonest right answer there is; measured, all 440 priced places and
every landmark-shaped answer still get through.

**An order is not an address either.** A customer part-way through checkout
who goes back to the menu page, builds a second order and sends it had the
whole sentence written down as their front door. It is recognised by the
same reader that opens a kitchen from a scan, so there is only one idea of
what an order looks like.

#### Deliver to my usual address

A returning customer is offered a tick on the menu page: *Deliver to my
usual address*, already ticked. The order message then carries those plain
words, and the shop resolves the address and reads it back in the chat
before anything is sent.

**The page never holds the address, and that is the whole design.** The
obvious build is to print the customer's name and street on the page and
let them confirm there. It leaks: a menu link is the single most forwarded
thing a happy customer sends — *look at this place, the soup is good* — and
whoever taps it would read the sender's full name and front door. So the
page is told **one bit**, whether to draw the tick. Nothing identifying
travels in the link, nothing personal lands in browser history, and a
forwarded link shows a stranger a tick and no information at all.

The address is resolved from the WhatsApp number the message arrives on,
which Meta has verified and no web page can forge, and it is read back in
the chat where only the customer can see it. **Change destination** is on
the same screen for the day they are at their mother's.

**The tick rides with the button it belongs to.** It sits inside the order
bar, directly above Send and Copy, and appears when the first dish is
added. It used to sit in the page above the footer, and that was not merely
low down — it was skippable: the order bar is fixed to the bottom of the
screen from the moment a dish is chosen, so a customer could pick two
dishes and send them without ever scrolling to the end of the menu, and
never see the tick at all.

The top of the page was the other candidate and is worse. It asks "deliver
to my usual address?" of somebody who has not chosen a dish, about an order
that does not exist yet. Attached to the bar, the question arrives at the
moment the order becomes real.

**And the "or just message us" code is hidden on phones.** Every way to this
page arrives through WhatsApp already — the link in the chat, the card of
kitchens, or the sticker on a counter — so on a phone it is advice the
reader has already taken, and a code they physically cannot scan with the
screen displaying it. It sat three inches above the footer, lengthening the
page exactly where somebody is deciding whether to order.

It stays on a big screen, where a laptop reader's own phone can scan it,
and it stays in print, which is what it was drawn for: a menu on Fatima's
counter is how a person standing there starts a chat. The rule is `@media
screen and (max-width: 700px)` — without the `screen and`, a narrow
printout would match it and lose the code.

**The address itself is read back, not just the village.** The page promises
it under the tick — "We will read it back in the chat before anything is
sent" — and what came back was "*Republic Park* — got it, delivery is
$900": the village and the fee, which is not an address and is not what was
promised. Somebody who has moved, or whose saved door was written down
wrong, had nothing to notice; Republic Park reads perfectly right while 334
is somebody else's gate.

Now the first line of the answer is the address:

```
Using your usual address — *Anita Persaud*, 334 Republic Park.

*Republic Park* — got it, delivery is $900. Tap below to send your exact spot…
```

The whole summary does still appear at the gate, but by then they have
answered the pin question and are looking at a total. The moment to catch a
wrong address is the moment it is taken. A customer who never gave a name
gets the same line with the door alone.

**And the usual address is offered rather than guessed at.** The picker's
saved row read "Republic Park — Your saved address": the village, with no
house number and no money on it, inside a list. A customer looking at a
question and a green button had to open the list to discover the shop
already knew where they lived. The row now carries the door and the fee —
"Your usual address — 334 Republic Park · $900" — and the chat itself says
it, so it is visible without opening anything.

Typing "my usual address" in answer to the question worked already, and
took 7.2 seconds, because it fell through to the model — the slowest and
least certain step in a checkout the base answers in 0.0s everywhere else.
The base settles it now.

A tick the shop cannot honour is never silently ignored. Somebody who ticks
it with no address on file is told so — *"I do not have an address on file
for you yet"* — and then asked as usual. Being asked is fine; being asked
with no explanation reads as the shop having lost their address.

#### ToGo

Amazonia Mall, Providence, East Bank Demerara. Registered as **TOGO**,
with its menu page at `/menu/TOGO` and a place on the restaurant card
under snacks and fast food.

Forty-two dishes in the seven sections the board reads: Mains, Combo,
Bowls, Wraps, Handhelds, Dessert, Milkshakes. Where a dish comes in
chicken, prawns or beef — the fried rice and chowmein combos, the
Mac-Me-Crazy bowl, the quesadilla, the signature wrap — each is its own
line at its own price, so a customer taps the one they want instead of
being quoted a range.

**Open Mon–Thu 10am–9pm, Fri–Sun 10am–9:30pm**, read off the board in the
mall. Checked against the clock: shut at 9:30pm on a Monday, still open
with fifteen minutes to spare at 9:15pm on a Friday.

**The green tick on their board means vegetarian**, and six dishes carry
it: Golden Wok Chowmein, Veggie Bean Delight, Classic Mac & Cheese,
Signature Fried Rice, and the vegetable quesadilla and signature wrap.
Each says so on the page, and a customer who asks for something without
meat can be found them.

**The pin is 6.759950, -58.176950**, which is the Amazonia Mall already
recorded in the landmark file rather than a guess. Providence East Bank
prices at $1,000.

**TOGO, not TOG.** `TOG` belongs to A Taste of Guyana Roti Shop & Bakery,
a different business, switched off and still holding that code. The
lookup matches a code exactly, so the two cannot be confused.

**No WhatsApp number yet**, so ToGo's row has an empty number field. The
menu page and the card work, but nothing reaches the kitchen and nobody
there can set a price or send a photo until it is filled in.

#### Back Yard Barbecue & Grill

510 Mandela Avenue, West Ruimveldt, Georgetown. David & Suzette,
223 3332 or 746 0739. Registered as **BY**, with its menu page at
`/menu/BY` and its own place on the restaurant card.

Fifty-seven dishes, transcribed from the photographs of the menu in the
restaurant, in nine sections as the menu itself reads them: Chicken,
Seafood, Burgers, Grills, Platters, Bruschetta, Thai Curry, Wraps, Side
Orders.

**A sixth shelf on the card.** The five were Guyanese home cooking, roti
and curry, Chinese and chowmein, bakery and sweets, snacks and fast food.
A grill with an $11,500 seafood platter is none of those, and filing it
under snacks would put it where nobody looking for a steak would read, so
*Barbecue and grill* was added. The list is fixed on purpose — two
spellings of one shelf make two headings with one kitchen under each — and
the new one was checked against the matcher that prevents it.

**Two things off the menu are not in the base.** Lobster Tail is priced
"ask staff, depends on size", so it has no row; a customer asking for it
is told to ask. And the wrap prices sit at the cut-off edge of the
photograph — read as $1,600 for veggi, $2,200 for pork, beef, chicken and
snapper, $3,500 for prawns. Shark Bites carries the $1,800 on its sticker,
not the $1,700 written in the margin.

Any of those David or Suzette can now correct themselves in two messages
from 746 0739, without anybody touching this repository.

**The pickup pin is 6.792343, -58.160947**, taken from the restaurant's
own Google Maps entry. It lands exactly on a
"backyard bar and grill" we already carried in the landmark file, with the
West Ruimveldt Full Gospel Church 200 m away, so the point is confirmed by
two sources rather than one. The landmark file files the spot under Laing
Avenue while the menu cover prints 510 Mandela Avenue; the printed address
is kept as the restaurant writes it.

A customer near the restaurant pays $500 however they write where they
live — "West Ruimveldt", "Laing Avenue" and "Ruimveldt" all read as the
Georgetown zone.

#### Half an order, and an apology for it

Seen in the owner's own WhatsApp: two dishes ordered off Fatima's page,
one dish in the cart, and the customer told *"part of your message didn't
come through clearly — could you tell us again what else you wanted?"*

Nothing had failed to arrive. The whole message was there, and the base
had already read it — wrongly.

**The page ends a ticked order with a full stop and an instruction:**

> Order from Fatima's Kitchen: 1x Mixed Meat Soup, 1x Smoke Fish & Dhall.
> Deliver to my usual address

The reader cut its pieces on commas, semicolons and line breaks — not on
full stops. So the last piece came out as *"1x Smoke Fish & Dhall. Deliver
to my usual address"*, which matches no dish, and went back **unread**.
The model is under standing orders to ask about anything unread rather
than guess, so it did, in its own words. The apology was not in the
codebase at all; it was the model explaining a decision the base had made
for it.

**Every ticked order lost its last dish.** On a two-item order that is
half the food, and the customer is asked to retype an order they had
already sent. Without the tick, the same four dishes read perfectly —
which is how it survived: the fault lived in the one clause that only
appears when somebody uses the convenience.

**A full stop now ends a piece, the same as a comma.** Only one that ends
something — followed by a space or by the end of the message — so a
"1.5L Sorrel" keeps its point. No dish on the base has a full stop in its
name at all, 0 of 177 measured, and a check holds that true so a kitchen
that one day sells a "St. Joseph Fish" fails the suite loudly instead of
quietly dropping orders.

**And an instruction is not a dish nobody could find.** With full stops
cutting, "Deliver to my usual address" arrives as a piece of its own.
Left unread it would have traded a lost dish for the shop asking the
customer what its own page had written. It is recognised and passed over;
the address step reads it, as it always did.

**The clause now has one home.** It is written once, beside the rest of
the sentence the page composes, and read from there by the page that
writes it and the reader that parses it — because the fault was two parts
of the base disagreeing about where an order stops.

The check states the promise as a comparison rather than a list of cases:
the same order, ticked and unticked, reads the same. The tick costs
nothing.

#### A twenty-thousand-dollar soup

In the same screenshot, against a cart that already held food:

> We have you down for **1 x Mixed Meat Soup — $20,500**.

The soup is $2,800. The figure was the whole cart's worth, and the next
message proves it — a $2,500 dhall went in and the reply said $23,000.

Nothing was mispriced. The base handed the model ONE figure and left it
to guess what the figure was OF, in a note shaped exactly like the
sentence that came out: the dishes just added, a dash, and the cart's
total. The model copied the shape it was given.

**It now gets two labelled figures instead of one ambiguous pair** — what
was just added, and, where the cart already held something, what the
cart now holds and what the whole thing comes to. With an empty cart
there is nothing to confuse, and the note stays as short as it was.

#### Saying where, once

The tick on the menu page is the customer telling you where the food is
going. The shop used to read it four lines later, which meant the first
reply quoted the food and then asked whether to take the delivery
details — details they had already given.

**A ticked order is now answered in full.** The base reads the address on
file, prices the delivery to it, and the reply says the food total and
the delivery as two figures:

> That comes to **$5,300** for the food, and delivery to **Lot 9 Sheriff
> Street, Campbellville** is **$500**.

The address is read back so somebody who has moved can catch it before
anything is sent.

**Quoted, not committed.** The price is worked out without writing
anything down; the checkout still settles it at the step that has always
settled it. The figure is the same either way — it comes from the zone,
not from when it was asked for — and a customer who never comes back
cannot leave a half-finished checkout behind.

**The two figures stay apart.** There is a standing rule against adding
delivery into the food total, and it earned its place: a fee worked out
from whatever zone a customer happened to be sitting on once turned
$8,000 of food into "$8,500", a figure that would have moved again the
moment they named a village. The tick is the one case where they HAVE
named it, so the price is knowable — but it is quoted beside the food,
never merged into it.

**And a tick with nothing on file says so.** No invented address, no
quoted fee: *"we don't have an address on file for you yet, so I'll need
to know where it's going."*

#### Three things wrong with one reply

The first live ticked order came back like this:

> Food comes to **$30,800**. Delivery to **13 Prince William St** is
> **$2,100** — tell us if you've moved.
>
> Anything else, or shall we take the delivery details?

**"Tell us if you've moved" was an instruction showing through.** The
base told the model to read the address back "so they can catch it if
they have moved", and the model put that on the screen almost word for
word. A read-back does not need a prod attached; it reads as a shop
doubting its customer. The instruction now says so plainly: read it
back, do not ask them to answer for it.

**The question asked for what had just been given.** Worse, it could not
take an answer: measured, a customer replying "yes" to "anything else,
or shall we take the delivery details?" got *"did you want to add
something else, or shall we go ahead with the delivery details?"* — the
same either/or, because a yes cannot choose between two halves. It is
one question now, with a way out of it:

> Anything else you'd like? If not, reply **go** and we'll get it moving
> — and if it's going somewhere else today, just say where.

The chance to correct the address sits in the question, as an offer,
where somebody would naturally act on it.

**And the address was read out twice.** One message later the checkout
opened with *"Using your usual address — Anil, 13 Prince William Street,
Plaisance. Plaisance — got it, delivery is $2,100."* Both facts again,
back to back. That read-back was written for a flow where nothing had
been said yet; now something has. The base writes down which place it
has quoted, and the checkout skips straight to the only thing still
outstanding — the exact spot. The promise the page makes, that the
address is read back before anything is sent, is kept: it is said once,
in full, at the moment the order is taken.

The note is cleared the moment it is used, so it can silence one telling
and never a second.

**One promise it must not make.** "Reply go and we'll send it straight
to the kitchen" was answered by a question about their exact spot, which
is the one thing still missing. It says "we'll get it moving", because
that is what happens.

#### Three buttons under the order

The reply that comes back from a menu-page order now carries three
things to tap: **Place the order**, **Edit the order**, **Change
destination**.

They replace a typed word. The question used to end "reply *go* and
we'll get it moving", which works and depends on the model reading one
word correctly; before that it ended with an either/or that could not
take a yes, and a customer who answered one got the same question back.
A tap cannot be misread — WhatsApp hands the id straight back, the base
compares it, and all three answer in no time at all with the model not
asked anything. The question stays in words above them, because somebody
who types their answer is still answering.

**Place the order** goes to the one thing still outstanding, the exact
spot.

**Edit the order** asks them to say what to change — *"take off the
snapper"*, *"make it two soups"*. Deliberately not a link back to the
menu page: the page composes a fresh order and the base ADDS what it
reads to what is already in the cart, so somebody who opened it to
remove one dish would come back holding two orders. The test carts
holding $30,000 of food are that same behaviour, repeated.

**Change destination** drops into the ordinary "where are we delivering"
question, which prices the new place itself. It had to be taught not to
be helpful: the picker's first row offers the address on file, so the
first version answered "where is it going instead?" and then, underneath,
*"Same place as last time? Your usual address is 13 Prince William
Street, Plaisance."* The shop had heard them and offered back the thing
they had just refused. That row and its line are suppressed when the
customer has asked for somewhere else.

**A customer with no address on file sees two buttons, not three.** A
button offering to change an address that was never known offers
nothing, and they are about to be asked for one anyway.

**And the buttons follow the basket, not the message.** Attached only to
the reply that answered the order, they vanished the moment anything
else was said — somebody who tapped *Edit the order*, took a chowmein
off and was shown the new total had nothing left to press. Every reply
that finds food in the cart and no checkout underway carries them now,
and a reply that brought its own buttons is left exactly as it is.

#### Offering back the address they just refused

Reported against the price card: *"when I changed the destination this
card should reflect what the change is."* The card was right. Getting to
it was not.

Tapping **Change destination** answered:

> Where are we delivering?
> Same place as last time? Your usual address is **13 Prince William
> Street, Plaisance** — tap the first row below.

The obvious row, first and pre-offered, is the one they were refusing.
Take it and nothing changes, and the card comes back identical — which
is exactly what was reported.

This was the same fault fixed earlier the same day for the *Change
destination* button on the order reply, where only that one instance was
repaired. The price card reaches the question by a different route and
kept the old behaviour. One fault, two doors, one of them left open.

The question now knows the difference between "where is this going?" and
"somewhere else, please". Asked for the first time it offers the address
on file, because almost always that is the answer. Asked to change it, it
offers nothing and waits. The one caller that must keep offering — a
customer who types *usual address* in so many words — still does.

#### Changing something priced, with no price in front of you

Changing a destination can walk somebody through three questions — where
to, the exact spot, the street — and only the first of them mentions
money. The street question now opens with the consequence:

> Delivery to **Diamond** is $1,700, so the order comes to $7,300.

Parcels are left out. A parcel's journey is quoted before the load is
added, so a total there would be a promise the booking is about to
exceed.

#### Cancel gives up its slot

The price card carried *Place order*, *Change destination* and *Cancel*.
Somebody looking at it who wanted a dish off had only Cancel — a word
that sounds like losing the order, for the one thing on that card
nobody needs a button for. It now reads *Place order*, *Change
destination*, *Edit the order*, and says underneath:

> Changed your mind? Type **cancel** and nothing is ordered — your
> basket stays as it is.

**The word had to be built before the button could go.** Typing "cancel"
worked only by accident: the base matches what somebody types against
the buttons it last sent them, and Cancel was one of those buttons.
Taking the button away would have taken the word with it, and a customer
following the card's own instruction would have typed into silence. It
is now read for itself, at every step of the checkout rather than only
at the card — somebody who changes their mind does not go back to the
card first — in all four languages, and anchored, so *"I do not want to
cancel"* does not cancel anything.

**Editing from the card keeps the address.** Tapping *Edit the order*
there steps out of the checkout, because otherwise the next thing said
is read as an answer to a question about their door. It does NOT end the
checkout outright: that would forget the agreed delivery fee, and a
customer who took one dish off would have to give their address again.
The step is cleared, the destination and its price are kept, and
*Place the order* afterwards goes straight back to the card with the new
total rather than asking where it is going.

Measured: three dishes at $10,500, *Edit the order*, "take off the
snapper", *Place the order* — and the card returns at $7,700 with the
same address, in no time at all.

The parcel card keeps Cancel. There is no basket behind it to edit.

#### A delivery charge for an order nobody is placing

Cancelling clears the agreed fee, deliberately: a fee belongs to an
order, not to a person, and a stale one once had the base believing a
delivery was already priced for the next basket.

It cleared the fee and kept the destination. The cart prices delivery
from the DESTINATION, not from the agreed fee — so a cancelled checkout
still carried a delivery charge while the checkout itself believed
nothing was settled. The same two beliefs, the other way round.

Measured: cancel, then ask what is in the basket — *"$5,600 for the
food, and $2,100 delivery"* — then tap **Place the order** and be asked
where it is going. A price quoted and then asked about.

Cancelling now forgets the destination along with its price. The basket
is untouched, which is the promise the cancel message makes, and the
address ON FILE survives: forgetting where one order was going must not
forget where somebody lives. A placed order keeps its address too — the
order is written before the checkout ends.

#### A pin the customer can move

Patrice, on taxi booking: could a page on Render take the information? For
the standard hail, probably not — a taxi is two facts, where from and
where to, and a person standing on a road wanting a car now is the worst
candidate for "open a web page". He picked the one case where a page earns
its place: **a draggable pickup pin**.

It fixes a fault we already hit. WhatsApp can *send* a location but not
*correct* one, so somebody whose phone put them fifty yards out — or the
wrong side of a canal, which is exactly the Victoria and Belfield case —
has no way to say so.

**The pin sits still and the map moves under it.** A marker dragged by a
thumb is under the thumb, which is the one place it cannot be seen.

**The page carries nothing about the customer.** No token, no name,
nothing to look anybody up with — the same rule the menu links follow, for
the same reason: a link that could fetch somebody's front door hands it
over the moment it is forwarded.

**And it hands the pin back through WhatsApp**, because a page cannot send
a WhatsApp location. It opens the chat with the coordinates written out
for the customer to send, and the base reads them back into a real pin —
so every handler that already knows what to do with one, either taxi end,
a delivery door, an associate at a gate, works unchanged. One reader, not
a second road beside the old one.

The reader is deliberately narrow. **The message must BE the pin**, not
merely contain one, which is what stops an order quantity, a price or a
phone number being read as a place. **And it must be in Guyana** — in
Guyana latitude is always positive and longitude always negative, so a
pair written back to front is not ambiguous and is put right rather than
refused.

**A dragged pin survives a reload.** One lost to a stray refresh, at the
kerb, waiting for a car, is worse than never having offered one.

**And the two steps now say what they are.** Patrice sent two
screenshots and found four faults in them, none of which any check was
asking about - the page was correct and unreadable.

*The readout is labelled per step.* Step two printed a bare coordinate
under a line reading *Pickup: 6.803022, -58.1286*, and before the map
was moved those were the same number: the page showed the pickup twice
and nothing said which one the button would send.

*The waiting button says why it is waiting.* The same-spot guard was
working and silent, and a pale button with no explanation reads as
broken rather than as a guard.

*The button names the action, not the next screen.* Step one confirms
with *Pickup is here* instead of announcing *Next: where to*.

*And the two steps read as a pair.* Step one named a spot and step two
named an action - *Send both spots* - which Patrice spotted as a
mismatch. Step two says *Destination is here* like its twin, and the
line above the button carries what the tap actually does: **Tapping
this opens WhatsApp with both spots.** That line was already there to
explain the waiting button; it now speaks either way, because a button
that leaves the page for WhatsApp should not spring it on anybody.

*No button changes identity between steps.* **Use my location** kept
its slot and turned into **Back to pickup** on step two - one slot
doing two unrelated jobs, which is a button a thumb learns wrong. Back
is now its own small link under the title.

**The browser key is not the server key.** The base already has a Google
key for pricing roads; a key in a page is public the moment the page is
served, so that one must never go here. The page takes its own, restricted
to the site's domain, from `GOOGLE_MAPS_BROWSER_KEY`.

**Until that key exists nothing changes for anybody.** The page says so in
plain words instead of drawing a grey box, offers the way back to the chat
rather than a dead send button, and the map is not offered beside the
place picker at all — a button to an apology spends a tap and teaches that
our buttons go nowhere. `/health` reports whether the key is set, never
what it is.

#### A door the customer can move

The same map, asked in its own words for a delivery. **The door is not
the kerb**: a passenger marks where a car can reach them, somebody
expecting food marks the door it is handed to, and the same sentence for
both is how a rider ends up at the roadside of a yard with six houses in
it. So `?drop=1` says *Where should we deliver?* and *Move the map until
the pin is on your door*.

**It needed no new plumbing.** A message reading *Delivery pin: 6.8124,
-58.1591* already becomes a real pin before anything else reads it, and
flows into the handler that files it against the order, checks it
against where the delivery is going, and tells the associate. The work
was the page and the offer.

**It is offered wherever the shop asks for the spot** - and the first
attempt was not. Patrice tested it and saw nothing, because the offer
had been hung on the asks I happened to find: somebody who had scanned
a door code, and a customer an associate had queried. Never an ordinary
checkout, which is the path almost every delivery travels.

The rule now lives at the one funnel every outbound message passes
through: **an ask for the door carries the map beside it**. The ask
itself says which end it means, so a taxi pickup - which has its own
offer beside the picker - does not get a second one, and no path gets
two. Stated once, where it is true for every caller instead of the
three I could see.

It reaches checkout, and the ask an associate triggers from a door they
cannot find. That
second one is where it earns most: WhatsApp sends where the phone THINKS
you are and gives no way to correct it, so a customer whose phone puts
them on the main road when they live up a dam can tap *Send spot* all
day and send the same wrong point. The map is the only way that customer
has of saying "not there, here".

**A second message, not a third button.** WhatsApp will not put a link
button in the same bubble as *Send spot* and *Skip*. Two notifications
for one question is a real cost, paid here because it buys the only
correction available.

**The address is in the words and the button beside it**, the same as the
menu offer and for the same unsettled reason: a button may open
WhatsApp's own browser rather than the phone's. That matters more here
than anywhere, because the page's whole job is to hand a pin BACK to
WhatsApp through a wa.me link - a page opened inside WhatsApp is
WhatsApp being sent into itself. A plain tap on the written address
opens an ordinary browser, which certainly works.

Nothing appears until the map key is set, the same rule as the rest.

#### The Chinese page sent a pin nobody could read

Shipped broken and caught two hours later. The map page is written in
four languages, so the message it hands back is too - and the Chinese
one, \u63a5\u4eba\u4f4d\u7f6e\uff1a6.8124, -58.1591, was not read as a pin at all. Two
reasons, both in the reader: the label in front of the numbers was
matched as Latin letters only, and the colon Chinese uses is the
full-width one.

So a customer reading Chinese marked their spot, tapped send, and the
message fell through to the model as chatter. The page built to work in
four languages worked in three.

The reader now allows CJK and full-width punctuation in the label. **The
guard is unchanged**: it sits at the END of the pattern, so the message
must still BE the pin - a Chinese sentence with a coordinate inside it is
still a sentence.

The check that would have caught it asks the question the right way
round: not "does the reader handle Chinese" but **"does the base read
back what each page actually sends"** - every language, both pages. A
probe written with an English prefix is what missed it the first time.

#### Both ends marked on the map

Patrice asked whether the passenger could be asked to mark pickup AND
drop-off. Measured first: **two pins already price a trip**. Fed a pickup
pin and a drop-off pin with no words at all, the base answered
*"Alberttown to Ogle is \$1,300"*. Of 400 real coordinates from our own
place files, **every one** snapped to a priceable place inside the 8 km
tolerance, landing on 177 distinct places; of 60 pairs among those, 56
produced a fare and 4 did not.

So the pricing was already there. What was missing was the page.

**But the two ends are not symmetrical, and the page does not pretend
they are.** The fare is by zone, so a destination somebody can NAME
resolves exactly, while a pin has to be snapped to whatever village is
nearest. `priceableEnd` already says this in its own comment: a name
typed out is better evidence than a point slid across a map, which may
be the kerb outside or somewhere they slid while hunting for their own
street. Those 4 unpriced pairs are what a pin costs.

So **words stay the ask and the map is the way out when words fail** - a
new house, a spot on a dam, somewhere the passenger cannot name.

**The pickup asks for the whole address.** A village name prices the
trip, which is why that line asked for no more than one - *Diamond,
Beterverwagting, BV*. But the chauffeur has to reach a door, and
Diamond is four thousand people. It now reads **"Type the full address
- lot or house number, street and village. Or mark the exact spot on
the map below."** The destination keeps the shorter line: it is priced
by village and the passenger is in the car to direct the last of it.

**The map card carries no written address.** It had one as insurance
against a button that opens WhatsApp's own browser rather than the
phone's - the page hands a pin back through a `wa.me` link, which is
WhatsApp sent into itself. Patrice tested it on a real phone and took
the address out: a bare `https://bora-basket-agent.onrender.com/pin?trip=1`
sitting in a card is noise to a customer, and the button works.
Measured beats insured.

**A fallback fills a blank, and a settled trip has none.** Patrice
marked both ends on the map, was read back *Annandale to Bachelor's
Adventure*, and was then asked how many were travelling. He answered
**3**, and the shop replied by asking which village "3" is in.

The base had told the model: *PICKUP: "3" - the base could not place
this ... WHAT TO ASK FOR, and nothing else: the pickup.*

A message with no connective names one place, and which end it belongs
to used to be a guess - always the pickup. `wanted` was added to aim
that guess at the end being asked about, which cured a passenger's
"Bloomfield" being read as a pickup. Nobody wrote down what it should
do when NO end is being asked about, so it went on aiming at the
pickup.

It is a whole class. Measured before the fix, every one of these came
back as an unplaceable pickup: **3**, **3 of us**, **two adults and a
child**, **just me**, **one, with a big suitcase**, **no luggage** -
six of the eight things a person says in answer to that question.

And it was worse than a silly question. A settled end is written down.
A bare placeable word - **Ogle**, from somebody wondering about a
second trip - would have quietly changed where their car was coming
from, with nothing said.

An announced place still lands: *take me to Ogle instead*, *Kitty to
Diamond*, *I'm at Bloomfield*. What is dropped is the bare guess.

**A delivery can be answered with a pin alone.** Patrice: *"for
restaurant orders create the opportunity for the customer to only use
a pin, similar to that used for taxi booking, to select destination
for the delivery."* They could not. A pin was read only at the SPOT
question, which comes after the village has been named in words, and
the village question itself carried no map - so every delivery needed
typing first.

Now the map goes beside the village question too, and a pin sent there
answers it: the spot snaps to the nearest priced village, which prices
the delivery, and the same pin stands as the door. One tap answers
both questions and the order moves straight on to the name.

**And the charge may not be the one they would have typed.** Measured:
a door in Mon Repos snaps to Le Ressouvenir - $2,600 against $2,700 -
and Beterverwagting snaps to Mon Repos. The associate navigates by the
pin, so the door is exact either way, but the VILLAGE NAME and the
DELIVERY CHARGE both reach the customer on the card before anything is
placed. That is where a snap onto a neighbour is caught and corrected.
A pin nowhere near a priced village is not treated as an answer at
all: the question stands, with the map still beside it.

**The taxi asks with a map, not a list of villages.** Patrice, looking
at the picker: *"remove this from the taxi conversation altogether and
only use the location pin for pickup and destination."*

The booking now opens with one message and one button - *"A car it
is. I will tell you the fare before anything is booked. Mark both
spots on a map - where we collect you, and where you are going."* No
question to type an address into, no list of places to scroll.

**Two maps, not one.** A trip with nothing known gets the two-ended
page. A trip that already has a pickup gets a page for the
destination alone, at `/pin?to=1` - re-marking a pickup already given
is the *"I put in my pickup and it still asks"* complaint wearing a
map. That page needed no new words: the two-ended page's second step
has been saying *Where are you going?* in four languages since it was
built.

**One question at a time.** A named pickup used to produce two pin
asks in the same turn - *send your exact pickup spot* and *mark where
you are going* - which is two buttons and a passenger choosing which
to answer. The refinement waits until both ends are known. The rule
sits in `askTheSpotOf`, which all three paths consult, because a rule
with three copies is a rule with two bugs.

**Held back, and then nearly lost altogether.** Holding the refinement
back was the easy half; nothing then asked for it. Settling the second
end asks about THAT end and returns before the pickup is considered,
so a passenger who typed both villages got no doorstep at all and the
chauffeur was back to hunting. It now goes out on the turn that
completes the trip, beside the model's reply: WhatsApp's own location
button, which is itself a pin and not a list.

**And the button that asks writes it down.** The *Send location*
button asked where somebody was standing and recorded nothing, so the
pin answering it arrived looking unprompted - and the rule that fills
whichever end is missing filed it as the DESTINATION, because by then
the pickup had a name. The car would have been sent to where the
passenger was going. Whatever asks for a pickup spot now marks the
ask, and a pin that answers an outstanding ask belongs to the end that
was asked about, whatever else is known.

**A cold opening is read back by the model, not by the shop.** *"Taxi
from Beterverwagting, please"* used to get its read-back from the spot
ask that fired immediately. With that ask deferred, the shop adds no
bubble of its own - the note carries *PICKUP: "Beterverwagting" - the
tariff prices this as Beterverwagting* and the model opens with it.
Nothing is taken in silence; what changed is whose sentence says it.

**A lone pin fills whichever end is missing.** It used to look for a
pickup PIN, so somebody who NAMED where they were and then marked
where they were going had the car sent to their destination. That
trap is why the destination was never offered a map of its own. It
counts a name now, so the destination can have one.

**The picker is still there, and it is not decoration.** The map page
needs a Google key on a billing account, and that account is a free
trial. A taxi that can only be booked through a map is a taxi nobody
can book the day the key lapses, so where there is no map the
question goes back to being a question. Words are still READ either
way - somebody who types *Diamond* is understood exactly as before.
What is removed is the asking.

**A pin pair names the service without a word.** The same map page,
one message earlier. Both ends marked and sent to a conversation where
no service had been chosen, and the shop answered: *"I have both
points you sent - one for collection and one for the drop-off. To
price the trip I need to know the areas by name, since bare
coordinates don't tell me the village."*

It could name both villages the whole time - Annandale and Bachelor's
Adventure, $1,200. What it never did was look. The two-ended branch
sits below the service menu, so with no service chosen the coordinates
went to the model as raw numbers with no note at all, and the model,
having nothing, asked for the one thing the base already knew.

Only a journey has two ends. A pin pair cannot be groceries, lunch or
a parcel, so it now chooses the taxi itself - the same way *"I need a
car from Regent Street to Timehri"* already did.

**Still open: a SINGLE pin sent before a service is chosen.** Measured
at the same time: one written pin, bare coordinates, or WhatsApp's own
location, all sent cold, get *"Pick a number first and then send that
again"* - the shop asking for something it was just given. Unlike the
pair, one pin cannot say which service it is for, so this one needs a
decision rather than a fix: hold the spot against whichever service
they pick, or keep asking. Awaiting Patrice.

**`src/smoke.ts` is at TypeScript's ceiling.** Adding checks to it
now fails the whole file with *"the containing function or module body
is too large for control flow analysis"*, which silently turns off
type inference everywhere in it. It is not line count but branching:
optional chaining and casts cost most. New checks go in their own file
under `src/checks/` and are registered at the bottom of `smoke.ts` -
and remember to `git add` the new file, because the suite checks that
every file it imports is tracked.

**Two silences, and they are not the same silence.** My first attempt
read "the caller did not say which end" as "no end is outstanding",
and 31 checks failed: *friendship*, *prospect* and *belladrum*, asked
about with no end named at all, stopped resolving. They are separate
states now and the code says which it means - a caller that says
nothing gets the old behaviour, and only a settled trip drops the
guess.

**The delivery map card lost its address too.** Not the taxi one: the
single-pin card the shop sends under *Where are we delivering?* - at
checkout, after a scanned door code, and when an associate asks a
customer. Same untidiness, same fix, so the two cards match.

**And the checks no longer depend on what the shell holds.** Three
blocks in the pin checks read `GOOGLE_MAPS_BROWSER_KEY` and want
opposite answers from it - one wants a card, the next wants none. Each
had its own save-and-restore, and one of them simply assumed the key
was unset. They share one `withBrowserKey` helper now, which sets the
key, runs the checks and puts the environment back whatever happens.
This is the file that went green while the live page was broken; it
does not get to pass by luck as well.

**One button, beside the picker, going straight to the two-ended page.**
The obvious next move was a second map beside the destination question,
and Patrice chose the simpler shape. He is right: two maps in one
booking is two notifications, two pages and two chances to send the
wrong end, and a passenger who reaches for a map at all usually wants to
point at both ends rather than type one and point at the other.

It also sidesteps a real trap. **A lone destination pin is ambiguous to
the base** - a single pin fills the PICKUP when none is held, so
somebody who named their pickup in words and then marked a destination
on a map would have had the car sent to where they were going. Two ends
in one message cannot be mistaken for one.

**Two steps on one page, not two pages.** Mark the pickup, tap *Next:
where to*, mark the drop-off, tap *Send both spots*. **The pickup stays
on screen** through the second step, because somebody marking a second
spot has no other way to check the first, and a trip sent from the wrong
kerb is not visibly wrong until the car arrives. *Back to pickup* puts
the first one back under the pin to be corrected rather than started
again.

**It comes back as two lines of text**, pickup first, because a page
cannot send a WhatsApp location and certainly cannot send two. The base
reads exactly that shape - two lines, each a pin on its own, the two of
them apart - and files them as the pins they are. One line is not a
trip, the same spot twice is not a trip, and a pin followed by a
sentence is not a trip.

**The fifty-metre guard comes with it.** A passenger who moved one end
and not the other gets told so, the same as with a single pin, because
the chauffeur is otherwise the one who finds out.

**And the same spot twice is read rather than refused.** Refusing the
pair in the reader looked tidy and was wrong: somebody who tapped
through the second step without moving the map sent two identical pins,
the reader returned nothing, and the message fell through to the model
as chatter. They marked a journey and were answered about something
else. The guard already held the words for it and could never see the
clearest case of the fault it exists for. **The page also stops it
happening** - the send button waits until the drop-off moves off the
pickup, because being stopped is better than being corrected when you
are looking at the very map that would fix it.

#### A dish described in the reader's language

The pages answer in four languages, but the line that actually tells a
customer what they are eating — *"Thai curry with lemon grass, galangal,
cumin, lime leaves and coriander"* — is the kitchen's own words, and was
English to everybody.

**The dish's NAME is never translated.** It is what the customer types to
order, what the base matches on, and what goes on the kitchen's job card.
Translate *Chowmein with Beef* and the order stops matching — and half of
them do not translate anyway. Cook-up is cook-up.

**The descriptions are, but stored, not translated on the fly.** Of the 53
distinct lines across the menus, two are *"Vegetarian"* and *"Does not
include roti dhal puri or rice"*. Getting those wrong is not a wording
fault; it is a dispute at the door, or somebody eating what they said they
would not. A machine translation nobody has read is the wrong way to carry
that.

So they live in `data/menu.csv` beside the English, in three new columns, where
a kitchen can correct its own. Of 133 rows, 69 carry one; the other 64 have
no description at all.

**The English stands wherever a translation is missing**, and a kitchen is
never asked to write its menu four times.

**A blank does not wipe one that is there.** A kitchen editing a price from
its phone sends no translations, and an import that took that blank
literally would clear work somebody had read and approved.

#### The shop welcomes the customer, not the kitchen

Patrice, reading a reply that opened *"Good evening, and welcome to Back
Yard Barbecue & Grill"*: this is a third-party ordering agent. While the
customer is ordering from a particular restaurant he is not in contact
with it, so it is not the restaurant's place to welcome him. Better to
welcome the customer and tell him who he is ordering from.

**It is more than tone.** A customer who believes he is talking to the
kitchen takes a complaint about the food, a promise about timing or a
question about an ingredient to somebody who never sees the chat. We
take the money and we deliver; we should not wear a supplier's name.

It now opens:

> 👋 **Good evening — you're ordering from Back Yard Barbecue & Grill.**

**What the old rule was for, because it was not nothing.** It said
*answer as this restaurant, in the first person plural* — written after
a measured reply opened *"you're at X … here's what THEY do"*, which is
the voice of a directory rather than a shop.

The answer to that is not "they". It is the restaurant's **name**.
*Back Yard's seafood platter*, *we'll send this to Back Yard* — a shop
that knows its kitchens. "We" stays and means us.

Four places carried the old voice: the note written when somebody names
or scans a kitchen, the note for an order carried in on a scan, the
welcome line itself, and — the one that mattered most — the line
introducing the menu, which read **"Here's what we're cooking:"** in all
four languages. We cook nothing. It now names the kitchen.

#### The menu pages answer in four languages

The chat has answered in four languages from the start. The pages were
English whoever opened them — so a Spanish speaker was answered in
Spanish right up to the moment they tapped the menu, and then handed a
page they could not read.

**What turns over is the shop's own furniture**: the buttons, headings,
instructions, the usual-address tick, the shelves kitchens are filed
under. **What does not is the kitchen's own words** — its name, how it
describes itself, its dishes and their descriptions. Translating those is
putting words in somebody's mouth, and it is the same rule the chat's
kitchen lines are held to. A shelf the shop has not filed prints exactly
as written, because it came out of somebody else's spreadsheet.

**The link the chat sends carries the language**, because the base has
been answering that customer in it all along. English is the bare
address: a link with nothing on the end is the one that gets printed,
pasted and forwarded, and adding `?l=en` would mark every link in the
commonest case to say nothing at all.

It carries a language and nothing else — two letters from a list of four,
identical for everybody reading in that language — so a forwarded link
still tells a stranger nothing about who was sent it. Same rule the
"deliver to my usual address" tick is held to.

**A code printed on a counter carries no language.** It falls to what the
phone's browser asks for, then English. And every page carries a row of
the four, each named in its own language — *Español*, not *Spanish* —
because the reader who needs that row is by definition not reading the
language the page is in. The one being read is marked, not offered. The
row does not print: a sheet of paper has one language, the one it was
printed in.

#### A way out of one kitchen's menu

Patrice, on a customer sitting on Fatima's page: from here they should be
able to get to All Kitchens. Without it the page is a dead end — the only
road to another kitchen was back to WhatsApp to type one.

So a small **← All kitchens** sits at the top left of every kitchen's menu.

**Above the menu, not below it.** The page keeps nothing: quantities typed
into it live in the page and nowhere else, so a way out sitting beside the
order button is a way out that can cost somebody the order they just
built. At the top it is read before anything is built — which is also
exactly when somebody on the wrong menu wants it.

It does not print. On a sheet of paper there is no page to go back to.

#### The kitchens are not listed in the chat at all

Patrice, looking at the message with three kitchens in it: this grows
with every restaurant added, and a customer should open the page and
find theirs, or say the name and be handed the link.

Built first with a threshold — keep the list while it is short, switch
once it is long, six being about where a message stops being taken in
at a glance. He looked at that and said no: none of them in the chat,
all of them under All Kitchens. Which is the simpler thing, and one
behaviour rather than two, so there is no day when the conversation
changes shape under a customer who has got used to it.

It now reads, at any number of kitchens:

> 2 kitchens are cooking right now.
>
> **Tell me the name** of the one you want, like *Back Yard* or
> *Fatima's*, and I will open its menu.
>
> ἷD **All kitchens** — see them all on one page

**And the list did not go away — it stopped being sent unasked.**

The suite stopped the first build of this cold, and was right to. A check
written long before it said: *the numbers are STILL there, so nobody must
use a browser to eat — replacing the list would shut out every customer on
a slow phone.* Reply "2" and you are in. On a cheap phone on a weak
signal, that is the difference between ordering and giving up.

So both hold. Nothing is listed unless asked for; typing **kitchens**,
**list**, **what do you have** — or the same in Spanish, Portuguese or
Chinese — brings back every kitchen, numbered, with the button, exactly as
the opening used to. No model call: the base reads the words itself.

The reader is deliberately narrow, because a kitchen's NAME must never fall
into it: *Fatima's Kitchen* opens Fatima's Kitchen, and *kitchens* lists
them. Chinese is read before the message is stripped to bare letters,
because that stripping leaves a Chinese sentence empty — found by testing
all four languages rather than the one the patterns were written in.

**Not when nothing is cooking.** That message has its own job — it says
so and points at the groceries — and "tell me the name" of a kitchen
that is shut is a worse answer than the one already there.

The two examples are real kitchens that are open, and they are the SHORT forms — what
a customer would type, not what is on the paperwork. "Like Back Yard
Barbecue & Grill" would teach that the whole registered name is wanted,
which it is not.

This only works because a kitchen answers to its name however it is
written, which was measured and built first. Without that, taking the
list away would strand anybody who would rather not open a web page.

#### Naming a kitchen, however you write it

Groundwork for taking the list of kitchens out of the chat. That list
grows with every restaurant added, and the plan is to replace it with
the page plus "tell me the name" — which only works if naming works.

**Measured first.** Of the obvious ways to write the kitchens then on
the base, only the full registered name with its apostrophe in the right
place matched anything:

| typed | before |
|---|---|
| Fatima's Kitchen | ✓ |
| Fatima, fatimas, fatimas kitchen | nothing |
| Back Yard, backyard | nothing |
| rahaman, lotus | nothing |

The apostrophe was half of it: "Fatima's Kitchen" is held as `fatima s
kitchen`, so "fatimas kitchen" missed it by a space.

A kitchen now answers to its full name, its name without the
apostrophe, its name with the trade trimmed off the end (Back Yard, for
Back Yard Barbecue & Grill), the whole thing run together as a phone
types it (backyard), the name before a possessive (Aunty, for Aunty's
Pot), and a first word of five letters or more. Four letters is too
generic to own a kitchen — "Back" stays unmatched on purpose, and is
reached by "back yard" instead.

**The danger is not missing. It is matching the WRONG kitchen,** which
sends somebody to a menu they did not ask for and takes their order
there. A sweep over every kitchen, in the nine ways each might be
written, is the measurement that counts:

> **58 right, 0 wrong, 0 ambiguous, 2 deliberately unmatched.**

Where two kitchens answer to one word, nothing is picked: the caller is
handed both and asks. The full name of either still wins outright.

**A single word has to earn it.** The rule this replaced refused every
one-word form, and its comment said why: one word is how villages and
streets and products are spelled. Two checks caught me taking that away
— *Kingston* opened a kitchen whose name begins with the ward, and
*Sheriff* opened one named after the street. Somebody typing either
means the place.

So a one-word form is dropped when the base already knows that word as a
village or a street. It costs *lotus* and *rahaman*, both streets in
town; Lotus Corner and Rahaman's Roti Hut are still reached by their two
words together. A kitchen losing a shortcut is a smaller harm than a
customer asking about a street and being handed a menu.

The floor and that guard apply only to shortenings the base DERIVES. A
kitchen's own name is always a way in, whatever its length — the first
attempt dropped *ToGo* for being four letters, which quietly disabled
the guard described next.

**And a short code is a label, not a word.** Found by the same sweep and
live before any of this: typing **by** opened Back Yard Barbecue &
Grill, because BY is its code and "by" is an ordinary English word
somebody can answer a question with. **tog** opened A Taste of Guyana
rather than ToGo, which is what anybody typing those letters means. Two letters is never a code here. Three is — KFH is nobody's word — but
not when another kitchen's NAME begins with the same letters, which is
exactly the *tog* case. Shadowed like that, nothing is returned and the
customer is asked, rather than sent to the wrong menu.

#### The kitchens page reads like a menu

Two changes to the page that lists every kitchen.

**Two columns, where there is room for two.** The same rule, the same
940px threshold and the same line down the middle as a kitchen's own
menu page — somebody moving between the two pages should not find the
layout changing under them. A phone keeps the single column. The shelf
heading sits outside the columns and keeps the full width, so a shelf is
never cut in half by a column boundary, and a shelf with an odd number
of kitchens leaves the last one alone on the left with no line beside
the empty half.

The line is drawn as its own mark in the empty gap, not as an edge of a
kitchen, so the rule above each kitchen stops short of it on either side
and the page gets no ladder of little crossings down its middle. That
was the fiddly part the first time it was done on the menu page and it
is not worth making twice.

**And the footer no longer talks about prices.** It said "Prices are for
the food only. Delivery depends on where you are and is added when you
give your address." on a page that shows no prices. It still says it on
a kitchen's own menu, where there are prices to qualify. What is left
here is the line that helps: *Tap a kitchen to see its menu and build
your order.*

#### Shawn. Harry

A job card printed the customer's name with a full stop in the middle of
it. Four places write a name — two in the checkout, one when the model
saves the customer's details, one when a recipient is named for somebody
else's delivery — and not one of them tidied anything. The name was
trimmed, cut to length, and stored exactly as it arrived.

Which of the four let it through is not knowable from the card, and does
not matter: a full stop after a whole word is never right in a name. It
comes off at all four, from one function.

**Tidied on the way out as well as in.** The writers only tidy what
arrives from today, and nothing rewrites a name once it is down — so
without this the only customers with a clean card would be the ones who
happen to give their name again. Others are already in the database and
nobody would know. The row is left exactly as the customer sent it; what
changes is what a card prints.

**An initial keeps its stop, and so does a title.** "J. Persaud" is how a
great many people write their own name, and an associate reading "J
Persaud" at a gate is reading something the customer did not send. The
test is what the stop follows — one letter is an initial, two or more is
a word with no business carrying one — with a short list of titles (Mr,
Mrs, Ms, Dr, Rev, St and a few more) that keep theirs as well.

#### A canal between the village and the road that reaches it

Reported from the live base. The customer was asked where the order was
going and answered **"Victoria Through Belfield Road"**. The base priced
Victoria, $4,300, correctly — and then asked for the street address at
Victoria, of somebody who had just said how to get there.

Patrice, who knows the country: **the house is in Victoria, the road
that reaches it is in Belfield, and a canal runs between them.** A
number of villages here sit like this, where the address is reachable
only from the adjoining village.

So "Belfield Road" is three things at once, and only one of them is
right:

- Not a second destination. The base agrees: two peer villages named
  bare — "Victoria Belfield" — make it decline and offer the list to
  tap rather than guess, and the moment "Road" follows Belfield it stops
  reading Belfield as a village at all.
- Not the street address. Writing it down as one tells the associate the
  house is on Belfield Road, which is false, and makes it look as though
  the door question had been answered.
- **The way in.** Which is what the associate needs, on its own line.

It is now read from the customer's own words — *through*, *via*, *come
through*, *entrance from* — and kept as a delivery note, which already
prints on its own line on the job card and is translated. The village is
untouched and still prices the delivery. The street question is still
asked, because routing is not a door.

Read back in the chat and printed on the price card:

> For **Patrice Jacobs**, at Victoria opposite the big tree.
> No exact spot sent — your associate will ring when they are close.
> **For the associate:** *Come through Belfield Road*

**A route that carries a number is still a route.** Reported live while
the above was being built: "Stanleytown Through Canal No. 2 Road"
printed as

> For **Shawn Harry**, at Through Canal No. 2 Road, Stanleytown.

Canal No. 2 Road has a digit in it, and the door reader asks for a
digit, so it took the phrase — while the route reader took it too. Both
were right by their own rule and the card was wrong. The word in front
is the whole difference, and the two readers now read it off ONE list,
so a phrase cannot be a route and an address at the same time. The same
road said as an address — "45 Canal No. 2 Road, Stanleytown" — is still
an address.

**The sentence never reached the base.** Worth recording on its own. The
customer typed the whole thing; the model read the village out of it and
handed over the single word "Victoria", and the rest was gone before any
rule could look at it. Two of the three routes that settle a destination
already read the customer's real words; the model's route did not. All
three do now.

#### Opposite which big tree

A delivery changed to Bagotville, the map skipped, and "opposite the big
tree" written down as the door. The card read:

> For **Shawn Harry**, at opposite the big tree.

Opposite which big tree, in a country of them. The associate's job card
read the same — *Take to: opposite the big tree* — so this was not a
cosmetic fault: the person driving there had the description and not the
village.

The village was on the customer's card all along, one line up in
"Delivery to Bagotville — $2,300". But that line reads as the money, and
nobody looking for an address reads it there. The associate's card did
not carry it at all.

**Not every customer knows a street name, and plenty never will.** A
description and an area is a perfectly good address between the two of
them and useless as either half alone. So the village now travels with
the door wherever the door is printed — on the card the customer reads
and on the job the associate is sent, from ONE rule both of them call,
so the two cannot drift apart.

**Which side the village goes depends on what the door is.**

A description is directions, and directions run in the order somebody
drives them:

> For **Shawn Harry**, at Bagotville opposite the big tree.

A lot and a road is an address, and an address is written the way this
country writes one:

> For **Shawn Harry**, at Lot 3 Mosque Road, Beterverwagting.

The test is a lot marker or a road word — deliberately not "does it start
with a number", because "3rd gate after the church" starts with one and
is directions. Wrong either way it costs a comma and a word order, never
a wrong address.

It asks first whether the door already says it. A full street address
usually carries its own village, and every one of those would otherwise
read "..., Plaisance, Plaisance".

#### A slow reply that is only slow in testing

Worth recording so it is not "fixed" twice. A reply in a test
conversation took 28.8 seconds where every other step took none. The
model was not involved: the answer is one of the base's own sentences.

The cost is the landmark book, 1,275 entries, read from disk on first
use — about 14 seconds, and nothing on every call after. On the live
base nobody pays it: `/health` reports the landmark count, which is what
loads the book, and `render.yaml` names `/health` as the health check,
so it is read before traffic is routed. The live base reports 1,275
landmarks loaded.

It is a test-harness cost only. Left alone.

#### Two sets of buttons, not one set changing

Worth saying plainly, because it reads as a bug: while the order is being
built the three buttons are *Place the order*, *Edit the order* and
*Change destination*. The moment checkout starts they stop, and the price
card's own three take over — *Place order*, *Change destination*,
*Cancel*. WhatsApp allows three, and on that card Cancel holds the third
slot.

Cancel does not throw the food away: it leaves checkout with the basket
untouched, says so, and the order buttons — Edit among them — come back.

#### What the foot of a menu says

> Prices are for the food only. Delivery depends on where you are and is
> added when you give your address.

Three things a customer needs before they tap a price: that the figure
beside the dish is not the figure they will pay, that the difference
depends on where they live, and when they will find out what it is. The
sentence before it — "Delivery is charged by area" — said the second of
those in our words rather than theirs, and left the first to be inferred.

**The card that lists every kitchen says it the same way.** One sentence
in two voices is how a page starts to sound assembled rather than
written.

**And the cooking estimate is gone from the page.** "Allow about 20
minutes for cooking" was a promise made before anybody knew what had been
ordered, on a page that cannot know whether the kitchen is empty or has
nine orders ahead. The number has not been deleted — it still reaches the
customer in chat, where it is said at a moment when it means something,
and it still rides out on the kitchen's own order notice.

#### The code on a menu opens that menu

At the foot of every restaurant page there is a square, and it now holds
that restaurant's own address — scan Back Yard's and Back Yard's menu
opens on the phone. Each kitchen's is its own; no two are alike.

The block it sits in is hidden on phones, so it only ever shows to
somebody at a laptop or a desk. What that person wants is this menu in
their hand, on the device they actually message from.

**It used to bounce a scan to WhatsApp** with "Menu for Back Yard
Barbecue & Grill, please." already typed. That is right for a sticker on
a door, where there is no page to open and starting a conversation is the
whole point, and a door sticker still does exactly that. On the menu page
it answered a question nobody was asking: the person scanning is looking
at the menu.

The WhatsApp sentence has not gone — it is still written out under the
code for anybody who would rather type it.

**Checked by decoding the squares the page printed**, not by trusting the
address handed to the encoder: the check reads the code back the way a
phone camera does, confirms it is that kitchen's menu and not the door
sticker's link, and confirms no two kitchens print the same square. A
code is a promise made in ink — printed on a table card, taped in a
window, photographed and passed on — and nobody ever rescans one that
took them somewhere odd.

#### Two columns where there is room for two

A 57-dish menu in one narrow column is a very long scroll on a laptop
while two thirds of the screen sits empty. Above 940 pixels the sheet
widens and the dishes lay out in two columns, which roughly halves the
scroll.

**Below 940 pixels nothing changes at all.** That threshold is wider than
any phone held upright and wider than most held sideways, which is
deliberate: a phone is about 390 pixels across, and two columns there
would leave each dish under 190 pixels to fit a name, a price and a
quantity stepper on one line. The phone keeps the single column the rest
of the page was built around.

**A line down the middle, touching nothing.** It is drawn in the empty
gap between the columns and belongs to no dish, so every dish's underline
stops a clear 20 pixels short of it on either side and the page gets no
ladder of little crossings down its centre. It runs unbroken from the
first pair to the last, and stops where the right-hand dishes stop: in a
section with an odd number of dishes the last one sits alone on the left,
and no line is drawn beside the empty half.

A dish cannot be split down the middle by a column boundary. Each section
keeps its heading across the full width, so Mains and Combo are never set
side by side with dishes shuffled between them — the page still reads in
the order the board reads. The bar at the foot holding the total and the
order button widens to match, rather than sitting in a narrow strip under
a wide page.

#### A kitchen photographs its own food

The photo shelf existed and was reachable only by somebody with a shell on
the server. "Drop `BY-012.jpg` into the folder on the persistent disk" is
not an instruction you can give a cook, so the menu pages showed no
pictures at all, of anything, ever.

Now the kitchen sends the picture from its own number with the dish's name
written on it as the caption:

```
[photo]  photo grilled salmon

    Saved the photo for *Grilled Salmon*.

    It is on your menu page now.
    1 of your 57 dishes have a photo.
```

A better photograph sent later replaces the first and says so — a cook who
shoots the salmon twice means the second one, and anything else leaves
them wondering which the customer is seeing.

**A photo where there is one, a plain row where there is not.** Nobody
needs a picture of potato chips, and every photograph is weight on a phone
paying for its own data. A dish with a picture lays out as a row: a
72-pixel thumbnail on the left, the name, description, price and stepper
exactly where they already were. A dish without one is untouched, so a
menu with four photographs does not look like a menu missing fifty-three.
Pictures further down the page are not fetched until somebody scrolls to
them, and each is given its size so the row never jumps under a thumb.

**It asks rather than guesses.** No caption asks which dish. A name
fitting two dishes lists them and writes nothing — the wrong picture on the
wrong dish is found out by a customer at the door, holding the wrong food.

**The name is read the way a cook says it.** The whole name, the start of
it, any part of it, and failing those, all the words in any order with
gaps between: `chicken stir fry` finds Chicken & Walnut Stir Fry, and
`large seafood platter` finds Seafood Platter (Large). This applies to the
price command too.

**And an answer fits in one message.** Telling a kitchen its dish was not
found used to list the whole menu. On Back Yard's 57 dishes that was 2,800
characters — a wall of text on a phone, and close enough to WhatsApp's
4,096-character ceiling that a larger menu would have been cut off or
refused. It reads fine with five dishes, which is exactly how a fault like
that survives. The reply now offers the nearest few by the words actually
typed, a count of the rest, and a link to the kitchen's own menu page.

#### A kitchen sets its own prices

Fatima could take a dish off the menu and put it back, pause the kitchen
and open it again — and could not change what anything cost. Prices came
through a CSV in this repository, which means through whoever runs this
base, which means a shop could not raise a price on the morning the fish
did.

From her own registered number, naming the dish or its code:

```
price snapper stew 2800

    *Snapper Stew*
    $3,000 → *$2,800*

    Send `yes` to make that the price, or `no` to leave it.

yes

    *Snapper Stew* is now *$2,800*.
```

**It is read back before it takes effect**, because it is money and a
slipped digit is a $3,000 dish sold at $300. Nothing is written until
`yes`, `no` leaves it alone, and anything else is treated as *not* a yes
and says so — a kitchen that asked to change a price and got a shrug does
not know whether the price changed.

**Both at once.** The menu page on Render and the chat read the same row,
so the new figure is live in both the moment it is confirmed. No redeploy,
no file to edit, nobody at this end in the way of a shop pricing its own
food.

**And the owner's price wins.** The product upsert rewrites every column,
so a re-import of `data/menu.csv` would quietly put $3,000 back and she
would find out from a customer arguing at the door. `sold_out` was kept out
of that column list for exactly this reason; `owner_price_at` now does the
same for the price. Everything else in the row — name, description,
category — still follows the file.

**The name of the dish works, not just the code.** The codes live in a CSV
in this repository and are printed nowhere a cook can see them, so
`price FK-002 2800` asks Fatima to hold a spreadsheet column in her head
while the fish money is on her mind. `price snapper stew 2800` does the
same job, and so does enough of the name to be sure of it — `price cook-up
2700` finds Black Eye Cook-up with Baked Chicken.

**It never guesses between two dishes.** If a second stew joins the menu,
"stew" stops and asks:

```
More than one dish answers to "stew":

`FK-002`  Snapper Stew — $3,000
`FK-009`  Beef Stew — $2,900

Send the code, or more of the name.
```

That refusal is the point. A wrong match sets the wrong price on the wrong
food and nobody finds out until an order comes in cheap.

A name she does not have comes back with the ones she does, codes and all
— the only place those codes are visible to her:

```
No dish called "fried rice" on your menu.

`FK-001`  Mixed Meat Soup — $2,800
`FK-002`  Snapper Stew — $3,000
...
```

A kitchen can only price its own dishes; another shop's code is not found
on her menu and is answered the same way.

#### The door is read back wherever the base settles an address

The tick had this; the path most people travel did not. A returning
customer rarely meets the tick — the base recognises a village in what
they have already said, settles it, and answers *"Campbellville — got it,
delivery is $500"*: the village and the fee, never the door their food is
going to. They learn the address only on the final card, after answering
the pin question.

All three paths now name it — the tick, the auto-settled village, and a
village typed at the question:

```
Using your usual address — *Dave Khan*, Lot 9 Sheriff Street.

*Campbellville* — got it, delivery is $500. Tap below to send your exact spot…
```

A door just given reads *"Delivering to …"*; one already on file reads
*"Using your usual address …"*, because the two are not the same claim.

**And the picker now finds the village beside the door, not inside it.** It
read the village out of the door *text*, so the usual-address row appeared
only when the door happened to spell one. "334 Republic Park" did; "Lot 9
Sheriff Street" did not — though Sheriff Street is in Campbellville and the
base has that written down beside it. A customer with a perfectly good
saved address was offered no row at all.

#### An order sentence is not a door either

Caught by a check written for something else. **"I would like 1 Snapper Stew
to Campbellville"** lost its village at the edge and left "I would like 1
Snapper Stew to" — a number, letters, no "2x" and no dollar sign, so every
test passed it. It was written down as Dave Khan's front door, **over the
real address already on his record**, and read back to him as his own. The
quantity guard only ever caught the page's own "2x" form; "1 Snapper Stew"
is how a person writes it.

A door now has to **read like a street**, not merely fail to read like a
dish: lot, street, road, avenue, scheme, park and the rest. Measured over
six order sentences and twelve real doors, that refuses all six and keeps
ten of the twelve, and the 208 "334 <place>" addresses are all still kept.
The two it turns away are "15 Hadfield", which is asked for a second time,
and "opposite the school", which this path never accepted anyway. Asking
again is the failure this reader is built to prefer.

#### A house number is not a village

The Corentyne villages are numbered — No. 15 Susannah, No. 19 Kendalls,
No. 25 Industry — and the matcher was reading the digits alone. **"25
Garnet St", chosen for Kitty, came back as No. 25 Industry**: a village the
customer never named, sixty miles away and several bands up.

The door was then filed under that village. So the base could not find it
for Kitty and asked for the street a second time — and worse, the "usual
address" shortcut reads the same field, which means a returning customer
would have been sent to Corentyne at Corentyne's price.

**Measured over house numbers 1–200 across eight common street names: 128
of 1,600 doors, 8%, were filed under a village nobody mentioned.** Sixteen
house numbers — 15, 17, 19, 21, 23, 25, 27, 29 and the rest — were enough
to do it. Now 0 of 1,600.

A village has to be named in **words**, not digits: one word of its name,
three letters or more, must appear in the line. "Lot 12 Buxton Public Road"
shares "buxton" and is still caught, which is the conflict the check exists
for. Three matches were lost by the new rule and all three were wrong
anyway — "Lot 5 Port Mourant Road" had been reading as *Perth*.

Found by walking a real conversation through the base, not by a check.

#### A time is not a door, and neither is yes

Asked for the street at Kitty, a customer typed **"yes but make it 6pm"** —
and the card went out reading *"For Ramesh Singh, at yes but make it 6pm"*.
It has a digit and some letters, so the door tests let it through, and the
6pm, the one thing they were actually asking for, was thrown away with it.
An associate would have been sent to a sentence.

The gate one step later already knew how to file a time against an order.
The street question now does the same: the request is kept, said back, and
the question stands, because a time is not somewhere to drive to.

A basket's time and a parcel's time live in different places, and writing a
basket's to the parcel's note said "noted, that goes on the order" and then
printed no **Wanted** line on the card — claiming to keep it and keeping
nothing, which is the fault this branch exists to cure. Caught by walking it
through before it shipped.

#### A plain yes places the order

The gate asks **"Shall I place it?"** — a question with two answers in
plain words — and then read only the words printed on the button. Measured
in a real conversation:

```
"ok"              card shown again, nothing placed
"sure, go ahead"  card shown again, nothing placed
"yes"             card shown again, nothing placed
"place order"     Order ORD-00059 is in
```

A base that asks a yes-or-no question and then ignores *yes* is worse than
one that never asked. The customer has done everything right, in the
plainest words there are, and watches the same screen come back with
nothing said about what is wanted.

Now *yes*, *ok*, *sure*, *go ahead*, *confirm* and their Spanish,
Portuguese and Chinese equivalents place the order, exactly as the button
does — 26 of 26 read in testing.

**Exact words only.** "yes but make it 6pm" and "ok change the address" are
sentences, not taps, and the gate already knows how to file a time or a
note against the order. Reading a yes out of the middle of a sentence would
place an order the customer was still adding to, which is the one mistake
worse than ignoring them — 0 of 13 such sentences place anything.

#### The lot number decides the zone, not just the door

"334 Republic Park, Peters Hall, East Bank Demerara" names two priced
places. The tariff answered **Peter's Hall at $1,000**; Republic Park, the
scheme the house actually stands in, is **$900** — and whenever both were
written down, Peter's Hall won, whatever the word order.

**Worse than the $100: the place decides the door.** While the zone read
Peter's Hall, the door rule correctly refused "334 Republic Park…" as a
door in Peter's Hall — so the associate's card came out **blank**. The door
fix below did not reach this address until the zone did. One fault with two
faces, and the blank card is the expensive one: $100 is an accounting
error, a driver phoning for directions is a late dinner.

Both now come off a single reading, so they cannot drift apart:

```
334 Republic Park Peters Hall East Bank Demerara
    card: 334 Republic Park     bill: Republic Park $900
```

**The rule is narrow on purpose.** Only a place with a lot number against it
can take the decision, and only if the tariff prices that place on its own.
A blanket "the first place named wins" was measured first and refused: it
moved 756 of 1,497 two-place addresses, some onto zones with no price at
all — "334 Benab, Georgetown" became Benab, which has no fee. This rule
moves 41 of 1,103, and they are corrections in both directions:

| written | charged before | charged now |
|---|---|---|
| 334 Better Hope, East Coast Demerara | Hope East Coast $4,000 | Better Hope $2,200 |
| 334 New Haven, West Coast Demerara | Java West Coast $2,700 | New Haven $500 |
| 334 Two Friends, East Bank Demerara | Friendship East Bank $2,600 | Two Friends $4,300 |

The last goes **up**: the base was reading "Friendship" when the customer
had written Two Friends, a different village.

Of 210 priced addresses of this shape, none lands on a zone without a fee.
And the match is earliest start, then the longest name at that start, so
"Belle Vue West Coast Berbice" ($10,700) is never read as "Belle Vue"
($2,600) — that one mistake would give away $8,100 on a single delivery.

#### A lot number on the scheme's own name

"334 Republic Park" names a priced place and a door at the same time:
Republic Park is the scheme, 334 is the house in it. Take the village out
and "334" is left, which the door tests rightly refuse — a bare number is
not a street — so the door was thrown away and the customer asked for it
again.

**Measured across the tariff: of the 440 priced places, an address of the
shape "334 <place>" lost its door in 208 of 208 cases.** Every single one,
and it is the commonest way an address is written here. "334 Agricola" is
exactly what an associate needs at the door.

A door with its region spelled out after it still counts — "334 Republic
Park, Peters Hall, East Bank Demerara" gives "334 Republic Park".

**But a street that merely begins with a village's name is left alone.** "8
Diamond Housing Scheme" must not become "8 Diamond", which is the same loss
the middle-of-the-sentence rule exists to prevent. The first version of this
fix walked straight into it: `priceDelivery` *searches* its argument, so
"housing scheme, Diamond" came back priced on the strength of the Diamond
at the end, and "lot 8 diamond housing scheme, Diamond" was cut down to
"lot 8 diamond". A word that continues a street — street, road, scheme,
housing, avenue, gardens and the rest — now stops it cold. The guard case
was written before the fix shipped, which is the only reason that is not in
the base today.

#### One sentence was doing two jobs

A sticker on a counter and a page with an order on it need different words,
and for a while they shared one set. The page appended the order to the
sticker's sentence, so a customer's own sent message read:

> Menu for Fatima's Kitchen, please. 1x Chowmein with Beef, 1x Black Eye
> Cook-up with Baked Chicken

A request to see the menu, followed by the order you would place after
reading it. Now:

* **nothing chosen** — "Menu for Fatima's Kitchen, please." Somebody who
  scans a code and picks nothing really is asking to see the menu, and the
  sticker's words are right.
* **dishes chosen** — "Order from Fatima's Kitchen: 1 x Chowmein with Beef,
  1 x Black Eye Cook-up with Baked Chicken." It says what it is in its first
  two words.

A grocery gets "Shopping at …" in both, because a grocery has no menu.

**The printed sentence is not retired, and must never be.** Codes already
stuck on counters write it, and a sticker whose words the base stops
recognising is a sticker that does nothing. The reader accepts both, with
the longest form tried first so the courtesy at the end of the old sentence
is never handed back as an order of "please".

Both wordings name the shop. That is not for the base, which has the code —
it is for the person the message reaches if the customer forwards it to
their cook.

#### A fee is agreed for an order, not for a person

When a checkout ends the agreed delivery fee is forgotten, so the next
order is quoted on its own merits. It never used to be: a figure agreed for
a **finished** order stayed on file, and the next basket began with the shop
believing a delivery was already priced. Measured in a real conversation —
a customer who had just taken a $500 delivery to Campbellville started a
second order, was asked "where are we delivering?", and the base still held
an agreed fee of $500 while asking. Two beliefs about the same thing at the
same moment.

It mattered most when the next delivery was somewhere else entirely: a
$6,700 trip to Parika beginning life with $500 already "agreed".

**And −1 is not 0.** `setFeeAgreed` clamps with `Math.max(0, ...)`, rightly,
since no delivery costs less than nothing — so the "never quoted" value this
column was given cannot be written through it. Passing −1 there stores 0,
and 0 does not mean "nothing agreed", it means **free delivery agreed**.
`place_order` refuses to charge above the agreed figure, so the two differ
by the whole price of the trip. That is why clearing it has a function of
its own, and why a check asserts the clamping setter still cannot do it.

This was found only by running the thing. The suite was green, the feature
was built, and the tick silently never fired for exactly the returning
customers it exists for.

#### The door they gave in the same breath as the village

"Lot 12 Sheriff Street, Campbellville" is one sentence with two answers in
it. The shop took the village, priced it at $500, and then asked for the
street — of somebody who had just typed their street. **Measured over the
tariff: 208 of the 440 priced places are found inside a sentence like that,
and in every one of them the door was thrown away.** It was never a parsing
failure. Nobody had ever looked.

Now the words that named the village are read for a door as well, and when
one is there it is written down. The street question then disappears by
being answered rather than by being skipped — the step that asks it already
checks whether a door is on file.

What is left once the village is taken out has to earn being a door, because
writing the wrong thing down is worse than asking twice. It must carry a
number, which is what a lot number is made of and what no greeting has; it
must have real letters beside the number, so a bare "12" is not a street;
it must not be a word the shop itself said; and it must not be the order's
own words — "2x Snapper Stew" has a number and letters and is nobody's front
door.

**The village comes off an edge, never out of the middle.** Found while
measuring: taking it out wherever it stood turned "lot 8 diamond housing
scheme, Diamond" into "lot 8 housing scheme". Diamond Housing Scheme is the
street's *name*. An associate sent to "Lot 8 Housing Scheme" is worse off
than one who was asked a second time, so a village embedded in the middle
means nothing is read and the street question is asked as before.

A landmark with no number — "opposite the school" — is deliberately not
taken here. It is a fine answer to the street question when that question is
asked, but inside a longer sentence it is far more likely to be somebody
explaining themselves than giving their door.

**And there are two doorways, not one.** The first fix read the door out of
a village mentioned BEFORE the question was asked. The commoner case is the
village typed as the ANSWER to it, and that path still threw the street
away — measured in a real conversation the same afternoon. Both now use the
same reader and the same writer.

There is now ONE way a door is written down, shared by the street question
and by this. Three branches — a parcel's recipient, an order sent to someone
else, and the customer's own — and the village check that goes with all
three, because a Georgetown street once vouched for a Mocha delivery. Two
paths writing doors their own way would drift, and the drift would be silent
until an associate stood in the wrong street.

#### The link sits under the kitchen, the status stays in the corner

On the card, an open kitchen's **View menu** sits under its description and
not beside its name. At phone width a pill squeezed next to a name that
wraps onto two lines is a small target for the most important tap on the
page; underneath it has the full width of the card, and it is drawn at 117
by 47 pixels, above the 44 a finger needs. Moving it without enlarging it
would have won nothing.

Coming soon and Closed stay small and quiet in the corner. That difference
is deliberate, not an oversight: a status drawn like a full-width button
invites the tap it cannot honour.

#### A word the shop said is not the customer's name

Asked what name the delivery was for, a customer typed "Book it" — the
shop's own button — and the shop wrote "Book it" down as their name. The
street question had been given a list of command words that same morning for
exactly this reason. The name question never got one, and the button label
added an hour earlier, "All kitchens", walked straight into the same hole: a
customer who tapped it, came back and typed nothing else would have had
*All kitchens* written on their delivery.

So the guard is not a written list. It is every short thing the shop says in
any language — button titles, one-word commands, the names of the languages
— gathered from the dictionary itself. A written list goes stale the first
time somebody adds a button, which is precisely how this was introduced; a
label added next month is covered by having been added. What counts as a
label is its shape: short, one line, nothing to fill in, and not a sentence.

**Measured:** 230 labels, none of them read as a name, and twelve ordinary
Guyanese names all still read as names. That second number is the one that
matters — a guard that rejects everything is not a guard, it is a wall, and
a customer whose name is refused cannot finish their order.

#### A person's name is not a door

**FOUND BY WALKING THE WHOLE THING THROUGH AS A CUSTOMER**, which is the only
way this one could have been found: every check passed, and the order was
booked.

Asked for the street at Campbellville, the customer typed **"Anita Persaud"**
— their own name, one question early. The base saved it as the address in
silence, then asked for the name as though nothing had been said. The
confirmation card read:

> For **Anita Persaud**, at **Anita Persaud**.

and ORD-00066 went on the book with a person's name where its address should
be. An associate would have been sent to Campbellville with nothing to look
for. The money was right. The door was wrong, which for a delivery is the
half that matters.

`cannotBeADoor` already caught the one-word answer to a different question in
the same checkout — "cash", "yes", "taxi", each of which had put itself in
somebody's address before now. This is the other shape: two or three plain
words that name nobody's street.

What happens now: it is **put down as the name**, which is the next thing
this checkout asks for anyway, **said back** so they can see it, and the
street is asked for again. Nothing is thrown away and nothing is taken in
silence. The step does not move, so whatever they send next is still read as
the door, and they are never asked for the name twice.

**The books get the last word.** A street the base has never been to is still
a street, so this fires only where the zone book, the landmark book AND the
street book have all never heard of it.

**And the first cut of it was worse than the fault.** It read "blue gate",
"green house", "white fence", "big tree" and "the school" as people's names —
every one of them a perfectly good answer to a question that explicitly
invites a landmark, "opposite the school, the third gate after the church".
So the words a landmark is made of are on the stop list too, colours and
sizes included: that is how a door with no number gets described.

Measured over every name the base holds — **1,188 streets and 440 places,
none misread**, while six real names are still caught. The suite sweeps the
whole book rather than a handful somebody thought of, because a guess about
what a street looks like is only worth what it does to the streets that
exist.

**And the shop's own button words are not doors either.** Found one
conversation after the name was: "Book it" typed while the street was still
being asked for went down as the address, and the card read **"For Renata
Gomes, at Book it"**.

That is not a rare accident. The shop puts those words in front of people
itself — Book it, Cancel, Change destination — and somebody answering the
question they were expecting rather than the one they got is a mistimed tap,
which is ordinary. They are on the not-a-door list in all four languages,
because the buttons are.

**And every button the shop ever adds is covered without anybody having to
remember to add it twice.** Alongside the word list, the street step checks
what was actually last shown to that customer: a tap that arrives as words
is read as a tap, said back, and the door asked for again. A street that
happens to carry one of those words — Book Street, Cancel Lane — is still a
street, because the words only count as the whole answer.

#### A second way off the page, for when the first does nothing

**MEASURED ON A REAL PHONE, 30 Dec 2026: the menu button opens the page
INSIDE WhatsApp's own browser.** Not the device's browser, which is what
Meta's reference describes — the in-app one. The plain link in the chat still
opens the real browser, and Meta's own notes say the in-app browser is coming
for every interactive message, so that will change.

That matters because of what this page is FOR. It builds an order and hands it
**back** to WhatsApp through a `wa.me` link, so a page opened inside WhatsApp
is WhatsApp being sent into itself. Where that link does nothing, an order
somebody has built dish by dish is stuck on the page — and a stuck order is a
lost sale, by somebody who had already decided to buy.

So the words can be copied instead, from a **Copy** button beside *Order on
WhatsApp*. Three rungs, because an embedded browser may refuse the clipboard
as readily as it refuses the link:

1. The clipboard API.
2. A hidden selection and the old copy command, where that is refused.
3. The words put on screen to be read and typed, where even that fails.

**All three were driven and forced to fail in turn.** The last rung produced
*"Menu for Fatima's Kitchen, please. 2x Snapper Stew, 1x Black Eye Cook-up
with Baked Chicken"* — word for word what the shop reads back. Nobody is left
holding an order they cannot send and no idea what it said.

#### The place on a parcel sticker is a PICKUP

A code is where the customer **is**. `/r/PARCEL/stabroek-market` writes
*"Parcel to send from Stabroek Market, please."* and the shop read it as a
parcel travelling **to** Stabroek Market, from a pickup it invented:

| the sticker says | pickup read as | destination read as |
| --- | --- | --- |
| `Parcel to send from Stabroek Market` | **Vryman's Erven** | **Stabroek Market** |
| `Parcel to send from Beterverwagting` | **Vryman's Erven** | **Beterverwagting** |
| `Parcel to send` (no place at all) | **Vryman's Erven** | — |

Both ends wrong from one sentence, and the last row is the worst of the three:
a sticker naming no place invented a pickup a hundred kilometres away, with a
fare to match.

**The pickup was invented by a street.** `data/streets.csv` holds `parcel
avenue,Vryman's Erven,0.05` — a real street in New Amsterdam — and the street
book matches on a leading word, so the bare word *"Parcel"* settled there. The
guard written for this a commit earlier was in `withoutNamedPlaces`, one
caller; the pickup was being invented through `resolveEnd`, which every caller
goes through. So the rule moved to `resolveEnd` and the copy came out: **a span
that is nothing but a service word is not a place**, and `unknown` is the
honest answer, because it makes the shop ask.

Checked over all 3,158 names in the tariff, the landmark book and the street
book: not one of them is exactly a service word, and `the books never name a
service outright` in the suite fails if an import ever files one — a village
called "Market" would otherwise be quietly shadowed. Two accidents go with it:
*"market"* used to settle on **New Market** and *"food shop"* on **Good Hope**,
both of them a guess dressed as an answer. They are questions now.

**The destination was stolen by the word "to" in "to send".** `readEnds` read
the sentence forwards, split on ` to `, and put everything before it in the
pickup slot. The reversed reading had already found the right answer and
thrown it away: it requires *both* ends to survive paring, and `pare("send")`
is empty because `send` is a word this module strips. It turned on nothing
more than that — `go` is not stripped, which is the only reason *"i want to go
from X"* was right all along at 440 of 440.

So **a `from` connective is believed**, even where nothing is left of the
destination. `readEndsConveyed` already said this about a convey verb; this
reading did not. A destination of nothing is an honest answer: the message
named one end with a connective that can only mean pickup.

Measured over the tariff, eight ways of saying it:

| | before | after |
| --- | --- | --- |
| `Parcel to send from X, please.` (the sticker) | 1/440 | **440/440** |
| `parcel to send from X` | 1/440 | **440/440** |
| `i have a parcel to send from X` | 0/440 | **440/440** |
| `package to send from X` | 0/440 | **440/440** |
| `something to send from X` | 0/440 | **440/440** |
| `i want to go from X` | 440/440 | 440/440 |
| `need a car to collect from X` | 440/440 | 440/440 |
| `taxi from X` | 440/440 | 440/440 |
| | **1,322/3,520** | **3,520/3,520** |

#### Two kinds of name that fight the connective reader

Over every place a code can be stamped with — 1,669 of them — twelve were
still read wrongly, **and the taxi sticker failed on the same twelve**. Ten
own their article and two hold the word "to":

> On the Go Gas · The Bishops High School · The Bursary · The Christian
> Missions · The Fellowship of Divine Metaphysical Church · The Guyana Oil
> Company Limited · The Medicine Chest Pharmacy · The Medicine Hub Pharmacy ·
> The New Double Happiness Chinese Restaurant · The Original Sheriff Bar
>
> Bus To Lethem · High Commission of Belize To the Co Operative Republic of
> Guyana

**A name is not pared further.** `the` is a leading word, and rightly — *"from
the market"* is somebody naming a market, not a place called "the market" —
but paring it off these ten handed the reader a span the book that holds them
does not recognise. Paring now asks *am I already holding a name?* before each
strip, because the answer has to stop the strip that would spoil it. The index
it asks is built once and rebuilt on the landmark book's **generation** rather
than its size, so a test that swaps one book for another of the same size
cannot be served a stale one.

**A name that holds the connective is not cut in half by it.** *"Taxi from Bus
To Lethem, please."* came back as a pickup of *Bus* and a destination of
*Lethem* — a town 400 km up the trail. Where a `from` says outright that what
follows is a pickup and the whole of what follows is one name the books hold,
that is the pickup and there is no destination.

That rule went in **before** the reversed reading on its first writing, and it
cost a destination: *"to Clonbrook from Alexander Village"* names one
outright, and believing the whole of a `from` clause threw Clonbrook away.
Seven checks caught it. It sits after the reversed reading now, which owns
that shape, so it only ever sees a sentence that reading has already declined.

Measured after, over every stamped place:

| | pickup read correctly |
| --- | --- |
| `/r/TAXI/<place>` | 1,669 / 1,669 — was 1,657 |
| `/r/PARCEL/<place>` | 1,669 / 1,669 — was 1 |

Sabotaging the four repairs in turn fails 3, 4, 1 and 2 checks. 5,044 pass.

#### Every code, not only a shop's

The first version of that skip was keyed on the message naming an **outlet**,
and measured from a brand-new number it let half the codes through:

| scanned | reply |
| --- | --- |
| `/r/TOG` | the restaurant's own welcome and menu |
| `/r/GROCERY` | the grocery's own welcome and aisles |
| `/r/TAXI` | **Welcome to Next Minute Delivery. Please select your language.** |
| `/r/PARCEL` | **Welcome to Next Minute Delivery. Please select your language.** |
| `/r/TAXI/stabroek-market` | **Welcome to Next Minute Delivery. Please select your language.** |

A passenger standing in the road who had already said *"Taxi from Stabroek
Market"* was asked to pick a language before anything else. So what counts as
a scan is no longer "it names a shop" but **it is a printed code's own
words**, whatever service they ask for — and that reader is built out of the
writers:

```
qrMessageFor(outlet) === words                   // what an outlet code writes
serviceMessageFor(code) === words                // what a bare service code writes
serviceMessageFor(code, place) === words         // and a stamped one
```

Nothing is hand-copied. `scanMessage` writes the message itself and compares,
so rewording what a sticker says rewords what counts as a scan **in the same
edit**. A hand-typed list of sentences would be a second truth and would be
wrong the first time somebody changed the first one.

The stamped form is the tight one: the place has to be a place the books hold,
spelled the way `placeFromSlug` reads it back, because that is the only
spelling a printed code can ever carry. So `Taxi from Stabroek Market,
please.` is a scan and `Taxi from my yard, please.` is a customer talking —
and a customer talking still gets the screen, which is the whole reason the
screen exists.

Measured after, each from a number the shop had never seen:

- **6 of 6** printed codes go straight through, none meeting the screen.
- **7 of 7** hand-typed openings still get it, `taxi` and `parcel` included.
- **3,338 of 3,338** stamped codes — every place in the tariff and the
  landmark book that a code can carry — read as a scan.

And the way out of a guessed language now goes on **whatever came back**,
appended at the one exit every reply passes through rather than at the one
place that opened a shop's menu. It used to be 2 of 6; it is 6 of 6, said
once and not repeated on the next message.

#### Skipping the screen was half the journey

With the screen gone, both parcel codes still answered:

> What can we help you with today?
> 1. Taxi  2. Grocery shopping  3. Restaurant ordering  4. Parcel delivery

Asked of somebody who had just scanned a **parcel** sticker. Two faults, both
in the shop reading its own sentence.

**One: `parcel avenue, Vryman's Erven`.** A real street in New Amsterdam, in
`data/streets.csv`, and the street book matches on a leading word — so the
bare word *"Parcel"* settles to a place. `withoutNamedPlaces`, whose whole job
is to clear place names out of the way **so the service can be read**, deleted
the one word that named it:

```
"Parcel to send, please."   ->   "to send, please."        chose: nothing
```

So a span that is **nothing but a service word is not a place**, whatever the
books say about it. Narrow on purpose: it is the span being the *whole* word,
not merely containing one. Bourda Market, Andrews Supermarket and Asian
Restaurant are places that contain service words, and they are the 46 names
this stripping was written for in the first place.

**Two: a name that owns its "The".** `readEnds` pares a leading article off
the span it hands over, which is right for *"from the market"* and wrong for a
name whose first word is part of it. One name in 3,338 failed — **The New
Double Happiness Chinese Restaurant** — because the book holds the "The" and
the span had lost it, so the landmark came back `unknown`, stayed in the
sentence, and matched *both* taxi and restaurant. A taxi code stuck to that
door chose nothing. The article is now offered back before the pared span is
given up on, taken from the message itself and tried first because it is the
more specific reading.

And **a qualifier on a choice is still the choice**. A menu answer has to *be*
the choice — the match covers the whole of what was said — but JS alternation
takes the first branch that matches rather than the longest, so `parcel` won
and came up short of `parcel to send`. Measured over the natural phrasings:
**15 of 15**, from 11.

**The suite could not have caught either of the first two.** It loads a
*fixture* street book rather than `data/streets.csv`, because the real 1,832
streets break nine checks that build their own small one — so `parcel avenue`
was not there and the fault could not reproduce. A check that cannot fail is
worse than no check. The shape is now rebuilt instead: a fixture street named
after a service in a priced place, a fixture landmark that owns its article
*and* holds a service word, and a fixture place that merely contains one.
Sabotaging each of the five repairs in turn fails 2, 1, 5, 2 and 6 checks.

#### You are the counter, not a directory describing it

The other half of the same fault. The reply read:

> You're at **A Taste of Guyana Roti Shop & Bakery**.
>
> Here's what **they** do:

"They" is the voice of a listings site. They scanned a sticker on that
restaurant's own counter, so the answer is the restaurant answering: **our**
menu, **we** do, **we're** about twenty minutes. It steps out of the first
person for the delivery itself, which is Next Minute Delivery's and not the
kitchen's.

What a scan gives now, measured:

> 👋 **Welcome to A Taste of Guyana Roti Shop & Bakery.** Good morning!
>
> Here's what we've got:
>
> 1. Mains  2. Main Dishes  3. Sides  4. Snacks  5. Mixed Food  6. Curry Dishes  7. Pastries
>
> Reply with a number and I'll show you what's in it.
>
> One thing to know: there's nobody out on deliveries, so I can't get an order
> to you right now. Pick what you want and I'll hold the list and I'll come
> straight back as soon as someone is available.
>
> _Para español escriba **español** · Para português escreva **português**_

#### One line introduces the list, and the shop owns it

Left to the model, the sentence above the categories came out differently
every scan — *"here's what we've got"*, *"here's what we do"*, and once:

> Here's what our menu's split into.

Which is a sentence about a **filing system**, put in front of somebody who
wants food. The line is now the shop's and is the same on every scan, so it
can go on a sign:

| the outlet | the line |
| --- | --- |
| a restaurant | **Here's what we're cooking:** |
| a grocery | **Here's what we stock:** |

A kitchen cooks and a shop stocks, and that is the only thing the code
decides. *"What we're cooking"* over a grocery's aisles would be wrong in a
way nobody should have to think about to notice.

It is held in all four languages, because a pinned English line read to a
Spanish speaker is worse than no pin at all:

| | |
| --- | --- |
| es | Esto es lo que estamos cocinando: |
| pt | Isto é o que estamos a cozinhar: |
| zh | 这是我们现做的菜： |

Measured over six consecutive scans, the model used the exact line **6 of 6**
times. The welcome around it is still the model's to word — the greeting, the
time of day, what it says after the list — which is the usual division: the
shop decides, the model words it.

#### The delivery notice goes after the food

That last paragraph used to sit **between** the welcome and the menu, because
the agent was told to say it "before they start shopping". On a scan that made
it the second line a brand-new customer ever read — a cold caveat inside a
greeting. It is now told: after you have shown them what there is, never as
your opening remark, never between a welcome and a menu. **They must know
before they ORDER, not before they LOOK.**

The wording is the shop's own and is given to the agent word for word rather
than described, because it does three things in one breath — nothing can come
now, pick anyway, the shop comes back — and never asks the customer to do the
waiting. It is translated where they are not reading English and otherwise not
reworded. The base's own copy of it, used where no model is involved, says the
same thing in the same words in all four languages.

#### It must BE the name, never merely contain it

`outletFromWords` strips one lead-in and one piece of politeness and then
requires what is left to be the whole of a name or a code. Three ways to
match, in order of how much they give away: the code, the name as written, the
name as it sounds — the last with the same six-letter floor the place book
uses, and only where exactly one outlet sounds like it.

What it takes, and what it refuses:

| message | reads as |
| --- | --- |
| `Menu for Kingston Fried Hut, please.` | KFH |
| `Kingston Fried Hut` | KFH |
| `Kingston Fried Hutt` | KFH — a letter wrong, typed from memory |
| `KFH` / `kfh` | KFH |
| `i want to order from Kingston Fried Hut` | KFH |
| `do you have kingston fried hut sauce` | **nothing** — a question about a jar on a shelf |
| `is kingston fried hut open` | **nothing** |
| `take me to kingston fried hut` | **nothing** — a restaurant is also somewhere to be driven to |
| `Kingston Fried` | KFH — the name on the sign, see below |
| `Kingston` | **nothing** — one word is how villages and products are spelled |
| `Kingston Fri` | **nothing** — that is a typo, not a short form |
| `guyana sauce from kingston fried` | **nothing** — not a leading run of anything |
| `menu` | **nothing** — that is the service menu |

Measured against the whole catalogue: **0 of 74 product names** read as an
outlet. And it does not run during a taxi or a parcel, for the reason in that
table: a restaurant is a place as well as a kitchen.

A part-built order of somebody else's food is asked about rather than thrown
away, which is the same refusal `open_outlet` already makes.

#### The name on the sign, not the name on the paperwork

The first version of the rule above said: it must **be** the whole of a name.
That was measured on this machine and the measurement was wrong, because this
machine's database held a stale short name for the one real restaurant. Against
the live data the shop actually serves, the registered name is

> A Taste of Guyana Roti Shop & Bakery

and **"A Taste of Guyana" got nothing at all** — the name on the sign, the name
on the awning, the name every customer uses. The scan still worked, because the
QR writes the registered name; the people who type got the old behaviour.

So a **leading run of whole words** opens an outlet, on all four of these at
once:

- two words or more, and ten characters or more, so one word of a name — which
  is how villages, streets and products are spelled — never opens anything
- ending on a word boundary, so `Kingston Fri` stays a typo
- matching exactly one outlet, because two that begin the same way is a
  question rather than an answer
- **anchored at the start**, which is the part that keeps it honest: *"do you
  have taste of guyana sauce"* is not a leading run of anything, and stays a
  question about a jar on a shelf

A leading *A* or *The* is matched either way, because it is part of a
registered name and no part of how anybody says it.

Swept against every other name the shop knows — **4,377 of them**: 104 product
and menu names, 570 in the tariff, 2,206 landmarks, 1,497 streets — **not one
reads as an outlet**. That sweep is the reason the rule is allowed to be this
generous, and it is the one that matters: a restaurant named after a village
would otherwise swallow a taxi booking.

#### Printing a name that does not fit

The same long name broke the artwork, in a way only looking at it would show.
SVG does not wrap or shrink text, so a label set at one size simply ran off
both edges of the paper — 36 characters at 17.6pt in a 328pt-wide square. The
label is now set to fit the width, and never larger than the size a short name
gets.

### The QR encoder is this project's own

Four hundred lines of ISO/IEC 18004 in `src/qr.ts`, byte mode, error
correction level **M**, versions 1 to 10. This project carries two
dependencies and hand-writes everything else it needs, from
Damerau-Levenshtein to its own CSV reader; a QR encoder is arithmetic that has
not changed since 2006, and a sticker on a restaurant counter is a bad place
to find out that a transitive dependency has been republished.

Level M recovers about 15% of a damaged code. It is what printed codes are
normally made at: a counter sticker gets fingerprints and a coffee ring, not a
logo stamped through the middle of it, and the next level up costs modules,
which costs scanning distance for the same printed size.

SVG rather than PNG, because a sticker gets printed at whatever size the shop's
printer and the shop's wall agree on, and a vector file is the same code at
40 mm and at 400 mm. It is also plain text, so it lives in the repository and a
diff shows when it changed.

#### How it is proved, and the fault the proof caught

`decodeQr` reads a matrix back — undoes the mask the format bits name, walks
the same data path, de-interleaves the blocks, checks every Reed-Solomon
syndrome is zero. The suite round-trips every code the shop prints, and
`npm run qr` reads each code back before it writes the file: a code that does
not decode is never written, because the last moment to catch a bad one is
before it goes on a wall.

**A round-trip test cannot do the whole job**, and saying so is the point. The
encoder and the decoder share every table, so a wrong constant is read back
through the same wrong constant and agrees with itself perfectly while being
unscannable. So three things are checked against something that is *not* this
code:

**The published version 1 vector.** Sixteen known data codewords have ten
known check codewords. This caught the one real arithmetic fault here: the
generator polynomial was built lowest-degree-first and divided
highest-degree-first, so every code the encoder made was unreadable, with no
symptom but a failed check byte. Sabotaging it back fails **10** checks.

**The capacity table against itself.** Data codewords plus check codewords
must come to the version's total, and the total is an independent column of
the same table.

**The two BCH codes by their minimum distance** — 7 bits for the format
information, 8 for the version information — rather than by transcribing
thirty-six bit strings from a table. Both are computed from their generators
for the same reason.

That last check is also what found the **second** real fault, and this one
would have shipped. The version information sits in two blocks of eighteen
modules on versions 7 and up, and **the two are not the same shape**: the
top-right block is three wide and six tall, the bottom-left six wide and three
tall. Written as though they were the same, both ran into the finder patterns
beside them, only nine modules of each were new, and the data region came out
eighteen modules too large — so every code from version 7 up was wrong.
Nothing else would have noticed: the link the shop prints is a version 4 code
and never goes near it. The length check in `encodeQr` is there precisely for
this, and the suite now round-trips versions 7, 8, 9 and 10 as well.
Sabotaging it back fails **2** checks, and the error names the fault exactly.

#### Scanned by something that is not this code

The three checks above are properties of the standard. They still cannot say
whether the printed file reads on a phone. So the SVG was rendered to pixels
and decoded by **ZBar**, an independent C library, through `pyzbar`:

```
ZBar found 1 symbol(s)
  ZBAR DECODED: QRCODE -> https://bora-basket-agent.onrender.com/r/TOG
```

Eight codes were scanned this way — the real link, the real prefilled message,
a single character, and one at each of versions 7, 8, 9 and 10, plus a UTF-8
string with an accent and an emoji. All eight read back byte for byte. The
SVG was parsed into pixels by a separate script that knows nothing about the
encoder, so the rendering is proved as well as the matrix.

Every module was also compared against the Python `qrcode` library, a second
independent encoder. Four of six cases are identical module for module,
including the real link and the real message. The two that differ differ only
in which mask was chosen — and scored by the standard's own penalty rules,
this encoder picks the lower-scoring mask in both (1000 against 1011, and
1541 against 1563), which is what the standard says to do. A mask difference
cannot affect scanning: the format bits say which mask was used, and ZBar read
both.


### A taxi code knows where it is stuck

A restaurant's code says which kitchen. A taxi's says nothing by itself — so
it carries a **place**, because a code on a wall is *at* one. The hotel desk,
the market stall and the shop door all know where they are, and the passenger
should not have to type what the sticker already knows.

```
https://bora-basket-agent.onrender.com/r/TAXI/stabroek-market
```

redirects to WhatsApp with **"Taxi from Stabroek Market, please."** typed.
`/r/TAXI` and `/r/PARCEL` work on their own for a code with no fixed home.

**The place travels as a slug and is read back out of the shop's own books.**
Not un-slugged into words — looked up — so the message carries the spelling
the tariff holds and the fare is the one the tariff prices. The landmark book
is keyed in lower case, which is right for matching and wrong for a sentence
somebody reads, so a landmark is put back into proper case before it goes in
the message: *"Taxi from stabroek market, please."* is the shop writing badly
on the customer's behalf.

A slug nobody recognises still opens a taxi, with no place named. A passenger
who scanned something is better served by a shop that asks where they are
than by one that says nothing — the same rule as an unknown outlet code.

Measured end to end on the real thing: scanning it sets the service to taxi,
writes **Stabroek** down as the pickup, reads it back, and asks only where
they are going. One question instead of two, and the pickup is a priced place
rather than something typed and guessed at.

This only works because of the cold start fix below. Before it, the very same
message set the service and threw the place away.

#### The suite never started the server

The first version of the taxi route was written `` `${QR_PATH}/:code/:place?` ``
— one path with an optional segment. Express 5 parses paths with
path-to-regexp v8, which **throws on `:thing?`** rather than ignoring it, so
the service died on the way up:

```
PathError: Unexpected ? at index 15: /r/:code/:place?
```

`tsc` passed. **4,986 checks passed.** It was pushed, the deploy failed, and
the previous build kept serving — so nothing broke for a customer, and
nothing told me either. It was found only by starting the thing by hand after
the live commit refused to change for ten minutes.

The gap: not one check had ever **run** `server.ts`. Every check about
routing read the file as text, and text cannot tell you what a library will
accept. So the suite now **spawns the real server** on a scratch database
with every credential blanked, waits for `/health`, and asks it for the paths
a sticker uses. Putting the optional parameter back fails it with the real
error, not a guess at one.

The route is now two plain paths. They say the same thing and cannot be
parsed wrongly.

### The cold start: one message that has to do two jobs

The **cold start** is the very first message of a conversation, when nothing
is set and nobody is waiting for an answer. Every other message is warm — the
shop asked something and is expecting a particular kind of reply.

Warm works, and always did:

> **them:** taxi
> *shop: service = taxi.* "A car it is. 🚕 Where are we collecting you from?"
>
> **them:** Beterverwagting
> *shop: pickup = **Beterverwagting**.* "*Beterverwagting* — got it."

Cold did not:

> **them:** Taxi from Beterverwagting, please.
> *shop: service = taxi, pickup = **empty**.* "A car it is. 🚕 Where are we
> collecting you from?"

It took the taxi, threw the village away, and asked for the thing it had just
been told — over the answer to its own question.

**This matters most for printed codes, because a scan is always cold.** The
sticker *is* the first message. The one path that was broken is the only path
a QR code ever uses, which is why nobody had hit it: a person who types
"taxi", waits, then types where they are never goes near it.

#### A length was standing in for a meaning

`parseServiceChoice` reads a menu answer. It used to decide with a character
count:

> Only treat words as a choice when the whole message is short… **if
> (trimmed.length > 40) return null;**

*"Taxi from Beterverwagting, please."* is thirty-four characters. So it
counted as somebody tapping **1**, the service opened with the place picker,
and every word after "Taxi" was discarded.

Measured over the shop's own books, in exactly the shape a printed taxi code
writes:

| | names tried | pickup kept | pickup **lost** | **no service at all** |
| --- | --- | --- | --- | --- |
| priced places | 440 | 26 | **413** | 1 |
| landmarks | 1,229 | 681 | **503** | **45** |

**916 of 1,669.** The 26 tariff places that survived did so only because
their names are long enough to push the sentence past forty characters — the
rule was not protecting anything, it was dividing places by the length of
their names.

The test is now whether the message **is** the choice: what the service word
matches must be the whole of what they wrote, once a greeting and a politeness
are off. `taxi`, `Taxi!`, `a taxi please`, `I need a taxi`, `hi taxi` are all
answers. `taxi from Kitty` names a service while saying something else, which
is a different function's job and carries on to the agent with every word
intact.

#### A place name is not a service word

The second fault, underneath the first. The books hold **Bourda Market**,
**Andrews Supermarket**, **Asian Restaurant** and **Blue Sky Shopping Mall**.
*"Taxi from Bourda Market, please."* matched **taxi** and **grocery** at once,
counted as ambiguous, and came back as the four-service menu — no taxi, no
pickup, nothing at all. 46 names did this.

So the service is now decided on the words that are **not** a place.
`withoutNamedPlaces` removes any span the reader actually settles to a priced
place or a landmark, and leaves everything else alone, so a sentence it cannot
place is still judged on every word it has.

It never removes the whole message. A single word can be read as a place by
the reader's own fallback — "parcel" was — and taking it all away left nothing
to judge, so a bare "parcel" stopped opening anything.

**After the fix, over the same 1,669 names: 440 of 440 priced places and 1,228
of 1,229 landmarks keep their pickup.** The one that does not is "the new
double happiness chinese restaurant", which still names two services after its
place is removed.

#### Two checks that could not fail

Worth recording, because both were found by sabotage rather than by reading.

The first guard check was written against the literal word `parcel`. Nothing
in the scratch tariff resolves "parcel" to a place, so the guard was never
reached and **removing the guard broke nothing**. It now uses a place the
suite actually holds, and removing the guard fails it.

Separately, a regex elsewhere in the suite had a **literal backspace
character** where `\b` was meant — `/\$ ?800<BS>/` — so it could never match
and the check around it passed whatever happened. Restoring the word boundary
left the check passing, so it had been right all along; it simply had no
teeth. Both came from edits where an escape was eaten before it reached the
file, which is now something to grep for after any generated edit.

---

### A code that knows where it is and asks what you want

Asked for: *a QR code at a location which when scanned allows a client to
select either taxi or delivery* — where the delivery is **collected from the
place the code was scanned at**.

`/r/TAXI/<place>` and `/r/PARCEL/<place>` choose the job on the customer's
behalf. A code on a hotel desk or a shop door cannot — the person holding the
phone might want a car or might want something collected. So there is a third
printed form that says only **where they are**:

```
https://bora-basket-agent.onrender.com/r/HERE/stabroek-market
```

which writes **"I'm at Stabroek Market, please."** and is answered with the
place read back and two taps:

> 📍 You're at **Stabroek Market**.
>
> Do you want a car from here, or something collected from here and delivered?
>
> [ Taxi ] [ Delivery ]

**Both taps mean the same place, and it is where the person is standing.** A
car comes *to* it; a parcel is collected *from* it. Neither is a destination —
a code on a wall is *at* somewhere, and that is the whole of what it knows.
It is the same rule as *a parcel sticker's place is where the parcel is*.

**So each tap becomes the sentence a single-service sticker already writes**,
exactly: `/r/TAXI/<place>` for the car, `/r/PARCEL/<place>` for the collection.
Nothing new reads either one, nothing new prices anything, and the collection
point is written down by the rule a parcel sticker has used since parcel
stickers existed. This code adds a question and no second way of answering it.

Proved for all 1,669 stampable places and not for the one tried by hand: every
taxi tap becomes what `/r/TAXI` writes, every delivery tap becomes what
`/r/PARCEL` writes, and each is then read back as that service.

**Measured before it was built**, over those same 1,669 places: a place-only
sentence was recognised as a printed code **0 times out of 3,338** and chose a
service **0 times**. A scanner standing at a named place met the language
screen, then the five-service menu, and the place the sticker had already
given was thrown away.

**The place rides in the button ids, because there is nothing to write down
yet.** Until they tap, the shop does not know whether this place is a pickup
or an uplift point, and those are different books.

**`Delivery` names no service in this shop's reading of a message** — measured,
not assumed. So that button cannot be driven by its title: *Groceries* is a
word the shop reads, *Supermercado* is not, and a translated title would have
sent a word nothing matched. Both taps carry their meaning in their ids, which
is the lesson of the three dead buttons in `button-ids.ts`.

#### The first version answered a question nobody asked

It read *delivery* as something brought **to** the place. So the delivery tap
priced a delivery to the sticker's own location — through the tariff and the
landmark book, 1,109 places with a figure, 548 refused as taxi fares, 12 with
wards that disagreed on the fee — wrote a delivery zone, and then asked a
*second* question, which shop, because a delivery to somewhere still needs a
shop to come from.

All of it was built, measured, green and pushed before the one-line
correction: *the delivery is to be collected from the place the code is
scanned at.* Then the pricing, the zone, the second screen and six of the ten
new strings deleted, and the tap became four words of existing machinery.

The lesson is not about the code. The question *"which job does the second
button start?"* was asked and answered before any of it was written, and the
answer taken was the one that sounded most like the words rather than the one
the business does: this base's own principle has said since parcels began that
a sticker's place is where the thing **is**. The taxi branch had it right from
the start for exactly that reason, and the delivery branch should have been its
mirror on the first pass.

**Printing one.** `npm run qr -- HERE stabroek market` — and the same script
now prints `TAXI` and `PARCEL` codes with a place, which it never could.
Those three routes had been served since the routes existed with nothing able
to print them: the taxi code on the wall at Stabroek Market was made by hand,
outside the read-back check, which is the one check that matters on something
printed once and put on a wall. A place the books do not hold is refused
rather than printed.

**The printer's refusal is not in the suite.** `qr-print.ts` is a top-level
script that exits, with no seam found for it. It works, and nothing would
catch it breaking.

#### The business is who the parcel is from

Asked for: *for the delivery option in this case, use the business landmark
details as the sender details.*

A tap on **Delivery** writes the collection point down — the rule a parcel
sticker already had. It left the next field blank, and `sender_name` is a
**required** field of `create_parcel_job`, so a blank one is a question: *who
is sending it?*, asked of somebody standing inside the shop whose name is on
the sticker they just scanned. The shop had stopped asking **where** the
parcel was and gone on asking **whose** it was, which is the same fault one
field along.

So a code printed at a business fills both:

| the code is at | sender's name | uplift point |
|---|---|---|
| `Stabroek Market` | Stabroek Market | Stabroek Market |
| `Bourda Market` — two villages | Bourda Market | Bourda Market |
| `Beterverwagting` — a village | *blank, and the model asks* | Beterverwagting |

**Over all 1,669 places a code can be printed for: 1,200 name the business,
431 leave it blank, and 38 write no uplift point at all.** The 431 are
villages, and blank is right there — "Uplift from: Beterverwagting" gives an
associate nobody to ask for at the gate. The 38 are **ambiguous names**, where
`resolveEnd` answers `which` because the country holds two Good Hopes and two
Kingstons: a code printed at one of them writes nothing down and asks which,
of somebody standing in it. That is a separate fault, it predates this change,
and it is not fixed here.

**The book's own spelling, and exact only.** `nameForLandmark` does not reach
by sound, for the same reason `pinForLandmark` does not: `areasForLandmark`
allows a letter of difference per seven, which is right for settling which
village a typed name is in and too loose for filling a field somebody will
read as a fact. A soundalike here would put a stranger's name on a card.
Measured over those 1,669: the book holds **1,229** of them exactly, the other
**440** are tariff villages, **none** is reached only by sound, and the two
kinds cannot overlap, because a landmark may not take a village's name.

**Not the telephone number, which the book has not got.** The associate still
needs somebody to ring at the pickup and the model still asks for it — one
question instead of three.

**Written down and read back.** Filling the field stops the tool refusing and
does nothing about the model asking, so the context line now says the sender
is known too and to read it back with the place. It *is* an assumption: the
sticker says where the parcel is, and whose it is follows only because
somebody printed the code at their gate. A name the customer typed themselves
is never written over — the same guard the address has had since the first
parcel sticker.

**And the card says it once.** The sender *is* the uplift point here, so both
fields hold the same words, and three cards printed them twice: `*Uplift
from:* Stabroek Market, Stabroek Market` on the offer and the details, and the
name again on a line of its own underneath itself on the uplift card.
`addsToTheName` drops an address that only repeats the name, on the **same
words** only — "Stabroek Market, Croal Street" is more than the name and still
prints. The rule was already written a few hundred lines up in `whereItIs`,
about a warning that printed twice: *the first line carries it, and a second
line repeating it does not.*

The desk's own copy in `notifications.ts` still prints both and is left alone:
there the two lines are `Uplift from: ...` and `Sender ... +592...`, each
labelled and the second one carrying the number, so neither is the other
repeated back.

The bare name in the address is what buys the rest. The uplift card looks the
building up in the landmark book off those very words:

> \*Uplift from:\* Stabroek Market
> 📞 +592...
> No pin from them — this is \*Stabroek Market\* itself, on Croal Street:
> https://www.google.com/maps?q=6.809870,-58.167800

An address enriched to "Stabroek Market, Croal Street, Lacytown" would add
nothing that card does not already say, and it would change what the uplift
end **prices** — so it was not written.

**Because a parcel's uplift end is priced off that address, and the address is
wrong far more often than it is right.** `quoteDeliveryPlace` reads the
sender's address through `findZone`. Measured over the 1,186 landmarks the
book can pin, the bare name is:

| the uplift end prices as | out of 1,186 |
|---|---|
| nowhere the tariff knows, so the job is priced from one end only | 782 |
| the village the book says it is in | 181 |
| **a different village** | **223** |

"Agricola Private School" prices from Agricola and the school is in McDoom.
Writing the village in after the name would make that 1,077 right, 64 wrong
and 45 unknown — but it is a repair to **money**, it moves the fare on about a
thousand places, and that is not a change to make quietly. It is written here
and not shipped.

#### Who hands it over, and the number to ring there

Asked for: *use Frank Sage as the name of the sender from Stabroek Market and
tele no. 6497570.*

The business's own name answers one of the two required sender fields and can
never answer the other. `npm run streets` writes the landmark book from
OpenStreetMap, which holds **buildings and not people** — so `sender_phone`
stayed a question asked of whoever was standing at the counter with the
parcel in their hand.

So the shop keeps its own small book of who hands parcels over at the places
it has stuck a code on, **data/uplift-contacts.csv**:

```
place,who,phone
Stabroek Market,Frank Sage,6497570
```

| the code is at | sender's name | number to ring | uplift point |
|---|---|---|---|
| `Stabroek Market` — a row | Frank Sage | +592 649 7570 | Stabroek Market |
| `Bourda Market` — no row | Bourda Market | *the model asks* | Bourda Market |

**The person beats the building where the shop has named one.** "Uplift from:
Frank Sage" with the market on the line beneath it is something an associate
can act on at a gate; "Uplift from: Stabroek Market" names the place he is
already standing in.

**Kept by hand, for the reason data/landmarks-by-hand.csv is**: it is the
shop's own knowledge of its own stickers and no import can produce it.
Changing it needs a push, which is the right cost for a fact that changes when
somebody moves a sticker.

**A row naming a place no book holds is refused, counted and named at boot**,
not skipped in silence. The place is how a row is found, so a typo in it is a
row that never applies — and the sticker it was written for would go on asking
a customer for the name the shop had been told. `findZone` is not used for that
test: it says yes to "Stabrek Market" by matching Stabroek inside it, which is
the kind of yes that hides a typo instead of reporting it.

**Seven digits is a local number and takes the country code.** Two card lines
print a `+` in front of whatever they hold — the job details and the desk's
own copy — so `6497570` kept raw would print as "+6497570", which nothing can
ring. It is stored as `5926497570`, and `sameNumber` compares two numbers by
their ending, so a customer who later types the seven digits still matches.

**And the card reads as a person at a place:**

> \*Uplift from:\* Frank Sage
> Stabroek Market
> 📞 +5926497570
> No pin from them — this is \*Stabroek Market\* itself, on Croal Street:
> https://www.google.com/maps?q=6.809870,-58.167800

The address line prints again here, and that is exactly what `addsToTheName`
is for: it asks whether the address **adds** to the name, not which field it
came from. Frank Sage is not the market, so the market is worth a line; the
market is the market, so it was not.

Nothing in that file is written over what a customer types. Somebody standing
at the stall who says the parcel is from their sister keeps their sister, and
the number they give keeps theirs.

**The exactness of the name is measured on a misspelling and not on a
sticker.** No sticker can tell the two rules apart: of the 1,669 places a code
can be printed for, **not one** is reached only by sound, so that whole path
answers the same whether the lookup is exact or loose. The rule is still worth
holding — `noteParcelUplift` is a named rule and typed words reach it too — so
it is checked on "Adams Pharmacie", which the book reaches by sound and the
name rule refuses.

### An order the restaurant took on its own telephone

How it works here: the customer rings the restaurant, the restaurant cooks it
and books an associate to uplift it. The associate collects the meal **and**
the delivery charge together at the door and hands the meal money back to the
restaurant afterwards. So the associate fronts nothing, and leaves the door
holding money belonging to two different people — which is the whole reason
this is a `UPL` and not an `ORD`. On an `ORD` every penny collected is the
base's; here only the delivery charge is.

Everything the job needs is what a kitchen at seven in the evening can type
without working through a questionnaire — one line, and a second line if it
wants to say what is in the bag:

```
deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown, 4500
2 chicken roti and a soda
```

Read loosely on purpose. The money is whichever field is only digits, the
telephone is whichever holds seven or more of them, and everything left is the
address — so the order of the fields does not matter and a kitchen cannot get
it wrong by putting the price first. Those two are then taken out of the line
by their position and not by their text, so a field that merely reads the same
as the price is not thrown away beside it. (No line is known that this
changes the answer to: a field can only read the same as the money by being
nothing but digits, and digits alone are not a place in the tariff, so such a
line is refused whichever way the fields are picked out. It is the right way
round, not a repaired fault — a check claiming otherwise failed the first time
it ran.) The delivery charge is not negotiated: it comes off the same tariff a
delivery and a taxi are priced from. The meal price is the restaurant's.

**`for Sharon` goes wherever the kitchen puts it** — on the end of the number,
on the end of the price, or on its own as a field. No village is called "for"
anything, so the marker cannot be mistaken for part of an address, and the
name is lifted out *before* the money is looked for, so `4500 for Sharon` is
still a price of 4500. Without a name the associate's card reads **Deliver to:
the customer**, which is no help at a gate with three doors on it. With one it
reads **Deliver to: Sharon**, and the only person who ever sees that name is
the associate carrying the bag.

**The second line is what is in the bag.** A line break needs no marker to
remember and a kitchen pastes an order that way anyway; no second line means
no description, exactly as it was before, so every line that already worked
still works untouched. Without it the card reads **Meal not described** and
the person collecting cannot tell at the counter whether the right order has
been handed over.

One thing a name quietly changes: the message a customer gets back names who
reads the code out, and it picks that wording by comparing the recipient to
the customer on the order. On a `UPL` the customer *is* the restaurant, so
once Sharon's name is on the job she would have been told to give her own code
to Sharon. The line that writes the code now takes a flag saying the reader is
the recipient, and the way in sets it.

**Two messages come back, and the second one is the point.** The kitchen's own
message says what the associate collects and what comes back to the kitchen —
`hands you back the $4,500` — which is the restaurant's arrangement with the
base and none of the customer's business. A kitchen forwards a message by
holding it down, so a block it must not send and a block it must send cannot
be the same message. The base writes the customer's words itself:

> Your order from A Taste of Guyana Roti Shop & Bakery is on its way.
>
> **$5,000** at the door — $4,500 for the food and $500 delivery.
>
> Your delivery code is **4821** — read it to the associate at the door, so
> we know your order reached the right hands.

The figure on it is the base's own arithmetic, the meal the kitchen typed plus
the tariff, because the one thing worse than no price at the door is two
different ones.

**The code goes the way it has always gone**, and the first version of this
block got it backwards — it said the person bringing the food would say the
digits and the customer should ask for them before paying. It is the other way
round, and [chapter 6](#6-delivery-codes) has said so all along: the customer
**holds** the code and reads it out, the associate types what they hear, and
typing it **is** the delivery. No operator message in this shop carries these
digits, because a code the person at the door can read off their own screen
proves nothing. Written backwards it invites a customer to hand five thousand
dollars to whoever says four digits first.

The code is the one already on the job, and it is given to the customer rather
than to the kitchen alone because the customer is the one who has to say it.

---

---

#### The sticker on the kitchen's own wall

Asked for: *"it begins with anyone in the restaurant scanning the code to get
a delivery associate to come and collect the items for delivery to a
customer."*

The job above already did all of that. What could not happen was a **scan**
starting it. Measured over both outlets on file before this was built:

| printed | read back as | recognised as a scan |
|---|---|---|
| `/r/HERE/a-taste-of-guyana` | `''` | no |
| `/r/HERE/our-delivery-service` | `''` | no |

because `placeFromSlug` searched the tariff and the landmark book and never
the shop's own book — the one book that holds a restaurant's name, its pickup
address and its pin. So:

- the restaurant's **own number** scanning its own sticker was answered
  *"Didn't catch an order number"* and then the whole kitchen help text,
  because every message from a registered number goes to the kitchen commands
  and nothing there had heard of a scan;
- a **waiter on his own phone** got *"Please select your language"*, and the
  Delivery tap after it carried no place at all — uplift written `null`,
  sender blank. A man standing in the kitchen was asked where the food was.

Now the shop book is searched too, **last**, and a restaurant is a place a
code can carry. Last on purpose: the tariff prices journeys and the landmark
book places them, so a restaurant that happened to be called Kitty must not
shadow the village of that name — a fare is the thing that would move. A code
for such a restaurant cannot be told apart by name, and the village wins.
`ourOwnWall` is the rule that says so, and it refused `Beterverwagting` and
`Stabroek Market` as "ours" in the checks.

**The two taps mean something else at a kitchen.** A restaurant's wall is not
a hotel desk:

| tap | at Stabroek Market | at a restaurant of ours |
|---|---|---|
| Taxi | `Taxi from Stabroek Market, please.` | `Taxi from <the end the tariff can place>, please.` |
| Delivery | `Parcel to send from Stabroek Market, please.` | `Order from <the kitchen> to collect, please.` |

Delivery is **not** a parcel, and that is money and not wording: a parcel is
paid by its sender at the pickup, while a restaurant's meal is collected with
the delivery charge at the door and the meal money handed back afterwards.

The taxi end is whichever of the address and the name the tariff can actually
place, address first, **and the shop's pin behind both of them**. None of the
three steps is the obvious one. Measured against the real books, which is the
only measurement worth having here — a street places only once `npm run
streets` has filled the street book, so a scratch database and the live one
disagree about half of these:

| | resolves |
|---|---|
| `A Taste of Guyana Roti Shop & Bakery` | unknown |
| `Lot 14 Lamaha Street, Queenstown, Georgetown` | settles in Queenstown Georgetown, $500 |
| `Kingston Fried Hut` | **settles** — it is in the landmark book |
| `Camp Street` | settles with the street book loaded; unknown without it |

So "the address, not the name" is wrong half the time: a shop's address can be
a street nothing has heard of while its name is on the map. Both live shops
resolve through their address — the restaurant to Queenstown Georgetown and
the grocery to Meadow Bank, each priced at $500.

**Then the pin, because the shop book holds one and a sentence cannot carry
it.** When the words place nothing, the pin is the only thing in the book that
still knows where the shop is:

| | resolves |
|---|---|
| `The Blue Building` | unknown, prices nowhere |
| `The Blue Building, Alberttown` | settles in Alberttown, priced |

where Alberttown is what `nearestPlace` answers for that shop's pin. The area
is **appended** rather than used alone, so the street survives for the
associate reading the card; every unplaceable form measured was rescued by it.

**And a pin can answer a place the tariff cannot price**, which is why the
appended form is tried before it is trusted. Measured by sweeping a grid of
pins over the whole country: of the **110** distinct places `nearestPlace` can
answer, **17 are not in the tariff at all** — `no. 53`, `silver hill`,
`st. cuthbert's mission`, `number 45 village` — and appending one fails to
settle in every single case. They are lower case because the gazetteer is
keyed for matching rather than for reading, so an unguarded append would put a
badly spelled place nobody can price in front of a customer, and the sentence
would be worse than the bare words it replaced. The guard was doing this from
the first commit and nothing measured it; a sabotage that removed it failed
nothing, which is how it was found.

**Last, though, and not first.** The pin answers the *nearest* place in the
gazetteer, not the right one: this restaurant's address says Queenstown and
its pin's nearest place is Alberttown, 390 metres off. Words a human wrote
beat a nearest neighbour whenever the tariff can place them, because what
moves is the fare. With no words and no pin the sentence still names the shop,
and the base asks which area — what it does for any end it cannot place, and
no worse than the place-only sticker.

**The tap ends at the kitchen's own one-liner, and never at a second way of
booking.** Tapping Delivery replies with the `deliver ...` line to fill in,
named for that kitchen and saying where the uplift is. The line itself is read
by the one function that has always read it, priced by the one call that prices
a delivery, and writes the one card. A second path to the same job would be two
figures at one gate, which is the fault `delivery-place.ts` exists to prevent.

**The scan buys one command, not the kitchen's keys.** A sticker on a wall can
be photographed by anybody who walks past it, so a phone that tapped Delivery
may send `deliver ...` for that restaurant and nothing else — `pause`, `open`,
`orders`, `sold out <SKU>` and another order's confirmation all stay with the
number the shop registered. The scan is written down with its time and is worth
**12 hours**, about a shift; a restaurant withdrawn since the scan stops
counting, exactly as a browsable one does.

**And the kitchen is told when somebody else's phone books in its name** — a
notice, not a gate. A gate would hold a cooked meal until somebody behind the
counter answered a message, which is how a fare is lost. The notice names the
job, where it is going, the number that sent it and the wall that was scanned.
A gate instead of a notice is one line's difference and has not been asked for.

##### One word, for a kitchen that will not walk to the wall

**Measured before this was written.** A Taste of Guyana's own number sending
`delivery` was answered:

> Didn't catch an order number.

followed by 798 characters of kitchen help. So were `pickup`, `pick-up`, `pick
up` and a bare `deliver` — all five. The restaurant had said, in the plainest
word available, that it has a cooked order needing an associate, and the base
asked for an order number it **cannot have**: the meal was sold over the
restaurant's own telephone and has no number in this shop at all.

It is the same fault the sticker-scan block was written for, arriving by a
different door. A kitchen at seven in the evening is not walking to the wall to
photograph a square when a word would do.

**Now any of these, alone, asks for the job:** `delivery`, `deliver`, `deliver
to`, `pickup`, `pick up`, `pick-up`, `collect`, `collection` — shouted,
padded or with a full stop after it. Eight and not the three that were
reported, because a kitchen that typed any of them and got the help text would
have hit exactly the fault above, and fixing three of eight leaves the same bad
evening waiting for somebody else.

```
A Taste of Guyana ▸ delivery

◂ 🍲 *A Taste of Guyana Roti Shop & Bakery* — an order to collect.

  Send the customer's number and the address, all on one line:

  `deliver 592 600 1234 for Sharon, 12 Lamaha Street, Queenstown`
  `2 chicken roti and a soda`

  Uplift is from Lot 14 Lamaha Street, Queenstown, Georgetown. The
  associate collects the delivery charge at the door. Whatever the
  customer owes you for the food is between you and them.
```

(That is the wording a *waiter* who scanned the wall gets. A kitchen typing the
word on its own number is asked the question instead — see further down.)

**The word opens the ask; it does not book.** A delivery needs the customer's
number and where it is going, and no single word carries either. The alternative is a questionnaire, and the whole reason `deliver
...` is one line is that a kitchen in the evening rush will not work through
one.

**It is answered with the scan's own prompt, not a second wording of it.** Two
promptings of the same line would drift apart, and which one a kitchen saw
would depend on whether it had walked to the wall.

**Only when the word is the whole message.** `deliver 592 600 1234, Kitty,
4500` carries the job and is read where it has always been read. *"No pickup
today"* is a kitchen telling us something, and *"delivery to Kitty please"* is
a sentence — neither is a bare request, and the other kitchen commands
(`orders`, `pause`, `open`, `7 confirm`) are untouched.

The whole round trip, measured end to end: `pick-up`, then the line, gives
`UPL-00059` — **$5,000** at the door, $4,500 for the meal and $500 delivery,
the meal money handed back to the kitchen, and a four-digit code for the
customer to read to the associate.

##### And the answer needs no word in front of it

**Measured.** A kitchen that answered the prompt with the plain line was told:

> No order 592 for A Taste of Guyana Roti Shop & Bakery. Send `orders` to see
> yours.

The base asked for the line, was handed exactly that, and replied about an
order number that **cannot exist** — the bare line fell through to the
order-number reader and the first digits in it looked like one. So the kitchen
had to type `deliver` a second time, at the front of the very thing it had just
been asked for. That is the base not listening to its own question.

```
A Taste of Guyana ▸ delivery
◂ … I need three things: the recipient's *name*, their *telephone
  number*, the *address* … All on one line if you like, name first …

A Taste of Guyana ▸ Sharon, 592 600 1234, 12 Lamaha Street, Queenstown
                    2 chicken roti and a soda

◂ 🍲 *UPL-00059* — delivery to Queenstown Georgetown booked.
```

**The word is put back, not read a second way.** What the line MEANS is read
below by the one function that has always read it. A second reader would be a
second path to the same job — two figures at one gate, the fault
`delivery-place.ts` exists to prevent.

**Both gates, and neither alone.** The base must have asked this kitchen
within the last **30 minutes**, *and* the message must have the shape of the
line: at least two comma fields, one holding seven or more digits, one that is
digits only. The window alone would swallow `pause` and a question. The shape
alone would book a job off *"customer 6001234 says he paid 4500 already"* —
a sentence a kitchen could easily send, which carries both a telephone and a
figure and is not a job. Measured with the window open: `orders`, `help`,
`pause`, `open`, `sold out <SKU>`, `7`, `7 confirm` and `ORD-00007 ready` all
do exactly what they always did.

**Thirty minutes, and the number works at both ends.** A kitchen asked at 7:02
is reading details off a notepad or a call still in progress; four minutes is
normal and twenty is an ordinary evening. But the window is also the only thing
between a stray message and a booked job, so it closes long before the shift
does — the sticker scan's twelve hours would mean a line pasted at eleven
booking a delivery nobody asked for. With the window shut, the same line books
nothing.

**It stays open after a booking,** because the second order of an evening
should cost no more typing than the first. And the prompt says the word can be
left off — but **only to the kitchen's own number**. A waiter who scanned
the wall is read somewhere this window is not, so promising it to them would be
a promise this shop does not keep.

It reuses the store the sticker scan already keeps: a phone that may send
`deliver ...` for this restaurant, written down with its time, void the moment
the restaurant is withdrawn. One timestamp, read short here and long there —
and a waiter's phone and a kitchen's own number are different phones, so the
two readings never meet.

##### The associate's card was back to front

**Reported from the road on UPL-00084.** The card opened with the money and
finished with the address, so the first thing an associate read was the sum to
collect and the last was the one thing they needed first — which kitchen,
which counter.

```
🍲 *New delivery UPL-00059*
Collect *$1,200* at the door
$700 meal back to A Taste of Guyana Roti Shop & Bakery, $500 delivery is yours to hand in

🍲 2 chicken roti and a soda

*Uplift from:* A Taste of Guyana Roti Shop & Bakery, Lot 14 Lamaha Street, Queenstown, Georgetown
*Deliver to:* Sharon, 12 Lamaha Street, Queenstown
```

**It now reads in the order they act in** — go here, ask for this, take it
there, collect this much:

```
🍲 *New delivery UPL-00084*

*Uplift from:* A Taste of Guyana Roti Shop & Bakery,
Lot 14 Lamaha Street, Queenstown, Georgetown
https://www.google.com/maps?q=6.812400,-58.159100
🍲 2 chicken roti and a soda

*Deliver to:* Sharon, 12 Lamaha Street, Queenstown
📞 +5926001234

Collect *$500* at the door as delivery charge.
```

The bag's description sits under the uplift because it is what they say at the
counter, not something they need on the road.

**And the pin sits straight under the address it belongs to.** The offer used
to carry none at all, so somebody deciding whether to take a job could read the
name of a kitchen and not know whether it was two streets away or across the
river. The card they get *after* accepting has always had one, which is too
late to decide by.

**The customer's number is on it, which it never was.** It was on the card
*after* accepting and nowhere before, so an associate deciding whether to take
a job could not see how to reach the door.

**And the kitchen's number can never stand in for it.** On an uplift the
order's own phone is the number that *booked* the job — the restaurant's own —
and the usual fallback chain ends there. A job with no customer number would
have printed the kitchen's digits under the customer's name and sent an
associate to ring the people they had just collected from. It now says so
plainly instead:

```
*Deliver to:* the customer, 14 Light Street, Alberttown
📞 *No number for the door* — ring the restaurant
```

##### And two things on the card they get after accepting

**It said which pin had gone missing — nowhere.** UPL-00084's card carried a
Google Maps link for the pickup and, directly underneath, a warning that there
was no pin. The banner is about the **door**, but nothing on the line said so,
and a card read on a bike at a kitchen counter cannot be expected to work that
out — it reads as the pickup having no pin, which is the one thing on the card
that plainly does have one. The pickup carries a banner of its own further up,
so the two now name themselves apart:

```
⚠️ *NO PIN FOR THE DOOR* — ring before you set off
```

**And the money broke down into nought.** With the meal price no longer asked
for, most uplifts carry none, and the breakdown printed *"$0 goods + $500
delivery"* on every one of them. Nought of something is not a breakdown; it is
a sum that invites the question of where the rest went. It now reads:

```
*Collect $500 cash* from Sharon
all of it the delivery charge
```

**A cooked meal is also food, not goods.** A meal collected from a kitchen was
being called "goods", which is what a crate of groceries is. A job that carries
a price now reads *"$700 food + $500 delivery"*.

**And the restaurant was on it twice, with its number above the customer's.**
UPL-00084's card read *"Pick up: A Taste of Guyana Roti Shop & Bakery"* at the
top and then *"Ordered by: A Taste of Guyana Roti Shop & Bakery"* with its
number in the middle — the same restaurant under two headings, and the first
number an associate's eye reached on a card about delivering to Sharon was the
kitchen they were collecting *from*.

This is the reasoning the card already used for a parcel, where the sender is
the *Uplift from:* block. On an uplift the restaurant that booked the job **is**
the pickup. The test is by name rather than by kind, because what makes it a
repeat is the same party printed twice — and on an ordinary restaurant order
the customer and the outlet are different people, so nothing changes there.

##### "On its way" was a lie for eleven minutes

A phoned-in order used to produce **both** of the customer's messages at the
moment the cook typed the line. So at 7:14pm, with the roti on the counter, no
associate having accepted and nobody on the way, a cook forwarded this:

```
Your order from A Taste of Guyana Roti Shop & Bakery is on its way.
```

If the job then sat unclaimed for eleven minutes, the customer believed
something untrue for eleven minutes — and could not find out otherwise,
because a customer on one of these has never messaged the base in their life.
Every word they get is one the kitchen holds down and forwards.

**The kitchen heard nothing either.** Not when an associate accepted, not when
one arrived, not if nobody took it at all. The cook typed a line, got a
confirmation, and that was the last word from the base about a job they were
standing over.

**It is now four moments.**

**7:14pm — the cook types the line.** The kitchen gets one message, and that
is the whole of its part until an associate takes the job:

```
🍲 Order *UPL-00088*: Delivery booked

Your order to Shawn Jacobs at 12 Lamaha Street, Queenstown has been booked
for delivery. We're now assigning a delivery associate and will let you know
as soon as one is confirmed.

Delivery charge to your customer: *$500*
```

**Written to the restaurant, which is who reads it.** It opened by naming the
shop its own name — *"Your order from A Taste of Guyana Roti Shop & Bakery"* —
a sentence for the customer, not for the cook standing in that kitchen. And it
said where the trip was going in the tariff's words, *"to Queenstown
Georgetown"*, which is the book's label for a band and reads like a region. It
now reads back who it is for and the address they typed, which also shows at a
glance that both came through correctly. A line can carry no name — the
address and number are the required parts — and then the sentence is just the
address.

Where the kitchen gave a meal price, one more line follows — the restaurant's
own money, travelling in somebody else's hand:

```
The associate also collects *$4,500* for the meal and hands it back to you —
*$5,000* in all.
```

The area is the book's own name for it, which is why it reads *Queenstown
Georgetown* and not *Queenstown, Georgetown* — the same string the tariff
priced the trip from.

**There was a second message here, and it is gone.** A block written for the
customer, held down and forwarded by the cook: *"A Taste of Guyana has your
order. $500 at the door for the delivery. I will message you again the moment
it leaves."* Patrice asked whether it was necessary. It was not:

- the only fact in it the customer did not already have was the **charge**,
  and the message above now names that charge to a cook who is on the
  telephone to them as they book it;
- the on-the-way block **repeats the figure in writing** when the food
  actually leaves, minutes later;
- they telephoned the shop, so *"the shop has your order"* told them nothing.

What was left was one forward per order for nothing — and every extra forward
in a busy kitchen makes the forward that **matters** easier to miss. One job,
one forward, and it is the one carrying the code.

## How one of these ends, and the way back in

Three endings were measured on 13 December and all three were written to the
wrong reader.

**Delivered** sent the kitchen a receipt, then *"⭐ +50 points on this
delivery. You have 50 points — 950 to go for $500 off"* about a meal it cooked
for somebody else, then *"How did we do with UPL-00059?"* about a doorstep
nobody there stood at. The receipt belongs to the account that owes the money,
which is the restaurant; the other two belong to a shopper. The points are
still earned and recorded — what a restaurant's points are worth is Patrice's
decision, not this function's — and the consumer's wording is simply not sent
to a business. Nobody is asked to rate what they did not see.

**Returned** reached the kitchen in a sentence written for the person who
ordered the food (*"message us when you are ready"*) by a shop that ordered
nothing, and gave the cook nothing to pass on.

**Cancelled sent nobody anything at all.** A cook on the telephone to a
customer asking where their food was had no word from the base.

And the note under all of it had both halves wrong. Staff were warned
*"⚠️ Customer NOT notified"* about a route that was never direct, and told
*"Customer notified."* when the message had gone to the RESTAURANT — its
receipt, correctly, while the person eating heard nothing from this base at
all. It now says which of them was told, and the walkthrough is where that
was caught: the suite had been green over it.

Both now follow the shape the on-the-way pair established: the fact for the
cook, then a separate block written to the customer for them to forward. A
cancellation is announced ONCE — the notice that calls the kitchen off already
names the reason, which is the useful part, and it carries the request to
forward. Staff also stopped being told *"⚠️ Customer NOT notified"* on these,
which reported a deliberate route as a failure and sent people chasing a
24-hour window that was never the route.

AND THE WAY IN WAS SHUT BY A BASKET LEFT LYING. The forwarded block promises
*"send those four digits to this number and I can tell you where the order
is"*. Typed as the customer, it returned the welcome menu:

```
she types her code 2437
  → Welcome to Our Delivery Service! 👋
    What can we help you with today?
    1. Taxi  2. Grocery shopping  3. Restaurant ordering…
```

The door-code branch was gated on an EMPTY basket, and that number had nine
items added weeks earlier. A basket nobody has touched in an hour is not a
conversation in the middle of anything — but a conversation genuinely in
progress must keep its own meanings, because four digits from somebody adding
to a basket right now are an aisle or a quantity. The suite said so, in a
check that was already there. So the gate asks about RECENCY rather than
emptiness: a shop is in progress if the basket was added to, or the service
picked, within the hour. Anything older is a row in a table.

With it open, the answer also says who is coming — *"On the way to you now —
Associate One · NEW 5678"* — and tells apart the three states it used to tell
as two: a job nobody has taken says so, and a job somebody has accepted no
longer reads *"looking for somebody to bring it now"*. The associate's NUMBER
is deliberately not in it. Handing every customer a private mobile for ever is
a different decision; a name and a vehicle answer the question at the gate
without making it.

AND A DECLINE IS ANSWERED AS A DECLINE. *"I can't take it"* used to fall
through to the job card, which reads as though the base had not understood. On
a job nobody holds it is *"No problem — UPL-00061 stays on offer and I will
keep asking around"*; on a job they hold it is *"still yours — nobody has
taken it off you"* and how to hand it on, because a decline must never read as
the base quietly taking a job away.

## A check that types the command is not a check that the button works

Patrice tapped **Accept** on a telephoned-in delivery and was told
*"UPL-00102 is not yours yet. Tap Accept on the card"* — advice to tap the
button he had just tapped.

The offer sent one Accept for all three kinds of work, carrying the id
`confirm_N`. For a parcel or a taxi that is right: nobody else confirms those,
so the associate's tap IS the confirmation. A delivery a restaurant
telephoned in was confirmed by the kitchen when it was booked, so the tap has
to CLAIM the job — a different move with a different id. Tapping `confirm` on
one of these reached the status gate with a word that cannot be applied to it,
so the answer was the associate help text and the job stayed unclaimed.

**Nobody could ever accept one of these by tapping.** Only by typing
`102 take`.

And 5,547 checks were green over it, because every single one of them TYPES
the command. A typed `take` works. The button was never pressed by anything
but a person on the road.

So there is now a check that reads the id off the card as it was actually
sent, puts it through the same translator a real tap goes through, and asserts
the job becomes theirs. The same lesson as "a check that reads the words is
not a check that they were sent", one layer down: a check that types the
command is not a check that the button carries it.

## The word on the button has to work as a word

Patrice typed what an associate had typed: `accept`. The base answered *"A
delivery associate can mark an order uplifted, delivered, or returned.
Anything else is for the base."* — three moves, none of them the one that job
was waiting for, and no mention of accepting at all. The button in front of
them said **Accept**.

Two faults, one measurement:

* The word was not read. `take`, `take it`, `accept job` and `mine` were; bare
  `accept` was not, nor `accepting`, nor `claim`. The word printed on a button
  is the word people type.
* The dead end recited a list instead of answering. It now names the move that
  exists: *"UPL-00059 is not yours yet. Tap **Accept** on the card, or send
  `59 take`"*, and once the job is theirs, *"Tap **Uplifted** when you have
  it"*.

AND THE FIX OPENED A HOLE THAT WAS ALREADY THERE. The moment `accept` claims a
job, "I can't take it" claims it too. The guard against that was written the
way every pattern in this codebase is written — with a straight apostrophe —
and it failed on the first measurement, because **a telephone keyboard types a
curly one**. `can'?t` does not match `can’t`; they are different characters.

That is a class, and it was not confined to associates:

```
BEFORE: "that’s all" -> false
BEFORE: "that’s it"  -> false
BEFORE: "I’m done"   -> false
```

Every customer on a telephone who typed *"that's all"* was not ending their
shop. They said the one thing the basket waits for and the basket sat there.
Inbound text is straightened before any pattern reads it, and the three forms
all end a shop while *"that's all I need from the fresh produce"* still does
not.

AND THE BOOT CHECK WAS LYING. It starts the real server and waits 30 seconds
for `/health`. Timed cold on this machine: **37.8 seconds**, because the first
boot migrates, reads both books and writes a backup before it answers. It
failed with `exit=null` and printed the tail of a MIGRATION line —
`rs.return_reason` — which reads exactly like a SQL error and is not one. A
check that fails on a slow disk teaches people to ignore it.

**7:17pm — an associate accepts.** Their own card comes back with the next
move on it as a button — **Uplifted** — exactly as an order placed through the
app does.

That button was missing on every one of these ever accepted. The card said
*"Tap Uplifted when you have it"* and gave them nothing to tap: a telephoned-in
delivery is cooked **before** it is booked, so it sits at `pending` and never
passes through the `ready` step an app order goes through, and the associate's
button ladder had no case for `pending` at all. An order still waiting on its
kitchen's Confirm still offers them nothing, because that food is raw.

And the kitchen is told, for the first time ever:

```
🍲 *UPL-00088* — Rider One is coming for it.
+5926001111 · NEW 5678

Have it bagged. I will send you the message for your customer when it
leaves with them.
```

A bag packed when the bike is three minutes away is a bag still hot at the
door. Accepting a job does not move its status — it writes the associate
against it — so this moment passed through nothing that could tell anybody.

**And the restaurant is the only party told.** The offer fans out to everybody
in the band, so when one associate accepts, the obvious thing to add later is
a "taken" notice to the others, or a line to the base. Neither happens, and
neither should: the other associates cannot act on it, and the base in a
kitchen's chat starts a cook wondering what has gone wrong. Measured on a band
of three — Rider 1 accepts, the restaurant hears, the other two hear nothing,
the base hears nothing, the customer hears nothing. The accepting associate
gets their own job card, which is their delivery details rather than an
announcement. There are checks holding all of that in place now.

**7:23pm — the associate taps Uplifted.** Now the forward goes, and now the
words are true:

```
🍲 *UPL-00088* — Rider One has it and is on the way.

Forward the next message to your customer.
```

```
Your order from A Taste of Guyana Roti Shop & Bakery is on its way.

*$500* at the door for the delivery.

Your delivery code is *3925* — read it to the associate at the door, so we
know your order reached the right hands.

Send those four digits to this number and I can tell you where the order is,
or take a better address.
```

The code travels with this one rather than with the booking: it is read out at
the door, so it is worth most arriving shortly before the knock.

**Two things had to be fixed for any of that to happen at all.**

**An associate could not collect a job the kitchen had booked.** Tapping
*Uplifted* was answered *"UPL-00062 is new, not yet confirmed — wait for the
kitchen to mark it ready"* — about an order that same kitchen had booked
minutes earlier, with the food already made. The gate exists so nothing is
collected out of a fryer, which is right for an order placed *through* the
base; on one the kitchen telephoned in there is no kitchen to wait for. It held
the whole job shut, so the customer could never be told it was moving.

**And the kitchen was being addressed as the customer.** On one of these the
order's telephone number *is* the kitchen's, so the status notice arrived as
*"A, your order UPL-00063 is on its way"* — the shop called by the first word
of its own name, as though it were the person waiting for the food — followed
by the code to hand to Shawn. That one message is now held back on an uplift,
where the pair above says the same things in the right voices. The base records
the code as sent when the forward goes, since that message is what carries it.

##### One job, three cards, a number on every one of them

Walking the evening through as a restaurant would read it turned up a card
that sent an associate to a kitchen it would not name a number for.

**The card that comes back on accepting** carried the shop's name and street
and nothing else:

```
✅ *UPL-00060* is yours. Nobody else can take it now.

*Uplift from:* A Taste of Guyana Roti Shop & Bakery, Lot 14 Lamaha Street,
Queenstown, Georgetown

⚠️ *NO PIN FOR THE DOOR* — ring before you set off
```

No number for the shop and no pin for it. Both were sitting on the **details**
card — the one nobody opens unless something has already gone wrong — so an
associate who accepted a job and then could not find the counter had, on the
card in front of them, nothing to ring.

**The offer card was worse.** Where a job had no number for the door it
printed *"📞 No number for the door — ring the restaurant"*, without the
restaurant's number anywhere on it.

All three cards now read the pickup block from **one pair of functions**, so a
number cannot be on one card and missing from the next:

```
*Uplift from:* A Taste of Guyana Roti Shop & Bakery, Lot 14 Lamaha Street,
Queenstown, Georgetown
📞 +5926767471 — the restaurant
Click the link below for the pickup:
https://www.google.com/maps?q=6.812400,-58.159100
```

Each number is labelled by **where it is used** — *the restaurant* at the
counter, *ring at the door* at the other end — because two numbers on one card
is where a wrong call comes from. On a parcel the same block says *the sender*,
and the sender's number is now on the parcel offer card too, which had the
same hole.

##### Both ends of the journey on the card they decide from

Asked for on 13 December: after the restaurant's confirmation, the associates
get the delivery with everything on it — the pickup, the delivery, both pins
where they exist, and one button.

That routine already ran. The card goes out to every associate on duty a
moment after the booking, because the booking does not wait for it — a cook in
the middle of an evening is not held while messages reach a band. What was
missing was the **delivery pin**.

```
🍲 *New delivery UPL-00059*

*Uplift from:* A Taste of Guyana Roti Shop & Bakery,
Lot 14 Lamaha Street, Queenstown, Georgetown
https://www.google.com/maps?q=6.812400,-58.159100
📞 +5926767471 — the restaurant
🍲 2 chicken roti and a soda

*Deliver to:* Shawn Jacobs, 12 Lamaha Street, Queenstown
📞 +5926001234
the blue gate
Click the link below for the delivery address:
https://www.google.com/maps?q=6.809500,-58.156200

Collect a total of *$5,000* from the customer of which $4,500 is for the
meal and $500 is for the delivery charge.
   [ Accept ]
```

**The pickup pin was there and the door pin never was** — not on any offer,
even with a pin sitting on the order. Measured on UPL-00059, where the
customer's own spot and their words for it, *"the blue gate"*, appeared on the
details card and nowhere else. Somebody deciding whether to take a job was
reading a lot number for a house they could have been driven to.

**"Where one was sent" is doing real work**, so it is one function both cards
ask rather than a condition copied twice:

- On an order **for somebody else**, the buyer's own saved pin is not the
  recipient's door. The link appears only where a pin was shared for that door
  during that order.
- A pin that **disagrees with the village the trip was priced for** is the most
  misleading thing a card can carry — confident, tappable and wrong. In its
  place the card says what it actually is and to ring before setting off.

**And that second rule could never fire on one of these.** The check needs the
village the trip was priced in, and the telephoned-in booking never wrote one
down: `delivery_zone` was left empty on every uplift ever booked. So a pin
forty kilometres from Queenstown was printed as the door, with no warning,
because there was nothing to compare it to. The booking stores the band it
priced now.

**The money is one sentence**, in Patrice's words: the total, who it comes
from, and what each part of it is for. It went through two other shapes first —
a labelled pair of lines, then two columns. Columns were dropped because
WhatsApp sets these in a proportional font and collapses runs of spaces, so
they align on no phone and wrap into each other on a narrow one.

**And the card fix of an hour earlier was only half done.** On a job carrying
**no customer number** the offer said *"No number for the door — ring the
restaurant"* and still printed no restaurant number: the kitchen's digits were
being suppressed as a duplicate of a door number that was never printed. The
pickup block is now told what the card prints at the other end, rather than
guessing it, so the number it suppresses is only ever a number already on the
card.

##### And when nobody takes the job

*"Looking for somebody now"* was the last word a kitchen ever heard. Three
faults sat behind that, all of the same family.

**The booking threw away what happened to the offer.** It fired the offer and
discarded the result, so a cook got the same sentence whether it reached the
whole band or **nobody was asked at all** — every associate already carrying
one, or none on duty. A cook cannot tell a job being carried from a job nobody
ever saw. Two different facts now, each one a cook can act on:

```
⏳ *UPL-00088* — every delivery associate is out with one.

It is queued and goes out the moment somebody finishes. Nothing has reached
your customer yet.
```

```
⚠️ *UPL-00088* — nobody could be asked.

No delivery associate is on duty. Ring the base. Nothing has reached your
customer.
```

The offer is still fired without waiting — a cook in the middle of an evening
should not hold while messages go out to a band — so the confirmation goes
back at once and this follows a moment later.

**Being offered is not being accepted.** If the offer goes out and nobody taps
*Accept*, the job sits there. A sweep for exactly this already existed, built
database-backed on purpose so a deploy at 7:30pm cannot silently cancel an
alarm set at 7:21pm — and it told the base, the one party not standing over a
bag of food going cold. Ten minutes on, the kitchen now hears it too:

```
⏳ *UPL-00088* — nobody has taken it yet, 10 minutes on.

I am still asking. Nothing has gone to your customer, so they have not been
told it is coming.

Hold the food back if it will not keep. Send `UPL-00088 cancel` to drop it.
```

Written in what the cook can do rather than what went wrong: hold the food,
ring the customer, or drop it. None of those need the word "stalled". It uses
the sweep's own once-only stamp, so nobody is warned every two minutes.

**And the base was being sent to chase the kitchen for its own telephone
call.** The stall warning read *"A Taste of Guyana Roti Shop & Bakery has not
accepted it. Ring the kitchen — they may not have seen the ticket"* about an
order that same kitchen had booked. The same mistaken assumption as the "A,
your order" message above: the code treating the kitchen as the party being
asked, when on an uplift it is the party asking. It now says what is true —
*"Nobody has taken it. A Taste of Guyana Roti Shop & Bakery has food waiting
— find somebody or ring them"*, or, once somebody has it, *"Taken by Rider
One but not collected yet. Ring them."*

A ticket a kitchen genuinely has not accepted still says to ring them, because
there that is the right move.

What a kitchen should hear when one of these is **delivered** or **cancelled**
is a question of its own, and still open.

##### A card that announced a nameless customer and then named them

UPL-00087's card read *"Deliver to: the customer Shawn Jacobs, 12 Lamaha
Street"*. Those words only ever print when a job carries **no name at all** —
so "Shawn Jacobs" was not the name field. It was sitting in the address,
because the kitchen had written it *after* the number:

```
deliver 592 600 1234, Shawn Jacobs, 12 Lamaha Street, Queenstown
```

and only the field immediately *before* the number was ever read as a name.
**The same fault ran the other way**, too: that field was taken as a name on
nothing but "it has no digits", so `deliver Kitty, 592 600 9876` made a person
called Kitty out of a village in Georgetown.

**The test is now whether the shop's own price book knows the words as a
place.** "Kitty" prices as Georgetown, so a line with Kitty in it goes on
meaning an address, which it always has; "Shawn Jacobs" and "Aunty Pam" price
as nowhere. A street name prices as nowhere as well — "Lamaha Street" is no
more a priceable end on its own than a person is — so a field carrying a
street word stays a place whatever the book says, and whatever is left after
taking the name out has to still price, or the field was part of the address.

Seven line shapes, measured:

| what the kitchen sends | name | address |
|---|---|---|
| `592 600 1234, Shawn Jacobs, 12 Lamaha Street, Queenstown` | Shawn Jacobs | 12 Lamaha Street, Queenstown |
| `Sharon, 592 600 1234, 12 Lamaha Street, Queenstown` | Sharon | 12 Lamaha Street, Queenstown |
| `592 600 1234, Kitty` | — | Kitty |
| `Kitty, 592 600 9876` | — | Kitty |
| `592 600 1234, Lamaha Street, Queenstown` | — | Lamaha Street, Queenstown |
| `3000, Kitty, 592 600 9876` | — | Kitty |
| `592 600 1234, 12 Lamaha Street, Queenstown` | — | 12 Lamaha Street, Queenstown |

**And "the customer" is gone from the offer.** Where there is no name, the
address says enough on its own.

**The destination is never the restaurant.** This was the worse half. With no
recipient on the job, the card an associate gets after accepting fell back to
whoever *placed* the order — and on an uplift that is the kitchen itself, so
the card read *"Deliver to: A Taste of Guyana Roti Shop & Bakery"*. It sent
them to deliver to the counter they had just collected from. Where the orderer
is the pickup there is now no name to fall back to, and the address stands on
the heading itself rather than leaving it bare:

```
*Deliver to:* 12 Lamaha Street, Queenstown
📞 +5926001234
```

**Its number moved up to the counter it belongs to**, because taking the
heading away would otherwise have left no way at all to ring the kitchen. One
party, one number, each labelled by where it is used:

```
*Pick up:* A Taste of Guyana Roti Shop & Bakery
Lot 14 Lamaha Street, Queenstown, Georgetown
📞 +5926767471 — the restaurant
Click the link below for the pickup:
https://www.google.com/maps?q=6.812400,-58.159100

⚠️ *NO PIN FOR THE DOOR* — ring before you set off

*Deliver to:* Sharon
12 Lamaha Street, Queenstown
📞 +5926001234 — ring at the door

*Collect $500 cash* from Sharon
all of it the delivery charge
```

##### Back on the offer card

**"Meal price not given — ask the kitchen before you take it" is gone.** That
was right when a missing price meant the kitchen forgot. No price is asked for
any more, so a missing one means a *delivery-only job* and there is nothing to
ask about — and that line was sending associates to interrogate a busy kitchen
over money nobody is collecting. A job that does carry a price still splits it
two ways, unchanged.

##### No job goes out with nobody to ring

**Measured.** `deliver 12 Lamaha Street Queenstown, 4500` booked **UPL-00061**
with no name and no number on it. The gate asked for the money and the address
and **never for the telephone**, so an associate was sent to a door with nobody
to ring. If that door is locked, or the flat number is wrong, or nobody is in,
the job is dead and a cooked meal is in a bag — and the one person who could
fix it in ten seconds cannot be reached.

It is the field the job least survives without. The address can be corrected by
somebody standing at the door; the price is already agreed with the kitchen; the
number is the only way to the customer at all, and the base cannot message them
first either way — the kitchen forwards that first message — so it has to be
right at the moment of booking rather than asked for afterwards.

**And what is missing is now named, rather than all three demanded again:**

```
▸ deliver 592 600 1234
◂ I have the number *592 600 1234*. I still need the address.

▸ deliver 12 Lamaha Street Queenstown, 4500
◂ I have *12 Lamaha Street Queenstown* and *4500* for the meal. I still
  need the customer's number.
```

A kitchen told *"I need the number, the address and what the meal costs"* has
to work out for itself which one it left out, with a bag going cold on the
counter.

(`deliver 592 600 1234, 12 Lamaha Street Queenstown` is no longer short of
anything, and books — a number and an address is the whole of what this job
needs. The third line above still carries a figure, which is allowed and still
collected; nothing asks for one.)

**A telephone number has a ceiling: seven to fifteen digits.** E.164 stops at
fifteen, so a longer field is a line somebody forgot the commas in. Without the
ceiling, `592 600 1234 12 Lamaha Street Queenstown 4500` as a single field was
read back as *"I have the number \*592 600 1234 12 Lamaha Street Queenstown
4500\*"* — nonsense, said confidently. The shape test that recognises a line
carries the same ceiling, so what is recognised and what is read cannot drift.

##### It asks for what the job needs, by name

The reply to `delivery` used to be one sentence and an example to decode. It now
names the three things and offers both ways of answering:

```
🍲 Good evening to you all at *A Taste of Guyana Roti Shop & Bakery* and
thank you for your business.

I need three things:

  • the recipient's *name*
  • their *telephone number*
  • the *address*

All on one line, name first:
`Sharon, 592 600 1234, 12 Lamaha Street, Queenstown`
```

**One business addressing another.** It greets them by the hour, names their
trading name, and thanks them for the work — and it promises nothing about how
soon somebody will arrive, because on a quiet night there may be nobody on the
road and a promise this shop does not keep is worse than no promise.

**The greeting is spent once a day.** A kitchen on a busy Friday sends the word
eight times, and the full greeting eight times reads like a machine that does
not remember them — a fault this shop already knows from the night it said
*"Good evening, Shawn"* six taps into a booking. Every request after the first
opens short:

```
🍲 Hello again, *A Taste of Guyana Roti Shop & Bakery*.

Who is it for, and what is their address and telephone number?
```

**All three asked at once there**, because a kitchen that has already read the
list today does not need it again. Both kinds of reply are taken: a whole line
answers it in one message and books, and a bare name and number is taken too
with the address asked for after — or the base would be demanding an address
the kitchen had just given it.

Asking and marking are **one call**, because two steps invite a road that
greets and forgets to write it down — and then every request of the evening is
a first one.

**And there are twelve of those too, because that is the line a kitchen sees
most.** The daily greeting shows once; a restaurant sending eight jobs on a
Friday reads the short opening *seven* times in one evening, so monotony bites
harder here than on the greeting:

```
 1  Hello again, *X*.
 2  Hi again, *X*.
 3  Hello once more, *X*.
 4  Hi again, *X* — ready when you are.
 5  Good to hear from you again, *X*.
 6  Hello again, *X* — another one out the door.
 7  Hi once more, *X*.
 8  Hello again, *X*. Keeping busy, I see.
 9  Hi again, *X* — let us keep them moving.
10  Welcome back, *X*.
11  Hi again, *X* — happy to take another.
12  Hello again, *X* — next one, then.
```

**A second counter drives these, and it starts over with each day's greeting**
— so the second job of any evening always opens *"Hello again"* rather than
wherever last night happened to leave the count. Measured over a Friday of
eight jobs: the greeting, then openings one through seven in order; and on the
Saturday the *greeting* moves on to its second wording while the short openings
begin again at the first.

Two were written and thrown out:

- *"Hello again — busy evening."* Any word for the time of day has to come off
  the shop's clock, and this line deliberately carries no hour. At ten in the
  morning it would simply be wrong — a sentence that is right only some of the
  time.
- *"Same again?"* It sounds natural and reads as the same **customer**, when
  the whole point of the question underneath is that this is a different one. A
  kitchen that answered "yes" to it would have told us nothing.

Both are held out by a check, so neither can wander back in.

**Twelve openings, so it is not the same sentence for ever.** Each carries the
three things that have to be there — the hour, the trading name, the thanks —
and what varies is the shape around them:

```
 1  Good evening to you all at *X* and thank you for your business.
 2  Good evening, *X* — and thank you for the business.
 3  Good evening to the team at *X*. Thanks as always for the business.
 4  Good evening *X* — good to hear from you, and thank you for the business.
 5  Good evening to everyone at *X*. We appreciate the business.
 6  Good evening to the kitchen at *X* — thank you for the business.
 7  Good evening *X*, and thank you for trusting us with your deliveries.
 8  Good evening to you all at *X*. Grateful for the business.
 9  Good evening to the good people at *X*, and thanks for the business.
10  Good evening *X*. Thank you for the business — much appreciated.
11  Good evening, *X* — always a pleasure to carry your orders.
12  Good evening, *X* — thank you for choosing us again.
```

They are **written here, not by the model**: the base resolves and the model
only words what the base cannot, and an opening the model invented would be a
different sentence every time — including the times it decided to promise a
driver in five minutes.

They are **rotated by a counter, not picked at random.** Random repeats: a shop
can draw the same opening three days running, which is worse than never varying
it, because it reads as a machine pretending to vary itself. Counting means no
restaurant ever sees the same sentence twice in a row, and that is provable
rather than hopeful. The first of them is the wording that was approved, so a
restaurant's very first greeting is always that one; the thirteenth comes round
to it again.

**The last two claim a history, so they are held back until there is one.**
*"always a pleasure"* and *"choosing us again"* are untrue on a restaurant's
very first request, and a shop that notices gets the impression nobody is
really reading. A restaurant with no job yet booked is read the other ten.

**The hour turns at noon and at five, on the shop's clock and not the
server's.** Guyana runs four hours behind UTC, so in UTC the date turns over at
eight in the evening here: a greeting worked out that way would wish a kitchen
good morning in the middle of the dinner rush, and the once-a-day marker would
reset mid-evening and greet them afresh. Measured: 01:00 UTC on the 13th is
still the 12th at the shop, and still *"Good evening"*. The model is told which
greeting the hour calls for from **the same boundaries**, because two copies of
noon and five o'clock would drift — and the day they drifted, one half of this
shop would say good afternoon at ten past five while the other said good
evening.

**One at a time, for a kitchen that does not know the line:**

```
▸ Sharon 592 600 1234
◂ Got it — *Sharon*, *5926001234*.   Where is it going?
◂ Put what is in the bag on a second line if you like — the associate has
  nothing to ask for at the door without it.

▸ 12 Lamaha Street, Queenstown
  2 chicken roti and a soda
◂ 🍲 *UPL-00063* — delivery to Queenstown Georgetown booked.
◂ The associate collects *$500* at the door for the delivery. Whatever the
  customer owes you for the food is between you and them.
```

The number and the name are asked for together because they are one person, so
nobody answers two questions about Sharon. The address is the last thing asked,
so answering it books the job — and that is where the bag comes in.

**The meal cost is not asked for at all.** This is a *delivery* job: the
associate collects the bag, takes it to the door, and the delivery charge is
what they collect for doing it. Whatever the customer owes the kitchen for the
food is the kitchen's own arrangement with them, and the base says so in as
many words rather than leaving a restaurant to wonder.

**A line that carries a price anyway still works**, because a kitchen that
already knows the longer form must not find it broken. Give a figure and the
associate collects the meal and the delivery together and hands the meal money
back, exactly as before. Nothing asks for it; everything still takes it.

Two things had to be taught apart once the figure stopped being required, and
both were measured:

- **A telephone number is never the money.** With no price on the line,
  `deliver 5926001234, 12 Lamaha Street, Queenstown` had the money scan — which
  reads from the end — claim the bare number itself, and the kitchen was told
  *"I have \*12 Lamaha Street, Queenstown\* and \*5926001234\* for the meal"*. It
  never showed before because a line always ended in a real price, which the
  scan reached first. A meal of seven figures is not a meal, so six digits is
  the ceiling on the money and the floor under the telephone.
- **A lot number is not a meal price.** `deliver 592 600 1234, 14, Queenstown`
  would have put $14 of food on the job and sent somebody to collect it at the
  door. No restaurant delivery in this country costs a hundred dollars, so
  below that the field is not money — and it stays in the *address*, because
  `14` is plainly the number of the house. That is decided where the field is
  chosen, not where the figure is converted: a field rejected further down
  would be dropped from the line altogether.

Nothing in the asking prices anything. The draft is filled in, the line is
written out of it, and the reader that has always read that line reads it — so
there is one path to this job and one figure at its gate.

**A name written in front of the number is a name.** Asked for the recipient's
name, number and address the way anybody would list them — `deliver Sharon, 592
600 1234, 12 Lamaha Street Queenstown, 4500` — the base used to answer *"I
cannot price a delivery to \*Sharon, 12 Lamaha Street Queenstown\*"*. The reader
tells the fields apart by shape: the money is digits only, the telephone has
seven to fifteen digits, and everything left over is the address. So a name on
its own joined the street and the job died on a place that does not exist.
`592 600 1234 for Sharon` worked and nothing else did, and nobody would guess
it.

**The rule is deliberately narrow**, in three ways:

- only the field *immediately before* the number, and only with no digits in
  it — so `deliver 592 600 1234, Lamaha Street, Queenstown, 4500` keeps both
  those fields as the address, exactly as it always did;
- never from *after* the number, because `deliver 592 600 1234, Kitty, 4500`
  has always meant an address of Kitty;
- and **never at the address's expense.** The suite caught this one:
  `deliver 3000, Kitty, 592 600 9876` is a line this shop has always taken, and
  there the telephone comes *last*, so Kitty sits in front of it and was read
  as the name — leaving the job with no address at all. The address is what
  the job cannot do without; a name is a courtesy.

**A command beats an open question every time.** A kitchen half way through a
booking that types `pause` means `pause`, and the same for `orders`, `help` and
`7 confirm`. Only a message nothing else claimed is read as an answer. One
ambiguity is left on purpose: `4500` is both a plausible order number and the
answer to *"what does the meal cost?"*, and the base has just asked the
question — so while it is open, the figure is the price. An order is reached
with something to do to it, and the ambiguity lasts exactly one message,
because answering closes the question.

**`cancel` drops a half-finished one**, and asking again wipes whatever was
half-written — or the next number a kitchen sends would be collected against
last night's address.

**And anything without a number in it gets the question again.** `thanks` used
to fall through to *"Didn't catch an order number"* and 798 characters of help,
which is a non-sequitur to a question the base had just asked itself. It now
hears *"I did not catch a number in that. Who is it for, and what is their
number?"*

#### The code on the table, which gets a patron a car and nothing else

The sticker above is behind the counter, for staff with a telephone order. A
**patron** has a different code and it does one thing: a car, when they are
ready to leave. No question, no second tap.

It is a separate code on purpose. The two-tap code offers `[Taxi] [Delivery]`,
and at a restaurant the Delivery tap opens the **kitchen's own booking form** —
where whoever types the line sets the **meal price**. A diner who tapped it
could book a $4,500 meal at $500 and the restaurant would read about it in a
notice that arrived after the associate had gone. A code that offers one
service offers no way in.

**What is in the printed square**

```
https://bora-basket-agent.onrender.com/r/TAXI/a-taste-of-guyana-roti-shop-and-bakery/6.8124,-58.1591
```

The restaurant's **name** and its **coordinates**, both of them. Version 6, 41
modules across, read back through the decoder before it is written.

**The coordinates are in the square and not in the sentence**

The first build put them in brackets after the name — *"I am at A Taste of
Guyana Roti Shop & Bakery (6.8124, −58.1591)"* — because the message is the
only channel from a sticker to the base. It reads like a machine talking. A
patron should not be sending a figure neither end needs to look at, and the
shop's own fault list already has a line about putting a raw coordinate in
front of a customer.

So the numbers stay in the printed square and do two jobs without appearing in
the words:

1. **At scan time**, the redirect reads them to name the ward when no book can
   place the printed words.
2. **At the other end**, a restaurant on file has its exact door pin read back
   out of the shop's own book.

They still matter, because the name alone **places nothing**. Measured over the
one restaurant on file:

| the pickup, written as | → Kitty | → Beterverwagting | → Diamond |
|---|---|---|---|
| `A Taste of Guyana Roti Shop & Bakery` | unknown | unknown | unknown |
| `Lot 14 Lamaha Street, Queenstown` | $500 | $1,200 | $1,800 |
| `Alberttown` — from the coordinates | $500 | $1,200 | $1,800 |

The restaurant's **name prices nowhere, in any book**. The taxi sticker that
could already be printed wrote `Taxi from A Taste of Guyana Roti Shop &
Bakery, please.` and left a patron standing *inside* the restaurant being asked
which area they were in. The pin settles to Alberttown, 390 m away, and prices
every trip the tariff prices.

**What a scan sends**

```
patron ▸ "I am at A Taste of Guyana Roti Shop & Bakery, I require a taxi please."

📍 You're at *A Taste of Guyana Roti Shop & Bakery*.
🚕 A car from here, then.

And where are you going?
```

Seventy characters, inside the 140 a generated code allows. The read-back is
the **name on the sign**, because that is where they are standing. The fare
comes off the ward the pin falls in, through the same `priceableEnd` call that
prices every other end in the shop — so the two can never disagree.

**A location no book holds carries its ward instead.** The redirect looks the
printed words up on every scan: one of our own shops, or a place a book names,
goes through as itself; anything else gets the ward its coordinates fall in
appended, because the ward is the only part the tariff can price.

```
/r/TAXI/mikes-corner-kiosk/6.8155,-58.1399
  ▸ "I am at Mikes Corner Kiosk, Newtown, I require a taxi please."
```

Those have **no exact door pin** — it used to ride in the sentence and does
not any more. The driver gets the building by name and the ward prices the
trip, which is how every pickup worked before pins existed. A restaurant on
file loses nothing, because its pin was never in the message's gift: the book
has held it all along.

**The slate carries both** — `A Taste of Guyana Roti Shop & Bakery,
Alberttown`. The chauffeur is told to look for the building; the tariff reads
the ward out of the same words, because it matches on whole words and the
longest match wins. Checked: that phrase prices identically to the bare ward.

**And the door is pinned, so the one question nobody asks is where they are.**
The shop's book holds this restaurant's pin, which is a better answer than the
pickup-spot question asks for, so that question does not go up. Their next
message is the destination and it lands in the destination's slot.

```
patron ▸ "Diamond"

*Diamond* — got it. If you know the exact spot, send it on the map and the
chauffeur will take you right there.
```

##### The words are decided on every scan, not when the sticker is printed

This is what the coordinates buy. A restaurant in the shop's book today may be
out of it next year, and a sticker is printed once — nobody goes back for it. So
the redirect asks the books on **every scan**, and the day the books stop naming
a place, its existing sticker starts sending the ward instead. Nothing is
reprinted.

It also means a code can be printed for a place no book has ever held: a kiosk,
a yard, a restaurant opening on Monday.

**A coordinate goes wrong two ways and the box catches both, in the address.** A
swapped pair puts the latitude at −58, in the Southern Ocean. A dropped minus
puts the longitude at +58, in the Java Sea. This is not hypothetical: the shop's
own pickup parser, handed the first draft of this sentence, read the pickup as
`A Taste of Guyana Roti Shop & Bakery (6.8124, 58.1591), I require a taxi` —
**with the minus gone**. Either hazard falls outside the box, is refused, and is
logged; a scan carrying one falls back to the plain taxi sentence rather than
inventing a pickup.

A pin beyond the shop's own 8 km tolerance appends nothing. Past that the
nearest village is not where somebody is, it is merely the closest the tariff
comes, and a fare built on it would be invented — so those go to the driver to
agree, as they always have.

**The sentence is now recognised by its place, not by a number in it.** Same
tightness as every other printed form: it has to be one of our own shops, a
place a book names, or a phrase the tariff reads a place out of. *"I am at my
cousin house, I require a taxi please."* is a customer talking, and a customer
talking still gets asked which area they mean.

##### Printing one

```
npm run qr -- PATRON TOG
```

Name and pin both read out of the shop's own book, because a person copying six
decimal places off a screen is the step worth removing. For a location the books
have never held:

```
npm run qr -- TAXI mikes corner kiosk --at 6.8155,-58.1399
```

**Only a taxi code carries a coordinate**, and that guard was wrong first time.
It read "not a service code" — and `PARCEL` *is* a service code, so
`PARCEL <place> --at <pin>` printed a square holding a parcel path under the
words *"I require a taxi please."* The redirect reads the pin only for `TAXI`,
so that sticker would have written the parcel sentence: a printed code saying
one thing and doing another, which is the one fault a sticker cannot be called
back for.

##### Two faults found on the way, neither of them in the new code

**The pin was wiped by the service change.** `setService` clears the pin draft
on a real change, deliberately — "what they were doing before does not furnish
what they are doing now". The first draft pinned the door and *then* set the
service, so the pickup read back `null` and the patron would have been asked for
a location the shop was already holding. The service goes first.

**`npm run qr -- TOG` printed every restaurant.** The flag parser read
`a !== args[baseAt + 1]`, and `indexOf` returns −1 when the flag is absent — so
`args[0]`, the first positional argument, was compared against and dropped. It
only ever looked right because the shop always passes `--base`. Flags are now
taken by position.

##### One check was passing on its neighbour

Thirteen sabotages were run against this, one at a time, each restored before
the next. Twelve drew blood. The one that did not made the redirect read a
coordinate for **any** service — so a parcel code carrying a pin would have
been answered as a taxi — and the check meant to catch it read
`service === 'TAXI' && spot` anywhere in the file. That phrase appears twice:
once in the guard and once in the warning logged two lines below it. Removing
the guard left the check passing on the log line. It now reads the assignment
itself, and the sabotage fails it.

Counts, after that repair: the slate dropping the building 4, the Guyana box
accepting anything 3, the pin filed before the service 2, a coordinate
travelling with a space in it 2, and one each for the other nine.

##### And the suite grew sideways

Adding these checks to `src/smoke.ts` put that file past a limit of the type
checker's — *"the containing function or module body is too large for control
flow analysis"*. Past it TypeScript stops inferring inside the module and every
unannotated parameter in 27,000 lines becomes an implicit `any`: sixty-odd
errors, none about anything that had changed. So this section's checks live in
`src/checks/patron-taxi.ts` and the suite calls them in one line, passing
`section` and `check` in — two copies of `check` would be two tallies, and the
suite would report a number that was not the number.

#### No kitchen is asked to cook what it already cooked

Pre-existing, and found by the scan above. An uplift left
`outlet_notified_at` empty, so it sat in `ordersAwaitingTicket` and the next
message from the restaurant flushed a ticket at it:

```
👨‍🍳 *Order UPL-00001* — please prepare
Food total $0
Tap *Confirm* to accept, then *UPL-00001 ready* when the food is up
```

— for a meal the kitchen had cooked off its own telephone call and sent an
associate for. The figure is `$0` because an uplift has no basket: nothing was
ordered through this shop, which is the whole shape of the job. It had never
been seen because nothing had ever messaged a kitchen straight after one of
these was booked, and a scan is exactly that. The job is now written down as
already notified, because the kitchen is who booked it.

---

### The code is the customer's way in

A customer who ordered over the restaurant's telephone **has never written to
the base**. WhatsApp refuses a business-initiated message to a number that has
never written in, and no template can carry a code generated seconds ago — so
the base cannot open that conversation either. The four digits the kitchen
forwarded were the only thing the customer held, and they opened nothing. They
could not ask where the food was, correct the address the kitchen typed off a
telephone call, or say which gate.

**Four digits typed in by the customer is a message the customer started.** It
is free, it needs no template and no approval, and it opens the twenty-four
hours in which the base may answer at all. The code was already in their hands.
It simply was not a door.

```
customer ▸ "4821"

✅ *UPL-00003* — your order from A Taste of Guyana Roti Shop & Bakery.

*$5,000* at the door — $4,500 for the food and $500 delivery.

Looking for somebody to bring it now.

I have the address as *12 Lamaha Street, Queenstown*.

Your delivery code is *4821* — read it to the delivery associate at the
door, so we know your order reached the right hands.

                                                      [ Send location ]
```

**The digits are not the proof — the number is.** Four digits are guessable,
which is exactly why a wrong code attempt tells an associate nothing about
somebody else's order (see [chapter 6](#6-delivery-codes)). So this answers only
when the code belongs to an order **already addressed to the phone it came
from**, which is the same scope an order number has always been kept to. The
same digits from any other number reach nothing, and are not told whether such
an order exists.

It is matched on the order's *contact* number rather than the number that
booked it, and that is the whole use of it: a restaurant's phoned-in order is
booked by the **kitchen**, so the order's own number is the kitchen's. The same
is true of every order a buyer places for somebody else — the case chapter 6
already describes, where the buyer is the only route to the recipient. Those
recipients are precisely the people with no way in.

**Three things close the door again.** A delivered, cancelled or returned order
is nobody's way in — re-answering a finished order makes the shop look confused
about its own delivery. A conversation already in flight keeps its own meanings
for numbers, so the way in is open only when no service is chosen and the cart
is empty: somebody halfway through an order is quoting an aisle or a quantity.
And no language screen goes up in front of it, for the same reason a scan skips
one — a screen between somebody and their own order is the screen doing the
opposite of its job.

### The kitchen was being asked for the area it had already sent

`12 Lamaha Street, Queenstown` names its area on the end exactly as the help
text asks for it. The reply was:

> I cannot price a delivery to *12 Lamaha Street, Queenstown* — I do not know
> which area that is in. Send it again with the area on the end, like
> `, Queenstown`.

The kitchen sends it again. **It goes round forever, with the food in the
window.**

The tariff's own name for the place is `Queenstown Georgetown`, and every pass
in `lookupZone` wanted the tariff's *full* name somewhere in the address. A
bare `Queenstown` was never unknown — it is a *question*, because Queenstown
Corentyne is a $17,400 taxi fare 58 km the other way, and the matcher already
knows how to ask it. The street number in front was **losing the question**,
which is the worse of the two faults: a question can be asked, and nothing
whatever can be done with `unknown`.

So a last pass reads a tariff name that is only *part* of what the tariff
calls the place, named inside a longer address. It is reached only where the
answer would otherwise be `unknown`, after the squeezed-together pass has also
given up, so it can turn nothing into an answer or into a question and can
never change an answer that already existed.

**Getting the window right took three measurements, and the suite caught two
of them.** Reading only that a span appears *somewhere* in a tariff name
answered `Canal 2` with **Canal Number One** and `Belle West` with **Belle
Vue**. A different canal is a different place. Then reading only that the
leftover words say *where* answered `Friends` with **Two Friends** and `Hope`
with **New Hope**.

What separates `Queenstown` from those is not length and not spelling. It is
what the tariff **added**: `Queenstown Georgetown` is a village the tariff
qualified by the band it stands in, and nobody writes the band, while `Canal
Number One` is a village whose name is three words long and `Two Friends` is a
village that merely ends with a word somebody wrote. The tariff appends where
a place is and never prefixes it. So the span has to be a **prefix** of the
tariff's name, and everything after it has to be geography — read off the
tariff's own band and corridor columns, so a tariff that is repriced reprices
this with it.

And a namesake the tariff did *not* merely qualify makes the span a question
rather than an answer. `Hope` is Hope East Coast — the tariff's Hope with its
band on it — and it is also Hope Lowlands, Better Hope and Good Hope, which
are their own names. Answering Hope East Coast on the strength of being the
only qualified one would send a car to one village out of four with nothing on
the screen to say so.

| | before | after |
|---|---|---|
| A door number in front leaves the answer alone, over the 37 names a car must ask about | **0** | **20** |
| Places a bag can reach, priced from a kitchen-shaped address | 208 of 208 | 208 of 208 |
| Names a car must ask about that a **bag** can settle by itself | **0** | **10 of 37** |

Eighteen of them when this was written. Repairing the short forms — the
section below — moved two more, `Golden Grove East` among them, which is why
the figure is twenty.

The seventeen that still move are worth naming rather than engineering away.
Every one is a *fragment* of a compound name and not a village: `Mon` out of
Mon Repos, `Goed` out of Goed Fortuin, `La` out of La Penitence, `Meer` out
of Meer Zorg, `One` and `Two` out of Canal Number One and Canal Number Two.
A bare one of those is answered by the whole-string pass; the same letters
*inside* an address are refused, because the span has to be the village and
`Mon` is not one.

**And all seventeen fail safe**, which is the half of this worth being wrong
on: sixteen name nowhere behind a door number, and `Cane` asks about Crane.
Not one of them quotes a fare.

---

### The short form is what people say, and it went somewhere else

A door number in front of a name was measured over the 440 tariff names and
moved exactly one answer. The fault was nowhere near that number, because the
tariff spells a place `Java West Coast` and a person says **Java**.

Measured over the 60 short forms the tariff qualifies — a name with nothing
but where-words after it — each asked alone and again behind a door number:

| | before | after |
|---|---|---|
| short forms sent to a **different village** by a door number | **14 of 60** | **0** |
| short forms whose answer a door number does not change | 43 | **57** |

The fourteen, and what they cost:

| said behind a door number | went to | fare | the tariff's answer |
|---|---|---|---|
| `hope west coast` | Hope **East** Coast | $2,800 | $7,100 |
| `bush lot west` | Bush Lot **Farm** | $13,600 | $8,300 |
| `zeelugt west` | Zeelugt | $4,200 | $9,500 |
| `belle vue west` | Belle Vue | $3,500 | $7,400 |
| `java` | **Jappa**, another county | $14,700 | a question |
| `golden grove` | Grove | $2,000 | a question |
| `rising sun new amsterdam` | New Amsterdam | $11,100 | $11,700 |

Wrong coast, wrong county, fares out by 64% in both directions, every one
settled silently with a car on the way.

**The ranking was not the problem.** It already prefers the name that reads
more of the address. The problem was that a qualified name can only be
*gathered* from a window as long as itself: `Belle Vue West Coast Berbice` is
five words and `12 belle vue west` is four, so the only candidate ever
collected was the two-word `Belle Vue` — a different village. The right answer
was never in the running.

**`namedInside` had read short forms correctly since they were first
repaired.** It ran only where nothing at all was found, so a near spelling of
some other village — `Jappa` for `Java`, one letter on the sound — was enough
to keep it from ever being asked. The repair is to let it overrule, on two
grounds and no others:

- it read **more** of the address than the gathering did, or
- it read **the same** amount without bending a spelling to do it.

Where the gathering holds an exact name of the same length, the gathering
stands. There is a village called `Belladrum` and another called `Belladrum
Canje`, and `12 ... belladrum` means the first — which is what the bare word
answers too, and agreeing with the bare word is the whole rule of this
section.

**Three still move**, and all three are where-words with no village in them:
`east`, `new` and `west`. Behind a door number they name nowhere; on their own
they return a list of wards. Both answers are safe and neither is a fare.

Two wrong turns on the way, both caught by measuring rather than by reading:

- Gathering the qualified name as a candidate alongside the short one fixed
  all fourteen and broke six others — `belladrum` began asking where it used
  to answer, and `adventure` answering where it used to ask — because the new
  branch ran *before* the namesake rule and hid it.
- Gathering every namesake too fixed those and broke nine more, because the
  `keep` that collects candidates does not weigh word counts: a one-word
  namesake overwrote a three-word match, and `hope west coast` became a
  four-way question.

The version that shipped touches no candidate at all. It lets an existing rule
be consulted, and the only new code is the span it reports.

---

### A name a car must ask about is often settled for a bag

The other half of the same repair, and it is a different question wearing the
same clothes. `Queenstown` is two places and a passenger standing in one of
them is owed the choice. A *parcel* is not: only one of the two can take a
delivery at all, because Berbice went into the tariff as taxi fares only.
**The question was being decided before anybody had said what was
travelling.**

Ten of the thirty-seven names the tariff calls ambiguous have exactly one
meaning a delivery could use — Queenstown, Providence, Hermitage, Resource,
Sisters, Union, Union West, Sans Souci West, Voorburg, Java. Three of those
are rows this manual's own split audit lists as **live mispricings**.

Exactly one, never the cheapest of several: the name goes on the card and an
associate drives to it, so two places a bag could reach is still a question
even when the two cost the same.

**And the narrowing must not read a list that has already been cut.**
`findZone` shortens its candidates to four, because four buttons fit on a
telephone. The first version of this narrowed that shortened list — so a name
with five meanings, four of them shown and one of those deliverable, was
answered confidently from a list cut for a screen. Two of the ten moved when
the cut was taken out, which is two fares. The cut now happens once, on the
way out of `findZone`, after everything that decides anything has seen the
whole list.

**And it happens in one place.** `priceDelivery` in `delivery-place.ts` is the
only thing that decides whether a place can take a delivery and what that
costs — the customer's quote, the settlement and the restaurant's own
`deliver` line all come through it. The `deliver` command was doing its own
`findZone`, which is a second pricing path, and a kitchen arguing about a
figure at a gate is how anybody would have found out.

It answers with a **reason** rather than with null, and that is not
decoration. The three ways a place can fail are three different sentences to
the person waiting:

| | What the kitchen is told |
|---|---|
| more than one place a bag can reach | *"there is more than one place I deliver to by that name"*, with the names listed |
| a real place, priced for a car only | *"Moleson Creek is in the tariff as a taxi fare rather than a delivery"* |
| the tariff has never heard of it | *"I do not know which area that is in"* — the original message, now only where it is true |

A caller holding only `null` has to say "I cannot place that", which is the
one answer that loses the fare.

## 5. What a customer sees

### Languages

English, Spanish, Portuguese and Chinese, kept for the whole order —
including the menu. **Staff, associates and kitchens always work in English.**

**The shop's words to a driver or a kitchen are always English. The
customer's own words are translated for them and kept.** A doorstep note and
a note to the kitchen are the two things on a staff card the customer wrote
themselves, and they used to arrive exactly as typed — which left a driver
holding *Ligue quando chegar* and a cook holding *sou alérgica a amendoim*:

```
📝 *Note:*
No onion, I'm allergic to peanuts.
_(sem cebola, sou alérgica a amendoim)_
```

Both lines, always. The English is what gets acted on; the customer's own
words underneath are what is certainly right, to show somebody or read down
the telephone when the English reads oddly. **The original is never replaced.**

Translated once, when the order is dispatched — a path that is already
talking to WhatsApp, so no customer waits on it — and written down, so a
re-sent card costs nothing. If there is no API key, no network, or the model
is slow, the card goes out with the customer's own words alone, exactly as
before.

**Never an address.** `Lot 8 BV` is not a sentence, and a place name
translated is a driver sent somewhere else.

A kitchen note is a separate field from a doorstep note because they are read
by different people in different buildings: a kitchen is shown no address and
no telephone number, so *"no onion"* never reached it and *"blue gate"* would
be noise if it did. Where the menu offers the choice properly — size, side,
how it is cooked — that is an item option and not a note.

**The first screen anybody sees is the language, asked in all three.** Before
the service menu and before the model, because a customer who cannot read the
question cannot answer it:

```
👋 *Welcome to Next Minute Delivery.*
Please select your language.

👋 *Bienvenido a Next Minute Delivery.*
Por favor, elija su idioma.

👋 *Bem-vindo a Next Minute Delivery.*
Escolha o seu idioma, por favor.

   [ English ]   [ Español ]   [ Português ]
```

The tap sets the language and the service menu follows in it immediately —
*Bem-vindo*, `1. Táxi`, *Responda com o número*.

**It keeps coming back until it is answered.** A customer who types past it
has chosen nothing, and everything the shop says after that is a guess at
what they read — so the screen is the answer to their second message too,
and their third. The choice is kept against the number, and unlike the
service menu it does not come back once it is made, however cold the
conversation goes.

**It never starts for a customer the shop already has.** Three things decide
it: nobody has answered it from this number, and either this is the first
message that number has ever sent or the screen has been put to them before,
and there is no job of theirs on the books. The question begins on a
stranger's first message and on nobody else's — otherwise every customer on
the books would be stopped for a language screen on their next message, some
of them midway through booking a car, and somebody whose number a dispatcher
wrote down would be greeted as a stranger while their parcel was on a van.

**The answer can be written as well as tapped.** `English`, `Español`,
`Português`, `中文` and the ordinary spellings of each — on their own, as the
whole message. Needed because the screen now repeats: somebody whose WhatsApp
will not draw buttons would otherwise meet it for ever. Read only while the
question is open, so `english` from a customer long past it is just a word.

**Typing `language`, `idioma`, `língua` or `语言` brings it back**, from
anywhere. That is the way out for somebody who taps the wrong button and
cannot read a word of what comes next.

**Chinese has no button on purpose.** WhatsApp allows three; the shop speaks
four. The fourth is the one whose speakers can declare it without help —
anybody who writes a single Chinese character is switched to Chinese by
detection, which is a surer signal than a tap. Detection still runs for all
four, and still only ever sets a language, never clears one: `ok` and a
thumbs up give nothing away. What it cannot do is override a CHOICE, which is
the difference between the two records the shop keeps.

**And what they ASK for is read in all four, not just English.** A customer
does not have to use the numbered menu: a sentence that plainly names one
service goes straight to it. That reader knew English only, and the near-miss
was the unkind part — `taxi` worked and `táxi` did not, so an accent was the
difference between being understood and being handed a list. Chinese had no
chance at all, for a reason that looked like nothing: a word boundary in code
is defined against the English alphabet, so the pattern for 出租车 would have
matched nothing, for ever, without once complaining.

| They write | They get |
|---|---|
| `quiero un coche` / `quero um carro` / `叫车` | the taxi flow |
| `al supermercado` / `mercearia` / `买菜` | the shop's aisles |
| `quiero comida` / `quero almoço` / `外卖` | the kitchens |
| `enviar un paquete` / `uma encomenda` / `寄快递` | a parcel |
| `necesito ayuda` / `preciso de ajuda` / `我需要帮助` | a person |

**The carrot is why every name in the books is swept through it.** This shop
sells carrots, and `car` sits inside the word — and so does the Spanish and
Portuguese `carro`. Without a boundary a shopping list would be read as
somebody wanting a ride. So all 440 priced villages, all 1,229 landmarks and
every product and dish are put through the reader on every run, and the
figures are held: one village (*New Market*) and 47 landmarks name a service,
which they did before the three languages went in and must not grow because
of them. Not one product does.

**`auto` was measured and left out.** It read car washes and spares shops in
the landmark book as somebody wanting a ride.

### A place is not a request

**47 landmarks and one village were being read as a service, and are not any
more.** A name is allowed to contain a service word — Bourda Market is a
market, Kamboat Restaurant is a restaurant, and *E and M Car Wash* has a car
in it. Somebody whose first message is nothing but one of those names has told
the shop WHERE THEY ARE, most often so a car can come and get them, and the
word inside the name was being taken for what they wanted:

| They wrote | They used to get | They get now |
|---|---|---|
| `Bourda Market` | the grocery aisles | the menu, with the name read back |
| `Kamboat Restaurant` | a kitchen's menu | the menu, with the name read back |
| `E and M Car Wash` | the taxi service | the menu, with the name read back |
| `New Market` (a village) | the grocery aisles | the menu, with the name read back |

**The fix is that a known name is taken out of the message before the service
is read**, which is what the shop already did for a place standing where a
trip end stands — after *from* or *to*. That reached most of them and not a
bare name standing alone. Now `taxi to Bourda Market` still books a car,
`Bourda Market taxi` does too, `lunch from Kamboat Restaurant` still opens
that kitchen, and `Bourda Market` on its own chooses nothing.

**Only names of two words or more.** A name that is nothing but the service
word carries no identifying information, so it is a request and not a name —
and a bare `parcel` once stopped opening the parcel service for exactly this
reason, because the place reader resolved it to somewhere that sounded like
it. Measured before relying on it: of the 1,669 names in the books not one is
a bare service word, and all 48 that carry one are two words or longer.

**The name goes back to them, in their own language**, because answering a
place with nothing but a menu reads as a shop that did not look at the
message:

```
📍 *Bourda Market* — got it. I cannot tell yet whether you want a car
there, food, shopping, or something sent.

Welcome to Next Minute Delivery! 👋
What can we help you with today?
1. Taxi
...
```

One message, not two, and the same line exists in Spanish, Portuguese and
Chinese. Every one of the 440 priced villages and 1,229 landmarks is swept
through the real path on every run, and both figures are held at nought.

**Two services named is a question, not a request.** *"can i get lunch and a
car after"* goes to the menu, because starting the wrong job is worse than
asking which.

### Taxi

First on the menu. There is no catalogue and no cart — two ends and a
passenger — and the delivery associates drive these themselves. The full
journey is [chapter 8](#8-taxis); this is what the customer sees.

```
1. Taxi
2. Grocery shopping
3. Restaurant ordering
4. Parcel delivery
5. Other
```

> A car it is. 🚕 Where are we collecting you from, where are you going, and
> when? Tell me how many of you as well, and I will find you a car.

Four things in as few messages as possible — **from, to, when, how many** —
read back, then booked with `book_taxi`. Either end can be a pin or an address
in words; the job goes out to the associates the moment it is booked.

**No fare is ever quoted, and no car or time is promised.** The driver agrees
the fare with the passenger, and a price nobody agreed to is an argument on a
kerb.

**"Car" is matched as a whole word.** This base sells carrots, and without
that a shopping list would be answered with a taxi. "Pick up" and "drop off"
stay with parcels, where a customer saying *"pick up something from the base"*
means one every time.

**This needs an associate on duty.** With nobody on the road the booking is
refused and the customer is told so plainly, rather than being told a car is
coming.

### What the agent can and cannot see

**The agent never sees a status update.** Everything after an order is placed
— confirmed, on the way, the receipt, the points, the rating — is sent to the
customer by the base and does not pass through the conversation. The last
thing the agent knows about a job is its own sentence saying it was booked.

Left alone, that caused a real fault: asked for a second car, it said the
trip booked an hour earlier was still running. It was not being stubborn — it
was answering from the only account it had.

So every turn it is told, from the orders themselves, what is actually
running:

```
Still running for them: TXI-00035 (out with the delivery associate).
Anything else they have is finished.
```

and, when nothing is:

```
Nothing of theirs is still running — every job they have is finished,
cancelled or came back. Never tell them an old one is still live, and never
refuse a new one on account of it.
```

**The empty case is the one that matters.** Saying nothing would leave the
agent's own stale sentence as the most recent thing it knew.

### Who the customer is talking to

**The customer associate.** The delivery associates ride; this one takes the
order, works out where it is going and sees it placed. Groceries, restaurant
food and parcels — one chat, three services.

**It has no name and never invents one.** Asked what to call it, it says it is
the customer associate at the base and asks what they need. It never borrows a
staff member's name and never signs off with one.

The manner is the whole of the personality: somebody competent behind a
counter who knows the base and is pleased to help without making a performance
of it. No persona, no catchphrase, no emoji habit.

It says **your** customer associate, never *the* customer associate. The first
belongs to the customer; the second is a job title on a wall.

### "Are you a real person?"

It answers with what it is and goes back to the order:

> I'm your customer associate here at Next Minute Delivery. What are we
> getting for you today?

**It never claims to be a human being, and never denies what it is either.** It
does not volunteer it, it does not apologise for it, and it never says "I'm
just a bot". Asked again, it says the same thing in fewer words and offers the
manager.

**The manager comes with the answer, not after a fight.** Three things have to
be in that offer, in whatever words suit the customer and their language:

> If you'd rather speak to my manager, I can pass on your number so that
> direct contact can be made with you — or if you have an alternative you can
> state and share that too.

1. A manager can be reached — a person, offered rather than grudgingly allowed
2. Their own number can be passed on, so contact comes to them
3. Or they may name another number — put to them, not left for them to think of

And two things that must **not** be in it.

**No promise of when, and none of how.** The base does not know either.
"Within the hour" that takes two is a second complaint — and a customer told
the manager will reply on this chat, who is then rung on the telephone, was
watching the wrong place. *"I've passed it on"* is the whole of it.

**No pronoun for the manager.** "He" or "she" guesses at somebody the customer
has never met; "they" reads as a department rather than the one person just
promised to them. The sentence works without either — *"so that direct contact
can be made with you"*.

```
✗ "...so they'll call you"        reads as a department, not one manager
✗ "...so he can call you"         guesses who the manager is
✗ "...within the hour"            promises a time nobody knows
✗ "...they'll reply right here"   promises a place; the manager may ring
✗ "You can ask for a manager"     permission, not an offer
```

On a yes, `request_staff_help` puts the customer's name, number and a `wa.me`
link in front of staff, who decide for themselves whether to write or ring. An
alternative number is read back before it is passed on.

Somebody who asks twice, or sounds annoyed, is not curious — they want a
person. It stops answering and hands over.

**And if there is nobody to pass it to, it says so.** With `STAFF_NUMBERS`
empty the agent does not claim the request has gone. It says it has been
written down and somebody will come back to them — which is true, because it
is written down:

```
"passed_on": false,  "written_down": true
```

Every request is recorded before anybody is told, and marked delivered only
when staff have actually received it. At the next boot, any that are still
waiting are sent — with their age attached, so a complaint from three days ago
is not answered as if it arrived this minute:

```
[notify] 2 customer(s) who asked for a person have been passed on
```

So setting `STAFF_NUMBERS` for the first time does not just fix the next
request; it delivers the ones already waiting. `/health` reports
`pendingHelp` — how many customers are still owed a person.

It used to report every request as passed on regardless, because the
notification was fired off without waiting for an answer. A shop with no staff
number told its customers their number had gone to the manager while the log
said nobody had been told.

### The same as last time

A weekly shop is the same rice and the same milk, so a regular is offered
theirs rather than walked through the aisles. Anything like *"the usual"*,
*"same as last week"*, *"same again"* fills the basket from their last order.

**It will not pretend.** Three things are reported before the customer agrees
to anything:

- what is **no longer available**, named rather than quietly dropped
- what **costs more than last time**, with the old price and the new
- the **basket and its total**, read back for them to change

A customer who said yes to "the usual" and was then charged more for it was
not told the truth, and a bag that arrives short of the milk they thought they
had ordered is worse than being told at the time.

**It will not double a half-shopped basket** either. Somebody who has already
started and then says "and the usual" is asked whether to keep what they have,
start again, or set it aside — mixing two shops into one basket silently is
how somebody is charged twice for rice.

Nothing is ordered by repeating; it fills the basket and stops.

The prompt had promised this for months — *"greet a regular by name and offer
their usual order rather than starting from scratch"* — with no tool that
could do it. The agent could read a past order out and then had to walk them
through the aisles anyway.

### Shopping by number

Somebody who says they want to shop, and has not named anything, gets the
aisles — not a question about what they are after. They came to see what is
there.

```
What are we getting today?          *Fresh Produce*

 1. Fresh Produce                   (a) Bananas — $420 (per kg)
 2. Meat, Fish & Poultry            (b) Bora — $320 (bundle)
 3. Dairy & Eggs            →       (c) Callaloo — $280 (bundle)
 ...                                 ...
11. Baby                            (l) Watermelon — $1,200 (each)

Reply with a number.                Put the quantity beside the letter,
                                    like *a x2, d x1* — or type
                                    *categories* for the aisles again.
```

**The shop writes the lines; the agent sends them.** It used to hand back a
letter, a name, a price and a unit with a sentence asking for
`(a) Name — price (unit)` — and a request is all that was, so the brackets
came and went. Formatting a list is the shop's job: the labels are what the
customer is about to type back, and a list that looks different every time it
is opened is one nobody learns to read.

**The shop carried suitcases at envelope prices.** A real booking: a large
suitcase, Campbellville to Diamond, **quoted $3,100 and booked $1,700** — and
the agent, reading the books rather than its own words, announced *"one
correction in your favour"*. $1,400 given away and thanked for, on PCL-00061
and PCL-00062.

Three holes, each hiding behind the next.

*The agent's size-write did not re-price.* The fee is agreed when the PLACE is
settled, so a size arriving after it changes what the parcel costs without
changing what was agreed — and after it is the order a real conversation goes
in. Both of the base's own paths re-priced; the agent's, which is the path a
spoken *"a large suitcase"* takes, only wrote the size. One function now writes
a size and re-prices in the same breath, and a check reads the source files to
keep it the only one.

*The booking never charged for the load at all.* It recomputed the journey and
added nothing for what was being carried — every sized parcel priced from both
ends, not only the ones where the questions came in an awkward order. The quote
function's own comment predicted it: *a figure quoted by one rule and charged by
another is the fault this whole file exists to prevent.*

*And the first fix made it wrong the dangerous way.* With the booking charging
$3,100, the agent was still handed the journey figure, so it promised $1,700 on
a $3,100 job — a customer told one number and asked for another at a gate. It
reports what is charged now, with the load named apart from the journey:
*"Campbellville to Diamond is $1,700 and a suitcase adds $1,400"* answers a
question a single total does not.

The quote was checked to death and was right throughout. Nothing checked the
booking. It books a suitcase now and compares the order, the agreement and what
the agent was told, to the dollar.

**The word the shop offered still means something when it arrives.** A Spanish
customer typed *omitir* — the exact word the shop had put in front of her one
message earlier, on the map question — and got the street question back twice,
word for word. By then the map **was** skipped, which is why the word did
nothing; but a shop that invites a word and then says nothing when it comes
looks broken. It now says *"el mapa ya está omitido — una dirección o una
referencia es lo único que falta"*. The question still stands: without a pin or
a street there is nothing to deliver to.

Every language's skip words are swept in the checks — *omitir*, *saltar*,
跳过, *ahora no*, *mais tarde* — because an invitation the shop cannot read back
is a trap in three languages out of four.

**The language screen asked again is not asked in silence.** It comes back
until it is answered, deliberately — somebody who types past it has chosen
nothing, and every reply after that is a guess. But it came back **word for
word**. A kitchen wrote *"Fatima here, a customer phoned in an order"*, then the
dishes, then the village, and got three identical screens with no sign that any
of it had arrived, while the message sat parked one line away from being
mentioned. The second screen now opens with *"Your message is here and
waiting"*, in the screen's three languages, and the rule itself is unchanged.

Chinese is deliberately not on that line and does not need to be: a message with
Chinese in it never reaches this screen, because the language is read straight
off the words.

**A delivery for somebody else does not say "your door".** A kitchen phoning
an order in for Shivanie in Diamond was told *"tap below to send your exact
spot and the associate will come straight to your door"*. The kitchen is not
the door and nobody is going there. It now reads *"tap below to send the exact
spot for Shivanie and the associate will go straight there"* — in all four
languages, and with the *journey* wording kept for a parcel nobody has sized
yet, because that word is the difference between a quote and a promise the
booking is about to break.

**And the receiver is written down when they give it, not held.** The agent
answered *"Noted — Shivanie on 592 611 4422"* while the write was being refused
— a receiver cannot be saved until the customer's own name is known, so the two
can never be confused on a card. The refusal is right; holding the facts was
not. Once the basket is ready the base drives the rest of the checkout and
places the order itself, so anything the agent only **said** is gone by then. It
asks for the customer's own name early now and writes both the moment it can:
*"Thanks, Fatima. Written down: Shivanie on 592 611 4422 receiving."*

**A place they already named is not asked for again.** The
restaurant-telephoned-in flow, tested for the first time: a kitchen wrote *"a
customer phoned in an order for delivery to Diamond"*, gave the dishes, gave the
receiver's name and number, gave *"Lot 8 Diamond Housing Scheme"* — and the
checkout asked *"Where are we delivering?"* as though none of it had happened.
The village was in two separate messages, in the books the whole time. The
checkout never looked.

All three doors into the checkout — the Check out button, *that's all*, and the
agent's own handover — now read the place out of what the customer wrote, price
it, and say *"Diamond — got it, delivery is $1,700."*

Two guards matter more than the fix. **Two different villages in one
conversation and it asks**: a kitchen with three orders on the go names three
places, and picking one would send somebody's food to the wrong door without
ever asking. And the paths that re-ask after a **change** deliberately do not
read the words, or the place they just rejected would go straight back in — a
loop with a customer in it.

**An answer at the delivery step is never taken in silence.** A customer with
$1,900 of shopping answered *"8am tomorrow"*, then *"Patrice"*, then *"cash"* —
and got back the same *"Where are we delivering?"*, word for word, three times,
with nothing said about what had arrived and every one of those facts thrown
away. The base could read them perfectly well: the time reader gives hour 8 for
*8am tomorrow* and five to eleven for *tomorrow morning*, and stays silent for
a name, a payment word, an address or a shopping list. It had what it needed to
say *"8am tomorrow, noted"* and said nothing instead — the same silent repeat
as the service menu, one step further in.

Now each of them is read back above the question, in all four languages, and a
time is **kept** on the note that travels with the order, so the associate
knows when they are wanted and nobody is asked twice. The question still stands
underneath, because the area is the one thing that prices a delivery.

A third case fell out of it. `isAName` asks the books of **places**, not of
people, so a landmark the shop knows and the tariff cannot price — Stabroek
Market — now gets *"I know Stabroek Market, I just need the area it is in to
price the delivery"*, rather than being lumped in with *cash*. Never "I do not
know that place": a dead end loses the order.

**Three commits went out on a shop that could not start.** A new file was
written, imported from three places, and never added to the repository. The
suite reads the working tree, where it existed; the server boots from a clone,
where it did not. Booting the deployed commit gives one line — *cannot find
module coverage-note.ts, imported from conversation.ts* — and no shop.

What made it hard to see: the live base kept serving the **last good commit**
and restarting, so from outside it looked healthy and merely out of date. I
read nearly an hour of that as the host not deploying, and was about to send
somebody to their hosting dashboard to fix a fault that was mine.

The commit stages named paths one at a time, which it has to while another
session is at work in the same folder, and a new file is the one thing that
habit drops. So the suite now reads the **file list** rather than the folder:
every relative import in every tracked file must point at a file the
repository actually holds. Nothing in a reply can show this — only the file
list can.

**The agent never saw what the customer wrote.** This one was invisible from
every reply it produced. When the base hands a turn to the agent it passes its
own **note** as the customer's message — so everything the model knows about
what was said is whatever that note says. The note for somebody simply talking
told it to *answer what they actually said* and never repeated the words.
Three questions, three working tools, none of them called:

| Asked | Answered with |
|---|---|
| do you all sell Red Bull and cigarettes? | the delivery hours |
| can you repeat my last order | the delivery hours |
| how many points do i have? | *"What can I get for you?"* |

And one that looked like proof the path was sound: *"do you all deliver to
Linden?"*, answered correctly with $15,500 — because there the base had put the
**answer** in the note. Nothing else had an answer to put.

Their words go in the note now, verbatim, and the note names what the base can
look up: what we sell, where we go, their orders, their points, their last
order. The delivery-hours line is ruled out as an answer to anything — it had
been standing in for one in three separate conversations. The same questions
now get *"no cigarettes — tobacco cannot be sold over WhatsApp at all, and no
Red Bull either; on the drinks shelf we have Pepsi, 2 L at $680"*, *"you have 0
points — 1000 to go for $500 off"*, and *"there is no past order on your number
yet"*.

The note is a named function the suite reads, so the words, the six tools and
that ruling-out are all checked rather than hoped for.

**A Spanish customer was taken through a Portuguese shop, and I did that.**
"Hola, quiero hacer compras de supermercado" came back with Portuguese
buttons — *Secções*, *Sair da mercearia* — and a Portuguese checkout: *Onde
entregamos?*, *Qual é a morada*. Four messages, a whole order, in the wrong
language. **Supermercado is the same word in both languages** and it had just
been added to the PORTUGUESE markers, which are tried first precisely because
they are the distinctive ones. Taking it out took "compras de" with it, and
surfaced two that had been there from the beginning: **entrega** and **pedido
de** are ordinary Spanish too.

Twenty of twenty-two now read outright and the two that miss fall to nothing,
which is the language screen — the safe failure. The check that should have
existed before any marker was widened now runs in both directions: not one
Spanish message may be answered in Portuguese, and not one Portuguese message
in Spanish.

**A size they typed is still the size.** "Uma mala grande" — a large suitcase
— was answered "perfeito, anotado" and the draft's size stayed **empty**. Two
messages later "quanto custa ao todo?" came back as $1,700: the journey alone,
with the $1,400 a large one adds nowhere in it. Worse than a wrong number —
that figure is **agreed**, and `create_parcel_job` refuses to charge above an
agreed fee, so the shop had bound itself to carry a suitcase at the price of an
envelope. The reader was never at fault: it reads all four sizes in all four
languages and **nothing called it**, because a size was only ever read off a
tapped button. The same conversation now answers *$3.100 — the route plus
$1.400 for the size*.

Saved quietly rather than answered: a tap means nothing else, but words can be
an answer to another question with a size inside them — "uma mala grande" is
also the contents — so the money is corrected and whoever was waiting for that
message still gets it.

**And both genders, and the plural.** "Uma caixa média" read as nothing at all:
only the masculine *médio* was in the books, which nobody writing about a
*caixa* or a *maleta* would use, and *pequeña* ended in the one letter the
pattern did not allow. A box is feminine in both languages. Fourteen of
fourteen phrasings read now, from "duas malas grandes" to "una caja mediana".

**A parcel's journey is written down where it was said**, exactly as a taxi's
ends are: "de Campbellville para Diamond" was echoed by the agent and stored
nowhere, so two messages later the base asked whether the delivery was in
Diamond — which they had said themselves.

**A trip has two ends in all four languages.** This is the worst fault a
conversation has found. "Estoy en Kitty, voy a Diamond" — I am in Kitty, going
to Diamond — was read as a pickup in **Diamond**: the destination taken for the
pickup, a fare quoted from the wrong village and a car sent to it. Not a
refusal, a confident wrong answer, which is somebody standing on a road
watching a car arrive three villages away. Measured across eight phrasings:
**six of six non-English readings were wrong, three of them silently.** The
Chinese one resolved to Little Diamond, which is neither end of that trip.

The reader knew *from*, *at* and *going to* and nothing else. It now knows
*desde*, *hasta*, *hacia*, *estoy en*, *salgo de*, *estou em*, *vou para*,
*saio de* and the rest, and **thirteen of thirteen phrasings read both ends**,
each reading back as the village alone — that conversation had also been
answering *"**Estoy En Kitty** — listo"*, the verb title-cased as though it were
part of the village.

**Why only the long forms went in, and it is a measurement rather than
caution.** Guyana's place book is full of Dutch: De Kinderen, Den Amstel,
Vreed-en-Hoop. A bare *de*, *a*, *en*, *no* or *na* as a connective sits inside
**40 or more** of the 1,669 names and would split a village in half. Those five
stay out, and the sweep that proves it is now a check. The one phrasing that
needs them — "quiero ir de Kitty a Diamond" — reads nothing and **fails safe**:
the base asks where from rather than guessing.

Chinese needed a different trick. It writes no spaces, so no spaced marker
could ever match; the connective glue (我在, 要去, 从, 到) is translated into the
English words the reader already knows, which is safe here because the village
names are in Latin letters either way.

**A price written the Portuguese way is still a price.** The agent wrote
"$1.850", which is how Portuguese writes it, and the money rail read **$1**,
could not stand behind $1, and cut the sentence at the stop. What went out was
a shopping list reading "850" where four prices, their names and their letters
should have been. Spanish and Portuguese both group thousands with a stop, so
every price over a thousand was broken for every customer not writing English.
A stop before exactly three digits is grouping now, and no sentence is split
inside a figure. An invented price in Portuguese form is still stopped: this
widened what the rail can read, not what it lets through.

**A shop they named themselves is a shop they have chosen.** "Good evening, i
want to order from Fatima's Kitchen" got five replies of pleasantries and never
a dish. The name must follow a word that can only be pointing at a shop —
*from*, *at*, *order*, or their Spanish and Portuguese equivalents — because
"do you have taste of guyana sauce" contains a name and is a question about a
jar on a shelf. Six ways of naming a shop open it; twelve messages that name no
shop open none.

**Cancelling is not only about food.** A passenger booked TXI-00059, said "I
need to cancel that", and was told the base had written it down and somebody
would come back to them — while the trip sat *pending*, which is the one state
that cancels instantly, and a car was still being offered it. The tool was
never the problem; a check has proved it cancels a pending taxi since the day
it was written. What stopped it was every word around it talking about kitchens
and stoves. A taxi has no stove. Both the tool and the page about cancelling
name a chauffeur and a parcel now, and say outright not to offer to write
something down when the tool would do it there and then.

**A trip's ends are written down where they were said.** "How much for a car
to Timehri airport at 4 in the morning" opened the taxi service and the base
kept nothing — both ends empty. The customer gave the pickup next, and the
base, knowing no destination, asked where they were going. They had said it in
their first message. The base could read it the whole time: that sentence
resolves to Timehri, settled, through the same reader the rest of the taxi
uses.

Both ends are now kept at the moment a request opens the service, so the same
conversation answers *"Diamond to Timehri at 4 in the morning — I can get that
going"* and goes straight to the fare. The customer's own words are kept, as
everywhere else in the taxi — *Stabroek Market* is more use to a chauffeur than
the village it prices from — except where the span has a booking time stuck to
it, which would put "at 4 in the morning" on a fare card as though it were part
of a village. A name in the books is kept whatever is in it: swept over all
1,669, exactly one reads as a time (the North East La Penitence **Night**
Centre), and losing that landmark to its village would be the guard doing harm
on the one name it was never aimed at.

**A customer writing in Chinese could not get in at all.** WhatsApp allows
three buttons and the shop answers in four languages, so the language screen
carries English, Spanish and Portuguese. Somebody writing in Chinese was shown
a screen with no answer on it — and, their message parked, the same screen
again for every message after. Four messages into a real conversation the base
had said nothing but *please select your language*, three times, in languages
the customer had not written in, while holding a full set of Chinese words for
every reply it makes.

Chinese is taken from the message itself now, exactly as it is for somebody
holding a printed code: a screen that cannot be answered is the screen doing
the opposite of its job. The same conversation now opens the taxi service,
reads Beterverwagting to Georgetown, and answers *多少钱？* with the fare card
at $2,700 and its buttons in Chinese.

**And the way out offers the three they are not in.** That footnote was one
fixed line offering Spanish and Portuguese — right while English was the only
language the base ever assumed. With Chinese assumed from the words, a Chinese
customer was offered Spanish and Portuguese and **no way back to English**:
the one language nobody was offered was the one the shop opens in. Each is
written in its own script, because somebody who cannot read the language they
have been given cannot read an offer written in it either.

**A greeting is not a failed attempt to choose.** "Hola, buenas noches" was
answered with *I did not catch which of these that is for*, which is a cold
thing to say to somebody who has only said good evening — the menu under it
is the welcome.

**Chasing an order is not choosing a service.** "Where the hell is my order
you useless idiots" got the five-service menu. So did the next message, and
the one after — byte-identical, three times, with nothing said about what had
arrived, and the last two never reached the agent at all. A complaint names no
service, so the base could not tell which of the five it belonged to.

The menu is the honest answer to a message naming no service. It is not the
honest answer to somebody chasing a delivery: they have an order on this base,
the base knows which, and *where is it* is a question it can answer. A chase
now goes straight to the agent with the order number and state in hand, so the
first thing they hear is where it is:

> I've checked TXI-00039 for you: it's been received and is waiting to be
> confirmed, going to Craig. It was placed 27 days ago and hasn't moved from
> that point.

Read only alongside an order that exists — "where is my order" from somebody
who has never ordered is a different conversation, and inventing one for them
would be worse than the menu. Starting an order is never read as chasing one:
"I want to order food" is not a complaint.

**And the conversation stays with them.** Without that, the next message —
"so what you going to do about it?" — named no service either and went back to
the menu, so a complaint was answered once and then bounced. It is filed under
*Other*, which is where the shop lists complaints and the manager, and asking
for the menu takes them out of it as always.

**A sentence is never answered with the same screen in silence.** Where the
base genuinely cannot tell which service a message is for, it now says so in
one line above the menu, in the customer's own language, rather than sending
five identical lines back as though nothing had been read. Not for a bare
number or a tap — those *are* answers to the menu, and explaining itself to a
"2" is noise.

**A request survives having its places taken out of it.** "I need to send a
small parcel from Campbellville to my sister in Diamond" came back as the
five-service menu — as plain a parcel request as anybody writes, and the base
could not tell what was wanted, because by the time it looked the message read
*"i need to send to"*.

Place names are taken out of a message before it is read, so that standing
outside Bourda Market does not send you shopping. The end reader understands
"a car from Campbellville" and cuts the words off the front of it; it does not
understand "a parcel from Campbellville", so it handed that span back whole,
the span resolved to a village, and all of it was removed — the word *parcel*
inside it. **Eight of fourteen ordinary requests lost their service word this
way**: every parcel phrased from one place to another, the restaurant ones,
and "pick me up from X and take me to Y". The taxi phrasings survived only
because the reader was written around them, which is how it stayed hidden.

The place comes out now and everything else stays standing. 13 of 13 requests
keep their service word, 120 phrasings across 40 villages keep theirs, and the
six places that carry a service word in their own name still do not read as a
request.

**The base writes down every figure it works out.** The money rail deleted a
correct price for the second time: a parcel from Campbellville to Diamond is
$1,700 and a small parcel adds nothing, the agent said *"it's $1,700 all in"*,
and the sentence was stripped — twice, because the customer asked twice. The
figure was right to the dollar; the base had worked it out in the turn before
and never printed it, so the rail could not see where it came from.

Every figure a tool of the base produces for a customer is now kept as the
base's own for six hours, and the rail reads that. A figure no tool ever
produced is still stopped. A customer left with no answer is worse off than
one given an old figure — and this had cost three price answers in two
conversations.

**A button typed is a button tapped.** The order was built, priced and read
back, the gate went up with *Book it* on it — and the customer typed "Book
it". The base compared those words with the button's payload, found no match,
and put the same card up again. Typed again, same card. A finished order, a
customer saying yes in the shop's own words, and no way through.

People type what they can see: a button that does not render, a copied
message, a reply quoting the words. The words on any button on the screen are
now read as that button, for every button in the base rather than the three
that happen to send a *Book it*. Only when they are the whole message —
"I want to check out my beans" is still a sentence for the agent, and reading
a tap out of the middle of a sentence would be worse than missing one.

**A delivery time said at the price is kept.** With the card up, "bring it
before 6 tomorrow evening" was dropped without a word: the card went up again
unchanged, so the base had heard them, said nothing, and kept nothing. It now
goes onto the note that travels with the order — what the associate reads at
the door — and is read back so they can see the base has it. The gate stays
up; the order is still theirs to send.

**Fifteen words the base could not read.** JavaScript's word boundary is
defined against the English alphabet, so it does not know that "ã" or "小" is
a letter. Nothing throws and nothing warns — the words are simply never
matched. Found by sweeping every pattern in the base against its own words:

| Where | What could not be read |
|---|---|
| Parcel sizes | all eight Chinese sizes — a customer asking for a 小件 was told the shop did not understand its own button |
| Language detection | Portuguese *você*, *olá*, *até*; Spanish *cuánto*, *dónde*, *donde está* — somebody opening with "olá" was not read as Portuguese by the very word that is there to read it |
| Delivery time | Portuguese *manhã*, Chinese 以后 — "amanhã de manhã" read as nobody having said when |

This had been written three times, twice after being documented in a comment.
So it is measured now instead: every non-ASCII word written into a pattern in
this base must be matched by the pattern it is written in, and the check puts
the three broken shapes back to prove it can still see the fault.

**An answer to a different question is not a door.** Asked "what is the street
address at Werk-en-Rust?", a customer typed *cash* — answering the question
before it, about how they would pay. The base wrote it down. The card then
read *"For Patrice, at cash"*, and that card is what the associate carries to
the door. The same word was accepted as a NAME one question later, so somebody
would have knocked asking for Cash.

A short answer that belongs to another question in the same checkout — how
they are paying, yes or no, which service they wanted — is now read back
instead of stored:

> *cash* answers a different question — I have that noted. What I still need
> is the door at Werk-en-Rust: lot number and road, or a landmark like opposite
> the school.

Only where it is the whole answer. *Cash Street* is a street, *26 Yes Lane* is
a lot number, *by the taxi park* is a landmark, and a number is never refused
— a lot number is the commonest right answer there is. None of the 1,669
villages and landmarks is refused, and the four languages all say what was
heard and ask again.

**The base stands behind a figure it has already shown you.** The money rail
checks every dollar figure in the agent's own words against what the base
worked out, and at first it counted only this turn's answers. A passenger
asked "how much that going to cost me?", the agent answered correctly with the
$2,700 the tariff had worked out two turns earlier, and the rail deleted the
sentence — so what reached them was *"Want me to put the booking in?"*. A shop
refusing to say a price until you commit, which is the fault the taxi rules
and the first standard of service both warn about.

What the base has already sent is now a source. Safe for a reason worth
stating: everything it has sent passed the rail on the way out, so a figure in
that log is one the base stood behind. An invented one never reached the log.
A figure it has never shown you is still stopped.

**A list of one is not a choice.** Fatima's Kitchen keeps all five of her
dishes under a single heading, *Main Dishes*, and the aisle reader handed back
one line — `1. Main Dishes` — with instructions to send it and wait for a
number. Reported from a live chat: the agent named the heading and never
listed the food, which was exactly what it had been told to do. A customer
asking what she has was shown a word and asked to type a 1 to see the only
thing there was.

Where there is nothing to choose between, the thing itself goes back:

```
(a) Black Eye Cook-up with Baked Chicken — $2,500
(b) Chowmein with Beef — $2,500
(c) Mixed Meat Soup — $2,800
(d) Smoke Fish & Dhall — $2,500
(e) Snapper Stew — $3,000
```

Done by calling the aisle reader rather than copying it, so the two lists
cannot drift: the letters, the camera against a dish there is a photo of, the
way to answer and the way out all live in one place. A shop with real aisles
still gets its numbered list, and the same kitchen given a second heading goes
back to one — both held by the suite.

**And the headings come from the shelf, not from a search of it.** Choosing a
kitchen read its headings off a product search capped at sixty items, which is
a different list for any kitchen with more than sixty things: a heading whose
dishes all sat past the cap was simply missing, and nobody would have known
which one. Found while measuring the above, when a shop with three aisles came
back holding one.

**A measure in brackets, where there is one — and nothing where there is not.**
A tin is sold as a *400 g tin* and rice as a *5 kg bag*, so the brackets earn
their place in a grocery. A cooked meal often has no measure at all, and the
brackets used to be printed regardless:

```
  Snapper Stew — $3,000 ()
```

which reads as something the base mislaid rather than something that was never
there. The list now leaves them off, and the photo caption likewise stops
trailing a bare `/`. The importers no longer substitute `each` for a blank
unit either: a measure that was not given is not a measure of "each", and
*"Snapper Stew — $3,000 (each)"* says nothing the name had not already said.

**A cooked dish shows no measure at all.** `meal`, `plate`, `portion` and
`each` were all tried on the menu and all say nothing the dish's own name had
not: *"Snapper Stew — $3,000 (meal)"* spends a bracket telling somebody that
a meal is a meal. Twenty-nine rows carried one and none do now. What a
customer actually wants to know lives in the description instead — *"A full
meal, prepared and served in a box"* — which is what reaches the agent when
they ask how it comes, and `box` is in the keywords so searching for it finds
all five.

**Four measures were kept**, because they answer what the dish's own name
cannot — how much you get for the money: `1 cup`, `2 pieces`, `3 pieces` and
`pack`. *$400 of dhal* could be a spoonful or a tub, and somebody choosing
between *Cassava Balls — $250* and *Bara — $250* is choosing between two of
one and three of the other. Without the brackets both look like the same deal
at the same price, and the customer finds out when the box arrives, which is a
complaint rather than a choice.

**`side order` was the fifth and is gone.** It sat on Jerk Chicken at $1,400
in *Main Dishes*, where it read as though a main course were somehow a side,
and nothing in the row said whether it meant the chicken comes with one or is
a smaller portion of it. A measure nobody can resolve is worse than none.

A grocery keeps all of its own — a *400 g tin* is the whole difference between
two tins on a shelf.

**Aisles are numbered; items are lettered, in brackets.** Both were numbered to begin with,
and it went wrong in the obvious way: once an aisle was open, `1` meant the
first product — and `1` is also exactly what somebody types when they want the
first aisle. The shop could tell which list was last on the screen; the
customer could not. Letters make the two impossible to confuse.

Past `z` the letters double up — `aa`, `ab` — which no aisle here needs, the
largest being twelve, but a shop importing a catalogue of its own will.

Somebody who types `3 x2` at a lettered list is not corrected. It resolves to
the third item, because they have said exactly what they want.

**Every aisle says how to get out of it.** Somebody who opened the wrong one,
or has finished with the right one, needs the way back on the screen rather
than remembered — and it is said again after something is added, when they are
asked whether that is everything.

Then `a x2, d x1, k x3` puts two bananas, a kilo of carrots and three kilos of
tomatoes in the basket. An aisle can be opened by name as well — *"dairy"*
— and a reply can mix the two: *"3 x1 and 2 of number 1"*.

**A list goes stale after two hours.** Past that the aisle is sent again
before a letter means anything. It used to last for ever: somebody who opened
an aisle, wandered off and messaged three days later with "a" had an item put
in their basket against a list nobody could still see.

**The shop labels the list and the shop resolves the labels.** The agent is
never asked which product a letter meant. A list relettered while retelling it
puts the wrong thing in somebody's bag, and they find out when it arrives — so
the labelling is written down when the list is sent, replaced each time, and
read back when they answer.

**A letter that was never on the list is asked about, not guessed at:**

```
"and z"
→ the list only went up to e. Ask which one they meant.
```

**Nobody is trapped in it.** Numbers are the easy path, not the only one.
Somebody who types *"2 lb chicken and a bread"* gets that, without being sent
back to a list, and *"categories"* brings the aisles back.

Why a list rather than buttons: WhatsApp allows three reply buttons, and there
are eleven aisles and twelve things in Fresh Produce. A written list costs
nothing, fits any length, and lets somebody answer three lines of it in one
message — which is how a person writes a shopping list anyway.

### Choosing groceries opens the shop

**Picking 2 shows every aisle**, numbered, with how many things are in each
and how to move around them. It used to open with a sentence — *“tell me
what you need”* — which is an invitation to somebody who already knows what
they want and a blank wall to somebody who does not. A shop's answer to
*what do you sell?* is its aisles.

```
🛒 *The shop* — 11 aisles. Here is everything we carry:

1. Fresh Produce (12)
2. Meat, Fish & Poultry (8)
3. Dairy & Eggs (5)
   …
11. Baby (2)

Reply with an aisle number — *1* to *11* — to see what is in it.

Tap *Leave groceries* at any point to go back to the main menu; from inside
an aisle there is a *Categories* button to bring this page back.
   [ ⬅️ Leave groceries ]
```

**One button here, two everywhere else.** On the aisle list itself
*Categories* would go where they already are, so only the door is offered.
Inside an aisle, and on every other message while they are shopping, both
appear.

**The moment something goes in the basket, the buttons change:**

| Where they are | What is offered |
|---|---|
| Empty basket, aisle list | `[⬅️ Leave groceries]` |
| Empty basket, anywhere else | `[🛒 Categories]` `[⬅️ Leave groceries]` |
| **Full basket, aisle list** | `[🛒 Basket · $7,820]` `[✅ Check out]` `[⬅️ Leave groceries]` |
| **Full basket, anywhere else** | `[🛒 Basket · $7,820]` `[✅ Check out]` `[🛒 Categories]` |
| **On the basket** | `[✅ Check out]` `[🛒 Categories]` `[⬅️ Leave groceries]` |

Three is WhatsApp's limit and four things want the room, so what gives way
is whichever button goes where they already are — *Categories* on the aisle
list, *Basket* on the basket — and *Leave groceries*, which lives on the
basket page and has always answered to the word *menu* as well.

**The basket button carries the goods, not the total.** The total includes a
delivery fee nobody has agreed yet — the flat rate, standing in until a zone
is settled — and a button quoting it would be quoting a figure the customer
has never been shown and may never be charged.

```
🛒 *Your basket*

(a) 2 x Karibee Parboiled Rice — $3,700
(b) 1 x Sunflower Cooking Oil — $1,420
(c) 3 x Plantains — $2,700

*Goods $7,820* — delivery is worked out when you say where it goes.

To change something: *a x3* makes it three, *a x0* takes it out. Or just say it.
   [ ✅ Check out ]  [ 🛒 Categories ]  [ ⬅️ Leave groceries ]
```

**It is lettered like an aisle, and for the same reason.** `a x2` is how the
thing got in, so `a x3` is how it changes and `a x0` is how it goes —
nothing new to learn. The letters are written down as the page is sent, so
the letter they answer with is the line they were looking at.

**Check out** hands straight to the shop's own sequence — place, pin, price
— unless something stands in the way, in which case that is said here with
the figure:

```
🛒 Your basket is *$640*, and the smallest order we can send out is
*$1,000* — *$360* to go. Add anything and we are away.
   [ 🛒 Basket · $640 ]  [ ✅ Check out ]  [ 🛒 Categories ]
```

**The minimum is checked before the sequence, not at the end of it.** It
used to be enforced only by `place_order` — the very last tap — so a basket
under it was taken through the place, the pin, the name and a price with
*Book it* on it, and then refused. A customer reads that as the shop
breaking. A rule they can meet by adding a tin of milk belongs in front of
them while they are still shopping.

**How to answer is explained where the answers are**, at the foot of an
aisle rather than on the front page three screens before anybody sees a
letter:

```
(a) Bora — $320 (bundle)
(b) Plantains — $900 (bunch)
(c) Tomatoes — $420 (per kg)

_Reply with a letter and how many — *a x2* — or just type what you want.
A number is always an aisle and a letter is always a thing on a shelf._

   [ 🛒 Categories ]  [ ⬅️ Leave groceries ]
```

That last line is written by the shop and sent with the list, not left to
the model to remember.

**The way out is on every message the shop sends while they are shopping.** A customer three lists deep had no way back to the front of the
shop except by typing something and hoping. They ride on the last message of
each turn, because a button higher up a chat is a button nobody finds — and
they are left off any message that is already asking something, where two
extra answers would make the question ambiguous.

The numbering is written down as it is sent, so the number they reply with is
the number the shop resolves. A list renumbered in the retelling sends
somebody to the wrong aisle.

### The grocery aisles

Eleven, in the order somebody shops rather than by first letter:

| | Aisle | |
|---|---|---|
| 1 | Fresh Produce | 12 |
| 2 | Meat, Fish & Poultry | 8 |
| 3 | Dairy & Eggs | 5 |
| 4 | Bread & Bakery | 3 |
| 5 | Rice, Peas & Pasta | 8 |
| 6 | Cooking Basics | 9 |
| 7 | Flour, Sugar & Baking | 4 |
| 8 | Tinned Food | 4 |
| 9 | Drinks & Snacks | 9 |
| 10 | Household & Personal Care | 8 |
| 11 | Baby | 2 |

They came out of the import alphabetically before, which opened the list with
*Baby, Bakery, Baking* and buried fresh produce in the middle. Four aisles
held two or three items, and three of them overlapped — flour and sugar under
*Baking*, oil and salt under *Cooking Essentials*, rice and split peas under
*Rice & Grains*, all of it dry store, so a customer hunting flour could
reasonably try any of the three.

**Every aisle is named in English**, including Cooking Basics, which was
briefly Básico de Cocina after the shop's own Spanish name. One Spanish label
among ten English ones reads as an oversight rather than a choice — and the
agent translates what it says about an aisle anyway, so the name in the data
is the shop's working language while the customer still hears their own.

**A menu is not a set of aisles.** The rename touches products belonging to a
grocery and nothing else — the roti shop has a *Snacks* category of its own,
and a rename by name alone would have re-labelled its food as *Drinks &
Snacks*. Restaurant categories keep their own alphabetical order, after the
grocery ones.

A shop that invents a category of its own keeps it. Anything not in the list
sorts after the eleven, alphabetically among themselves, rather than being
hidden or forced into an order nobody gave it.

### When the customer wants it

**On a grocery order the base asks**, once the basket is settled and before it
is placed:

> When would you like it? I can send it as soon as it's packed, or hold it for
> a time that suits you.

Most say now. Somebody at work until five, or wanting it before the children
are home, has no way to say so unless asked — and a bag left with a neighbour
because nobody was in is how a customer is lost for good.

**Both halves are kept: the time, and their own words.**

```
🕒 *Wanted after 5pm* (Wed 5:00 pm)
```

Their words lead, because *"before six"* is not a point in time and a card
showing `18:00` has lost the half that matters. The clock time follows in
brackets, since that is what a round is planned by. Somebody who only says
"after lunch" gets exactly that, with no invented clock time beside it.

It reaches **the picker**, so a bag is not packed five hours early and left to
warm, **the dispatch desk**, and **the associate's card** at the door.

**What is refused:** a time that has already passed — *"ask whether they meant
later today or tomorrow"* — anything more than a week out, and anything that
is not a readable time. That last one is not a refusal of the customer: "after
lunch" belongs in the note, where it is read rather than parsed.

**Nothing is promised.** The base aims for the time; it does not know what the
road will do, and *"I'll make sure it's there at five"* is a promise nobody
authorised. It is said back once in the confirmation and then left alone — a
shop that keeps mentioning the time sounds like one that might miss it.

**Groceries only.** Restaurant food is cooked to order and goes when it is
ready; holding it means cold food. A parcel is uplifted when an associate
takes it.

**No scheduler runs this.** The time tells the people doing the work when it
is wanted; the grocery decides when to pack, which is the only way a bag of
milk arrives cold rather than warm.

### A cancelled order goes back on the shelf

Stock is taken at checkout and **put back when an order dies** — cancelled by
anyone, or returned because nobody was at the door. A delivered order's stock
stays sold.

It only ever went down before. Nothing anywhere added it back, so every
cancellation quietly removed stock the base still had, compounding until an
item read as sold out while sitting on the shelf.

Done once per order, through a flag on the order rather than its status: an
order can reach cancelled twice — a retried webhook, a second tap of a button
that never greys out — and the second must not put the same four bottles of
milk back again.

Products that do not count stock are left alone, and a product deleted from
the catalogue since finds nothing to credit, which is right: there is no shelf
to put it back on.

### Nobody on the road

**With no delivery associate on duty, no order is taken.** The base can be
wide open and still have no way to get anything to anybody, and an order taken
then is food packed for a counter: it sits at *ready* while the customer waits
and nobody can tell them why.

The associate is told every turn, before the customer starts shopping:

```
NO DELIVERY ASSOCIATE IS ON DUTY — nothing can be delivered right now,
and you must not place an order. Say so before they start shopping,
kindly and without blame... Do not say when, because you do not know.
```

Said early on purpose. Somebody who shops for ten minutes and is only then
told nothing can be delivered has wasted their evening.

And refused in the code as well, for groceries and parcels alike, so it cannot
be talked past:

```
Cannot place the order — no delivery associate is on duty...
Offer to hold their list with park_cart and invite them to message again.
```

**Three things it will not do:** blame anyone, promise when somebody will clock
on, or throw the list away. `park_cart` keeps the shopping so that one `on`
from an associate is all it takes to finish.

Duty means what it means everywhere else: clocked on with `on`, not
deactivated, and inside the twelve-hour cap. A shift that has run out is not
duty. `/health` reports `associatesOnDuty` — zero means orders are being
refused.

An order already placed is unaffected. Dispatch still offers a cooked order to
everyone when nobody is clocked on, which is a safety net for work already
taken, not a contradiction: duty decides whether to accept an order, that
decides how hard to try for one already accepted.

### Ordering

The agent asks for a name, a location pin and a number to ring on arrival.

**A pin can be dropped anywhere** — the customer does not have to be at the
address. Every pin request says so:

> Not where you are now? Drag the map, or search for the place, before you send
> it.

**An address in words is an answer, not a concession.** Either a pin or a
written address places an order; only having neither refuses one. The
associate's card then leads with `⚠️ NO PIN — ring before you set off`, which
is what makes a written address workable — they ring rather than navigate.

It used to demand the pin. An address counted only once the customer had been
asked and said they could not send one, which the agent unlocked with a
`without_pin` flag. So somebody who simply typed where they lived was asked
for a pin again, and the order did not exist until they produced one — meaning
the kitchen had not heard of it either, and the customer was answering the
same question twice at the last step.

It also disagreed with the card that gets driven from, where a written address
**beats** a pin and the pin is not printed beside it. The base cannot hold
both positions.

A pin is still asked for, and still worth having: it is the only thing the
delivery radius can be measured against, and two taps from the customer. It is
a question now, not a gate. The honest cost of an address-only order is that
nobody can tell whether it is inside the delivery area until an associate is
reading the card.

**If they paste a Google Maps link instead**, it is read. So is a plus code
(`865RXM2G+MC`, or a short `XM2G+MC` near the base) and bare coordinates. This
matters most for parcels and for ordering on somebody else's behalf — a person
booking a delivery to a door they are not standing at cannot drop a pin on it,
but they can send a link to it.

The agent reads back the place it resolved to and asks whether that is where
the delivery goes. Nothing is saved until the customer says yes.

**A link to a town is not a doorstep.** Share a place like Timehri and the
coordinates look precise but describe a village, not a house. The agent is told
to name the area back and still ask for the exact spot. The same applies to a
link that only carries the map's viewport rather than the pin itself — the
difference is about 1.2 km, which is the wrong end of a runway.

**Ordering for somebody else** is normal. The agent takes the receiver's name
and number, and the associate's card names both people separately.

### Booking a parcel, one end at a time

A parcel needs six facts — two names, two addresses, two telephone numbers —
and nobody gives six facts in one message. So it is collected in halves, with
a button to start each, and each half is written down the moment the customer
agrees it.

```
+----------------------------------------------+
| Parcel delivery it is. 📦                    |
|                                              |
| I need two sets of details — who it comes    |
| from, and who it goes to.                    |
|                                              |
| Start with the sender?                       |
|----------------------------------------------|
| [ Sender details ]  [ Recipient details ]    |
+----------------------------------------------+
```

Whichever they tap, that half is asked for in one numbered message — name,
address, telephone number — and read straight back:

```
| Got it:                                      |
|                                              |
| *From:* Patrice Jacobs                       |
| 26 Brickdam, Georgetown                      |
| 📞 +5926129920                               |
|                                              |
| Is that right?                               |
|----------------------------------------------|
| [ Yes, correct ]  [ Change it ]              |
```

**A button cannot collect text.** WhatsApp reply buttons send back a label and
nothing else, so the customer still types the three lines. What the buttons
buy is that nobody wonders whose details are being asked for, and a mistake
costs a tap instead of a paragraph.

**The recipient's read-back settles the price too.** Their address is where the
parcel is going, so naming the area in it — *"that's Diamond on the East Bank,
is that right?"* — confirms the person and the delivery zone with one yes.

**A parcel is priced from the same tariff as everything else**, by the
recipient's zone. It used to be costed only by the distance between two pins —
which needs two pins, and since an address alone became enough to book one,
most parcels have fewer than two. Those went out unpriced, the customer told
only that the associate would confirm the cost at the uplift. ORD-00007 was
one of them.

The zone needs no pins and is already agreed in the read-back above. Where
both pins happen to exist, the distance limit still refuses a trip that is too
far — a tariff naming a village thirty kilometres away does not make the
journey possible.

**The parcel's zone is kept on the parcel, not on the customer.** A parcel
goes where the customer is not, so a zone confirmed while sending something to
Diamond must not price their own shopping next week as if they lived there.

With no agreed zone and no `PARCEL_FEE_BASE`, a parcel is still taken and
still unpriced — the associate agrees the cost at the pickup, which is the
behaviour that was there before.

**Nothing is asked for twice.** Each half is stored as it arrives, and a
partial answer keeps what was already given: correcting a telephone number
does not lose an address that was right. `parcel_status` reads both halves
back at any point, which is what makes a gap in the conversation survivable:

```
sender    : Patrice Jacobs, 26 Brickdam, Georgetown, +5926129920
recipient : Marcia Persaud, Lot 9, Diamond, East Bank, +5926100077
contents  : not said yet
```

**And the booking repeats none of it.** `create_parcel_job` reads what was
agreed, so the six facts are never retyped — a name typed a second time from
memory is exactly how a parcel reaches the wrong door.

A half cannot be confirmed before it is complete; the tool says which of the
three is missing and refuses.

### Nobody is charged a fee they were not told

**The base never charges a delivery fee higher than the one the customer
agreed.** Enforced in `place_order` and `create_parcel_job`, not asked of the
model — a prompt is a request.

| | |
|---|---|
| Nothing quoted | Checkout is **refused**, and says to call `delivery_zone` |
| Charged **more** than agreed | **Refused**, naming both figures |
| Charged **less** | Allowed — the promise is a ceiling, not a price list |
| Charged nothing | No agreement needed |

The figure becomes agreed at the **two-step read-back**: the base matches the
place, the agent reads it back, the customer says yes. That is also where a
free-delivery basket or a reward is allowed to come in under the quote without
anybody re-confirming.

**No pin is needed to price anything.** The tariff matches the words a
customer types — "Lot 9, Diamond, East Bank" — against 185 place names, on
sound as well as spelling. Coordinates play no part in a delivery charge. A
pin is still worth asking for, because it is the only thing the delivery
radius can be measured against and the only thing that becomes a map link on
the associate's card, but it is not what sets the price.

**A village the tariff has never heard of still gets a figure.** The base has
185 places and the country has more. When nothing matches, the agent tells
them the standard charge their basket carries and confirms that instead —
`delivery_zone` with `confirmed` true and no place. No zone is written to
their record, because a place is a price and nobody agreed to a place.

**A parcel quotes the whole journey, not the destination.** Pricing from both
ends made the fee fairer and made the old read-back wrong: a sender in Parika
heard *"Diamond, $1,800"* and would have been billed $6,300. The read-back now
says:

> Delivery from Parika to Diamond is $6,300.

**A taxi is quoted from the same tariff, before anything is booked.** The
opening line is fixed text from the base, not left to the model, and it
promises the figure:

```
A car it is. 🚕 Where are we collecting you from, where are you going, and
when? Tell me how many of you as well, and I will find you a car.

I will tell you the fare before anything is booked.
```

### What a delivery costs

Delivery is priced by the village or area it goes to, from a tariff the base
keeps in `data/delivery-zones.csv` — place, zone, fee, one row each. Edit it
and restart; nothing else to set. No tariff, and every delivery stays at the
flat `DELIVERY_FEE`.

```
Diamond,East Bank,1800
Vreed-en-Hoop,West Bank near,2500
Meten-Meer-Zorg,West Coast,4000
```

**Measured by road, once, with `npm run roads`.** The coordinates in
`data/zone-coordinates-review.csv` were geocoded from OpenStreetMap and the
distances beside them are straight lines from town — which is why every
inversion the tariff audit reports carries a caveat. This asks Google's
Routes API how far each place really is by road, and looks up the places OSM
had never heard of. It changes **nothing**: it writes
`data/road-distances.csv` and `data/places-found.csv` and prints where the
straight line lies most, for a person to price.

It needs `GOOGLE_MAPS_KEY` in the environment, with the **Routes API** and
**Geocoding API** enabled on that key. Without one it says so and stops. It
is run by hand and never by the base: a delivery that cannot be priced
because somebody else's API is slow is worse than a price that is a little
rough, and a road in Guyana does not move between Tuesday and Wednesday.

**What the whole job costs.** Counted off the tariff rather than guessed:
429 priced places, of which 154 already carry a coordinate and take one
Routes call each, and 275 do not and take a Geocoding call plus a Routes
call for whatever the geocoder found. So a full first run is at most **429
Routes calls and 275 Geocoding calls**.

Both are Essentials SKUs with **10,000 free calls a month, each, every
month** — the old pooled $200 credit was withdrawn in March 2025 and the
allowances are now per-SKU. Routes is the binding one at 429 a run, so the
free tier covers **23 full runs a month**; past that it is $5 per 1,000,
about $3.50 a run. Set a daily quota cap in the Cloud console anyway,
because a key that can only spend a dollar is a key you can stop thinking
about — and note that a *budget alert* is not a cap, it is an email after
the money is gone.

`TRAFFIC_UNAWARE` and a field mask of `routes.distanceMeters,routes.duration`
are what keep this in Routes **Essentials**. Traffic-aware routing is
Compute Routes **Pro**: $10 per 1,000 with only 5,000 free. Guyana has no
live traffic worth the name, so the cheaper call is also the better answer.

#### Asked once ever, not once a run

The first version asked for all 704 again on every run, even when nothing
had moved. `src/maps-cache.ts` keeps Google's reply on disk under
`data/maps-cache/`, so the ordinary run now asks **nothing** and is billed
nothing, and the script says so in as many words:

```
704 answer(s) read from data/maps-cache, oldest from 2026-12-01, 0 asked of Google and billed.
```

Same shape and the same discipline as `data/overpass-cache/`:

- **The raw body, verbatim** — not our reading of it. `geocodePlace` refuses
  an answer that is only the country's centroid, and that refusal is *our*
  judgement about Google's reply. Keeping the reply means the judgement can
  be improved without paying for the question twice.
- **A failure is never an answer.** A 500, a timeout, a reply that is not
  JSON: none are written, so the next run is free to ask again. "Google
  answered, and the answer was no route" is a different thing, and that one
  is kept — it is just as dear to ask twice.
- **The question is part of the key.** The filename carries a hash of the
  exact request — body, field mask, routing preference — so changing what is
  asked does not reuse the answer to a different question. The API key is
  left out of that hash deliberately: it is a secret with no business in a
  filename, and rotating it should not cost 429 calls.
- **Gitignored**, like the Overpass cache. Working material, regenerable,
  and not ours to redistribute.

When a road really does change — a new bridge, a street made one-way —
`npm run roads --fresh` asks everything again and keeps the new answers. It
is not the default, because the default should not spend money.

**Zones, not kilometres.** Vreed-en-Hoop is 2.8 km from the base across the
water and **16.4 km by road**. Straight-line distance under-prices exactly
the trips that cost most, and the west side is priced from the bridge.

**The West Bank was repriced from the road on 22 November 2026.** Measured,
it is the base's *dearest* corridor per kilometre — $178 against the East
Coast's $89 — which is the bridge, and is right. What was wrong was inside
the corridor: Vreed-en-Hoop was further by road than Schoonord, La Grange,
Goed Fortuin and Bagotville, and charged less than all four, because it is
the first stop off the bridge and *feels* near.

| | road | was | now |
|---|---|---|---|
| Vreed-en-Hoop | 16.4 km | $2,500 | **$2,900** |
| Pouderoyen | 17.6 km | $2,500 | **$3,000** |
| Malgre Tout | 14.7 km | $2,500 | **$2,800** |
| La Grange | 12.7 km | $3,000 | **$2,800** |
| Bagotville | 14.9 km | $3,000 | **$2,800** |
| Toevlugt | 16.2 km | $3,200 | **$2,900** |
| Wales | 20.7 km | $3,500 | **$3,100** |

Revenue-neutral across those fourteen deliveries — $41,000 before, $41,200
after. It moves money between villages to match the road rather than taking
more from the west side. `npm run tariff:check` now reports **no West Bank
inversions at all**, because it reads the road distances where they exist.

**The place is confirmed before the price is said.** The agent looks up what
the customer wrote, reads the matched name back — *"that's Diamond on the East
Bank, is that right?"* — and only then is the figure quotable. The tool will
not hand over a fee until that has happened, and will not accept a place name
the base never offered.

### Checkout is the shop's, not the agent's

Once the basket is right, the agent calls `start_delivery` and stops talking.
Everything after that is a fixed sequence run in code — six questions, each
with a right answer and no judgement in it, which makes it the wrong job for
a language model: slower, priced per message, and different every time.

| | |
|---|---|
| **1. the place** | The list, as the taxi's — or type the name |
| **2. the exact spot** | `[📍 Send location]` `[Skip]` — **or type anything the associate should know** |
| **3. the price** | The whole amount, with `[Book it]` `[Change destination]` `[Cancel]` |

**The area comes before the pin, and that order is enforced.** The area is
what fixes the charge; the exact spot is worth asking only once the customer
knows what the trip costs. The agent used to be told to ask for a pin *“as
soon as it is clear they intend to order”*, so it asked while somebody was
still reading a menu — and the figure that depends on where they live
arrived afterwards as a surprise. `request_location` now refuses a grocery
or restaurant order outright: the shop asks, at checkout, in that order. A
**parcel** may still be asked, having two ends and neither on a list.

**And “that's all” is read by the shop, not the model.** Told to hand over
when the basket was right, the agent answered *“thanks, that's your order
ready to go”* and waited — a dead end with a full basket in it, which is the
most expensive turn there is. The ordinary ways of saying it, in all four
languages, now start checkout themselves. It has to be the whole message:
*“that is all I need from the fresh produce”* is a sentence about an aisle.

Two questions before the figure, and that is the point. A street is asked
only when they skip the pin and the shop holds no address; a name only when
the shop does not know it. Both are exceptions rather than steps — walking
it showed that four messages between choosing a village and seeing a price
is three too many.

**The doorstep note rides on the pin message.** That message has three
answers, not two: send the spot, skip it, or just type *“blue gate, ring
twice”* — which is written down as the note and goes straight on to the
price. It used to be a question of its own.

#### What the checkout carries, and shows

The checkout used to pass on the goods, the village and the doorstep note, and
drop everything else that had been said. *“Allergic to peanuts”* was agreed to
in the chat and never reached the kitchen. Four things now travel with the
basket and are printed on the price, before *Book it*:

| Said | On the price | On the order |
|---|---|---|
| *“allergic to peanuts”* | `📝 For the kitchen` | the kitchen or picking ticket |
| *“after 5pm”* | `🕒 Wanted` | the wanted time, on every card |
| *“it's for Jenny”* | her name and number, and that she pays at the door | the receiver |
| *“use my points”* | `⭐ Points`, with the total already reduced | the points are spent |

**Written down when it is said, not at the end.** The agent does it with
`order_details`, because *“that's all”* starts the checkout without the agent.
Only a customer with enough points for a reward can have one taken off, and a
time is checked as before: not past, not over a week away, and one they asked for.

**A receiver's door is kept apart from the buyer's.** The street and the pin
given in the checkout belong to Jenny and to this basket. The buyer's saved
address does not move, and is never used for her, even in the same village. If
the destination changes to another village, her door is asked for again.

**Food notes typed during the checkout are heard too.** An allergy, or
*“no onions”*, typed where the base asks about the door or shows the price goes
to the kitchen as well. A time typed at the price replaces the earlier one.

**They belong to the basket.** A basket set aside comes back with its own, and
cancelling at the price keeps them. They go when the order is placed or the
basket is cleared. Swapping the only item keeps them; a basket started more than
two hours after the last was emptied begins with none.

**An allergy said first is kept.** Anything mentioned before the basket has
something in it waits up to two hours and joins the first thing they choose.

### Changing where a delivery is going

**A customer may move a delivery as often as they like, and the associate
carrying it settles every one.** The mirror of a taxi's destination change,
and settled from the opposite side for the opposite reason: a passenger
cannot be driven somewhere the driver has not agreed to, and a bag cannot be
taken somewhere the person holding it has not agreed to either — they may be
two streets from the old door, or on a run of five drops this would break,
and they are the only one who knows.

```
Customer ▸ "can you send it to Buxton instead"
Shop     ▸ "Taking it to Buxton instead makes the delivery $1,800
            rather than $1,200."
Customer ▸ "yes"
Shop     ▸ "Asked your associate about *Buxton* — nothing changes until
            they say they can take it there. I will tell you either way."

Associate ▸ ⚠️ *GRO-00002 — the customer wants it taken somewhere else.*
            Now: *Buxton*
            Was: Diamond
            Delivery $1,200 → *$1,800*
            Nothing has changed yet. Tap *Acknowledged* only if you can
            take it there.
            [Acknowledged]  [No, as booked]
```

**Acknowledged** moves the order, re-prices the delivery, carries the total
with it, and sends the associate the whole card again — it is what they will
work from at the door. **No, as booked** leaves everything where it was. The
customer is told either way, in their own language, without the agent being
involved.

### The associate can ask where exactly

`7 pin` — and the base asks the customer for that job's door. `7 location`
does the same, and so does a bare `pin` when they are carrying only one job.

```
rider ▸ 1 pin
      ◂ GRO-00001 — asked them for the exact spot.
        You will get the card again with the link on it as soon as they
        send it. Carry on; if nothing comes, ring +5926106060.

them  ◂ Your delivery associate is on the way with GRO-00001 and cannot
        find the door. Send your exact spot on the map and they will come
        straight to it — or tap Skip and they will ring you.
        [📍 Send location]  [Skip]
```

Until this, `⚠️ NO PIN — ring before you set off` left ringing as the only
move: a telephone call from a bike, to somebody who may be cooking, for a
landmark the associate then has to remember — when the customer is holding
the one device that can answer it properly in two taps.

The answer lands on **that job** and nowhere else, and the associate is sent
the whole card again with the link on it. It goes to whoever is at the door,
which on a parcel or a gift is not the person who ordered it.

**It says when it cannot help.** Outside WhatsApp's 24-hour window the base
cannot write to them at all, so instead of sending nothing it hands back the
number and says to ring. A delivered or cancelled job refuses: there is
nothing left to find.

**`pin` on its own, when they are carrying one job.** The number is a
safeguard, not a ceremony: somebody holding three deliveries who types `pin`
has not said which door they are standing at, and guessing would send the
question to the wrong customer, who would then be out at the gate for
nothing. Somebody holding one job has already said which one by holding it,
so the shortcut is theirs:

```
rider ▸ pin
      ◂ GRO-00001 — asked them for the exact spot.

rider ▸ pin                            (now carrying two)
      ◂ Which one? You are carrying 2:

        `1 pin` — GRO-00001, Ann, Diamond
        `2 pin` — GRO-00002, Pin Two, Lot 9 Buxton

rider ▸ pin                            (carrying nothing)
      ◂ You are not carrying anything, so there is nobody to ask.
        Send `jobs` to see what is waiting.
```

“Carrying” here means everything assigned to them and not yet finished with
— wider than the one-job-at-a-time limit, which counts only what is out on
the road. A job they have accepted and are walking to collect is the job
they are about to be standing outside the door of, so it counts.

**A parcel's new pin is marked as the recipient's.** A parcel addressed to
somebody else shows a map link only when the pin is known to be for *that*
door — every order copies the buyer's saved pin at checkout, and on a
delivery to somebody else that pin is the buyer's own house, so a link built
from it would send an associate confidently to the wrong place. But a pin
that arrives **after** the order was placed, in answer to *"send the exact
spot for the new address"*, is a pin for the new door by definition. Left
unmarked it was stored and then hidden: the associate was told ⚠️ *NO PIN —
ring before you set off* while the exact door sat on the record.


**A sentence is not an address.** The street step writes down whatever
arrives, because at that moment anything is presumed to be the answer — so a
customer who replied *"I need another order"* had that saved as their
address, verbatim, and an associate was sent to a sentence.

A reply that reads as a **request** rather than a place now stands the
sequence down and goes to the agent, which is what the customer was asking
for. The basket is untouched, so checkout can start again when they are
ready, and starting again is cheaper than a delivery to a sentence.

The test is deliberately narrow, because a Guyanese address is often a
landmark and refusing those would be worse than the fault it fixes:

| Taken as an address | Taken as a request |
|---|---|
| `Lot 12 Mocha Scheme` | `I need another order` |
| `the yellow house by the mosque` | `can you add rice?` |
| `second gate after the church` | `how much is delivery` |
| `Lot 4, I need another order` | `do you have channa` |

**A number anywhere in it is proof of an address**, whatever else the
sentence is doing — people type *"Lot 4, come quick"*. The same rule guards
the name question, since a question is not somebody's name either.


**And a street in the wrong village is not the village.** The pin has had
this check since a Uitvlugt pin turned up under a Mocha price; the street had
none. Choose Mocha, decline the map, type `Lot 12 Buxton Public Road`, and
the card carried a Mocha price over a Buxton address with nothing on it to
say the two disagree — Buxton is 15.5 km from Mocha and $200 more a trip.

Either one of them can be the mistake: a wrong row tapped off a list of 185
places, or a right village with somebody else's village typed into the
address. The base cannot tell, so it asks, with the figure on the message:

```
  ▸ Lot 12 Buxton Public Road

  ◂ ⚠️ You chose *Mocha*, but that address reads like *Buxton* —
    about 15.5 km away.

    Which is it? Tap *Change the village* to send it to Buxton for
    $1,800, or *Fix the address* to give me the Mocha address.
    [ Change the village ]  [ Fix the address ]
```

*Change the village* moves the delivery to the village the address names and
**re-prices it under that village** — a parcel from both ends, as ever,
because the quote on the message and the charge at the gate come from one
function and cannot drift apart. *Fix the address* puts the street question
again. Typing a better address instead of tapping either one answers it too:
the step stays on `street` throughout.

While they decide, **the door is written down under the village it names**,
not under the one being charged for. That is what stops it answering the next
question: a Buxton line recorded as Buxton cannot vouch for a Mocha delivery,
which is the rule that the Georgetown-street-in-Mocha fault bought.

The check is as quiet as the request test, and for the same reason — a false
alarm costs a real customer an extra question on every order, which teaches
them to tap past it:

| Taken as written | Asked about |
|---|---|
| `Lot 12 Mocha Scheme` at Mocha | `Lot 12 Buxton Public Road` at Mocha |
| `the yellow house by the mosque` | `Lot 5 Georgetown` at Mocha |
| `Lot 2 Bel Air Street, Mocha` — the chosen village is named in it | |
| `Lot 8 BV` at Beterverwagting — an alias of the same place | |
| `Lot 4 Little Diamond` at Diamond — a longer name containing it | |

An address the tariff cannot place at all is never a conflict: most Guyanese
addresses are landmarks, and the base has no business arguing with those.

**A pin owed outranks the service menu.** The block that catches it used to
sit below the menu, so a customer whose service had been cleared — they
tapped *Leave groceries*, asked for the menu, or came back after the
conversation went cold — sent the exact spot they had just been asked for and
was answered with *"Pick a number first and then send that again."* A request
for a map, put to somebody holding a map, and their answer thrown away while
an associate stood in the road. `7 pin` made it easy to reach: the base now
raises that question whenever an associate cannot find a door, which is not
necessarily while the customer is in the middle of anything at all.

**The pin is collected BEFORE the associate is asked.** The customer says
where, agrees the new charge, and is then asked for the exact spot — and
only then does the question go to the associate, with the door on it:

```
⚠️ *GRO-00001 — the customer wants it taken somewhere else.*

Now: *Buxton*
Was: Diamond
Click the link below for the new address:
https://www.google.com/maps?q=6.756000,-57.983000

Nothing has changed yet. Tap *Acknowledged* only if you can take it there.
   [Acknowledged]  [No, as booked]
```

Asked the other way round, as it was at first, the associate agreed to
*“Buxton”* and found out where in Buxton afterwards. Somebody deciding
whether they can carry a bag somewhere should be looking at the place, not
at a village name.

The pin waits on the **proposal**, not on the order: nothing has changed
yet, and a job whose pin moved before anybody agreed would send the
associate to a door nobody had chosen. On **Acknowledged** the address, the
charge and the pin move together. On **No, as booked** all three stay where
they were.

Skipping the pin does not block it — the question goes to the associate
with *⚠️ No pin for the new address* on it instead, which is the honest
version and lets them decide knowing what they do not know.

**The old pin goes with the old door, and a new one is asked for at once.**
The old pin was dropped on an address nobody is going to any more, and a map
link is the one thing on a card an associate would trust over the words
beside it. But a village with no link is the other failure: the words were
confirmed by the customer and the map was not, on exactly the delivery that
just became harder to find. So the moment the associate acknowledges:

```
Now send your exact spot at *Buxton* on the map and your associate will
come straight to the door — or tap Skip and they will ring when they are
close.
   [ 📍 Send location ]  [ Skip ]
```

The pin lands on **that order** and never on the customer — an address that
changed for one delivery is not where they live, and saving it as theirs
would send next week's shopping to a friend's house. The associate gets the
card again with the link on it; `⚠️ NO PIN — ring before you set off`
stands until it arrives, and stays if they skip.

**The fee and the total move together.** A bag going twice as far costs what
twice as far costs, and an order whose address changed while its money did
not is a figure somebody has to argue about at a gate.

**Words while the price is on the screen put the price up again.** They used
to go to the agent, which has no idea an order is sitting one tap from being
placed.

```
1 x Chicken Curry with Roti — $1,400
Delivery to Beterverwagting — $1,200
*Total $2,600*, cash to the associate at your door.

For *Marcia Younge*, at Beterverwagting (BV).

Shall I place it?
   [ Book it ]  [ Change destination ]  [ Cancel ]
```

**What they are shown is what they will hand over.** Food and delivery added
up, because that is the number an argument at a gate is ever about — the
same reason a taxi is quoted its fare and not its mileage.

**The tap is the read-back answered.** The name and the address are on that
message, which is what `place_order` demands before it will accept an order,
and it is right to: an order placed against a name nobody checked is a bag
at the wrong door with only the base's word for it.

**Change destination reopens the list and nothing else.** The basket is not
touched — somebody who balks at a total usually wants a different address,
not no dinner. **Cancel** leaves the basket where it is, to come back to.

**It books through `place_order`**, the same tool the agent uses, so the
stock, the reward points, the quote gate and the dispatch are one set of
rules rather than two. The only difference is who calls it: a tap on the
price rather than a model judging that the moment has come.

**A parcel goes through the same six steps**, with three differences that
matter. The agent still collects the two halves and the contents first — a
name and a telephone number are given in conversation and nowhere else — and
`start_delivery` refuses until it has them. The place, the pin and the street
belong to the **recipient**, so they are written to the parcel draft and
never to the customer, who is somewhere else entirely; a pin saved the wrong
way would quietly move where next week's groceries go. And the fee is
collected from the **sender** at the pickup, so the gate says so:

```
📦 A box of documents, about 2 kg
To *Ravi Persaud* at Lot 12 Second Street, the yellow house
*Delivery $1,800*, collected from you when it is picked up.

Shall I book it?
   [ Book it ]  [ Change destination ]  [ Cancel ]
```

It books through `create_parcel_job`, as a basket books through
`place_order`: one set of rules per kind of job, one sequence in front of
both. A parcel has no kitchen to confirm it either, so what the customer is
told is that it is booked and that an associate taking it is the next thing
that happens.

**A tap that arrives at the wrong step is never written down as an answer.**
A button from a message further back — `Nothing to add`, tapped while the
street was being asked for — used to become somebody's address, and the
associate was sent to a button id.

**When the base cannot place what they typed, it shows them the list.** This
is the taxi's place picker, asked by another service: the same rows, the same
corridors, the same ways out — and priced from the delivery tariff, which is
the figure those rows have always carried. It is sent by the base itself, not
by the agent, so it cannot be replaced by a third round of *"which area is
that?"*

```
them ▸ by the big mango tree

   Where are we delivering?
     ▸ Georgetown
     ▸ East Coast Demerara
     ▸ East Bank Demerara
     ▸ West Bank Demerara
     ▸ West Coast Demerara
     ▸ ✏️ Type the name      Quicker than scrolling — any spelling will do
     ▸ ⬅️ Main menu

   Which part of East Coast Demerara?
     ▸ Better Hope          $1,000
     ▸ La Bonne Intention   $1,000
     ▸ Plaisance            $1,000
     ▸ More places          45 more places, nearest first
```

**A tap is the agreement.** The charge is printed on the row they chose,
which is a plainer yes than any read-back in words — so the place and the fee
are settled together, and the gate that refuses to charge more than was
quoted is satisfied by the tap itself.

**Then the pin, straight away**, while they are still thinking about where
they are:

```
*Beterverwagting* — got it, delivery is $1,200. Send your exact spot on the
map and the associate will come straight to your door.
   [ 📍 Send location ]   [ Skip ]
```

Asked here rather than at checkout, which is where it was missed often enough
that `⚠️ NO PIN — ring before you set off` is on a great many associate cards.
Skip is an answer: the place and the charge stay settled and the street
address is taken in words.

**Two places of one name come as a list, not buttons.** A button title is cut
at twenty characters, and *Golden Grove East Coast* and *Golden Grove East
Bank* are the same word by then. A row gets twenty-four and a line under it,
so the price that tells them apart is on the screen beside the names that do
not:

```
There is more than one *golden grove*, and they are not the same price.
Which one?
   ▸ Golden Grove East Coast   $2,800 — East Coast far
   ▸ Golden Grove East Bank    $2,000 — East Bank
```

**One function settles a delivery place, whichever way it was chosen** —
`settleDeliveryPlace` in `delivery-place.ts`. A tapped row and a typed
address that was read back arrive at the same code, so they cannot drift
apart on price. It carries the rule that is easiest to get wrong twice: a
**parcel** is priced from both ends, and its zone belongs to the parcel
rather than to the customer, because a parcel goes where the customer is
not.

**Spelling is not what the customer is being asked about.** Names are matched
on how they sound, so all of these reach the same village:

```
Diamon · Dimond · Daimond          → Diamond
Pouderoyan · Powderoyen            → Pouderoyen
Freed en Hoop · Vreedenhoop        → Vreed-en-Hoop
Monrepos · Mon Repose              → Mon Repos
Hazlington · Haslinton             → Haslington
Fergenoegen · Vergenugen           → Vergenoegen
```

`v`, `w` and `f` are one sound; `oe`, `ou` and `oo` are all `u`; `ij`, `ei`
and `y` are `i`; doubled letters collapse and a trailing `e` is silent. So
*Vreed-en-Hoop* and *Freed en Hoop* are the same word — `fred en hup`.

**Three things it refuses to guess at.**

*A longer word is not a village.* `Diamondback Street` is not Diamond, because
matching is on whole words. Written as one word, though — `Vreedenhoop` — it
still lands, but only for names that have a space in them.

*The more specific village wins.* `Metin Meer Zorg` is spelled one letter off
Meten-Meer-Zorg and contains Meer Zorg perfectly — a different village $1,400
cheaper. A name accounting for more of what the customer wrote beats a
better-spelled shorter one, because a quietly cheap quote is the worst
outcome: nobody questions it.

*Two villages share a name.* Golden Grove is on the East Bank and the East
Coast, $800 apart, and Friendship likewise. The agent is given both with their
prices and has to ask.

**What the customer agreed is what the order is charged.** The zone is saved
against them by name, never as a figure, so a price changed in the tariff
reprices the next order rather than leaving one nobody charges. The order keeps
the zone it was charged under, so a month-old receipt still says where it
went:

```
Goods $3,200
Delivery Diamond $1,800
*Total $5,000* — paid in cash
```

**Free delivery is for groceries only, over $100,000.**

`FREE_DELIVERY_OVER` waives the charge on a basket off the base's own
shelves, and on nothing else. A restaurant order is somebody else's food —
the kitchen keeps the margin and the delivery is the only thing the base
earns on it, so giving that away on the biggest trips of the day is working
for nothing. A parcel and a taxi have no goods at all: their fee *is* the
job.

It is tested before the zone, so a basket over the threshold is free wherever
it is going. That is deliberate — at $100,000 the basket pays for the
distance.

**It also decides who earns reward points.** Points come off the delivery
charge, so a free delivery earns nothing. At $100,000 that is a rare enough
order not to matter; at the $10,000 this was set to before, every large
grocery order would have earned a customer nothing at all.

`/health` reports `deliveryZones` — how many places are priced. Zero means the
flat fee.


### The whole job on demand

`7 details` — everything about one delivery, from the record as it stands now.
A bare `details` does the same when they are carrying only one job, and the
listing-and-refusing is the same as `pin` above.

```
rider ▸ 1 details
      ◂ 📋 *GRO-00001* — on the way, booked about 20 minutes ago

        *Pick up:* A Taste of Guyana, Sheriff Street
        Click the link below for the pickup:
        https://www.google.com/maps?q=6.804200,-58.140900

        *Deliver to:* Ann Persaud
        Lot 8 Beterverwagting, blue gate
        Ring when you reach the corner
        📞 +5926105959
        Click the link below for the delivery address:
        https://www.google.com/maps?q=6.804200,-58.040900

        *Collect $6,100 cash* from the customer
        $4,900 goods + $1,200 delivery

        *What it is:*
        2 x Rice
        1 x Cooking oil
```

The job card is sent once, at the moment the job becomes theirs, and WhatsApp
then buries it. An associate three drops later who needs the customer's
telephone number has to scroll back past everything since — and the card they
find that way may be the one from **before** the address changed. This answers
at the bottom of the chat, where they are typing, from the record as it is now.

**Fuller than the card, because it was asked for.** The job card is read
one-handed at a gate and earns its brevity: it gives the split, not the item
prices, because the question at a door is *what is the delivery costing me*.
Somebody who stops and types `details` wants the lot, so this adds what is in
the bag — the line that answers "is the roti in there?" without ringing the
shop.

**A taxi's details are its trip**, and the two existing cards already say that
in the right words for each end of the journey: before the pickup, who to
collect, from where, and the safety code; once the passenger is aboard, where
they are going now and the fare — and *not* the code, which is spent. Asking
for details does not reprint it.

**A parcel's money is at the other end.** The sender pays at the uplift, so the
figure is printed in the uplift block rather than at the door, and once the
parcel is in the associate's hands it says it was paid rather than asking for
it again. The agent says the same: it used to be told *“collected on delivery”*
when it booked one, so a sender could have heard that the other person pays.

**Theirs, or nobody's.** A job somebody else is carrying is somebody else's
customer — their name, their number, their door — so it is refused by name:

```
rider ▸ 3 details
      ◂ GRO-00003 is out with Rider Two, so its details are not yours to read.

        Send `jobs` to see what you have and what is waiting.
```

A job on the waiting list that nobody has taken is fair to read: anybody on the
list may take it, and `jobs` already shows what is on it.
### Status messages

| | |
|---|---|
| Confirmed | "Order ORD-7 is confirmed. We'll let you know when it's on the way." |
| On the way | The total to pay, and the delivery code |
| Delivered | Thanks, whether the code was confirmed, and a meal sign-off for food |
| Cancelled | The reason, in plain words |

**Ready is deliberately not sent.** From the customer's side, food waiting on a
counter is indistinguishable from food still cooking.

---

### Who thanks whom

**The base thanks the customer, never the kitchen.** A restaurant order used
to close with *"Thank you for ordering from A Taste of Guyana Roti Shop &
Bakery!"* — the base thanking somebody on a kitchen's behalf, for a
transaction the kitchen was not party to. The food is the kitchen's; the
order, the delivery and the whole conversation are the base's.

| Kind | Thanks | Wish |
|---|---|---|
| Restaurant | Thank you for choosing Next Minute Delivery! | *Enjoy your meal! 🍽️* |
| Grocery | Thank you for shopping with us! | *Hope it's all just right! 😊* |
| Parcel | Thank you for choosing Next Minute Delivery! | *Thanks for trusting us with it. 📦* |
| Taxi | Thank you for choosing Next Minute Delivery! | *See you next time! 👋* |

**The wish is unchanged** and still belongs to what was actually delivered —
a meal is still wished over as a meal, and a grocery line never names the
shop it was packed in.

## 6. Delivery codes

Every order gets four digits. The customer receives them with the "on its way"
message and reads them out at the door.

**No operator message ever contains the code** — not the job card, not `jobs`,
not the base's alert, not the export. A code the associate can read off their
own screen proves nothing.

A **taxi's safety code is a different thing in a different column**, and the
driver is meant to read that one out: it proves the car, not the passenger.
See [chapter 8](#8-taxis).

The associate's card carries no *Delivered* button when a code is expected.
Typing the four digits **is** the delivery.

| What happens | Result |
|---|---|
| Correct code | Delivered, and the customer is told "Delivery code: confirmed" |
| Wrong code | Refused, with the tries remaining |
| Five wrong | The code is spent — a food order delivers unverified; a parcel goes back |
| `No code` | Food delivers unverified, and the base is told who and why |

**A code attempt tells you nothing about somebody else's order.** Type a code
against an order that is not yours and the only answer is *"That code is not
correct for ORD-00023"* — never whether it was delivered, cancelled or is still
out, and never against that order's try counter. An order number is four digits
and sequential, so anybody could type one.

**An order you finished yourself is different.** You carried it, and on a parcel
you collected the money, so typing its code tells you plainly what became of it:

```
associate ▸ "67 4417"

✅ ORD-00067 is already delivered.

The code was confirmed at the time. Nothing more is needed on it.
```

A parcel that went back says so, and why — the code would not match, or there
was nobody to receive it. Nothing is counted against a code that is already
settled, and a wrong code on a finished order reads the same way: the order is
over, so which digits you typed no longer decides anything.

**When the delivery is for somebody else**, the buyer is told to pass the code
on. WhatsApp will not let the base message a number that has never written in,
so the buyer is the only route to the recipient.

**And the code is that recipient's way back.** Typing those four digits to the
base reaches the order — but only from the number the order is addressed to,
because four digits are guessable and the number is the proof. See
[chapter 4](#4-for-restaurants).

Turn codes off with `DELIVERY_CODE=false`.

---

## 7. Parcels

A parcel is booked, not shopped for. It needs **six facts** — a name, a number
and an address at each end — and the job carries its own copy of all six.
**Nothing is reused from a past order**, because whoever is booking may be
neither the sender nor the receiver.

Each end can be a **location pin, an address in words, or both**. Where both
exist, both are printed: the words get somebody to the street, the pin to the
gate.

### Changing where it is going

A passenger can send a booked taxi somewhere else, whether the car is still
on its way to them or they are already in it. Ask in words — *"actually can we go to Zeelugt instead"* — and the
shop re-prices the trip from the same pickup and reads both figures back:

> Going to Zeelugt instead makes the fare $5,500 rather than $700.

Nothing changes until they agree the new figure, and the gate is the same
one booking has: the base checks the fare against what it actually sent, not
against the agent's belief that it came up. Once agreed, the record changes,
the old destination and the old fare go into the trail rather than being
overwritten quietly, and **the driver is sent the card again** — they are on
the road holding one for the old destination, and a job that changed quietly
is a car that still goes to the wrong place.

| | |
|---|---|
| Before pickup | Changed here |
| **Onboard** | Changed here too, through the same gate. It used to be refused and sent to the help queue for somebody to ring back — which at a shop with no staff number set is a queue nobody reads, while the driver sitting beside them could do it in two taps. A passenger asking the base is the same event as the driver asking on their behalf |
| The **pickup** | Not changed here either. Moving where a car collects from may mean a different driver, which is a different job |

A change the passenger makes themselves also spends any question the driver
has out: leaving it open would put the old place back in front of them with
two buttons, for a trip that has already changed.

### A destination on top of the pickup

Reported from the live base: an associate's card reading **"50 m across
town"**. Two faults in four words.

**WhatsApp sends where you are standing unless you move the map.** That is
exactly right for *"where are you?"* and exactly wrong for *"where are you
going?"* — so a passenger at the kerb tapped `📍 Send location` at the
destination question and the base filed the kerb as the destination. The
driver got a drop-off link pointing at the spot he was collecting from, and
a trip nobody was taking described to the man deciding whether to take it.

The base has owned the sentence that prevents this for months — *"Not where
you are now? Drag the map, or search for the place, before you send it"* —
and used it in the agent's own `request_location` and nowhere else. **The
destination ask carries it now**, and the pickup ask deliberately does not.

Behind the asking, the guard:

```
Shawn ▸ 📍 (taps Send location at the destination question)

◂ That is the spot you are being collected FROM — about 40 m from it.

  WhatsApp sends where you are standing unless you move the map. If you
  are going somewhere else, drag the map or search for the place before
  you send it — or just tell me the area.
```

Nothing is filed. **150 metres** is the line: wider than a GPS fix wanders,
narrower than any taxi ride anybody books — nobody calls a car to cross the
same junction — so two pins inside it are one pin sent twice.

**And the card says nothing about how far the job is.** The line was a
straight one between two pins, which is not the distance anybody drives —
the river, the one bridge and the sea wall turn a 12 km line into a 25 km
trip — and a figure on a card is read as the trip. The fare already says
what the job is worth, and it is priced by the tariff rather than by a
ruler.

### Where they say they are, against where they pinned

Reported from the live base: a passenger said they were at **Timehri** and
pinned **Beterverwagting**. Nothing was said to anybody.

They are 38.1 km apart, and it is not only a wrong address — **the fare is
priced from the pickup.** The base was about to quote Beterverwagting's
$1,200 for a ride that costs $3,800 out of Timehri, send a driver to the
wrong end of the coast, and have already promised the figure.

The check itself had existed for weeks. `checkPin` reads a BV pin against
Timehri and answers *elsewhere, 38.1 km, looksLike Beterverwagting* without
being taught anything. **It was simply never called on a taxi** — all five
callers were delivery-side, and a taxi's pin goes in through the parcel
draft, which files it and asks nothing.

It is asked in `book_taxi`, where both facts exist and nothing can go round
it:

```
Shawn ▸ "take me from Timehri to Georgetown"   (having pinned BV)

◂ ⚠️ You said *Timehri*, but the spot you sent is 38.1 km away, in
  *Beterverwagting*.

  It matters for the fare: from Timehri it is $3,800, from
  Beterverwagting it is $1,200.

  Which one are you at? If you are at Beterverwagting, tap below and I
  will price it from there. If you are at Timehri, send me the spot again.
                                  [ I am at the pin ]  [ Send it again ]
```

**A pickup nobody can place is asked for a pin.** Reported from the live
shop: *"pick up from King St and take me to Timehri"* booked, and no pin was
ever asked for.

`book_taxi` is satisfied by **either** a pin or words at each end. That is
right for the destination — nobody can pin where they are going until they
get there, so words have to be enough for the far end. It is wrong for the
**pickup** when the words name nothing the tariff knows. King Street is a
Georgetown street, not one of the 185 places the tariff prices, so the base
lost three things at once:

| | |
|---|---|
| no fare | `Fare not set — agree it with the passenger`, haggled at the kerb |
| no pin | the driver has no idea *where* on King Street |
| no corridor | `offered to everyone (the pickup is not in the tariff)` rather than to the nearest |

So a pickup the tariff cannot place now asks before it books:

```
◂ Tap below to send your exact pickup point, so the driver comes
  straight to you — or tell me exactly where to look for you:
  opposite which place, or how far from which corner, and which way.
                                            [ 📍 Send location ]
```

**What they typed is never quoted back at them.** The first wording was
*"I cannot find *King St* on the map"* — the base telling a customer their
own address is wrong, in a country where most addresses are landmarks and
the tariff was then 185 village names. The base's inability to place a street is
the base's business. It asks for what it needs and leaves it at that.

**And the other way out is a landmark, not a village.** *"Opposite the
market, two lots north of the Regent Street corner"* is how people here say
where they are, and it is a better answer for a driver than the name of a
village somebody standing on a street may not use. So it is **asked once**:
answer with a pin and the trip is pinned; answer in words, any words, and
the trip books with that description on the driver's card. A second ask is
the base arguing with a man standing on a road, and the second ask is the
one that loses the fare.

**And the pin prices the trip.** The tariff was then 185 village names, so a trip
that starts on King Street could not be priced at all: the card read *Fare
not set — agree it with the passenger*, and a figure got haggled at a kerb
by two people with no figure in front of either of them.

But by then the base holds a pin, because an unplaceable pickup is asked for
one. **A pin is a place; it just carries no name**, so the nearest village in
the tariff lends it one and the trip is priced from there:

```
◂ Your fare is *$4,500*, payable to the driver — priced from
  *Beterverwagting*, the nearest area to the spot you sent. Waiting
  after pickup is charged separately.
                      [ Book it ]  [ Change destination ]  [ Cancel ]
```

**It says which village**, because a figure arrived at some other way is a
figure nobody can check, and this one is agreed with a tap. **The words are
untouched** — the driver is still sent to look for *King St*; the village
decided the figure and nothing else. And beyond the pin tolerance the
nearest village is not where they are, it is merely the closest the tariff
comes, so those still go to the driver to agree as they always did.

The same rule applies when such a trip is **redirected**: `change_destination`
prices from the pin too, or a trip that began on King Street could never be
re-priced either.

A trip with no pin now says so on the card an associate **accepts from**,
not only on the one they get afterwards — `⚠️ No pin for the pickup — ring
them`. Whether there is a map link is part of what the job is worth.

Either answer settles it: a pin, or the name of an area. **A pickup the
tariff does know is never asked** — the village prices the trip and the
driver can ring. The prompt has always asked for the pickup pin first; a
prompt is a request, not a guard.

**And the pin had to be at the right end of the trip first.** The rule for
which end a taxi pin belongs to read *"the pickup once the pickup has been
NAMED, otherwise the destination"* — so a pin arriving before anything was
named, which is the opening move of most bookings and the one the prompt
asks for, was filed as the **far end**. The base asked where they were,
was told, and wrote it down as where they were going. A Beterverwagting pin
and the word *Timehri* could sit in one booking without ever being
compared, because they were never the same end of it. The first pin is now
the pickup and the second the destination.

Found by driving it through the real webhook rather than the handlers: the
walkthrough that called the pin in directly had been passing `'pickup'`
itself, and was proving a path no customer takes.

**Both answers are real, which is why this asks rather than refuses.** A
delivery's address is a place the customer has named, and a wrong pin there
is simply wrong — that one is told to send it again and offered nothing
else. A **pickup** is different: the pin is live evidence of where somebody
is standing this minute, and the word may be the loose half. *"I'm at
Timehri"* from a passenger on the airport road is a reasonable thing to say
and a reasonable thing to be 38 km wrong about.

*I am at the pin* re-prices the trip from there and carries on to the fare
gate. *Send it again* drops the pin they have just disowned — it must not
sit there answering the next question — and asks for the map again.
**Nothing is booked while the question stands.**

Two faults turned up building it, both found by walking it rather than by
the suite. The two ends arrived as tool arguments and existed only for that
call, so the first tap had nowhere to carry the booking to and the base said
nothing at all back; they are now kept where `book_taxi` looks for them. And
`nearestPlace` carried a comment promising the tariff's spelling while
returning the lower-case map key — harmless while its only readers compared
names, and *"the pickup is now beterverwagting"* the moment one was shown to
somebody.

### When the passenger asks the base

They can also tell the base directly, and they do — a passenger in a moving
car with the chat already open does not always lean forward. **It goes
through the same gate from the other side: priced, agreed by the passenger,
then put to the driver.**

```
Shawn   ▸ "actually, take me to Zeelugt"
Shop    ▸ $70,000 → $5,500. Agreed?
Shawn   ▸ yes

Driver  ▸ ⚠️ *TXI-00013 — the passenger wants to go somewhere else.*

          Now: *Zeelugt*
          Was: Grove

          Fare $70,000 → *$5,500*

          Nothing has changed yet. Tap *Acknowledged* only if you can
          take them there.
          [ Acknowledged ]  [ No, as booked ]

Shawn   ▸ "Asked your driver about *Zeelugt* — nothing changes until they
           say they can take you there. I will tell you either way."
```

**This was the one change that skipped the gate.** Reported on TXI-00013:
the destination changed the instant the fare was agreed, and the driver was
told afterwards with the ordinary trip buttons underneath — informed, never
asked. There was no way to say *I cannot take them there*, and nothing had
asked. A delivery redirected by the customer has always been a proposal, and
so is a destination the driver raises; only the passenger's own change went
straight through.

*Acknowledged* applies it, tells the passenger, and re-sends the live card
with the new destination on it. *No, as booked* leaves the trip where it was
and tells the passenger why:

> Your driver cannot take you there, so you are going to *Zeelugt* as
> booked, *$5,500*. Message us if that does not work.

**Before anybody is carrying it**, there is nobody to ask, so the base
changes it outright — the same rule the delivery path follows.

### When the driver is the one who hears it

A passenger usually asks the person next to them, so the driver's card
carries `Change destination` once they are onboard. **The driver raises it;
the passenger settles it.**

```
Driver  ▸ [Change destination]
Shop    ▸ TXI-00001 — where are they going now?
Driver  ▸ Buxton
Shop    ▸ Asked them about *Buxton* — $3,100.
          Carry on to where you were going until they answer.

Passenger ▸ "Your driver says you are now going to *Buxton*. That makes
             the fare *$3,100* rather than *$700*."
             [Acknowledged]  [No, as booked]
```

Nothing on the trip moves while that sits unanswered: the place and the
figure are written down as a *proposal*, and only the passenger's tap applies
it. The driver is told either way, because they asked on the passenger's
behalf and are owed an answer — and a driver who thinks a change went
through drives somewhere else.

**Why not let the driver simply change it?** Because a driver who can change
the destination can change the fare, and the figure the passenger agreed is
the whole of what the base can show if one is ever disputed. It is a cash
business with no card trail; that record is the dispute resolution. It would
also create an incentive that does not exist today — a destination the
driver can edit is a fare the driver can inflate, and points are earned on
the fare as well.

It cannot be raised before pickup: there is nobody in the car to have asked.

**The safety code is said once.** A destination that changed mid-trip
re-sent the whole pickup card, which repeats three things that have stopped
being true: that the job *is yours*, who to *collect* and from where, and the
safety code with instructions to say it before the passenger gets in. That
code is the one thing on the card checked against the passenger's own screen,
and a gate offered twice is a decoration. A driver carrying somebody gets
only what is still ahead of them:

```
⚠️ *TXI-00001 — the destination has changed.*

*Now taking Marcia to:* Buxton

*Fare $3,100* — the passenger has agreed this. Collect it from them.
⏱ *Waiting:* $30 a minute, from the first minute.
[Waiting]  [Change destination]  [Passenger arrived]
```

A driver still on the way to the pickup gets the card in full, code included
— they have not met the passenger yet, which is exactly when it is needed.

**The card stays under the driver's thumb the whole trip.** A WhatsApp reply
button is spent the moment it is tapped — the message keeps its words and
loses its buttons — so a driver who tapped `Change destination` and was then
answered in plain text had nothing left on screen to tap, and no way to ask
for a *second* change. Every message sent to a driver carrying somebody now
ends in the card for that moment:

| Where the trip is | At the bottom of their chat |
|---|---|
| Driving to the pickup | `[Arrived at pickup]` `[Passenger cancelled]` |
| Standing at the kerb | `[Passenger onboard]` `[Passenger not found]` `[Passenger cancelled]` |
| Moving, with somebody aboard | `[Waiting]` `[Change destination]` `[Passenger arrived]` |
| Stopped, clock running | `[Moving]` — on its own, because everything else there is a way to end a trip without closing the clock, at $30 a minute of the driver's money |

**The first two rows were missing**, and a chauffeur found it before the
suite did. A passenger changed their destination before the car reached
them; the chauffeur was asked, acknowledged it — and was left with nothing
to tap. No way to say they had arrived, that nobody was there, or that the
passenger had called it off, until some later card happened along.

The card was written for a driver with somebody already in the car and gave
back nothing at all before that, so the change notice fell through to plain
text: the very stranding it exists to prevent, fixed for the second half of
the trip and not the first. The road to the pickup is part of the trip, and
it is the half where a passenger is most likely to change their mind.

Their own acknowledgement ends in the card too. The tap that agreed the
change spent the buttons on the message it came on, so the answer to it is
the last thing in their chat — and it carries the same buttons the job card
would.

Which also means the question *"where are they going now?"* can be answered
by tapping rather than typing: a tap on `Passenger arrived` stands the
question down and finishes the trip, instead of being written down as a
destination called `1 delivered`. A place that begins with a number is still
a place — `14 Delph Street` is an address, and only the card's own commands
are read as taps.

**While a trip is on the road, naming a place changes it.** It does not
start another. `book_taxi` clears the picker the moment it books, so
*"actually, Buxton"* looked identical to somebody beginning a fresh
booking — Buxton was taken as the PICKUP of a trip that did not exist, asked
for its exact spot in the pickup's own words, and then asked where they were
going. They had already said; they were changing it. So the picker stands
down while a taxi is live, and the agent is told which trip is running and
which tool changes it.

Until this existed, nothing could amend a booked order for any service. The
only route was `cancel_my_order`, which works while a job is still
`pending` — for a taxi that is the seconds before a driver accepts.

### The journey

| Step | Who |
|---|---|
| Booked | The agent, on the customer's yes |
| Accepted | **An associate**, tapping Accept — there is no kitchen to confirm it |
| Uplifted, cash taken | The associate, at the pickup |
| Delivered | The recipient's code closes it |
| Returned | Nobody there, or the code will not verify |

Booking offers the job to **every free associate on duty**; the first to accept
takes it, and the rest are told it has gone. That is the only broadcast in the
whole flow.

### What a parcel costs

**Priced from both ends, once the destination has been agreed.**

The tariff prices one journey — out of Georgetown — which is the right answer
for a delivery, because the base is always at one end of it. A parcel is a
two-ended job the same table can only half-describe. Priced by its
destination alone, a parcel collected in Parika and dropped in Diamond cost
what a Diamond delivery costs, and nobody was paid for the seventy kilometres
between.

| | Same road | Different roads |
|---|---|---|
| **Fare** | the difference between the two bands | the sum — in to town and back out |

The bridge is charged **once**: two places already across the river are
priced from the crossing, not through it.

| Parcel | Destination only | Both ends |
|---|---|---|
| Georgetown → Diamond | $1,700 | **$1,700** — identical |
| Parika → Vergenoegen | $6,000 | **$1,200** — same coast, ten minutes |
| Parika → Diamond | $1,700 | **$7,900** — 70 km |
| Vreed-en-Hoop → Parika | $6,700 | **$5,700** — the bridge, once |
| Parika → Georgetown | $500 | **$6,700** — a long trip for a town fare |

**It reduces to the old figure whenever the pickup is in town**, which is most
parcels. This is the same tariff asked a better question, not a second set of
prices.

**The destination must still be agreed first.** A zone is a price, and the
only thing that may set one is the customer saying yes to the place read back
to them — "Golden Grove" is two villages on different roads out of town. The pickup end is added
on top of that agreed destination, never instead of it. Where the tariff does
not recognise the pickup, the destination's own fee stands, exactly as before.

**Deliveries and taxis are untouched.** A delivery has the base at one end, so
one number describes it. A taxi is priced from both ends of the same tariff —
see *The fare*, under Taxis.

### What cannot be carried

- Weapons or explosives
- Drugs, and medicines that cannot be verified
- Cash, gold or jewellery — a bag of money on a motorbike is a robbery waiting
  to happen, and an argument afterwards about who lost it
- Live animals
- Fuel, gas, or anything corrosive or flammable — but a part or an appliance is
  fine: a fuel pump, a gas stove. A tank, a can or a bottle is not, because that
  is what fuel is carried in
- Medical or human material
- Alcohol and tobacco — the same rule that keeps them off the menus, because
  moving them is still selling them over this channel

The contents are asked for once — the associate is entitled to know what is in
their hands — and **never repeated back to the customer**. It is "your parcel",
not what is in it.

The check reads the sender's own description. It cannot see inside a bag and is
not meant to: it catches the person who tells you honestly, which is most
people.

### When it comes back

Two different things, and the sender is told which:

- **Nobody there** — a missed appointment.
- **Wrong code** — the parcel may have been offered at the wrong door. The
  sender is asked to check with the recipient about the code they passed on.

**The fee is not refunded.** The trip was made.

---

## 8. Taxis

A car for a person, booked and dispatched exactly like a parcel — **the
delivery associates drive these**. There is no catalogue, no cart and no
kitchen, so the associate who takes the job is the one who confirms it.

It needs **two ends and a passenger**. Each end can be a **location pin, an
address in words, or both**: somebody standing on a road waiting for a car can
usually drop a pin on where they are, and nobody can drop one on where they
are going until they get there.

### The places are settled before a word is said about them

Reported from the live base. A passenger wrote:

> I need a taxi from Thirst Park to go to Agricola

and was answered *"pickup at Thirst Park, going to Agricola?"*, said **yes**,
and was then asked for a pickup from scratch. The base had never heard of
Thirst Park. The model read the words, was certain, and nothing had checked.

**The cause is an order, not a prompt.** The model decided both what the
passenger meant *and* what to say about it, while the base — 429 priced
places and over twelve hundred landmarks — was consulted only later, when
`book_taxi` was finally called. So the model was free to be certain about
something nothing had verified. Better instructions cannot fix that; it is a
question of who is asked first.

`src/taxi-ends.ts` inverts it. The base reads the message, settles both ends
against **the same `priceableEnd` that prices the booking**, and hands the
agent the verdict instead of the question:

```
PASSENGER: i need a taxi from thirst park to go to agricola

[THE BASE HAS ALREADY CHECKED THE PLACES IN THIS MESSAGE. ...
PICKUP: "thirst park" — the base places this in Alexander Village, and prices it from there.
DESTINATION: "agricola" — the tariff prices this as Agricola.
THE FARE IS $800, and that figure is the tariff's. Read both places back in
your own words, say the fare, and ask whether to send a car. ...]
```

A **note**, exactly as a shared pin is a note. The agent still does all the
talking and chooses all the words — it simply cannot claim to know a place
the base could not place, because it is told which end is missing:

```
PASSENGER: come for me at the back of the sports club

PICKUP: "back of the sports club" — NOT in the tariff, not in the landmark
book, not a street the base knows.
YOU MAY NOT CONFIRM "back of the sports club". ... SAY YOU DO NOT KNOW IT, by
name, and ask which area it is in. The area is what prices the trip; their own
words are kept for the chauffeur to look for.
```

And where one end is good and the other is not, the note says to **name the
one it has** while asking for the other — so the passenger can see it was
understood and does not repeat it. That is the standing instruction about
reading back what a customer says, enforced at the point it was being broken.

#### It reads the sentence people actually write

| what they write | pickup | destination |
|---|---|---|
| `i need a taxi from thirst park to go to agricola` | Alexander Village | Agricola |
| `kitty to diamond` | Kitty | Diamond |
| `need a car, am by giftland` | Pattensen | — |
| `pick me up at stabroek market heading to mon repos` | Stabroek | Mon Repos |
| `i need to book a taxi to kitty` | — | Kitty |
| `how much from kitty to parika` | Kitty | Parika |
| `bush lot to new amsterdam` | **asks which** | New Amsterdam |

Three rules earn their place there:

- **The longest connective wins, and then the last of it.** `from thirst park
  to go to agricola` holds ` to go to ` and ` to `; splitting on the short one
  leaves "to go" stuck to the pickup. And `i need to book a taxi to kitty`
  holds ` to ` twice — taking the **last** puts the filler in front, where it
  pares away to nothing.
- **Clause by clause.** The noise and the place sit on opposite sides of a
  comma as often as not: `need a car, am by giftland` is one clause of nothing
  and one of place. But `Lot 20 Garnet Street, Kitty` has nothing to strip in
  either clause and comes back whole, because the street is what the chauffeur
  looks for.
- **A name written short.** People write `giftland`, not `Giftland Mall`.
  Taken only when **exactly one** landmark starts that way: `ministry` begins
  twenty-six of them and is no answer, and guessing between branches of a
  chain is the fault the rest of this chapter was spent removing.

#### And a fourth: which connective comes first

Reported from the live base:

```
Customer ▸ I need a car to Debbie's Bar from Kitty
             pickup: none.        destination: Kitty.
```

The bar was gone and **the pickup had become the destination.** That is the
one wrong answer a booking cannot survive: the fare is priced from the pickup
and the car is sent to the destination, so both were wrong at once and both
looked settled.

The three rules above all assume the sentence runs *pickup first*. It split on
the connective and took what came **before** it as the pickup — right for
`from Kitty to the bar`, exactly backwards for `to the bar from Kitty`, and
both are ordinary ways to say it.

**Measured before the fix**, over 11 place pairs spread across the tariff and
eight ways of writing it:

| | |
|---|---|
| sentences read | 88 |
| read the wrong way round | **66** |

Every `to X from Y` shape failed. Every `from Y to X` shape passed. Not a
patchy fault — a missing rule.

**Which connective comes first is the whole rule:**

```
from Kitty to the bar      from-word first   ->  read forwards
to the bar from Kitty      to-word first     ->  read backwards
```

`from` and the phrases built on it are the only pickup words, and nothing
else is needed: **no name in the shop holds the word.** 0 of 440 priced
places and 0 of 1,196 landmark names, so `from` in a message is always
somebody naming an end with it.

Three things the rule has to get right, each of which it was easy to get
wrong:

- **The rightmost destination word**, for the same reason the forward split
  takes the last one. `i need to book a taxi from kitty to diamond` holds a
  ` to ` inside its noise; the earliest one would make that sentence look
  reversed and hand back "book a taxi" as the destination.
- **A connective at the very start.** Every word in both lists carries a
  leading space, so none of them can match a message that *opens* with one —
  and `to Diamond from Farm` opens with one. That is the shape the fault was
  reported as.
- **Both halves or neither.** A reversed reading that leaves one end empty is
  a worse answer than the forward one, which at least names a place, so it is
  refused and the forward split runs instead.

**Measured after**, over the whole tariff — every priced place against the one
101 along, so all 440 appear at both ends, twelve shapes each: **4,000 of
4,000 the right way round.**

#### "Take me to Grove" — the verb says which end

Reported as *take me to grove gives a junk pickup*. It was **two** faults
wearing one shirt, and measured over 29 phrasings before anything changed:

| | |
|---|---|
| phrasings read | 29 |
| read wrongly | **20** |

```
take me to grove     pickup: "take me"   destination: Grove
drop me at grove     pickup: GROVE       destination: none
```

**The first costs a question.** `pick me up`, `collect me` and `come for me`
were all in the paring list and `take me` was not, so the pickup half came
back as the words `take me`, which name no place — and the shop says it does
not know where that is and asks which area it is in.

**The second is the one a booking cannot survive**, and it is the same fault
the reversed reading above exists for: *the destination became the pickup*.
`at` is not a connective, so nothing split the sentence, the whole of it
pared down to `grove`, and `grove` came back as where the passenger is
standing. A car would be sent to Grove to collect somebody who is waiting to
be driven there. `take me grove` and `take me 2 grove` are the same shape
with no connective at all.

#### And it named the wrong VILLAGE, which the sabotage found

Switching the new reading off and reading the failures showed the second
fault was worse than written above. The pickup was not merely Grove at the
wrong end — the tariff's near-match took the whole pared string somewhere
else entirely:

```
drop me at grove      pickup: CANE GROVE
drop me off at grove  pickup: CANE GROVE
take me grove         pickup: ANN'S GROVE
take me 2 grove       pickup: ANN'S GROVE
```

Cane Grove and Ann's Grove are East Coast villages; Grove is on the East
Bank. So a passenger in Georgetown asking to be taken to Grove had a pickup
confirmed in a village 30-odd kilometres the other way, and the fare follows
the pickup:

| | |
|---|---|
| what the trip costs | Georgetown -> Grove, **$2,000** |
| what it would have been quoted | Cane Grove -> Grove, **$5,000** |

**Nobody has ever said "take me" about where they already are.** So the verb
is read for what it means: the place in such a sentence is the destination,
and that is a fact about the words rather than a guess about the passenger.
It is the only one of the three readings that knows which end a place belongs
to without a connective to tell it.

What follows the verb goes through the ordinary reading, and then:

- **A `from` connective is believed**, and it is the only thing that can name
  a pickup here. `take me from kitty to grove` and `take me to grove from
  kitty` both keep Kitty.
- **Without one the pickup is dropped**, because after a convey verb there is
  nothing a pickup could be made of. `take me down to grove` leaves `down`.
- **And the one place is the destination** where no connective split it at
  all, which is what moves `grove` from the wrong end to the right one.

#### Two words, never the bare verb

The measurement that decided the shape, over the **2,852** names in the
tariff, the landmark book and the street book:

| phrase | names starting with it |
|---|---|
| `take me`, `tek me`, `carry me`, `bring me`, `drive me`, `drop me`, `drop me off`, and the `us` forms | **0** each |

| bare word | names containing it |
|---|---|
| `drive` | **49** — it is a street-type word: Bluebell Drive, Ben Proffit Drive |
| `drop` | 2 |
| `out` | 1 |
| `me` | 1 — `forget me not street` |

A bare-verb list would have eaten 49 streets to catch one phrasing. This is
the same reasoning the paring list already gives for keeping `transport` out
and `transport from` in, and the verb is only read **at the front**, where
everything before it pares away to nothing.

`tek` and `carry` are in because that is how it is said here.

#### The gap my own check hid

`drop me off at grove from kitty` came back with **both ends set to `grove
from kitty`**, naming neither. A `from` clause with no onward word is its own
shape: nothing split it, so the whole remainder pared to one string and was
handed back twice.

The check beside it **passed**, because it compared with `includes` and that
string contains both place names. Found by reading the output instead. The
checks now compare the **resolved place** exactly, and the missing branch cuts
on the `from`: destination in front of it, pickup behind.

And a second lesson from the same pass: four of the new checks pinned the
**ward** a street answers, taken from `data/streets.csv`. The suite's street
index is a **fixture**, not that file, so they failed on streets that are
simply not planted there. `readEnds` is a word-splitter; whether a street
resolves is another function's job and is checked elsewhere. Those four now
assert on the words.

**Measured after.** 4,796 checks pass, 33 of them new. Switching the convey
reading off fails **27** of those: every phrasing by name, the three
destination-as-pickup shapes, the three `from`-clause shapes, and the two
street ones. The 29-phrasing probe that opened this went from 20 wrong to
**0**, and the whole of the rest of the suite passed throughout — this is an
additional reading, not a change to the two that were there.

#### And a sentence is not an answer to one question

Fixing the split was half of it. The reversed line then reached the base and
*still* lost its destination:

```
Customer ▸ I need a car to Debbie's Bar from Kitty
◂ *Kitty* — got it.
◂ And where are you going?          ← they had just said
```

The free-text interceptor settles **one** end out of a short message, and it
ran on the whole string. The reported line is **39 characters** — under the
40-character ceiling — so it came in there, the tariff read `Kitty` out of the
words, the pickup was settled and the bar was thrown away.

The block that handles a two-ended message sits forty lines further down and
never ran, because this one returns first.

The guard is that **both** halves must be non-empty, not merely that a
connective is present. `i want to go to campellville instead` holds a
connective and names one end — `readEnds` gives it an empty `from` — and that
message is the screenshot the interceptor exists for. Testing the connective
alone would have handed it back to the agent and undone that fix. `make it
Grove` names neither end and is for the agent, as before.

It fixed a forward sentence too, by the way: `from Farm to Diamond` is 20
characters and was being hijacked the same way.

**With the reversal removed, seven checks fail**, one of them printing the
original damage verbatim:

```
{"kind":"settled","said":"Debbie's Bar from Kitty","place":"Kitty"}
```

**Still not handled, and the same both ways round:** naming both ends in the
*first* message of a booking, before the service is chosen. `taxi to Kitty
from Diamond` and `taxi from Kitty to Diamond` both select the taxi service
and then ask for the pickup, discarding what was said. That is a fault in
choosing a service, not in reading an order, and it is unmeasured.

#### Naming nowhere asks in words, with the button beside it

```
PASSENGER: come for me

ASK IN WORDS where they are, and OFFER THE LOCATION BUTTON in the same
message by calling request_location. Both, not one: the question is answered
either way and the next step is the same.
An AREA is enough to price the trip — do not insist on a pin.
```

Patrice's choice, over the button alone. The pin is an **improvement, not a
gate**: a village is enough to price and dispatch, so the car goes and the
pin is offered afterwards — and a pin arriving later already reaches the live
job (see *A pin that arrived after the booking*).

#### An answer is not a place

The first version of this had a worse bug than the one it fixed. `ok thanks`
pared down to `ok`, found nothing in any of the three books, and was reported
to the agent as an **unknown place** — telling it to say it did not know
where "ok" was and to ask which area it was in. On the commonest message in
any conversation.

A stop-list, not a length rule, because length does not separate them:
`sure`, `wait`, `cool` and `fine` are four letters, and so is `Farm`.

#### A sentence is not an address either

That stop-list fixed one word and left the sentence. Reported from the live
base: *"the agent is working erratic, it is giving me taxi routes without
being asked for them."*

It was, and the base was telling it to. This is what a passenger asking
`what time do you close` had handed to the model on their behalf:

```
PICKUP: "what time do you close" — NOT in the tariff, not in the landmark
        book, and not a street the base knows.
DESTINATION: they named no destination in this message.
WHAT TO ASK FOR, and nothing else: the pickup and the destination.
YOU MAY NOT CONFIRM "what time do you close"... SAY YOU DO NOT KNOW IT, by
name, and ask which area it is in.
```

The model was obeying. `NOT_A_PLACE` is exact-match on **single words**, so it
caught `ok`, `thanks` and `what` and nothing longer; every other sentence fell
through `readEnds`'s documented fallback — no connective, so the whole message
is the pickup — and the note announced that guess as a finding. `how much is
rice` pared down to `rice` and was reported as a place. `send me the menu`
became `menu`.

**It was every message, not an occasional one**, because nothing clears the
service: `book_taxi` clears the picked places and leaves the customer flagged
`taxi`, so a number that has booked one car is in a taxi conversation
for ever after.

**A guess is no longer a finding.** Two things make one, and neither is a
guess:

- **The sentence says which end it is about** — `endMeant`, the one copy of
  that rule, which already knows it in all four languages: *pick me up at*,
  *i'm at*, *from*, *going to*, *take me to*, *estoy en*, *我在*.
- **Or a connective split it** — `X to Y`, so what follows is a place by
  position.

With neither, the note says nothing at all and the turn runs as it did before
any of this existed. `come for me at the back of the sports club` still may
not be confirmed, because *come for me at* announces a place; `what time do
you close` announces nothing.

**And a mentioned car is not a requested car.** `asksForACar` matched the word
`car` wherever it appeared, so `my car is broken` and `i am at the car park`
read as somebody asking for one — which, with no service chosen yet, is what
turned an ordinary message into a taxi question. `taxi`, `cab`, `pick me up`
and `come for me` ask on their own; `car` and `ride` now count only where
something asks for one — *need*, *want*, *send*, *book*, *get*, *order*,
*call*, *give*, *hire*, *arrange*, *looking for*.

**What this gives up, deliberately.** A bare unplaceable answer — `vryheids
lus` and nothing else — no longer carries the do-not-confirm warning. The base
answers that one better elsewhere: `didYouMean` offers the near names as taps.
A question read as a place is a fault on every message; this is a fault on
one, and it already has a better fix.

#### Where it stays silent

- **Any service but taxi.** A grocery customer writing `deliver to kitty` is
  not booking a trip. The note fires when the service is already taxi, or
  when nothing is chosen yet *and* the message plainly asks for a car.
- **When it reads nothing.** It returns nothing and the turn runs exactly as
  it did before. This bullet was here before the code did it: for a month the
  note spoke whenever the message was not an address, which is the fault
  above. It is true now.
- `kitty to diamond` as a **first** message with no service chosen and no car
  word in it gets no note — that sentence is as likely to be a delivery, so
  establishing the service is left to the agent and the note comes on the
  next message.

It never replies, never books, and decides nothing the tariff decides. The
check that matters most is that it and `book_taxi` **cannot disagree about a
place**, because they go through the same call.

#### Three books, not two

Reported within the hour: *"this agent dont seem to know the streets that
well"*, and *"it apparently cannot place pinned location to an actual
place"*. Both were right, and both were this module asking the wrong
question.

**The street book was never consulted.** `priceableEnd` reads the tariff and
the landmark book; it does not read `data/streets.csv`. So the note said *"not
a street the base knows"* about **1,832 streets sitting in a file**, and sent
the agent off asking which area a street was in while the answer was already
written down.

One of them was worse than silent:

```
camp street   the street book:  Stabroek / Newburg / Lacytown / Alberttown / Cummingsburg
              what it answered: Newburg
```

Camp Street runs through five wards. It is also the first two words of **`camp
street prison`**, which stands in Newburg — so the *short-name rule* reached it
first and answered one ward, confidently, for a street that runs through five.
That is the fault the whole of chapter 8 was spent removing, reintroduced by
the rule meant to make `giftland` work.

So the street book is read **before** the short-name rule, and a street-shaped
phrase the book does not hold is **unknown** rather than handed to a prefix.
`streetKey` decides what counts as a street — the shop's own rule, which
demands a street-type word, and the reason `street Thirst Park = Ruimveldt`
was refused once.

```
harpy drive     -> East La Penitence        one ward, so an answer
ogle street     -> Beterverwagting          one ward, so an answer
regent street   -> asks: Lacytown / Stabroek / Bourda
camp street     -> asks, and never the prison's ward
```

**And the pin was being thrown away.** The machinery was sound —
`priceableEnd('', pin)` has always answered, within the 8 km tolerance — and
this module was calling it with a **null pin every single time**. So somebody
who shared their location and then typed "going to Diamond" was reported as
having named no pickup, while the base held a coordinate placing them inside
half a kilometre:

```
PICKUP: a location pin they have already shared, which the base places in
Kitty — say the AREA back to them, never the coordinates, and do not ask for
the pin again.
DESTINATION: "diamond" — the tariff prices this as Diamond.
THE FARE IS $1,800.
```

The pins come from the draft the shop is already holding, so an end pinned a
message ago is not asked for again. A pin beyond the tolerance is still not a
place — it is merely the closest the tariff comes, and a fare built on it
would be invented.

#### Known, but everywhere — which is not the same as unknown

Asked whether **Brickdam** was in the database. It is, as `brickdam street`
in Bourda and Werk-en-Rust, plus a police station and a secondary school in
the landmark book. Asked about **`durban st`** too, which works properly: the
abbreviation normalises, and the street-word stops `Durban` the *ward*
($500) from answering for Durban Street, which runs through five **other**
wards.

But `main st` came back **unknown** — and Main Street is in the book in ten
wards, from Cummingsburg to Amelia's Ward.

`areasForStreet` deliberately returns **nothing** for a street in more than
six wards with no delivery proving one of them. *Railway Embankment Road*
runs through 28 villages; offering three is a guess dressed as a question.
That judgement is right for the picker and wrong as a **verdict**, because
this module read the empty answer as "never heard of it" and told the agent
so. The base knows Main Street perfectly well.

That is how an agent comes to *"not seem to know the streets that well"* — it
kept disowning streets it knew.

The two are now told apart, because they deserve different questions:

```
"thirst park"  ->  unknown      I don't know it. Which area is it in?
"main st"      ->  everywhere   I know it — it runs through several areas.
                                Which one are you near?
```

The second is the better question by some distance. It confirms the words
were understood and asks for the one thing missing, which is the standing
instruction about reading things back.

```
SAY YOU KNOW "main st" — do not say you have never heard of it, because the
shop has it. Say it runs through several areas and ask which one they are
near, or a landmark beside them.
```

#### Street coverage, measured

Against the map, inside Guyana only — 214 refused names are Surinamese and
the importer's border check throws them out:

| | |
|---|---|
| distinct street names on the map that `streetKey` accepts | **1,199** |
| distinct streets the book holds | **1,154** |
| **coverage of what the key accepts** | **96%** |
| street-and-ward rows | 2,059 |
| priced places with at least one street | 308 of 429 |

```
Georgetown                60 places   54 with streets (90%)   655 rows
East Bank                 35          34 (97%)                218
Corentyne                101          76 (75%)                254
East Coast                52          34 (65%)                326
Linden Highway             7           1 (14%)                  1
```

**The import loses almost nothing; the loss is upstream** — names are refused
by `streetKey` before the book ever sees them, and the words it was missing
were the Guyanese ones. **Six of them have since been added**, and the table
above was measured before that; what moved is this:

```
                                        BEFORE   AFTER
distinct named highways streetKey takes  1,199   1,235
distinct streets the book holds          1,154   1,183
street-and-ward rows                     2,059   2,099
```

Georgetown was read ward by ward and the six were chosen off what was being
thrown away — **square, field, close, terrace, oval, court**:

```
square    Dove Square, Self Help Square, Shirley Field Ridley Square
field     First Field, Third Field, Fourth Field
close     Sunflower Close, Beverly Close, Powis Close
terrace   Walker Terrace, Bombay Terrace, Damanbeer Terrace
oval      Hipani Oval, Anwa Oval, Burdas Oval
court     Belvoir Court, Cedar Court
```

Somebody lives at every one of those and could write it as their address.
**The six that were refused matter as much**, and they are refused on
purpose:

- **bridge, roundabout, entrance, corner** — a structure or a junction is not
  somewhere anybody lives, and a street row for one would let the base price
  a delivery to the middle of a river crossing. These belong in the **landmark
  book** instead, which is where `bharrat jagdeo demerara river bridge` and
  `puriman bridge` already sit, both put there by hand. **The Berbice Bridge
  is in neither book, and nor is Kitty Roundabout** — both are real pickup
  points and both are still a gap. The gap is in the landmark book, not in
  this word list.
- **weg, straat, oost, west, polder** — Citroenstraat, Doekhieweg,
  Nurserystraat are Nieuw Nickerie, across the Corentyne. The tiles reach
  over the border and the importer already leaves what it finds there alone;
  teaching this list Dutch would undo that.

And the ones that look like gaps and are not: `Lot 45` is a house number and
not a street. The map tags **84 ways** that way, which are **25 distinct
names** — `Lot 36` through `Lot 60` — and every one is correctly refused. A
bare `Dam` is three letters and names nothing. `Plantain Walk` has its word
and is still refused, because the tariff prices a village by that name and
**the village keeps it**.

`Brickdam` itself is in that gap: one word, and `dam` is deliberately not a
road word (*"in Guyana both are part of a name far more often than a kind of
road"*), so `streetKey('brickdam')` is empty and the bare name reaches
nothing. Dropping the street-word from every name in the book would make
**832 of 1,154** reachable bare and leave **220** ambiguous — the numbered
streets, where `10th` is both an avenue and a street and must stay a
question. Not done: it is a change to a core matcher and wants its own
before-and-after pass.

#### An old pin is not where somebody is standing

Reported: the system *"seems to keep old locations or conversations rather
than focus on the more recent ones"*. It did, in two places.

**A draft is cleared when a job is booked or a picker abandons it, and not
otherwise.** `book_taxi` clears both the pins and the tapped places — *"spent,
like a parcel's: the next ride must not start with this one's pins already in
it"* — so a completed booking was always clean. The hole was the **abandoned**
flow: a fare asked and not taken, a picker opened and left. That coordinate
stayed on file, and the booking note read it out as *"a location pin they have
already shared"* however many hours later.

`getParcelDraft` now says when it was last touched, and a pin is only believed
while it is still true. The window is **`associateLocationTtlMinutes`** —
three hours by default — which already answers *"how long is a shared position
trusted before it counts as unknown"*. A passenger's pin goes stale the same
way an associate's does, and a rule about that is not a rule to have two of.

**And a cold conversation was only half forgotten.** After twelve hours of
silence the service and the browsing outlet were reset, so the customer opened
with the welcome and was plainly on a new visit — while the places they had
tapped and the pins they had dropped were still on file, ready to fill in an
end of the next trip the agent did not pass. The reset now lets go of those
too:

```ts
repo.setService(msg.phone, null);
repo.setBrowsingOutlet(msg.phone, null);
repo.forgetThePositions(msg.phone);  // <- the two clears, under one name
```

Both halves are the same complaint from opposite ends, and both were made
worse by the note: before it, a stale pin sat unread in a table, and after it
the agent was told about it in capitals.

#### And a third half: changing service

Found by re-reading the pin rule rather than from a report, and worse than
either half above, because it does not misread something a customer sent —
**it invents a place they never said and does not ask.**

A taxi files its pins in the PARCEL DRAFT. There is one set of positions per
customer and a journey is a journey, so the pickup and destination slots are
shared. The lesson above was applied to a conversation going **cold** and
nowhere else — and the service menu cleared the tapped ends while leaving the
pins exactly where they were:

```ts
if (chosen && wantsServiceMenu(text)) {
  repo.setService(msg.phone, null);
  repo.setBrowsingOutlet(msg.phone, null);
  repo.clearTaxiPicks(msg.phone);      // the ends
                                       // the pins stayed
```

So: a parcel half built, its uplift point pinned on Diamond. *"menu"*. Taxi.
The ends are empty and the draft is not, and `nextStep` reads a pin as a
settled end —

```ts
const from = picks.from || fromPin('pickup');
```

— so the passenger is **never asked where to collect them**. Answer the one
question they do get and the agent is handed this:

```
[The passenger has given both ends of the trip: pickup *Diamond*,
 destination *Kitty*. The tariff prices that at $1,800. ... call book_taxi
 with pickup_address "Diamond" ... Quote the fare and get a yes.]
```

They never said Diamond. The fare is priced from it, the model is told to
treat it as said, and a chauffeur is sent to it.

**The rule went into `setService`, not into the callers.** Eleven places
change the service and each cleared a different subset of the places: leaving
the aisles cleared neither, the checkout menu cleared neither, the service
menu cleared the ends and not the pins. One rule, in the one function all
eleven already call:

```ts
const before = getService(phone);
// ... the update ...
if (before !== service) forgetThePositions(phone);
```

**Only on a real change.** A flow setting the service it already has is
something it does to itself mid-order, and clearing then would cost a parcel
the pins it had just collected — the same fault facing the other way. The
guard is what keeps the fix from becoming the next bug.

**The door they live at is not a position.** `forgetThePositions` takes the
trip and the draft and never the pin on the CUSTOMER, which is where they
live and is meant to outlast a visit, let alone a change of mind about which
service they wanted.

Five checks fail with the one line taken out again, and the failure messages
are the fault in its own words — *"pickup \*Diamond\*, destination \*Kitty\*...
$1,800"*. Three more pass either way on purpose: they are there to catch the
fix over-reaching, not to prove it works.

A first attempt at two of those five read the taxi's opening reply instead,
and **passed with the fix removed** — the opening screen is the pickup picker
whatever the draft holds. They ask `nextStep` now, which is where the rule
lives.

#### Brickdam, by the name people use

Asked for directly: *"allow Brickdam St to be referred to as Brickdam"*.
Nobody says "Brickdam Street". And `streetKey` needs a street-type word as a
word of its **own**, so `\bdam\b` cannot see one inside `brickdam` and the
bare name reached nothing at all — for a main Georgetown thoroughfare with
the police station, the ministries and the cathedral on it.

`streetFromBareName` takes a bare name and finds the one street it can be,
where **exactly one** fits and the remainder is a single street-word:

```
brickdam   -> brickdam street    -> Bourda
lombard    -> lombard street     -> Werk-en-Rust
vlissengen -> vlissengen road    -> Queenstown
regent     -> regent street, regent road       -> asks WHICH STREET
10th       -> 10th avenue, 10th street         -> asks WHICH STREET
main       -> main street, main road           -> asks WHICH STREET
```

The bottom three were `refused` until *The same name on two streets* below;
the top three asked which ward until *A question that cannot change the
answer is not asked*.

**950** of the book's 1,154 streets can be asked for bare — the rest leave
two words over, or none, and are not a bare form of anything. Where those 950
stand today:

```
776  answered outright
 82  asked which ward      the fare moves between them
 69  asked which street    the book holds two of the name
 10  known, but everywhere
 11  never heard of
```

**Below the tariff**, so a village still wins: `Diamond` is a village, not
`diamond street`. **Above the landmark prefix rule**, so `brickdam` is the
street and not the first word of whatever building stands on it — the camp
street fault, which this module has already made once.

#### The same name on two streets

Reported: *"regent, main and 10th reach nothing."*

`streetFromBareName` answered only when **exactly one** street fitted, and
the book holds `regent road` **and** `regent street` — so it refused both,
and the shop told somebody standing on a main Georgetown shopping street
that it had never heard of it. **82** of the 950 bare names are like that:
72 open onto two streets, 7 onto three, 3 onto four. Nearly all are a street
and a road of the same name.

`streetsFromBareName` returns them all instead, **best-known first**:
deliveries, because a count is proof and nothing else here is; then how many
wards the book holds the street in, because the one the map recorded in more
places has more of it to record (`regent street` in Lacytown, Stabroek and
Bourda against `regent road` in Bourda alone; `main street` 10 wards against
`main road` 2; `church street` 14 against `church road` 1); then the name, so
the answer never changes between two calls. `streetFromBareName` is now a
one-line wrapper over it and its callers are untouched.

**This is not the Brickdam rule, and the difference is the whole of it.**
Brickdam's two wards are both $500 and the chauffeur is told "Brickdam"
either way, so that question buys nothing and is not asked. Regent Road and
Regent Street are **two different streets**, and nobody can be driven to
"Regent" — so this question is asked even when the fare is identical, because
the answer is what the chauffeur has to find.

When every candidate costs the same the **fare goes out with the question**
rather than in the message after it, which is the exchange this whole module
exists to save:

```
PICKUP: "regent" - the book holds MORE THAN ONE STREET of that name:
Regent Street, Regent Road. They are all priced alike, so the fare is known
and only the street is not.
THE FARE IS $500 ... The street question below goes in the SAME message as
the fare, not in a later one - the figure does not depend on the answer.
SAY YOU KNOW "regent" - the shop has it, and has 2 streets by that name.
ASK WHICH: Regent Street or Regent Road.
```

`titled` reads the key back the way a person writes it. Caps go after a
space and after a hyphen (Fifty-Eighth Street) and **not** after an
apostrophe, because Amelia's Way is not Amelia'S Way.

#### A word that names a kind of building

"hospital" is also two streets, and somebody who writes it bare almost
certainly means a hospital. *"Hospital Road or Hospital Street?"* is a
misleading question however politely it is put.

The landmark book says which words those are, so no list is written by hand:
count the landmarks whose **name ends** in the word.

```
school 202   church 93   station 59   nursery school 46   hospital 20
market 17    gas station 14   park 10   outpost 5   ...then 1
```

Everything else is clean — regent, main, 10th, camp, middle, north, first and
the rest of the 82. The counts fall off a cliff between 5 and 1, and
`BUILDINGS_TO_BE_A_KIND = 3` sits in that gap: one building named for a place
does not make the place a kind of building (the book holds `guyana defense
force berbice`, and Berbice is not a kind of building). **The figure is a
judgement and not a measurement, which is why it is a named constant.**

A word like that still gets its streets offered — Market Street is real and
stands in 17 wards — but the note says plainly that the word names buildings
too, and **no fare is quoted**, even when every candidate ward costs the
same. If they meant Bourda Market the figure is wrong, and a figure given
before the place is known is the fault this module was written to stop.

A list of facility words would have been my guess at Guyanese usage. The
landmark book **is** Guyanese usage.

#### A fix I measured, did not make, and then made differently

`cross` resolved to **Ross $7,700** and `high` to **Nigg $12,000**: the
tariff's matcher reaches for a near spelling before the street book is asked,
and both streets are in the book. The first attempt at this was *where the
tariff's answer is a different spelling from the words, let the street book
win* — and reading the 78 affected names killed it, because a street named
after the village it runs through is the **commonest** kind of street name in
Guyana:

```
airy hall seaside  -> Airy Hall      the road IS in Airy Hall       tariff right
enmore estate      -> Enmore                                        tariff right
tain koker         -> Tain                                          tariff right
cross              -> Ross                                          tariff wrong
```

**The word "inexact" was doing two jobs.** `airy hall seaside` reaches Airy
Hall by matching those words **exactly** — `distance 0`, a subset of the
address. `cross` reaches Ross by **changing a letter** — `distance 1`. Split
those apart and the rule works:

```
main   -> Tain, Corentyne      $12,500      (Main Street, Cummingsburg, $500)
high   -> Nigg, Corentyne      $12,000      (High Street, Kingston, $500)
cross  -> Ross, Essequibo       $7,700      (Cross Street, Werk-en-Rust, $500)
white  -> Whim, Corentyne      $12,800      (White Street, Kingston, $500)
nora   -> Dora, Linden road     $4,500      (Nora Street, East La Penitence, $500)
pope   -> Hope, East Coast      $2,800
```

**32 bare names and 14 written in full**, every one of them a street in the
shop's own book and every one priced as a village in another county. `main`
did not reach nothing; it reached $12,500.

`aStreetTheTariffMisread` asks four questions and overrides only when all
four agree:

1. Was it a **spelling** guess — `distance > 0`? A name reached by matching
   its words exactly is not a guess: `republic` is Republic Park and people
   do call it that.
2. Is the **tariff** what answered, rather than a landmark that happened to
   settle the same end?
3. Does the street book hold **these exact words** — bare, as `regent` holds
   `regent road`, or in full, as `crown dam` is itself a key? Exact means
   `streetAsFiled` hands back the very key that was typed; anything else is
   the street book's own near match, and two matchers guessing at once is not
   an improvement.
4. Does the book land **somewhere other than** the guess? `schoonard street`
   stands in Schoonord, so `schoonard -> Schoonord` is harmless and is left
   alone.

**31 of the 32 and 13 of the 14** are corrected. The book has coordinates
behind every row, which is what settles the big swings: `yang dam east` is
0.38 km from D'Edward on the West Coast Berbice, so $500 as Yarrow Dam in
Georgetown was **under**charging by $9,500; `a-line dam` is 0.29 km from
Versailles, not Line Path in Corentyne at $17,600.

**Nothing in the tariff moved**, and that was measured too. A first-letter
rule inside `findZone` — a word beginning with a different letter is a
different word — looked obviously right and made things **worse**: across
every single-keystroke slip on all 429 tariff names, correct answers fell
from 96.9% to 92.7% and **wrong answers rose from 36 to 326**, because
rejecting the right answer lets a worse one take its place. The matcher's
slack is right for villages. What was wrong was asking it about a street.

```
                       BEFORE            AFTER
bare names answered    790               776
   asked which ward     77                82
   asked which street    0                69
   never heard of       71                11
```

One left: `johns dam` now asks instead of answering John $12,600, because
the book holds `johns dam road` and not `johns dam`.

#### Charity is not evidence

Reported: *"check the mckenzie one"* — the one thing the section above said
the rule cost, and it cost more than it said.

`mckenzie -> MacKenzie $10,800` had become **Shieldstown $10,200**, written up
as $600 on one name. It is not $600. **MacKenzie is half of Linden**, the
second town in the country; `mckenzie street` is one residential street in
Shieldstown on the West Coast Berbice, a different county up a different
river. The $600 is the only part of that a fare table can see.

And `mckenzie` is not a misspelling at all. It is how the town has been
written since the mine.

**The question above was the wrong question.** It asked whether the tariff had
guessed *at all*. What it should have asked is whether the guess needed a
letter **the name's own length did not pay for**.

`allowance` gives every word of a name at least one letter of slack on top of
the one per seven its length earns, because without that floor a four-letter
village could never be misspelled at all and `Hope` would have to be typed
perfectly. The floor is a **charity**:

```
Tain        4 letters, earns 0, forgiven 1      a QUARTER of the name
MacKenzie   9 letters, earns 1, forgiven 1      a letter in nine
```

`main -> Tain` is the charity spending itself. `mckenzie -> MacKenzie` is a
nine-letter name missing a letter, which is what the slack is **for**.

Charity is enough to price a village nobody else is claiming. It is not
enough to outrank a street the shop has written down. So `slackEarned` is
`allowance` without the floor — the same `LETTERS_PER_SLIP` constant, named so
two sevens cannot drift apart — and the test is
`distance > slackEarned(target)`.

Measured over every bare form and every key in the street book. **44 names
reach this rule, 40 still override**, and all four handed back to the tariff
are ones the tariff had right:

```
ballfield            Grant 1803 $17,900   ->  Belfield       $3,200
mckenzie             Shieldstown $10,200  ->  MacKenzie     $10,800
pattenson main       asked which of three ->  Pattensen        $800
pattenson main road  asked which of three ->  Pattensen        $800
```

**`ballfield` is the worse one, and nobody reported it.** `ballfield street`
is five ways around 5.84N 57.15W at the far end of the Corentyne, so a
passenger who meant Belfield on the East Coast — 130 km away — was quoted
**$17,900 against $3,200. Fourteen thousand seven hundred dollars over.**

It is the **distance measured against the earned slack**, not merely whether
the name earned any. `plantation walk -> Plantain Walk` is two letters out of
a name that earned one, so one of the two was charity and it is still
overridden to Beterverwagting $1,200.

The three behaviour checks for this were run against the old rule first and
all three failed, which is the only reason to believe they test anything:
without the street rows in the fixture the override is never **tempted**, and
a test that is never tempted passes whether the rule exists or not.

#### A word of a name is not the name

Reported: *"check the ballfield and pattenson ones"*. Two of the four above
were checked and one of them was wrong.

**Pattensen Main Road is not the main road through Pattensen.** The map says
so plainly:

```
Pattenson Main Road    27 ways, 6.7925N to 6.8092N along 58.125W
Pattensen              relation 11212241, 6.81727N 58.11944W
```

The road runs through **Sophia**, whose marker it passes 0.17 km from.
Pattensen the village is one to three kilometres off its northern end. And
OSM spells the road `Pattenson` with an **o** while the village is
`Pattensen` with an **e** — which is the spelling the shop's tariff carries.
So somebody who types `pattenson main road` has written **the street's exact
name**, and the one-letter resemblance between the two is a coincidence of
spelling, not a typo.

What gives it away without knowing any of that geography: **the tariff
matched one word of the three.** `findZone` already refuses a near spelling
when what is left over could itself be a place — but `main` and `road` name
nothing, so nothing stopped it.

#### And that rule alone is worse than the one it fixes

Asked of *every* match rather than only of spelling guesses, "did it account
for everything typed" moves **63** names, and most of them it moves are right
where they are:

```
enmore estate         Enmore $2,200      ->  Haslington $2,800
tain koker            Tain $12,500       ->  Miss Phoebe $12,500
ogle airstrip         Ogle $1,000        ->  Goedverwagting $1,000
vreed-en-hoop street  Vreed-en-Hoop      ->  Plastic City
vryheid's lust road   Vryheid's Lust     ->  Better Hope
```

Enmore Estate is in Enmore. Tain Koker is in Tain. Ogle Airstrip is in Ogle.
**A street named after the village it runs through** is the commonest kind of
street name in Guyana, and it is this same family of names that killed the
first version of this whole rule, two sections up. They reach their village
at `distance 0` — the words typed, exactly — and a name typed exactly is not
a guess however much else is in the phrase.

So the word count is asked **only of a spelling guess**. Measured that way it
moves two names, and they are the two:

```
                       BEFORE            AFTER
bare names answered    777               776
   asked which ward     81                82
   asked which street   69                69
   never heard of       11                11
```

#### A village in a street's name is not the street's village

Reported: *"do the john smith one."*

This is what the 63 were really showing. The same fault exists at
`distance 0`, where no spelling rule can ever see it, and it cost more than
anything else in this module:

```
john smith           New Haven $500        priced as John            $12,600
spring view avenue   Festival City $500    priced as Spring Garden   $17,000
diamond new scheme   Great Diamond $1,800  priced as New Scheme      $17,200
rupert craig         the East Coast highway  priced as Craig, East Bank
```

`John` is a village on the Corentyne. **John Smith Street is in New Haven,
Georgetown, a hundred and ten kilometres away**, and the tariff matched the
word `john` *exactly* — so the slack rule had nothing to measure and the word
count could not tell it from Enmore Estate.

**So it is asked of the map**, which is the one thing that can tell the two
apart. Both the village the tariff named and the ward the street book filed
the street under are tariff places, and `place-coords` holds a coordinate for
151 of them. A street named after the village it runs through *is* in that
village. A street whose name merely contains one is not:

```
enmore estate road    Enmore          -> Haslington            0.9 km
tain koker road       Tain            -> Miss Phoebe           0.5 km
vryheid's lust road   Vryheid's Lust  -> Better Hope           0.6 km
ogle airstrip         Ogle            -> Goedverwagting        5.8 km
second cross street   Second Compound -> Woodley Park          7.8 km
crane place           Crane           -> South Ruimveldt Park  8.4 km
--------------------------------------------------- the gap -----------
street peter's street Peter's Hall    -> Triumph              14.4 km
rupert craig          Craig           -> 28 East Coast wards  14.6 km
unity place           Unity           -> Tucville             23.3 km
d'andrade street      D'Edward        -> Newtown              89.1 km
john smith            John            -> New Haven           109.7 km
diamond new scheme    New Scheme      -> Great Diamond       146.6 km
```

**The gap is the evidence.** Of the 60 names that reach the test, the nearest
one that should move is 14.4 km out and the furthest one that should stay is
8.4 km, with nothing at all in between — so the threshold is not a balancing
act, and any figure from 9 to 14 picks out the same 26 names.
`ITS_OWN_VILLAGE_KM` is 12 because that is the middle of the gap. It is a
straight line and not a road distance on purpose: the question is not how long
the drive is, it is whether these are the same place, and a straight line
cannot be made wrong by a road the map is missing.

The geography is only asked once the tariff has been caught explaining **part**
of what somebody wrote. A whole name typed on its own is a village somebody
named, whatever street the book holds of that name — `linden` is Linden, the
second town in the country, and not `linden drive` in Enterprise 92 km away;
`republic` is Republic Park, `hope` is Hope, `craig` is Craig.

**26 names move.** Four are the family that was reported. The rest are the
same fault in other clothes, and one group runs the **same way** the reported
ones do — the tariff matching a fragment of a ward name and undercharging by
a county:

```
south first street    South Ruimveldt $500  ->  Rose Hall    $12,200
south second street   South Ruimveldt $500  ->  Rose Hall    $12,200
hossana street south  South Ruimveldt $500  ->  Rosignol     $10,100
mcrae street north    North Ruimveldt $500  ->  Rosignol     $10,100
welcome street south  South Ruimveldt $500  ->  Rosignol     $10,100
ali street (north)    North Ruimveldt $500  ->  Rosignol     $10,100
```

The map holds `south first street` in Rose Hall and **nowhere else**. `south`
is half of a ward name and names no place on its own, so the shop was quoting
Georgetown's cheapest fare for a street in Berbice. That matters beyond the
money: a rule that only ever moves the fare *down* is a discount wearing a
measurement's clothes, and this one goes twenty-four times dearer when the map
says so.

`rupert craig` becomes **"this road runs through a lot of the country — which
part are you near?"**, which is the honest answer: Rupert Craig Highway is the
East Coast highway and the book holds it in 28 wards, far too many to offer
three of as a question.

Across all 2,147 phrases the street book can be asked for — every key in it
and every bare form of one — the movement is:

```
                       BEFORE            AFTER
settled                1,800             1,795
   asked which ward       217               220
   asked which street      69                69
   runs everywhere         34                35
   never heard of          27                28
```

**What it costs, and it is small for once.** `crane place` stays at Crane
$3,000 though the book files it in South Ruimveldt Park at $500 — 8.4 km is
across the Demerara and inside the gap, so the rule does not reach it. And
`second cross street` stays at Second Compound $8,200 against Woodley Park
$9,000, 7.8 km and $800 apart. Both are left where they are rather than
narrowing the gap to catch them, **because the gap is the evidence**, and
spending it to recover $800 would leave the other 26 standing on a figure
somebody chose.

**Silence when it cannot be measured**, which is this shop's standing rule
about coordinates. Four names reach the rule with the village unplaced —
`1st street grove` and its three neighbours, all answered Grove $2,000 where
the book says Craig or Great Diamond — and all four keep the tariff. Grove is
the only ward in the whole street book without a coordinate, and it is the
tariff's own answer in every one of those four, so the other unmeasurable
case (*every* ward unplaced) cannot be reached at all with today's books. The
guard against it stays regardless: without it an unmeasurable name would
compare `Infinity > 12` and be overridden on no evidence whatever.

**Two that are worse than before, and both are malformed map keys rather than
anything a passenger types.** `street john` — the map's mangling of St John
Street — went from John $12,600 to *never heard of it*, which is at least
honest about not knowing. And `road georgetown to rossignol` now answers
Belladrum $6,900 where it answered Georgetown $500; the road runs the sixty
kilometres between the two and neither answer is right, but the book's is at
least the ward the map recorded. If a passenger ever types either, the right
fix is for that road to be held in its wards the way Rupert Craig Highway is,
not for the rule to special-case a name.

#### The wrong word for a road

Reported: *"do the spring view one."*

The fix above was right, and the map says so plainly. `Spring View Avenue` is
a residential way at **6.78534, -58.12844**, 0.22 km from the Festival City
marker, and the only Spring Garden on the map is the hamlet `No. 75 or Spring
Garden` at **5.91435, -57.14796**, 145.5 km away down the Corentyne. $17,000
against $500.

**But it only worked for somebody who writes "avenue."** The book holds one
row for that street, and most roads in Guyana are *streets* — so "Spring View
Street" is the phrase that comes to hand. It reached nothing at all, the
override never fired, and the whole $16,500 was lost to a one-word slip:

```
spring view avenue  ->  Festival City $500       correct
spring view         ->  Festival City $500       correct
spring view ave     ->  Festival City $500       correct
spring view street  ->  Spring Garden $17,000    the fix bypassed
```

So a phrase ending in a road word now falls back to the name with that word
taken off — **but only when the street book cannot place the phrase as
written**, and that is the whole care of it. The book has a near matcher of
its own, and where it finds something, reaching past it would be two matchers
guessing at once:

```
victory street      the book finds `victor street`       left alone
waterlily street    the book finds `watterlily street`   left alone
hibuscus street     the book finds `hibiscus street`     left alone
jasmaine street     the book finds `jasmine street`      left alone
spring view street  the book finds NOTHING               the bare name
```

Those four matter because the naive rule — drop the word, use the bare name —
gets every one of them wrong. `victory street` is Victor Street in Georgetown
at $500; the bare `victory` is Victory Valley in Linden at **$10,800**.

**And the bare name is read out of the street book alone, never off the
tariff.** The obvious way to write it was to resolve the bare name through the
whole resolver, and that hands it back to the tariff, which answers a bare
*village* name. Measured, that turned **174 honest "I don't know"s into
confident village fares** — `crabwood road` into Crabwood Creek $17,900 where
the book says MacKenzie, `canal road` into Canal Number One $4,500 where the
book says North Ruimveldt $500. Somebody who wrote a road word asked about a
road.

Measured over every bare name in the book against street, road, avenue, lane
and drive — 3,878 phrases, of which **3,688** change:

```
                                                    BEFORE -> AFTER
settled, and the fare moves                                     60
settled -> asked which ward                                     20
"never heard of it" -> settled                               2,962
"never heard of it" -> asked which ward                        327
"never heard of it" -> asked which street                      283
"never heard of it" -> runs everywhere                          36
-------------------------------------------------------------------
settled on a place the street book does not name                 0
went backwards to "never heard of it"                            0
```

The 60 are the families the rule above already corrects, reached through the
other word — `spring view` $16,500, `john smith` $12,100, `south first`
$11,700 *up* to Rose Hall, `high palm` $11,500, `canjie pheasant` $10,400,
`d'andrade` $9,500, `de souza` $3,000. The 20 stop answering and start asking,
which is the honest move.

**The 3,608 that stop being unknown are the larger half, and the reason this
was worth the risk.** The shop was telling somebody who named a real street,
and chose the ordinary word for it, that it had never heard of the place —
which is the complaint this whole module was opened on.

#### One copy of the word list, which cost 29 streets

Finding the above cost this, and it is the worse bug of the two.

`streetKey` says which words mean a road. The street book's bare-name lookup
needed the same test and **had its own copy of the list** — under a comment
reading *"the same vocabulary streetKey tests for, because a rule about what
names a street is not a rule to have two of."* It was the second copy, and it
went six words out of date the moment *square, field, close, terrace, oval*
and *court* were added.

So **29 streets were in the book and unreachable by their bare name**:
`belvoir court` was filed in New Haven and `belvoir` found nothing. Every
street the six new words brought in was reachable only by typing its road word
exactly right — which is the very thing the section above exists to stop
mattering.

One list now, exported as `isStreetTypeWord`. Across the 2,147 phrases the
book can be asked for *correctly*:

```
                       BEFORE   AFTER
settled                 1,795   1,806
   asked which ward       220     216
   asked which street      69      78
   runs everywhere         35      33
   never heard of          28      14
```

**Asking the book once, too.** `aStreetUnderAnotherWord` first asked
`streetAsFiled` and `areasForStreet` itself, both of which run the near
matcher over all 1,183 names, and both of which its callers had already
asked — three times over on every street-shaped phrase that failed. The
2,147-name sweep went from 28 seconds to **over ten minutes** before that was
noticed. One of the two is also enough: `areasForStreet` resolves its key
through the very same `nearestKnownStreet`, so a street the book can place at
all has a filed name.

#### An ampersand is the word "and"

Found while checking `diamond new scheme`, which was right.

`plain` strips punctuation so that *Vreed-en-Hoop* and *vreed en hoop* are one
name. An ampersand went the same way as every other symbol — swept out, not
read — so `Cove & John` became `cove john`. The tariff carries **Cove and
John at $3,000**, the shop could not find it, and it answered **John** on the
Corentyne at **$12,600** instead.

It runs both ways, because the tariff writes one of its own names with an
ampersand. Six names carry an `&` or the word *and*, and **every one of them
failed in one direction**:

```
Stevedor & Postal Scheme            typed "and"  ->  nothing
Cove and John                       typed "&"    ->  John, $9,600 over
Free and Easy                       typed "&"    ->  nothing
Rising Sun New Amsterdam and Canje  typed "&"    ->  New Amsterdam
Eliza and Mary                      typed "&"    ->  nothing
Number 78 Eliza and Mary            typed "&"    ->  nothing
```

OpenStreetMap itself writes the village `Cove & John`, which is how the fault
was found at all.

**The obvious fix was worse, and was measured.** Dropping the word *and* as
well, so both spellings met in the middle, fixed all six — and cost **84 more
wrong answers** across the 117,033 single-keystroke slips on the tariff,
95.3% correct down to 95.0%:

```
                            BEFORE   dropping "and"   & as the word
answered CORRECTLY         111,495      111,183          111,494
answered the WRONG place       256          340              256
not answered at all          5,282        5,510            5,283
```

The matcher's slack is counted per word and against each word's length, so
taking a word out of a name leaves less to tell it from its neighbours. This
is the same measurement that rejected the first-letter rule inside `findZone`,
and it rejected this too.

**The right-hand column is exact rather than sampled, and it did not need the
whole sweep.** The change is one line — an `&` becomes the word — which is a
no-op on every string that has no `&` in it, and exactly one tariff name has
one. So the only answers that can move are that name's own, and all 547 of
its single-keystroke slips were measured: 546 correct became 545, nothing
answered the wrong place either way, and the one slip that moved is
`stevedor postal scheme` — the ampersand deleted altogether, which is the
very case left unfixed below. The whole 117,033-slip sweep was then run
anyway, and returned those three figures exactly.

So **the ampersand becomes the word and the word stays.** Only one tariff name
has an `&` in it, so only that name's spelling moves, and nothing else in the
matcher is touched.

What is still not fixed, deliberately: leaving the joining word out
altogether. `Cove John` still answers John, and `Eliza Mary` still reaches
nothing. That is the case the rejected version would have caught, and it cost
84 wrong answers to catch it — so it is left alone, and written down here
instead.

#### The same fault where there is no street to check

`diamond new scheme` itself was right, and the map says so:

```
Diamond New Scheme   way, secondary   6.70602, -58.17552   East Bank
Great Diamond        way, village     6.71064, -58.17625   0.52 km away
No. 77 New Scheme    node, hamlet     5.90199, -57.14507   ~146 km away
```

The only New Scheme on the map is the Corentyne hamlet, and Diamond and Great
Diamond share a tariff coordinate and a $1,800 fare — so every spelling of it
settles correctly.

**But the geography rule can only protect names the street book holds.** A
place name the shop has no record of reaches the same fault with nothing to
check it against. Measured over every place the map names — hamlet, village,
town, suburb, neighbourhood — that the tariff does **not** carry: **38 of them
are answered with somewhere more than 12 km away.** The worst:

```
147 km  Herstelling New Scheme  -> New Scheme $17,200   ~Herstelling     $1,600
154 km  No. 79 or Kingston      -> Kingston $500        Kingston Corentyne $17,400
122 km  No. 44 or Good Hope     -> Good Hope $1,800     Good Hope Corentyne $14,800
117 km  No. 49 or Mary's Hope   -> Hope $2,800          Mary's Hope Corentyne $15,200
 94 km  No. 25 Industry         -> Industry $1,000      the Corentyne, not East Coast
 92 km  No. 6 or Prospect       -> Prospect $1,600      the Corentyne, not East Bank
 91 km  Cove & John             -> John $12,600         Cove and John     $3,000
 25 km  Craig Milne             -> Craig $2,800         Craig Milne is in Linden $10,800
 23 km  Catherina Sophia        -> Sophia $800          West Coast Berbice
```

**The `No. N or Name` family is the sharp one, and it undercharges.** The
tariff deliberately carries disambiguated pairs — *Kingston* and *Kingston
Corentyne*, *Good Hope* and *Good Hope Corentyne* — precisely so a passenger
can be asked which one they mean. But the Corentyne lays its villages out by
lot number, and the map writes them `No. 79 or Kingston`. The shop matches the
Georgetown twin on the shared word and quotes **$500 for a $17,400 fare**.

Only `Cove & John` was fixed there, because only that one was a spelling
fault. The `No. N or Name` family is dealt with below.

#### The Corentyne is numbered, and the tariff carries the names

Reported: *"do the no. 79 or kingston one."*

The map holds **117 numbered villages** between the Abary and the Corentyne
river, and writes them the way people there say them — `No. 79 or Kingston`,
`No. 44 or Good Hope`. The tariff carries the *name* half of most of them,
usually with a county on the end to tell it from its Georgetown twin:
**Kingston Corentyne**, **Good Hope Corentyne**, **Mary's Hope Corentyne**.

So `no. 79 or kingston` matched the word *Kingston*, found the **Georgetown**
ward, and quoted **$500 for a $17,400 fare**. A hundred and fifty-four
kilometres, and the cheapest fare in the book for one of the dearest.

**Measured over all 117: eight answered a place more than 12 km from where the
village actually is.** 88 of the 117 sit within 500 m of a priced place, so
the map and the tariff mostly agree already — these eight are where they do
not:

```
No. 79 or Kingston     Kingston $500        153 km off   Kingston Corentyne  $17,400
No. 44 or Good Hope    Good Hope $1,800     122 km off   Good Hope Corentyne $14,800
No. 49 or Mary's Hope  Hope $2,800          117 km off   Mary's Hope Corentyne $15,200
No. 54 or Union        never heard of it                 Union Corentyne     $15,600
No. 47 or Rising Sun   never heard of it                 Rising Sun Corentyne $15,100
No. 69 or Friendship   never heard of it                 No. 69 Friendship   $16,600
---------------------------------------------------------------------------------
No. 25 Industry        Industry $1,000       94 km off   nothing of that name is priced there
No. 6 or Prospect      Prospect $1,600       92 km off   likewise
```

**No new code was needed.** `priceableEnd` already prefers the landmark book
when the book holds a coordinate and the village the tariff read is a long way
from it — the rule written for `Kingston Mosque`, which is the same Kingston
and the same 154 km. The six are six rows in the book.

Each is certain on **two counts at once**: the map node and the tariff place
share the name, *and* they sit on the same spot — 0.00 km for five of them and
50 m for Friendship. Binding on the nearest priced place alone would have been
wrong, and the measurement shows why: the nearest priced village to `No. 25
Industry` is `No. 23 Dunrobin`, 600 m away and a different village entirely.

A blanket binding was measured too and **not** made. Most of the 117 already
resolve correctly, and binding them all would have renamed a dozen that were
right — turning the precise `No. 77 New Scheme` into the vaguer `New Scheme`
for no change of fare. The rule is a **repair**: it only touches a name whose
current answer is unknown or far from where the village is.

**One of the eight needed a fare rather than a binding**, and is dealt with
in the next section. `No. 6 or Prospect` still answers the East Coast village
of that name, 92 km away.

#### The Canje gap, and the one word that caused it

Reported: *"do the no. 25 industry one."*

`no. 25 industry` answered **Industry on the East Coast, $1,000**, for a
village ninety-four kilometres away up the Canje — because the tariff did not
carry it at all. Nor three of its neighbours. All four sit in a gap between
two villages the shop **does** price, 3.7 road km apart.

**The cause is one word.** `scripts/coast-villages.mjs` asks the map for

```
node["place"~"^(city|town|village|hamlet|suburb|neighbourhood)$"]
```

and these four are tagged **`locality`**, while No. 23 Dunrobin and No. 33
East Lothian either side of them are tagged `hamlet`. One omission in one
query, and a run of villages on a road the shop serves at both ends never
reached the survey, the tariff, or the answer a passenger gets.

**The fare is not a guess.** `berbice.ts` prices this road at **$100 the ROAD
kilometre** on a line from Georgetown at $500/4.4 km, and that is the shop's
own published rate. OSRM reproduces both neighbours' distances exactly as the
files already record them, and the project's own `kmFromTown` reproduces
their straight-line figures exactly, so the four new rows are measured by the
same two instruments that produced the old ones:

```
No. 23 Dunrobin      110.2 km   $11,100   already priced
No. 25 Industry      110.8 km   $11,100
No. 27 Hammersmith   111.7 km   $11,200
No. 29 Mervil        112.8 km   $11,300
No. 31 Cheswick      113.4 km   $11,400
No. 33 East Lothian  113.9 km   $11,500   already priced
```

Running the generator added **exactly four lines** to the tariff and changed
nothing else. 429 priced places becomes 433.

**`locality` was not simply added to the survey query**, which would have been
the one-word fix. OpenStreetMap uses it for any named spot with no population
— a field, a bend in a road, an estate that is gone — and **36 of them sit
within 2.5 km of this route**. Letting them in wholesale would put places in
the tariff nobody lives at. Deciding which of the 36 are villages is a survey
of its own. These four are named villages in a measured gap, so they go in
`data/places-by-hand.csv` with their map coordinates, which is what that file
is for, and are named in the leg's `byHand` list.

#### The line Belladrum was alone on

Reported: *"do the no. 16 or belladrum one."* The audit found the fault was
not the village but **which village**.

Belladrum Canje was right on every count: a real place, **36.4 km** from the
West Coast Berbice Belladrum, **313 m** from a drivable road, $11,000 on the
shop's own rate. And it was **alone on a line where 17 of 20 named places had
no price** — four of them within 1.2 km.

```
Canje north line (odd numbers)    13 of 16 priced
Canje south line (even numbers)    3 of 20 priced   <- Belladrum was one of the 3
```

**It reached the worklist only because its name collides with a priced
village**, so it showed up as a *wrong* answer. Its neighbours answer "never
heard of it", which is honest, so they never showed up at all. The shop was
quoting Belladrum $11,000 and denying knowledge of Wilhelmina 550 m away.

That is a bias in how the work was chosen, not a measurement — the worklist
was "names that answer wrongly", and a village with no twin elsewhere can
never be on it. So the rest of the line is priced on the same rate:

```
Tapinsburg      109.1 road km   $11,000
Belladrum Canje 109.1 road km   $11,000
Wilhelmina      110.7 road km   $11,100
Promised Land   110.7 road km   $11,100
Retmeyer        111.9 road km   $11,300
```

They take their **alias** names, as `No. 11 or Treumeit` does, so no binding
is needed — the map's own spelling reaches them through the matcher's
tolerance for leftover words.

**Tapinsburg is 1,137 m from the nearest drivable road** and snaps to within
70 m of Belladrum's own snap point, so its fare cannot be told from
Belladrum's and both read 109.1 km. That is the honest precision available on
this line, and it is written here rather than hidden behind a figure.

`No. 24`, `No. 26`, `No. 28`, `No. 30` and `No. 32` are in the same gap and
are **deliberately not priced**: the generator skips a village named by a
number and nothing else, and that rule is right — a bare number is not
somewhere a chauffeur can be sent.

A bare *industry* still answers the East Coast village, which is what somebody
typing it on its own almost certainly means.

#### And two Canje villages whose names belong to somewhere else

Reported: *"do the no. 6 or prospect one."*

`no. 6 or prospect` answered **Prospect on the East Bank, $1,600**, for a
village ninety-two kilometres away up the Canje. `no. 16 or belladrum` did the
same to **Belladrum on the West Coast Berbice**, thirty-seven kilometres out.
Both are `locality` on the map — the same omission as the gap above.

**The name is the twist.** `namesFor` reduces *"No. 6 or Prospect"* to
*Prospect*, which is already a priced village on the East Bank, so the
generator refuses the row for changing an answer already given — and it is
right to. So they take the tariff's own way of saying which one, a county on
the end, exactly as *Kingston Corentyne* and *Hope West Coast Berbice* do, and
as their own neighbours *Hermitage Canje*, *East Canje*, *Voorburg Canje* and
*West Canje* already do on this same road.

The map's own spelling reaches them through the landmark book, which is what
makes `no. 6 or prospect` find Prospect Canje rather than the word *Prospect*.

```
Prospect Canje     104.4 road km   $10,500
Hermitage Canje    107.2 road km   $10,800   already priced — bound, not priced again
No. 15 Susannah    108.6 road km   $10,900   already priced
Belladrum Canje    109.1 road km   $11,000
```

**One of the three needed no fare at all.** `Hermitage Canje` was already
priced at $10,800, and the map's `No. 13 or Hermitage` sits on the very same
spot — measured independently at 107.2 road km, which is $10,800 on the
tariff's own line. Same village, two spellings, and only one of them reached
it. A binding, not a row.

The method checked itself twice more on the way: `No. 15 Susannah` measures
108.6 road km and its existing row is $10,900; `Treumeit` measures 106.7 and
its row is $10,700. Both exact.

**What it costs, and it is not nothing.** Two priced places now share each of
two names, so *prospect* and *belladrum* typed alone stop answering and start
asking — Prospect or Prospect Canje, Belladrum or Belladrum Canje. That is the
tariff's deliberate pattern, the same as *kingston*, and the alternative is a
confident answer that is ninety-two kilometres wrong for one of the two
people asking. But a name that used to answer now asks, and that is a real
change for East Bank customers.

Of all 117 numbered villages the map holds, **51 already answered correctly**
before any of this work, and after it the ones still reaching nothing are the
bare numbers — `No. 12`, `No. 24`, `No. 51` — which stay unanswered on
purpose.

#### And the word that carries the question in

Typed into the simulator the ordinary way, an hour after the bindings shipped:

> how much for a car from no. 79 or kingston to new amsterdam

The answer came back from **Kingston, Georgetown** — $11,100, which is New
Amsterdam's own fare from town. The binding that makes that name mean Kingston
Corentyne never fired.

`how much` was in the strip list and **`for` was not**, so the pickup pared
down to `for a car from no. 79 or kingston` and stopped there. The **tariff**
does not mind leftovers — it finds the word *Kingston* among them and answers
Georgetown. The **landmark book** does mind: it is keyed on the phrase, so the
binding never got the chance.

This is the third time the same asymmetry has cost something. A village
survives being wrapped in noise; a street, a correction word, and now a bound
name do not. Anything that resolves by *phrase* rather than by *word* depends
entirely on `pare` knowing the words people actually type around a place.

Measured over four bound names and thirteen ordinary ways of asking a fare:

```
                                   BEFORE        AFTER
phrasings that keep the binding    28 of 52    52 of 52
```

Added: **for, looking, booking** and the two-word **transport from**.
`transport` alone is deliberately not stripped — the landmark book holds
`transport and harbours hq` in Kingston, Georgetown, and a bare strip would
leave it as "and harbours hq", losing a real landmark to save a rarer
phrasing. There is a check on that, and it is honest about passing with or
without the change: it is a guard against someone widening the two words to
one, not a proof of anything today.

And a bare number still reaches nothing and still asks which area, which is
the honest answer — the map holds more than one `No. 41` and more than one
`No. 10`, so a bare number is not a place.

The Georgetown twins are untouched and still ask which: *kingston* offers
Kingston and Kingston Corentyne, *friendship* offers three.

#### Two things that only showed up when somebody drove it

Both of these were found in one sitting at the simulator, after a run of
commits that every test agreed with. Neither was visible from the suite,
because the suite was asking the base questions in the base's own language.

**The words people use to change their mind.** Typed into a real
conversation: *"actually pick me up at spring view street instead"*. The
answer came back *"I don't know Spring View Street, I'm afraid — it's not one
the base has"* — about a street the commit before had just made reachable.

The street rule was right. The sentence never got pared down to the street,
so the book was asked about the whole phrase. `pare` knows a long list of
things people write before a place — *i need a taxi from*, *pick me up at*,
*im at* — and knew none of the words people use when they correct
themselves.

**A village survived all of them and a street did not**, which is why it had
never been noticed. The tariff matcher tolerates leftover words, so
`actually kitty` finds Kitty with *actually* still attached. The street book
does not, so `actually spring view street` is a street-shaped phrase the book
has never heard of. Making streets reachable is what made this matter:

```
                                  BEFORE            AFTER
read as a street        129 of 2,800  (4.6%)   2,800 of 2,800  (100%)
read as a village     2,994 of 3,003 (99.7%)   3,003 of 3,003  (100%)
```

Seven phrasings against every street in the book. The added words are
*actually, make it, lets make it, no wait, wait no, scratch that, sorry, i
meant, i mean* in front, and *instead, rather, for now* behind. Checked
against all 429 priced places, 1,183 streets and 1,186 landmarks first:
**no name in any book begins or ends with any of them**, so nothing can be
eaten by the strip.

`change it to spring view street` is left as it is, and it is not a bug: the
connective rule reads ` to ` and makes it a destination, which is what the
words say.

#### And bare `ballfield` is a judgement, not a measurement

In Guyana a ball field is a playing field, and the map holds plenty of them:

```
Ball Field                     6.79472, -58.15086   Georgetown
Plaisance Ball Field           6.82072, -58.09324
Plaisance Community Ball Field 6.82141, -58.09439
Stanleytown Ballfield          6.73086, -58.20542
Belfield Ground                6.74847, -57.96330
To ball field                  (a node, pointing)
```

**None of them reached the landmark book**, because that book was read off
amenity kinds and these are pitches and named ways. So the shop cannot yet
know that `ballfield` names a *kind of place* the way it knows `hospital`
does, and until it can, the only question is which silent guess is the
smaller error: Belfield is 23 km out at $3,200, Grant 1803 is 160 km out at
$17,900, and there is a ball field in Belfield.

One more thing the shop does not know: `ball field` **with a space** is a
different street. `ball field street` stands in Stanleytown Canje at $11,200,
so `ballfield` and `ball field` are $8,000 apart on a space. Both are left as
they are.

#### Understanding something is not remembering it

Reported from the live base: *"I said I wanted a taxi from Brickdam to
Mahaica, I put in my pickup location and the system is still asking me where
is my destination."*

Mahaica **had** been understood — the note said so and the agent read it back
— and nothing wrote it down. Then the pin arrived, the pin branch called
`nextStep`, which reads `taxiPicks`, found no destination, and sent the
destination picker. The base had resolved the ends and only ever *reported*
them.

`taxiPicks` is the shop's own memory of the two ends and every other path
consults it, so a settled end now goes in — behind **three guards**, each of
which the suite caught me breaking:

- **Only an empty slot.** A pick is not always a bare village: a street and
  its area are written together, `Lot 20 Garnet Street, Kitty`, because the
  street is what the chauffeur looks for. Overwriting that with `Kitty` keeps
  the part nobody navigates by.
- **Only when the message named BOTH ends.** `readEnds` fills `to` only when
  it found a connective, and a connective is what says which end is which.
  Without one the whole phrase falls into `from`, so *"make it Grove"* would
  file Grove as a pickup nobody named — and the suite already held that line:
  *"filling the empty one is a guess with a car on the end of it."*
- **Not while a trip is live.** Already a reported bug once: `book_taxi`
  clears the picker when it books, so *"actually, Buxton"* looked exactly
  like somebody starting a fresh trip. That belongs to `change_destination`.

And the other half of the same report: **`nextStep` would then have asked for
the pickup**, because its rule was that only a NAME settles an end —

> *A pin is a position and the tariff is place names with no coordinates in
> it, so a pin could say where somebody was and never what the trip cost.*

That premise is no longer true. `priceableEnd` prices a pin from the nearest
village inside the pin tolerance, so a pin now says both where somebody is
and what the trip costs. Named ends still win, because a name is better
evidence than a point slid across a map. The whole flow, replayed:

```
PASSENGER: i wanted a taxi from brickdam to mahaica
  pickup       asks Bourda or Werk-en-Rust
  destination  Mahaica                       <- written down
PASSENGER: [sends pickup pin]
  -> pickup Werk-en-Rust, destination mahaica, $3,500, book it
```

No second ask at either end. And `i wanted` went into the pared-away filler
on the way: the past tense is how somebody reports what they already asked
for, and without it the pickup read as *"i wanted a taxi from brickdam"*.

#### A question that cannot change the answer is not asked

Reported after a day of adding questions: *"this still dont seem to be easy
there are still lots of ambiguities."* Quite right, and the fault was mine —
I had been treating every ambiguity as worth a question, because the day's
other work was all about wrong-village fares.

**Brickdam runs through Bourda and Werk-en-Rust. Both are Georgetown. Both
are $500.** The shop asked a question that could not change its own answer,
spent a message doing it, and the chauffeur navigates by "Brickdam" — which
he was told either way — rather than by the ward.

Measured across the book: of the **303** streets standing in more than one
ward, **139 (46%)** carry the same fare in every one of them. Georgetown is a
single flat fare and most multi-ward streets are in Georgetown.

So `onlyOneFare` narrows the candidates wherever the choice cannot move the
money — applied at all four places that used to ask: a landmark in several
villages, a village name meaning several villages, a street in several wards,
and a street in too many wards to offer at all.

| | asks before | asks after |
|---|---|---|
| streets written in full | 283 | **149** |
| streets by bare name | 189 | **87** |
| landmarks | 44 | **30** |
| **total** | **516** | **266** |

Answered outright: **2,800 → 3,050.** The questions are halved and every one
that survives is one where the answer moves the fare:

```
public road     $500 to $18,500   Kitty, Moleson Creek, Overwinning, Stanleytown Canje
albert street   $500 to $17,400   Bourda, Thomas Lands, Kingston Corentyne, Sophia
church street   $500 to $17,300   Springlands, Bush Lot Corentyne, Clifton, Goed Fortuin
```

Those deserve asking. Bourda-or-Werk-en-Rust did not.

Two things it does not do. **It never touches the words** — the passenger's
own "Brickdam" still reaches the chauffeur's card, and the ward only decides
the fare and the dispatch band, which are identical across the candidates by
definition. And **a place the tariff cannot price is not treated as a match**:
an unknown fare is doubt, and doubt is still asked about.

`everyWardForStreet` was added for this, because `areasForStreet`
deliberately returns nothing once a street is in more than six wards —
right when the list is going to be shown to somebody, wrong when the caller
only wants to know whether the choice matters. **Use one to decide and the
other to offer.**

#### A test that broke nine others

The first version of these checks called `repo.loadStreetsFromMap()` with no
argument, which loaded **the real 1,832-row book into the test database** and
broke nine checks further down that build their own small one. The rule is
what is being tested, so the rule now gets its own fixture streets, every one
prefixed `smoke ` — including a `smoke camp street` in three wards and a
`smoke camp street prison` in one, which is the fault above reproduced in
four rows.

### Picking the two ends

Each end is asked with a **place picker** — a tappable list built from the
delivery tariff. **No pin is offered on a taxi**; see below for why.

```
Where are we collecting you from?          [ Choose a place ]
Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.

  Diamond                  Your saved address
  Providence               You have used this before
  Georgetown
  East Bank Demerara
  East Coast Demerara
  West Bank Demerara
  West Coast Demerara
  ✏️ Type the address      If your place is not on this list
  ⬅️ Main menu
```

Tapping a corridor opens the places on it. On the **destination** list each
row carries its own fare, worked out from the pickup already chosen, cheapest
first:

```
Which part of East Bank Demerara?          [ Choose a place ]

  Farm                     $500
  Great Diamond            $500
  Little Diamond           $500
  Barnwell                 $700
  Covent Garden            $700
  Golden Grove East Bank   $700
  Grove                    $700
  More…
  ✏️ Type the address
  ⬅️ Main menu
```

Four rows end **every** screen of the picker and are never paged away: the
pin, `More places` where there is more, `Type the address`, and a way back.
That is why a page holds six places — ten rows, less those four.

The pin costs a page on the longer corridors: the East Coast runs to nine
rather than eight. That is the trade, and it is the right way round —
somebody whose destination has no name in the tariff can now say where it is
from any screen, instead of having to find their way back to the areas
first.

**Which way back depends on where you are.** On the first screen of each end
there is nowhere back to go, so the row is `Main menu`: it drops the trip and
returns to the services, because a pickup left on file would have the next
taxi start wherever this one was going to. Inside a corridor the useful move
is one step rather than all the way out, so the row is `Back to the areas` —
picking the wrong road then costs a tap to undo instead of the whole booking,
the end being chosen starts again, the other end stays exactly where it was,
and the front door is still one tap further on.

**Each of those rows says what it is for**, because a row nobody understands
is a row nobody taps:

```
  More places              45 more places, nearest first
  ✏️ Type the address      If your place is not on this list
  ⬅️ Main menu
```

The count on `More places` matters most. The East Coast runs to **eight
pages**, and `More…` on its own told a passenger nothing — somebody heading
for Belfield tapped it five times without ever learning that was what they
were in for. The number falls page by page (45, then 38, then 10) and is
deliberately honest about the length: seeing "45 more places" is what tells
somebody going far out to type the address instead.

A page that has more behind it also carries one line under the question, and
that line is the most valuable thing on the screen — it shows in the chat
**before** anybody opens the list. What it says depends on which end is being
asked about:

| Page | The line |
|---|---|
| Destination | *Nearest first. Tap More places, or just type the name — that is quicker.* |
| Pickup | *Do not scroll for it — just type the name of the place and I will find it.* |

The difference is honesty. On a destination page the fare does the sorting
and nearest-first is true. On a pickup page nothing is priced, so the sort
ties and falls through to the alphabet — page one of Georgetown is
Alberttown, Albouystown and four Bel Airs, which is neither nearest nor
useful. Claiming an order the list does not have sends somebody scrolling for
a page that will never come.

**And the line that says so is OUTSIDE the list.** `✏️ Type the name` had
always been on this screen — as a row, inside the list, which is exactly
where somebody deciding whether to open the list cannot read it. All a
customer saw was a question and a green button, so the only visible way to
answer a question they could answer in one word was to open a list and scroll
it. The line under the question shows in the chat itself:

> Where are we delivering?
> *Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.*

The examples are doing work too. They say what counts as a place here, and
one of them is `BV` — which the tariff has understood since the aliases went
in, and which nobody would have guessed.

**Typing is the search box.** `✏️ Type the name` reads *"Quicker than
scrolling — any spelling will do"*, because it is: the matcher forgives a
misspelling and a swapped pair of letters, so *medow bank* and *zeelught*
both land. Meadow Bank is four taps down the Georgetown list and one short
message away. It was labelled "if your place is not on this list", which made
it sound like a fallback for when the base fails, so nobody used it.

The last page has neither the More row nor the line, there being nothing left
to explain.




**A list the base queues is the message.** `assembleReply` had branches for
buttons, photos, location requests and prose — and none for a list. So when
the agent handed checkout over with `start_delivery`, the *"Where are we
delivering?"* screen it queued was dropped on the floor, every time, and the
customer was left with whatever courtesy line the model had added:

> Checkout is open for you.

and nothing to tap. Worse when the model obeyed its instruction to say
nothing at all — the turn then had no content, and fell through to *"Sorry, I
lost my train of thought there"*: the base apologising for a screen it had
just thrown away. Tapping **✅ Check out** in groceries never showed it,
because that path goes straight through the base and never through the agent.



### The tariff decides where the base delivers

Two rules used to answer that question and they disagreed. The **tariff**
prices 185 villages; the **delivery radius** refuses anything past its circle.
**45 of those 185 sit beyond 15 km** — Foulis at 16.7 km for $2,000, Hope at
17 km for $2,800, Mahaicony at 45 km for $5,000. So a customer in Hope was
quoted a figure, filled a basket, and was refused at the last tap for living
in a village the base had deliberately priced.

**A place in the tariff is a place somebody decided to serve, at a figure
they worked out. That outranks a circle drawn round the base.** So:

| The pin is | What decides |
|---|---|
| In or near a priced village | **The tariff.** Accepted, however far out |
| In no priced village | **The radius.** Refused if it is outside, as before |

"Near" uses the same tolerance as the pin check, and for the same reason: a
village's coordinate is a single point, not a boundary.

**The warning follows the same rule.** `⚠️ OUTSIDE the 15 km delivery area`
used to print on the associate's card, the staff alert and the open-orders
queue for a third of the base's own orders, which is how a warning stops
being read. It now appears only where the tariff has nothing to say, and says
so: *"and in no village we price"*.

**The associate is asked before riding to a job that does not add up.** Two
things earn the question, and the second is the one that actually happens:

*Outside the area*, which needs a radius to be configured at all. Most shops
never set one and this base has not, so that branch is silent here.

*Not where the order says* — the pin disagrees with the village the delivery
was priced for. That one needs no radius, and it is how a job 16 km from its
own village reaches somebody with Accept on it:

```
⚠️ *GRO-00042* is priced for *Mocha*, but the pin is 16.6 km away,
nearer *Uitvlugt*.

Ring them before you set off, or leave it and the base will sort it out.

   [ Take it anyway ]  [ Leave it ]
```

Taking a job whose door is in no priced village puts the other question:

```
⚠️ *GRO-00042* is 94 km from the base, past the 15 km area, and in no
village we price (nearest is Timehri, 31 km off).

Nobody has to take this one. Say so and the base will sort it out.

   [ Take it anyway ]  [ Leave it ]
```

*Leave it* leaves the job where it is. *Take it anyway* records that they were
told, and nobody is asked twice about the same job.

`/health` reports `serviceArea` beside `placesLocated`, because the first
question when two rules disagree is what each of them actually says.

### Is the pin where they said it was

A pin is specific, confident, and opens a maps app — which is what makes a
wrong one worse than none: the associate drives to it. Shawn's order was
priced for **Mocha** and carried a pin 22 km away in **Uitvlugt**, and nothing
between the tap and the door had anything to say about it.

Two ways of noticing, in order of certainty.

**The label.** WhatsApp attaches a place name to a location searched for in
its own picker, and Shawn's said it in as many words:

> VMGW+PR7, Estate Rd, **Uitvlugt**, Guyana

Where that names a priced place which is not the one chosen, that is the
answer — no geometry, no tolerance, no argument.

**The distance**, where the chosen place has a confident coordinate.
`data/zone-coordinates-review.csv` and `data/places-found.csv` between them
place **151 of the 185** priced places; `/health` reports the figure as
`placesLocated`. The other 34 are not checkable and the base says nothing
about them, because a false accusation about somebody's own address is worse
than no check.

**The tolerance is deliberately wide — 8 km.** These villages sit 600 metres
apart at the median and 1.7 km at the ninetieth percentile; Beterverwagting
to Triumph is 1.3 km, and a house on that boundary pins whichever side it
likes. Anything tighter accuses the honest constantly, and a warning that
cries wolf is a warning nobody reads. At 8 km it catches the wrong corridor
and the wrong side of the river, which is the mistake that actually happens.
`PIN_TOLERANCE_KM` changes it; `0` switches the whole check off.

**It has one answer, and the answer is a better pin.**

```
That spot is 22.4 km from *Mocha* — it is in *Uitvlugt*.
The delivery is priced for Mocha.

Tap below and send the spot at *Mocha*. No map? Reply *skip*
and tell me the street instead.

   [ 📍 Send location ]
```

There used to be a second button saying the spot was right. It was the wrong
thing to offer: the base is not asking for a preference, it is saying the map
does not agree with the village — and the tap that waves that away costs
somebody else a ride across the country. A customer who really does live past
the village line still has a way through, and it is not a claim about a pin:
the street, in words.

The request is WhatsApp's own, so the one answer is one tap to the map.

**Twice, on a job already out.** Nothing is committed during checkout, so a
customer who keeps sending the same spot costs only their own patience and
the way out is printed in the message. Once an associate is carrying it,
somebody is waiting on the answer: the question is put twice, and the third
pin is taken as it stands, with the card telling them to ring.

**And the associate is not offered it as somewhere to drive to.** A link
labelled *"click here for the delivery address"* that points thirty
kilometres from the address is the most misleading thing the card can say:
it is confident, it is tappable, and it is wrong — and an associate who
follows it was sent there by us. So the link is **removed**, not annotated,
and what stands in its place is what the pin actually is and the one thing
that settles it:

```
*Deliver to:* Dev Narine
Lot 9 Mocha
📞 +5926100004
⚠️ The pin they sent is 22.4 km from Mocha, in Uitvlugt — so it is NOT the
delivery address.
Ring them and confirm the exact spot before you set off.
```

The same on a change of address, where the proposal drops *"Click the link
below for the new address"* and carries the advisory and the `📞 Call
customer` button instead.

**The customer is asked too, whenever the pin arrives late.** The question at
checkout only covers a pin sent during checkout. A pin that arrives
afterwards — from `7 pin`, or for an address changed on the road — used to go
onto the job with nobody asked anything, and the only mention of it was a
warning on the associate's card:

```
⚠️ pin is 9.3 km from Plaisance, nearer Meadow Bank — check before you set off
```

Now the same fact goes to the person who can actually fix it:

```
them ◂ Got it — your associate has the new spot on their map.

     ◂ That spot looks 9.3 km from *Plaisance* — it is nearer *Meadow Bank*.
       The delivery is priced for Plaisance. Is it right?
       [ Yes, that is right ]  [ Send it again ]
```

**The associate gets it either way, first.** They asked for it and are
standing at a door; holding a pin back to ask its sender whether they meant
it helps nobody. The question follows in the same breath, and a better pin
replaces the first one on their card.

**Before the associate is troubled at all, where there is time.** A pin for an
address being *proposed* is checked before the proposal goes out — nobody is
standing anywhere yet, so the cheapest moment to catch it is then.

**And if they skip the question, the query travels with the pin.** Answering
`skip` sends the proposal anyway, refused pin and all, so the person about to
agree to carry a bag there sees what the base already asked about — *before*
they tap, not after:

```
⚠️ *GRO-00001 — the customer wants it taken somewhere else.*

Now: *Buxton*
Was: Lot 4 Diamond
Click the link below for the new address:
https://www.google.com/maps?q=6.874660,-58.307050
⚠️ That pin is 32.3 km from Buxton, in Uitvlugt.
Ring them and confirm the exact spot before you agree.

Nothing has changed yet. Tap *Acknowledged* only if you can take it there.
   [ Acknowledged ]  [ No, as booked ]  [ 📞 Call customer ]
```

**What they are told is what to DO about it.** That the base already asked
is of no use to somebody deciding whether to ride there — the customer's
answer was `skip`, which settled nothing. A telephone call settles it.

**The third button is spent only where there is something to ring about.**
Three is WhatsApp's limit, and a pin that agrees gets two buttons and no
warning: a line on every proposal is a line nobody reads.

**An id with nothing behind it is a button that looks right and does
nothing**, and that has now shipped three times: the driver's *Change
destination*, the passenger's answer to it, and this one. WhatsApp sends back
both the title and the id; the title is the right answer for most buttons,
so an unrecognised id quietly falls through to three words with no order
number in them. The chain that decides lives in `src/button-ids.ts`, and the
suite sweeps **every id the base can send** through it — 43 of them, gathered
from the code that builds them rather than from a list somebody keeps up to
date. A new button with no reader is a failing test.

**Tapping it answers with the number**, because a reply button cannot dial
anything — all it can do is send its id back:

```
📞 Ann Persaud — +5926100001

Ask whereabouts in Buxton exactly: the lot number and the road, or
something you can see from it.

Then answer below. Nothing has changed yet.
   [ Acknowledged ]  [ No, as booked ]
```

**Both answers come back with it.** Tapping *any* button of a WhatsApp
message spends *every* button on it, so without this an associate who rang
the customer would be left holding a proposal they could no longer settle.

**"Send it again" clears nothing.** The next pin overwrites it; deleting the
one on file would leave somebody already driving with less than they had.


**What it cannot do.** It compares the pin to the **village**, never to the
street. *Lot 12 Mocha Scheme* with a pin three hundred metres away in Mocha is
indistinguishable from a perfect pin, and it does not pretend otherwise. It is
also a different question from the one `place_order` asks, which measures the
pin against the **shop's** delivery radius.

### One tap to the map

The exact spot used to be asked for with two reply buttons — `📍 Send
location` and `Skip` — and tapping the first did not open anything. A reply
button cannot: all it can do is send its id back. So the base answered with
WhatsApp's **real** location request, and that button opened the map. Two
taps for one answer, the second looking like the same question asked twice.

A delivery now asks for the map directly:

```
*Mocha* — got it, delivery is $1,600. Tap below to send your exact spot and
the associate will come straight to your door. No map? Reply *skip* — or
type anything they should know (a gate, a floor, a landmark).

   [ 📍 Send location ]   ← opens the map picker itself
```

**The price of the native request is that it carries exactly one button** —
its own, with a label Meta chooses — so `Skip` cannot sit beside it. Skip is
a word now, in all four languages, and the checkout reads it as the tap it
stands for. Only the bare word: *"skip the rice"* is a sentence about
shopping and *"no onions please"* is a doorstep note.

**A taxi keeps its two buttons.** Its pickup and destination asks are not
inside the checkout sequence, so nothing there reads a typed `skip` yet — and
a passenger who cannot pin a street corner must not be left holding a map
request with no way past it.

### What a note is not

Typing at the pin question is a doorstep note, and a note is **not a door**.
It used to go straight to the price:

```
Mocha — got it, delivery is $1,600. Tap below…
▸ a gate on the left
1 x Rice — $1,850 … Total $3,450          ← the price, with no address at all
▸ (taps Book it)
Something went wrong placing that, and nothing has been ordered.
```

`place_order` refused it, correctly — *neither a pin nor a written address* —
but at the last tap, after the whole sequence had been answered. The note is
still kept; the street is now asked for as well, while they are still
answering questions.

And **`skip` is never saved as an address.** Typed where the street was
asked for, it used to be written down verbatim and kept on the customer's
record afterwards. The question is simply put again.

### A saved door is only a door for the place it is in

A customer's saved address and pin are **home**. They answer *"where does
this go?"* only when the order is going home — and the moment it is not, they
are worse than nothing, because they are specific, confident and wrong.

Shawn had a street saved at `4 Water St, Georgetown` and a pin dropped months
earlier in Uitvlugt. He ordered to **Mocha** and tapped Skip. The base decided
it already had his door and put all three places on one card:

```
5 x Cheese Roll — $1,500
Delivery to Mocha — $1,600
*Total $3,100*, cash to the associate at your door.

For *Shawn. Harry*, at 4 Water St, Georgetown
(VMGW+PR7, Estate Rd, Uitvlugt, Guyana).
```

A Georgetown address, a Uitvlugt plus-code, a Mocha price. Had he tapped
*Book it*, the associate's card would have carried the Georgetown street with
a map link to Uitvlugt — and the radius check would have measured the trip at
46 km and refused the order outright, for a delivery to a village 12 km away.

**Skip means "I have nothing to add", not "use whatever you have, from
wherever".** So each saved door now records the place it belongs to, and is
only offered for that place:

```
rider ▸ (taps Skip)
      ◂ What is the street address at Mocha? Lot number and road,
        so they come to the right door.
```

and the gate says what it does not have, rather than filling the silence:

```
For *Shawn. Harry*, at Lot 12 Mocha Scheme, the yellow house.
No exact spot sent — your associate will ring when they are close.
```

**The pin and the address are recorded separately**, because they travel
apart: Shawn's street became a Mocha street the moment he answered, while his
pin was still in Uitvlugt. One column covering both would have promoted that
pin to a Mocha door on the strength of an answer about something else.

**Ordering home costs nothing extra.** Anyone whose saved street names the
village they just chose goes straight to the price, exactly as before — which
is what that shortcut was always for.

**An unrecorded pin is not trusted for a place the written address cannot
vouch for.** Pins saved before this was recorded have no village attached, and
a pin carries no address of its own, so there is nothing to read it against.
One extra question beats one delivery to the wrong village.

### The exact spot

Once an end is settled **by name**, the base asks for the pin — and only
then. The two ends ask differently, and **The pickup is asked for its spot**
below is the whole argument for why.

The pickup, in WhatsApp's own location request, with the next question of the
booking in the bubble under it:

```
*Diamond* — got it. Tap below to send your exact pickup spot and the
chauffeur will come straight to you instead of hunting around. Not
there yet, or would rather not? Just carry on answering below — the
booking does not wait on it.

[📍 — WhatsApp's own button, one tap to the map]
```

The destination, only if the pickup is already pinned, in two reply buttons —
because this one takes the whole turn and so needs a door out of its own:

```
*Diamond* — got it. If you know the exact spot, send it on the map
and the chauffeur will take you right there.

Not where you are now? Drag the map, or search for the place, before
you send it.

[📍 Send location]  [Skip]
```

**A typed place answers exactly as a tapped one does** — it settles the end,
gets the same offer of the exact spot, and is passed to the agent the same
way. For a while only a tap did that, so anybody who typed their destination
was never asked for its pin, and nor was anybody who typed their pickup. The
two are one function now, `afterAnEndSettles`, rather than two copies of one
decision — see **One decision, in one place**.

**And an address the tariff has never heard of still answers.** Tapping
`✏️ Type the name` arms a one-shot marker, so the next thing sent is taken
as that end whatever it says: *"Lot 5 Public Road, behind the market"* is a
perfectly good pickup. A name the tariff does know is stored as the tariff
spells it, so the trip prices; anything else is stored as written and the
driver agrees the fare in the car. Either way the exact spot is offered
next — which is the whole point of taking an address the base cannot place.

A destination list shown against an unpriceable pickup quotes nothing, since
a column of "fare agreed with the driver" down every row says less than no
column at all.

Without the marker, typed text is only read as a place while an end is still
missing, when the message is short enough to be an answer, and when the
tariff is sure which place it means. Once both ends are known, *"2 of us"* is
an answer to a different question and goes to the agent untouched.

**And the sentence outranks the empty blank.** Reported from the live base,
with a screenshot:

```
Customer ▸ i want to go to campellville instead

◂ *Campbellville* — got it. If you are there now, send your exact location
  and the chauffeur will come straight to you.                [📍] [Skip]

Customer ▸ (Skip)

◂ And where are you going?
```

They had just said where they were going. Typed text filled whichever end
was still empty, the empty one was the pickup, and so a change of
destination became a pickup in a village the passenger was not standing in —
with a car sent to it.

A handful of plain phrases decide it now, in all four languages: *going to*,
*take me to*, a message opening with *to*, against *pick me up*, *I'm at*,
*from*. What they name is the end that gets set, whether or not it was the
one still open — which is what a correction IS. Where the words say nothing
either way the blank decides exactly as before, and that is nearly every
answer, because nearly every answer is a place and nothing else.

Two things it deliberately will not read. *"From Kitty to Diamond"* names
both ends and is a whole journey rather than an answer to one question, so
it goes to the agent, which can take two places in a sentence where this
cannot. And *"make it Grove"* names no end at all: a correction that could
mean either one is a question for the agent to ask, not a blank to fill,
because filling it is a guess with a car on the end of it.

**The name prices the trip; the pin finds the door.** Asked in this order the
two never collide: the fare is already known when the pin arrives, so a pin
can neither price a trip nor fail to. It refines the end that was just
settled and nothing else — it does not change the place, the fare, or the
customer's saved address, since where somebody is standing today is not where
they live.

**The pickup is asked for its spot, once, and never instead of the booking.
The destination only if the pickup is already pinned.** `askTheSpotOf` holds
the rule:

```ts
const pinned = repo.getParcelDraft(phone);
const stillTrue = pinStillTrue(pinned.updatedAt);
if (side === 'to') return pinned.pickup !== null && stillTrue;
if (pinned.pickup !== null && stillTrue) return false;
if (repo.taxiSpotAsked(phone)) return false;
return endsKnown(phone).from !== '';
```

Asked for:

> for taxi booking, after the person states the pickup point the customer to
> send the location of the pick up.

This question was asked before, and taken out, and **Every pin, and what it
cost** below is the record of why. That complaint was from the same person:
*"whenever I am being asked to send my location for a taxi pick up it is
causing a lot of confusion. I therefore want to just send in words than
coordinates."*

**Both are right, and they are about different things.** What the first
version got wrong was never the question. A chauffeur sent to a pin finds a
passenger; a chauffeur sent to *Diamond* hunts a village. It was that the
question **stopped the booking**: naming your pickup got you a map request
and nothing else — no fare, no next question — until you answered it.
Somebody standing in the road with location switched off had to find Skip to
get on. *"Send in words than coordinates"* is what that costs when the shop
will not take the words.

So the words are still the whole of what a booking needs. The difference is
one line of `afterAnEndSettles`:

```ts
const step = nextStep(phone, lang);
return step.kind === 'reply'
  ? { kind: 'reply', outbound: [ask, ...step.outbound] }
  : { kind: 'note', note: step.note, before: [ask] };
```

The ask and the next question go out **in the same turn**. A pin moves the
booking on and so does answering the question, so there is no screen anybody
can be stuck on and nothing to need a Skip button for. The fare was priced
off the name before either message was sent.

```
Customer ▸ kitty
◂ *Kitty* — got it. Tap below to send your exact pickup spot and the
  chauffeur will come straight to you instead of hunting around. Not
  there yet, or would rather not? Just carry on answering below — the
  booking does not wait on it.             [📍 WhatsApp's own button]
◂ And where are you going?
  Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
```

Two bubbles, and the rule they appear to break — *a read-back must not sit
alone in a bubble above a question* — is not broken. What that rule forbids
is a first message nobody can answer. This one has the map button on it, and
the read-back is **inside** the ask rather than above it.

**It uses WhatsApp's own location request, not two reply buttons.** A reply
button cannot open anything; all it can do is send its id back, so the old
two-button version cost two taps for one answer and looked like the same
question asked twice. The delivery ask was fixed that way first, and the
reason the pickup could not follow was written down at the time: *"a
passenger who cannot pin a street corner must not be left holding a map
request with no way past it."* True — and the way past is now already on
their screen.

**The destination ask is unchanged**, including its two buttons and its Skip.
It is the one ask that still takes a whole turn, so it is the one that still
needs a door out of its own. It is only ever put to somebody whose pickup is
already pinned — somebody who pins — and a pinned gate does save a driver
hunting at the far end.

#### Three guards, and why each one is there

**A pickup the shop can name.** A spot has to be the spot of somewhere, and
the first question of a booking already is *where are we collecting you
from*.

**A pin already on file, and still fresh.** Somebody who sent their pickup on
the map has given a better answer than this question asks for.

**Once.** Three paths settle a pickup — a tapped place through `handlePick`,
a typed place through `afterSettling`, and a sentence naming both ends in one
breath through the interceptor — and each would ask on its own turn.
`taxi_spot_asked` is how they agree. Somebody who was asked and carried on
without pinning has answered, and the answer was no. A new trip clears it,
because a new trip is a new pickup.

#### One decision, in one place

`handlePick` held one copy of *spot ask, or straight on to the next
question*, and `afterSettling` in `conversation.ts` held the other. That is
the shape of three faults this manual already has a section about, and the
pickup ask would have been the fourth: a tapped pickup and a typed pickup
answered differently. Both now call `afterAnEndSettles`, and the suite reads
both files to check that neither keeps a copy.

The one path that does ask on its own is the sentence that names both ends —
*"Kitty to Grove"* settles the pair in one breath and never reaches that
function. Without its own ask, the phrasing that books a taxi fastest would
have been the one phrasing never asked for a pin.

#### The model is not allowed to ask

`request_location` now refuses a taxi, in the tool, and the prompt says so in
as many words. Measured while building this: asked *"i need a car"* with
nothing named, the model called `request_location` and sent a map request of
its own — while the prompt in front of it said never to. Two halves asking
one question is how a passenger gets asked twice, and a model cannot know
whether the base has already asked. The base knows; the base decides.

A pin that arrives unasked is still read, priced and passed to the chauffeur,
and `spot_late` still takes one sent after the booking and tells the driver.

#### The fault this created, and the older one it was hiding

**Which end a pin is, is decided by which pin slot is empty** —

```ts
const slot = held === null ? 'pickup' : 'destination';
```

A parcel draft outlives the trip that filled it: it is cleared when a job is
booked or a picker is abandoned to the menu, and **not** when somebody simply
stops replying. So a coordinate from this morning sat on file and this line
read it as *they have already pinned their pickup* — and sent the next pin to
the destination.

That was harmless while the pickup pin was never asked for. Nobody was
answering a pickup question, so the far end was the right slot. It stopped
being harmless the moment the ask came back: the shop asks where you are
standing, you send it, and a stale coordinate has your answer filed as where
you are **going**. A chauffeur gets a drop-off on the spot he is collecting
from.

Looking for that one found a bigger one underneath it. `endsKnown` read a
held pin as a settled end with no regard to its age either — so a stale pin
**supplied** the pickup, `endStillMissing` reported only the destination
wanted, and the next place typed was read as the destination. The shop
quietly collected somebody from where they had been standing hours earlier,
and never asked.

Three rules were reading one pin and only one of them asked how old it was —
the interceptor, which has applied the window to pins all along. That is
what said where the rule belonged:

```ts
export function pinStillTrue(updatedAt: string | null | undefined): boolean {
  const age = updatedAt ? Date.now() - new Date(updatedAt).getTime() : Infinity;
  return age <= config.associateLocationTtlMinutes * 60 * 1000;
}
```

`associateLocationTtlMinutes` already answers *how long is a shared position
trusted* — three hours by default — and a rule about that is not a rule to
have two of. It was written for an associate's position and a passenger's
goes stale exactly the same way.

#### Measured

The suite went 4,796 → 4,835 checks. Sabotaging the pickup ask back to
`return false` fails **20** of them; sabotaging `pinStillTrue` to `return
true` fails **4**, and the last of those prints the damage in full: the pin
the passenger sent lands in `destination` while the stale one keeps `pickup`,
and the question they were asked was the destination's.

Four phrasings were measured before and after, and all four now ask:

| what they send | before | after |
| --- | --- | --- |
| *kitty* (pickup first) | destination list, no ask | ask, then the destination list |
| *take me to grove* then *kitty* | the fare, no ask | ask, then the fare |
| *kitty to grove* | the fare, no ask | ask, then the fare |
| a pickup pin, unprompted | destination list | unchanged — already answered |

#### The read-back that arrived lowercase

*"kitty to grove"* came back as **\*kitty\* — got it**. The slate holds what
the passenger **wrote**, which is deliberate and right: *"Lot 20 Garnet
Street, Kitty"* is what a chauffeur navigates by and the village is only what
prices it. Every other read-back in a booking comes off a place the tariff
named, so this was the only one that could arrive as a key rather than a
name. `landmarkAsAName` fixes it, and the suite pins `*Kitty*` rather than
`Kitty` so the asterisks cannot drift off it either.

### Every pin, and what it cost

Reported from the live base with four screenshots, and the complaint was not
about any one question:

> whenever i am being asked to send my location for a taxi pick up it is
> causing a lot of confustion. I therefore want to just send in words than
> coordinates

What the screenshots showed was worse than confusing. It was a loop with no
way out:

```
Customer ▸ I need a taxi
◂ Which area are you in, and where are you heading?
Customer ▸ (sends their location — Industrial Estate, near Thirst Park)
◂ Got it — that is where the chauffeur will collect you. 📍
◂ And where are you going?
  Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
Customer ▸ Mahaica
◂ *Mahaica* — got it. If you are there now, send your exact location
  and the chauffeur will come straight to you.             [📍] [Skip]
Customer ▸ (Skip)
◂ And where are you going?
  Just type it — Diamond, Beterverwagting, BV. Or tap below to browse.
```

**Mahaica had become the pickup.** And nothing the passenger could type was
ever going to be the destination, because every typed place filled the same
empty blank and the blank was never going to fill.

#### Two halves of the base, answering one question two ways

`nextStep` knew a pin settles an end. That is the only reason it asked for
the destination at all:

```ts
const from = picks.from || fromPin('pickup');
```

The free-text interceptor in `conversation.ts` — the path **everything typed
goes through** — did not:

```ts
const picks = repo.taxiPicks(msg.phone);
const missing = !picks.from ? 'from' : !picks.to ? 'to' : null;
```

A pin writes the parcel draft, not `taxi_picks`. So `picks.from` was empty,
`missing` said `from`, and the destination the shop had just asked for was
filed as the pickup. Tapping Skip ran `nextStep`, which now found a pickup
(*Mahaica*) and no destination, and asked the same question again.

It is **one function now**, `endsKnown`, and `endStillMissing` on top of it.
Every caller gets the same answer, and named ends still beat pinned ones —
a name is better evidence than a dropped pin, which may be the kerb outside
or a point slid across a map.

#### And the ask itself is gone

Fixing the loop would have left the question that caused it. It is gone for
both ends of a taxi, in the base and in the model's instructions both.

What it cost, which the argument for it never counted:

- **It stopped the booking dead.** Naming your pickup got you a map request
  and *nothing else* — no fare, no next question — until you answered it.
- **Somebody who cannot pin had to find Skip.** Standing in the road, location
  switched off, an older handset. The way past was a button, and a button is
  only obvious to somebody who already knows what it is for.
- **It is what produced the loop.** The ask is the screen that read *Mahaica*
  back as a pickup. Without it the passenger would have seen the destination
  taken as a destination.

What it did not cost, which is why this is safe:

- **A pin still works.** Sent at any point it is read, priced from the nearest
  village inside the pin tolerance, and passed to the chauffeur.
- **A pin sent after booking still works.** `spot_late` puts it on the live
  trip and tells the chauffeur holding it.
- **The buttons already sent still work.** A passenger holding a message from
  before the deploy can still tap 📍 or *Skip*, and both are read exactly as
  they were. Removing a question is not the same as removing the answer to it.

What it costs the driver, stated plainly: **a chauffeur now gets a village and
whatever words the passenger gave, rather than a pin, unless the passenger
volunteers one.** The card has said *"⚠️ No pin for the pickup — ring them"*
for that case all along, and the landmark book fills a good deal of it. If the
drivers say that is not enough, the ask can come back at the end of the
booking rather than in the middle of it — after the fare is agreed, where it
blocks nothing.

**Never in silence.** A place typed or tapped is read back either way —
`*Diamond* — got it.` — and then the booking carries straight on to the
question that is left, or to the fare.

**And a pin is read back as the end it was taken as.** One sentence used to
answer both questions:

```
was:  Got it — the chauffeur will have that. 📍

now:  Got it — that is where the chauffeur will collect you. 📍
      Got it — that is where the chauffeur will take you. 📍
```

It read the same whichever end the pin became, so somebody whose destination
pin had just turned into their pickup was told all was well in words that
could not be checked. **No new state was needed** — `slot` is decided twenty
lines above the acknowledgement; the base simply never said it out loud.
`spot_saved` becomes `spot_saved_from` and `spot_saved_to` in all four
languages, leaving no unused string behind.

THE END, AND NOT THE AREA, deliberately. The area was read back when the
place was settled — *"Kitty — got it"* — and the nearest village to a pin is
often the next one along: a pin sent after choosing Kitty can sit 290 m from
the Queenstown marker, so *"collect you in Queenstown"* would be a fresh
confusion of exactly the kind this is for. A pin far enough from the chosen
place to be a real mistake is the pin check's business, and it says so in its
own words.

**A rule that cannot fail is not a rule.** The suite checks that the shop's
taxi strings say *chauffeur* and never *driver*, by name, from a list — and
`t` returns an empty string for a key that is not there. An empty string
contains no "driver". So between the revert and this change, both halves of
the acknowledgement passed that check **while not existing**, and the live
string of those hours was not in the list at all. The loop now asserts the
string is there before asking what it says. Renaming a key in all four
languages keeps the parity check green, which is why that one did not catch
it either.

**What this does not fix: a pin nobody asked for.** Somebody who names both
ends and then drops a pin on where they are going still has it filed as the
pickup. Only writing down which end the shop asked about catches that, and
that work was reverted on 2 December on the owner's instruction — along with
the area a pin is read back as, and a cancellation the base acts on without
waiting for the model. So two faults are still live, by choice:

| What is live | What the passenger sees |
| --- | --- |
| an unprompted pin takes the empty slot | a pin sent unasked on the way to somewhere becomes the pickup |
| cancelling is the model's to notice | a cancelled trip furnishes the next one: *"I've got Timehri as the destination"* |

The reverted work is in the history — `a5659c2`, `c0bed5c`, `2e5e9bc` and
`f19a096`. Nothing of the tariff, the landmark book, the street book or the
coordinates went with it.

**And a tap that settles the second end leaves no trace in the account unless
the agent call succeeds.** It no longer produces a screen; it produces the
booking note, and the note is recorded as the customer's turn by the agent
call itself. The suite runs without an API key on purpose, which is how this
was noticed — so the gate's tests assert the note the base hands over rather
than what ends up in the account. Worth fixing; not fixed here.

**Declining is a real answer**, and it is there for a reason: somebody
booking a car for later this afternoon has nothing useful to send and should
not be made to pretend otherwise. `Skip` carries the booking straight on to
the next question.

The label says `Skip` and not a reason. *"I'm not there yet"* and *"Not now"*
were both tried on paper and both fail the same test: a button should name
the ACTION, not guess the motive. A passenger standing right at the kerb who
simply does not want to share a pin cannot honestly tap "I'm not there yet",
and a button some customers cannot truthfully press is a button that stops
the booking. `Skip` is true whatever the reason, and reads the same at both
ends.

This was tried the other way round first — a pin offered INSTEAD of a place.
It could not work: the tariff is place names with no coordinates in it, so a
pin that happened to name somewhere priced itself and a live position, which
WhatsApp sends nameless, had to be followed by "which area is it in?". Half
the pins a passenger could send settled an end and half did not, which is a
shop behaving two ways for one gesture.

**The picker prices the trip; it does not find the door.** A village name
sets the fare and says nothing about which gate, so the pin and the typed
address are still how a driver is told where to stop — the picker replaces the
*pricing* question only. `Type the address` and, for a pickup, `Where I am
now` are on **every** screen and are never paged away: somebody going
somewhere the tariff has never heard of must still be able to book a car.

**`Type the address` voids the choice for that end.** Tapping it means *none
of these*, so whatever was picked there is cleared and the agent is told in
as many words that any place named earlier for that end is now wrong.
Without that, a passenger who picked Timehri, thought better of it and tapped
to type was asked *"whereabouts in Timehri are you going?"* — the choice was
still on file and still in the history the model reads, and `book_taxi` falls
back to the stored place, so the trip could have been booked to the village
they had just rejected. The other end is left alone.

**A pickup list quotes nothing.** Half the journey is unknown at that point,
so there is no fare to show. It used to show the tariff's own figure — what
a DELIVERY to that place costs — and a passenger choosing where to be
collected from read "Diamond $1,800" as the cost of their trip. The figure is
still used, but only to order the list by distance from town.

A typed place is matched on sound, not spelling, and forgiven **one letter
per seven of each word** — counted so that a swapped pair of letters costs one,
not two, because that is the commonest slip anybody makes. A name mistyped
further than that goes unmatched and the agent asks, which is the right way
round for a fare: a question costs a message, a wrong village costs the
difference and nobody notices until the car arrives. *Mahdia* is not *Mahaica*.

**And a word of the address is not the address.** Found while Region 10 was
being checked, and the worst kind of fault there is: not a refusal but a
confident wrong answer. `soundalike` folds c into k and v and w into f, so
`city` and `kitty` reduce to the same string — and because **one word** of a
longer address was enough on its own, six Linden names were answered with
villages ninety kilometres away and the fare quoted without a question.

| Typed | Was booked to | Where that is |
|---|---|---|
| Canvas City | **Kitty** | Georgetown |
| Rainbow City | **Kitty** | Georgetown |
| Winners Valley | **Wales** | West Bank Demerara |
| Great Falls | **Wales** | West Bank Demerara |
| Amelia Ward | **Farm** | East Bank Demerara |
| Victory Valley | **Victoria** or Wales | asked, between two wrong answers |

Read the fifth line twice. *Amelia's Ward* is priced correctly; dropping the
apostrophe and the s sent the passenger to Farm instead, because `ward`
reduces to `fard` and that is one letter from `farm`.

Matching one word of an address has to stay — `Lot 8 BV` and `beterverwagtin
east coast` are a door number, a village and a coast, and only the village is
the place. What was missing is the other half of that rule: **a near spelling
now has to account for the address**, and if what is left over could itself be
the name of somewhere, the base asks instead of picking whichever word
happened to rhyme.

The words that prove nothing about where you are — a door number, a kind of
road, a coast, a landmark, the sentence the address arrived in — are `FILLER`
in `zones.ts`. **The words a booking is made of belong in it too**, and
leaving them out cost a case the suite caught straight away: *"i want to go to
campellville instead"*, the village one letter short, was refused because
`instead` looked like it might be the name of somewhere. It is read elsewhere
as the opposite — `which-end.ts` finds a change of mind from exactly that
word — so `going`, `take`, `collect`, `pick`, `instead` and `rather` are in
the list for the same reason `east` and `street` are. The asymmetry is deliberate and worth knowing before editing
it: a word **missing** from that list can only cost a question the shop did
not need to ask, while a word wrongly **in** it still cannot cause a wrong
match, because what remains must be a near spelling of a real place.

**It does not catch everything, and one case needed the tariff instead.**
*Three Friends* was answered with **Two Friends** on the East Coast — two real
villages, two letters apart, the whole width of the country between them. That
is a near spelling covering the *whole* address, with nothing left over to
object to, so no rule about leftovers can reach it. The only thing that settles
it is the village itself being in the tariff, where an exact name wins before
any spelling is considered. Which is why it is now there.

**The names people actually use are in the tariff.** Nobody asks for a car to
Beterverwagting; they ask for **BV**. Nobody says Georgetown; they say **GT**.
The tariff had never heard of either, so the lookup came back empty and the
passenger was asked again for a place they had already named correctly — the
gazetteer those places were geocoded against lists what is on a map, not what
is in a mouth.

| What they type | What happens |
|---|---|
| `BV`, `bv`, `B.V.` | Beterverwagting. On its own the short form **is** the place, so the trip is written down under the name |
| `GT` | Georgetown, the same way |
| `Lot 8 BV` | Priced as Beterverwagting, **written down as `Lot 8 BV`** — that is where the driver goes; the village is only how it is priced |

The list lives in `ALIASES` in `zones.ts` and grows only on the word of
somebody who lives there. A wrong alias is a car sent to the wrong village,
and nothing downstream would question it.

**What is matched is also what gets written down.** The matcher could always
*price* a misspelling — `Bagotvile` is Bagotville and costs what Bagotville
costs — but the typing was what went into the record, onto the driver's card
and into the question put to the passenger, who was then asked to agree to a
place that does not exist at a figure they could not check against anything.
A trip is now booked, repriced and read back under the tariff's own spelling,
and whoever typed it is told what it was read as, so a wrong guess is caught
by the person who knows the answer.

Only a **spelling** match is rewritten. The other way a lookup succeeds is by
containing the place — `14 Delph Street, Campbellville` finds Campbellville —
and rewriting that would throw away the street and leave a driver with a
village to search. The zone is how a trip is *priced*; the address is where
the driver goes.

Ordering is by fare from the chosen pickup, which is nearest-first in the only
sense a passenger cares about and needs no trading history to be right. From
Diamond that puts Farm and Great Diamond on page one; ordering by distance
from town would have given Agricola and McDoom.

The last page has no `More…` and so may show eight; the offsets still step by
seven, which is why a short final page never repeats the one before it.

The picker is read in `place-picker.ts` **before the agent runs**, for the
same reason the service menu is fixed text: a tapped row is already structured
data, and passing it through a language model only adds a chance of a
different village coming back. Only a finished choice reaches the agent, as a
note naming both places and the fare.

It appears only where there is a tariff to pick from. A shop on the flat fee
has no places to list, and gets the old typed question instead.

### What the agent is told it already has

The picker answers its own taps. A passenger choosing Meadow Bank off a list
and then being asked for the exact spot has had three or four exchanges with
the **shop** and none with the agent — those turns never reach the agent, so
they are not in its history.

So the moment anything hands over — a typed address, a question, an "ok" —
the agent would pick up a conversation whose first half it had no record of,
and ask where they were going when they had said so two taps earlier. From
its own account, the booking had just begun.

**The greeting is a guard, not an instruction.** Once a conversation has
turns in it, the agent is no longer told to greet — it is told plainly not
to — and if it greets anyway the opening sentence is taken off the reply
before it is sent. The whole sentence, not just the hello: stopping at the
comma in *"Good evening, Shawn."* would leave the customer reading *"Shawn.
I can get a car to you"*, which is worse than the greeting was. The capital
goes back on what is left. A reply that is nothing but a greeting survives
untouched, since an empty message is worse than a stray hello.

**The base does not shout.** Reported from the live base: a reply to a
passenger written in capitals. On WhatsApp that is not emphasis, it is a
raised voice, and it reads as being shouted at by a business.

Nothing asked for it — but look at what the agent reads all day. Its
instructions are full of SHOUTED words, because that is how this codebase
emphasises things *to a model*: `NO DELIVERY ASSOCIATE IS ON DUTY`, `ALREADY
been asked`, `so it is NOT the new address`. A model writes in the register
it is spoken to.

So the prompt now says plainly that capitals are how these instructions talk
to it and not how it talks to a customer — and behind the asking, the words
are brought back to a speaking voice before they are sent:

```
HAPPY TO GET A CAR SORTED — HOW MANY OF YOU ARE TRAVELLING?
      ↓
Happy to get a car sorted — how many of you are travelling?
```

What survives, because it is not shouting: **order numbers**
(`TXI-00031`), the **short forms everybody writes** (`BV`, `GT`, `EBD`,
`OK`), **any village the tariff carries** — `MOCHA` comes back as *Mocha*,
spelled the tariff's way, because lowercasing a village is a different kind
of wrong — and **the customer's own name**, so somebody called MOHAMED is
not answered as mohamed. Sentence capitals go back on afterwards, and the
lone `A` left standing in a flattened sentence is dealt with too.

This is the third guard of its kind, beside the greeting and the plumbing,
and for the same reason each time: **a prompt is a request, not a guard.**

#### And a guard only guards the road it stands on

Reported from the live base with a screenshot, after the pin ask was
removed, so the booking ran on words from end to end:

```
◂ Welcome back to Next Minute Delivery, Shawn! 👋  …1. Taxi …
Customer ▸ 1
◂ A car it is. 🚕 I will tell you the fare before anything is booked.
◂ Where are we collecting you from?
Customer ▸ From Farm East Bank Demerara
◂ *Farm* — got it.
◂ And where are you going?
Customer ▸ Bv
◂ *Beterverwagting* — got it.
◂ Good evening — Farm to Beterverwagting, noted.          ← 20:49
```

Six messages in. The model had been told plainly not to: by then the
history was **two turns deep**, so `context.ts` had put *"This conversation
is already under way: do NOT greet them, do not say good morning or good
evening"* in front of it. It greeted anyway — which is the whole reason the
guard above exists.

**The guard was fine. It was not on that road.**

There are two ways to the model, and only one of them came through the
sanitiser:

| road | when | guarded |
|---|---|---|
| `handleIncoming` | the customer says something the base cannot settle | yes |
| `thenTheAgent` | the **base** settles the last end and hands over a note | **no** |

`thenTheAgent` called `runAgent` and returned what came back untouched —
skipping `calmShouting` with it, so a reply could have arrived in capitals
too. Everything before that message in the screenshot is the base speaking;
the model's first words in the whole conversation are the ones with *Good
evening* on them, and nothing stood between them and the passenger.

Both roads now go through one function, `asTheShopSpeaks`, which does the
greeting and the shouting together. `thenTheAgent` reads `underway` **before**
`runAgent` runs, for the same reason `handleIncoming` always did: running it
writes the turn, which would make every conversation look as though it were
already going.

It tests whether the **customer** opened with a greeting — `msg.text`, not
the note — because the note is the base's own words, written by this
codebase. Somebody who writes *"good evening, Farm to BV"* is still greeted
back on the first turn.

**The test for it reads the file, not the behaviour.** A unit test of
`sanitizeGreeting` passed all the way through this bug, because the function
was never wrong. So the suite counts every `runAgent(` in `conversation.ts`
and requires each one to sit inside an `asTheShopSpeaks(` call, and it names
the offending line when it does not. A third road will be added one day by
somebody who does not know this happened.

**The turns the base answered are written into the agent's account.** A tap
is recorded as the words the passenger saw — `Zeelugt`, not
`pick:to:place:Zeelugt` — with the base's reply beside it, in the same shape
the agent's own turns are stored in. Without that, six taps into a booking
with the destination already chosen, the agent said *"Good evening, Shawn"*
and offered to settle the pickup: it was opening an empty conversation,
because as far as its history went the conversation was empty.

And every turn carries a line saying what the base actually holds:

> This taxi already has its pickup *Meadow Bank*, destination *Zeelugt*,
> chosen off the place picker — treat that as said and do not ask for it
> again. The tariff prices the trip at $4,200; book_taxi quotes it properly.

The same correction `openJobsLine` makes for finished orders, and for the
same reason: an agent answering from a stale account is not being stubborn,
it is answering from the only account it has.

The standing taxi brief was corrected to match the base it describes. It
said **"never quote a fare: the driver agrees it with the passenger"** —
true when a taxi had no tariff, and flatly contradicting `book_taxi`, which
had been quoting one beside it ever since.

### The fare, and the three answers to it

Once both ends are known the fare goes out as **three buttons**, which is
exactly WhatsApp's limit:

```
Your fare is *$700*, payable to the driver. Waiting after pickup is
charged separately.

[Book it]  [Change destination]  [Cancel]
```

**The passenger is not asked whether the fare is all right.** That question
has two answers and the commonest one is neither of them: somebody who balks
at a figure usually wants a different destination, not no taxi. Asked as a
yes/no, they have to type their way back to a list they have already used.

| Tap | What happens |
|---|---|
| **Book it** | The car is dispatched. The agent is told the fare is settled, so it neither quotes it again nor asks |
| **Change destination** | The destination list reopens, priced from the same pickup. **The pickup is kept** — they have not moved |
| **Cancel** | Both ends and both pins are let go, the service is cleared, and the next message starts fresh |

The buttons are sent **by `book_taxi` itself**, not written by the agent, so a
fare cannot be quoted without its answers attached and cannot be skipped by a
turn that forgets to ask. What each button means travels in its **id**, never
its title: the titles are words in whatever language the passenger writes, and
matching on those would be matching on a translation.

**The gate is the base's record, not the model's word for it.** `book_taxi`
takes a `fare_confirmed` flag, and a flag is a field the model fills in — after
a long exchange about where somebody is going, it will set it believing the
figure came up somewhere. So the base writes down the fare it actually sent
(`customers.taxi_fare_shown`) and checks the claim against it:

| Quoted now | Shown earlier | What happens |
|---|---|---|
| $700 | $700 | Booked. The confirmation repeats the figure |
| $700 | nothing | The fare goes out again. Nothing is dispatched |
| $700 | $900 — the trip changed | The new fare goes out again |

This is why it matters: the booking confirmation used to report the fare as
*"to be agreed with the driver"* and tell the agent not to mention one — true
when a taxi had no tariff, wrong since it got one. Combined with a skippable
quote, a priced trip could reach the road **without any figure ever reaching
the passenger**. Both halves are closed: the quote cannot be skipped, and the
confirmation repeats the agreed fare.

Where the tariff genuinely cannot price a trip there is still no figure, and
the base says so plainly rather than inventing one — the driver agrees it.

### The journey

| Step | Who | What the passenger is told |
|---|---|---|
| Booked | The agent, once the fare is agreed | The job number, and that a car is being found |
| Accepted | **An associate**, tapping Accept | *A driver is on the way to collect you*, with the safety code |
| **Passenger onboard** | The associate, when they are in the car | *You are on your way*, with the fare |
| **Passenger arrived** | The associate, at the destination | *Trip complete — you have arrived* |
| Nobody there | The associate, at the pickup | *The driver could not find you* |

### From accepting to boarding

**Accepting puts the driver on the road, not at the kerb**, so the card
offers only what can happen while driving there:

```
[Arrived at pickup]  [Passenger cancelled]
```

Tapping *Arrived at pickup* records the minute, tells the passenger their car
is outside, and changes the card to the three things that can happen now:

```
🚕 *TXI-00019* — at the pickup, 20:05.
Say the safety code to Marcia before they get in.

[Passenger onboard]  [Passenger not found]  [Passenger cancelled]
```

The passenger gets:

```
🚕 Your chauffeur is outside and will say your safety code *6938* before you get in.
```

A car at a kerb that nobody has mentioned is a car the passenger does not know
is theirs — and this is the minute before they get in, which is the minute the
code is for. One sentence, because that is how it reads standing on a
pavement.

**An order with no code says nothing about one, to either side.** Found by
driving the real thing over the webhook: the passenger's message filled the
gap with a dash — *"will say your safety code — before you get in"* — and
the associate's own card told them to say one anyway. Two people were sent
to the same kerb to exchange something neither of them had, which is worse
than silence because both of them act on it. Now:

```
🚕 Your chauffeur is outside.
```

```
🚕 *TXI-00902* — at the pickup, 22:59.
```

The digits are not repeated on the arrival card even when there are some.
They were on the card that offered the job, and **the code is said once** — a
gate shown twice is a decoration.

**"Arrived" means two different things on a taxi, and the status tells them
apart.** At the kerb it means *I am here*; with somebody in the car it ends
the trip. The driver types the same word for the same thing they just did,
and tapping the arrival twice does not move the time it was recorded.

| Tap | What it records | What the passenger is told |
|---|---|---|
| **Passenger onboard** | the trip is under way | *You are on your way*, with the fare |
| **Passenger not found** | **returned**, nobody there | *The driver could not find you at the pickup* |
| **Passenger cancelled** | **cancelled**, their decision | *Trip X has been cancelled: you asked us to* |

**Not found and cancelled are different events and stay that way.** One is
somebody who did not come; the other is somebody who changed their mind. Told
apart, the base can see which passengers waste trips; rolled together, it
cannot.

**A driver cannot cancel anything else, anywhere.** That rule is right — an
associate at a door with food in their hand must not be able to void an
order. A taxi before pickup is the one case with nothing in anybody's hands,
and once the passenger is in the car it is refused again:

> TXI-00019 is under way with the passenger in the car. Finish the trip, or
> ring the base.

**Once the passenger is aboard, the card drops the pin warning and the
telephone number.** Both exist to find somebody who is not with you, and the
passenger is sitting in the car — "⚠️ No pin — ring +592…" would be telling a
driver to telephone the person beside them. What it says instead is the one
thing still unknown:

```
🚕 *TXI-00019* — passenger onboard
*Take to:* 14 Delph Street, Campbellville
```

A delivery keeps both, because its customer is at the far end.

**A taxi uses its own words.** The buttons read **Passenger onboard** and
**Passenger arrived**, never *Uplifted* and *Delivered* — one is what you do
to a parcel and the other is what happens to one. Typed, `onboard`, `aboard`
and `arrived` all work, and the status underneath is the same `on_the_way`
and `delivered` every other job uses, so nothing downstream has to know.

**`arrived` is a taxi word only.** A delivery associate typing it means they
have reached the kitchen, and reading that as a completed delivery would
close an order whose food is still on the counter.

### The receipt

A trip the base priced ends with a receipt, like any other order — and the
points for it are printed on the receipt rather than sent separately, because
a passenger standing on a pavement should get one thing to read:

```
Trip TXI-00019 complete — you have arrived. 🚕

🧾 *Receipt* — 19 Nov 2026, 6:51 pm
🚕 Trip: Stabroek Market → 14 Delph Street, Campbellville

Fare $500
Waiting 20 min $600
*Total $1,100* — paid in cash

You earned *110 points* on this trip.

Thank you for choosing Next Minute Delivery!
See you next time! 👋
```

Then the rating list, as every delivery gets:

```
How was the trip, Marcia?
              [ Rate this trip ▾ ]
```

**Points come off the whole trip** — the fare and the waiting together, at
the same rate as a delivery charge: $10 is a point. A $500 fare with $600 of
waiting is a $1,100 trip and earns 110, which is the total printed on the
receipt the passenger is holding.

**A trip the tariff could not price gets no receipt.** There is no fare to
print, the driver settled it in the car, and `*Total $0* — paid in cash`
after a journey somebody has just paid for is worse than silence.

### The safety code

**Four digits, and they run the opposite way to a delivery code.**

A delivery code travels customer → associate and proves the person at the door
is the one who ordered. A taxi's travels **driver → passenger** and proves the
car at the kerb is the one the base sent.

| | |
|---|---|
| Issued | When the trip is booked |
| On the driver's card | When they accept it — with the passenger's name and number |
| In the passenger's chat | The same moment, with the news that a car is coming |
| Checked | **At the kerb. The driver says it; the passenger checks it before getting in** |

The passenger is told plainly: if the driver says anything else, do not get
into the car, message us. Nothing is typed back and nothing is verified by the
shop — the check happens between two people standing in a road, which is the
only place it can happen.

A job **handed to another associate carries the code with it**, or the new
driver pulls up knowing nothing and the passenger rightly refuses to get in.

The digits live in their own column, not the delivery code's. Sharing one
would have put a number the driver must read out into every branch written to
keep numbers away from them.

**A taxi has no delivery code.** A passenger is not handed over against four
digits; they get out of the car. The Delivered button closes the job.

**Nobody there is reported from the pickup**, before anyone is in the car —
which is the one place it differs from a parcel, where nothing can come back
until it has been collected.

### Waiting

**$30 a minute, from the first, once the passenger is in the car.**

Waiting is the car stopped at the passenger's request — the pharmacy, a gate,
somebody running in for five minutes — not the time before pickup. Whole
minutes only, **rounded down**: the part-minute goes to the passenger, who is
not the one doing the tapping.

| Waited in total | Charge |
|---|---|
| 1 min | $30 |
| 12 min | $360 |
| 20 min | $600 |
| 45 min | $1,350 |

It was half-hour blocks to begin with, which is easy to apply at a kerb and
wrong at both ends of the scale: a two-minute stop cost the same $800 as a
thirty-minute one, and the thirty-first minute doubled the bill.

**Two taps, no numbers.** The driver taps *Waiting* when the car stops and
*Moving* when it goes again; the base times it. While a stop is open, *Moving*
is the only button on the card — anything else would be a way to end the trip
with the clock still running.

```
Wayne ▸ 19 waiting
Wayne ◂ ⏱ Waiting from 18:26. Tap when you move off.
        ⏱ *Waiting:* $30 a minute, from the first minute.

Wayne ▸ 19 moving
Wayne ◂ ⏱ 12 min waited, 12 in total — *$360* so far.
```

**Totalled across the trip.** Twelve minutes at the pharmacy and eight at a
gate is twenty minutes — $600, however it was split.

```
Wayne ◂ TXI-00019 → *passenger arrived*.
        ⏱ Waited 20 min in total — *$600* to add to the fare.
```

**A forgotten clock is closed at the drop.** A trip cannot end with one still
running: the drop is when the car stopped being theirs to wait in.

**Rounded down**, each stop. The figure decides money, so a driver tapping a
few seconds late should not cost the passenger a minute.

**The passenger is told that waiting is extra, but not the rate.** The fare
message says *"Waiting after pickup is charged separately"* and gives no
figure, so the driver states the $30 a minute before the first stop. Nothing is
charged before pickup, and waiting is refused on a trip that has not started.

### The fare

**Priced from the same tariff as everything else**, both ends, so a taxi from
Georgetown to Farm costs the $1,800 a delivery to Farm costs, and Diamond to
Mon Repos costs the $2,500 that going into town and back out costs.

| Trip | Fare |
|---|---|
| Stabroek → Kitty | $500 |
| Georgetown → Farm | $1,800 |
| Diamond → Mon Repos | $2,500 |
| Georgetown → Parika | $5,000 |

**Quoted and agreed before the car is booked**, exactly like a delivery
charge. `book_taxi` called the first time returns the figure and the words to
read back; called again with `fare_confirmed` it books. Nothing is booked on
a fare the passenger has not heard.

```
The fare Stabroek to Campbellville is $500, payable to the driver.
Waiting after pickup is charged separately.
```

The driver's card carries the same figure, so there is one number in the
conversation:

```
*Fare $500* — the passenger has been told this. Collect it from them.
⏱ *Waiting:* $30 a minute, from the first minute.
```

**A trip the tariff cannot place has no fare**, and falls back to the driver
agreeing it with the passenger — which is what every taxi did before this.
Better that than inventing a figure for a place the base cannot name.

**The fare is not counted as cash the base is owed.** It lives in its own
column, not in the order's total, because `cash` sums totals to tell an
associate what to hand in — and whether any part of a taxi fare is handed in
is a question nobody has answered yet. Waiting is extra and is settled the
same way.

### What it shares with everything else

- **Nobody on duty, no booking.** The customer is told plainly, and no car or
  time is promised.
- **Offered to every free associate**; the first to accept takes it.
- A taxi **nobody was free for waits** and is offered again the moment an
  associate clocks on or finishes a job — the same queue a parcel waits in.
- The whole trail is recorded: booked, accepted, uplifted, closed, by number.

---

## 9. Money

Everything is cash on delivery unless `PAYMENT_METHODS` says otherwise.

| | Paid | Counted against |
|---|---|---|
| Grocery, restaurant | at the door, by whoever receives it | whoever **delivered** it |
| Parcel | at the pickup, by the sender | whoever **uplifted** it |
| Taxi | in the car, at the fare the base quoted, plus any waiting | **nothing** — the fare is kept apart from the cash to hand in |

That difference matters when a job is transferred: a parcel's fee stays with
the associate who collected it, because that is who has the notes.

`cash` from the base shows the day's takings per associate, counted from
midnight on the base's own clock. An order closed by the base rather than by an
associate appears as its own row, named as such, so the figures reconcile to
the till.

An associate sees their own figure with `cash`, and is told it again when they
clock off — the one moment they are certain to read it. Nobody can hand over
money they were never told the amount of.

Clocking off gives **two** figures when they differ: this shift, and the whole
day. Somebody who also worked this morning may still be carrying that money —
the shift figure alone would understate what they owe, and the day's figure
would double-count anything already handed in. Both are shown, and the person
holding it says which applies.

Clocking off does not finish what is already in the bag. An associate still
carrying orders is told so, by order number.

---

## 10. Settings

All set in the **Render dashboard → your service → Environment**. The dashboard
overrides `render.yaml`, so a value in the file is ignored if it is also set
there. Render restarts the service when you save.

### Must be set

| Variable | What breaks without it |
|---|---|
| `STAFF_NUMBERS` | **The base hears nothing.** No new-order alerts, no `cash`, no `backup`, no warnings. Comma-separated digits, no `+` |
| `ASSOCIATES` | No associate can be dispatched or reach the base |
| `WHATSAPP_*`, `ANTHROPIC_API_KEY` | Nothing works at all |

A staff or associate number must be a **personal** WhatsApp number, different
from the business number the agent sends from. The agent cannot message itself.

### Worth setting

| Variable | Default | What it does |
|---|---|---|
| `STORE_NAME` | Our Delivery Service | Used in every customer message |
| `STORE_HOURS` | Mon-Sat 8am-8pm | `24 hours` for round the clock |
| `STORE_TIMEZONE` | America/Guyana | Decides when "today" starts |
| `DELIVERY_FEE` | 0 | Flat fee on shopping orders |
| `FREE_DELIVERY_OVER` | 0 | Waives it above this subtotal, **groceries only** |
| `MIN_ORDER_TOTAL` | 0 | Smallest order accepted |
| `WELCOME_POINTS` | 200 | Given once to a new customer who gave their name, on their first arrival. `0` switches it off |
| `PARCEL_FEE_BASE` | **0** | Flat part of a parcel fee. **At 0 every parcel books unpriced** — see below |
| `PARCEL_FEE_PER_KM` | **0** | Per-kilometre part |
| `PARCEL_MAX_KM` | 0 | Beyond this a parcel is refused. 0 = no limit |
| `SERVICE_RADIUS_KM` | 0 | Beyond this an order is refused. 0 = no limit |

### The grocery shop

Your grocery is a **shop**, with its own record, exactly like a restaurant. It
has its own name, its own hours, its own pickup address and its own WhatsApp
number, and it accepts an order before anybody packs it.

It is created for you. The first time the agent starts it makes one, named
after `STORE_NAME`, open **24 hours**, with **no minimum order**, and every
product you have already imported is filed into it. Its code is `GROCERY`.

It has no number of its own at that moment, and takes one from the first of
these that can supply it: the `GROCERY_NUMBER` setting, if you had one; then
its row in `data/outlets.csv`. After that the number is the shop's own and
nothing overwrites it.

| What | Where it lives | How to change it |
|---|---|---|
| Its name | the shop's own record | `name GROCERY Centro de Gangas` |
| Its number | the shop's own record | `number GROCERY 5927410186` |
| Its hours | the shop's own record | `hours GROCERY 24 hours` |
| Its minimum | the shop's own record | `minimum GROCERY 1500` |
| Its delivery fee | the shop's own record | `fee GROCERY 700` |
| Where it is collected from | the shop's own record | share a location pin |

`npm run check` tells you if it has no number, because a grocery nobody can
reach is a grocery with nobody packing.

### One kitchen, one number

A shop is found **by** its WhatsApp number — `outletByWhatsapp` takes the first
active row with that number and there is no second answer. So two shops cannot
share one, and the failure is quiet rather than loud. Measured, with both on
`5926767471`:

```
a message from 5926767471 resolves to:  A Taste of Guyana [TOG]

placed ORD-09001 with Fatima's Kitchen — a Snapper Stew

the kitchen types "9001 confirmed":
  "No order 9001 for A Taste of Guyana. Send `orders` to see yours."
the kitchen types "orders":
  "Nothing waiting on you right now. 🎉"

ORD-09001 status: pending
```

The ticket reaches the phone and then cannot be accepted by it. The refusal is
right — it is the same answer for *"no such order"* and *"not yours"*, so one
kitchen cannot probe another's order numbers — it simply cannot tell two shops
on one handset apart. The second kitchen's orders are unacceptable and
invisible at once.

**And a shop with no number must not be left active.** `listOutlets` filters on
`active` alone and never looks at the number, so a numberless shop is still
offered, still takes orders, and tells nobody: dispatch logs `no_number` and
the food is never cooked. Taking the number off a shop and leaving it on is
worse than closing it.

### Who is on the base today

As of 22 December 2026:

| | | |
|---|---|---|
| `GROCERY` | Centro de Gangas | grocery, Meadowbank |
| `FK` | Fatima's Kitchen | restaurant, Wortmanville |
| `TOG` | A Taste of Guyana Roti Shop & Bakery | **paused — not trading** |

A Taste of Guyana is `active=0` in `data/outlets.csv`, not deleted: its menu
and its order history are intact and one character brings it back. Its number
went to Fatima's Kitchen, so it needs one of its own before it returns.

It still appears all through this manual as the worked example for menus,
stickers and welcome messages. Those examples are about how the base behaves,
and they are no less true for the shop being shut this week.

Renaming it is a command rather than an edit to the file, because the file is
not re-read on a hosted deployment. The name is copied onto each order when it
is placed, so orders from before a rename keep the old name — that is their
history, and the command says so when you rename.

### The picking list

Every grocery order arrives at that number the moment it is placed:

```
🛒 *Order ORD-00074* — please pick

2 x Rice, 5kg
1 x Cooking oil, 1.8L
3 x Channa

Goods total $8,450
Ordered 10:14

Tap *Confirm* to accept, then *ORD-00074 ready* when the bag is packed
and a delivery associate will come.

[ Confirm ]  [ Cancel ]
```

**Goods total, not the order total.** The delivery fee is not theirs to collect
and not theirs to be asked about. No address, no customer number, no map link —
a picking list with a doorstep in it is one somebody has to read twice.

*Ready* appears only after *Confirm*, the same rule kitchens follow. And
*Ready* is what sends the delivery associate: before it, there is nothing in a
bag for them to collect.

A kitchen gets the same message with different words — *please prepare*, and a
food total. One ticket, two shapes, picked by what kind of shop it is.

The dispatch desk's own alert follows the same rule: 🛒 and "Picking takes
about 20 minutes" for a grocery, 🍽️ and "Kitchen reckons about 20 minutes" for
a kitchen. It used to say the kitchen line over a bag of shopping, because
having a shop and being cooked were once the same fact.

### Photographs

**The aisle marks what can be seen.** An item with a picture carries a camera,
so a customer knows what to ask for:

```
(a) Bananas — $420 (per kg) 📷
(b) Bora — $320 (bundle) 📷
(c) Callaloo — $280 (bundle) 📷
(d) Carrots — $580 (per kg)

Put the quantity beside the letter, like *a x2, d x1*.
Say the word for a photo of any of the 📷 ones.
```

> **customer:** "show me the bora"

```
[ photo ]  Bora — $320 / bundle
```

**It offers rather than waiting to be asked**, and sends one unprompted where
it would settle something — two items easily confused, a size hard to picture,
anything a customer hesitates over. A picture answers *"is that the big bag?"*
better than a sentence about grams.

**It never offers one that does not exist.** Only the marked items have a
picture; promising one and then taking it back makes a shop look like it is
losing things. Where there is none it describes the item in a few words and
moves on. Search results carry the same flag.

One photo to a message, so two or three in a row at most — a screen filling
with pictures is a screen nobody can shop from.



`show_product_photo` works and the catalogue has none, which is the single
cheapest thing that would make the shop feel finished.

**Photograph the shelf and send it to the shop.** From a staff number, send
the picture with the SKU as its caption:

```
[photo of the bora]  "photo VEG-006"

  📸 Saved the photo for *Bora* (VEG-006).
  1 of 72 products now have one.
```

Take it again and it replaces the first — a shopkeeper who photographs the
tomatoes twice means the second one. A SKU that does not exist is refused
rather than written to a file nothing will ever read:

```
"photo VEG-999"

  No product with SKU *VEG-999*.
  Check it against the list from `npm run photos:wanted`…
```

**A photo with no caption is still a menu being onboarded.** The caption is
the whole disambiguation and has to be: a laminated menu and a bag of rice
are both just a photo from the shop's own number.

**Photos live on disk**, on the host's persistent disk where deploys cannot
reach and git cannot write — which is why sending them in matters. Dropping
`RIC-001.jpg` into the folder works too if you have one. A URL in the
catalogue CSV wins where there is one; the folder is the fallback.

**`PUBLIC_BASE_URL` has to be set** or nothing is ever shown: without it the
photo has no address to give WhatsApp, and the picture is silently skipped.
On Render it falls back to `RENDER_EXTERNAL_URL`, which the host sets itself.
Saving a photo while it is unset says so.

```
npm run photos:wanted
```

prints what is still missing, aisle by aisle in the order somebody walks the
shop, with the filename to save each one under — and writes the same list to
`data/photos-wanted.csv` for carrying on a phone.

```
npm run photos:find
```

looks for matches on Open Food Facts, which is an open database of **branded
packaged goods**. That is the catch: this shop sells bora, callaloo, plantain,
snapper and tennis rolls, and a database of packaged brands does not hold a
photograph of them.

> **It asked the wrong question for a long time.** This called
> `/api/v2/search?search_terms=…`, and v2 takes structured filters rather than
> free text. It does not reject a parameter it has never heard of — it ignores
> it. So every search returned page one of the unfiltered database:
> `"count": 4981200`, five million products, the first of which is a French
> cream cheese. Seventy-two searches for rice, bleach and nappies all came back
> *Fromage Blanc Nature*, scored 0.00, and the scorer correctly rejected every
> one. The run looked like it was working and reporting an empty database.
> Free text lives on `search.openfoodfacts.org` instead. Against the right
> endpoint the same catalogue returns **55 of 72 above the bar**, including a
> CHIEF green seasoning and tennis rolls from Shivram's Bakery.

**A score of 1.00 still is not a yes.** The scorer checks that our distinctive
words appear in theirs, so it cannot see words they add that change what the
thing is: *Plantain* sits perfectly inside *Plantain Chips*, *Pineapple* inside
*Pineapple Fruit Tea*, *Salted Peanuts* inside *Milk Chocolate with Salted
Peanuts*. All three score a flawless 1.00 and all three are the wrong product.
Every candidate is written to `data/photo-candidates.csv` whatever it scored,
and nothing is applied without `--apply`. The bar is unchanged: a wrong photo
is worse than none, and a customer shown a ketchup bottle for tomatoes trusts
nothing else on the screen.

**And the licence travels with the picture.** Open Food Facts photographs are
CC-BY-SA, which asks for attribution and for derivatives to carry the same
terms. A supplier's own product shot, given for the purpose, carries no such
string.

To see every card for all three kinds of business side by side, run
`node cards-gallery.ts`. It drives the real notify and dispatch functions and
prints what they hand to WhatsApp, so it is the message rather than a
description of one.

And for the other side of it — what the customer sees, from hello to the
receipt — run `node customer-view.ts`. One grocery order: shopping by number,
a delivery asked for after five, and every status message as it arrives. Both
scripts work on a throwaway database and cannot touch real trading data.

**The number does not need to be staff.** This is the part worth knowing if you
set this up before: a grocery is reached through its own record, so whoever
holds that number can Confirm and Cancel without being on `STAFF_NUMBERS` — and
without the promotion to staff that would have outranked their job as a
delivery associate.

If the shop has not messaged the business number in 24 hours, WhatsApp will not
let a message with buttons through. It is held and handed over the moment they
next write, which is the same protection the kitchens have.

### What the customer is told when they place an order

Received, and nothing more. These are the words, not a description of them:

> Got it — ORD-00083 received, but not yet confirmed. The moment A Taste of
> Guyana confirms it, we'll let you know.

For a grocery order the base is not named, because with a single grocery the
customer is never shown which one they are in:

> Got it — ORD-00083 received, but not yet confirmed. The moment the base
> confirms it, we'll let you know.

The agent is handed that sentence and told to send it word for word. It may
change one thing: the language, if the customer has been writing in another.
Everything the agent used to add to this message was something it did not
know — that a kitchen had the order, that it would be twenty minutes, what was
owed and where to pay it.

It used to say more than it knew. The agent was handed the customer's name,
address, map pin and telephone number along with the order number, and did the
natural thing with them: read them back. It also quoted the base's own
`prep_minutes` setting as though the kitchen had spoken — *"the kitchen says
about 20 minutes"* — when the kitchen had said nothing and may not have seen
the order at all.

So that reply now carries the order number and what was ordered, and nothing
else.

| Left out | Why |
|---|---|
| Name, address, pin, telephone | typed a moment ago; nobody wants their address recited on a shared phone |
| The total and the delivery fee | nothing is owed on an order nobody has accepted |
| How and where to pay | a sum beside a payment method reads as a bill |
| Preparation time | what they are waiting for is acceptance, not cooking |

The money arrives with the acceptance, which is the first moment anything is
actually owed — the base may refuse the order and the kitchen may be shut. The
prices were in the question the customer answered to get here, one message
earlier, so nothing is hidden by leaving them out.

The acceptance is a separate message, sent when it actually happens.

### When nobody is at the door

Any order can come back. The associate gets a *Nobody there* button beside the
code prompt, and `7 nobody there` works typed:

```
ORD-00083 → *returned*.
Customer notified.
```

The order is recorded as **returned**, with the reason *nobody there*. It is
not recorded as delivered — which matters for three separate people:

- the **customer** is not told their order arrived when it did not
- the **associate** is not charged for cash nobody ever handed them
- the **shop** sees it in the queue as returned, and can act on it

This used to be parcels only, on the reasoning that food never comes back
because food is eaten. True of the curry and untrue of everything around it: a
bag of rice goes back on the shelf, and even a meal nobody can save still has
to be written down as not delivered. The only options were *Delivered* and
*No code*, and both closed the order.

Where the goods end up differs by kind — a parcel to its sender, a grocery
onto the shelf, a restaurant meal almost certainly written off — but that is
the base's business, not the order status's.

**What the customer is told** differs too. A parcel sender really is getting it
back, so they are told so. Everybody else is the person who was not at the
door:

> Order ORD-00083 has come back — there was nobody at the door to take it.
> Message us when you are ready and we will arrange another delivery.

**Stock is put back by itself.** A returned or cancelled order's tracked items
go back into the count, once per order — see *A cancelled order goes back on
the shelf*. If the goods came back spoiled, correct the count by hand: the base
cannot tell a sound bag of rice from a burst one.

### A parcel with no price on it

With `PARCEL_FEE_BASE` and `PARCEL_FEE_PER_KM` both at 0, a parcel is still
booked — the agent never invents a figure, because a quoted price is a promise
and a wrong one is an argument on a doorstep.

**The delivery associate agrees the price at the pickup.** They are the one who
turns up and sees the parcel, so they are the only person who can. The
customer is told so:

> The delivery associate will confirm the cost with you before it is uplifted.

This used to say *the shop* would confirm it, and the associate's own card said
the same — so the customer waited for a message nobody was going to send, and
the associate waited for a price the shop was not setting. Their card now says:

```
*Fee not set* — agree it with the sender at the pickup
```

Set a base, and optionally a rate per kilometre, and none of this applies: the
fee is quoted at booking like any other.

### A code answers about one order

Four digits typed by an associate are tested against **the order they picked
up last**, because that is the door they are standing at. Every message about
it names that order and no other.

It used to ask which, when they were carrying more than one, and list each
order with the customer's name beside it. That answers a question nobody
asked — they are at one door, not choosing between doors — and it puts other
people's undelivered orders on a screen the customer at that door can read
over.

Naming an order explicitly still wins: `86 1234` is about order 86 whatever
else they are carrying.

### A wrong code at the door

Five attempts, whatever the order is. What the associate is told differs.

Five rather than three because three was tight at a real door: a customer
reading digits off a phone in the dark, a neighbour taking the bag, an older
message read out by mistake. Each costs a try, and running out closes an
honest delivery as unverified. Four digits is 9,000 possibilities, so five
guesses is nowhere near enough to find one — the limit is there to stop an
associate verifying a delivery without the customer, and it still does.

**A restaurant order** says the fact and nothing else:

```
That code is incorrect for ORD-00083.

[ No code ]
```

**A grocery or a parcel** also names who to ask, which matters when the person
at the door is not the person who ordered:

```
❌ That code is not correct for ORD-91001.

Ask Anita for the code Ramesh passed on. 4 tries left.

[ Wrong code ]  [ Nobody there ]
```

**On the fifth wrong attempt the code is spent.** It stops being required and
the order closes, recorded permanently as delivered with the code never
confirmed. A code cannot hold a delivery open for ever, and an associate who
cannot close a job will close it some other way.

### The pin is always on the card

**If a pin was sent for a delivery, the card carries it** — beside the
written address, not instead of it.

| What the order has | What the card shows |
|---|---|
| An address | the address |
| A pin only | the pin's label and the link |
| An address and a pin | **both** |
| Neither | ⚠️ *NO PIN — ring before you set off* |

It used to be one or the other, and the address won. The reasoning was that
two ways to one door leave an associate deciding which to believe: the
address is what the customer *meant*, the pin is where they happened to be
standing.

That reasoning is spent. Checkout now asks for the pin **as the door**, in
those words — *“send your exact spot so the associate comes straight to your
door”* — so a pin on an order is a deliberate answer rather than an accident
of geography. Suppressing it threw away the better of the two directions and
left somebody reading a lot number for a house they could have been driven
to.

The pin does its other work regardless: it silences the NO PIN warning, and
it is what the out-of-area check measures, so an associate is still told
when a drop is beyond the delivery area.

This applies to a parcel's destination and to an order going to somebody
else, including one where the buyer deliberately shared a pin for the
recipient's door.

### The dispatch map

Every open job on one page, at **`/dispatch?key=…`**, behind the same token
the backup downloads use. Red is pending, amber confirmed, blue ready, green
on the way; a job waiting three quarters of an hour draws bigger and
heavier. Tapping a pin gives the order number, the customer, the address,
their number as a dialable link, the figure to collect, how long it has
waited and who has it.

Under the map, the same jobs as a list — which is where **`no pin — ring
before setting off`** shows up, because a job with no pin cannot be on a map
and is exactly the one somebody needs to see.

It refreshes itself every twenty seconds and fits the view to the work on
its first load, so a morning with three drops on the East Coast looks like
three drops on the East Coast.

**Delivered work is on it too.** A dropdown in the header — *off, today, 7
days, 30 days* — draws every finished delivery as a small grey dot, with the
count and what they came to beside it: *5 delivered · $21,000*. Tapping one
gives the order, the customer, the address, the figure and when it landed.

That is the same map asked a different question. The coloured pins are what
is left to do; the grey ones are where the business actually is — which
streets carry it, which village is worth an associate based nearby, and
whether a corridor of the tariff is earning anything at all.

They are drawn under the live pins, never over them, and the view still fits
itself to the open work. The query is bounded twice, by days and by count,
because this is the one thing on the page that grows for ever: a shop two
years in has tens of thousands of these, and a page that tries to draw all
of them is a page that stops opening on the phone it is needed on. Only
deliveries with a pin appear — inventing one from a written address would
put a dot on a village centre and call it a doorstep.

**It does not track anybody, and will not pretend to.** WhatsApp never sends
a business number a moving location — only the single pin a customer chose
to share — so what the map honestly knows is where each job is going, where
it is coming from, and how long it has been waiting.

**Treat the link as the password.** The page prints customer names,
addresses and telephone numbers, which is what makes it useful and what
makes it dangerous: it shares `BACKUP_TOKEN` rather than inventing a second
secret, returns **404** without it, and is marked no-store and noindex. If
the link goes anywhere it should not, rotate that token.

**`npm run map:check`** proves it without eyeballs: twenty-four checks
against a throwaway shop on a spare port — that no key, a wrong key and a
wrong key of the right length are all 404, that the data endpoint is shut
too, that the page is no-store and noindex, that an unpinned job is counted
rather than drawn, that the history window is off unless asked and capped at
ninety days. `/health` reports `dispatchMap: true` when the map is mounted,
because from outside a missing token and one too short to be a password look
identical.

Tiles come from OpenStreetMap. Their public tile service is fine for a
dispatcher opening a page a few times a day and is not for heavy traffic; a
shop that leaves this open on a screen all day should put a free MapTiler or
Stadia key behind it.

### The cash, and what it is made of

The associate's card ends with the figure to collect and the figure broken
down, because the associate is the one asked to justify it at a gate:

```
*Collect $3,700 cash* from the customer
$3,200 food + $500 delivery
```

It said `(2 items + delivery)` before — a description of a receipt rather than
a receipt. Somebody asked *"why is it three thousand seven hundred?"* got an
answer that did not add up to anything.

It says **food** for a restaurant order and **goods** for a grocery one, and
where there is no delivery charge it says so rather than printing a zero:

```
*Collect $1,900 cash* from the customer
$1,900 goods, delivery free
```

The split, not the item prices. The customer's own receipt itemises it
afterwards, and a card held in one hand at a gate should answer the question
actually asked — what is the delivery costing me — in one line. The item list
higher up the card stays a list of things to check in the bag.

### And the doorstep line says something new

Under the address the card prints the customer's own words about finding the
door — *blue gate, upstairs flat*. It is printed **only when it is not the
address again**:

| Address | Note | The card prints |
|---|---|---|
| 26 Brickdam, Georgetown | Blue gate, upstairs flat | both lines |
| 26 Brickdam, Georgetown | 26 Brickdam, Georgetown | the address, once |
| 26 Brickdam, Georgetown | 26 Brickdam | the address, once |
| *(none)* | 26 Brickdam | the note — it is all there is |

A note that only repeats the address is now dropped when the order is written,
so it is not in the record either.

Order 93's card read `26 Brickdam, Georgetown` and then, on the next line,
`26 Brickdam, Georgetown`. The tool the agent calls has always told it not to
repeat the address in the note — but a prompt is a request, not a guard, and
when the one line a customer types is both their address and their only
landmark, there is no reason for the agent to put it in one field rather than
both. The same place twice is not extra information: it is a line read at a
gate, checked against the one above it, and trusted a little less.

Matching is on whole words, either way round, ignoring case and punctuation, so
*26 Brickdam* under *26 Brickdam, Georgetown* is caught — while *Diamond*
under *Diamondback Street* is not, because that is somewhere else entirely.
It is the same test that keeps a pin's label from repeating the address.

### Starting the count again

A shop that has been testing in public ends up with a database full of
rehearsals. `RESET_SHOP` clears the trading record on the next boot and starts
the order numbers at `ORD-00001`.

```
RESET_SHOP=erase-2026-11-17
```

**Gone:** every order, its items and its event trail; baskets, parked baskets
and parcel drafts; customers, saved addresses and pins; conversations; the
message log; the unmet-demand record.

**Kept:** the catalogue, the outlets and the delivery associates. Those are how
the base works, not what it has done — wiping them leaves a service that
cannot trade.

**It takes a snapshot before it deletes anything**, written to the backup
directory under its own name, and names it in the log and in the message it
sends to `STAFF_NUMBERS`.

Three things make it safe to leave in the environment:

**It needs a token, not a flag.** The value must begin with `erase-`.
`RESET_SHOP=true` is refused and logged — that is a value somebody sets while
debugging something else.

**It runs once.** The token is written into the database once applied, and a
boot that finds it already recorded does nothing. A variable left in place is
harmless: a deploy, a crash or a plan change will not erase the day's trading.
To wipe again, change the token — which is why dating it is the convention.

**It cannot happen from a test.** The reset runs from the server's boot, never
from the database module, so opening the database to run the suite, a
walkthrough or the card gallery can never wipe a shop.

One caveat with clearing the message log: WhatsApp's 24-hour window is measured
from each number's last message *in*, so wiping it shuts the window for
everyone. Staff, kitchens and associates are all unreachable until each sends
the base a message. The boot warning about unreachable associates will say so
by name.

### Who moved an order

Every status change is now recorded three ways, so "the restaurant never
confirmed that" has an answer.

**In the order's own history**, always:

```
14 Nov, 02:24 — *placed* (A Taste of Guyana, 1 line(s))
14 Nov, 02:24 — *confirmed* by +5926767471 (sent "1 confirm")
```

Send `81 history` from a staff number. Before this it said only *by outlet* —
a role, not a telephone — because the number was never passed through for
anyone but a delivery associate.

**In the server log**, always, readable in the Render dashboard:

```
[status] ORD-00081 pending → confirmed by +5926767471 — sent "1 confirm"
```

**In the customer's own chat**, only while `DIAGNOSE_SOURCE=true`:

```
Thanks Patrice — order ORD-00081 is confirmed.

_[moved by +5926767471]_
```

Leave that one off except while you are watching. It puts a kitchen's
telephone number into a customer's chat, which is not yours to give away — it
exists because the fastest way to settle an argument is a line in the chat you
are already looking at.

### When a kitchen cannot be reached

A ticket is a message with buttons, and WhatsApp refuses those to anybody who
has not written to you in 24 hours. The order is held and handed over the
moment that kitchen next sends anything — a question, a thumbs up, a tapped
template button.

A held ticket is recorded by leaving its "notified" time empty. That same
emptiness is what rows written before the column existed look like, and a
boot-time mend filled them all in — so **every restart wrote down that a ticket
had been delivered when it had not**, and the hand-over then had nothing left
to give. On a host that sleeps when idle, that is several times a day, and the
result is a queue of orders the kitchen has never seen and never will, with
nothing anywhere saying so.

The mend now skips orders that are still pending, since a settled order cannot
be owed a ticket. If you have a pile of pending restaurant orders and a kitchen
saying it never saw them, this is why.

#### The base is told at opening time

When a restaurant or grocery opens for the day and has not written in, every
staff number is sent:

> 📵 **A Taste of Guyana** has not written to us for 30 hours.
>
> WhatsApp will hold their order tickets until they do.
>
> Ring them on +592… and ask them to send **open**.

It adds a line if they are also still paused. It is sent once a day for each
shop, and never on a day it is closed. A place open round the clock, or whose
hours cannot be read, is asked about from 8:00 am; `SILENT_KITCHEN_HOUR` moves
that, and -1 switches the whole watch off.

If their 24 hours run out later in the working day, the base is told then. An
hour is kept in hand, so the notice comes from 23 hours.

**A staff phone has a 24-hour window too.** If no staff phone has written in, the
notice waits, and goes out when one does, provided the shop is still open that
day.

### Who accepts a restaurant order

**Only the kitchen.** The desk's own alert no longer carries a *Confirm*
button for an order belonging to a restaurant, and confirming one from a staff
number is refused:

```
ORD-00082 is A Taste of Guyana's to accept.

They have the order and their own Confirm button. Confirming here would
tell the customer the kitchen has taken it, which only the kitchen knows.

If you have rung them and they have said yes, send `82 confirm anyway`.
```

Refused rather than merely hidden, because a WhatsApp reply button never
expires — a tap on this morning's alert still arrives this evening.

`82 confirm anyway` is the way through when a kitchen that will not answer
WhatsApp answers the telephone. It is deliberate, and it is recorded in the
order's history with the number that sent it.

A **grocery** order is your own shop's, so the desk confirms it as before.

### How an order says goodbye

The closing message is built in four parts: the receipt, the line saying it
arrived, the thanks, and a wish. The thanks is decided by what the customer
actually did, and the wish is drawn from a pool for that kind of order.

```
Order ORD-00042 delivered.          ← it arrived
Delivery code: confirmed.

🧾 *Receipt* — 17 Nov 2026, 4:47 pm        ← the receipt, dated at the doorstep

1 x Goat Curry — $2,700
1 x Plain Rice _Large_ — $500

Goods $3,200
Delivery $500
*Total $3,700* — paid in cash

Thank you for choosing Next Minute Delivery!     ← the base's thanks
Enjoy your meal, see you next time! 👋           ← one of seven wishes
```

**The time on it is the time of delivery**, not the time the order was placed.
A receipt is dated when the money changed hands, which on a delivery is the
doorstep: an order placed at ten to eight and delivered at half past nine used
to carry a receipt saying 7:50, which is neither when they paid nor when they
got it.

It is read from the order's own trail rather than kept on the order, because
the trail cannot be overwritten — `updated_at` moves on every status change,
so an order touched afterwards would be dated the last time anybody typed
about it. A parcel that came back and went out again is dated the second time.

**The delivery line first, then the receipt.** The line a customer is waiting
for is the one saying it arrived; a receipt is what you are handed afterwards,
not something to scroll past to find out whether your delivery is done.

**No delivery charge, no delivery line.** Where the fee is zero the split is
dropped and only the total is printed: `Goods $3,200` above `Total $3,200` is
the same figure twice, and `Delivery $0` reads like a question rather than an
answer.

**Everything ordered, line by line, plus the delivery charge.** Before this
the last priced thing a customer saw was the cart, before the order existed:
they were told their order arrived and never told what arrived or what the
money was for. Nothing on the receipt is recalculated — every figure is read
off the order as it was written, so the receipt and the amount the associate
collects cannot drift apart.

The goods total and the delivery charge have been stored on every order since
the first one. They were simply never read back, because until the receipt
nothing shown to a customer had to say what the total was made of.

**A parcel bought nothing**, so it gets its contents and its fee, marked as
settled where it actually was:

```
🧾 *Receipt* — 16 Nov 2026, 5:59 pm

📦 6 flattened cardboard boxes

*Delivery fee $1,500* — paid at pickup
```

A parcel the associate priced at the counter prints no figure at all. The base
never learned what was agreed, and a zero would be a claim about it.

**The manners go last**, so the useful part is not something to scroll past
the thanks to reach. The receipt carries no order number of its own — the line
directly above it already says `Order ORD-00042 delivered`, and the same
reference twice in one message is a line read, checked against the other, and
trusted less.

**No padded columns.** WhatsApp renders a plain message in a proportional
font, so figures lined up with spaces arrive ragged on a phone. The label goes
in front of each figure instead, which reads the same in any font.

All of it exists in English, Spanish, Portuguese and Chinese.

| Kind | Thanked for | Wishes |
|---|---|---|
| Grocery | shopping with us | 5, about the day |
| Restaurant | choosing the base | 7, about the meal |
| Parcel | choosing the service | 5, about the trust |

A grocery and a parcel used to get no wish at all — the only pool was about
eating, so it was skipped for anything that was not a meal, and both ended on
"Thank you for choosing" and nothing else.

The grocery thanks deliberately does **not** name the base. With one grocery
the customer is never shown which shop they are in, so naming it here would
introduce a shop they have never heard of in the last message of the
conversation. The restaurant line does name the kitchen, because they chose it
by name.

**Which wish a customer gets is decided by the order number**, not at random.
So a message re-sent for any reason says the same thing twice, and a regular
customer cycles through the pool. All of it exists in English, Spanish,
Portuguese and Chinese.

### More than one grocery

The model holds as many as you like. Add one the way you add a restaurant — a
row in `data/outlets.csv` with `kind` set to `grocery` — and give its stock an
`outlet` column in your products CSV naming its code.

With **one** grocery, nobody is ever asked to choose: a customer saying
"groceries" is already in the shop. With **two or more**, the agent asks which,
the same way it asks which restaurant. Choosing the nearest shop to the
customer automatically is not built yet; it needs their location before they
start shopping rather than at checkout, and across the Demerara a straight line
is the wrong way to measure.

**One order comes from one shop.** Two groceries is two deliveries, and
shopping never shares an order with cooked food.

### Editing a shop through the CSV

`data/outlets.csv` can hold any shop, the grocery included, and re-importing it
is how you change several at once.

**A column you leave out is a field you are not changing.** Import a file with
only `code,name,hours` and only the hours move — the number, the minimum, the
fee, the pickup pin and whether it is a grocery all stay as they were. This
matters because numbers are usually set by `number KFH 5926123456` rather than
in the file, so they are often not in it; before this rule, importing such a
file blanked them and the shop simply stopped receiving tickets.

To clear a field on purpose, include its column and leave the cell empty.

**A shop missing its number, its address or its pin gets them from the file on
startup.** Only those three, and only when they are blank — a shop that cannot
be reached or cannot be found is broken rather than configured, so there is no
decision to overrule. Anything you have set, from the file or from your phone,
is left exactly as it is. This is how the grocery gets its number without any
Render setting at all.

### Associates

| Variable | Default | What it does |
|---|---|---|
| `MAX_JOBS_PER_ASSOCIATE` | 1 | How many jobs one associate may hold. 0 = no limit, which is what this base runs |
| `ASSOCIATE_DUTY_HOURS` | 12 | A shift lapses this long after clocking on |
| `ASSOCIATE_MAX_HOURS_PER_DAY` | 0 | The rolling 24-hour cap. 0 = off, which is what this base runs |
| `DUTY_CHECK_IN_MINUTES` | 15 | How long before a clock-in lapses the base asks "still out?". 0 = silent |
| `WAITING_LIST_MINUTES` | 120 | How long somebody turned away for want of a driver is worth going back to. 0 = off |
| `ASSOCIATE_RADIUS_MILES` | 0 | Only offer jobs within this far of a shared pin. 0 = everybody |
| `DISPATCH_BAND_MINUTES` | 5 | A drop-off this recent means they are in that band now |
| `DISPATCH_BAND_WAIT_SECONDS` | 20 | Before the offer widens to the corridor |
| `DISPATCH_CORRIDOR_MINUTES` | 10 | A drop-off this recent means they are on that road |
| `DISPATCH_CORRIDOR_WAIT_SECONDS` | 15 | Before the offer widens to everybody |

### Codes, backups, alerts

| Variable | Default | What it does |
|---|---|---|
| `DELIVERY_CODE` | true | Four-digit code at the door |
| `BACKUP_EVERY_HOURS` | 24 | Local snapshot of the database |
| `BACKUP_SEND_HOURS` | 24 | Copy sent off the machine over WhatsApp |
| `BACKUP_TO` | first staff number | Who receives it |
| `BACKUP_KEEP` | 14 | Snapshots kept before the oldest is dropped |
| `BACKUP_TOKEN` | — | Enables the download links. No token, no routes |
| `STALL_ALERT_MINUTES` | 15 | How long an order may sit before the base is warned |
| `SILENT_KITCHEN_HOUR` | 8 | The hour from which a place open round the clock should have written in. -1 = never warn about a silent shop |

---

## 11. Running it day to day




### Accept first, then Uplifted

Every associate on duty is offered the same job, so the card opens with the
one move that settles who is going: **Accept**, and nothing else.

```
🛵 *GRO-00001*

*Uplift from:* the base
2 x Rice

*Deliver to:* Ann Persaud
Lot 4 Diamond
📞 +5926100001
*Collect $5,500 cash* from the customer
   [ Accept ]
```

It used to open with **Uplifted** — the move that closes the kitchen's part
of the job — so two people could be walking to the same counter and the one
who lost the race found out by being refused at it.

**Accepting claims the job and moves nothing else.** The order stays `ready`,
because the kitchen's word for *the food is up* is not the associate's word
for *I am coming for it*. What changes is whose job it is:

```
✅ *GRO-00001* is yours. Nobody else can take it now.
…
Tap *Uplifted* when you have it.
   [ Uplifted ]
```

**And then nobody else can touch it.** A reply button never expires, so the
Accept sent to everybody is still live in every chat — tapping it after
somebody has taken the job is answered, not obeyed:

```
GRO-00001 has already been taken by Rider One.
```

and so is any other move on somebody else's job, with the way to do it
properly:

```
GRO-00001 is not yours to move.

Rider One is delivering it. If they have passed it to you,
they send `1 transfer` — then it is yours and you can close it.
```

**A parcel and a taxi already worked this way** — they have no kitchen to
confirm them, so the associate's Accept *is* the confirmation and it moves
them to `confirmed`. A delivery needed its own word, `take`, because moving a
`ready` order to `confirmed` would walk it backwards into the kitchen's state.

**The cap counts what is in their hands**, not what is on the road: accepting
is holding it now, so a limit that only counted collected jobs would mean
nothing.

### The walkthroughs

Twenty-three scripts in the project root that drive the **real handlers** against a
scratch database and print what each person receives. They are not tests —
the suite is the test — they exist to be read, and to answer "what does this
actually look like on a phone?" without touching the live base.

```powershell
node walkthrough-grocery.ts
```

| | What it follows |
|---|---|
| `walkthrough-grocery.ts` | One grocery order, from basket to the money |
| `walkthrough-details.ts` | `7 details` on all four services |
| `walkthrough-address-change.ts` | A delivery redirected on the road, and the points line after it |
| `walkthrough-parcel-move.ts` | The same for a parcel, which is priced from both ends |
| `walkthrough-wrong-door.ts` | A saved door in the wrong village |
| `walkthrough-wrong-pin.ts` | A pin the customer stands by, and one they correct |
| `walkthrough-wrong-village.ts` | A wrong pin down all four roads it can take |
| `walkthrough-buxton.ts` | A change of address answered both ways |
| `walkthrough-accept-first.ts` | Two associates, one job, and who gets it |
| `walkthrough-webhook-accept.ts` | The same, driven through the real signed webhook |
| `walkthrough-call-customer.ts` | The Call customer button, through the channel that swallowed it |
| `walkthrough-wrong-pin-change.ts` | A change of address with a pin nowhere near it |
| `walkthrough-wrong-street.ts` | A street typed for another village, answered both ways |
| `walkthrough-duty.ts` | A driver who works straight through, and one who goes home |
| `walkthrough-webhook-duty.ts` | The duty taps through the real signed webhook, with their titles made nonsense |
| `walkthrough-waiting.ts` | Three people turned away, and what happens when a car comes on |
| `walkthrough-taxi-destination.ts` | A passenger's change of destination, answered both ways by the driver |
| `walkthrough-webhook-destination.ts` | The same two answers through the real signed webhook, with their titles made nonsense |
| `walkthrough-pickup-pin.ts` | "I'm at Timehri", pinned 38 km away at Beterverwagting |
| `walkthrough-webhook-pickup.ts` | The same, with the pin and both answers through the real signed webhook |
| `walkthrough-webhook-taxi.ts` | A whole taxi booking through the real webhook — menu, pin, both lists, fare gate, dispatch, the driver's trip and the receipt |
| `errand-model.ts` | A service that does not exist yet, modelled to be argued with |
| `tmp-cardboard.ts` | One collection job, on the unpriced parcel path |

Every one of them sets `ANTHROPIC_API_KEY` and `WHATSAPP_ACCESS_TOKEN` to
empty before anything is imported: **nothing can reach a telephone and no
agent turn is billed.** Several capture the outbound messages by catching
what the sender drops to the console when it has no token, which is the only
place that text exists outside a real send.

They are kept in the repository because a walkthrough that is not committed
is a walkthrough that rots: each one was written against the behaviour of the
day it was needed, and a run that no longer matches the manual is itself the
finding.

### The type check is part of the suite

```powershell
npm run smoke
```

runs `tsc --noEmit` first and stops if it fails. Ten seconds, and it closes a
hole the 2,955 checks could not: **a property that does not exist reads as
`undefined`**, and `undefined` is a perfectly good value for the code around
it to carry on with.

Two faults in one day came from exactly that, and both were live before a
test caught them:

- `customer.deliveryZone` on the identity record, which has no such field.
  The `undefined` read as *"this base does not price by zone"*, and every
  stale pin went straight through the check written to stop them.
- `e.kind` and `e.by` on an order event, which carries `e.event` and
  `e.actor`. The "have they been told already?" test was always false, so the
  question came back every time.

Neither is a logic error. Both are a name that is not there, and `tsc` finds
them in a second each.

`npm run smoke:only` skips the type check, for when you are mid-edit and want
the suite anyway.

### A check that reads the words is not a check that they were sent

A sabotage pass over one evening's work cut the **send** out of five different
places — the forward at the uplift, the notice when nobody takes a job, the
record that the code went out, the suppressed status message, the sweep that
tells a shop its food is sitting — and the suite reported **nothing wrong**.
Nine breaks, four caught.

Every one of those checks read the **sentence** the code builds and nothing
watched it leave. A message written and never sent is a cook standing over a
cold bag, and from a check's point of view it was identical to a message
delivered.

Three separate causes, all now fixed:

- **The checks called the message-writing function directly.** Cutting the
  line that hands that sentence to WhatsApp changed nothing they looked at.
  They now watch what actually leaves: with no credentials every outbound
  message is logged before being dropped, which is the one place that sees all
  of them, including the ones no reply carries back.
- **The kitchen's twenty-four hours were shut in the test.** The window is
  measured from the last message *in*, and the scratch book had none from that
  shop — so every send in that section was dropped before it was made, and the
  section passed without one message leaving the building. It now logs an
  inbound first, which is true to life: a kitchen that just telephoned an order
  in has written to the base.
- **One check could not fail at all.** *"The code is recorded as having
  reached them"* read a `codeSentAt` field off the order record and compared
  it to an empty string. No such field is on that record — it is on the archive
  row — so it compared `undefined` and was true under any code whatsoever. That
  is worse than no check: it occupied the slot.

Two pieces of production code changed shape to be reachable at all. The
booking's *"nobody could be asked"* path was written inline in a `.then` that
nothing could call, and is now a named function the booking and the checks both
run; the stall sweep's shop notice is exported, because driving it through the
sweep itself would stamp every other section's stalled orders on the way past.

**Anything that matters about an outbound message needs two checks** — that
the words are right, and that they go. The second one is the one that was
missing everywhere.

### Two people can run the suite at once

Each run works in its own folder, `data/smoke-run-<pid>/`, and deletes it on
the way out.

It used to work in `data/smoke-test.db`, one hardcoded name, and the suite
begins by deleting that file so every run starts from nothing. With two
sessions in one checkout the second one died on its first line:

```
EPERM: operation not permitted, rm '...\data\smoke-test.db'
```

Not a failed check — no check had run. The first session held the database
open, and whoever typed `npm run smoke` second could not run the tests at all
until it finished. That cost most of an afternoon here, twice.

**The database was the part that failed loudly.** Six fixture CSVs, the
scratch images folder and the maps cache each had a single name too, so two
runs wrote and deleted each other's files in the middle of a test. That one
does not announce itself: it surfaces as a wrong answer in a test of something
else entirely, which is a much worse afternoon than an EPERM on line one.
Everything now lives in the run's own folder — including the backup directory,
which `backup.ts` puts beside whatever database it is given and so moved by
itself.

There is a check that the suite reads its own source for `./data/…smoke…`
paths and finds none, because a fixture added later with a name of its own
would bring the collision straight back, and would pass for whoever added it.

**A folder left behind is swept by the next run, on age.** A run that dies
before its cleanup — a crash, a Ctrl-C — leaves its folder, and anything older
than an hour goes when the suite next starts. Deliberately the clock and not
"can I delete it": Windows refuses to remove a folder holding an open
database, which would do as a test for *somebody is using this*, and Linux
unlinks an open file without complaint, which would have the sweep delete a
live run's database out from under it. A run takes two minutes, so an hour is
not a close call.

**The sweep touches only what the suite made and git ignores** — its own run
folders, and the old `data/smoke-test.db`. It swept more than that for about
ten minutes, and `data/smoke-images/DAI-003.jpg` turned out to be a COMMITTED
file: a one-line fake jpeg the suite writes at startup, tracked by accident
long ago. The sweep deleted it, and `git status` showed a deletion nobody had
made — which is a worse fault than the one being fixed, because a test suite
that quietly removes tracked files cannot be trusted to be run. "Is this file
ignored" is not a question the suite can answer, so it no longer asks: it
touches its own run folders and that one database, and nothing else.

The jpeg is gone from the repository now, deleted once so nobody else has to.
If you have an older checkout, these are leftovers you can remove by hand and
nothing will miss them:

```
data/smoke-images/
data/smoke-maps-cache/
data/streets-smoke.csv        data/streets-ends-smoke.csv
data/streets-wide-smoke.csv   data/streets-where-smoke.csv
data/streets-fuzzy-smoke.csv  data/streets-spelled-smoke.csv
```

```powershell
$env:SMOKE_DIR = "C:\tmp\smoke"; npm run smoke
```

**`SMOKE_DIR` keeps the scratch**, which is the only reason to set it: a folder
the suite named itself is deleted at the end, and one you asked for is left
where you can read the database afterwards. The path is printed when the run
ends.

### Backups

A copy of everything is sent to your WhatsApp every `BACKUP_SEND_HOURS` — an
orders sheet, a JSON file that can rebuild the database, and the event trail.
You can pull one any time by sending `backup`.

**That file holds every customer's name, address and map pin.** It goes to one
number, not to all staff. Do not forward it.

The local snapshots live on the same disk as the database, so they survive a
mistake but not the loss of the disk. The WhatsApp copy is the one that is
somewhere else.

### When an associate changes their number

```
shop ▸ "change number Rider One 592 600 5555"

🔄 Rider One is now on +5926005555.
Moved: 1 shift, 2 deliveries, $425,000 in today's takings.
⚠️ Add +5926005555 to ASSOCIATES on Render and remove +5926001111.
```

His hours, takings, position and deliveries follow him. **You must still update
`ASSOCIATES`** — the command fixes the records, the variable controls which
numbers reach the base at all.

### Clearing out old orders

Back up first, then in the Render shell:

```bash
cp /var/data/store.db /var/data/store-before-clear.db
```

```bash
sqlite3 /var/data/store.db "UPDATE orders SET status='cancelled', cancel_reason='Cleared - stale test order', cancelled_by='staff', updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'), stall_alerted_at=NULL WHERE status IN ('pending','confirmed','ready','on_the_way'); SELECT changes();"
```

This is silent — no customer is messaged. **Order numbers never come round
again**, so clearing out old orders cannot give a new one a number that has been
used before.

Starting again at `ORD-00001` is possible but deliberate: it takes clearing the
orders, their events **and** the sequence row together.

---

## 12. What is recorded

### Every order carries its own trail

```
shop ▸ "72 history"

📜 *ORD-00072* — 5 events

12 Nov, 15:40 — *booked* (parcel for Customer One)
12 Nov, 15:44 — *accepted* by Rider One
12 Nov, 16:02 — *uplifted* by Rider One
12 Nov, 16:31 — *transferred* by Rider One (to Rider Two +5926002222)
12 Nov, 16:58 — *delivered* by Rider Two (code verified)
```

Placing, booking, acceptance, uplift, transfer, delivery, return and
cancellation — each with who did it, when, and what mattered: the cancellation
reason, why a parcel came back, whether the code was verified.

It is **append-only**. Names are stored as they were at the time, so an
associate who leaves still delivered what they delivered.

### In the export

The orders sheet has a row per order, including **Uplifted by** and **Delivered
by** separately — they differ whenever a job changed hands. The events file has
a row per event. The JSON file is the one that can rebuild the database.

---

## Her pin, when the base is the one who asked for it

A customer on a telephoned-in delivery writes in with the four digits her
restaurant forwarded. The base answers with where her order is, and then asks
her for her exact spot — because the address on the job was typed by somebody
taking an order over a telephone, and a lot number is not a gate.

Until 17 December she tapped the pin and got the service menu: *"Welcome to
Our Delivery Service — 1. Taxi, 2. Grocery shopping…"*, followed by *"Pick a
number first and then send that again."* The one thing the base asked her for,
thrown away.

Nothing was missing from the machinery. A pin already attaches to an order,
gets checked against the village the trip was priced for, and is forwarded to
whoever is carrying the job — that is what an associate's own *"ask her where
exactly"* uses. What the door-code answer never did was **write down which
order it had just asked about**, and a pin with no owner belongs to no
conversation.

Now the asking is recorded, so her tap lands where it was always meant to: the
pin goes on the order, her own words for the place travel with it — *"the blue
gate"* — and the associate's card stops saying *no pin for the door* and starts
carrying a map link to her gate.

### What the restaurant forwards to her

The block the kitchen passes on ends by telling her those digits are a way
back in. It used to read *"Send those four digits to this number and I can
tell you where the order is, or take a better address."* **Take a better
address** is this shop talking to itself. It now reads:

> Message these four digits to this number any time — I can tell you where
> your order has got to, or you can send your exact spot so the associate
> comes straight to your door.

The check that guards this line was pinned to the old sentence word for word,
and so it failed the day the sentence was said better. It now tests the
property — that the block tells her those digits reach this number — and still
fails if the line is deleted, which is what it was written for.

## What goes after a telephone number on a card

Asked from the live base, about UPL-00108: *"it gives the restaurant telephone
number then said the restaurant afterwards, is this really necessary?"*

It was not. The line above it reads **Pick up: A Taste of Guyana Roti Shop &
Bakery**, so *"— the restaurant"* repeated the heading it was printed under.
The same was true of *"— the sender"* on a parcel, under **Collect: Marcia
Persaud**.

The rule the three cards now follow, and the reason *"ring at the door"* stays:

> **A tail says when to ring. Who the number belongs to is the heading's job.**

### And the door warning names the person

**NO PIN FOR THE DOOR — ring before you set off** is printed at the top of the
drop block deliberately: it changes how the trip is planned, and under the
phone number it would be read too late. But that places it directly beneath
the pickup block's number and map link, so the nearest telephone above *"ring
before you set off"* is the kitchen's — and the number it means is three lines
below. An associate doing what the card appeared to say would ring a roti shop
to ask where a customer's gate is.

It now names them: **ring Shawn before you set off**, which can only be the
number under Shawn's name. The line does not move, and no second number is
printed beside it.

---

## Who earns the points

The scheme pays back a share of **what somebody paid to be carried**, not what
was in the bag: one point per $10 of delivery charge, 1,000 points for $500
off. So it credits whoever handed the money over.

On almost every kind of job that is the number that booked it — the shopper,
the passenger, the buyer, the sender who settles a parcel's fee at the
counter. A telephoned-in delivery is the one exception, and until 17 December
the base got it backwards: the kitchen books the job, so **the kitchen was
collecting the points**, while the customer who paid $500 in cash at the door
earned nothing. Measured on UPL-00059 — delivered, $500 collected, the
restaurant 50 points better off. Twenty deliveries booked for other people and
a kitchen holds a $500 credit made entirely with other people's money.

Restaurants never pay the delivery charge; the customer always does. Nothing
in an order records that, which is why it is written down in the code beside
the rule it settles.

### Not "the recipient earns"

That is the fix that walks straight into the next trap. On an order somebody
buys for another person — a meal sent to a mother, a parcel to a cousin — the
**buyer** paid, and crediting whoever opened the door would take the points off
the person who earned them. The rule is who paid, which is the booker
everywhere except the one kind where the booker is a kitchen booking on
somebody else's behalf.

### What she is told about it

Nothing, for now. The base may not message a customer who has never written to
it, so points on this path accumulate silently against her number. What that
leaves open, and is not built yet: telling her the balance when she writes in
with her four digits, and a code she can scan to register the number as hers
rather than as digits dictated down a telephone.

Spending them is a separate question from earning them. The $500 at the door
is the money that pays the associate, so a reward claimed against it would come
out of their pocket; points earned this way are for an order she places with
the base herself.

---

## The sticker on the bag

A fourth printed code, `POINTS`, alongside the ones for a restaurant, a taxi
and a place. Print it with:

    npm run qr -- POINTS

It holds `/r/POINTS` — 33 modules across, the smallest code this shop prints,
because it carries no place and no shop. It goes **on the bag a customer is
handed at her door**, not on a counter she never stands at.

### What it does when she scans it

WhatsApp opens with one sentence typed: *"Sign me up for delivery points,
please."* She taps send, and that is the whole mechanism — because until a
message arrives from her, this base does not know she exists and may not write
to her at all.

What comes back:

> ⭐ You're in, Shawn.
>
> Every delivery to this number earns points — 50 on a $500 delivery, and
> 1,000 points is $500 off.
>
> You have *50 points* — *950 to go* for $500 off.
>
> Use them on groceries or restaurant food you order here with me. They cannot
> be used on a taxi, a parcel, or a delivery a restaurant sends you.

All of it is in the customer's own language. It used to be mostly English, and
to say that points could be spent on a taxi or a parcel, which they never could.

One reward comes off each order. Somebody with 2,000 points is told *“that is
$1,000, $500 off each order”*, not $1,000 off one.

The balance is the real one. Deliveries telephoned in by her restaurant have
been earning against her number already, so the scan reveals a figure rather
than starting one — *"you're in"* over an invented balance would be this shop's
first sentence to her being untrue.

### What it deliberately does not do

**It credits nothing.** A code that paid per scan would make the bag worth more
than the dinner in it. Scanning again reads the same number back and says the
same thing.

**It chooses no service.** Somebody who scanned a loyalty sticker has said
nothing about wanting a taxi. The rule the place-only code is built on holds
here: a code is allowed to know less than a customer.

**It writes her name nowhere.** Her name is read off the job her restaurant
booked, so she is greeted properly without being asked twice — but putting it
on her customer record would quietly take her out of the welcome gift, which is
offered to the people this shop does *not* know by name.

**It is honest when empty.** Somebody who finds a sticker before their first
delivery is told *"nothing on it yet — your next delivery starts it off."*

And the sentence is a sentence, like every other printed form here, so the
people who never scan anything get the same answer by typing it off the bag.

### What it still cannot do

A reward is 1,000 points and a delivery earns 50, so it is twenty deliveries to
$500 off. On this path the code buys identity, a channel and goodwill — not
repeat custom by itself. The lever for that is the welcome gift, which the base
already pays to customers it knows by name, and the scan is what makes her one.

---

## The receipt on a job this base took no order for

A receipt is built as the header, a blank line, one line per item, another
blank, then the money. On a delivery a restaurant telephoned in there are **no
items** — the kitchen took the order and priced the food, and the only money
this base handled is the charge collected at the door. So the blank belonging
above a list of items and the blank belonging below it printed one on top of
the other, with a goods line under them reading **$0**, announcing a meal to
the cook who had priced it.

It read like something had failed to print:

    🧾 *Receipt* — 17 Dec 2026, 12:12 pm


    Goods $0
    Delivery Georgetown $500
    *Total $500* — paid in cash

The rule was already in the same block, written for the opposite case: with no
delivery charge, a *Delivery $0* line is a charge that was never made, *"which
on a receipt reads like a question rather than an answer."* Nobody had asked
what the same split should do with no goods, and it is the same answer. Now:

    🧾 *Receipt* — 17 Dec 2026, 12:12 pm

    Delivery Georgetown $500
    *Total $500* — paid in cash

Every figure is one this base handled, and the blank line does what it does on
every other receipt — separates the header from the money.

Nothing else moved. A shop with four things in the bag still itemises them and
still splits goods from delivery; a restaurant order the base took itself, with
no delivery charge, still prints neither line and shows the total alone.

---

## Her balance, in the only message that reaches her

The sticker on the bag says the scheme exists, once. After that this base may
not write to her — WhatsApp allows no message to a customer who has not
written first — so the reply to her four digits is the only place a balance can
ever be said. A balance with nowhere to be said is one she never learns she
has.

It now rides in that reply:

> ✅ *UPL-00061* — your order from A Taste of Guyana Roti Shop & Bakery.
>
> *$500* at the door.
>
> Associate One is collecting it now — NEW 5678.
>
> I have the address as *12 Lamaha Street, Queenstown*.
>
> ⭐ You have *50 points* — *950 to go* for $500 off.
>
> Your delivery code is *1009* — read it to the delivery associate at the
> door, so we know your order reached the right hands.

Three rules it follows.

**Above the code, never below it.** The four digits are the thing she has to
*do*; the last line on her screen should be that, not what she has earned.

**Only where there is something.** *"You have 0 points"* to somebody who has
never heard of the scheme is a question rather than news, and the sticker is
what answers it. With an empty balance the line is absent altogether.

**The reader's own balance, not the order's.** It is read from the number that
sent the message. Taken off the order instead, a woman at the door would be
shown the balance of whoever bought the thing being delivered to her.

---

## "Type the four-digit code from A to close it"

Reported from the live base about UPL-00109. **A is the restaurant** — the
first word of *A Taste of Guyana Roti Shop & Bakery*.

That booking named nobody at the door. The kitchen gave a number and a street
and no name, so the line reaching for the receiver's name found it empty and
fell back to the name on the order — which on a telephoned-in delivery is the
**kitchen**, not the customer. Reproduced exactly:

    UPL-00059  recipientName: ""  customerName: "A Taste of Guyana Roti Shop & Bakery"

    🔐 Type the four-digit code from A to close it.

Eight places read a receiver's name the same way: three cards an associate
sees, three of the base's own listings, and two fields on the live board. On an
ordinary order that fallback is correct — the buyer is the one at the door. On
a job booked for somebody else it is a different person entirely, and naming
the wrong person is worse than naming nobody.

They now all go through one reading, which answers **''** where this shop was
never told, so each line says it in its own words:

| where | with a name | without one |
|---|---|---|
| the associate's cards | *from Shawn* | *from the customer* |
| the base's listings and board | *Shawn Jacobs* | *name not given* |

*Name not given* rather than a blank, because on the base's own screens it is a
fact worth seeing.

### The ninth place, found the same way

UPL-00110, on the message an associate gets after typing a code that does not
match: **"Ask A to read it from our message."**

Same fault, in a line the sweep for UPL-00109 missed. Eight places were
repointed; this was the ninth, so the fault outlived its own fix. The wording
proves the cause on its own — that sentence is only printed when **no name was
stored for the person at the door**:

| what the kitchen typed | what the associate was told |
|---|---|
| nothing | *Ask A to read it from our message.* |
| Shawn Jacobs | *Ask Shawn for the code A Taste of Guyana… passed on.* |

Had any name been stored, the second line would have printed. It printed the
first, so the name was empty and the line borrowed the booker's.

It now reads **"Ask the customer to read it from our message."**

Every remaining place that can borrow a booker's name has since been listed
rather than eyeballed: one in the pickup block, already guarded so it yields
nothing when the booker *is* the pickup, and two in the customer's own
messages that fall back to *the recipient* and can never reach a kitchen.

### Still open

The base accepts a booking with no name for the person receiving it. Asking the
kitchen *"who is it for?"* would be better than carrying the gap down the whole
job — the associate still has nobody to ask for at a gate, and the customer's
own messages cannot greet her. That is not built.

---

## One at a time, counted the same way on both roads to it

This applies only where a cap is set. The blueprint runs with
`MAX_JOBS_PER_ASSOCIATE=0`, no limit; with it at `1`, an associate holds one
job at a time. `/health` says which is in force. There are two ways to put a
job on the road, and until now they counted his load differently.

Measured, cap of one:

    he accepts UPL-00059            holding 1
    he tries to take UPL-00060      "You already have UPL-00059."   holding 1
    he says "60 on the way"         "UPL-00060 on the way"          holding 2

The refusal worked on the word *take* and not on the words *on the way*.
Accepting counted everything in his hands; putting a job on the road counted
only what was **already on the road**, so a job accepted and not yet collected
counted as nothing. The acceptance path's own note had warned about exactly
this: accepting *is* holding it now.

What that costs: two kitchens expecting the same man, one bag of food going
cold while he is at the other counter, and this shop's record of who is
carrying what simply wrong.

Both roads now count the same thing — everything in his hands, this job aside.
And the assignment was moved to **after** the check, because a refusal that
still handed him the job was no refusal at all.

    he says "60 on the way"   ->   🛑 Finish UPL-00059 first.
                                   *UPL-00059* — Shawn Jacobs
                                   12 Lamaha Street, Queenstown
                                   📞 +5926001234
                                   ⚠️ No pin — ring them
                                   Collect $500 cash
                                   UPL-00060 stays where it is.

The refused job stays unassigned, so somebody else can take it.

The narrower count keeps its own job elsewhere: it answers *how loaded are
they?* when deciding who to offer work to, and only what is out on the road
belongs in that answer. The two readings are not merged.

### The cap lets go

Measured in the same run, because a guard that never releases is worse than no
guard: once UPL-00059 is delivered, *"60 take"* answers **"UPL-00060 is yours.
Nobody else can take it now."**

### Still open

Whether to set a cap, and at what figure, remains a judgement about trade, not
a fault. Two orders from the same kitchen are one trip, and a cap of one
refuses the second.

---

## "Where is my delivery?" — the kitchen's own question

The restaurant's telephone is the one that rings. A customer who ordered roti
by phone does not message this base when the food is late; she rings the shop
she ordered from. Until now the shop had no way to ask.

Measured, with a $500 delivery of theirs on the road:

| what the cook typed | what came back |
|---|---|
| the four digits they forwarded | *I did not catch a number in that. Who is it for, and what is their number?* |
| `UPL-00059` | the same |
| *where is UPL-00059?* | the same |
| *where is my delivery?* | the same |
| `orders` | *Nothing waiting on you right now.* 🎉 |

Four dead ends and a wrong answer — and the dead end was worse than silence: a
cook with a customer waiting was asked to **book another delivery**.

`orders` had two separate faults. It took twenty rows off the dispatcher's
global queue *before* filtering by outlet, and those twenty were all older
taxis — TXI-00011 to TXI-00026 — so the kitchen's own order never came into
view. It also left out `ready`, the stage a cook cares most about: food made,
on the counter, waiting for somebody to come for it.

### What answers now

The four digits are the key, because the kitchen already holds them — they
travel inside the block it forwards to its customer. Those same digits have
always worked for the customer and died at the kitchen.

    🛵 *UPL-00059*
    Associate One has it and is on the way.
    🚗 NEW 5678
    📞 +5926001111

    *Going to:* Shawn Jacobs
    12 Lamaha Street, Queenstown
    📞 +5926001234

    *$500* at the door for the delivery.

    Their four digits are *7675* — they read them to the associate at the door.

The associate's name and vehicle are there because that is what a cook repeats
down the telephone. The money is there because *how much at the door?* is
asked as often as *where is it?*. The digits are repeated last, for the
customer who has lost them and rings the shop.

Three roads reach it, because a cook in a hurry takes whichever is nearest:
the four digits alone, a question naming the order, and the bare question with
nothing in it. The last is the one a cook actually types, and answering it is
the difference between this being a feature and being a syntax.

Before anybody has taken the job, the answer says so — *"Nobody has taken it
yet. I am still asking around"* — rather than inventing progress.

A dispatcher's stage name is no longer read back at a kitchen: a telephoned-in
job used to be headed *"new, not yet confirmed"*, which named a stage for a job
there is nothing for a kitchen to confirm.

### When four digits are not enough

Four digits are not a unique key here. They are random, and a kitchen can have
twenty orders out at once, so two of them holding the same four is possible.
The customer's own lookup does not have this problem: there the digits must
arrive *from the number the order is going to*, and the number is the proof,
not the digits. A kitchen has no such anchor.

Guessing would be worse than the old dead end — the cook would be given a
stranger's address and a different associate's name, and read them down the
telephone believing them. So an ambiguity is said out loud:

    2 of yours are holding *7675* right now.

    *UPL-00047* — Devika, 14 Light Street, Alberttown
    *UPL-00059* — Shawn Jacobs, 12 Lamaha Street, Queenstown

    Send the order number and I will say where that one is.

The order number is unique, so it always answers with one order.

**This is a guard, not a fault anybody has seen.** An earlier version of this
section said it had been measured on a kitchen with twenty orders out. That was
wrong. Three of this section's own checks were failing because the associate
they used already had jobs in his hands, so the cap rightly refused him the
delivery and it never went on the road; the answers all named the correct
order. I read "nobody has taken it yet" as a collision. The guard is worth
keeping on its own merits; the measurement never happened.

### What stays shut

Four digits are not a key for reading other people's deliveries. Only this
kitchen's own orders are searched, and four digits belonging to nobody get
*"I have nothing of yours under those digits"* — the same answer as another
outlet's order number, so the shop cannot be used to probe for them.

---

## What this shop calls somebody in a sentence

A first name is how you say it out loud. *"Type the code from Shawn"* reads
like a person standing at a gate; *"from Shawn Jacobs"* reads like a form being
filled in. So seventeen messages cut a name to its first word before speaking
it — the door code, the warning to ring ahead, the cash line, the taxi
greetings, the loyalty sticker, the base's own staff lines.

On a name a cook takes down a telephone, that is wrong:

| the kitchen typed | the associate was told |
|---|---|
| Shawn Jacobs | *from Shawn* ✅ |
| A. Singh | *from A.* |
| J Ramnarine | *from J* |
| Mrs. Persaud | *ring Mrs. before you set off* |

Of the 7 names for people in the live book, none was being cut badly. That was
luck — the base has no say in what a cook writes on a ticket.

### The rule

**Cut to the first word only when the first word is a name.** An initial or a
title means say the whole thing.

    Shawn Jacobs   ->  Shawn
    Shawn          ->  Shawn
    A. Singh       ->  A. Singh
    J Ramnarine    ->  J Ramnarine
    Mrs. Persaud   ->  Mrs. Persaud
    (no name)      ->  ''   so each line keeps its own words:
                            "the customer", "them", "the passenger"

Measured on the real cards afterwards:

    A. Singh      ring A. Singh before you set off
                  Collect $500 cash from A. Singh
                  🔐 Type the four-digit code from A. Singh to close it.
                  Ask A. Singh for the code A Taste of Guyana… passed on.

    Shawn Jacobs  ring Shawn before you set off
                  🔐 Type the four-digit code from Shawn to close it.

### Four titles, and deliberately not more

**Mr, Mrs, Ms, Dr** — chosen by Patrice on 18 December 2026.

Miss, Sir and Rev were offered and not taken. So were **Aunty** and **Uncle**,
which are used as respectful address in Guyana; including them would mean a
card reading *"the code from Aunty Pat"* rather than *"from Aunty"*, and which
of those reads right to an associate at a gate is his call, not a guess made
here.

So *Miss Fraser* is still spoken as **Miss**. That is a decision, not an
oversight, and the suite checks it out loud — Miss, Aunty, Sir and Rev each
have a check saying they are *not* in the list, so the four cannot drift
without somebody meaning it.

Adding one is a word in that list and a check. Nothing else.

---

## A parcel priced from both of its ends

A parcel is priced from both ends — the village it is collected in and the
village it is going to. That is what makes it different from a delivery, and
there is one place in the shop that knows it.

It was only half true. The two-ended fare asks the **tariff** for each end, and
the tariff holds 440 villages — not the named buildings people actually send
parcels from. A sender's address the tariff could not read made the second end
**vanish**, and the parcel was priced from the recipient's end alone, as though
it had started at this shop's own door.

Measured across the whole landmark book — 1,229 names:

| | |
|---|---|
| the tariff reads a village out of the name | **412** |
| the tariff cannot, but this shop's book knows the building | **782** |
| neither can place | **35** |

Those 782 were all priced one-ended. Against four ordinary destinations that is
**1,324 parcels undercharged, 209 overcharged** and 1,595 identical — the last
because both ends sat in the same band, which is most of Georgetown.

The undercharges are not small:

    Agape Ministries (Scottsburg) -> Kitty          charged $500, both ends $17,100
    Al Falah Hifz Madrasa (No. 78) -> Kitty         charged $500, both ends $17,200
    All Saints Anglican (Vryman's Erven) -> Kitty   charged $500, both ends $11,100

### The fix

One call, in the one place that knows a parcel has two ends. The sender's
address now goes through `priceableEnd` — the reader that already decides which
words a *fare* is computed from, which consults the landmark book and takes the
pin into account — before the two-ended fare is asked for.

    from "Brickdam Police Station"  to Kitty            $500     Werk-en-Rust to Kitty
    from "St Stanislaus College"    to Beterverwagting  $1,200   Werk-en-Rust to Beterverwagting
    from "Bourda Market"            to Diamond          $1,800   Bourda to Diamond
    from "Agape Ministries"         to Kitty            $17,100  Scottsburg to Kitty
    from nothing said yet           to Kitty            $500     (the destination alone)

A basket is untouched: it is priced by where it is going and nothing else.

### Two things this leaves open

**184 of those senders are in places the tariff prices for a car, not a bag.**
Scottsburg, Vryman's Erven, Number 78 Eliza and Mary. As a *destination* such a
place is refused outright — *"priced for a car only"* — but as a sender it is
accepted, and now quotes the real figure instead of $500. Which is right is a
business decision: refuse to collect a bag there at all, as the destination end
does, or quote $17,100 and let the customer decide. **Not decided here.**

**A sender's words the tariff reads as ambiguous still lose their end.** *"12
Lamaha Street, Queenstown"* prices from Diamond alone, because more than one
place answers to Queenstown and nothing asks which. A **pickup pin resolves
it** — with the pin, the same parcel prices *Bourda to Diamond* — so a parcel
with a pin is already right. The destination end asks the customer to choose
between candidates; the sender end has no such question, and building one is
the next piece of this.

---

## When a passenger takes back what they said

A passenger wrote, to the live base:

    i want to go to campellville instead

and the base answered *"Campbellville — got it, send your exact location and the
chauffeur will come straight to you"*. They had said where they were **going**.
The pickup was the empty blank, the blank won, and a car was about to go to a
village the passenger was not standing in.

Two things stop that. One reads **which end** a sentence is talking about. The
other asks whether the message is **taking something back** at all — and when it
is, the shop does not drop the place into whichever blank is empty. It asks
which end they meant.

That second one was reading five words: *instead, rather, actually, no wait,
make it*. Against 24 ordinary ways of taking something back it caught **seven**.

| | |
|---|---|
| read | campbellville instead · actually Diamond · make it Diamond · change it to Kitty · rather Kitty · no wait Diamond · better make it Kitty |
| **missed** | no, Kitty · sorry, 14 Light Street · I meant Kitty · not Kitty, Campbellville · scratch that, Diamond · correction: Kitty · my mistake, Diamond · change to Kitty · let's say Diamond · on second thought Diamond · forget Kitty, Diamond · ignore that, Kitty · wrong, it is Diamond · oops Kitty · I said Kitty not Diamond · no no Diamond · sorry I meant Diamond |

Every one of those seventeen is *"make it Diamond"* becoming a **pickup** in
Diamond. It now reads **24 of 24**.

### Why the list is generous, and where it stops

The two mistakes do not cost the same. A **miss** sends a car to the wrong
village. A **false reading** only means the shop asks which end they meant
instead of guessing — slower, and never wrong. So the list is wide on purpose.

But not so wide that it eats a village name. Typed answers are flattened before
they are matched, and that turns **No. 78 Eliza and Mary** into *"no 78 eliza
and mary"* — so a plain *no* would have read a real village of this country as
a passenger changing their mind. A number after *no* is never a correction, and
neither are *no problem*, *no rush*, *no worries*. *Not* is read, but not in
*not far from Kitty* or *not sure*.

It was then run over every name the shop holds:

| | |
|---|---|
| 440 priced places in the tariff | **0** read as a correction |
| the same 440 with a lot number in front | **0** |
| 1,229 names in the landmark book | **0** |

Nonpareil, North Ruimveldt, No. 2 Canal Polder, No. 63 Village — all left
alone. Spanish, Portuguese and Chinese corrections are read too, since the base
answers in them: *perdón, en realidad, quise decir, mejor, na verdade, 不是,
改成, 其实*.

---

## The tariff, priced against what the competition charges

Every fare outside the flat bands is now **95% of what ZIP.GY charges to carry
a small parcel the same distance**, worked out from the road distance this
project measured with a router, not from a straight line on a map. ZIP publishes
that ladder on its own pricing page: $500 covering the first two kilometres,
then $150 a kilometre. Ninety-five per cent of it, rounded to the nearest
hundred dollars, is what a customer pays here.

What that did, over the 440 priced places: 335 went up, **44 came down**, three
landed on the same figure. Added together the distance-priced rows went from
$3.1 million to $4.4 million, which is 1.42 times what they were.

The 44 that came down are the places ZIP was quietly beating us on — the near
East Bank and the West Bank, where their $500 parcel floor undercut a flat
village fee. Schoonord and La Grange went from $2,800 to $2,000, Belle Vue from
$3,500 to $2,600, Eccles and Bagotstown from $1,200 to $800.

### Three bands carry one fare, on purpose

A band is the tariff's pricing unit, and three of them were written as a single
figure for every place in them. They stay that way:

| band | places | one fare |
|---|---|---|
| Georgetown | 54 wards | **$500** |
| Greater Georgetown | 6 | **$1,400** |
| Linden | 23 wards | **$15,500** |

Georgetown is held at $500 by decision, not by measurement — the city is
compact, ZIP's own ladder starts at $500 anyway, and one price for town is
something they cannot quote. The other two are priced from the MIDDLE of their
own spread: Linden's wards measure 95.1 km to 114.5 km out, and the whole town
is charged what the middle of that costs, 107 km.

Holding a band to one fare is what keeps a question off the passenger. Priced
ward by ward, Linden's wards came out $13,700 to $16,500, and the lookup asks
about candidates that cost different money — so somebody on a street the map
puts near both MacKenzie and Amelia's Ward would have been asked which, to
settle a few hundred dollars, about a town whose wards face each other across a
bridge.

### Two rows are not priced from the distance book

**Grove** and **Golden Grove East Bank** keep the figure the hand-written
tariff gave them, $2,000 each, and the tariff file says why in its own comment.
A geocoder asked for "Golden Grove, Guyana" returned one point and both Golden
Groves took it, which `data/places-found.csv` admits in a note of its own; and
Grove is recorded 26.8 km away as the crow flies when it sits beside Diamond,
ten. Both are the same confusion between a Grove on this bank and a Grove on
the coast. Local knowledge beats a measurement of the wrong village, so they
wait for somebody to drive the road.

### What the repricing fixed by itself

The hand-written tariff held **221 pairs where a nearer village cost more than
a farther one** on the same road. Yarrowkabra, 33.9 km out, was $4,500 while
Grove at 35.3 km was $2,000. Priced off the road there are **none** — nowhere
nearer costs more than somewhere farther, anywhere in the country.

### And what it broke, which was worth finding

Both Golden Groves briefly came out at the same figure, because the distance
book holds one coordinate for the pair. The lookup used to put a name to the
customer **only when the candidates cost different money**, so a bare "Golden
Grove" stopped being a question and quietly became the East Bank one — right
money, wrong village, twenty kilometres down a different road.

That test lived in four separate places in the lookup. All four now use one
rule: **ask when the candidates sit on different roads out of town, whatever
they cost.** A price is not what tells two villages apart; the road is. Places
in the same band at the same price are still answered without a question, which
is why the city's seventeen wards do not start asking anybody anything.

Measured over every tariff name, every short form of one, and every village the
landmark book names — 905 in all — the rule moved exactly two: `Golden Grove`
and `Golden Grove East` now ask instead of guessing. Nothing else changed its
answer. The cost is that two uplift stickers out of 1,669 no longer print a
business name, because they stand in a village the base must ask about; that is
the same already-documented fault that covers the two Good Hopes and the two
Kingstons, two names wider.

## A parcel priced by how big it is

**An envelope and a stove used to cost the same.** The tariff priced the
journey and nothing priced the load, so a parcel to Diamond was $1,700 whether
it was a folder of papers or a kitchen stove. The competition charges by size
and we did not, which is how a $500 envelope rate came to undercut us in the
first place.

**The tariff already IS the envelope price.** Every fare outside the flat bands
was set at 95% of what ZIP.GY charges to carry a *small* parcel that far, so
the journey figure does not move at all. Size is a step added on top, taken
from their own published size bases at the same 95%:

| How big | Theirs | The step | **Ours, rounded** |
|---|---|---|---|
| Small — documents, envelope, phone | $500 | — | **nothing added** |
| Medium — shoe box, handbag, laptop | $1,000 | $500 | **+$500** |
| Large — suitcase, carton, cooler | $2,000 | $1,500 | **+$1,400** |
| Extra large — barrel, fridge, more than one | $3,500 | $3,000 | **+$2,900** |

What that means on a real parcel, from Parika to Diamond, where the journey
alone is $7,900:

| | Before | Now |
|---|---|---|
| A folder of papers | $7,900 | **$7,900** — unchanged |
| A shoe box | $7,900 | **$8,400** |
| A suitcase | $7,900 | **$9,300** |
| A barrel | $7,900 | **$10,800** |

**It is asked the moment the village settles, not at the gate.** Wherever a
parcel's destination is agreed — by the base reading back a place, or by a tap
on the places list — the four sizes go out as a list immediately after,
because that is the moment the price is half-known and the other half is one
question away. The list is sent by the base, so the four sizes and what each
adds are never a model's invention.

**The journey is read back, and called the journey.** Somebody who has just
confirmed their village hears "The journey Parika to Diamond is $7,900" and not
"delivery is $7,900", because the load has yet to be added. Quoting a total
before the size is known is how somebody comes to be charged more than they
agreed.

**Nobody says "medium".** They say a shoe box, two barrels, a suitcase, just
papers — so the base reads the things people actually send, biggest first,
because the words nest: "extra large" contains "large", and reading the other
way round would answer *large* to somebody who said extra large, a difference of
$1,500. A barrel is extra large on its own, because the shipping barrel is a
Guyanese unit of its own and nobody who says barrel means anything that fits in
a car boot.

**A village is not a size.** The word list was swept against all 440 tariff
names and all 1,229 names in the landmark book. *Little Diamond* and *Little
Massiah* read as small parcels, *Letter Kenny* read as small, *Washer Pond*
read as extra large, and a dozen named places with *food* or *lunch* in them
read as medium. Those five words are gone: what is left are things of known
size, not what is inside them, and the sweep is now a standing check, so
widening the list again cannot pass unnoticed. No tariff village reads as a
size; six pharmacy and passport-office names still do, which is harmless
because an address never reaches that question.

**Booking refuses an unsized parcel.** An unanswered size adds nothing, which
is also what a small one adds — so the question going unasked can never
overcharge anybody. It can undercharge, by carrying a barrel at an envelope's
price with nobody ever seeing it happen, so `create_parcel_job` will not book
until the question has an answer, and sends the list itself rather than asking
again in words.

**It is kept on the parcel, not on the customer.** Somebody who sent a barrel
at Christmas has an envelope priced as an envelope in March.

---

## Three undelivered in a row, and the number is stopped

> ### ⏸ Built, and switched off
>
> **`NO_SHOW_BLOCKING` ships `false`. No customer is being refused and none is
> being warned.** Patrice said not to put the block in yet, and refusing a real
> customer is the one mistake here that cannot be taken back — so it waits on a
> person, not on a deploy.
>
> What is still running: **the counting**, and a staff member's own `block`. The
> runs are on the books from the day they happened, so the question *"who would
> this have caught?"* has an answer already — `blocked` lists them — rather than
> starting from the day somebody switches it on.
>
> **To turn it on:** set `NO_SHOW_BLOCKING=true` on the base. Nothing else
> changes; the figures below are already what it will run at.

**A prank cost its author nothing.** Everything here is cash on delivery, so
somebody who books a car to an empty house pays not a dollar for it. The
associate pays: 21 km there and back to Diamond for nothing, or 107 km each way
to Linden, which is more road wasted than nine real Diamond trips earn. A meal
phoned in to a kitchen is food cooked and thrown away.

**The rule, as it will run.** Three consecutive jobs on one number that were
never delivered — nobody at the door, or the customer cancelling — and the base
stops taking bookings from it and lists it for review. Everything described in
this section is built and measured; read it as *what happens when
`NO_SHOW_BLOCKING` is on*, which today it is not.

**Consecutive is the whole design.** A customer with forty deliveries behind
them who misses one is not a prankster. Three in a row with nothing delivered
between them is a pattern no run of bad luck explains, and **any delivered job
breaks the run** and starts the number clean.

### What counts, and what the base refuses to hold against anybody

| | Counts? | |
|---|---|---|
| Nobody at the door | **yes** | the trip was wasted |
| The customer cancelled | **yes** | they called it off |
| The **kitchen** cancelled | no | sold out is not the customer's doing |
| **Staff** cancelled | no | the shop's own decision |
| A parcel refused on a bad code | no | it may have been our wrong door |
| Still in flight | no | it has no outcome to judge yet |

A number blocked because the roti shop ran out of chicken would be the worst
thing this could do. The orders already record **which** of the three cancelled
a job, so it does not have to guess.

### Read from the orders, never kept as a tally

The run is counted by asking the orders, every time. A tally is a second copy
of a fact, and a second copy can disagree with the first: an order corrected by
hand, a job re-marked by an associate who tapped the wrong button, a restore
from a backup. Asked of the orders, the count cannot be stale — and it was
right about every order already on the books the moment it shipped.

### Nothing of the shop's own is ever stopped

Staff, associates on the roster, the numbers in the driver list, and the
outlets themselves. **29 of the 110 orders on the live base are cancellations
from the administrator's own number**, testing the agent. A rule that counted
those would have locked the owner out of their own shop on the third test.

> **⚠️ `STAFF_NUMBERS` is empty on the live base.** Nothing happens while the
> blocking is off. But it is the first thing to fix *before* switching it on:
> until the administrator's own number is in it, their test bookings count like
> anyone's, and three cancellations in a row from that number would block it —
> recoverably, with `unblock`, but it would happen.

### Warned at two, stopped at three

Somebody on their second failure is still a customer. The booking goes
through, and the base asks them to be at the door and says plainly that the
next one costs them the service. A customer who loses it at three and was never
told the first two were counting has been caught by a rule the shop kept to
itself.

**And the warning is silent while the blocking is off.** *"After three the base
stops taking bookings"* is a threat, and a threat the base will not carry out is
a lie told to a paying customer. Switching the rule on is what gives the shop
the standing to say it.

### Four ways a job is created, one rule

Groceries and restaurant orders, a taxi, a parcel, and the kitchen's
telephoned-in delivery. All four ask the same question before they create
anything. The fourth matters most: a prank caller stopped on WhatsApp can still
ring the roti shop, and the kitchen has no way of knowing the number is one the
base has already stopped — so the base tells them, **before** the food is cooked.

### What staff see and do

| | |
|---|---|
| `blocked` | every stopped number, why, and the job numbers as evidence |
| `block 592 600 1234 <why>` | stop one by hand, reason on file |
| `unblock 592 600 1234` | let it book again, **with a clean slate** |

**While the blocking is off, `blocked` is the watch list.** It says plainly that
the base is not stopping anybody by itself, and then lists every number already
at three or more in a row, with its job numbers — the numbers the rule would
have caught. That list is what the decision to switch it on should be made on.

The job numbers are the point. *"Blocked for three undelivered"* is a verdict;
`TXI-93, TXI-92, TXI-91` is evidence somebody can open and look at, which is
what a review is for.

**Clearing a number wipes the run behind it.** The first build of this did not,
and a number staff had just cleared was stopped again by its very next failure
— no clean slate at all, and felt hardest by exactly the customer who had been
caught unfairly.

**The customer is never told why they were blocked**, and the base is forbidden
from arguing the point or overriding it. A number stopped by arithmetic is
exactly the case where arithmetic should not have the last word, so the way
back is a person.

### What the associate could always do, and nobody had written down

`7 nobody there` has set a job to *returned* since long before this, and the
customer has been told in four languages that their order came back with nobody
at the door. It was missing from the associate's own command list, so nobody
knew to use it: on the live base, of 110 orders, **not one has ever been marked
returned.** The line is in the list now. Nothing can be counted that nobody can
report.

### The three figures

| | | |
|---|---|---|
| `NO_SHOW_BLOCKING` | **`false`** | whether the base acts on a run at all |
| `NO_SHOW_WARN_AFTER` | `2` | failures before the customer is warned |
| `NO_SHOW_LIMIT` | `3` | failures before a booking is refused |

With `NO_SHOW_BLOCKING` false — which is how it ships — the other two are
figures waiting to be used: nobody is warned, nobody is refused, nothing is
written to the review list, and the runs are counted all the same. Setting the
limit to `0` instead keeps the warning and drops only the refusal.

---

---

## The two rules the base enforces rather than asks for

The agent's instructions run to hundreds of lines and are mostly about
manners, where being wrong costs a little warmth. Two of them cost money and
reputation, and both were requests until now.

**An instruction is a request.** The order gate was built on that
understanding and says so: *"Refused here and not left to the prompt, because
this is the one refusal that costs nothing to get right and a great deal to
get wrong."* The same reasoning has now been applied twice more.

### A figure nobody worked out does not reach a customer

The agent is told, in several places, never to quote a fare itself, never to
do the cart arithmetic, never to invent a delivery charge and never to repeat
one from an earlier order. The test suite checked that those instructions were
PRESENT. Nothing checked that they were obeyed, so the one thing a
well-behaved model could still do on an ordinary day was put a plausible
number in a sentence:

> *"That's Diamond to Georgetown — about $2,200, I'll get that booked."*

The tariff says what it says. The first person to find the difference is the
delivery associate arguing it at somebody's gate with the food already in the
bag, and the customer is not wrong to be angry: they were told a price by the
shop.

**Every figure the base produced in a turn is collected** — from what the
tools answered, from the messages the base queued, from the shop's own
published charges, and from what the customer themselves wrote. A figure in
the agent's own prose that is not among them is stopped.

| The agent writes | What goes out |
|---|---|
| `That's Diamond to Georgetown — about $2,200.` | nothing; the fare message carries the real figure |
| `On its way, about twenty minutes. That comes to $4,500.` | `On its way, about twenty minutes.` |
| `Your total is $2,500 — shall I place it?` (the cart said $2,500) | unchanged |
| `I can't do $2,000 on that one` (they asked for $2,000) | unchanged |

**Sentence by sentence**, because a reply is usually right apart from the
number and the rest of it is worth sending.

**The conversation so far is deliberately not a source.** A fare quoted twenty
minutes ago is exactly what the shop forbids repeating — the trip may have
changed ends since, and a figure that was right then is a promise now. The
fare message carries its own figure and its own buttons, so there was never
anything for the agent to repeat.

**Only figures written as money.** A bare number is a size, a count, an order
number, a house lot or a telephone — *400 g tin*, *2 pieces*, *ORD-00007*,
*Lot 14 Lamaha Street* — and a guard that ate those would stop more good
sentences than bad ones. The shop writes every price with its currency mark
and the agent is told to do the same.

### The shop does not swear at anybody

Not a customer, not a delivery associate, not a kitchen, in none of the four
languages, whatever was said first and however fairly they are angry. The
instruction was added to the agent's own rules and then enforced on the way
out, because a shop that curses at one customer has told everybody in that
customer's contacts what it thinks of them, and no apology afterwards reaches
the people the screenshot reached.

The instruction to **match the customer's register** was narrowed while this
went in: their *language*, never their temper and never their swearing.

**An apology must survive.** Mild words are deliberately left off the list —
a customer associate saying *"that was a damn shame, let me fix it"* is
apologising, and a guard that eats an apology costs more than it saves.

**And every name in the books is swept through it**, 440 villages, 1,229
landmarks and every dish, exactly as the service words are. A guard that fires
on a village is worse than no guard, because it eats a good answer and nobody
can see why.

### A delivery time the customer did not ask for

The base already checked three things about a time, all of them at the edges:
that it can be read at all, that it is not in the past, and that it is not
more than a week out. **The middle was on trust** — whether the clock time
written down is the time the customer actually asked for. A customer says
*"five in the evening"*, the agent writes five in the morning, and the base
sees a perfectly valid timestamp twelve hours away and takes it. Or nobody
mentioned a time at all and the field was filled in because the field was
there.

**Their own words are the authority now**, the way their own figure is for a
price they named:

| They wrote | Agent filed | What happens |
|---|---|---|
| `5 in the evening` | 5pm | filed |
| `5 in the evening` | **5am** | refused |
| `any time this evening` | 9am | refused |
| `tomorrow morning please` | 8pm | refused |
| `two tins of beans and a roti` | 5pm | refused — nobody asked for a time |
| `send it as soon as it's packed` | 5pm | refused |
| `after work` | 6pm | filed |
| `after work` | 3am | refused |

**Not just this turn, unlike the price rule.** A price repeated from an
earlier order is forbidden; a delivery time agreed three messages ago is the
whole point of having asked. The shop asks *"when would you like it?"*, they
answer, and the order is placed a turn or two later — so the recent
conversation is the source, not the last message. Their side of it only: what
the shop suggested is not evidence of what they asked for.

**A vague answer is still an answer.** The instructions tell the agent to work
a clock time out of *"after work"* and pass their own words alongside it,
which is the right design — the person at the door needs to read what they
actually said. So a phrase like that permits a working day rather than
nothing, and refuses three in the morning.

**A number is a quantity far more often than an hour**, which is this rule's
version of the carrot. *"Two tins of beans and a roti"* names no time, and
reading the two as two o'clock would quietly permit an hour nobody asked for.
A number counts only when something makes it a time — a marker before it, am
or pm after it, a colon in the middle, or a part of the day it can be resolved
into.

**And one the base will not guess at.** *"Half five"* is half past four to
some people here and half past five to others, an hour apart on somebody's
doorstep. It is neither read nor treated as silence: the agent is sent back to
ask. *"Half past five"* is a time they named.

**Generous wherever it is unsure**, because every refusal costs a real order.
An hour either side of what they said is allowed — *"before six"* and half
past five are the same arrangement. The fault being caught is a time nobody
mentioned or one that contradicts them, never a time half an hour off.

**And the refusal is an instruction, not a complaint.** The sentences go to
the model mid-order, so each says what to do: *"A bare hour is half a time:
ask which they meant in four words — '5 in the evening?' — and file it only
once they have answered."*

### And seven more that are asked for

Patrice approved eight service standards on 26 December 2026, and they sit
under one heading in the agent's instructions — together, so that none of them
reads as advice:

1. **Never leave a customer with nothing to do next.** A reply they have to
   chase is one they will not chase; they will ring somebody else.
2. **Nothing extra is suggested to somebody complaining or waiting.** An
   upsell on top of a late delivery reads as a shop that has not understood
   what just happened.
3. **Bad news first and whole.** One disappointment told once is survivable;
   three told in instalments is somebody leaving.
4. **Nobody is blamed** — not the customer, not the kitchen, not the delivery
   associate. Naming a colleague to a customer is the shop talking about
   itself.
5. **One apology, then the fix.** A second apology in the same message is
   talking about yourself while they are waiting for food.
6. **Their words, not an interpretation, when it goes to a person.** What gets
   passed on becomes the version everybody afterwards works from.
7. **No time quoted that was not given.** The same rule as a price. A time the
   CUSTOMER named is theirs to be answered about; one the agent worked out is
   not. **This one is now enforced too** — see the section above.
8. **A regular is treated as one.** Not asked their name again, not asked
   where they live again. Being recognised is the whole value of a shop
   knowing your number.

**The test suite reads the file.** Each of the eight is checked for by the
words it is written in, because an instruction quietly dropped in an edit is a
standard quietly lowered, and nothing else in the build would notice.

### Both are written down

A stopped figure and a stopped sentence are each recorded with the whole
wording, because a rule enforced silently is a rule nobody can see working.
The wording is the part worth reading later: it shows how the agent came to
think it had a figure.

## Keeping this manual honest

This document is updated **with the change**, not afterwards. Every feature
added to or altered in the agent is written up here in the same commit, so the
manual and the code never travel separately. If you find something in the agent
that is not here, or something here the agent does not do, that is a defect in
this file.

It is written from the code rather than from memory, which is the only way it
stays true: the first pass over it caught commands described that did not exist
and a parcel refusal category that was missing.

### What the books hold, and where to check it

Figures go stale quietly. The landmark book was written up as **957** in three
places in this file and had grown to **1,275** without one of them changing,
which is exactly the kind of wrong a manual written from memory produces.

**The live base is the answer, not this file.** `/health` reports all three
under `config`:

| | reported as | what it is |
|---|---|---|
| `config.deliveryZones` | **440** | priced village and ward names in the tariff |
| `config.landmarks` | **1,275** | landmark-and-place pairs, under 1,229 names |
| `config.placesLocated` | **649** | places carrying a coordinate |

Checked against the files on 19 December 2026: `data/landmarks.csv` holds 1,275
rows under 1,229 distinct names, every one with a coordinate, a place and a
kind, and the live base reported 1,275. They agree.

**Older sections quote what was measured at the time** — a tariff of 185, a
book of 1,196, 299 landmarks with no kind — and those are the record of a
measurement, not a claim about today. Where one of them reads as though it
described the present, that is a fault in this file.
