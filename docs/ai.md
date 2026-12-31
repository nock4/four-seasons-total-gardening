# Ask an AI (copy and paste)

You don't need AI to finish a garden in Four Seasons Total Gardening. This optional step
lets you use the chat AI you already have (ChatGPT, Claude or Gemini, free or paid) to
suggest changes. The app makes no network calls for it: you copy a request, paste it into
your chat, and paste the reply back. Nothing changes until you press **Apply**, and one
Undo takes it all back.

## Start from photos of my yard

Choose this in the Site menu or next to address search. Attach the photos in your own chat, not to a tool. Copy the request or call `get_yard_photo_brief` without arguments. Return only a sketch matching `/schemas/yard-reply.schema.json`. Before copying, enter the yard width or depth, estimate it in paces, car lengths, house widths or a rough distance, or use the local fit. A house-width estimate needs a house in the reply. The chosen distance scales the entire sketch. Without a size, explicitly choose rough sizes: they may be off by half or more. Put pixel measurements and assumptions in `scale.evidence`. Tap a shape to adjust its corners. If you traced a lot or house over an aerial or plot plan, you can fit the sketch to that outline instead. This fit stays on your device. Check the orientation and distances before confirming measurements. The sketch replaces the lot, house, doors, windows, hardscape, trees and earlier photo marks. Existing beds and site conditions stay in place. Sun, shade and wet spots are observations only. No yard photos go into project files or Drive. With an OpenAI key and a supported vision model, you can instead send up to six photos directly to OpenAI. The planner strips image metadata and sends only the selected pictures and request, not your project.

## Plan a bigger change

In Ask AI, enter a goal, a plant budget and the beds or lawns to keep. Copy the request. Paste one reply like `{"goal":"A place to sit","steps":[{"note":"Add a seat","commands":[{"type":"placeObject","object":{"id":"seat","typeId":"bench","at":[2,3],"rotation":0}}]}]}`. If a step fails, copy the fix-it message and ask for the entire list again. Check the pictures, costs and warnings. Apply all or just the first steps in one undoable edit, or reject everything.

Agents call `start_plan_session` with `goal`, optional `todo` and `constraints` (budget in USD for the high estimate for new plants (positive quantity changes per species), keepZones by ID, mustInclude and avoid by plant ID, upkeep for generated beds, kidPetSafe to exclude flagged or unchecked additions, phase as a label). Send each note and commands to `add_step`, up to 12 steps and 60 commands. Read `get_session_state` to check progress. Retry a refused step without repeating accepted ones. `finish_session` reviews the design and shows a preview. Desktop MCP writes a separate proposal and returns a link. Never approve on behalf of the gardener. Existing hazards still matter. Unknown means not checked.

## AI browser agents

Open a garden. If your agent supports WebMCP it can discover the tools directly.
For agents that run page JavaScript, inspect `window.fstgAgent.tools` for the same names,
examples and input schemas. Try `await window.fstgAgent.callTool('get_plan_summary', {})`.
After you mark two points in Side, this summary and Ask AI include the month, heights and open stretches along that line until you clear it or reopen the garden. The line is read-only for agents. Distances start at A. A patch is a planted area, not a count of individual plants.
This shares local dimensions and item ids, not saved names, address, geographic coordinates or photos.
Only use agents you trust: a browser extension may also see what's on screen.

- Read `get_checks`, `get_totals` or `get_bloom_calendar` with `{}`. Counts run January to December.
- `list_programs` takes e.g. `{"location":{"county":"Washtenaw","municipality":"Ann Arbor"},"features":["rain"]}`. Omit location for Michigan-wide entries. Never send a street address. Optional features (rain, storm, native, pollinator, milkweed, tree, lawn) rank leads, not eligibility. Households by default; set `audience` to `organization` or `producer` for specialist offers. Cite the official links and checked date, keep unknowns and conflicts, and never subtract benefits from costs. See `/agents/programs.json`.
- `list_plants` accepts optional light, moisture, soil, height (maximum metres), bloomMonth (1–12), text and keystone filters. Not checked does not mean safe.
- `list_plants` (browser/local), `search_plants` and `get_plant` (remote), and plants.json return `wildlifeEvidence` where documented. Filter with `keystone: true`. `keystone` names the genus on NWF’s Eastern Temperate Forests list, not a rating of this species. Its `lepidoptera.count` is a genus count (Tallamy); `specialistBees` is genus-level pollen use (Fowler). Never add these counts. Only `caterpillarHost` and `birdFood` are species records. Cite the relevant URL and checked date. Missing means unknown.
- Read `get_allowed_commands`, then call `propose_changes` with `{note, commands}` (1–60 edits, metres, x east and y south). Wait for the gardener to choose **Apply changes** or **Reject**. Never press either for them. Closing or replacing the preview rejects it.
- `undo_last_ai_change` asks for confirmation only when the last step was an AI edit in the focused garden.

