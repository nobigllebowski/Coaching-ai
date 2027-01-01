import React, { useState } from 'react';
import { ArrowRight, Check, Mic, Plus, Trash2 } from 'lucide-react';
import { getLanguageDefinition, LEVEL_METADATA } from '../config/languages.ts';
import { getTranslations } from '../i18n/translations.ts';
import type {
  AppTab,
  LanguageBundle,
  LanguageProfileRecord,
  UiLanguage,
} from '../types/domain.ts';
import { SafeImage } from '../components/SafeImage.tsx';

interface HomeScreenProps {
  uiLanguage: UiLanguage;
  displayName: string;
  activeLanguageCode: string;
  languageProfiles: Record<string, LanguageProfileRecord>;
  bundle: LanguageBundle;
  onNavigate: (tab: AppTab) => void;
  onOpenLanguagePicker: () => void;
  onAddTask: (title: string) => Promise<void>;
  onToggleTask: (taskId: string, completed: boolean) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export function HomeScreen({
  uiLanguage,
  displayName,
  activeLanguageCode,
  languageProfiles,
  bundle,
  onNavigate,
  onOpenLanguagePicker,
  onAddTask,
  onToggleTask,
  onDeleteTask,
}: HomeScreenProps) {
  const t = getTranslations(uiLanguage);
  const langDef = getLanguageDefinition(activeLanguageCode);
  const profile = bundle.profile ?? languageProfiles[activeLanguageCode];
  const currentLevel = profile?.currentLevel ?? 'A0';
  const targetLevel = profile?.targetLevel ?? 'B1';
  const [taskInput, setTaskInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = taskInput.trim();
    if (!title || submitting) return;
    setSubmitting(true);
    try {
      await onAddTask(title);
      setTaskInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const now = new Date();
  const localTodayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  const todayMinutes =
    bundle.stats.find((s) => s.dateKey === localTodayKey)?.minutesPracticed ?? 0;
  const dailyGoal = profile?.dailyGoalMinutes ?? 15;
  const goalPct = Math.min(100, Math.round((todayMinutes / Math.max(1, dailyGoal)) * 100));

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - goalPct / 100);

  return (
    <div className="space-y-6">
      {/* Greeting header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {t.home.greeting}
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            {t.home.nextPhaseBadge}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            {displayName}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenLanguagePicker}
          className="self-start sm:self-auto min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors whitespace-nowrap shrink-0"
        >
          <span>{langDef.names[uiLanguage]}</span>
          <span className="font-mono text-xs text-[var(--ink-muted)]">{currentLevel}</span>
          <ArrowRight className="w-4 h-4 text-[var(--ink-muted)]" />
        </button>
      </div>

      {/* Primary active language hero card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] min-h-[240px] flex flex-col justify-end">
          <SafeImage
            src={langDef.heroImagePath}
            alt={langDef.names[uiLanguage]}
            className="absolute inset-0 w-full h-full object-cover"
            fallbackLabel={langDef.names[uiLanguage]}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-slate-950/15" />

          <div className="relative z-10 p-6 text-white space-y-4">
            <div className="space-y-1">
              <p className="text-xs opacity-85">
                {t.home.activeTrack}
                <span className="mx-2" aria-hidden="true">
                  ·
                </span>
                {langDef.variantLabels[uiLanguage]}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {langDef.names[uiLanguage]}
              </h2>
              <p className="text-sm opacity-90 font-mono tabular-nums">
                {t.home.currentLevel}: {currentLevel}
                <span className="mx-2" aria-hidden="true">
                  →
                </span>
                {t.home.targetLevel}: {targetLevel}
                {currentLevel === 'A0' && (
                  <span className="ml-2 font-sans text-xs opacity-80">
                    ({t.home.internalStageNote})
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('speak')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-white text-slate-900 px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4 shrink-0" />
                <span>{t.home.startSpeaking}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('learn')}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/15 backdrop-blur-md text-white px-5 py-2.5 text-sm font-medium border border-white/25 transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
              >
                <span>{t.home.openLearn}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Daily goal & level preview card */}
        <div className="lg:col-span-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[var(--ink-muted)]">{t.home.dailyGoal}</p>
              <p className="font-display text-2xl font-bold tabular-nums">
                {todayMinutes} / {dailyGoal} {t.home.minutes}
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                {LEVEL_METADATA[currentLevel].label[uiLanguage]}
              </p>
            </div>

            <svg width="58" height="58" viewBox="0 0 58 58" className="shrink-0" aria-hidden="true">
              <circle
                cx="29"
                cy="29"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                className="text-slate-200 dark:text-slate-800"
              />
              <circle
                cx="29"
                cy="29"
                r={ringRadius}
                fill="none"
                stroke={langDef.accentHex}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                transform="rotate(-90 29 29)"
              />
              <text
                x="29"
                y="33"
                textAnchor="middle"
                className="fill-[var(--ink)] font-mono text-[11px] font-semibold"
              >
                {goalPct}%
              </text>
            </svg>
          </div>

          <div className="pt-4 border-t border-[var(--line)] space-y-1.5">
            <p className="text-xs text-[var(--ink-muted)]">{t.home.previewGreetingLabel}</p>
            <p className="text-base font-medium text-[var(--ink)]">
              «{langDef.sampleGreeting[currentLevel]}»
            </p>
            {uiLanguage === 'ru' && (
              <p className="text-xs text-[var(--ink-muted)]">
                {langDef.sampleTranslationRu[currentLevel]}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 4-column summary metrics strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-1">
          <p className="text-xs text-[var(--ink-muted)]">{t.home.streak}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {profile?.streakDays ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-1">
          <p className="text-xs text-[var(--ink-muted)]">{t.home.sessions}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {profile?.sessionsCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-1">
          <p className="text-xs text-[var(--ink-muted)]">{t.home.wordsMastered}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {bundle.vocabulary.filter((w) => w.mastery === 'mastered').length}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-1">
          <p className="text-xs text-[var(--ink-muted)]">{t.progress.totalMinutes}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums">
            {profile?.totalMinutes ?? 0}
          </p>
        </div>
      </div>

      {/* Today's Tasks */}
      <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="font-display text-lg font-semibold">{t.home.todayTasks}</h2>
          <span className="text-xs text-[var(--ink-muted)]">
            {langDef.names[uiLanguage]}
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            {bundle.tasks.filter((task) => task.completed).length}/{bundle.tasks.length}
          </span>
        </div>

        <form onSubmit={(e) => void handleAddTask(e)} className="flex gap-2">
          <input
            type="text"
            value={taskInput}
            onChange={(e) => setTaskInput(e.target.value)}
            maxLength={160}
            placeholder={t.home.addTaskPlaceholder}
            className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-slate-900/20 dark:focus:ring-slate-100/20"
          />
          <button
            type="submit"
            disabled={!taskInput.trim() || submitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 text-sm font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{t.home.add}</span>
          </button>
        </form>

        {bundle.tasks.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)] py-3">{t.home.noTasks}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {bundle.tasks.map((task) => (
              <li key={task.id} className="py-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void onToggleTask(task.id, !task.completed)}
                  aria-label={task.title}
                  className={`min-h-[32px] min-w-[32px] rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                    task.completed
                      ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                      : 'border-[var(--line)] bg-[var(--canvas)] text-transparent hover:border-slate-400'
                  }`}
                >
                  <Check className="w-4 h-4" />
                </button>
                <span
                  className={`flex-1 min-w-0 text-sm break-words ${
                    task.completed ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                  }`}
                >
                  {task.title}
                </span>
                <button
                  type="button"
                  onClick={() => void onDeleteTask(task.id)}
                  aria-label={t.common.delete}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--line)]">
          {t.home.independentNotice}
        </p>
      </section>
    </div>
  );
}
