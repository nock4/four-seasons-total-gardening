import { api } from './api';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker-provider.js';
import { definitions, instructions, invoke, replyText } from './tools';
import { html, resource } from './card';

function server() {
  const mcp = new Server(
    { name: 'fstg', version: '1.0.0' },
    {
      instructions,
      capabilities: { tools: {}, resources: {} },
      jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
    },
  );
  mcp.setRequestHandler(ListToolsRequestSchema, () => ({ tools: definitions }));
  mcp.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: [resource] }));
  mcp.setRequestHandler(ReadResourceRequestSchema, ({ params }) => {
    if (params.uri !== resource.uri) throw Error('Unknown resource.');
    return {
      contents: [
        {
          ...resource,
          text: html,
          _meta: { ui: { csp: { connectDomains: [], resourceDomains: [] } } },
        },
      ],
    };
  });
  mcp.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const structuredContent = await invoke(params.name, params.arguments ?? {});
      return {
        structuredContent,
        content: [{ type: 'text', text: replyText(params.name, structuredContent) }],
      };
    } catch (e) {
      const error = e instanceof Error ? e.message.slice(0, 600) : 'Check the garden and commands.';
      return {
        isError: true,
        structuredContent: { error },
        content: [{ type: 'text', text: error }],
      };
    }
  });
  return mcp;
}
const limit = 256 * 1024;
async function body(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '',
    size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  const parsed = JSON.parse(text + decoder.decode());
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw Error();
  return parsed;
}
interface Env {
  LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
}
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/'))
      return api(
        req,
        url,
        async () =>
          (await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' })).success,
      );
    if (url.pathname !== '/mcp' || url.search) return new Response(null, { status: 404 });
    const origin = req.headers.get('Origin');
    if (
      origin &&
      ![
        url.origin,
        'https://claude.ai',
        'https://chatgpt.com',
        'https://four-seasons-total-gardening.pages.dev',
      ].includes(origin)
    )
      return new Response(null, { status: 403 });
    const headers = new Headers({
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      Allow: 'POST, OPTIONS',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID, Authorization',
      'Access-Control-Expose-Headers': 'MCP-Session-Id, MCP-Protocol-Version',
    });
    if (origin) headers.set('Access-Control-Allow-Origin', origin);
    const end = (status: number) => new Response(null, { status, headers });
    if (req.method === 'OPTIONS') return end(204);
    if (req.method !== 'POST') return end(405);
    if (!(await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? 'local' })).success)
      return end(429);
    if (Number(req.headers.get('content-length')) > limit) return end(413);
    if (req.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
      return end(415);
    let parsedBody;
    try {
      parsedBody = await body(req);
    } catch {
      return end(400);
    }
    if (!parsedBody) return end(413);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const mcp = server();
    try {
      await mcp.connect(transport);
      const res = await transport.handleRequest(req, { parsedBody });
      res.headers.forEach((v, k) => headers.set(k, v));
      return new Response(res.body, { status: res.status, headers });
    } catch {
      return end(400);
    } finally {
      await mcp.close();
    }
  },
};
