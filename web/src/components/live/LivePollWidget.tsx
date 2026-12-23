"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalParticipant, useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Plus,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const POLL_TOPIC = 'ISML_LIVE_POLL';

export interface LivePollData {
  id: string;
  question: string;
  options: string[];
  correctIndex: number | null;
  durationSeconds: number | null;
  launchedAt: number;
}

type PollMessage =
  | { channel: typeof POLL_TOPIC; type: 'LAUNCH_POLL'; poll: LivePollData }
  | { channel: typeof POLL_TOPIC; type: 'SUBMIT_VOTE'; pollId: string; voterIdentity: string; optionIndex: number }
  | { channel: typeof POLL_TOPIC; type: 'END_POLL'; pollId: string; counts: number[] }
  | { channel: typeof POLL_TOPIC; type: 'CLEAR_POLL'; pollId: string };

interface LivePollWidgetProps {
  isTutor: boolean;
  /** Controlled open state from external toolbar button (optional) */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** When true, renders a compact floating trigger button for Tutor if no external button is used */
  showFloatingTrigger?: boolean;
}

export default function LivePollWidget({
  isTutor,
  isOpen: controlledOpen,
  onOpenChange,
  showFloatingTrigger = false,
}: LivePollWidgetProps) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();

  const [internalOpen, setInternalOpen] = useState(false);
  const isPanelOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setPanelOpen = useCallback(
    (next: boolean) => {
      if (onOpenChange) onOpenChange(next);
      else setInternalOpen(next);
    },
    [onOpenChange]
  );

  // Active poll state
  const [activePoll, setActivePoll] = useState<LivePollData | null>(null);
  const [votesByVoter, setVotesByVoter] = useState<Record<string, number>>({});
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [resultsShared, setResultsShared] = useState(false);
  const [sharedCounts, setSharedCounts] = useState<number[] | null>(null);
  const [studentDismissed, setStudentDismissed] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  // Tutor creator form state
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);

  const activePollRef = useRef<LivePollData | null>(null);
  activePollRef.current = activePoll;

  const publishPollMessage = useCallback(
    async (msg: PollMessage) => {
      if (!localParticipant) return;
      try {
        const payload = new TextEncoder().encode(JSON.stringify(msg));
        await localParticipant.publishData(payload, {
          reliable: true,
          topic: POLL_TOPIC,
        });
      } catch (err) {
        console.error('[LivePollWidget] Failed to publish poll data:', err);
      }
    },
    [localParticipant]
  );

  // Listen for LiveKit DataReceived events
  useEffect(() => {
    if (!room) return;

    const handleDataReceived = (
      payload: Uint8Array,
      participant?: { identity?: string },
      _kind?: unknown,
      topic?: string
    ) => {
      if (topic && topic !== POLL_TOPIC) return;
      try {
        const decoded = new TextDecoder().decode(payload);
        const msg = JSON.parse(decoded) as PollMessage;
        if (!msg || msg.channel !== POLL_TOPIC) return;

        if (msg.type === 'LAUNCH_POLL') {
          setActivePoll(msg.poll);
          setVotesByVoter({});
          setSelectedOption(null);
          setResultsShared(false);
          setSharedCounts(null);
          setStudentDismissed(false);
          setSecondsLeft(msg.poll.durationSeconds);
        } else if (msg.type === 'SUBMIT_VOTE') {
          const current = activePollRef.current;
          if (!current || current.id !== msg.pollId) return;
          const voterId = msg.voterIdentity || participant?.identity || 'unknown';
          setVotesByVoter((prev) => ({
            ...prev,
            [voterId]: msg.optionIndex,
          }));
        } else if (msg.type === 'END_POLL') {
          const current = activePollRef.current;
          if (!current || current.id !== msg.pollId) return;
          setResultsShared(true);
          setSharedCounts(msg.counts);
          setSecondsLeft(0);
        } else if (msg.type === 'CLEAR_POLL') {
          const current = activePollRef.current;
          if (!current || current.id !== msg.pollId) return;
          setActivePoll(null);
          setVotesByVoter({});
          setSelectedOption(null);
          setResultsShared(false);
          setSharedCounts(null);
          setSecondsLeft(null);
        }
      } catch {
        // Ignore non-JSON or unrelated data channel packets
      }
    };

    room.on(RoomEvent.DataReceived, handleDataReceived);
    return () => {
      room.off(RoomEvent.DataReceived, handleDataReceived);
    };
  }, [room]);

  // Countdown timer
  useEffect(() => {
    if (!activePoll || activePoll.durationSeconds == null || resultsShared) return;
    if (secondsLeft === null || secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activePoll, resultsShared, secondsLeft]);

  // Compute live counts
  const liveCounts = useMemo(() => {
    if (!activePoll) return [];
    const counts = new Array(activePoll.options.length).fill(0);
    Object.values(votesByVoter).forEach((idx) => {
      if (idx >= 0 && idx < counts.length) counts[idx] += 1;
    });
    return counts;
  }, [activePoll, votesByVoter]);

  const displayCounts = sharedCounts ?? liveCounts;
  const totalVotes = useMemo(
    () => displayCounts.reduce((sum, c) => sum + c, 0),
    [displayCounts]
  );

  // Tutor actions
  const handleAddOption = () => {
    if (options.length < 4) setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
    if (correctIndex === idx) setCorrectIndex(null);
    else if (correctIndex !== null && correctIndex > idx) setCorrectIndex(correctIndex - 1);
  };

  const handleLaunchPoll = async () => {
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!cleanQ || cleanOpts.length < 2) return;

    const poll: LivePollData = {
      id: `poll_${Date.now()}`,
      question: cleanQ,
      options: cleanOpts,
      correctIndex: correctIndex !== null && correctIndex < cleanOpts.length ? correctIndex : null,
      durationSeconds,
      launchedAt: Date.now(),
    };

    setActivePoll(poll);
    setVotesByVoter({});
    setSelectedOption(null);
    setResultsShared(false);
    setSharedCounts(null);
    setSecondsLeft(durationSeconds);

    await publishPollMessage({
      channel: POLL_TOPIC,
      type: 'LAUNCH_POLL',
      poll,
    });
  };

  const handleEndAndShare = async () => {
    if (!activePoll) return;
    setResultsShared(true);
    setSharedCounts(liveCounts);
    setSecondsLeft(0);
    await publishPollMessage({
      channel: POLL_TOPIC,
      type: 'END_POLL',
      pollId: activePoll.id,
      counts: liveCounts,
    });
  };

  const handleClearPoll = async () => {
    if (!activePoll) return;
    const pollId = activePoll.id;
    setActivePoll(null);
    setVotesByVoter({});
    setSelectedOption(null);
    setResultsShared(false);
    setSharedCounts(null);
    setSecondsLeft(null);
    await publishPollMessage({
      channel: POLL_TOPIC,
      type: 'CLEAR_POLL',
      pollId,
    });
  };

  // Student action
  const handleStudentVote = async (idx: number) => {
    if (!activePoll || selectedOption !== null || resultsShared || secondsLeft === 0) return;
    setSelectedOption(idx);
    const voterIdentity = localParticipant?.identity || `student_${Date.now()}`;
    setVotesByVoter((prev) => ({ ...prev, [voterIdentity]: idx }));
    await publishPollMessage({
      channel: POLL_TOPIC,
      type: 'SUBMIT_VOTE',
      pollId: activePoll.id,
      voterIdentity,
      optionIndex: idx,
    });
  };

  const isTimerExpired = secondsLeft === 0 && activePoll?.durationSeconds != null;
  const showStudentResults = resultsShared || isTimerExpired;

  // ─── TUTOR VIEW ───
  if (isTutor) {
    return (
      <>
        {showFloatingTrigger && !isPanelOpen && (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className="fixed bottom-20 right-4 z-40 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FEF3C7] text-[#0D1B3E] font-bold text-sm border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[3px_3px_0px_#0D1B3E] transition-all cursor-pointer"
          >
            <BarChart3 className="w-4 h-4 text-[#F59E0B]" />
            <span>📊 Poll</span>
            {activePoll && !resultsShared && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            )}
          </button>
        )}

        {isPanelOpen && (
          <div className="fixed inset-x-2 bottom-20 sm:inset-x-auto sm:right-4 sm:bottom-20 sm:w-96 z-50 bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-2xl shadow-[6px_6px_0px_#0D1B3E] overflow-hidden flex flex-col max-h-[75dvh]">
            {/* Header */}
            <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 bg-[#FEF3C7] border-b-2 border-[#0D1B3E] shrink-0">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#F59E0B]" />
                <h3 className="font-extrabold text-sm tracking-tight">
                  {activePoll ? 'Live Poll Monitor' : 'Create Live Poll'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="p-1 rounded-lg hover:bg-[#0D1B3E]/10 transition-colors cursor-pointer"
                aria-label="Close Poll Panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-4 overflow-y-auto space-y-3 sm:space-y-4">
              {!activePoll ? (
                <>
                  {/* Question */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider mb-1.5">
                      Question
                    </label>
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="e.g., Which tense is used here?"
                      className="w-full px-3 py-2 text-sm font-medium bg-white border-2 border-[#0D1B3E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                    />
                  </div>

                  {/* Options */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-extrabold uppercase tracking-wider">
                        Options (2–4)
                      </label>
                      <span className="text-[11px] font-semibold text-[#0D1B3E]/70">
                        Tap ✓ to mark Quiz answer
                      </span>
                    </div>
                    {options.map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCorrectIndex(correctIndex === idx ? null : idx)
                          }
                          title="Mark as correct answer (optional)"
                          className={`p-2 rounded-xl border-2 border-[#0D1B3E] transition-colors cursor-pointer shrink-0 ${
                            correctIndex === idx
                              ? 'bg-emerald-400 text-[#0D1B3E]'
                              : 'bg-white text-[#0D1B3E]/40 hover:text-[#0D1B3E]'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setOptions((prev) =>
                              prev.map((item, i) => (i === idx ? e.target.value : item))
                            )
                          }
                          placeholder={`Option ${idx + 1}`}
                          className="flex-1 min-w-0 px-3 py-2 text-sm font-medium bg-white border-2 border-[#0D1B3E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                        />
                        {options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOption(idx)}
                            className="p-2 rounded-xl border-2 border-[#0D1B3E] bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer shrink-0"
                            aria-label="Remove option"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                    {options.length < 4 && (
                      <button
                        type="button"
                        onClick={handleAddOption}
                        className="flex items-center gap-1.5 text-xs font-bold text-[#0D1B3E] hover:underline cursor-pointer pt-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Option
                      </button>
                    )}
                  </div>

                  {/* Timer */}
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider mb-1.5">
                      Timer
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { label: 'None', value: null },
                        { label: '15s', value: 15 },
                        { label: '30s', value: 30 },
                        { label: '60s', value: 60 },
                      ].map((t) => (
                        <button
                          key={t.label}
                          type="button"
                          onClick={() => setDurationSeconds(t.value)}
                          className={`py-1.5 text-xs font-extrabold rounded-xl border-2 border-[#0D1B3E] transition-all cursor-pointer ${
                            durationSeconds === t.value
                              ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                              : 'bg-white hover:bg-[#FEF3C7]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Launch */}
                  <button
                    type="button"
                    onClick={handleLaunchPoll}
                    disabled={
                      !question.trim() ||
                      options.map((o) => o.trim()).filter(Boolean).length < 2
                    }
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#d97706] disabled:opacity-50 disabled:cursor-not-allowed text-[#0D1B3E] font-extrabold text-sm border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] transition-all cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    Launch Poll
                  </button>
                </>
              ) : (
                <>
                  {/* Active Poll Monitor */}
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-extrabold text-sm leading-snug">
                      {activePoll.question}
                    </p>
                    {secondsLeft !== null && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-extrabold bg-[#FEF3C7] border border-[#0D1B3E]">
                        <Clock className="w-3 h-3" />
                        {secondsLeft}s
                      </span>
                    )}
                  </div>

                  <div className="text-xs font-bold text-[#0D1B3E]/70">
                    {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'} received
                    {resultsShared && ' • Results shared with class'}
                  </div>

                  <div className="space-y-2.5">
                    {activePoll.options.map((opt, idx) => {
                      const count = displayCounts[idx] || 0;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      const isCorrect = activePoll.correctIndex === idx;

                      return (
                        <div
                          key={idx}
                          className="relative overflow-hidden rounded-xl border-2 border-[#0D1B3E] bg-white p-2.5"
                        >
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                              isCorrect ? 'bg-emerald-200/70' : 'bg-[#FEF3C7]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2 text-xs font-bold">
                            <span className="flex items-center gap-1.5">
                              {isCorrect && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              )}
                              {opt}
                            </span>
                            <span className="shrink-0 font-extrabold">
                              {count} ({pct}%)
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {!resultsShared && (
                      <button
                        type="button"
                        onClick={handleEndAndShare}
                        className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-500 text-[#0D1B3E] font-extrabold text-xs border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                      >
                        End & Share Results
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearPoll}
                      className="flex-1 min-w-[100px] py-2 px-3 rounded-xl bg-white hover:bg-rose-100 text-[#0D1B3E] font-extrabold text-xs border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all cursor-pointer"
                    >
                      Clear Poll
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  // ─── STUDENT VIEW ───
  if (!activePoll || studentDismissed) return null;

  return (
    <div className="fixed inset-x-2 bottom-20 sm:inset-x-auto sm:right-4 sm:bottom-20 sm:w-96 z-50 bg-[#FFFDF5] text-[#0D1B3E] border-2 border-[#0D1B3E] rounded-2xl shadow-[6px_6px_0px_#0D1B3E] overflow-hidden flex flex-col max-h-[75dvh] animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 bg-[#FEF3C7] border-b-2 border-[#0D1B3E] shrink-0">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#F59E0B]" />
          <span className="font-extrabold text-xs uppercase tracking-wider">
            Live Poll
          </span>
        </div>
        <div className="flex items-center gap-2">
          {secondsLeft !== null && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-extrabold bg-white border border-[#0D1B3E]">
              <Clock className="w-3 h-3" />
              {secondsLeft}s
            </span>
          )}
          {showStudentResults && (
            <button
              type="button"
              onClick={() => setStudentDismissed(true)}
              className="p-0.5 rounded-md hover:bg-[#0D1B3E]/10 cursor-pointer"
              aria-label="Dismiss poll"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-3 overflow-y-auto">
        <p className="font-extrabold text-sm leading-snug break-words">{activePoll.question}</p>

        <div className="space-y-2">
          {activePoll.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            const count = displayCounts[idx] || 0;
            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
            const hasCorrect = activePoll.correctIndex !== null;
            const isCorrect = activePoll.correctIndex === idx;
            const isWrongSelection = showStudentResults && hasCorrect && isSelected && !isCorrect;

            let borderBg = 'bg-white hover:bg-[#FEF3C7]/60';
            if (showStudentResults && hasCorrect) {
              if (isCorrect) borderBg = 'bg-emerald-100 border-emerald-700';
              else if (isWrongSelection) borderBg = 'bg-rose-100 border-rose-700';
            } else if (isSelected) {
              borderBg = 'bg-[#FEF3C7] ring-2 ring-[#F59E0B]';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={selectedOption !== null || showStudentResults}
                onClick={() => handleStudentVote(idx)}
                className={`relative w-full text-left overflow-hidden rounded-xl border-2 border-[#0D1B3E] p-2.5 transition-all ${
                  selectedOption === null && !showStudentResults
                    ? 'cursor-pointer active:scale-[0.99]'
                    : 'cursor-default'
                } ${borderBg}`}
              >
                {showStudentResults && (
                  <div
                    className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                      hasCorrect && isCorrect
                        ? 'bg-emerald-300/50'
                        : isWrongSelection
                        ? 'bg-rose-300/50'
                        : 'bg-[#F59E0B]/25'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                )}
                <div className="relative flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="flex items-center gap-1.5">
                    {showStudentResults && hasCorrect && isCorrect && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    )}
                    {isWrongSelection && (
                      <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
                    )}
                    {opt}
                  </span>
                  {showStudentResults ? (
                    <span className="shrink-0 font-extrabold">{pct}%</span>
                  ) : isSelected ? (
                    <span className="shrink-0 text-[11px] font-extrabold text-[#0D1B3E]">
                      Voted ✓
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {selectedOption !== null && !showStudentResults && (
          <p className="text-[11px] font-bold text-[#0D1B3E]/70 text-center">
            Vote recorded! Waiting for tutor to share results…
          </p>
        )}
      </div>
    </div>
  );
}
