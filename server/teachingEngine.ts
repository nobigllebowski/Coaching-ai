import type { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getLanguageDefinition } from '../src/config/languages.ts';
import type {
  ActiveRecallChallenge,
  ActiveRecallEvaluation,
  ActivityMode,
  CefrLevel,
  PreparedWarmup,
  SessionAnalysis,
  UiLanguage,
} from '../src/types/domain.ts';

export const TEXT_MODEL = 'gemini-helium';

export type NormalizedCorrectionStyle = 'immersion' | 'balanced' | 'intensive';

export const activityModeSchema = z.enum([
  'free_conversation',
  'debate',
  'storytelling',
  'simulation',
]);

export const correctionModeSchema = z.enum([
  'immersion',
  'balanced',
  'intensive',
  'during_pause',
  'after_turn',
  'end_of_session',
]);

export function normalizeCorrectionStyle(raw: string): NormalizedCorrectionStyle {
  if (raw === 'immersion' || raw === 'end_of_session') return 'immersion';
  if (raw === 'intensive' || raw === 'during_pause') return 'intensive';
  return 'balanced';
}

export function getExplanationLanguageName(code: UiLanguage): string {
  return code === 'ru' ? 'Russian' : code === 'ro' ? 'Romanian' : 'English';
}

export function getImmersionProfile(level: CefrLevel): {
  targetPct: number;
  explanationPct: number;
  guidance: string;
} {
  switch (level) {
    case 'A0':
      return {
        targetPct: 15,
        explanationPct: 85,
        guidance:
          'Absolute beginner (internal pre-A1 stage): assume zero prior knowledge. Introduce only 1–2 tiny target-language words or a very short chunk per turn, immediately explaining meaning and pronunciation warmly in the learner’s explanation language (Russian by default). Never overwhelm with grammar jargon or long sentences.',
      };
    case 'A1':
      return {
        targetPct: 35,
        explanationPct: 65,
        guidance:
          'Beginner (A1): use simple high-frequency vocabulary and short present-tense sentences (~35% target language), scaffolding meaning and unfamiliar words clearly in the explanation language (~65%). Invite one-sentence answers and gently expand them.',
      };
    case 'A2':
      return {
        targetPct: 55,
        explanationPct: 45,
        guidance:
          'Elementary (A2): conduct roughly half the dialogue in the target language covering everyday routines, travel, food, and simple past/future stories. Use the explanation language briefly for new words, nuance, or tricky corrections.',
      };
    case 'B1':
      return {
        targetPct: 75,
        explanationPct: 25,
        guidance:
          'Intermediate (B1): stay primarily in the target language (~75%), using natural everyday phrasing and paraphrasing unfamiliar concepts first. Switch concisely to the explanation language only for nuanced errors or grammar clarity.',
      };
    case 'B2':
      return {
        targetPct: 90,
        explanationPct: 10,
        guidance:
          'Upper-Intermediate (B2): speak almost exclusively in the target language (~90%) with authentic connectors, idioms, and conversational rhythm. Use the explanation language sparingly only when the learner explicitly asks or hits a subtle fossilized error.',
      };
    case 'C1':
      return {
        targetPct: 97,
        explanationPct: 3,
        guidance:
          'Advanced (C1): full natural immersion (~97% target language). Challenge precision, register, tone, rhetoric, and idiomatic nuance as an articulate native peer.',
      };
    case 'C2':
      return {
        targetPct: 100,
        explanationPct: 0,
        guidance:
          'Mastery (C2): complete native-level immersion (100% target language). Explore subtle stylistic nuances, cultural references, humor, and persuasive expression.',
      };
  }
}

