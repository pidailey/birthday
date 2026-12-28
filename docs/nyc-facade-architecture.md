# Manhattan near-façade architecture review

> The near-relief and lit storefront path is the canonical street-level visual path; four- and twelve-band limits describe its bounded detail. The previously separate [complete full-height façade ownership](nyc-regenerated-facade-ownership.md) is historical. Original profiles and individually admitted source models retain their source precedence.

## Qualified vertical continuation (full desktop near detail)

The four original bands, all street-level openings, ornaments and geometry
budgets below remain the core path. After that complete work, the nearest
full-desktop detail path may extend an already accepted four-band frontage
through additional complete rows. It uses only a qualified administrative
floor-count hint whose exact metric floor spacing agrees with the mapped
height and original plan without clamping; the existing recipe's band count
and a twelve-band limit both apply. Unknown or inconsistent counts never
create extra rows. Compact/mobile, coarse and Performance remain unchanged.

The additional geometry reuses the same walls, aperture shells, inset glass,
framing, stone sills and architectural material batches. It is original
procedural geometry on measured footprint/height, not surveyed elevation,
window position, tenant or full physical interior. Full-height completion is
possible for qualified smaller blocks; tall buildings still use their
existing mapped massing and atlas above the admitted detail. A separate
96-cell/12,000-triangle cap per full-detail tile and atomic whole-row
admission protect the original frontage and its ornament budget. It does not
affect map/collision, city streaming, new assets or actual model admission.

Historical tests and browser evidence below describe the earlier four-band
release. The vertical regression separately checks byte-exact original mesh
prefixes, real height-bounded new aperture depth, compact/unknown fallback,
source-qualified West Village rows and the independent budget.


> Retained isolated façade review and original evidence. The current geometry and optical additions are described in [metric surfaces](nyc-metric-surfaces.md).

Isolated task `nyc-architectural-facade-pbr`, base `827e850bfaccb6c4fd9e2ed23842f40ce4331a7b`. Only `src/nyc/near-facade.ts`, the new `src/nyc/facade-architecture/` module and evidence, `tests/nyc-facade-architecture.test.mjs` and this note are changed. All 27 assigned read pins matched their immutable Git blobs/trees, including both data directory trees and their descendants. Primary integration and all shared street, pavement, tree, sky, weather, material, source-map, roof and gate code remain separate.

## Original architecture; measured geography unchanged

Existing mapped footprint/height/administrative identities, qualified sidecar recipe shape, three survey-supported roofs and the existing estate seam are retained. The near-relief renderer assigns **illustrative** prewar brick, prewar stone, postwar masonry, curtain-wall or unknown-year families from the existing deterministic material choice and recorded year. A qualified administrative profile informs plausible layout, not the identity of an entrance, tenant, occupancy or surveyed window. Invalid/unqualified sidecar edges fail closed to the original fallback; source data is never mutated. Sources and limits remain [NYC exterior](nyc-exterior.md), [façade typology](nyc-facade-typology.md), [sidecar contract](nyc-building-detail-runtime.md), [Manhattan detail study](nyc-manhattan-building-detail.md) and [local inventory/texture credits](../public/nyc-data/credits.json). No new external assets, live data, trademarks or real tenant names; the original CC0 brick color/normal/roughness maps and existing stone, metal, glazing and recess materials are reused.

The desktop near geometry varies wall tint, panel weathering, frame width, recess depth, sill/lintel profile, banding and selected understated cornice/pilaster/spandrel details by family. Unbranded shopfront inner returns and restrained frame depth are illustrative, not a transparent invented room reconstruction. Existing shallow fire escapes remain; select qualified newer residential/mixed fronts receive bounded illustrative rail balconies, and selected qualified industrial/utility/commercial fronts may receive vents. The base mesh, collision, roof and placement are unchanged. Every desktop relief primitive is clipped to the along-edge and measured vertical extent; max outward decorative depth 0.95 m. No new floor or unsupported roof is introduced. The original maximum of four represented bands remains.

## Performance and reproducibility

The new relief is generated only in the existing near facade path, after the complete primary frontage cells. It reuses the same nine material batches and all existing textures; no newer material pipeline or texture upload. Desktop radius 58 m, 14 edges, 240 cells and 52,000 triangles per tile; mobile radius 32 m, 6 edges, 74 cells and 17,000 triangles unchanged. At most 360 extra box candidates/3,600 supplemental triangles per desktop tile, subject to the original hard triangle cap; the whole edge is atomic on overflow. Mobile never queues additional geometry and Performance still bypasses the near facade entirely via the unchanged world ownership.

Measured on 12 real positions (Charles Street plus eight nearby offsets and three Midtown points), using actual decoded mapped tiles and verified sidecar records, with the same deterministic material fixture before and after:

| Counter (sum of 12 desktop samples, not simultaneous residency) | Before | After |
|---|---:|---:|
| Cells | 2,328 | 2,328 |
| Edges | 130 | 130 |
| Qualified recipe edges | 80 | 80 |
| Triangle count | 281,122 | 311,670 |
| Geometry attribute bytes (position, normal, UV, color) | 37,108,104 | 41,140,440 |
| Non-empty material draw batches | 93 | 93 |

Max sampled after geometry 33,172 triangles of 52,000; max per-view increase 3,368. Desktop geometry rises 10.87% across the sample without a draw batch increase. All twelve mobile samples have byte-identical position/normal/UV/color and the same topology, verified by SHA-256. The samples are not VRAM or FPS measurements, and this increase is a deliberate high-tier geometry cost. The maximum new attribute allocation from the supplemental-box cap is 475,200 bytes per tile; actual added allocations include any changed baseline ornaments. All tested qualified edge counts and base cells remain identical. No physical GPU performance claim.

