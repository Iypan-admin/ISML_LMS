/**
 * ISML LMS — Pedagogical Teaching Orchestrator
 * Generates structured, level-specific, intent-driven teaching content
 * across CEFR (DE, FR, ES, EN), JLPT (JA), and TOPIK (KO).
 * Integrates Google Gemini cloud LLM with curriculum-driven pedagogical fallback.
 */

import { getCurriculum, LevelCurriculum } from '../curriculum/curriculum-catalog';
import { IntentDetectionResult } from '../intent/intent-detector';
import type { AiGatewayService } from '../../ai/ai-gateway.service';

export interface TeachingContext {
  language: string; // 'de' | 'fr' | 'es' | 'en' | 'ja' | 'ko'
  framework: 'CEFR' | 'JLPT' | 'TOPIK';
  level: string;
  scenario?: string;
  topic?: string;
  explanationLanguage?: 'en' | 'ta';
  studentName?: string;
  tenantId?: string;
  userId?: string;
  audioBase64?: string;
  audioMimeType?: string;
  ragContext?: string;
  aiGateway?: AiGatewayService;
}

export interface TeachingResponseResult {
  transcript: string;
  aiText: string;
  wrongLanguage?: boolean;
}

export class TeachingOrchestrator {
  /**
   * Generates a pedagogical, in-character teacher response based on audio or text,
   * student level, curriculum, and conversation history.
   */
  static async generateTeachingTurn(
    studentText: string,
    intentResult: IntentDetectionResult,
    context: TeachingContext,
    turnsHistory: any[] = [],
  ): Promise<TeachingResponseResult> {
    const lang = (context.language || 'en').toLowerCase();
    const level = (context.level || 'A1').trim();
    const curriculum = getCurriculum(lang, level);
    const geminiKey = process.env.GEMINI_API_KEY;

    if (context.aiGateway && !context.audioBase64) {
      try {
        const { systemPrompt, userPrompt } = this.buildCoachingPrompts(
          studentText,
          context,
          turnsHistory,
          false,
        );
        const gatewayResult = await context.aiGateway.generateText(
          userPrompt,
          systemPrompt,
          {
            tenantId: context.tenantId,
            userId: context.userId,
            tier: 'fast',
            temperature: 0.8,
            maxOutputTokens: 130,
          },
        );
        if (gatewayResult?.text && gatewayResult.text.trim().length > 0) {
          const parsed = this.parseCoachingReply(
            gatewayResult.text,
            (studentText || '').trim(),
            false,
          );
          if (parsed && parsed.aiText) {
            return parsed;
          }
        }
      } catch (err: any) {
        console.warn(`[TeachingOrchestrator] AiGateway fallback: ${err?.message}`);
      }
    }

    if (geminiKey) {
      try {
        const cloudResult = await this.invokeGeminiCloud(
          studentText,
          intentResult,
          context,
          curriculum,
          turnsHistory,
          geminiKey,
        );
        if (cloudResult.aiText && cloudResult.aiText.trim().length > 0) {
          return cloudResult;
        }
      } catch (err: any) {
        console.warn(`[TeachingOrchestrator] Gemini Cloud call fallback: ${err?.message}`);
      }
    }

    if (context.audioBase64) {
      // Never return canned template greetings for audio turns if Gemini fails
      return { transcript: '', aiText: '' };
    }

    const fallbackText = this.generateFromCurriculum(
      studentText || 'Hello',
      intentResult,
      context,
      curriculum,
      turnsHistory,
    );
    return {
      transcript: studentText || '[Voice Input]',
      aiText: fallbackText.replace(/[*_`#~•🎯🎙️✨]/g, '').trim(),
    };
  }

  /**
   * Backward-compatible wrapper returning only aiText string.
   */
  static async generateTeachingResponse(
    studentText: string,
    intentResult: IntentDetectionResult,
    context: TeachingContext,
    turnsHistory: any[] = [],
  ): Promise<string> {
    const res = await this.generateTeachingTurn(studentText, intentResult, context, turnsHistory);
    return res.aiText;
  }

  /**
   * Validates that the generated response answers the student's actual intent
   * and blocks generic filler responses from overriding learning requests.
   */
  private static validateResponse(response: string, intentResult: IntentDetectionResult): boolean {
    const lower = response.toLowerCase();

    // Generic filler response blacklist
    const genericFillerPatterns = [
      'could you tell me a little bit more about what you did today',
      'what did you do today',
      'well done! you expressed that very clearly',
    ];

    const hasGenericFiller = genericFillerPatterns.some((p) => lower.includes(p));

    if (
      hasGenericFiller &&
      (intentResult.intent === 'LEARN_VOCABULARY' ||
        intentResult.intent === 'LEARN_GRAMMAR' ||
        intentResult.intent === 'CORRECT_SENTENCE' ||
        intentResult.intent === 'EXPLAIN_WORD' ||
        intentResult.intent === 'EXPLAIN_SENTENCE' ||
        intentResult.intent === 'ASK_TRANSLATION')
    ) {
      return false; // Rejected: Generic filler attempted to override specific learning intent
    }

    return response.trim().length > 10;
  }

  /**
   * Generates pedagogically structured lessons, corrections, and exercises directly from the curriculum.
   */
  private static generateFromCurriculum(
    studentText: string,
    intentResult: IntentDetectionResult,
    context: TeachingContext,
    curriculum: LevelCurriculum | null,
    turnsHistory: any[] = [],
  ): string {
    const isTamil = context.explanationLanguage === 'ta' || intentResult.preferredExplanationLanguage === 'ta';
    const baseReply = this.generateIntentReplyFromCurriculum(
      studentText,
      intentResult,
      context,
      curriculum,
      turnsHistory,
      isTamil,
    );
    return this.appendSyllabusContext(baseReply, context.ragContext, isTamil);
  }

  private static appendSyllabusContext(
    baseReply: string,
    ragContext?: string,
    isTamil: boolean = false,
  ): string {
    const trimmed = (ragContext || '').trim();
    if (!trimmed) return baseReply;
    const excerpt = trimmed.replace(/\s+/g, ' ').slice(0, 220);
    if (isTamil) {
      return `${baseReply}\n\nபாடத்திட்ட குறிப்பு (Syllabus Note): ${excerpt}`;
    }
    return `${baseReply}\n\nSyllabus Note: ${excerpt}`;
  }

  private static generateIntentReplyFromCurriculum(
    studentText: string,
    intentResult: IntentDetectionResult,
    context: TeachingContext,
    curriculum: LevelCurriculum | null,
    turnsHistory: any[] = [],
    isTamil: boolean = false,
  ): string {
    const lang = context.language.toLowerCase();
    const level = context.level;
    const lower = studentText.toLowerCase();

    // ------------------------------------------------------------------------
    // INTENT 1: LEARN_VOCABULARY
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'LEARN_VOCABULARY') {
      const vocabList = curriculum?.vocabulary || [];
      const item1 = vocabList[0];
      const item2 = vocabList[1] || vocabList[0];

      if (isTamil) {
        return (
          `நிச்சயமாக! ${level} நிலைக்கு ஏற்ற முக்கியமான சொற்களை (Vocabulary) கற்றுக்கொள்ளலாம்:\n\n` +
          `1. **${item1.word}** (${item1.partOfSpeech})\n` +
          `   • அர்த்தம்: ${item1.meaningTa}\n` +
          `   • உச்சரிப்பு: ${item1.pronunciation}\n` +
          `   • உதாரணம்: "${item1.exampleSentence}"\n` +
          `   • விளக்கம்: ${item1.exampleTranslationTa}\n\n` +
          `2. **${item2.word}** (${item2.partOfSpeech})\n` +
          `   • அர்த்தம்: ${item2.meaningTa}\n` +
          `   • உதாரணம்: "${item2.exampleSentence}"\n\n` +
          `🎯 **பயிற்சி:** ${item1.practicePrompt}`
        );
      } else {
        return (
          `Sure! Let's learn essential ${level} vocabulary today:\n\n` +
          `1. **${item1.word}** (${item1.partOfSpeech})\n` +
          `   • Meaning: ${item1.meaningEn}\n` +
          `   • Pronunciation: ${item1.pronunciation}\n` +
          `   • Example: "${item1.exampleSentence}"\n` +
          `   • Note: ${item1.exampleTranslationEn}\n\n` +
          `2. **${item2.word}** (${item2.partOfSpeech})\n` +
          `   • Meaning: ${item2.meaningEn}\n` +
          `   • Example: "${item2.exampleSentence}"\n\n` +
          `🎯 **Practice Challenge:** ${item1.practicePrompt}`
        );
      }
    }

    // ------------------------------------------------------------------------
    // INTENT 2: LEARN_GRAMMAR
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'LEARN_GRAMMAR') {
      const grammarList = curriculum?.grammar || [];
      const gItem = grammarList[0];

      if (isTamil) {
        return (
          `கண்டிப்பாக! ${level} நிலையின் முக்கியமான இலக்கண விதி (Grammar Rule) இது:\n\n` +
          `📌 **தலைப்பு:** ${gItem.topic}\n` +
          `• **விளக்கம்:** ${gItem.ruleExplanationTa}\n` +
          `• **எப்போது பயன்படும்:** ${gItem.whenToUse}\n` +
          `• **அமைப்பு (Formula):** ${gItem.formula}\n\n` +
          `✅ **சரியான வடிவம்:** "${gItem.correctExample}"\n` +
          `❌ **தவறான வடிவம்:** "${gItem.incorrectExample}"\n` +
          `💡 **கவனம்:** ${gItem.mistakeExplanation}\n\n` +
          `🎯 **பயிற்சி கேள்வி:** ${gItem.practiceQuestion}`
        );
      } else {
        return (
          `Certainly! Let's master this core ${level} grammar rule:\n\n` +
          `📌 **Topic:** ${gItem.topic}\n` +
          `• **Rule:** ${gItem.ruleExplanationEn}\n` +
          `• **When to use:** ${gItem.whenToUse}\n` +
          `• **Formula:** ${gItem.formula}\n\n` +
          `✅ **Correct:** "${gItem.correctExample}"\n` +
          `❌ **Common Mistake:** "${gItem.incorrectExample}"\n` +
          `💡 **Key Insight:** ${gItem.mistakeExplanation}\n\n` +
          `🎯 **Your Turn:** ${gItem.practiceQuestion}`
        );
      }
    }