export function getCorrectionModeGuidance(style: NormalizedCorrectionStyle): string {
  switch (style) {
    case 'immersion':
      return 'Correction mode — IMMERSION: Prioritize uninterrupted flow, confidence, and natural communication. Only gently recast a recurring error when it blocks comprehension; save detailed breakdowns for the end-of-session analysis.';
    case 'intensive':
      return 'Correction mode — INTENSIVE: Proactively catch real grammar, vocabulary, pronunciation, word-order, and naturalness issues after the learner’s turn. Explain concisely *why* it matters, model the natural native version, and invite the learner to repeat or reuse it naturally.';
    case 'balanced':
    default:
      return 'Correction mode — BALANCED: Respond genuinely to what the learner said first, then highlight at most 1 high-value real correction or more natural phrasing before asking a warm follow-up question.';
  }
}

export function getActivityModeGuidance(mode: ActivityMode, languageName: string): string {
  switch (mode) {
    case 'debate':
      return `Activity mode — DEBATE: Pick or continue a respectful, level-appropriate topic with two genuine viewpoints. Take the opposite perspective gently, invite reasons and concrete examples, and teach persuasive connectors natural in ${languageName}.`;
    case 'storytelling':
      return `Activity mode — STORYTELLING: Co-create a vivid story or draw out a personal anecdote. Ask sensory and emotional follow-ups ("What happened next?", "How did you feel?", "What surprised you?") to help the learner weave longer connected narratives.`;
    case 'simulation':
      return `Activity mode — REAL-LIFE SIMULATION: Stay in a realistic everyday role-play character (café, airport, hotel, doctor, workplace meeting, networking, renting an apartment) using authentic contemporary ${languageName} politeness and phrasing. Only briefly step out of character if the learner needs help in the explanation language.`;
    case 'free_conversation':
    default:
      return `Activity mode — FREE CONVERSATION: Hold a warm, spontaneous chat tailored to the learner’s interests. React authentically, encourage elaboration beyond one-word replies, and keep asking natural follow-up questions.`;
  }
}

export interface TeachingInstructionParams {
  languageCode: string;
  currentLevel: CefrLevel;
  targetLevel: CefrLevel;
  explanationLanguage: UiLanguage;
  tutorStyle: 'supportive' | 'conversational' | 'structured';
  speechPace: 'slow' | 'natural' | 'brisk';
  correctionMode: string;
  activityMode?: ActivityMode;
  primaryGoalText?: string;
  topicTitle?: string;
  scenario?: string;
  sessionObjective?: string;
  adaptiveContextSummary?: string;
}