The top bar shows activity for three minutes after a call. **Stop agent** dismisses its pending proposal and disables both interfaces for this tab session. It doesn't disable browser extensions.

## Open this plan

Open a suggestion link and choose a garden, or paste it in Ask AI for the open garden. Check the picture, plant counts and warnings before Apply. Reject leaves the original alone. A starter link saves a separate garden only if you choose **Save as a new garden**. The browser removes the fragment after reading. It never sends that part to the server, but anyone with the link can read it. Leave out addresses, photos and private details.

For agents: call `make_proposal_link({note, commands})` or encode the ordinary reply `p` (revision, note up to 400 characters, up to 60 commands) as UTF-8 JSON, raw DEFLATE and unpadded base64url. If you can't compress, give the JSON reply instead. Do the same above 8192 URL characters or 65536 JSON bytes, or if the browser lacks raw DEFLATE.

```python
import base64,json,zlib
print('https://four-seasons-total-gardening.pages.dev/#/propose?v=1&d='+base64.urlsafe_b64encode(zlib.compress(json.dumps(p).encode())[2:-4]).decode().rstrip('='))
```

For a new garden replace `/propose` with `/plan`, omit revision and optionally add `"lot":[15,30]` (width and depth in metres, each 1–200). Use only addBed (required), drawDrift, placePlant, fillMatrix and scatter. Use plant ids or unambiguous names.

## Step by step

The panel shows the whole round trip on one screen: **1 Copy your request → 2 Paste it
into ChatGPT, Claude or Gemini → 3 Paste the reply here**.

1. Open your garden and choose the **Ask AI** tab (on a phone it's in the bottom bar; the
   ⋯ menu also has **Ask an AI (copy and paste)…**).
2. Say what you want. Tap a ready-made ask or type your own:
   - Make the back bed more shade tolerant
   - Add a bird bath and a bench
   - Swap anything that isn't deer resistant
   - More flowers in September
   - Check my plan (no changes)
3. Press **Copy my request** (it shows **✓ Copied** right next to the button). Open **See
   exactly what gets copied** (closed by default) if you want to read it first: it describes your beds, plants, sizes (in metres) and the plants the app knows
   about. It leaves out saved personal details and photos. Check your own words before sharing.
4. Tap **Open ChatGPT**, **Open Claude** or **Open Gemini** (plain links in a new tab; no
   sign-in or connection from this app). Start a new chat, paste the request and send it.
5. Copy the whole answer. Chatty text around it is fine; the app finds the part it needs.
6. Paste it into **Paste the AI reply** and press **Check the changes**.
7. Read the preview: every change listed (green = added, red = removed, amber = changed,
   also outlined on the plan, which pans and zooms so the changes sit above the preview
   card), and a before → after table for plants, cost range, planted area, lawn and things
   to check (the same count as the Things to check tab badge). Press **Apply changes** or
   **Reject**.

## What the app checks before showing a preview

- The answer must contain one JSON object (or a list) of commands. Code fences, prose,
  curly quotes and trailing commas are tolerated.
- Only these commands are allowed: `placePlant`, `drawDrift`, `fillMatrix`, `scatter`,
  `swapSpecies`, `removeItem`, `moveItem`, `rotateItem`, `reshapeItem`, `resizeObject`,
  `updateItem`, `reorderItem`, `placeObject`, `addBed`,
  `applyStyle`, `applyStarter`, `addNote`. Site facts (your lot, house, sun and soil) can't be changed by
  an AI reply. At most 60 commands.
