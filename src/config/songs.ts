// 곡 설정. 실제 녹음은 이 파일의 `url`로 가리킨다(README "실제 음원을 넣는 방법").
//
// - 곡마다 쓰는 악기(instruments)와 스템(stems)이 다르다. 곡 1은 piano·cajon·trumpet·bass(+ bassOct),
//   곡 2 「네모의 꿈」은 vocal·piano·bass·elec·drums, 곡 3 「Toward the Morning」은 vocal(메인 보컬과 코러스를 한 트랙으로 합침)·keyboard·bass·drums.
// - url이 null이면 그 스템은 핑크노이즈 자리표시로 만든다(src/audio/placeholder.ts). 지금은 모든 곡이 실제 녹음이다.
// - url을 넣으면 그 파일을 decodeAudioData로 읽는다. 파일은 public/audio/ 에 두고
//   '/audio/hbd_stem_trumpet.flac' 처럼 /로 시작해 적는다(주소가 /room/hbd처럼 깊어도 같은 파일을 찾도록).
//   파일명 규칙은 구성안 8.2절.
// - 한 곡의 모든 스템은 길이와 시작 샘플이 같아야 한다(구성안 8.3절).
// - timelineUrl(선택): 오프라인 분석 JSON(구성안 7.4절). 없으면 불러올 때 버퍼에서 직접 계산한다.
// - 구간(줄)은 박 단위로 적는다. 녹음을 클릭 트랙에 맞추면(8.2절) bpm과 startOffsetSec만 맞추면 그대로 쓸 수 있다.

import { tx } from '../i18n';
import { INSTRUMENT_LABEL, INSTRUMENT_SHORT, type InstrumentId, type SongId, type StemId } from '../types';

/** 곡마다 달리 쓰는 연주자 그림. 없으면 악기 기본 그림(베이스 = 콘트라베이스) */
export type FigureKey = 'elecBass';

export interface StemSource {
  url: string | null;
  timelineUrl?: string | null;
}

export interface SongConfig {
  id: SongId;
  /** 화면 제목. 준비 중인 곡은 상태를 함께 표시한다. */
  title: string;
  meter: 3 | 4;
  bpm: number;
  /** 첫 박(곡의 마디 첫 박)이 파일의 몇 초에 있는지. 마디 선이 파일 맨 앞보다 앞이면 음수도 된다 */
  startOffsetSec: number;
  /** 자리표시 소리의 곡 길이(초, 임시값). 실제 파일이 있으면 파일 길이를 쓴다 */
  placeholderDurationSec: number;
  /**
   * 곡 보정(dB). 마스터 앞에서 곡 전체에 더한다. 세 곡의 통합 라우드니스가 이미 0.3 LU 안이라 지금은 모두 0.
   * 값은 `node scripts/measure-loudness.mjs --suggest`로 잰다.
   */
  gainDb: number;
  /**
   * 곡 위치(초)에 따른 추가 보정 곡선. 점 사이는 dB로 직선, 처음 점 앞·마지막 점 뒤는 그 값을 유지한다.
   * 구간 반복·곡 반복으로 곡 처음으로 돌아가면 곡선도 처음부터 다시 시작한다. 없으면 0 dB.
   */
  gainEnvelope?: { t: number; db: number }[];
  /** 이 곡의 악기(카드·목록 순서). 스템은 악기마다 하나씩 있어야 한다 */
  instruments: InstrumentId[];
  /** 악기 기본 그림 대신 쓸 그림(예: 곡 2·3의 베이스는 일렉 베이스) */
  figure?: Partial<Record<InstrumentId, FigureKey>>;
  /** 이 곡에서만 다른 악기 이름(예: 곡 1의 베이스 = 콘트라베이스, 곡 2·3 = 일렉 베이스). 없으면 INSTRUMENT_LABEL */
  labels?: Partial<Record<InstrumentId, () => string>>;
  /** 레인 줄 이름처럼 좁은 자리에 쓰는 짧은 이름. 없으면 INSTRUMENT_SHORT */
  shortLabels?: Partial<Record<InstrumentId, () => string>>;
  /** 좌우 펼침(설정에서 켰을 때)에서 악기 위치(−1 왼쪽 … 1 오른쪽). 없으면 가운데 */
  spreadPan: Partial<Record<InstrumentId, number>>;
  /** bassOct(저음 도움용 옥타브 위 테이크)는 곡 1에만 있다 */
  stems: Partial<Record<StemId, StemSource>>;
  /** 구간 반복용 줄 구분(박 단위, 0 = 첫 박) */
  lines: { id: string; label: string; startBeat: number; endBeat: number; note?: string }[];
  /** 보정 ②에서 쓰는 합주 4마디 루프(박 단위). 곡 1만 쓴다 */
  calibLoopBeats: [number, number];
  /** 보정 ⑥에서 쓰는 베이스 2마디(박 단위). 곡 1만 쓴다 */
  bassLoopBeats: [number, number];
}

