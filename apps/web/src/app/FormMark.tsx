import type { Shape, Species } from '@fstg/schemas';
import { formPaths } from '../core/forms';
export function FormMark({
  plant,
  tag = plant?.form.shape?.tags[0],
  size = 20,
  x = 0,
  y = 0,
}: {
  plant?: Species | undefined;
  tag?: Shape | undefined;
  size?: number;
  x?: number;
  y?: number;
}) {
  return tag ? (
    <svg
      aria-hidden="true"
      data-form={tag}
      style={{ verticalAlign: 'middle', flexShrink: 0 }}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      x={x}
      y={y}
    >
      <title>{tag}</title>
      <path
        d={formPaths[tag]}
        fill="currentColor"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linejoin="round"
        fill-rule="evenodd"
      />
    </svg>
  ) : null;
}