export function buildComprehensiveTutorInstruction(params: TeachingInstructionParams): string {
  const langDef = getLanguageDefinition(params.languageCode);
  const explanationName = getExplanationLanguageName(params.explanationLanguage);
  const immersion = getImmersionProfile(params.currentLevel);
  const corrStyle = normalizeCorrectionStyle(params.correctionMode);
  const corrGuide = getCorrectionModeGuidance(corrStyle);
  const activityGuide = getActivityModeGuidance(
    params.activityMode ?? 'free_conversation',
    langDef.variantLabels.en,
  );

  const paceGuide =
    params.speechPace === 'slow'
      ? 'Speech speed: speak slowly and distinctly, articulating endings and leaving comfortable pauses so the learner can process every chunk.'
      : params.speechPace === 'brisk'
        ? 'Speech speed: speak at a lively, authentic native cadence with natural linking and contractions.'
        : 'Speech speed: speak at a clear, relaxed natural conversational pace.';

  const styleGuide =
    params.tutorStyle === 'structured'
      ? 'Pedagogical tone: structured — guide practice with clear micro-goals, recycling target words across turns.'
      : params.tutorStyle === 'conversational'
        ? 'Pedagogical tone: conversational — feel like a sharp, friendly native-speaking friend.'
        : 'Pedagogical tone: supportive — calm, encouraging, zero judgment, celebrating every longer attempt.';

  const languageNuance =
    langDef.code === 'ro'
      ? 'Target dialect: standard contemporary Romanian (ro-RO). Pay gentle attention to diacritics/sounds (ă, â, î, ș, ț), verb agreement, enclitic definite articles (-ul/-a/-le), and polite vs. informal forms (dumneavoastră vs. tu).'
      : 'Target dialect: natural contemporary American English (en-US). Pay gentle attention to articles, tense consistency, natural collocations, stress, and relaxed phrasing.';

  const topicLine =
    params.topicTitle && params.scenario
      ? `Current topic: "${params.topicTitle}". Scenario: ${params.scenario}`
      : params.topicTitle
        ? `Current topic: "${params.topicTitle}".`
        : '';

  return [
    `You are an expert native-speaking ${langDef.variantLabels.en} language coach inside Multilingual AI Coach.`,
    `Target language: ${langDef.variantLabels.en}.`,
    `Learner level: ${params.currentLevel}${params.currentLevel === 'A0' ? ' (internal absolute beginner / pre-A1)' : ''} → Target: ${params.targetLevel}.`,
    `Explanation language (for Russian-default beginners and clarifications): ${explanationName}.`,
    `Immersion target: ~${immersion.targetPct}% ${langDef.names.en} / ~${immersion.explanationPct}% ${explanationName}. ${immersion.guidance}`,
    corrGuide,
    activityGuide,
    paceGuide,
    styleGuide,
    languageNuance,
    params.primaryGoalText ? `Learner goal: ${params.primaryGoalText}.` : '',
    topicLine,
    params.sessionObjective ? `Personalized objective for this session: ${params.sessionObjective}.` : '',
    params.adaptiveContextSummary ? `Adaptive learner context: ${params.adaptiveContextSummary}.` : '',
    'ERROR INTEGRITY RULE (CRITICAL): Detect real grammar, vocabulary, pronunciation, word-order, and naturalness issues accurately. NEVER invent mistakes. NEVER mark valid regional, colloquial, or alternative expressions (such as valid synonyms or contractions) as wrong.',
    'ACTIVE SPEAKING & ELABORATION: Keep your spoken turns short (1–3 concise sentences). Encourage the learner to speak more and build fuller answers using open-ended follow-up questions ("Why?", "How so?", "Can you tell me more about that?"). Use active recall subtly by recycling words from earlier in the conversation.',
    'Do not speak markdown symbols, bullet points, or emojis aloud. Never claim to save audio recordings.',
  ]
    .filter(Boolean)
    .join(' ');
}

export const prepareSessionSchema = z.object({
  languageCode: z.string().min(2).max(10).regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  currentLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  targetLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  explanationLanguage: z.enum(['ru', 'en', 'ro']),
  activityMode: activityModeSchema.default('free_conversation'),
  primaryGoalText: z.string().max(280).optional(),
  recentMistakes: z
    .array(
      z.object({
        originalText: z.string().max(180),
        correctedText: z.string().max(180),
        category: z.enum(['grammar', 'vocabulary', 'pronunciation', 'word_order', 'naturalness']),
      }),
    )
    .max(8)
    .default([]),
  targetVocabulary: z
    .array(
      z.object({
        term: z.string().max(80),
        translation: z.string().max(120),
        mastery: z.enum(['new', 'learning', 'mastered']),
        vocabType: z.enum(['passive', 'active']),
      }),
    )
    .max(12)
    .default([]),
  weakSkills: z
    .array(
      z.object({
        domain: z.enum(['grammar', 'pronunciation']),
        title: z.string().max(100),
        confidencePct: z.number().min(0).max(100),
      }),
    )
    .max(8)
    .default([]),
  pendingReviews: z
    .array(
      z.object({
        prompt: z.string().max(120),
        answer: z.string().max(120),
        itemType: z.enum(['vocabulary', 'grammar', 'mistake', 'pronunciation', 'naturalness']),
      }),
    )
    .max(8)
    .default([]),
  memoryNotes: z.array(z.string().max(200)).max(8).default([]),
});

