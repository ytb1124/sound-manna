import { useSyncExternalStore } from 'react';
import type { InstrumentId, Profile, SongId } from '../types';
import { KEYS, createStore, readJSON, writeJSON } from './storage';

export const DEFAULT_PROFILE: Profile = {
  schema: 1,
  calibVersion: 0,
  updatedAt: null,
  config: null,
  route: null,
  maker: null,
  masterGainDb: 0,
  stereo: false,
  balance: 0,
  spread: false,
  eqLowDb: 0,
  eqMidDb: 0,
  eqMidHz: 1700,
  instGainDb: { piano: 0, cajon: 0, bass: 0, trumpet: 0, vocal: 0, elec: 0, drums: 0, keyboard: 0 },
  allowPlus12: false,
  bassAssist: 'none',
  bassVizEmphasis: false,
  soloLoudnessMatch: true,
  songOverrides: {},
  viz: { defaultView: 'lanes', pitchLines: true, motion: 'normal', listenFirst: true, theme: 'system' },
  sync: { userOffsetMs: 0, method: 'auto', calibratedAt: null },
  history: [],
  audioUnlocked: false,
  calibrated: false,
  calibStepsDone: [],
  placeholderShape: 'rhythm',
};

function load(): Profile {
  type StoredProfile = Partial<Omit<Profile, 'viz'>> & {
    viz?: Partial<Omit<Profile['viz'], 'defaultView'>> & { defaultView?: Profile['viz']['defaultView'] | 'explore' };
  };
  const saved = readJSON<StoredProfile>(KEYS.profile, {});
  const savedView = saved.viz?.defaultView;
  return {
    ...DEFAULT_PROFILE,
    ...saved,
    // 오티콘은 보청기 브랜드라 보기에서 뺐다. 예전에 고른 값은 '잘 모르겠어요 (+기타, 보청기 등)'으로 옮긴다
    maker: (saved.maker as string) === 'oticon' ? 'unknown' : saved.maker ?? null,
    instGainDb: { ...DEFAULT_PROFILE.instGainDb, ...(saved.instGainDb ?? {}) },
    viz: {
      ...DEFAULT_PROFILE.viz,
      ...saved.viz,
      defaultView: savedView === 'explore' ? 'wave' : savedView ?? DEFAULT_PROFILE.viz.defaultView,
    },
    sync: { ...DEFAULT_PROFILE.sync, ...(saved.sync ?? {}) },
    // audioUnlocked는 페이지를 새로 열면 항상 다시 잠긴다
    audioUnlocked: false,
  };
}

export const profileStore = createStore<Profile>(load(), (p) => writeJSON(KEYS.profile, p));

export function useProfile(): Profile {
  return useSyncExternalStore(profileStore.subscribe, profileStore.get);
}

/** 일반 갱신(updatedAt 기록) */
export function updateProfile(patch: Partial<Profile> | ((p: Profile) => Partial<Profile>)) {
  profileStore.set((p) => {
    const delta = typeof patch === 'function' ? patch(p) : patch;
    return { ...p, ...delta, updatedAt: new Date().toISOString() };
  });
}

/**
 * 보정 값을 바꿀 때 쓴다. 바뀐 키를 history에 남기고 calibVersion을 올린다(4.3절).
 * 리포트에서 "설정을 이렇게 바꿨어요"로 보여 준다(평가하지 않음).
 */
export function commitCalibration(patch: Partial<Profile>) {
  profileStore.set((p) => {
    const changed = Object.keys(patch).filter(
      (k) => JSON.stringify((p as unknown as Record<string, unknown>)[k]) !== JSON.stringify((patch as Record<string, unknown>)[k]),
    );
    const now = new Date().toISOString();
    const next = { ...p, ...patch, updatedAt: now };
    if (changed.length) {
      next.calibVersion = p.calibVersion + 1;
      next.history = [...p.history, { calibVersion: next.calibVersion, at: now, changed }].slice(-50);
    }
    return next;
  });
}

export function markCalibStep(step: number) {
  profileStore.set((p) =>
    p.calibStepsDone.includes(step) ? p : { ...p, calibStepsDone: [...p.calibStepsDone, step].sort() },
  );
}

/** 곡별 믹스가 있으면 그것을, 없으면 프로필 값(4.4절) */
export function effectiveInstGain(p: Profile, song: SongId | null): Record<InstrumentId, number> {
  // 악기가 늘어도 예전에 저장한 값이 깨지지 않게 기본값 위에 덮는다
  const base = { ...DEFAULT_PROFILE.instGainDb, ...p.instGainDb };
  if (song && p.songOverrides[song]) return { ...base, ...p.songOverrides[song]!.instGainDb };
  return base;
}

export function resetProfile() {
  profileStore.set({ ...DEFAULT_PROFILE });
}

/** 악기 크기 허용 범위 (4.2절): 기본 −10 ~ +6, 설정 시 +12.
 *  아래 끝은 0–10 크기 척도의 1(겨우 들림)에 맞춰 −12에서 −10으로 올렸다(10/28 피드백, config/loudness.ts) */
export function gainRange(p: Profile): { min: number; max: number; step: number } {
  return { min: -10, max: p.allowPlus12 ? 12 : 6, step: 2 };
}
