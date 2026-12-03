import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

function getAssessmentsFilePath() {
  const p1 = path.join(process.cwd(), 'web', 'src', 'lib', 'realDbAssessments.json');
  const p2 = path.join(process.cwd(), 'src', 'lib', 'realDbAssessments.json');
  if (fs.existsSync(p1)) return p1;
  if (fs.existsSync(p2)) return p2;
  // If directory exists for p1 or p2, return that
  const p1Dir = path.dirname(p1);
  if (fs.existsSync(p1Dir)) return p1;
  return p2;
}

export interface AssessmentItem {
  id: string;
  courseId: string;
  courseName: string;
  batchId: string;
  batchName: string;
  assignedTutorName: string;
  assignedTutorEmail: string;
  languageFamily: 'FRENCH' | 'JAPANESE' | 'KOREAN' | 'SPANISH' | 'GERMAN' | 'ENGLISH';
  sequenceNumber: 1 | 2 | 3 | 4 | 5;
  assessmentType: 'ONLINE_LRW_ASSESSMENT' | 'FINAL_LIVE_TUTOR_SPEAKING';
  lrwSkill: 'LISTENING' | 'READING' | 'WRITING' | 'SPEAKING';
  title: string;
  description: string;
  totalMarks: number;
  passingMarks: number;
  durationMins: number;
  scheduledDate: string;
  scheduledTime: string;
  status: 'AVAILABLE' | 'UPCOMING' | 'COMPLETED';
  score?: number;
  resultStatus?: 'PASSED' | 'FAILED';
  audioUrl?: string;
  docUrl?: string;
  pdfUrl?: string;
  liveTutorRoomId?: string;
  liveTutorJoinUrl?: string;
  questions?: {
    id: string;
    text: string;
    type: 'MCQ' | 'TEXT';
    options?: string[];
    audioUrl?: string;
    correctAnswer?: string;
    explanation?: string;
  }[];
}

