export interface LanguageOption {
  name: string;
  nativeName: string;
  bcp47: string;
  region: 'Popular' | 'South Asian' | 'European' | 'East & SE Asian' | 'Middle East & Africa' | 'Americas & Other';
  rtl?: boolean;
  aliases?: string[];
}

export const WORLD_LANGUAGES: LanguageOption[] = [
  // Popular / Global
  { name: 'English', nativeName: 'English', bcp47: 'en-US', region: 'Popular', aliases: ['eng', 'en', 'us english', 'uk english'] },
  { name: 'Spanish', nativeName: 'Español', bcp47: 'es-ES', region: 'Popular', aliases: ['espanol', 'castilian', 'es'] },
  { name: 'French', nativeName: 'Français', bcp47: 'fr-FR', region: 'Popular', aliases: ['francais', 'fr'] },
  { name: 'Arabic', nativeName: 'العربية', bcp47: 'ar-SA', region: 'Popular', rtl: true, aliases: ['ar', 'msa'] },
  { name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', region: 'Popular', aliases: ['hi'] },
  { name: 'Mandarin Chinese', nativeName: '中文 (简体)', bcp47: 'zh-CN', region: 'Popular', aliases: ['chinese', 'mandarin', 'simplified chinese', 'zh'] },
  { name: 'Portuguese', nativeName: 'Português', bcp47: 'pt-BR', region: 'Popular', aliases: ['portugues', 'pt'] },
  { name: 'German', nativeName: 'Deutsch', bcp47: 'de-DE', region: 'Popular', aliases: ['deutsch', 'de'] },
  { name: 'Japanese', nativeName: '日本語', bcp47: 'ja-JP', region: 'Popular', aliases: ['nihongo', 'ja'] },
  { name: 'Korean', nativeName: '한국어', bcp47: 'ko-KR', region: 'Popular', aliases: ['hangul', 'ko'] },
  { name: 'Russian', nativeName: 'Русский', bcp47: 'ru-RU', region: 'Popular', aliases: ['ru'] },
  { name: 'Italian', nativeName: 'Italiano', bcp47: 'it-IT', region: 'Popular', aliases: ['it'] },

  // South Asian
  { name: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN', region: 'South Asian', aliases: ['ml'] },
  { name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', region: 'South Asian', aliases: ['ta'] },
  { name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', region: 'South Asian', aliases: ['te'] },
  { name: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', region: 'South Asian', aliases: ['kn'] },
  { name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', region: 'South Asian', aliases: ['bangla', 'bn'] },
  { name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', region: 'South Asian', aliases: ['mr'] },
  { name: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', region: 'South Asian', aliases: ['gu'] },
  { name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', bcp47: 'pa-IN', region: 'South Asian', aliases: ['pa'] },
  { name: 'Urdu', nativeName: 'اردو', bcp47: 'ur-PK', region: 'South Asian', rtl: true, aliases: ['ur'] },
  { name: 'Odia', nativeName: 'ଓଡ଼ିଆ', bcp47: 'or-IN', region: 'South Asian', aliases: ['oriya', 'or'] },
  { name: 'Assamese', nativeName: 'অসমীয়া', bcp47: 'as-IN', region: 'South Asian', aliases: ['as'] },
  { name: 'Nepali', nativeName: 'नेपाली', bcp47: 'ne-NP', region: 'South Asian', aliases: ['ne'] },
  { name: 'Sinhala', nativeName: 'සිංහල', bcp47: 'si-LK', region: 'South Asian', aliases: ['sinhalese', 'si'] },
  { name: 'Konkani', nativeName: 'कोंकणी', bcp47: 'kok-IN', region: 'South Asian' },
  { name: 'Sindhi', nativeName: 'سنڌي', bcp47: 'sd-PK', region: 'South Asian', rtl: true },
  { name: 'Kashmiri', nativeName: 'कॉशुर / کٲشُر', bcp47: 'ks-IN', region: 'South Asian', rtl: true },
  { name: 'Sanskrit', nativeName: 'संस्कृतम्', bcp47: 'sa-IN', region: 'South Asian' },
  { name: 'Maithili', nativeName: 'मैथिली', bcp47: 'mai-IN', region: 'South Asian' },
  { name: 'Bhojpuri', nativeName: 'भोजपुरी', bcp47: 'bho-IN', region: 'South Asian' },
  { name: 'Pashto', nativeName: 'پښتو', bcp47: 'ps-AF', region: 'South Asian', rtl: true },

  // East & Southeast Asian
  { name: 'Traditional Chinese', nativeName: '中文 (繁體)', bcp47: 'zh-TW', region: 'East & SE Asian', aliases: ['taiwanese mandarin', 'zh-tw', 'zh-hk'] },
  { name: 'Cantonese', nativeName: '粵語', bcp47: 'yue-HK', region: 'East & SE Asian', aliases: ['yue'] },
  { name: 'Indonesian', nativeName: 'Bahasa Indonesia', bcp47: 'id-ID', region: 'East & SE Asian', aliases: ['bahasa', 'id'] },
  { name: 'Malay', nativeName: 'Bahasa Melayu', bcp47: 'ms-MY', region: 'East & SE Asian', aliases: ['ms'] },
  { name: 'Vietnamese', nativeName: 'Tiếng Việt', bcp47: 'vi-VN', region: 'East & SE Asian', aliases: ['vi'] },
  { name: 'Thai', nativeName: 'ไทย', bcp47: 'th-TH', region: 'East & SE Asian', aliases: ['th'] },
  { name: 'Filipino', nativeName: 'Filipino / Tagalog', bcp47: 'fil-PH', region: 'East & SE Asian', aliases: ['tagalog', 'tl', 'fil'] },
  { name: 'Burmese', nativeName: 'မြန်မာဘာသာ', bcp47: 'my-MM', region: 'East & SE Asian', aliases: ['myanmar', 'my'] },
  { name: 'Khmer', nativeName: 'ខ្មែរ', bcp47: 'km-KH', region: 'East & SE Asian', aliases: ['cambodian', 'km'] },
  { name: 'Lao', nativeName: 'ລາວ', bcp47: 'lo-LA', region: 'East & SE Asian', aliases: ['lo'] },
  { name: 'Mongolian', nativeName: 'Монгол', bcp47: 'mn-MN', region: 'East & SE Asian', aliases: ['mn'] },
  { name: 'Javanese', nativeName: 'Basa Jawa', bcp47: 'jv-ID', region: 'East & SE Asian' },
  { name: 'Cebuano', nativeName: 'Cebuano', bcp47: 'ceb-PH', region: 'East & SE Asian' },

  // European
  { name: 'Dutch', nativeName: 'Nederlands', bcp47: 'nl-NL', region: 'European', aliases: ['nl'] },
  { name: 'Polish', nativeName: 'Polski', bcp47: 'pl-PL', region: 'European', aliases: ['pl'] },
  { name: 'Ukrainian', nativeName: 'Українська', bcp47: 'uk-UA', region: 'European', aliases: ['uk'] },
  { name: 'Turkish', nativeName: 'Türkçe', bcp47: 'tr-TR', region: 'European', aliases: ['tr'] },
  { name: 'Greek', nativeName: 'Ελληνικά', bcp47: 'el-GR', region: 'European', aliases: ['el'] },
  { name: 'Swedish', nativeName: 'Svenska', bcp47: 'sv-SE', region: 'European', aliases: ['sv'] },
  { name: 'Norwegian', nativeName: 'Norsk', bcp47: 'nb-NO', region: 'European', aliases: ['nb', 'no'] },
  { name: 'Danish', nativeName: 'Dansk', bcp47: 'da-DK', region: 'European', aliases: ['da'] },
  { name: 'Finnish', nativeName: 'Suomi', bcp47: 'fi-FI', region: 'European', aliases: ['fi'] },
  { name: 'Czech', nativeName: 'Čeština', bcp47: 'cs-CZ', region: 'European', aliases: ['cs'] },
  { name: 'Slovak', nativeName: 'Slovenčina', bcp47: 'sk-SK', region: 'European', aliases: ['sk'] },
  { name: 'Hungarian', nativeName: 'Magyar', bcp47: 'hu-HU', region: 'European', aliases: ['hu'] },
  { name: 'Romanian', nativeName: 'Română', bcp47: 'ro-RO', region: 'European', aliases: ['ro'] },
  { name: 'Bulgarian', nativeName: 'Български', bcp47: 'bg-BG', region: 'European', aliases: ['bg'] },
  { name: 'Croatian', nativeName: 'Hrvatski', bcp47: 'hr-HR', region: 'European', aliases: ['hr'] },
  { name: 'Serbian', nativeName: 'Српски', bcp47: 'sr-RS', region: 'European', aliases: ['sr'] },
  { name: 'Slovenian', nativeName: 'Slovenščina', bcp47: 'sl-SI', region: 'European', aliases: ['sl'] },
  { name: 'Catalan', nativeName: 'Català', bcp47: 'ca-ES', region: 'European', aliases: ['ca'] },
  { name: 'Basque', nativeName: 'Euskara', bcp47: 'eu-ES', region: 'European' },
  { name: 'Galician', nativeName: 'Galego', bcp47: 'gl-ES', region: 'European' },
  { name: 'Welsh', nativeName: 'Cymraeg', bcp47: 'cy-GB', region: 'European' },
  { name: 'Irish', nativeName: 'Gaeilge', bcp47: 'ga-IE', region: 'European' },
  { name: 'Lithuanian', nativeName: 'Lietuvių', bcp47: 'lt-LT', region: 'European' },
  { name: 'Latvian', nativeName: 'Latviešu', bcp47: 'lv-LV', region: 'European' },
  { name: 'Estonian', nativeName: 'Eesti', bcp47: 'et-EE', region: 'European' },
  { name: 'Icelandic', nativeName: 'Íslenska', bcp47: 'is-IS', region: 'European' },
  { name: 'Albanian', nativeName: 'Shqip', bcp47: 'sq-AL', region: 'European' },
  { name: 'Bosnian', nativeName: 'Bosanski', bcp47: 'bs-BA', region: 'European' },
  { name: 'Macedonian', nativeName: 'Македонски', bcp47: 'mk-MK', region: 'European' },
  { name: 'Georgian', nativeName: 'ქართული', bcp47: 'ka-GE', region: 'European' },
  { name: 'Armenian', nativeName: 'Հայերեն', bcp47: 'hy-AM', region: 'European' },

  // Middle East & Africa
  { name: 'Persian', nativeName: 'فارسی', bcp47: 'fa-IR', region: 'Middle East & Africa', rtl: true, aliases: ['farsi', 'fa'] },
  { name: 'Hebrew', nativeName: 'עברית', bcp47: 'he-IL', region: 'Middle East & Africa', rtl: true, aliases: ['he', 'iw'] },
  { name: 'Kurdish', nativeName: 'کوردی / Kurdî', bcp47: 'ku-IQ', region: 'Middle East & Africa', rtl: true },
  { name: 'Azerbaijani', nativeName: 'Azərbaycan', bcp47: 'az-AZ', region: 'Middle East & Africa', aliases: ['azeri'] },
  { name: 'Kazakh', nativeName: 'Қазақ тілі', bcp47: 'kk-KZ', region: 'Middle East & Africa' },
  { name: 'Uzbek', nativeName: 'Oʻzbek', bcp47: 'uz-UZ', region: 'Middle East & Africa' },
  { name: 'Swahili', nativeName: 'Kiswahili', bcp47: 'sw-KE', region: 'Middle East & Africa', aliases: ['sw'] },
  { name: 'Amharic', nativeName: 'አማርኛ', bcp47: 'am-ET', region: 'Middle East & Africa', aliases: ['am'] },
  { name: 'Yoruba', nativeName: 'Yorùbá', bcp47: 'yo-NG', region: 'Middle East & Africa' },
  { name: 'Igbo', nativeName: 'Igbo', bcp47: 'ig-NG', region: 'Middle East & Africa' },
  { name: 'Hausa', nativeName: 'Hausa', bcp47: 'ha-NG', region: 'Middle East & Africa' },
  { name: 'Somali', nativeName: 'Soomaali', bcp47: 'so-SO', region: 'Middle East & Africa' },
  { name: 'Zulu', nativeName: 'isiZulu', bcp47: 'zu-ZA', region: 'Middle East & Africa' },
  { name: 'Xhosa', nativeName: 'isiXhosa', bcp47: 'xh-ZA', region: 'Middle East & Africa' },
  { name: 'Afrikaans', nativeName: 'Afrikaans', bcp47: 'af-ZA', region: 'Middle East & Africa' },
  { name: 'Malagasy', nativeName: 'Malagasy', bcp47: 'mg-MG', region: 'Middle East & Africa' },

  // Americas & Other
  { name: 'Haitian Creole', nativeName: 'Kreyòl ayisyen', bcp47: 'ht-HT', region: 'Americas & Other' },
  { name: 'Quechua', nativeName: 'Runasimi', bcp47: 'qu-PE', region: 'Americas & Other' },
  { name: 'Guarani', nativeName: 'Avañe’ẽ', bcp47: 'gn-PY', region: 'Americas & Other' },
  { name: 'Esperanto', nativeName: 'Esperanto', bcp47: 'eo', region: 'Americas & Other' },
  { name: 'Latin', nativeName: 'Latina', bcp47: 'la', region: 'Americas & Other' },
];

export function findLanguageMeta(input: string | undefined | null): LanguageOption | undefined {
  const norm = String(input ?? '').trim().toLowerCase();
  if (!norm) return undefined;
  return WORLD_LANGUAGES.find(
    (lang) =>
      lang.name.toLowerCase() === norm ||
      lang.nativeName.toLowerCase() === norm ||
      lang.bcp47.toLowerCase() === norm ||
      lang.aliases?.some((a) => a.toLowerCase() === norm)
  );
}

const RTL_SCRIPT_REGEX = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;

export function isRtlLanguage(language: string | undefined | null): boolean {
  const meta = findLanguageMeta(language);
  if (meta?.rtl) return true;
  const norm = String(language ?? '').trim().toLowerCase();
  return (
    norm.includes('arabic') ||
    norm.includes('urdu') ||
    norm.includes('hebrew') ||
    norm.includes('persian') ||
    norm.includes('farsi') ||
    norm.includes('pashto') ||
    norm.includes('sindhi') ||
    norm.includes('uyghur') ||
    norm.includes('yiddish') ||
    norm.includes('sorani') ||
    norm.includes('dhivehi')
  );
}

export function getTextDir(text: string | undefined | null, fallbackLanguage?: string): 'rtl' | 'ltr' {
  const sample = String(text ?? '').trim();
  if (sample) {
    // Check first strong directional characters to support mixed chat threads cleanly
    const firstStrong = sample.slice(0, 60);
    if (RTL_SCRIPT_REGEX.test(firstStrong)) return 'rtl';
  }
  return isRtlLanguage(fallbackLanguage) ? 'rtl' : 'ltr';
}
