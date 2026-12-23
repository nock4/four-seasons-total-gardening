# Meadow field

Open the showcase garden and enter Walk. Compare July at noon and golden hour, then September and January. The field is on at every quality level. Reload with `?meadow=off` to compare the old renderer. `?meadow=fine` remains a separate model study.

The viewer draws grass and sedge fills and grass mosaic patches as seeded fields. Each polygon supplies one species. The renderer samples centres from spacing or fill density, skips drift interiors in matrix beds and limits blade roots to the growing footprint around the nearest centre. The centres illustrate coverage, not surveyed locations. Blade counts never determine quantities or prices. Scatter points stay fixed. Picking uses the surface under the blades.

Each field shares the scene clock and sun direction. A distance-ranked budget keeps a smaller random subset for far beds, widening the remaining camera-facing blades. Across a yard, Low allows 12,400 blades, Medium 42,000 and High 110,000. These limits do not include flowers, buildings or other geometry. The field uses approximate lighting rather than receiving mapped shadows. Dropseed sprays use the pack bloom window, not a year-round highlight.

Neighbouring blades share patches of taller or shorter growth. The stand thins at the edge. In January, established standing grasses leave straw under the stems unless snow covers the ground. Years one and two still show mulch.

At 390 × 844, Low drew fewer triangles and made fewer draw calls in the sampled showcase Walk views than the old renderer. That comparison measures geometry, not frame rate. Both renderers missed the 33 ms target in the initial CPU-throttled headless Chromium test. Sustained motion on a physical phone remains unverified.
