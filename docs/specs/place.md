# Place: species recorded at a place, as a dashboard filter

A place is a circle around a point or the boundary of a protected area. The
dashboard can narrow any species list to the species GBIF holds records of in
that place. It combines with the taxon, the category, the assessment text
and every other filter.

Example: Group by Place, search "Kruger National Park", press "Species
recorded in Kruger National Park". All Species opens in the park (breadcrumb
"Place / Kruger National Park / All species"). Picking Amphibians and the
category Endangered then lists the Endangered amphibians recorded in the park.

Issue: #840.

## The place

### R1. Two kinds of place

- **A circle**: a centre and a radius. The radius is one of
  `PLACE_RADII_KM` (1, 2, 5, 10, 25, 50 km); the default is
  `NEARBY_RADIUS_DEFAULT` (10 km). An address of 100 km, which was once
  offered, opens at 50: 100 km around a city is tens of thousands of
  species, far more than GBIF lists for one place (R7).
- **A protected area**: one site of the World Database on Protected Areas
  (WDPA), searched by its own boundary.

### R2. The address

`place=` has three comma-separated parts. `placeName=` is the name on screen.

| Place | `place=` | Example |
|---|---|---|
| Circle | `<lat>,<lng>,<km>` | `place=-33.988,18.432,10` |
| Protected area | `<lat>,<lng>,wdpa<siteId>` | `place=-24.99512,31.59184,wdpa873` |

- A circle's centre is rounded to 3 decimals (about 110 m), so nearby asks
  share one cached answer.
- A protected area's point is one inside the site, rounded to 5 decimals
  (about 1 m). Rounded further, a point near the edge could fall outside the
  site, and the link would never load.
- A site id is a whole number, as WDPA's are. A site whose id is anything
  else cannot be a place; its point is offered as a circle.
- `placeName=` is display only, at most 80 characters. It is written when the
  place came from a search result or a protected area.
- A `place=` that cannot be read (not three parts, a position off the globe, a
  radius not on offer, an empty site id) is no place: nothing is filtered and
  both parameters leave the address as the page loads. `placeName=` alone is
  dropped the same way, and a longer name is cut to 80 characters.
- A place is read with a taxon selected or in the Place view. On any other
  landing page a `place=` in the address is not read: nothing shows it, the
  next taxon picked opens without it, and it leaves the address at the next
  change.

### R3. A protected area's boundary

The boundary is fetched from WDPA by the address's site id when the filter is
applied (`protectedSite`), and prepared for GBIF (`geometryForGbif`, at the
fixed `PARK_BOUNDARY_OFFSET`).

- The place is the whole site: every parcel WDPA holds under the id.
- The address's point is not used to find the site. It is where a map of the
  place is centred, and it says which part to keep when the site is too
  detailed (next).
- A site too detailed for GBIF is searched on a cut-down boundary that keeps
  the part the address's point is in, or its largest parts when the point is
  in none. The card then says "Searched on a
  simplified boundary" (R10). The same address always gives the same boundary.
- WDPA is waited on for 20 seconds. If it cannot be reached, or holds no
  boundary under the id (a site it holds only as a point has none), or the
  boundary cannot be prepared, the filter fails (R8).

### R4. One place at a time

Setting a place replaces the one before.

## The answer

### R5. What is asked

`GET /api/nearby-species` with the place (`lat`, `lng` and `radiusKm`, or
`geometry` and the point) and `keys=1`. The answer is of every species, of
any category and awaiting assessment: it takes no `scope` or `limit`. The
reader's request ending (a page left, a place changed) ends the
asking.

With `keys=1` the route answers:

```json
{ "truncated": false, "minRecords": null, "keys": [["4QHKG", 812], ["6T8N2", 3]] }
```

- `keys`: each species key with its records in the place, most recorded first.
- GBIF counts records by Catalogue of Life species. A species' records go to
  the assessed species that counts that species whole (its *is* and *split
  into* links), or to the species awaiting assessment that counts it
  (`ownersOfSpeciesKeys`). A key nothing counts stays as itself.
