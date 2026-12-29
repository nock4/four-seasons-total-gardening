import { useRef, useState, useEffect } from 'preact/hooks';
import type { Viewer } from '../view3d/engine';
import { videoType } from '../view3d/film';
import { downloadBlob } from './download';

export function SeasonWalk({
  viewer,
  reduced,
  disabled,
}: {
  viewer: Viewer | null;
  reduced: boolean;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const job = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [height, size] = useState(1080);
  const [error, fail] = useState(false);
  const type = videoType();
  useEffect(() => () => job.current?.abort(), []);
  async function start() {
    if (!viewer || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    fail(false);
    setProgress(0);
    try {
      const blob = await viewer.record(height, controller.signal, setProgress);
      if (!controller.signal.aborted) {
        downloadBlob(`season-walk.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, blob);
        dialog.current?.close();
      }
    } catch {
      if (!controller.signal.aborted) fail(true);
    } finally {
      job.current = null;
      setProgress(null);
    }
  }
  return (
    <>
      <button
        disabled={disabled || !viewer}
        onClick={() => {
          fail(false);
          dialog.current?.showModal();
        }}
      >
        Record a season walk
      </button>
      <dialog
        class="season-film"
        ref={dialog}
        aria-labelledby="film-heading"
        onCancel={() => job.current?.abort()}
      >
        <h2 id="film-heading">Record a season walk</h2>
        {!type ? (
          <p>This browser can’t record video. Try Chrome.</p>
        ) : progress === null ? (
          <>
            <p>
              24 seconds, spring to winter. The {type.includes('mp4') ? 'MP4' : 'WebM'} saves on
              this device.
            </p>
            {reduced && (
              <p>
                <strong>Motion warning:</strong> The camera moves throughout the video.
              </p>
            )}
            <label>
              Video size
              <select value={height} onChange={(e) => size(Number(e.currentTarget.value))}>
                <option value={1080}>Square · 1080 × 1080</option>
                <option value={1920}>Portrait · 1080 × 1920</option>
              </select>
            </label>
            {error && <p role="alert">Couldn’t record the video. Try closing other tabs first.</p>}
          </>
        ) : (
          <>
            <p role="status">
              {progress < 75 ? 'Drawing the garden' : 'Saving video'} · {progress}%
            </p>
            <progress aria-label="Recording" value={progress} max={100} />
            <p>Keep this tab open.</p>
          </>
        )}
        <div>
          <button
            onClick={() => {
              job.current?.abort();
              dialog.current?.close();
            }}
          >
            Cancel
          </button>
          {type && progress === null && (
            <button class="primary" onClick={start}>
              Start recording
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
