// 단서 질문 편집본(구성안 6.2–6.3절). 세트마다 곡이 다르다: 세트 1 = 곡 1, 세트 2 = 곡 2, 세트 3 = 곡 3.
// 질문 구간만 미리 잘라 둔 스템(public/audio/probe/, scripts/cut-probe-clips.mjs)으로 브라우저에서 만든다.
// 모든 편집본은 단서 하나만 바꾸고 같은 크기로 맞춘다(로빙 없음). 차이를 분명히 알 수 있게 "강"으로 바꾼다.
// 리듬은 음높이가 없는 타악기의 타격 위치만 옮긴다. 높낮이(contour)는 따로 녹음한 소리가 있어야 해서 아직 만들 수 없다.

import { SONGS, beatToSec } from '../config/songs';
import { tx } from '../i18n';
import type { CueId, EmphId, ProbeSet, SongId } from '../types';
import { fetchTimeline } from './timeline';

export type ClipId = 'orig' | 'rhythm_orig' | CueId | `emph_${EmphId}`;

/** 원본 쪽에 틀 소리. 리듬 질문은 두 소리 모두 타악기를 키워서 견준다 */
export const baseClip = (cue: CueId | 'ref'): ClipId => (cue === 'rhythm' ? 'rhythm_orig' : 'orig');

interface ProbeSong {
  song: SongId;
  /** 질문 구간(박). scripts/cut-probe-clips.mjs와 같아야 한다 */
  beats: [number, number];
  /** 구간 처음에서 첫 마디 첫 박까지의 박 수 */
  downbeat: number;
  stems: string[];
  melody: string;
  percussion: string;
  /** 리듬 질문에서 두 소리 모두 타악기를 키우는 값(dB). 타악기 녹음이 작은 곡일수록 크게 */
  rhythmDb: number;
  /** 한 옥타브 위 베이스(곡 1에만 있다) */
  bassHigh?: string;
}

export const PROBE_SONGS: Record<ProbeSet, ProbeSong> = {
  1: { song: 'hbd', beats: [23, 35], downbeat: 1, stems: ['piano', 'cajon', 'trumpet', 'bass'], melody: 'trumpet', percussion: 'cajon', rhythmDb: 11, bassHigh: 'bass_oct' },
  2: { song: 'nemo', beats: [108, 124], downbeat: 0, stems: ['vocal', 'piano', 'elec', 'bass', 'drums'], melody: 'vocal', percussion: 'drums', rhythmDb: 11 },
  3: { song: 'morning', beats: [100, 116], downbeat: 0, stems: ['vocal', 'keyboard', 'bass', 'drums'], melody: 'vocal', percussion: 'drums', rhythmDb: 4 },
};

export const probeSongTitle = (set: ProbeSet) => SONGS[PROBE_SONGS[set].song].title;

/** 공개 표에 쓰는 "바꾼 것" 설명(리포트·내보내기, probe_manifest 역할) */
export const PROBE_MANIFEST: Record<ClipId, { label: string; change: string; placeholderNote?: string }> = {
  orig: {
    get label() { return tx('원본', 'Original'); },
    get change() { return tx('바꾸지 않았어요(같은 소리를 두 번)', 'Nothing changed (the same sound twice)'); },
  },
  rhythm_orig: {
    get label() { return tx('원본', 'Original'); },
    get change() { return tx('원래 리듬이에요(타악기만 조금 키웠어요)', 'The original rhythm (only the percussion is a little louder)'); },
  },
  attack: {
    get label() { return tx('시작 소리', 'Note start'); },
    get change() {
      return tx(
        '시작 소리를 부드럽게 했어요(음이 커지는 데 약 0.15초, 타악기는 아주 살짝만)',
        'Made the note starts softer (each note takes about 0.15 s to reach full volume; percussion only very slightly)',
      );
    },
  },
  bright: {
    get label() { return tx('밝기', 'Brightness'); },
    get change() { return tx('높은 소리를 많이 줄여 어둡게 했어요(약 1 kHz 위를 줄임)', 'Turned high sounds down a lot to make it darker (cut above about 1 kHz)'); },
  },
  contour: {
    get label() { return tx('높낮이', 'Pitch'); },
    get change() { return tx('멜로디의 큰 도약을 작은 음정으로 바꿨어요', 'Changed the big jump in the melody into a small step'); },
    get placeholderNote() {
      return tx(
        '지금은 이 소리를 만들지 않아요(트럼펫을 따로 녹음한 소리가 있어야 해요). 이 설명은 예전 기록에만 나와요.',
        "This sound isn't made right now (it needs a separately recorded trumpet). This note only appears in older records.",
      );
    },
  },
  rhythm: {
    get label() { return tx('리듬', 'Rhythm'); },
    get change() { return tx('타악기가 치는 자리를 엇박으로 옮겼어요(빠르기와 마디 첫 박은 그대로)', 'Moved the percussion hits off the beat (same speed, same first beat of each bar)'); },
  },
  emph_melody: { get label() { return tx('멜로디 강조', 'Melody boost'); }, get change() { return tx('멜로디(트럼펫이나 노래) +9 dB', 'Melody (trumpet or singing) +9 dB'); } },
  emph_rhythm: { get label() { return tx('박 강조', 'Beat boost'); }, get change() { return tx('타악기(카혼이나 드럼) +9 dB', 'Percussion (cajon or drums) +9 dB'); } },
  emph_bass: {
    get label() { return tx('저음 강조', 'Bass boost'); },
    get change() { return tx('베이스 +9 dB(곡 1은 한 옥타브 위 베이스도 겹침)', 'Bass +9 dB (Song 1 also adds the bass one octave up)'); },
  },
  emph_attack: {
    get label() { return tx('시작 소리 강조', 'Note start boost'); },
    get change() { return tx('모든 악기의 음이 시작된 직후 약 30 ms를 +9 dB 키움', 'First ~30 ms of every note on all instruments +9 dB'); },
  },
  emph_clarity: {
    get label() { return tx('또렷함 강조', 'Clarity boost'); },
    get change() { return tx('1–3 kHz 대역 +9 dB', '1–3 kHz band +9 dB'); },
  },
};