- The species' own rows (names, categories) are not read: the browser holds
  them.
- Records counted: GBIF's with coordinates and without geospatial issues.
- `truncated`: the list may not be whole (R7): a part of it could not be
  split, a request failed, or the time ran out.
- `minRecords`: when the place has more species than GBIF lists (R7), the
  records of the 10,000th: a species with as many or fewer may be left out.
  Null otherwise.
- Cached at the edge for an hour when it would be the same answer next
  time: not when a page or the crediting lookup failed (both `truncated`
  with no `minRecords`), nor without its summary (R21).

### R6. Which species pass

A species passes when its row's `gbif_species_key` is among the answer's keys.

These never pass:

- A species with no `gbif_species_key`.
- An assessed species whose only link is to *part of* a Catalogue of Life
  species (about 3,900). GBIF files those records under the whole species,
  and a record there cannot be told from one of the species' other parts.
- A species GBIF has renumbered since the sync: the rows' keys are the sync's,
  the answer's are GBIF's of today.

The filter applies in both views (Species Assessed, Awaiting 1st Assessment)
and under a regional scope. It narrows the list the dashboard has loaded, and
with it the charts, the country map and the list. It does not narrow the
taxon picker's summary table, whose counts are precomputed.

### R7. At most 10,000 species

GBIF lists the species of one question most recorded first, a thousand to a
page, and stops at the 10,000th. The route reads no further: a place costs
GBIF at most eleven requests (one for a place of under a thousand species,
four for one of a few thousand), each tried twice, ended together at 40
seconds or when the reader's request ends. No count of the place's records
is asked for: nothing shows one. A
larger list is not asked for again in parts by rank: that was tried, and a
city cost a hundred requests or more.

The answer is `truncated`, and says what is missing, when:

- the place has more than 10,000 species (all ten pages full, and one more
  at the stop). The keys are its 10,000 most recorded, and `minRecords` is
  the fewest records among them: a species with as many or fewer may be
  left out (London at 50 km: 21; Rome: 1). Cities
  reach this even at 10 km. This answer is the same each time, and is
  cached;
- a request or the crediting lookup failed, or 40 seconds passed: what is
  held is the answer, with no `minRecords`. Not cached, at the edge or in
  the browser. The list says so beside its count, with "Try again": "Part
  of this place's answer did not load, so some species are not listed."

The list says the first beside its count: "Some species with 21 or fewer GBIF
records here are not listed" ("a single GBIF record" where the 10,000th has
one). If not even the first page comes, the place
fails (R8). The browser does not ask the route again by itself after a
failure of the route's. Crediting (R5) can merge two of GBIF's species into
one key, so the keys can number fewer than GBIF's species.

### R8. While it loads, and when it fails

- While the answer is on its way, the charts and the list show their spinners.
  No earlier place's answer stands in.
- A failed ask is made once more by itself before anything is said, "Try
  again" included, where a second ask could differ: a dropped connection or
  WDPA's boundary. Not after the route's own failure, nor for a site with no
  boundary.
- If it fails again, the charts and the list give way to one panel: "<name>
  could not be loaded", the reason with "so no species are shown", and
  three ways on: "Try again", "Leave the
  place" (the same taxon, everywhere) and, under Species Assessed, "Back to
  the map". No species pass the place meanwhile: the page is under its name,
  and the world's species there would read as the place's. The reasons: "The
  protected area's boundary could not be loaded from WDPA"; "WDPA has no
  boundary for this protected area, or it cannot be searched" (no polygon
  under that id, or a boundary GBIF cannot take); the route's own reason when
  it gives one; otherwise "The species recorded here could not be loaded".

## On screen

### R9. The place's name

- A protected area: `placeName`, else WDPA's name once loaded, else
  "Protected area at 24.995° S, 31.592° E". `placeName` is shown as written:
  it is not checked against WDPA's name.
- A circle with a name: "Within 10 km of Kirstenbosch". A change of radius
  keeps the name.
