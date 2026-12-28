# Manhattan cinematic rendering: six-technique pass

This pass retains the real Manhattan map, fictional glass Mansion parcel,
player collision, interaction and renderer. The supplied supplementary
reference demonstrates building up instanced geometry, physical surfaces,
HDR environment lighting, wet weather, low atmospheric mist and a restrained
filmic display transform. It is a rendering-technique reference, not a source
of game content, models, code or music. Normal Manhattan daylight remains the
default; existing Rain, After rain, Overcast and civil-clock presets exercise
the appropriate effects rather than raining or fogging every scene.

- **Geometry:** instanced fine-leaf folded sprays, richer branching, physically
  bounded and structure-checked tree crowns. Even under reduced Auto, the
  nearest desktop tile retains detailed street/vegetation and façade
  geometry; peripheral groups and true mobile remain capped.
- **PBR:** locally stored photo-based albedo, normalized relief, packed
  ambient occlusion/roughness and material-specific glazing. Source hashes,
  scale, authors and licences are documented in the asset receipt registries
  and [physical surfaces](nyc-pbr-surfaces.md).
- **Lighting:** real HDRI-based lighting and photo-derived sky, mixed with the
  existing weather/celestial sky. Cached real sun shadows on eligible desktop
  tiers; the bounded measured-massing projected directional attenuation
  complements the quality fallback, never stacked with a real shadow map. See [HDRI and directional depth](nyc-hdri-directional-depth.md). The photo sky reports decoded half-float HDR versus tone-bounded LDR fallback separately.
- **Wet surfaces:** coherent shallow film, stable basin puddles, flat
  reflectance normals, spatially bounded rainfall ripples and progressive
  drying, with protected building/interior and steep surfaces excluded. Compatible desktop Auto/Detail uses the existing bounded 880-streak precipitation budget even when distant detail is reduced; mobile/Performance keep their lower caps.
  Original exterior brick, stone, concrete and roof materials also retain
  their source maps while bounded, vertically elongated rain exposure adds
  nonuniform porous darkening and roughness response. Coarse pane masks keep
  masonry darkening off glass. Opaque original projected city rooms use
  a water/glass thin-film optical model with bounded parallel-slab displacement
  of their illustrative projection. This is not a real refracted scene or
  a survey of window interiors; dry material responses remain, signage and
  House interiors are unaffected, and no new scene pass, map or render
  target is allocated. See [wet paving](nyc-wet-pavement.md).
- **Atmosphere:** compatible desktop integrates 12 view-ray intervals over
  at most 96 m of participating air, using native solar shadow depth or the
  bounded massing fallback. Distant linear fog remains; sealed rooms retain
  their authored lighting. Protected/mobile/recovery paths use linear fog.
  The cached solar filter uses bounded contact-hardening penumbra samples.
  Native desktop exterior night air also integrates the actual current
  streetlamp cone, linear fixture color, scene candela and physical falloff
  for up to three nearest admitted active sources. Bounded Henyey–Greenstein
  forward scattering uses the existing air steps and transmittance: no
  billboard halo, global night fog, new light or render target. Protected,
  low, compatibility and all interior zones admit no practical air sources.
  Local spot volume shadows are not simulated; this is localized unshadowed
  participating air, not a second shadow map or universal bounced GI.
- **Grading:** bounded scene-linear weather-sensitive color response in the
  existing tone-mapping path before the SDR/HDR output transform. It is
  neutral in default daylight and inside the Mansion, and more cinematic in
  rain, mist or appropriate light. No extra color-grading pass or additional
  render target is required.

Users can select Manhattan Detail for maximum supported desktop geometry
and cached sun shadows. Auto now explicitly prioritises nearby appearance
over distant residency when pressure rises; actual renderer loss and protected
devices retain their recovery path. No measured hardware FPS guarantee is
implied by CPU/geometry tests or a software-browser capture.

Live diagnostic fields in Room.cityStats expose current sky/probe type,
rainfall, wetness, actual global shadow-map status, projected directional
field, distance fog and height-layer state, effective color grade, exposure
and actual post-effects mode. The existing QA driver offers matched cinematic
clear/overcast/rain captures and a bounded physical Mansion route. This is
actual game scene validation, not a substitute for native GPU and physical
phone QA.
