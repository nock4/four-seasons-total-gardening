import { published, notice } from './src/core/programs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { check, Command } from '@fstg/schemas';
import { species, starters, styles, gardenStyles } from '@fstg/region-us-mi-se';
import { AI_COMMANDS, COMMAND_SHAPES, MAX_AI_COMMANDS } from './src/core/ai';
import { plantFile, objectFile } from './src/core/agentCatalog';

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');
const base = 'https://four-seasons-total-gardening.pages.dev';

function commands() {
  // Fill the same templates the app gives chat users. Fail the build on schema drift.
  const examples = COMMAND_SHAPES.split('\n');
  const entries = AI_COMMANDS.map((type) => {
    const schema = Command.anyOf.find((c) => c.properties.type.const === type)!;
    const example = examples
      .find((line) => line.startsWith(`{"type":"${type}"`))!
      .replaceAll('<species id>', species[0]!.id)
      .replace('<style id>', styles[0]!.id)
      .replace('<starter plan id>', starters[0]!.id)
      .replace('<object type>', 'bench')
      .replace('<short note>', 'Water here')
      .replace('<new id>', 'new-1')
      .replace(/<[^>]+>/g, 'item-1')
      .replace('[dx,dy]', '[1,0]')
      .replace('[x,y]', '[1,1]')
      .replace('[x,y]', '[4,1]')
      .replace('[x,y]', '[4,4]')
      .replace('[x,y]', '[1,4]');
    const errors = check(Command, JSON.parse(example));
    if (errors.length) throw Error(`Bad example: ${example} ${JSON.stringify(errors)}`);
    return `## ${type}\n\n${schema.description}\n\nFields: ${Object.keys(schema.properties).join(', ')}.\n\n\`\`\`json\n${example}\n\`\`\``;
  });
  return `# Allowed garden commands\n\nUse up to ${MAX_AI_COMMANDS} commands. Replace sample ids and positions with ones for the current plan. Use metres, x east and y south. The full schema also covers edits reserved for people.\n\n${entries.join('\n\n')}\n`;
}

export function agentDocs(): Plugin {
  const remote = process.env.REMOTE_MCP_URL?.trim() ?? 'https://fstg-mcp.powahgen.workers.dev/mcp';
  if (remote && !/^https:\/\/[a-z0-9.-]+\/mcp$/.test(remote))
    throw Error('Expected an HTTPS /mcp endpoint.');
  return {
    config: () => ({ define: { 'import.meta.env.REMOTE_MCP_URL': JSON.stringify(remote) } }),
    name: 'fstg-agent-docs',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (
          /^\/(agents\/(commands|LOCAL-MCP|REMOTE-MCP)\.md|AGENTS\.md|llms(-full)?\.txt)(\?|$)/.test(
            req.url ?? '',
          )
        )
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        next();
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'agents/index.html',
        source: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Garden tools for browser agents</title><main><h1>Garden tools for browser agents</h1><p>Open a garden in <a href="/">the planner</a>. Use WebMCP or inspect window.fstgAgent.tools in that tab.</p><p>Example: <code>await window.fstgAgent.callTool('get_plan_summary', {})</code></p><p>Read get_allowed_commands before propose_changes. Let the gardener choose Apply or Reject. Never click for them.</p><a href="/llms-full.txt">Tool guide</a> · <a href="/agents/commands.md">Allowed edits</a><p><a href="/agents/LOCAL-MCP.md">Use a desktop AI app</a> with a saved garden.</p></main></html>`,
      });
      const files: Record<string, string> = {
        'agents/programs.json': JSON.stringify({ version: 1, notice, programs: published() }),
        'AGENTS.md': read('AGENTS.md'),
        'agents/LOCAL-MCP.md': read('docs/agents/LOCAL-MCP.md'),
        'agents/commands.md':
          commands() +
          '\n## Michigan garden styles (v1)\nOnly preview:true entries support proposals.\n' +
          JSON.stringify(gardenStyles) +
          '\n## Yard photos\nSee /schemas/yard-reply.schema.json. Ask get_yard_photo_brief for the request. Only the gardener can apply the sketch.\n' +
          '\n\n## Open this plan\n' +
          read('docs/ai.md').split('## Open this plan')[1]!.split('## Step by step')[0],
        'data/us-mi-se/plants.json': plantFile(),
        'data/us-mi-se/objects.json': objectFile(),
      };
      for (const key of ['command', 'species', 'project', 'yard-reply', 'programs'])
        files[`schemas/${key}.schema.json`] = read(`packages/schemas/json/${key}.schema.json`);
      files['llms-full.txt'] = [
        read('docs/ai.md'),
        files['agents/programs.json'],
        files['agents/commands.md'],
        read('docs/units.md'),
      ].join('\n');
      if (remote)
        files['agents/REMOTE-MCP.md'] = read('docs/agents/REMOTE-MCP.md')
          .replace(/^If you see `<account>`.*\n\n/m, '')
          .replaceAll('https://fstg-mcp.<account>.workers.dev/mcp', remote);
      files['llms.txt'] =
        read('llms.txt')
          .split('## Docs')[0]!
          .replace(
            '<!-- routes -->',
            remote
              ? `1. MCP: with permission connect to ${remote} and call make_plan, then review_plan and render_plan with the returned link.
2. Fetch only: GET the first URL below with the gardener’s values. No account or app interaction required. Use goal=pollinators or flowers. Lot sides 1.6–50 m or equivalent in ft. One bed up to 6 × 3 m with a 30 cm margin. For larger yards request separate sections and label each link. Up to 59 plugs; a small budget means wider gaps.

${remote.slice(0, -4)}/api/plan?w=12&d=8&unit=ft&sun=full&soil=loam&water=medium&budget=150&goal=pollinators
${remote.slice(0, -4)}/api/plants?q=aster

Use the returned link verbatim, including # and everything after it. For these GET requests replace TOKEN with just the characters after &d= in that link. Alternatively use plan= with the entire URL percent-encoded instead of d=. The picture is SVG. Style returns an alternative sketch, not a replacement link.

${remote.slice(0, -4)}/api/review?d=TOKEN
${remote.slice(0, -4)}/api/style?d=TOKEN&style=prairie-garden
${remote.slice(0, -4)}/api/render.svg?d=TOKEN`
              : 'Use the local server guide below.',
          ) +
        (remote
          ? `## Use it inside Claude or ChatGPT\n\n${remote}\n\nClaude: Settings → Connectors → Add custom connector.\nChatGPT (paid plans): turn on developer mode in Settings → Apps, then create an app.\nOther MCP agents: add a Streamable HTTP server.\nNever send addresses or photos. Preview only.\n\n`
          : '') +
        `## Reply format for existing-garden edits only\n\nReturn one JSON object: {"revision":"<from request>","note":"One sentence.","commands":[]}. Only use commands in the guide. The gardener previews and approves edits.\n\n## Docs\n\n` +
        Object.keys(files)
          .map((path) => `- [${path}](${base}/${path})`)
          .join('\n') +
        '\n';
      files['_headers'] = Object.keys(files)
        .map(
          (path) =>
            `/${path}\n  Content-Type: ${path.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8'}\n`,
        )
        .join('\n');
      for (const [fileName, source] of Object.entries(files))
        this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