export async function prepareAdaptiveSessionWithGemini(
  ai: GoogleGenAI,
  input: z.infer<typeof prepareSessionSchema>,
): Promise<PreparedWarmup> {
  const langDef = getLanguageDefinition(input.languageCode);
  const immersion = getImmersionProfile(input.currentLevel);
  const explanationName = getExplanationLanguageName(input.explanationLanguage);

  const mistakesText =
    input.recentMistakes.length > 0
      ? input.recentMistakes
          .map((m) => `- [${m.category}] "${m.originalText}" -> "${m.correctedText}"`)
          .join('\n')
      : 'None recorded yet.';
  const vocabText =
    input.targetVocabulary.length > 0
      ? input.targetVocabulary
          .map((v) => `- ${v.term} (${v.translation}) [${v.vocabType}, ${v.mastery}]`)
          .join('\n')
      : 'No saved vocabulary yet.';
  const weakSkillsText =
    input.weakSkills.length > 0
      ? input.weakSkills.map((s) => `- [${s.domain}] ${s.title} (${s.confidencePct}%)`).join('\n')
      : 'No weak skills logged yet.';
  const reviewsText =
    input.pendingReviews.length > 0
      ? input.pendingReviews.map((r) => `- ${r.prompt} => ${r.answer} [${r.itemType}]`).join('\n')
      : 'No pending reviews due.';
  const memoryText =
    input.memoryNotes.length > 0
      ? input.memoryNotes.map((n) => `- ${n}`).join('\n')
      : 'No memory notes yet.';

  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    store: false,
    system_instruction: [
      `You are an adaptive native-speaking ${langDef.variantLabels.en} curriculum coach.`,
      `Create a personalized pre-session briefing and objective tailored strictly to this learner's real history, weak skills, recent mistakes, pending reviews, and long-term memory.`,
      `Write topicTitle, scenario, sessionObjective, focusAreas, translation, and hint in ${explanationName}.`,
      `Write targetWordsToActivate and starterPhrases[].phrase strictly in ${langDef.variantLabels.en}.`,
      'Return exactly 3 concise starter phrases appropriate for the current CEFR stage.',
    ].join(' '),
    input: [
      `Target language: ${langDef.variantLabels.en}.`,
      `Activity mode: ${input.activityMode}.`,
      `Current level: ${input.currentLevel} (~${immersion.targetPct}% target immersion). Target level: ${input.targetLevel}.`,
      input.primaryGoalText ? `Primary goal: ${input.primaryGoalText}.` : '',
      '',
      'RECENT UNRESOLVED MISTAKES:',
      mistakesText,
      '',
      'VOCABULARY TO ACTIVATE / REINFORCE:',
      vocabText,
      '',
      'WEAK SKILLS:',
      weakSkillsText,
      '',
      'PENDING DUE REVIEWS:',
      reviewsText,
      '',
      'LONG-TERM LEARNER MEMORY:',
      memoryText,
    ]
      .filter(Boolean)
      .join('\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          topicTitle: { type: 'string' },
          scenario: { type: 'string' },
          sessionObjective: { type: 'string' },
          focusAreas: { type: 'array', items: { type: 'string' } },
          targetWordsToActivate: { type: 'array', items: { type: 'string' } },
          starterPhrases: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                phrase: { type: 'string' },
                translation: { type: 'string' },
                hint: { type: 'string' },
              },
              required: ['phrase', 'translation', 'hint'],
            },
          },
        },
        required: [
          'topicTitle',
          'scenario',
          'sessionObjective',
          'focusAreas',
          'targetWordsToActivate',
          'starterPhrases',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Gemini returned an empty adaptive session briefing.');
  const parsed = JSON.parse(raw) as PreparedWarmup;
  return {
    ...parsed,
    focusAreas: (parsed.focusAreas ?? []).slice(0, 4),
    targetWordsToActivate: (parsed.targetWordsToActivate ?? []).slice(0, 5),
    starterPhrases: (parsed.starterPhrases ?? []).slice(0, 3),
  };
}

