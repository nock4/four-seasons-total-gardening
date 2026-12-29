import { cultivatedById } from '@fstg/region-us-mi-se';
import type { Species } from '@fstg/schemas';
import type { KeyEntry } from './key';
const order = ['plug', 'pot', 'shrub', 'tree', 'bulb'];
function cell(value: string | number) {
  const text = String(value);
  return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
}
export function shoppingCsv(key: KeyEntry[], plants: Map<string, Species>) {
  const rows = key
    .filter((e) => e.buy > 0)
    .map((e) => {
      const s = plants.get(e.id),
        c = cultivatedById.get(e.id),
        unit = (s ?? c)?.form.unit ?? 'pot';
      const price = s?.cost;
      return [
        unit,
        e.name,
        (s ?? c)?.scientificName ?? '',
        c ? 'Non-native' : s?.nativity.regionNative ? 'Native' : 'Unverified',
        e.buy,
        price ? (e.buy * price.low).toFixed(2) : '',
        price ? (e.buy * price.high).toFixed(2) : '',
      ];
    })
    .sort(
      (a, b) =>
        order.indexOf(String(a[0])) - order.indexOf(String(b[0])) ||
        String(a[1]).localeCompare(String(b[1])),
    );
  return (
    [['Group', 'Plant', 'Scientific name', 'Region', 'Quantity', 'Low USD', 'High USD'], ...rows]
      .map((r) => r.map(cell).join(','))
      .join('\r\n') + '\r\n'
  );
}
