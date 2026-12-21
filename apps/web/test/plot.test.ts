import { expect, it, vi } from 'vitest';
import { homography, plotScale, readPlot } from '../src/core/plot';

it('calibrates an oblique length in metres per pixel', () => {
  expect(plotScale([10, 20], [310, 420], 15)).toBe(0.03);
  expect(plotScale([1, 1], [1, 1], 5)).toBeNull();
  expect(plotScale([0, 0], [100, 0], -3)).toBeNull();
});
it('projects the four corners and diagonal intersection, refusing crossed paper', () => {
  const map = homography([
    [1, 0],
    [3, 0],
    [4, 3],
    [0, 3],
  ])!;
  expect(map(0, 0)).toEqual([1, 0]);
  expect(map(1, 0)).toEqual([3, 0]);
  expect(map(1, 1)).toEqual([4, 3]);
  expect(map(0, 1)).toEqual([0, 3]);
  expect(map(0.5, 0.5)).toEqual([2, 1]);
  expect(
    homography([
      [0, 0],
      [2, 2],
      [2, 0],
      [0, 2],
    ]),
  ).toBeNull();
});
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));
it('renders just the requested PDF page locally, bounded, then releases the worker', async () => {
  const pdf = await import('pdfjs-dist');
  const render = vi.fn(() => ({ promise: Promise.resolve() })),
    destroy = vi.fn();
  const getPage = vi.fn(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 4 * scale, height: 2 * scale }),
    render,
  }));
  vi.mocked(pdf.getDocument).mockReturnValue({
    promise: Promise.resolve({ getPage, numPages: 2 }),
    destroy,
  } as unknown as ReturnType<typeof pdf.getDocument>);
  vi.stubGlobal('document', { createElement: () => ({}) });
  try {
    const file = new File(['fake'], 'drawing.pdf');
    expect(await readPlot(file)).toEqual({ canvas: { width: 2048, height: 1024 }, pages: 2 });
    await readPlot(file, 2);
    expect(getPage.mock.calls).toEqual([[1], [2]]);
    expect(render).toHaveBeenCalledTimes(2);
    expect(destroy).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
