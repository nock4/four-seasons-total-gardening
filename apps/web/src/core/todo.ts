import { area, shapeOf, careEvidence, careStillFits, contextFromPack } from '@fstg/engine';
import type { Cultivated, Project, Species } from '@fstg/schemas';
import { carePlan, MONTHS, plantsInPlan, SEASONS, sources, yearsLabel } from './care';
import { escapeText, foldLine } from './ics';

import { calendarStart } from './phases';
import { species as pack, rules, styles } from '@fstg/region-us-mi-se';
const careContext = contextFromPack(pack, rules, styles);
interface Job {
  startTime?: number;
  msu?: string;
  title: string;
  plants: string[];
  detail: string;
  refs: string[];
}
const verbs: Record<string, string> = {
  Rest: 'Leave the garden standing',
  'Plan and order': 'Order plants for spring',
  'Thin plants that spread': 'Thin or divide spreading plants',
  'Seedlings next year?': 'Leave seed heads for birds',
  'One deep soak before the ground freezes': 'Water before the ground freezes',
  'Shrubs and trees: dead or broken wood only': 'Remove damaged branches',
  'Water at planting': 'Water new plants',
  'Leave stems standing for winter': 'Leave stems standing for insects',
};

export const frostNote = 'Indoor starts assume a mid-May last frost in southern Lower Michigan.';

