"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  MessageSquare,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import { fastFetch } from '@/lib/fastCache';
import { useToast } from '@/context/ToastContext';

interface ChatMessage {
  id: string;
  senderRole: 'STUDENT' | 'TUTOR';
  senderName: string;
  text: string;
  createdAt: string;
  status: 'SENT' | 'READ';
}

interface TutorContact {
  id: string;
  conversationId?: string;
  tutorName: string;
  courseName: string;
  batchName: string;
  isOtherTyping?: boolean;
  messages: ChatMessage[];
}

export default function StudentDoubtsMessengerPage() {
  const { showError } = useToast();
  const [contacts, setContacts] = useState<TutorContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadChats = () => {
    Promise.all([
      fetch('/api/portals/doubts', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/portals/student/learning').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/live-classes').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([doubtsRes, learningRes, liveRes]) => {
      if (!doubtsRes) {
        setLoading(false);
        return;
      }
      const doubtsList = Array.isArray(doubtsRes?.data) ? doubtsRes.data : [];
      const tutorMap = new Map<string, TutorContact>();

      // Seed assigned batch tutor(s) from student learning context or live classes
      const learningData = learningRes?.data || learningRes || {};
      const liveList = Array.isArray(liveRes?.data) ? liveRes.data : [];
      const liveTutor = liveList.find((lc: any) => lc.tutorName)?.tutorName;
      const assignedTutor = learningData?.tutorName || learningData?.facultyName || learningData?.batch?.tutorName || learningData?.batches?.[0]?.tutorName || liveTutor;
      const courseName = learningData?.courseName || learningData?.course?.name || 'Enrolled Course';
      const batchName = learningData?.batchName || learningData?.batch?.name || 'Active Batch';
      if (assignedTutor) {
        const key = String(assignedTutor).toLowerCase();
        tutorMap.set(key, {
          id: `tutor-${key}`,
          tutorName: assignedTutor,
          courseName,
          batchName,
          messages: [],
        });
      }

      // Group real doubt messages by tutor (merge generic 'Assigned Tutor' into the real assignedTutor if known)
      doubtsList.forEach((d: any) => {
        const rawTName = d.tutorName && d.tutorName !== 'Assigned Tutor' ? d.tutorName : null;
        const tName = rawTName || assignedTutor || d.answeredBy || 'Assigned Tutor';
        const key = String(tName).toLowerCase();
        if (!tutorMap.has(key)) {
          tutorMap.set(key, {
            id: `tutor-${key}`,
            tutorName: tName,
            courseName: d.courseName || courseName,
            batchName: d.batchName || batchName,
            messages: [],
          });
        }
        const contact = tutorMap.get(key)!;
        if (d.id) contact.conversationId = d.id;
        if (d.isOtherTyping) contact.isOtherTyping = true;
        if (Array.isArray(d.messages) && d.messages.length > 0) {
          d.messages.forEach((m: any) => {
            contact.messages.push({
              id: m.id,
              senderRole: m.senderRole === 'TUTOR' ? 'TUTOR' : 'STUDENT',
              senderName: m.senderName || (m.senderRole === 'TUTOR' ? tName : 'You'),
              text: m.text || m.messageText || '',
              createdAt: m.createdAt || new Date().toISOString(),
              status: 'READ',
            });
          });
        } else {
          contact.messages.push({
            id: `${d.id}-q`,
            senderRole: 'STUDENT',
            senderName: 'You',
            text: d.question || d.description || d.subject || '',
            createdAt: d.createdAt || new Date().toISOString(),
            status: d.answer || d.reply ? 'READ' : 'SENT',
          });
          if (d.answer || d.reply) {
            contact.messages.push({
              id: `${d.id}-a`,
              senderRole: 'TUTOR',
              senderName: tName,
              text: d.answer || d.reply,
              createdAt: d.updatedAt || d.createdAt || new Date().toISOString(),
              status: 'READ',
            });
          }
        }
      });

      const list = Array.from(tutorMap.values()).map((c) => ({
        ...c,
        messages: c.messages.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        ),
      }));

      if (list.length === 0) {
        list.push({
          id: 'tutor-default',
          tutorName: 'Assigned Batch Tutor',
          courseName,
          batchName,
          messages: [],
        });
      }

      setContacts(list);
      setActiveId((prev) => prev || list[0].id);
      setLoading(false);
    });
  };

  useEffect(() => {
    loadChats();
    const onSync = () => loadChats();
    window.addEventListener('isml:realtime-sync', onSync);
    const poll = setInterval(loadChats, 1500);
    return () => {
      window.removeEventListener('isml:realtime-sync', onSync);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeId, contacts]);

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.tutorName.toLowerCase().includes(q) ||
        c.courseName.toLowerCase().includes(q) ||
        c.batchName.toLowerCase().includes(q),
    );
  }, [contacts, search]);

  const activeContact = useMemo(
    () => contacts.find((c) => c.id === activeId) || contacts[0] || null,
    [contacts, activeId],
  );

  const handleSendMessage = async () => {
    const text = composer.trim();
    if (!text || !activeContact || isSending) return;
    setIsSending(true);
    try {
      const res = await fetch('/api/portals/doubts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: `${activeContact.courseName} — Direct Doubt`,
          question: text,
          tutorName: activeContact.tutorName,
        }),
      });
      if (!res.ok) throw new Error('Failed to send');
      const newMsg: ChatMessage = {
        id: `msg-${Date.now()}`,
        senderRole: 'STUDENT',
        senderName: 'You',
        text,
        createdAt: new Date().toISOString(),
        status: 'SENT',
      };
      setContacts((prev) =>
        prev.map((c) =>
          c.id === activeContact.id ? { ...c, messages: [...c.messages, newMsg] } : c,
        ),
      );
      setComposer('');
      setIsTyping(false);
    } catch {
      showError('Could not send message. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="w-full h-[calc(100vh-5.5rem)] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Top Bar (Pure White Facebook Messenger Header) */}
      <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#0084FF] flex items-center justify-center shadow-xs">
            <MessageSquare className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">Doubt Messenger</h1>
            <p className="text-[11px] text-slate-500">1-on-1 chat with your batch tutor</p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
          ● Live
        </span>
      </div>

      {/* Messenger Split Body */}
      <div className="flex-1 flex min-h-0">
        {/* Left Tutor Contact List */}
        <div className="w-full sm:w-72 lg:w-80 border-r border-slate-200 flex flex-col bg-slate-50/50 shrink-0">
          <div className="p-3 border-b border-slate-200 bg-white">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tutor or batch..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0052CC]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading chats...</div>
            ) : (
              filteredContacts.map((c) => {
                const isActive = activeContact?.id === c.id;
                const lastMsg = c.messages[c.messages.length - 1];
                return (
                  <button
                    key={c.id}
                    onClick={() => setActiveId(c.id)}
                    className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                      isActive ? 'bg-blue-50/80 border-l-4 border-l-[#0052CC]' : 'hover:bg-white'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-[#0052CC]/10 text-[#0052CC] font-extrabold text-xs flex items-center justify-center shrink-0">
                      {c.tutorName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 truncate">{c.tutorName}</span>
                        <span className="text-[10px] text-emerald-600 font-bold shrink-0">Tutor</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 truncate">
                        {c.courseName} • {c.batchName}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {lastMsg ? lastMsg.text : 'Start chatting with your tutor...'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 1-on-1 Chat Window */}
        <div className="flex-1 flex flex-col bg-[#F0F4F8] min-w-0">
          {activeContact && (
            <>
              {/* Chat Header */}
              <div className="px-5 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#0052CC] text-white font-bold text-xs flex items-center justify-center">
                    {activeContact.tutorName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      <span>{activeContact.tutorName}</span>
                      <UserCheck className="w-3.5 h-3.5 text-[#0052CC]" />
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {activeContact.courseName} • {activeContact.batchName}
                    </p>
                  </div>
                </div>
                {activeContact.isOtherTyping && (
                  <span className="text-[11px] font-semibold text-emerald-600 animate-pulse">
                    {activeContact.tutorName} is typing...
                  </span>
                )}
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {activeContact.messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-slate-400">
                    <MessageSquare className="w-9 h-9 mb-2 text-slate-300" />
                    <p className="text-xs font-bold text-slate-600">
                      Say hi to {activeContact.tutorName}
                    </p>
                    <p className="text-[11px] mt-0.5">
                      Type your doubt below — your tutor will reply right here.
                    </p>
                  </div>
                ) : (
                  activeContact.messages.map((m) => {
                    const isMe = m.senderRole === 'STUDENT';
                    return (
                      <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-2xs text-xs leading-relaxed ${
                            isMe
                              ? 'bg-[#0084FF] text-white rounded-br-sm'
                              : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.text}</p>
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isMe ? 'text-blue-100' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMe &&
                              (m.status === 'READ' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-blue-200" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {activeContact.isOtherTyping && (
                  <div className="flex justify-start">
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-2xs flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Direct Composer */}
              <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2.5">
                <input
                  type="text"
                  value={composer}
                  onChange={(e) => {
                    setComposer(e.target.value);
                    setIsTyping(e.target.value.trim().length > 0);
                    if (activeContact?.conversationId && e.target.value.trim().length > 0) {
                      fetch('/api/portals/doubts', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ typing: true, conversationId: activeContact.conversationId }),
                      }).catch(() => null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={`Message ${activeContact.tutorName}...`}
                  className="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0052CC]"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!composer.trim() || isSending}
                  className="px-4 py-2.5 bg-[#0052CC] hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors"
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
