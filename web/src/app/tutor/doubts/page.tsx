"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, MessageSquare, Search, Send, User } from 'lucide-react';
import { fastFetch } from '@/lib/fastCache';
import { useToast } from '@/context/ToastContext';

interface ChatMessage {
  id: string;
  ticketId: string;
  senderRole: 'STUDENT' | 'TUTOR';
  senderName: string;
  text: string;
  createdAt: string;
  status: 'SENT' | 'READ';
}

interface StudentThread {
  studentId: string;
  studentName: string;
  studentEmail: string;
  latestTicketId: string;
  isOtherTyping?: boolean;
  messages: ChatMessage[];
}

export default function TutorDoubtsMessengerPage() {
  const { showError } = useToast();
  const [threads, setThreads] = useState<StudentThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeStudentId, setActiveStudentId] = useState<string>('');
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    try {
      const cached =
        sessionStorage.getItem('isml_tutor_doubts_cache') ||
        localStorage.getItem('isml_tutor_doubts_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setThreads(parsed);
          setActiveStudentId((prev) => prev || parsed[0]?.studentId || '');
          setLoading(false);
        }
      }
    } catch {}
  }, []);

  const loadDoubts = () => {
    fetch('/api/portals/doubts', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((res) => {
      if (!res) {
        setLoading(false);
        return;
      }
      const list = Array.isArray(res?.data) ? res.data : [];
      const map = new Map<string, StudentThread>();

      list.forEach((t: any) => {
        const sId = t.studentId || t.studentEmail || t.id;
        if (!map.has(sId)) {
          map.set(sId, {
            studentId: sId,
            studentName: t.studentName || 'Student',
            studentEmail: t.studentEmail || '',
            latestTicketId: t.id,
            messages: [],
          });
        }
        const thread = map.get(sId)!;
        thread.latestTicketId = t.id;
        if (t.isOtherTyping) thread.isOtherTyping = true;
        if (Array.isArray(t.messages) && t.messages.length > 0) {
          t.messages.forEach((m: any) => {
            thread.messages.push({
              id: m.id,
              ticketId: t.id,
              senderRole: m.senderRole === 'TUTOR' ? 'TUTOR' : 'STUDENT',
              senderName: m.senderName || (m.senderRole === 'TUTOR' ? 'You' : t.studentName || 'Student'),
              text: m.text || m.messageText || '',
              createdAt: m.createdAt || new Date().toISOString(),
              status: 'READ',
            });
          });
        } else {
          thread.messages.push({
            id: `${t.id}-q`,
            ticketId: t.id,
            senderRole: 'STUDENT',
            senderName: t.studentName || 'Student',
            text: t.question || t.description || t.subject || '',
            createdAt: t.createdAt || new Date().toISOString(),
            status: 'READ',
          });
          if (Array.isArray(t.responses)) {
            t.responses.forEach((r: any) => {
              thread.messages.push({
                id: r.id,
                ticketId: t.id,
                senderRole: 'TUTOR',
                senderName: r.responderName || 'You',
                text: r.message,
                createdAt: r.createdAt || new Date().toISOString(),
                status: 'READ',
              });
            });
          }
        }
      });

      const arr = Array.from(map.values()).map((th) => ({
        ...th,
        messages: th.messages.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
      }));

      setThreads(arr);
      setActiveStudentId((prev) => prev || arr[0]?.studentId || '');
      try {
        const payload = JSON.stringify(arr);
        sessionStorage.setItem('isml_tutor_doubts_cache', payload);
        localStorage.setItem('isml_tutor_doubts_cache', payload);
      } catch {}
      setLoading(false);
    });
  };

  useEffect(() => {
    loadDoubts();
    const onSync = () => loadDoubts();
    window.addEventListener('isml:realtime-sync', onSync);
    const poll = setInterval(loadDoubts, 1500);
    return () => {
      window.removeEventListener('isml:realtime-sync', onSync);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeStudentId, threads]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.studentName.toLowerCase().includes(q) ||
        t.studentEmail.toLowerCase().includes(q),
    );
  }, [threads, search]);

  const activeThread = useMemo(
    () => threads.find((t) => t.studentId === activeStudentId) || threads[0] || null,
    [threads, activeStudentId],
  );

  const handleSendReply = async () => {
    const text = composer.trim();
    if (!text || !activeThread || isSending) return;
    setIsSending(true);
    try {
      const res = await fetch('/api/portals/doubts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: activeThread.latestTicketId,
          answer: text,
        }),
      });
      if (!res.ok) throw new Error('Failed to send reply');
      const newMsg: ChatMessage = {
        id: `msg-${Date.now()}`,
        ticketId: activeThread.latestTicketId,
        senderRole: 'TUTOR',
        senderName: 'You',
        text,
        createdAt: new Date().toISOString(),
        status: 'SENT',
      };
      setThreads((prev) =>
        prev.map((th) =>
          th.studentId === activeThread.studentId
            ? { ...th, messages: [...th.messages, newMsg] }
            : th,
        ),
      );
      setComposer('');
      setIsTyping(false);
    } catch {
      showError('Could not send reply.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full h-[calc(100vh-5.5rem)] flex flex-col bg-[#FFFDF5] rounded-2xl border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] overflow-hidden overflow-x-hidden">
      {/* Neo-Brutalist Header */}
      <div className="px-3 sm:px-6 py-3 sm:py-3.5 bg-[#FFFBEB] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4 text-[#0D1B3E]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold text-[#0D1B3E] tracking-tight truncate">
              Student Doubt Support
            </h1>
            <p className="text-[11px] text-[#0D1B3E]/70 truncate">1-on-1 live chat with your batch students</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#FEF3C7] border-2 border-[#0D1B3E] text-[11px] font-bold text-[#0D1B3E] shrink-0">
          ● Live
        </span>
      </div>

      {/* Messenger Split Body */}
      <div className="flex-1 flex min-h-0">
        {/* Left Student List */}
        <div className={`${mobileShowChat ? 'hidden sm:flex' : 'flex'} w-full sm:w-72 lg:w-80 sm:border-r-2 border-[#0D1B3E] flex-col bg-[#FFFBEB] shrink-0`}>
          <div className="p-3 border-b-2 border-[#0D1B3E] bg-[#FFFDF5]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#0D1B3E]/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFFDF5] text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 border-2 border-[#0D1B3E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y-2 divide-[#0D1B3E]/15">
            {loading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="p-3 rounded-xl border-2 border-[#0D1B3E]/15 bg-[#FFFDF5] animate-pulse space-y-2">
                    <div className="h-4 w-32 bg-[#0D1B3E]/15 rounded" />
                    <div className="h-3 w-48 bg-[#0D1B3E]/10 rounded" />
                  </div>
                ))}
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-6 text-center text-xs font-semibold text-[#0D1B3E]/60">
                No student messages yet.
              </div>
            ) : (
              filteredThreads.map((th) => {
                const isActive = activeThread?.studentId === th.studentId;
                const lastMsg = th.messages[th.messages.length - 1];
                return (
                  <button
                    key={th.studentId}
                    onClick={() => { setActiveStudentId(th.studentId); setMobileShowChat(true); }}
                    className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                      isActive ? 'bg-[#FEF3C7] border-l-4 border-l-[#0D1B3E]' : 'hover:bg-[#FFFDF5]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] text-[#0D1B3E] font-extrabold text-xs flex items-center justify-center shrink-0">
                      {th.studentName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#0D1B3E] truncate">{th.studentName}</span>
                        <span className="text-[10px] font-bold text-[#0D1B3E]/60 shrink-0">Student</span>
                      </div>
                      <p className="text-[11px] text-[#0D1B3E]/70 truncate mt-0.5">
                        {lastMsg ? lastMsg.text : 'No messages yet'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 1-on-1 Chat Window */}
        <div className={`${mobileShowChat ? 'flex' : 'hidden sm:flex'} flex-1 flex-col bg-[#FFFDF5] min-w-0`}>
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-[#0D1B3E]/60">
              <MessageSquare className="w-10 h-10 mb-2 text-[#0D1B3E]/40" />
              <p className="text-sm font-bold text-[#0D1B3E]">Select a student to reply</p>
            </div>
          ) : (
            <>
              <div className="px-3 sm:px-5 py-3 bg-[#FFFBEB] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="sm:hidden px-2.5 py-1 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF3C7] text-[#0D1B3E] border-2 border-[#0D1B3E] text-xs font-bold shrink-0"
                    aria-label="Back to students"
                  >
                    ←
                  </button>
                  <div className="w-8 h-8 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] text-[#0D1B3E] font-bold text-xs flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-extrabold text-[#0D1B3E] truncate">{activeThread.studentName}</h2>
                    <p className="text-[11px] text-[#0D1B3E]/70 truncate">{activeThread.studentEmail}</p>
                  </div>
                </div>
                {activeThread.isOtherTyping && (
                  <span className="text-[11px] font-bold text-emerald-700 animate-pulse shrink-0">
                    {activeThread.studentName} is typing...
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3">
                {activeThread.messages.map((m) => {
                  const isMe = m.senderRole === 'TUTOR';
                  return (
                    <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-3.5 sm:px-4 py-2.5 text-xs leading-relaxed border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] ${
                          isMe
                            ? 'bg-[#F59E0B] text-[#0D1B3E] rounded-br-sm'
                            : 'bg-[#FFFBEB] text-[#0D1B3E] rounded-bl-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap font-medium">{m.text}</p>
                        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-bold text-[#0D1B3E]/70">
                          <span>
                            {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {isMe && (
                            m.status === 'READ' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-[#0D1B3E]" />
                            ) : (
                              <Check className="w-3.5 h-3.5 text-[#0D1B3E]/70" />
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {activeThread.isOtherTyping && (
                  <div className="flex justify-start">
                    <div className="bg-[#FFFBEB] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/60 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/60 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-2 h-2 rounded-full bg-[#0D1B3E]/60 animate-bounce" />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              <div className="p-2.5 sm:p-3 bg-[#FFFBEB] border-t-2 border-[#0D1B3E] flex items-center gap-2">
                <input
                  type="text"
                  value={composer}
                  onChange={(e) => {
                    setComposer(e.target.value);
                    setIsTyping(e.target.value.trim().length > 0);
                    if (activeThread?.latestTicketId && e.target.value.trim().length > 0) {
                      fetch('/api/portals/doubts', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ typing: true, conversationId: activeThread.latestTicketId }),
                      }).catch(() => null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendReply();
                    }
                  }}
                  placeholder={`Reply to ${activeThread.studentName}...`}
                  className="flex-1 min-w-0 px-3 sm:px-4 py-2 text-xs bg-[#FFFDF5] text-[#0D1B3E] placeholder:text-[#0D1B3E]/50 border-2 border-[#0D1B3E] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F59E0B]"
                />
                <button
                  onClick={handleSendReply}
                  disabled={!composer.trim() || isSending}
                  className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-[#0D1B3E] border-2 border-[#0D1B3E] font-bold shadow-[2px_2px_0px_#0D1B3E] rounded-xl flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
