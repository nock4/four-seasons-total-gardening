import type { GardenForm } from '@fstg/render3d';
import type { cropStage, Vec2 } from '@fstg/schemas';

// The same 64-unit pen strokes in the style preview and the editable plan.
const strokes: Partial<Record<GardenForm, string>> = {
  hedge: 'M4 5Q30 3 59 5L60 59Q22 57 4 60Z M10 28l5 -4m3 6l6 -5m-8 13l7 -5',
  ball: 'M32 4C68 4 70 59 31 60C-5 59 -4 6 32 4Z M12 27Q22 8 39 13',
  cone: 'M32 4C68 4 70 59 31 60C-5 59 -4 6 32 4Z M12 43L32 11L51 43Z',
  orchard: 'M9 28Q5 16 19 15Q25 3 36 10Q51 5 53 23Q63 34 52 42Q49 58 35 53Q19 61 16 48Q2 45 9 28Z',
  espalier: 'M5 31L58 32M8 25v13m48 -13v13M8 32Q17 7 29 31T56 32Q44 10 32 31T8 32',
  runner: 'M5 38Q15 12 32 34T57 27M18 27Q3 14 24 10L28 23ZM37 35Q48 19 55 39L42 46Z',
  trellis: 'M5 17L58 18M6 45L59 46M10 9L11 54M52 10L53 55M10 35Q25 7 31 30T54 28',
  arbour: 'M5 17L58 18L59 46L6 45Z M15 14V50M31 14V50M48 14V50',
  bulb: 'M31 55Q8 39 14 10L26 21L32 7L40 22L51 11Q56 45 31 55Z',
};
export function GardenMark({
  form,
  at,
  r,
  k,
  stage,
  accent,
}: {
  accent?: { foliage: number; flower?: number } | undefined;
  form: GardenForm;
  at: Vec2;
  r: number;
  k: number;
  stage?: ReturnType<typeof cropStage>;
}) {
  const empty = stage === 'absent' || stage === 'cleared';
  const size = r * (stage === 'young' ? 0.55 : 1);
  const shade =
    form === 'lavender'
      ? '#a18bb9'
      : form === 'cabbage'
        ? '#70a194'
        : form === 'lettuce'
          ? '#abcd69'
          : form === 'herb'
            ? '#849f51'
            : '#71955e';
  const count = form === 'corn' ? 3 : form === 'lettuce' || form === 'lavender' ? 8 : 5;
  const line = strokes[form];
  return (
    <g
      data-form={form}
      transform={`translate(${at.join(' ')}) scale(${size / 32}) translate(-32 -32)`}
      fill={accent ? `#${accent.foliage.toString(16).padStart(6, '0')}` : shade}
      stroke="#394b32"
      stroke-width={size * k < 9 ? 4 : 2}
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <circle cx="32" cy="32" r="32" stroke="none" fill="transparent" />
      {empty ? (
        <circle cx="32" cy="32" r="16" fill="none" stroke="#967354" />
      ) : size * k < 4 && form !== 'hedge' ? (
        <circle cx="32" cy="32" r="27" />
      ) : line ? (
        <path d={line} />
      ) : (
        Array.from({ length: count }, (_, i) => (
          <g key={i} transform={`rotate(${(360 * i) / count + 2 * Math.sin(i)} 32 32)`}>
            {form === 'lavender' ? (
              <>
                <path d="M32 33L31 13" />
                <circle cx="31" cy="11" r="6" />
              </>
            ) : (
              <path d="M32 32Q18 20 31 7Q46 17 32 32Z" />
            )}
          </g>
        ))
      )}
      {!empty && accent?.flower && (
        <circle cx="32" cy="32" r="15" fill={`#${accent.flower.toString(16).padStart(6, '0')}`} />
      )}
      {!empty && !accent?.flower && (form === 'cabbage' || stage === 'harvest') && (
        <circle
          cx="32"
          cy="32"
          r={form === 'cabbage' ? 14 : 9}
          fill={stage === 'harvest' ? (form === 'tomato' ? '#d65a35' : '#ffcf69') : '#c3d991'}
        />
      )}
    </g>
  );
}
