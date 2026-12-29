# Maximum-quality rendering

| Area | Current implementation |
|---|---|
| Mansion and L1 | Dimensioned marble/masonry relief, oak and cloth, sculpted hardware, sewn upholstery, porcelain, alpha-cut instanced planters, material-specific light scattering. |
| Auditorium | Radiused timber acoustic fins, shaped equipment handles and instanced faders; finite screen-area highlights preserve the existing live image/power state. |
| Manhattan | [Metric surfaces](nyc-metric-surfaces.md), shaped cornices and reveals, dielectric facade glazing, supported cast lids, beveled curb blocks, mapped folded grass, alpha-cut instanced trees and thin-leaf scattering. [City-wide design profiles](nyc-generated-building-profiles.md), [historical complete-owner design](nyc-regenerated-facade-ownership.md), [shaped roofs/NYH2](nyc-original-roof-design.md), [source landmarks](../public/nyc-landmarks/credits.json) and [LED installations](nyc-times-square.md). |
| Cars and people | Curved near body panels, wheels, optical lamps, glass and mirrors; modeled heads, footwear and articulated avatar details. Original routes, collision and party rig contracts remain; parked cars only, no drivable BMW. |
| Lighting | Weather-dependent mixed aerosol/molecular participating-air optics, directional HDRI diffuse convolution, contact-hardening sunlight and energy-balanced five-mip emission-aware bloom; protected-renderer fallback. Live L1–L5 desk/bedside lamps use distinct original per-room color temperatures, preserved authored photopic power, physically bounded native point falloff and the actual shade opening geometry. [Outdoor optics](nyc-wet-pavement.md), [directional depth](nyc-hdri-directional-depth.md), [cinematic rendering](nyc-cinematic-rendering.md). |
| Reflections | [Room-local probes](reflections.md), clipped live planar capture on eligible glass, wet surfaces and water, and evolving water normals. |
| Ray/path | Local native WebGPU progressive capture of resident scene geometry in [Photo mode](photo-mode.md), not a continuous path-traced game renderer. |

[Carnegie](nyc-carnegie-exterior.md) is a lossless actual model reconstructed from two individually verified static parts. [Grace](nyc-grace-source.md) retains its source compound and separately labelled original carved tower relief. These improvements do not replace canonical collisions or establish exact current façade imagery.

The unbaked active bedroom rigs retain two existing moving point sources, with
normalized angular opening/linen transmission and a conservative room boundary
for unshadowed direct light. Visible bulbs and thin linen follow the same
calibrated CCT, power and dimmer; the TV and cinema retain their non-blackbody
content response. This is not a survey or physically measured lumen output.
The sealed lift cabin light belongs to the protected cubemap bake and all
seven baked House channels keep their current calibration. No bake assets
or global room/city lighting were changed. Native photo ray/path captures use
the ordinary point-source CCT, not its raster-only shade angular approximation.

New desktop sessions request Ultra and Detail; saved selections and mobile recovery remain. The parcel foundation and paving no longer cover the mansion's coplanar floor or lift footprint; exterior levels and gate continuity are unchanged. Street/turf share the retained tile footprint index; planar plane picking reuses transformed bounds; tracing copies only active instances and budgets transferred textures. Graphics quality, local decorative crowds and photo capture are not shared game state.

Geographic footprints and validated measured roofs are unchanged. Façade, street and object detail is illustrative unless supported by mapped source data. Distant LOD, bounded resource residency and protected device modes remain; no claim of a measured 10× improvement, complete surveyed realism or physical hardware FPS.

## Checks

Run the native suite and production build; see [verification index](verification-index.md). Focused browser fixtures: `check-estate-materials.mjs`, `check-planar-reflection.mjs`, `check-volumetric-sun.mjs`, `check-optical-bloom.mjs` (including trace option), and `check-party-mesh.mjs`. Match real PC captures at the same view and quality; a software-only render or geometry assertion is not all-scene visual acceptance.
