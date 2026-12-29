# Photo mode

Photo mode is optional and does not add anything to the normal gameplay HUD.
Press **F8** on a keyboard, or use **Open photo mode** at the end of the
phone's House Map. Close it with Escape or Exit.

- Drag the scene to look. Use WASD and Q/E, or the on-screen directional
  buttons, to compose the shot inside the same room and floor. The viewpoint
  stays within 3.2 metres of the player horizontally and uses the room's existing
  walkable boundary checks. It is not a teleport or a full physics simulator.
- Select your current lens or 24, 35, 50 or 70 mm equivalent framing. Adjust
  exposure between -2 and +2 EV. This works with the existing renderer and
  quality setting. The shutter can also request a ray-traced still.
- **Renderer** offers Rendered and [ray-traced stills](#ray-traced-stills).
  Captures are local and leave shared gameplay unchanged.
- Rendered mode on native desktop WebGPU SDR with room effects enabled supports
  optional aperture (ƒ/1.4–16) and focus distance (0.3–300 m). Aperture defaults
  to Off; initial distance follows the active zone. The bounded thin-lens
  depth-aware sampling borrows the existing color/depth pass without another
  render target. This is raster depth of field, not multi-layer optical bokeh
  or ray/path-traced focus. Gameplay, the HUD, pose and saves are unchanged.
  Protected/unsupported modes stay sharp; if a requested focus fails, the
  photo explicitly requires turning Aperture Off before sharp capture.
- The player, seat, real camera pose, party pose, listener and saved location
  remain unchanged. The presentation pose is applied to the existing render,
  then restored even if a draw throws.
- Save viewpoint adds the selected composition and lens to House Map → My mansion. It is a local route reference, not a teleport.
- **Rendered** captures the current canvas at its actual render-buffer
  resolution. PNG export excludes the DOM HUD and device overlays. Every frame capture is copied once to a detached SDR sRGB canvas before
  the GPU presentation buffer is reused, including HDR/P3 output. No external service
  receives an image. In-scene objects are still part of the rendered scene.
- The local album stores up to 12 images, 24 MiB total, at most 8 MiB per PNG.
  It never automatically removes your photos. Download or delete them yourself.
  If browser storage is unavailable, the album is session-only. An image that
  cannot fit is still offered as a download. Clearing browser site data also
  clears the album.

## Ray-traced stills

On supported WebGPU devices, choose a capture renderer before pressing the shutter. The view stays rasterized while composing and pauses for the local still. Desktop Ray / Path / Path · Maximum use 16 / 192 / 1,536 samples per pixel and 4 / 10 / 16 bounces. Supported mobile devices use 8 / 32 / 256 samples and 2 / 8 / 14 bounces. Maximum is opt-in: up to the current buffer or 4K on desktop; mobile retains its 960-pixel longest edge and scene memory ceiling. Each bounded compute dispatch finishes before the next; more samples mean more time, not more simultaneous submissions. Protected Apple and WebGL paths keep ordinary PNG capture.

Rays intersect the current loaded, visible meshes and instances. Camera, geometry and light transforms are frozen per shutter, not reused from a previous room. Authored normals, clearcoat, anisotropy, sheen, iridescence, specular and transmission maps survive the same privacy and memory checks as color. Tagged optical glass, metal, emissive lighting and visibility affect the sampled paths. The snapshot copies only active instanced-pool prefixes, excludes empty pools and budgets all transferred PBR maps; inactive transforms are not copied. Shader-only sky, live raster reflections, animated media and unmarked canvas textures are not reconstructed. The city-only streetlamp receiver lights are also omitted from ray/path stills because the tracer cannot retain their raster receiver scope; use Rendered for that lighting. Original Times Square LED artwork uses the dominant high-resolution still plate at capture time: a detached, budgeted canvas copy cannot be changed by later animation or streaming eviction. Rendered captures the full live motion and crossfade. No private screens or media are fetched for tracing. This is WebGPU compute, not a claim of hardware ray cores. A scene exceeding safe geometry limits is rejected before cloning the mesh buffers or building a ray index, rather than silently dropping geometry. In the full Manhattan scene, distant building geometry also matters to reflections and occlusion outside the camera view. On a device whose trace budget cannot hold that complete scene, choose **Rendered**, then **Capture PNG** for the unchanged composed raster view. Changing the traced image resolution or choosing fewer samples does not reduce its geometry requirement. Exit to cancel.

## Verification

Run the focused unit tests using
`node --experimental-strip-types --test tests/photo-mode.test.mjs tests/photo-trace.test.mjs`. Native WebGPU compute verification uses `node scripts/check-optical-bloom.mjs --trace`; a passed software fixture is not physical PC performance.
With the game running on a loopback development server, use
`python scripts/check-photo-mode.py --help` for the actual browser capture,
player-pose preservation and local persistence check. Use a separate test
browser profile; the harness does not access personal photos or external URLs. The faster
`node scripts/check-house-map.mjs` fixture uses a genuine WebGL capture and
IndexedDB to test photo composition, bookmark, gallery PNG and House Map
controls independently of full mansion startup.

## Local exploration

House Map also contains **My mansion**, a local list of favorite rooms, saved
photographic references and favorite native seats. Route guidance stays tied
to the existing map and door access points. Viewpoint references do not
teleport, reserve seats, control shared equipment, or alter audio. An optional
AV walkthrough guides through existing spaces without changing their controls.
