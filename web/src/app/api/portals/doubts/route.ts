import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getCurrentSupportShift, generateSmartAIResolution } from '@/lib/doubtsSupportShift';

function getDoubtsFilePath() {
  const candidatePaths = [
    path.join(process.cwd(), 'src', 'lib', 'realDbDoubts.json'),
    path.join(process.cwd(), 'web', 'src', 'lib', 'realDbDoubts.json'),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) return p;
  }
  return candidatePaths[1] || candidatePaths[0];
}

function loadDoubts(): any[] {
  try {
    const filePath = getDoubtsFilePath();
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (e) {
    console.error('Failed to load doubts:', e);
  }
  return [];
}

function saveDoubts(items: any[]) {
  try {
    const filePath = getDoubtsFilePath();
    fs.writeFileSync(filePath, JSON.stringify(items, null, 2), 'utf8');
  } catch (e) {
    console.error('Failed to save doubts:', e);
  }
}

export async function GET() {
  try {
    const items = loadDoubts();
    return NextResponse.json({
      status: 'success',
      total: items.length,
      data: items,
    });
  } catch (error: any) {
    return NextResponse.json(
      { status: 'error', message: error.message, data: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const items = loadDoubts();

    // 1. Reply to existing doubt thread
    if (body.action === 'REPLY' && body.threadId) {
      const idx = items.findIndex((t: any) => t.id === body.threadId);
      if (idx !== -1) {
        if (!items[idx].messages) items[idx].messages = [];
        items[idx].messages.push(body.message);

        // Check if student replied during night shift (after 5 PM)
        const shift = getCurrentSupportShift();
        if (!shift.isTutorShift && body.message.sender === 'STUDENT') {
          // Trigger instant AI Assistant response for night shift
          const aiResponseText = generateSmartAIResolution(
            body.message.text,
            items[idx].category || 'Grammar',
            items[idx].courseName,
            items[idx].studentName
          );

          const aiMsg = {
            id: `msg-ai-${Date.now()}`,
            sender: 'AI_ASSISTANT',
            senderName: 'AiYpan AI Academic Assistant',
            text: aiResponseText,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ', ' + new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }),
            isNightShiftAI: true,
            reviewedByTutor: false
          };
          items[idx].messages.push(aiMsg);
        }

        if (body.status) items[idx].status = body.status;
        saveDoubts(items);
        return NextResponse.json({
          status: 'success',
          message: 'Reply added',
          data: items[idx],
        });
      }
    }

    // 2. Create new doubt ticket from Student
    const shift = getCurrentSupportShift();
    let initialMessages = body.messages || [];

    // If student creates a ticket during night shift (after 5 PM or before 9 AM) and no AI message exists yet
    if (!shift.isTutorShift && initialMessages.length === 1) {
      const firstStudentText = initialMessages[0].text;
      const aiResponseText = generateSmartAIResolution(
        firstStudentText,
        body.category || 'Grammar',
        body.courseName,
        body.studentName
      );

      initialMessages.push({
        id: `msg-ai-${Date.now()}`,
        sender: 'AI_ASSISTANT',
        senderName: 'AiYpan AI Academic Assistant',
        text: aiResponseText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ', ' + new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }),
        isNightShiftAI: true,
        reviewedByTutor: false
      });
    }

    const newThread = {
      id: body.id || `dt-${Date.now().toString().slice(-6)}`,
      ticketNo: body.ticketNo || `TKT-${Date.now().toString().slice(-4)}`,
      topicTitle: body.topicTitle || 'Doubt Inquiry',
      category: body.category || 'Grammar',
      batchId: body.batchId || 'batch-all',
      batchName: body.batchName || 'MRNG BATCH',
      courseName: body.courseName || 'French Language Track',
      studentId: body.studentId || 'std-current',
      studentName: body.studentName || 'Muthu Pandian',
      studentRollNo: body.studentRollNo || 'AMER-COL-STD-23',
      collegeName: body.collegeName || 'The American College',
      assignedTutorName: body.assignedTutorName || 'Joy JK',
      assignedTutorRole: body.assignedTutorRole || 'Main Tutor',
      status: 'OPEN',
      priority: body.priority || 'HIGH',
      shiftCreatedAt: shift.shiftName,
      createdAt: body.createdAt || new Date().toISOString(),
      messages: initialMessages,
    };

    items.unshift(newThread);
    saveDoubts(items);

    return NextResponse.json({
      status: 'success',
      message: 'Doubt created successfully',
      data: newThread,
    });
  } catch (error: any) {
    return NextResponse.json(
      { status: 'error', message: error.message },
      { status: 500 }
    );
  }
}

