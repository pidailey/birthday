# Manhattan spatial support and curb observations

The existing Manhattan data remains the structural authority. The public
geographic records, measured roofs, collision geometry, gate clipping and
Mansion path are unchanged by these changes. Details stay bounded by the
previous one-batch street geometry/three-draw limits and desktop/mobile
triangle caps. Nothing fetches a new provider or introduces a new route.

## Runtime
- `StreetSpace` uses the resident structure grid to test an exact swept
  horizontal disc, including narrow walls, mapped holes, protected estate
  geometry and existing optional reservations. `revision(tileId)` changes
  when structural neighbours arrive or retire so an old close-detail group
  can be revalidated instead of retaining a late conflict. Rebuild scheduling
  remains with the world owner. Vehicles retain their separate swept
  clearance checks.
- Optional ground overlays must fit one mapped surface polygon, avoiding
  footprint or path/road boundaries and even sub-grid enclosed holes. Their
  vertices, edge midpoints and triangle centres sample actual tessellated
  pavement; decline unsupported decals. Stable, exact query results use at
  most 4,096 footprint entries per resident tile and 4,096 sampled heights
  per detail-used surface geometry. A new resident structure token
  invalidates footprint admissions; neither cache quantizes points or
  retains evicted tile geometry. Curb sections use the actual road and
  walk support heights, including the midpoint, rather than the coarse
  terrain alone; the low bevel and narrow gutter avoid a floating ledge.
  Furniture overhangs receive a transformed box check across loaded tile
  boundaries. Trees stay at census locations; original square chamfered pits,
  subdued slab joints, leaves and cast-iron street details have metric scale
  and remain independently optional.
- `footstepSurface(tile,x,z)` (local metres) shares the mapped polygon
  indexes with street detail: sidewalks/paths, road, park, then generic bare
  ground. This is a sound-surface approximation, not a ground material
  inventory.
- The existing developer conflict markers and rejection counters remain.
  Each street-detail group additionally reports `surfaceClearance` with
  `footprintRejected`, `curbs`, `curbUnsupported`, `surveyedCurbs` and
  `surveyedFallbacks`. These are proposal/retry counts, not counts of
  visible intersections. Do not interpret a declined overlay or omitted
  inferred section as a removed street.

## Source-enriched alignment

`python scripts/prepare-curb-observations.py` derives the small checked-in
`src/nyc/curb-observations.json` from the existing [offline infrastructure
atlas](nyc-infrastructure-detail.md) and current immutable map packs. It
verifies each atlas pack and curb member digest before decoding. The source
is NYC OTI [planimetric curb](https://data.cityofnewyork.us/d/5xvt-8cbk)
via that atlas and its pinned 2024 edition; [NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse)
apply. No outside downloads or paid API are involved.

A chord is admitted only with a uniquely matched official sidewalk,
a single distinct source segment with no unrelated conflict/uncertainty
flags (the atlas access-unknown flag remains), orientation alignment
(cosine >= 0.995), full endpoint coverage and at most 30 cm of perpendicular
shift. It stores the source ID, exact centerline row/subsegment/side/chord
key and centimetre offsets. Only a local visual curb is aligned: no
actual curb height, ADA suitability, grade, surveyed route, or accessibility
claim is inferred. A hash of ordered centerline rows disables hints on
changed geometry. At runtime a supported curb requires both actual emitted
road/walk samples and a complete structural exclusion check. If an observed
line does not fit the inferred game pavement, retain the eligible inferred
curb instead; if neither fits, omit the decorative curb.

The compiler produced 3,493 strict matches across 38 tiles, 84,621 bytes,
SHA-256 `4eb6cd4463f3154432b9eb990a2099ffdee9732434b09a4e6c096391d4d76065`.
These are eligible alignments, not 3,493 displayed objects. No source-qualified
alignment exists for tile 7,4, so the Mansion block is not portrayed as a
surveyed curb reconstruction.

## Focused evidence and limits

`node --experimental-strip-types --test tests/nyc-spatial-support.test.mjs`
checks late neighbour revisions, a thin wall between motion waypoints, gate
exclusion, a contained sub-grid hole, interpolation support, stale source
fallback and actual resident details from the shipped map. The three actual
tile groups 7,4 / 11,2 / 10,0 jointly emitted 859 curb sections, 29
source-aligned sections and 31 repair patches; 754 combined rejected/fallback
attempts were counted (including exact rejections previously filtered by
a separate sampled pass). No source tuples changed. Actual generated groups stayed
within the pre-existing draw/triangle caps. Existing Charles Street movement,
repeated seam crossings, original geometry, furniture placement and material
field checks retain their tests.

This is not a comprehensive survey of visible conflicts or native GPU
performance. Existing citywide source screening still reports 479 overlapping
volume-pair candidates awaiting survey classification, and legitimate party
walls, building parts and grade separations remain intact. Unloaded survey
geometry cannot be checked by the resident runtime grid; neighbour
revalidation reduces rather than certifies away all such uncertainty. Actual
crossing/curb-ramp grades and traffic-light phases are not inferred from
these observations; no new accessibility route is asserted. The source
reference video showed slender granite curbs, squared tree pits, subdued
concrete joints and irregular worn asphalt; those physical cues inspired
original details, not the reference game's assets.
