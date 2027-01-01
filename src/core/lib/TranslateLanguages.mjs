/**
 * Languages for 'Translate'. Any of its translators also takes a code that is typed in.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/** Names and codes. The names are also used in the prompt for the Large model. */
const NAMES = {
    af: "Afrikaans", sq: "Albanian", am: "Amharic", ar: "Arabic", hy: "Armenian", as: "Assamese",
    az: "Azerbaijani", ba: "Bashkir", eu: "Basque", be: "Belarusian", bn: "Bengali", bs: "Bosnian",
    bg: "Bulgarian", my: "Burmese", yue: "Cantonese", ca: "Catalan", ceb: "Cebuano",
    zh: "Chinese", "zh-Hant": "Traditional Chinese", hr: "Croatian", cs: "Czech", da: "Danish", nl: "Dutch",
    en: "English", eo: "Esperanto", et: "Estonian", tl: "Filipino", fi: "Finnish", fr: "French",
    gl: "Galician", ka: "Georgian", de: "German", el: "Greek", gu: "Gujarati", ht: "Haitian Creole",
    he: "Hebrew", hi: "Hindi", hu: "Hungarian", is: "Icelandic", id: "Indonesian", ga: "Irish",
    it: "Italian", ja: "Japanese", jv: "Javanese", kn: "Kannada", kk: "Cyrillic Kazakh", km: "Khmer",
    ko: "Korean", ku: "Kurdish", ckb: "Central Kurdish", ky: "Kyrgyz", lo: "Lao", lv: "Latvian",
    lt: "Lithuanian", lb: "Luxembourgish", mk: "Macedonian", mg: "Malagasy", ms: "Malay",
    ml: "Malayalam", mt: "Maltese", mr: "Marathi", mn: "Cyrillic Mongolian", ne: "Nepali",
    no: "Norwegian", nn: "Norwegian Nynorsk", or: "Odia", ps: "Pashto", fa: "Persian", pl: "Polish",
    pt: "Portuguese", pa: "Punjabi", ro: "Romanian", ru: "Russian", sa: "Sanskrit",
    gd: "Scottish Gaelic", sr: "Serbian", sd: "Sindhi", si: "Sinhala", sk: "Slovak", sl: "Slovenian",
    so: "Somali", es: "Spanish", su: "Sundanese", sw: "Swahili", sv: "Swedish", tg: "Tajik",
    ta: "Tamil", tt: "Tatar", te: "Telugu", th: "Thai", bo: "Tibetan", tr: "Turkish", tk: "Turkmen",
    uk: "Ukrainian", ur: "Urdu", ug: "Uyghur", uz: "Uzbek", vi: "Vietnamese", war: "Waray",
    cy: "Welsh", yi: "Yiddish"
};

/** Other codes for the languages above */
const ALIASES = {
    "nb": "no", "iw": "he", "fil": "tl", "zh-tw": "zh-Hant", "zh-hk": "zh-Hant", "zh-hant": "zh-Hant"
};

/** The languages as argument values, in alphabetical order */
export const LANGUAGES = Object.entries(NAMES)
    .map(([value, name]) => ({ name: `${name} (${value})`, value }))
    .sort((a, b) => a.name < b.name ? -1 : 1);

/**
 * Returns the code used here for a language, such as "no" for "nb" or "en" for "en-GB".
 *
 * @param {string} lang
 * @returns {string}
 */
export function languageCode(lang) {
    const lower = lang.toLowerCase();
    const base = lower.split("-")[0];
    return ALIASES[lower] || ALIASES[base] || base;
}

/**
 * Returns the English name of a language in the list.
 *
 * @param {string} lang - Language code.
 * @returns {string|undefined}
 */
export function languageName(lang) {
    return NAMES[languageCode(lang)];
}
