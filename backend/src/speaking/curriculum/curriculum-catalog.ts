/**
 * ISML LMS — Structured Multilingual Curriculum Catalog
 * Supports CEFR (German, French, Spanish, English), JLPT (Japanese), and TOPIK (Korean).
 * Provides structured, level-specific vocabulary, grammar, pronunciation, speaking, and assessment modules.
 */

export interface VocabularyItem {
  word: string;
  partOfSpeech: string;
  meaningEn: string;
  meaningTa: string; // Tamil / Tanglish meaning
  pronunciation: string;
  exampleSentence: string;
  exampleTranslationEn: string;
  exampleTranslationTa: string;
  practicePrompt: string;
}

export interface GrammarItem {
  topic: string;
  ruleExplanationEn: string;
  ruleExplanationTa: string;
  whenToUse: string;
  formula: string;
  correctExample: string;
  incorrectExample: string;
  mistakeExplanation: string;
  practiceQuestion: string;
}

export interface LevelCurriculum {
  language: string; // 'de' | 'fr' | 'es' | 'en' | 'ja' | 'ko'
  framework: 'CEFR' | 'JLPT' | 'TOPIK';
  level: string;
  description: string;
  vocabulary: VocabularyItem[];
  grammar: GrammarItem[];
  pronunciationDrills: Array<{
    sound: string;
    description: string;
    words: string[];
    repeatSentence: string;
  }>;
  conversationTopics: string[];
  assessmentMilestone: {
    title: string;
    passingScorePct: number;
    tasks: string[];
  };
}

