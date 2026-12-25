import type { Site } from '@fstg/schemas';
export function SurveyMarks({ survey }: { survey: NonNullable<Site['photoSurvey']> }) {
  return (
    <g pointer-events="none" stroke="#654833" stroke-width="0.09" fill="none">
      {survey.fences.map((f) => (
        <polyline points={f.line.join(' ')} stroke-dasharray=".4 .1" />
      ))}
      {survey.marks.map((m) => (
        <g transform={`translate(${m.at.join(' ')})`}>
          <circle r={m.diameter / 2} stroke-dasharray=".2 .2" />
          <text
            fill="#392e21"
            stroke="#fff9ea"
            paint-order="stroke"
            text-anchor="middle"
            style={{ fontSize: '0.7px' }}
          >
            {m.kind}
            {!survey.observationsConfirmed && ['sun', 'shade', 'wet'].includes(m.kind) ? '?' : ''}
          </text>
        </g>
      ))}
    </g>
  );
}
