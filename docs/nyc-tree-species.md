# NYC close street-tree detail

The original Manhattan packs remain unchanged: 334 tiles, 62,427 historical
tree positions and recorded DBH (inches). The new close Detail geometry
uses authored, illustrative foliage families, not a current census of
tree survival, condition, crowns, height, or planting type. Auto and distant
trees retain their former geometry. No new map points, textures downloaded
at runtime, or network requests are introduced.

## Provenance

[NYC Open Data: 2015 Street Tree Census](https://data.cityofnewyork.us/Environment/2015-Street-Tree-Census-Tree-Data/uvpi-gqnh);
[NYC Open Data public policy](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html).
The bounded historical pilot in tile 7,4 used exact unique EPSG:32618
decimetre coordinates and DBH, using the original pack origin. The
[source query](https://data.cityofnewyork.us/resource/uvpi-gqnh.json?%24select=tree_id%2Clatitude%2Clongitude%2Ctree_dbh%2Cspc_common&%24where=boroname%3D%27Manhattan%27+AND+status%3D%27Alive%27+AND+latitude+between+40.73411381+and+40.73486877+AND+longitude+between+-74.00807103+and+-74.00737753&%24limit=100&%24order=tree_id+ASC) returned 12 rows, 1381 bytes,
SHA-256 `ba308cf034a54b6bfbb53eee3f6238b4261c0f87bbf5d5ec2411ba95437aa60e`,
observed 2026-12-27 UTC. Every source row matched one original packed triple.
No nearest-neighbour attribution or extrapolation was used.

| Source tree ID | Packed x,z,DBH | Historical species |
|---|---|---|
| 292059 | 2016,2224,8 | honeylocust |
| 292060 | 2063,2214,12 | Callery pear |
| 292058 | 1891,2250,10 | Callery pear |
| 302296 | 1860,1587,6 | willow oak |
| 302297 | 1799,1600,8 | willow oak |
| 302295 | 1997,1558,9 | Sophora |
| 302298 | 1737,1612,8 | willow oak |
| 292007 | 2059,2308,16 | ginkgo |
| 302294 | 2090,1539,8 | Sophora |
| 292006 | 2167,2285,21 | pin oak |
| 292061 | 2312,2163,16 | Callery pear |
| 292008 | 1821,2358,11 | Callery pear |

The remaining 62,415 original tree slots are illustrative, deterministic
family selections, not verified species identities. Close foliage shape
and all branch sizes are procedural even on the historical matches.
No third-party imagery is included.

## Runtime and validation

Detail mode reuses the two existing close-family material batches: woody
instancing and one indexed, alpha-tested foliage mesh. The exact stem
coordinates/DBH, ordinary medium and distant geometry, and mobile/desktop
limits remain unchanged. Near selection is capped at 8 desktop or 2 mobile
trees, with 132/54 cards per tree. The atlas is generated lazily only when
close Detail foliage is needed. A single explicit row reversal maps the
source's top-down cells to GPU UVs; ten manual, independently filtered
mipmap levels maintain transparent cell borders and prevent family bleed.
The shared texture chain is 699,052 bytes; distant sub-cell mip levels
are transparent. Atlas failure falls back to the existing ordinary trees,
not missing trees or new requests. Shared-material disposal is unchanged.

Four actual mapped tiles (7,4; 7,3; 8,4; 8,3) were compared with the prior
implementation in Auto and Detail on desktop and mobile: 16 samples,
all ordinary tree geometry, matrices/colors, draw counts and total
triangle counts unchanged. At gate focus: desktop 80,448 tree triangles
and six draws including 1,056 close cards; mobile 26,352 and five draws
including 108 close cards. Actual shader/atlas appearance and camera
movement still need representative browser QA in both render backends.

## Future pedestrian compatibility

This change does not modify the separately staged pedestrian runtime.
That runtime currently rejects non-instanced tree obstacle meshes,
which correctly fails closed but would disable NPC admission on a
Detail tile containing the new static card mesh. Before combining those
features, independently certify the actual indexed triangle geometry:
require identity transform, exact four vertices per card and six known
indices, finite positions, and at most 1,056 cards. Compute each card's
actual AABB; apply the current sidewalk support and height query, skip
only cards proven above actor height, otherwise retain conservative
exclusion bounds, padding and caps. Unknown layouts or support must
continue to fail closed. Revalidate the same 0.58m actor routes and
near/mobile limits; do not introduce invisible player collisions.
Actual low/unknown card AABBs requiring exclusion in four fixtures:
desktop 42,235,155,167; mobile 22,14,19,27 respectively. They cannot
simply be ignored on the assumption that all crowns are overhead.