export function todo(
  p: Project,
  species: Map<string, Species>,
  crops: Cultivated[],
  now: Date,
  date = '',
) {
  const placed = plantsInPlan(p, species);
  const natives = placed.filter((s) => !s.id.startsWith('user:'));
  const missing = placed.filter((s) => s.id.startsWith('user:')).map((s) => s.commonName);
  const plan = carePlan(natives, { roadSalt: !!p.site.defaults.roadSalt });
  const cover =
    !!p.site.defaults.noCare &&
    !crops.length &&
    careStillFits(p, careContext) &&
    p.planting.matrix.length > 0 &&
    !p.planting.lawn.length &&
    !p.planting.paths.some((x) => x.kind === 'mown') &&
    [
      ...p.planting.matrix,
      ...p.planting.scatter,
      ...p.planting.drifts,
      ...p.planting.woody,
      ...p.planting.plants,
    ].every(
      (i) =>
        i.id.startsWith('nocare.') && 'speciesId' in i && Object.hasOwn(careEvidence, i.speciesId),
    );
  const months = Array.from({ length: cover ? 24 : 12 }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const index = date.getMonth();
    return { year: date.getFullYear(), month: index + 1, name: MONTHS[index]!, jobs: [] as Job[] };
  });
  for (const c of crops) {
    const name = c.commonName + ' (not native)';
    const s = c.sowing,
      h = c.harvest;
    if (!s?.indoors && !s?.month && !h?.months.length && !h?.fallMonths?.length) missing.push(name);
    for (const { month, jobs, year } of months) {
      const addCrop = (job: Pick<Job, 'title' | 'detail' | 'startTime'>, refs = c.sources) => {
        const same = jobs.find((j) => j.title === job.title && j.detail === job.detail);
        if (same) {
          same.plants.push(name);
          same.refs.push(...refs);
        } else jobs.push({ ...job, plants: [name], refs: [...refs] });
      };
      if (s?.indoors) {
        const [min, max] = s.indoors.weeksBeforeLastFrost;
        const from = new Date(year, 4, 15 - 7 * max);
        const to = new Date(year, 4, 15 - 7 * min);
        // Remind once, including a window already open when the list begins.
        const opening = from.getMonth() + 1;
        if (
          month === opening ||
          (month === months[0]!.month &&
            opening < month &&
            now.getDate() <= to.getDate() &&
            month === to.getMonth() + 1)
        ) {
          const short = (d: Date) => `${MONTHS[d.getMonth()]!.slice(0, 3)} ${d.getDate()}`;
          addCrop(
            {
              title: 'Start indoors',
              startTime: from.getTime(),
              detail: `${short(from)}–${short(to)} (${min}–${max} weeks before last frost)`,
            },
            [s.indoors.url],
          );
        }
      }
      if (s?.month === month)
        addCrop({
          title:
            s.window === 'After last frost' && s.indoors
              ? 'Plant out'
              : /direct/i.test(s.window ?? '')
                ? 'Sow outdoors'
                : 'Plant outdoors',
          detail: [s.window === 'Outdoor planting' ? null : s.window, s.succession]
            .filter(Boolean)
            .join('. '),
        });
      if (h && (h.months.includes(month) || h.fallMonths?.includes(month)))
        addCrop({
          title: 'Harvest if ripe',
          detail: [
            h.fallMonths?.includes(month) ? 'Fall crop' : null,
            h.firstYears ? `First harvest in years ${h.firstYears.join('–')}` : null,
            h.basis?.includes('modelled first harvest')
              ? (month === h.months[0] ? 'Estimated first harvest' : '') +
                (month !== h.months[0] || h.basis.startsWith('planting;')
                  ? ''
                  : ` (${h.basis.split(';')[0]})`)
              : h.basis,
            h.monthScope,
          ]
            .filter(Boolean)
            .join('. '),
        });
    }
  }
  for (const { jobs } of months) {
    jobs.sort(
      (a, b) =>
        (a.startTime ?? Infinity) - (b.startTime ?? Infinity) || a.title.localeCompare(b.title),
    );
  }
  const start = calendarStart(p, date, now);
  const year = Number(start.slice(0, 4)),
    planted = Number(start.slice(5, 7));
  if (cover) {
    const wet =
      p.site.defaults.moisture === 'wet' ||
      p.planting.matrix.every((m) => m.speciesId === 'grays-sedge');
    const cut = placed.filter((s) => careEvidence[s.id]?.cut);
    const establish = (first: boolean): Job => ({
      title: first ? 'Year 1' : 'Year 2',
      detail:
        (first ? 'Pull weeds before they crowd new plants.' : 'Pull weeds as needed.') +
        (wet
          ? ' Check the soil before watering. Skip it if the ground is damp.'
          : ' Water deeply only if the soil dries out.'),
      plants: placed.map((s) => s.commonName),
      refs: [
        sources['MSU planting'],
        'https://arboretum.wisc.edu/content/uploads/2015/04/RGS-5-1_Rain-Garden-Maintenance.pdf',
      ],
      msu: sources['MSU planting'],
    });
    const trim: Job = {
      title: 'Each year at the end of winter',
      detail: 'Leave stems standing through winter. Cut back dead blades before new growth starts.',
      plants: cut.map((s) => s.commonName),
      refs: [...new Set(cut.map((s) => careEvidence[s.id]!.cut!))],
    };
    if (!date)
      return {
        months: [],
        missing,
        relative: [establish(true), establish(false), ...(cut.length ? [trim] : [])],
      };
    for (const m of months) {
      const age = (m.year - year) * 12 + m.month - planted;
      if (age < 0) continue;
      if (m.month === 3 && cut.length && age > 0) m.jobs.push(trim);
      if (age < 24 && m.month >= 4 && m.month <= 10) m.jobs.push(establish(age < 12));
    }
    return { months, missing };
  }
  const smallNative =
    !crops.length &&
    !missing.length &&
    p.planting.beds.length > 0 &&
    p.planting.beds.reduce((sum, b) => sum + area(shapeOf(b.polygon)), 0) < 500 * 0.3048 ** 2;
  let weedNote = false;
  for (const { month, jobs, year: jobYear } of months) {
    const season = SEASONS.find((x) => x.months.includes(month))!;
    if (
      natives.length &&
      (season.id === 'spring' || season.id === 'fall') &&
      season.months[0] === month
    )
      jobs.push({
        title: `Plan ${season.id} planting`,
        plants: natives.map((s) => s.commonName),
        detail: '',
        refs: [sources['MSU planting']],
      });
    for (const t of plan.months[month - 1]!.tasks) {
      if (
        t.kind === 'cutback' &&
        (jobYear < year || (jobYear === year && (month <= planted || !t.title.includes('bulb'))))
      )
        continue;
      const planting = sources['MSU planting'];
      if (t.years === '2' && jobYear !== year + 1) continue;
      if (
        t.years === '1-2' &&
        (jobYear < year || jobYear > year + 1 || (jobYear === year && month < planted))
      )
        continue;
      if (t.kind === 'water' && t.years === '1') {
        if (
          jobYear !== year ||
          month < planted ||
          planted < 3 ||
          (month > planted && (planted >= 9 || month > 8))
        )
          continue;
        const first = month === planted;
        jobs.push({
          title: first ? 'Water new plants' : 'Keep watering new plants',
          plants: [],
          detail: first
            ? `At planting, water thoroughly. Water deeply and slowly each week without rain for the first several weeks.`
            : 'In dry spells during the first summer.',
          refs: [planting],
          msu: first ? planting : undefined,
        });
        continue;
      }
      if (t.kind === 'weed') {
        if (jobYear !== year || weedNote || month < planted) continue;
        weedNote = true;
        jobs.push({
          title: t.title,
          plants: [],
          detail: !smallNative
            ? ''
            : 'For native beds under 500 sq ft: “One or two weedings in the first growing season should control weeds”',
          refs: [planting],
          msu: planting,
        });
        continue;
      }
      const title = verbs[t.title] ?? t.title;
      const detail = t.detail === title + '.' ? '' : t.detail;
      jobs.push({
        title,
        detail: [t.years === '2' ? '' : yearsLabel(t), detail].filter(Boolean).join(': '),
        msu: t.kind === 'mulch' ? sources['MSU mulch'] : undefined,
        plants: t.plants,
        refs: Object.values(sources),
      });
    }
  }
  return { months, missing };
}

export function todoIcs(list: ReturnType<typeof todo>, p: Project, now: Date) {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Four Seasons Total Gardening//To do//EN',
  ];
  for (const { year, month, name, jobs } of list.months) {
    if (!jobs.length) continue;
    const date = `${year}${String(month).padStart(2, '0')}`;
    const refs = [...new Set(jobs.flatMap((j) => j.refs))];
    const body = jobs
      .map((j) => [j.title, j.plants.join(', '), j.detail].filter(Boolean).join(': '))
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeText(p.id)}-${date}@todo.fstg`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date}01`,
      `DTEND;VALUE=DATE:${date}02`,
      `SUMMARY:${escapeText(`${p.name}: ${name} to do`)}`,
      `DESCRIPTION:${escapeText(body + (jobs.some((j) => j.title === 'Start indoors') ? `\n${frostNote}` : '') + '\n\nSources:\n' + refs.join('\n'))}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR', ''].map(foldLine).join('\r\n');
}
