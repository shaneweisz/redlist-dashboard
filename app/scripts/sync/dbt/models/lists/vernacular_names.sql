/**
 * taxonomy/vernacular-names.json: one common name per class, order, family and
 * genus name, for the taxonomy tree's labels ("Browse Adansonia (Baobabs)").
 *
 * Built from: common_names: iNaturalist's name for an order or family where it
 * has one (CoL's there are often odd: "Ziggies" for Sturnidae), else CoL's
 * display name above species rank.
 *
 * Shape: { "<lowercased scientific name>": "<common name>" }
 *
 * One name per scientific name, chosen in sources/common-names.ts. dbt keeps
 * the pairs as a table; the export step writes them as one JSON object.
 */

SELECT lower(scientific_name) AS key, name FROM {{ source('sources', 'common_names') }}
WHERE kind = 'display' AND (
  (source = 'col' AND rank IN ('class', 'order', 'family', 'genus'))
  OR (source = 'inat' AND rank IN ('order', 'family')))
QUALIFY row_number() OVER (PARTITION BY lower(scientific_name) ORDER BY source = 'inat' DESC) = 1
