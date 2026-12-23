import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement,
        options: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setPlaybackRate(rate: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
  destroy(): void;
}

export interface YouTubePlayerHandle {
  play(): void;
  pause(): void;
  togglePlay(): void;
  seekTo(seconds: number): void;
  setPlaybackRate(rate: number): void;
}

interface Props {
  videoId: string;
  dimLevel: number; // 0.4 | 0.7 | 0.9
  allowDirectTouch: boolean;
  onTimeUpdate: (time: number, duration: number) => void;
  onPlayStateChange: (isPlaying: boolean, hasStarted: boolean) => void;
  onReady?: () => void;
  onError?: (code: number) => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });

  return ytApiPromise;
}

export const YouTubeBackground = forwardRef<YouTubePlayerHandle, Props>(
  function YouTubeBackground(
    { videoId, dimLevel, allowDirectTouch, onTimeUpdate, onPlayStateChange, onReady, onError },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const mountedVideoIdRef = useRef<string>(videoId);
    const hasStartedRef = useRef(false);

    const callbacksRef = useRef({ onTimeUpdate, onPlayStateChange, onReady, onError });
    callbacksRef.current = { onTimeUpdate, onPlayStateChange, onReady, onError };

    useImperativeHandle(ref, () => ({
      play() {
        playerRef.current?.playVideo();
      },
      pause() {
        playerRef.current?.pauseVideo();
      },
      togglePlay() {
        const p = playerRef.current;
        if (!p) return;
        const state = p.getPlayerState();
        if (state === 1) p.pauseVideo();
        else p.playVideo();
      },
      seekTo(seconds: number) {
        playerRef.current?.seekTo(Math.max(0, seconds), true);
      },
      setPlaybackRate(rate: number) {
        playerRef.current?.setPlaybackRate(rate);
      },
    }));

    useEffect(() => {
      let cancelled = false;
      let timerId: number | null = null;

      loadYouTubeApi().then(() => {
        if (cancelled || !hostRef.current || !window.YT?.Player) return;

        const targetEl = document.createElement('div');
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(targetEl);

        const player = new window.YT.Player(targetEl, {
          videoId: mountedVideoIdRef.current,
          playerVars: {
            playsinline: 1,
            controls: 0,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            fs: 0,
            disablekb: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              callbacksRef.current.onReady?.();
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const isPlaying = ev.data === 1;
              if (isPlaying) hasStartedRef.current = true;
              callbacksRef.current.onPlayStateChange(isPlaying, hasStartedRef.current);
            },
            onError: (ev) => {
              if (cancelled) return;
              callbacksRef.current.onError?.(ev.data);
            },
          },
        });

        playerRef.current = player;

        timerId = window.setInterval(() => {
          const p = playerRef.current;
          if (!p) return;
          try {
            const t = p.getCurrentTime?.();
            const d = p.getDuration?.();
            if (typeof t === 'number' && !Number.isNaN(t)) {
              callbacksRef.current.onTimeUpdate(t, typeof d === 'number' ? d : 0);
            }
          } catch {
            // ignore transient iframe errors
          }
        }, 100);
      });

      return () => {
        cancelled = true;
        if (timerId !== null) window.clearInterval(timerId);
        try {
          playerRef.current?.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (mountedVideoIdRef.current === videoId) return;
      mountedVideoIdRef.current = videoId;
      hasStartedRef.current = false;
      const p = playerRef.current;
      if (p) {
        try {
          p.cueVideoById(videoId);
          callbacksRef.current.onPlayStateChange(false, false);
        } catch {
          // ignore
        }
      }
    }, [videoId]);

    return (
      <div className="mv-stage" aria-hidden={!allowDirectTouch}>
        <div
          className={`mv-iframe-wrap ${allowDirectTouch ? 'interactive' : 'locked'}`}
          ref={hostRef}
        />
        <div
          className="mv-scrim"
          style={{
            background: `linear-gradient(180deg,
              rgba(8, 9, 13, ${Math.min(0.95, dimLevel + 0.12)}) 0%,
              rgba(8, 9, 13, ${dimLevel * 0.72}) 35%,
              rgba(8, 9, 13, ${Math.min(0.96, dimLevel + 0.16)}) 100%)`,
          }}
        />
      </div>
    );
  }
);