- Plant names are resolved like the **Name a plant** search: exact ids, common names,
  Latin names and synonyms, with typos. Anything that isn't in the Michigan list, or is
  ambiguous, is refused with a plain message (and the closest names).
- New ids are made unique; object names like "bird bath" are mapped to the object list.
- Every command is checked against the JSON Schema (`packages/schemas/json/command.schema.json`)
  and then dry-run in the engine, one by one, so a failure names the change that broke.
- The request carries a revision code. If you edited the plan after copying it, the
  preview warns that the answer was written for an earlier version.

If a reply is refused, press **Copy a fix-it message for the AI** and paste that into the
same chat.

## Same result as doing it by hand

AI changes run through the same command layer as every tap, so the same change made by
touch and by paste gives identical plant counts, costs and warnings. The end-to-end test
`apps/web/e2e/acceptance.spec.ts` checks exactly that.

## Expert: your own API key

Under **Expert: use my own API key** you can send the request straight to any
OpenAI-compatible chat endpoint with your own key. It is off unless you fill it in. The key
stays in your browser (only saved if you tick **Remember on this device**) and is sent only
to the address you entered, only when you press **Ask with my key**. You pay that service
for what you use. The app never ships with a key.

Claude subscriptions can't be used inside third-party apps, and "Sign in with ChatGPT"
needs OpenAI's approval for hosted apps, so neither is offered. Copy and paste works with
every chat AI.

## For developers

- `apps/web/src/core/ai.ts`: `buildBrief`, `parseReply`, `diffPlans`, `previewCommands`,
  `askWithKey` (pure; unit-tested in `apps/web/test/ai.test.ts`).
- `apps/web/src/core/names.ts`: the name resolver and local plant suggestions.
- `apps/web/src/app/AskAI.tsx`: the panel and the preview card.
- Fixture: `apps/web/e2e/fixtures/ai-reply-new-garden.txt`.

## Review the picture

In Ask AI, copy and paste the request first. Then copy the picture or download it and attach it to the same message. Untick **Include a picture of my plan** for text-only chats. The picture shows local geometry, not the aerial, address or custom labels. Only share the layout with a chat you trust.

Browser tools return `{image: {type: 'image', mimeType: 'image/png', data, width, height}, caption, summary}`. Decode `data` as base64. Each picture is at most 1280 pixels on the long side and 600,000 bytes. Dimensions describe the frame, not property lines.

Use get_site_prep({}) for bed conditions, estimated dates, warnings and materials. Leave herbicide to the gardener. Never suggest products or rates.
Use get_neighbour_check({}) for street heights, visible care and any city the gardener selected. Never give legal advice or certify a garden.
For monthly jobs, open the project menu → To do. It starts with this month and uses plants in the plan, including crops with recorded planting or harvest dates. Print the list or choose Calendar (.ics) to download all-day events locally. Months without jobs are skipped in the file. Nothing is uploaded.

For care, use get_care_plan({startMonth:5}) when connected. Replace 5 with the planting month (1–12). Treat growth stages as rules of thumb.

- `get_plan_image({view:'whole'})`: zoom with `{view:'bed', bed:1}` (one-based), or `{view:'rect',rect:{x:1,y:2,w:5,h:4}}` in metres from the northwest corner of the crop. Add `month:7` to either or use `{view:'month',month:7}`. Use the JSON legend, not perceived colour, to identify plants. For January use `{view:'winter-ink'}` (optional `bed`) and compare `get_design_review().winterStructure` across saved cones. Dotted outlines mean unknown, not empty.
- `get_3d_view({vantage:'front-door',month:7,plantAge:'year3'})`: requires WebGL 2. Use `street`, `house-rear`, `back-patio`, `overhead` or `{x,y,heading}` in metres and degrees clockwise from north. Camera positions are estimates (south frontage fallback). Ages: `year1`, `year3`, `mature`. Months choose a season, not exact bloom timing. Summary includes the whole site, even behind the camera.
- `find_swaps({itemId:'wild-bergamot-ribbon'})`: read alternatives for one planted item. Use an actual item ID from the summary. Michigan natives with the same purchase unit, no flagged toxicity and no marked fit conflicts (one representative point per polygon, all scatter points). Shared shape first, then height within 30%, then shared bloom months. Check unknown conditions, wildlife badges and safety before proposing `swapSpecies` with `ids:[itemId]`. Shapes are design estimates; compare nearby silhouettes and `layers[].formMix` (counts each tag per sample, not quantities).
- `review_plan({})`: read Wildlife, Looks and Fit findings, sources and optional proposals. Preview one note and commands array with `propose_changes` (local server: `make_proposal_link`). Wait for the gardener to apply it, then review again.
- `get_design_review({})`: check issues, monthly colour counts, height samples and unassigned ground. A recorded gap means no recorded bloom, not proven absence. Never infer safety from missing data.
- `propose_changes` normally returns `status:'preview'`, `before` and `after` in the same frame. Critique them now, without clicking. This is not approval. For a blocking call use `waitForDecision:true` to receive pictures with the final decision. Re-read the plan after approval.

