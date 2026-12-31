# Browser tools (checked 2026-12-19)

The [Web Machine Learning CG draft](https://webmachinelearning.github.io/webmcp/) dated 18 December and its [explainer](https://github.com/webmachinelearning/webmcp) use `window.toolManager.registerTool({name, naturalLanguageProperties: {description, inputSchema, outputSchema, annotations}, execute}, {signal})`. The callback receives input and execution options including a cancellation signal. This is a draft, not a browser support guarantee.

[Chrome's trial](https://developer.chrome.com/docs/ai/webmcp) started in Chrome 149. [Chrome Status](https://chromestatus.com/feature/5117755740913664) lists extensions; don't assume general availability. We don't enroll the site or depend on a trial token. The [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api) uses `document.modelContext` with flat tool metadata. [Chrome's change log](https://developer.chrome.com/docs/ai/webmcp/updates) (14 December 2026) records promise registration in 151 and removal of `navigator.modelContext` in 152. Detect the latter for older builds. `provideContext` and `clearContext` disappeared in 147. Abort the registration signal to unregister (148 onward); use `unregisterTool(name)` only where still present.

[Declarative forms](https://developer.chrome.com/docs/ai/webmcp/declarative-api) (25 September 2026) use `toolname` and `tooldescription`; `toolautosubmit` can submit without a manual step. We don't annotate forms or expose Apply. Neither the current draft nor the Chrome imperative contract requires `requestUserInteraction`. Instead the gardener decides in the ordinary preview. By default propose_changes returns status preview and two images immediately. Pass waitForDecision: true for the original asynchronous decision plus the images. The registration signal and Stop still cancel pending previews. Never approve on their behalf. No cross-origin exposure is requested. A browser extension with full page access can do more than these tools; stopping them doesn't revoke extension permissions.

## Teach me the app

Ask your AI to show you around. Open Learn or How it works and take the 2-minute tour in the demo yard. In the browser, use `get_lessons` for the cards and step IDs. `start_lesson({"id":"plant"})` shows guidance only in an open demo. Wait for the person at each step:

1. `plant`: tap a number to name the plant.
2. `july`: choose July to see what blooms.
3. `checks`: open Things to check and look for hazards.
4. `3d`: switch to 3D to see plant heights.
5. `apply`: ask for a bench. The example reply works offline. Leave Apply and Undo to the person.
6. `care`: open Year one for the calendar.

For a single feature, choose Show me in Learn. Never edit a personal garden to teach a lesson.

## House appearance

Use `get_yard_photo_brief` and `/schemas/yard-reply.schema.json`. Never send addresses or image data. Optional house details: give appearanceConfidence (low, medium or high) for visible features only. Use #RRGGBB colours and metres. roof {style: flat|low-slope|gable|hip|shed|peaked|arched, pitch in degrees, overhang, colour, overhangs {front, back, left, right} overriding overhang (0–2 each), fasciaDepth (0.03–0.8), rafterSpacing (0.25–3 for exposed ends), rise (0.01–2 for peaked or arched), crown (0–1 along the facade, default 0.5)}. Use peaked for two straight slopes meeting above the facade, arched only for a curve. For peaked, rise is measured from the lower eave and the ridge runs front to back. Face the first door from the street for left and right. Include gardenWalls [{polygon, height (0.1–3), material, colour}] for low walls using the same finishes as the house, walls {material: brick|painted-brick|siding|stucco|stone|wood, colour}, trimColour, storeys (1–3), eaveHeight, chimneys [{at on roof, width, height above roof, colour, bandColour, bandPosition: base|top, pots: 0–6, potColour}], garage {kind: garage|carport, end: left|right facing the entrance, doors: 1–3, width per door, doorColour, verticalPaneling (boolean, above the doors), panels: 1–12 for a closed garage}, step (stoop|porch). Doors may include width, colour and sidelight (boolean). Each door may have fixtures [{kind: number-plate|mailbox|lantern|sconce, colour, offset (metres from door centre, negative left or positive right facing the door from outside, range -30 to 30), orientation: vertical|horizontal for plates}] (up to 8). Never include actual house numbers. Put windows [{at, confidence, width, height, sill, frameColour, panes: single|slider (two side by side)|stacked (two vertically)|grid, followRoof (true for a clerestory with a sloping top), kind: picture|standard|clerestory|bay}] on house edges. For a project or setSiteFact house use footprint instead of polygon, omit confidence fields and give each opening an id. See `/schemas/project.schema.json`.

## Research a plant

Plants → Add a plant → Ask my AI, or call `get_plant_research_brief({"name":"Cotinus coggygria","place":"left of my front door"})`. Check [NC State Extension](https://plants.ces.ncsu.edu/plants/cotinus-coggygria/) and Missouri Botanical Garden (https://plantfinder.mobot.org/PlantFinderDetails.aspx?kempercode=c390). Only cite pages actually checked. Example with two source leads, metres and zero-based citations:

```json
{
  "note": "Check clearance at maturity.",
  "commands": [
    {
      "type": "addUserPlant",
      "plant": {
        "id": "user:smoketree",
        "commonName": "Common smoketree",
        "scientificName": "Cotinus coggygria",
        "kind": "shrub",
        "height": 3.65,
        "spread": 3.65,
        "light": ["full"],
        "water": ["medium"],
        "soil": [],
        "bloomMonths": [],
        "bloomColour": "#8a9a5b",
        "researchedBy": "ai",
        "sources": [
          {
            "url": "https://plants.ces.ncsu.edu/plants/cotinus-coggygria/",
            "publisher": "NC State Extension",
            "accessed": "2026-12-31"
          },
          {
            "url": "https://plantfinder.mobot.org/PlantFinderDetails.aspx?kempercode=c390",
            "publisher": "Missouri Botanical Garden",
            "accessed": "2026-12-31"
          }
        ],
        "citations": { "height": [0], "spread": [0], "light": [0], "water": [0], "nativity": [0] },
        "nativity": { "status": "not-native", "note": "Southern Europe to China." }
      }
    },
    { "type": "placePlant", "id": "smoke-1", "speciesId": "user:smoketree", "at": [12, 12] }
  ]
}
```

Paste into Ask AI for preview. Use the new user: id after addUserPlant in placePlant, scatter or drawDrift. The gardener checks sources and position, then applies or rejects. Undo reverses the batch. The plant is unreviewed, never counted as native. Suggesting it on GitHub is optional and public.
