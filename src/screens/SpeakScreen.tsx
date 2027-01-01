import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Hand,
  Languages,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ShieldCheck,
  Sparkles,
  Subtitles,
} from 'lucide-react';
import { getLanguageDefinition } from '../config/languages.ts';
import { getTranslations } from '../i18n/translations.ts';
import { useGeminiLiveSession, type LiveTranscriptItem } from '../hooks/useGeminiLiveSession.ts';
import { SessionAnalysisPanel } from '../components/SessionAnalysisPanel.tsx';
import { buildAdaptivePreSessionPayload } from '../lib/adaptiveLearning.ts';
import type {
  ActivityMode,
  CefrLevel,
  CorrectionMode,
  LanguageBundle,
  LanguageProfileRecord,
  PreparedWarmup,
  SessionAnalysis,
  UiLanguage,
} from '../types/domain.ts';

interface SpeakScreenProps {
  uiLanguage: UiLanguage;
  profile: LanguageProfileRecord;
  bundle: LanguageBundle;
  saveTranscripts: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  onToggleSetting: (patch: {
    autoCaptions?: boolean;
    translationHints?: boolean;
    correctionMode?: CorrectionMode;
  }) => Promise<void>;
  onSavePlannedSession: (topic: string, summary: string) => Promise<void>;
  onSaveCompletedVoiceSession: (payload: {
    languageCode: string;
    topic: string;
    activityMode: ActivityMode;
    durationSeconds: number;
    summary: string;
  }) => Promise<string>;
  onSaveAnalysis: (sessionId: string | null, analysis: SessionAnalysis) => Promise<void>;
}

const IMMERSION_TARGET_PCT: Record<CefrLevel, number> = {
  A0: 15,
  A1: 35,
  A2: 55,
  B1: 75,
  B2: 90,
  C1: 97,
  C2: 100,
};

const ACTIVITY_LABELS: Record<UiLanguage, Record<ActivityMode, string>> = {
  ru: {
    free_conversation: 'Свободный диалог',
    debate: 'Дебаты',
    storytelling: 'История',
    simulation: 'Симуляция',
  },
  en: {
    free_conversation: 'Free chat',
    debate: 'Debate',
    storytelling: 'Storytelling',
    simulation: 'Simulation',
  },
  ro: {
    free_conversation: 'Conversație',
    debate: 'Dezbatere',
    storytelling: 'Povestire',
    simulation: 'Simulare',
  },
};

