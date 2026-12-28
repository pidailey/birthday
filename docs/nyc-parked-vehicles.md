# Parked vehicles

The game uses five original vehicle templates with fixed dimensions and wheel anchors. Occupancy is illustrative. No live parking data is required. This is a static fleet, not a driving simulation. The BMW M4 Competition GLB, vehicle controls, multiplayer seats and dashboard navigation/House waypoint are deferred pending a licensed model and separate implementation.

## Placement and movement

[Parking selection](../src/nyc/streetscape-vehicles/parking.ts) checks the complete padded vehicle footprint against mapped roads, sidewalks, paths, buildings, parks, trees, junctions and bridges. It protects the Mansion and approach with an additional 25 m clearance. These checks do not determine whether parking is legal.

A distant tile starts with up to one candidate. A nearby tile can admit up to seven on desktop or four on mobile. Charles Street uses fixed entrance sectors. Other blocks use the first arrival rounded to 8 m. Retained vehicles keep their positions as the camera turns.

All four tyre contacts use [rendered road triangles](../src/nyc/surface-height.ts). The wheel plane allows at most 6% slope, 18 mm fit error and 25 mm final contact error. Sloped vehicles must fit again after projection. An unsupported contact shadow is omitted. The fleet publishes visible meshes and swept collision together.

## Rendering budget

| Limit | Desktop | Mobile |
|---|---:|---:|
| Resident vehicles | 16 | 9 |
| Close models | 4 | 2 |
| Draw calls | 6 | 6 |
| Triangle budget (regression cap) | 46,400 | 24,200 |

The largest tested templates emit 8,126 close and 820 mid-distance triangles; the close tier has curved body panels, wheel arches, sculpted tyres/rims, compound glass, lamp optics and mirrors. Close models enter at 80 m and leave at 100 m. Paint, rubber, metal, glass and trim use five batches. Lamps share the metal batch. The sixth draw contains road contact shadows.

Run `node --test tests/nyc-parked-vehicles.test.mjs tests/nyc-street-height.test.mjs tests/nyc-street-clearance.test.mjs` to check geometry, raycast agreement, clearance, the entrance walk and the West 46th Street overpass.
