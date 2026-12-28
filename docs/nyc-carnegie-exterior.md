# Carnegie Mansion actual exterior

The exact Smithsonian Cooper Hewitt and 3D Systems 2014 exterior source is
released CC0 by the museum (official source and licence evidence in
public/nyc-landmarks/credits.json). The runtime GLB is the **lossless offline
Draco-decoded original**, retaining all 55 embedded JPEG byte streams and
source attributes, indices, node hierarchy, transforms, materials and texture
bindings. Original compressed SHA256 bcabb3a9ce2702d683acbaa6ec57b71f10d7becd4b6e2128218f1eb1beb53960;
runtime derivative 21,835,108 B, SHA256 61d08d274e128f679c72c9167ea125bbbf7cdd2ebc77daab711b680d857a6ef7.
The public runtime stores two contiguous 10,917,554-byte static binary parts,
`carnegie-exterior-part-01-294ffe76cbf7c9f9.bin` and
`carnegie-exterior-part-02-ff6695601da2a33e.bin`. Their byte ranges and full
SHA256 hashes are pinned in `src/nyc/landmarks/carnegie-identity.ts` and the
credits. The loader checks part length and SHA in order, reassembles one
bounded original GLB buffer and verifies its full hash before parsing. It
never requests a duplicate unsplit file. No geometry, texture or model
resampling is involved. Cancel/missing/invalid parts fail closed without
parsing a partial model. Reproduce from the exact verified lossless source:
`node --experimental-strip-types scripts/split-carnegie-model.mjs /path/to/verified-decoded.glb`.
Keep the original source/provenance offline; the unsplit derivative is not a
public runtime asset.
The direct decode comparison checks all 894 attribute buffers, all 203,807
triangle indices, 347,526 vertices and all original texture bytes. This is
actual publicly licensed source geometry and photo textures, not a generated
generic masonry facade. Texture sources have no surveyed normal/roughness map;
original materials and resolution are intentionally not fabricated or reduced.

Identity is exact tile 15,-7, part index 8, BIN1046980, original compressed
map member and source tuple hashes. Placement is explicitly approximate,
unit scale, anchored to historical street orientation, not a geodetic survey.
The model and attached Town House share one mapped BIN; the original decoded
tuple and collision remain canonical. The source wrapper has approved pose,
and the retained actual derived townhouse footprint receives complete
original shared facade architecture (all 16 edges and all original mapped
floors), the source-edge-phase masonry foundation, its original flat cap,
and 22 certified low masonry residual footprints. It is not a claim that
these generated adjoining walls are an actual individually surveyed facade.

## Residency, resource and collision ownership

Only the exact verified tile and player within 90m may start this asset;
it retires outside 150m or on tile/renderer loss. There is no global eager
download, no third-party calls, and no inferred API credentials. The self-
hosted immutable model parts, exact residual data and source member checksum are
verified before loading. Original fallback is visible during admission.
Native GLTFLoader decodes at most two embedded source images concurrently;
the candidate adds the complete original townhouse in staged CPU pages.
Its 55 full source texture mip chains require 286,736,560 RGBA8 bytes in the
conservative exact full-chain calculation, and largest source dimension
is 4,572 pixels. No silent 4096 downsample: devices unable to support that
full source dimension retain the original mapped fallback. This is texture
resource accounting, not a reported available hardware GPU memory value.

The detached candidate uploads one actual owned source texture per frame,
awaits GPU fences every four textures, compiles using the actual current
renderer and scene lighting at the exact world transform, then awaits a
final bounded queue/GL fence. On lost/changed renderer or failed admission,
the source model and residual candidate retire and the original fallback
remains or is restored. If a renderer reset occurs while this large asset owns a staged or active slot, it stays on the mapped fallback for that runtime session rather than blindly reloading after driver recovery. Candidate owns only actual source textures, mesh
materials, images and geometry; the regenerated townhouse borrows shared
city materials and retires only its owned geometry.

At the synchronous commit, the exact original combined-BIN visual carrier
(coarse wall/cornice/flat cap and legacy near detail) is hidden, any competing
regenerated owner withdrawn, and both actual building and original-compatible
townhouse/residual mounted together. The exact mapped full collision stays;
53 certified source-derived extra lower-surface obstruction pieces are
published only during that visible owner state, with bounded spatial queries
for movement, swept disks and parked vehicle boxes. If current player,
pedestrian or vehicle overlaps an impending obstruction, publication waits.
Existing public sidewalk/road clearance and original geometry remain
unchanged. On retirement, clear only these optional obstructions and restore
the original visual family.

The local test verifies actual native Three loader, original source byte
parity, complete townhouse and residual construction, exact ownership and
collision queries, and staged upload/fence sequencing using a controlled
renderer fixture. This does not prove real browser/device performance,
actual GPU driver behaviour or visual gameplay verification. Actual deployed
browser and flagship-device tests remain required.
