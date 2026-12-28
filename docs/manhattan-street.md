# Manhattan street rendering

The glass house and exterior still share one camera, collision path and geographic frame. No network services are required for these additions. The original [data inventory](../public/nyc-data/credits.json) and [measured roof matching](nyc-roof-runtime-integration.md) still apply.

## Runtime

- Before two successful submissions and renderer readiness, load the mapped base and collision. Auto formerly shut off façade recipes when frame pressure or Low graphics selected a reduced budget. It now retains the close renderer and limits residence and rebuilds. The detail selector uses the projected size of nearby bounds, facing, proximity and retention. A crossing can keep all four immediate tiles. Rebuild at most one per streaming tick. Performance still opts out of close geometry. Mobile has lower caps.
- A 16 m grid indexes structures across resident tiles. Swept frontage boxes limit projecting relief. Circular reservations protect doorways, trunks and street furniture, and the estate and approach are excluded. Rain tests the core and loaded footprint roofs. Ground detail samples the actual pavement triangles. The padded parking, four wheel-contact and swept player collision tests still apply.
- The streamed city has its own materials. Shader setup uses scene ancestry so streets below the estate floor and those inside the coordinates of detached rooms still get outdoor sky and sun. Keep the surveyed city shadow field and sky tint on eligible materials. Skip room probes and cinema light on city meshes. For visual verification use the parked vehicle view at X 57, Z 65, yaw −1.22 and the Christopher Street tile seam.
- Preserve the fixed Charles Street parking sectors. Other blocks use an 8 m arrival grid when first enriched and keep all resident positions on later camera motion. The six vehicle draws include a soft contact patch sampled on a 5 × 5 grid inside each approved bay. Missing asphalt or a discrepancy above 35 mm from the wheel plane omits just the patch. Chrome and lenses share their glossy batch. Lamps and bumpers sit outside the body caps within the tested envelope.
- The aperture shader samples two illustrated layers in a shared atlas with angle-dependent parallax. Ground-floor treatments use eligible administrative recipes and named street proximity. Shop identities, window treatments and furnishings are invented. This does not identify actual tenants or reproduce building interiors.
- The tree census informs silhouette and colour groups. Branches, autumn foliage and litter are illustrative. The animated pedestrian pool has limits of 12 desktop and 5 mobile, further reduced in rain, at night and under pressure. People follow short clear stretches of pavement, yield to the player and remain local visual actors. They never acquire collision authority or multiplayer state. There is no road-crossing AI or moving traffic. The tyre pass is synthetic ambient audio.
- Daylight defaults to Partly cloudy. The previous local clock remains selectable. Solar and wetness transitions also feed linear estate fog, illumination, reflections, wind, rain and outdoor sound. Existing accessibility, graphics controls and room audio remain in control.

## Shared work

[Surface height](../src/nyc/surface-height.ts) builds a triangle index on first use. Parking, pavement and footway routing reuse it for the same geometry. Position or index replacement and version updates invalidate it for the next acquisition. Finish edits and set `needsUpdate` before acquiring a sampler. Street dressing additionally caches at most 4,096 exact point samples per sampler. Weak keys allow eviction with the tile.

[Detail scheduling](../src/nyc/detail-priority.ts) uses the combined bounds of actual building footprints to skip distant scans. It passes the selected priority straight to the rebuild queue. Never assume every footprint fits inside the nominal tile. [Height regressions](../tests/nyc-surface-height.test.mjs) and [scheduler checks](../tests/nyc-detail-scheduling.test.mjs) cover both paths.

## Restoring a street save

For a valid street save, renderer startup now warms the saved tile’s compressed range in the existing pack cache. Only the normal streaming path creates the mesh. The player must still pass the terrain, footprint and vehicle checks. Street validation has a separate progress stage under the same absolute startup deadline. The world’s 25 second timeout allows a 12 second range request to finish.

If a street restore falls back to the house, an idle autosave or page close preserves the saved street coordinates, floor and yaw. Door and light state can still update. After a save observes movement more than 10 cm from the fallback location, normal position saving resumes. A blocked street location may still need to fall back on the next reload.

## Reproducing local assets

