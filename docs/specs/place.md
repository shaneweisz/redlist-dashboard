# Place: species recorded at a place, as a dashboard filter

*   **Status:** implemented (issue #840, PR #857).
*   **Figures** for named places (Kruger, London, Rome) are from December 2026.
    GBIF's counts change daily.

The code is the truth about behaviour; this spec is the truth about intent, and
gives the reason for each rule. Code and tests cite the rules by number (R1 to
R22), so the numbers are fixed.

## In brief

A place is a circle around a point, or a protected area. The dashboard can
narrow its species to those GBIF holds records of there, beside every other
filter: taxon, category, assessment text and the rest.

**Example.** Group by Place, search "Kruger National Park" and pick it under
Protected areas. All Species opens in the park (breadcrumb "Place / Kruger
National Park × / All species"). Pick Amphibians, then the category Endangered:
the list is the Endangered amphibians with GBIF records in the park.

1. **Two ways to set a place.** The **Place view** (Group by Place) is a search
   and a map, and opens All Species in the place. The **Place card**, among a
   taxon's filters, puts the open taxon in a place, its other filters kept.
2. **The place is in the address**, as `place=` and `placeName=`, so a link
   opens the same place. Analytics never records which place it was.
3. **GBIF is asked once** which species it has records of there, and how many
   each. The browser narrows the lists by those species. A protected area is
   searched by its boundary from the World Database on Protected Areas (WDPA).
4. **The page is then the place's.** The place is in the breadcrumb and is the
   header's title, the counts are of species recorded there, the list has a
   "GBIF here" column and is sorted by it, and a species' map opens on the
   place. Picking another taxon or "Clear all" keeps the place; × in the
   breadcrumb leaves it. In a taxon opened from a country, a realm or a
   Specialist Group, the place is one more filter instead (R15).
5. **Where the answer falls short, the page says so.** GBIF lists at most 10,000
   species for a place, the most recorded, so a city's list can miss some. A
   place that fails to load shows no species, only what failed and what to do
   next.

A record means the species was reported there, not that it lives there. No
record doesn't mean it is absent.

| To learn | Read |
|---|---|
| what a place is, and its address | [The place](#the-place) (R1 to R4) |
| which species pass, limits and failures | [The answer](#the-answer) (R5 to R8) |
| the Place card and the Place view | [R10](#r10-the-place-card), [R11](#r11-the-place-view) |
| what changes on a page in a place | [R15](#r15-a-place-the-reader-is-in), [R16](#r16-records-in-the-place-in-the-list), [R18](#r18-a-species-map-in-a-place) |
| what keeps or clears a place | [R12](#r12-what-keeps-and-what-clears-the-place) |
| how a place is found by name | [R19](#r19-two-searches) |
| what was left out, and why | [Not done](#not-done) |

**Words.** The **answer** is what GBIF returned for a place: species and their
record counts. A **key** is a species' id in the Catalogue of Life, by which GBIF
counts records and which a dashboard row holds as `gbif_species_key`. The reader
is **in the place** when the place is where the page is, not one filter among
others (R15).

## The place

### R1. Two kinds of place

- **A circle**: a centre and a radius of 1, 2, 5, 10, 25 or 50 km
  (`PLACE_RADII_KM`), 10 unless chosen (`NEARBY_RADIUS_DEFAULT`). An address of
  100 km, once offered, opens at 50. *Why:* 100 km around a city holds tens of
  thousands of species, far more than GBIF lists for one place (R7).
- **A protected area**: one WDPA site, searched by its boundary.

### R2. The address

`place=` has three comma-separated parts. `placeName=` is the name on screen.

| Place | `place=` | Example |
|---|---|---|
| Circle | `<lat>,<lng>,<km>` | `place=-33.988,18.432,10` |
| Protected area | `<lat>,<lng>,wdpa<siteId>` | `place=-24.99512,31.59184,wdpa873` |

- A circle's centre is rounded to 3 decimals (about 110 m), so nearby asks share
  one cached answer.
- A protected area's point is the point it was picked at or, for a site found by
  name, the middle of its bounding box, which can lie outside the site. It is
  rounded to 5 decimals (about 1 m): rounded further, a click near the edge
  could fall outside the site, and the wrong part would be kept (R3).
- A site id is a whole number of up to 12 digits, as WDPA's are. A site with any
  other id cannot be a place.
- `placeName=` is display only, cut to 80 characters (`PLACE_NAME_MAX`). It is
  written when the place came from a search result or a protected area.
- A `place=` that cannot be read is no place, and nothing is filtered: not three
  parts, a position off the globe, a radius not in R1 (100 is read as 50), or a
  bad site id. `placeName=` alone is no place either.
- A place is read only with a taxon selected or in the Place view. Any other
  landing page ignores it, as nothing there would show it, and the next taxon
  picked opens without it.
- A `place=` that is not read is dropped from the address the next time the
  dashboard writes it.

### R3. A protected area's boundary

The boundary is fetched from WDPA by the address's site id when the filter is
applied (`protectedSite`), and prepared for GBIF (`geometryForGbif`). The
precision asked for is fixed (`PARK_BOUNDARY_OFFSET`), so the same address
always gives the same boundary.

- The place is the whole site: every parcel WDPA holds under the id.
- GBIF limits how long a boundary can be. A site too detailed is simplified, and
  if that is not enough, parts of it are left out. The part the address's point
  is in is kept first, then the largest of the rest that fit. The card's ⓘ then
  says so (R10).
- The address's point does not find the site. Besides choosing the part to keep,
  it names a site that has no name (R9) and is the centre of its checklist
  (R10).
- WDPA is waited on for 20 seconds (`BOUNDARY_TIMEOUT_MS`). The filter fails
  (R8) if WDPA cannot be reached, holds no boundary under the id (it holds some
  sites only as a point), or the boundary cannot be made short enough.

### R4. One place at a time

Setting a place replaces the one before.

## The answer

### R5. What is asked

`GET /api/nearby-species` with `keys=1` and the place: `lat`, `lng` and
`radiusKm`, or `geometry` (the boundary, as WKT) and the point. With `keys=1`
the route ignores `scope` and `limit`: the answer is every species, assessed in
any category or awaiting assessment.

```json
{
  "truncated": false,
  "minRecords": null,
  "keys": [["4QHKG", 812], ["6T8N2", 3]],
  "summary": { "groups": { "mammals": [1, 0, 1] }, "listed": 2 }
}
```

| Field | Holds |
|---|---|
| `keys` | each species' key and its records in the place, most recorded first. No names or categories: the browser has them, or asks for them by key (R22) |
| `truncated` | whether species may be missing (R7) |
| `minRecords` | when the place has more species than GBIF lists: the records of the 10,000th (R7). Null otherwise |
| `summary` | the place's species by the dashboard's lists (R21): per group, those assessed, threatened and awaiting, in that order. Null if they could not be counted |

- **Records counted:** those with coordinates and no geospatial issue flagged by
  GBIF.
- **Credit** (`ownersOfSpeciesKeys`): GBIF counts by Catalogue of Life species.
  Each one's records go to the assessed species that counts the whole of it (the
  *is* and *split into* relations of [matching.md](matching.md#words)), or else
  to the awaiting species that counts it. A key nothing else counts stays as
  itself.
- **Cached** at the edge for an hour, unless a page of species, the credit or
  the summary failed: then the next ask may do better. The browser keeps the
  answers of the last six places, but not one with a part missing.
- When the reader leaves the page or changes the place, the asking ends.

### R6. Which species pass

A species passes when its row's `gbif_species_key` is among the answer's keys.
These never pass:

- A species with no `gbif_species_key`.
- An assessed species that is only *part of* a Catalogue of Life species (3,923
  of those with a key, in sync `2026-12-24T09-35-23Z`). GBIF counts a place's
  records under the whole species, so a record cannot be told from one of its
  other parts.
- A species GBIF has renumbered since the sync: the rows' keys are the sync's,
  the answer's are GBIF's of today.

The filter applies in both views (Species Assessed, Awaiting 1st Assessment) and
under a regional scope. It narrows the charts, the country map and the list. It
does not narrow the taxon picker's table, whose counts are precomputed.

### R7. At most 10,000 species

GBIF lists a place's species most recorded first, 1,000 to a page, and stops at
the 10,000th. The route reads no further.

- **Cost to GBIF:** one request for a place of under 1,000 species, four for one
  of a few thousand, and at most eleven: the ten pages, and one to see if there
  are more. Each is tried twice, and all end together at 40 seconds.
- The place's total records are not asked for: nothing shows them.
- *Why not get the rest by splitting the question?* It was tried, and a city
  cost a hundred requests or more.

The answer is `truncated` in two cases. The list says so beside its count:

| Case | `minRecords` | The list says | Cached |
|---|---|---|---|
| More than 10,000 species | the 10,000th's records | "Some species with 21 or fewer GBIF records here are not listed", or "with a single GBIF record" | yes: it is the same each time |
| A page or the credit failed, or 40 seconds passed | null | "Part of this place's answer did not load, so some species are not listed.", with "Try again" | no |

In the first case a species with as many records as the 10,000th, or fewer, may
be left out: 21 or fewer for London at 50 km, one for Rome. Cities reach the
limit even at 10 km.

*Known gap:* for a place over 10,000 species whose credit fails, `minRecords` is
still set. The page then shows the first case only, with no "Try again", and the
browser keeps the answer.

If not even the first page comes, the place fails (R8). Credit can merge two of
GBIF's species, so a full answer can have fewer than 10,000 keys.

### R8. While it loads, and when it fails

- While the answer is on its way the charts and the list show spinners, never an
  earlier place's species. The list says "Reading GBIF's records of this place.
  This can take a few seconds."
- A failure is asked again once, before anything is said, where that could help:
  a dropped connection, or WDPA not reached. Not after the route itself failed,
  which has made its own second tries, nor for a site with no boundary.
- If it still fails, one panel takes the place of the header, the charts and the
  list: "*name* could not be loaded", then the reason with "so no species are
  shown". No species pass meanwhile. *Why:* the page is under the place's name,
  and empty charts or the world's species would read as the place's.
- The panel's ways on: "Try again", "Leave the place" (the same taxon,
  everywhere) and, under Species Assessed, "Back to the map".

The reasons:

- "The protected area's boundary could not be loaded from WDPA".
- "WDPA has no boundary for this protected area, or it cannot be searched".
- The route's own reason, when it gives one.
- Otherwise "The species recorded here could not be loaded".

## On screen

### R9. The place's name

| Place | Shown as |
|---|---|
| Protected area | `placeName`, else WDPA's name once loaded, else "Protected area at 24.995° S, 31.592° E" |
| Circle with a name | "Within 10 km of Kirstenbosch" |
| Circle without | "Within 10 km of 33.988° S, 18.432° E" |

`placeName` is shown as written, and not checked against WDPA's name. A change
of radius keeps a circle's name.

### R10. The Place card

Under Species Assessed it is the right half of Assessment text's row (below it
where the charts are one column). Under Awaiting 1st Assessment it is after the
Source checklist card.

**With no place set:**

- A search box (R19). Picking a protected area sets it as the place, under
  WDPA's name. Picking a named place sets a circle that covers it, under its
  name: 5 to 50 km, or from 1 km for an address, and 10 km where its extent
  isn't known (`placeRadius`). *Why:* a town's own extent is its centre, where
  there are few records. Coordinates typed in the box set a 10 km circle there.
- "Use my location": a 10 km circle at the reader's position. If the browser
  refuses or cannot say, the card shows why and no place is set.
- "Pick on a map": opens the map dialog, below.

**With a place set:**

- The search box, still saying it is a search. A result picked there replaces the
  place, with no clearing first. *Why the place's name is not in the box:* it
  read as the place's label, and that another could be typed was missed.
- The place's name.
- "Clear", which removes the place.
- A small, still map of the circle or boundary, credited "© OpenStreetMap", once
  the shape is known, marked "Edit". Pressing it opens the map dialog on the
  place. A site across the date line has none, and has
  "Pick on a map" instead.
- For a circle, the radii of R1, as a switch.
- No counts: how many species are recorded there is the header's and the list's
  to say (R15, R7).

**The map dialog** is the Place view's map and panel (R11) over the dashboard,
the whole screen on a phone. Its button, worded as there, makes the pick the
place; the view, the taxon and every other filter stay. Nothing changes until
then; ×, Escape or a press outside leaves the place as it was. *Why not the Place
view itself:* it is a landing page, so going there drops the filters set so far.

**The card's ⓘ** says how records are counted (R17), then what the answer
covers:

- the total: "Here, across all taxa: 7,742 species: 2,376 assessed (69
  threatened), 5,095 awaiting a first assessment, 271 not in the lists.";
- where GBIF's limit was reached (R7), no total, as none is known: "Here, across
  all taxa: more than 10,000 species. GBIF lists the 10,000 most recorded and no
  more, so some with 21 or fewer GBIF records here are left out; a smaller place
  lists them all. Of the 9,971 listed (names the Red List treats as one are
  merged): …" and the same parts;
- the species that can't be matched (R6): "37 of the species the other filters
  select have no link to GBIF's records, so they cannot be matched to a place."
  (It counts those with no key, not the *part of* species. It never shows under
  Awaiting in a place, where only species with a key are loaded.);
- what "not in the lists" means (R21), when there are any;
- "This protected area was searched on a simplified boundary." (R3);
- for a protected area, the boundary's source, as Protected Planet's terms ask
  it to be cited, with the month of the release: "Boundary: UNEP-WCMC and IUCN
  (2026), Protected Planet: The World Database on Protected and Conserved Areas
  (WDPCA) [On-line], [December 2026], Cambridge, UK: UNEP-WCMC and IUCN.
  Available at: https://www.protectedplanet.net/." The wording is the
  service's own, read with the page; if it can't be read, the same without the
  release.

### R11. The Place view

"Place" is the fourth choice in Group by, after Country and Realm, the other two
by where a species is, and before SSC Specialist Group (`layout=place`). It is
where a place is picked, with a map where the other groupings have a table. It
has no species list, category scope or per-species records: the dashboard it
opens has those.

**It opens as a search, not a map**, unless it opens on a place: the search
(R19), "Use my location" and "Pick on a map". Anything picked, or "Pick on a
map", opens the map. *Why a protected area found by name does too:* many share a
name, and its boundary shows it is the one meant before its species are opened.

Above them one line says what a place's species are: "Find the species with GBIF
records in a place". Under them are three examples, links to one of each thing a
place can be: a protected area, a circle around a building, and a place with filters
on it. There are no filters to set here: they are on the page a place opens. Each
is a card with the place on a small map: three across, or on a phone one under
another with the map at the side, and the maps' credit once under the three. They are hidden while something is typed.

**With the map open**, a panel beside it (above it on a narrow screen) holds the
search and what is picked, with one button that opens it. On a narrow screen the
button, and a circle's radii above it, are under the map and stay in view. At first nothing is picked, and the
panel says to search, paste coordinates or click.

| Picked by | Picks | The panel shows | The button |
|---|---|---|---|
| A protected area's name, or its row under "Or use a protected area here" | the whole site, framed, its boundary drawn | its name | "Show species recorded here" |
| A click on the map, a place's name, coordinates, or the reader's location | a circle around the point, drawn at once | the point's name or its coordinates, and the radii | "Show species recorded within N km" |

- **The circle's radius** can also be set by dragging its edge, which snaps to
  the radii of R1. The radius chosen stays for the next point. A place found by
  name widens it to cover the place, and never narrows it.
- **"Or use a protected area here"** lists each site the circle's centre is in,
  once, however many of the site's parcels it is in. Pointing at a row draws its
  boundary.
- A click where the circle would be too small to see frames it.
- A click that takes the place of a picked site leaves "Back to *name*", which
  picks it again. "Clear" unpicks. A newer pick drops one still loading.
- The basemaps are the species map's. Of its overlays there is one, a switch on
  the map: protected areas. *Why not the others:* they are for judging records;
  here a place is only being picked, and areas are what can be.

**Opening a pick** goes to All Species, Species Assessed, in the place (R15),
with no other filter, in one history entry. The place is kept in the view's own
address (`layout=place&place=`), so Back returns to the map with it picked and
framed. The basemap and the switch start again.

**Opened on a place** (from the breadcrumb's "Place", the panel of R8, or a link
with `layout=place&place=`), the map frames and draws it. GBIF is not asked for
its species until they are opened. Opening the Place view from a taxon's page,
with a place or without, drops the taxon and every other
filter.

### R12. What keeps and what clears the place

| Kept by | Cleared by |
|---|---|
| a change of taxon in the taxon picker | × in the breadcrumb or on the chip, "Clear", "Leave the place" (R8) |
| a change of view, of regional scope, or of any other filter | returning to a landing page: Home, or deselecting the last taxon |
| "Clear all" | switching Group by away from Place |
| opening the Place view from a page with a place | a jump from the search bar, which opens its result with no filters |

A change of taxon and "Clear all" keep the place only where the reader
is in it (R15). *Why:* it is then where the page is, not one of the filters.
Where the place is a filter, both treat it as they do the others. In a place,
"Clear all" shows only when another filter is on.

### R13. The old addresses

The Place view replaced a page of its own. Its addresses redirect for good:

- `/nearby` to `/?layout=place`; `/near-me` and `/mapping` go by way of
  `/nearby`. (`/mapping/<key>`, a species' full-page map, stays.)
- `/nearby` with `lat`, `lng` and `r` to `/?layout=place&place=<lat>,<lng>,<r>`:
  the point rounded, the radius snapped to the nearest in R1 (10 km when
  absent). Other parameters are dropped.

### R14. Analytics

That the filter was used is recorded; where is not. *Why:* a place can be where
the reader is standing.

- **PostHog:** `place` and `placeName`, and the checklist's `lat`, `lng`, `area`
  and `name`, are removed from every URL of every event: the page's, the
  referrer's and a clicked link's.
- **Sentry:** query parameters whose name contains `place`, `lat`, `lng`,
  `area`, `geometry`, `geodistance` or `mapextent` are not collected. This covers
  the dashboard's address, its routes, and the requests to GBIF and WDPA. Request
  bodies are not collected either (R22).

### R15. A place the reader is in

A taxon looked at in a place is in it, as one reached from Group by Country is
in a country. How the place was set doesn't matter: with the fungi open, picking
Kruger in the Place card makes the page the fungi in Kruger, with the other
filters as they were. The address says `origin=place` beside `place=`. A place
with a taxon implies it, so an address without it reads the same. With no place,
`origin=place` means nothing and is dropped.

**The exception:** a taxon reached from another view (a country, a realm, a
Specialist Group's table) stays where it is. A place set from its Place card is
a filter there: it has the chip "Place: *name*", and the rest of this section
does not apply. The view it came from decides the rest: in a country, only the
vascular plant groups have an Awaiting list
([described-lists.md](described-lists.md#native-ranges)); "Clear all" removes
the place and keeps the country, realm or group; Home returns to that view with
neither set.

**In a place:**

- **Breadcrumb:** "Place / *name* × / *taxon*", with All species as a taxon like
  any other. "Place" opens the Place view on the place. The name opens the map
  dialog (R10), which changes the place and keeps the rest. × leaves it: the same
  taxon, everywhere. There is no Place chip.
- **Header:** the title is the place. The taxon is the line under it: "Mammals
  with GBIF records here · 7,742 species across all taxa". The total is "more
  than 10,000" at GBIF's limit, and left off for All species, whose counts are
  beside it.
- **The counts of the two views** are of species with records there (R21). With
  another filter on, the header reads "12 of 40 assessed with GBIF records here"
  instead, 40 being the taxon's species recorded there. The taxon's shares (% of
  described, % need updating) are not shown: they are the taxon's everywhere.
- **Taxon picker:** its table is captioned "Counts in this table are worldwide,
  not the place's." Its All Species row opens All Species in the place or, from
  there, the Place view.
- **Home** returns to the Place view, with no place set.
- **A species' map** opens on the place (R18).

### R16. Records in the place, in the list

Once the place has answered, in the place or with it as a filter:

- The list has a column "GBIF here" before the GBIF total, which becomes "GBIF
  all". Where the wide list also has New, under the heading "GBIF records", the
  two are "Here" and "Total". The standard list, and the wide list in a window
  under 1600px, leave New out in a place unless sorted by it.
- It counts the records of R5, so only those with coordinates, whichever of All
  records and Georeferenced the total shows. It is abbreviated as the total is,
  with the exact number on hover.
- It sorts (`sort=placeGbif`), and is the order when none is chosen, most
  records first. The species best evidenced there lead, and one known from a
  single record comes last. A text search's best match goes before it.
- Under Awaiting 1st Assessment, the Year Described card counts only the place's
  species, as the cards beside it do.

### R17. What a record is taken to mean

A record says the species was reported in the place. The page says GBIF has
records of a species here, never that it occurs, lives or is present, and no
wording treats a species without records as absent.

- **Every kind of record counts, of any date:** observations, specimens, DNA
  samples, and animals and plants in zoos and gardens. One is enough to list a
  species. The card's ⓘ says all this. *Why every kind:* the dashboard's GBIF
  totals count them too, so the two numbers side by side in the list agree; and
  GBIF has no dependable mark for a captive or cultivated individual.
- **The species map's stricter checks are not applied** (country centroids,
  institutions, sea, urban areas). They are made record by record, and cannot be
  asked of GBIF's count of species in a place.

### R18. A species' map, in a place

A species opened from the list, with a place set, has its map on the place:

- The first records loaded are the species' in the box the place fits in, up to
  the usual 300, in place of a sample of its whole range. Those in the box but
  outside the place load too. Records without coordinates are not loaded.
- The map is framed on that box, with the place outlined. A line above it reads
  "Kruger National Park · 450 GBIF records here", beside a dash of the outline.
- The rest of the range shows as the all-records dots, and loads as ever with
  "Load more in view".
- The usual sample is shown instead for a protected area across the date line,
  which has no one box, and for a species opened before the boundary has loaded.
- The full-page map (`/mapping/<key>`) has no place.

### R19. Two searches

The Place card and the Place view have the same search (`PlaceFinder`). It asks
two services at once, each under its own heading, which says what picking gives:

| Heading | Service | Finds | Picking gives |
|---|---|---|---|
| "Protected areas · the whole boundary" | WDPA | sites by name | the site |
| "Places · a circle around the point" | Photon | towns, addresses and other named places | a circle, even for a park |

- **It searches as the reader types**, 0.4 seconds after the last key, from two
  characters (three for protected areas). Enter takes the first result or, with
  none, asks again. Down and Up move through the results. Coordinates are taken
  as a point, on Enter.
- **Each service speaks for itself**: searching, nothing found, or could not be
  reached (12 seconds with no answer counts). It then offers
  "Try again", which asks that service alone. One being down leaves the other
  working.
- A park listed under Protected areas is not listed again as a place, and places
  that read the same are listed once.
- The species map's own search and the checklist's are places only.

**Protected areas** in more detail:

- *Which names match.* A site's name or English name that contains what was
  typed, ignoring case, hyphens, accents on vowels, and a mark on one consonant
  ("Galapagos" finds Galápagos, "Donana" Doñana). A name with marks on two
  consonants is found when typed with them, or by its English name. WDPA knows a
  site by its official names, so a park's name in another language finds nothing.
- *What a row shows.* One row a site: its English name or else its own, the
  designation, the country code and the size ("Kruger National Park · National
  Park · ZAF · …"). The size tells apart two sites of one name. In the Place
  view's panel, the designation follows a name that does not say it ("Galápagos
  (National Park)").
- *Order.* A name that is exactly what was typed, then names that start with it,
  then the rest. Within each, a national designation before an international one,
  then the largest. At most 8 are listed.
- *Common names.* WDPA returns at most the 500 largest matches. When there are
  more, sites named exactly what was typed are asked for too, so a small site is
  found by its whole name. A name with fewer than two plain consonants or digits
  is searched only that way, as it would match most of WDPA. So is one in another
  script: WDPA's names are in Latin letters.

### R20. Not in the search bar

The dashboard's search bar does not find places. They are looked for in Group by
Place and the Place card, as a country is in Group by Country.

### R21. The place by the lists

The answer's `summary` (R5) has, for each group of species, how many of the
place's species are assessed, how many of those are threatened (CR, EN, VU) and
how many await a first assessment. `listed` is how many keys either list holds.
Both are counted on the server from the global lists, by the rule of R6. If they
cannot be counted, the place opens without what follows.

- **The card's ⓘ** (R10) gives the total and its parts. "Not in the lists" are
  species that GBIF files records under and neither list counts: hybrids,
  species outside a group's checklist, and a few the Red List assesses under a
  narrower name (R6). A key both lists hold (52 do) counts in both, so in a large
  place the parts can pass the total by one or two.
- **The header's two views.** The view shown is counted from its list. The other
  has the summary's count where the taxon is whole groups (All species, Mammals,
  Invertebrates, Beetles). A taxon cut within a group (an order, a family, a
  Specialist Group) has no count for it until it is shown.
- **Not under a regional scope**, whose lists are others: the ⓘ gives only the
  total, and the header only the count of the view shown. Nor does a phone's
  view switch carry counts in a place.

### R22. The awaiting list of a place, by key

In a place, Awaiting 1st Assessment asks only for the species in the place's
answer. *Why:* the alternative is to load the taxon's whole awaiting list and
narrow it in the browser. For All species that is every group's file, to show
Kruger's 5,095.

**The request** is `POST /api/redlist/species` with
`{ "taxon": "<id>", "keys": ["4QHKG", …] }`.

| Part | Rule |
|---|---|
| `taxon` | any id the route's GET takes, required (400 without). `all` is allowed: the GET refuses it, its answer being too big |
| `keys` | a list of at most 10,000 (R7), or a 400. One that is not 1 to 12 letters and digits is left out. Keys reach the database only as a bound value, never as part of the query's text |
| the body | at most 200,000 characters (413) |
| the answer | the GET's shape: the awaiting species under the taxon whose key is one of `keys`, each row as the species' own group's list has it. Never too large: 10,000 rows are about 9 MB, 1 MB compressed. Not cached at the edge |

A key both lists hold gives its awaiting row.

**When it is used:** only where the reader is in the place (R15), with no
regional scope. A place that is a filter on another view's taxon narrows that
taxon's whole list instead, as the header and the # Described panel there count
the taxon.

**In the browser:**

- Nothing is asked until the place's answer is in. A place that failed, or has
  no species, asks nothing.
- There is one request per list the page needs: one for each sub-group
  selected, none where All species of the same answer is held.
- The rows are kept under the number of the answer they came from
  (`placeAnswer`), not the place, so a place asked again never shows the rows of
  the answer before. Only the newest answer's lists are kept. The number also
  keeps coordinates out of it (R14).
- A request that fails shows the list's own "Failed to load".
- The charts, list, tree, scatter and header read these rows as they do a
  taxon's. So the country map's totals and the scatter's axes are the place's,
  and the prompt that a list is too large never shows.
- The header's photo, for a group that is not one clade, is of the most recorded
  species in the list. One picked from a place's awaiting list is not remembered
  for the taxon.

## Not done

- **A count of a pick's species in the Place view's panel**, before it is
  opened. Built and taken out: without the species themselves it was not worth
  asking GBIF for every pick.
- **A name index of protected areas** built at sync, in place of asking WDPA as
  the reader types. WDPA's terms on redistribution are not checked.
- A taxon picker's table narrowed to the place (R6).
- Both views' counts at once for a taxon cut within a group (R21).
- IUCN range maps as a second answer to which species are in a place.
- A cut-off by date ("since 1950", "since the assessment").
- Marking a species recorded in a country its assessment does not list.
- The species map's own nearby panel (right-click a record) and `/checklist` are
  separate features, and not covered here.
