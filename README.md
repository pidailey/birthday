# House

[Play](https://pidailey.github.io/house/) · [Manhattan exterior](docs/nyc-exterior.md) · [Flatiron crown](docs/nyc-flatiron-crown.md) · [Jefferson Market](docs/nyc-jefferson-market-crown.md) · [Merchant’s House](docs/nyc-merchant-landmark.md) · [159 Charles Street](docs/nyc-charles-street-landmark.md) · [Empire State](docs/nyc-empire-state-source.md) · [Grace Church](docs/nyc-grace-source.md) · [Carnegie Mansion](docs/nyc-carnegie-exterior.md) · [Times Square](docs/nyc-times-square.md) · [Regional expansion](docs/nyc-regional-expansion.md) · [Development](#development) · [Verification](#verification)

A first-person glass mansion with five bedrooms (including the original L1), an underground cinema and a walkable Manhattan exterior. Estate watch parties support up to six players. The mansion is a fictional property inserted near Charles and Washington Streets in the West Village; the surrounding city is based on public geographic data.

## Start and explore

- **First visit:** enter your username and party PIN, then complete the original introduction and audio/display setup. Back revises audio without losing the display selection. Reduced motion skips the introduction; returning visits restore saved preferences and a validated position.
- **Controls:** WASD or arrow keys to move; click to look, Esc to release mouse capture. Drag to look if capture is unavailable. On touch, drag to move or look and tap to interact. Choose **Stand up** to leave a seat. Releasing the cursor clears held movement keys.
- **Ground floor and upper gallery:** kitchen, dining, billiards, table tennis and lounges; upstairs, four suites with TVs, Home Hubs, PCs, chairs, operable curtains and the front balcony. Powered-off screens are dark. Double-tap/click a monitor to enlarge it. The original in-world PC and L1 keypad code is 0201; it is not the party sign-in PIN.
- **Lift:** call beside the steel doors; **1** is the upper gallery, **G** the ground floor, **B** the auditorium. To visit the original L1, use the cabin's rear L1 keypad at G and the rear landing door. Its enclosed pink balcony retains the cake and tappable candles. Call the rear lift doors or choose **Return to lift** to leave.
- **Manhattan** — Walk through the front door, down the path and onto Charles Street. Turn around and walk back in. The house, pavement and surrounding blocks share one camera and scene throughout. Movement stops at unloaded ground until its tile arrives.
- **Photo mode:** F8 or Phone House Map opens a local camera with lens/exposure controls. Take PNGs, save viewpoints, favorite rooms/seats and discoveries without moving the multiplayer player pose. See [photo mode](docs/photo-mode.md) and [saved-position recovery](docs/save-resume.md).

### Manhattan rendering and source accuracy

The playable glass Mansion occupies a fictional 36 × 42 m lot near Charles and Washington Streets in the West Village. The blocks seen through its windows are the same streets you can explore on foot.

- Manhattan buildings, streets, land, parks and recorded tree locations use the [documented geographic inventory](public/nyc-data/credits.json). Tile packs and local textures are checked in; normal gameplay does not fetch new map data from public providers.
- **Building detail and distance.** [City-wide design profiles](docs/nyc-generated-building-profiles.md) cover all 45,168 mapped parts: 33,002 have qualified administrative recipes; 12,166 use geometry-only original design. The lit storefront and recessed façade design remains the canonical street-level appearance as the camera approaches; generic distance-triggered full-height owner substitution has been retired. [Historical full-height design notes](docs/nyc-regenerated-facade-ownership.md) are retained as evidence, and genuine source landmarks retain their independent ownership. [Original roofs and NYH3 distant geometry](docs/nyc-original-roof-design.md) preserve mapped outlines and reuse the resident window/material atlas at a distance, including lit windows. Resident shops keep the same authored sign, lit panes and position independently of camera detail budgets and late metadata. Distant geometry remains compact; trim and room detail need not be pixel-identical at kilometer ranges. This is not a collection of surveyed or photographed façades.
- **Landmarks and light.** Separately qualified [historical models](public/nyc-landmarks/credits.json), [Grace Gothic tower relief](docs/nyc-grace-tower-relief.md), actual CC0 [Carnegie exterior](docs/nyc-carnegie-exterior.md), [159 Charles Street’s LPC-informed front](docs/nyc-charles-street-landmark.md) and [five Times Square LED surfaces](docs/nyc-times-square.md) are pinned and documented. Carnegie reconstructs the original lossless GLB from two verified static parts. Local wet-material optics, [HDRI and directional depth](docs/nyc-hdri-directional-depth.md), practical lights and distant LOD improve the scene; they do not establish hardware-verified photorealism.
- **Street detail.** Auto keeps nearby architecture, shop interiors and leaf clusters active under pressure. Ultra selects Detail on supported desktop and mobile sessions unless a city mode was chosen explicitly. Performance reduces the streaming budget and drops close relief. Geometry, collision and near detail are prepared in bounded animation-frame slices; complete owners replace their visible fallback atomically. Movement still waits for unloaded walkable ground. Mobile retains bounded resource admission; physical-device frame pacing remains unverified. The engine prefers WebGPU and supports WebGL2.
- **Movement.** Pedestrians follow sampled sidewalks. Parked vehicles, pedestrians and ground decoration share the same triangle height index. Walking checks block disconnected jumps onto bridge decks. See [street rendering and recovery](docs/manhattan-street.md) and [parking limits](docs/nyc-parked-vehicles.md).
- **Weather.** Open Manhattan outdoors to switch quality or sky. Partly cloudy daylight is the default. The optional local clock, accelerated cycle and weather presets drive lighting, haze and wet pavement. See [solar lighting](docs/nyc-solar-pbr.md) and [immersion calibration](docs/nyc-immersion-calibration.md).
- **Sources.** Only [three roof patches](docs/nyc-roof-runtime-integration.md) have validated survey meshes. Other roofs are approximate. Store names, occupancy, parked vehicles and pedestrians are illustrative. See [curb and placement evidence](docs/nyc-spatial-support.md), [façade materials](docs/nyc-architectural-realism.md), [street textures](public/nyc-data/textures/street/sources.json), [sky credits](public/nyc-data/sky/credits.json) and [base materials](public/nyc-data/textures/credits.json).

Read [Manhattan exterior](docs/nyc-exterior.md) for current architecture, data limits and street movement. The [infrastructure inventory](docs/nyc-infrastructure.md) remains diagnostic only: no new bridge or park route, no access guarantee, and no surveyed deck height. The custom gate seam is a local correction, not a source-map rewrite. Offline [roof source study](docs/nyc-roof-data.md), [mesh prototype](docs/nyc-roof-mesh-prototype.md), [runtime exporter](docs/nyc-roof-runtime-patch.md) and [façade typology study](docs/nyc-facade-typology.md) document provenance, not additional live features.

The [regional expansion contract](docs/nyc-regional-expansion.md) is preparation only: Queens, Brooklyn, Jamaica, Jackson Heights, Bellerose and Long Beach are not playable coverage. [Parked vehicles](docs/nyc-parked-vehicles.md) are static scenery; a drivable BMW M4, multiplayer seats and dashboard navigation remain deferred pending a suitably licensed model and separate implementation.

### Phone and desktop

- Phones support portrait and landscape; the sign-in panel can scroll with the keyboard open. Swipe up from either lower edge to pull out the handset one-handed; Phone controls choose left, right or off. Keyboard Tab stays in the visible handset; Shift+Enter on its bottom bar opens the app switcher.
- Bedroom PC touch views are full-screen. Desktop monitor-background double-click enlarges the view; drag windows by their title bars. Esc closes the Start menu or frontmost window first.
- Phone Settings → Appearance & HUD has local appearance, room labels, route guidance and interaction hints. Comfort controls include optional local sound captions and arrival labels; Settings → Sounds & Haptics previews supported device vibration. Local preferences do not alter shared state.
- App notices clear when leaving, locking or backgrounding their app. Radio operations retain only the current request, so stale responses cannot surface in another screen.
- Tap a studio monitor to focus. **Leave PC** keeps its session running; **Shut down** cuts Studio supply. Restore supply to boot both PCs and sequence the rack. Picture size offers Fit, Fill, Stretch and Native with aspect overrides.

## Cinema, power and friends

Take the lift to B. Enter the piano bay for Speaker Gallery access or use studio consoles for playback. Anyone in an estate party can operate Server playback. Local files stay on the device that opened them.

- [Cinema/studio tour, speaker gallery and power plant](docs/auditorium.md)
- [Server media in Drive](docs/drive-cinema.md) and [multichannel audio setup](docs/auditorium-audio.md)
- [Gallery PBR](docs/gallery-pbr.md), [rack workflow](docs/rack-workflow.md), [cinema lighting scenes](docs/cinema-lighting-scenes.md)

**Watch party:** Home Hub shows your name/connection status; the first player hosts. Named avatars, room movement, shared power, doors, lift, rack settings, cable state and supported devices synchronize. Press C, two-finger swipe down or choose **Watch party → Open chat** for party chat; the last 100 messages remain only in memory and are not sent to late joiners. The Copy game link action copies the current entry origin/path without credentials, query or fragment.

Shared TV/cinema playback synchronizes supported transport and timing, not local media pixels/files. Everyone opens the same local file when using that mode. AV PCs share supported controls, while PIN digits, private files and live video pixels stay local. Held phone mirrors are privacy-filtered; private apps use a placeholder, and Hide my screen from party keeps a physical phone with a private display. See [party media recovery](docs/party-drive-recovery.md) and [avatar motion](docs/party-avatar-motion.md).

**Graphics:** Native WebGPU is the default for the live 3D pipeline; WebGL2 is used only when WebGPU is unavailable or fails. Home Hub reports actual backend, SDR/HDR, render scale, buffer and post-processing. New desktop sessions use Ultra and Manhattan Detail; existing preferences and mobile protections remain. [Rendering and geometry](docs/graphics-realism.md) describes actual relief, materials, foliage, pavement, vehicles, lighting and planar reflections. F8 Photo mode supports native WebGPU ray/path capture, including Maximum; it does not replace the gameplay renderer. Parcel paving no longer overlaps the coplanar mansion floor. Welcome HDR10/Dolby Vision are preview presets; true extended-range output requires compatible browser, display, WebGPU and canvas. Mobile uses constrained allocation, bounded texture/reflection tiers and reduced overhead (iPhone/iPad use SDR; room frame rate is capped while the phone is active). Actual device performance is not guaranteed by software-browser timings. Mobile also exposes **Phone Settings → Game graphics**, with adjustable FPS and quality, actual backend/MSAA status, and an explicit Low graphics startup retry. See [mobile renderer stability and device verification](docs/mobile-renderer-stability.md).

### Deployment credentials

`VITE_DRIVE_API_KEY` is browser-visible. Restrict its HTTP referrers to the deployed site and enable only Drive access. Configure GitHub Actions `TURN_ENDPOINT` with an HTTPS endpoint returning short-lived RTCIceServer records; keep long-lived credentials on the issuing server and rotate previously bundled relay credentials. Without relay support, direct ICE may fail on restrictive networks. Never commit secrets or personal files.

## Development

The repository builds a static browser client. Estate party coordination uses peers; Drive and TURN are external dependencies, not an application server deployed here. Start with [coding instructions](CLAUDE.md), the [maintenance and documentation index](docs/maintenance-index.md) and the task-specific code map below; open only the owning file, not every generated asset or historical document.

Use Node 22.13+ on the Node 22 line, or Node 24. The [Pages workflow](.github/workflows/deploy.yml) tests and builds main using the relative base before deployment.

```sh
npm ci
npm test
npm run dev
npm run build -- --base=./
git diff --check
```

Vite splits dynamic imports. The build checks that the original splash does not import gameplay or phone interfaces before setup; load the phone shell before the phone OS. Mobile and desktop prepare shaders for the restored view on WebGPU and WebGL2. The loading screen covers the first frame with a bounded wait. A worker generates the original marble and masonry textures while the renderer starts, with the same generators available locally if workers are blocked. Room construction and street shadow updates yield between batches. Hidden tabs skip rendering; bounded GPU queues and recovery handle stalled/failing completion where supported.

### Choosing checks

| Change | Command |
|---|---|
| Everyday development and deployment | `npm test` |
| Full façade planning across all 45,168 mapped parts | `HOUSE_FULL_CITY=1 node --experimental-strip-types --test tests/nyc-regenerated-facade.test.mjs` |
| Archived outdoor rooms, games and props | `npm run test:archive` |

The [verification guide](docs/verification.md#test-coverage) explains the sampling rules and the browser fixtures. These commands run outside the game.

### Code map

| Area | Owner |
|---|---|
| Entry/setup and game navigation | [index.html](index.html), [setup](src/setup.ts), [house](src/house.ts), [room registry](src/rooms/index.ts), [runtime](src/rooms/runtime.ts) |
| Startup and first frame | [Construction scheduler](src/rooms/build-steps.ts), [surface preparation](src/rooms/mansion/surface-preparation.ts), [texture worker](src/rooms/mansion/surface-worker.ts) |
| Street rendering | [Triangle batches](src/nyc/triangle-batch.ts), [street lamps](src/nyc/street-lamp-lighting.ts), [weather](src/nyc/weather.ts), [shadow scheduling](src/nyc/city-sun-light.ts) |
| Mansion, collisions and original L1 | [mansion entry](src/rooms/mansion/index.ts), [L1 layout](src/rooms/mansion/legacy-room/), [resume validation](src/rooms/resume-position.ts), [map layout](src/house-map-layout.ts) |
| City, gate and data | [site transform](src/nyc/site.ts), [estate exterior](src/nyc/estate-exterior.ts), [street collision](src/nyc/continuous-ground.ts), [slope](src/nyc/approach.ts), [estate seam](src/nyc/estate-seam.ts), [streaming world](src/nyc/world.ts), [data](src/nyc/data.ts), [mesh](src/nyc/mesh.ts), [near façade](src/nyc/near-facade.ts), [roof validation](src/nyc/roof-patches.ts) |
| Manhattan ownership | [Architecture modules](src/nyc/facade-architecture/), [street frontage](src/nyc/facade-architecture/frontage.ts), [distant overview](src/nyc/building-overview.ts), [historical source](src/nyc/historical-crown.ts), [landmarks](src/nyc/landmarks/) |
| Focused rendering submodules | [PBR texture construction](src/nyc/material-textures.ts), [façade component geometry](src/nyc/facade-architecture/regenerated-component-geometry.ts), [Grace geometry](src/nyc/landmarks/grace-tower/geometry.ts), [Times Square source/geometry/material](src/nyc/times-square/), [room hub markup](src/rooms/runtime-hub-markup.ts) |
| Cinema and power | [auditorium](src/rooms/auditorium/), [screen lighting](src/rooms/mansion/screen-light.ts), [power](src/rooms/mansion/power.ts), [panel](src/rooms/auditorium/power-panel.ts) |
| Rendering and sound | [renderer](src/rooms/renderer.ts), [runtime reflection capture](src/rooms/mansion/baked-reflections.ts), [house audio](src/audio.ts) |
| Phone, TV, peers | [phone](src/phone.ts), [phone OS](src/phoneos.ts), [shared TV/phone registry](src/tvos/shared-apps.ts), [party sync](src/net.ts) |
| Rack/audio pipeline | [engine](src/rooms/auditorium/studio/engine.ts), [patching](src/rooms/auditorium/studio/patching.ts), [spatial](src/rooms/auditorium/studio/spatial.ts), [hall gain](src/rooms/auditorium/studio/hall-gain.ts), [room tail](src/rooms/auditorium/studio/hall-room.ts), [devices](src/rooms/auditorium/studio/devices/), [object worklet](src/rooms/auditorium/studio/object-worklet.ts), [discrete worklet](src/rooms/auditorium/studio/discrete-worklet.ts), [speakers](src/rooms/auditorium/hall-speakers.ts) |

Debug: `Room.rooms.current()`, `Room.rooms.ids`, `Room.rooms.inspect("L2")`. Preserve saved door/light slot order and L1 collision bounds before its interior loads.

### Lighting and reflection bake

Generated lighting and active indoor captures are shipped. Do not rebake for unrelated documentation or NYC changes. Read [reflection contract](docs/reflections.md), [estate bake notes](docs/estate-visual-bake.md) and [resumable bake](docs/resumable-bake.md) before changing geometry, fixed lights or reflective materials. Historical outdoor captures remain offline fixtures; the runtime loads only the active indoor rows, not the combined archive. The full source receipt was already stale on the preceding main revision; existing generated output hashes are preserved by this overhaul, but unchanged artwork is not proof of a fresh matching bake. New local street/LED, rain optics and dynamic room fixtures are runtime effects, not newly baked captures. The mobile stability pass also preserves all baked outputs and the existing receipt; its runtime changes do not constitute a new bake.

For a necessary bake, install Node dependencies and use Chromium; `BIRTHDAY_CHROME` selects the executable and `BIRTHDAY_BAKE_TIMEOUT_MS` can raise the six-minute default to fifteen minutes. The existing scripts support scoped recalculation:

```sh
node scripts/bake-lighting.mjs
node scripts/bake-receipt.mjs --verify
node scripts/check-compact-rows.mjs
```

- `node scripts/bake-probe-layers.mjs studioCeiling,studioStrip --dry-run` verifies a selected fixture-layer change before writing; omit dry-run only when a bake is needed.
- `node scripts/bake-gallery-reflection.mjs` recaptures the gallery using matching vertex lighting; `--geometry` regenerates both vertex tiers while preserving the estate probe bytes. `node scripts/optimize-baked-pngs.mjs` recompresses supported images only if they become smaller.
- [mansion-lighting.bin](src/assets/mansion-lighting.bin) stores seven directional layers and gallery data. [gallery-reflection.png](src/assets/gallery-reflection.png) loads on demand. `galleryLighting` in the gallery group's userData is `file` for matching baked data or `fallback` for fixed shading.
- [mansion-reflections.png](src/assets/mansion-reflections.png) is the offline combined compact atlas; current separate indoor compact/HD rows are demand-loaded, retried safely and retained without an HD downgrade. Exterior glass uses the city sky environment. Keep all intentional matching output and receipt changes together; don't delete archived fixtures to silence validation.

## Verification

Use the [task-specific verification index](docs/verification-index.md) and [verification/performance notes](docs/verification.md) to find the owning focused tests and applicable browser fixture. Some older fixture rows exercise retired estate scenery offline; do not treat historical passes or plans as current live feature claims. Gate production release on exact current source, CI and delivered artifacts. Component software renders are not a complete browser or target-device acceptance run.

- City source/data, geometry and quality regressions run in `npm test` (notably [NYC realism](tests/nyc-realism.test.mjs) and [roof runtime](tests/nyc-roof-patches.test.mjs)). The [map build script](scripts/build-nyc-data.py) documents reproduction from public sources; ordinary gameplay/build uses checked-in assets.
- Match actual browser checks to the change: gate/return and saved position, architecture through clear panes, weather/sky mode, settled city scene and movement, actual renderer/quality, mobile layout and fallback. Use the existing focused scripts for glass, collision, gallery, studio, sound and phone behavior. A build, geometry assertion or submitted draw is not a measured hardware FPS result.
- [Historical maximum-quality release](https://github.com/pidailey/house/commit/9210de9f12b485a066e24ae4fccac1860f2fad1b): [870/870 CI tests](https://github.com/pidailey/house/actions/runs/52304242446), WebGPU-first, bounded live reflections, volumetric lighting, native ray/path stills and three-context multiplayer checks. Physical PC visual acceptance remains separate.
- Historical roof/façade integration: 636 game tests and 11 offline typology tests passed; Pages build passed. The [isolated visual QA run](https://github.com/pidailey/house/actions/runs/51997459472) captured actual street and roof views and movement on software WebGL2; the [production run](https://github.com/pidailey/house/actions/runs/51999348456) completed successfully. This is bounded functional and visual evidence, not proof of photorealism or every device/weather/route.
- The [historical engine report](docs/engine-performance-reliability.md) describes the former two-page version. Current crossing checks use [real mapped tiles](tests/nyc-seamless-gate.test.mjs) and [continuous movement and resume](tests/nyc-continuous-ground.test.mjs).

### Historical estate work

The previous outdoor landscape, court, garden, greenhouse, observatory, detached screening/music pavilions and leisure campus are retired from active gameplay. The [room registry](src/rooms/index.ts) keeps their IDs for legacy map preferences. The live inspector exposes the five bedrooms and speaker gallery. Historical rooms have separate offline tests and [archived reflection loading](scripts/archived-reflection.ts).

Historical references: [campus](docs/campus.md), [greenhouse](docs/greenhouse.md), [screening pavilion](docs/screening-pavilion.md), [spa](docs/spa.md), [fitness](docs/fitness-studio.md), [quiet/outdoor and reflection records](docs/reflections.md). The [development roadmap](docs/development-roadmap.md) is a backlog and record, not a current feature checklist.
