import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, BookOpen, Globe, Home, Mic, User } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { LanguageSelectScreen } from './screens/LanguageSelectScreen.tsx';
import { SpeakScreen } from './screens/SpeakScreen.tsx';
import { LearnScreen } from './screens/LearnScreen.tsx';
import { ProgressScreen } from './screens/ProgressScreen.tsx';
import { ProfileSettingsScreen } from './screens/ProfileSettingsScreen.tsx';
import { getDefaultLanguageCode, getLanguageDefinition } from './config/languages.ts';
import { getTranslations } from './i18n/translations.ts';
import {
  addLearningGoal,
  addLearningTask,
  addMemoryNote,
  addMistakeRecord,
  addPlannedSession,
  addReviewItem,
  addSkillRecord,
  addVocabularyItem,
  buildEmptyBundle,
  deleteSubcollectionDoc,
  ensureUserAndLanguageProfiles,
  loadLanguageBundle,
  logPracticeStat,
  markReviewItemSm2,
  resetLanguageProfile,
  saveCompletedVoiceSession,
  saveSessionAnalysisResults,
  toggleLearningGoalStatus,
  toggleLearningTask,
  toggleMistakeResolved,
  updateLanguageProfileSettings,
  updateSkillStatus,
  updateUserProfile,
  updateVocabularyMastery,
  updateVocabularyType,
} from './lib/firestoreService.ts';
import { computeNextSm2, type Sm2Quality } from './lib/spacedRepetition.ts';
import type {
  AppTab,
  GoalStatus,
  LanguageBundle,
  LanguageProfileRecord,
  MistakeCategory,
  SkillStatus,
  ThemePreference,
  UiLanguage,
  UserProfileRecord,
  VocabularyMastery,
  VocabularyType,
} from './types/domain.ts';

