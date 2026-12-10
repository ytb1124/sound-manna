// 단서 질문 편집본(구성안 6.2–6.3절). 곡 1의 3–4줄 구간(옥타브 도약 포함)을 실제 스템으로 브라우저에서 만든다.
// 모든 편집본은 단서 하나만 바꾸고 원본과 같은 크기로 맞춘다(로빙 없음).
// 높낮이(contour)·리듬(rhythm) 편집본은 트럼펫 다른 테이크가 있어야 해서(음높이를 옮기는 처리는 쓰지 않는다) 아직 만들 수 없다.
// 실제 편집 파일이 생기면 PROBE_FILES에 경로를 넣으면 그 파일을 쓴다.

import { SONGS, beatToSec } from '../config/songs';
import { tx } from '../i18n';
import type { CueId, EmphId, StemId } from '../types';
import { fetchTimeline } from './timeline';

export type ClipId = 'orig' | CueId | `emph_${EmphId}`;

/** 실제 파일 경로(구성안 8.2절 파일명). null이면 자리표시 */
export const PROBE_FILES: Record<ClipId, string | null> = {
  orig: null, // '/audio/p_hbd_orig.wav'
  attack: null,
  bright: null,
  contour: null,
  rhythm: null,
  emph_melody: null,
  emph_rhythm: null,
  emph_bass: null,
  emph_attack: null,
  emph_clarity: null,
};

/** 공개 표에 쓰는 "바꾼 것" 설명(리포트·내보내기, probe_manifest 역할) */
export const PROBE_MANIFEST: Record<ClipId, { label: string; change: string; placeholderNote?: string }> = {
  orig: {
    get label() { return tx('원본', 'Original'); },
    get change() { return tx('바꾸지 않았어요(같은 소리를 두 번)', 'Nothing changed (the same sound twice)'); },
  },
  attack: {
    get label() { return tx('시작 소리', 'Note start'); },
    get change() {
      return tx(
        '시작 소리를 부드럽게 했어요(소리가 커지는 데 트럼펫·베이스 약 50 ms, 카혼 약 25 ms)',
        'Made the note starts softer (each note takes longer to reach full volume: about 50 ms for trumpet and bass, about 25 ms for cajon)',
      );
    },
  },
  bright: {
    get label() { return tx('밝기', 'Brightness'); },
    get change() { return tx('높은 소리를 줄여 어둡게 했어요(약 1.5 kHz 위를 줄임)', 'Turned down high sounds to make it darker (cut above about 1.5 kHz)'); },
  },
  contour: {
    get label() { return tx('높낮이', 'Pitch'); },
    get change() { return tx('멜로디의 큰 도약을 작은 음정으로 바꿨어요', 'Changed the big jump in the melody into a small step'); },
    get placeholderNote() {
      return tx(
        '지금은 이 소리를 만들지 않아요(트럼펫을 따로 녹음한 소리가 있어야 해요). 이 설명은 예전 기록에만 나와요.',
        'This sound is not made right now (it needs a separately recorded trumpet). This note only appears in older records.',
      );
    },
  },
  rhythm: {
    get label() { return tx('리듬', 'Rhythm'); },
    get change() { return tx('"따-단" 하고 튀는 리듬을 고르게 바꿨어요(박자는 그대로)', 'Made the bouncy "da-dum" rhythm even (the beat stays the same)'); },
    get placeholderNote() {
      return tx(
        '지금은 이 소리를 만들지 않아요(트럼펫을 따로 녹음한 소리가 있어야 해요). 이 설명은 예전 기록에만 나와요.',
        'This sound is not made right now (it needs a separately recorded trumpet). This note only appears in older records.',
      );
    },
  },
  emph_melody: { get label() { return tx('멜로디 강조', 'Melody boost'); }, get change() { return tx('트럼펫 +6 dB', 'Trumpet +6 dB'); } },
  emph_rhythm: { get label() { return tx('박 강조', 'Beat boost'); }, get change() { return tx('카혼 +6 dB', 'Cajon +6 dB'); } },
  emph_bass: {
    get label() { return tx('저음 강조', 'Bass boost'); },
    get change() { return tx('베이스 +6 dB, 한 옥타브 위 베이스를 −6 dB로 겹침', 'Bass +6 dB, plus the bass one octave up at −6 dB'); },
  },
  emph_attack: {
    get label() { return tx('시작 소리 강조', 'Note start boost'); },
    get change() { return tx('모든 악기의 음이 시작된 직후 약 30 ms를 +6 dB 키움', 'First ~30 ms of every note on all instruments +6 dB'); },
  },
  emph_clarity: {
    get label() { return tx('또렷함 강조', 'Clarity boost'); },
    get change() { return tx('1–3 kHz 대역 +6 dB(소리 맞추기 ④의 "또렷하게"와 같은 처리)', '1–3 kHz band +6 dB (the same as "clearer" in Sound setup step 4)'); },
  },
};

