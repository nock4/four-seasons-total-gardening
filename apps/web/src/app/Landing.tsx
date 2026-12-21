import { useEffect, useRef, useState } from 'preact/hooks';
import { copyText } from './download';
import { landingPrompt } from './LandingPrompt';
import './Landing.css';

export function GardenWalk() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [portrait, setPortrait] = useState(() => matchMedia('(orientation: portrait)').matches);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const phone = matchMedia('(orientation: portrait)');
    const connection = (
      navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }
    ).connection;
    const update = () => {
      setPortrait(phone.matches);
      setEnabled(!motion.matches && !connection?.saveData);
    };
    const queries = [motion, phone, connection];
    const frame = requestAnimationFrame(() => {
      update();
      queries.forEach((q) => q?.addEventListener('change', update));
    });
    return () => {
      cancelAnimationFrame(frame);
      queries.forEach((q) => q?.removeEventListener('change', update));
    };
  }, []);
  const file = `./media/walk-${portrait ? '9x16' : '16x9'}`;
  return (
    <>
      <video
        key={`${file}-${enabled}`}
        ref={ref}
        class="garden-walk"
        aria-hidden="true"
        poster={`${file}.webp`}
        muted
        playsInline
        autoPlay
        loop
        preload="metadata"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        {enabled && (
          <>
            <source src={`${file}.webm`} type="video/webm" />
            <source src={`${file}.mp4`} type="video/mp4" />
          </>
        )}
      </video>
      {enabled && (
        <button
          class="walk-toggle"
          aria-label={playing ? 'Pause garden walk' : 'Play garden walk'}
          onClick={() => {
            const v = ref.current!;
            if (v.paused) void v.play().catch(() => setPlaying(false));
            else v.pause();
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M3 2h3v12H3zM10 2h3v12h-3z' : 'M3 1l11 7-11 7z'} />
          </svg>
        </button>
      )}
    </>
  );
}

export function StartWithAI() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  return (
    <>
      <button
        class="card-btn go outline"
        onClick={async () => setStatus((await copyText(landingPrompt())) ? 'copied' : 'manual')}
      >
        <strong>{status === 'copied' ? 'Copied' : 'Use ChatGPT, Claude or Gemini'}</strong>
        <i class="chev" aria-hidden="true">
          ›
        </i>
      </button>
      <div role="status" class="ai-result">
        {status === 'copied' ? (
          'Paste into ChatGPT, Claude or Gemini → open the link it gives you.'
        ) : status === 'manual' ? (
          <label>
            Copy this prompt
            <textarea readOnly value={landingPrompt()} onFocus={(e) => e.currentTarget.select()} />
          </label>
        ) : null}
      </div>
    </>
  );
}