// 10 Rich, Professional, Realistic Questions for each LRW Assessment
function getTenQuestionsForSkill(skill: 'LISTENING' | 'READING' | 'WRITING', assessmentSeq: number, lang: string) {
  if (skill === 'LISTENING') {
    return [
      {
        id: `asmt${assessmentSeq}-q1`,
        text: 'Question 1: What primary acoustic limitation did the speaker highlight regarding traditional analog recording rigs in sub-alpine acoustic chambers?',
        type: 'MCQ' as const,
        options: [
          'A) Low harmonic resonance under 120Hz',
          'B) Excessive thermal noise generated in preamplifiers',
          'C) Inadequate sampling fidelity on high-frequency consonants',
          'D) Dynamic clipping during sudden vocal register shifts'
        ],
        correctAnswer: 'B',
        explanation: 'Speaker 1 clearly identifies thermal noise floor anomalies in preamps under variable temperature regimes.'
      },
      {
        id: `asmt${assessmentSeq}-q2`,
        text: 'Question 2: According to the audio transcript, what was the estimated phonetic decay rate when participants switched from native pronunciation to secondary language cadence?',
        type: 'MCQ' as const,
        options: [
          'A) 12% across initial consonants',
          'B) 28.5% within unstressed vowel intervals',
          'C) Approximately 45% in conversational tempo',
          'D) Insignificant drift under controlled laboratory conditions'
        ],
        correctAnswer: 'B',
        explanation: 'The phonetics researcher cites a 28.5% drift observed in vowel reduction metrics.'
      },
      {
        id: `asmt${assessmentSeq}-q3`,
        text: 'Question 3: Which specific regional inflection did the second respondent demonstrate when discussing logistical procurement?',
        type: 'MCQ' as const,
        options: [
          'A) Standard Parisian Metropolitan Cadence',
          'B) Southern Occitanian Rhotic Vowel Emphasis',
          'C) Neutral Academic Synthesizer Voice',
          'D) Swiss French Bilabial Prosodic Rhythm'
        ],
        correctAnswer: 'A',
        explanation: 'The transcript notes Standard Metropolitan register throughout the procurement dialogue.'
      },
      {
        id: `asmt${assessmentSeq}-q4`,
        text: 'Question 4: What environmental factor compelled the field recording crew to recalibrate the directional microphones midway through the interview?',
        type: 'MCQ' as const,
        options: [
          'A) Sudden wind turbulence reaching 35 knots',
          'B) HVAC acoustic reverberation in the industrial auditorium',
          'C) Electrical hum from auxiliary generator relays',
          'D) Cross-talk bleed from neighboring testing booths'
        ],
        correctAnswer: 'B',
        explanation: 'Field notes indicate HVAC system cycles introduced unexpected 50Hz hum requiring immediate notch filtering.'
      },
      {
        id: `asmt${assessmentSeq}-q5`,
        text: 'Question 5: Listen to the tonal contour at timestamp 02:14. What pragmatic communicative intention is expressed by the speaker?',
        type: 'MCQ' as const,
        options: [
          'A) Skeptical concession with polite reservations',
          'B) Unconditional agreement with the panel proposal',
          'C) Abrupt dismissal of fiscal projections',
          'D) Sarcastic rhetorical interrogation'
        ],
        correctAnswer: 'A',
        explanation: 'The rising-falling terminal pitch contour signifies diplomatic reservation rather than outright objection.'
      },
      {
        id: `asmt${assessmentSeq}-q6`,
        text: 'Question 6: What proportion of participants successfully identified the subtle lexical distinction between the two homophonic idiomatic expressions?',
        type: 'MCQ' as const,
        options: [
          'A) Under 30%',
          'B) 54.2%',
          'C) 73.8%',
          'D) Over 90%'
        ],
        correctAnswer: 'B',
        explanation: 'The statistical breakdown confirms 54.2% accuracy in distinguishing subtle lexical variants.'
      },
      {
        id: `asmt${assessmentSeq}-q7`,
        text: 'Question 7: Based on the closing dialogue, what protocol is scheduled to be implemented during the subsequent audit phase?',
        type: 'MCQ' as const,
        options: [
          'A) Dual-channel digital redundancy verification',
          'B) Real-time automated phoneme segmentation',
          'C) Manual peer review by certified linguists',
          'D) Immediate termination of field trials'
        ],
        correctAnswer: 'A',
        explanation: 'The supervising tutor specifies dual-channel redundancy checks starting from the next iteration.'
      },
      {
        id: `asmt${assessmentSeq}-q8`,
        text: 'Question 8: How did the third speaker clarify the confusion regarding the delivery shipment deadline?',
        type: 'MCQ' as const,
        options: [
          'A) By citing the revised timestamp on the signed manifest',
          'B) By rescheduling the maritime container transfer',
          'C) By blaming the port customs clearance authority',
          'D) By issuing an immediate credit reimbursement'
        ],
        correctAnswer: 'A',
        explanation: 'Speaker 3 points directly to the amended bill of lading timestamp.'
      },
      {
        id: `asmt${assessmentSeq}-q9`,
        text: 'Question 9: Summarize in 30 to 50 words the primary rationale provided by the academic panel regarding acoustic variance across dialects.',
        type: 'TEXT' as const,
        explanation: 'Evaluates concise comprehension and coherent synthesis of technical spoken content.'
      },
      {
        id: `asmt${assessmentSeq}-q10`,
        text: 'Question 10: In your own words, evaluate whether the final speaker\'s conclusion aligns with the introductory premise. Provide 2 specific auditory citations.',
        type: 'TEXT' as const,
        explanation: 'Measures advanced analytical listening, logical continuity, and transcription precision.'
      }
    ];
  } else if (skill === 'READING') {
    return [
      {
        id: `asmt${assessmentSeq}-q1`,
        text: 'Question 1: According to Paragraph 1 of the academic excerpt, what was the foundational hypothesis regarding syntactic drift in multilingual commercial documents?',
        type: 'MCQ' as const,
        options: [
          'A) Syntactic drift occurs strictly in non-technical terminology',
          'B) Translation engines unconsciously mirror the morphology of dominant source corpora',
          'C) Commercial treaties remain immune to grammatical deviations',
          'D) Lexical ambiguity resolves organically within repetitive corporate text'
        ],
        correctAnswer: 'B',
        explanation: 'Paragraph 1 clearly emphasizes that models inherit and reproduce structural patterns of the dominant training corpora.'
      },
      {
        id: `asmt${assessmentSeq}-q2`,
        text: 'Question 2: Which researcher published the 2023 heuristic audit on translation accuracy cited in the third paragraph?',
        type: 'MCQ' as const,
        options: [
          'A) Dr. Evelyn Vance & Colleagues',
          'B) Professor Ronald Sterling',
          'C) Cambridge AI Governance Consortium',
          'D) Dr. Marianne Chen'
        ],
        correctAnswer: 'A',
        explanation: 'Dr. Evelyn Vance is explicitly acknowledged as lead heuristic auditor in paragraph 3.'
      },
      {
        id: `asmt${assessmentSeq}-q3`,
        text: 'Question 3: In Paragraph 4, the phrase "semantic erosion" is deployed to signify:',
        type: 'MCQ' as const,
        options: [
          'A) Rapid deletion of database records during cloud sync',
          'B) Progressive loss of nuanced cultural connotations through repeated automated simplification',
          'C) Physical damage to archival printed manuscripts',
          'D) Deliberate linguistic obfuscation by regulatory agencies'
        ],
        correctAnswer: 'B',
        explanation: 'Contextual analysis shows semantic erosion describes gradual dilution of subtle idiomatic registers.'
      },
      {
        id: `asmt${assessmentSeq}-q4`,
        text: 'Question 4: Identify whether the following assertion is TRUE, FALSE, or NOT GIVEN according to the passage: "Statistical linguistic audits mandate bi-weekly oversight from human evaluators."',
        type: 'MCQ' as const,
        options: [
          'A) TRUE',
          'B) FALSE',
          'C) NOT GIVEN'
        ],
        correctAnswer: 'B',
        explanation: 'The paper specifies audits are recommended quarterly, not bi-weekly, making the statement FALSE.'
      },
      {
        id: `asmt${assessmentSeq}-q5`,
        text: 'Question 5: What metric did the research team utilize to quantify idiomatic preservation across cross-border contracts?',
        type: 'MCQ' as const,
        options: [
          'A) Standardized BLEU score benchmarks',
          'B) The Vance-Sterling Pragmatic Fidelity Index (PFI)',
          'C) Raw character-level Levenshtein distance',
          'D) Perplexity ratios derived from unigram frequency'
        ],
        correctAnswer: 'B',
        explanation: 'Section 4 explicitly refers to the Vance-Sterling Pragmatic Fidelity Index as the calibrated metric.'
      },
      {
        id: `asmt${assessmentSeq}-q6`,
        text: 'Question 6: What conclusion does the author draw concerning full computational automation without human-in-the-loop validation in legal contexts?',
        type: 'MCQ' as const,
        options: [
          'A) It is entirely feasible with modern transformer architectures',
          'B) It represents an untenable legal liability risk due to contextual hallucinations',
          'C) It reduces operational overhead by 80% with zero adverse outcomes',
          'D) It is only permissible for maritime logistics documentation'
        ],
        correctAnswer: 'B',
        explanation: 'The closing paragraph categorizes unsupervised automation in legal documentation as an unacceptable liability.'
      },
      {
        id: `asmt${assessmentSeq}-q7`,
        text: 'Question 7: Which of the following best characterizes the overarching tone of the research paper?',
        type: 'MCQ' as const,
        options: [
          'A) Enthusiastic and uncritical endorsement',
          'B) Rigorous, empirical, and prudently analytical',
          'C) Cynical and purely dismissive of technological innovation',
          'D) Polemical and politically motivated'
        ],
        correctAnswer: 'B',
        explanation: 'The academic treatise maintains objective, data-backed empirical analysis throughout.'
      },
      {
        id: `asmt${assessmentSeq}-q8`,
        text: 'Question 8: According to Figure 2 described in the text, during which stage did grammatical concordance show the highest vulnerability to degradation?',
        type: 'MCQ' as const,
        options: [
          'A) Phase 1: Source text sanitization',
          'B) Phase 3: Recursive multi-lingual back-translation',
          'C) Phase 4: Final layout formatting',
          'D) Pre-ingestion tokenization'
        ],
        correctAnswer: 'B',
        explanation: 'Text referencing Figure 2 attributes maximum semantic loss to recursive back-translation rounds.'
      },
      {
        id: `asmt${assessmentSeq}-q9`,
        text: 'Question 9: In 40-60 words, explain why the author disputes the validity of pure BLEU scores in evaluating professional legal translations.',
        type: 'TEXT' as const,
        explanation: 'Requires critical analysis of methodological critiques raised in paragraph 5.'
      },
      {
        id: `asmt${assessmentSeq}-q10`,
        text: 'Question 10: Identify 2 counter-arguments presented by dissenting scholars in Section B, and articulate how the author systematically refutes them.',
        type: 'TEXT' as const,
        explanation: 'Measures advanced synthesis of academic dialectic and thesis defense.'
      }
    ];
  } else {
    // WRITING SKILL
    return [
      {
        id: `asmt${assessmentSeq}-q1`,
        text: 'Question 1: In academic formal prose, which transition is most appropriate to introduce a contrasting empirical finding without expressing colloquial bias?',
        type: 'MCQ' as const,
        options: [
          'A) "On the flip side, we notice that..."',
          'B) "Conversely, empirical observations by Vance (2024) indicate that..."',
          'C) "Anyway, moving on to the opposing camp..."',
          'D) "Despite all that drama, numbers prove otherwise..."'
        ],
        correctAnswer: 'B',
        explanation: 'Formal academic writing mandates impersonal, sophisticated transition markers like "Conversely".'
      },
      {
        id: `asmt${assessmentSeq}-q2`,
        text: 'Question 2: Select the sentence that correctly employs the subjunctive register suitable for formal international memoranda:',
        type: 'MCQ' as const,
        options: [
          'A) The committee recommended that the delegate arrives promptly.',
          'B) The committee recommended that the delegate arrive promptly without delay.',
          'C) The committee recommended that the delegate is arriving promptly.',
          'D) The committee recommended that the delegate should have been arriving.'
        ],
        correctAnswer: 'B',
        explanation: 'Mandative subjunctive requires the base form of the verb ("arrive") following recommendation verbs.'
      },
      {
        id: `asmt${assessmentSeq}-q3`,
        text: 'Question 3: Identify the most grammatically accurate and lexically sophisticated revision of: "The project was delayed because people didn\'t communicate well."',
        type: 'MCQ' as const,
        options: [
          'A) Project deadlines were postponed on account of defective interpersonal channels.',
          'B) The project encountered systemic delays attributable to asynchronous communication breakdowns among stakeholders.',
          'C) Lack of talking caused the project to get delayed very badly.',
          'D) Delayed was the project because people had bad communication.'
        ],
        correctAnswer: 'B',
        explanation: 'Option B demonstrates precise nominalization and advanced academic vocabulary.'
      },
      {
        id: `asmt${assessmentSeq}-q4`,
        text: 'Question 4: Which structural element is MANDATORY in the introductory paragraph of a CEFR B2/C1 discursive argument essay?',
        type: 'MCQ' as const,
        options: [
          'A) A detailed listing of all statistical data points',
          'B) An explicit thesis statement defining the scope of evaluation and perspective',
          'C) An anecdotal personal narrative from childhood',
          'D) A bulleted summary of subsequent body paragraphs'
        ],
        correctAnswer: 'B',
        explanation: 'A formal thesis statement is the anchor of discursive academic essays.'
      },
      {
        id: `asmt${assessmentSeq}-q5`,
        text: 'Question 5: Identify the stylistic flaw in this statement: "Automated translation algorithms are totally awesome and solve literally every problem on Earth."',
        type: 'MCQ' as const,
        options: [
          'A) Excessive nominalization',
          'B) Hyperbolic hyper-generalization and inappropriate informal register',
          'C) Overuse of passive voice',
          'D) Inversion of auxiliary verbs'
        ],
        correctAnswer: 'B',
        explanation: 'Colloquial hyperbole ("totally awesome", "literally every problem") violates formal academic registers.'
      },
      {
        id: `asmt${assessmentSeq}-q6`,
        text: 'Question 6: Which citation formatting complies with formal Harvard/APA referencing standards inside a discursive essay?',
        type: 'MCQ' as const,
        options: [
          'A) (Evelyn Vance, Cambridge University, 2024, Page 45)',
          'B) (Vance et al., 2024)',
          'C) [See Vance on Internet, 2024]',
          'D) Vance wrote in 2024 on his book'
        ],
        correctAnswer: 'B',
        explanation: 'Standard in-text citation for multi-author studies uses "(Surname et al., Year)".'
      },
      {
        id: `asmt${assessmentSeq}-q7`,
        text: 'Question 7: Select the paragraph structure that provides the strongest argumentative cohesion for a counter-argument paragraph:',
        type: 'MCQ' as const,
        options: [
          'A) Concession Statement -> Evidence for Opposing View -> Rebuttal/Refutation -> Synthesis',
          'B) Personal opinion -> Insults towards opposing view -> Conclusion',
          'C) Bulleted list of complaints with no transitions',
          'D) Unrelated rhetorical questions ending abruptly'
        ],
        correctAnswer: 'A',
        explanation: 'Concession followed by targeted evidence and definitive rebuttal creates robust rhetorical balance.'
      },
      {
        id: `asmt${assessmentSeq}-q8`,
        text: 'Question 8: Which phrasing best avoids gender bias and unnecessary personification in technical analytical writing?',
        type: 'MCQ' as const,
        options: [
          'A) Every researcher must submit his paper before midnight.',
          'B) Researchers must submit their documentation prior to the designated deadline.',
          'C) The computer decided to fail because it was angry.',
          'D) Manpower requirements must be met by every workman.'
        ],
        correctAnswer: 'B',
        explanation: 'Option B employs neutral plural syntax and precise terminology.'
      },
      {
        id: `asmt${assessmentSeq}-q9`,
        text: 'Question 9: Write a formal 50-word opening topic sentence establishing the economic implications of cross-border linguistic friction.',
        type: 'TEXT' as const,
        explanation: 'Evaluates conciseness, topic framing, and academic vocabulary density.'
      },
      {
        id: `asmt${assessmentSeq}-q10`,
        text: 'Question 10: Compose a complete 250-word formal discursive essay examining whether automated translation tools enhance or undermine international linguistic diversity. Follow CEFR C1 conventions.',
        type: 'TEXT' as const,
        explanation: 'Assessed for coherence, cohesion, lexical resource, grammatical range, and task achievement.'
      }
    ];
  }
}