- A circle without: "Within 10 km of 33.988° S, 18.432° E".

The chip reads "Place: " and then the name.

### R10. The Place card

Under Species Assessed, the right half of Assessment text's row (below it
where the charts are one column). Under Awaiting 1st Assessment, after the
Source checklist card.

With no place set:

- A search box (R19). The results are the two searches of R19,
  each under its heading. Picking a protected area sets it as the place under
  WDPA's name; picking a place sets a circle of the radius that fits it, and no smaller than 5 km unless it is an address
  (`radiusForPlace`) under its name. A pair of coordinates typed in the box
  sets a 10 km circle there.
- "Use my location": a 10 km circle at the reader's position. If the browser refuses
  or cannot say, the card shows why and no place is set.
- "Pick on a map": opens the Place view (R11). Under Species Assessed only.

With a place set:

- The search box, naming the place (R9) until another is typed: a result
  picked there replaces the place, with no clearing first. And "Clear",
  which removes the place.
- A small map of where it is: the circle or the boundary on a street map
  that does not move, credited "© OpenStreetMap", shown once the shape is
  known (a protected area's when its boundary has loaded; none for a site
  across the date line). Under Species Assessed, pressing it opens the Place
  view on the place.
- For a circle, the radius chips. Picking one sets the same centre and name
  with that radius.
- No text under the map: the card is a filter like the others, and how
  many species the place holds is the header's and the list's to say (R15,
  R7). The place's own numbers are in the ⓘ.
- In the card's ⓘ, after how the records are counted: "Here, across all
  taxa: 7,742 species" and the three parts (R21), or with `minRecords`
  (R7), where no total is known, "Here, across all taxa: more than 10,000
  species. GBIF lists the 10,000 most recorded and no more, so some with 21
  or fewer GBIF records here are left out; a smaller place lists them all.
  Of the 9,971 listed (names the Red List treats as one are merged): …";
  when some of the
  species the other filters select have no `gbif_species_key`, or a count
  marked unlinked, "37 of the species the other filters select have no link
  to GBIF's records, so they cannot be matched to a place."; when the
  boundary was cut down, "This protected area was searched on a simplified
  boundary."
- How many of the species selected are recorded in the place is the
  header's and the list's to say, not the card's.
- "Map": opens the Place view on this place (R11). Under Species Assessed
  only. "Checklist": opens `/checklist` for this place; for a protected area
  it is shown once the boundary has loaded, and names the checklist `placeName`
  or else WDPA's name.

### R11. The Place view

"Place" is a fifth choice in Group by, after Specialist Group
(`layout=place`). It is a map in place of the summary table:

- The view opens as a search, not a map: a card in the column's width, as
  the other groupings' tables are, holding the search and the buttons "Use
  my location" and "Pick on a map". No heading and no introduction: the
  tab is its title.
  The map and its panel take its place once a place is picked or "Pick on a
  map" is pressed, and when the view opens on a place.
- With the map open, the choice is made in a panel beside it (above it on a
  narrow screen), not in a popup over it. The panel holds the search and, under it,
  what is picked, with one button that opens it. Nothing is picked at first:
  the panel says to search or click.
- The search is the Place card's (R19): one box, searched as it is typed
  (after a pause of 0.4 s). There is no Search button: Enter takes the first
  result (or, with none, asks the same words again), Down moves into the
  results and Up and Down through them,
  answered as protected areas and places; a pasted pair of coordinates is a
  point, on Enter.
- A protected area found by name on the landing, with no map open, opens
  its species at once: the name was the choice. With the map open, a
  protected area found by name is picked whole: the map frames it and
  draws its boundary, and the panel names it with "Species with GBIF records
  inside the boundary" and the button "Open species recorded here".
