import type {
  CefrLevel,
  LanguageBundle,
  MistakeCategory,
} from '../types/domain.ts';
import { evaluateMultiSessionCefr, parseSessionAnalysis, type CefrReadinessEvaluation } from './adaptiveLearning.ts';
import { formatLocalDateKey } from './spacedRepetition.ts';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export interface RecurringErrorSummary {
  category: MistakeCategory;
  totalCount: number;
  unresolvedCount: number;
  sampleCorrection: string;
}

export interface PeriodProgressReport {
  period: ReportPeriod;
  startDateKey: string;
  endDateKey: string;
  speakingSeconds: number;
  sessionsCompleted: number;
  wordsReviewed: number;
  learnerWordsSpoken: number;
  avgTalkRatioPct: number | null;
  avgWordsPerTurn: number | null;
  activeVocabTotal: number;
  passiveVocabTotal: number;
  masteredVocabTotal: number;
  recurringErrors: RecurringErrorSummary[];
  cefr: CefrReadinessEvaluation;
  recentSessionSignals: Array<{ topic: string; signalLevel: CefrLevel; durationSeconds: number }>;
  nextObjectivesCount: number;
}

function getRecordDateKey(createdAt: unknown): string | null {
  if (!createdAt) return null;
  if (typeof createdAt === 'object' && createdAt !== null) {
    if ('toDate' in createdAt && typeof (createdAt as { toDate: () => Date }).toDate === 'function') {
      return formatLocalDateKey((createdAt as { toDate: () => Date }).toDate());
    }
    if ('seconds' in createdAt && typeof (createdAt as { seconds: number }).seconds === 'number') {
      return formatLocalDateKey(new Date((createdAt as { seconds: number }).seconds * 1000));
    }
  }
  if (typeof createdAt === 'string' || typeof createdAt === 'number') {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDateKey(parsed);
    }
  }
  return null;
}

export function formatSpeakingDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

export function buildPeriodProgressReport(
  bundle: LanguageBundle,
  period: ReportPeriod,
  now = new Date(),
): PeriodProgressReport {
  const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  const endDateKey = formatLocalDateKey(now);
  const start = new Date(now);
  start.setDate(now.getDate() - (days - 1));
  const startDateKey = formatLocalDateKey(start);

  const inRange = (dateKey: string | null) =>
    Boolean(dateKey && dateKey >= startDateKey && dateKey <= endDateKey);

  // Aggregate daily stats inside the reporting window
  let statMinutes = 0;
  let statSpeakingSeconds = 0;
  let wordsReviewed = 0;
  let statSessions = 0;
  for (const st of bundle.stats) {
    if (!inRange(st.dateKey)) continue;
    statMinutes += st.minutesPracticed || 0;
    statSpeakingSeconds += st.speakingSeconds || 0;
    wordsReviewed += st.wordsReviewed || 0;
    statSessions += st.sessionsCompleted || 0;
  }

  // Aggregate actual completed voice sessions inside the window (strictly real durationSeconds)
  let sessionSpeakingSeconds = 0;
  let sessionCountInWindow = 0;
  let learnerWordsSpoken = 0;
  const talkRatios: number[] = [];
  const wordsPerTurn: number[] = [];
  const recentSessionSignals: PeriodProgressReport['recentSessionSignals'] = [];

  for (const s of bundle.sessions) {
    if (s.status !== 'completed') continue;
    const sDate = getRecordDateKey(s.createdAt) ?? endDateKey;
    if (!inRange(sDate)) continue;
    sessionCountInWindow += 1;
    sessionSpeakingSeconds += Math.max(0, s.durationSeconds || 0);
    const analysis = parseSessionAnalysis(s.analysisJson);
    if (analysis) {
      if (typeof analysis.learnerWords === 'number') {
        learnerWordsSpoken += analysis.learnerWords;
      }
      if (analysis.learnerTalkRatioPct > 0) talkRatios.push(analysis.learnerTalkRatioPct);
      if (analysis.avgWordsPerTurn > 0) wordsPerTurn.push(analysis.avgWordsPerTurn);
      recentSessionSignals.push({
        topic: s.topic,
        signalLevel: analysis.estimatedLevel,
        durationSeconds: s.durationSeconds || 0,
      });
    }
  }

  const speakingSeconds =
    sessionSpeakingSeconds > 0
      ? Math.max(sessionSpeakingSeconds, statSpeakingSeconds)
      : statSpeakingSeconds > 0
        ? statSpeakingSeconds
        : statMinutes * 60;

  // Group recurring errors by category inside the window (or unresolved overall if timestamps missing)
  const scopedMistakes = bundle.mistakes.filter((m) => {
    const dk = getRecordDateKey(m.createdAt);
    return dk ? inRange(dk) : true;
  });
  const byCategory = new Map<MistakeCategory, RecurringErrorSummary>();
  for (const m of scopedMistakes) {
    const prev = byCategory.get(m.category);
    if (!prev) {
      byCategory.set(m.category, {
        category: m.category,
        totalCount: 1,
        unresolvedCount: m.resolved ? 0 : 1,
        sampleCorrection: `${m.originalText} → ${m.correctedText}`,
      });
    } else {
      prev.totalCount += 1;
      if (!m.resolved) prev.unresolvedCount += 1;
    }
  }

  const recurringErrors = Array.from(byCategory.values()).sort(
    (a, b) => b.totalCount - a.totalCount || b.unresolvedCount - a.unresolvedCount,
  );

  const activeVocabTotal = bundle.vocabulary.filter((w) => w.vocabType === 'active').length;
  const passiveVocabTotal = bundle.vocabulary.length - activeVocabTotal;
  const masteredVocabTotal = bundle.vocabulary.filter((w) => w.mastery === 'mastered').length;

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const cefr = evaluateMultiSessionCefr(
    bundle.sessions,
    bundle.profile?.speakingEstimatePct,
    bundle.profile?.grammarEstimatePct,
  );

  return {
    period,
    startDateKey,
    endDateKey,
    speakingSeconds,
    sessionsCompleted: Math.max(sessionCountInWindow, statSessions),
    wordsReviewed,
    learnerWordsSpoken,
    avgTalkRatioPct: avg(talkRatios),
    avgWordsPerTurn: avg(wordsPerTurn),
    activeVocabTotal,
    passiveVocabTotal,
    masteredVocabTotal,
    recurringErrors,
    cefr,
    recentSessionSignals: recentSessionSignals.slice(0, 5),
    nextObjectivesCount: bundle.tasks.filter((t) => !t.completed).length,
  };
}
