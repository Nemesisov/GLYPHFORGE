import { useEffect, useState } from 'react';
import { strings } from '../../i18n';
import { getEngine } from '../engine-ref';
import { seekVideo, setVideoLoop, toggleVideo } from '../view-actions';

const S = strings.video;

function fmt(sec: number): string {
  if (!Number.isFinite(sec)) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Play / pause, seek and loop for the current video file. */
export function VideoBar() {
  const video = getEngine()?.currentSource?.video ?? null;
  const [, force] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);

  useEffect(() => {
    if (!video) return;
    const update = () => force((n) => n + 1);
    const events = ['timeupdate', 'play', 'pause', 'durationchange', 'ended'] as const;
    for (const ev of events) video.addEventListener(ev, update);
    return () => {
      for (const ev of events) video.removeEventListener(ev, update);
    };
  }, [video]);

  if (!video) return null;
  const playing = !video.paused && !video.ended;
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  const shown = scrub ?? video.currentTime;

  return (
    <div className="video-bar" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="btn btn-ghost video-play"
        title={S.playHint}
        aria-label={playing ? S.pause : S.play}
        onClick={() => toggleVideo()}
      >
        {playing ? '❚❚' : '▶'}
      </button>
      <input
        className="range video-seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={shown}
        aria-label={S.seek}
        onChange={(e) => {
          const t = Number(e.target.value);
          setScrub(t);
          seekVideo(t);
        }}
        onPointerUp={() => setScrub(null)}
        onKeyUp={() => setScrub(null)}
      />
      <span className="video-time">{S.time(fmt(shown), fmt(duration))}</span>
      <label className="video-loop">
        <input
          type="checkbox"
          checked={video.loop}
          onChange={(e) => {
            setVideoLoop(e.target.checked);
            force((n) => n + 1);
          }}
        />
        {S.loop}
      </label>
    </div>
  );
}
