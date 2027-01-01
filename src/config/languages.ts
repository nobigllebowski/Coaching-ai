import type { CefrLevel, LanguageDefinition, UiLanguage } from '../types/domain.ts';

export const CEFR_LEVELS: CefrLevel[] = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export interface LevelMeta {
  code: CefrLevel;
  isInternalStage?: boolean;
  label: Record<UiLanguage, string>;
  description: Record<UiLanguage, string>;
}

export const LEVEL_METADATA: Record<CefrLevel, LevelMeta> = {
  A0: {
    code: 'A0',
    isInternalStage: true,
    label: {
      ru: 'С нуля (внутренний этап)',
      en: 'Absolute beginner (internal stage)',
      ro: 'De la zero (etapă internă)',
    },
    description: {
      ru: 'Первые слова, звуки и короткие фразы с полной опорой на язык объяснений.',
      en: 'First words, sounds, and short phrases with full support in your explanation language.',
      ro: 'Primele cuvinte, sunete și fraze scurte cu sprijin complet.',
    },
  },
  A1: {
    code: 'A1',
    label: {
      ru: 'Начальный',
      en: 'Beginner',
      ro: 'Începător',
    },
    description: {
      ru: 'Знакомство, бытовые вопросы и простые ответы в медленном темпе.',
      en: 'Introductions, everyday questions, and simple slow-paced replies.',
      ro: 'Prezentări, întrebări zilnice și răspunsuri simple.',
    },
  },
  A2: {
    code: 'A2',
    label: {
      ru: 'Базовый',
      en: 'Elementary',
      ro: 'Elementar',
    },
    description: {
      ru: 'Свободное общение в типовых ситуациях: кафе, транспорт, работа, планы.',
      en: 'Handling common situations: cafés, travel, routines, and simple plans.',
      ro: 'Situații obișnuite: cafenea, transport, rutină și planuri simple.',
    },
  },
  B1: {
    code: 'B1',
    label: {
      ru: 'Средний',
      en: 'Intermediate',
      ro: 'Intermediar',
    },
    description: {
      ru: 'Уверенный диалог о личном опыте, мнениях и рабочих задачах.',
      en: 'Confident dialogue about experiences, opinions, and work topics.',
      ro: 'Conversații despre experiențe, opinii și subiecte de lucru.',
    },
  },
  B2: {
    code: 'B2',
    label: {
      ru: 'Выше среднего',
      en: 'Upper-Intermediate',
      ro: 'Intermediar avansat',
    },
    description: {
      ru: 'Спонтанная речь, аргументация и естественные разговорные обороты.',
      en: 'Spontaneous speech, clear arguments, and natural phrasing.',
      ro: 'Vorbire spontană, argumentare și expresii firești.',
    },
  },
  C1: {
    code: 'C1',
    label: {
      ru: 'Продвинутый',
      en: 'Advanced',
      ro: 'Avansat',
    },
    description: {
      ru: 'Гибкая речь со сложными оттенками смысла, юмором и точным стилем.',
      en: 'Flexible expression with nuanced tone, idioms, and precision.',
      ro: 'Exprimare flexibilă cu nuanțe subtile și precizie.',
    },
  },
  C2: {
    code: 'C2',
    label: {
      ru: 'Свободное владение',
      en: 'Mastery',
      ro: 'Maestrie',
    },
    description: {
      ru: 'Тонкое владение культурой речи, акцентом и профессиональным контекстом.',
      en: 'Effortless command of register, nuance, and native cadence.',
      ro: 'Stăpânire deplină a registrului și a ritmului natural.',
    },
  },
};

/**
 * Extensible language registry.
 * Adding a new language later (e.g., es, fr, de, it) only requires appending a record here.
 */
