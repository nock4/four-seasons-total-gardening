# Use a desktop AI app

## What this is

Your AI can look at a drawing of your garden, check the planting and price a change. It works on a saved copy, not the garden open in your browser. Try asking:

> Open yard.fstg.json. Run the checks and show me July. Where could I add late flowers without spending more than $50? Keep all safety warnings. Give me a preview link, but don't write a file.

The connector runs on your computer. It needs no account or API key. Your AI app may send tool results to its provider and charge for use. Use a dedicated folder with only the gardens you want it to see. Leave out private details, including in filenames, labels and notes.

## Set up once

1. In the planner choose **Save a copy to a file**. Leave the aerial photo and location out. Put the `.fstg.json` file in a folder called `Gardens` in your home folder.
2. With Git, Node.js 22.13+ and pnpm 10 installed, run these commands in a terminal from a folder where you want to keep the connector:

```sh
git clone https://github.com/nock4/four-seasons-total-gardening.git
cd four-seasons-total-gardening
pnpm install --frozen-lockfile
pnpm --filter @fstg/mcp build
node -p 'process.execPath'
node -p 'require("node:path").resolve("packages/mcp/dist/index.js")'
node -p 'require("node:path").join(require("node:os").homedir(), "Gardens")'
```

3. Replace `NODE`, `SCRIPT` and `GARDENS` below with the last three paths, in that order. Use absolute paths, not `~`. On Windows use forward slashes. Merge the `fstg` entry into any existing server list and restart your AI app. The app runs the equivalent of `node packages/mcp/dist/index.js "$HOME/Gardens"` from the repository. This is a stdio server: it waits for a client and has no web page.

### Claude Desktop

In Settings → Developer → Edit Config, edit `claude_desktop_config.json`:

```json
{ "mcpServers": { "fstg": { "command": "NODE", "args": ["SCRIPT", "GARDENS"] } } }
```

### Codex CLI

In `~/.codex/config.toml`:

```toml
[mcp_servers.fstg]
command = "NODE"
args = ["SCRIPT", "GARDENS"]
```

### Hermes

In `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  fstg:
    command: 'NODE'
    args: ['SCRIPT', 'GARDENS']
```

### Cursor

In `~/.cursor/mcp.json`:

```json
{ "mcpServers": { "fstg": { "command": "NODE", "args": ["SCRIPT", "GARDENS"] } } }
```

## Review a change

Ask your AI to list the gardens. If yours is missing, check the folder path and file extension. Files must be directly inside the folder, not shortcuts or symbolic links. The server drops the backdrop, aerial and address fields on import. Drawings still show the shape of your yard and house.

- `list_gardens({dir:"."})` lists filenames. `open_garden({path:"yard.fstg.json"})` selects one.
- Run `get_plan_summary`, `get_checks` and `get_totals` before critique. Pair `get_design_review` with `render_plan_png({view:"month",month:7})` for a PNG and its key. Other views: `whole`, `bed` (supply a bed number), `rect` (supply x, y, w, h in metres), `winter-ink` (January).
- Try `list_plants({text:"bergamot"})`, `find_swaps({itemId:"drift-bergamot"})` or `suggest_rhythms({bedId:"front-bed"})`. Use IDs from the open plan. Unknown means not checked.
- Read `get_allowed_commands`. Call `make_proposal_link` with `{note,commands}` **before** writing. Open the original garden in the planner, follow the link in the same browser and review the preview. Only the gardener chooses Apply. Anyone with the link can read its note and commands. For long proposals, paste the JSON into Ask AI instead.
- With permission, `apply_commands` takes the same input, validates up to 60 changes without editing site facts and writes `yard.proposal-1.fstg.json` (or the next free number). It returns the difference and selects the new copy. Run checks again. Open the copy in the planner to inspect it.
- `save_as({path:"another.fstg.json"})` saves a copy. Replacing an existing garden requires explicit permission, `overwrite:true` and `confirmation:"OVERWRITE another.fstg.json"` matching the target filename. This removes any embedded photo and location. Keep a backup and require approval for file writes in your AI app.