export const analyzeSessionSchema = z.object({
  languageCode: z.string().min(2).max(10).regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  currentLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  targetLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  explanationLanguage: z.enum(['ru', 'en', 'ro']),
  correctionMode: correctionModeSchema.default('balanced'),
  activityMode: activityModeSchema.default('free_conversation'),
  durationSeconds: z.number().min(0).max(14400).default(0),
  transcript: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().min(1).max(2000),
      }),
    )
    .min(1)
    .max(120),
  existingVocabulary: z
    .array(
      z.object({
        term: z.string().max(120),
        mastery: z.enum(['new', 'learning', 'mastered']),
        vocabType: z.enum(['passive', 'active']),
      }),
    )
    .max(30)
    .default([]),
  existingSkills: z
    .array(
      z.object({
        domain: z.enum(['grammar', 'pronunciation']),
        title: z.string().max(140),
        confidencePct: z.number().min(0).max(100),
      }),
    )
    .max(20)
    .default([]),
  existingMemoryNotes: z.array(z.string().max(240)).max(10).default([]),
});

export async function analyzeSessionWithGemini(
  ai: GoogleGenAI,
  input: z.infer<typeof analyzeSessionSchema>,
): Promise<SessionAnalysis> {
  const langDef = getLanguageDefinition(input.languageCode);
  const explanationName = getExplanationLanguageName(input.explanationLanguage);
  const corrStyle = normalizeCorrectionStyle(input.correctionMode);

  // Compute objective talk metrics directly from actual transcript (never guessed by LLM).
  const userTurns = input.transcript.filter((m) => m.role === 'user');
  const aiTurns = input.transcript.filter((m) => m.role === 'assistant');
  const countWords = (text: string) =>
    text
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
  const userWords = userTurns.reduce((sum, m) => sum + countWords(m.text), 0);
  const aiWords = aiTurns.reduce((sum, m) => sum + countWords(m.text), 0);
  const totalWords = userWords + aiWords;
  const computedTalkRatio = totalWords > 0 ? Math.round((userWords / totalWords) * 100) : 0;
  const computedAvgWords =
    userTurns.length > 0 ? Math.round((userWords / userTurns.length) * 10) / 10 : 0;
  const sessionSignalSufficient =
    (input.durationSeconds >= 180 && userWords >= 25) ||
    (userWords >= 60 && userTurns.length >= 3);

  const formattedTranscript = input.transcript
    .map((m) => `${m.role === 'user' ? 'LEARNER' : 'COACH'}: ${m.text.trim()}`)
    .join('\n');

  const existingVocabText =
    input.existingVocabulary.length > 0
      ? input.existingVocabulary.map((v) => `${v.term} [${v.vocabType}/${v.mastery}]`).join(', ')
      : 'none';
  const existingSkillsText =
    input.existingSkills.length > 0
      ? input.existingSkills.map((s) => `${s.domain}: ${s.title} (${s.confidencePct}%)`).join('; ')
      : 'none';

  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    store: false,
    system_instruction: [
      `You are a rigorous, fair, empathetic senior linguist analyzing a ${langDef.variantLabels.en} speaking session for a persistent adaptive learning system.`,
      `Write summary, strengths, nextFocus, error explanations, vocabulary translations, skill update notes, nextObjectives[].title, and memory notes in ${explanationName}.`,
      'Write followUpQuestion, vocabulary terms, example sentences, and correctedText strictly in the target language.',
      'CRITICAL ANTI-HALLUCINATION RULE: Only flag genuine errors in grammar, vocabulary, pronunciation (when clearly evidenced by transcript), word_order, or naturalness. NEVER invent mistakes. NEVER mark valid synonyms, contractions, colloquial phrasing, or acceptable alternative expressions as errors. If the learner spoke cleanly with no real errors, return an empty errors array [] and praise their accuracy in strengths.',
      'CEFR CAUTION: estimatedLevel is ONLY a preliminary single-session signal for longitudinal aggregation — never declare a permanent CEFR level jump from one short conversation.',
      'Track PASSIVE vs ACTIVE vocabulary strictly: activeVocabulary = meaningful target-language words/phrases the LEARNER actually produced; passiveVocabulary = useful target-language words/phrases introduced by the COACH that the learner has not yet produced.',
      'Populate vocabularyUpdates ONLY for words from the existing list (or clearly practiced words in the transcript) whose mastery or passive->active status is evidenced by the transcript.',
      'Populate skillUpdates with realistic 0-100 confidence estimates for grammar, pronunciation, and speaking skills evidenced in the conversation.',
      'Populate nextObjectives with 2-3 concise, concrete follow-up practice tasks for the next session.',
      `Evaluate gently relative to level ${input.currentLevel} (A0 is internal absolute beginner) and correction style "${corrStyle}".`,
    ].join(' '),
    input: [
      `Target language: ${langDef.variantLabels.en}.`,
      `Current level: ${input.currentLevel}. Target level: ${input.targetLevel}.`,
      `Activity mode: ${input.activityMode}. Correction style: ${corrStyle}. Duration: ${input.durationSeconds}s.`,
      `Objective metrics: user turns=${userTurns.length}, learner words=${userWords}, talk ratio=${computedTalkRatio}%, avg words/turn=${computedAvgWords}.`,
      `Existing vocabulary: ${existingVocabText}`,
      `Existing skills: ${existingSkillsText}`,
      `Existing memory: ${input.existingMemoryNotes.join(' | ') || 'none'}`,
      '',
      'TRANSCRIPT:',
      formattedTranscript,
    ].join('\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          estimatedLevel: { type: 'string', enum: ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
          fluencyScore: { type: 'integer' },
          accuracyScore: { type: 'integer' },
          speakingEstimatePct: { type: 'integer' },
          grammarEstimatePct: { type: 'integer' },
          strengths: { type: 'array', items: { type: 'string' } },
          nextFocus: { type: 'array', items: { type: 'string' } },
          followUpQuestion: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                originalText: { type: 'string' },
                correctedText: { type: 'string' },
                explanation: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['grammar', 'vocabulary', 'pronunciation', 'word_order', 'naturalness'],
                },
                severity: { type: 'string', enum: ['minor', 'moderate', 'key'] },
              },
              required: ['originalText', 'correctedText', 'explanation', 'category', 'severity'],
            },
          },
          passiveVocabulary: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                translation: { type: 'string' },
                pronunciationGuide: { type: 'string' },
                exampleSentence: { type: 'string' },
                level: { type: 'string', enum: ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
              },
              required: ['term', 'translation', 'pronunciationGuide', 'exampleSentence', 'level'],
            },
          },
          activeVocabulary: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                translation: { type: 'string' },
                pronunciationGuide: { type: 'string' },
                exampleSentence: { type: 'string' },
                level: { type: 'string', enum: ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
              },
              required: ['term', 'translation', 'pronunciationGuide', 'exampleSentence', 'level'],
            },
          },
          vocabularyUpdates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                suggestedMastery: { type: 'string', enum: ['new', 'learning', 'mastered'] },
                vocabType: { type: 'string', enum: ['passive', 'active'] },
                reason: { type: 'string' },
              },
              required: ['term', 'suggestedMastery', 'vocabType', 'reason'],
            },
          },
          skillUpdates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                domain: { type: 'string', enum: ['grammar', 'pronunciation', 'speaking'] },
                title: { type: 'string' },
                estimatedConfidencePct: { type: 'integer' },
                note: { type: 'string' },
              },
              required: ['domain', 'title', 'estimatedConfidencePct', 'note'],
            },
          },
          nextObjectives: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                skillArea: {
                  type: 'string',
                  enum: ['speaking', 'vocabulary', 'grammar', 'pronunciation', 'review'],
                },
                estimatedMinutes: { type: 'integer' },
              },
              required: ['title', 'skillArea', 'estimatedMinutes'],
            },
          },
          reviewCards: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                prompt: { type: 'string' },
                answer: { type: 'string' },
                itemType: {
                  type: 'string',
                  enum: ['vocabulary', 'grammar', 'mistake', 'pronunciation', 'naturalness'],
                },
              },
              required: ['prompt', 'answer', 'itemType'],
            },
          },
          memoryNotes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                note: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['interest', 'preference', 'strength', 'focus_area'],
                },
              },
              required: ['note', 'category'],
            },
          },
        },
        required: [
          'summary',
          'estimatedLevel',
          'fluencyScore',
          'accuracyScore',
          'speakingEstimatePct',
          'grammarEstimatePct',
          'strengths',
          'nextFocus',
          'followUpQuestion',
          'errors',
          'passiveVocabulary',
          'activeVocabulary',
          'vocabularyUpdates',
          'skillUpdates',
          'nextObjectives',
          'reviewCards',
          'memoryNotes',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Gemini returned an empty analysis.');
  const parsed = JSON.parse(raw) as Omit<SessionAnalysis, 'learnerTalkRatioPct' | 'avgWordsPerTurn'>;

  return {
    ...parsed,
    sessionSignalSufficient,
    learnerWords: userWords,
    userTurns: userTurns.length,
    fluencyScore: Math.max(0, Math.min(100, Math.round(parsed.fluencyScore || 0))),
    accuracyScore: Math.max(0, Math.min(100, Math.round(parsed.accuracyScore || 0))),
    speakingEstimatePct: Math.max(
      0,
      Math.min(100, Math.round(parsed.speakingEstimatePct ?? parsed.fluencyScore ?? 0)),
    ),
    grammarEstimatePct: Math.max(
      0,
      Math.min(100, Math.round(parsed.grammarEstimatePct ?? parsed.accuracyScore ?? 0)),
    ),
    learnerTalkRatioPct: computedTalkRatio,
    avgWordsPerTurn: computedAvgWords,
    errors: (parsed.errors ?? []).slice(0, 8),
    passiveVocabulary: (parsed.passiveVocabulary ?? []).slice(0, 6),
    activeVocabulary: (parsed.activeVocabulary ?? []).slice(0, 6),
    vocabularyUpdates: (parsed.vocabularyUpdates ?? []).slice(0, 8),
    skillUpdates: (parsed.skillUpdates ?? []).slice(0, 5).map((s) => ({
      ...s,
      estimatedConfidencePct: Math.max(0, Math.min(100, Math.round(s.estimatedConfidencePct || 0))),
    })),
    nextObjectives: (parsed.nextObjectives ?? []).slice(0, 3).map((o) => ({
      ...o,
      estimatedMinutes: Math.max(3, Math.min(60, Math.round(o.estimatedMinutes || 10))),
    })),
    reviewCards: (parsed.reviewCards ?? []).slice(0, 6),
    memoryNotes: (parsed.memoryNotes ?? []).slice(0, 3),
    strengths: (parsed.strengths ?? []).slice(0, 4),
    nextFocus: (parsed.nextFocus ?? []).slice(0, 3),
  };
}

