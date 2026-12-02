/**
 * ISML LMS — Intelligent Student Intent Detection Engine
 * Accurately classifies student learning intent across 15 standard pedagogical categories.
 * Recognizes English, Tamil, Tanglish code-switching, and target-language inputs with multi-turn context.
 */

export type StudentIntent =
  | 'LEARN_VOCABULARY'
  | 'LEARN_GRAMMAR'
  | 'ASK_TRANSLATION'
  | 'EXPLAIN_WORD'
  | 'EXPLAIN_SENTENCE'
  | 'PRACTICE_SPEAKING'
  | 'PRACTICE_PRONUNCIATION'
  | 'CORRECT_SENTENCE'
  | 'START_CONVERSATION'
  | 'ROLEPLAY'
  | 'ASK_QUESTION'
  | 'REVISION'
  | 'TAKE_ASSESSMENT'
  | 'CHANGE_TOPIC'
  | 'GENERAL_CONVERSATION'
  | 'UNKNOWN_INTENT';

export interface IntentDetectionResult {
  intent: StudentIntent;
  confidence: number;
  detectedSubject?: string;
  isCodeSwitching: boolean;
  detectedInputLanguage: 'en' | 'ta' | 'tanglish' | 'target' | 'mixed';
  preferredExplanationLanguage: 'en' | 'ta';
}