export const SUPPORTED_LANGUAGES: LanguageDefinition[] = [
  {
    code: 'en',
    defaultVariant: 'en-US',
    nativeName: 'English',
    names: {
      ru: 'Английский',
      en: 'English',
      ro: 'Engleză',
    },
    variantLabels: {
      ru: 'Американский английский',
      en: 'American English',
      ro: 'Engleză americană',
    },
    accentHex: '#1D4ED8',
    accentLightHex: '#EFF6FF',
    description: {
      ru: 'Современный разговорный американский английский с мягкой коррекцией произношения и ритма речи.',
      en: 'Contemporary American English with natural cadence and gentle pronunciation coaching.',
      ro: 'Engleză americană contemporană cu ritm firesc și ghidare pentru pronunție.',
    },
    sampleGreeting: {
      A0: 'Hi! My name is Alex.',
      A1: 'Good morning! How is your day going?',
      A2: 'Tell me about your favorite place to grab coffee.',
      B1: 'What is one skill you have enjoyed improving lately?',
      B2: 'How do you usually decide when to change a plan?',
      C1: 'Which subtle cultural habit surprised you most when speaking English?',
      C2: 'Let us unpack how tone shifts formality in spontaneous speech.',
    },
    sampleTranslationRu: {
      A0: 'Привет! Меня зовут Алекс.',
      A1: 'Доброе утро! Как проходит твой день?',
      A2: 'Расскажи про любимое место, где ты берёшь кофе.',
      B1: 'Какой навык тебе особенно нравится развивать сейчас?',
      B2: 'Как ты обычно решаешь, что пора поменять план?',
      C1: 'Какая тонкая культурная привычка удивила тебя в английской речи?',
      C2: 'Разберём, как интонация меняет стиль в живом разговоре.',
    },
    voicePresetName: 'Zephyr',
    heroImagePath: '/src/assets/images/english_track_card_1798795254757.jpg',
  },
  {
    code: 'ro',
    defaultVariant: 'ro-RO',
    nativeName: 'Română',
    names: {
      ru: 'Румынский',
      en: 'Romanian',
      ro: 'Română',
    },
    variantLabels: {
      ru: 'Современный стандартный румынский',
      en: 'Standard contemporary Romanian',
      ro: 'Română standard contemporană',
    },
    accentHex: '#0F766E',
    accentLightHex: '#F0FDFA',
    description: {
      ru: 'Живой стандартный румынский с вниманием к диакритике (ă, â, î, ș, ț), ударению и вежливым формам.',
      en: 'Standard contemporary Romanian with careful attention to diacritics, stress, and polite forms.',
      ro: 'Română standard contemporană cu atenție la diacritice, accent și forme de politețe.',
    },
    sampleGreeting: {
      A0: 'Bună! Mă numesc Mihai.',
      A1: 'Salut! Cum te simți astăzi?',
      A2: 'Ce îți place să faci în weekend?',
      B1: 'Povestește-mi puțin despre ultimul oraș pe care l-ai vizitat.',
      B2: 'Cum reușești să menții un ritm bun când înveți o limbă nouă?',
      C1: 'Ce nuanțe de politețe îți par cele mai interesante în limba română?',
      C2: 'Hai să discutăm despre felul în care registrul colocvial se îmbină cu cel formal.',
    },
    sampleTranslationRu: {
      A0: 'Привет! Меня зовут Михай.',
      A1: 'Привет! Как ты себя чувствуешь сегодня?',
      A2: 'Что тебе нравится делать на выходных?',
      B1: 'Расскажи немного о последнем городе, где ты побывал.',
      B2: 'Как тебе удаётся держать хороший темп при изучении нового языка?',
      C1: 'Какие оттенки вежливости кажутся тебе самыми интересными в румынском?',
      C2: 'Обсудим, как разговорный регистр сочетается с официальным.',
    },
    voicePresetName: 'Kore',
    heroImagePath: '/src/assets/images/romanian_track_card_1798795255612.jpg',
  },
];

export const STUDIO_HERO_IMAGE_PATH = '/src/assets/images/studio_hero_backdrop_1798795256030.jpg';

export function getLanguageDefinition(code: string): LanguageDefinition {
  const normalized = (code ?? '').trim().toLowerCase();
  const baseSubtag = normalized.split('-')[0];
  return (
    SUPPORTED_LANGUAGES.find(
      (lang) =>
        lang.code.toLowerCase() === normalized ||
        lang.defaultVariant.toLowerCase() === normalized ||
        lang.code.toLowerCase() === baseSubtag,
    ) ?? SUPPORTED_LANGUAGES[0]
  );
}

export function getDefaultLanguageCode(code?: string | null): string {
  if (code) {
    const normalized = code.trim().toLowerCase();
    const baseSubtag = normalized.split('-')[0];
    const match = SUPPORTED_LANGUAGES.find(
      (lang) =>
        lang.code.toLowerCase() === normalized ||
        lang.defaultVariant.toLowerCase() === normalized ||
        lang.code.toLowerCase() === baseSubtag,
    );
    if (match) return match.code;
  }
  return SUPPORTED_LANGUAGES[0].code;
}
