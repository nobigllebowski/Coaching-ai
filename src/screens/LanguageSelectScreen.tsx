import { Check, X } from 'lucide-react';
import { LEVEL_METADATA, SUPPORTED_LANGUAGES } from '../config/languages.ts';
import { getTranslations } from '../i18n/translations.ts';
import type { LanguageProfileRecord, UiLanguage } from '../types/domain.ts';
import { SafeImage } from '../components/SafeImage.tsx';

interface LanguageSelectScreenProps {
  open: boolean;
  uiLanguage: UiLanguage;
  activeLanguageCode: string;
  languageProfiles: Record<string, LanguageProfileRecord>;
  onSelect: (code: string) => Promise<void>;
  onClose: () => void;
}

export function LanguageSelectScreen({
  open,
  uiLanguage,
  activeLanguageCode,
  languageProfiles,
  onSelect,
  onClose,
}: LanguageSelectScreenProps) {
  if (!open) return null;
  const t = getTranslations(uiLanguage);

  const explLabel = (code: UiLanguage) =>
    code === 'ru' ? 'Русский' : code === 'ro' ? 'Română' : 'English';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/50 backdrop-blur-sm md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={t.languages.title}
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-5 sm:p-7 space-y-6">
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto md:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight">{t.languages.title}</h2>
            <p className="text-sm text-[var(--ink-muted)]">{t.languages.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--line)] flex items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-muted)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const lp = languageProfiles[lang.code];
            const isActive = lang.code === activeLanguageCode;
            const current = lp?.currentLevel ?? 'A0';
            const target = lp?.targetLevel ?? 'B1';

            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => void onSelect(lang.code)}
                className={`text-left overflow-hidden rounded-2xl border transition-colors flex flex-col ${
                  isActive
                    ? 'border-slate-900 dark:border-slate-100 bg-[var(--surface)]'
                    : 'border-[var(--line)] bg-[var(--canvas)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <div className="relative h-36 w-full overflow-hidden">
                  <SafeImage
                    src={lang.heroImagePath}
                    alt={lang.names[uiLanguage]}
                    className="w-full h-full object-cover"
                    fallbackLabel={lang.names[uiLanguage]}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                    <div>
                      <p className="font-display text-lg font-bold">{lang.names[uiLanguage]}</p>
                      <p className="text-xs opacity-85">{lang.variantLabels[uiLanguage]}</p>
                    </div>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium bg-white/20 backdrop-blur-sm px-2.5 py-1 rounded-lg">
                        <Check className="w-3.5 h-3.5" />
                        {t.languages.active}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                    {lang.description[uiLanguage]}
                  </p>
                  <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-muted)] tabular-nums">
                    <span className="font-mono font-semibold text-[var(--ink)]">
                      {current} → {target}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{LEVEL_METADATA[current].label[uiLanguage]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t.languages.explanationLang}: {explLabel(lp?.explanationLanguage ?? 'ru')}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[var(--ink-muted)] tabular-nums">
                    {lp?.totalMinutes ?? 0} {t.home.minutes} · {lp?.sessionsCount ?? 0} {t.home.sessions}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--line)]">
          {t.languages.addFutureNote}
        </p>
      </div>
    </div>
  );
}
