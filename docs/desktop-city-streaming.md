# Desktop Manhattan rendering

## Build and coverage

Use Node 22.18+ or Node 24, then run `npm ci` and `npm run build -- --base=./`.
The development and production scripts first run `npm run city:compile`.
On a clean checkout this reads the existing city packs and qualified detail
records, builds a shared spatial index, then writes 255 content-addressed
geometry pages and an index to the ignored directory `public/city-pages`.
The compiler verifies cached outputs before reusing them. Include those
files when serving the build. Compiling them can take several minutes.

The source snapshot covers 334 map tiles. 51,184 street-facing edges qualify
for 2,698,958 illustrated window and door bays, across 122,378,057 compressed
bytes. This counts faces and bays, not distinct buildings or surveyed openings.
The West Village tile 7,4 covers 512 m on each side. Its 630 qualified edges
produce 17,561 bays in 824,196 compressed bytes. The block around the mansion
also crosses tile boundaries. Neighbour pages are selected independently.

The intermediate layer uses the same architectural plans, floor heights,
qualified bay counts and opening profiles as close geometry. It excludes
designated individual landmarks, admitted survey roof exceptions, estimated
parts, blocked walls and ground bands with existing shop signs. The shell
remains authoritative for collision, roofs, rear walls and distant views.
The shell atlas can still differ from the intermediate page. Test the transition
on long sightlines and at grazing angles. The 22 mm layer sits behind the
34 mm close recess. Depth precision and aliasing need hardware review.

## Runtime behaviour

The layer streams on desktop with city detail enabled. FOV, estimated distance,
view direction, graphics tier and previous residency guide page selection.
A module worker fetches the index, checks compressed bytes, decompresses
pages and transfers their buffers to the renderer. Worker startup failure
uses the direct path on retry. Up to two downloads run together. Geometry reservations are capped at 48 MiB
with six pages on Ultra and four otherwise. This count excludes textures,
driver allocations, transient decompression, meshlet buffers and the rest
of the city. A failed page leaves the previous base geometry usable.
`Room.cityStats()` reports page counts, bytes, last load duration, failure
count and message, KTX2 status and visible traffic.

The compressed brick texture is a derivative of the existing credited CC0
red brick diffuse texture. Regenerate it with Basis Universal 1.16.4.

```sh
basisu -ktx2 -mipmap -q 155 -file public/nyc-data/textures/red_brick_diff.jpg -output_file public/nyc-data/textures/city-brick.ktx2
```

## Desktop experiments

Append query parameters to the game URL and reload. For example,
`?meshlets&cityCinema&cityTraffic` combines the three experiments.
Remove the parameters to return to the default renderer.

| Parameter | Behaviour |
| --- | --- |
| `legacyCity` | Disable intermediate pages for matched comparisons. |
| `meshlets` | Try Three r187 experimental meshlet drawing on native desktop WebGPU. This affects compatible meshes throughout the renderer. Unsupported materials use ordinary drawing. |
| `cityCinema` | Add half-resolution screen-space reflections and indirect light to the advanced Ultra SDR WebGPU graph outside photo depth-of-field. The pass affects interiors too. |
| `cityTraffic` | Up to 12 distant illustrated cars following sampled road strips. One-way permissions and junction routing are unknown. This visual experiment omits player collision and cars may appear or vanish at strip ends. |
| `adapterReport` | Expose the current device description on the canvas for local QA when the browser supplies it. |

## Hardware comparison

Serve the production build using `npm run preview -- --host 127.0.0.1`.
Use a visible Chromium window with Playwright and the existing QA dependencies.
Use a fresh output directory for each pass.

```sh
python scripts/engine-qa/manhattan.py before --rtx --tier ultra --legacy-city --views charles crossing seam --width 1920 --height 1080 --sample-ms 10000
python scripts/engine-qa/manhattan.py after --rtx --tier ultra --views charles crossing seam --width 1920 --height 1080 --sample-ms 10000
python scripts/engine-qa/manhattan.py effects --rtx --tier ultra --meshlets --city-cinema --city-traffic --width 1920 --height 1080 --sample-ms 10000
```

Compare frame intervals, GPU timestamps where available, page failures,
near detail, draw calls and the saved images. A redacted adapter name fails
the RTX check. Browser emulation cannot establish hardware performance.
Repeat the tests separately with each experimental flag to isolate costs.

## Scanned details

There are no new scan assets in this change. For a licensed, additive detail,
register a static, embedded GLB in `src/nyc/scan-insets.ts` by tile ID with its
SHA-256, byte count and credit. Publish it at `public/nyc-scans/<sha>.glb`.
Use tile-local X/Z coordinates and game elevation in metres. Keep the geometry
inside the tile and remove duplicate walls, roads and ground. Review asset
rights, size, texture memory and placement before shipping. The loader admits
up to 12 MB and 250,000 triangles per registered detail. Scan loading follows
page residency and leaves collision unchanged.

The game continues to use the existing Manhattan map. See
[regional expansion](nyc-regional-expansion.md) for outstanding geographic work.
