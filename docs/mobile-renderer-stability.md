# Mobile renderer stability

This pass responds to Mansion stutter and repeated graphics resets reported on iPhone 15, with Android protection as well. Desktop performance and graphics defaults remain unchanged. Confirmed shared functional bugs may be repaired on both device classes; mobile-only quality limits must not leak into desktop settings.

## Render-buffer evidence

Previously, mobile dynamic resolution scaled the requested ratio before applying the hard attachment/Apple pixel caps. On a representative 393 × 852, DPR 3, Ultra iPhone fixture, both allowed reduction steps and the recovery step could still allocate the same 948,535-pixel buffer. The revised order scales the physically admitted mobile buffer, respecting the user-selected scale and device dimension limit. With the original native four-sample attachment profile, the representative estimate drops from about 54.28 MiB to 42.03 MiB and 32.18 MiB at the two steps. The equivalent single-sample estimate drops from 14.47 to 11.21 and 8.58 MiB. These are deterministic attachment-byte estimates, not device VRAM measurements. Desktop scale-then-cap order remains exact.

The [mobile buffer regression](../tests/mobile-buffer-budget.test.mjs) tests actual sizing and synthetic draw gates, including the mobile native and WebGL paths, rotation and desktop equivalence.

## Frame pacing and resource lifetime

The shared frame gate retains deadline phase under ordinary early/late refresh callbacks instead of settling into half-refresh cadence. Synthetic 60 Hz callbacks with alternating 1.8–2.4 ms jitter, previously locked to 30 FPS at a 60 FPS cap, now schedule 60 FPS in the fixture. 30/60/90/120 caps remain bounded, and long gaps restart without catch-up bursts. These are scheduler results, not graphics throughput.

On mobile, sealed/hidden exterior work pauses after the saved pose is resolved; visible street and window views keep their actual geometry. Compact reflection face creation is serialized rather than launched together. Apple native Low and Medium use single-sample framebuffer attachments; High/Ultra can still request four samples on fresh startup. Recovery temporarily uses the smaller Apple native attachment without rewriting the saved quality choice. WebGPU and WebGL2 are both retained. Early device/context loss detection is shared; mobile recovery permits one pending open/late retirement, limits repeated attempts and renews the budget only after sustained completed visible frames.

## Mobile controls

On a mobile device, the in-game Phone Settings → Game graphics and Echo Graphics controls use the actual live settings path. A new profile starts at Balanced (Medium) and a 30 FPS cap; existing explicit 60/Max and other saved FPS preferences remain intact and can be changed. Resolution, dynamic resolution, material detail, reflections and anisotropy remain adjustable; Android also offers real post-processing modes, while protected Apple rendering does not expose an ineffective post-processing switch. The actual backend, buffer and MSAA status are not labeled rendered until a visible frame has been presented. Apple High/Ultra 4× MSAA selection takes effect on a fresh reload; recovery can temporarily report single-sample rendering. If the renderer cannot start, the mobile-only **Retry with Low graphics** action explicitly saves Low with 30 FPS and dynamic resolution on and retries without altering saved positions or party data.

## Native presentation and room transitions

A bright welcome preview is not proof of HDR output. Protected Apple devices now explicitly use an SDR canvas with standard range and no additional Display P3 reconfiguration; internal half-float scene lighting remains intact. Unsupported mobile HDR choices use a neutral SDR presentation without the old boosted preview. If a requested HDR configuration cannot be verified, the renderer retires that attempt and opens a fresh native WebGPU SDR canvas before considering actual WebGL2 compatibility. Supported desktop HDR is unchanged. Every replacement recalibrates exposure from the new output rather than retaining the retired renderer's HDR/SDR base.

Moving among rooms does not intentionally replace the renderer. Native proxy cameras carry WebGPU's projection and clip-space convention; the mobile city-detail startup gate waits for two relevant successful visible submissions instead of borrowing completed frames from the Mansion. Cube texture face dimensions retire old immutable GPU storage before publication, while image pixels, texture identity and chosen quality are preserved. Hidden studio producer and legacy archive decoding lifetime fixes avoid stale texture consumers and overlapping abandoned bitmap decodes.

Mobile queue-stall detection requires sustained observed no-progress rather than counting a long unobserved callback interval as a genuine device loss. Native recovery is bounded, with another native attempt allowed after verified sustained visible presentation; actual unsupported or repeatedly failing native devices still have explicit WebGL2 compatibility. Scene-preparation exceptions are distinguished from draw submission and proven device/queue loss; neither brightness nor a generic exception by itself demonstrates an HDR/driver failure.

The local in-memory diagnostics expose actual backend, range, buffer dimensions, sample count, canonical room, renderer generation, and latest sanitized fault category/stage in `Room.graphicsDiagnostics()`; validation errors are counted without treating them as confirmed device loss. No telemetry, raw error text, or persistent logs are added.

## Physical device verification

Use the actual game with the desired mobile preset and backend. Warm up for ten seconds, then observe 45–60 seconds of movement and camera turns at the street, gate, foyer/glazed rooms, upper floors, lift, auditorium, gallery and return path. Repeat the route three times; test orientation changes and background/foreground resume. Confirm stable movement, visible assets, preserved saved position, actual draw progress and no unexpected reset/retry banner. Use the existing FPS display and local `Room.graphicsDiagnostics()` and `Room.frameStats()` for backend, viewport, buffer dimensions, frame timing/queue and resource counters. Do not add the estimated attachment bytes to tracked resource bytes as if they were independent exact VRAM measurements.

A synthetic fixture cannot prove physical-device frame rate, driver-loss prevention or thermal stability. Report actual hardware observations separately from build, software and deterministic regression results.