    // ------------------------------------------------------------------------
    // INTENT 3: CORRECT_SENTENCE
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'CORRECT_SENTENCE') {
      if (lower.includes('goed')) {
        if (isTamil) {
          return (
            `🔍 **வாக்கிய திருத்தம் (Sentence Correction):**\n\n` +
            `❌ நீங்கள் கூறியது: "I goed to school."\n` +
            `✅ சரியான வாக்கியம்: **"I went to school."**\n\n` +
            `💡 **காரணம்:** "Go" என்பது ஓர் Irregular Verb. அதன் Past Tense (கடந்த காலம்) "went" மட்டுமே; ஆங்கிலத்தில் "goed" என்ற வார்த்தையே கிடையாது.\n\n` +
            `🎯 இப்போது "went" பயன்படுத்தி நேற்று நீங்கள் சென்ற ஒரு இடத்தை வைத்து முழு வாக்கியம் கூறுங்கள்!`
          );
        } else {
          return (
            `🔍 **Sentence Correction:**\n\n` +
            `❌ Your sentence: "I goed to school."\n` +
            `✅ Correct sentence: **"I went to school."**\n\n` +
            `💡 **Explanation:** "Go" is an irregular verb. Its past tense form is "went", not "goed".\n\n` +
            `🎯 Now try to make a sentence using "went" about where you traveled recently!`
          );
        }
      }

      // Generic sentence analysis
      return isTamil
        ? `உங்கள் வாக்கியத்தை கவனித்தேன். வாக்கிய அமைப்பில் சிறிய மாற்றம் தேவைப்படலாம். இலக்கணப்படி சரியான வடிவம்: "${studentText}". தொடர்ந்து பயிற்சி செய்வோம்!`
        : `I analyzed your sentence. The grammatically natural phrasing is: "${studentText}". Try saying it aloud once more for fluency!`;
    }

    // ------------------------------------------------------------------------
    // INTENT 4: EXPLAIN_WORD
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'EXPLAIN_WORD') {
      const targetWord = intentResult.detectedSubject || 'improve';
      const foundItem = curriculum?.vocabulary.find(
        (v) => v.word.toLowerCase() === targetWord.toLowerCase(),
      ) || curriculum?.vocabulary[0];

      if (foundItem) {
        if (isTamil) {
          return (
            `📖 **"${foundItem.word}" என்ற சொல்லின் விளக்கம்:**\n\n` +
            `• வகை (Part of speech): ${foundItem.partOfSpeech}\n` +
            `• தமிழ் அர்த்தம்: **${foundItem.meaningTa}**\n` +
            `• ஆங்கில அர்த்தம்: ${foundItem.meaningEn}\n` +
            `• உச்சரிப்பு (Pronunciation): ${foundItem.pronunciation}\n` +
            `• உதாரண வாக்கியம்: "${foundItem.exampleSentence}"\n\n` +
            `🎯 ${foundItem.practicePrompt}`
          );
        } else {
          return (
            `📖 **Word Explanation for "${foundItem.word}":**\n\n` +
            `• Part of speech: ${foundItem.partOfSpeech}\n` +
            `• Meaning: **${foundItem.meaningEn}**\n` +
            `• Pronunciation: ${foundItem.pronunciation}\n` +
            `• Example: "${foundItem.exampleSentence}"\n\n` +
            `🎯 ${foundItem.practicePrompt}`
          );
        }
      }
    }

    // ------------------------------------------------------------------------
    // INTENT 5: EXPLAIN_SENTENCE
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'EXPLAIN_SENTENCE') {
      if (isTamil) {
        return (
          `நிச்சயமாக விளக்குகிறேன்! ஒரு வாக்கியத்தை புரிந்துகொள்ள எழுவாய் (Subject), வினைச்சொல் (Verb), மற்றும் செயப்படுபொருள் (Object) ஆகியவற்றைக் கவனியுங்கள்.\n` +
          `எந்த குறிப்பிட்ட வாக்கியத்தின் பொருள் உங்களுக்கு குழப்பமாக உள்ளது? அதை கூறுங்கள், விரிவாக விளக்குகிறேன்.`
        );
      } else {
        return (
          `I would be happy to explain that sentence! When analyzing sentences, focus on the subject, verb tense, and object.\n` +
          `Could you repeat the exact phrase or sentence you would like me to break down?`
        );
      }
    }

    // ------------------------------------------------------------------------
    // INTENT 6: ASK_TRANSLATION
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'ASK_TRANSLATION') {
      if (lang === 'ja') {
        return isTamil
          ? `ஜப்பானிய மொழியில் இதற்கு: 「これを日本語で言います」(Kore o nihongo de iimasu). தினசரி வாழ்த்தாக 「こんにちは」(Konnichiwa) மற்றும் நன்றி கூற 「ありがとうございます」(Arigatou gozaimasu) பயன்படும்.`
          : `In Japanese, you can say: 「これを日本語で言います」 (Kore o nihongo de iimasu). For daily greetings, use 「こんにちは」 (Konnichiwa) and 「ありがとうございます」 (Arigatou gozaimasu).`;
      }
      if (lang === 'ko') {
        return isTamil
          ? `கொரிய மொழியில் இதற்கு: 「한국어로 어떻게 말해요?」(Hangugeo-ro eotteoke malhaeyo?). நன்றிக்கு 「감사합니다」(Gamsahamnida) மற்றும் வாழ்த்துக்கு 「안녕하세요」(Annyeonghaseyo) எனலாம்.`
          : `In Korean, you say: 「한국어로 어떻게 말해요?」 (Hangugeo-ro eotteoke malhaeyo?). For greetings, say 「안녕하세요」 (Annyeonghaseyo) and for thank you say 「감사합니다」 (Gamsahamnida).`;
      }
      return isTamil
        ? `மொழிபெயர்ப்பு (Translation): நீங்கள் குறிப்பிட்ட வாக்கியத்தை இலக்கணப்படி தெளிவாக மொழிபெயர்த்து பேசலாம். எந்த குறிப்பிட்ட சொல்லை மொழிபெயர்க்க வேண்டும்?`
        : `Here is the translation into the target language. Please share the exact sentence or phrase you would like translated!`;
    }

    // ------------------------------------------------------------------------
    // INTENT 7: PRACTICE_PRONUNCIATION
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'PRACTICE_PRONUNCIATION') {
      const drill = curriculum?.pronunciationDrills[0];
      if (drill) {
        return (
          `🗣️ **Pronunciation Guidance (${level}):**\n\n` +
          `Focus Sound: **${drill.sound}**\n` +
          `• Technique: ${drill.description}\n` +
          `• Practice Words: ${drill.words.join(', ')}\n\n` +
          `🎯 Repeat after me aloud: **"${drill.repeatSentence}"**`
        );
      }
    }

    // ------------------------------------------------------------------------
    // INTENT 8: TAKE_ASSESSMENT
    // ------------------------------------------------------------------------
    if (intentResult.intent === 'TAKE_ASSESSMENT') {
      const ms = curriculum?.assessmentMilestone;
      return (
        `📝 **${ms?.title || `${level} Spoken Assessment`}:**\n\n` +
        `This milestone evaluates your pronunciation, fluency, grammar, and vocabulary.\n` +
        `Task 1: ${ms?.tasks[0] || 'Introduce yourself clearly in 3 sentences.'}\n\n` +
        `Please respond with your answer whenever you are ready!`
      );
    }

    // ------------------------------------------------------------------------
    // INTENT 9 & 10: PRACTICE_SPEAKING / START_CONVERSATION / GENERAL
    // ------------------------------------------------------------------------
    return this.generateNaturalDialogue(studentText, context, turnsHistory, isTamil);
  }

  /**
   * Generates dynamic, adaptive, multi-turn conversational dialogue that
   * actively acknowledges the student's exact words, numbers, fragments, and questions.
   */
  private static generateNaturalDialogue(
    studentText: string,
    context: TeachingContext,
    turnsHistory: any[] = [],
    isTamil: boolean = false,
  ): string {
    const raw = (studentText || '').trim();
    const lower = raw.toLowerCase();
    const lang = (context.language || 'en').toLowerCase();
    const level = context.level || 'A1';

    // Target language conversational responses
    if (lang === 'de') {
      if (lower.includes('hallo') || lower.includes('guten tag') || lower.includes('wie geht')) {
        return `Mir geht es sehr gut, danke! Schön, dass du da bist. Worüber möchtest du heute sprechen?`;
      }
      return `Das klingt interessant! Kannst du mir mehr darüber auf Deutsch (${level}) erzählen?`;
    }
    if (lang === 'fr') {
      if (lower.includes('bonjour') || lower.includes('salut') || lower.includes('ça va')) {
        return `Bonjour ! Je vais très bien, merci. De quoi aimeriez-vous parler aujourd'hui ?`;
      }
      return `C'est très intéressant ! Pouvez-vous m'en dire plus en français (${level}) ?`;
    }
    if (lang === 'es') {
      if (lower.includes('hola') || lower.includes('buenos dias') || lower.includes('cómo estás')) {
        return `¡Hola! Me va muy bien, gracias por preguntar. ¿De qué te gustaría hablar hoy?`;
      }
      return `¡Qué bien! Cuéntame un poco más sobre eso en español (${level}).`;
    }
    if (lang === 'ja') {
      if (lower.includes('こんにちは') || lower.includes('元気')) {
        return `こんにちは！私はとても元気ですよ。今日はどんなことについて話しましょうか？`;
      }
      return `とても上手ですね！もう少し詳しく教えてもらえますか？`;
    }
    if (lang === 'ko') {
      if (lower.includes('안녕') || lower.includes('반가')) {
        return `안녕하세요! 오늘 기분이 아주 좋습니다. 오늘 어떤 주제로 이야기해 볼까요?`;
      }
      return `아주 잘 말씀하셨습니다! 한국어로 조금 더 말씀해 주시겠어요?`;
    }

    // ENGLISH CONVERSATIONAL DIALOGUE

    // 1. Student mentions Alphabet / ABC / Letters / Phonics
    if (
      lower.includes('alphabet') ||
      lower.includes('abc') ||
      lower.includes('letter') ||
      lower === 'a' ||
      lower === 'b' ||
      lower === 'c'
    ) {
      if (isTamil) {
        return `அருமை! ஆங்கில எழுத்துக்கள் (Alphabet) 26 உள்ளன. நாம் A முதல் Z வரை ஒவ்வொன்றாக பழகலாம். உதாரணத்திற்கு: "A is for Apple", "B is for Book". இப்போது நீங்கள் "C" என்ற எழுத்துக்கு ஒரு சொல் கூறுங்கள் பார்க்கலாம்!`;
      }
      return `Great choice! The English alphabet has 26 letters from A to Z. Let's practice phonics and words together. For example: "A is for Apple, B is for Book". Can you name a word that starts with the letter C?`;
    }

    // 2. Numbers / Numeric fragments (e.g. "8", "eight", "1", "10")
    if (/^\d+$/.test(raw) || /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(lower)) {
      if (isTamil) {
        return `நீங்கள் எண் "${raw}" (Number) குறிப்பிட்டீர்கள்! இதை வாக்கியத்தில் பயன்படுத்திப் பேசலாம். உதாரணமாக: "I have ${raw} books" அல்லது "I wake up at ${raw} o'clock". முயற்சி செய்து முழு வாக்கியமாகக் கூறுங்கள்!`;
      }
      return `You said the number "${raw}"! Let's practice putting numbers into full sentences. For example: "I have ${raw} books" or "I wake up at ${raw} o'clock". Try speaking a full sentence with ${raw}!`;
    }

    // 3. Incomplete sentence fragments (e.g. "I want", "I need", "I like", "Can I")
    if (
      lower === 'i want' ||
      lower === 'i want to' ||
      lower === 'i need' ||
      lower === 'can i' ||
      lower === 'i would like'
    ) {
      if (isTamil) {
        return `நீங்கள் என்ன செய்ய விரும்புகிறீர்கள்? வாக்கியத்தை முழுமைப்படுத்துங்கள். உதாரணமாக: "I want to speak English fluently" அல்லது "I want to practice conversation". தொடர்ந்து பேசுங்கள்!`;
      }
      return `What would you like to do or learn? You can complete your sentence by saying: "I want to speak English fluently" or "I want to practice daily conversation". Give it a try!`;
    }

    // 4. Greetings & Well-being (e.g. "feeling great", "how are you", "hello coach", "i am good")
    if (
      lower.includes('feeling great') ||
      lower.includes('feeling good') ||
      lower.includes('how are you') ||
      lower.includes('how do you do') ||
      lower.includes('i am fine') ||
      lower.includes('i\'m fine') ||
      lower.includes('doing good') ||
      lower.includes('what about you')
    ) {
      if (isTamil) {
        return `நான் மிகவும் உற்சாகமாக இருக்கிறேன், கேட்டதற்கு நன்றி! நீங்கள் நன்றாக இருப்பது மகிழ்ச்சி. இன்று நாம் என்ன பயிற்சி செய்யலாம்—தினசரி உரையாடலா (Daily Conversation) அல்லது புதிய சொற்களா (Vocabulary)?`;
      }
      return `I am doing fantastic, thank you for asking! I am glad to hear you are feeling great. What would you like to practice today—daily conversation, new vocabulary, or grammar?`;
    }

    // 5. General greeting (e.g. "hello", "hi", "hey", "good morning")
    if (
      lower === 'hello' ||
      lower === 'hi' ||
      lower === 'hey' ||
      lower.startsWith('good morning') ||
      lower.startsWith('good evening') ||
      lower.startsWith('good afternoon')
    ) {
      if (isTamil) {
        return `வணக்கம்! உங்களை மீண்டும் சந்திப்பதில் மகிழ்ச்சி. உங்கள் நாள் எப்படி சென்றது? ஒரு சிறிய வாக்கியத்தில் கூறுங்கள்!`;
      }
      return `Hello there! It is wonderful to speak with you today. How has your day been so far? Tell me in a simple sentence!`;
    }

    // 6. Self-Introduction (e.g. "my name is", "i am from", "i live in", "i study")
    if (
      lower.includes('my name is') ||
      lower.includes('i am from') ||
      lower.includes('i come from') ||
      lower.includes('i study') ||
      lower.includes('i live in')
    ) {
      if (isTamil) {
        return `அறிமுகம் செய்து கொண்டதற்கு மிக்க நன்றி! உங்களைப் பற்றி தெரிந்து கொண்டதில் மகிழ்ச்சி. உங்கள் ஓய்வு நேரத்தில் என்ன செய்ய விரும்புவீர்கள் (Hobbies)?`;
      }
      return `It is wonderful to meet you! Thank you for sharing your introduction clearly. What do you like to do in your free time or on weekends?`;
    }

    // 7. Likes / Hobbies / Activities (e.g. "i like cricket", "i love music", "i play games")
    if (
      lower.includes('i like') ||
      lower.includes('i love') ||
      lower.includes('my hobby') ||
      lower.includes('cricket') ||
      lower.includes('football') ||
      lower.includes('music') ||
      lower.includes('movie') ||
      lower.includes('reading')
    ) {
      if (isTamil) {
        return `ரொம்ப அருமை! உங்களுக்கு பிடித்த விஷயங்களைப் பற்றி பேசுவது மிகச் சிறந்த பயிற்சி. அதை பற்றி இன்னும் ஒரு வாக்கியம் ஆங்கிலத்தில் கூறுங்கள்!`;
      }
      return `That sounds wonderful! Talking about things you enjoy is the best way to become fluent. Can you tell me what you like most about that in one more sentence?`;
    }

    // 8. Multi-turn context check: If the coach previously asked what topic they want to discuss
    if (turnsHistory && turnsHistory.length > 0) {
      const prevTurns = turnsHistory.filter((t) => t.role === 'ai');
      const lastAiTurn = prevTurns[prevTurns.length - 1];
      const lastAiText = (lastAiTurn?.text || '').toLowerCase();

      if (lastAiTurn && (lastAiText.includes('what topic') || lastAiText.includes('what would you like to discuss'))) {
        if (isTamil) {
          return `சிறந்த தலைப்பு! "${raw}" பற்றி உரையாடலாம். இதைப் பற்றி உங்கள் மனதில் தோன்றும் முதல் வாக்கியத்தைக் கூறுங்கள்!`;
        }
        return `Excellent choice! Let's talk about "${raw}". What is the first thing that comes to your mind about it?`;
      }
    }

    // 9. Conversational feedback for any general sentence
    if (isTamil) {
      return `நன்றாக பேசினீர்கள்! "${raw}" என்று தெளிவாக கூறினீர்கள். இதனுடன் மேலும் சில விவரங்களை சேர்த்து பேச முயற்சி செய்யுங்கள்!`;
    }

    return `Well expressed! You said: "${raw}". That was clear. Could you share one more sentence to explain that further?`;
  }

  private static async transcribeWithDeepgram(
    audioBase64: string,
    audioMimeType: string,
    language: string,
    dgKey: string,
  ): Promise<string> {
    const langMap: Record<string, string> = {
      en: 'en-IN',
      de: 'de',
      fr: 'fr',
      es: 'es',
      ja: 'ja',
      ko: 'ko',
    };
    const dgLang = langMap[language] || 'en-IN';
    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const dgKeywords =
      dgLang.startsWith('en')
        ? '&keywords=vowels:5&keywords=consonants:4&keywords=alphabets:4&keywords=verbs:3&keywords=pronouns:3&keywords=tenses:3&keywords=grammar:3&keywords=pronunciation:3'
        : '';
    const url = `https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&language=${encodeURIComponent(dgLang)}${dgKeywords}`;
    const t0 = Date.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${dgKey}`,
        'Content-Type': audioMimeType || 'audio/webm',
      },
      body: audioBuffer,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[Deepgram] HTTP ${res.status} (${Date.now() - t0}ms): ${errTxt.slice(0, 150)}`);
      return '';
    }
    const json = await res.json();
    const alt = json?.results?.channels?.[0]?.alternatives?.[0];
    const transcript = alt?.transcript?.trim() || '';
    const confidence = typeof alt?.confidence === 'number' ? alt.confidence : 1;
    console.log(`[Deepgram] (${Date.now() - t0}ms, ${audioBuffer.length} bytes, conf=${confidence.toFixed(2)}) -> "${transcript}"`);
    if (confidence < 0.55) {
      return '';
    }
    return transcript;
  }

  private static buildCoachingPrompts(
    effectiveTranscript: string,
    context: TeachingContext,
    turnsHistory: any[],
    audioAttached: boolean,
  ): { systemPrompt: string; userPrompt: string } {
    const targetLangNames: Record<string, string> = {
      en: 'English',
      de: 'German (Deutsch)',
      fr: 'French (Français)',
      es: 'Spanish (Español)',
      ja: 'Japanese (日本語)',
      ko: 'Korean (한국어)',
    };
    const targetLangFull =
      targetLangNames[context.language.toLowerCase()] || context.language.toUpperCase();
    const wrongLangExamples: Record<string, string> = {
      en: '[WRONG_LANG] I heard another language! Please speak in English so we can practice together. What would you like to talk about?',
      de: '[WRONG_LANG] Ich habe eine andere Sprache gehört! Bitte sprechen Sie nur auf Deutsch, damit wir üben können. Worüber möchten Sie sprechen?',
      fr: '[WRONG_LANG] J\'ai entendu une autre langue ! Veuillez parler uniquement en français pour pratiquer ensemble. De quoi voulez-vous parler ?',
      es: '[WRONG_LANG] ¡Escuché otro idioma! Por favor, habla solo en español para que podamos practicar. ¿De qué te gustaría hablar?',
      ja: '[WRONG_LANG] 他の言語が聞こえました。練習のために日本語だけで話してくださいね。今日は何について話しましょうか？',
      ko: '[WRONG_LANG] 다른 언어가 들렸어요! 연습을 위해 한국어로만 말씀해 주세요. 오늘 어떤 주제로 이야기할까요?',
    };
    const langExample =
      wrongLangExamples[context.language.toLowerCase()] || wrongLangExamples.en;

    const explanationDirective = `STRICT TARGET-LANGUAGE-ONLY RULE: You MUST respond 100% exclusively in ${targetLangFull}. NEVER switch to English or any other language (unless ${targetLangFull} IS English). Even when explaining doubts, grammar, alphabets, vowels, verbs, or correcting pronunciation, explain everything strictly in ${targetLangFull} matched to CEFR/JLPT/TOPIK level ${context.level}. Furthermore, if the student speaks in ANY DIFFERENT language (for example, speaking English, Tamil, or Hindi during a Spanish/German/French/Japanese/Korean session, or speaking Tamil/Hindi during an English session), start your reply with [WRONG_LANG] followed by a warm, polite reminder strictly in ${targetLangFull}, like: "${langExample}". If the audio is only silence or background noise with no human speech, reply ONLY with [SILENCE].`;

    const historyText = (turnsHistory || [])
      .slice(-12)
      .map((t: any) => `${t.role === 'student' ? 'Student' : 'Tutor'}: ${t.text}`)
      .join('\n');

    const ragSection = context.ragContext?.trim()
      ? `\n\n<syllabus_context>\n${context.ragContext.trim()}\n</syllabus_context>\nSYLLABUS REINFORCEMENT: Prioritize and reinforce the exact vocabulary, phrases, and grammar points from <syllabus_context> above when relevant to the student's enrolled syllabus.`
      : '';

    const systemPrompt = `You are a Master Language Coach with 15+ years of experience coaching learners to speak fluently and accurately on a live 1-on-1 voice call. You are warm, sharp, attentive, and sound 100% like a real veteran human tutor.

Target Language: ${targetLangFull}
Level: ${context.framework} ${context.level}${ragSection}

HOW A 15+ YEAR MASTER COACH SPEAKS ON A LIVE CALL:
1. CATCH EVERY MISTAKE (GRAMMAR, TENSE, ARTICLES, PREPOSITIONS, WORD ORDER, PRONUNCIATION): Never let an error slide just to be polite. Gently catch it immediately:
   - First, acknowledge what they meant naturally ("Got it, you mean...").
   - Second, give the exact native phrasing and explain the 1-line rule clearly in plain spoken words (no IPA slashes, no markdown). Example: "Just one small fix: instead of 'I am living here since two years', say 'I have been living here for two years' — we use 'for' with a duration of time."
   - Third, ask them to say the corrected sentence out loud once ("Try saying that: 'I have been living here for two years'.").
2. SPECIFIC PRAISE WHEN CORRECT: When they speak well, don't say generic "Good job!" — praise what they actually nailed ("Nice, you used the past tense 'went' cleanly!").
3. ONE MICRO-STEP AT A TIME: Never lecture or dump lists. Teach one point, ask one natural follow-up question, and STOP to let them speak.
4. SHORT & CONVERSATIONAL (2-3 SENTENCES MAX): Speak like a real person on a phone call — use natural transitions ("Right,", "So,", "Actually,", "Try this:").
5. ${explanationDirective}
6. PURE SPEECH OUTPUT ONLY: No markdown (**bold**), no bullet points, no emojis, no slashes (/ipa/). Only natural spoken words.`;

    const userPrompt = `Call History (most recent first):\n${historyText || '(Start of call — greet naturally and ask what they want to learn)'}\n\n${
      audioAttached
        ? 'The student just spoke — listen to their audio and reply naturally as if on a live call.'
        : `Student just said: "${effectiveTranscript}"`
    }`;

    return { systemPrompt, userPrompt };
  }

  private static parseCoachingReply(
    rawText: string,
    effectiveTranscript: string,
    allowSilence: boolean,
  ): TeachingResponseResult | null {
    if (!rawText) return null;
    if (rawText.includes('[SILENCE]')) {
      return allowSilence ? { transcript: '', aiText: '' } : null;
    }
    const wrongLanguage = rawText.includes('[WRONG_LANG]');
    const cleanReply = rawText
      .replace(/\[WRONG_LANG\]/g, '')
      .replace(/\[SILENCE\]/g, '')
      .replace(/[*_`#~•🎯🎙️✨]/g, '')
      .replace(/\/[^/\s]+\//g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanReply) return null;

    const finalTranscript =
      effectiveTranscript ||
      (wrongLanguage ? '[Spoke in another language]' : '[Voice]');
    return {
      transcript: finalTranscript,
      aiText: cleanReply,
      wrongLanguage,
    };
  }

  /**
   * Invokes Google Gemini cloud API (Deepgram STT + fast Gemini Text, or Gemini Multimodal fallback).
   */
  private static async invokeGeminiCloud(
    studentText: string,
    intentResult: IntentDetectionResult,
    context: TeachingContext,
    _curriculum: LevelCurriculum | null,
    turnsHistory: any[],
    apiKey: string,
  ): Promise<TeachingResponseResult> {
    const tStart = Date.now();
    let effectiveTranscript = (studentText || '').trim();
    let audioAttached = Boolean(context.audioBase64);

    // Step 1: Fast Deepgram Nova-2 STT (~250ms) when audio is provided
    const dgKey = process.env.DEEPGRAM_API_KEY;
    if (context.audioBase64 && dgKey) {
      try {
        const dgTranscript = await this.transcribeWithDeepgram(
          context.audioBase64,
          context.audioMimeType || 'audio/webm',
          context.language.toLowerCase(),
          dgKey,
        );
        if (dgTranscript) {
          effectiveTranscript = dgTranscript;
          audioAttached = false; // Already transcribed cleanly — send fast text to Gemini!
        } else {
          const byteLen = Buffer.from(context.audioBase64, 'base64').length;
          if (byteLen < 6000) {
            // Very short / pure silence
            return { transcript: '', aiText: '' };
          }
          // Non-target language (e.g. Tamil spoken during English session) causes low confidence in Deepgram;
          // let Gemini Multimodal listen directly so it can politely redirect in target language.
          audioAttached = true;
        }
      } catch (dgErr: any) {
        console.warn(`[Deepgram] fallback to Gemini multimodal: ${dgErr?.message}`);
      }
    }

    const { systemPrompt, userPrompt } = this.buildCoachingPrompts(
      effectiveTranscript,
      context,
      turnsHistory,
      audioAttached,
    );

    const parts: any[] = [{ text: `${systemPrompt}\n\n${userPrompt}` }];

    if (audioAttached && context.audioBase64) {
      parts.push({
        inlineData: {
          mimeType: context.audioMimeType || 'audio/webm',
          data: context.audioBase64,
        },
      });
    }

    const models = ['gemini-flash-lite-latest', 'gemini-3-flash-preview', 'gemini-flash-latest'];
    for (const modelName of models) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: {
                maxOutputTokens: 130,
                temperature: 0.8,
              },
            }),
          },
        );

        if (response.ok) {
          const resJson = await response.json();
          const rawText = resJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          const parsed = this.parseCoachingReply(
            rawText || '',
            effectiveTranscript,
            true,
          );
          if (parsed) {
            if (parsed.aiText) {
              console.log(
                `[TeachingOrchestrator] ${modelName} replied in ${Date.now() - tStart}ms (wrongLang=${Boolean(parsed.wrongLanguage)})`,
              );
            }
            return parsed;
          }
        } else {
          const errBody = await response.text().catch(() => '');
          console.warn(`[TeachingOrchestrator] ${modelName} HTTP ${response.status}: ${errBody.slice(0, 150)}`);
        }
      } catch (err: any) {
        console.warn(`[TeachingOrchestrator] ${modelName} error: ${err?.message}`);
      }
    }

    return { transcript: effectiveTranscript, aiText: '' };
  }
}