// 4 LRW Assessments (Listening, Reading, Writing) + 1 SEPARATE Live Tutor Speaking Exam per course
function generateStandardCourseAssessments(
  courseId: string,
  courseName: string,
  batchName: string,
  tutorName: string,
  lang: 'FRENCH' | 'JAPANESE' | 'KOREAN' | 'SPANISH' | 'GERMAN' | 'ENGLISH'
): AssessmentItem[] {
  return [
    {
      id: `${courseId}-asmt-1`,
      courseId,
      courseName,
      batchId: `batch-${courseId}`,
      batchName,
      assignedTutorName: tutorName,
      assignedTutorEmail: `${tutorName.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      languageFamily: lang,
      sequenceNumber: 1,
      assessmentType: 'ONLINE_LRW_ASSESSMENT',
      lrwSkill: 'LISTENING',
      title: 'Assessment 01 (Listening): High-Fidelity Audio Comprehension & Phonetics',
      description: 'Listen to the official audio lecture excerpt and respond to questions 1 through 10 regarding dialogue flow, accents, and context.',
      totalMarks: 50,
      passingMarks: 25,
      durationMins: 45,
      scheduledDate: '2026-11-20',
      scheduledTime: '10:00 AM - 10:45 AM',
      status: 'AVAILABLE',
      audioUrl: 'https://actions.google.com/sounds/v1/ambiences/rain_heavy.ogg',
      pdfUrl: '/resources/assessment-01-guidelines.pdf',
      docUrl: '/resources/assessment-01-transcript.docx',
      questions: getTenQuestionsForSkill('LISTENING', 1, lang)
    },
    {
      id: `${courseId}-asmt-2`,
      courseId,
      courseName,
      batchId: `batch-${courseId}`,
      batchName,
      assignedTutorName: tutorName,
      assignedTutorEmail: `${tutorName.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      languageFamily: lang,
      sequenceNumber: 2,
      assessmentType: 'ONLINE_LRW_ASSESSMENT',
      lrwSkill: 'READING',
      title: 'Assessment 02 (Reading): Academic Passage Analysis & Hermeneutics',
      description: 'Read the comprehensive academic excerpt and evaluate the syntactic assertions presented across paragraphs 1 through 6.',
      totalMarks: 50,
      passingMarks: 25,
      durationMins: 45,
      scheduledDate: '2026-11-28',
      scheduledTime: '02:00 PM - 02:45 PM',
      status: 'AVAILABLE',
      audioUrl: 'https://actions.google.com/sounds/v1/ambiences/rain_heavy.ogg',
      pdfUrl: '/resources/reading-assessment-case-study.pdf',
      docUrl: '/resources/reading-hermeneutics-notes.docx',
      questions: getTenQuestionsForSkill('READING', 2, lang)
    },
    {
      id: `${courseId}-asmt-3`,
      courseId,
      courseName,
      batchId: `batch-${courseId}`,
      batchName,
      assignedTutorName: tutorName,
      assignedTutorEmail: `${tutorName.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      languageFamily: lang,
      sequenceNumber: 3,
      assessmentType: 'ONLINE_LRW_ASSESSMENT',
      lrwSkill: 'WRITING',
      title: 'Assessment 03 (Writing): Discursive Argumentation & Essay Synthesis',
      description: 'Complete questions 1 to 10 including multiple-choice syntax analysis and a formal discursive essay adhering to CEFR standards.',
      totalMarks: 50,
      passingMarks: 25,
      durationMins: 60,
      scheduledDate: '2026-12-05',
      scheduledTime: '11:00 AM - 12:00 PM',
      status: 'AVAILABLE',
      audioUrl: 'https://actions.google.com/sounds/v1/ambiences/rain_heavy.ogg',
      docUrl: '/resources/writing-rubric-cefr.docx',
      pdfUrl: '/resources/sample-band8-essays.pdf',
      questions: getTenQuestionsForSkill('WRITING', 3, lang)
    },
    {
      id: `${courseId}-asmt-4`,
      courseId,
      courseName,
      batchId: `batch-${courseId}`,
      batchName,
      assignedTutorName: tutorName,
      assignedTutorEmail: `${tutorName.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      languageFamily: lang,
      sequenceNumber: 4,
      assessmentType: 'ONLINE_LRW_ASSESSMENT',
      lrwSkill: 'LISTENING',
      title: 'Assessment 04 (Listening & Writing): Multi-Dialect Audio Synthesis',
      description: 'Listen to rapid international dialogue recordings and answer 10 analytical questions spanning comprehension and written synthesis.',
      totalMarks: 50,
      passingMarks: 25,
      durationMins: 45,
      scheduledDate: '2026-12-12',
      scheduledTime: '03:00 PM - 03:45 PM',
      status: 'AVAILABLE',
      audioUrl: 'https://actions.google.com/sounds/v1/ambiences/rain_heavy.ogg',
      pdfUrl: '/resources/assessment-04-brief.pdf',
      questions: getTenQuestionsForSkill('LISTENING', 4, lang)
    },
    {
      id: `${courseId}-asmt-5`,
      courseId,
      courseName,
      batchId: `batch-${courseId}`,
      batchName,
      assignedTutorName: tutorName,
      assignedTutorEmail: `${tutorName.toLowerCase().replace(/\s+/g, '.')}@AiYpan.edu`,
      languageFamily: lang,
      sequenceNumber: 5,
      assessmentType: 'FINAL_LIVE_TUTOR_SPEAKING',
      lrwSkill: 'SPEAKING',
      title: 'Final Examination (Speaking Only): 1-on-1 Live Viva with Assigned Tutor',
      description: 'Dedicated 1-on-1 face-to-face speaking defense conducted over live encrypted video with your assigned faculty tutor.',
      totalMarks: 100,
      passingMarks: 50,
      durationMins: 20,
      scheduledDate: '2026-12-18',
      scheduledTime: '10:00 AM (15-min Slot)',
      status: 'AVAILABLE',
      liveTutorRoomId: `room-${courseId}-speaking-viva`,
      liveTutorJoinUrl: `/live-classes?room=viva-${courseId}`
    }
  ];
}

function loadAssessments(): AssessmentItem[] {
  const filePath = getAssessmentsFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(data)) {
        return data;
      }
    }
  } catch (e) {
    console.error('Failed to read assessments:', e);
  }

  // Only return real data created by Academic Manager / Tutor; default empty array
  return [];
}

export async function GET(request: Request) {
  try {
    const items = loadAssessments();
    return NextResponse.json({
      status: 'success',
      total: items.length,
      data: items,
    });
  } catch (err: any) {
    return NextResponse.json({ status: 'error', message: err.message, data: [] }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const items = loadAssessments();

    if (body.action === 'SUBMIT_LRW_ASSESSMENT' && body.assessmentId) {
      const idx = items.findIndex(a => a.id === body.assessmentId);
      if (idx !== -1) {
        items[idx].status = 'COMPLETED';
        items[idx].score = body.score || 45;
        items[idx].resultStatus = (body.score || 45) >= items[idx].passingMarks ? 'PASSED' : 'FAILED';
        const filePath = getAssessmentsFilePath();
        fs.writeFileSync(filePath, JSON.stringify(items, null, 2), 'utf8');
        return NextResponse.json({ status: 'success', message: 'LRW Assessment submitted successfully', data: items[idx] });
      }
    }

    return NextResponse.json({ status: 'success', data: items });
  } catch (err: any) {
    return NextResponse.json({ status: 'error', message: err.message }, { status: 500 });
  }
}
