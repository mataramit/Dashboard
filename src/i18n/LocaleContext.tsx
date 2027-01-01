import React, { createContext, useContext } from 'react';
import type { SupportedLocale } from '../types/fleet';

interface LocaleContextValue {
  locale: SupportedLocale;
  setLocale?: (next: SupportedLocale) => void;
  t: <T>(idText: T, enText: T) => T;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'id',
  t: (idText) => idText,
});

export const LocaleProvider: React.FC<{
  locale: SupportedLocale;
  setLocale?: (next: SupportedLocale) => void;
  children: React.ReactNode;
}> = ({ locale, setLocale, children }) => {
  const value: LocaleContextValue = {
    locale,
    setLocale,
    t: (idText, enText) => (locale === 'en' ? enText : idText),
  };
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export function useAppLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
