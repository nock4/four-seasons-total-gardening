import {
  bbox,
  compute,
  ringToVecs,
  objectFootprint,
  shapeOf,
  type Shape,
  type EngineContext,
} from '@fstg/engine';
import { species } from '@fstg/region-us-mi-se';
import { plantKey } from '../../web/src/core/key';
import type { Session } from '../../web/src/core/session';

// No canvas in workerd. Only computed geometry and public key colours enter the SVG.
const speciesById = new Map(species.map((s) => [s.id, s]));
export function picture(
  { project: p, report }: Pick<Session, 'project' | 'report'>,
  ctx: EngineContext,
) {
  const c = compute(p, ctx);
  const key = plantKey(p, report.totals, speciesById);
  const colours = new Map(key.map((e) => [e.id, e.colour]));
  const colour = (id: string) => colours.get(id) ?? '#598458';
  const [x, y, r, b] = bbox(p.site.lot);
  const path = (shape: Shape, fill: string) =>
    `<path fill="${fill}" fill-rule="evenodd" d="${shape.map((ring) => 'M' + ringToVecs(ring).join('L') + 'Z').join('')}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 0.2} ${y - 0.2} ${r - x + 0.4} ${b - y + 0.4}" stroke="#374832" stroke-width=".018">${path(c.region, '#dce6be')}${path(c.hard, '#d3c9b8')}${path(c.house, '#998778')}${path(c.beds, '#edd7b7')}${path(c.rain, '#b9d6df')}${path(c.pathUnion, '#ddd1bc')}${p.objects.map((o) => path(shapeOf(objectFootprint(o, ctx.objects?.[o.typeId])), ctx.objects?.[o.typeId]?.category === 'path' ? '#b0a597' : '#826045')).join('')}${[...c.matrix, ...c.drifts].map((m) => path(m.shape, colour(m.speciesId))).join('')}${[...c.points, ...c.shrubs, ...c.trees].map((q) => `<circle cx="${q.at[0]}" cy="${q.at[1]}" r="${'crown' in q ? q.crown / 2 : 0.17}" fill="${colour(q.speciesId ?? '')}" opacity="${'crown' in q ? 0.4 : 1}"/>`).join('')}</svg>`;
  const feet = (m: number) => Math.round(m / 0.3048) || '<1';
  const beds = p.planting.beds.map(({ polygon }) => {
    const [left, top, right, bottom] = bbox(polygon);
    return `${feet(right - left)} × ${feet(bottom - top)} ft`;
  });
  const { low, high } = report.totals!.cost;
  return {
    svg,
    legend: key.map(({ name, colour }) => ({ name, colour })),
    beds,
    estimate: `About $${Math.floor(low)}–$${Math.ceil(high)} in plants (estimate)`,
  };
}
export const resource = {
  name: 'Garden preview',
  uri: 'ui://fstg/plan.html',
  mimeType: 'text/html;profile=mcp-app',
};
// MCP Apps 2026-01-26. No external scripts, fetches, persistence or write capability.
export const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{background:#f8f3e7;color:#3a3530;font:15px/1.45 system-ui;padding:16px;margin:0;overflow-wrap:anywhere}
h1{font:bold 24px Georgia;margin:0}
img:not([hidden]){display:block;width:100%;max-height:300px;margin:6px auto;object-fit:contain}
ul,section{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center}
ul{list-style:none;padding:0;font-size:14px;margin:0 0 12px;justify-content:center}
li{display:flex;align-items:center;gap:6px}
li:before{content:'';flex:none;width:10px;height:10px;border-radius:50%;border:1px solid #374832;background-color:var(--dot)}
section{justify-content:space-between;border-top:1px solid #d4cab6;padding-top:12px}
section:empty,ul:empty,p:empty{display:none}
p{white-space:pre-line;margin:10px 0;text-wrap:pretty}
button{width:100%;margin-top:4px;font:inherit;font-weight:bold;padding:12px;border:0;background:#4b6046;color:white;border-radius:6px;cursor:pointer}
button:focus-visible{outline:3px solid #735509;outline-offset:3px}</style>
<h1>Garden preview</h1><img hidden alt="Garden planting plan seen from above"><ul aria-label="Plant colours"></ul><section></section><p role="status">Waiting for the plan.</p><button hidden>Open in Four Seasons</button><script>
const send=(method,params,id)=>parent.postMessage({jsonrpc:'2.0',method,params,id},'*');
const statusLine=document.querySelector('p'), button=document.querySelector('button'), image=document.querySelector('img');
addEventListener('message',({source,data:m})=>{
 if(source!==parent||m?.jsonrpc!=='2.0')return;
 if(m.id===1&&m.result){
   send('ui/notifications/initialized',{});
   new ResizeObserver(()=>send('ui/notifications/size-changed',{height:document.body.offsetHeight})).observe(document.body);
 }
 if(m.id===2&&m.error)statusLine.textContent+='\\nOpen the preview link in the chat.';
 if(m.method!=='ui/notifications/tool-result')return;
 const legend=document.querySelector('ul'), summary=document.querySelector('section');
 const d=m.params?.structuredContent;button.hidden=image.hidden=true;legend.replaceChildren();summary.replaceChildren();
 if(!d?.svg){statusLine.textContent=d?.error||'Check the reply in the chat.';return}
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(d.svg);image.hidden=false;
 for(const {name,colour} of d.legend){
   const item=document.createElement('li');item.textContent=name;
   item.style.setProperty('--dot',colour);legend.append(item);
 }
 const estimate=document.createElement('strong');estimate.textContent=d.estimate;summary.append(estimate);
 if(d.beds.length){
   const size=document.createElement('span');size.textContent=(d.beds.length===1?'Bed: ':'Beds: ')+d.beds.join(', ');summary.append(size);
 }
 statusLine.textContent=[...d.safetyLines,...d.checks.map(c=>c.message)].join('\\n');
 if(/^https:\\/\\/four-seasons-total-gardening\\.pages\\.dev\\/#\\/(plan|propose)\\?v=1&d=[\\w-]+$/.test(d.link)){
 button.hidden=false;button.onclick=()=>send('ui/open-link',{url:d.link},2)}
});
send('ui/initialize',{appInfo:{name:'Four Seasons',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},1);
</script></html>`;