The [surface manifest](../public/nyc-data/textures/street/sources.json) identifies all nine added Poly Haven CC0 sets, creators, URLs, input SHA-256 digests, chosen scale and output size. Run `node scripts/prepare-city-surfaces.mjs /tmp/gng-surface-cache --fetch` with curl and ImageMagick 6. Repeat without the flag to work offline. The three WebP channels per set are colour in sRGB, OpenGL tangent normals and linear packed ARM. The runtime reads ambient occlusion and roughness from ARM. Distance scales are estimates. Existing fallback maps stay usable on failure. Only eligible materials request their local sets. The room atlas, pedestrian geometry, leaf clusters and Web Audio layers are original.

The [2015 NYC Street Tree Census](https://data.cityofnewyork.us/d/uvpi-gqnh) is supplied by NYC Parks under the [NYC Open Data terms](https://opendata.cityofnewyork.us/overview/#termsofuse). To rebuild with Python, NumPy, pyproj and Shapely 2, run from the repository root.

```sh
curl -fSsG 'https://data.cityofnewyork.us/resource/uvpi-gqnh.csv' \
  --data-urlencode '$select=tree_id,longitude,latitude,tree_dbh,spc_latin' \
  --data-urlencode '$where=boroname="Manhattan"' --data-urlencode '$limit=75000' -o /tmp/census.csv
python scripts/nyc-street-audit.py /tmp/census.csv
```

The census join uses EPSG 32618 coordinates rounded to decimetres plus trunk diameter. Of 62,427 trees, 62,417 matched uniquely. Ten were ambiguous. Eight approximate growth forms cover 56,818 records. Unknown genera retain seeded variation. The output stores the CSV digest and a hash of ordered tree tuples per tile. A changed row sequence disables both hints and omissions for that tile.

## Spatial audit

The offline audit scanned 334 tiles, 45,168 building parts and 62,427 stems. It repaired four invalid polygons in temporary analysis memory only. It found zero identical volumes and zero intersections with the protected Mansion core above 0.01 m². Of 94 stems inside footprints, all 94 overlapped at stem height. Suppress their illustrative meshes at both levels of detail while retaining the source coordinates.

There were 22,873 touching or sub-square-centimetre pairs, three pairs with over 1 m² of shared plan area but separated vertically within tolerance, and 479 pairs over 1 m² with more than 10 cm of vertical overlap. These counts are screening categories. Connected parts, podiums and extensions can be legitimate. The 479 pairs remain unclassified. No survey geometry was removed. These checks do not certify every roof edge, awning, branch or ramp. Resident checks depend on neighboring tiles having loaded.

On a development server use `?cityClearance=1` to inspect bounded rejection markers. `Room.cityStats()` reports counts for rejected candidates, façade cells, recipe coverage, map failures, fleet and pedestrians. Rejections include attempts at alternate depths. They are not counts of visible intersections. Inspect `Room.graphicsDiagnostics()`, `Room.camera` and `Room.scene` after the room is ready.

## Verification

Run `npm test` and `npm run build -- --base=./`, then serve the resulting build on loopback with `npx vite preview --host 127.0.0.1 --port 4173`. The Playwright driver uses a local saved game fixture just like the existing engine checks. No production authentication behavior changes.

```sh
python scripts/engine-qa/manhattan.py captures --views charles junction --skies clear partial overcast sunrise sunset night rain after
python scripts/engine-qa/manhattan.py walking --route
python scripts/engine-qa/manhattan.py portrait --mobile --tier low --views charles
```

For direct Chromium capture without the Playwright video encoder, add `--frames` to a walking route. Each frame goes to a numbered JPEG with an index and original compositor time in `frames/timestamps.jsonl`. The QA context ignores headless cursor recentering while locked. Programmed turns still use game input events. For slow emulators, increase `--wait-ms` up to 900000.

Each pose must be accepted by the saved-position validator. The route uses keyboard and pointer input and requires pointer lock. Use `--clock` only for input checks on slow software renderers. The game deliberately rejects very long movement deltas. Never benchmark clock-limited playback. Inspect actual screenshots, recorded positions and errors alongside the counters. A saved fixture is not proof of a complete walking route or hardware performance.

For a matched visual check, pass `--compare previous-captures` with Pillow installed. The driver checks weather, viewport and camera before measuring the mean absolute RGB difference. The default tolerance is 0.12 of full scale and can be set with `--max-error`. Use `--stress` for the Christopher Street seam and quality changes. The offline tests separately sweep Charles Street and the seam with the projected tile data and the parked fleet mounted.
