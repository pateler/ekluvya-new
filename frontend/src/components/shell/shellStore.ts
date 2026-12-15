import { create } from 'zustand';

interface ShellState {
  tracksCollapsed: boolean;
  tracksDrawerOpen: boolean;
  paletteOpen: boolean;
  setTracksCollapsed: (v: boolean) => void;
  setTracksDrawer: (v: boolean) => void;
  setPalette: (v: boolean) => void;
}

export const useShellStore = create<ShellState>((set) => ({
  tracksCollapsed: false,
  tracksDrawerOpen: false,
  paletteOpen: false,
  setTracksCollapsed: (tracksCollapsed) => set({ tracksCollapsed }),
  setTracksDrawer: (tracksDrawerOpen) => set({ tracksDrawerOpen }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
}));
