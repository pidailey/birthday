# Flatiron Building: historical crown adaptation

This is a targeted approximate visual replacement of the roof/crown, not an exact contemporary building survey or an entire textured building. It keeps the original NYC building footprint, base, reported height, facade and collision data. The historical untextured source has markedly better roof geometry but does not provide actual windows or ornamental shaft textures. Existing near facade and its materials remain in service.

## Source and rights

- [TUM Chair of Geoinformatics, 3D City Model of New York City](https://www.asg.ed.tum.de/en/gis/projects/3d-city-model-of-new-york-city/), LoD2 glTF/KML export published in 2017 from NYC Open Data. TUM provides the datasets for free usage, with original NYC provider conditions applying; this is not a blanket CC0 declaration. [NYC Open Data public policy](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html) and [NYC.gov terms](https://www.nyc.gov/main/terms-of-use) apply. Original providers retain ownership. Credit: NYC building source / NYC Open Data and TUM Chair of Geoinformatics (Barbara Burger, Berit Cantzler, Christof Beil and project contributors).
- [Exact historical source model](https://www.3dcitydb.net/3dcitydb/fileadmin/public/3dwebclientprojects/NYC-Model-20170501/Building_gltf/Tiles/215/180/2189448/gml_MGQUIM1LPWELR0PCTUQ44KJ3FEQN115OCTZJ.gltf) (77,136 bytes, embedded geometry only) and [KML georeference](https://www.3dcitydb.net/3dcitydb/fileadmin/public/3dwebclientprojects/NYC-Model-20170501/Building_gltf/Tiles/215/180/Building_gltf_Tile_215_180_collada.kml) are retained offline. The game never loads or executes the glTF 1.0 shaders/resources.
- [NYC 2024 EAS](https://www.nyc.gov/assets/oer/downloads/pdf/e-des_documents/E-805_25DCP018M.pdf) describes the existing building at about 300.29 ft; the stored game height is 91.5 m. KML altitude is relative-to-ground; the original historic source max 94.4685 m does not establish the current absolute height.
- Current source identity is independently supported by the exact footprint shape, unique KML location, and mapped BIN 1016278 / block 851 lot 1, but a direct source BIN link is not embedded in the historical export.

## Explicit changes

- WGS84 local tangent projection and KML heading retained. Align actual ground centroids by −0.12904 m east and −0.92002 m in game-z with no scale or extra rotation. The ground comparison improves from approximately 93.4% to 99.65% IoU; residual is acknowledged.
- Select all 1,017 original crown triangles above raw source level 87.237 m. Rigid vertical translation −2.96853 m keeps 7.23 m of relative roof detail, while retaining the current game base 12.8 m and top 104.3 m. A 0.6 m original loft (65 triangles) joins the precise existing shaft ring to the source boundary; no arbitrary change to the authentic crown geometry.
- Only this exact pinned tile/tuple uses the adapted crown. The coarse facade finishes at the loft bottom; the old flat cap and original cornice are omitted only for this admitted owner. All other tile geometry, far residency, original collision and protected surveyed roof sidecars remain unchanged. Missing crypto, stale data or invalid structure uses the previous rendering.
- Original source and loft winding retained, separate existing shared stone and roof material proxies. No proprietary imagery or new runtime fetch.

## Reproduction

Offline: Python with NumPy, run `python scripts/nyc-flatiron-crown/prepare.py --check`. The importer reads only deterministic numeric source bytes and the existing compressed map member; verifies source/member and tuple hashes, topology and 64 intermediate loft sections. A deliberate approved change uses the same script without `--check`, then reviews the new source/pins and tests. Runtime: `node --experimental-strip-types --test tests/nyc-historical-crown.test.mjs tests/nyc-roof-patches.test.mjs`, then the full test suite and production build.

This is an improvement to a real landmark silhouette, not a claim of complete photorealistic NYC or current facade fidelity. Physical GPU evaluation is separate.
