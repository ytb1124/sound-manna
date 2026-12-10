// 단서 질문 세트 구성(구성안 6.3절)과 칩·단서 대응표(6.4절).
import { tx } from '../i18n';
import type { ChipId, CueId, EmphId, ProbeItem, ProbeSet } from '../types';

export const CUES: CueId[] = ['attack', 'bright', 'contour', 'rhythm'];

/**
 * 지금 편집본을 만들 수 있는 A 단서. 높낮이(contour)는 멜로디를 따로 녹음한 소리가 있어야 하고
 * 음높이를 옮겨서 만들지 않으므로 빠져 있다. 리듬은 타악기 타격 위치를 옮겨 만든다. 테이크가 생기면 여기에 더한다(CueId 형식은 그대로라 옛 저장 기록도 읽힌다).
 */
export const AVAILABLE_A_CUES: CueId[] = ['attack', 'bright', 'rhythm'];

export const PROBE_SETS: ProbeSet[] = [1, 2, 3];

/** 아직 끝내지 않은 첫 세트. 다 끝냈으면 null */
export const nextProbeSet = (done: ProbeSet[]): ProbeSet | null => PROBE_SETS.find((s) => !done.includes(s)) ?? null;

export const SET_B_PAIRS: Record<ProbeSet, [EmphId, EmphId][]> = {
  1: [
    ['melody', 'rhythm'],
    ['attack', 'clarity'],
  ],
  2: [
    ['melody', 'bass'],
    ['rhythm', 'bass'],
  ],
  3: [
    ['melody', 'attack'],
    ['bass', 'clarity'],
  ],
};

function shuffle<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 세트 문항 만들기: A 4문항(만들 수 있는 단서 3 + 기준 쌍 1) + A 반복 1문항(떨어진 위치) + B 2쌍 = 7문항.
 * 반복 단서는 앞 세트에서 반복하지 않은 것으로 고른다.
 */
export function buildSet(set: ProbeSet, avoidRepeatCues: CueId[] = []): ProbeItem[] {
  const aItems: ProbeItem[] = shuffle<CueId | 'ref'>([...AVAILABLE_A_CUES, 'ref']).map((cue) => ({
    kind: 'A' as const,
    id: `s${set}_a_${cue}`,
    cue,
  }));
  const repeatCue = shuffle(AVAILABLE_A_CUES.filter((c) => !avoidRepeatCues.includes(c)))[0] ?? shuffle(AVAILABLE_A_CUES)[0];
  const bItems: ProbeItem[] = SET_B_PAIRS[set].map((pair) => ({ kind: 'B' as const, id: `s${set}_b_${pair.join('_')}`, pair }));
  // A 4개 + B 2개를 섞되, 반복 문항은 원래 문항에서 최소 3칸 떨어진 뒤쪽에 둔다
  const items = shuffle([...aItems, ...bItems]);
  const origIdx = items.findIndex((x) => x.kind === 'A' && x.cue === repeatCue);
  const repeat: ProbeItem = { kind: 'A', id: `s${set}_a_${repeatCue}_rep`, cue: repeatCue, repeatOf: `s${set}_a_${repeatCue}` };
  const minPos = Math.min(items.length, origIdx + 3);
  const pos = minPos + Math.floor(Math.random() * (items.length - minPos + 1));
  items.splice(pos, 0, repeat);
  return items;
}

export const CHIPS: { id: ChipId; label: string }[] = [
  { id: 'attack', get label() { return tx('시작 소리 (탁/부드럽게)', 'Note start (sharp/soft)'); } },
  { id: 'bright', get label() { return tx('밝기 (쨍함/둥글함)', 'Brightness (bright/mellow)'); } },
  { id: 'pitch', get label() { return tx('높낮이', 'Pitch'); } },
  { id: 'rhythm', get label() { return tx('리듬·박자', 'Rhythm & beat'); } },
  { id: 'loudness', get label() { return tx('크기', 'Loudness'); } },
  { id: 'unsure', get label() { return tx('잘 모르겠어요', 'Not sure'); } },
  { id: 'other', get label() { return tx('기타', 'Other'); } },
];

/** 끝 성찰 칩(6.3절) */
export const REFLECTION_CHIPS: { id: ChipId; label: string }[] = [
  { id: 'attack', get label() { return tx('시작 소리', 'Note start'); } },
  { id: 'bright', get label() { return tx('밝기', 'Brightness'); } },
  { id: 'pitch', get label() { return tx('높낮이', 'Pitch'); } },
  { id: 'rhythm', get label() { return tx('리듬·박자', 'Rhythm & beat'); } },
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
export type ReportCue = 'attack' | 'bright' | 'pitch' | 'rhythm';
export const REPORT_CUES: {
  id: ReportCue;
  label: string;
  aCue: CueId;
  bEmph: EmphId;
  chip: ChipId;
  instrument: string | null;
}[] = [
  { id: 'attack', get label() { return tx('시작 소리', 'Note start'); }, aCue: 'attack', bEmph: 'attack', chip: 'attack', instrument: null },
  { id: 'bright', get label() { return tx('밝기·또렷함', 'Brightness & clarity'); }, aCue: 'bright', bEmph: 'clarity', chip: 'bright', instrument: null },
  { id: 'pitch', get label() { return tx('높낮이·멜로디', 'Pitch & melody'); }, aCue: 'contour', bEmph: 'melody', chip: 'pitch', get instrument() { return tx('멜로디', 'Melody'); } },
  { id: 'rhythm', get label() { return tx('리듬·박', 'Rhythm & beat'); }, aCue: 'rhythm', bEmph: 'rhythm', chip: 'rhythm', get instrument() { return tx('타악기', 'Percussion'); } },
];
