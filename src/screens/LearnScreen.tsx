import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { ActiveRecallPanel } from '../components/ActiveRecallPanel.tsx';
import { getLanguageDefinition } from '../config/languages.ts';
import { getTranslations } from '../i18n/translations.ts';
import { isReviewDueToday, type Sm2Quality } from '../lib/spacedRepetition.ts';
import type {
  CefrLevel,
  LanguageBundle,
  LearnSection,
  MistakeCategory,
  SkillStatus,
  UiLanguage,
  VocabularyMastery,
  VocabularyType,
} from '../types/domain.ts';

interface LearnScreenProps {
  uiLanguage: UiLanguage;
  languageCode: string;
  currentLevel: CefrLevel;
  explanationLanguage: UiLanguage;
  bundle: LanguageBundle;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  onAddWord: (input: {
    term: string;
    translation: string;
    pronunciationGuide?: string;
    exampleSentence?: string;
    vocabType: VocabularyType;
  }) => Promise<void>;
  onCycleWordMastery: (wordId: string, next: VocabularyMastery) => Promise<void>;
  onToggleWordType: (wordId: string, nextType: VocabularyType) => Promise<void>;
  onDeleteWord: (wordId: string) => Promise<void>;
  onAddSkill: (
    type: 'grammarSkills' | 'pronunciationSkills',
    title: string,
    description: string,
  ) => Promise<void>;
  onUpdateSkillStatus: (
    type: 'grammarSkills' | 'pronunciationSkills',
    skillId: string,
    status: SkillStatus,
  ) => Promise<void>;
  onDeleteSkill: (
    type: 'grammarSkills' | 'pronunciationSkills',
    skillId: string,
  ) => Promise<void>;
  onAddReview: (prompt: string, answer: string) => Promise<void>;
  onRateReviewSm2: (itemId: string, quality: Sm2Quality) => Promise<void>;
  onDeleteReview: (itemId: string) => Promise<void>;
  onAddMistake: (input: {
    originalText: string;
    correctedText: string;
    explanation: string;
    category: MistakeCategory;
  }) => Promise<void>;
  onToggleMistakeResolved: (mistakeId: string, resolved: boolean) => Promise<void>;
  onDeleteMistake: (mistakeId: string) => Promise<void>;
}

const SECTIONS: LearnSection[] = ['vocabulary', 'grammar', 'pronunciation', 'review'];
const MISTAKE_CATEGORIES: MistakeCategory[] = [
  'grammar',
  'vocabulary',
  'pronunciation',
  'word_order',
  'naturalness',
];
const SM2_OPTIONS: Array<{ quality: Sm2Quality; key: 'again' | 'hard' | 'good' | 'easy'; tone: string }> = [
  { quality: 0, key: 'again', tone: 'text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900' },
  { quality: 3, key: 'hard', tone: 'text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900' },
  { quality: 4, key: 'good', tone: 'text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900' },
  { quality: 5, key: 'easy', tone: 'text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-900' },
];

