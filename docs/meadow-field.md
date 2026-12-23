# Meadow field preview

Open `/?meadow=field`, choose the showcase garden and enter Walk. Compare July at noon and golden hour, then September and January. Remove the query and reload to compare the regular renderer. `?meadow=fine` remains a separate model study.

The preview draws grass and sedge fills and grass mosaic patches as seeded fields. Each polygon supplies one species. The renderer samples centres from spacing or fill density, skips drift interiors in matrix beds and limits blade roots to the growing footprint around the nearest centre. The centres illustrate coverage, not surveyed locations. Blade counts never determine quantities or prices. Scatter points stay fixed. Picking uses the surface under the blades.

Each field shares the scene clock and sun direction. A distance-ranked budget keeps a smaller random subset for far beds, widening the remaining camera-facing blades. Across a yard, Low allows 12,400 blades, Medium 42,000 and High 110,000. These limits do not include flowers, buildings or other geometry. The field uses approximate lighting rather than receiving mapped shadows. Dropseed sprays use the pack bloom window, not a year-round highlight.

The preview stays off by default. At 390 × 844, the showcase stayed inside the Low triangle and draw limits, but motion in CPU-throttled headless Chromium missed the 33 ms frame interval target on both the regular and preview renderers. Check sustained motion on a phone before changing the default.
