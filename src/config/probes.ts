// 단서 질문 세트 구성(구성안 6.3절)과 칩·단서 대응표(6.4절).
import { tx } from '../i18n';
import type { ChipId, CueId, EmphId, ProbeItem, ProbeSet } from '../types';

export const CUES: CueId[] = ['attack', 'bright', 'contour', 'rhythm'];

/**
 * 지금 질문하는 단서는 밝기 하나다. 시작 소리는 처리한 소리가 분명히 다르게 들리는지 확인하지 못해 뺐고,
 * 높낮이·리듬은 지금 녹음으로는 만들거나 재기 어렵다.
 */
export const AVAILABLE_A_CUES: CueId[] = ['bright'];

export const PROBE_SETS: ProbeSet[] = [1, 2, 3];

/** 아직 끝내지 않은 첫 세트. 다 끝냈으면 null */
export const nextProbeSet = (done: ProbeSet[]): ProbeSet | null => PROBE_SETS.find((s) => !done.includes(s)) ?? null;

/** 강조 비교("어느 쪽이 더 또렷해요?")는 지금 내지 않는다 */
export const SET_B_PAIRS: Record<ProbeSet, [EmphId, EmphId][]> = { 1: [], 2: [], 3: [] };

/** 세트 문항 만들기: 밝기 1 + 기준 쌍 1 + 밝기 반복 1 = 3문항. 같은 문항이 붙어 나오지 않게 기준 쌍을 가운데 둔다 */
export function buildSet(set: ProbeSet): ProbeItem[] {
  const id = `s${set}_a_bright`;
  return [
    { kind: 'A', id, cue: 'bright' },
    { kind: 'A', id: `s${set}_a_ref`, cue: 'ref' },
    { kind: 'A', id: `${id}_rep`, cue: 'bright', repeatOf: id },
  ];
}

export const CHIPS: { id: ChipId; label: string }[] = [
  { id: 'attack', get label() { return tx('시작 소리 (탁/부드럽게)', 'Note start (sharp/soft)'); } },
  { id: 'bright', get label() { return tx('밝기 (쨍함/둥글함)', 'Brightness (bright/mellow)'); } },
  { id: 'pitch', get label() { return tx('높낮이', 'Pitch'); } },
  { id: 'loudness', get label() { return tx('크기', 'Loudness'); } },
  { id: 'unsure', get label() { return tx('잘 모르겠어요', 'Not sure'); } },
  { id: 'other', get label() { return tx('기타', 'Other'); } },
];

/** 끝 성찰 칩(6.3절) */
export const REFLECTION_CHIPS: { id: ChipId; label: string }[] = [
  { id: 'attack', get label() { return tx('시작 소리', 'Note start'); } },
  { id: 'bright', get label() { return tx('밝기', 'Brightness'); } },
  { id: 'pitch', get label() { return tx('높낮이', 'Pitch'); } },
  { id: 'loudness', get label() { return tx('크기', 'Loudness'); } },
  { id: 'visual', get label() { return tx('악기 그림·화면', 'Instrument pictures & screen'); } },
  { id: 'unsure', get label() { return tx('잘 모르겠어요', 'Not sure'); } },
];

export const EMPH_LABEL: Record<EmphId, string> = {
  get melody() { return tx('멜로디', 'Melody'); },
  get rhythm() { return tx('박·리듬', 'Beat & rhythm'); },
  get bass() { return tx('저음', 'Bass'); },
  get attack() { return tx('시작 소리', 'Note start'); },
  get clarity() { return tx('또렷함', 'Clarity'); },
};

/** 리포트 단서 ↔ 소스 대응표(6.4절) */
export type ReportCue = 'attack' | 'bright' | 'pitch';
export const REPORT_CUES: {
  id: ReportCue;
  label: string;
  aCue: CueId;
  bEmph: EmphId;
  chip: ChipId;
  instrument: string | null;
}[] = [
  { id: 'bright', get label() { return tx('밝기·또렷함', 'Brightness & clarity'); }, aCue: 'bright', bEmph: 'clarity', chip: 'bright', instrument: null },
];
