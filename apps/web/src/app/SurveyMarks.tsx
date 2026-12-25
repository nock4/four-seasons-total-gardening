import type { Site, Vec2 } from '@fstg/schemas';
import type { LabelSpec } from '../core/labels';
type Survey = NonNullable<Site['photoSurvey']>;
const observation = (kind: string) => ['sun', 'shade', 'wet'].includes(kind);
export function markLabels(survey: Survey, screen: (v: Vec2) => Vec2): LabelSpec[] {
  return survey.marks.map((m, i) => ({
    key: `survey-${i}`,
    cls: 'lbl-site',
    fs: 13,
    priority: observation(m.kind) ? 1 : 5,
    at: screen(m.at),
    leader: true,
    text: m.kind + (!survey.observationsConfirmed && observation(m.kind) ? '?' : ''),
  }));
}
export function SurveyMarks({ survey, unit, lot }: { survey: Survey; unit: number; lot: Vec2[] }) {
  return (
    <g pointer-events="none" stroke="#654833" stroke-width={unit} fill="none">
      {survey.marks.some((m) => m.kind === 'lawn') && (
        <polygon points={lot.join(' ')} fill="#7dad552b" stroke="none" />
      )}
      {survey.fences.map((f) => (
        <polyline points={f.line.join(' ')} stroke-dasharray=".4 .1" />
      ))}
      {survey.marks
        .filter((m) => m.kind !== 'lawn')
        .map((m) => (
          <g transform={`translate(${m.at.join(' ')})`}>
            {observation(m.kind) ? (
              <circle
                r={4 * unit}
                fill={m.kind === 'wet' ? '#357489' : m.kind === 'sun' ? '#e8ae38' : '#615580'}
                stroke="white"
              />
            ) : (
              <circle
                r={m.diameter / 2}
                fill="#ba875331"
                stroke-dasharray={`${unit * 4} ${unit * 3}`}
              />
            )}
          </g>
        ))}
    </g>
  );
}
