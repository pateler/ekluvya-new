import { create } from 'zustand';
import type { Language, UserRole } from '@/shared/constants';

export interface AuthUser {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: UserRole;
  classSlug?: string;
  boardCode?: string;
  language: Language;
  xp: number;
  streakDays: number;
}

interface AppState {
  selectedClass: string;
  selectedBoard: string;
  selectedGoal: 'boards' | 'jee' | 'neet' | 'foundation';
  language: Language;
  learnerDarkMode: boolean;
  user: AuthUser | null;
  setSelector: (patch: Partial<Pick<AppState, 'selectedClass' | 'selectedBoard' | 'selectedGoal'>>) => void;
  setLanguage: (lang: Language) => void;
  toggleLearnerDarkMode: () => void;
  setUser: (user: AuthUser | null) => void;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

function writeCookie(name: string, value: string, days = 30): void {
  if (typeof document === 'undefined') return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

export const useAppStore = create<AppState>((set) => ({
  selectedClass: readCookie('ek_class') || 'class-10',
  selectedBoard: readCookie('ek_board') || 'cbse',
  selectedGoal: (readCookie('ek_goal') as AppState['selectedGoal']) || 'boards',
  language: (readCookie('ek_lang') as Language) || 'en',
  learnerDarkMode: false,
  user: null,
  setSelector: (patch) =>
    set((state) => {
      const next = { ...state, ...patch };
      writeCookie('ek_class', next.selectedClass);
      writeCookie('ek_board', next.selectedBoard);
      writeCookie('ek_goal', next.selectedGoal);
      return next;
    }),
  setLanguage: (language) => {
    writeCookie('ek_lang', language);
    set({ language });
  },
  toggleLearnerDarkMode: () => set((s) => ({ learnerDarkMode: !s.learnerDarkMode })),
  setUser: (user) => set({ user }),
}));
