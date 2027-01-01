import { CheckCircle2, Save, Sparkles } from 'lucide-react';
import type { MistakeCategory, SessionAnalysis, UiLanguage } from '../types/domain.ts';

interface SessionAnalysisPanelProps {
  uiLanguage: UiLanguage;
  analysis: SessionAnalysis;
  saved: boolean;
  saving?: boolean;
  onSave?: () => Promise<void>;
}

const LABELS = {
  ru: {
    title: 'Структурированный разбор сессии',
    level: 'Сигнал сессии',
    cefrNote: 'Предварительный сигнал — итоговый CEFR подтверждается только по серии длительных сессий.',
    shortSession: 'Короткая сессия не засчитывается как достаточное доказательство уровня CEFR.',
    fluency: 'Беглость',
    accuracy: 'Точность',
    talkRatio: 'Доля вашей речи',
    avgWords: 'Слов за реплику',
    speakingEst: 'Оценка речи',
    grammarEst: 'Оценка грамматики',
    strengths: 'Сильные стороны',
    errors: 'Найденные ошибки',
    noErrors: 'Явных ошибок не обнаружено — чистая и естественная речь.',
    nextFocus: 'Над чем поработать',
    nextObjectives: 'Следующие цели (будут добавлены в задачи)',
    vocabUpdates: 'Обновления владения словами',
    skillUpdates: 'Обновления оценок навыков',
    followUp: 'Вопрос для продолжения',
    activeVocab: 'Активный словарь (произнесли сами)',
    passiveVocab: 'Пассивный словарь (новые слова тренера)',
    saveBtn: 'Сохранить разбор и обновить прогресс',
    savingBtn: 'Сохранение…',
    savedBadge: 'Сохранено: словарь, навыки, задачи и память обновлены',
    categories: {
      grammar: 'Грамматика',
      vocabulary: 'Лексика',
      pronunciation: 'Произношение',
      word_order: 'Порядок слов',
      naturalness: 'Естественность',
    } as Record<MistakeCategory, string>,
  },
  en: {
    title: 'Structured session analysis',
    level: 'Session signal',
    cefrNote: 'Preliminary signal only — CEFR level requires consistent multi-session evidence.',
    shortSession: 'This short conversation does not count as CEFR-level evidence.',
    fluency: 'Fluency',
    accuracy: 'Accuracy',
    talkRatio: 'Learner talk ratio',
    avgWords: 'Avg words / turn',
    speakingEst: 'Speaking estimate',
    grammarEst: 'Grammar estimate',
    strengths: 'Strengths',
    errors: 'Verified corrections',
    noErrors: 'No real errors detected — clear, natural expression.',
    nextFocus: 'Next focus',
    nextObjectives: 'Next learning objectives (saved to tasks)',
    vocabUpdates: 'Vocabulary mastery updates',
    skillUpdates: 'Skill estimate updates',
    followUp: 'Follow-up question',
    activeVocab: 'Active vocabulary (produced by you)',
    passiveVocab: 'Passive vocabulary (introduced by coach)',
    saveBtn: 'Save analysis & apply adaptive updates',
    savingBtn: 'Saving…',
    savedBadge: 'Saved: vocabulary, skills, tasks, and memory updated',
    categories: {
      grammar: 'Grammar',
      vocabulary: 'Vocabulary',
      pronunciation: 'Pronunciation',
      word_order: 'Word order',
      naturalness: 'Naturalness',
    } as Record<MistakeCategory, string>,
  },
  ro: {
    title: 'Analiza structurată a sesiunii',
    level: 'Semnal sesiune',
    cefrNote: 'Semnal preliminar — nivelul CEFR se confirmă doar pe mai multe sesiuni.',
    shortSession: 'Această conversație scurtă nu contează ca dovadă pentru nivelul CEFR.',
    fluency: 'Fluență',
    accuracy: 'Acuratețe',
    talkRatio: 'Timpul tău de vorbire',
    avgWords: 'Cuvinte / replică',
    speakingEst: 'Estimare vorbire',
    grammarEst: 'Estimare gramatică',
    strengths: 'Puncte forte',
    errors: 'Corecturi verificate',
    noErrors: 'Nicio greșeală reală detectată — exprimare curată și firească.',
    nextFocus: 'Focus pentru viitor',
    nextObjectives: 'Următoarele obiective (salvate în sarcini)',
    vocabUpdates: 'Actualizări vocabular',
    skillUpdates: 'Actualizări abilități',
    followUp: 'Întrebare de continuare',
    activeVocab: 'Vocabular activ (folosit de tine)',
    passiveVocab: 'Vocabular pasiv (introdus de antrenor)',
    saveBtn: 'Salvează analiza și actualizează progresul',
    savingBtn: 'Se salvează…',
    savedBadge: 'Salvat: vocabular, abilități, sarcini și memorie actualizate',
    categories: {
      grammar: 'Gramatică',
      vocabulary: 'Vocabular',
      pronunciation: 'Pronunție',
      word_order: 'Ordinea cuvintelor',
      naturalness: 'Naturalețe',
    } as Record<MistakeCategory, string>,
  },
} as const;