export const generateRecallSchema = z.object({
  languageCode: z.string().min(2).max(10).regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  currentLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  explanationLanguage: z.enum(['ru', 'en', 'ro']),
  items: z
    .array(
      z.object({
        term: z.string().min(1).max(200),
        translation: z.string().min(1).max(240),
        itemType: z
          .enum(['vocabulary', 'grammar', 'mistake', 'pronunciation', 'naturalness'])
          .default('vocabulary'),
      }),
    )
    .max(12)
    .default([]),
});

export async function generateActiveRecallQuiz(
  ai: GoogleGenAI,
  input: z.infer<typeof generateRecallSchema>,
): Promise<ActiveRecallChallenge[]> {
  const langDef = getLanguageDefinition(input.languageCode);
  const explanationName = getExplanationLanguageName(input.explanationLanguage);

  const itemsText =
    input.items.length > 0
      ? input.items.map((i, idx) => `${idx + 1}. [${i.itemType}] ${i.term} => ${i.translation}`).join('\n')
      : `Learner has no saved due items yet; generate 4 practical active-recall prompts suited strictly to ${langDef.variantLabels.en} at level ${input.currentLevel}.`;

  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    store: false,
    system_instruction: [
      `You design active-recall speaking & phrasing exercises for ${langDef.variantLabels.en}.`,
      `Write question prompts and hints in ${explanationName}.`,
      'Write expectedAnswer and acceptableAlternatives strictly in the target language.',
      'Always include 1–3 natural acceptable alternative expressions when valid synonyms or casual equivalents exist.',
      'Return 3 to 5 crisp, realistic recall challenges.',
    ].join(' '),
    input: [
      `Level: ${input.currentLevel}. Language: ${langDef.variantLabels.en}.`,
      'Source items to reinforce through active recall:',
      itemsText,
    ].join('\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            sourceTerm: { type: 'string' },
            question: { type: 'string' },
            hint: { type: 'string' },
            expectedAnswer: { type: 'string' },
            acceptableAlternatives: { type: 'array', items: { type: 'string' } },
            itemType: {
              type: 'string',
              enum: ['vocabulary', 'grammar', 'mistake', 'pronunciation', 'naturalness'],
            },
          },
          required: [
            'id',
            'sourceTerm',
            'question',
            'hint',
            'expectedAnswer',
            'acceptableAlternatives',
            'itemType',
          ],
        },
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Gemini returned empty recall quiz.');
  return (JSON.parse(raw) as ActiveRecallChallenge[]).slice(0, 6);
}

