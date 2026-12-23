# Place: species recorded at a place, as a dashboard filter

A place is a circle around a point or the boundary of a protected area. The
dashboard can narrow any species list to the species GBIF holds records of in
that place. It is a filter like any other, so it combines with the taxon, the
category, the assessment text and every other filter.

Example: Group by Place, search "Kruger National Park", press "Species in
Kruger National Park". All Species opens with the chip "Place: Kruger National
Park". Picking Amphibians and the category Endangered then lists the Endangered
amphibians recorded in the park.

Issue: #840.

## The place

### R1. Two kinds of place

- **A circle**: a centre and a radius. The radius is one of
  `NEARBY_RADII_KM` (1, 2, 5, 10, 25, 50, 100 km); the default is
  `NEARBY_RADIUS_DEFAULT` (10 km).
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
- A site id is letters, digits and underscores. A site whose id is anything
  else cannot be a place; its point is offered as a circle.
- `placeName=` is display only, at most 80 characters. It is written when the
  place came from a search result or a protected area.
- A `place=` that cannot be read (not three parts, a position off the globe, a
  radius not on offer, an empty site id) is no place: nothing is filtered and
  both parameters are dropped at the next write. `placeName=` alone is dropped.

Reason for the site id over the boundary itself: a boundary is up to 3,400
bytes of coordinates, and dashboard links are read and shared by people.

### R3. A protected area's boundary

The boundary is fetched from WDPA when the filter is applied: the sites at the
address's point (`parksAt`), each with a boundary prepared for GBIF
(`geometryForGbif`, at the fixed `PARK_BOUNDARY_OFFSET`).

- The place is the site with the address's id. Where a site has several
  parcels at the point, the one with the lowest parcel id.
- A site too detailed for GBIF is searched on a cut-down boundary that keeps
  the parcel the point is in. The card then says "Searched on a simplified
  boundary" (R10). The same address always gives the same boundary.
- WDPA is waited on for 20 seconds. If it cannot be reached, or no site at the
  point has the id, or its boundary cannot be prepared, the filter fails (R8).

### R4. One place at a time

Setting a place replaces the one before.

## The answer

### R5. What is asked

`GET /api/nearby-species` with the place (`lat`, `lng` and `radiusKm`, or
`geometry` and the point), `scope=all`, `limit=10000` and `keys=1`.

With `keys=1` (new) the route answers:

```json
{ "totalRecords": 1195439, "truncated": false, "keys": [["4QHKG", 812], ["6T8N2", 3]] }
```

- `keys`: each species key with its records in the place, most recorded first.
- GBIF counts records by Catalogue of Life species. A species' records go to
  the assessed species that counts that species whole (its *is* and *split
  into* links), or to the species awaiting assessment that counts it
  (`ownersOfSpeciesKeys`). A key nothing counts stays as itself.
- The species' own rows (names, categories) are not read: the browser holds
  them.
- Records counted: GBIF's with coordinates and without geospatial issues.
- `truncated`: the place holds more species than the limit, or a later page of
  the answer failed.
- Cached at the edge for an hour, unless a later page failed or the crediting
  lookup failed.

### R6. Which species pass

A species passes when its row's `gbif_species_key` is among the answer's keys.

These never pass:

- A species with no `gbif_species_key`.
- An assessed species whose only link is to *part of* a Catalogue of Life
  species (about 3,900). GBIF files those records under the whole species,
  and a record there cannot be told from one of the species' other parts.
- A species GBIF has renumbered since the sync. The keys are the sync's.

The filter applies in both views (Species Assessed, Awaiting 1st Assessment)
and under a regional scope. It narrows the list the dashboard has loaded, and
with it the charts, the country map and the list. It does not narrow the
taxon picker's summary table, whose counts are precomputed.

### R7. The limit

At most 10,000 species are returned: the most recorded. A place holding more
is `truncated`, and the card says so (R10).

### R8. While it loads, and when it fails

- While the answer is on its way, the charts and the list show their spinners.
  No earlier place's answer stands in.
- If it fails, nothing is filtered. The chip is struck through with the title
  "Not applied: the place could not be loaded", and the card shows the reason
  and "Try again", which asks again.

## On screen

### R9. The place's name

- A protected area: `placeName`, else WDPA's name once loaded, else
  "Protected area at 24.995° S, 31.592° E".
- A circle with a name: "Within 10 km of Kirstenbosch". A change of radius
  keeps the name.