export function SessionAnalysisPanel({
  uiLanguage,
  analysis,
  saved,
  saving = false,
  onSave,
}: SessionAnalysisPanelProps) {
  const l = LABELS[uiLanguage] ?? LABELS.ru;

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{l.title}</span>
          </h3>
          <p className="text-sm text-[var(--ink-muted)] leading-relaxed">{analysis.summary}</p>
        </div>
        <span className="font-mono text-sm font-semibold px-3 py-1 rounded-xl border border-[var(--line)] bg-[var(--canvas)] shrink-0">
          {l.level}: {analysis.estimatedLevel}
        </span>
      </div>

      <p className="text-xs text-[var(--ink-muted)] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 py-2 leading-relaxed">
        {analysis.sessionSignalSufficient === false ? l.shortSession : l.cefrNote}
      </p>

      {/* Real numeric metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3">
          <p className="text-[11px] text-[var(--ink-muted)]">{l.fluency}</p>
          <p className="font-mono text-xl font-semibold tabular-nums">{analysis.fluencyScore}%</p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3">
          <p className="text-[11px] text-[var(--ink-muted)]">{l.accuracy}</p>
          <p className="font-mono text-xl font-semibold tabular-nums">{analysis.accuracyScore}%</p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3">
          <p className="text-[11px] text-[var(--ink-muted)]">{l.talkRatio}</p>
          <p className="font-mono text-xl font-semibold tabular-nums">
            {analysis.learnerTalkRatioPct}%
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-3">
          <p className="text-[11px] text-[var(--ink-muted)]">{l.avgWords}</p>
          <p className="font-mono text-xl font-semibold tabular-nums">{analysis.avgWordsPerTurn}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {l.strengths}
          </h4>
          <ul className="space-y-1.5 text-sm text-[var(--ink)]">
            {analysis.strengths.map((s, idx) => (
              <li key={idx} className="leading-relaxed">
                • {s}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {l.nextFocus}
          </h4>
          <ul className="space-y-1.5 text-sm text-[var(--ink)]">
            {analysis.nextFocus.map((f, idx) => (
              <li key={idx} className="leading-relaxed">
                • {f}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Verified errors (anti-hallucination friendly) */}
      <div className="space-y-2.5 pt-3 border-t border-[var(--line)]">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          {l.errors}
        </h4>
        {analysis.errors.length === 0 ? (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">{l.noErrors}</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {analysis.errors.map((err, idx) => (
              <li key={idx} className="py-2.5 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                  <span className="font-medium text-[var(--ink)]">
                    {l.categories[err.category] ?? err.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{err.severity}</span>
                </div>
                <p className="text-sm line-through text-[var(--ink-muted)]">{err.originalText}</p>
                <p className="text-sm font-semibold text-[var(--ink)]">{err.correctedText}</p>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">{err.explanation}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Active vs Passive Vocabulary */}
      {(analysis.activeVocabulary.length > 0 || analysis.passiveVocabulary.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[var(--line)]">
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              {l.activeVocab} ({analysis.activeVocabulary.length})
            </h4>
            <ul className="space-y-1.5 text-sm">
              {analysis.activeVocabulary.map((v, idx) => (
                <li key={idx} className="text-[var(--ink)]">
                  <strong>{v.term}</strong> — <span className="text-[var(--ink-muted)]">{v.translation}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              {l.passiveVocab} ({analysis.passiveVocabulary.length})
            </h4>
            <ul className="space-y-1.5 text-sm">
              {analysis.passiveVocabulary.map((v, idx) => (
                <li key={idx} className="text-[var(--ink)]">
                  <strong>{v.term}</strong> — <span className="text-[var(--ink-muted)]">{v.translation}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {(analysis.skillUpdates?.length ?? 0) > 0 && (
        <div className="space-y-2 pt-3 border-t border-[var(--line)]">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {l.skillUpdates}
          </h4>
          <ul className="space-y-1.5 text-sm">
            {analysis.skillUpdates!.map((sk, idx) => (
              <li key={idx} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-medium text-[var(--ink)]">{sk.title}</span>{' '}
                  <span className="text-xs text-[var(--ink-muted)]">({sk.domain})</span>
                  {sk.note && (
                    <p className="text-xs text-[var(--ink-muted)]">{sk.note}</p>
                  )}
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums shrink-0">
                  {sk.estimatedConfidencePct}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(analysis.vocabularyUpdates?.length ?? 0) > 0 && (
        <div className="space-y-2 pt-3 border-t border-[var(--line)]">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {l.vocabUpdates}
          </h4>
          <ul className="space-y-1 text-xs text-[var(--ink-muted)]">
            {analysis.vocabularyUpdates!.map((vu, idx) => (
              <li key={idx}>
                <strong className="text-[var(--ink)]">{vu.term}</strong> → {vu.vocabType} / {vu.suggestedMastery}
                {vu.reason ? ` · ${vu.reason}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(analysis.nextObjectives?.length ?? 0) > 0 && (
        <div className="space-y-2 pt-3 border-t border-[var(--line)]">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            {l.nextObjectives}
          </h4>
          <ul className="space-y-1.5 text-sm">
            {analysis.nextObjectives!.map((obj, idx) => (
              <li key={idx} className="flex items-center justify-between gap-2">
                <span>• {obj.title}</span>
                <span className="font-mono text-xs text-[var(--ink-muted)] shrink-0">
                  {obj.skillArea} · {obj.estimatedMinutes}m
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.followUpQuestion && (
        <div className="pt-3 border-t border-[var(--line)] space-y-1">
          <p className="text-xs text-[var(--ink-muted)]">{l.followUp}</p>
          <p className="text-sm font-medium text-[var(--ink)]">«{analysis.followUpQuestion}»</p>
        </div>
      )}

      {onSave && (
        <div className="pt-2">
          {saved ? (
            <p className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>{l.savedBadge}</span>
            </p>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSave()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-5 text-sm font-medium disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? l.savingBtn : l.saveBtn}</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
