import { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { UiLanguage } from '../types/domain.ts';
import { getTranslations } from '../i18n/translations.ts';

interface PWAInstallButtonProps {
  uiLanguage: UiLanguage;
  compact?: boolean;
}

export function PWAInstallButton({ uiLanguage, compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);
  const t = getTranslations(uiLanguage);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 ${
          compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t.common.installButton}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIosGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--surface-muted)] ${
            compact ? 'min-h-[40px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>{t.home.installApp}</span>
        </button>

        {showIosGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowIosGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto sm:hidden" />
              <h3 className="text-lg font-semibold text-[var(--ink)]">{t.common.installIosTitle}</h3>
              <div className="space-y-2 text-sm text-[var(--ink-muted)] leading-relaxed">
                <p>{t.common.installIosStep1}</p>
                <p>{t.common.installIosStep2}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="min-h-[44px] w-full rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium transition-opacity hover:opacity-90"
              >
                {t.common.installIosDone}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