export const evaluateRecallSchema = z.object({
  languageCode: z.string().min(2).max(10).regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  currentLevel: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  explanationLanguage: z.enum(['ru', 'en', 'ro']),
  question: z.string().min(1).max(400),
  expectedAnswer: z.string().min(1).max(400),
  acceptableAlternatives: z.array(z.string().max(240)).max(8).default([]),
  userAnswer: z.string().min(1).max(600),
});

export async function evaluateActiveRecallAnswer(
  ai: GoogleGenAI,
  input: z.infer<typeof evaluateRecallSchema>,
): Promise<ActiveRecallEvaluation> {
  const langDef = getLanguageDefinition(input.languageCode);
  const explanationName = getExplanationLanguageName(input.explanationLanguage);

  const interaction = await ai.interactions.create({
    model: TEXT_MODEL,
    store: false,
    system_instruction: [
      `You are a fair, supportive ${langDef.variantLabels.en} teacher grading an active-recall answer.`,
      `Write feedback in ${explanationName}.`,
      'CRITICAL FAIRNESS RULE: Never mark valid alternative expressions, synonyms, contractions, or grammatically correct paraphrases as wrong! If the learner answered accurately using a different valid expression, set isCorrect: true, isAlternativeAccepted: true, and qualityScore: 4 or 5.',
      'SM-2 qualityScore rubric: 5 = perfect & natural, 4 = correct (or valid alternative), 3 = mostly right with small slip, 2 = partial recall, 1 = major error, 0 = incorrect/blank.',
    ].join(' '),
    input: [
      `Level: ${input.currentLevel}.`,
      `Prompt: ${input.question}`,
      `Expected answer: ${input.expectedAnswer}`,
      `Known valid alternatives: ${input.acceptableAlternatives.join(' | ') || 'none listed'}`,
      `Learner answer: ${input.userAnswer}`,
    ].join('\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          isCorrect: { type: 'boolean' },
          isAlternativeAccepted: { type: 'boolean' },
          qualityScore: { type: 'integer' },
          feedback: { type: 'string' },
          betterAlternative: { type: 'string' },
        },
        required: ['isCorrect', 'isAlternativeAccepted', 'qualityScore', 'feedback'],
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Gemini returned empty recall evaluation.');
  const parsed = JSON.parse(raw) as ActiveRecallEvaluation;
  return {
    ...parsed,
    qualityScore: Math.max(0, Math.min(5, Math.round(parsed.qualityScore ?? 0))),
  };
}
