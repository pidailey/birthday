# Empire State Building historical source

The historic TUM/NYC Open Data LoD2 export retains the actual distinctive stepped silhouette and antenna, not a contemporary photogrammetric or exact exterior material survey. Source links and terms are in [landmark credits](../public/nyc-landmarks/credits.json). The original local model is pinned by SHA-256, map owner tile `10,1`, BIN `1015862`, exact tile member and building tuple.

The source has 1,928 retained/repaired upper triangles, plus an original 46-triangle transition. Approximate alignment with the existing recorded footprint preserves the road, neighboring footprint, lower wall and collision. The original map's 377.6 m building body remains authoritative; the visual source includes the antenna (world top 458.8754456 m on a 15.2 m base, close to the [operator's published 1,454 ft overall height](https://www.esbnyc.com/about/facts-figures)). Materials and window appearance are original approximations. The exact same upper geometry is used at resident, footprint overview and skyline proxy levels; on invalid data, the original mapping fallback is retained.

Regenerate offline: `python scripts/nyc-empire-state-source/prepare.py --check`.
