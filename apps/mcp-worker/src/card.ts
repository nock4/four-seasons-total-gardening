import { bbox, compute, ringToVecs, type Shape, type EngineContext } from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import { plantKey } from '../../web/src/core/key';
import type { Session } from '../../web/src/core/session';

// No canvas in workerd. Only computed geometry and public key colours enter the SVG.
export function picture(
  { project: p, report }: Pick<Session, 'project' | 'report'>,
  ctx: EngineContext,
) {
  const c = compute(p, ctx);
  const colours = new Map(
    plantKey(p, report.totals, new Map(species.map((s) => [s.id, s]))).map((e) => [e.id, e.colour]),
  );
  const colour = (id: string) => colours.get(id) ?? '#598458';
  const [x, y, r, b] = bbox(p.site.lot);
  const path = (shape: Shape, fill: string) =>
    `<path fill="${fill}" fill-rule="evenodd" d="${shape.map((ring) => 'M' + ringToVecs(ring).join('L') + 'Z').join('')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 0.2} ${y - 0.2} ${r - x + 0.4} ${b - y + 0.4}" stroke="#374832" stroke-width=".018">${path(c.region, '#dce6be')}${path(c.hard, '#d3c9b8')}${path(c.house, '#998778')}${path(c.beds, '#edd7b7')}${path(c.rain, '#b9d6df')}${path(c.pathUnion, '#ddd1bc')}${[...c.matrix, ...c.drifts].map((m) => path(m.shape, colour(m.speciesId))).join('')}${[...c.points, ...c.shrubs, ...c.trees].map((q) => `<circle cx="${q.at[0]}" cy="${q.at[1]}" r="${'crown' in q ? q.crown / 2 : 0.17}" fill="${colour(q.speciesId ?? '')}" opacity="${'crown' in q ? 0.4 : 1}"/>`).join('')}</svg>`;
}
export const resource = {
  name: 'Garden preview',
  uri: 'ui://fstg/plan.html',
  mimeType: 'text/html;profile=mcp-app',
};
// MCP Apps 2026-01-26. No external scripts, fetches, persistence or write capability.
export const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{background:#fffaf0;color:#213d2c;font:16px/1.45 system-ui;padding:16px;margin:0}h1{font: bold 25px Georgia;margin:0}img{width:100%;height:210px;margin:12px 0}p{white-space:pre-line;overflow-wrap:anywhere}button{font:inherit;font-weight:bold;padding:12px 18px;border:0;background:#214b36;color:white;border-radius:6px;cursor:pointer}button:focus-visible{outline:3px solid #ba592f;outline-offset:3px}</style>
<h1>Garden preview</h1><img hidden alt="Garden planting plan seen from above"><strong></strong><p role="status">Waiting for the plan.</p><button hidden>Open in Four Seasons</button><script>
const send=(method,params,id)=>parent.postMessage({jsonrpc:'2.0',method,params,id},'*');
const statusLine=document.querySelector('p'), button=document.querySelector('button'), image=document.querySelector('img');
addEventListener('message',({source,data:m})=>{
 if(source!==parent||m?.jsonrpc!=='2.0')return;
 if(m.id===1&&m.result)send('ui/notifications/initialized',{});
 if(m.id===2&&m.error)statusLine.textContent+='\\nOpen the preview link in the chat.';
 if(m.method!=='ui/notifications/tool-result')return;
 const d=m.params?.structuredContent;button.hidden=image.hidden=true;document.querySelector('strong').textContent='';
 if(!d?.svg){statusLine.textContent=d?.error||'Check the reply in the chat.';return}
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.svg);image.hidden=false;
 document.querySelector('strong').textContent='Estimate: $'+Math.floor(d.cost.low)+' to $'+Math.ceil(d.cost.high)+' · '+d.checks.length+(d.checks.length===1?' check':' checks');
 const notices=new Map();
 for(const p of d.safety){const note=[p.toxicity,...p.cautions].join(' ');notices.set(note,[...(notices.get(note)||[]),p.common])}
 statusLine.textContent=[...Array.from(notices,([note,names])=>names.join(', ')+': '+note),...d.checks.map(c=>c.severity+': '+c.message)].join('\\n\\n');
 if(/^https:\\/\\/four-seasons-total-gardening\\.pages\\.dev\\/#\\/(plan|propose)\\?v=1&d=[\\w-]+$/.test(d.link)){
 button.hidden=false;button.onclick=()=>send('ui/open-link',{url:d.link},2)}
});
send('ui/initialize',{appInfo:{name:'Four Seasons',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},1);
</script></html>`;