function applyTheme(pref: ThemePreference) {
  const root = document.documentElement;
  const wantsDark =
    pref === 'dark' ||
    (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', wantsDark);
}

function CoachAppShell() {
  const { user, authReady, signingIn, authError, signInWithGoogle, signOut } = useAuth();

  const [uiLanguage, setUiLanguage] = useState<UiLanguage>('ru');
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [langPickerOpen, setLangPickerOpen] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [languageProfiles, setLanguageProfiles] = useState<Record<string, LanguageProfileRecord>>(
    {},
  );
  const [activeLanguageCode, setActiveLanguageCode] = useState<string>('en');
  const [bundle, setBundle] = useState<LanguageBundle>(buildEmptyBundle());
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const uid = user?.uid ?? null;
  const t = getTranslations(uiLanguage);

  // Sync theme preference to <html>
  useEffect(() => {
    applyTheme(userProfile?.themePreference ?? 'light');
  }, [userProfile?.themePreference]);

  // Load user & language profiles on auth
  useEffect(() => {
    if (!authReady || !uid || !user?.emailVerified) {
      setUserProfile(null);
      setLanguageProfiles({});
      setBundle(buildEmptyBundle());
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setDataError(null);

    void (async () => {
      try {
        const res = await ensureUserAndLanguageProfiles(
          uid,
          user?.displayName || user?.email?.split('@')[0] || 'Learner',
        );
        if (cancelled) return;
        const initialLang = getDefaultLanguageCode(res.userProfile.activeLanguageCode);
        setUserProfile(res.userProfile);
        setUiLanguage(res.userProfile.interfaceLanguage);
        setLanguageProfiles(res.languageProfiles);
        setActiveLanguageCode(initialLang);
      } catch (err) {
        if (!cancelled) {
          setDataError(err instanceof Error ? err.message : 'Unable to load profile');
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, user?.emailVerified, user?.displayName, user?.email]);

  const bundleReqIdRef = useRef(0);

  // Load active language's isolated learning bundle
  const refreshBundle = useCallback(
    async (targetLang: string) => {
      if (!uid) return;
      const reqId = ++bundleReqIdRef.current;
      setDataLoading(true);
      setDataError(null);
      try {
        const nextBundle = await loadLanguageBundle(uid, targetLang);
        if (reqId !== bundleReqIdRef.current) return;
        setBundle(nextBundle);
        if (nextBundle.profile) {
          setLanguageProfiles((prev) => ({ ...prev, [targetLang]: nextBundle.profile! }));
        }
      } catch (err) {
        if (reqId !== bundleReqIdRef.current) return;
        setDataError(err instanceof Error ? err.message : 'Unable to load language data');
      } finally {
        if (reqId === bundleReqIdRef.current) setDataLoading(false);
      }
    },
    [uid],
  );

  useEffect(() => {
    if (!authReady || !uid || !userProfile) return;
    void refreshBundle(activeLanguageCode);
  }, [authReady, uid, activeLanguageCode, userProfile?.userId, refreshBundle]);

  const handleSelectLanguage = async (code: string) => {
    setLangPickerOpen(false);
    if (code === activeLanguageCode) return;
    setActiveLanguageCode(code);
    if (uid && userProfile) {
      try {
        await updateUserProfile(uid, { activeLanguageCode: code });
        setUserProfile((prev) => (prev ? { ...prev, activeLanguageCode: code } : prev));
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to save active language');
      }
    }
  };

  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      if (!user) return null;
      try {
        return await user.getIdToken(forceRefresh);
      } catch {
        return null;
      }
    },
    [user],
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas)] text-[var(--ink-muted)] text-sm">
        {t.common.loading}
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthGate
          uiLanguage={uiLanguage}
          onChangeUiLanguage={setUiLanguage}
          signingIn={signingIn}
          authError={authError}
          onSignIn={() => void signInWithGoogle()}
        />
        <OfflineIndicator uiLanguage={uiLanguage} />
      </>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas)] text-[var(--ink)] p-6">
        <div className="max-w-md w-full rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-6 space-y-4">
          <h1 className="font-display text-xl font-bold">{t.appName}</h1>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
            {uiLanguage === 'ru'
              ? 'Для защиты данных профилей английского и румынского языков требуется подтверждённый email аккаунта Google.'
              : uiLanguage === 'ro'
                ? 'Pentru izolarea sigură a datelor pentru engleză și română este necesar un cont Google cu email verificat.'
                : 'A verified Google email address is required to isolate and protect your English and Romanian learning data.'}
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-[44px] w-full rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium"
          >
            {t.auth.signOut}
          </button>
        </div>
      </div>
    );
  }

  const activeLanguageProfile = languageProfiles[activeLanguageCode];
  const langDef = getLanguageDefinition(activeLanguageCode);
  const currentBundle =
    bundle.profile?.languageCode === activeLanguageCode ? bundle : buildEmptyBundle();

  const navItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'speak', label: t.nav.speak, icon: Mic },
    { id: 'learn', label: t.nav.learn, icon: BookOpen },
    { id: 'progress', label: t.nav.progress, icon: BarChart3 },
    { id: 'profile', label: t.nav.profile, icon: User },
  ];

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      {/* Desktop 3-zone top bar */}
      <header className="hidden md:block sticky top-0 z-30 bg-[var(--surface)]/90 backdrop-blur-md border-b border-[var(--line)]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 text-[var(--ink)]"
          >
            {t.appName}
          </button>

          <nav className="flex items-center gap-6" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'border-[var(--ink)] text-[var(--ink)]'
                      : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setLangPickerOpen(true)}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>
              {langDef.names[uiLanguage]} ·{' '}
              <span className="font-mono">{activeLanguageProfile?.currentLevel ?? 'A0'}</span>
            </span>
          </button>
        </div>
      </header>

      {/* Compact mobile top bar (48px) */}
      <header className="flex md:hidden sticky top-0 z-30 h-12 pt-safe bg-[var(--surface)]/90 backdrop-blur-md border-b border-[var(--line)] px-4 items-center justify-between gap-3">
        <span className="font-display text-sm font-bold tracking-tight truncate">
          {t.appName}
        </span>
        <button
          type="button"
          onClick={() => setLangPickerOpen(true)}
          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-2.5 text-xs font-medium text-[var(--ink)] whitespace-nowrap shrink-0"
        >
          <span>{langDef.code.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{activeLanguageProfile?.currentLevel ?? 'A0'}</span>
        </button>
      </header>

      {/* Main content canvas */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-24 md:pb-12">
        {dataError && (
          <div className="mb-5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-center justify-between gap-4 text-sm text-rose-700 dark:text-rose-300">
            <span className="break-words">{t.common.error}</span>
            <button
              type="button"
              onClick={() => void refreshBundle(activeLanguageCode)}
              className="min-h-[36px] px-3 rounded-lg bg-rose-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        {!userProfile || !activeLanguageProfile ? (
          <div className="py-16 text-center text-sm text-[var(--ink-muted)]">
            {t.common.loading}
          </div>
        ) : dataLoading && activeTab !== 'speak' ? (
          <div className="py-16 text-center text-sm text-[var(--ink-muted)]">
            {t.common.loading}
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeScreen
                uiLanguage={uiLanguage}
                displayName={userProfile.displayName}
                activeLanguageCode={activeLanguageCode}
                languageProfiles={languageProfiles}
                bundle={currentBundle}
                onNavigate={setActiveTab}
                onOpenLanguagePicker={() => setLangPickerOpen(true)}
                onAddTask={async (title) => {
                  const created = await addLearningTask(uid!, activeLanguageCode, title);
                  setBundle((prev) => ({ ...prev, tasks: [created, ...prev.tasks] }));
                }}
                onToggleTask={async (taskId, completed) => {
                  await toggleLearningTask(uid!, activeLanguageCode, taskId, completed);
                  setBundle((prev) => ({
                    ...prev,
                    tasks: prev.tasks.map((tk) => (tk.id === taskId ? { ...tk, completed } : tk)),
                  }));
                }}
                onDeleteTask={async (taskId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'tasks', taskId);
                  setBundle((prev) => ({
                    ...prev,
                    tasks: prev.tasks.filter((tk) => tk.id !== taskId),
                  }));
                }}
              />
            )}

            {activeTab === 'speak' && (
              <SpeakScreen
                uiLanguage={uiLanguage}
                profile={activeLanguageProfile}
                bundle={currentBundle}
                saveTranscripts={userProfile.saveTranscripts}
                getIdToken={getIdToken}
                onToggleSetting={async (patch) => {
                  await updateLanguageProfileSettings(uid!, activeLanguageCode, patch);
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [activeLanguageCode]: { ...prev[activeLanguageCode], ...patch },
                  }));
                }}
                onSavePlannedSession={async (topic, summary) => {
                  const created = await addPlannedSession(uid!, activeLanguageCode, {
                    topic,
                    summary,
                    levelAtStart: activeLanguageProfile.currentLevel,
                  });
                  setBundle((prev) => ({ ...prev, sessions: [created, ...prev.sessions] }));
                }}
                onSaveCompletedVoiceSession={async (payload) => {
                  const targetLang = payload.languageCode || activeLanguageCode;
                  const targetProfile = languageProfiles[targetLang] ?? activeLanguageProfile;
                  const targetStats =
                    bundle.profile?.languageCode === targetLang ? bundle.stats : [];
                  const res = await saveCompletedVoiceSession(uid!, targetLang, {
                    topic: payload.topic,
                    activityMode: payload.activityMode,
                    levelAtStart: targetProfile.currentLevel,
                    durationSeconds: payload.durationSeconds,
                    summary: payload.summary,
                    existingStats: targetStats,
                    profile: targetProfile,
                  });
                  if (targetLang === activeLanguageCode) {
                    setBundle((prev) => {
                      const filteredStats = prev.stats.filter(
                        (s) => s.dateKey !== res.updatedStat.dateKey,
                      );
                      return {
                        ...prev,
                        sessions: [res.session, ...prev.sessions],
                        stats: [res.updatedStat, ...filteredStats].sort((a, b) =>
                          b.dateKey.localeCompare(a.dateKey),
                        ),
                      };
                    });
                  }
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [targetLang]: {
                      ...(prev[targetLang] ?? targetProfile),
                      totalMinutes: res.nextTotalMinutes,
                      sessionsCount: res.nextSessionsCount,
                      streakDays: res.nextStreak,
                    },
                  }));
                  return res.session.id;
                }}
                onSaveAnalysis={async (sessionId, analysis) => {
                  const res = await saveSessionAnalysisResults(uid!, activeLanguageCode, {
                    sessionId,
                    analysis,
                    existingVocabulary: currentBundle.vocabulary,
                    existingGrammarSkills: currentBundle.grammarSkills,
                    existingPronunciationSkills: currentBundle.pronunciationSkills,
                    existingMemory: currentBundle.memory,
                    existingSessions: currentBundle.sessions,
                    existingStats: currentBundle.stats,
                    profile: activeLanguageProfile,
                  });
                  setBundle((prev) => {
                    const vocabUpdatedMap = new Map(res.updatedVocab.map((w) => [w.id, w]));
                    const grmUpdatedMap = new Map(res.updatedGrammarSkills.map((s) => [s.id, s]));
                    const prnUpdatedMap = new Map(res.updatedPronunciationSkills.map((s) => [s.id, s]));
                    const filteredStats = res.updatedStat
                      ? prev.stats.filter((st) => st.dateKey !== res.updatedStat!.dateKey)
                      : prev.stats;
                    const nextStats = res.updatedStat
                      ? [res.updatedStat, ...filteredStats].sort((a, b) =>
                          b.dateKey.localeCompare(a.dateKey),
                        )
                      : prev.stats;
                    return {
                      ...prev,
                      profile: prev.profile
                        ? { ...prev.profile, ...res.updatedProfilePatch }
                        : prev.profile,
                      sessions: sessionId
                        ? prev.sessions.map((s) =>
                            s.id === sessionId
                              ? { ...s, summary: analysis.summary, analysisJson: res.analysisJson }
                              : s,
                          )
                        : prev.sessions,
                      vocabulary: [
                        ...res.createdVocab,
                        ...prev.vocabulary.map((w) => vocabUpdatedMap.get(w.id) ?? w),
                      ],
                      grammarSkills: [
                        ...res.createdGrammarSkills,
                        ...prev.grammarSkills.map((s) => grmUpdatedMap.get(s.id) ?? s),
                      ],
                      pronunciationSkills: [
                        ...res.createdPronunciationSkills,
                        ...prev.pronunciationSkills.map((s) => prnUpdatedMap.get(s.id) ?? s),
                      ],
                      mistakes: [...res.createdMistakes, ...prev.mistakes],
                      reviewItems: [...res.createdReviews, ...prev.reviewItems],
                      memory: [...res.createdMemory, ...prev.memory],
                      tasks: [...res.createdTasks, ...prev.tasks],
                      stats: nextStats,
                    };
                  });
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [activeLanguageCode]: {
                      ...prev[activeLanguageCode],
                      ...res.updatedProfilePatch,
                    },
                  }));
                }}
              />
            )}

            {activeTab === 'learn' && (
              <LearnScreen
                uiLanguage={uiLanguage}
                languageCode={activeLanguageCode}
                currentLevel={activeLanguageProfile.currentLevel}
                explanationLanguage={activeLanguageProfile.explanationLanguage}
                bundle={currentBundle}
                getIdToken={getIdToken}
                onAddWord={async (input) => {
                  const created = await addVocabularyItem(uid!, activeLanguageCode, {
                    ...input,
                    level: activeLanguageProfile.currentLevel,
                  });
                  setBundle((prev) => ({ ...prev, vocabulary: [created, ...prev.vocabulary] }));
                }}
                onCycleWordMastery={async (wordId, next: VocabularyMastery) => {
                  const existing = currentBundle.vocabulary.find((w) => w.id === wordId);
                  if (!existing) return;
                  const nextVocab = currentBundle.vocabulary.map((w) =>
                    w.id === wordId ? { ...w, mastery: next, reviewCount: w.reviewCount + 1 } : w,
                  );
                  const masteredTotal = nextVocab.filter((w) => w.mastery === 'mastered').length;
                  await updateVocabularyMastery(
                    uid!,
                    activeLanguageCode,
                    wordId,
                    next,
                    existing.reviewCount + 1,
                    masteredTotal,
                  );
                  setBundle((prev) => ({ ...prev, vocabulary: nextVocab }));
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [activeLanguageCode]: {
                      ...prev[activeLanguageCode],
                      masteredWordsCount: masteredTotal,
                    },
                  }));
                }}
                onToggleWordType={async (wordId, nextType: VocabularyType) => {
                  await updateVocabularyType(uid!, activeLanguageCode, wordId, nextType);
                  setBundle((prev) => ({
                    ...prev,
                    vocabulary: prev.vocabulary.map((w) =>
                      w.id === wordId ? { ...w, vocabType: nextType } : w,
                    ),
                  }));
                }}
                onDeleteWord={async (wordId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'vocabulary', wordId);
                  setBundle((prev) => ({
                    ...prev,
                    vocabulary: prev.vocabulary.filter((w) => w.id !== wordId),
                  }));
                }}
                onAddSkill={async (type, title, description) => {
                  const created = await addSkillRecord(uid!, activeLanguageCode, type, {
                    title,
                    description,
                    level: activeLanguageProfile.currentLevel,
                  });
                  setBundle((prev) => ({
                    ...prev,
                    [type]: [created, ...prev[type]],
                  }));
                }}
                onUpdateSkillStatus={async (type, skillId, status: SkillStatus) => {
                  const confidencePct = await updateSkillStatus(
                    uid!,
                    activeLanguageCode,
                    type,
                    skillId,
                    status,
                  );
                  setBundle((prev) => ({
                    ...prev,
                    [type]: prev[type].map((s) =>
                      s.id === skillId ? { ...s, status, confidencePct } : s,
                    ),
                  }));
                }}
                onDeleteSkill={async (type, skillId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, type, skillId);
                  setBundle((prev) => ({
                    ...prev,
                    [type]: prev[type].filter((s) => s.id !== skillId),
                  }));
                }}
                onAddReview={async (prompt, answer) => {
                  const created = await addReviewItem(uid!, activeLanguageCode, { prompt, answer });
                  setBundle((prev) => ({ ...prev, reviewItems: [created, ...prev.reviewItems] }));
                }}
                onRateReviewSm2={async (itemId, quality: Sm2Quality) => {
                  const existing = currentBundle.reviewItems.find((i) => i.id === itemId);
                  const sm2 = computeNextSm2({
                    quality,
                    currentIntervalDays: existing?.intervalDays,
                    currentEaseFactorX100: existing?.easeFactorX100,
                    currentRepetitions: existing?.repetitions,
                  });
                  await markReviewItemSm2(uid!, activeLanguageCode, itemId, sm2);
                  setBundle((prev) => ({
                    ...prev,
                    reviewItems: prev.reviewItems.map((i) =>
                      i.id === itemId
                        ? {
                            ...i,
                            status: sm2.status,
                            intervalDays: sm2.nextIntervalDays,
                            easeFactorX100: sm2.nextEaseFactorX100,
                            repetitions: sm2.nextRepetitions,
                            nextDueDateKey: sm2.nextDueDateKey,
                            dueLabel: sm2.dueLabel,
                          }
                        : i,
                    ),
                  }));
                }}
                onDeleteReview={async (itemId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'reviewItems', itemId);
                  setBundle((prev) => ({
                    ...prev,
                    reviewItems: prev.reviewItems.filter((i) => i.id !== itemId),
                  }));
                }}
                onAddMistake={async (input: {
                  originalText: string;
                  correctedText: string;
                  explanation: string;
                  category: MistakeCategory;
                }) => {
                  const created = await addMistakeRecord(uid!, activeLanguageCode, input);
                  setBundle((prev) => ({ ...prev, mistakes: [created, ...prev.mistakes] }));
                }}
                onToggleMistakeResolved={async (mistakeId, resolved) => {
                  await toggleMistakeResolved(uid!, activeLanguageCode, mistakeId, resolved);
                  setBundle((prev) => ({
                    ...prev,
                    mistakes: prev.mistakes.map((m) =>
                      m.id === mistakeId ? { ...m, resolved } : m,
                    ),
                  }));
                }}
                onDeleteMistake={async (mistakeId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'mistakes', mistakeId);
                  setBundle((prev) => ({
                    ...prev,
                    mistakes: prev.mistakes.filter((m) => m.id !== mistakeId),
                  }));
                }}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressScreen
                uiLanguage={uiLanguage}
                activeLanguageCode={activeLanguageCode}
                languageProfiles={languageProfiles}
                bundle={currentBundle}
                onSelectLanguage={handleSelectLanguage}
                onLogPractice={async (minutes, words) => {
                  const res = await logPracticeStat(
                    uid!,
                    activeLanguageCode,
                    minutes,
                    words,
                    currentBundle.stats,
                    activeLanguageProfile,
                  );
                  setBundle((prev) => {
                    const filtered = prev.stats.filter((s) => s.dateKey !== res.updatedStat.dateKey);
                    return {
                      ...prev,
                      stats: [res.updatedStat, ...filtered].sort((a, b) =>
                        b.dateKey.localeCompare(a.dateKey),
                      ),
                    };
                  });
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [activeLanguageCode]: {
                      ...prev[activeLanguageCode],
                      totalMinutes: res.nextTotalMinutes,
                      sessionsCount: res.nextSessionsCount,
                      streakDays: res.nextStreak,
                    },
                  }));
                }}
                onAddGoal={async (title) => {
                  const created = await addLearningGoal(uid!, activeLanguageCode, title);
                  setBundle((prev) => ({ ...prev, goals: [created, ...prev.goals] }));
                }}
                onToggleGoal={async (goalId, status: GoalStatus) => {
                  const progressPct = await toggleLearningGoalStatus(
                    uid!,
                    activeLanguageCode,
                    goalId,
                    status,
                  );
                  setBundle((prev) => ({
                    ...prev,
                    goals: prev.goals.map((g) =>
                      g.id === goalId ? { ...g, status, progressPct } : g,
                    ),
                  }));
                }}
                onDeleteGoal={async (goalId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'goals', goalId);
                  setBundle((prev) => ({
                    ...prev,
                    goals: prev.goals.filter((g) => g.id !== goalId),
                  }));
                }}
                onAddMemory={async (note) => {
                  const created = await addMemoryNote(uid!, activeLanguageCode, note);
                  setBundle((prev) => ({ ...prev, memory: [created, ...prev.memory] }));
                }}
                onDeleteMemory={async (memoryId) => {
                  await deleteSubcollectionDoc(uid!, activeLanguageCode, 'memory', memoryId);
                  setBundle((prev) => ({
                    ...prev,
                    memory: prev.memory.filter((m) => m.id !== memoryId),
                  }));
                }}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileSettingsScreen
                uiLanguage={uiLanguage}
                userEmail={user.email}
                userProfile={userProfile}
                languageProfile={activeLanguageProfile}
                onSaveUserSettings={async (patch) => {
                  await updateUserProfile(uid!, patch);
                  setUserProfile((prev) => (prev ? { ...prev, ...patch } : prev));
                  if (patch.interfaceLanguage) {
                    setUiLanguage(patch.interfaceLanguage);
                  }
                }}
                onSaveLanguageSettings={async (patch) => {
                  await updateLanguageProfileSettings(uid!, activeLanguageCode, patch);
                  setLanguageProfiles((prev) => ({
                    ...prev,
                    [activeLanguageCode]: { ...prev[activeLanguageCode], ...patch },
                  }));
                  setBundle((prev) => ({
                    ...prev,
                    profile: prev.profile ? { ...prev.profile, ...patch } : prev.profile,
                  }));
                }}
                onResetLanguage={async () => {
                  const fresh = await resetLanguageProfile(
                    uid!,
                    activeLanguageCode,
                    userProfile.defaultExplanationLanguage,
                  );
                  setLanguageProfiles((prev) => ({ ...prev, [activeLanguageCode]: fresh }));
                  setBundle({ ...buildEmptyBundle(), profile: fresh });
                }}
                onSignOut={signOut}
              />
            )}
          </>
        )}
      </main>

      {/* Fixed iPhone thumb-zone bottom tab bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--surface)]/92 backdrop-blur-md border-t border-[var(--line)] pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <LanguageSelectScreen
        open={langPickerOpen}
        uiLanguage={uiLanguage}
        activeLanguageCode={activeLanguageCode}
        languageProfiles={languageProfiles}
        onSelect={handleSelectLanguage}
        onClose={() => setLangPickerOpen(false)}
      />

      <OfflineIndicator uiLanguage={uiLanguage} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CoachAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
