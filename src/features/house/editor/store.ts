import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { Quality } from '../scene/build';
import type { CameraMode } from '../scene/CameraRig';
import { PHASE_FURNISHED } from '../scene/phases';
import type { AreaKind, HouseDoc, HouseOp, LightingPreset, OpeningKind, RoomKind, StairKind, Vec2 } from '../model/types';

export type Tool =
  | { k: 'select' }
  | { k: 'wall' }
  | { k: 'room'; kind: RoomKind }
  | { k: 'opening'; kind: OpeningKind }
  | { k: 'area'; kind: AreaKind }
  | { k: 'stair'; kind: StairKind };

export type ViewMode = '3d' | '2d';

export type EditorOptions = {
  cutaway: boolean;
  exploded: boolean;
  phase: number;
  showRoof: boolean;
  showFurniture: boolean;
  showDims: boolean;
  showAllLevels: boolean;
  quality: Quality;
  lighting: LightingPreset | null;
  camera: CameraMode;
  snap: boolean;
};

type EditorState = {
  view: ViewMode;
  tool: Tool;
  level: string | null;
  selection: string | null;
  /** Live, uncommitted ops while dragging or drawing — shown locally and to the partner. */
  preview: HouseOp[];
  chain: Vec2[];
  options: EditorOptions;
  /** Read-only preview of an older version (before / after). */
  compare: { name: string; doc: HouseDoc } | null;
  setView: (v: ViewMode) => void;
  setTool: (t: Tool) => void;
  setLevel: (id: string | null) => void;
  select: (id: string | null) => void;
  setPreview: (ops: HouseOp[]) => void;
  setChain: (c: Vec2[]) => void;
  setOption: <K extends keyof EditorOptions>(k: K, v: EditorOptions[K]) => void;
  setCompare: (c: EditorState['compare']) => void;
  reset: () => void;
};

const QUALITY_KEY = 'usverse.house.quality';
const defaultQuality: Quality = Platform.OS === 'web' ? 'high' : 'medium';

const initialOptions = (): EditorOptions => ({
  cutaway: false,
  exploded: false,
  phase: PHASE_FURNISHED,
  showRoof: true,
  showFurniture: true,
  showDims: false,
  showAllLevels: false,
  quality: defaultQuality,
  lighting: null,
  camera: 'orbit',
  snap: true,
});

export const useEditor = create<EditorState>((set, get) => ({
  view: '3d',
  tool: { k: 'select' },
  level: null,
  selection: null,
  preview: [],
  chain: [],
  options: initialOptions(),
  compare: null,
  setView: (view) => set({ view }),
  setTool: (tool) => set({ tool, chain: [], preview: [], selection: tool.k === 'select' ? get().selection : null }),
  setLevel: (level) => set({ level, selection: null, chain: [], preview: [] }),
  select: (selection) => set({ selection }),
  setPreview: (preview) => set({ preview }),
  setChain: (chain) => set({ chain }),
  setOption: (k, v) => {
    set({ options: { ...get().options, [k]: v } });
    if (k === 'quality') void AsyncStorage.setItem(QUALITY_KEY, String(v)).catch(() => undefined);
  },
  setCompare: (compare) => set({ compare }),
  reset: () => {
    set({ view: '3d', tool: { k: 'select' }, level: null, selection: null, preview: [], chain: [], options: initialOptions(), compare: null });
    void AsyncStorage.getItem(QUALITY_KEY)
      .then((q) => {
        if (q === 'low' || q === 'medium' || q === 'high') set({ options: { ...get().options, quality: q } });
      })
      .catch(() => undefined);
  },
}));
