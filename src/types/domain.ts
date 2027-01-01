export type UiLanguage = 'ru' | 'en' | 'ro';

export type CefrLevel = 'A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type ThemePreference = 'light' | 'dark' | 'system';

export type CorrectionLevel = 'gentle' | 'balanced' | 'strict';

export type TutorStyle = 'supportive' | 'conversational' | 'structured';

export type SpeechPace = 'slow' | 'natural' | 'brisk';

export type CorrectionMode =
  | 'immersion'
  | 'balanced'
  | 'intensive'
  | 'during_pause'
  | 'after_turn'
  | 'end_of_session';

export type ActivityMode = 'free_conversation' | 'debate' | 'storytelling' | 'simulation';

export type GoalCategory = 'speaking' | 'listening' | 'travel' | 'work' | 'exam' | 'daily';

export type GoalStatus = 'active' | 'completed';

export type SessionMode = 'gemini_live_voice' | 'guided_dialogue' | 'review_drill';

export type SessionStatus = 'planned' | 'active' | 'completed';

export type VocabularyMastery = 'new' | 'learning' | 'mastered';

export type VocabularyType = 'passive' | 'active';

export type MistakeCategory =
  | 'grammar'
  | 'vocabulary'
  | 'pronunciation'
  | 'word_order'
  | 'naturalness';

export type SkillStatus = 'queued' | 'practicing' | 'solid';

export type TaskSkillArea = 'speaking' | 'vocabulary' | 'grammar' | 'pronunciation' | 'review';

export type ReviewItemType =
  | 'vocabulary'
  | 'grammar'
  | 'mistake'
  | 'pronunciation'
  | 'naturalness';

export type ReviewStatus = 'due' | 'scheduled' | 'reviewed';

export type MemoryCategory = 'interest' | 'preference' | 'strength' | 'focus_area';

export type AppTab = 'home' | 'speak' | 'learn' | 'progress' | 'profile';

export type LearnSection = 'vocabulary' | 'grammar' | 'pronunciation' | 'review';

export interface LanguageDefinition {
  code: string;
  defaultVariant: string;
  nativeName: string;
  names: Record<UiLanguage, string>;
  variantLabels: Record<UiLanguage, string>;
  accentHex: string;
  accentLightHex: string;
  description: Record<UiLanguage, string>;
  sampleGreeting: Record<CefrLevel, string>;
  sampleTranslationRu: Record<CefrLevel, string>;
  voicePresetName: string;
  heroImagePath: string;
}

