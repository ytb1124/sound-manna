import { useSyncExternalStore } from 'react';
import type { ProbeResponse, ProbeSet, Reflection } from '../types';
import { KEYS, createStore, readJSON, writeJSON } from './storage';

/** 질문 구성 판. 2 = 세트마다 곡이 다르고 변화가 "강", 3 = 시작 소리 편집에서 타악기를 남김, 4 = 리듬 질문을 뺌, 5 = 밝기만 남김. 판이 다른 기록은 섞어 계산하지 않는다 */
const PROBE_VERSION = 5;

export interface ProbeState {
  ver: number;
  /** 예전 판에서 답한 기록(계산에는 쓰지 않고 내보내기에만 담는다) */
  legacy?: unknown;
  responses: ProbeResponse[];
  reflections: Reflection[];
  /** 끝낸 세트 */
  completedSets: ProbeSet[];
  /** 연습 문항을 해 봤는지(첫 회 학습 효과, 6.3절) */
  practiced: boolean;
}

const EMPTY: ProbeState = { ver: PROBE_VERSION, responses: [], reflections: [], completedSets: [], practiced: false };

function load(): ProbeState {
  const raw = readJSON<Partial<ProbeState>>(KEYS.probe, {});
  if (raw.ver === PROBE_VERSION) return { ...EMPTY, ...raw };
  const old = raw.responses?.length || raw.reflections?.length ? raw : raw.legacy;
  return { ...EMPTY, practiced: raw.practiced ?? false, ...(old ? { legacy: old } : {}) };
}

export const probeStore = createStore<ProbeState>(
  load(),
  (v) => writeJSON(KEYS.probe, v),
);

export function useProbeState(): ProbeState {
  return useSyncExternalStore(probeStore.subscribe, probeStore.get);
}

export function addProbeResponse(r: ProbeResponse) {
  // 같은 세트·문항을 다시 하면 덮어쓴다(다시 들어 보기)
  probeStore.set((s) => ({
    ...s,
    responses: [...s.responses.filter((x) => !(x.set === r.set && x.itemId === r.itemId)), r],
  }));
}

export function addReflection(r: Reflection) {
  probeStore.set((s) => ({ ...s, reflections: [...s.reflections.filter((x) => x.set !== r.set), r] }));
}

export function reviseReflection(set: ProbeSet, revised: string | null) {
  probeStore.set((s) => ({
    ...s,
    reflections: s.reflections.map((x) => (x.set === set ? { ...x, revised } : x)),
  }));
}

export function completeSet(set: ProbeSet) {
  probeStore.set((s) => ({
    ...s,
    completedSets: s.completedSets.includes(set) ? s.completedSets : [...s.completedSets, set],
  }));
}

export function markPracticed() {
  probeStore.set((s) => ({ ...s, practiced: true }));
}

export function clearProbe() {
  probeStore.set({ ...EMPTY });
}
