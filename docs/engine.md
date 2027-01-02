# Engine (`@fstg/engine`)

A deterministic TypeScript port of the planting math and checks from the original Python
prototype kit (not in this repo). Geometry uses clipper-lib (integer coordinates at
0.1 mm, round joins with about 64 segments per circle, close to shapely's defaults).

## Quantities

- **Drifts**: one species, authored count; `drawDrift` defaults to area / spacing².
- **Matrix fills**: ordered masks, first wins. Each fill is clipped to the lot (+ right of
  way) and excludes paving, drifts, paths, shrub canopies (80% of half the spread) and
  tree trunks (0.24 m). Count = round-half-even(area x density) minus scatter points
  inside it.
- **Scatter / single plants**: one plant per point. Bulb species count as trios when
  `options.bulbTrios` is on (the kit's rule, applied to every bulb quantity).
- **Woody**: shrubs and new trees count 1 each; existing trees are not bought.
- **Costs**: low/high per unit from the species; **lawn**, **beds** and **unassigned
  remainder** areas; stepping stones along `stones` paths.

## Things to check (codes)

Errors: `E_SPECIES`, `E_GEOM`, `E_OVERLAP`, `E_HARDSCAPE`, `E_OUTSIDE`, `E_WIDTH`,
`E_COUNT` (count outside 0.75-1.33 x area/spacing²), `E_DRIFTSIZE` (6-30), `E_SIGHT`,
`E_BASIN` (UPL/FACU plants in a rain garden), `E_WIRE_HEIGHT` (region wire bands),
`E_WALL` (new tree crown reaches the house), `E_STONES`.

Warnings: `W_PATH`, `W_THIN`, `W_ROWEDGE`, `W_SHRUB`, `W_PILL` (isolated drift),
`W_BLOB` (aspect < 1.8), `W_SHADE`, `W_STONE`, `W_REMAINDER`, `W_NOT_NATIVE`, and the new
fit checks `W_LIGHT`, `W_WATER`, `W_SOIL`, `W_BLOOM_GAP` (no bloom in a month Apr-Oct).

Info: `I_NOT_REGION_NATIVE`, `I_WIRE`, `I_WALL`, `I_SWEEPS`.

## Differences from the kit

- Units are metres; thresholds keep their original feet values in `src/constants.ts`.
- Non-native species are a warning (or info for US natives), not an error.
- Wire bands, road-edge strip and sight heights come from region rules or the project,
  not hard-coded site data. The road-edge strip is the road edge buffered by the rule's
  depth, clipped to the lot.
- Shrubs vs trees are decided by the species unit (the kit decided by list).
- The remainder area uses lot minus house (the kit used a per-yard view box).

## Golden tests

`fixtures/golden/*.json` are four invented yards run through the kit. The engine must
match per-species counts, unit totals and cost within 5%, bed/lawn area within 1%, the
same error codes and the same geometric warning codes.

### January 2027 size review

The fixtures keep the original kit counts plus the independently measured change in
plantable area, not the engine's new totals. The [ninebark profile](https://plants.ces.ncsu.edu/plants/physocarpus-opulifolius/)
lists a width of 4–6 ft. Using 6 instead of 8 ft reduces the excluded radius from
0.97536 to 0.73152 m (40% of spread). Intersect each matrix with its lot, subtract
hardscape, paths, drift polygons, trunk and shrub disks and prior matrices. Shapely
with 16 segments per quadrant gives these results after rounding area / spacing² and
subtracting non-bulb points. Each extra plug adds $2–5. No bed or spacing changed.

- `synthetic-back-a`: two ninebarks. Little bluestem area 133.8738 → 135.1793 m²,
  spacing 0.4572 m, four points: 636 → 643. Add seven to the kit matrix (634 → 641)
  and total (647 → 654). Prairie smoke is unchanged.
- `synthetic-back-b`: three ninebarks. Prairie dropseed area 84.5139 → 88.1648 m²,
  spacing 0.6096 m, two points: 225 → 235. Add ten to the kit's 220, preserving the
  original five-plug difference. The tolerance remains 5%.
- `synthetic-front-a` and `synthetic-front-b`: neither yard has ninebark. Only the
  Virginia mountain mint width changes. Like showy goldenrod in both back yards,
  it is not a shrub, so its width does not affect matrix area or quantities.