export interface UserProfileRecord {
  userId: string;
  displayName: string;
  interfaceLanguage: UiLanguage;
  defaultExplanationLanguage: UiLanguage;
  activeLanguageCode: string;
  themePreference: ThemePreference;
  storeAudioRecordings: boolean;
  saveTranscripts: boolean;
  adaptiveCorrectionLevel: CorrectionLevel;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LanguageProfileRecord {
  userId: string;
  languageCode: string;
  variantCode: string;
  currentLevel: CefrLevel;
  targetLevel: CefrLevel;
  explanationLanguage: UiLanguage;
  dailyGoalMinutes: number;
  tutorStyle: TutorStyle;
  speechPace: SpeechPace;
  correctionMode: CorrectionMode;
  autoCaptions: boolean;
  translationHints: boolean;
  primaryGoalText: string;
  totalMinutes: number;
  streakDays: number;
  sessionsCount: number;
  masteredWordsCount: number;
  demonstratedCefrLevel?: CefrLevel;
  cefrEvidenceSessions?: number;
  cefrEvidenceMinutes?: number;
  cefrEvidenceWords?: number;
  speakingEstimatePct?: number;
  grammarEstimatePct?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningGoalRecord {
  id: string;
  userId: string;
  languageCode: string;
  title: string;
  category: GoalCategory;
  status: GoalStatus;
  progressPct: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PracticeSessionRecord {
  id: string;
  userId: string;
  languageCode: string;
  topic: string;
  levelAtStart: CefrLevel;
  mode: SessionMode;
  activityMode?: ActivityMode;
  durationSeconds: number;
  summary: string;
  analysisJson?: string;
  status: SessionStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VocabularyItemRecord {
  id: string;
  userId: string;
  languageCode: string;
  term: string;
  translation: string;
  pronunciationGuide: string;
  exampleSentence: string;
  level: CefrLevel;
  mastery: VocabularyMastery;
  vocabType?: VocabularyType;
  reviewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MistakeRecord {
  id: string;
  userId: string;
  languageCode: string;
  originalText: string;
  correctedText: string;
  explanation: string;
  category: MistakeCategory;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SkillRecord {
  id: string;
  userId: string;
  languageCode: string;
  title: string;
  description: string;
  level: CefrLevel;
  confidencePct: number;
  status: SkillStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningTaskRecord {
  id: string;
  userId: string;
  languageCode: string;
  title: string;
  skillArea: TaskSkillArea;
  estimatedMinutes: number;
  completed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewItemRecord {
  id: string;
  userId: string;
  languageCode: string;
  prompt: string;
  answer: string;
  itemType: ReviewItemType;
  dueLabel: string;
  intervalDays: number;
  easeFactorX100?: number;
  repetitions?: number;
  nextDueDateKey?: string;
  status: ReviewStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningMemoryRecord {
  id: string;
  userId: string;
  languageCode: string;
  note: string;
  category: MemoryCategory;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProgressStatRecord {
  id: string;
  userId: string;
  languageCode: string;
  dateKey: string;
  minutesPracticed: number;
  wordsReviewed: number;
  sessionsCompleted: number;
  speakingSeconds?: number;
  activeWordsCount?: number;
  errorsLogged?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LanguageBundle {
  profile: LanguageProfileRecord | null;
  goals: LearningGoalRecord[];
  sessions: PracticeSessionRecord[];
  vocabulary: VocabularyItemRecord[];
  mistakes: MistakeRecord[];
  grammarSkills: SkillRecord[];
  pronunciationSkills: SkillRecord[];
  tasks: LearningTaskRecord[];
  reviewItems: ReviewItemRecord[];
  memory: LearningMemoryRecord[];
  stats: ProgressStatRecord[];
}

export interface PreparedWarmup {
  topicTitle: string;
  scenario: string;
  sessionObjective?: string;
  focusAreas?: string[];
  targetWordsToActivate?: string[];
  starterPhrases: Array<{
    phrase: string;
    translation: string;
    hint: string;
  }>;
}

export interface AnalyzedError {
  originalText: string;
  correctedText: string;
  explanation: string;
  category: MistakeCategory;
  severity: 'minor' | 'moderate' | 'key';
}

export interface AnalyzedVocabItem {
  term: string;
  translation: string;
  pronunciationGuide: string;
  exampleSentence: string;
  level: CefrLevel;
}

export interface VocabularyMasteryUpdate {
  term: string;
  suggestedMastery: VocabularyMastery;
  vocabType: VocabularyType;
  reason: string;
}

export interface SkillEstimateUpdate {
  domain: 'grammar' | 'pronunciation' | 'speaking';
  title: string;
  estimatedConfidencePct: number;
  note: string;
}

export interface NextLearningObjective {
  title: string;
  skillArea: TaskSkillArea;
  estimatedMinutes: number;
}

export interface SessionAnalysis {
  summary: string;
  estimatedLevel: CefrLevel;
  sessionSignalSufficient?: boolean;
  learnerWords?: number;
  userTurns?: number;
  speakingEstimatePct?: number;
  grammarEstimatePct?: number;
  fluencyScore: number;
  accuracyScore: number;
  learnerTalkRatioPct: number;
  avgWordsPerTurn: number;
  strengths: string[];
  nextFocus: string[];
  followUpQuestion: string;
  errors: AnalyzedError[];
  passiveVocabulary: AnalyzedVocabItem[];
  activeVocabulary: AnalyzedVocabItem[];
  vocabularyUpdates?: VocabularyMasteryUpdate[];
  skillUpdates?: SkillEstimateUpdate[];
  nextObjectives?: NextLearningObjective[];
  reviewCards: Array<{
    prompt: string;
    answer: string;
    itemType: ReviewItemType;
  }>;
  memoryNotes: Array<{
    note: string;
    category: MemoryCategory;
  }>;
}

export interface ActiveRecallChallenge {
  id: string;
  sourceTerm: string;
  question: string;
  hint: string;
  expectedAnswer: string;
  acceptableAlternatives: string[];
  itemType: ReviewItemType;
}

export interface ActiveRecallEvaluation {
  isCorrect: boolean;
  isAlternativeAccepted: boolean;
  qualityScore: number; // SM-2 quality 0..5
  feedback: string;
  betterAlternative?: string;
}