- A click on the map, a place found by name, coordinates or "near me" picks
  a circle around that point, drawn at once. The panel shows the point's
  name or "Circle around a point", its coordinates and elevation, the
  offered distances (also set by dragging the ring, which snaps to them) and
  the button "Open species within N km". Under it, "Protected areas at this
  point" lists each site WDPA places the point inside (once a site, however
  many of its parcels the point is in); pointing at one draws its boundary
  and pressing it picks that site whole in place of the circle.
- A click made at a zoom where the circle would be too small to see frames
  the circle. A click that takes the place of a picked protected area leaves
  "Back to <site name>" in the panel, which picks it again.
- "Clear" in the panel unpicks. A newer pick drops one still loading.
- The button opens All Species under Species Assessed in that place (R15),
  with no other filter, in one history entry.
- The basemaps and the overlays (protected areas, habitat, forest loss,
  ecoregions, sampling effort) are the species map's; with an overlay on, a
  click also opens its callout at the point.
- A place opened from the view is kept in the view's own address
  (`layout=place&place=`), so Back returns to the map on that place: framed,
  with its ring or boundary, picked in the panel. The basemap and the
  overlays start again.
- Opened with a place already set (the card's "Map"), the map frames it and
  draws its ring or boundary. Entering this way drops the taxon and every
  other filter.
- It has no species list, no category scope and no per-species records: the
  dashboard's list, category filter and species map do these.

The landing page is always Species Assessed, so the view is too.

### R12. What keeps and what clears the place

- Kept: a change of taxon made from the taxon picker, of view (Species
  Assessed, Awaiting 1st Assessment), of any other filter, and of regional
  scope. (With a filter on, the header shows the match count where the view
  tabs are, so the view changes by clearing filters or by address.)
- Kept too by "Clear all filters": the place is where the reader is (R15),
  not one of the filters.
- Cleared: the breadcrumb's ×, the card's "Clear", returning to
  a landing page (by a breadcrumb, Home, or deselecting the last taxon),
  switching Group by away from Place, and a jump from the search bar, which
  opens its result with no filters, this one included.

### R13. The old addresses

- `/nearby` redirects to `/?layout=place`, and so do `/near-me` and
  `/mapping`, by way of `/nearby`.
- With `lat`, `lng` and `r`, to `/?layout=place&place=<lat>,<lng>,<r>`: the
  point rounded and the radius snapped to the nearest on offer (10 km when
  absent). `scope=` and `near=` are dropped.
- "Species near a place" leaves the footer's More tools. The checklist page's
  link to the map points at the Place view.

### R14. Analytics

That the filter was used is recorded; where is not. A place can be where the
reader is standing.

- PostHog: `place` and `placeName`, and the `lat`, `lng`, `area` and `name`
  the checklist's address carries, are removed from every URL of every event: the
  page's, the referrer's, and a clicked link's.
- Sentry: query parameters whose name contains `place`, `lat`, `lng`, `area`,
  `geometry`, `geodistance` or `mapextent` are not collected. These cover the
  dashboard's address, the routes it asks, and the requests made on to GBIF
  and WDPA.

### R15. A place the reader is in

A taxon looked at in a place is in it, as one reached from Group by Country
is in a country, however the place was set: picked in the Place view, or
searched for in the Place card of a taxon already open (the fungi, then
Kruger: the page becomes the fungi in Kruger, with the other filters as they
were). The address says so with `origin=place` beside `place=`; it is implied
by a place with a taxon, so an address without it reads the same, and
`origin=place` with no place is dropped.

A taxon reached from another view (a country from Group by Country, a realm,
a Specialist Group's table) stays where it is: a place set from its Place
card is a filter there, with the chip "Place: <name>" and cleared by "Clear
all filters", and none of the rest of this section applies.

In a place the reader is in:

- The breadcrumb reads "Place / <name> × / <taxon>", with All species as a
  taxon like any other. "Place" and the name open the Place view on the place;
  × leaves it: the same taxon, everywhere.
- The header's title is the place ("Kruger National Park", "Within 10 km
  of Stellenbosch"), and the taxon is the line under it: "Mammals with GBIF
  records here · 7,742 species across all taxa" (the total left off for All
  species, whose own counts are beside it; "more than 10,000" at GBIF's
  stop). The taxon's photo stays.
- The header's view cards count the place: the view shown has the number of
  the taxon's species with GBIF records there, the other view has its number
  from the place's summary where the taxon is whole groups (R21), and none
  until it is the one shown otherwise. The taxon's shares (% of described, % need
  updating) are not shown: they are the taxon's everywhere.
