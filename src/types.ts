import { tx } from './i18n';

// 공용 타입. 저장 스키마는 구성안 4.3절(cihall.profile.v1)을 따른다.

/**
 * 악기 id. 곡마다 쓰는 악기가 다르다(config/songs.ts의 instruments).
 * piano·bass는 곡 1과 곡 2가 함께 쓴다. 나머지는 곡마다 따로 녹음한 스템이다.
 */
export type InstrumentId =
  | 'piano' | 'cajon' | 'trumpet' | 'bass'
  | 'vocal' | 'elec' | 'drums'
  | 'keyboard';

/** 악기 종류. 소리 내는 방식(타악기 여부 등)은 id가 아니라 종류로 가른다 */
export type InstrumentKind = 'percussion' | 'keys' | 'string' | 'voice' | 'wind';
export const INSTRUMENT_KIND: Record<InstrumentId, InstrumentKind> = {
  piano: 'keys', keyboard: 'keys',
  cajon: 'percussion', drums: 'percussion',
  bass: 'string', elec: 'string',
  trumpet: 'wind',
  vocal: 'voice',
};
export const isPercussion = (id: InstrumentId) => INSTRUMENT_KIND[id] === 'percussion';

/** 전체 악기 목록(로그·프로필 기본값처럼 곡과 상관없이 모두 다룰 때) */
export const ALL_INSTRUMENTS: InstrumentId[] = [
  'piano', 'cajon', 'trumpet', 'bass', 'vocal', 'elec', 'drums', 'keyboard',
];
/**
 * 곡 1(생일 축하합니다)의 악기. 카드·목록 순서(팀 합의: 피아노 · 카혼 · 트럼펫 · 베이스).
 * 처음 설정(보정)과 시작 화면은 곡 1만 쓰므로 이 목록을 쓴다. 곡마다의 목록은 config/songs.ts의 instrumentsOf().
 */
export const INSTRUMENTS: InstrumentId[] = ['piano', 'cajon', 'trumpet', 'bass'];
/** 레인·탐색 보기에서 위에서부터 높은 소리 → 낮은 소리 순서 */
export const LANE_ORDER: InstrumentId[] = ['vocal', 'trumpet', 'elec', 'piano', 'keyboard', 'bass', 'cajon', 'drums'];

export const INSTRUMENT_LABEL: Record<InstrumentId, string> = {
  get piano() { return tx('피아노', 'Piano'); },
  get cajon() { return tx('카혼', 'Cajon'); },
  get bass() { return tx('베이스', 'Bass'); },
  get trumpet() { return tx('트럼펫', 'Trumpet'); },
  get vocal() { return tx('보컬', 'Vocals'); },
  get elec() { return tx('일렉 기타', 'Electric guitar'); },
  get drums() { return tx('드럼', 'Drums'); },
  get keyboard() { return tx('키보드', 'Keyboard'); },
};
/** 짧은 라벨(좁은 화면용) */
export const INSTRUMENT_SHORT: Record<InstrumentId, string> = {
  get piano() { return tx('피아노', 'Piano'); },
  get cajon() { return tx('카혼', 'Cajon'); },
  get bass() { return tx('베이스', 'Bass'); },
  get trumpet() { return tx('트럼펫', 'Trumpet'); },
  get vocal() { return tx('보컬', 'Vocals'); },
  get elec() { return tx('일렉', 'Electric'); },
  get drums() { return tx('드럼', 'Drums'); },
  get keyboard() { return tx('키보드', 'Keyboard'); },
};

/** 엔진이 다루는 스템. bassOct = 저음 도움 보조 스템(한 옥타브 위 테이크, 곡 1에만 있다) */
export type StemId = InstrumentId | 'bassOct';

export type SongId = 'hbd' | 'nemo' | 'morning';

export type DeviceConfig = 'bilateral' | 'unilateral' | 'bimodal' | 'ssd' | 'unknown';
export type Route = 'direct' | 'speaker' | 'headphones';
export type Maker = 'cochlear' | 'medel' | 'ab' | 'oticon' | 'unknown' | null;
export type BassAssist = 'none' | 'boost' | 'octaveUp';
export type ExploreView = 'wave' | 'spec' | 'sgram';
export type ViewMode = 'off' | 'lanes' | ExploreView;
export type MotionLevel = 'off' | 'calm' | 'normal' | 'vivid';
export type SyncMethod = 'auto' | 'tap' | 'preset-bt';
export type Theme = 'system' | 'light' | 'dark';
/** 자리표시 소리 모양: rhythm = 박자에 맞춰 끊기는 핑크노이즈, steady = 계속 나는 핑크노이즈 */
export type PlaceholderShape = 'rhythm' | 'steady';

