export interface GoldenSyllabusDoc {
  sourceId: string;
  title: string;
  content: string;
  courseId: string;
  sessionNumber: number;
  skillType: string;
  cefrLevel: string;
  language: string;
}

export interface GoldenEvalCase {
  id: string;
  language: string;
  level: string;
  topic: string;
  courseId: string;
  sessionNumber: number;
  question: string;
  referenceDocId: string;
  expectedKeywords: string[];
  groundTruthAnswer: string;
}

export const GOLDEN_EVAL_TENANT_ID = '__golden_eval__';

export const GOLDEN_SYLLABUS_DOCS: GoldenSyllabusDoc[] = [
  {
    sourceId: 'golden-fr-a1-greetings',
    title: 'French A1 Greetings',
    content:
      'Use Bonjour for formal hello or good morning, Salut for informal friends, and Au revoir for goodbye in polite French greetings.',
    courseId: 'fr-a1',
    sessionNumber: 1,
    skillType: 'SPEAKING',
    cefrLevel: 'A1',
    language: 'French',
  },
  {
    sourceId: 'golden-fr-a1-ordering',
    title: 'French A1 Polite Ordering',
    content:
      "At a French cafe or bakery, say Je voudrais un croissant and s'il vous plait to order politely instead of saying je veux.",
    courseId: 'fr-a1',
    sessionNumber: 2,
    skillType: 'SPEAKING',
    cefrLevel: 'A1',
    language: 'French',
  },
  {
    sourceId: 'golden-fr-a1-passe-compose',
    title: 'French A1 Passe Compose',
    content:
      "French passe compose uses auxiliary avoir for most verbs like j'ai mange, while motion verbs like aller use etre with subject agreement.",
    courseId: 'fr-a1',
    sessionNumber: 3,
    skillType: 'GRAMMAR',
    cefrLevel: 'A1',
    language: 'French',
  },
  {
    sourceId: 'golden-jp-n5-wa-ga',
    title: 'Japanese JLPT N5 Particles wa and ga',
    content:
      'In Japanese JLPT N5 grammar, particle は (wa) marks the sentence topic, whereas particle が (ga) marks the grammatical subject or new information.',
    courseId: 'jp-n5',
    sessionNumber: 1,
    skillType: 'GRAMMAR',
    cefrLevel: 'N5',
    language: 'Japanese',
  },
  {
    sourceId: 'golden-jp-n5-ni-de',
    title: 'Japanese JLPT N5 Particles ni and de',
    content:
      'In Japanese JLPT N5, particle に (ni) indicates destination, specific time, or static existence, while で (de) marks the location where an action occurs.',
    courseId: 'jp-n5',
    sessionNumber: 2,
    skillType: 'GRAMMAR',
    cefrLevel: 'N5',
    language: 'Japanese',
  },
  {
    sourceId: 'golden-jp-n5-wo',
    title: 'Japanese JLPT N5 Particle wo',
    content:
      'In Japanese JLPT N5, particle を (wo, pronounced o) marks the direct object receiving the action of a transitive verb, such as hon wo yomu.',
    courseId: 'jp-n5',
    sessionNumber: 3,
    skillType: 'GRAMMAR',
    cefrLevel: 'N5',
    language: 'Japanese',
  },
  {
    sourceId: 'golden-ko-topik1-endings',
    title: 'Korean TOPIK I Polite vs Formal Endings',
    content:
      'In Korean TOPIK I honorifics, -아요/-어요 (-ayo/-eoyo) is standard polite speech for daily conversation, while -습니다/-ㅂ니다 (-seumnida) is formal polite for presentations.',
    courseId: 'ko-topik1',
    sessionNumber: 1,
    skillType: 'SPEAKING',
    cefrLevel: 'TOPIK I',
    language: 'Korean',
  },
  {
    sourceId: 'golden-ko-topik1-honorifics',
    title: 'Korean TOPIK I Subject Honorifics',
    content:
      'For Korean TOPIK I subject honorifics, use particle 께서 (kkeseo) instead of 이/가 and attach suffix -(으)시- (-(eu)si-) to the verb stem to show respect.',
    courseId: 'ko-topik1',
    sessionNumber: 2,
    skillType: 'GRAMMAR',
    cefrLevel: 'TOPIK I',
    language: 'Korean',
  },
  {
    sourceId: 'golden-en-present-perfect',
    title: 'English Present Perfect vs Simple Past',
    content:
      'English grammar uses Simple Past (verb-ed) for finished actions at a specific past time, and Present Perfect (have/has + past participle) for experiences or unfinished time.',
    courseId: 'en-grammar',
    sessionNumber: 1,
    skillType: 'GRAMMAR',
    cefrLevel: 'B1',
    language: 'English',
  },
  {
    sourceId: 'golden-en-sva',
    title: 'English Subject-Verb Agreement',
    content:
      'In English grammar, singular indefinite pronouns like everyone, each, and neither take a singular verb (e.g., Everyone is ready), while plural subjects take a plural verb.',
    courseId: 'en-grammar',
    sessionNumber: 2,
    skillType: 'GRAMMAR',
    cefrLevel: 'A2',
    language: 'English',
  },
];

