"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  X,
} from 'lucide-react';

export interface RecordingPlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  videoUrl: string;
  segments?: string[];
}

const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2] as const;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function RecordingPlayerModal({
  isOpen,
  onClose,
  title,
  subtitle,
  videoUrl,
  segments,
}: RecordingPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const effectiveSegments = useMemo(
    () => (Array.isArray(segments) && segments.length > 0 ? segments.filter(Boolean) : [videoUrl].filter(Boolean)),
    [segments, videoUrl],
  );
  const [segmentIndex, setSegmentIndex] = useState(0);
  const activeVideoUrl = effectiveSegments[segmentIndex] || videoUrl;

  useEffect(() => {
    setSegmentIndex(0);
  }, [videoUrl, isOpen]);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  const skipBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const maxTime = Number.isFinite(video.duration) ? video.duration : Infinity;
    video.currentTime = Math.max(0, Math.min(maxTime, video.currentTime + delta));
    setCurrentTime(video.currentTime);
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  }, []);

  const handleSpeedChange = useCallback((speed: number) => {
    const video = videoRef.current;
    setPlaybackRate(speed);
    if (video) {
      video.playbackRate = speed;
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen errors on unsupported mobile browsers
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackRate(1);
    setIsMuted(false);
  }, [isOpen, videoUrl]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        if (e.key === 'Escape') {
          onClose();
        }
        return;
      }

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipBy(10);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, skipBy, togglePlay]);

  if (!isOpen) return null;

  const progressMax = duration > 0 ? duration : 0;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Recording Player'}
      className="fixed inset-0 z-50 bg-black/90 flex flex-col justify-center"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-b from-black/80 to-transparent text-white shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold truncate">{title}</h2>
          {subtitle ? (
            <p className="text-[11px] sm:text-xs text-slate-300 truncate">{subtitle}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close player"
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Video Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center px-2 sm:px-6">
        {!activeVideoUrl ? (
          <div className="text-center space-y-2 p-6 rounded-2xl bg-[#131C31] border border-[#334155] text-slate-300 max-w-md">
            <p className="text-sm font-bold text-white">Recording Not Available Yet</p>
            <p className="text-xs text-slate-400">
              This session&apos;s video is either still uploading or was ended without auto-recording enabled.
            </p>
          </div>
        ) : (
          <video
            ref={videoRef}
            src={activeVideoUrl}
            autoPlay
          playsInline
          onClick={togglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            if (segmentIndex + 1 < effectiveSegments.length) {
              setSegmentIndex((prev) => prev + 1);
              setTimeout(() => {
                videoRef.current?.play().catch(() => {});
              }, 50);
            } else {
              setIsPlaying(false);
            }
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            setCurrentTime(v.currentTime);
            const d = Number.isFinite(v.duration) && v.duration > 0
              ? v.duration
              : v.seekable && v.seekable.length > 0
              ? v.seekable.end(v.seekable.length - 1)
              : 0;
            if (d > 0) setDuration(d);
          }}
          onDurationChange={(e) => {
            const v = e.currentTarget;
            const d = Number.isFinite(v.duration) && v.duration > 0
              ? v.duration
              : v.seekable && v.seekable.length > 0
              ? v.seekable.end(v.seekable.length - 1)
              : 0;
            if (d > 0) setDuration(d);
          }}
          onSeeked={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) {
              setDuration(v.duration);
              if (v.currentTime > v.duration - 0.5 && duration === 0) {
                v.currentTime = 0;
              }
            }
          }}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.duration === Infinity) {
              v.currentTime = 1e101;
            } else {
              const d = Number.isFinite(v.duration) && v.duration > 0
                ? v.duration
                : v.seekable && v.seekable.length > 0
                ? v.seekable.end(v.seekable.length - 1)
                : 0;
              if (d > 0) setDuration(d);
            }
            v.playbackRate = playbackRate;
            v.muted = isMuted;
          }}
          className="w-full max-h-full max-w-5xl rounded-lg bg-black object-contain cursor-pointer"
        />
        )}
      </div>

      {/* Custom Controls */}
      <div className="px-3 sm:px-6 py-3 bg-gradient-to-t from-black/95 via-black/80 to-transparent text-white shrink-0">
        <div className="max-w-5xl mx-auto space-y-2.5">
          {/* Seekable Progress Bar */}
          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={progressMax}
              step={0.1}
              value={Math.min(currentTime, progressMax)}
              onChange={(e) => {
                const nextTime = Number(e.target.value);
                if (videoRef.current) {
                  videoRef.current.currentTime = nextTime;
                }
                setCurrentTime(nextTime);
              }}
              aria-label="Seek video"
              className="w-full h-1.5 accent-sky-500 cursor-pointer"
            />
            <span className="text-[11px] sm:text-xs text-slate-200 tabular-nums shrink-0">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold transition-colors"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>

              <button
                type="button"
                onClick={() => skipBy(-10)}
                aria-label="Skip back 10 seconds"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>-10s</span>
              </button>

              <button
                type="button"
                onClick={() => skipBy(10)}
                aria-label="Skip forward 10 seconds"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>+10s</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <select
                aria-label="Playback speed"
                value={playbackRate}
                onChange={(e) => handleSpeedChange(Number(e.target.value))}
                className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/15 focus:outline-none cursor-pointer"
              >
                {SPEED_OPTIONS.map((speed) => (
                  <option key={speed} value={speed} className="bg-slate-900 text-white">
                    {speed}x
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
              >
                {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