export interface Profile {
  schema: 1;
  calibVersion: number;
  updatedAt: string | null;
  config: DeviceConfig | null;
  route: Route | null;
  maker: Maker;
  masterGainDb: number;
  stereo: boolean;
  balance: -1 | 0 | 1;
  spread: boolean;
  eqLowDb: 0 | 3 | 6;
  eqMidDb: 0 | 3 | 6;
  eqMidHz: 1700 | 3000;
  instGainDb: Record<InstrumentId, number>;
  allowPlus12: boolean;
  bassAssist: BassAssist;
  bassVizEmphasis: boolean;
  soloLoudnessMatch: boolean;
  songOverrides: Partial<Record<SongId, { instGainDb: Record<InstrumentId, number> }>>;
  viz: {
    defaultView: ViewMode;
    pitchLines: boolean;
    motion: MotionLevel;
    listenFirst: boolean;
    theme: Theme;
  };
  sync: { userOffsetMs: number; method: SyncMethod; calibratedAt: string | null };
  history: { calibVersion: number; at: string; changed: string[] }[];
  /** 프로토타입 전용 */
  audioUnlocked: boolean;
  calibrated: boolean;
  /** 보정에서 끝낸 단계(0–6). 이어 하기에 쓴다 */
  calibStepsDone: number[];
  placeholderShape: PlaceholderShape;
}

// ───────── 이벤트 로그 (구성안 5.4절) ─────────
export type LogEvent =
  | { type: 'play' | 'pause' | 'seek'; t: number; songPos: number; song: SongId }
  | { type: 'solo' | 'unsolo' | 'toggle'; t: number; instrument: InstrumentId | null; mode: RoomMode; songPos: number; song: SongId; on?: boolean; /** 골라 듣기: 이 이벤트 뒤에 고른 악기 전체(없으면 예전 기록: solo = [instrument], unsolo = []) */ set?: InstrumentId[] }
  | { type: 'gain'; t: number; instrument: InstrumentId; fromDb: number; toDb: number; song: SongId }
  | { type: 'loop'; t: number; section: string; song: SongId }
  | { type: 'alternate'; t: number; instrument: InstrumentId; song: SongId }
  | { type: 'view' | 'motion' | 'blind'; t: number; value: string }
  | { type: 'card'; t: number; cardId: string; answer: CardAnswer }
  /** 박자 따라 치기: 누른 횟수와 박자와의 평균 차이(+ = 늦게 누름) */
  /** 잠깐 질문 소리를 준비하지 못함(reason: fetch·decode·render·other) */
  | { type: 'probeAudioError'; t: number; clip: string; reason: string; message: string; attempt: number }
  | { type: 'beattap'; t: number; song: SongId; taps: number; meanMs: number };

export type RoomMode = 'solo' | 'toggle';
/** heard·some·unsure·close: 들렸는지. happy·warm·calm·sad: 느낌 카드(정답 없음) */
export type CardAnswer = 'heard' | 'some' | 'unsure' | 'close' | 'happy' | 'warm' | 'calm' | 'sad';

// ───────── 단서 질문 (구성안 6절) ─────────
export type CueId = 'attack' | 'bright' | 'contour' | 'rhythm';
export type EmphId = 'melody' | 'rhythm' | 'bass' | 'attack' | 'clarity';
export type ChipId = 'attack' | 'bright' | 'pitch' | 'rhythm' | 'loudness' | 'visual' | 'unsure' | 'other';

/** 잠깐 질문 세트. 세트마다 곡이 다르다(1 = 곡 1, 2 = 곡 2, 3 = 곡 3) */
export type ProbeSet = 1 | 2 | 3;

export type ProbeItem =
  | { kind: 'A'; id: string; cue: CueId | 'ref'; repeatOf?: string }
  | { kind: 'B'; id: string; pair: [EmphId, EmphId] };

export interface ProbeResponseA {
  kind: 'A';
  set: ProbeSet;
  itemId: string;
  cue: CueId | 'ref';
  isRepeat: boolean;
  /** 원본이 A 쪽이었는지 */
  origIsA: boolean;
  /** 옛 슬라이더 방식의 시작 위치. 5단계 방식(scale '5pt')에서는 null */
  sliderStart: number | null;
  /** 0–100, null = 넘어가기. 5단계 방식이면 0/25/50/75/100 */
  rating: number | null;
  /** '5pt' = 5단계 버튼(0/25/50/75/100). 없으면 옛 0–100 슬라이더 기록 */
  scale?: '5pt';
  chips: ChipId[];
  otherText: string;
  note: string;
  listensA: number;
  listensB: number;
  /** true = 소리를 준비하지 못해 답하지 못함(사용자가 일부러 넘어간 것이 아님). 옛 기록에는 없다 */
  failed?: boolean;
  at: string;
}

export interface ProbeResponseB {
  kind: 'B';
  set: ProbeSet;
  itemId: string;
  /** 화면의 A, B에 놓인 강조 버전 */
  a: EmphId;
  b: EmphId;
  clearer: 'A' | 'B' | 'same' | null;
  confidence: 'sure' | 'some' | 'unsure' | null;
  preferSame: 'yes' | 'no' | 'unsure' | null;
  listensA: number;
  listensB: number;
  /** true = 소리를 준비하지 못해 답하지 못함(사용자가 일부러 넘어간 것이 아님). 옛 기록에는 없다 */
  failed?: boolean;
  at: string;
}

export type ProbeResponse = ProbeResponseA | ProbeResponseB;

export interface Reflection {
  set: ProbeSet;
  chips: ChipId[];
  text: string;
  revised: string | null;
  at: string;
}

export interface SectionDef {
  id: string; // songs.ts lines의 id(곡 1 'a'·'b', 곡 2·3 'verse'·'prechorus'·'chorus'·'bridge'. 옛 기록에는 'line1'…'line4'가 있다)
  label: string;
  start: number; // 초
  end: number;
}
