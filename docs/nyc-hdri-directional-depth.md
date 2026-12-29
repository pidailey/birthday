# Manhattan HDRI sky and directional depth

## Actual implementation

The procedural moving sun/moon/cloud sky now blends the locally credited
Poly Haven pure-sky imagery into the **visible** upper sky. On supported native
WebGPU the fixed dome texture retains calibrated half-float radiance from the
existing HDRI; WebGL2 uses a fixed linear 8-bit texture derived from the
existing tone-mapped JPEG or the decoded HDRI if available. A bounded
upper-hemisphere radiance integration trims the captured sun peak and blends
its measured chromaticity only into the city diffuse fill. Opposing
cosine-weighted vertical receivers also derive a bounded, sun-aligned
horizontal irradiance gradient from the same capture. Uniform skies remain
neutral; brighter or differently colored sky sectors affect facing façades
without new lights, samplers or targets. The live sun
continues to own directional energy; the Mansion/fixture pipeline is not
given a second emitter. The captured solar area and live solar disk are
masked from the photo blend; the procedural horizon/cumulus stays visible,
twilight fades to the live dynamic sky and night retains moving celestial
detail. No extra scene capture, exposure filter or runtime download.
Existing local asset provenance is in `public/nyc-data/sky/credits.json`.

When the actual directional shadow map cannot run in pressure-reduced Auto,
Performance or mobile, a bounded **world-space** footprint projection
attenuates only the live sun on private city materials. It uses loaded,
estate-seam-corrected massing footprints and their heights, projects solid
prisms (including courtyard holes) on four terrain-relative receiver planes,
and unions overlapping footprints. One 128² RGBA texture has one guarded
sample per eligible city direct-light shader and costs 65,536 bytes; no
additional draw calls, render target, collision or procedural shadow surface.
The receiver window is 112 m square with edge fade, with capped 145 m
projection, 192 building parts and 4,096 input vertices. Quantized centers,
terrain heights, sun angles and residency avoid rebuilding every frame.
The actual shadow-map mode always disables the approximation prior to
submission. Valid source geometry, loading/visibility/daylight guards and
the old mobile/Apple safety policy remain. The custom Mansion is not used
as an opaque caster and its private materials do not sample this mask.

This is a conservative ground-plane/massing visibility approximation; it
cannot resolve survey roof relief, small cast objects, distant buildings
outside resident geometry, large terrain grade changes or exact penumbrae.
Four height slices interpolate approximate occlusion on façades; they are not
full 3D shadow maps. Preserve the actual cached directional shadows where
supported. Never interpret these approximations as live NYC illumination.

## Verified engineering evidence

Synthetic tests measure geometric projection direction/extent, height
receiver exclusion, courtyard openness, duplicate union, stable field
quantization/edges, caps, real map exclusion, texture lifetime, calibrated
radiance and source types. Actual Three node graph GLSL/WGSL code generation
uses an offline canvas-less fixture with explicitly unavailable optional GPU
features; this is not a native driver or physical phone performance result.

One local CPU fixture loaded nine existing source tiles around Charles
Street, including the estate-seam-corrected projected geometry. Full atlas
at 12.5 EDT used 29 building parts/179 vertices, at 15.3 EDT 30/187, at
18.75 EDT 43/293, zero cap omissions. The first cold CPU build took ~71 ms
(including cached shape preparation), subsequent midday/afternoon builds
~4.6–14 ms, later-day builds ~13–15 ms in this computer. Each field used
65,536 texture bytes. These are CPU fixture timings only; actual GPU frame
timing and reference-image quality remain browser QA and real-device work.