- A circle without: "Within 10 km of 33.988° S, 18.432° E".

The chip reads "Place: " and then the name.

### R10. The Place card

Under Species Assessed, the right half of Assessment text's row (below it
where the charts are one column). Under Awaiting 1st Assessment, after the
Source checklist card.

With no place set:

- A search box and a Search button (Photon). Results list under the box.
  Picking a result sets the place: when the result is a park and WDPA has a
  site at its point, that site under WDPA's name (of several sites there, the
  one with the result's name, else the first WDPA returns);
  otherwise a circle of the radius that fits the result (`radiusForPlace`)
  under the result's name. A pair of coordinates typed in the box sets a 10 km
  circle there.
- "Near me": a 10 km circle at the reader's position. If the browser refuses
  or cannot say, the card shows why and no place is set.
- "Choose on a map": opens the Place view (R11). Under Species Assessed only.

With a place set:

- The name (R9), and "Clear", which removes the place.
- For a circle, the radius chips. Picking one sets the same centre and name
  with that radius.
- The count: "**412** of the 1,932 species selected have GBIF records here
  (21%) · 7,514 species recorded here in all". 1,932 is the species every
  other filter selects; 412 those that also pass this one; 7,514 the number of
  keys in the answer.
- When `truncated`: "This place holds more species than are counted: the
  10,000 most recorded."
- When the boundary was cut down: "Searched on a simplified boundary."
- "Map": opens the Place view on this place (R11). Under Species Assessed
  only. "Checklist": opens `/checklist` for this place.

### R11. The Place view

"Place" is a fifth choice in Group by, after Specialist Group
(`layout=place`). It is a map in place of the summary table:

- Place search, near me, clicking a point, the radius ring (drag to resize,
  snapping to the offered radii), the basemaps, and the overlays (protected
  areas, habitat, forest loss, ecoregions, sampling effort) with their
  callouts.
- A chosen point offers "Species within N km" and, for each protected area
  WDPA places it inside, "Species in <site name>", whichever overlays are on.
  Pressing one opens All Species under Species Assessed with that place as its
  only filter, in one history entry. Back returns to the map as it was: where
  it looked, the point and the radius (the basemap and overlays start again).
- Opened with a place already set (the card's "Map"), the map frames it and
  draws its ring or boundary. Entering this way drops the taxon and every
  other filter.
- It has no species list, no category scope and no per-species records: the
  dashboard's list, category filter and species map do these.

The landing page is always Species Assessed, so the view is too.

In development React runs a state change twice, so opening a place adds two
history entries there, as every navigation of the dashboard does; a deployed
build adds one.

### R12. What keeps and what clears the place

- Kept: a change of taxon made from the taxon picker or the list.s
  tree, of view (Species Assessed, Awaiting 1st Assessment), of any other
  filter, and of scope.
- Cleared: the chip's ×, the card's "Clear", "Clear all filters", returning to
  a landing page (by a breadcrumb, Home, or deselecting the last taxon),
  switching Group by away from Place, and a jump from the search bar, which
  opens its result with no filters, this one included.

Reason for keeping it across a taxon change, which resets every other filter:
a place is not a property of a taxon, and the first thing done with a place is
to pick a group in it.

### R13. The old addresses

- `/nearby` redirects to `/?layout=place`; `/near-me` and `/mapping`, which
  redirected to `/nearby`, follow it there.
- With `lat`, `lng` and `r`, to `/?layout=place&place=<lat>,<lng>,<r>`: the
  point rounded and the radius snapped to the nearest on offer (10 km when
  absent). `scope=` and `near=` are dropped.
- "Species near a place" leaves the footer's More tools. The checklist page's
  link to the map points at the Place view.

### R14. Analytics

That the filter was used is recorded; where is not. A place can be where the
reader is standing.

- PostHog: `place` and `placeName`, and the `lat`, `lng` and `area` the
  checklist's address carries, are removed from every URL of every event: the
  page's, the referrer's, and a clicked link's.
- Sentry: query parameters whose name contains `place`, `lat`, `lng`, `area`,
  `geometry`, `geodistance` or `mapextent` are not collected. These cover the
  dashboard's address, the routes it asks, and the requests made on to GBIF
  and WDPA.

## Not in this change

- The species map's own nearby panel (right-click a record) and `/checklist`
  stay as they are.
- Places in the main search bar.
- A column of records in the place, or sorting by it.
- A locator map inside the card.
- A taxa table narrowed to the place.