`suggest_rhythms({bedId:'walk-bed', pins:[]})` returns group IDs, shared counts and alternative PNGs with commands. Pin original group IDs to hold them still. Offer the gardener a choice, then pass one commands array unchanged to `propose_changes`. Apply saves the choice as a design note, not a site condition. Look for `designPreference` in `get_design_review` before designing another bed.

## Set up your AI once

In Ask AI, expand **Set up my AI**. Copy the instructions into a Claude Project,
ChatGPT Project (free), custom GPT (paid plan) or Gemini Gem. Upload `plants.json` there.
Tick **My AI is already set up** and paste each short request into that same assistant.
It gets the revision, your words and a plan summary, not the manual or plant list.
Leave private details out of your words. Review the preview before applying changes.

## For AI agents: where the docs live

Start at https://four-seasons-total-gardening.pages.dev/llms.txt. The production build serves
`/llms-full.txt` (guide, command examples and units), `/agents/commands.md` (allowed edits),
`/AGENTS.md` (repo notes), and `/schemas/command.schema.json`, `/schemas/project.schema.json`
and `/schemas/species.schema.json`. Use `/data/us-mi-se/plants.json` and
`/data/us-mi-se/objects.json` for public ids. Not checked does not mean safe.
The full command schema includes edits that AI replies cannot use.

Tell your AI what you saw this week. Use `get_observations` or `get_design_review` for dated marks on current planted groups. Compare first flowers with planned bloom months. Ask before proposing edits. Photos stay on this device. Free text stays out of these tools but travels in project files.

## Teach me the app

Ask your AI to show you around. Open Learn or How it works and take the 2-minute tour in the demo yard. In the browser, use `get_lessons` for the cards and step IDs. `start_lesson({"id":"plant"})` shows guidance only in an open demo. Wait for the person at each step:

1. `plant`: tap a number to name the plant.
2. `july`: choose July to see what blooms.
3. `checks`: open Things to check and look for hazards.
4. `3d`: switch to 3D to see plant heights.
5. `apply`: ask for a bench. The example reply works offline. Leave Apply and Undo to the person.
6. `care`: open Year one for the calendar.

For a single feature, choose Show me in Learn. Never edit a personal garden to teach a lesson.

## Try a style

Use `preview_style` with `styleId`, `scope` (a bed ID or `yard` for open ground) and a nonnegative integer `seed`. Start at 1. The remote tool also needs `garden`. The browser asks for approval; file and remote previews do not save changes. Use the same style and seed in the editor to compare before applying. Reference-only styles cannot generate a plan. The catalogue in `/agents/commands.md` describes design targets, not measured site conditions.

## No mowing, weeding or watering

Ask about direct sun, soil texture, drainage and usual moisture first. Leave unknowns unset. If the preview is unavailable, ask again rather than assuming shade or changing the site. Use `preview_style` with `{"styleId":"prairie-garden","scope":"yard","seed":42,"noCare":true}`. The local selector uses `site.defaults` and mapped zones. `care.chosen` gives reasons and sources, `missingData` lacks reviewed evidence and `notSelected` did not win a site or layer match. Check the note for uncovered ground. The preview replaces lawn across the lot. Keep existing plants separate. Ask for approval. Water and weed as needed for the first one or two seasons; never promise a weed-free garden.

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