- With another filter on, the header's count reads "12 of 40 assessed with
  GBIF records here": 40 the taxon's species with records in the place.
- The taxon picker's table is captioned "Counts in this table are worldwide,
  not the place's." (R6: it is not narrowed).
- There is no Place chip (the breadcrumb says it).
- A species' map has a line above it naming the place beside a dash of its
  outline, with the species' records there: "Kruger National Park · 450 GBIF
  records here".
- "Clear all filters" keeps it. The All Species row of the taxon picker opens
  All species in the place; from All species, it opens the Place view.
- The Place card's "Clear" leaves the place.
- Home returns to the Place view.

### R16. Records in the place, in the list

With a place set and answered:

- The list has a column "GBIF here" before the GBIF total, which is then
  headed "GBIF all" (in the wide list: "Here" and "Total" under "GBIF
  records"). It is the species' GBIF records in the place, abbreviated as the
  total is, with the exact number in its title. It is of records with
  coordinates whichever of All records and Georeferenced the total shows.
- It sorts (`sort=placeGbif`), and it is the list's order when none is
  chosen (but under a text search, whose best match leads), most records
  first, in both views: the species best evidenced in
  the place lead, and one known there from a single record comes last.
- The Year Described card (Awaiting 1st Assessment) counts only the place's
  species, as the cards beside it do.

### R17. What a record is taken to mean

A record says the species was reported in the place. The card, the chip and
the header say "has GBIF records here" and never that a species occurs,
lives or is present there, and no wording treats a species without records
as absent. The card's ⓘ says what is counted: records with coordinates that
GBIF flags no geospatial issue on, of every kind and any date (observations,
specimens, DNA samples, and animals and plants in zoos and gardens), and that
one record is enough to list a species.

Every kind of record counts, as in the dashboard's GBIF totals, so the two
numbers beside each other in the list are of the same records. GBIF has no
dependable mark for a captive or cultivated individual: a zoo's animals and a
botanic garden's plants are listed in the place they are kept.

The species map's stricter coordinate checks (centroids, institutions, sea,
urban areas) are made on records one by one and cannot be asked of GBIF's
count of species in a place; they are not applied here.

### R18. A species' map, in a place

With a place set, a species opened from the list has its map on the place:

- The first records loaded are the species' records in the box the place
  fits in (a circle's square; a protected area's bounding box), up to the
  usual sample of 300, in place of a sample of its whole range. Records
  without coordinates are not loaded.
- The map opens framed on that box, with the place outlined (a dashed ring
  or boundary). Records in the box but outside the outline are loaded too.
- The rest of the range is there as the all-records dots, and loads as ever
  with "Load more in view" once the map is zoomed out.
- A protected area's box is known once its boundary has loaded; a species
  opened before then has the usual sample.
- A protected area across the date line has no one box: its species open on
  the usual sample.
- The full-page species map (`/mapping/<key>`) has no place.

### R19. Two searches

The card and the Place view search for a place in two ways at once, each
its own request, shown under its own heading:

