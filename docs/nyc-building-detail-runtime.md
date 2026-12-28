# Streamed Manhattan façade recipe integration

This runtime uses the accepted [whole-Manhattan offline detail study](nyc-manhattan-building-detail.md) as input to the existing near-street 3D façade renderer, not as a second city or a complete geometry overlay.

The source snapshot covers 334 tiles and 45,168 mapped parts. The JavaScript runtime validator accepts 33,002 qualified procedural records for this iteration, with 12,166 explicit baseline fallbacks (including unknown administrative associations, plain/estimated/invalid/parcel records). The eligibility count is **not** the number of simultaneously rendered buildings or proof of actual façade dimensions. Tax-lot classes and reported floor hints inform plausible window scale and unbranded ground-floor archetypes; actual materials, entrance positions, businesses, tenants and windows remain unknown.

## Streaming and fallback

Vite emits only the original 15 compressed row packs, coverage manifest and shared planar template asset (3,867,075 bytes before HTTP compression). Their content-hashed URLs do not add a network request on startup. Public source pages, Python tools, M1 candidate results and checkpoint remain offline; no duplicate checked-in asset is needed.

CityWorld first presents the current geometry, then requests data only for its bounded close-detail tiles when realistic Auto/Detail is active. At most two active requests on desktop or one on mobile, with a 4 MiB whole-pack LRU when a static host returns HTTP 200 to a Range request. Valid 206 ranges must identify exact member bytes. Manifest/template SHA-256, member compressed and decoded SHA-256, tile ID/count, exact part order/BIN/tuple fingerprint, normalized edge-order and recipe limits must match. Decode and response sizes, timeout, disposal and late tile identity guards prevent an unverified result from replacing already usable geometry. Failure leaves the previous city renderer intact; no real-time source/provider calls, new backend or private data.

Qualified recipes supply admitted administrative use and floor hints to city-wide original design profiles. Bounded lit storefront/recessed relief remains the live visual path. The [previous complete-owner path](nyc-regenerated-facade-ownership.md) is historical and no longer replaces a generic building on approach. Wall-top splice, roof/source priority and exact mapped collision remain unchanged. Missing or malformed sidecars still permit geometry-only original design, not a surveyed attribute claim. No new LiDAR roof was accepted in the offline study.

## Stable storefront identity

The deterministic source-derived index elects one illustrated street-facing business per eligible mapped ID without camera ordering. It covers 45,168 parts and 18,607 elected illustrated storefronts (8,312 accepted only through qualified hints), with no additional fetch. Resident cards keep the same sign, door and lit-window geometry while nearby relief adds frames and trim without drawing duplicate panes. Up to three shared draws per resident tile; optional rebuilds are bounded and failure keeps the last valid representation. The source is not proof of actual tenant names, occupants or surveyed façades. Whole-city HLOD reuses the resident wall atlas rather than globally retaining every high-detail storefront.

## Verification

The standard game suite includes `tests/nyc-detail-sidecars.test.mjs`: whole-map JS validator replay, actual tile tuple/recipe and geometry budgets, missing/unknown/corrupt inputs, hash/range validation, 200 cache reuse and in-flight disposal. `NYC.stats()` reports only aggregate sidecar ready/pending/failed counts, pack bytes, accepted near edges and fallback counts for diagnosis. Browser visual QA is separate from these tests; no hardware FPS, exact current architecture or photorealism is claimed.