// 모든 편집본을 원본(orig)과 같은 크기(RMS)로 맞추고, 가장 뾰족한 편집본도 피크가 −1 dBFS 아래에 머물게 하는 값(실측).
export const CLIP_LOUDNESS_DB = -26;
const PEAK_LIMIT_DB = -1;

type RenderStemId = Extract<StemId, 'piano' | 'cajon' | 'trumpet' | 'bass' | 'bassOct'>;
const STEM_URLS: Record<RenderStemId, { audio: string; tl?: string }> = {
  piano: { audio: '/audio/hbd_stem_piano.flac', tl: '/audio/tl_hbd_piano.json' },
  cajon: { audio: '/audio/hbd_stem_cajon.flac', tl: '/audio/tl_hbd_cajon.json' },
  trumpet: { audio: '/audio/hbd_stem_trumpet.flac', tl: '/audio/tl_hbd_trumpet.json' },
  bass: { audio: '/audio/hbd_stem_bass.flac', tl: '/audio/tl_hbd_bass.json' },
  bassOct: { audio: '/audio/hbd_stem_bass_oct.flac' },
};
const MIX_STEMS: RenderStemId[] = ['piano', 'cajon', 'trumpet', 'bass'];

interface Recipe {
  /** 스템별 가감(dB). 방 기본 균형(모두 0 dB)에서 더한다 */
  gainDb?: Partial<Record<RenderStemId, number>>;
  /** 합에 거는 필터 */
  filter?: BiquadFilterOptions;
  /** 음 시작마다 소리가 커지는 데 걸리는 시간(초). 스템별 */
  softAttackSec?: Partial<Record<RenderStemId, number>>;
  /** 음 시작 직후 이 시간(초) 동안만 +dB 더하는 스템 */
  sharpAttack?: { stems: RenderStemId[]; db: number; sec: number };
}

const RECIPES: Partial<Record<ClipId, Recipe>> = {
  orig: {},
  attack: { softAttackSec: { trumpet: 0.05, bass: 0.05, cajon: 0.025 } },
  bright: { filter: { type: 'lowpass', frequency: 1500, Q: Math.SQRT1_2 } }, // 2차 = 12 dB/옥타브
  emph_melody: { gainDb: { trumpet: 6 } },
  emph_rhythm: { gainDb: { cajon: 6 } },
  emph_bass: { gainDb: { bass: 6, bassOct: -6 } },
  // 소리 맞추기 ④ "또렷하게"와 같은 처리(엔진의 eqMid: 1.7 kHz 중심 peaking, Q 0.9)를 +6 dB로
  emph_clarity: { filter: { type: 'peaking', frequency: 1700, Q: 0.9, gain: 6 } },
  emph_attack: { sharpAttack: { stems: ['piano', 'cajon', 'trumpet', 'bass'], db: 6, sec: 0.03 } },
};

/** 단서 편집본으로 만들 수 있는 클립 */
export const AVAILABLE_CLIPS: ClipId[] = ['orig', 'attack', 'bright', 'emph_melody', 'emph_rhythm', 'emph_bass', 'emph_attack', 'emph_clarity'];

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

/** 곡 1의 3–4줄 구간(초). 끝에 0.4초 여음을 더한다 */
export function probeRegion() {
  const s = SONGS.hbd;
  const l3 = s.lines.find((l) => l.id === 'line3')!;
  const l4 = s.lines.find((l) => l.id === 'line4')!;
  return { start: beatToSec(s, l3.startBeat), end: beatToSec(s, l4.endBeat) + 0.4 };
}

export function getProbeClip(ctx: BaseAudioContext, id: ClipId): Promise<AudioBuffer> {
  const key = id;
  let hit = cache.get(key);
  if (!hit) {
    hit = makeClip(ctx, id);
    cache.set(key, hit);
    hit.catch(() => cache.delete(key)); // 실패는 기억하지 않는다
  }
  return hit;
}

