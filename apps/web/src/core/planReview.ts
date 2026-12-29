import { layerOf } from './companions';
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
import { fmtFtIn, fmtLen, type UnitSystem } from './units';
import { lightLevelOf, plantFit, spotConditions, MONTHS } from './plants';
import { rankSwaps, swapItems } from './swaps';

function reference(s: Species, field: string): Source {
  const citation = Object.entries(s.fieldCitations ?? {}).find(([key]) =>
    key.startsWith(field + '.'),
  )?.[1]?.citations[0];
  return citation
    ? {
        source: new URL(citation.url).hostname.replace(/^www\./, ''),
        url: citation.url,
        checked: citation.accessed,
      }
    : { source: `${s.commonName} · regional ${field} estimate`, url: regional, checked };
}
const regional =
  'https://github.com/nock4/four-seasons-total-gardening/blob/main/regions/us-mi-se/species.json';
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
    heightChange?: string;
    loss?: string;
    detail?: string;
    reviewMonth?: number;
  };
};
const names = (list: Species[]) =>
  list
    .slice(0, 3)
    .map((s) => s.commonName)
    .join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
const unique = <T>(items: T[]) => [...new Set(items)];
export function reviewPlan(
  session: Pick<Session, 'project' | 'report'>,
  ctx: EngineContext,
  units: UnitSystem = 'ft',
) {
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
      typeof r === 'string'
        ? {
            source: r,
            url: r === design ? 'https://openlibrary.org/isbn/9781604693706' : undefined,
          }
        : { source: r.source, url: r.url, checked: r.checked },
    );
    const f: Finding = {
      section,
      severity,
      sentence,
      why,
      sources: [...new Map(sources.map((r) => [r.source + r.url, r])).values()].sort(
        (a, b) => Number(!!b.url) - Number(!!a.url),
      ),
    };
    findings.push(f);
    return f;
  }
  const crops = unique(items.flatMap((i) => cultivatedById.get(i.speciesId) ?? []));
  const kitchen =
    ['kitchen-garden', 'potager', 'herb-garden', 'edible-garden'].includes(p.styleId ?? '') ||
    (crops.length > 0 &&
      crops.filter((c) => c.category !== 'ornamental').length > (plants.length + crops.length) / 2);
  const unsuitable = new Set(
    items
      .filter((i) => i.plant && i.spots.some((x) => plantFit(i.plant!, x).level !== 'good'))
      .map((i) => i.speciesId),
  );
  const winter = (s: Species) => !['unknown', 'collapsed'].includes(winterState(s));
  function strengths(s: Species) {
    const w = s.wildlifeEvidence;
    return [
      w?.keystone && 'keystone group',
      w?.keystone?.specialistBees && 'specialist bee pollen',
      w?.caterpillarHost && 'caterpillar host',
      w?.birdFood?.seasons.includes('winter') && 'winter bird food',
      winter(s) && 'winter structure',
      s.bloom.months.length > 0 && `blooms ${s.bloom.months.map((m) => MONTHS[m - 1]).join(', ')}`,
    ].filter(Boolean);
  }
  let calendarFinding: Finding | undefined, winterFinding: Finding | undefined;
  function propose(f: Finding, note: string, commands: Command[], target?: Species, old?: Species) {
    const after = previewCommands(p, commands, ctx);
    if (!after) return false;

    if (
      after.report.issues.some(
        (i) =>
          i.severity !== 'info' &&
          !session.report.issues.some(
            (j) =>
              j.code === i.code &&
              (j.message === i.message ||
                // A partial fix changes the text, but the engine still counts one open check.
                (i.code === 'W_BLOOM_GAP' &&
                  f === calendarFinding &&
                  plants.every(
                    (s) =>
                      s !== old ||
                      items.filter((i) => i.speciesId === s.id).length > 1 ||
                      s.bloom.months.every(
                        (m) =>
                          target?.bloom.months.includes(m) ||
                          plants.some((other) => other !== s && other.bloom.months.includes(m)),
                      ),
                  ))),
          ),
      )
    )
      return false;
    const diff = diffPlans(session, after, species, ctx);
    const month =
      f === calendarFinding
        ? target?.bloom.months.filter((m) => gaps.includes(MONTHS[m - 1]!)).sort((a, b) => a - b)[0]
        : undefined;

    const remaining = old
      ? swapItems(after.project).filter((i) => i.speciesId === old.id).length
      : 0;
    const loss =
      old &&
      `${old.commonName}${strengths(old).length ? ` (${strengths(old).join(', ')})` : ''}. ${remaining} ${remaining === 1 ? 'planting remains' : 'plantings remain'}.`;
    const gapPreview = (s: Species) =>
      gaps
        .map((label) => {
          const m = MONTHS.indexOf(label) + 1;
          return `${new Date(2026, m - 1, 1).toLocaleString('en-US', { month: 'long' })} native blooms: none → ${s.bloom.months.includes(m) ? s.commonName : 'none'}`;
        })
        .join('. ');
    const height = (s: Species) => `${fmtFtIn(s.size.height, units)} (${s.form.kind})`;
    f.proposal = {
      note: month ? gapPreview(target!) : `${f.sentence} ${note}`,
      commands,
      diff,
      loss,
      heightChange: old && target ? `${height(old)} → ${height(target)}` : undefined,
      detail: target ? 'Toxicity: not checked yet.' : undefined,
      reviewMonth: month || (f === winterFinding ? 1 : target?.bloom.months[0]) || 0,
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
    const choices: { old: Species; next: Species; id: string; score: number }[] = [];
    for (const i of items) {
      const old = i.plant;
      if (
        !old ||
        (!only && unsuitable.has(old.id)) ||
        !i.spots.length ||
        (only ? i.id !== only : accept(old))
      )
        continue;
      let list = candidates.get(i.id);
      if (!list) {
        list = rankSwaps(old, species, i.spots)
          .map((x) => catalog.get(x.id)!)
          .filter(
            (s) =>
              layerOf(s) === layerOf(old) &&
              // Unmarked light isn't proof that a shade plant can replace a sun plant.
              (i.spots.every((x) => x.sunHours !== undefined) ||
                old.light.levels.every((l) => s.light.levels.includes(l))) &&
              !unsuitable.has(s.id) &&
              !s.cautions?.length &&
              (!s.toxic.note || s.toxic.note === 'Not checked yet.') &&
              (!p.site.defaults.noCare || careEvidence[s.id]),
          );
        candidates.set(i.id, list);
      }
      for (const next of list.filter(accept).slice(0, 3)) {
        const ratio = next.size.height / old.size.height;
        const score =
          Number(old.form.role !== next.form.role) * 10 +
          Number(ratio < 0.7 || ratio > 1.4) * 10 +
          strengths(old).length +
          Math.abs(Math.log(ratio));
        choices.push({ old, next, id: i.id, score });
      }
    }
    for (const { old, next, id } of choices.sort((a, b) => a.score - b.score)) {
      if (
        propose(
          f,
          `Try ${next.commonName} instead.`,
          [{ type: 'swapSpecies', ids: [id], to: next.id }],
          next,
          old,
        )
      )
        return;
    }
    const noSwap = () => {
      f.why += ' No good swap in our data for this spot.';
    };
    if (only || !openBed || p.site.defaults.noCare) return noSwap();
    const at = pointOnSurface(shapeOf(openBed.polygon));
    const target = species.find(
      (s) =>
        s.nativity.regionNative &&
        s.form.unit === 'plug' &&
        !s.toxic.toxic &&
        !unsuitable.has(s.id) &&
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
    if (!f.proposal) noSwap();
  }
  function wildlife(
    field: 'keystone' | 'caterpillarHost' | 'birdFood',
    topic: string,
    why: string,
    accept: (s: Species) => boolean,
  ) {
    const matches = plants.filter(accept);
    const genera = unique(matches.map((s) => s.wildlifeEvidence?.keystone?.genus).filter(Boolean));
    const grouped = genera.map(
      (genus) =>
        `${genus} (${matches
          .filter((s) => s.wildlifeEvidence?.keystone?.genus === genus)
          .map((s) => s.commonName)
          .join(', ')})`,
    );
    const label =
      field === 'keystone'
        ? `${genera.length} ${genera.length === 1 ? 'group' : 'groups'}: ${grouped.join('; ')}`
        : names(matches);
    const f = add(
      'Wildlife',
      matches.length ? 'strength' : 'note',
      matches.length ? `${topic}: ${label}.` : `${topic}: none on record here.`,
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
    if (!matches.length) {
      swap(f, accept);
      if (f.proposal) f.severity = 'suggestion';
      else findings.pop();
    }
  }
  const gaps = MONTHS.slice(3, 10).filter(
    (_, i) => !plants.some((s) => s.bloom.months.includes(i + 4)),
  );
  const bloom = plants.map((s) => reference(s, 'bloom'));
  if (!kitchen && plants.length) {
    wildlife(
      'keystone',
      'Keystone plants',
      'These groups feed many kinds of caterpillars, which birds feed to their young.',
      (s) => !!s.wildlifeEvidence?.keystone,
    );
    wildlife(
      'caterpillarHost',
      'Caterpillar hosts',
      'Caterpillars need particular plants to eat, not just flowers.',
      (s) => !!s.wildlifeEvidence?.caterpillarHost,
    );
    calendarFinding = add(
      'Wildlife',
      gaps.length ? 'suggestion' : 'strength',
      gaps.length
        ? `No native blooms listed for ${gaps.join(', ')}.`
        : 'Native blooms are listed every month Apr–Oct.',
      'Overlapping bloom times help keep pollen available. Dates are estimates.',
      [{ source: 'Regional plant list · bloom calendar', url: regional }, ...bloom],
    );
    if (gaps.length)
      swap(calendarFinding, (s) => s.bloom.months.some((m) => gaps.includes(MONTHS[m - 1]!)));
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
    const standing = plants.filter(winter);
    winterFinding = add(
      'Looks',
      standing.length ? 'strength' : 'suggestion',
      standing.length
        ? `Winter shapes: ${names(standing)}.`
        : 'No standing winter shapes are recorded.',
      'Stems and seed heads can keep the bed visible in winter.',
      [design, 'Plant cards · January appearance'],
    );
    if (!standing.length) swap(winterFinding, winter);
  }
  const repeats = unique(items.map((i) => i.speciesId))
    .filter((id) => items.filter((i) => i.speciesId === id).length > 1)
    .flatMap((id) => catalog.get(id)?.commonName ?? cultivatedById.get(id)?.commonName ?? []);
  if (repeats.length || (!unsuitable.size && plants.length > 0))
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
        'Plan · group centers and mature heights',
        reference(front, 'size'),
        reference(back, 'size'),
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
  }
  const access =
    g.paths.length ||
    p.objects.some((o) => /bench|chair|seat/.test(o.typeId)) ||
    p.site.hardscape.some((h) => /walk|path/.test(h.kind));
  add(
    'Looks',
    access ? 'strength' : 'suggestion',
    access
      ? 'The plan includes a walk or a seat.'
      : kitchen
        ? 'Leave a path for harvesting.'
        : 'Consider a path or a place to sit.',
    kitchen
      ? 'Leave room to reach your crops without stepping into the beds.'
      : 'Where would you like to see the flowers up close?',
    ['Plan · paths, paving and seats'],
  );
  const ordinary = crops.filter((c) => !c.midwestFlag && !c.invasiveStatus.warning);
  if (ordinary.length)
    add(
      'Fit',
      'note',
      `These plants are non-native: ${ordinary.map((c) => c.commonName).join(', ')}.`,
      kitchen
        ? 'Check the growing conditions for each crop before planting.'
        : 'They don’t count toward native bloom coverage.',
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
        [{ source: `${c.commonName} · growing conditions`, url: c.sources[0], checked }],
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
          'Choose a different spot or a plant better suited to these conditions.',
          [reference(s, field), { source: 'Plan zones', checked }],
        );
        swap(f, () => true, i.id);
      }
    }
    const d = g.drifts.find((d) => d.id === i.id);
    if (!d || unsuitable.has(s.id)) continue;
    const count = Math.max(1, Math.round(area(shapeOf(d.polygon)) / s.size.spacing ** 2));
    if (d.count > count * 1.6 || d.count < count * 0.6) {
      const tight = d.count > count;
      const f = add(
        'Fit',
        'suggestion',
        `${s.commonName} looks ${tight ? 'crowded' : 'widely spaced'} at ${d.count} plants.`,
        `${fmtLen(s.size.spacing, units)} apart would give about ${count} in this patch.${seen.size ? ' Check growing conditions first.' : ''}`,
        [reference(s, 'size'), 'Plan area'],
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
      [
        {
          source: 'Regional no-care plant profiles',
          url: 'https://github.com/nock4/four-seasons-total-gardening/tree/main/regions/us-mi-se',
          checked: careChecked,
        },
      ],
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
  const order = { warning: 0, suggestion: 1, strength: 2, note: 3 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return { findings };
}
