import React, { useEffect, useState } from 'react';
import { LogOut, RotateCcw } from 'lucide-react';
import { CEFR_LEVELS, getLanguageDefinition, LEVEL_METADATA } from '../config/languages.ts';
import { getTranslations, UI_LANGUAGE_OPTIONS } from '../i18n/translations.ts';
import type {
  CefrLevel,
  CorrectionMode,
  LanguageProfileRecord,
  SpeechPace,
  ThemePreference,
  TutorStyle,
  UiLanguage,
  UserProfileRecord,
} from '../types/domain.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';

interface ProfileSettingsScreenProps {
  uiLanguage: UiLanguage;
  userEmail: string | null;
  userProfile: UserProfileRecord;
  languageProfile: LanguageProfileRecord;
  onSaveUserSettings: (patch: Partial<UserProfileRecord>) => Promise<void>;
  onSaveLanguageSettings: (patch: Partial<LanguageProfileRecord>) => Promise<void>;
  onResetLanguage: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileSettingsScreen({
  uiLanguage,
  userEmail,
  userProfile,
  languageProfile,
  onSaveUserSettings,
  onSaveLanguageSettings,
  onResetLanguage,
  onSignOut,
}: ProfileSettingsScreenProps) {
  const t = getTranslations(uiLanguage);
  const langDef = getLanguageDefinition(languageProfile.languageCode);

  // User profile form
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [interfaceLanguage, setInterfaceLanguage] = useState<UiLanguage>(
    userProfile.interfaceLanguage,
  );
  const [defaultExplanationLanguage, setDefaultExplanationLanguage] = useState<UiLanguage>(
    userProfile.defaultExplanationLanguage,
  );
  const [themePreference, setThemePreference] = useState<ThemePreference>(
    userProfile.themePreference,
  );
  const [storeAudioRecordings, setStoreAudioRecordings] = useState(
    userProfile.storeAudioRecordings,
  );
  const [saveTranscripts, setSaveTranscripts] = useState(userProfile.saveTranscripts);
  const [dailyReminderEnabled, setDailyReminderEnabled] = useState(
    userProfile.dailyReminderEnabled,
  );
  const [dailyReminderTime, setDailyReminderTime] = useState(userProfile.dailyReminderTime);
  const [userSavedMsg, setUserSavedMsg] = useState(false);
  const [userSaveError, setUserSaveError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  useEffect(() => {
    setDisplayName(userProfile.displayName);
    setInterfaceLanguage(userProfile.interfaceLanguage);
    setDefaultExplanationLanguage(userProfile.defaultExplanationLanguage);
    setThemePreference(userProfile.themePreference);
    setStoreAudioRecordings(userProfile.storeAudioRecordings);
    setSaveTranscripts(userProfile.saveTranscripts);
    setDailyReminderEnabled(userProfile.dailyReminderEnabled);
    setDailyReminderTime(userProfile.dailyReminderTime);
  }, [
    userProfile.userId,
    userProfile.displayName,
    userProfile.interfaceLanguage,
    userProfile.defaultExplanationLanguage,
    userProfile.themePreference,
    userProfile.storeAudioRecordings,
    userProfile.saveTranscripts,
    userProfile.dailyReminderEnabled,
    userProfile.dailyReminderTime,
  ]);

  // Active language profile form
  const [currentLevel, setCurrentLevel] = useState<CefrLevel>(languageProfile.currentLevel);
  const [targetLevel, setTargetLevel] = useState<CefrLevel>(languageProfile.targetLevel);
  const [explanationLanguage, setExplanationLanguage] = useState<UiLanguage>(
    languageProfile.explanationLanguage,
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(languageProfile.dailyGoalMinutes);
  const [tutorStyle, setTutorStyle] = useState<TutorStyle>(languageProfile.tutorStyle);
  const [speechPace, setSpeechPace] = useState<SpeechPace>(languageProfile.speechPace);
  const [correctionMode, setCorrectionMode] = useState<CorrectionMode>(
    languageProfile.correctionMode,
  );
  const [primaryGoalText, setPrimaryGoalText] = useState(languageProfile.primaryGoalText);
  const [langSavedMsg, setLangSavedMsg] = useState(false);
  const [langSaveError, setLangSaveError] = useState<string | null>(null);
  const [savingLang, setSavingLang] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setCurrentLevel(languageProfile.currentLevel);
    setTargetLevel(languageProfile.targetLevel);
    setExplanationLanguage(languageProfile.explanationLanguage);
    setDailyGoalMinutes(languageProfile.dailyGoalMinutes);
    setTutorStyle(languageProfile.tutorStyle);
    setSpeechPace(languageProfile.speechPace);
    setCorrectionMode(
      languageProfile.correctionMode === 'end_of_session'
        ? 'immersion'
        : languageProfile.correctionMode === 'during_pause'
          ? 'intensive'
          : languageProfile.correctionMode === 'after_turn'
            ? 'balanced'
            : languageProfile.correctionMode,
    );
    setPrimaryGoalText(languageProfile.primaryGoalText);
    setLangSavedMsg(false);
    setConfirmReset(false);
  }, [
    languageProfile.languageCode,
    languageProfile.currentLevel,
    languageProfile.targetLevel,
    languageProfile.explanationLanguage,
    languageProfile.dailyGoalMinutes,
    languageProfile.tutorStyle,
    languageProfile.speechPace,
    languageProfile.correctionMode,
    languageProfile.primaryGoalText,
  ]);

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setUserSaveError(null);
    setUserSavedMsg(false);
    try {
      await onSaveUserSettings({
        displayName: displayName.trim() || 'Learner',
        interfaceLanguage,
        defaultExplanationLanguage,
        themePreference,
        storeAudioRecordings,
        saveTranscripts,
        dailyReminderEnabled,
        dailyReminderTime,
      });
      setUserSavedMsg(true);
      setTimeout(() => setUserSavedMsg(false), 2500);
    } catch {
      setUserSaveError(t.common.error);
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveLang = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLang(true);
    setLangSaveError(null);
    setLangSavedMsg(false);
    try {
      await onSaveLanguageSettings({
        currentLevel,
        targetLevel,
        explanationLanguage,
        dailyGoalMinutes: Math.max(5, Math.min(180, Number(dailyGoalMinutes) || 15)),
        tutorStyle,
        speechPace,
        correctionMode,
        primaryGoalText: primaryGoalText.trim(),
      });
      setLangSavedMsg(true);
      setTimeout(() => setLangSavedMsg(false), 2500);
    } catch {
      setLangSaveError(t.common.error);
    } finally {
      setSavingLang(false);
    }
  };

  const handleResetLang = async () => {
    setLangSaveError(null);
    setSavingLang(true);
    try {
      await onResetLanguage();
      setConfirmReset(false);
    } catch {
      setLangSaveError(t.common.error);
    } finally {
      setSavingLang(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {t.profile.title}
          </h1>
          {userEmail && <p className="text-xs text-[var(--ink-muted)]">{userEmail}</p>}
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton uiLanguage={uiLanguage} compact />
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.auth.signOut}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Language-specific learning settings */}
        <form
          onSubmit={(e) => void handleSaveLang(e)}
          className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              {t.profile.languageSettingsSection}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {langDef.names[uiLanguage]} · {langDef.variantLabels[uiLanguage]}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.currentLevel}</span>
              <select
                value={currentLevel}
                onChange={(e) => setCurrentLevel(e.target.value as CefrLevel)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl} — {LEVEL_METADATA[lvl].label[uiLanguage]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.targetLevel}</span>
              <select
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value as CefrLevel)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl} — {LEVEL_METADATA[lvl].label[uiLanguage]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.explanationLanguageForTrack}</span>
              <select
                value={explanationLanguage}
                onChange={(e) => setExplanationLanguage(e.target.value as UiLanguage)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                {UI_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeName}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.dailyGoalMinutes}</span>
              <input
                type="number"
                min={5}
                max={180}
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 font-mono text-sm text-[var(--ink)] tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.tutorStyle}</span>
              <select
                value={tutorStyle}
                onChange={(e) => setTutorStyle(e.target.value as TutorStyle)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                <option value="supportive">{t.profile.tutorStyles.supportive}</option>
                <option value="conversational">{t.profile.tutorStyles.conversational}</option>
                <option value="structured">{t.profile.tutorStyles.structured}</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.speechPace}</span>
              <select
                value={speechPace}
                onChange={(e) => setSpeechPace(e.target.value as SpeechPace)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                <option value="slow">{t.profile.speechPaces.slow}</option>
                <option value="natural">{t.profile.speechPaces.natural}</option>
                <option value="brisk">{t.profile.speechPaces.brisk}</option>
              </select>
            </label>

            <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.correctionMode}</span>
              <select
                value={
                  correctionMode === 'end_of_session'
                    ? 'immersion'
                    : correctionMode === 'during_pause'
                      ? 'intensive'
                      : correctionMode === 'after_turn'
                        ? 'balanced'
                        : correctionMode
                }
                onChange={(e) => setCorrectionMode(e.target.value as CorrectionMode)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
              >
                <option value="immersion">{t.profile.correctionModes.immersion}</option>
                <option value="balanced">{t.profile.correctionModes.balanced}</option>
                <option value="intensive">{t.profile.correctionModes.intensive}</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1.5 text-xs text-[var(--ink-muted)]">
            <span>{t.profile.primaryGoal}</span>
            <input
              type="text"
              maxLength={280}
              value={primaryGoalText}
              onChange={(e) => setPrimaryGoalText(e.target.value)}
              placeholder={t.progress.addGoalPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={savingLang}
              className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-5 text-sm font-medium disabled:opacity-60"
            >
              {t.profile.saveLanguageSettings}
            </button>
            {langSavedMsg && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                {t.profile.saved}
              </span>
            )}
            {langSaveError && (
              <span className="text-xs text-rose-600 dark:text-rose-400">
                {langSaveError}
              </span>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--line)]">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.profile.deleteLanguageData}</span>
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={savingLang}
                  onClick={() => void handleResetLang()}
                  className="min-h-[40px] rounded-xl bg-rose-600 text-white px-4 text-xs font-medium disabled:opacity-60"
                >
                  {t.common.delete}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] rounded-xl border border-[var(--line)] px-4 text-xs font-medium"
                >
                  {t.common.cancel}
                </button>
              </div>
            )}
          </div>
        </form>

        {/* Global Account, UI Language, Theme, and Privacy */}
        <form
          onSubmit={(e) => void handleSaveUser(e)}
          className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{t.profile.uiSection}</h2>
            <label className="block space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.displayName}</span>
              <input
                type="text"
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3.5 text-sm text-[var(--ink)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
                <span>{t.profile.interfaceLanguage}</span>
                <select
                  value={interfaceLanguage}
                  onChange={(e) => setInterfaceLanguage(e.target.value as UiLanguage)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
                >
                  {UI_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.nativeName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 text-xs text-[var(--ink-muted)]">
                <span>{t.profile.defaultExplanationLanguage}</span>
                <select
                  value={defaultExplanationLanguage}
                  onChange={(e) => setDefaultExplanationLanguage(e.target.value as UiLanguage)}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--canvas)] px-3 text-sm text-[var(--ink)]"
                >
                  {UI_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.nativeName}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-1.5 text-xs text-[var(--ink-muted)]">
              <span>{t.profile.themeLabel}</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--surface-muted)]">
                {(['light', 'dark', 'system'] as ThemePreference[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setThemePreference(mode)}
                    className={`min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
                      themePreference === mode
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {mode === 'light'
                      ? t.profile.themeLight
                      : mode === 'dark'
                        ? t.profile.themeDark
                        : t.profile.themeSystem}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--line)] space-y-3">
            <h2 className="font-display text-lg font-semibold">{t.profile.privacySection}</h2>

            <label className="flex items-start justify-between gap-4 cursor-pointer py-1">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-[var(--ink)]">{t.profile.storeAudio}</p>
                <p className="text-xs text-[var(--ink-muted)]">{t.profile.storeAudioHint}</p>
              </div>
              <input
                type="checkbox"
                checked={storeAudioRecordings}
                onChange={(e) => setStoreAudioRecordings(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-slate-900 dark:accent-slate-100 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer py-1">
              <p className="text-sm font-medium text-[var(--ink)]">{t.profile.saveTranscripts}</p>
              <input
                type="checkbox"
                checked={saveTranscripts}
                onChange={(e) => setSaveTranscripts(e.target.checked)}
                className="w-5 h-5 accent-slate-900 dark:accent-slate-100 shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-4 py-1">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dailyReminderEnabled}
                  onChange={(e) => setDailyReminderEnabled(e.target.checked)}
                  className="w-5 h-5 accent-slate-900 dark:accent-slate-100 shrink-0"
                />
                <span className="text-sm font-medium text-[var(--ink)]">{t.profile.reminders}</span>
              </label>
              <input
                type="time"
                value={dailyReminderTime}
                onChange={(e) => setDailyReminderTime(e.target.value)}
                disabled={!dailyReminderEnabled}
                className="min-h-[40px] rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-2.5 text-sm font-mono disabled:opacity-40"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="submit"
              disabled={savingUser}
              className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-5 text-sm font-medium disabled:opacity-60"
            >
              {t.profile.saveProfile}
            </button>
            {userSavedMsg && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                {t.profile.saved}
              </span>
            )}
            {userSaveError && (
              <span className="text-xs text-rose-600 dark:text-rose-400">
                {userSaveError}
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
