import { useState } from 'react';
import { Brain, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import type {
  ActiveRecallChallenge,
  ActiveRecallEvaluation,
  CefrLevel,
  ReviewItemRecord,
  UiLanguage,
  VocabularyItemRecord,
} from '../types/domain.ts';

interface ActiveRecallPanelProps {
  uiLanguage: UiLanguage;
  languageCode: string;
  currentLevel: CefrLevel;
  explanationLanguage: UiLanguage;
  vocabulary: VocabularyItemRecord[];
  reviewItems: ReviewItemRecord[];
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const LABELS = {
  ru: {
    title: 'Активное вспоминание (Gemini)',
    subtitle: 'Практикуйте формулировки по памяти — синонимы и допустимые варианты принимаются.',
    generate: 'Сгенерировать квиз',
    generating: 'Подготовка…',
    answerPlaceholder: 'Напишите ответ на изучаемом языке…',
    check: 'Проверить ответ',
    checking: 'Проверка…',
    next: 'Следующий вопрос',
    hint: 'Подсказка',
    acceptedAlt: 'Допустимый вариант принят!',
    correct: 'Отлично!',
    tryAgain: 'Есть над чем поработать',
    betterAlt: 'Ещё естественнее',
    expected: 'Эталонный вариант',
    scoreLabel: 'Оценка SM-2',
    error: 'Не удалось выполнить запрос к Gemini.',
    done: 'Сессия активного вспоминания завершена!',
  },
  en: {
    title: 'Active recall practice (Gemini)',
    subtitle: 'Retrieve phrasing from memory — valid synonyms and alternatives are accepted.',
    generate: 'Generate recall quiz',
    generating: 'Preparing…',
    answerPlaceholder: 'Type your answer in the target language…',
    check: 'Check answer',
    checking: 'Checking…',
    next: 'Next question',
    hint: 'Hint',
    acceptedAlt: 'Valid alternative accepted!',
    correct: 'Great recall!',
    tryAgain: 'Needs reinforcement',
    betterAlt: 'More natural option',
    expected: 'Reference phrasing',
    scoreLabel: 'SM-2 score',
    error: 'Could not reach Gemini right now.',
    done: 'Active recall round complete!',
  },
  ro: {
    title: 'Rechemare activă (Gemini)',
    subtitle: 'Exersează din memorie — sinonimele și variantele corecte sunt acceptate.',
    generate: 'Generează quiz',
    generating: 'Se pregătește…',
    answerPlaceholder: 'Scrie răspunsul în limba țintă…',
    check: 'Verifică răspunsul',
    checking: 'Se verifică…',
    next: 'Întrebarea următoare',
    hint: 'Indiciu',
    acceptedAlt: 'Variantă alternativă acceptată!',
    correct: 'Foarte bine!',
    tryAgain: 'De consolidat',
    betterAlt: 'Variantă mai firească',
    expected: 'Variantă de referință',
    scoreLabel: 'Scor SM-2',
    error: 'Nu am putut contacta Gemini acum.',
    done: 'Runda de rechemare activă s-a încheiat!',
  },
} as const;

export function ActiveRecallPanel({
  uiLanguage,
  languageCode,
  currentLevel,
  explanationLanguage,
  vocabulary,
  reviewItems,
  getIdToken,
}: ActiveRecallPanelProps) {
  const l = LABELS[uiLanguage] ?? LABELS.ru;
  const [challenges, setChallenges] = useState<ActiveRecallChallenge[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [evaluation, setEvaluation] = useState<ActiveRecallEvaluation | null>(null);
  const [loading, setLoading] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setEvaluation(null);
    setAnswer('');
    setShowHint(false);
    try {
      const token = await getIdToken(false);
      if (!token) {
        setError(l.error);
        return;
      }

      const combinedItems = [
        ...reviewItems.slice(0, 6).map((r) => ({
          term: r.answer,
          translation: r.prompt,
          itemType: r.itemType,
        })),
        ...vocabulary.slice(0, 6).map((v) => ({
          term: v.term,
          translation: v.translation,
          itemType: 'vocabulary' as const,
        })),
      ].slice(0, 12);

      const res = await fetch('/api/coach/generate-recall', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          languageCode,
          currentLevel,
          explanationLanguage,
          items: combinedItems,
        }),
      });
      if (!res.ok) throw new Error('generate failed');
      const data = (await res.json()) as { challenges: ActiveRecallChallenge[] };
      setChallenges(data.challenges ?? []);
      setIndex(0);
    } catch {
      setError(l.error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const current = challenges[index];
    if (!current || !answer.trim()) return;
    setGrading(true);
    setError(null);
    try {
      const token = await getIdToken(false);
      if (!token) {
        setError(l.error);
        return;
      }
      const res = await fetch('/api/coach/evaluate-recall', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          languageCode,
          currentLevel,
          explanationLanguage,
          question: current.question,
          expectedAnswer: current.expectedAnswer,
          acceptableAlternatives: current.acceptableAlternatives,
          userAnswer: answer.trim(),
        }),
      });
      if (!res.ok) throw new Error('evaluate failed');
      const data = (await res.json()) as ActiveRecallEvaluation;
      setEvaluation(data);
    } catch {
      setError(l.error);
    } finally {
      setGrading(false);
    }
  };

  const current = challenges[index];
  const isFinished = challenges.length > 0 && index >= challenges.length;

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <Brain className="w-4 h-4 shrink-0" />
            <span>{l.title}</span>
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">{l.subtitle}</p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerate()}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 text-xs font-medium disabled:opacity-50 shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>{loading ? l.generating : l.generate}</span>
        </button>
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      {isFinished && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-4 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{l.done}</span>
        </div>
      )}

      {current && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] font-mono">
            <span>
              {index + 1} / {challenges.length}
            </span>
            <span>{current.itemType}</span>
          </div>
          <p className="text-sm font-medium text-[var(--ink)] leading-relaxed">{current.question}</p>

          {showHint ? (
            <p className="text-xs text-[var(--ink-muted)] italic">
              {l.hint}: {current.hint}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setShowHint(true)}
              className="text-xs text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
            >
              {l.hint}
            </button>
          )}

          <form onSubmit={(e) => void handleCheck(e)} className="space-y-2.5">
            <input
              type="text"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder={l.answerPlaceholder}
              disabled={Boolean(evaluation)}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            {!evaluation ? (
              <button
                type="submit"
                disabled={grading || !answer.trim()}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 text-xs font-medium disabled:opacity-50"
              >
                {grading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{grading ? l.checking : l.check}</span>
              </button>
            ) : (
              <div className="space-y-2 pt-1">
                <p
                  className={`text-sm font-semibold ${
                    evaluation.isCorrect
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {evaluation.isAlternativeAccepted
                    ? l.acceptedAlt
                    : evaluation.isCorrect
                      ? l.correct
                      : l.tryAgain}{' '}
                  <span className="font-mono text-xs opacity-80">
                    ({l.scoreLabel}: {evaluation.qualityScore}/5)
                  </span>
                </p>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  {evaluation.feedback}
                </p>
                <p className="text-xs text-[var(--ink)]">
                  <strong>{l.expected}:</strong> {current.expectedAnswer}
                </p>
                {evaluation.betterAlternative && (
                  <p className="text-xs text-[var(--ink-muted)]">
                    <strong>{l.betterAlt}:</strong> {evaluation.betterAlternative}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIndex((i) => i + 1);
                    setAnswer('');
                    setShowHint(false);
                    setEvaluation(null);
                  }}
                  className="min-h-[40px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--ink)]"
                >
                  {l.next}
                </button>
              </div>
            )}
          </form>
        </div>
      )}
    </section>
  );
}
