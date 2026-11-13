// Strings (§11). The language comes from the SITE's own key, read-only — `kidtopia:lang` is a
// contract with kidtopiaplay.com and this game never writes it — then the browser, then
// English. The play screen has no words; these are menus and screen-reader labels only.

import { en, type StringKey, type Table } from './en.js';
import { es } from './es.js';
import { de } from './de.js';
import { pt } from './pt.js';
import { fr } from './fr.js';
import { no } from './no.js';
import { ko } from './ko.js';
import { zh } from './zh.js';

export type { StringKey };
export type Lang = 'en' | 'es' | 'de' | 'pt' | 'fr' | 'no' | 'ko' | 'zh';

export const TABLES: Record<Lang, Table> = { en, es, de, pt, fr, no, ko, zh };
export const SITE_LANG_KEY = 'kidtopia:lang';

let current: Lang = 'en';
let blank = false;

function known(code: string | null | undefined): Lang | null {
  if (!code) return null;
  const base = code.toLowerCase().split(/[-_]/)[0] ?? '';
  // Norwegian arrives as nb or nn as often as no.
  const mapped = base === 'nb' || base === 'nn' ? 'no' : base;
  return mapped in TABLES ? (mapped as Lang) : null;
}

export function detectLang(): Lang {
  try {
    const stored = known(localStorage.getItem(SITE_LANG_KEY));
    if (stored) return stored;
  } catch {
    // A sandboxed frame can throw on storage; the browser's preference still works.
  }
  try {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      const k = known(l);
      if (k) return k;
    }
  } catch {
    // No navigator (tests): English.
  }
  return 'en';
}

export function setLang(lang: Lang): void {
  current = lang in TABLES ? lang : 'en';
}

export function getLang(): Lang {
  return current;
}

/** `?blank=1`: every string empty, to prove the game plays with no words (§11). */
export function setBlank(on: boolean): void {
  blank = on;
}

export function t(key: StringKey, params?: Record<string, string | number>): string {
  if (blank) return '';
  const value = TABLES[current][key] ?? en[key] ?? key;
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? `{${name}}`));
}
