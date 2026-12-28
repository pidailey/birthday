# Wet Manhattan pavement

The active opaque road, walkway and driveway materials use the existing
Three.js standard-node PBR pipeline. Wet rain film and low-area puddles are
separate spatial responses. The existing 128 × 128 wet-height texture now
packs an independent coherent low-frequency basin mask in its spare alpha
channel; the three prior RGB channels and the dry material maps are unchanged.
This is an original visual approximation of worn pavement/urban drainage,
not a survey of puddle locations or elevations.

During the continuous weather transition, the absorptive damp film darkens
and lowers roughness first. Coherent shallow depressions fill as wetness
increases. Asphalt accepts more low-area pooling than sidewalks. Puddles
flatten detail normals toward the actual pavement geometry, using the shared
sky/environment reflection with dielectric specular response and, in High, the
selected eligible live planar capture; wet film
and puddles have separate roughness and darkening. The weather controller
passes continuous wetness and rainfall separately. It keeps base material
colour and roughness stable rather than darkening the whole pavement on the
CPU again. After rain, the ring perturbations stop immediately while the
existing weather clock gradually dries the spatial film and puddles.

The physically small, world-anchored ripple normals are analytic. They only
operate within 18 m of the camera, while raining and on pooled areas; no
new particle mesh or per-puddle geometry is introduced. High reflections share
one clipped live planar view across compatible fragments; Baked retains the
environment approximation. Protected devices keep their bounded fallback. Far/dry surfaces skip the ripple calculation.
Shared field textures are released when the final associated pavement
material is disposed, and weather uniforms are scoped to that world.

Puddles pool only on upward, nearly level surfaces. The original Mansion
core bounds and roof height exclude wet film and pooled effects on the
buried parcel slab under the glass residence. The same existing mapped
road/walk geometry supplies every affected fragment; no puddle meshes,
survey relocation, terrain edits, or collision changes. This does not
infer true building overhang shelter, subsurface drainage or all
surface elevations. The [planar policy](reflections.md) limits High to one
compatible visible plane with resident geometry; off-plane or unsupported
fragments retain the original environment-based response.

Focused deterministic tests evaluate dry/soaking/post-rain timing,
roof and slope exclusions, wet-world uniform ownership, dry and wet
roughness, and coherent wrapped basin coverage. With representative
constant porosity/fissure inputs, the authored field has about 22.6%
strongly pooled road samples and 7.9% walkway samples at full wetness;
this is a shader-field statistic, not measured rendered pixel coverage
or a surveyed area. At light wetness the film changes while pooling
remains sparse.

Run the full existing test suite/build and inspect actual game rainfall,
after-rain, dry and indoor views using the normal gameplay renderer. A
TypeScript/node-graph test and the production bundle do not establish
real-device GPU performance or graphical parity with the visual reference.
