import * as T from 'three';
import { species, photoCredits } from '@fstg/region-us-mi-se';
import { specimen } from '@fstg/render3d';
import habits from '../../../../regions/us-mi-se/render/habits.json';
import { photoUrl, photoCreditText } from '../core/card';
const root = document.getElementById('app')!;
root.style.cssText = 'overflow:auto;height:100vh;background:#eee;font:16px system-ui;color:#222';
const renderer = new T.WebGLRenderer({ antialias: true });
renderer.setSize(410, 410);
const scene = new T.Scene();
scene.background = new T.Color('#efefec');
const sun = new T.DirectionalLight(0xffffff, 2);
sun.position.set(3, 6, 4);
scene.add(sun, new T.AmbientLight(0xffffff, 2.25));
const select = document.createElement('select');
select.setAttribute('aria-label', 'Species');
root.append(select);
for (const id of new Set([...Object.keys(habits), 'rattlesnake-master', 'marsh-blazing-star']))
  select.add(new Option(id, id));
function draw() {
  const s = species.find((x) => x.id === select.value)!;
  const sheet = document.createElement('section');
  root.replaceChildren(select, sheet);
  sheet.style.cssText = 'width:1300px;padding:12px';
  const { height: h, spread: w } = s.size;
  const ref = photoCredits.photos[s.id]?.find((p) =>
    /^(CC-BY-\d|CC0|PD|Public Domain)/i.test(p.license),
  );
  const title = document.createElement('p');
  title.textContent = `${s.id} · ${h.toFixed(2)} × ${w.toFixed(2)} m · ${ref ? photoCreditText(ref) : 'No photo (unverified)'}`;
  sheet.append(title);
  const bloom = s.bloom.months.includes(7) ? 7 : (s.bloom.months[0] ?? 7);
  for (const month of new Set([bloom, 7, 1])) {
    const model = specimen(s, month, h, w, false, 1, true)!;
    scene.add(model);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:4px';
    sheet.append(row);
    row.append(String(month));
    const d = Math.max(w, h) * 0.61;
    for (let i = 0; i < 5; i++) {
      const cam = new T.OrthographicCamera(-d, d, d, -d, 0.001, 200);
      cam.position.set(
        Math.sin((i * Math.PI) / 2) * 40,
        h / 2 + 5,
        Math.cos((i * Math.PI) / 2) * 40,
      );
      if (i === 4) cam.position.set(0, 40, 0.001);
      cam.lookAt(0, h / 2, 0);
      renderer.render(scene, cam);
      const img = new Image(205, 205);
      img.src = renderer.domElement.toDataURL();
      row.append(img);
    }
    if (ref) {
      const img = new Image(210, 205);
      img.style.objectFit = 'contain';
      img.src = photoUrl(ref.file);
      img.alt = ref.alt;
      row.append(img);
    }
    scene.remove(model);
    model.geometry.dispose();
    model.material.dispose();
  }
  sheet.dataset.species = s.id;
}
select.onchange = draw;
draw();