function normalizeCorrectionMode(raw: CorrectionMode): 'immersion' | 'balanced' | 'intensive' {
  if (raw === 'immersion' || raw === 'end_of_session') return 'immersion';
  if (raw === 'intensive' || raw === 'during_pause') return 'intensive';
  return 'balanced';
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SpeakScreen({
  uiLanguage,
  profile,
  bundle,
  saveTranscripts,
  getIdToken,
  onToggleSetting,
  onSavePlannedSession,
  onSaveCompletedVoiceSession,
  onSaveAnalysis,
}: SpeakScreenProps) {
  const t = getTranslations(uiLanguage);
  const langDef = getLanguageDefinition(profile.languageCode);

  const [activityMode, setActivityMode] = useState<ActivityMode>('free_conversation');
  const [preparing, setPreparing] = useState(false);
  const [warmup, setWarmup] = useState<PreparedWarmup | null>(null);
  const [warmupError, setWarmupError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const [lastCompletedTranscript, setLastCompletedTranscript] = useState<LiveTranscriptItem[]>([]);
  const [lastCompletedDuration, setLastCompletedDuration] = useState<number>(0);
  const [lastSessionId, setLastSessionId] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<SessionAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisSaved, setAnalysisSaved] = useState(false);
  const [savingAnalysis, setSavingAnalysis] = useState(false);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const activeCorrectionMode = normalizeCorrectionMode(profile.correctionMode);
  const targetImmersionPct = IMMERSION_TARGET_PCT[profile.currentLevel] ?? 35;

  const adaptiveContext = useMemo(() => buildAdaptivePreSessionPayload(bundle), [bundle]);
  const adaptiveContextSummary = useMemo(() => {
    const parts: string[] = [];
    if (adaptiveContext.recentMistakes.length > 0) {
      parts.push(
        `Recent mistakes to watch: ${adaptiveContext.recentMistakes
          .slice(0, 3)
          .map((m) => `"${m.originalText}" -> "${m.correctedText}"`)
          .join('; ')}`,
      );
    }
    if (adaptiveContext.weakSkills.length > 0) {
      parts.push(
        `Weak skills: ${adaptiveContext.weakSkills
          .slice(0, 3)
          .map((s) => `${s.title} (${s.confidencePct}%)`)
          .join(', ')}`,
      );
    }
    if (adaptiveContext.targetVocabulary.length > 0) {
      parts.push(
        `Words to recycle: ${adaptiveContext.targetVocabulary
          .slice(0, 5)
          .map((v) => v.term)
          .join(', ')}`,
      );
    }
    if (adaptiveContext.memoryNotes.length > 0) {
      parts.push(`Memory: ${adaptiveContext.memoryNotes.slice(0, 2).join('; ')}`);
    }
    return parts.join('. ').slice(0, 880);
  }, [adaptiveContext]);

  const live = useGeminiLiveSession({
    profile,
    activityMode,
    getIdToken,
    topicTitle: warmup?.topicTitle,
    scenario: warmup?.scenario,
    sessionObjective: warmup?.sessionObjective,
    adaptiveContextSummary: adaptiveContextSummary || undefined,
    onSessionCompleted: async ({
      languageCode: finishedLangCode,
      durationSeconds,
      transcript,
      topicTitle,
      activityMode: finishedActivity,
    }) => {
      const finishedLangDef = getLanguageDefinition(finishedLangCode);
      const isStillSameLang = finishedLangCode === profile.languageCode;
      if (isStillSameLang) {
        setLastCompletedTranscript(transcript);
        setLastCompletedDuration(durationSeconds);
        setAnalysis(null);
        setAnalysisSaved(false);
        setAnalysisError(null);
      }

      const compactSummary = saveTranscripts
        ? transcript
            .slice(-10)
            .map((item) => `${item.role === 'user' ? 'Learner' : 'Coach'}: ${item.text.trim()}`)
            .join('\n')
            .slice(0, 2200)
        : `Completed live voice session (${formatDuration(durationSeconds)}). Transcript saving disabled by privacy setting.`;

      const createdId = await onSaveCompletedVoiceSession({
        languageCode: finishedLangCode,
        topic: topicTitle || `${finishedLangDef.names.en} · ${ACTIVITY_LABELS.en[finishedActivity]}`,
        activityMode: finishedActivity,
        durationSeconds,
        summary: compactSummary,
      });
      if (isStillSameLang) {
        setLastSessionId(createdId);
        setSavedBanner(t.speak.voiceSessionSaved);
      }
    },
  });

  // Clear post-session analysis when switching languages so histories stay strictly isolated.
  useEffect(() => {
    setLastCompletedTranscript([]);
    setLastCompletedDuration(0);
    setLastSessionId(null);
    setAnalysis(null);
    setAnalysisSaved(false);
    setWarmup(null);
  }, [profile.languageCode]);

  useEffect(() => {
    if (profile.autoCaptions && live.transcript.length > 0) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [live.transcript, profile.autoCaptions]);

  // Objective speaking stats computed from actual live transcript.
  const activeMetrics = useMemo(() => {
    const userTurns = live.transcript.filter((m) => m.role === 'user');
    const userWords = userTurns.reduce(
      (sum, m) => sum + m.text.trim().split(/\s+/).filter(Boolean).length,
      0,
    );
    const avg = userTurns.length > 0 ? Math.round((userWords / userTurns.length) * 10) / 10 : 0;
    return { userWords, avg };
  }, [live.transcript]);

  const handlePrepareWarmup = async () => {
    setPreparing(true);
    setWarmupError(null);
    setSavedBanner(null);
    try {
      const token = await getIdToken(false);
      if (!token) {
        setWarmupError(t.speak.errors.auth_error);
        return;
      }
      const res = await fetch('/api/coach/prepare-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          languageCode: profile.languageCode,
          currentLevel: profile.currentLevel,
          targetLevel: profile.targetLevel,
          explanationLanguage: profile.explanationLanguage,
          activityMode,
          primaryGoalText: profile.primaryGoalText || undefined,
          ...adaptiveContext,
        }),
      });
      const data = (await res.json()) as PreparedWarmup & { error?: string };
      if (!res.ok) {
        setWarmupError(data.error || t.speak.statusError);
        return;
      }
      setWarmup(data);
    } catch {
      setWarmupError(t.speak.statusError);
    } finally {
      setPreparing(false);
    }
  };

  const handleAnalyzeTranscript = async () => {
    const sourceTranscript =
      live.isSessionActive && live.transcript.length > 0
        ? live.transcript
        : lastCompletedTranscript;
    if (sourceTranscript.length === 0) return;

    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysisSaved(false);
    try {
      const token = await getIdToken(false);
      if (!token) {
        setAnalysisError(t.speak.errors.auth_error);
        return;
      }
      const res = await fetch('/api/coach/analyze-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          languageCode: profile.languageCode,
          currentLevel: profile.currentLevel,
          targetLevel: profile.targetLevel,
          explanationLanguage: profile.explanationLanguage,
          correctionMode: activeCorrectionMode,
          activityMode,
          durationSeconds: live.isSessionActive ? live.elapsedSeconds : lastCompletedDuration,
          transcript: sourceTranscript.map((m) => ({ role: m.role, text: m.text })),
          existingVocabulary: bundle.vocabulary.slice(0, 30).map((w) => ({
            term: w.term,
            mastery: w.mastery,
            vocabType: w.vocabType === 'active' ? 'active' : 'passive',
          })),
          existingSkills: [
            ...bundle.grammarSkills.slice(0, 10).map((s) => ({
              domain: 'grammar' as const,
              title: s.title,
              confidencePct: s.confidencePct,
            })),
            ...bundle.pronunciationSkills.slice(0, 10).map((s) => ({
              domain: 'pronunciation' as const,
              title: s.title,
              confidencePct: s.confidencePct,
            })),
          ],
          existingMemoryNotes: bundle.memory.slice(0, 10).map((m) => m.note.slice(0, 240)),
        }),
      });
      const data = (await res.json()) as SessionAnalysis & { error?: string };
      if (!res.ok) {
        setAnalysisError(data.error || t.speak.statusError);
        return;
      }
      setAnalysis(data);
    } catch {
      setAnalysisError(t.speak.statusError);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveAnalysisClick = async () => {
    if (!analysis) return;
    setSavingAnalysis(true);
    try {
      await onSaveAnalysis(lastSessionId, analysis);
      setAnalysisSaved(true);
    } finally {
      setSavingAnalysis(false);
    }
  };

  const handleSavePlanned = async () => {
    if (!warmup) return;
    const summary = `${warmup.scenario}\n${warmup.starterPhrases.map((p) => `- ${p.phrase}`).join('\n')}`;
    await onSavePlannedSession(warmup.topicTitle, summary);
    setSavedBanner(t.speak.sessionSaved);
  };

  const connLabel = t.speak.connStates[live.connectionState];
  const micLabel = t.speak.micStates[live.micState];
  const turnLabel = t.speak.turnStates[live.turnState];
  const localizedError = live.errorCode ? t.speak.errors[live.errorCode] : null;
  const activityLabels = ACTIVITY_LABELS[uiLanguage] ?? ACTIVITY_LABELS.ru;

  const canAnalyze =
    !live.isSessionActive && lastCompletedTranscript.some((m) => m.role === 'user');

  const waveScales = [0.38, 0.62, 0.85, 1, 0.78, 0.92, 0.56, 0.74, 0.44];
  const analyzeBtnLabel =
    uiLanguage === 'ru'
      ? 'Разобрать сессию через Gemini'
      : uiLanguage === 'ro'
        ? 'Analizează sesiunea cu Gemini'
        : 'Analyze session with Gemini';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {t.speak.title}
          </h1>
          <p className="text-xs text-[var(--ink-muted)] tabular-nums">
            {langDef.names[uiLanguage]}
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono">{profile.currentLevel}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono">
              {targetImmersionPct}% {langDef.code.toUpperCase()}
            </span>
            {live.isSessionActive && (
              <>
                <span className="mx-2" aria-hidden="true">·</span>
                <span className="font-mono text-[var(--ink)]">
                  {formatDuration(live.elapsedSeconds)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                live.connectionState === 'connected'
                  ? 'bg-emerald-500'
                  : live.connectionState === 'reconnecting' || live.connectionState === 'connecting'
                    ? 'bg-amber-500 animate-pulse'
                    : live.connectionState === 'error'
                      ? 'bg-rose-500'
                      : 'bg-slate-400'
              }`}
              aria-hidden="true"
            />
            <span>
              {t.speak.connectionLabel}:{' '}
              <strong className="font-medium text-[var(--ink)]">{connLabel}</strong>
              {live.connectionState === 'reconnecting' && live.reconnectAttempt > 0
                ? ` (${live.reconnectAttempt})`
                : ''}
            </span>
          </span>
          <span>
            {t.speak.micStatusLabel}:{' '}
            <strong className="font-medium text-[var(--ink)]">{micLabel}</strong>
          </span>
          <span>
            {t.speak.sessionLabel}:{' '}
            <strong className="font-medium text-[var(--ink)]">{turnLabel}</strong>
          </span>
        </div>
      </div>

      {/* Practice Activity Mode & Correction Mode bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--surface-muted)] overflow-x-auto">
          {(['free_conversation', 'debate', 'storytelling', 'simulation'] as ActivityMode[]).map(
            (mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setActivityMode(mode)}
                className={`min-h-[38px] px-3 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  activityMode === mode
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {activityLabels[mode]}
              </button>
            ),
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--surface-muted)] shrink-0">
          {(['immersion', 'balanced', 'intensive'] as const).map((cm) => (
            <button
              key={cm}
              type="button"
              onClick={() => void onToggleSetting({ correctionMode: cm })}
              className={`min-h-[38px] px-3 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                activeCorrectionMode === cm
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {t.profile.correctionModes[cm]}
            </button>
          ))}
        </div>
      </div>

      {/* Pre-session adaptive context summary */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[var(--ink-muted)]">
        <span className="font-medium text-[var(--ink)]">
          {uiLanguage === 'ru'
            ? 'Адаптивный контекст'
            : uiLanguage === 'ro'
              ? 'Context adaptiv'
              : 'Adaptive context'}
        </span>
        <span className="font-mono tabular-nums">
          {uiLanguage === 'ru' ? 'Ошибки' : uiLanguage === 'ro' ? 'Greșeli' : 'Mistakes'}:{' '}
          {adaptiveContext.recentMistakes.length}
        </span>
        <span className="font-mono tabular-nums">
          {uiLanguage === 'ru' ? 'Слабые навыки' : uiLanguage === 'ro' ? 'Abilități slabe' : 'Weak skills'}:{' '}
          {adaptiveContext.weakSkills.length}
        </span>
        <span className="font-mono tabular-nums">
          {uiLanguage === 'ru' ? 'К повторению' : uiLanguage === 'ro' ? 'De repetat' : 'Pending reviews'}:{' '}
          {adaptiveContext.pendingReviews.length}
        </span>
        <span className="font-mono tabular-nums">
          {uiLanguage === 'ru' ? 'Словарь' : uiLanguage === 'ro' ? 'Vocabular' : 'Target words'}:{' '}
          {adaptiveContext.targetVocabulary.length}
        </span>
      </div>

      {live.iosBackgroundPaused && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          {t.speak.iosBgNotice}
        </div>
      )}

      {localizedError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-3 text-sm text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <p className="font-medium">{localizedError}</p>
            {live.errorDetail && live.errorDetail !== localizedError && (
              <p className="text-xs opacity-80 break-words">{live.errorDetail}</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Live Voice Stage */}
        <section className="lg:col-span-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-col items-center justify-between text-center gap-6 min-h-[380px]">
          <div className="space-y-1">
            <p className="text-xs text-[var(--ink-muted)]">
              {t.speak.modelLabel} · {t.speak.voiceLabel}
            </p>
            <p className="font-mono text-sm font-medium text-[var(--ink)]">
              {live.modelName}
              <span className="mx-1.5 text-[var(--ink-muted)]">·</span>
              {live.voiceName || langDef.voicePresetName}
            </p>
          </div>

          <div className="flex flex-col items-center gap-6 w-full">
            <div className="flex items-center justify-center gap-1.5 h-16" aria-hidden="true">
              {waveScales.map((scale, i) => {
                const isLive = live.connectionState === 'connected';
                const dynamicHeight = isLive
                  ? Math.max(
                      10,
                      Math.round(
                        12 +
                          scale *
                            (live.audioLevel > 0.03
                              ? 50 * Math.min(1, live.audioLevel * 1.15)
                              : 10),
                      ),
                    )
                  : Math.round(scale * 22);
                return (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full transition-all duration-100 ${
                      live.turnState === 'ai_speaking' ? 'dark:!bg-slate-100' : ''
                    } ${isLive ? 'opacity-100' : 'opacity-25'}`}
                    style={{
                      height: `${dynamicHeight}px`,
                      backgroundColor:
                        live.turnState === 'ai_speaking' ? '#0F172A' : langDef.accentHex,
                    }}
                  />
                );
              })}
            </div>

            <div className="space-y-1 max-w-xs">
              <p className="text-sm font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                {live.connectionState === 'connecting' || live.connectionState === 'reconnecting' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : live.connectionState === 'connected' ? (
                  <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : null}
                <span>
                  {live.connectionState === 'connected'
                    ? turnLabel
                    : live.connectionState === 'connecting' || live.connectionState === 'reconnecting'
                      ? connLabel
                      : t.speak.micLabel}
                </span>
              </p>
              <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                {live.isSessionActive && activeMetrics.userWords > 0
                  ? `${activeMetrics.userWords} w · ~${activeMetrics.avg} w/turn`
                  : t.speak.phaseNoticeBody}
              </p>
            </div>

            <div className="flex items-center justify-center gap-4">
              {live.isSessionActive && (
                <button
                  type="button"
                  onClick={live.toggleMute}
                  className={`min-h-[56px] min-w-[56px] rounded-full border flex items-center justify-center transition-colors active:scale-95 ${
                    live.isMuted
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                      : 'border-[var(--line)] bg-[var(--canvas)] text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                  aria-label={live.isMuted ? t.speak.unmuteLabel : t.speak.muteLabel}
                  title={live.isMuted ? t.speak.unmuteLabel : t.speak.muteLabel}
                >
                  {live.isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => void live.startSession()}
                className="min-h-[84px] min-w-[84px] rounded-full flex items-center justify-center text-white shadow-lg transition-transform active:scale-95"
                style={{
                  backgroundColor: live.isSessionActive ? '#BE123C' : langDef.accentHex,
                }}
                aria-label={live.isSessionActive ? t.speak.micActiveLabel : t.speak.micLabel}
                title={live.isSessionActive ? t.speak.micActiveLabel : t.speak.micLabel}
              >
                {live.isSessionActive ? (
                  <PhoneOff className="w-8 h-8" />
                ) : live.connectionState === 'connecting' ? (
                  <Loader2 className="w-8 h-8 animate-spin" />
                ) : (
                  <Mic className="w-8 h-8" />
                )}
              </button>

              {live.isSessionActive && (
                <button
                  type="button"
                  disabled={live.turnState !== 'ai_speaking'}
                  onClick={live.interruptAi}
                  className="min-h-[56px] min-w-[56px] rounded-full border border-[var(--line)] bg-[var(--canvas)] flex items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-all active:scale-95 disabled:opacity-35"
                  aria-label={t.speak.interruptLabel}
                  title={t.speak.interruptLabel}
                >
                  <Hand className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          <div className="w-full pt-4 border-t border-[var(--line)] flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{t.speak.privacyAudio}</span>
          </div>
        </section>

        {/* Live Transcript & Warm-up */}
        <section className="lg:col-span-7 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold">{t.speak.transcriptTitle}</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onToggleSetting({ autoCaptions: !profile.autoCaptions })}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    profile.autoCaptions
                      ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'border-[var(--line)] bg-[var(--canvas)] text-[var(--ink-muted)]'
                  }`}
                >
                  <Subtitles className="w-3.5 h-3.5" />
                  <span>
                    {t.speak.captionsTitle}:{' '}
                    {profile.autoCaptions ? t.speak.captionsOn : t.speak.captionsOff}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onToggleSetting({ translationHints: !profile.translationHints })
                  }
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    profile.translationHints
                      ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'border-[var(--line)] bg-[var(--canvas)] text-[var(--ink-muted)]'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>
                    {t.speak.hintsLabel}:{' '}
                    {profile.translationHints ? t.speak.captionsOn : t.speak.captionsOff}
                  </span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-4 min-h-[190px] max-h-[300px] overflow-y-auto space-y-3">
              {!profile.autoCaptions ? (
                <p className="text-sm text-[var(--ink-muted)] py-10 text-center">
                  {t.speak.transcriptHidden}
                </p>
              ) : live.transcript.length === 0 && lastCompletedTranscript.length === 0 ? (
                <div className="py-6 space-y-3">
                  <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
                    {t.speak.transcriptEmpty}
                  </p>
                  <div className="pt-3 border-t border-[var(--line)] space-y-1">
                    <p className="text-xs text-[var(--ink-muted)]">
                      {t.home.previewGreetingLabel} ({profile.currentLevel})
                    </p>
                    <p className="text-base font-medium text-[var(--ink)]">
                      «{langDef.sampleGreeting[profile.currentLevel]}»
                    </p>
                    {profile.translationHints && uiLanguage === 'ru' && (
                      <p className="text-xs text-[var(--ink-muted)]">
                        {langDef.sampleTranslationRu[profile.currentLevel]}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {(live.transcript.length > 0 ? live.transcript : lastCompletedTranscript).map(
                    (item) => {
                      const isUser = item.role === 'user';
                      return (
                        <div
                          key={item.id}
                          className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-[var(--ink-muted)]">
                            <span>{isUser ? t.speak.youLabel : t.speak.coachLabel}</span>
                            {item.interrupted && (
                              <span className="italic opacity-75">· {t.speak.interruptedTag}</span>
                            )}
                          </div>
                          <div
                            className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                              isUser
                                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-br-sm'
                                : 'bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] rounded-bl-sm'
                            } ${item.finalized ? 'opacity-100' : 'opacity-90'}`}
                          >
                            {item.text}
                          </div>
                        </div>
                      );
                    },
                  )}
                  <div ref={transcriptEndRef} />
                </>
              )}
            </div>

            {warmup && (
              <div className="space-y-3 pt-2 border-t border-[var(--line)]">
                <div className="space-y-1.5">
                  <p className="font-display text-sm font-semibold text-[var(--ink)]">
                    {warmup.topicTitle}
                  </p>
                  {warmup.sessionObjective && (
                    <p className="text-xs font-medium text-[var(--ink)] bg-[var(--canvas)] border border-[var(--line)] rounded-xl px-3 py-2 leading-relaxed">
                      <span className="text-[var(--ink-muted)] mr-1.5">
                        {uiLanguage === 'ru'
                          ? 'Цель сессии:'
                          : uiLanguage === 'ro'
                            ? 'Obiectiv:'
                            : 'Objective:'}
                      </span>
                      {warmup.sessionObjective}
                    </p>
                  )}
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    {warmup.scenario}
                  </p>
                  {(warmup.targetWordsToActivate?.length ?? 0) > 0 && (
                    <p className="text-xs text-[var(--ink-muted)]">
                      <strong className="text-[var(--ink)]">
                        {uiLanguage === 'ru'
                          ? 'Слова для активации:'
                          : uiLanguage === 'ro'
                            ? 'Cuvinte de activat:'
                            : 'Words to activate:'}
                      </strong>{' '}
                      {warmup.targetWordsToActivate!.join(', ')}
                    </p>
                  )}
                </div>

                <ul className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                  {warmup.starterPhrases.map((item, idx) => (
                    <li key={idx} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-sm font-medium text-[var(--ink)]">{item.phrase}</p>
                        {profile.translationHints && (
                          <p className="text-xs text-[var(--ink-muted)]">{item.translation}</p>
                        )}
                        <p className="text-xs text-[var(--ink-muted)] opacity-80">{item.hint}</p>
                      </div>
                      {live.connectionState === 'connected' && (
                        <button
                          type="button"
                          onClick={() => live.sendTextTurn(item.phrase)}
                          className="min-h-[36px] px-3 rounded-lg border border-[var(--line)] bg-[var(--canvas)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] whitespace-nowrap shrink-0"
                          title={t.speak.sayPhraseHint}
                        >
                          {t.speak.sendPhraseLabel}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => void handleSavePlanned()}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-4 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors"
                >
                  <BookmarkPlus className="w-4 h-4" />
                  <span>{t.speak.savePlannedSession}</span>
                </button>
              </div>
            )}

            {warmupError && (
              <p className="text-sm text-rose-600 dark:text-rose-400">{warmupError}</p>
            )}
            {analysisError && (
              <p className="text-sm text-rose-600 dark:text-rose-400">{analysisError}</p>
            )}
            {savedBanner && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{savedBanner}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[var(--line)]">
            <button
              type="button"
              disabled={preparing}
              onClick={() => void handlePrepareWarmup()}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{preparing ? t.speak.preparingWarmup : t.speak.prepareWarmup}</span>
            </button>

            {canAnalyze && (
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyzeTranscript()}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--canvas)] text-[var(--ink)] px-5 text-sm font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{analyzeBtnLabel}</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {analysis && (
        <SessionAnalysisPanel
          uiLanguage={uiLanguage}
          analysis={analysis}
          saved={analysisSaved}
          saving={savingAnalysis}
          onSave={handleSaveAnalysisClick}
        />
      )}
    </div>
  );
}