// 모든 편집본을 원본(orig)과 같은 크기(RMS)로 맞추고, 가장 뾰족한 편집본도 피크가 −1 dBFS 아래에 머물게 하는 값(실측).
export const CLIP_LOUDNESS_DB = -26;
const PEAK_LIMIT_DB = -1;

interface Recipe {
  /** 역할별 가감(dB). 방 기본 균형(모두 0 dB)에서 더한다 */
  gain?: { melody?: number; percussion?: number; bass?: number; bassHigh?: number };
  /** 합에 거는 필터 */
  filter?: BiquadFilterOptions;
  /** 음 시작마다 소리가 커지는 데 걸리는 시간(초) */
  softAttack?: { sec: number; percussionSec: number };
  /** 음 시작 직후 이 시간(초) 동안만 +dB */
  sharpAttack?: { db: number; sec: number };
  /** 타악기를 곡마다 정한 값(rhythmDb)만큼 키운다 */
  rhythmMix?: boolean;
  /** 타악기 타격을 엇박으로 옮긴다 */
  offbeat?: boolean;
}

const RECIPES: Partial<Record<ClipId, Recipe>> = {
  orig: {},
  attack: { softAttack: { sec: 0.15, percussionSec: 0.012 } }, // 타악기는 더 길면 타격이 사라져 리듬까지 달라진다
  bright: { filter: { type: 'lowpass', frequency: 1000, Q: Math.SQRT1_2 } }, // 2차 = 12 dB/옥타브
  rhythm_orig: { rhythmMix: true },
  rhythm: { rhythmMix: true, offbeat: true },
  emph_melody: { gain: { melody: 9 } },
  emph_rhythm: { gain: { percussion: 9 } },
  emph_bass: { gain: { bass: 9, bassHigh: -3 } },
  // 소리 맞추기 ④ "또렷하게"와 같은 대역(1.7 kHz 중심 peaking, Q 0.9)
  emph_clarity: { filter: { type: 'peaking', frequency: 1700, Q: 0.9, gain: 9 } },
  emph_attack: { sharpAttack: { db: 9, sec: 0.03 } },
};

/** 단서 편집본으로 만들 수 있는 클립 */
export const AVAILABLE_CLIPS: ClipId[] = ['orig', 'rhythm_orig', 'attack', 'bright', 'rhythm', 'emph_melody', 'emph_rhythm', 'emph_bass', 'emph_attack', 'emph_clarity'];

/** 편집본을 만드는 표본 속도. 기기 문맥(ctx.sampleRate)이 44.1·48 kHz 어느 쪽이든 같게 만들고, 재생할 때 브라우저가 맞춘다 */
export const CLIP_RATE = 48000;

/** 소리 준비 실패. reason: fetch(파일 못 받음)·decode(브라우저가 FLAC을 못 읽음)·render(편집본 만들기 실패) */
export class ProbeAudioError extends Error {
  reason: 'fetch' | 'decode' | 'render' | 'other';
  constructor(reason: 'fetch' | 'decode' | 'render' | 'other', message: string) {
    super(message);
    this.reason = reason;
    this.name = 'ProbeAudioError';
  }
}
export function asProbeAudioError(e: unknown): ProbeAudioError {
  if (e instanceof ProbeAudioError) return e;
  return new ProbeAudioError('other', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
}

/** decodeAudioData: 예전 WebKit은 약속(Promise)을 돌려주지 않아 콜백 방식으로 부른다. 디코딩하면 원본 버퍼가 비므로 복사해서 넘긴다 */
function decode(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    try {
      const p = ctx.decodeAudioData(bytes.slice(0), resolve, (err) => reject(err ?? new Error('decodeAudioData failed')));
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (e) {
      reject(e);
    }
  }).catch((e) => {
    throw new ProbeAudioError('decode', e instanceof Error ? `${e.name}: ${e.message}` : String(e ?? 'decode failed'));
  });
}

