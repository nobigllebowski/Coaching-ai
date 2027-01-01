import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { UiLanguage } from '../types/domain.ts';
import { getTranslations } from '../i18n/translations.ts';

export function OfflineIndicator({ uiLanguage }: { uiLanguage: UiLanguage }) {
  const isOnline = useOnlineStatus();
  const t = getTranslations(uiLanguage);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 z-50 flex items-center gap-2.5 rounded-xl bg-amber-600 text-white px-4 py-2.5 text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{t.common.offlineBanner}</span>
    </div>
  );
}
