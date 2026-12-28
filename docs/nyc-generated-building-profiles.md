# City-wide generated building profiles

`cityBuildingProfileFromTile(building, tileDetail?)` supplies the same original architectural design to the façade and roof generators. Use it once per building part and reuse the result across all its edges. Only the matching object in the [validated tile sidecar](nyc-building-detail-runtime.md) supplies administrative use and optional floor count. If the sidecar is absent, unmatched or still loading, the mapped part **still gets a design**. Its use is null and its provenance is `geometry-only`. A guessed design family is not a guess to save as official use.

## What is measured and what is original

- Retain the existing decimetre base, height and every exterior/courtyard ring. The metric summary reports net area, exterior and total boundary length, hole count and dimensions along the longest exterior edge. A building's orientation relative to the map grid does not control how wide its façade is judged to be. Estimated heights stay explicitly estimated. The module does not change roads, collisions, skyline or data packs.
- An admitted source year places a design in an era; a missing year always stays unknown. A plausible administrative floor hint is preserved exactly. Otherwise a family-specific storey pitch is fit into the mapped height: every floor fits inside the building, even for tall towers and tiny service structures. It is a design grid, not a surveyed floor count.
- Fine original design follows the *depth and hierarchy* benchmark of the detailed references: an aperture has a recessed reveal, its own frame and sill; masonry uses a street-level course and a roof edge; curtain walls use a substantially different panel width, glazing fraction, frame, reveal and cap. The material slots reuse the game's [credited PBR sources](../public/nyc-data/textures/credits.json) where available. The limestone and metal design labels are not claims of a photographed stone/metal finish. No landmark texture, window layout, tenant, identifiable sign or unrelated third-party model is copied.
- Building identity seeds the palette consistently at every corner, visit and viewing distance. Two pieces of the same split building share this seed. Each footprint, era, type and height conditions its own assembly. Close detail must still fit the caller's actual clearance and data bounds.

## Integration and ownership

The profile is a **selector**, not a mesh, a source admission or a replacement for a verified model. Preserve a detailed actual or measured surface where the owning renderer has admitted it. A source roof/crown does not suppress original geometry on the unmatched lower façade. A partial photographic model on a shared footprint does not own its neighbour. It is the runtime loader's responsibility to stage large detail components and keep the existing appearance until the new geometry is ready.

| Verified administrative type | Example original design on real input |
|---|---|
| Residential, 11.7 m | Brown-brick rowhouse, deep sash, projected cornice |
| Mixed, 19 m | Recessed brown-brick mixed streetwall and sash |
| Office/commercial, 125.6 m | Glass curtain tower, finer unitized grid and metal cap |
| Industrial, 55.7 m | Red-brick loft, wider industrial lights and deeper reveals |
| Civic, 15.5 m | Limestone-like masonry, paired windows and frieze |
| Utility, 22.9 m | Red-brick service wall, louver rhythm and restrained roof edge |

These are examples of generated design decisions, not observations of those façades; see the reproducible census for exact input IDs. The measured/photographic landmark layers remain separate.

## Offline verification

```sh
node --experimental-strip-types --test tests/nyc-city-building-profiles.test.mjs
node --experimental-strip-types scripts/nyc-city-profile-census.mjs
```

The census checks pinned input Git blobs, sidecar SHA-256 values, all exact tuple fingerprints, unchanged source geometry, deterministic results and whole-height fit. On the pinned Manhattan snapshot it covers 334 tiles (279 with buildings), 45,168 parts and 45,167 unique mapped BINs. Of those parts, 33,002 have a qualified use and 12,166 receive morphology-only detail. It retains 31,771 admitted floor hints, 828 unknown years, 76 estimated heights and all 1,053 holes across 800 courtyard parts. Eleven design families and seven wall families occur. Nothing here claims 45,168 captured models, 1:1 reconstruction, target-GPU performance, street-level visual acceptance or coverage of a borough not present in the input.

Extremes matter for streaming. On this snapshot the tallest part is 472.4 m and has a 129-storey design grid. The largest *nominal* grid is 41,856 cells for BIN 1088961: 109 floors × 384 bay positions calculated with per-edge ceiling. This is not a triangle count, budget, or reason to discard that part. Stage emitted components in bounded work units and measure their actual geometry.