function newOffline(channels: number, length: number, rate: number): OfflineAudioContext {
  const Off = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  return new Off(channels, length, rate);
}

const cache = new Map<string, Promise<AudioBuffer>>();
const stemCache = new Map<string, Promise<{ data: Float32Array<ArrayBuffer>; onsets: number[] }>>();

export function getProbeClip(_ctx: BaseAudioContext, id: ClipId, set: ProbeSet): Promise<AudioBuffer> {
  const key = `${set}:${id}`;
  let hit = cache.get(key);
  if (!hit) {
    if (!RECIPES[id]) return Promise.reject(new Error(`probe clip "${id}" is not available (needs a separate take)`));
    hit = renderClip(CLIP_RATE, id, set);
    cache.set(key, hit);
    hit.catch(() => cache.delete(key)); // 실패는 기억하지 않는다
  }
  return hit;
}

/** 미리 잘라 둔 스템 조각과 그 안의 음 시작 시각(조각 처음 = 0초) */
function loadStem(sampleRate: number, set: ProbeSet, stem: string) {
  const { song, beats } = PROBE_SONGS[set];
  const key = `${song}:${stem}:${sampleRate}`;
  let hit = stemCache.get(key);
  if (!hit) {
    hit = (async () => {
      const url = `/audio/probe/${song}_${stem}.flac`;
      const bytes = await fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(`${url}: ${r.status}`);
          return r.arrayBuffer();
        })
        .catch((e) => {
          throw new ProbeAudioError('fetch', e instanceof Error ? e.message : String(e));
        });
      // 디코딩용 문맥(소리는 내지 않는다). 스템은 모노
      const dec = await decode(newOffline(1, 1, sampleRate), bytes);
      const data = new Float32Array(dec.length);
      data.set(dec.getChannelData(0));
      let onsets: number[] = [];
      if (stem !== 'bass_oct') {
        const tlUrl = `/audio/tl_${song}_${stem}.json`;
        const tl = await fetchTimeline(tlUrl);
        if (!tl) throw new ProbeAudioError('fetch', `${tlUrl}: no timeline`); // 음 시작 시각 없이는 편집본이 달라지지 않는다
        const start = beatToSec(SONGS[song], beats[0]);
        onsets = (tl.onsets ?? []).map((o) => o.t - start).filter((t) => t > -0.05 && t < data.length / sampleRate);
      }
      return { data, onsets };
    })();
    stemCache.set(key, hit);
    hit.catch(() => stemCache.delete(key));
  }
  return hit;
}

/**
 * 타악기 엇박: 마디 첫 박이 아닌 박마다 앞 반 박과 뒤 반 박을 맞바꾼다.
 * 첫 박과 빠르기는 그대로이고, 나머지 타격은 "그리고" 자리로 옮겨 간다. 타격 앞머리가 잘리지 않게 15 ms 앞에서 자른다.
 */
function offbeat(data: Float32Array<ArrayBuffer>, sampleRate: number, beatSec: number, downbeat: number, meter: number) {
  const out = new Float32Array(data);
  const half = Math.round((beatSec / 2) * sampleRate);
  const fade = Math.round(0.005 * sampleRate);
  for (let b = 0; ; b++) {
    const i0 = Math.max(0, Math.round((b * beatSec - 0.015) * sampleRate));
    if (i0 + 2 * half > data.length) break;
    if ((((b - downbeat) % meter) + meter) % meter === 0) continue;
    for (let i = 0; i < half; i++) {
      const w = Math.min(1, i / fade, (half - 1 - i) / fade); // 자른 곳 잡음 방지
      out[i0 + i] = data[i0 + half + i] * w;
      out[i0 + half + i] = data[i0 + i] * w;
    }
  }
  return out;
}

/** 음 시작마다 소리를 0에서 sec초 동안 올린다(다음 음 시작까지). 길이·리듬은 그대로, 시작 부분만 부드럽게 */
function softAttack(data: Float32Array<ArrayBuffer>, sampleRate: number, onsets: number[], sec: number) {
  const out = new Float32Array(data);
  const rise = Math.round(sec * sampleRate);
  onsets.forEach((t, k) => {
    const i0 = Math.max(0, Math.round((t - 0.003) * sampleRate));
    const next = k + 1 < onsets.length ? Math.round((onsets[k + 1] - 0.003) * sampleRate) : data.length;
    for (let i = i0; i < Math.min(i0 + rise, next, data.length); i++) out[i] = data[i] * ((i - i0) / rise);
  });
  return out;
}

