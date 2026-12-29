import {
  area,
  contains,
  shapeOf,
  siteParts,
  pointOnSurface,
  careEvidence,
  careChecked,
  type EngineContext,
} from '@fstg/engine';
import { species, cultivatedById } from '@fstg/region-us-mi-se';
import type { Command, Species } from '@fstg/schemas';
import { previewCommands, diffPlans } from './ai';
import type { Session } from './session';
import { winterState } from './winter';
import { colourDistance } from './key';
import { lightLevelOf, plantFit, spotConditions, MONTHS } from './plants';
import { rankSwaps, swapItems } from './swaps';
import { sourceName } from './card';

const palette: Record<string, string> = {
  white: '#ffffff',
  pink: '#ed99b7',
  purple: '#975bb7',
  blue: '#587bcf',
  yellow: '#f5d245',
  orange: '#ed8834',
  red: '#ca4040',
  green: '#8da558',
};
function swatch(s: Species) {
  return (
    s.bloom.colourName ??
    Object.keys(palette).sort(
      (a, b) =>
        colourDistance(s.bloom.colour, palette[a]!) - colourDistance(s.bloom.colour, palette[b]!),
    )[0]!
  );
}
const design = 'Oudolf & Kingsbury, Planting: A New Perspective (2013)';
const checked = '2026-12-29'; // local rules and field comparison, not a publisher access date
const catalog = new Map(species.map((s) => [s.id, s]));
type Source = { source: string; url?: string; checked?: string };
type Finding = {
  section: 'Wildlife' | 'Looks' | 'Fit';
  severity: 'strength' | 'suggestion' | 'warning' | 'note';
  sentence: string;
  why: string;
  sources: Source[];
  proposal?: {
    note: string;
    commands: Command[];
    diff: ReturnType<typeof diffPlans>;
    safety?: string;
  };
};
const names = (list: Species[]) =>
  list
    .slice(0, 3)
    .map((s) => s.commonName)
    .join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