export const CURRICULUM_CATALOG: Record<string, Record<string, LevelCurriculum>> = {
  // ============================================================================
  // 1. ENGLISH (CEFR Framework: A1 - C2)
  // ============================================================================
  en: {
    A1: {
      language: 'en',
      framework: 'CEFR',
      level: 'A1',
      description: 'Breakthrough / Beginner English — Everyday basic expressions and fundamental structures.',
      vocabulary: [
        {
          word: 'Improve',
          partOfSpeech: 'verb',
          meaningEn: 'To make or become better',
          meaningTa: 'மேம்படுத்துதல் (Munnetram adaidhal)',
          pronunciation: '/ɪmˈpruːv/',
          exampleSentence: 'I want to improve my English speaking skills.',
          exampleTranslationEn: 'I want to make my English speaking better.',
          exampleTranslationTa: 'நான் எனது ஆங்கிலம் பேசும் திறனை மேம்படுத்த விரும்புகிறேன்.',
          practicePrompt: 'Can you make a simple sentence using the word "improve"?',
        },
        {
          word: 'Practice',
          partOfSpeech: 'noun / verb',
          meaningEn: 'Repeated exercise to acquire skill',
          meaningTa: 'பயிற்சி (Payirchi seithal)',
          pronunciation: '/ˈpræk.tɪs/',
          exampleSentence: 'Daily practice helps you speak fluently.',
          exampleTranslationEn: 'Speaking every day builds natural confidence.',
          exampleTranslationTa: 'தினசரி பயிற்சி உங்களை சரளமாக பேச வைக்கும்.',
          practicePrompt: 'Tell me: What skill do you practice every day?',
        },
        {
          word: 'Confident',
          partOfSpeech: 'adjective',
          meaningEn: 'Sure of oneself and abilities',
          meaningTa: 'தன்னம்பிக்கை (Nambikkaiyodu iruthal)',
          pronunciation: '/ˈkɒn.fɪ.dənt/',
          exampleSentence: 'She feels confident when speaking English in class.',
          exampleTranslationEn: 'She has faith in her speaking ability.',
          exampleTranslationTa: 'அவள் வகுப்பில் ஆங்கிலம் பேசும்போது தன்னம்பிக்கையுடன் உணர்கிறாள்.',
          practicePrompt: 'Are you feeling confident today? Reply with a complete sentence.',
        },
        {
          word: 'Journey',
          partOfSpeech: 'noun',
          meaningEn: 'The act of traveling or a progressive process',
          meaningTa: 'பயணம் (Payanam)',
          pronunciation: '/ˈdʒɜː.ni/',
          exampleSentence: 'Language learning is an exciting journey.',
          exampleTranslationEn: 'Learning a language is an exciting experience.',
          exampleTranslationTa: 'மொழி கற்றல் என்பது ஒரு அற்புதமான பயணம்.',
          practicePrompt: 'Describe a short journey you enjoyed recently.',
        },
        {
          word: 'Express',
          partOfSpeech: 'verb',
          meaningEn: 'To state or show feelings and ideas',
          meaningTa: 'வெளிப்படுத்துதல் (Velipaduthuthal)',
          pronunciation: '/ɪkˈspres/',
          exampleSentence: 'Use simple words to express your ideas clearly.',
          exampleTranslationEn: 'Share your thoughts openly.',
          exampleTranslationTa: 'உங்கள் யோசனைகளை எளிய வார்த்தைகளில் வெளிப்படுத்துங்கள்.',
          practicePrompt: 'Try using "express" in a sentence about your hobbies.',
        },
      ],
      grammar: [
        {
          topic: 'Simple Present Tense (Habits & Facts)',
          ruleExplanationEn: 'Use the Simple Present tense for regular routines, daily habits, and general facts.',
          ruleExplanationTa: 'தினசரி பழக்கவழக்கங்கள், வழக்கமான செயல்கள் மற்றும் உண்மைகளை கூற Simple Present tense பயன்படும்.',
          whenToUse: 'Talking about things you do every day or general truths.',
          formula: 'Subject + Verb (Base form) [+ s/es for he/she/it]',
          correctExample: 'She speaks English every day.',
          incorrectExample: 'She speaking English every day. / She speak English.',
          mistakeExplanation: 'With third-person singular (he, she, it), always add -s or -es to the main verb.',
          practiceQuestion: 'Complete this sentence: "Every morning, I _______ (wake) up at 6 AM and _______ (drink) tea."',
        },
        {
          topic: 'Past Simple vs Irregular Verbs (go → went)',
          ruleExplanationEn: 'Use Past Simple for completed actions in the past. Irregular verbs change completely instead of adding -ed.',
          ruleExplanationTa: 'கடந்த காலத்தில் முடிவடைந்த செயல்களைக் கூற Past Simple உதவும். Irregular verbs-ல் -ed சேராமல் வார்த்தை மாறும்.',
          whenToUse: 'When discussing actions that happened yesterday, last week, or in the past.',
          formula: 'Subject + Past Form of Verb (e.g. go → went, see → saw, eat → ate)',
          correctExample: 'I went to school yesterday.',
          incorrectExample: 'I goed to school yesterday.',
          mistakeExplanation: '"Go" is an irregular verb. Its past tense is "went", never "goed".',
          practiceQuestion: 'Correct this: "Yesterday, I buyed a new book and readed two chapters."',
        },
      ],
      pronunciationDrills: [
        {
          sound: '/θ/ vs /s/ (Think vs Sink)',
          description: 'Place the tip of your tongue gently between your teeth for /θ/. Do not make a sharp "s" sound.',
          words: ['Think', 'Thank', 'Through', 'Three', 'Thorough'],
          repeatSentence: 'I think three thousand thoughts every Thursday.',
        },
      ],
      conversationTopics: ['Self Introduction', 'Daily Routine', 'Ordering at a Restaurant', 'Favorite Food'],
      assessmentMilestone: {
        title: 'CEFR A1 Spoken Baseline Assessment',
        passingScorePct: 75,
        tasks: ['Introduce yourself in 3 sentences', 'Describe your morning routine', 'Form a sentence with "improve"'],
      },
    },
    B1: {
      language: 'en',
      framework: 'CEFR',
      level: 'B1',
      description: 'Threshold / Intermediate English — Explaining viewpoints, ambitions, and connected narratives.',
      vocabulary: [
        {
          word: 'Persevere',
          partOfSpeech: 'verb',
          meaningEn: 'Continue in a course of action even in the face of difficulty',
          meaningTa: 'விடாமுயற்சி செய்தல் (Vidaamuyarchi seithal)',
          pronunciation: '/ˌpɜː.sɪˈvɪər/',
          exampleSentence: 'If you persevere with daily speaking, fluency will naturally follow.',
          exampleTranslationEn: 'Consistent effort leads to speaking success.',
          exampleTranslationTa: 'தொடர்ந்து விடாமுயற்சியுடன் பேசினால் சரளம் தானாக வரும்.',
          practicePrompt: 'Share a situation where you had to persevere to achieve a goal.',
        },
      ],
      grammar: [
        {
          topic: 'Present Perfect vs Past Simple',
          ruleExplanationEn: 'Use Present Perfect (have/has + V3) for experiences or actions with relevance to the present.',
          ruleExplanationTa: 'நிகழ்காலத்துடன் தொடர்புடைய கடந்த கால அனுபவங்களை கூற Present Perfect பயன்படும்.',
          whenToUse: 'When the exact time is unstated or when talking about life experiences.',
          formula: 'Subject + have/has + Past Participle (V3)',
          correctExample: 'I have lived in this city for five years.',
          incorrectExample: 'I am living in this city since five years.',
          mistakeExplanation: 'Use "for" with durations and Present Perfect, not Present Continuous with "since".',
          practiceQuestion: 'Fill in the blank: "I _______ (never / travel) abroad, but I hope to go next year."',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'Sentence Intonation & Tonic Stress',
          description: 'Raise pitch slightly on the most important content word in the sentence.',
          words: ['Definitely', 'Specifically', 'Particularly'],
          repeatSentence: 'I definitely intend to finish the project on time.',
        },
      ],
      conversationTopics: ['Career Goals & Future Plans', 'Memorable Travel Experience', 'Social Media Pros and Cons'],
      assessmentMilestone: {
        title: 'CEFR B1 Intermediate Competency Exam',
        passingScorePct: 80,
        tasks: ['Argue the pros and cons of remote work', 'Narrate an obstacle you overcame'],
      },
    },
  },

  // ============================================================================
  // 2. GERMAN (CEFR Framework: A1 - C2)
  // ============================================================================
  de: {
    A1: {
      language: 'de',
      framework: 'CEFR',
      level: 'A1',
      description: 'Start Deutsch A1 — Grundlegende Redewendungen und Alltagskommunikation.',
      vocabulary: [
        {
          word: 'Lernen',
          partOfSpeech: 'verb',
          meaningEn: 'To learn or study',
          meaningTa: 'கற்றல் (Katral)',
          pronunciation: '/ˈlɛʁnən/',
          exampleSentence: 'Ich lerne jeden Tag Deutsch.',
          exampleTranslationEn: 'I learn German every day.',
          exampleTranslationTa: 'நான் தினமும் ஜெர்மன் கற்கிறேன்.',
          practicePrompt: 'Bilde einen Satz mit "lernen". (Form a sentence with "lernen").',
        },
        {
          word: 'Die Sprache',
          partOfSpeech: 'noun (fem.)',
          meaningEn: 'The language',
          meaningTa: 'மொழி (Mozhi)',
          pronunciation: '/diː ˈʃpʁaːxə/',
          exampleSentence: 'Deutsch ist eine schöne Sprache.',
          exampleTranslationEn: 'German is a beautiful language.',
          exampleTranslationTa: 'ஜெர்மன் ஒரு அழகான மொழி.',
          practicePrompt: 'Welche Sprache möchtest du sprechen? (Which language do you want to speak?)',
        },
      ],
      grammar: [
        {
          topic: 'Verbkonjugation im Präsens (e, st, t, en, t, en)',
          ruleExplanationEn: 'German verbs conjugate according to the person (ich -e, du -st, er/sie/es -t).',
          ruleExplanationTa: 'ஜெர்மன் மொழியில் person-க்கு ஏற்ப வினைச்சொல் முடிவு மாறும் (ich lerne, du lernst, er lernt).',
          whenToUse: 'Describing present actions and states.',
          formula: 'Verbstamm + Personalendung',
          correctExample: 'Ich lerne Deutsch und du sprichst Englisch.',
          incorrectExample: 'Ich lernen Deutsch. / Du lernen Englisch.',
          mistakeExplanation: 'Do not use the infinitive (-en) with ich or du; conjugate the ending.',
          practiceQuestion: 'Konjugiere das Verb "kommen": "Ich _______ aus Indien."',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'Umlauts: ä, ö, ü & ch-Laut',
          description: 'Round lips tightly for "ü" (say "ee" with lips shaped like "oo").',
          words: ['Schön', 'Übung', 'Mädchen', 'Ich', 'Nicht'],
          repeatSentence: 'Ich übe jeden Tag schöne Wörter.',
        },
      ],
      conversationTopics: ['Sich vorstellen (Self introduction)', 'Im Café bestellen', 'Wohnort und Familie'],
      assessmentMilestone: {
        title: 'CEFR A1 Deutsch Kompetenztest',
        passingScorePct: 75,
        tasks: ['Stellen Sie sich auf Deutsch vor', 'Bestellen Sie einen Kaffee und Kuchen'],
      },
    },
  },

  // ============================================================================
  // 3. FRENCH (CEFR Framework: A1 - C2)
  // ============================================================================
  fr: {
    A1: {
      language: 'fr',
      framework: 'CEFR',
      level: 'A1',
      description: 'DELF A1 Français Débutant — Salutations, présentations et vie quotidienne.',
      vocabulary: [
        {
          word: 'Apprendre',
          partOfSpeech: 'verbe',
          meaningEn: 'To learn',
          meaningTa: 'கற்றல் (Katral)',
          pronunciation: '/a.pʁɑ̃dʁ/',
          exampleSentence: "J'apprends le français avec enthousiasme.",
          exampleTranslationEn: 'I learn French with enthusiasm.',
          exampleTranslationTa: 'நான் ஆர்வத்துடன் பிரெஞ்சு மொழியைக் கற்கிறேன்.',
          practicePrompt: "Faites une phrase simple avec le verbe 'apprendre'.",
        },
        {
          word: 'La journée',
          partOfSpeech: 'nom (fém.)',
          meaningEn: 'The day (duration/course of the day)',
          meaningTa: 'நாள் / பொழுது (Naal)',
          pronunciation: '/ʒuʁ.ne/',
          exampleSentence: 'Passez une très bonne journée !',
          exampleTranslationEn: 'Have a wonderful day!',
          exampleTranslationTa: 'ஒரு இனிய நாளாக அமையட்டும்!',
          practicePrompt: 'Comment s\'est passée votre journée aujourd\'hui ?',
        },
      ],
      grammar: [
        {
          topic: 'Les articles définis et indéfinis (le, la, les / un, une, des)',
          ruleExplanationEn: 'Every French noun has a gender (masculine or feminine). Articles must agree in gender and number.',
          ruleExplanationTa: 'பிரெஞ்சு பெயர்ச்சொற்கள் ஆண்பால் அல்லது பெண்பால் சார்ந்தது. Articles பெயர்ச்சொல்லுடன் பொருந்த வேண்டும்.',
          whenToUse: 'Introducing specific or general objects and people.',
          formula: 'Masculin: le / un | Féminin: la / une | Pluriel: les / des',
          correctExample: 'Le livre est sur la table.',
          incorrectExample: 'La livre est sur le table.',
          mistakeExplanation: '"Livre" is masculine (le livre) and "table" is feminine (la table).',
          practiceQuestion: 'Complétez: "C\'est _______ (un/une) amie française."',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'Voyelles nasales (an, en, in, on) et la liaison',
          description: 'Let air pass through nose and mouth simultaneously without closing lips completely.',
          words: ['Bonjour', 'Enfant', 'Maison', 'Français', 'Bien'],
          repeatSentence: 'Les enfants ont un bon ballon rond.',
        },
      ],
      conversationTopics: ['Se présenter et saluer', 'Les loisirs préférés', 'Commander dans une boulangerie'],
      assessmentMilestone: {
        title: 'DELF A1 Évaluation Orale',
        passingScorePct: 75,
        tasks: ['Présentez-vous en 3 phrases', 'Demandez le prix d\'un article'],
      },
    },
  },

  // ============================================================================
  // 4. SPANISH (CEFR Framework: A1 - C2)
  // ============================================================================
  es: {
    A1: {
      language: 'es',
      framework: 'CEFR',
      level: 'A1',
      description: 'DELE A1 Español Inicial — Expresiones cotidianas y frases sencillas.',
      vocabulary: [
        {
          word: 'Aprender',
          partOfSpeech: 'verbo',
          meaningEn: 'To learn',
          meaningTa: 'கற்றல் (Katral)',
          pronunciation: '/a.pɾenˈdeɾ/',
          exampleSentence: 'Quiero aprender español para viajar.',
          exampleTranslationEn: 'I want to learn Spanish to travel.',
          exampleTranslationTa: 'பயணம் செய்ய நான் ஸ்பானிஷ் கற்க விரும்புகிறேன்.',
          practicePrompt: 'Crea una frase sencilla usando el verbo "aprender".',
        },
        {
          word: 'La palabra',
          partOfSpeech: 'sustantivo (fem.)',
          meaningEn: 'The word',
          meaningTa: 'வார்த்தை (Vaarthai)',
          pronunciation: '/paˈla.βɾa/',
          exampleSentence: 'Esta palabra es muy fácil de pronunciar.',
          exampleTranslationEn: 'This word is very easy to pronounce.',
          exampleTranslationTa: 'இந்த வார்த்தையை உச்சரிப்பது மிகவும் எளிது.',
          practicePrompt: '¿Cuál es tu palabra favorita en español?',
        },
      ],
      grammar: [
        {
          topic: 'Ser vs Estar (The two verbs for "to be")',
          ruleExplanationEn: 'Use "Ser" for permanent traits, identity, and origin. Use "Estar" for temporary states, emotions, and locations.',
          ruleExplanationTa: 'நிரந்தர குணம், அடையாளம், பிறப்பிடத்திற்கு "Ser"; தற்காலிக நிலை, மனநிலை, இருப்பிடத்திற்கு "Estar" பயன்படும்.',
          whenToUse: 'Identity/origin (Ser) vs Feelings/locations (Estar).',
          formula: 'Ser: soy, eres, es | Estar: estoy, estás, está',
          correctExample: 'Yo soy estudiante y estoy feliz hoy.',
          incorrectExample: 'Yo estoy estudiante y soy feliz hoy.',
          mistakeExplanation: 'Being a student is identity (Soy estudiante); feeling happy today is a state (Estoy feliz).',
          practiceQuestion: 'Completa: "Madrid _______ en España, y yo _______ muy cansado hoy."',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'La "rr" fuerte y la "j" española',
          description: 'Vibrate the tip of the tongue against the alveolar ridge for "rr".',
          words: ['Perro', 'Carro', 'Rápido', 'Jardín', 'Gente'],
          repeatSentence: 'El perro corre rápido por el parque.',
        },
      ],
      conversationTopics: ['Presentaciones personales', 'En el restaurante', 'La familia y amigos'],
      assessmentMilestone: {
        title: 'DELE A1 Competencia Oral',
        passingScorePct: 75,
        tasks: ['Preséntate en español', 'Describe tu comida favorita'],
      },
    },
  },

  // ============================================================================
  // 5. JAPANESE (JLPT Framework: N5 - N1 + Dedicated Spoken Assessment)
  // ============================================================================
  ja: {
    N5: {
      language: 'ja',
      framework: 'JLPT',
      level: 'N5',
      description: 'JLPT N5 Beginner Japanese — Basic Hiragana/Katakana, N5 Kanji, and fundamental particles.',
      vocabulary: [
        {
          word: '勉強 (べんきょう - benkyou)',
          partOfSpeech: 'noun / suru-verb',
          meaningEn: 'Study / learning',
          meaningTa: 'படிப்பு / கற்றல் (Padippu / Katral)',
          pronunciation: '/beŋ.kʲoː/',
          exampleSentence: '毎日日本語を勉強します。 (Mainichi nihongo o benkyou shimasu.)',
          exampleTranslationEn: 'I study Japanese every day.',
          exampleTranslationTa: 'நான் தினமும் ஜப்பானிய மொழியைப் படிக்கிறேன்.',
          practicePrompt: '「勉強」を使って文を作ってみてください。(Make a sentence with benkyou).',
        },
        {
          word: '言葉 (ことば - kotoba)',
          partOfSpeech: 'noun',
          meaningEn: 'Word / language',
          meaningTa: 'வார்த்தை / மொழி (Vaarthai / Mozhi)',
          pronunciation: '/ko.to.ba/',
          exampleSentence: '新しい言葉を覚えました。 (Atarashii kotoba o oboemashita.)',
          exampleTranslationEn: 'I memorized new words.',
          exampleTranslationTa: 'நான் புதிய வார்த்தைகளை மனனம் செய்தேன்.',
          practicePrompt: '最近覚えた日本語の言葉は何ですか？(What Japanese word did you learn recently?)',
        },
      ],
      grammar: [
        {
          topic: 'Basic Particles: は (wa), を (o), に (ni), で (de)',
          ruleExplanationEn: 'Particles mark the grammatical role of nouns. "は" marks topic, "を" marks direct object, "で" marks location of action.',
          ruleExplanationTa: 'ஜப்பானிய மொழியில் வாக்கிய உறுப்புகளை இணைக்க particles பயன்படும். は (தலைப்பு), を (பொருள்), で (இடம்).',
          whenToUse: 'Constructing subject-object-verb sentences.',
          formula: '[Topic] は [Object] を [Verb] ます',
          correctExample: '私は図書館で本を読みます。 (Watashi wa toshokan de hon o yomimasu.)',
          incorrectExample: '私は本でに読みます。',
          mistakeExplanation: 'Use "を" for the object being read (hon o) and "で" for where the action happens (toshokan de).',
          practiceQuestion: '正しい助詞を入れてください: 「私 _______ 毎朝パン _______ 食べます。」',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'Pitch Accent & Double Consonants (促音 - っ / sokuon)',
          description: 'Pause for one beat on double consonants (e.g. kitte vs kite). Keep vowel sounds pure.',
          words: ['ちょっと (chotto)', '切手 (kitte)', '学校 (gakkou)', 'いっしょに (isshoni)'],
          repeatSentence: '学校でちょっと待ってください。 (Gakkou de chotto matte kudasai.)',
        },
      ],
      conversationTopics: ['自己紹介 (Self introduction)', 'レストランで注文 (Ordering at a restaurant)', '毎日のスケジュール (Daily routine)'],
      assessmentMilestone: {
        title: 'JLPT N5 Spoken Competency Milestone (Practical Oral Evaluation)',
        passingScorePct: 75,
        tasks: ['自己紹介を3文で言ってください (Introduce yourself in 3 sentences)', '今日の予定を話してください (Describe today\'s plans)'],
      },
    },
  },

  // ============================================================================
  // 6. KOREAN (TOPIK Framework: Level 1 - Level 6 + Dedicated Spoken Assessment)
  // ============================================================================
  ko: {
    'Level 1': {
      language: 'ko',
      framework: 'TOPIK',
      level: 'Level 1',
      description: 'TOPIK I Level 1 Beginner Korean — Hangul alphabet, survival expressions, and basic polite style (-아요/어요).',
      vocabulary: [
        {
          word: '공부하다 (gongbuhada)',
          partOfSpeech: 'verb',
          meaningEn: 'To study / learn',
          meaningTa: 'படித்தல் (Padithal)',
          pronunciation: '/koŋ.bu.ɦa.da/',
          exampleSentence: '저는 매일 한국어를 공부해요. (Jeoneun maeil hangugeo-reul gongbuhaeyo.)',
          exampleTranslationEn: 'I study Korean every day.',
          exampleTranslationTa: 'நான் தினமும் கொரிய மொழியைப் படிக்கிறேன்.',
          practicePrompt: "'공부해요'를 사용해서 한 문장을 말해보세요. (Make a sentence with gongbuhaeyo).",
        },
        {
          word: '단어 (daneo)',
          partOfSpeech: 'noun',
          meaningEn: 'Word / vocabulary',
          meaningTa: 'வார்த்தை (Vaarthai)',
          pronunciation: '/ta.nʌ/',
          exampleSentence: '새로운 단어를 배워요. (Saeroun daneo-reul baewoyo.)',
          exampleTranslationEn: 'I learn new words.',
          exampleTranslationTa: 'நான் புதிய வார்த்தைகளைக் கற்கிறேன்.',
          practicePrompt: '오늘 배운 한국어 단어는 무엇인가요? (What Korean word did you learn today?)',
        },
      ],
      grammar: [
        {
          topic: 'Polite Informal Ending: -아요/어요 (-ayo/eoyo)',
          ruleExplanationEn: 'Korean verbs conjugate in the polite conversational style based on the last vowel of the verb stem. Use -아요 if the vowel is ㅏ or ㅗ; otherwise use -어요.',
          ruleExplanationTa: 'கொரிய மொழியில் மரியாதையான உரையாடலுக்கு -아요 அல்லது -어요 சேர்ப்பார்கள். இறுதி உயிர் எழுத்து ㅏ அல்லது ㅗ எனில் -아요.',
          whenToUse: 'Daily standard polite conversations with teachers, colleagues, and acquaintances.',
          formula: 'Verb stem + -아요 (if stem ends in ㅏ/ㅗ) or -어요 (all other vowels)',
          correctExample: '가다 → 가요 (I go), 먹다 → 먹어요 (I eat).',
          incorrectExample: '가어요 (Incorrect vowel harmony).',
          mistakeExplanation: 'Since 가다 has the bright vowel "ㅏ", it combines into "가요", never "가어요".',
          practiceQuestion: '알맞게 바꾸세요: "보다 (to see/watch) → _______?"',
        },
      ],
      pronunciationDrills: [
        {
          sound: 'Aspirated vs Tense Consonants (ㄱ/ㅋ/ㄲ - k/kh/kk)',
          description: 'Distinguish soft ㄱ (unaspirated), aspirated ㅋ (strong puff of air), and tense ㄲ (tight throat).',
          words: ['가다 (gada)', '카메라 (kamera)', '까치 (kkachi)', '달 (dal)', '탈 (thal)', '딸 (ttal)'],
          repeatSentence: '한국어 발음을 차근차근 따라 해보세요.',
        },
      ],
      conversationTopics: ['자기소개 (Self Introduction)', '식당에서 주문하기 (Ordering food)', '날씨와 하루 일과 (Weather and daily routine)'],
      assessmentMilestone: {
        title: 'TOPIK Level 1 Spoken Competency Milestone (Practical Oral Evaluation)',
        passingScorePct: 75,
        tasks: ['자기소개를 해보세요 (Introduce yourself in Korean)', '좋아하는 음식을 말해보세요 (Talk about your favorite food)'],
      },
    },
  },
};

/**
 * Retrieves the specific curriculum configuration for a language and level.
 * Falls back gracefully to default Level 1 / A1 if an exact level match is not found.
 */
export function getCurriculum(language: string, level: string): LevelCurriculum | null {
  const langKey = (language || 'en').toLowerCase();
  const langCurriculum = CURRICULUM_CATALOG[langKey];
  if (!langCurriculum) return null;

  // Exact level match
  if (langCurriculum[level]) {
    return langCurriculum[level];
  }

  // Fallback to first available level
  const firstLevel = Object.keys(langCurriculum)[0];
  return langCurriculum[firstLevel] || null;
}