export function LearnScreen({
  uiLanguage,
  languageCode,
  currentLevel,
  explanationLanguage,
  bundle,
  getIdToken,
  onAddWord,
  onCycleWordMastery,
  onToggleWordType,
  onDeleteWord,
  onAddSkill,
  onUpdateSkillStatus,
  onDeleteSkill,
  onAddReview,
  onRateReviewSm2,
  onDeleteReview,
  onAddMistake,
  onToggleMistakeResolved,
  onDeleteMistake,
}: LearnScreenProps) {
  const t = getTranslations(uiLanguage);
  const langDef = getLanguageDefinition(languageCode);
  const [section, setSection] = useState<LearnSection>('vocabulary');

  // Vocab state
  const [term, setTerm] = useState('');
  const [translation, setTranslation] = useState('');
  const [pronunciationGuide, setPronunciationGuide] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [vocabType, setVocabType] = useState<VocabularyType>('passive');
  const [vocabFilter, setVocabFilter] = useState<'all' | 'passive' | 'active'>('all');

  // Skill state
  const [skillTitle, setSkillTitle] = useState('');
  const [skillDesc, setSkillDesc] = useState('');

  // Review state
  const [revPrompt, setRevPrompt] = useState('');
  const [revAnswer, setRevAnswer] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Mistake state
  const [origText, setOrigText] = useState('');
  const [corrText, setCorrText] = useState('');
  const [mistakeNote, setMistakeNote] = useState('');
  const [mistakeCategory, setMistakeCategory] = useState<MistakeCategory>('grammar');

  const vocabCounts = useMemo(() => {
    const active = bundle.vocabulary.filter((w) => w.vocabType === 'active').length;
    return {
      all: bundle.vocabulary.length,
      active,
      passive: bundle.vocabulary.length - active,
    };
  }, [bundle.vocabulary]);

  const filteredVocabulary = useMemo(() => {
    if (vocabFilter === 'active') return bundle.vocabulary.filter((w) => w.vocabType === 'active');
    if (vocabFilter === 'passive') return bundle.vocabulary.filter((w) => w.vocabType !== 'active');
    return bundle.vocabulary;
  }, [bundle.vocabulary, vocabFilter]);

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim() || !translation.trim()) return;
    await onAddWord({
      term: term.trim(),
      translation: translation.trim(),
      pronunciationGuide: pronunciationGuide.trim(),
      exampleSentence: exampleSentence.trim(),
      vocabType,
    });
    setTerm('');
    setTranslation('');
    setPronunciationGuide('');
    setExampleSentence('');
  };

  const handleAddSkill = async (
    e: React.FormEvent,
    type: 'grammarSkills' | 'pronunciationSkills',
  ) => {
    e.preventDefault();
    if (!skillTitle.trim()) return;
    await onAddSkill(type, skillTitle.trim(), skillDesc.trim());
    setSkillTitle('');
    setSkillDesc('');
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revPrompt.trim() || !revAnswer.trim()) return;
    await onAddReview(revPrompt.trim(), revAnswer.trim());
    setRevPrompt('');
    setRevAnswer('');
  };

  const handleAddMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origText.trim() || !corrText.trim()) return;
    await onAddMistake({
      originalText: origText.trim(),
      correctedText: corrText.trim(),
      explanation: mistakeNote.trim(),
      category: mistakeCategory,
    });
    setOrigText('');
    setCorrText('');
    setMistakeNote('');
  };

  const nextMastery = (m: VocabularyMastery): VocabularyMastery =>
    m === 'new' ? 'learning' : m === 'learning' ? 'mastered' : 'new';

  const nextSkillStatus = (s: SkillStatus): SkillStatus =>
    s === 'queued' ? 'practicing' : s === 'practicing' ? 'solid' : 'queued';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          {t.learn.title}
        </h1>
        <p className="text-xs text-[var(--ink-muted)]">
          {langDef.names[uiLanguage]}
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          <span className="font-mono">{currentLevel}</span>
        </p>
      </div>

      {/* Segmented filter tabs */}
      <div className="flex items-center gap-1 p-1 rounded-2xl bg-[var(--surface-muted)] overflow-x-auto">
        {SECTIONS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={`flex-1 min-h-[42px] px-3 text-xs sm:text-sm font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 ${
              section === key
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            {t.learn.tabs[key]}
          </button>
        ))}
      </div>

      {/* VOCABULARY */}
      {section === 'vocabulary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => void handleAddWord(e)}
            className="lg:col-span-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-3"
          >
            <h2 className="font-display text-base font-semibold">{t.learn.addWordTitle}</h2>
            <input
              type="text"
              required
              maxLength={120}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={t.learn.termPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <input
              type="text"
              required
              maxLength={200}
              value={translation}
              onChange={(e) => setTranslation(e.target.value)}
              placeholder={t.learn.translationPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <input
              type="text"
              maxLength={120}
              value={pronunciationGuide}
              onChange={(e) => setPronunciationGuide(e.target.value)}
              placeholder={t.learn.pronunciationPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <input
              type="text"
              maxLength={320}
              value={exampleSentence}
              onChange={(e) => setExampleSentence(e.target.value)}
              placeholder={t.learn.examplePlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
              {(['passive', 'active'] as VocabularyType[]).map((vt) => (
                <button
                  key={vt}
                  type="button"
                  onClick={() => setVocabType(vt)}
                  className={`flex-1 min-h-[36px] text-xs font-medium rounded-lg transition-colors ${
                    vocabType === vt
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {vt === 'active' ? t.learn.activeVocab : t.learn.passiveVocab}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium transition-opacity hover:opacity-90"
            >
              <Plus className="w-4 h-4" />
              <span>{t.learn.saveWord}</span>
            </button>
          </form>

          <section className="lg:col-span-7 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
              {(
                [
                  { id: 'all', label: `${t.learn.allVocab} (${vocabCounts.all})` },
                  { id: 'active', label: `${t.learn.activeVocab} (${vocabCounts.active})` },
                  { id: 'passive', label: `${t.learn.passiveVocab} (${vocabCounts.passive})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVocabFilter(tab.id)}
                  className={`flex-1 min-h-[36px] px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    vocabFilter === tab.id
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredVocabulary.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)] py-4">{t.learn.emptyVocab}</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {filteredVocabulary.map((word) => {
                  const isActiveWord = word.vocabType === 'active';
                  return (
                    <li key={word.id} className="py-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-base font-semibold text-[var(--ink)] break-words">
                          {word.term}
                        </p>
                        <p className="text-sm text-[var(--ink-muted)]">{word.translation}</p>
                        {(word.pronunciationGuide || word.exampleSentence) && (
                          <p className="text-xs text-[var(--ink-muted)] opacity-85">
                            {[word.pronunciationGuide, word.exampleSentence]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                          <span className="font-mono">{word.level}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              isActiveWord
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {isActiveWord ? t.learn.activeVocab : t.learn.passiveVocab}
                          </span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => void onCycleWordMastery(word.id, nextMastery(word.mastery))}
                            className="font-medium text-[var(--ink)] underline underline-offset-4 hover:opacity-75"
                          >
                            {t.learn.masteryLabels[word.mastery]}
                          </button>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() =>
                              void onToggleWordType(word.id, isActiveWord ? 'passive' : 'active')
                            }
                            className="inline-flex items-center gap-1 font-medium text-[var(--ink)] hover:opacity-75"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>
                              {isActiveWord ? t.learn.moveToPassive : t.learn.promoteToActive}
                            </span>
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void onDeleteWord(word.id)}
                        aria-label={t.common.delete}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* GRAMMAR & PRONUNCIATION */}
      {(section === 'grammar' || section === 'pronunciation') && (() => {
        const type = section === 'grammar' ? 'grammarSkills' : 'pronunciationSkills';
        const items = section === 'grammar' ? bundle.grammarSkills : bundle.pronunciationSkills;
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={(e) => void handleAddSkill(e, type)}
              className="lg:col-span-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-3"
            >
              <h2 className="font-display text-base font-semibold">
                {section === 'grammar' ? t.learn.addGrammarTitle : t.learn.addPronunciationTitle}
              </h2>
              <input
                type="text"
                required
                maxLength={140}
                value={skillTitle}
                onChange={(e) => setSkillTitle(e.target.value)}
                placeholder={t.learn.skillTitlePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <textarea
                rows={3}
                maxLength={400}
                value={skillDesc}
                onChange={(e) => setSkillDesc(e.target.value)}
                placeholder={t.learn.skillDescPlaceholder}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                <span>{t.learn.saveSkill}</span>
              </button>
            </form>

            <section className="lg:col-span-7 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
              {items.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)] py-4">
                  {section === 'grammar' ? t.learn.emptyGrammar : t.learn.emptyPronunciation}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--line)]">
                  {items.map((skill) => (
                    <li key={skill.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <p className="text-base font-semibold text-[var(--ink)]">{skill.title}</p>
                          {skill.description && (
                            <p className="text-sm text-[var(--ink-muted)]">{skill.description}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteSkill(type, skill.id)}
                          aria-label={t.common.delete}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${skill.confidencePct}%`,
                              backgroundColor: langDef.accentHex,
                            }}
                          />
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                          {skill.confidencePct}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateSkillStatus(type, skill.id, nextSkillStatus(skill.status))
                          }
                          className="text-xs font-medium text-[var(--ink)] underline underline-offset-4 whitespace-nowrap shrink-0"
                        >
                          {t.learn.skillStatus[skill.status]}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        );
      })()}

      {/* REVIEW & CORRECTIONS */}
      {section === 'review' && (
        <div className="space-y-5">
          <ActiveRecallPanel
            uiLanguage={uiLanguage}
            languageCode={languageCode}
            currentLevel={currentLevel}
            explanationLanguage={explanationLanguage}
            vocabulary={bundle.vocabulary}
            reviewItems={bundle.reviewItems}
            getIdToken={getIdToken}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* Spaced repetition queue */}
            <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">{t.learn.addReviewTitle}</h2>
              <form onSubmit={(e) => void handleAddReview(e)} className="space-y-2.5">
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={revPrompt}
                  onChange={(e) => setRevPrompt(e.target.value)}
                  placeholder={t.learn.reviewPromptPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={revAnswer}
                  onChange={(e) => setRevAnswer(e.target.value)}
                  placeholder={t.learn.reviewAnswerPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium"
                >
                  {t.learn.saveReview}
                </button>
              </form>

              {bundle.reviewItems.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)] pt-2">{t.learn.emptyReview}</p>
              ) : (
                <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                  {bundle.reviewItems.map((item) => {
                    const revealed = Boolean(revealedIds[item.id]);
                    const isDue = isReviewDueToday(item.nextDueDateKey, item.status);
                    return (
                      <li key={item.id} className="py-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold text-[var(--ink)]">{item.prompt}</p>
                            {revealed && (
                              <p className="text-sm text-[var(--ink-muted)]">{item.answer}</p>
                            )}
                            <p className="text-xs text-[var(--ink-muted)] font-mono flex flex-wrap items-center gap-1.5">
                              <span className={isDue ? 'text-amber-700 dark:text-amber-400 font-semibold' : ''}>
                                {item.dueLabel}
                              </span>
                              {item.repetitions !== undefined && item.repetitions > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>#{item.repetitions}</span>
                                </>
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void onDeleteReview(item.id)}
                            aria-label={t.common.delete}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink)] hover:opacity-75"
                        >
                          {revealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>{revealed ? t.learn.hideAnswer : t.learn.showAnswer}</span>
                        </button>

                        <div className="grid grid-cols-4 gap-1.5 pt-1">
                          {SM2_OPTIONS.map((opt) => (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => void onRateReviewSm2(item.id, opt.quality)}
                              className={`min-h-[36px] rounded-lg border bg-[var(--canvas)] px-1.5 text-[11px] font-medium hover:bg-[var(--surface-muted)] transition-colors ${opt.tone}`}
                            >
                              {t.learn.sm2Buttons[opt.key]}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Corrections log */}
            <section className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">{t.learn.addMistakeTitle}</h2>
              <form onSubmit={(e) => void handleAddMistake(e)} className="space-y-2.5">
                <select
                  value={mistakeCategory}
                  onChange={(e) => setMistakeCategory(e.target.value as MistakeCategory)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)]"
                >
                  {MISTAKE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {t.learn.mistakeCategories[cat]}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  maxLength={320}
                  value={origText}
                  onChange={(e) => setOrigText(e.target.value)}
                  placeholder={t.learn.mistakeOriginal}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="text"
                  required
                  maxLength={320}
                  value={corrText}
                  onChange={(e) => setCorrText(e.target.value)}
                  placeholder={t.learn.mistakeCorrected}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <input
                  type="text"
                  maxLength={600}
                  value={mistakeNote}
                  onChange={(e) => setMistakeNote(e.target.value)}
                  placeholder={t.learn.mistakeNote}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] text-[var(--ink)] hover:bg-[var(--surface-muted)] text-sm font-medium"
                >
                  {t.learn.saveMistake}
                </button>
              </form>

              {bundle.mistakes.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)] pt-2">{t.learn.emptyMistakes}</p>
              ) : (
                <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                  {bundle.mistakes.map((m) => (
                    <li key={m.id} className="py-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-[11px] font-medium text-[var(--ink-muted)] uppercase tracking-wide">
                            {t.learn.mistakeCategories[m.category] ?? m.category}
                          </p>
                          <p className="text-sm line-through text-[var(--ink-muted)]">
                            {m.originalText}
                          </p>
                          <p className="text-sm font-semibold text-[var(--ink)]">{m.correctedText}</p>
                          {m.explanation && (
                            <p className="text-xs text-[var(--ink-muted)]">{m.explanation}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteMistake(m.id)}
                          aria-label={t.common.delete}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-rose-600 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onToggleMistakeResolved(m.id, !m.resolved)}
                        className="text-xs font-medium text-[var(--ink)] underline underline-offset-4"
                      >
                        {m.resolved ? t.learn.resolved : t.learn.activeMistake}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