const unique = <T>(items: T[]) => [...new Set(items)];
export function reviewPlan(session: Pick<Session, 'project' | 'report'>, ctx: EngineContext) {
  const p = session.project,
    g = p.planting,
    findings: Finding[] = [];
  const groups = [...g.drifts, ...g.matrix];
  const items = swapItems(p)
    .filter((i) => !g.drifts.some((d) => d.id === i.id && !d.count))
    .map((i) => {
      const group = groups.find((d) => d.id === i.id);
      const points = group
        ? siteParts(p, group.polygon).map((part) => pointOnSurface(part))
        : i.points;
      return {
        ...i,
        spots: points.map((at) => spotConditions(p, at)),
        plant: catalog.get(i.speciesId),
      };
    });
  const plants = unique(items.flatMap((i) => i.plant ?? []));
  function add(
    section: Finding['section'],
    severity: Finding['severity'],
    sentence: string,
    why: string,
    refs: (Source | string)[],
  ) {
    const sources = refs.map((r) =>
      typeof r === 'string' ? { source: r } : { source: r.source, url: r.url, checked: r.checked },
    );
    const f: Finding = {
      section,
      severity,
      sentence,
      why,
      sources: [...new Map(sources.map((r) => [r.source + r.url, r])).values()],
    };
    findings.push(f);
    return f;
  }
  function propose(f: Finding, note: string, commands: Command[], target?: Species) {
    const after = previewCommands(p, commands, ctx);
    if (!after) return false;
    const diff = diffPlans(session, after, species, ctx);
    if (
      after.report.issues.some(
        (i) =>
          i.severity !== 'info' &&
          !session.report.issues.some((j) => j.code === i.code && j.message === i.message),
      )
    )
      return false;
    f.proposal = {
      note,
      commands,
      diff,
      ...(target ? { safety: 'Toxicity: not checked yet.' } : {}),
    };
    return true;
  }
  // Only add to an empty bed. The engine still checks the proposed position.
  const openBed = g.beds.find(
    (b) =>
      !items.some((i) => i.points.some((pt) => contains(shapeOf(b.polygon), pt))) &&
      !groups.some((d) => d.polygon.some((pt) => contains(shapeOf(b.polygon), pt))),
  );
  const candidates = new Map<string, Species[]>();
  function swap(f: Finding, accept: (s: Species) => boolean, only?: string) {
    for (const i of items) {
      const old = i.plant;
      if (!old || !i.spots.length || (only ? i.id !== only : accept(old))) continue;
      let list = candidates.get(i.id);
      if (!list) {
        list = rankSwaps(old, species, i.spots)
          .map((x) => catalog.get(x.id)!)
          .filter(
            (s) =>
              !s.cautions?.length &&
              (!s.toxic.note || s.toxic.note === 'Not checked yet.') &&
              (!p.site.defaults.noCare || careEvidence[s.id]),
          );
        candidates.set(i.id, list);
      }
      const next = list.find(accept);
      if (
        next &&
        propose(
          f,
          `Replace ${old.commonName} with ${next.commonName} in one planting.`,
          [{ type: 'swapSpecies', ids: [i.id], to: next.id }],
          next,
        )
      )
        return;
    }
    if (only || !openBed || p.site.defaults.noCare) return;
    const at = pointOnSurface(shapeOf(openBed.polygon));
    const target = species.find(
      (s) =>
        s.nativity.regionNative &&
        s.form.unit === 'plug' &&
        !s.toxic.toxic &&
        !s.cautions?.length &&
        accept(s) &&
        plantFit(s, spotConditions(p, at)).level === 'good',
    );
    if (target)
      propose(
        f,
        `Add one ${target.commonName} in bed ${g.beds.indexOf(openBed) + 1}.`,
        [{ type: 'placePlant', id: `review-${g.plants.length + 1}`, speciesId: target.id, at }],
        target,
      );
  }
  function wildlife(
    field: 'keystone' | 'caterpillarHost' | 'birdFood',
    topic: string,
    why: string,
    accept: (s: Species) => boolean,
  ) {
    const matches = plants.filter(accept);
    const f = add(
      'Wildlife',
      matches.length ? 'strength' : 'note',
      matches.length ? `${topic}: ${names(matches)}.` : `${topic}: none on record here.`,
      why,
      [
        'Regional wildlife records · missing entries are unknown',
        {
          source: 'National Wildlife Federation · Power Plants',
          url: 'https://nwf.org/Magazines/National-Wildlife/2022/April-May/Conservation/Keystone-Plants',
        },
        ...matches.flatMap((s) => s.wildlifeEvidence?.[field] ?? []),
      ],
    );
    if (!matches.length) swap(f, accept);
  }
  wildlife(
    'keystone',
    'Keystone plant groups',
    'These groups feed many kinds of caterpillars, which birds feed to their young.',
    (s) => !!s.wildlifeEvidence?.keystone,
  );
  wildlife(
    'caterpillarHost',
    'Caterpillar hosts',
    'Caterpillars need particular plants to eat, not just flowers.',
    (s) => !!s.wildlifeEvidence?.caterpillarHost,
  );
  const gaps = MONTHS.slice(3, 10).filter(
    (_, i) => !plants.some((s) => s.bloom.months.includes(i + 4)),
  );
  const bloom = plants.map((s) => `${s.commonName} · bloom months (${sourceName(s.bloom.src)})`);
  const calendar = add(
    'Wildlife',
    gaps.length ? 'suggestion' : 'strength',
    gaps.length
      ? `No native blooms listed for ${gaps.join(', ')}.`
      : 'Native blooms are listed every month Apr–Oct.',
    'Overlapping bloom times help keep pollen available. Dates are estimates.',
    ['Regional native bloom calendar', ...bloom],
  );
  if (gaps.length) swap(calendar, (s) => s.bloom.months.some((m) => gaps.includes(MONTHS[m - 1]!)));
  wildlife(
    'birdFood',
    'Winter food for birds',
    'Birds can use seed or fruit left on the plant.',
    (s) => !!s.wildlifeEvidence?.birdFood?.seasons.includes('winter'),
  );
  wildlife(
    'keystone',
    'Plants for specialist bees',
    'Some bees collect pollen from only a few plant groups.',
    (s) => !!s.wildlifeEvidence?.keystone?.specialistBees,
  );
  const winter = (s: Species) => !['unknown', 'collapsed'].includes(winterState(s));
  const standing = plants.filter(winter);
  const structure = add(
    'Looks',
    standing.length ? 'strength' : 'suggestion',
    standing.length
      ? `Winter shapes: ${names(standing)}.`
      : 'No standing winter shapes are recorded.',
    'Branches, leaves and seed heads give a bed shape after flowering.',
    [design, 'Plant cards · January appearance'],
  );
  if (!standing.length) swap(structure, winter);
  const repeats = unique(items.map((i) => i.speciesId))
    .filter((id) => items.filter((i) => i.speciesId === id).length > 1)
    .flatMap((id) => catalog.get(id)?.commonName ?? cultivatedById.get(id)?.commonName ?? []);
  add(
    'Looks',
    repeats.length ? 'strength' : 'suggestion',
    repeats.length
      ? `Repeated plantings: ${repeats.slice(0, 3).join(', ')}.`
      : 'Try repeating a plant in separate groups.',
    'A familiar shape can tie different parts of the garden together.',
    [design, 'Plan · planting groups'],
  );
  const layers = g.beds.flatMap((b, index) => {
    const row = items
      .flatMap((i) =>
        i.plant && contains(shapeOf(b.polygon), i.points[0]!)
          ? [{ item: i, s: i.plant, y: i.points[0]![1] }]
          : [],
      )
      .sort((a, b) => b.y - a.y);
    const front = row[0],
      back = row.at(-1);
    if (!front || !back || front.y - back.y < 0.4) return [];
    return [{ front: front.s, back: back.s, index, a: front.item, b: back.item }];
  });
  const pair = layers.find((l) => l.front.size.height > l.back.size.height) ?? layers[0];
  if (pair) {
    const { front, back, index } = pair;
    const rises = front.size.height < back.size.height;
    const layer = add(
      'Looks',
      rises ? 'strength' : 'suggestion',
      `Bed ${index + 1} from the bottom of the plan: ${front.commonName} in front, ${back.commonName} behind.`,
      rises
        ? 'The taller plant sits behind the shorter one.'
        : 'Try shorter plants in front so you can see both layers.',
      [
        design,
        'Plan · group centres and mature heights',
        sourceName(front.size.src),
        sourceName(back.size.src),
      ],
    );
    const { a, b } = pair;
    if (
      front.size.height > back.size.height &&
      [a, b].every((i) => g.plants.some((x) => x.id === i.id)) &&
      plantFit(front, b.spots[0]!).level === 'good' &&
      plantFit(back, a.spots[0]!).level === 'good'
    )
      propose(
        layer,
        `Move ${front.commonName} behind ${back.commonName} by exchanging their places.`,
        [
          { type: 'moveItem', id: a.id, to: b.points[0]! },
          { type: 'moveItem', id: b.id, to: a.points[0]! },
        ],
      );
  } else
    add(
      'Looks',
      'note',
      'There aren’t two clear rows to compare.',
      'From your usual viewpoint, low plants in front leave taller ones visible.',
      [design, 'Plan · bed outlines and plant positions'],
    );
  const access =
    g.paths.length ||
    p.objects.some((o) => /bench|chair|seat/.test(o.typeId)) ||
    p.site.hardscape.some((h) => /walk|path/.test(h.kind));
  add(
    'Looks',
    access ? 'strength' : 'suggestion',
    access ? 'The plan includes a walk or a seat.' : 'Consider a path or a place to sit.',
    'Where would you like to see the flowers up close?',
    ['Plan · paths, paving and seats'],
  );
  for (const [label, months] of [
    ['Spring', [4, 5]],
    ['Summer', [6, 7, 8]],
    ['Fall', [9, 10]],
  ] as const) {
    const colors = unique(
      plants.flatMap((s) => (months.some((m) => s.bloom.months.includes(m)) ? [swatch(s)] : [])),
    );
    if (colors.length)
      add(
        'Looks',
        'note',
        `${label} plan colours include ${colors.slice(0, 4).join(', ')}.`,
        'Repeating a colour can link beds in bloom.',
        [design, 'Approximate colours from the bloom swatches', ...bloom],
      );
  }
  const crops = unique(items.flatMap((i) => cultivatedById.get(i.speciesId) ?? []));
  const ordinary = crops.filter((c) => !c.midwestFlag && !c.invasiveStatus.warning);
  if (ordinary.length)
    add(
      'Fit',
      'note',
      `These plants are non-native: ${ordinary.map((c) => c.commonName).join(', ')}.`,
      `They don’t count toward native bloom coverage.`,
      ordinary.map((c) => ({
        source: c.commonName + ' · regional plant list',
        url: c.nativity.evidence[0]?.url,
        checked: c.nativity.evidence[0]?.accessed,
      })),
    );
  for (const c of crops) {
    const spots = items.filter((i) => i.speciesId === c.id).flatMap((i) => i.spots);
    const mismatch = [
      spots.some(
        (x) =>
          x.sunHours !== undefined &&
          (x.sunHours < c.light.minSunHours || !c.light.levels.includes(lightLevelOf(x.sunHours))),
      )
        ? 'sun'
        : null,
      spots.some((x) => x.moisture && c.moisture && !c.moisture.includes(x.moisture))
        ? 'moisture'
        : null,
      spots.some(
        (x) =>
          (x.texture && c.soil.textures && !c.soil.textures.includes(x.texture)) ||
          (x.drainage && c.soil.drainage && !c.soil.drainage.includes(x.drainage)),
      )
        ? 'soil'
        : null,
    ].filter(Boolean);
    if (mismatch.length)
      add(
        'Fit',
        'warning',
        `Check ${mismatch.join(' and ')} for ${c.commonName} (non-native).`,
        'At least one planting is outside its listed range.',
        [{ source: `${c.commonName} · growing conditions and plan zones`, checked }],
      );
    if (ordinary.includes(c)) continue;
    const risk = c.invasiveStatus;
    const warning =
      risk.warning || (c.midwestFlag ? 'Listed by the Midwest Invasive Plant Network.' : '');
    add(
      'Fit',
      warning ? 'warning' : 'note',
      `${c.commonName} is non-native.`,
      warning || 'Keep it if you meant to include non-native plants.',
      [...(risk.warningSources ?? []), ...risk.sources].map((url) => ({
        url,
        source: new URL(url).hostname,
        checked: risk.checked,
      })),
    );
  }
  for (const i of items) {
    const s = i.plant;
    if (!s) continue;
    const seen = new Set<string>();
    for (const spot of i.spots) {
      const fit = plantFit(s, spot);
      for (const reason of fit.reasons
        .map((r) => r.replace(/^It wants/, s.commonName + ' wants'))
        .filter((r) => r.startsWith(s.commonName))) {
        if (seen.has(reason)) continue;
        seen.add(reason);
        const field =
          reason.includes('hours of sun') || reason.includes(' prefers ')
            ? 'light'
            : reason.includes(' likes ')
              ? 'water'
              : 'soil';
        const f = add(
          'Fit',
          'warning',
          reason,
          `Planting ${items.indexOf(i) + 1} falls outside its listed growing conditions.`,
          [{ source: `Plan zone · ${field} · ${sourceName(s[field].src)}`, checked }],
        );
        swap(f, () => true, i.id);
      }
    }
    const d = g.drifts.find((d) => d.id === i.id);
    if (!d) continue;
    const count = Math.max(1, Math.round(area(shapeOf(d.polygon)) / s.size.spacing ** 2));
    if (d.count > count * 1.6 || d.count < count * 0.6) {
      const tight = d.count > count;
      const f = add(
        'Fit',
        'suggestion',
        `${s.commonName} looks ${tight ? 'crowded' : 'widely spaced'} at ${d.count} plants.`,
        `${Math.round(s.size.spacing * 100)} cm apart would give about ${count} in this patch.${seen.size ? ' Check growing conditions first.' : ''}`,
        [`Plan area · spacing (${sourceName(s.size.src)})`],
      );
      if (!seen.size)
        propose(f, `Re-space ${s.commonName} from ${d.count} to ${count} plants.`, [
          { type: 'updateItem', id: d.id, set: { count } },
        ]);
    }
  }
  if (p.site.defaults.noCare) {
    const unknown = plants.filter((s) => !careEvidence[s.id]);
    add(
      'Fit',
      unknown.length ? 'suggestion' : 'note',
      unknown.length
        ? `Not checked for no-care planting: ${names(unknown)}.`
        : 'No-care planting is on.',
      'Even a low-care bed needs water while roots settle.',
      [{ source: 'Regional no-care plant profiles', checked: careChecked }],
    );
  }
  if (!findings.some((f) => f.section === 'Fit'))
    add(
      'Fit',
      'note',
      'No conflicts found in the conditions checked.',
      'Unmarked light, moisture and soil still need checking.',
      ['Plan zones · regional plant requirements'],
    );
  if (!plants.length) {
    const other = findings.filter(
      (f) => f.section !== 'Wildlife' && !f.sentence.startsWith('No standing winter'),
    );
    add(
      'Wildlife',
      'note',
      'No regional native plants to check yet.',
      'The host, bloom and bird food records cover native plants only.',
      ['Regional wildlife records and bloom calendar'],
    );
    return { findings: [findings.at(-1)!, ...other] };
  }
  return { findings };
}