/** 음 시작 직후 sec 동안만 db만큼 더 키운다(5 ms 올림 + 부드럽게 내림, 클릭 없음) */
function sharpAttack(g: AudioParam, onsets: number[], db: number, sec: number) {
  const peak = Math.pow(10, db / 20);
  g.setValueAtTime(1, 0);
  for (const t of onsets) {
    if (t < 0.01) continue;
    g.setValueAtTime(1, t - 0.008);
    g.linearRampToValueAtTime(peak, t + 0.004);
    g.setValueAtTime(peak, t + 0.004);
    g.linearRampToValueAtTime(1, t + sec);
  }
}

/** 소리 크기 재기(엔진 normalizeTo와 같은 방식): 무음 제외 RMS(dBFS) */
export function rmsDb(data: Float32Array): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i] * data[i];
    if (v > 1e-7) {
      s += v;
      n++;
    }
  }
  return n ? 10 * Math.log10(s / n) : -Infinity;
}

export function peakDb(data: Float32Array): number {
  let m = 0;
  for (let i = 0; i < data.length; i++) m = Math.max(m, Math.abs(data[i]));
  return 20 * Math.log10(m || 1e-9);
}

async function renderClip(sampleRate: number, id: ClipId, set: ProbeSet): Promise<AudioBuffer> {
  const r = RECIPES[id]!;
  const p = PROBE_SONGS[set];
  const meta = SONGS[p.song];
  const sids = r.gain?.bassHigh != null && p.bassHigh ? [...p.stems, p.bassHigh] : p.stems;
  const stems = await Promise.all(sids.map((s) => loadStem(sampleRate, set, s)));
  const len = stems[0].data.length;
  const off = newOffline(1, len, sampleRate);
  const bus = new GainNode(off);
  let tail: AudioNode = bus;
  if (r.filter) tail = bus.connect(new BiquadFilterNode(off, r.filter));
  tail.connect(off.destination);
  sids.forEach((sid, k) => {
    const { onsets } = stems[k];
    let { data } = stems[k];
    const perc = sid === p.percussion;
    if (r.softAttack) data = softAttack(data, sampleRate, onsets, perc ? r.softAttack.percussionSec : r.softAttack.sec);
    if (r.offbeat && perc) data = offbeat(data, sampleRate, 60 / meta.bpm, p.downbeat, meta.meter);
    const b = off.createBuffer(1, len, sampleRate);
    b.copyToChannel(data.subarray(0, len), 0);
    const src = new AudioBufferSourceNode(off, { buffer: b });
    const role = perc ? 'percussion' : sid === p.melody ? 'melody' : sid === 'bass' ? 'bass' : sid === p.bassHigh ? 'bassHigh' : null;
    const db = ((role && r.gain?.[role]) || 0) + (r.rhythmMix && perc ? p.rhythmDb : 0);
    const trim = new GainNode(off, { gain: Math.pow(10, db / 20) });
    const env = new GainNode(off, { gain: 1 });
    if (r.sharpAttack) sharpAttack(env.gain, onsets, r.sharpAttack.db, r.sharpAttack.sec);
    src.connect(env).connect(trim).connect(bus);
    src.start();
  });
  const rendered = await new Promise<AudioBuffer>((resolve, reject) => {
    try {
      off.oncomplete = (ev) => resolve(ev.renderedBuffer); // 옛 WebKit은 약속을 안 돌려준다
      const p = off.startRendering() as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    } catch (e) {
      reject(e);
    }
  }).catch((e) => {
    throw new ProbeAudioError('render', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  });
  const d = rendered.getChannelData(0);
  // 시작·끝 20 ms 페이드(구간 경계 잡음 방지)
  const f = Math.round(0.02 * sampleRate);
  for (let i = 0; i < f && i < d.length; i++) {
    const w = i / f;
    d[i] *= w;
    d[d.length - 1 - i] *= w;
  }
  // 모두 같은 크기로(원본과 같은 RMS). 피크가 한도를 넘으면 한도에 맞추지 말고 CLIP_LOUDNESS_DB를 낮춰야 한다(테스트로 확인)
  const g = Math.pow(10, (CLIP_LOUDNESS_DB - rmsDb(d)) / 20);
  for (let i = 0; i < d.length; i++) d[i] *= g;
  if (peakDb(d) > PEAK_LIMIT_DB) console.warn(`probe clip ${id}: peak ${peakDb(d).toFixed(2)} dBFS`);
  return rendered;
}

export const CUE_CLIPS: CueId[] = ['attack', 'bright', 'contour', 'rhythm'];
export const emphClip = (e: EmphId): ClipId => `emph_${e}` as ClipId;