Reproduce focused source-backed tests with:
```sh
node --experimental-strip-types --test tests/nyc-facade-architecture.test.mjs tests/nyc-realism.test.mjs tests/nyc-detail-sidecars.test.mjs
npm test
npm run build -- --base=./
git diff --check
```
Four new facade tests cover deterministic family plans, unknown and invalid recipes, qualified fallback, both ring windings, finite unit normals, measured vertical and shallow horizontal bound, real tile caps and zero mobile supplement. Existing sidecar validator covers all 334 tiles. Full suite: 690 passed, zero failures; production TypeScript/Vite build passed. Existing bundle chunk-size warning is unchanged.

The 24 paired geometry observations (12 positions × desktop/mobile) are in `src/nyc/facade-architecture/evidence/measurements.json`. They reproduced exactly from both checkout paths using `node --experimental-strip-types src/nyc/facade-architecture/evidence/compare-geometry.mjs BASE_CHECKOUT CANDIDATE_CHECKOUT` with their locked Three.js installation. No benchmark code enters the production bundle. Exact source-only payload audit: baseline 156 files, 17,033,942 bytes; candidate 156 files, 17,038,862 bytes (+4,920; 0.029%); source code and evidence remain outside public data.

## Browser review (loopback Chromium WebGL2)

Both immutable builds rendered on Chromium 158.0.8127.0 / ANGLE Vulkan SwiftShader (software, not hardware GPU), authentic current seamless route with isolated synthetic verification state, external requests blocked. The actual original Mansion glass view at room pose (18, 1.6, 27.64), 640×360, had 639/230,400 differing pixels (mean absolute channel error 0.001/255). At the identical city gate position (3782.913457, 2263.929467), heading yaw 0.211093, pitch 0, Clear/Detail, both builds loaded 16 tiles, 168 facade cells and four qualified recipe edges, with 164 draws. Whole scene triangles: 523,834 → 526,712 (+2,878). Matching glass-facing city pictures had mean absolute channel error 0.212/255; visible Mansion architecture and through-glass geography are preserved. Software startup timings are not physical frame-rate evidence.

### Concurrent primary work

During the lease, target main advanced once from the exact pinned base to `adeff48ada41b0ff1fd0a96aaf03ef95b9ea1db6` (tree `02667ef7d021642572b926e52b92368de888e1c6`, direct parent the pinned base). The complete recursive old/new tree comparison found 14 changed leaf paths: `src/nyc/{cumulus-sky,pavement-field,pavement,sky,solar,street-detail,street-surface-detail,street-surface-index,tree-appearance,tree-detail,weather}.ts` and `tests/{nyc-cumulus,nyc-street-surface,nyc-tree-appearance}.test.mjs`. None overlaps any allowed write or any pinned read path/tree descendant; all 27 hashes still match. The claim branch remains an exact child of its immutable base; primary must independently repeat the proof and run tests/build/browser on the combined current-main integration. No shared code was changed to absorb primary work.

The following historical results used the [two-page probe from the previous build](https://github.com/pidailey/the-gng-house/blob/47506b385a0c0209f14bef35b9e0da08443c37ab/src/nyc/facade-architecture/evidence/browser-review.py). For the current single scene, use [the browser harness](../scripts/engine-qa/bench.py).

The successful desktop candidate relative-input route completed all nine checks: physical forward gate navigation, genuine Detail rendering, measured street heading at unchanged position, restored heading, Clear→Overcast, Performance, physical reverse crossing back to the Mansion and zero page errors. Returned pose `(18.00046, 1.6, 27.15)` matches the same gate seam as baseline `(18, 1.6, 27.15)`. Performance on both matched gate views had zero near-detail tiles, seven resident tiles, 83 draws and 232,414 triangles. The baseline full route and separate street view also completed.

The paired 640×360 Clear/Detail street frames were taken from exactly the same mapped position and level pitch, yaw separated by only 0.001615 radians (0.093°) because the headless input granularity is finite. Both have 168 near cells, four qualified edges, 16 resident tiles, two CC0 brick sources and a 592,082-byte sidecar cache. Whole-scene visible triangles were 587,650→591,540, draws 159→160; slight heading-dependent culling can change whole-scene draw counts, while the matched geometry sample preserves the same nine-batch cap. Street images intentionally differ in the new facade relief, panel tint and window details; small heading/time variation also affects pixels. The compact [actual browser comparison contact sheet](../src/nyc/facade-architecture/evidence/browser-comparison.jpg) preserves the six captured 640×360 frames at original scale (JPEG only for the contact sheet). Original PNG hashes, camera poses and measured comparisons are recorded in the evidence JSON; no render mockup or synthesized screenshot.

Mobile-emulated Chromium (480×360, touch enabled) also completed all seven checks: actual forward and reverse gate crossings, Detail and Performance rendering, Clear→Overcast, actual CDP touch drag on the walk stick (0.70 m displacement), zero page errors. Detail: nine resident tiles, one detail tile, 60 facade cells, 107 draws, 292,978 whole-scene triangles. Performance: five resident tiles, zero detail tiles/cells, 71 draws, 201,645 triangles. The held return key advanced the player inside the newly loaded Mansion before the final camera sample; the actual crossing and return-to-Mansion page were verified. [Actual mobile Detail frame](../src/nyc/facade-architecture/evidence/mobile-detail.png). This is software mobile emulation, not a physical phone or native WebGPU result.

Machine-readable [browser evidence](../src/nyc/facade-architecture/evidence/browser-evidence.json) contains actual stage states, original PNG hashes, matched-pose comparisons and unsuccessful attempts explicitly labelled. The final integration branch changes only the approved paths and retains the exact original base; no live deployment or target main write.