export const GOLDEN_EVAL_CASES: GoldenEvalCase[] = [
  {
    id: 'case-fr-a1-greetings',
    language: 'French',
    level: 'A1',
    topic: 'Greetings (Bonjour vs Salut)',
    courseId: 'fr-a1',
    sessionNumber: 1,
    question:
      'What is the difference between Bonjour, Salut, and Au revoir in French greetings?',
    referenceDocId: 'golden-fr-a1-greetings',
    expectedKeywords: ['Bonjour', 'Salut', 'Au revoir', 'formal', 'informal'],
    groundTruthAnswer:
      'Bonjour is used for formal hello or good morning greetings, Salut is informal for friends, and Au revoir means goodbye.',
  },
  {
    id: 'case-fr-a1-ordering',
    language: 'French',
    level: 'A1',
    topic: 'Polite Cafe Ordering',
    courseId: 'fr-a1',
    sessionNumber: 2,
    question: 'How do you order politely at a French cafe or bakery?',
    referenceDocId: 'golden-fr-a1-ordering',
    expectedKeywords: ['Je voudrais', "s'il vous plait", 'politely', 'cafe'],
    groundTruthAnswer:
      "Say Je voudrais followed by the item and s'il vous plait to order politely at a French cafe or bakery.",
  },
  {
    id: 'case-fr-a1-passe-compose',
    language: 'French',
    level: 'A1',
    topic: 'Passe Compose (avoir vs etre)',
    courseId: 'fr-a1',
    sessionNumber: 3,
    question:
      'When does French passe compose use auxiliary avoir versus etre?',
    referenceDocId: 'golden-fr-a1-passe-compose',
    expectedKeywords: ['passe compose', 'avoir', 'etre', 'motion', 'agreement'],
    groundTruthAnswer:
      "French passe compose uses auxiliary avoir for most verbs like j'ai mange, and uses etre with subject agreement for motion verbs like aller.",
  },
  {
    id: 'case-jp-n5-wa-ga',
    language: 'Japanese',
    level: 'JLPT N5',
    topic: 'Topic は vs Subject が',
    courseId: 'jp-n5',
    sessionNumber: 1,
    question:
      'What is the difference between Japanese particles は (wa) and が (ga) in JLPT N5?',
    referenceDocId: 'golden-jp-n5-wa-ga',
    expectedKeywords: ['は', 'wa', 'が', 'ga', 'topic', 'subject'],
    groundTruthAnswer:
      'Particle は (wa) marks the sentence topic, while particle が (ga) marks the grammatical subject or new information.',
  },
  {
    id: 'case-jp-n5-ni-de',
    language: 'Japanese',
    level: 'JLPT N5',
    topic: 'Location/Time に vs Action Location で',
    courseId: 'jp-n5',
    sessionNumber: 2,
    question:
      'When do you use Japanese particle に (ni) versus で (de) for locations and time?',
    referenceDocId: 'golden-jp-n5-ni-de',
    expectedKeywords: ['に', 'ni', 'で', 'de', 'destination', 'action'],
    groundTruthAnswer:
      'Use に (ni) for destination, specific time, or static existence, and use で (de) for the location where an action occurs.',
  },
  {
    id: 'case-jp-n5-wo',
    language: 'Japanese',
    level: 'JLPT N5',
    topic: 'Direct Object Particle を',
    courseId: 'jp-n5',
    sessionNumber: 3,
    question: 'What does Japanese particle を (wo) mark in a JLPT N5 sentence?',
    referenceDocId: 'golden-jp-n5-wo',
    expectedKeywords: ['を', 'wo', 'direct object', 'transitive verb'],
    groundTruthAnswer:
      'Particle を (wo, pronounced o) marks the direct object receiving the action of a transitive verb.',
  },
  {
    id: 'case-ko-topik1-endings',
    language: 'Korean',
    level: 'TOPIK I',
    topic: 'Polite -아요/-어요 vs Formal -습니다/-ㅂ니다',
    courseId: 'ko-topik1',
    sessionNumber: 1,
    question:
      'How do Korean TOPIK I polite endings -아요/-어요 compare to formal -습니다/-ㅂ니다?',
    referenceDocId: 'golden-ko-topik1-endings',
    expectedKeywords: ['-아요/-어요', '-습니다/-ㅂ니다', 'polite', 'formal'],
    groundTruthAnswer:
      'In Korean TOPIK I, -아요/-어요 is standard polite speech for daily conversation, whereas -습니다/-ㅂ니다 is formal polite speech for presentations.',
  },
  {
    id: 'case-ko-topik1-honorifics',
    language: 'Korean',
    level: 'TOPIK I',
    topic: 'Subject Honorifics (께서, -(으)시-)',
    courseId: 'ko-topik1',
    sessionNumber: 2,
    question:
      'How do you show subject honorifics in Korean TOPIK I using 께서 and -(으)시-?',
    referenceDocId: 'golden-ko-topik1-honorifics',
    expectedKeywords: ['께서', 'kkeseo', '-(으)시-', 'respect', 'verb stem'],
    groundTruthAnswer:
      'Use honorific subject particle 께서 (kkeseo) instead of 이/가 and attach suffix -(으)시- to the verb stem to show respect.',
  },
  {
    id: 'case-en-present-perfect',
    language: 'English',
    level: 'B1',
    topic: 'Present Perfect vs Simple Past',
    courseId: 'en-grammar',
    sessionNumber: 1,
    question:
      'When should you use English Present Perfect versus Simple Past?',
    referenceDocId: 'golden-en-present-perfect',
    expectedKeywords: [
      'Simple Past',
      'Present Perfect',
      'have/has',
      'past participle',
      'finished',
    ],
    groundTruthAnswer:
      'Use Simple Past for finished actions at a specific past time, and Present Perfect (have/has + past participle) for experiences or unfinished time.',
  },
  {
    id: 'case-en-sva',
    language: 'English',
    level: 'A2',
    topic: 'Subject-Verb Agreement (Indefinite Pronouns)',
    courseId: 'en-grammar',
    sessionNumber: 2,
    question:
      'What is the English grammar rule for subject-verb agreement with indefinite pronouns like everyone and each?',
    referenceDocId: 'golden-en-sva',
    expectedKeywords: [
      'indefinite pronouns',
      'everyone',
      'each',
      'singular verb',
      'plural',
    ],
    groundTruthAnswer:
      'Singular indefinite pronouns like everyone, each, and neither take a singular verb, while plural subjects take a plural verb.',
  },
];
