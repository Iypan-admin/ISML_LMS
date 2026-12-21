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
  onTranscriptChange?: (transcript: string) => void;
}

export default function SpeakingPronunciationLab({
  referenceText,
  referenceAudioUrl,
  onResultReady,
  onTranscriptChange,
}: SpeakingPronunciationLabProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    matchPercent: number;
    spokenTranscript: string;
    referenceText: string;
    wordAnalysis: WordResult[];
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef<string>('');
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
    setLiveTranscript('');
    transcriptRef.current = '';

    // Start browser Web Speech API (SpeechRecognition) for live Voice-to-Text
    try {
      const SpeechRecognitionCtor =
        typeof window !== 'undefined'
          ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
          : null;
      if (SpeechRecognitionCtor) {
        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.onresult = (event: any) => {
          let finalText = '';
          let interimText = '';
          for (let i = 0; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) {
              finalText += res[0].transcript + ' ';
            } else {
              interimText += res[0].transcript;
            }
          }
          const combined = (finalText + interimText).replace(/\s+/g, ' ').trim();
          transcriptRef.current = combined;
          setLiveTranscript(combined);
          if (combined) {
            onTranscriptChange?.(combined);
          }
        };
        recognition.onerror = () => {
          // Keep MediaRecorder running even if SpeechRecognition fails
        };
        recognitionRef.current = recognition;
        recognition.start();
      }
    } catch {
      // Ignore if SpeechRecognition isn't supported
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const spoken = transcriptRef.current.trim();
        if (spoken) {
          onTranscriptChange?.(spoken);
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await analyzeBlob(blob, recorder.mimeType || 'audio/webm');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      setErrorMsg('Microphone permission denied or unavailable.');
    }
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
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
      const bestTranscript = (transcriptRef.current || json.data.spokenTranscript || '').trim();
      if (bestTranscript) {
        setLiveTranscript(bestTranscript);
        onTranscriptChange?.(bestTranscript);
      }
      onResultReady(
        `[Pronunciation Match: ${json.data.matchPercent}%]\nSpoken: "${bestTranscript || '(No speech detected)'}"`,
        recordedAudioUrl,
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Speech analysis failed. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-[#0D1B3E] bg-[#FFFDF5] p-4 sm:p-5 space-y-4 shadow-[4px_4px_0px_#0D1B3E]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl border-2 border-[#0D1B3E] bg-[#F59E0B] text-[#0D1B3E] flex items-center justify-center shadow-[2px_2px_0px_#0D1B3E]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-black text-[#0D1B3E]">
              Speaking Voice-to-Text Lab
            </h4>
            <p className="text-[11px] font-medium text-[#0D1B3E]/70">
              Speak into your mic — your words are transcribed live for evaluation.
            </p>
          </div>
        </div>
        {result && (
          <span
            className={`px-3 py-1 rounded-full text-xs font-black border-2 border-[#0D1B3E] ${
              result.matchPercent >= 80
                ? 'bg-[#D1FAE5] text-[#065F46]'
                : result.matchPercent >= 50
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#FCE7F3] text-[#9D174D]'
            }`}
          >
            {result.matchPercent}% Match
          </span>
        )}
      </div>

      {/* Live Transcript Box (does NOT reveal expectedAnswer before submission) */}
      {(isRecording || liveTranscript || result) && (
        <div className="rounded-xl border-2 border-[#0D1B3E] bg-[#FEF9E7] p-3.5 text-xs text-[#0D1B3E] leading-relaxed">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#0D1B3E]/75 mb-1">
            {isRecording && <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />}
            <span>{isRecording ? 'Listening — Live Transcript' : 'Captured Spoken Transcript'}</span>
          </div>
          <p className="text-sm font-semibold text-[#0D1B3E]">
            {liveTranscript || result?.spokenTranscript || (isRecording ? 'Speak now...' : 'No clear speech detected — try speaking closer to the mic.')}
          </p>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handlePlayReference}
          className="px-3.5 py-2 rounded-xl bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5 text-[#0D1B3E]" />
          <span>Listen Prompt</span>
        </button>

        {!isRecording ? (
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={startRecording}
            className="px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-black inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#0D1B3E] transition-colors"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{isAnalyzing ? 'Analyzing Speech...' : 'Speak Now'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border-2 border-[#0D1B3E] text-xs font-black inline-flex items-center gap-1.5 animate-pulse shadow-[2px_2px_0px_#0D1B3E]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop &amp; Save Transcript</span>
          </button>
        )}

        {(result || liveTranscript) && !isRecording && (
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setLiveTranscript('');
              transcriptRef.current = '';
              onTranscriptChange?.('');
            }}
            className="px-3 py-2 rounded-xl border-2 border-[#0D1B3E]/30 text-xs font-bold text-[#0D1B3E]/80 hover:text-[#0D1B3E] hover:bg-[#FEF3C7] inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {errorMsg && <p className="text-xs font-bold text-rose-700">{errorMsg}</p>}

      {result && (
        <div className="rounded-xl bg-[#D1FAE5]/70 border-2 border-[#0D1B3E] p-3 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-black text-[#065F46]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Transcript auto-filled below — click Submit Answer when ready.</span>
          </div>
        </div>
      )}
    </div>
  );
}
