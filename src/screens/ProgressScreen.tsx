import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { SessionAnalysisPanel } from '../components/SessionAnalysisPanel.tsx';
import { getLanguageDefinition, SUPPORTED_LANGUAGES } from '../config/languages.ts';
import { getTranslations } from '../i18n/translations.ts';
import {
  buildPeriodProgressReport,
  formatSpeakingDuration,
  type ReportPeriod,
} from '../lib/progressReports.ts';
import type {
  GoalStatus,
  LanguageBundle,
  LanguageProfileRecord,
  SessionAnalysis,
  UiLanguage,
} from '../types/domain.ts';

interface ProgressScreenProps {
  uiLanguage: UiLanguage;
  activeLanguageCode: string;
  languageProfiles: Record<string, LanguageProfileRecord>;
  bundle: LanguageBundle;
  onSelectLanguage: (code: string) => Promise<void>;
  onLogPractice: (minutes: number, wordsReviewed: number) => Promise<void>;
  onAddGoal: (title: string) => Promise<void>;
  onToggleGoal: (goalId: string, status: GoalStatus) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onAddMemory: (note: string) => Promise<void>;
  onDeleteMemory: (memoryId: string) => Promise<void>;
}

export function ProgressScreen({
  uiLanguage,
  activeLanguageCode,
  languageProfiles,
  bundle,
  onSelectLanguage,
  onLogPractice,
  onAddGoal,
  onToggleGoal,
  onDeleteGoal,
  onAddMemory,
  onDeleteMemory,
}: ProgressScreenProps) {
  const t = getTranslations(uiLanguage);
  const langDef = getLanguageDefinition(activeLanguageCode);
  const activeProfile = bundle.profile ?? languageProfiles[activeLanguageCode];

  const [minutesInput, setMinutesInput] = useState('15');
  const [wordsInput, setWordsInput] = useState('5');
  const [goalInput, setGoalInput] = useState('');
  const [memoryInput, setMemoryInput] = useState('');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('weekly');

  const report = useMemo(
    () => buildPeriodProgressReport(bundle, reportPeriod),
    [bundle, reportPeriod],
  );

  const reportLabels =
    uiLanguage === 'ru'
      ? {
          title: 'Отчёты о прогрессе',
          periods: { daily: 'День', weekly: 'Неделя', monthly: 'Месяц' },
          speakingTime: 'Фактическая речь',
          activeVocab: 'Активный словарь',
          sessions: 'Сессий',
          wordsReviewed: 'Повторено слов',
          cefrTitle: 'Подтверждённый уровень CEFR',
          cefrInsufficient:
            'Недостаточно данных — уровень CEFR никогда не назначается по одной короткой беседе.',
          cefrThreshold: 'Порог подтверждения',
          speakingSkill: 'Оценка речи',
          grammarSkill: 'Оценка грамматики',
          recurringErrors: 'Повторяющиеся ошибки',
          noErrors: 'Ошибок за этот период не зафиксировано.',
          unresolved: 'активных',
          nextObjectives: 'Открытые цели',
        }
      : uiLanguage === 'ro'
        ? {
            title: 'Rapoarte de progres',
            periods: { daily: 'Zilnic', weekly: 'Săptămânal', monthly: 'Lunar' },
            speakingTime: 'Timp efectiv de vorbire',
            activeVocab: 'Vocabular activ',
            sessions: 'Sesiuni',
            wordsReviewed: 'Cuvinte repetate',
            cefrTitle: 'Nivel CEFR demonstrat',
            cefrInsufficient:
              'Dovezi insuficiente — nivelul CEFR nu se atribuie dintr-o singură conversație scurtă.',
            cefrThreshold: 'Prag de confirmare',
            speakingSkill: 'Estimare vorbire',
            grammarSkill: 'Estimare gramatică',
            recurringErrors: 'Erori recurente',
            noErrors: 'Nicio eroare înregistrată în această perioadă.',
            unresolved: 'active',
            nextObjectives: 'Obiective deschise',
          }
        : {
            title: 'Progress reports',
            periods: { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' },
            speakingTime: 'Actual speaking time',
            activeVocab: 'Active vocabulary',
            sessions: 'Sessions',
            wordsReviewed: 'Words reviewed',
            cefrTitle: 'Demonstrated CEFR ability',
            cefrInsufficient:
              'Insufficient evidence — a CEFR level is never assigned from a single short conversation.',
            cefrThreshold: 'Confirmation threshold',
            speakingSkill: 'Speaking estimate',
            grammarSkill: 'Grammar estimate',
            recurringErrors: 'Recurring errors',
            noErrors: 'No errors recorded in this period.',
            unresolved: 'open',
            nextObjectives: 'Open objectives',
          };

  const analyzedSessions = useMemo(() => {
    const out: Array<{
      id: string;
      topic: string;
      levelAtStart: string;
      durationSeconds: number;
      analysis: SessionAnalysis;
    }> = [];
    for (const s of bundle.sessions) {
      if (!s.analysisJson) continue;
      try {
        const parsed = JSON.parse(s.analysisJson) as SessionAnalysis;
        if (parsed && typeof parsed.summary === 'string' && Array.isArray(parsed.errors)) {
          out.push({
            id: s.id,
            topic: s.topic,
            levelAtStart: s.levelAtStart,
            durationSeconds: s.durationSeconds,
            analysis: parsed,
          });
        }
      } catch {
        // Ignore malformed legacy analysis payloads.
      }
    }
    return out.slice(0, 6);
  }, [bundle.sessions]);

  const analysesTitle =
    uiLanguage === 'ru'
      ? 'Сохранённые разборы сессий'
      : uiLanguage === 'ro'
        ? 'Analize salvate ale sesiunilor'
        : 'Saved session analyses';

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, Math.min(240, Number(minutesInput) || 0));
    const words = Math.max(0, Math.min(1000, Number(wordsInput) || 0));
    if (mins === 0 && words === 0) return;
    await onLogPractice(mins, words);
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalInput.trim()) return;
    await onAddGoal(goalInput.trim());
    setGoalInput('');
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memoryInput.trim()) return;
    await onAddMemory(memoryInput.trim());
    setMemoryInput('');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          {t.progress.title}
        </h1>
        <p className="text-sm text-[var(--ink-muted)]">{t.progress.subtitle}</p>
      </div>

      {/* Side-by-side independent language comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {SUPPORTED_LANGUAGES.map((lang) => {
          const lp = languageProfiles[lang.code];
          const isSelected = lang.code === activeLanguageCode;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => void onSelectLanguage(lang.code)}
              className={`text-left rounded-3xl border p-5 space-y-3 transition-colors ${
                isSelected
                  ? 'border-slate-900 dark:border-slate-100 bg-[var(--surface)]'
                  : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-lg font-bold text-[var(--ink)]">
                    {lang.names[uiLanguage]}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">{lang.variantLabels[uiLanguage]}</p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
                  {lp?.currentLevel ?? 'A0'} → {lp?.targetLevel ?? 'B1'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--line)] text-xs">
                <div>
                  <p className="text-[var(--ink-muted)]">{t.home.minutes}</p>
                  <p className="font-mono text-base font-semibold tabular-nums">
                    {lp?.totalMinutes ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">{t.home.sessions}</p>
                  <p className="font-mono text-base font-semibold tabular-nums">
                    {lp?.sessionsCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">{t.home.streak}</p>
                  <p className="font-mono text-base font-semibold tabular-nums">
                    {lp?.streakDays ?? 0}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Daily / Weekly / Monthly Progress Reports */}
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-semibold">
              {reportLabels.title} · {langDef.names[uiLanguage]}
            </h2>
            <p className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
              {report.startDateKey} → {report.endDateKey}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-1 self-start sm:self-auto">
            {(['daily', 'weekly', 'monthly'] as const).map((period) => {
              const active = reportPeriod === period;
              return (
                <button
                  key={period}
                  type="button"
                  onClick={() => setReportPeriod(period)}
                  className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {reportLabels.periods[period]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3.5">
            <p className="text-xs text-[var(--ink-muted)]">{reportLabels.speakingTime}</p>
            <p className="font-mono text-xl font-semibold tabular-nums mt-1">
              {formatSpeakingDuration(report.speakingSeconds)}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3.5">
            <p className="text-xs text-[var(--ink-muted)]">{reportLabels.activeVocab}</p>
            <p className="font-mono text-xl font-semibold tabular-nums mt-1">
              {report.activeVocabTotal}
              <span className="text-[var(--ink-muted)] font-normal text-sm">
                {' '}
                / {report.passiveVocabTotal}
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3.5">
            <p className="text-xs text-[var(--ink-muted)]">{reportLabels.sessions}</p>
            <p className="font-mono text-xl font-semibold tabular-nums mt-1">
              {report.sessionsCompleted}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3.5">
            <p className="text-xs text-[var(--ink-muted)]">{reportLabels.nextObjectives}</p>
            <p className="font-mono text-xl font-semibold tabular-nums mt-1">
              {report.nextObjectivesCount}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Demonstrated CEFR card with strict multi-session evidence threshold */}
          <div className="lg:col-span-5 rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-[var(--ink-muted)]">{reportLabels.cefrTitle}</p>
              <span className="font-mono text-lg font-semibold tabular-nums text-[var(--ink)]">
                {report.cefr.status === 'demonstrated' && report.cefr.demonstratedLevel
                  ? report.cefr.demonstratedLevel
                  : `${activeProfile?.currentLevel ?? 'A0'}*`}
              </span>
            </div>

            {report.cefr.status !== 'demonstrated' && (
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                {reportLabels.cefrInsufficient}
              </p>
            )}

            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between text-[var(--ink-muted)]">
                <span>{reportLabels.cefrThreshold}</span>
                <span className="font-mono tabular-nums">
                  {report.cefr.qualifyingSessions}/{report.cefr.requiredSessions} ·{' '}
                  {report.cefr.totalEvidenceMinutes}/{report.cefr.requiredMinutes}m ·{' '}
                  {report.cefr.totalEvidenceWords}/{report.cefr.requiredWords}w
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--line)]">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">{reportLabels.speakingSkill}</span>
                  <span className="font-mono tabular-nums">{report.cefr.speakingEstimatePct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                  <div
                    className="h-full bg-slate-900 dark:bg-slate-100 rounded-full transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, report.cefr.speakingEstimatePct))}%` }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">{reportLabels.grammarSkill}</span>
                  <span className="font-mono tabular-nums">{report.cefr.grammarEstimatePct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                  <div
                    className="h-full bg-slate-900 dark:bg-slate-100 rounded-full transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, report.cefr.grammarEstimatePct))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Recurring errors ranked by frequency */}
          <div className="lg:col-span-7 rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                {reportLabels.recurringErrors}
              </p>
              <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                {reportLabels.wordsReviewed}: {report.wordsReviewed}
              </span>
            </div>

            {report.recurringErrors.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">{reportLabels.noErrors}</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {report.recurringErrors.slice(0, 5).map((err) => (
                  <li key={err.category} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--ink)]">
                        {t.learn.mistakeCategories[err.category]}
                      </span>
                      <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                        {err.totalCount} ({err.unresolvedCount} {reportLabels.unresolved})
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] truncate">{err.sampleCorrection}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Active language KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--ink-muted)]">{t.progress.totalMinutes}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
            {activeProfile?.totalMinutes ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--ink-muted)]">{t.progress.completedSessions}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
            {activeProfile?.sessionsCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--ink-muted)]">
            {t.learn.activeVocab} / {t.learn.passiveVocab}
          </p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
            {bundle.vocabulary.filter((w) => w.vocabType === 'active').length}
            <span className="text-[var(--ink-muted)] font-normal text-base"> / </span>
            {bundle.vocabulary.filter((w) => w.vocabType !== 'active').length}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--ink-muted)]">{t.progress.resolvedMistakes}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1">
            {bundle.mistakes.filter((m) => m.resolved).length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Practice logger + recent daily history */}
        <section className="lg:col-span-6 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">
            {t.progress.logPracticeTitle} · {langDef.names[uiLanguage]}
          </h2>

          <form onSubmit={(e) => void handleLog(e)} className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-[var(--ink-muted)]">
              <span>{t.progress.minutesLabel}</span>
              <input
                type="number"
                min={0}
                max={240}
                value={minutesInput}
                onChange={(e) => setMinutesInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 font-mono text-sm text-[var(--ink)] tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs text-[var(--ink-muted)]">
              <span>{t.progress.wordsLabel}</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={wordsInput}
                onChange={(e) => setWordsInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 font-mono text-sm text-[var(--ink)] tabular-nums"
              />
            </label>
            <button
              type="submit"
              className="col-span-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium"
            >
              {t.progress.logButton}
            </button>
          </form>

          <div className="pt-2 border-t border-[var(--line)] space-y-2">
            <h3 className="text-xs font-medium text-[var(--ink-muted)]">
              {t.progress.recentHistory}
            </h3>
            {bundle.stats.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">{t.progress.noStats}</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {bundle.stats.slice(0, 7).map((st) => (
                  <li
                    key={st.id}
                    className="py-2.5 flex items-center justify-between text-sm tabular-nums"
                  >
                    <span className="font-mono text-xs text-[var(--ink-muted)]">{st.dateKey}</span>
                    <span className="text-xs text-[var(--ink)]">
                      {st.minutesPracticed} {t.home.minutes} · {t.progress.wordsLabel}: {st.wordsReviewed}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Goals & Tutor Memory */}
        <div className="lg:col-span-6 space-y-5">
          <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">{t.progress.goalsTitle}</h2>
            <form onSubmit={(e) => void handleAddGoal(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={140}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder={t.progress.addGoalPlaceholder}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="submit"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 shrink-0"
                aria-label={t.progress.saveGoal}
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {bundle.goals.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">{t.progress.noGoals}</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {bundle.goals.map((g) => (
                  <li key={g.id} className="py-2.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        void onToggleGoal(g.id, g.status === 'completed' ? 'active' : 'completed')
                      }
                      aria-label={g.title}
                      className={`min-h-[30px] min-w-[30px] rounded-lg border flex items-center justify-center shrink-0 ${
                        g.status === 'completed'
                          ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                          : 'border-[var(--line)] bg-[var(--canvas)] text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <span
                      className={`flex-1 min-w-0 text-sm break-words ${
                        g.status === 'completed' ? 'line-through text-[var(--ink-muted)]' : ''
                      }`}
                    >
                      {g.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDeleteGoal(g.id)}
                      aria-label={t.common.delete}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">{t.progress.memoryTitle}</h2>
            <form onSubmit={(e) => void handleAddMemory(e)} className="flex gap-2">
              <input
                type="text"
                maxLength={400}
                value={memoryInput}
                onChange={(e) => setMemoryInput(e.target.value)}
                placeholder={t.progress.memoryPlaceholder}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="submit"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-[var(--ink)] hover:bg-[var(--surface-muted)] shrink-0"
                aria-label={t.progress.saveMemory}
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {bundle.memory.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">{t.progress.noMemory}</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {bundle.memory.map((mem) => (
                  <li key={mem.id} className="py-2.5 flex items-start justify-between gap-2">
                    <p className="text-sm text-[var(--ink)] break-words">{mem.note}</p>
                    <button
                      type="button"
                      onClick={() => void onDeleteMemory(mem.id)}
                      aria-label={t.common.delete}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {analyzedSessions.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-semibold">
            {analysesTitle} · {langDef.names[uiLanguage]}
          </h2>
          <div className="space-y-3">
            {analyzedSessions.map((item) => {
              const isOpen = expandedSessionId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSessionId(isOpen ? null : item.id)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-muted)] transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--ink)] truncate">
                        {item.topic}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)] font-mono">
                        {item.levelAtStart} → {item.analysis.estimatedLevel} ·{' '}
                        {Math.max(1, Math.round(item.durationSeconds / 60))} {t.home.minutes} ·{' '}
                        {item.analysis.accuracyScore}% / {item.analysis.fluencyScore}%
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="p-4 pt-0 border-t border-[var(--line)]">
                      <SessionAnalysisPanel
                        uiLanguage={uiLanguage}
                        analysis={item.analysis}
                        saved
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
