# Original roof profiles within mapped envelopes

The Manhattan roof generator uses the existing mapped footprint, all courtyard
rings, base and maximum height together with a deterministic geometry-only
architectural profile. These are original plausible designs, **not surveyed
roofs, actual building models, or statements of individually observed
architecture**. It does not change roads, terrain, walking or collision. Unknown
height, invalid or very small roof polygons, known protected/actual model
owners and uncertain split parcels retain their existing roof representation.
The roof design source and a representative diagnostic are independently
reviewable; no new downloaded asset is required.

The installed planner has four upper-envelope choices: parapet and recessed
flat field, limited period-sensitive hipped roofs, shallow industrial sawtooth,
and setback roof cores. An earlier geometry-only census selected 43,154 mapped parts (41,630 parapets, 612 hips, 58 industrial sheds, 854 setbacks); later protected landmark additions reserve their exact source silhouettes instead of regenerating those parts. Existing measured, historical
source-derived, Merchant and Carnegie identities and protected fictional
House parcel clips remain excluded. A source-owner decision is explicit;
future actual asset admissions must also guard both resident and distant
identity. Empire State and Grace Church source silhouettes remain separately pinned.

At tile load, residentOriginalRoof selects the cap and records the wall
splice datum for the actual building object. The resident mesh replaces the
old cap and stops the lower wall/cornice at that datum. The original cornice
shape is retained directly below the splice. Near facade only reads an
installed-owner datum, never guesses a shorter cap before a complete resident
roof has been selected. It retains original lower row pitch and clips any
upper geometry at the splice. Separate roof wall/coping families are not
masked with the lower wall during facade ownership changes. The canonical resident façade and storefront carrier read originalRoofWallTop(b) after tile geometry has successfully been built. The real source
and model ownership gates remain unchanged.

## Far footprint data

Run node --experimental-strip-types scripts/build-nyc-building-overview.mjs
to rebuild NYH3 from the exact existing local source members and the same
geometry-only roof planner. The --check flag verifies every content-hashed pack
and index. Only 1,524 non-flat silhouette replacements use a compact extra
indexed cap with two exact Y levels and shared Float32 X/Z coordinates. Near
and far primary roof triangles match at GPU Float32 precision; parapet far
envelope remains the original full-height outline. All source rings, original
collision, atomic tile coverage, culling, fallback, retirement and the
separately registered Empire and Grace source silhouettes are preserved. The 15 NYH3 packs total 2,253,949 bytes compressed (183,834 bytes over NYH2); the same request count and individual pack limits remain. Exact building ID/year and source-ring direction metadata make the distant wall atlas use the resident material family and bay phase. Existing pack
byte/raw and index allocation limits remain enforced. The superseded NYH2 copies are no longer in the shipping inventory; original source map packs and repository history remain.

Exact entire-map regression checks retain all 45,168 parts, 279 owner tiles,
389,538 boundary points and courtyards; 21,734 added indexed shape vertices
represent 31,758 generated cap faces. Total far geometry is 1,109,197 triangles
and 22,696,742 typed-array bytes including the packed façade frame attribute (below 22 MiB); topology and vertex count are unchanged. Walls reuse the small resident atlas layers, roofs retain the existing source silhouette, and each visible tile uses at most two materials/draws. The transient startup skyline also carries a window atlas; on optional material prep failure the safe original coverage is retained. This is verified
source/geometry and loader lifecycle evidence, **not browser/device FPS or
current survey accuracy**.
