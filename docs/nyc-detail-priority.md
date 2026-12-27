# Manhattan detail scheduling and resources

Auto prioritises actual nearest visible building surfaces and the current and
crossing tiles; camera direction is horizontal-pitch safe. Compact and desktop
detail groups remain bounded (2–4). Base tile selection retains a bounded
existing-residency advantage; accepted sidecars remain capped at 4/6 decoded
tiles and may be reused across turns. Only one synchronous local relief build
is admitted every 240/180 ms *after* the preceding build completes. Failed
optional builds leave the mapped base available and retry after a backoff.

Structural neighbour revisions invalidate incompatible optional geometry,
without changing the original surveyed geometry. Nearby coarse structural
massing casts directional shadows while details arrive. The existing cached
shadow refresh receives geometry revisions. The active exterior shadow policy
only enables supported desktop tiers with sufficient Auto headroom; protected
mobile/Apple tiers retain bounded contact shading. Night/cloud/rain and
reflections follow the common city weather track.

Exact deterministic shipping-map simulation (334 tiles, 6,012 independent
small ±0.9 m jitter cases): previous centre-ranked selection retired 26,730
tiles, new hysteretic selection retired zero in these particular cases.
A separate 39-sample seam route requested nine and retired two in both
implementations, peak seven. These are selection results, not network traffic
or frame rate. A synthetic forced-callback sequence admitted three rather than
up to seventeen heavy builds.

Physical finish replacements release only verified exclusively owned fallback
textures after complete success; the shared walkway/driveway bump and
near-PBR borrowed stone textures are retained until their world disposes.
Focused tests check exact disposal counters, shared slots, failed and
in-flight loads, residency, work admission and spatial revisions.

Diagnostic counters in `Room.cityStats()` expose detail builds, rebuilds,
failures, cumulative and maximum construction time, sidecar residency,
current local surface screening and tree census admissions. They are live
resident-tile diagnostics, not a guarantee of zero overlaps across all
Manhattan or a hardware performance benchmark.