export const SONGS: Record<SongId, SongConfig> = {
  hbd: {
    id: 'hbd',
    get title() {
      return tx('생일 축하합니다', 'Happy Birthday to You');
    },
    meter: 3,
    // 2026-11 녹음(HBD_Stem): 100 BPM, 카혼이 0.6초에 첫 마디 첫 박으로 들어온다.
    // 피아노는 0초부터 전주, 4마디(12박) 뒤 7.2초에 멜로디 못갖춘마디("생일")가 나온다.
    // 1절 = 24박(14.4초). 2절 7.2+14.4 = 21.6초, 3절 36.0초. 3절 3줄 끝에 한 마디 늘임(늘임표)이 있다.
    bpm: 100,
    startOffsetSec: 0.6,
    placeholderDurationSec: 56.4, // 실제 파일이 있으면 쓰이지 않는다
    gainDb: 0,
    // 처음 25초를 ≈ −21 LUFS로(곡 1은 기본이 −21.2라 +2 dB만). 1절이 끝나고 2절이 시작하는 21.6초(박 35)까지 dB 직선으로 내린다.
    gainEnvelope: [
      { t: 0, db: 2 },
      { t: 21.6, db: 0 },
    ],
    instruments: ['piano', 'cajon', 'trumpet', 'bass'],
    labels: { bass: () => tx('콘트라베이스', 'Bass') },
    shortLabels: { bass: () => tx('콘트라', 'Dbl bass') },
    spreadPan: { piano: -0.25, cajon: -0.6, bass: 0, trumpet: 0.6 },
    stems: {
      piano: { url: '/audio/hbd_stem_piano.flac', timelineUrl: '/audio/tl_hbd_piano.json' },
      cajon: { url: '/audio/hbd_stem_cajon.flac', timelineUrl: '/audio/tl_hbd_cajon.json' },
      bass: { url: '/audio/hbd_stem_bass.flac', timelineUrl: '/audio/tl_hbd_bass.json' },
      trumpet: { url: '/audio/hbd_stem_trumpet.flac', timelineUrl: '/audio/tl_hbd_trumpet.json' },
      // 따로 녹음한 옥타브 테이크가 아직 없어서, 베이스 녹음을 한 옥타브 올린 임시 파일이다.
      bassOct: { url: '/audio/hbd_stem_bass_oct.flac' },
    },
    // 줄 = 못갖춘마디 시작(여린박)부터 다음 줄 여린박 전까지. 1절 선율 기준(박 11 = 7.2초).
    lines: [
      { id: 'line1', get label() { return tx('1줄', 'Line 1'); }, startBeat: 11, endBeat: 17 },
      { id: 'line2', get label() { return tx('2줄', 'Line 2'); }, startBeat: 17, endBeat: 23 },
      {
        id: 'line3',
        get label() { return tx('3줄', 'Line 3'); },
        startBeat: 23,
        endBeat: 29,
        get note() { return tx('멜로디가 크게 뛰어오르는 곳(한 옥타브)', 'Where the melody makes a big jump up (one octave)'); },
      },
      { id: 'line4', get label() { return tx('4줄', 'Line 4'); }, startBeat: 29, endBeat: 35 },
    ],
    calibLoopBeats: [12, 24],
    bassLoopBeats: [12, 18],
  },
  nemo: {
    id: 'nemo',
    get title() {
      return tx('네모의 꿈', "Nemo's Dream");
    },
    meter: 4,
    // 2026-12 녹음(네모의꿈_Stem 5개, 48 kHz, 105.29초). 드럼 박 87개를 직선으로 맞춘 결과 박 간격 0.52176초 = 115.00 BPM
    // (잔차 약 11 ms). 피아노가 0.09초에 시작하고 드럼 첫 타격(20.96초)은 정확히 40박째라, 첫 박 = 0.0894초.
    // 킥이 마디 첫 박에 가장 많이 모여 4/4와 이 첫 박 위치가 맞는다.
    // 드럼·베이스·일렉은 약 21초(박 40, 10마디째)부터 들어온다. 그 전은 보컬과 피아노만 나온다.
    bpm: 115,
    startOffsetSec: 0.0894,
    placeholderDurationSec: 105.3, // 실제 파일이 있으면 쓰이지 않는다
    gainDb: 0,
    // 원래 소리는 −32 LUFS(0–5초)에서 시작해 거의 55초(후렴)까지 −27~−22 LUFS로 작다. 그래서 곡이 −20 LUFS 근처로 올라오는 55초까지,
    // 5초 창마다 −20 ± 2 LUFS가 되도록 보정을 여러 점으로 나눠 dB 직선으로 잇는다(창별 측정은 `node scripts/measure-loudness.mjs`).
    // 보정은 최대 +8 dB로 제한한다(0–5초는 그래서 −24.7로 조금 작다). +8로 시작해 밴드가 들어오는 20.959초 근처까지 +5로 천천히 내리고,
    // 소리가 작아지는 35–45초에 다시 올렸다가 55초에 0 dB. 55–60초 창(−18.8)은 원래 후렴 소리다.
    gainEnvelope: [
      { t: 0, db: 8 },
      { t: 4, db: 8 },
      { t: 6, db: 7 },
      { t: 10, db: 6 },
      { t: 20, db: 5 },
      { t: 30, db: 4 },
      { t: 37, db: 6 },
      { t: 42, db: 6.5 },
      { t: 48, db: 3 },
      { t: 55, db: 0 },
    ],
    instruments: ['vocal', 'piano', 'elec', 'bass', 'drums'],
    figure: { bass: 'elecBass' },
    labels: { bass: () => tx('일렉 베이스', 'Electric bass') },
    spreadPan: { vocal: 0, piano: -0.25, bass: 0, elec: 0.6, drums: -0.5 },
    stems: {
      vocal: { url: '/audio/nemo_stem_vocal.flac', timelineUrl: '/audio/tl_nemo_vocal.json' },
      piano: { url: '/audio/nemo_stem_piano.flac', timelineUrl: '/audio/tl_nemo_piano.json' },
      bass: { url: '/audio/nemo_stem_bass.flac', timelineUrl: '/audio/tl_nemo_bass.json' },
      elec: { url: '/audio/nemo_stem_elec.flac', timelineUrl: '/audio/tl_nemo_elec.json' },
      drums: { url: '/audio/nemo_stem_drums.flac', timelineUrl: '/audio/tl_nemo_drums.json' },
    },
    // 구간 버튼 = 곡의 부분마다 처음 나오는 곳 하나(전주·간주·후주는 뺀다). 박 단위, 소리 분석으로 정함(귀 확인 필요). 근거:
    // · 보컬 첫 소리 박 6.9, 드럼·베이스·일렉은 박 40(마디 11)부터. 1절(박 6.5–38.5, 피아노+보컬만)과 2절은 보컬 구절 길이가 같은 가락이다
    //   (3.8·3.7·4.4·2.5초 ↔ 3.9·3.8·5.2·2.5초). 그래서 벌스는 처음 것(1절)만 둔다.
    // · 박 74–106.5는 새 가사에 드럼이 빠졌다가 박 92에 돌아와 쌓아 올리며 후렴으로 이어진다 = 프리코러스.
    // · 박 106.6("주윌 둘러보면")부터 밴드 전체가 나오고 보컬이 커진다. 구절 간격(40.1·39.8·39.7박)이 박 146.7부터와 같아 같은 가락이 두 번이다
    //   (앞 = 코러스, 뒤 = 마지막 코러스. 버튼은 앞 것만). 박 192(100.3초)에 밴드가 멈춘다.
    lines: [
      { id: 'verse', get label() { return tx('벌스', 'Verse'); }, startBeat: 6.5, endBeat: 38.5 },
      { id: 'prechorus', get label() { return tx('프리코러스', 'Pre-chorus'); }, startBeat: 74, endBeat: 106.5 },
      { id: 'chorus', get label() { return tx('코러스', 'Chorus'); }, startBeat: 106.5, endBeat: 146.5 },
    ],
    // 보정·베이스 루프는 곡 1만 쓰지만 형식을 맞춰 둔다: 박 48–64(4마디)는 다섯 악기가 모두 나오는 곳
    // (베이스·일렉·드럼이 박 40–41에 들어온 뒤 끊김 없음, 드럼은 박 72쯤 한 번 쉰다).
    calibLoopBeats: [48, 64],
    bassLoopBeats: [48, 56],
  },
  morning: {
    id: 'morning',
    get title() {
      return tx('Toward the Morning', 'Toward the Morning');
    },
    meter: 4,
    // 2026-12 녹음(Toward the Morning Stems, 128 BPM, 191.85초). 드럼 타격을 직선으로 맞춘 결과 박 간격 0.46877초 = 127.996 BPM.
    // 마디 선은 파일 맨 앞(−0.02초)에서 4박 단위로 이어지고, 드럼 첫 타격(1.852초)이 둘째 마디 첫 박이다.
    // 보컬 구절 시작(박 3.35, 11.0, 26.4, 34.9)이 모두 마디 선 0.5–1.5박 앞이라 이 위치가 맞는다.
    // 마디 선이 파일 맨 앞보다 아주 조금 앞이라 첫 박이 −0.0225초다(마디 선 기준은 이 값, 드럼 첫 소리는 박 4).
    // 키보드는 0.2초, 보컬은 1.6초, 드럼은 1.86초, 베이스는 32.3초(박 69)에 들어온다.
    bpm: 128,
    startOffsetSec: -0.0105, // 실제 드럼 첫 타격을 재어 -0.0225에서 고침(박 격자와 소리 어긋남 ≈ 12ms)
    placeholderDurationSec: 191.9, // 실제 파일이 있으면 쓰이지 않는다
    gainDb: 0,
    // 처음 25초를 ≈ −21 LUFS로. 첫 구간(앞 8마디 + 보컬 1·2구절)이 끝나는 박 64(29.99초)까지 dB 직선으로 내린다. 베이스는 32.3초에 들어온다.
    gainEnvelope: [
      { t: 0, db: 3.5 },
      { t: 29.99, db: 0 },
    ],
    instruments: ['vocal', 'keyboard', 'bass', 'drums'],
    figure: { bass: 'elecBass' },
    labels: { bass: () => tx('일렉 베이스', 'Electric bass') },
    spreadPan: { vocal: 0, keyboard: -0.5, bass: 0, drums: 0.3 },
    stems: {
      vocal: { url: '/audio/morning_stem_vocal.flac', timelineUrl: '/audio/tl_morning_vocal.json' },
      drums: { url: '/audio/morning_stem_drums.flac', timelineUrl: '/audio/tl_morning_drums.json' },
      bass: { url: '/audio/morning_stem_bass.flac', timelineUrl: '/audio/tl_morning_bass.json' },
      keyboard: { url: '/audio/morning_stem_keyboard.flac', timelineUrl: '/audio/tl_morning_keyboard.json' },
    },
    // 구간 버튼 = 곡의 부분마다 처음 나오는 곳 하나(전주·간주·후주는 뺀다). 박 단위, 가사 태그와 소리 분석으로 정함(귀 확인 필요).
    // 곡 짜임: 전주(0–1.6초) · 벌스 12.65초 · 프리코러스 27.4초 · 코러스 46.4초 · 간주 74.0–76.35초 · 2절 · 프리코러스 · 코러스(106.4초) ·
    // 브리지 134.07초 · 마지막 코러스 157.05초 · 후주 184.24초. 경계 근거: 보컬이 쉬는 곳(RMS가 크게 떨어지는 곳), 베이스가 박 68·박 99.5에서 들어오는 것,
    // 코러스 둘의 보컬 리듬이 거의 같은 것(겹침 0.83–0.86), 브리지에서 베이스가 빠지고 박 316–335는 드럼도 멈추는 것.
    lines: [
      { id: 'verse', get label() { return tx('벌스', 'Verse'); }, startBeat: 27, endBeat: 58 },
      { id: 'prechorus', get label() { return tx('프리코러스', 'Pre-chorus'); }, startBeat: 58, endBeat: 99 },
      { id: 'chorus', get label() { return tx('코러스', 'Chorus'); }, startBeat: 99, endBeat: 156 },
      { id: 'bridge', get label() { return tx('브리지', 'Bridge'); }, startBeat: 286, endBeat: 334.5 },
    ],
    // 박 96–112(4마디)는 네 악기가 모두 나온다(베이스는 박 88쯤 한 번 쉬고 96부터 이어진다).
    calibLoopBeats: [96, 112],
    bassLoopBeats: [96, 104],
  },
};

