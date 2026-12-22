import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

function pdf() {
  const page = (n: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 400] /Resources << >> /Contents ${n} 0 R >>`;
  const stream = (s: string) => `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    page(5),
    page(6),
    stream('10 10 80 40 re f'),
    stream('2 w 50 40 400 320 re S 180 100 140 100 re f'),
  ];
  let text = '%PDF-1.4\n',
    xref = 'xref\n0 7\n0000000000 65535 f \n';
  objects.forEach((obj, i) => {
    xref += `${String(text.length).padStart(10, '0')} 00000 n \n`;
    text += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  return Buffer.from(
    `${text}${xref}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF`,
  );
}
async function drawing(page: Page, paper: boolean) {
  const url = await page.evaluate((tilted) => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 800;
    const g = c.getContext('2d')!;
    g.fillStyle = '#957355';
    g.fillRect(0, 0, 1000, 800);
    if (tilted) g.transform(0.8, 0, -0.1, 0.8, 140, 80);
    g.fillStyle = '#fffef6';
    g.fillRect(0, 0, 1000, 800);
    g.strokeStyle = '#243c38';
    g.lineWidth = 5;
    g.strokeRect(100, 100, 800, 600);
    g.fillStyle = '#dbdcd2';
    g.fillRect(340, 360, 320, 205);
    g.strokeRect(340, 360, 320, 205);
    g.strokeRect(450, 565, 100, 135);
    g.fillStyle = '#243c38';
    g.font = '36px monospace';
    g.textAlign = 'center';
    g.fillText('80 ft', 500, 75);
    g.fillText('HOUSE', 500, 470);
    g.fillText('Foxglove Lane', 500, 765);
    for (const x of [190, 780, 825]) {
      g.beginPath();
      g.arc(x, x === 780 ? 220 : 340, 52, 0, Math.PI * 2);
      g.stroke();
    }
    return c.toDataURL().split(',')[1]!;
  }, paper);
  return Buffer.from(url, 'base64');
}
for (const kind of ['png', 'pdf', 'paper'])
  test(`local ${kind} drawing`, async ({ page }, info) => {
    const shot = async (name: string) => {
      if (process.env.PLOT_SHOTS)
        await page.screenshot({
          animations: 'disabled',
          path: `${process.env.PLOT_SHOTS}/${info.project.name}-${name}.png`,
        });
    };
    await page.goto('/');
    await page.getByRole('button', { name: /Design my yard/ }).click();
    const upload = page.getByRole('button', { name: 'Upload a plot plan or drawing' });
    await expect(upload).toBeVisible();
    if (kind === 'png') await shot('where');
    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    await (
      await chooser
    ).setFiles(
      kind === 'pdf'
        ? { name: 'lot.pdf', mimeType: 'application/pdf', buffer: pdf() }
        : { name: 'lot.png', mimeType: 'image/png', buffer: await drawing(page, kind === 'paper') },
    );
    const pad = page.getByTestId('plot-pad');
    await expect(pad).toBeVisible();
    if (kind === 'pdf') {
      const picker = page.getByLabel('Page', { exact: true });
      await expect(picker).toHaveValue('1');
      await picker.selectOption('2');
      await expect
        .poll(() =>
          pad
            .locator('canvas:first-child')
            .evaluate(
              (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(1024, 1024, 1, 1).data[0],
            ),
        )
        .toBe(0);
    }
    if (kind === 'paper') {
      await page.getByText('Fix perspective').click();
      const r = (await pad.boundingBox())!;
      for (const [x, y] of [
        [0.14, 0.1],
        [0.94, 0.1],
        [0.86, 0.9],
        [0.06, 0.9],
      ] as const)
        await pad.click({ position: { x: r.width * x, y: r.height * y } });
      await page.getByText('Flatten paper').click();
      await expect(page.getByLabel('Real length')).toBeVisible();
      await shot('fixed');
      return;
    }
    const box = (await pad.boundingBox())!;
    const y = box.y + box.height * (kind === 'pdf' ? 0.1 : 0.125);
    await page.mouse.move(box.x + box.width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 5 });
    if (kind === 'png' && info.project.name === 'phone') {
      await expect(pad.locator('.plot-loupe')).toBeVisible();
      await shot('loupe');
    }
    await page.mouse.up();
    await expect(page.getByText('Use lot width')).toHaveCount(0);
    await expect(page.getByLabel('Real length')).toHaveValue('');
    await page.getByLabel('Real length').fill('80');
    if (kind === 'png') await shot('scale');
    await page.getByText('Set scale', { exact: true }).click();
    const map = page.getByTestId('fr-map');
    await expect(map.locator('image')).toHaveCount(1, { timeout: 15000 });
    const size = (await map.boundingBox())!;
    await map.click({ position: { x: size.width * 0.48, y: size.height * 0.31 } });
    await expect(page.getByTestId('fr-bed')).toBeVisible();
    if (kind === 'png') {
      const whole = page.getByRole('button', { name: 'Whole drawing' });
      await expect(whole).toBeVisible();
      await expect
        .poll(async () => (await page.locator('.fr-bed').boundingBox())!.width / size.width)
        .toBeGreaterThan(0.28);
      await shot('bed');
      await whole.click();
      await expect(whole).toBeHidden();
      const full = await map.getAttribute('viewBox');
      await map.hover({ position: { x: size.width / 2, y: size.height / 2 } });
      await page.mouse.wheel(0, -300);
      await expect(map).not.toHaveAttribute('viewBox', full!);
      await expect(whole).toBeVisible();
    }
    await page.getByTestId('fr-next').click();
    for (const name of [/Full sun/, /I don’t know/, /Meadow/, /A little/])
      await page.getByRole('radio', { name }).click();
    await page.getByRole('button', { name: 'Edit the plan' }).click();
    await expect(page.getByTestId('backdrop').locator('image')).toHaveCount(1);
    await page.getByRole('button', { name: 'Project menu' }).click();
    await page.getByRole('menuitem', { name: /Export pictures/ }).click();
    await expect(page.getByTestId('export-aerial')).not.toBeChecked();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /Project file/ }).click();
    const content = readFileSync((await (await download).path())!, 'utf8');
    expect(content).not.toMatch(/backdrop|data:image|lot\.pdf|lot\.png/);
  });
