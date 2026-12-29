import { invoke } from './tools';

const fields = new Map([
  ['plan', 'w d unit sun soil water goal budget deer salt'],
  ['plants', 'q sun soil water deer salt'],
  ['review', 'plan d'],
  ['style', 'plan d style scope seed noCare'],
  ['render.svg', 'plan d'],
]);
const root = 'https://four-seasons-total-gardening.pages.dev/';
export async function api(req: Request, url: URL, limit: () => Promise<boolean>) {
  const route = url.pathname.slice('/api/'.length);
  const allowed = fields.get(route)?.split(' ');
  const headers = {
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    Allow: 'GET',
  };
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
  if (!allowed) return fail(404, 'Unknown endpoint.');
  if (req.method !== 'GET') return fail(405, 'Use GET.');
  if (!(await limit())) return fail(429, 'Try again in a minute.');
  if (req.url.length > 10000) return fail(414, 'Shorten the request.');
  const params = url.searchParams;
  for (const [key, value] of params)
    if (!allowed.includes(key) || params.getAll(key).length !== 1 || !value)
      return fail(400, 'Use only documented fields once. Remove private details.');
  const { w, d, budget, q, plan, style, seed, noCare, ...rest } = Object.fromEntries(params);
  try {
    if (route === 'plants') {
      if (q && !/^[\p{L} .'-]{1,80}$/u.test(q)) return fail(400, 'Use a plant name only.');
      return Response.json(await invoke('search_plants', { ...rest, ...(q ? { text: q } : {}) }), {
        headers,
      });
    }
    let result: Record<string, unknown>;
    let link: string;
    if (route === 'plan') {
      if (!/^(pollinators?|flowers?|bees|butterflies)$/i.test(rest.goal ?? ''))
        return fail(400, 'Use goal=pollinators or flowers.');
      result = await invoke('make_plan', {
        ...rest,
        size: { width: Number(w), depth: Number(d) },
        budget: Number(budget),
      });
      link = String(result.link);
    } else {
      if (Boolean(plan) === Boolean(d)) return fail(400, 'Send one encoded plan or its d value.');
      link = plan ? (plan.startsWith('#') ? root + plan : plan) : `${root}#/plan?v=1&d=${d}`;
      if (route === 'render.svg') {
        const { svg } = await invoke('render_plan', { garden: link });
        return new Response(String(svg), {
          headers: { ...headers, 'Content-Type': 'image/svg+xml' },
        });
      }
      if (noCare !== undefined && !['true', 'false'].includes(noCare))
        return fail(400, 'Use true or false.');
      result =
        route === 'review'
          ? await invoke('review_plan', { garden: link })
          : await invoke('preview_style', {
              garden: link,
              styleId: style,
              ...rest,
              ...(seed ? { seed: Number(seed) } : {}),
              noCare: noCare === 'true',
            });
    }
    const picture = `${url.origin}/api/render.svg?d=${link.split('&d=')[1]}`;
    // The style sketch is an alternative, not a new garden or an applied edit.
    if (route === 'style')
      return Response.json({ original: { link, picture }, preview: result }, { headers });
    const { estimate, shopping, source, safetyLines, safety, checks, cost, beds, findings } =
      result;
    return Response.json(
      {
        link,
        picture,
        estimate,
        shopping,
        source,
        safetyLines,
        safety,
        checks,
        cost,
        beds,
        findings,
      },
      { headers },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    return fail(
      400,
      /^(Try a larger|No matching plugs|Invalid size\.|Remove location)/.test(message)
        ? message
        : 'Check dimensions, budget, site filters or encoded plan.',
    );
  }
}