async function makeClip(ctx: BaseAudioContext, id: ClipId): Promise<AudioBuffer> {
  const url = PROBE_FILES[id];
  if (url) {
    const res = await fetch(url).catch((e) => {
      throw new ProbeAudioError('fetch', String(e));
    });
    if (!res.ok) throw new ProbeAudioError('fetch', `${url}: ${res.status}`);
    return decode(ctx, await res.arrayBuffer());
  }
  if (!RECIPES[id]) throw new Error(`probe clip "${id}" is not available (needs a separate trumpet take)`);
  return renderClip(CLIP_RATE, id);
}

/** 한 스템의 구간 조각과 그 안의 음 시작 시각(조각 처음 = 0초) */
function loadStem(sampleRate: number, sid: RenderStemId) {
  const key = `${sid}:${sampleRate}`;
  let hit = stemCache.get(key);
  if (!hit) {
    hit = (async () => {
      const { start, end } = probeRegion();
      const u = STEM_URLS[sid];
      const [bytes, tl] = await Promise.all([
        fetch(u.audio)
          .then((r) => {
            if (!r.ok) throw new Error(`${u.audio}: ${r.status}`);
            return r.arrayBuffer();
          })
          .catch((e) => {
            throw new ProbeAudioError('fetch', e instanceof Error ? e.message : String(e));
          }),
        u.tl
          ? fetchTimeline(u.tl).then((t) => {
              if (!t) throw new ProbeAudioError('fetch', `${u.tl}: no timeline`); // 음 시작 시각 없이는 편집본이 달라지지 않는다
              return t;
            })
          : Promise.resolve(null),
      ]);
      // 디코딩용 문맥(소리는 내지 않는다). 스템은 모노
      const dec = await decode(newOffline(1, 1, sampleRate), bytes);
      const all = dec.getChannelData(0);
      const i0 = Math.round(start * dec.sampleRate);
      const len = Math.round((end - start) * dec.sampleRate);
      const data = new Float32Array(len);
      data.set(all.subarray(i0, i0 + len));
      const onsets = (tl?.onsets ?? []).map((o) => o.t - start).filter((t) => t > -0.05 && t < end - start);
      return { data, onsets };
    })();
    stemCache.set(key, hit);
    hit.catch(() => stemCache.delete(key));
  }
  return hit;
}

/** 음 시작마다 소리를 0에서 rise초 동안 올린다(길이·리듬은 그대로, 시작 부분만 부드럽게) */
function softAttack(g: AudioParam, onsets: number[], rise: number) {
  g.setValueAtTime(1, 0);
  for (const t of onsets) {
    if (t < 0.02) continue;
    // 시작 직전 8 ms에 걸쳐 내렸다가 시작 시각부터 rise 동안 올린다(앞 음의 끝과 겹치지 않게 앞 음이 가까우면 짧게)
    g.setValueAtTime(1, Math.max(0, t - 0.012));
    g.linearRampToValueAtTime(0.0, t - 0.003);
    g.linearRampToValueAtTime(1, t - 0.003 + rise);
  }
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

async function renderClip(sampleRate: number, id: ClipId): Promise<AudioBuffer> {
  const r = RECIPES[id]!;
  const sids: RenderStemId[] = r.gainDb?.bassOct != null ? [...MIX_STEMS, 'bassOct'] : MIX_STEMS;
  const stems = await Promise.all(sids.map((s) => loadStem(sampleRate, s)));
  const len = stems[0].data.length;
  const off = newOffline(1, len, sampleRate);
  const bus = new GainNode(off);
  let tail: AudioNode = bus;
  if (r.filter) tail = bus.connect(new BiquadFilterNode(off, r.filter));
  tail.connect(off.destination);
  sids.forEach((sid, k) => {
    const { data, onsets } = stems[k];
    const b = off.createBuffer(1, len, sampleRate);
    b.copyToChannel(data, 0);
    const src = new AudioBufferSourceNode(off, { buffer: b });
    const trim = new GainNode(off, { gain: Math.pow(10, (r.gainDb?.[sid] ?? 0) / 20) });
    const env = new GainNode(off, { gain: 1 });
    const rise = r.softAttackSec?.[sid];
    if (rise) softAttack(env.gain, onsets, rise);
    if (r.sharpAttack?.stems.includes(sid)) sharpAttack(env.gain, onsets, r.sharpAttack.db, r.sharpAttack.sec);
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
