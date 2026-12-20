import type { PrepBed } from './prep';
/**
 * The care calendar as an .ics file (RFC 5545): one all-day event on the 1st of each month
 * for three years, listing that month's jobs. Made on this device; no server, no reminders.
 */
import { bloomLine, careYears, yearsLabel, type CarePlan } from './care';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const dateOnly = (y: number, m: number, d: number) => `${y}${pad(m)}${pad(d)}`;

/** Escape a TEXT value (backslash, semicolon, comma, newline). */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n');
}

/** Fold a content line at 75 octets (UTF-8), continuation lines start with one space. */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75; // the leading space counts on continuation lines
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export interface IcsOptions {
  /** First month of the calendar (1-12) and its year. */
  startYear: number;
  startMonth: number;
  /** How many months (default 36: the first three growing seasons). */
  months?: number;
  /** Garden name for the event titles. */
  garden: string;
  /** Stable id for the UIDs (the project id). */
  uid: string;
  /** DTSTAMP (now), as a Date. */
  now: Date;
  prep?: PrepBed[];
  notice?: string;
}

export function careIcs(plan: CarePlan, o: IcsOptions): string {
  const n = o.months ?? 36;
  const calendar = careYears(plan, o.startMonth).flatMap((y) => y.months);
  const stamp = o.now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Four Seasons Total Gardening//Care calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`${o.garden}: garden care`)}`,
  ];
  for (const b of o.prep ?? []) {
    if (b.start && b.info)
      lines.push(
        'BEGIN:VEVENT',
        `UID:${escapeText(o.uid)}-prep-${escapeText(b.id)}@care.fstg`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${b.start.replaceAll('-', '')}`,
        `SUMMARY:${escapeText(`Site prep estimate: ${b.name} · ${b.info[0]}`)}`,
        `DESCRIPTION:${escapeText((o.notice ? o.notice + '\n' : '') + b.info[3] + ' ' + b.warning)}`,
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
  }
  for (let i = 0; i < n; i++) {
    const m0 = o.startMonth - 1 + i;
    const y = o.startYear + Math.floor(m0 / 12);
    const m = (m0 % 12) + 1;
    const mc = calendar[i];
    if (!mc) break;
    const tasks = mc.tasks;
    const body = [
      ...(o.notice ? [o.notice] : []),
      ...tasks.map((t) => {
        const who = t.plants.length ? ` (${t.plants.join(', ')})` : '';
        const yl = yearsLabel(t);
        return `- ${yl ? `${yl}: ` : ''}${t.title}${who}. ${t.detail}`;
      }),
      ...(mc.blooming.length ? ['Usual timing, not guaranteed: ' + bloomLine(mc)] : []),
    ].join('\n');
    const next = dateOnly(y, m, 2); // all-day: DTEND is the day after, exclusive
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeText(o.uid)}-${y}${pad(m)}@care.fstg`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dateOnly(y, m, 1)}`,
      `DTEND;VALUE=DATE:${next}`,
      `SUMMARY:${escapeText(`Garden care, ${mc.name}: ${tasks.map((t) => t.title).join('; ') || (mc.blooming.length ? 'in bloom' : 'check the beds')}`)}`,
      `DESCRIPTION:${escapeText(body)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
