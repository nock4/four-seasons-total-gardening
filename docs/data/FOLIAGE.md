# Leaf colour in 3D

`regions/us-mi-se/render/foliage.json` holds the named leaf swatches in `colours`. They approximate the colour words in the references, not measured values. They never set flower colours. `monthLook` reads those directly from the species bloom record.

Each `plants` row links to the species description or, where noted, a leaf photograph. Michigan references come first. The references support colour choices, **not** a monthly schedule for southeast Michigan. Every schedule has `estimate: true`, including leaf retention. These are render choices for an ordinary year, not observations or dates to plan garden work around.

- The first `greenMonths` value is leaf-out or basal emergence. The spring display uses the lighter `fresh green` swatch through May for plain green seasonal leaves. Specific shades such as blue-green keep their own swatches.
- `fall` maps month numbers to named swatches. An empty map means no separate fall hue was established. Keep the leaf colour until dormancy rather than borrowing a flower, fruit or seed colour. One swatch represents one possible colour where the source gives a range.
- `dormant` is the first month without displayed foliage, including summer dormancy for trout lily. Evergreen rows have no drop month. Semi-evergreen rows show the cold-season dieback case. Dry grass blades may keep their colour into November. Elsewhere dormant forms use the pack's existing winter material, not a claim about leaf colour. January snapshots and winter interest still control seed heads.
- A plant without a calendar uses the original pack observations. Without either, the silhouette stays neutral. Document the missing evidence before adding an exception to the calendar test.
