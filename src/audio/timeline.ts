// 스템 타임라인: RMS(10 ms 간격)와 온셋. 구성안 7.4절의 "미리 분석한 타임라인".
// 실제 녹음은 오프라인 JSON(timelineUrl)을 쓰는 것이 원칙이고, 없으면 여기서 버퍼를 직접 분석한다.

import type { OnsetKind } from './placeholder';

export interface Onset {
  t: number; // 초
  strength: number; // 0–1
  /** 드럼은 JSON 분석에서 'kick'(킥)·'snare'(스네어)로 나뉘어 온다 */
  kind?: OnsetKind | 'kick' | 'snare';
  /** 음 길이(초, 알 때만) */
  dur?: number;
  /** 여음 길이(초): 소리가 시작한 뒤 울리는 시간. 오프라인 분석 JSON의 `d`. 타악기에는 없다 */
  d?: number;
}

/** 여음 길이를 모를 때 쓰는 짧은 기본값(초) */
export const DEFAULT_RING = 0.45;
const RING_DB = 22;
const RING_MAX = 4;

/**
 * d가 없는 온셋(음높이 있는 악기)에 RMS 엔벨로프로 여음 길이를 채운다.
 * 시작 뒤 80 ms의 최대보다 22 dB 아래로 내려가는 곳, 또는 다음 온셋 중 먼저 오는 곳까지(최대 4초).
 * JSON에 d가 있으면 건드리지 않는다.
 */
export function fillRing(tl: Timeline): void {
  const n = tl.rmsDb.length;
  tl.onsets.forEach((o, i) => {
    if (o.d != null) return;
    const f0 = Math.max(0, Math.round(o.t / tl.hop));
    if (f0 >= n) { o.d = DEFAULT_RING; return; }
    let pk = -200;
    for (let f = f0; f < Math.min(n, f0 + Math.round(0.08 / tl.hop)); f++) pk = Math.max(pk, tl.rmsDb[f]);
    const lim = Math.min(o.t + RING_MAX, i + 1 < tl.onsets.length ? tl.onsets[i + 1].t : Infinity);
    let end = lim;
    for (let f = f0; f < n && f * tl.hop < lim; f++) {
      if (tl.rmsDb[f] < pk - RING_DB) { end = f * tl.hop; break; }
    }
    o.d = Math.max(0.08, Math.min(end, lim) - o.t);
  });
}

export interface Timeline {
  hop: number; // 초
  rms: Float32Array; // 0–1로 정규화된 RMS
  rmsDb: Float32Array; // 원래 dBFS
  onsets: Onset[];
  /** 상대 음높이(0–1). 자리표시에는 음높이가 없으므로 null */
  pitch: Float32Array | null;
  peakDb: number;
  loudnessDb: number; // 전체 RMS dBFS (LUFS 대용 근사)
}

export const HOP = 0.01;

/**
 * opts.melodic: 음높이가 있는 악기(트럼펫·피아노·베이스). 이어서 부는/누르는 음은 크기가 거의 그대로라
 * 크기 증가만으로는 새 음을 놓친다. 이때는 음색(스펙트럼) 변화로 찾은 음 시작을 더한다.
 */
export function analyzeBuffer(data: Float32Array, sampleRate: number, knownOnsets?: Onset[], opts: { melodic?: boolean; percussion?: boolean } = {}): Timeline {
  const hopN = Math.max(1, Math.round(HOP * sampleRate));
  const frames = Math.ceil(data.length / hopN);
  const rmsDb = new Float32Array(frames);
  const raw = new Float32Array(frames);
  let peak = 0;
  let sumSq = 0;
  let active = 0;
  for (let f = 0; f < frames; f++) {
    let s = 0;
    const i0 = f * hopN;
    const i1 = Math.min(data.length, i0 + hopN);
    for (let i = i0; i < i1; i++) {
      const v = data[i];
      s += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const r = Math.sqrt(s / Math.max(1, i1 - i0));
    raw[f] = r;
    rmsDb[f] = 20 * Math.log10(r + 1e-9);
    if (rmsDb[f] > -60) {
      sumSq += s;
      active += i1 - i0;
    }
  }
  let maxR = 0;
  for (let f = 0; f < frames; f++) if (raw[f] > maxR) maxR = raw[f];
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) rms[f] = maxR > 0 ? raw[f] / maxR : 0;

  const onsets = knownOnsets ?? (opts.melodic ? mergeOnsets(detectOnsets(rmsDb), detectFluxOnsets(data, sampleRate, rmsDb)) : detectOnsets(rmsDb));
  if (!knownOnsets && opts.percussion) classifyHits(data, sampleRate, onsets);
  return {
    hop: HOP,
    rms,
    rmsDb,
    onsets,
    pitch: null,
    peakDb: 20 * Math.log10(peak + 1e-9),
    loudnessDb: 10 * Math.log10(sumSq / Math.max(1, active) + 1e-12),
  };
}