- **Protected areas** (WDPA, by name). Sites whose name or English name
  contains what was typed, ignoring case, hyphens, accents on vowels and a
  mark on one consonant ("Galapagos" finds Galápagos, "Donana" Doñana,
  "Sumava" Šumava). A name with marks on two consonants is found when typed
  with them, or by its English name. One row a site, however many parcels it has: the English name,
  the designation and the country code as WDPA gives them ("Kruger National
  Park · National Park · ZAF"). A name that is exactly what was typed comes
  first, then names that start with it; among those a national designation
  before an international one, then the largest by reported area. At
  most 8 are listed. WDPA returns the 500 largest sites of a name; when there
  are more, the sites named exactly what was typed are asked for as well, so
  a small site is found by its whole name. A name with fewer than two plain
  consonants or digits (and one in another script: WDPA's names are in Latin
  letters) is searched only that way. WDPA knows a site by its official names: a park's name
  in another language finds nothing.
- **Places** (Photon): towns, addresses and other named places, as before.
  A place is always a circle, park or not.

Each heading says what picking under it gives ("species recorded inside the
boundary", "species recorded within a distance of the point"). A park the
protected areas list is not listed again as a place, and places that read
the same are listed once. A protected area's row ends with its size, which
tells two of one name apart. In the Place view's panel a site is named with
its designation where its name does not say it ("Galápagos (National
Park)").

Each says for itself that it is searching, that it found nothing, or that it
could not be reached, so one being down leaves the other working. Nothing is
searched for under two characters (three for protected areas).

The species map's own search and the checklist's are places only.

### R20. (Withdrawn) A place from the search bar

The dashboard's search bar has no row for places: a place is looked for in
Group by Place and in the Place card, as a country is in Group by Country.

### R21. The place by the lists

The answer (R5) carries a `summary`: for each of the lists' groups, how many
of the place's species are assessed, how many of those are threatened (CR,
EN, VU), and how many await a first assessment; and `listed`, how many of
the keys either list holds. Counted on the server in one query over the
global assessed and awaiting lists, by the same rule the browser applies (a
row with no link to GBIF's records matches no place). If it cannot be
counted the place still opens, without what follows, and the answer is not
cached.

- **The card's ⓘ** gives the total with the three parts: "Here, across all
  taxa: 7,742 species: 2,376 assessed (69 threatened), 5,095 awaiting a
  first assessment, 271 not in the lists." Not in the lists:
  species GBIF files records under that neither list counts, such as
  hybrids, species outside a group's checklist, and a few the Red List
  assesses under a narrower name (R6). A key both lists hold
  is counted in both, so in a large place the parts can pass the total by
  one or two.
- **The header's two views** both have a count where the taxon is whole
  groups (All species, Mammals, Invertebrates, Beetles): the view shown from
  its list, the other from the summary. A taxon cut within a group (an
  order, a family, a Specialist Group) has the other's count once it is
  shown, as before. Not under a regional scope, whose lists are others, nor
  on a phone, whose view tabs carry no counts in a place.
- **While a place is read** the list says so beside its count: "Reading
  GBIF's records of this place. This can take a few seconds."

### R22. The awaiting list of a place, by key

Without this, Awaiting 1st Assessment in a place loads the taxon's whole
awaiting list and narrows it in the browser: for All species that is every
group's file, to show Kruger's 5,095. The place's answer already says which
species those are, so only they are asked for.

**The request.** `POST /api/redlist/species` with a JSON body
`{ "taxon": "<id>", "keys": ["4QHKG", …] }`.

- `taxon`: any id the route's `taxon` parameter takes, required (a 400
  without); `all` is allowed here (the GET refuses it: its answer is too
  big). No region.
- `keys`: GBIF species keys, as the place's answer gives them (R5): a list
  of at most 10,000 (R7's stop), or a 400. A key that is not letters and
  digits, at most 12, is left out. The body is at most 200,000 characters
  (413). Keys reach SQL only as one bound value.
- The answer has the GET's shape, `{ species, total, truncated: false,
  tooLarge: false, neTotal: null }`, and holds only awaiting rows: those
  under the taxon whose GBIF key is one of `keys`. Each row is exactly the
  row the group's list file holds for that species, `taxon_id` included:
  its own group's display taxon, whatever taxon was asked.
- A key both lists hold (52 do) gives its awaiting row, as the filter did.
- An awaiting species with no GBIF key has no records anywhere, so it is in
  no place and in no answer.
- Not cached at the edge (a POST); the browser keeps it (below).

**How it is read** (`queryAwaitingByKeys`, apart from `querySpecies`: no
assessed rows, no count, no 400,000 cap). In two steps: the keys are found
in the GBIF overlay (`ne_gbif_by_col`, `ne.parquet` in memory), which gives
their species and groups; none found reads nothing more. Then only those
groups' files of `species/` are read, for those species, with the taxon's
own filter. Rows are built by the one function both queries use.

**In the browser.** Only where the reader is in the place (R15) and
Awaiting 1st Assessment is shown, with no regional scope. A place that is a
filter on another view's taxon narrows that taxon's whole list as before:
there the header and the # Described panel count the taxon.

- The list is kept in the species cache under the list's own address and
  the number of the place's answer (`…&category=NE&placeAnswer=7`). Each
  answer fetched has its own number, so a place asked again (after a
  failure, or an answer that was incomplete) never shows the rows of the
  answer before. The address holds no coordinates and is never fetched: it
  is a name, and the rows come from the POST (R14).
- Nothing is asked until the place's answer is in; a place that failed asks
  nothing (R8's panel shows); a place of no species has an empty list
  without a request.
- One request per list the view needs (one per sub-group where several are
  selected; none for a taxon when All species of that answer is held).
- The cache holds one answer's lists, the newest's: an earlier answer's go
  when a later one's arrive, and an earlier one's arriving late is not kept.
- A list request that fails shows the list's own "Failed to load", as a
  taxon's list does.
- Everything downstream reads the rows as before: the place filter (all
  pass), the charts, the list, the tree, the scatter, the header's count.
  The too-large prompt never shows: no place has more than 10,000 species.
- The # Described panel's own rows are still asked for by the taxon's
  address (it is not shown in a place).
- The header's fallback photo (a group that is not one clade) is the
  most-recorded species of the list shown; one picked from a place's list
  is not remembered for the taxon.

**What changes for the reader.** The awaiting list of a place opens with
one request for any taxon, All species and Invertebrates included. Measured
locally: Kruger sends its 7,742 keys (61 KB) and gets 5,095 rows; the most a
place can ask, 10,000 keys all awaiting, is 8.7 MB of rows (0.95 MB
compressed) in 0.2 s. On a Vercel preview, where the files are read from
R2: 1.5 s for a place of 4,085 keys (2,372 rows, 18 groups) and 2.4 s for
the most, on a warm server; on a cold one about 4 s to open the data and
6.5 s more the first time the groups' files are read. That first read was
34 s with DuckDB's default of a thread per core, the files read one after
another; the connection over R2 now has 16 threads (`getConn`), which every
query over R2 uses. In a place the country map's "of N total" and the scatter's axes
are the place's, where they were the taxon's. The card's ⓘ line "N of the
species the other filters select have no link to GBIF's records" no longer
shows under Awaiting in a place: the rows it counted are not loaded.

**Checked by.** Unit tests: the body's validation; the address; the cache
keeping one answer's lists; the POST and its failure. A test against the
local sync where there is one: for keys of two groups and three taxa
(`all`, a group, an order), the rows equal the group lists' rows for those
keys, field for field. In a browser, Kruger: All species 5,095, Mammals 4,
Invertebrates 3,231, each with one POST and no list file; Species Assessed
unchanged; the place cleared loads the taxon's list; a place as a filter on
a country's taxon loads the taxon's list and narrows it.

## Not in this change

- The species map's own nearby panel (right-click a record) and `/checklist`
  stay as they are.
- Places in the main search bar (R20).
- A count of a pick's species in the map's panel before it is opened: built
  and taken out. Without the species themselves it was not worth an ask of
  GBIF for every pick.
- A taxa table narrowed to the place.
- IUCN range maps as a second answer to which species are in a place.
- A cut-off by date ("since 1950", "since the assessment").
- Marking a species recorded in a country its assessment does not list.
- Both views' counts at once in a place for a taxon cut within a group (R21).
- A name index of protected areas built at sync, in place of asking WDPA as
  the reader types: its terms on redistribution are not checked.