export class IntentDetector {
  /**
   * Detects student intent using multi-turn conversational context and input patterns.
   */
  static detect(
    text: string,
    targetLanguage: string = 'en',
    previousTurns: any[] = [],
  ): IntentDetectionResult {
    const raw = (text || '').trim();
    const lower = raw.toLowerCase();

    // 1. Detect code-switching / Tamil / Tanglish cues
    const tanglishTokens = [
      'sollunga',
      'solla',
      'kathukanum',
      'kathukodunga',
      'puriyala',
      'puriyavillai',
      'enakku',
      'enaku',
      'enna',
      'artham',
      'vaanga',
      'pesalam',
      'irukku',
      'thappa',
      'theriyuma',
      'pannunga',
      'pannalam',
      'la',
      'le',
      'nu',
      'solli',
      'kudunga',
    ];

    const hasTamilScript = /[\u0B80-\u0BFF]/.test(raw);
    const hasTanglishWord = tanglishTokens.some((tok) =>
      new RegExp(`\\b${tok}\\b`, 'i').test(lower),
    );
    const isCodeSwitching = hasTamilScript || hasTanglishWord;
    const detectedInputLanguage = hasTamilScript
      ? 'ta'
      : hasTanglishWord
      ? 'tanglish'
      : 'en';
    const preferredExplanationLanguage = isCodeSwitching ? 'ta' : 'en';

    // 2. EXPLICIT VOCABULARY INTENT:
    // Matches: "I want to learn English vocabulary", "Daily use English words sollunga", "Teach me basic German vocabulary"
    const vocabPatterns = [
      /vocab/i,
      /\bwords\b/i,
      /\bvocabulary\b/i,
      /\bword\b/i,
      /daily use.*words/i,
      /daily use english/i,
      /varthai/i,
      /vaarthaikal/i,
      /sol/i,
      /daneo/i,
      /kotoba/i,
      /wortschatz/i,
      /vocabulaire/i,
    ];
    const isVocabRequest =
      vocabPatterns.some((p) => p.test(lower)) &&
      (lower.includes('learn') ||
        lower.includes('teach') ||
        lower.includes('sollunga') ||
        lower.includes('kathu') ||
        lower.includes('want') ||
        lower.includes('basic') ||
        lower.includes('give') ||
        lower.includes('daily use') ||
        lower.includes('new'));

    if (isVocabRequest) {
      return {
        intent: 'LEARN_VOCABULARY',
        confidence: 0.96,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 3. EXPLICIT GRAMMAR INTENT:
    // Matches: "English grammar teach me", "English grammar can you teach me?", "French grammar explain pannunga"
    const grammarPatterns = [
      /\bgrammar\b/i,
      /\bgrammer\b/i,
      /\bilakkanam\b/i,
      /\btense\b/i,
      /\btenses\b/i,
      /\bpreposition\b/i,
      /\bactive voice\b/i,
      /\bpassive voice\b/i,
      /\bgrammatik\b/i,
      /\bgrammaire\b/i,
      /\bgramática\b/i,
      /\bmunbeop\b/i,
      /\bbunpou\b/i,
    ];
    const isGrammarRequest =
      grammarPatterns.some((p) => p.test(lower)) &&
      (lower.includes('teach') ||
        lower.includes('learn') ||
        lower.includes('explain') ||
        lower.includes('sollu') ||
        lower.includes('kathu') ||
        lower.includes('can you') ||
        lower.includes('want') ||
        lower.includes('how to'));

    if (isGrammarRequest) {
      return {
        intent: 'LEARN_GRAMMAR',
        confidence: 0.96,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 4. SENTENCE CORRECTION INTENT:
    if (
      lower.includes('correct this') ||
      lower.includes('is this sentence correct') ||
      lower.includes('correct my') ||
      lower.includes('check this') ||
      lower.includes('thappa irukka') ||
      lower.includes('goed to school') ||
      lower.includes('buyed') ||
      lower.includes('eated')
    ) {
      return {
        intent: 'CORRECT_SENTENCE',
        confidence: 0.95,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 5. EXPLAIN WORD INTENT:
    const meaningMatch = lower.match(
      /(?:what is the meaning of|meaning of|what does|artham enna)\s+["']?([a-zA-Z\s]+)["']?/i,
    );
    if (
      meaningMatch ||
      lower.includes('meaning of') ||
      lower.includes('artham enna') ||
      lower.includes('was bedeutet')
    ) {
      const subject = meaningMatch ? meaningMatch[1].trim() : undefined;
      return {
        intent: 'EXPLAIN_WORD',
        confidence: 0.94,
        detectedSubject: subject,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 6. Multi-turn context check: Was student answering an exercise or practice challenge?
    if (previousTurns.length > 0) {
      const lastTurn = previousTurns[previousTurns.length - 1];
      const lastAiText = (lastTurn?.text || '').toLowerCase();

      if (
        lastAiText.includes('make a sentence') ||
        lastAiText.includes('make a simple sentence') ||
        lastAiText.includes('can you make') ||
        lastAiText.includes('try using') ||
        lastAiText.includes('fill in the blank') ||
        lastAiText.includes('bilde einen satz') ||
        lastAiText.includes('faites une phrase') ||
        lastAiText.includes('crea una frase') ||
        lastAiText.includes('文を作って') ||
        lastAiText.includes('문장을')
      ) {
        if (
          !lower.includes('stop') &&
          !lower.includes('teach me') &&
          !lower.includes('change topic')
        ) {
          return {
            intent: 'PRACTICE_SPEAKING',
            confidence: 0.92,
            isCodeSwitching,
            detectedInputLanguage,
            preferredExplanationLanguage,
          };
        }
      }
    }

    // 7. EXPLAIN SENTENCE INTENT:
    // Matches: "Enakku indha sentence puriyala", "Explain this sentence"
    if (
      (lower.includes('sentence') &&
        (lower.includes('puriyala') ||
          lower.includes('explain') ||
          lower.includes('not understand'))) ||
      lower.includes('indha sentence')
    ) {
      return {
        intent: 'EXPLAIN_SENTENCE',
        confidence: 0.93,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 8. TRANSLATION INTENT:
    // Matches: "How to say this in Japanese?", "Translate this into Spanish", "Tamil la enna"
    if (
      lower.includes('translate') ||
      lower.includes('how to say') ||
      lower.includes('how do you say') ||
      lower.includes('how do i say') ||
      lower.includes('tamil la enna') ||
      lower.includes('english la enna') ||
      lower.includes('übersetzen')
    ) {
      return {
        intent: 'ASK_TRANSLATION',
        confidence: 0.94,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 9. PRONUNCIATION INTENT:
    // Matches: "How do I pronounce this word?", "Pronunciation practice", "Ucharipu"
    if (
      lower.includes('pronounce') ||
      lower.includes('pronunciation') ||
      lower.includes('ucharipu') ||
      lower.includes('aussprache') ||
      lower.includes('발음')
    ) {
      return {
        intent: 'PRACTICE_PRONUNCIATION',
        confidence: 0.95,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 10. ROLEPLAY INTENT:
    // Matches: "Let's do a roleplay", "Act like a waiter in a restaurant"
    if (
      lower.includes('roleplay') ||
      lower.includes('role play') ||
      lower.includes('act like') ||
      lower.includes('pretend you are')
    ) {
      return {
        intent: 'ROLEPLAY',
        confidence: 0.94,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 11. REVISION INTENT:
    // Matches: "Let's revise what we learned", "Revision pannalam"
    if (
      lower.includes('revise') ||
      lower.includes('revision') ||
      lower.includes('review') ||
      lower.includes('wiederholen')
    ) {
      return {
        intent: 'REVISION',
        confidence: 0.92,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 12. ASSESSMENT INTENT:
    // Matches: "I want to take assessment", "Test me", "Check my level"
    if (
      lower.includes('assessment') ||
      lower.includes('test me') ||
      lower.includes('take a test') ||
      lower.includes('exam') ||
      lower.includes('evaluate my level')
    ) {
      return {
        intent: 'TAKE_ASSESSMENT',
        confidence: 0.93,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 13. CHANGE TOPIC INTENT:
    // Matches: "Change topic", "Vera topic pesalam", "Let's talk about something else"
    if (
      lower.includes('change topic') ||
      lower.includes('vera topic') ||
      lower.includes('switch topic') ||
      lower.includes('something else')
    ) {
      return {
        intent: 'CHANGE_TOPIC',
        confidence: 0.91,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 14. SPEAKING / CONVERSATION INTENT:
    // Matches: "Enakku English pesa kathukanum", "Let's practice English conversation", "Let's talk about food"
    if (
      lower.includes('pesa kathukanum') ||
      lower.includes('practice speaking') ||
      lower.includes('learn to speak') ||
      lower.includes('practice english conversation') ||
      lower.includes('conversation') ||
      lower.includes('let\'s talk about') ||
      lower.includes('lets talk about') ||
      lower.includes('sprechen üben') ||
      lower.includes('parler')
    ) {
      return {
        intent: lower.includes('let\'s talk about') || lower.includes('conversation')
          ? 'START_CONVERSATION'
          : 'PRACTICE_SPEAKING',
        confidence: 0.93,
        isCodeSwitching,
        detectedInputLanguage,
        preferredExplanationLanguage,
      };
    }

    // 15. DEFAULT: GENERAL CONVERSATION
    return {
      intent: 'GENERAL_CONVERSATION',
      confidence: 0.8,
      isCodeSwitching,
      detectedInputLanguage,
      preferredExplanationLanguage,
    };
  }
}