/** 단순 에너지 증가 온셋 검출(실제 녹음 + JSON 없음일 때의 대체 수단) */
function detectOnsets(rmsDb: Float32Array): Onset[] {
  const out: Onset[] = [];
  let last = -1;
  for (let f = 2; f < rmsDb.length; f++) {
    const rise = rmsDb[f] - rmsDb[f - 2];
    if (rise > 9 && rmsDb[f] > -45 && f - last > 8) {
      out.push({ t: f * HOP, strength: Math.min(1, (rmsDb[f] + 45) / 40) });
      last = f;
    }
  }
  return out;
}

/**
 * 카혼 타격 종류(opts.percussion). 가운데를 치는 "쿵"(bassTone)은 낮고 둥근 소리라 파형이 0을 드물게 지나고,
 * 가장자리를 치는 "탁"(slap)은 밝은 소리라 자주 지난다. 시작 뒤 40 ms의 0 지남 횟수로 나눈다.
 * (곡 1 녹음: 쿵 15–39번, 탁 182–205번으로 뚜렷하게 갈림.) 기준은 이 곡의 두 무리 사이 가운데로 잡는다.
 * 실제 녹음에는 이 표시가 없어서 연주자 그림이 움직이지 않았다(InstrumentCard는 kind로 자세를 고른다).
 */
function classifyHits(data: Float32Array, sampleRate: number, onsets: Onset[]) {
  if (onsets.length === 0) return;
  const n = Math.round(0.04 * sampleRate);
  const zc = onsets.map((o) => {
    const i0 = Math.round(o.t * sampleRate);
    let z = 0;
    let prev = data[i0] ?? 0;
    for (let i = i0 + 1; i < i0 + n && i < data.length; i++) {
      const v = data[i];
      if ((v >= 0) !== (prev >= 0)) z++;
      prev = v;
    }
    return z / 0.04; // 1초당 횟수
  });
  const sorted = [...zc].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)];
  const hi = sorted[Math.floor(sorted.length * 0.9)];
  // 두 무리가 뚜렷하지 않으면(한 종류만 친 곡) 고정 기준 2500회/초
  const cut = hi > lo * 2 ? (lo + hi) / 2 : 2500;
  onsets.forEach((o, i) => { o.kind = zc[i] > cut ? 'slap' : 'bassTone'; });
}

/** 제자리 FFT(기수 2). re, im 길이는 2의 거듭제곱 */
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

/**
 * 스펙트럼 변화(로그 스펙트럴 플럭스)로 찾은 음 시작. 프레임은 HOP(10 ms) 간격이라 rmsDb와 같은 칸을 쓴다.
 * 24 kHz 근처로 줄여 1024점 FFT(약 43 ms 창)를 쓰고, 60 Hz–5 kHz 칸만 본다.
 */
