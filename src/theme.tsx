import React, { createContext, useContext, useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

export type ThemeId = 'light' | 'dark' | 'cafe' | 'emerald';

export interface AppThemeColors {
  id: ThemeId;
  name: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryText: string;
  navBg: string;
  swatch: string;
}

export const APP_THEMES: Record<ThemeId, AppThemeColors> = {
  light: {
    id: 'light',
    name: 'Sky Light',
    isDark: false,
    bg: '#f8fafc',
    surface: '#ffffff',
    surfaceAlt: '#f1f5f9',
    border: '#e2e8f0',
    text: '#0f172a',
    textMuted: '#64748b',
    primary: '#0ea5e9',
    primarySoft: '#e0f2fe',
    primaryText: '#0369a1',
    navBg: '#ffffff',
    swatch: '#0ea5e9',
  },
  dark: {
    id: 'dark',
    name: 'Midnight Dark',
    isDark: true,
    bg: '#0b1120',
    surface: '#162033',
    surfaceAlt: '#1e293b',
    border: '#273549',
    text: '#f8fafc',
    textMuted: '#94a3b8',
    primary: '#38bdf8',
    primarySoft: '#0c4a6e',
    primaryText: '#7dd3fc',
    navBg: '#111827',
    swatch: '#0f172a',
  },
  cafe: {
    id: 'cafe',
    name: 'Warm Cafe',
    isDark: false,
    bg: '#fdf8f2',
    surface: '#ffffff',
    surfaceAlt: '#f7efe5',
    border: '#ebd9c5',
    text: '#291d14',
    textMuted: '#786150',
    primary: '#c2410c',
    primarySoft: '#ffedd5',
    primaryText: '#9a3412',
    navBg: '#fffaf5',
    swatch: '#c2410c',
  },
  emerald: {
    id: 'emerald',
    name: 'Forest Mint',
    isDark: false,
    bg: '#f2fbf7',
    surface: '#ffffff',
    surfaceAlt: '#e6f7ef',
    border: '#c7ebd9',
    text: '#062c1e',
    textMuted: '#4b6b5d',
    primary: '#059669',
    primarySoft: '#d1fae5',
    primaryText: '#047857',
    navBg: '#ffffff',
    swatch: '#059669',
  },
};

const STORAGE_KEY = 'atithiflow_mobile_theme';

interface ThemeContextValue {
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  colors: AppThemeColors;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeId: 'light',
  setThemeId: () => {},
  colors: APP_THEMES.light,
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemeId>('light');

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (saved && saved in APP_THEMES) {
          setThemeIdState(saved as ThemeId);
        }
      })
      .catch(() => {});
  }, []);

  const setThemeId = (id: ThemeId) => {
    setThemeIdState(id);
    SecureStore.setItemAsync(STORAGE_KEY, id).catch(() => {});
  };

  const colors = APP_THEMES[themeId] || APP_THEMES.light;

  return (
    <ThemeContext.Provider value={{ themeId, setThemeId, colors, isDark: colors.isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
