"use client";

import React, { useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Volume2, CheckCircle2, Sparkles } from 'lucide-react';

interface WordResult {
  word: string;
  status: 'matched' | 'close' | 'missed';
}

interface SpeakingPronunciationLabProps {
  referenceText: string;
  referenceAudioUrl?: string | null;
  onResultReady: (summaryText: string, recordedAudioUrl?: string | null) => void;
}

export default function SpeakingPronunciationLab({
  referenceText,
  referenceAudioUrl,
  onResultReady,
}: SpeakingPronunciationLabProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    matchPercent: number;
    spokenTranscript: string;
    referenceText: string;
    wordAnalysis: WordResult[];
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const cleanRef = (referenceText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const handlePlayReference = () => {
    if (referenceAudioUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio(referenceAudioUrl);
      }
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => null);
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && cleanRef) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanRef);
      utter.rate = 0.92;
      window.speechSynthesis.speak(utter);
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await analyzeBlob(blob, recorder.mimeType || 'audio/webm');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('Microphone permission denied or unavailable.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const analyzeBlob = async (blob: Blob, mimeType: string) => {
    setIsAnalyzing(true);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const [res, uploadRes] = await Promise.all([
        fetch('/api/portals/speaking-match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType,
            referenceText: cleanRef,
            referenceAudioUrl: referenceAudioUrl || undefined,
          }),
        }),
        (() => {
          const fd = new FormData();
          fd.append('file', blob, `speaking-${Date.now()}.webm`);
          return fetch('/api/portals/upload', { method: 'POST', body: fd }).catch(() => null);
        })(),
      ]);
      const json = await res.json();
      if (!res.ok || json?.status !== 'success') {
        throw new Error(json?.message || 'Unable to analyze speech');
      }
      let recordedAudioUrl: string | null = null;
      if (uploadRes && uploadRes.ok) {
        const upJson = await uploadRes.json().catch(() => null);
        recordedAudioUrl = upJson?.url || upJson?.fileUrl || upJson?.data?.url || null;
      }
      setResult(json.data);
      onResultReady(
        `[Pronunciation Match: ${json.data.matchPercent}%]\nTarget: "${json.data.referenceText}"\nSpoken: "${json.data.spokenTranscript || '(No speech detected)'}"`,
        recordedAudioUrl,
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Speech analysis failed. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 via-white to-sky-50/50 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
              Listen &amp; Repeat Pronunciation Match
            </h4>
            <p className="text-[11px] text-slate-500">
              Speak the exact words into your mic to check your accuracy %
            </p>
          </div>
        </div>
        {result && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
              result.matchPercent >= 80
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : result.matchPercent >= 50
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            {result.matchPercent}% Match
          </span>
        )}
      </div>

      {/* Reference Target Box */}
      {cleanRef && (
        <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-xs text-slate-800 leading-relaxed">
          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 mb-1">
            Target Phrase to Speak
          </div>
          {result ? (
            <div className="flex flex-wrap gap-1.5 text-sm font-semibold">
              {result.wordAnalysis.map((w, idx) => (
                <span
                  key={idx}
                  className={`px-1.5 py-0.5 rounded-md ${
                    w.status === 'matched'
                      ? 'bg-emerald-100 text-emerald-800'
                      : w.status === 'close'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800 line-through'
                  }`}
                >
                  {w.word}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-slate-900">{cleanRef}</p>
          )}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handlePlayReference}
          className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
          <span>Listen Reference</span>
        </button>

        {!isRecording ? (
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={startRecording}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{isAnalyzing ? 'Analyzing Speech...' : 'Speak Now'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 animate-pulse shadow-xs"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop &amp; Check Match</span>
          </button>
        )}

        {result && (
          <button
            type="button"
            onClick={() => setResult(null)}
            className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {errorMsg && <p className="text-xs font-semibold text-rose-600">{errorMsg}</p>}

      {result && (
        <div className="rounded-xl bg-white border border-emerald-200/80 p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>What You Said (Auto-filled into submission below)</span>
          </div>
          <p className="text-slate-700 italic">
            &ldquo;{result.spokenTranscript || 'No clear speech detected — try speaking closer to the mic.'}&rdquo;
          </p>
        </div>
      )}
    </div>
  );
}
