# Maximum-quality rendering

| Area | Current implementation |
|---|---|
| Mansion and L1 | Dimensioned marble/masonry relief, oak and cloth, sculpted hardware, sewn upholstery, porcelain, alpha-cut instanced planters, material-specific light scattering. |
| Auditorium | Radiused timber acoustic fins, shaped equipment handles and instanced faders; finite screen-area highlights preserve the existing live image/power state. |
| Manhattan | [Metric surfaces](nyc-metric-surfaces.md), shaped cornices and reveals, dielectric facade glazing, supported cast lids, beveled curb blocks, mapped folded grass, alpha-cut instanced trees and thin-leaf scattering. |
| Cars and people | Curved near body panels, wheels, optical lamps, glass and mirrors; modeled heads, footwear and articulated avatar details. Original routes, collision and party rig contracts remain. |
| Lighting | Bounded participating-air integration, contact-hardening sunlight, emission-aware bloom; protected-renderer fallback. |
| Reflections | [Room-local probes](reflections.md), clipped live planar capture on eligible glass, wet surfaces and water, and evolving water normals. |
| Ray/path | Local native WebGPU progressive capture of resident scene geometry in [Photo mode](photo-mode.md), not a continuous path-traced game renderer. |

New desktop sessions request Ultra and Detail; saved selections and mobile recovery remain. The parcel foundation and paving no longer cover the mansion's coplanar floor or lift footprint; exterior levels and gate continuity are unchanged. Street/turf share the retained tile footprint index; planar plane picking reuses transformed bounds; tracing copies only active instances and budgets transferred textures. Graphics quality, local decorative crowds and photo capture are not shared game state.

Geographic footprints and validated measured roofs are unchanged. Façade, street and object detail is illustrative unless supported by mapped source data. Distant LOD, bounded resource residency and protected device modes remain; no claim of a measured 10× improvement, complete surveyed realism or physical hardware FPS.

## Checks

Run the native suite and production build; see [verification index](verification-index.md). Focused browser fixtures: `check-estate-materials.mjs`, `check-planar-reflection.mjs`, `check-volumetric-sun.mjs`, `check-optical-bloom.mjs` (including trace option), and `check-party-mesh.mjs`. Match real PC captures at the same view and quality; a software-only render or geometry assertion is not all-scene visual acceptance.
