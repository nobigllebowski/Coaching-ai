import { LogIn, ShieldCheck } from 'lucide-react';
import { STUDIO_HERO_IMAGE_PATH, SUPPORTED_LANGUAGES } from '../config/languages.ts';
import { getTranslations, UI_LANGUAGE_OPTIONS } from '../i18n/translations.ts';
import type { UiLanguage } from '../types/domain.ts';
import { SafeImage } from './SafeImage.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthGateProps {
  uiLanguage: UiLanguage;
  onChangeUiLanguage: (lang: UiLanguage) => void;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
}

export function AuthGate({
  uiLanguage,
  onChangeUiLanguage,
  signingIn,
  authError,
  onSignIn,
}: AuthGateProps) {
  const t = getTranslations(uiLanguage);

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
          {t.appName}
        </span>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
          {UI_LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => onChangeUiLanguage(opt.code)}
              className={`min-h-[34px] px-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                uiLanguage === opt.code
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {opt.code.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-8 lg:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-xs font-medium text-[var(--ink-muted)]">
              <span>{t.home.nextPhaseBadge}</span>
              <span className="mx-2" aria-hidden="true">
                ·
              </span>
              <span>A0–C2</span>
            </div>

            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight leading-[1.1] text-balance">
              {t.auth.headline}
            </h1>

            <p className="text-base sm:text-lg text-[var(--ink-muted)] leading-relaxed max-w-xl">
              {t.auth.subhead}
            </p>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-6 py-3 text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{signingIn ? t.auth.signingIn : t.auth.signInGoogle}</span>
              </button>
              <PWAInstallButton uiLanguage={uiLanguage} />
            </div>

            {authError && (
              <p className="text-sm text-rose-600 dark:text-rose-400">
                {authError === 'popup-blocked' ? t.auth.reauthHint : authError}
              </p>
            )}

            <div className="flex items-start gap-2.5 pt-2 text-xs text-[var(--ink-muted)] leading-relaxed">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--ink)]" />
              <span>{t.auth.privacyNote}</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] aspect-[16/10] lg:flex-1 lg:aspect-auto min-h-[260px]">
              <SafeImage
                src={STUDIO_HERO_IMAGE_PATH}
                alt="Multilingual AI Coach"
                className="w-full h-full object-cover"
                fallbackLabel={t.appName}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white space-y-2">
                <p className="text-xs opacity-85">
                  {SUPPORTED_LANGUAGES.map((l) => l.nativeName).join('  ·  ')}
                </p>
                <p className="font-display text-xl font-semibold">
                  {SUPPORTED_LANGUAGES[0].sampleGreeting.A0} / {SUPPORTED_LANGUAGES[1].sampleGreeting.A0}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <div
                  key={lang.code}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-1"
                >
                  <p className="font-display text-base font-semibold text-[var(--ink)]">
                    {lang.names[uiLanguage]}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] leading-snug">
                    {lang.variantLabels[uiLanguage]}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