function detectFluxOnsets(data: Float32Array, sampleRate: number, rmsDb: Float32Array): Onset[] {
  const dec = Math.max(1, Math.round(sampleRate / 24000));
  const sr = sampleRate / dec;
  const len = Math.floor(data.length / dec);
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (let k = 0; k < dec; k++) s += data[i * dec + k];
    x[i] = s / dec;
  }
  const N = 1024;
  const hopN = HOP * sr;
  const frames = rmsDb.length;
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const k0 = Math.max(1, Math.floor((60 * N) / sr));
  const k1 = Math.min(N / 2, Math.ceil((5000 * N) / sr));
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  let prev = new Float32Array(k1 - k0);
  let cur = new Float32Array(k1 - k0);
  const flux = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    // 창의 가운데가 프레임 시각에 오도록
    const start = Math.round(f * hopN - N / 2);
    for (let i = 0; i < N; i++) {
      const j = start + i;
      re[i] = j >= 0 && j < len ? x[j] * win[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    let s = 0;
    for (let k = k0; k < k1; k++) {
      const v = Math.log1p(100 * Math.hypot(re[k], im[k]));
      cur[k - k0] = v;
      const d = v - prev[k - k0];
      if (d > 0 && f > 0) s += d;
    }
    flux[f] = s;
    [prev, cur] = [cur, prev];
  }
  let max = 0;
  for (let f = 0; f < frames; f++) if (flux[f] > max) max = flux[f];
  if (max <= 0) return [];
  for (let f = 0; f < frames; f++) flux[f] /= max;

  let peakDb = -120;
  for (let f = 0; f < frames; f++) if (rmsDb[f] > peakDb) peakDb = rmsDb[f];
  const out: Onset[] = [];
  let last = -99;
  const W = 7; // 앞뒤 70 ms 안에서 가장 큰 곳
  const M = 25; // 앞뒤 250 ms 평균보다 충분히 클 때
  for (let f = W; f < frames - W; f++) {
    const v = flux[f];
    let isPeak = true;
    for (let d = -W; d <= W && isPeak; d++) if (flux[f + d] > v) isPeak = false;
    if (!isPeak) continue;
    let sum = 0;
    let n = 0;
    for (let d = -M; d <= M; d++) {
      const g = f + d;
      if (g >= 0 && g < frames) { sum += flux[g]; n++; }
    }
    if (v < sum / n + 0.1) continue;
    // 소리가 나고 있는 곳만(가장 큰 소리보다 35 dB 이상 작으면 잡음으로 본다)
    const lvl = Math.max(rmsDb[f], rmsDb[Math.min(frames - 1, f + 3)]);
    if (lvl < peakDb - 35) continue;
    // 120 ms 안에 둘이면 더 뚜렷한 하나만 남긴다(떨림·혀 소리로 한 음을 여러 번 세지 않게)
    if (f - last < 12) {
      if (out.length && v > flux[last]) {
        out[out.length - 1] = { t: f * HOP, strength: Math.min(1, (lvl + 45) / 40) };
        last = f;
      }
      continue;
    }
    out.push({ t: f * HOP, strength: Math.min(1, (lvl + 45) / 40) });
    last = f;
  }
  return out;
}

/**
 * 크기로 찾은 시작(a)에 스펙트럼으로 찾은 시작(b)을 더한다.
 * 크기 시작의 150 ms 앞 ~ 60 ms 뒤에 있는 것은 같은 음(손가락·숨 소리가 먼저 들린 것)으로 보고 뺀다.
 */
function mergeOnsets(a: Onset[], b: Onset[]): Onset[] {
  const out = [...a];
  for (const o of b) if (!a.some((x) => o.t - x.t > -0.15 && o.t - x.t < 0.06)) out.push(o);
  return out.sort((p, q) => p.t - q.t);
}

export function rmsAt(tl: Timeline | undefined, t: number): number {
  if (!tl || t < 0) return 0;
  const f = Math.floor(t / tl.hop);
  if (f >= tl.rms.length) return 0;
  return tl.rms[f];
}

/** 외부 JSON 타임라인(구성안 8.2절 tl_*.json)을 읽는다. 형식: { hop, rms:number[], onsets:[{t,strength,kind?}], pitch?:number[] } */
export async function fetchTimeline(url: string): Promise<Partial<Timeline> | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const j = await res.json();
    return {
      hop: j.hop ?? HOP,
      rms: j.rms ? Float32Array.from(j.rms) : undefined,
      onsets: j.onsets ?? undefined,
      pitch: j.pitch ? Float32Array.from(j.pitch) : null,
    };
  } catch {
    return null;
  }
}
