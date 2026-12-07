{#- Our taxon_group → iNaturalist's kingdom, for matching names within a kingdom.
    The one copy of the mapping: assessed, ne and name_index use it. -#}
{% macro inat_kingdom(taxon_group) -%}
CASE
    WHEN {{ taxon_group }} IN ('flowering_plants','gymnosperms','ferns_and_allies','mosses','green_algae','red_algae') THEN 'Plantae'
    WHEN {{ taxon_group }} = 'mushrooms' THEN 'Fungi'
    WHEN {{ taxon_group }} = 'brown_algae' THEN 'Chromista'
    WHEN {{ taxon_group }} = 'slime_moulds' THEN 'Protozoa'
    ELSE 'Animalia' END
{%- endmacro %}
