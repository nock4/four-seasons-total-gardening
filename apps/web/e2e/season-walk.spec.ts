import { test, expect } from '@playwright/test';

test('season walk records decodable frames and cancels without downloading', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop');
  test.setTimeout(180000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/demo');
  await page.getByRole('radio', { name: '3D' }).click();
  const button = page.getByRole('button', { name: 'Record a season walk' });
  await button.click();
  await expect(page.getByText(/Motion warning/)).toBeVisible();
  let downloaded = false;
  page.on('download', () => {
    downloaded = true;
  });
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(button).toBeVisible();
  const result = await page.evaluate(async () => {
    const blob = await (
      window as unknown as { __fstg3d: { clip: () => Promise<Blob> } }
    ).__fstg3d.clip();
    const video = document.createElement('video');
    video.muted = true;
    video.src = URL.createObjectURL(blob);
    try {
      const ended = new Promise<void>((resolve, reject) => {
        video.onended = () => resolve();
        video.onerror = () => reject(video.error);
      });
      await video.play();
      await ended;
      return {
        duration: video.currentTime,
        frames: video.getVideoPlaybackQuality().totalVideoFrames,
        width: video.videoWidth,
      };
    } finally {
      URL.revokeObjectURL(video.src);
    }
  });
  expect(result.width).toBe(1080);
  expect(result.duration).toBeGreaterThan(0);
  expect(result.frames).toBeGreaterThan(1);
  expect(downloaded).toBe(false);
});
