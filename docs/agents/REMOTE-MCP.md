# Use Four Seasons inside Claude or ChatGPT

Connector URL: `https://fstg-mcp.<account>.workers.dev/mcp`

If you see `<account>`, this is a placeholder. There’s no public connector to add yet. You can still use Ask AI in the planner or run the [local server](LOCAL-MCP.md).

Try: “Plan a sunny 4 by 3 metre garden in loam for pollinators. Keep plants under $100. Show me what needs checking and give me the preview link.”

Open the plan in Four Seasons. Check the site conditions, plant warnings and price estimate. Apply or reject the changes there, not in chat. Open a new garden first, then open proposals against that same garden. Clients without inline cards can use the link in the reply.

## Example prompts

- Plan a 10 by 6 ft patch under a maple in dry loam. I have $200 for plants.
- What blooms in July in sunny, wet clay near a downspout?
- Which Michigan trees belong to keystone genera for caterpillars?
- Find short plants for a sunny curb strip. What do we know about road salt?
- Show me where a bench and gravel path could go in the plan we just made.

## Before sharing a garden

Send only a clean garden JSON object or an open-this-plan link. Use local metres, not geographic coordinates. Remove the backdrop, address, photos, location and any identifying names, labels or notes **before** sending anything to your AI. The Worker refuses private fields, but cannot undo a submission or recognize every address in free text. Links contain the plan or changes. Anyone you share a link with can read it.

Your AI or messaging provider may keep the chat. The Worker doesn’t save gardens or log request bodies. It cannot see your browser or files. Each request carries its own plan. Unknown toxicity means not checked, not safe.

## Claude

[Anthropic’s connector guide](https://support.claude.com/en/articles/11175166-custom-connectors) lists **one custom connector on Free**. Paid individual plans also support custom connectors. Managed workspaces may need an owner to add one. Claude connects from Anthropic’s servers, so localhost won’t work.

1. Open Connectors in Claude. Choose **+ Add → Add custom connector**.
2. Paste the full connector URL, including `/mcp`. Continue and choose **No sign-in**.
3. Add it, enable Four Seasons in a chat and try the request above.

## ChatGPT

[OpenAI’s developer mode guide](https://developers.openai.com/api/docs/guides/developer-mode) lists **Plus, Pro, Business, Enterprise and Education on the web**, not Free. Workspace permissions may restrict access. Developer mode also enables other tools, so only connect servers you trust.

1. Turn on **Developer mode** under ChatGPT settings for apps or plugins, in advanced settings.
2. Open [Plugins](https://chatgpt.com/plugins), choose **+** and create a developer mode app named Four Seasons. Paste the connector URL. Select no authentication.
3. Select the app in the chat composer and ask for a plan.

Client requirements checked 2026-12-21. These are setup instructions, not tests with hosted accounts.

## Hermes

`hermes mcp add fstg --url https://fstg-mcp.<account>.workers.dev/mcp`

Restart Hermes. For clients with JSON settings:

```json
{ "mcpServers": { "fstg": { "url": "https://fstg-mcp.<account>.workers.dev/mcp" } } }
```

## Other MCP clients, including agents in Telegram

Telegram itself doesn’t run MCP tools. In your agent’s MCP settings, add a server named `fstg`, choose **Streamable HTTP**, paste the connector URL and leave authentication off. Enable it for your private chat. No SSE-only transport, API key or Four Seasons account is needed.

- Start with `how_to_use`, `get_lessons` or `list_starters`. Use `search_plants` and `get_plant` for public plants. Keystone means membership in a [priority woody genus](https://doi.org/10.1038/s41467-020-19565-4), not a species-level rating.
- `make_plan` drafts a small rectangular bed of plugs. Give `goal`, `sun`, `soil`, `size` (`width` and `depth` of the lot) and `budget` (USD). Set `unit` to `ft` for feet or `m` for metres (default). Commands always use metres. Sun, soil and optional `water`, `salt` and `deer` filter the plants. Salt tolerance and deer resistance are ratings, not guarantees. Confirm site facts in the planner. A link can’t set them.
- Pass `garden` (JSON object or `#/plan` link) to `get_checks`, `get_design_review` or `render_plan`. The SVG is a planting sketch, not a survey. Use `get_allowed_commands` before `propose_changes`. A `#/propose` link needs the original garden.
- For multiple changes, use `start_plan_session` with a garden, goal and optional constraints. Send the returned `session` with each `add_step` (`note` and `commands`). Pass the latest session to `finish_session`. Keep the previous session if a step fails. The server replays the steps and never applies them.

## Local verification and limits

From the repository root, run `pnpm install --frozen-lockfile`, then `pnpm mcp:test` for the official SDK client round trip in Miniflare, or `pnpm mcp:local` for Wrangler on localhost. Append `/mcp` to the local URL. Set `REMOTE_MCP_URL` to an empty string to omit remote access. Set `REMOTE_MCP_URL` to the real HTTPS endpoint at build time only after publication.

The stateless Worker accepts single POSTs up to 256 KiB, 60 commands total, 12 steps and links up to 8,192 characters. No Durable Object, database or session cookie. The [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) counts requests by connecting IP, approximately 120 per minute per location. Clients sharing an exit IP share that limit. Try again later after HTTP 429.

[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 requests per day and 10 ms CPU per invocation. Large gardens or many replayed steps can exceed this even within the input limits. Use a smaller garden, fewer steps or the local server instead.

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