export const SONG_IDS: SongId[] = ['hbd', 'nemo', 'morning'];

/** 옛 주소(/room/song2)를 새 곡으로 잇는다 */
export const SONG_ALIASES: Record<string, SongId> = { song2: 'nemo' };

/** 이 곡에서 보이는 악기 이름(곡마다 다른 이름이 있으면 그것, 없으면 기본 이름). 곡을 모르면 곡 1 */
export const labelOf = (song: SongId | null | undefined, id: InstrumentId): string => SONGS[song ?? 'hbd'].labels?.[id]?.() ?? INSTRUMENT_LABEL[id];
/** 좁은 자리(레인 줄 이름)용 짧은 이름 */
export const shortLabelOf = (song: SongId | null | undefined, id: InstrumentId): string => SONGS[song ?? 'hbd'].shortLabels?.[id]?.() ?? INSTRUMENT_SHORT[id];

/** 이 곡의 악기 목록(카드 순서). 곡을 모르면 곡 1 */
export const instrumentsOf = (id: SongId | null | undefined): InstrumentId[] => SONGS[id ?? 'hbd'].instruments;
/** 이 곡에 저음 도움용 옥타브 위 스템(bassOct)이 있는가 */
export const hasBassOct = (id: SongId | null | undefined) => !!SONGS[id ?? 'hbd'].stems.bassOct;

export const beatSec = (song: SongConfig) => 60 / song.bpm;
export const beatToSec = (song: SongConfig, beat: number) => song.startOffsetSec + beat * beatSec(song);

/** 곡 위치 t(초)에서 gainEnvelope의 값(dB). 곡선이 없으면 0 */
export const envelopeDb = (song: SongConfig | null | undefined, t: number): number => {
  const e = song?.gainEnvelope;
  if (!e?.length) return 0;
  if (t <= e[0].t) return e[0].db;
  for (let i = 1; i < e.length; i++) {
    if (t < e[i].t) return e[i - 1].db + ((e[i].db - e[i - 1].db) * (t - e[i - 1].t)) / (e[i].t - e[i - 1].t);
  }
  return e[e.length - 1].db;
};
