import type { ReviewStatus } from '../types/domain.ts';

export type Sm2Quality = 0 | 3 | 4 | 5;

export interface Sm2Result {
  nextIntervalDays: number;
  nextEaseFactorX100: number;
  nextRepetitions: number;
  nextDueDateKey: string;
  dueLabel: string;
  status: ReviewStatus;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeNextSm2(params: {
  quality: Sm2Quality;
  currentIntervalDays?: number;
  currentEaseFactorX100?: number;
  currentRepetitions?: number;
}): Sm2Result {
  const q = Math.max(0, Math.min(5, Math.round(params.quality)));
  let ease = (params.currentEaseFactorX100 ?? 250) / 100;
  let reps = Math.max(0, params.currentRepetitions ?? 0);
  const prevInterval = Math.max(1, params.currentIntervalDays ?? 1);

  let nextIntervalDays = 1;
  let status: ReviewStatus = 'scheduled';

  if (q < 3) {
    // Forgot / needs immediate reinforcement
    reps = 0;
    nextIntervalDays = 1;
    status = 'due';
  } else {
    if (reps === 0) {
      nextIntervalDays = q === 5 ? 3 : 1;
    } else if (reps === 1) {
      nextIntervalDays = q === 3 ? 3 : q === 5 ? 8 : 6;
    } else {
      const multiplier = q === 3 ? Math.max(1.2, ease * 0.85) : q === 5 ? ease * 1.25 : ease;
      nextIntervalDays = Math.round(prevInterval * multiplier);
    }
    reps += 1;
    status = 'reviewed';
  }

  ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const nextEaseFactorX100 = Math.max(130, Math.min(350, Math.round(ease * 100)));
  nextIntervalDays = Math.max(1, Math.min(365, nextIntervalDays));

  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + (q < 3 ? 0 : nextIntervalDays));
  const nextDueDateKey = formatLocalDateKey(dueDate);
  const dueLabel = q < 3 ? 'Today' : `+${nextIntervalDays}d`;

  return {
    nextIntervalDays,
    nextEaseFactorX100,
    nextRepetitions: reps,
    nextDueDateKey,
    dueLabel,
    status,
  };
}

export function isReviewDueToday(nextDueDateKey?: string, status?: ReviewStatus): boolean {
  if (status === 'due' || !nextDueDateKey) return true;
  return nextDueDateKey <= formatLocalDateKey(new Date());
}
