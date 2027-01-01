import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { getLanguageDefinition, SUPPORTED_LANGUAGES } from '../config/languages.ts';
import { evaluateMultiSessionCefr } from './adaptiveLearning.ts';
import type {
  ActivityMode,
  CefrLevel,
  CorrectionLevel,
  CorrectionMode,
  GoalCategory,
  GoalStatus,
  LanguageBundle,
  LanguageProfileRecord,
  LearningGoalRecord,
  LearningMemoryRecord,
  LearningTaskRecord,
  MemoryCategory,
  MistakeCategory,
  MistakeRecord,
  PracticeSessionRecord,
  ProgressStatRecord,
  ReviewItemRecord,
  ReviewItemType,
  ReviewStatus,
  SessionAnalysis,
  SessionMode,
  SkillRecord,
  SkillStatus,
  SpeechPace,
  TaskSkillArea,
  ThemePreference,
  TutorStyle,
  UiLanguage,
  UserProfileRecord,
  VocabularyItemRecord,
  VocabularyMastery,
  VocabularyType,
} from '../types/domain.ts';

function sanitizeId(prefix: string): string {
  const raw = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function clip(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.round(Number.isFinite(val) ? val : min);
  return Math.max(min, Math.min(max, n));
}

function todayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildEmptyBundle(): LanguageBundle {
  return {
    profile: null,
    goals: [],
    sessions: [],
    vocabulary: [],
    mistakes: [],
    grammarSkills: [],
    pronunciationSkills: [],
    tasks: [],
    reviewItems: [],
    memory: [],
    stats: [],
  };
}

export async function ensureUserAndLanguageProfiles(
  userId: string,
  displayName: string,
): Promise<{ userProfile: UserProfileRecord; languageProfiles: Record<string, LanguageProfileRecord> }> {
  const userPath = `users/${userId}`;
  let userProfile: UserProfileRecord;

  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const cleanName = clip(displayName || 'Learner', 100) || 'Learner';
      const initial: UserProfileRecord = {
        userId,
        displayName: cleanName,
        interfaceLanguage: 'ru',
        defaultExplanationLanguage: 'ru',
        activeLanguageCode: 'en',
        themePreference: 'light',
        storeAudioRecordings: false,
        saveTranscripts: true,
        adaptiveCorrectionLevel: 'balanced',
        dailyReminderEnabled: false,
        dailyReminderTime: '19:00',
      };
      await setDoc(userRef, {
        ...initial,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      userProfile = initial;
    } else {
      userProfile = snap.data() as UserProfileRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const languageProfiles: Record<string, LanguageProfileRecord> = {};
  const lpColPath = `users/${userId}/languageProfiles`;

  try {
    const lpQuery = query(
      collection(db, 'users', userId, 'languageProfiles'),
      where('userId', '==', userId),
      limit(20),
    );
    const lpSnap = await getDocs(lpQuery);
    for (const d of lpSnap.docs) {
      const data = d.data() as LanguageProfileRecord;
      languageProfiles[data.languageCode] = data;
    }

    // Ensure every supported language has its own independent profile document.
    for (const lang of SUPPORTED_LANGUAGES) {
      if (!languageProfiles[lang.code]) {
        const initialLp: LanguageProfileRecord = {
          userId,
          languageCode: lang.code,
          variantCode: lang.defaultVariant,
          currentLevel: 'A0',
          targetLevel: 'B1',
          explanationLanguage: userProfile.defaultExplanationLanguage,
          dailyGoalMinutes: 15,
          tutorStyle: 'supportive',
          speechPace: 'slow',
          correctionMode: 'after_turn',
          autoCaptions: true,
          translationHints: true,
          primaryGoalText: '',
          totalMinutes: 0,
          streakDays: 0,
          sessionsCount: 0,
          masteredWordsCount: 0,
        };
        const lpRef = doc(db, 'users', userId, 'languageProfiles', lang.code);
        await setDoc(lpRef, {
          ...initialLp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        languageProfiles[lang.code] = initialLp;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lpColPath);
  }

  return { userProfile, languageProfiles };
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<{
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
  }>,
): Promise<void> {
  const path = `users/${userId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) clean.displayName = clip(patch.displayName, 100) || 'Learner';
  if (patch.interfaceLanguage !== undefined) clean.interfaceLanguage = patch.interfaceLanguage;
  if (patch.defaultExplanationLanguage !== undefined) {
    clean.defaultExplanationLanguage = patch.defaultExplanationLanguage;
  }
  if (patch.activeLanguageCode !== undefined) clean.activeLanguageCode = patch.activeLanguageCode;
  if (patch.themePreference !== undefined) clean.themePreference = patch.themePreference;
  if (patch.storeAudioRecordings !== undefined) clean.storeAudioRecordings = patch.storeAudioRecordings;
  if (patch.saveTranscripts !== undefined) clean.saveTranscripts = patch.saveTranscripts;
  if (patch.adaptiveCorrectionLevel !== undefined) {
    clean.adaptiveCorrectionLevel = patch.adaptiveCorrectionLevel;
  }
  if (patch.dailyReminderEnabled !== undefined) clean.dailyReminderEnabled = patch.dailyReminderEnabled;
  if (patch.dailyReminderTime !== undefined) {
    const trimmed = clip(patch.dailyReminderTime, 5);
    clean.dailyReminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed) ? trimmed : '19:00';
  }

  try {
    await updateDoc(doc(db, 'users', userId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLanguageProfileSettings(
  userId: string,
  languageCode: string,
  patch: Partial<{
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
  }>,
): Promise<void> {
  const path = `users/${userId}/languageProfiles/${languageCode}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.variantCode !== undefined) clean.variantCode = clip(patch.variantCode, 16);
  if (patch.currentLevel !== undefined) clean.currentLevel = patch.currentLevel;
  if (patch.targetLevel !== undefined) clean.targetLevel = patch.targetLevel;
  if (patch.explanationLanguage !== undefined) clean.explanationLanguage = patch.explanationLanguage;
  if (patch.dailyGoalMinutes !== undefined) {
    clean.dailyGoalMinutes = clampInt(patch.dailyGoalMinutes, 5, 180);
  }
  if (patch.tutorStyle !== undefined) clean.tutorStyle = patch.tutorStyle;
  if (patch.speechPace !== undefined) clean.speechPace = patch.speechPace;
  if (patch.correctionMode !== undefined) clean.correctionMode = patch.correctionMode;
  if (patch.autoCaptions !== undefined) clean.autoCaptions = patch.autoCaptions;
  if (patch.translationHints !== undefined) clean.translationHints = patch.translationHints;
  if (patch.primaryGoalText !== undefined) clean.primaryGoalText = clip(patch.primaryGoalText, 280);

  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadLanguageBundle(
  userId: string,
  languageCode: string,
): Promise<LanguageBundle> {
  const basePath = `users/${userId}/languageProfiles/${languageCode}`;
  const makeQuery = (sub: string, maxItems = 50) =>
    query(
      collection(db, 'users', userId, 'languageProfiles', languageCode, sub),
      where('userId', '==', userId),
      limit(maxItems),
    );

  try {
    const [
      profileSnap,
      goalsSnap,
      sessionsSnap,
      vocabSnap,
      mistakesSnap,
      grammarSnap,
      pronunciationSnap,
      tasksSnap,
      reviewSnap,
      memorySnap,
      statsSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'users', userId, 'languageProfiles', languageCode)),
      getDocs(makeQuery('goals', 30)),
      getDocs(makeQuery('sessions', 40)),
      getDocs(makeQuery('vocabulary', 100)),
      getDocs(makeQuery('mistakes', 60)),
      getDocs(makeQuery('grammarSkills', 40)),
      getDocs(makeQuery('pronunciationSkills', 40)),
      getDocs(makeQuery('tasks', 50)),
      getDocs(makeQuery('reviewItems', 60)),
      getDocs(makeQuery('memory', 40)),
      getDocs(makeQuery('stats', 60)),
    ]);

    const mapDocs = <T extends { id: string }>(docs: typeof goalsSnap.docs): T[] =>
      docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);

    return {
      profile: profileSnap.exists() ? (profileSnap.data() as LanguageProfileRecord) : null,
      goals: mapDocs<LearningGoalRecord>(goalsSnap.docs),
      sessions: mapDocs<PracticeSessionRecord>(sessionsSnap.docs),
      vocabulary: mapDocs<VocabularyItemRecord>(vocabSnap.docs),
      mistakes: mapDocs<MistakeRecord>(mistakesSnap.docs),
      grammarSkills: mapDocs<SkillRecord>(grammarSnap.docs),
      pronunciationSkills: mapDocs<SkillRecord>(pronunciationSnap.docs),
      tasks: mapDocs<LearningTaskRecord>(tasksSnap.docs),
      reviewItems: mapDocs<ReviewItemRecord>(reviewSnap.docs),
      memory: mapDocs<LearningMemoryRecord>(memorySnap.docs),
      stats: mapDocs<ProgressStatRecord>(statsSnap.docs).sort((a, b) =>
        b.dateKey.localeCompare(a.dateKey),
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, basePath);
  }
}

export async function addLearningTask(
  userId: string,
  languageCode: string,
  title: string,
  skillArea: TaskSkillArea = 'speaking',
  estimatedMinutes = 10,
): Promise<LearningTaskRecord> {
  const id = sanitizeId('task');
  const path = `users/${userId}/languageProfiles/${languageCode}/tasks/${id}`;
  const item: LearningTaskRecord = {
    id,
    userId,
    languageCode,
    title: clip(title, 160),
    skillArea,
    estimatedMinutes: clampInt(estimatedMinutes, 1, 180),
    completed: false,
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'tasks', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      title: item.title,
      skillArea: item.skillArea,
      estimatedMinutes: item.estimatedMinutes,
      completed: item.completed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleLearningTask(
  userId: string,
  languageCode: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  const path = `users/${userId}/languageProfiles/${languageCode}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'tasks', taskId), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSubcollectionDoc(
  userId: string,
  languageCode: string,
  subcollection:
    | 'goals'
    | 'sessions'
    | 'vocabulary'
    | 'mistakes'
    | 'grammarSkills'
    | 'pronunciationSkills'
    | 'tasks'
    | 'reviewItems'
    | 'memory'
    | 'stats',
  docId: string,
): Promise<void> {
  const path = `users/${userId}/languageProfiles/${languageCode}/${subcollection}/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, subcollection, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addVocabularyItem(
  userId: string,
  languageCode: string,
  input: {
    term: string;
    translation: string;
    pronunciationGuide?: string;
    exampleSentence?: string;
    level: CefrLevel;
    vocabType?: VocabularyType;
  },
): Promise<VocabularyItemRecord> {
  const id = sanitizeId('word');
  const path = `users/${userId}/languageProfiles/${languageCode}/vocabulary/${id}`;
  const item: VocabularyItemRecord = {
    id,
    userId,
    languageCode,
    term: clip(input.term, 120),
    translation: clip(input.translation, 200),
    pronunciationGuide: clip(input.pronunciationGuide ?? '', 120),
    exampleSentence: clip(input.exampleSentence ?? '', 320),
    level: input.level,
    mastery: 'new',
    vocabType: input.vocabType ?? 'passive',
    reviewCount: 0,
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'vocabulary', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      term: item.term,
      translation: item.translation,
      pronunciationGuide: item.pronunciationGuide,
      exampleSentence: item.exampleSentence,
      level: item.level,
      mastery: item.mastery,
      vocabType: item.vocabType,
      reviewCount: item.reviewCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVocabularyType(
  userId: string,
  languageCode: string,
  wordId: string,
  vocabType: VocabularyType,
): Promise<void> {
  const wordPath = `users/${userId}/languageProfiles/${languageCode}/vocabulary/${wordId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'vocabulary', wordId), {
      vocabType,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wordPath);
  }
}

export async function updateVocabularyMastery(
  userId: string,
  languageCode: string,
  wordId: string,
  mastery: VocabularyMastery,
  nextReviewCount: number,
  nextMasteredTotal: number,
): Promise<void> {
  const wordPath = `users/${userId}/languageProfiles/${languageCode}/vocabulary/${wordId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', userId, 'languageProfiles', languageCode, 'vocabulary', wordId), {
      mastery,
      reviewCount: clampInt(nextReviewCount, 0, 100000),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', userId, 'languageProfiles', languageCode), {
      masteredWordsCount: clampInt(nextMasteredTotal, 0, 1000000),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wordPath);
  }
}

export async function addSkillRecord(
  userId: string,
  languageCode: string,
  type: 'grammarSkills' | 'pronunciationSkills',
  input: { title: string; description?: string; level: CefrLevel },
): Promise<SkillRecord> {
  const id = sanitizeId(type === 'grammarSkills' ? 'grm' : 'prn');
  const path = `users/${userId}/languageProfiles/${languageCode}/${type}/${id}`;
  const item: SkillRecord = {
    id,
    userId,
    languageCode,
    title: clip(input.title, 140),
    description: clip(input.description ?? '', 400),
    level: input.level,
    confidencePct: 20,
    status: 'queued',
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, type, id), {
      userId: item.userId,
      languageCode: item.languageCode,
      title: item.title,
      description: item.description,
      level: item.level,
      confidencePct: item.confidencePct,
      status: item.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSkillStatus(
  userId: string,
  languageCode: string,
  type: 'grammarSkills' | 'pronunciationSkills',
  skillId: string,
  status: SkillStatus,
): Promise<number> {
  const confidencePct = status === 'solid' ? 90 : status === 'practicing' ? 55 : 20;
  const path = `users/${userId}/languageProfiles/${languageCode}/${type}/${skillId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, type, skillId), {
      status,
      confidencePct,
      updatedAt: serverTimestamp(),
    });
    return confidencePct;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addReviewItem(
  userId: string,
  languageCode: string,
  input: { prompt: string; answer: string; itemType?: ReviewItemType },
): Promise<ReviewItemRecord> {
  const id = sanitizeId('rev');
  const path = `users/${userId}/languageProfiles/${languageCode}/reviewItems/${id}`;
  const item: ReviewItemRecord = {
    id,
    userId,
    languageCode,
    prompt: clip(input.prompt, 240),
    answer: clip(input.answer, 240),
    itemType: input.itemType ?? 'vocabulary',
    dueLabel: 'Сегодня',
    intervalDays: 1,
    status: 'due',
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'reviewItems', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      prompt: item.prompt,
      answer: item.answer,
      itemType: item.itemType,
      dueLabel: item.dueLabel,
      intervalDays: item.intervalDays,
      status: item.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markReviewItemStatus(
  userId: string,
  languageCode: string,
  itemId: string,
  status: ReviewStatus,
  nextIntervalDays: number,
): Promise<string> {
  const dueLabel = status === 'reviewed' ? `+${nextIntervalDays} дн.` : 'Сегодня';
  const path = `users/${userId}/languageProfiles/${languageCode}/reviewItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'reviewItems', itemId), {
      status,
      intervalDays: clampInt(nextIntervalDays, 0, 3650),
      dueLabel,
      updatedAt: serverTimestamp(),
    });
    return dueLabel;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markReviewItemSm2(
  userId: string,
  languageCode: string,
  itemId: string,
  sm2: {
    nextIntervalDays: number;
    nextEaseFactorX100: number;
    nextRepetitions: number;
    nextDueDateKey: string;
    dueLabel: string;
    status: ReviewStatus;
  },
): Promise<void> {
  const path = `users/${userId}/languageProfiles/${languageCode}/reviewItems/${itemId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'reviewItems', itemId), {
      status: sm2.status,
      intervalDays: clampInt(sm2.nextIntervalDays, 0, 3650),
      easeFactorX100: clampInt(sm2.nextEaseFactorX100, 130, 350),
      repetitions: clampInt(sm2.nextRepetitions, 0, 1000),
      nextDueDateKey: sm2.nextDueDateKey,
      dueLabel: clip(sm2.dueLabel, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addMistakeRecord(
  userId: string,
  languageCode: string,
  input: {
    originalText: string;
    correctedText: string;
    explanation?: string;
    category?: MistakeCategory;
  },
): Promise<MistakeRecord> {
  const id = sanitizeId('mst');
  const path = `users/${userId}/languageProfiles/${languageCode}/mistakes/${id}`;
  const item: MistakeRecord = {
    id,
    userId,
    languageCode,
    originalText: clip(input.originalText, 320),
    correctedText: clip(input.correctedText, 320),
    explanation: clip(input.explanation ?? '', 600),
    category: input.category ?? 'grammar',
    resolved: false,
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'mistakes', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      originalText: item.originalText,
      correctedText: item.correctedText,
      explanation: item.explanation,
      category: item.category,
      resolved: item.resolved,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleMistakeResolved(
  userId: string,
  languageCode: string,
  mistakeId: string,
  resolved: boolean,
): Promise<void> {
  const path = `users/${userId}/languageProfiles/${languageCode}/mistakes/${mistakeId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'mistakes', mistakeId), {
      resolved,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addPlannedSession(
  userId: string,
  languageCode: string,
  input: {
    topic: string;
    levelAtStart: CefrLevel;
    summary: string;
    mode?: SessionMode;
  },
): Promise<PracticeSessionRecord> {
  const id = sanitizeId('ses');
  const path = `users/${userId}/languageProfiles/${languageCode}/sessions/${id}`;
  const item: PracticeSessionRecord = {
    id,
    userId,
    languageCode,
    topic: clip(input.topic, 160),
    levelAtStart: input.levelAtStart,
    mode: input.mode ?? 'gemini_live_voice',
    durationSeconds: 0,
    summary: clip(input.summary, 1000),
    status: 'planned',
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'sessions', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      topic: item.topic,
      levelAtStart: item.levelAtStart,
      mode: item.mode,
      durationSeconds: item.durationSeconds,
      summary: item.summary,
      status: item.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCompletedVoiceSession(
  userId: string,
  languageCode: string,
  input: {
    topic: string;
    levelAtStart: CefrLevel;
    activityMode?: ActivityMode;
    durationSeconds: number;
    summary: string;
    analysisJson?: string;
    existingStats: ProgressStatRecord[];
    profile: LanguageProfileRecord;
  },
): Promise<{
  session: PracticeSessionRecord;
  updatedStat: ProgressStatRecord;
  nextTotalMinutes: number;
  nextSessionsCount: number;
  nextStreak: number;
}> {
  const id = sanitizeId('ses');
  const dateKey = todayDateKey();
  const statId = `day_${dateKey}`;
  const sessionRef = doc(db, 'users', userId, 'languageProfiles', languageCode, 'sessions', id);
  const statRef = doc(db, 'users', userId, 'languageProfiles', languageCode, 'stats', statId);
  const lpRef = doc(db, 'users', userId, 'languageProfiles', languageCode);

  const safeDuration = clampInt(input.durationSeconds, 0, 14400);
  const minutesPracticed = Math.max(1, Math.round(safeDuration / 60));
  let existingDay = input.existingStats.find((s) => s.dateKey === dateKey);
  if (!existingDay && input.existingStats.length === 0) {
    try {
      const snap = await getDoc(statRef);
      if (snap.exists()) {
        existingDay = { id: snap.id, ...(snap.data() as Omit<ProgressStatRecord, 'id'>) };
      }
    } catch {
      // Proceed with create path if read fails
    }
  }

  const session: PracticeSessionRecord = {
    id,
    userId,
    languageCode,
    topic: clip(input.topic || 'Live voice practice', 160),
    levelAtStart: input.levelAtStart,
    mode: 'gemini_live_voice',
    activityMode: input.activityMode ?? 'free_conversation',
    durationSeconds: safeDuration,
    summary: clip(input.summary, 2400),
    ...(input.analysisJson ? { analysisJson: input.analysisJson.slice(0, 12000) } : {}),
    status: 'completed',
  };

  const nextDay: ProgressStatRecord = {
    id: statId,
    userId,
    languageCode,
    dateKey,
    minutesPracticed: clampInt((existingDay?.minutesPracticed ?? 0) + minutesPracticed, 0, 1440),
    wordsReviewed: existingDay?.wordsReviewed ?? 0,
    sessionsCompleted: clampInt((existingDay?.sessionsCompleted ?? 0) + 1, 0, 1000),
    speakingSeconds: clampInt((existingDay?.speakingSeconds ?? 0) + safeDuration, 0, 86400),
    activeWordsCount: existingDay?.activeWordsCount ?? 0,
    errorsLogged: existingDay?.errorsLogged ?? 0,
  };

  const nextTotalMinutes = clampInt(input.profile.totalMinutes + minutesPracticed, 0, 1000000);
  const nextSessionsCount = clampInt(input.profile.sessionsCount + 1, 0, 1000000);
  const nextStreak = existingDay
    ? Math.max(1, input.profile.streakDays)
    : Math.max(1, input.profile.streakDays + 1);

  try {
    const batch = writeBatch(db);
    const sessionDocPayload: Record<string, unknown> = {
      userId: session.userId,
      languageCode: session.languageCode,
      topic: session.topic,
      levelAtStart: session.levelAtStart,
      mode: session.mode,
      activityMode: session.activityMode,
      durationSeconds: session.durationSeconds,
      summary: session.summary,
      status: session.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (session.analysisJson) {
      sessionDocPayload.analysisJson = session.analysisJson;
    }
    batch.set(sessionRef, sessionDocPayload);
    if (existingDay) {
      batch.update(statRef, {
        minutesPracticed: nextDay.minutesPracticed,
        sessionsCompleted: nextDay.sessionsCompleted,
        speakingSeconds: nextDay.speakingSeconds,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(statRef, {
        userId: nextDay.userId,
        languageCode: nextDay.languageCode,
        dateKey: nextDay.dateKey,
        minutesPracticed: nextDay.minutesPracticed,
        wordsReviewed: nextDay.wordsReviewed,
        sessionsCompleted: nextDay.sessionsCompleted,
        speakingSeconds: nextDay.speakingSeconds,
        activeWordsCount: nextDay.activeWordsCount,
        errorsLogged: nextDay.errorsLogged,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(lpRef, {
      totalMinutes: nextTotalMinutes,
      sessionsCount: nextSessionsCount,
      streakDays: nextStreak,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      session,
      updatedStat: nextDay,
      nextTotalMinutes,
      nextSessionsCount,
      nextStreak,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, sessionRef.path);
  }
}

export async function saveSessionAnalysisResults(
  userId: string,
  languageCode: string,
  input: {
    sessionId?: string | null;
    analysis: SessionAnalysis;
    existingVocabulary?: VocabularyItemRecord[];
    existingGrammarSkills?: SkillRecord[];
    existingPronunciationSkills?: SkillRecord[];
    existingMemory?: LearningMemoryRecord[];
    existingSessions?: PracticeSessionRecord[];
    existingStats?: ProgressStatRecord[];
    profile?: LanguageProfileRecord;
  },
): Promise<{
  createdVocab: VocabularyItemRecord[];
  updatedVocab: VocabularyItemRecord[];
  createdMistakes: MistakeRecord[];
  createdReviews: ReviewItemRecord[];
  createdMemory: LearningMemoryRecord[];
  createdTasks: LearningTaskRecord[];
  createdGrammarSkills: SkillRecord[];
  updatedGrammarSkills: SkillRecord[];
  createdPronunciationSkills: SkillRecord[];
  updatedPronunciationSkills: SkillRecord[];
  updatedProfilePatch: Partial<LanguageProfileRecord>;
  updatedStat?: ProgressStatRecord;
  analysisJson: string;
}> {
  const analysisJson = JSON.stringify(input.analysis).slice(0, 11900);
  const basePath = `users/${userId}/languageProfiles/${languageCode}`;
  const createdVocab: VocabularyItemRecord[] = [];
  const updatedVocab: VocabularyItemRecord[] = [];
  const createdMistakes: MistakeRecord[] = [];
  const createdReviews: ReviewItemRecord[] = [];
  const createdMemory: LearningMemoryRecord[] = [];
  const createdTasks: LearningTaskRecord[] = [];
  const createdGrammarSkills: SkillRecord[] = [];
  const updatedGrammarSkills: SkillRecord[] = [];
  const createdPronunciationSkills: SkillRecord[] = [];
  const updatedPronunciationSkills: SkillRecord[] = [];

  try {
    const batch = writeBatch(db);

    if (input.sessionId) {
      const sesRef = doc(
        db,
        'users',
        userId,
        'languageProfiles',
        languageCode,
        'sessions',
        input.sessionId,
      );
      batch.update(sesRef, {
        summary: clip(input.analysis.summary, 2400),
        analysisJson,
        updatedAt: serverTimestamp(),
      });
    }

    // 1. Update existing vocabulary mastery/type in place (deduplicated)
    const vocabByLower = new Map<string, VocabularyItemRecord>();
    for (const w of input.existingVocabulary ?? []) {
      vocabByLower.set(w.term.trim().toLowerCase(), w);
    }
    const updatedVocabIds = new Set<string>();

    for (const upd of input.analysis.vocabularyUpdates ?? []) {
      const key = upd.term.trim().toLowerCase();
      const existingWord = vocabByLower.get(key);
      if (!existingWord || updatedVocabIds.has(existingWord.id)) continue;
      updatedVocabIds.add(existingWord.id);
      const nextReviewCount = clampInt(existingWord.reviewCount + 1, 0, 100000);
      const nextType: VocabularyType =
        existingWord.vocabType === 'active' || upd.vocabType === 'active' ? 'active' : 'passive';
      const nextMastery: VocabularyMastery = upd.suggestedMastery;
      const merged: VocabularyItemRecord = {
        ...existingWord,
        mastery: nextMastery,
        vocabType: nextType,
        reviewCount: nextReviewCount,
      };
      updatedVocab.push(merged);
      vocabByLower.set(key, merged);
      batch.update(
        doc(db, 'users', userId, 'languageProfiles', languageCode, 'vocabulary', existingWord.id),
        {
          mastery: nextMastery,
          vocabType: nextType,
          reviewCount: nextReviewCount,
          updatedAt: serverTimestamp(),
        },
      );
    }

    // 2. Add newly discovered active/passive vocabulary (skipping existing terms)
    const pushVocab = (list: SessionAnalysis['activeVocabulary'], vocabType: VocabularyType) => {
      for (const v of list.slice(0, 6)) {
        const term = clip(v.term, 120);
        const translation = clip(v.translation, 200);
        if (!term || !translation) continue;
        const key = term.toLowerCase();
        if (vocabByLower.has(key)) continue;
        const id = sanitizeId('word');
        const record: VocabularyItemRecord = {
          id,
          userId,
          languageCode,
          term,
          translation,
          pronunciationGuide: clip(v.pronunciationGuide ?? '', 120),
          exampleSentence: clip(v.exampleSentence ?? '', 320),
          level: v.level,
          mastery: vocabType === 'active' ? 'learning' : 'new',
          vocabType,
          reviewCount: vocabType === 'active' ? 1 : 0,
        };
        vocabByLower.set(key, record);
        createdVocab.push(record);
        batch.set(
          doc(db, 'users', userId, 'languageProfiles', languageCode, 'vocabulary', id),
          {
            userId,
            languageCode,
            term: record.term,
            translation: record.translation,
            pronunciationGuide: record.pronunciationGuide,
            exampleSentence: record.exampleSentence,
            level: record.level,
            mastery: record.mastery,
            vocabType: record.vocabType,
            reviewCount: record.reviewCount,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
      }
    };

    pushVocab(input.analysis.activeVocabulary, 'active');
    pushVocab(input.analysis.passiveVocabulary, 'passive');

    // 3. Update or add grammar & pronunciation skills (speaking domain rolls into languageProfile.speakingEstimatePct)
    const skillStatusForPct = (pct: number): SkillStatus =>
      pct >= 80 ? 'solid' : pct >= 40 ? 'practicing' : 'queued';

    const grammarByLower = new Map<string, SkillRecord>();
    for (const s of input.existingGrammarSkills ?? []) {
      grammarByLower.set(s.title.trim().toLowerCase(), s);
    }
    const pronByLower = new Map<string, SkillRecord>();
    for (const s of input.existingPronunciationSkills ?? []) {
      pronByLower.set(s.title.trim().toLowerCase(), s);
    }

    for (const su of (input.analysis.skillUpdates ?? []).slice(0, 5)) {
      if (su.domain === 'speaking') continue;
      const title = clip(su.title, 140);
      if (!title) continue;
      const key = title.toLowerCase();
      const targetCol = su.domain === 'grammar' ? 'grammarSkills' : 'pronunciationSkills';
      const lookup = su.domain === 'grammar' ? grammarByLower : pronByLower;
      const existingSkill = lookup.get(key);
      const nextConfidence = clampInt(su.estimatedConfidencePct, 0, 100);
      const nextStatus = skillStatusForPct(nextConfidence);

      if (existingSkill) {
        // Blend previous estimate with new session observation for smooth progress
        const smoothed = clampInt(Math.round(existingSkill.confidencePct * 0.55 + nextConfidence * 0.45), 0, 100);
        const smoothedStatus = skillStatusForPct(smoothed);
        const updated: SkillRecord = {
          ...existingSkill,
          confidencePct: smoothed,
          status: smoothedStatus,
          description: clip(su.note || existingSkill.description, 400),
        };
        lookup.set(key, updated);
        if (su.domain === 'grammar') updatedGrammarSkills.push(updated);
        else updatedPronunciationSkills.push(updated);
        batch.update(
          doc(db, 'users', userId, 'languageProfiles', languageCode, targetCol, existingSkill.id),
          {
            confidencePct: smoothed,
            status: smoothedStatus,
            description: updated.description,
            updatedAt: serverTimestamp(),
          },
        );
      } else {
        const id = sanitizeId(su.domain === 'grammar' ? 'grm' : 'prn');
        const created: SkillRecord = {
          id,
          userId,
          languageCode,
          title,
          description: clip(su.note ?? '', 400),
          level: input.profile?.currentLevel ?? input.analysis.estimatedLevel,
          confidencePct: nextConfidence,
          status: nextStatus,
        };
        lookup.set(key, created);
        if (su.domain === 'grammar') createdGrammarSkills.push(created);
        else createdPronunciationSkills.push(created);
        batch.set(
          doc(db, 'users', userId, 'languageProfiles', languageCode, targetCol, id),
          {
            userId,
            languageCode,
            title: created.title,
            description: created.description,
            level: created.level,
            confidencePct: created.confidencePct,
            status: created.status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
      }
    }

    // 4. Record verified mistakes
    for (const e of input.analysis.errors.slice(0, 8)) {
      const originalText = clip(e.originalText, 320);
      const correctedText = clip(e.correctedText, 320);
      if (!originalText || !correctedText) continue;
      const id = sanitizeId('mst');
      const record: MistakeRecord = {
        id,
        userId,
        languageCode,
        originalText,
        correctedText,
        explanation: clip(e.explanation ?? '', 600),
        category: e.category,
        resolved: false,
      };
      createdMistakes.push(record);
      batch.set(doc(db, 'users', userId, 'languageProfiles', languageCode, 'mistakes', id), {
        userId,
        languageCode,
        originalText: record.originalText,
        correctedText: record.correctedText,
        explanation: record.explanation,
        category: record.category,
        resolved: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Schedule SM-2 reviews due today
    const todayKey = todayDateKey();
    for (const card of input.analysis.reviewCards.slice(0, 6)) {
      const prompt = clip(card.prompt, 240);
      const answer = clip(card.answer, 240);
      if (!prompt || !answer) continue;
      const id = sanitizeId('rev');
      const record: ReviewItemRecord = {
        id,
        userId,
        languageCode,
        prompt,
        answer,
        itemType: card.itemType,
        dueLabel: 'Today',
        intervalDays: 1,
        easeFactorX100: 250,
        repetitions: 0,
        nextDueDateKey: todayKey,
        status: 'due',
      };
      createdReviews.push(record);
      batch.set(
        doc(db, 'users', userId, 'languageProfiles', languageCode, 'reviewItems', id),
        {
          userId,
          languageCode,
          prompt: record.prompt,
          answer: record.answer,
          itemType: record.itemType,
          dueLabel: record.dueLabel,
          intervalDays: 1,
          easeFactorX100: 250,
          repetitions: 0,
          nextDueDateKey: todayKey,
          status: 'due',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      );
    }

    // 6. Update long-term learner memory (deduplicated)
    const memoryLower = new Set((input.existingMemory ?? []).map((m) => m.note.trim().toLowerCase()));
    for (const note of input.analysis.memoryNotes.slice(0, 3)) {
      const cleanNote = clip(note.note, 400);
      if (!cleanNote || memoryLower.has(cleanNote.toLowerCase())) continue;
      memoryLower.add(cleanNote.toLowerCase());
      const id = sanitizeId('mem');
      const record: LearningMemoryRecord = {
        id,
        userId,
        languageCode,
        note: cleanNote,
        category: note.category,
      };
      createdMemory.push(record);
      batch.set(doc(db, 'users', userId, 'languageProfiles', languageCode, 'memory', id), {
        userId,
        languageCode,
        note: record.note,
        category: record.category,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 7. Persist next adaptive learning objectives into tasks
    for (const obj of (input.analysis.nextObjectives ?? []).slice(0, 3)) {
      const title = clip(obj.title, 160);
      if (!title) continue;
      const id = sanitizeId('task');
      const record: LearningTaskRecord = {
        id,
        userId,
        languageCode,
        title,
        skillArea: obj.skillArea,
        estimatedMinutes: clampInt(obj.estimatedMinutes, 1, 180),
        completed: false,
      };
      createdTasks.push(record);
      batch.set(doc(db, 'users', userId, 'languageProfiles', languageCode, 'tasks', id), {
        userId,
        languageCode,
        title: record.title,
        skillArea: record.skillArea,
        estimatedMinutes: record.estimatedMinutes,
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 8. Recompute multi-session CEFR readiness & skill estimates (NEVER assign CEFR from 1 short session)
    const allVocabAfter = Array.from(vocabByLower.values());
    const masteredTotal = allVocabAfter.filter((w) => w.mastery === 'mastered').length;
    const activeTotal = allVocabAfter.filter((w) => w.vocabType === 'active').length;

    const mergedSessions: PracticeSessionRecord[] = (input.existingSessions ?? []).map((s) =>
      input.sessionId && s.id === input.sessionId
        ? { ...s, summary: clip(input.analysis.summary, 2400), analysisJson }
        : s,
    );
    const readiness = evaluateMultiSessionCefr(
      mergedSessions,
      input.analysis.speakingEstimatePct ?? input.analysis.fluencyScore,
      input.analysis.grammarEstimatePct ?? input.analysis.accuracyScore,
    );

    const updatedProfilePatch: Partial<LanguageProfileRecord> = {
      masteredWordsCount: masteredTotal,
      cefrEvidenceSessions: clampInt(readiness.qualifyingSessions, 0, 100000),
      cefrEvidenceMinutes: clampInt(readiness.totalEvidenceMinutes, 0, 1000000),
      cefrEvidenceWords: clampInt(readiness.totalEvidenceWords, 0, 10000000),
      speakingEstimatePct: clampInt(readiness.speakingEstimatePct, 0, 100),
      grammarEstimatePct: clampInt(readiness.grammarEstimatePct, 0, 100),
    };
    if (readiness.status === 'demonstrated' && readiness.demonstratedLevel) {
      updatedProfilePatch.demonstratedCefrLevel = readiness.demonstratedLevel;
    }

    batch.update(doc(db, 'users', userId, 'languageProfiles', languageCode), {
      ...updatedProfilePatch,
      updatedAt: serverTimestamp(),
    });

    // 9. Update today's progress stat snapshot with active vocab & errors logged
    const statId = `day_${todayKey}`;
    const statRef = doc(db, 'users', userId, 'languageProfiles', languageCode, 'stats', statId);
    let existingDay = (input.existingStats ?? []).find((s) => s.dateKey === todayKey);
    if (!existingDay) {
      const statSnap = await getDoc(statRef);
      if (statSnap.exists()) {
        existingDay = { id: statSnap.id, ...(statSnap.data() as Omit<ProgressStatRecord, 'id'>) };
      }
    }
    const updatedStat: ProgressStatRecord = {
      id: statId,
      userId,
      languageCode,
      dateKey: todayKey,
      minutesPracticed: existingDay?.minutesPracticed ?? 0,
      wordsReviewed: existingDay?.wordsReviewed ?? 0,
      sessionsCompleted: existingDay?.sessionsCompleted ?? 0,
      speakingSeconds: existingDay?.speakingSeconds ?? 0,
      activeWordsCount: clampInt(activeTotal, 0, 100000),
      errorsLogged: clampInt((existingDay?.errorsLogged ?? 0) + createdMistakes.length, 0, 10000),
    };
    if (existingDay) {
      batch.update(statRef, {
        activeWordsCount: updatedStat.activeWordsCount,
        errorsLogged: updatedStat.errorsLogged,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(statRef, {
        userId,
        languageCode,
        dateKey: todayKey,
        minutesPracticed: updatedStat.minutesPracticed,
        wordsReviewed: updatedStat.wordsReviewed,
        sessionsCompleted: updatedStat.sessionsCompleted,
        speakingSeconds: updatedStat.speakingSeconds,
        activeWordsCount: updatedStat.activeWordsCount,
        errorsLogged: updatedStat.errorsLogged,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      createdVocab,
      updatedVocab,
      createdMistakes,
      createdReviews,
      createdMemory,
      createdTasks,
      createdGrammarSkills,
      updatedGrammarSkills,
      createdPronunciationSkills,
      updatedPronunciationSkills,
      updatedProfilePatch,
      updatedStat,
      analysisJson,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function addLearningGoal(
  userId: string,
  languageCode: string,
  title: string,
  category: GoalCategory = 'speaking',
): Promise<LearningGoalRecord> {
  const id = sanitizeId('gol');
  const path = `users/${userId}/languageProfiles/${languageCode}/goals/${id}`;
  const item: LearningGoalRecord = {
    id,
    userId,
    languageCode,
    title: clip(title, 140),
    category,
    status: 'active',
    progressPct: 0,
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'goals', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      title: item.title,
      category: item.category,
      status: item.status,
      progressPct: item.progressPct,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleLearningGoalStatus(
  userId: string,
  languageCode: string,
  goalId: string,
  status: GoalStatus,
): Promise<number> {
  const progressPct = status === 'completed' ? 100 : 30;
  const path = `users/${userId}/languageProfiles/${languageCode}/goals/${goalId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'goals', goalId), {
      status,
      progressPct,
      updatedAt: serverTimestamp(),
    });
    return progressPct;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addMemoryNote(
  userId: string,
  languageCode: string,
  note: string,
  category: MemoryCategory = 'interest',
): Promise<LearningMemoryRecord> {
  const id = sanitizeId('mem');
  const path = `users/${userId}/languageProfiles/${languageCode}/memory/${id}`;
  const item: LearningMemoryRecord = {
    id,
    userId,
    languageCode,
    note: clip(note, 400),
    category,
  };
  try {
    await setDoc(doc(db, 'users', userId, 'languageProfiles', languageCode, 'memory', id), {
      userId: item.userId,
      languageCode: item.languageCode,
      note: item.note,
      category: item.category,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return item;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logPracticeStat(
  userId: string,
  languageCode: string,
  minutesToAdd: number,
  wordsToAdd: number,
  existingStats: ProgressStatRecord[],
  profile: LanguageProfileRecord,
): Promise<{ updatedStat: ProgressStatRecord; nextTotalMinutes: number; nextSessionsCount: number; nextStreak: number }> {
  const dateKey = todayDateKey();
  const statId = `day_${dateKey}`;
  const statRef = doc(db, 'users', userId, 'languageProfiles', languageCode, 'stats', statId);
  let existingDay = existingStats.find((s) => s.dateKey === dateKey);

  const safeMinutes = clampInt(minutesToAdd, 0, 240);
  const safeWords = clampInt(wordsToAdd, 0, 1000);

  try {
    if (!existingDay) {
      const statSnap = await getDoc(statRef);
      if (statSnap.exists()) {
        existingDay = { id: statSnap.id, ...(statSnap.data() as Omit<ProgressStatRecord, 'id'>) };
      }
    }

    const nextDay: ProgressStatRecord = {
      id: statId,
      userId,
      languageCode,
      dateKey,
      minutesPracticed: clampInt((existingDay?.minutesPracticed ?? 0) + safeMinutes, 0, 1440),
      wordsReviewed: clampInt((existingDay?.wordsReviewed ?? 0) + safeWords, 0, 10000),
      sessionsCompleted: clampInt((existingDay?.sessionsCompleted ?? 0) + 1, 0, 1000),
    };

    const nextTotalMinutes = clampInt(profile.totalMinutes + safeMinutes, 0, 1000000);
    const nextSessionsCount = clampInt(profile.sessionsCount + 1, 0, 1000000);
    const nextStreak = existingDay ? Math.max(1, profile.streakDays) : Math.max(1, profile.streakDays + 1);

    const batch = writeBatch(db);
    if (existingDay) {
      batch.update(statRef, {
        minutesPracticed: nextDay.minutesPracticed,
        wordsReviewed: nextDay.wordsReviewed,
        sessionsCompleted: nextDay.sessionsCompleted,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(statRef, {
        userId: nextDay.userId,
        languageCode: nextDay.languageCode,
        dateKey: nextDay.dateKey,
        minutesPracticed: nextDay.minutesPracticed,
        wordsReviewed: nextDay.wordsReviewed,
        sessionsCompleted: nextDay.sessionsCompleted,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'users', userId, 'languageProfiles', languageCode), {
      totalMinutes: nextTotalMinutes,
      sessionsCount: nextSessionsCount,
      streakDays: nextStreak,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { updatedStat: nextDay, nextTotalMinutes, nextSessionsCount, nextStreak };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statRef.path);
  }
}

export async function resetLanguageProfile(
  userId: string,
  languageCode: string,
  explanationLanguage: UiLanguage,
): Promise<LanguageProfileRecord> {
  const lang = getLanguageDefinition(languageCode);
  const subcollections = [
    'goals',
    'sessions',
    'vocabulary',
    'mistakes',
    'grammarSkills',
    'pronunciationSkills',
    'tasks',
    'reviewItems',
    'memory',
    'stats',
  ] as const;

  const basePath = `users/${userId}/languageProfiles/${languageCode}`;
  try {
    const refsToDelete = [];
    for (const sub of subcollections) {
      const snap = await getDocs(
        query(
          collection(db, 'users', userId, 'languageProfiles', languageCode, sub),
          where('userId', '==', userId),
          limit(100),
        ),
      );
      for (const d of snap.docs) {
        refsToDelete.push(d.ref);
      }
    }

    // Commit deletions in safe chunks (Firestore hard limit is 500 writes per batch)
    const CHUNK_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    const fresh: LanguageProfileRecord = {
      userId,
      languageCode: lang.code,
      variantCode: lang.defaultVariant,
      currentLevel: 'A0',
      targetLevel: 'B1',
      explanationLanguage,
      dailyGoalMinutes: 15,
      tutorStyle: 'supportive',
      speechPace: 'slow',
      correctionMode: 'after_turn',
      autoCaptions: true,
      translationHints: true,
      primaryGoalText: '',
      totalMinutes: 0,
      streakDays: 0,
      sessionsCount: 0,
      masteredWordsCount: 0,
    };

    const lpRef = doc(db, 'users', userId, 'languageProfiles', languageCode);
    const lpSnap = await getDoc(lpRef);
    if (lpSnap.exists()) {
      await updateDoc(lpRef, {
        variantCode: fresh.variantCode,
        currentLevel: fresh.currentLevel,
        targetLevel: fresh.targetLevel,
        explanationLanguage: fresh.explanationLanguage,
        dailyGoalMinutes: fresh.dailyGoalMinutes,
        tutorStyle: fresh.tutorStyle,
        speechPace: fresh.speechPace,
        correctionMode: fresh.correctionMode,
        autoCaptions: fresh.autoCaptions,
        translationHints: fresh.translationHints,
        primaryGoalText: fresh.primaryGoalText,
        totalMinutes: fresh.totalMinutes,
        streakDays: fresh.streakDays,
        sessionsCount: fresh.sessionsCount,
        masteredWordsCount: fresh.masteredWordsCount,
        demonstratedCefrLevel: deleteField(),
        cefrEvidenceSessions: 0,
        cefrEvidenceMinutes: 0,
        cefrEvidenceWords: 0,
        speakingEstimatePct: 0,
        grammarEstimatePct: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(lpRef, {
        ...fresh,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}
