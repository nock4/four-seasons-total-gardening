import { saveBackdropImage, type BackdropImage } from '../storage';
import { STATE } from './imagery';

// The plan can keep its scale and attribution, but MiSAIL pixels and coordinates
// live only in this page. Bound memory even when repeatedly correcting the pin.
const views = new Map<string, { url: string; geo: BackdropImage['geo'] }>();
export function sessionView(key: string) {
  return views.get(key);
}
export async function keepAerial(rec: BackdropImage) {
  if (rec.credit !== STATE) return saveBackdropImage(rec);
  views.set(rec.key, { url: URL.createObjectURL(rec.blob), geo: rec.geo });
  if (views.size > 8) {
    const [key, old] = views.entries().next().value!;
    URL.revokeObjectURL(old.url);
    views.delete(key);
  }
}
