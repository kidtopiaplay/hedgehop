import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from './en.js';
import { TABLES, detectLang, setBlank, setLang, t, type Lang } from './index.js';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('string tables (§11)', () => {
  const langs = Object.keys(TABLES) as Lang[];

  it('ship all eight site languages', () => {
    expect(langs.sort()).toEqual(['de', 'en', 'es', 'fr', 'ko', 'no', 'pt', 'zh']);
  });

  it.each(langs)('%s has exactly the English keys, each non-empty, with the same placeholders', (lang) => {
    const table = TABLES[lang];
    expect(Object.keys(table).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(table)) {
      expect(v.trim(), `${lang}.${k}`).not.toBe('');
      expect(holes(v), `${lang}.${k}`).toEqual(holes(en[k as keyof typeof en]));
    }
  });

  it('never translates the name', () => {
    for (const lang of langs) expect(TABLES[lang]['aria.game']).toContain('Hedgehop');
  });

  it('fills placeholders and can blank every string', () => {
    setLang('es');
    expect(t('looks.locked', { n: 25 })).toBe('Llega a la fila 25');
    setBlank(true);
    expect(t('pause.title')).toBe('');
    setBlank(false);
    setLang('en');
  });
});

describe('language detection', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stub = (stored: string | null, langs: string[], throws = false) => {
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => {
        if (throws) throw new Error('sandboxed');
        return k === 'kidtopia:lang' ? stored : null;
      },
    });
    vi.stubGlobal('navigator', { languages: langs, language: langs[0] });
  };

  it("reads the site's kidtopia:lang first", () => {
    stub('de', ['fr-FR']);
    expect(detectLang()).toBe('de');
  });

  it('then the browser, mapping nb/nn to Norwegian and regions to their language', () => {
    stub(null, ['nb-NO', 'en']);
    expect(detectLang()).toBe('no');
    stub(null, ['zh-CN']);
    expect(detectLang()).toBe('zh');
    stub('xx', ['ja', 'ko-KR']);
    expect(detectLang()).toBe('ko');
  });

  it('then English — and a throwing storage never breaks it', () => {
    stub(null, ['ja-JP']);
    expect(detectLang()).toBe('en');
    stub('es', ['pt-BR'], true);
    expect(detectLang()).toBe('pt');
  });
});
