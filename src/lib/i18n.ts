import type { UiLang } from '../types';

export function t(lang: UiLang, en: string, ur: string): string {
  return lang === 'ur' ? ur : en;
}

export function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}
