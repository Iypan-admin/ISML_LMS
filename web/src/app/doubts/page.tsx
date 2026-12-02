"use client";

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { 
  MessageSquare, 
  Send, 
  Bot, 
  User, 
  CheckCircle2, 
  Plus, 
  X, 
  Sparkles, 
  Clock, 
  Check, 
  CheckCheck, 
  HelpCircle,
  Sun,
  Moon,
  ShieldCheck,
  Zap,
  Info,
  ChevronLeft
} from 'lucide-react';
import { playMessageSound } from '@/lib/soundEffects';
import { getCurrentSupportShift, SupportShiftInfo } from '@/lib/doubtsSupportShift';

export default function DoubtsPage() {
  const [studentInfo, setStudentInfo] = useState({
    name: 'Student',
    rollNo: '',
    id: '',
    college: 'The American College',
    batch: 'Morning Batch',
    course: 'French Language Track',
    tutor: 'Joy JK'
  });

  const [threads, setThreads] = useState<any[]>([]);
  const [activeThread, setActiveThread] = useState<any | null>(null);
  const [newMsg, setNewMsg] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  
  // Ask New Doubt Modal State
  const [showNewDoubtModal, setShowNewDoubtModal] = useState(false);
  const [newTopic, setNewTopic] = useState('');
  const [newCategory, setNewCategory] = useState<'Grammar' | 'Pronunciation' | 'Homework' | 'Exam Doubt'>('Grammar');
  const [newQuestionText, setNewQuestionText] = useState('');

  // 🕒 Support Shift State (09:00 AM - 05:00 PM: Tutor, 05:00 PM - 09:00 AM: AI Support)
  const [shiftInfo, setShiftInfo] = useState<SupportShiftInfo>(getCurrentSupportShift());

  useEffect(() => {
    setShiftInfo(getCurrentSupportShift());
    const timer = setInterval(() => {
      setShiftInfo(getCurrentSupportShift());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // 1. Identify current logged-in student
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
        if (stored) {
          const parsed = JSON.parse(stored);
          setStudentInfo({
            name: parsed.name || 'Student',
            rollNo: parsed.rollNo || parsed.registrationNumber || parsed.studentId || '',
            id: parsed.id || parsed.studentId || '',
            college: parsed.collegeName || parsed.tenantName || 'The American College',
            batch: parsed.batchName || 'Morning Batch',
            course: parsed.enrolledCourseName || parsed.courseName || 'French Language Track',
            tutor: parsed.tutorName || 'Joy JK'
          });
        }
      }
    } catch {}
  }, []);

  // 2. Fetch from DB (/api/portals/doubts) filtered strictly for this student
  const loadDoubts = () => {
    let currentRoll = '';
    let currentId = '';
    let currentName = '';

    try {
      const stored = localStorage.getItem('isml_user') || localStorage.getItem('isml_student_profile');
      if (stored) {
        const u = JSON.parse(stored);
        currentRoll = u.rollNo || u.studentId || '';
        currentId = u.id || u.studentId || '';
        currentName = u.name || '';
      }
    } catch {}

    fetch('/api/portals/doubts')
      .then((res) => res.json())
      .then((json) => {
        setIsLoading(false);
        if (json?.data && Array.isArray(json.data)) {
          // Strictly filter doubts belonging ONLY to this logged-in student & their assigned tutor
          const myDoubts = json.data.filter((t: any) => {
            if (!currentRoll && !currentName && !currentId) return false;
            const matchRoll = currentRoll && (t.studentRollNo?.toLowerCase() === currentRoll.toLowerCase() || t.studentId?.toLowerCase() === currentRoll.toLowerCase());
            const matchId = currentId && (t.studentId?.toLowerCase() === currentId.toLowerCase() || t.studentRollNo?.toLowerCase() === currentId.toLowerCase());
            const matchName = currentName && t.studentName?.toLowerCase().trim() === currentName.toLowerCase().trim();
            return matchRoll || matchId || matchName;
          });

          setThreads(myDoubts);
          setActiveThread((prev: any) => {
            if (!prev) return myDoubts[0] || null;
            const updatedMatch = myDoubts.find((t: any) => t.id === prev.id);
            if (updatedMatch && (updatedMatch.messages?.length || 0) > (prev.messages?.length || 0)) {
              return updatedMatch;
            }
            return prev;
          });
        } else {
          setThreads([]);
          setActiveThread(null);
        }
      })
      .catch(() => {
        setIsLoading(false);
        setThreads([]);
        setActiveThread(null);
      });
  };

  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Broadcast typing status
  const broadcastTyping = () => {
    if (!activeThread?.id) return;
    try {
      const bc = new BroadcastChannel('isml_doubts_webhook');
      bc.postMessage({ type: 'TYPING', sender: 'STUDENT', threadId: activeThread.id });
      bc.close();
    } catch {}
  };

  useEffect(() => {
    loadDoubts();

    // 1. Cross-tab BroadcastChannel webhook
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('isml_doubts_webhook');
      channel.onmessage = (event) => {
        if (event?.data?.type === 'DOUBTS_UPDATED') {
          setIsOtherTyping(false);
          loadDoubts();
        } else if (event?.data?.type === 'TYPING' && event?.data?.sender === 'TUTOR' && event?.data?.threadId === activeThread?.id) {
          setIsOtherTyping(true);
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = setTimeout(() => setIsOtherTyping(false), 2500);
        }
      };
    } catch {}

    // 2. Window event listener
    const handleSync = () => loadDoubts();
    window.addEventListener('isml-realtime-event', handleSync);
    window.addEventListener('isml-doubt-thread-updated', handleSync);

    // 3. Background polling webhook sync every 10s
    const interval = setInterval(loadDoubts, 10000);

    return () => {
      channel?.close();
      window.removeEventListener('isml-realtime-event', handleSync);
      window.removeEventListener('isml-doubt-thread-updated', handleSync);
      clearInterval(interval);
    };
  }, []);

  const currentActiveThread = activeThread;
  const previousCountRef = useRef<number>(0);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior
      });
    }
  };

  // Only scroll to bottom when candidate explicitly sends or a brand new message arrives
  useEffect(() => {
    const currentCount = currentActiveThread?.messages?.length || 0;
    
    // First load of thread: instant scroll without scrolling the whole page window
    if (previousCountRef.current === 0 && currentCount > 0) {
      scrollToBottom('instant');
      previousCountRef.current = currentCount;
      return;
    }

    // When a new message actually arrives
    if (currentCount > previousCountRef.current) {
      const lastMsg = currentActiveThread?.messages?.[currentCount - 1];
      if (lastMsg && lastMsg.sender !== 'STUDENT') {
        playMessageSound('RECEIVED');
      }
      scrollToBottom('smooth');
    }
    previousCountRef.current = currentCount;
  }, [currentActiveThread?.id, currentActiveThread?.messages?.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMsg.trim() || !currentActiveThread) return;

    const newMsgObj = {
      id: `msg-${Date.now()}`,
      sender: 'STUDENT' as const,
      senderName: studentInfo.name,
      text: newMsg,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ', ' + new Date().toLocaleDateString([], { month: 'short', day: 'numeric' })
    };

    const updatedMessages = [...(currentActiveThread.messages || []), newMsgObj];
    const updatedThread = { ...currentActiveThread, messages: updatedMessages };

    setActiveThread(updatedThread);
    setThreads(prev => prev.map(t => t.id === updatedThread.id ? updatedThread : t));
    setNewMsg('');
    playMessageSound('SENT');

    // Persist to DB API
    try {
      await fetch('/api/portals/doubts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REPLY',
          threadId: currentActiveThread.id,
          message: newMsgObj
        })
      });
      window.dispatchEvent(new CustomEvent('isml-doubt-thread-updated', { detail: threads }));
      window.dispatchEvent(new CustomEvent('isml-realtime-event', { detail: { type: 'DOUBTS_UPDATED' } }));
      try {
        const bc = new BroadcastChannel('isml_doubts_webhook');
        bc.postMessage({ type: 'DOUBTS_UPDATED' });
        bc.close();
      } catch {}
    } catch {}
  };

  const handleCreateDoubt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopic.trim() || !newQuestionText.trim()) return;

    const formattedTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' • ' + new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

    const initialMessages: any[] = [
      {
        id: `msg-${Date.now()}`,
        sender: "STUDENT",
        senderName: studentInfo.name,
        text: newQuestionText,
        timestamp: formattedTime
      }
    ];

    // Check shift mode
    if (shiftInfo.isTutorShift) {
      initialMessages.push({
        id: `msg-tutor-ack-${Date.now()}`,
        sender: "AI_ASSISTANT",
        senderName: "Faculty Desk Dispatcher",
        text: `📌 Ticket #${createdThread?.ticketNo || 'TKT-LIVE'} assigned to Dr. Joy JK.\nFaculty working shift is active (09:00 AM - 05:00 PM). Dr. Joy JK will review and respond live here.`,
        timestamp: formattedTime
      });
    }

    const createdThread: any = {
      id: `dt-${Date.now()}`,
      ticketNo: `TKT-${Date.now().toString().slice(-4)}`,
      topicTitle: newTopic,
      category: newCategory,
      batchId: 'batch-all',
      batchName: studentInfo.batch,
      courseName: studentInfo.course,
      studentId: studentInfo.id || studentInfo.rollNo || 'std-current',
      studentName: studentInfo.name,
      studentRollNo: studentInfo.rollNo,
      collegeName: studentInfo.college,
      assignedTutorName: studentInfo.tutor,
      assignedTutorRole: "Main Tutor",
      status: "OPEN",
      createdAt: formattedTime,
      messages: initialMessages
    };

    const newThreads = [createdThread, ...threads];
    setThreads(newThreads);
    setActiveThread(createdThread);
    setShowNewDoubtModal(false);
    setNewTopic('');
    setNewQuestionText('');

    // Persist to real backend DB
    try {
      await fetch('/api/portals/doubts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createdThread)
      });
      window.dispatchEvent(new CustomEvent('isml-doubt-thread-updated', { detail: newThreads }));
      window.dispatchEvent(new CustomEvent('isml-realtime-event', { detail: { type: 'DOUBTS_UPDATED', thread: createdThread } }));
      try {
        const bc = new BroadcastChannel('isml_doubts_webhook');
        bc.postMessage({ type: 'DOUBTS_UPDATED', thread: createdThread });
        bc.close();
      } catch {}
    } catch {}
  };

  const studentInitial = (studentInfo.name || 'S').trim().charAt(0).toUpperCase();

  return (
    <div className="font-sans w-full flex-1 flex flex-col md:space-y-2 pb-0 max-w-7xl mx-auto md:px-0 h-full overflow-hidden">
      {/* ☀️ ENTERPRISE LIVE SHIFT STATUS BANNER (Desktop Only / Slim Minimal Header) */}
      <div className={`hidden md:block px-4 py-2 rounded-2xl shadow-2xs border transition-all shrink-0 ${
        shiftInfo.isTutorShift 
          ? 'bg-gradient-to-r from-blue-50/80 via-indigo-50/30 to-white border-blue-200/80 text-slate-900' 
          : 'bg-gradient-to-r from-purple-50/80 via-indigo-50/30 to-white border-purple-200/80 text-slate-900'
      }`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`w-7 h-7 rounded-lg text-white font-bold flex items-center justify-center shadow-xs flex-shrink-0 ${
              shiftInfo.isTutorShift ? 'bg-blue-600' : 'bg-purple-600'
            }`}>
              {shiftInfo.isTutorShift ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </span>
            <div className="flex items-center gap-3">
              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                shiftInfo.isTutorShift 
                  ? 'bg-blue-100/90 text-blue-900 border-blue-300' 
                  : 'bg-purple-100/90 text-purple-900 border-purple-300'
              }`}>
                {shiftInfo.badgeLabel}
              </span>
              <p className="text-xs text-slate-600 font-medium">
                Active Desk: <strong className="text-slate-900">{shiftInfo.activeHandler}</strong> ({shiftInfo.workingHoursText})
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowNewDoubtModal(true)}
            className="px-3 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1 shadow-xs cursor-pointer transition-transform active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ask a Doubt</span>
          </button>
        </div>
      </div>

      {/* 💬 FULL MESSENGER SUITE: ZERO BODY SCROLL, EXACT FIT, FIXED BOTTOM BAR */}
      <div className="bg-white md:rounded-2xl md:border border-slate-200/90 md:shadow-sm overflow-hidden flex flex-col md:flex-row flex-1 h-full min-h-0">
        {/* LEFT COLUMN: CONVERSATION LIST (SIDEBAR) */}
        <div className={`w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-r border-slate-200/90 bg-white md:bg-slate-50/70 flex-col shrink-0 h-full ${
          activeThread ? 'hidden md:flex' : 'flex'
        }`}>
          {/* Conversations List Header */}
          <div className="p-3.5 sm:p-4 border-b border-slate-200/80 bg-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs sm:text-sm font-black text-slate-900 tracking-wide">
                Conversations
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-200">
                {threads.length} Messages
              </span>
              <button
                onClick={() => setShowNewDoubtModal(true)}
                className="md:hidden p-1.5 bg-blue-600 text-white rounded-lg shadow-sm"
                title="Ask a Doubt"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Scrollable List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {threads.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <HelpCircle className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-xs font-bold text-slate-700">No Messages Yet</p>
                <p className="text-[11px] text-slate-400">Click "Ask a Doubt" to start chatting with your tutor.</p>
              </div>
            ) : (
              threads.map((thread) => {
                const isSelected = activeThread?.id === thread.id;
                const lastMessage = thread.messages && thread.messages.length > 0 
                  ? thread.messages[thread.messages.length - 1] 
                  : null;
                const isResolved = thread.status === 'RESOLVED';

                return (
                  <div
                    key={thread.id}
                    onClick={() => setActiveThread(thread)}
                    role="button"
                    tabIndex={0}
                    className={`w-full text-left p-3 rounded-2xl transition-all duration-150 cursor-pointer flex items-start gap-3 relative select-none ${
                      isSelected
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/20'
                        : 'bg-white hover:bg-slate-100/80 active:bg-slate-200 text-slate-800 border border-slate-200/60'
                    }`}
                  >
                    {/* Category Avatar / Icon */}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs ${
                      isSelected 
                        ? 'bg-white/20 text-white' 
                        : 'bg-gradient-to-tr from-blue-50 to-indigo-100 text-blue-700 border border-blue-200'
                    }`}>
                      {thread.category === 'Grammar' ? 'GR' : thread.category === 'Pronunciation' ? 'PR' : 'HW'}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {thread.ticketNo || thread.id}
                        </span>
                        <span className={`text-[9px] font-mono ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                          {lastMessage?.timestamp?.split(',')[0] || ''}
                        </span>
                      </div>

                      <h4 className="text-xs font-black truncate leading-snug">
                        {thread.topicTitle}
                      </h4>

                      <p className={`text-[11px] truncate mt-0.5 ${
                        isSelected ? 'text-blue-100' : 'text-slate-500'
                      }`}>
                        {lastMessage ? lastMessage.text : 'No messages yet'}
                      </p>

                      <div className="flex items-center justify-between gap-1 mt-1.5 pt-1 border-t border-white/10">
                        <span className={`text-[9px] font-extrabold uppercase tracking-wider ${
                          isSelected ? 'text-blue-200' : 'text-blue-600'
                        }`}>
                          {thread.category}
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          isResolved 
                            ? isSelected ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : isSelected ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}>
                          {thread.status}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: ACTIVE CONVERSATION MESSENGER ROOM (WHATSAPP FEEL) */}
        <div className={`flex-1 flex-col bg-slate-100/70 md:bg-slate-50/50 min-w-0 h-full ${
          !activeThread ? 'hidden md:flex' : 'flex'
        }`}>
          {currentActiveThread ? (
            <>
              {/* WhatsApp-Style Clean Messenger Header */}
              <div className="p-3 sm:p-4 bg-white border-b border-slate-200/80 flex items-center justify-between shrink-0 shadow-2xs">
                <div className="flex items-center gap-2.5 truncate">
                  {/* Mobile Back Button to thread list */}
                  <button
                    onClick={() => setActiveThread(null)}
                    className="md:hidden p-1.5 -ml-1 text-slate-700 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                    <User className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="truncate">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                        {currentActiveThread.assignedTutorName}
                      </h2>
                      <span className="text-[9px] sm:text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded-full border border-blue-200 shrink-0">
                        Faculty
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 truncate font-medium">
                      {currentActiveThread.topicTitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider border ${
                    currentActiveThread.status === 'RESOLVED'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-blue-50 text-blue-800 border-blue-200'
                  }`}>
                    {currentActiveThread.status}
                  </span>
                </div>
              </div>

              {/* Shift Information Pill inside active chat */}
              <div className={`px-3 sm:px-4 py-1.5 border-b flex items-center justify-between text-[10px] sm:text-xs shrink-0 ${
                shiftInfo.isTutorShift 
                  ? 'bg-blue-50/70 border-blue-100 text-blue-900' 
                  : 'bg-purple-50/70 border-purple-100 text-purple-900'
              }`}>
                <span className="flex items-center gap-1.5 truncate">
                  {shiftInfo.isTutorShift ? (
                    <>
                      <Zap className="w-3 h-3 text-blue-600 shrink-0" />
                      <span className="truncate"><strong>Live Tutor Active (9AM-5PM):</strong> Faculty responds live.</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-purple-600 shrink-0" />
                      <span className="truncate"><strong>AI Academic Assistant:</strong> Instant CEFR answers.</span>
                    </>
                  )}
                </span>
                <span className="text-[9px] font-mono font-bold opacity-80 hidden sm:inline shrink-0">
                  Ticket #{currentActiveThread.ticketNo || currentActiveThread.id}
                </span>
              </div>

              {/* Messages Feed (Edge-to-Edge WhatsApp Bubble Stream) */}
              <div 
                ref={messagesContainerRef}
                className="flex-1 p-2.5 sm:p-4 overflow-y-auto space-y-2.5 bg-slate-100/70 font-sans"
              >
                {(currentActiveThread.messages || []).map((m: any, mIdx: number) => {
                  const isStudent = m.sender === 'STUDENT';
                  const isAI = m.sender === 'AI_ASSISTANT';
                  const isTutor = m.sender === 'TUTOR';

                  return (
                    <div 
                      key={m.id || mIdx} 
                      className={`flex items-end gap-1.5 sm:gap-2 ${isStudent ? 'justify-end' : 'justify-start'}`}
                    >
                      {/* Left Avatar for Faculty or AI */}
                      {!isStudent && (
                        <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 shadow-2xs ${
                          isAI 
                            ? 'bg-gradient-to-tr from-purple-600 to-indigo-600 text-white ring-1 ring-purple-200' 
                            : 'bg-gradient-to-tr from-blue-700 to-indigo-700 text-white ring-1 ring-blue-200'
                        }`}>
                          {isAI ? <Bot className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                        </div>
                      )}

                      {/* Message Bubble — Clean Whatsapp Style */}
                      <div className={`group relative max-w-[85%] sm:max-w-md px-3.5 py-2 rounded-2xl text-xs sm:text-[13px] shadow-2xs ${
                        isStudent 
                          ? 'bg-blue-600 text-white rounded-br-xs' 
                          : isAI 
                            ? 'bg-white text-slate-800 rounded-bl-xs border border-purple-200/90'
                            : 'bg-white text-slate-800 rounded-bl-xs border border-slate-200/90'
                      }`}>
                        {/* Tutor or AI Sender Title (Student doesn't need 'You' header in WhatsApp) */}
                        {!isStudent && (
                          <div className="flex items-center justify-between text-[11px] gap-2 pb-1 mb-1 border-b border-slate-100">
                            <span className="flex items-center gap-1 font-bold truncate">
                              {isAI ? (
                                <span className="flex items-center gap-1 text-purple-700">
                                  <Sparkles className="w-3 h-3 text-purple-600" />
                                  <span>AI Academic Assistant</span>
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-blue-800">
                                  <ShieldCheck className="w-3 h-3 text-blue-600" />
                                  <span>{currentActiveThread.assignedTutorName}</span>
                                </span>
                              )}
                            </span>
                            <span className="text-[9px] font-mono text-slate-400 shrink-0">{m.timestamp}</span>
                          </div>
                        )}

                        {/* Bubble Text Content + Inline Time/Checkmark (Exact WhatsApp Feel) */}
                        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-0.5">
                          <p className="leading-relaxed whitespace-pre-line font-normal tracking-normal text-xs sm:text-[13px] break-words flex-1">
                            {m.text}
                          </p>

                          {/* Student message timestamp & tick (placed inline inside bubble bottom-right like WhatsApp) */}
                          {isStudent && (
                            <div className="flex items-center gap-1 self-end ml-auto shrink-0 pt-0.5 text-[9px] text-blue-100/90 font-mono select-none">
                              <span>{m.timestamp?.split(',')[0] || m.timestamp}</span>
                              <CheckCheck className="w-3.5 h-3.5 text-blue-200" />
                            </div>
                          )}
                        </div>

                        {/* AI Support Metadata Footer */}
                        {isAI && (
                          <div className="pt-1.5 mt-1 border-t border-purple-100 flex items-center justify-between text-[9px] text-purple-700">
                            <span className="flex items-center gap-1 font-bold">
                              <Clock className="w-2.5 h-2.5 text-purple-500" />
                              <span>Instant AI Resolution</span>
                            </span>
                            <span className="font-semibold text-slate-400">
                              Queued for 09:00 AM sign-off
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Typing animation */}
                {isOtherTyping && (
                  <div className="flex items-end gap-2 justify-start animate-in fade-in duration-150">
                    <div className="w-7 h-7 rounded-full bg-blue-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
                      <User className="w-3.5 h-3.5" />
                    </div>
                    <div className="bg-white border border-slate-200 px-3 py-1.5 rounded-2xl rounded-bl-xs shadow-xs flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500 mr-1">{currentActiveThread.assignedTutorName} is typing</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.3s]"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.15s]"></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-bounce"></span>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Sticky Message Send Input Box — Clean WhatsApp Style */}
              <div className="p-2 sm:p-3 bg-white border-t border-slate-200/90 shrink-0 z-10">
                <form 
                  onSubmit={handleSend} 
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={newMsg}
                      onChange={(e) => {
                        setNewMsg(e.target.value);
                        broadcastTyping();
                      }}
                      placeholder={shiftInfo.isTutorShift ? "Type a doubt to Dr. Joy JK... (Press Enter to send)" : "Ask AI Academic Assistant... (Press Enter to send)"}
                      className="w-full bg-slate-100 hover:bg-slate-100/90 border border-slate-200/80 rounded-2xl pl-4 pr-3 py-2.5 sm:py-3 text-xs sm:text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-blue-600 focus:bg-white focus:ring-1 focus:ring-blue-500 transition-all"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!newMsg.trim()}
                    className="p-2.5 sm:px-5 sm:py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-2xl text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shadow-sm shadow-blue-500/20 cursor-pointer transition-all active:scale-95 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-3">
              <MessageSquare className="w-12 h-12 text-slate-300" />
              <h3 className="text-base font-extrabold text-slate-800">Select a Conversation</h3>
              <p className="text-xs text-slate-400 max-w-sm">Choose a chat from the left or click "Ask a Doubt" to start messaging.</p>
            </div>
          )}
        </div>
      </div>

      {/* ➕ ASK NEW DOUBT MODAL */}
      {showNewDoubtModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl border border-slate-200 font-sans">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-xs sm:text-sm font-bold text-[#0B2447] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#0052CC]" /> Submit New Academic Doubt
              </span>
              <button onClick={() => setShowNewDoubtModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDoubt} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Doubt Topic Title</label>
                <input
                  type="text"
                  required
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="e.g. Difference between 'un café' and 'du café'?"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0052CC]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Subject Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0052CC]"
                >
                  <option value="Grammar">Grammar & Conjugation</option>
                  <option value="Pronunciation">Pronunciation & Accent</option>
                  <option value="Homework">Homework & Assignments</option>
                  <option value="Exam Doubt">Exam Doubt</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Detailed Question</label>
                <textarea
                  required
                  rows={4}
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder="Describe what you find confusing..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0052CC]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDoubtModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0052CC] hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs"
                >
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
