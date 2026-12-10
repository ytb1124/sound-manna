// 스템별 온셋(소리가 시작하는 순간) 오프라인 분석 → public/audio/tl_<곡>_<악기>.json
// 사용: node scripts/analyze-stems.mjs [곡 id ...] [--check]
//   (곡 id를 안 쓰면 hbd nemo morning 모두. --check 는 파일을 쓰지 않고 박 격자 대비 오차만 보여 준다.)
// 필요한 것: node 18+, ffmpeg(스템 FLAC을 float32 모노로 풀 때만). 다른 패키지는 쓰지 않는다.
//
// 방법(구성안 7.4절의 "미리 분석한 타임라인"):
//  1. 대역 필터(앞뒤로 한 번씩 걸어 위상 지연이 없음)를 거친 신호의 에너지를 2 ms 간격 dB로 만든다.
//  2. 대역별 dB 상승분(양의 값만)을 더해 "시작 세기"로 쓴다(로그 스펙트럴 플럭스와 같은 생각).
//  3. 피크 고르기: 주변 ±40 ms에서 가장 크고, 주변 평균+문턱보다 크며, 앞 온셋과 최소 간격(박자 기준)을 두는 것만 남긴다.
//     가까운 둘은 더 큰 쪽만 남긴다 → 한 음이 두 번 찍히는 것을 막는다.
//  4. 시각은 상승이 시작되는 곳(피크의 35%)으로 당긴다. 타악기는 파형에서 첫 큰 표본까지 한 번 더 당긴다.
//  5. 타악기가 아닌 스템은 온셋마다 여음 길이 d(초)도 쓴다(addRing: 대역 엔벨로프가 시작 최대치보다 22 dB 아래로 내려가거나 다음 온셋까지, 최대 4초).
//  6. 드럼: 네모의 꿈은 여섯 대역 상승분의 피크를 후보로 잡고, 시작 뒤 30 ms의 40–120 / 120–250 / 250–700 / 7k+ Hz 세기로 킥·스네어를 가른다(하이햇·심벌 제외).
//     모닝(drumsLegacy)은 킥(40–120 Hz)과 스네어(150–500 Hz + 1.5–5 kHz)를 따로 찾는 옛 방식. 하이햇·심벌은 넣지 않는다.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO = path.join(ROOT, 'public/audio');
const FFMPEG = process.env.FFMPEG || (fs.existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg');
const SR = 48000;
const FR = 500; // 프레임 빈도(2 ms)
const FH = SR / FR;

// 곡 정보(src/config/songs.ts와 같은 값). stems = [악기 id, 종류]
const SONGS = {
  hbd: { bpm: 100, start: 0.6, stems: [['piano', 'keys'], ['cajon', 'cajon'], ['bass', 'bass'], ['trumpet', 'wind']] },
  nemo: { bpm: 115, start: 0.0894, stems: [['vocal', 'voice'], ['piano', 'keys'], ['bass', 'bass'], ['elec', 'guitar'], ['drums', 'drums']] },
  morning: { bpm: 128, start: -0.0225, stems: [['vocal', 'voice'], ['keyboard', 'keys'], ['bass', 'bass'], ['drums', 'drumsLegacy']] },
};

// 악기 종류별 설정. bands: 대역(Hz), win: 에너지 창(ms), lag: 상승을 재는 간격(ms), smooth: 평활(프레임),
// delta: 주변 평균보다 이만큼(dB 합) 커야 함, refr: 최소 온셋 간격(박), minVal: 최소 시작 세기, floor: dB 하한(만점 대비)
const KINDS = {
  keys: { bands: [[60, 130], [130, 260], [260, 520], [520, 1000], [1000, 2000], [2000, 4000]], win: 10, lag: 8, smooth: 3, delta: 8, refr: 0.2, minVal: 13, floor: -60 },
  guitar: { bands: [[80, 160], [160, 320], [320, 640], [640, 1280], [1280, 2560], [2560, 5000]], win: 10, lag: 8, smooth: 3, delta: 8, refr: 0.2, minVal: 13, floor: -60 },
  bass: { bands: [[38, 60], [55, 85], [80, 120], [110, 165], [155, 230], [220, 330], [310, 480]], win: 24, lag: 20, smooth: 5, delta: 4, refr: 0.3, minVal: 7, floor: -55 },
  voice: { bands: [[120, 240], [240, 480], [480, 960], [960, 1920], [1920, 3840]], win: 20, lag: 24, smooth: 5, delta: 6, refr: 0.35, minVal: 12, floor: -55 },
  wind: { bands: [[200, 400], [400, 800], [800, 1600], [1600, 3200]], win: 20, lag: 24, smooth: 5, delta: 6, refr: 0.35, minVal: 12, floor: -55 },
  cajon: { gate: 25, bands: [[60, 200], [200, 800], [800, 3000], [3000, 8000]], win: 6, lag: 6, smooth: 3, delta: 5, refr: 0.2, minVal: 9, floor: -55 },
};

for (const [k, v] of Object.entries(JSON.parse(process.env.KOVR || '{}'))) Object.assign(KINDS[k], v); // 실험용: KOVR='{"bass":{"delta":3}}'

// ───────── 신호 처리 ─────────
function loadMono(file) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg 실패: ${file}\n${r.stderr}`);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
}
const db = (v) => 10 * Math.log10(v + 1e-12);

function biquad(type, f0) {
  const w = (2 * Math.PI * f0) / SR, c = Math.cos(w), a = Math.sin(w) / (2 * 0.7071);
  const b0 = type === 'lp' ? (1 - c) / 2 : (1 + c) / 2;
  const b1 = type === 'lp' ? 1 - c : -(1 + c);
  const a0 = 1 + a;
  return [b0 / a0, b1 / a0, b0 / a0, (-2 * c) / a0, (1 - a) / a0];
}
function run(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = v; x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
  }
  return y;
}
const rev = (x) => x.slice().reverse();
/** 앞으로 한 번, 뒤로 한 번 걸어 위상 지연이 없는 대역 통과 */
function bandpass(x, lo, hi) {
  const st = [];
  if (lo) st.push(biquad('hp', lo), biquad('hp', lo));
  if (hi) st.push(biquad('lp', hi), biquad('lp', hi));
  let y = x;
  for (const s of st) y = run(y, s);
  y = rev(y);
  for (const s of st) y = run(y, s);
  return rev(y);
}
/** 신호 → 2 ms 간격, 창 winMs의 평균제곱 에너지(dB). 창은 프레임 가운데에 놓는다 */
function energyDb(y, winMs) {
  const n = Math.floor(y.length / FH);
  const cs = new Float64Array(y.length + 1);
  for (let i = 0; i < y.length; i++) cs[i + 1] = cs[i] + y[i] * y[i];
  const hw = Math.round(((winMs / 1000) * SR) / 2);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const c = f * FH + FH / 2;
    const a = Math.max(0, c - hw), b = Math.min(y.length, c + hw);
    out[f] = db((cs[b] - cs[a]) / Math.max(1, b - a));
  }
  return out;
}
/** 대역별 dB 상승분의 합(하한 floorDb 아래는 하한으로 올려 잡음 상승을 막는다) */
function flux(bandsDb, lag, floorDb) {
  const n = bandsDb[0].length;
  const fl = new Float32Array(n);
  for (const b of bandsDb) {
    for (let i = lag; i < n; i++) {
      const d = Math.max(b[i], floorDb) - Math.max(b[i - lag], floorDb);
      if (d > 0) fl[i] += d;
    }
  }
  return fl;
}
function smooth(a, k) {
  if (k <= 1) return a;
  const out = new Float32Array(a.length), h = k >> 1;
  for (let i = 0; i < a.length; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(a.length - 1, i + h); j++) { s += a[j]; c++; }
    out[i] = s / c;
  }
  return out;
}
/** 피크 고르기(위 3·4번). 반환: 프레임 번호 배열 { peak, foot } */
function pickPeaks(fl, { peakFrames, ctxFrames, delta, refrFrames, minVal, footFrac = 0.35 }) {
  const n = fl.length;
  const cs = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + fl[i];
  const out = [];
  for (let i = 1; i < n - 1; i++) {
    const v = fl[i];
    if (v < minVal || v <= fl[i - 1] || v < fl[i + 1]) continue;
    let ok = true;
    for (let d = 1; d <= peakFrames && ok; d++) {
      if (i - d >= 0 && fl[i - d] > v) ok = false;
      if (i + d < n && fl[i + d] > v) ok = false;
    }
    if (!ok) continue;
    const a = Math.max(0, i - ctxFrames), b = Math.min(n, i + ctxFrames + 1);
    if (v < (cs[b] - cs[a]) / (b - a) + delta) continue;
    const last = out[out.length - 1];
    if (last && i - last.peak < refrFrames) {
      if (v > fl[last.peak]) out[out.length - 1] = { peak: i };
      continue;
    }
    out.push({ peak: i });
  }
  for (const o of out) {
    let j = o.peak;
    const thr = fl[o.peak] * footFrac;
    while (j > 0 && fl[j - 1] > thr && o.peak - j < 40) j--;
    o.foot = j;
  }
  return out;
}

// ───────── 악기별 검출 ─────────
const frameSec = (f) => (f + 0.5) / FR;
const levelAt = (fullDb, f, ms) => { let m = -200; for (let i = f; i < Math.min(fullDb.length, f + ms / 2); i++) m = Math.max(m, fullDb[i]); return m; };
const strengthOf = (fullDb, f) => Math.max(0.05, Math.min(1, (levelAt(fullDb, f, 60) + 45) / 40));

/** 파형에서 첫 큰 표본(그 뒤 30 ms 최대의 4%)까지 당긴다. 바로 앞이 이미 큰 소리면(앞 소리 꼬리) 그대로 둔다 */
function snapToAttack(x, t) {
  const i0 = Math.max(0, Math.round((t - 0.012) * SR)), i1 = Math.round((t + 0.03) * SR);
  let m = 0;
  for (let i = Math.round(t * SR); i < Math.min(x.length, i1); i++) m = Math.max(m, Math.abs(x[i]));
  const thr = 0.04 * m;
  for (let i = i0; i < Math.min(x.length, Math.round((t + 0.012) * SR)); i++) {
    if (Math.abs(x[i]) >= thr) return i === i0 ? t : i / SR;
  }
  return t;
}

/**
 * 여음(울림) 길이 d(초): 대역 안 엔벨로프가 시작 순간의 최대치보다 RING_DB 아래로 40 ms 넘게 내려가는 곳까지,
 * 또는 같은 스템의 다음 온셋까지(먼저 오는 쪽). 최대 RING_MAX초. 타악기(카혼·드럼)에는 쓰지 않는다.
 */
const RING_DB = 22, RING_MAX = 4, RING_MIN = 0.08;
function addRing(x, K, onsets) {
  const env = energyDb(bandpass(x, K.bands[0][0], K.bands[K.bands.length - 1][1]), 20);
  const n = env.length;
  onsets.forEach((o, i) => {
    const f0 = Math.max(0, Math.round(o.t * FR));
    let pk = -200;
    for (let f = f0; f < Math.min(n, f0 + 40); f++) pk = Math.max(pk, env[f]); // 시작 뒤 80 ms 안의 최대
    const next = i + 1 < onsets.length ? onsets[i + 1].t : Infinity;
    const lim = Math.min(o.t + RING_MAX, next);
    let end = lim, below = 0;
    for (let f = f0; f < n && f / FR < lim; f++) {
      if (env[f] < pk - RING_DB) { if (++below >= 20) { end = Math.min(lim, (f - 19) / FR); break; } } else below = 0;
    }
    o.d = Math.max(RING_MIN, end - o.t);
  });
}

function detectMelodic(x, kindName, beat) {
  const K = KINDS[kindName];
  const bands = K.bands.map(([lo, hi]) => energyDb(bandpass(x, lo, hi), K.win));
  const fullDb = energyDb(x, 10);
  const top = Math.max(...fullDb);
  const fl = smooth(flux(bands, Math.round((K.lag / 1000) * FR), top + K.floor), K.smooth);
  const pk = pickPeaks(fl, { peakFrames: Math.round(0.04 * FR), ctxFrames: Math.round(0.4 * FR), delta: K.delta, refrFrames: Math.round(K.refr * beat * FR), minVal: K.minVal });
  return pk
    .filter((o) => levelAt(fullDb, o.foot, 60) > top - (K.gate ?? 45))
    .map((o) => ({ t: frameSec(o.foot), strength: strengthOf(fullDb, o.foot) }));
}
function detectRinging(x, kindName, beat) {
  const on = detectMelodic(x, kindName, beat);
  addRing(x, KINDS[kindName], on);
  return on;
}

/** 카혼 쿵/탁 나누기: 시작 뒤 40 ms의 0 지남 횟수(src/audio/timeline.ts classifyHits와 같은 기준) */
function classifyCajon(x, onsets) {
  const n = Math.round(0.04 * SR);
  const zc = onsets.map((o) => {
    const i0 = Math.round(o.t * SR);
    let z = 0, prev = x[i0] ?? 0;
    for (let i = i0 + 1; i < i0 + n && i < x.length; i++) { if ((x[i] >= 0) !== (prev >= 0)) z++; prev = x[i]; }
    return z / 0.04;
  });
  const s = [...zc].sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.1)], hi = s[Math.floor(s.length * 0.9)];
  const cut = hi > lo * 2 ? (lo + hi) / 2 : 2500;
  onsets.forEach((o, i) => { o.kind = zc[i] > cut ? 'slap' : 'bassTone'; });
}

function detectCajon(x, beat) {
  const on = detectMelodic(x, 'cajon', beat);
  for (const o of on) o.t = snapToAttack(x, o.t);
  classifyCajon(x, on);
  return on;
}

/** 네모의 꿈 드럼: 후보를 모두 찾고 대역 세기로 킥/스네어를 가른다(하이햇·심벌·킥 꼬리는 버린다). */
function detectDrums(x, beat) {
  // 후보: 여섯 대역의 dB 상승을 합친 흐름의 피크(킥·스네어·하이햇 모두 후보). 종류는 시작 뒤 30 ms의 대역 세기(만점 대비 dB)로 가른다.
  const fullDb = energyDb(x, 10);
  let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, x[i] * x[i]);
  const gdb = db(pk);
  const B = { sub: [40, 120], low: [120, 250], body: [250, 700], air: [7000, 18000] };
  const E = {};
  for (const k in B) E[k] = energyDb(bandpass(x, B[k][0], B[k][1]), 10).map((v) => v - gdb);
  const full = fullDb.map((v) => v - gdb);
  const flBands = [[40, 120], [120, 250], [250, 700], [700, 2000], [2000, 6000], [7000, 18000]].map(([lo, hi]) => energyDb(bandpass(x, lo, hi), 6));
  const F = (s) => Math.round(s * FR);
  const cand = pickPeaks(smooth(flux(flBands, 4, gdb - 70), 3), { peakFrames: F(0.03), ctxFrames: F(0.3), delta: 6, refrFrames: F(0.05), minVal: 10 });
  const mx = (a, f) => { let m = -200; for (let i = f; i < Math.min(a.length, f + 15); i++) m = Math.max(m, a[i]); return m; };
  const out = [];
  for (const o of cand) {
    const f = o.foot;
    const [fu, su, lo, bo, ai] = [mx(full, f), mx(E.sub, f), mx(E.low, f), mx(E.body, f), mx(E.air, f)];
    let kind = null;
    // 킥: 아주 낮은 대역(40–120 Hz)이 그 위(120–250 Hz)보다 센 소리. 스네어 몸통이 낮은 대역에 새는 것(sub가 low보다 약함)은 킥이 아니다.
    if (su > -30 && su > lo + 3 && fu > -26) kind = 'kick';
    // 스네어: 250–700 Hz 몸통이 있고 7 kHz 이상이 몸통보다 크게 세지 않음(하이햇·심벌 제외). 전체 -42 dB 아래의 아주 작은 소리도 뺀다.
    else if (fu > -42 && bo > -55 && ai - bo < 3 && su < lo) kind = 'snare';
    if (kind) out.push({ t: snapToAttack(x, frameSec(f)), strength: strengthOf(fullDb, f), kind });
  }
  // 한 번 친 소리가 두 번 찍히는 것 방지: 70 ms 안에 둘이면 센 쪽만
  const res = [];
  for (const o of out) {
    const l = res[res.length - 1];
    if (l && o.t - l.t < 0.07) { if (o.strength > l.strength) res[res.length - 1] = o; continue; }
    res.push(o);
  }
  return res;
}

/** 옛 방식(대역별로 킥·스네어를 따로 찾음). 「Toward the Morning」은 이 방식 결과가 더 맞아서 그대로 쓴다. */
function detectDrumsLegacy(x, beat) {
  const fullDb = energyDb(x, 10);
  let pk = 0; for (let i = 0; i < x.length; i++) pk = Math.max(pk, x[i] * x[i]);
  const gdb = db(pk);
  const rel = (a) => a.map((v) => v - gdb);
  const low = rel(energyDb(bandpass(x, 40, 120), 8));
  const mid = rel(energyDb(bandpass(x, 150, 500), 6));
  const hi = rel(energyDb(bandpass(x, 1500, 5000), 4));
  const F = (s) => Math.round(s * FR);
  const cfg = { peakFrames: F(0.04), ctxFrames: F(0.4), delta: 6, refrFrames: F(0.07), minVal: 8 };
  const kp = pickPeaks(smooth(flux([low], 4, -50), 3), cfg);
  const sp = pickPeaks(smooth(flux([mid, hi], 3, -55), 3), cfg);
  const kicks = kp.filter((o) => levelAt(low, o.foot, 40) > -35);
  const snares = sp.filter((o) => {
    const l = levelAt(low, o.foot, 40), h = levelAt(hi, o.foot, 40), m = levelAt(mid, o.foot, 40);
    if (m < -48) return false; // 하이햇·심벌(중간 대역이 거의 없음)
    if (l > -40 && h < -29) return false; // 킥이 중간·높은 대역에 새는 것
    return true;
  });
  const mk = (list, kind) => list.map((o) => ({ t: snapToAttack(x, frameSec(o.foot)), strength: strengthOf(fullDb, o.foot), kind }));
  return [...mk(kicks, 'kick'), ...mk(snares, 'snare')].sort((a, b) => a.t - b.t);
}

function detect(x, kind, beat) {
  if (kind === 'drums') return detectDrums(x, beat);
  if (kind === 'drumsLegacy') return detectDrumsLegacy(x, beat);
  if (kind === 'cajon') return detectCajon(x, beat);
  return detectRinging(x, kind, beat);
}

// ───────── 확인(박 격자 대비 오차) ─────────
function gridStats(onsets, song, div = 4) {
  const beat = 60 / song.bpm;
  const err = onsets.map((o) => { const q = ((o.t - song.start) / beat) * div; return ((q - Math.round(q)) * beat) / div * 1000; });
  const abs = err.map(Math.abs).sort((a, b) => a - b);
  const sg = [...err].sort((a, b) => a - b);
  const iois = onsets.slice(1).map((o, i) => (o.t - onsets[i].t) / beat);
  return { n: onsets.length, medAbsMs: +(abs[abs.length >> 1] ?? 0).toFixed(1), medSignedMs: +(sg[sg.length >> 1] ?? 0).toFixed(1), shortIoi: iois.filter((v) => v < 0.2).length };
}

// ───────── 실행 ─────────
const args = process.argv.slice(2);
const check = args.includes('--check');
const ids = args.filter((a) => !a.startsWith('--'));
for (const id of ids.length ? ids : Object.keys(SONGS)) {
  const song = SONGS[id];
  if (!song) { console.error('모르는 곡:', id); continue; }
  const beat = 60 / song.bpm;
  for (const [stem, kind] of song.stems) {
    const x = loadMono(path.join(AUDIO, `${id}_stem_${stem}.flac`));
    const onsets = detect(x, kind, beat);
    const st = gridStats(onsets, song);
    const kinds = {};
    for (const o of onsets) if (o.kind) kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
    console.log(`${id}/${stem}`, JSON.stringify(st), Object.keys(kinds).length ? JSON.stringify(kinds) : '');
    if (check) continue;
    const out = { hop: 0.01, onsets: onsets.map((o) => ({ t: +o.t.toFixed(3), strength: +o.strength.toFixed(2), ...(o.kind ? { kind: o.kind } : {}), ...(o.d != null ? { d: +o.d.toFixed(2) } : {}) })) };
    fs.writeFileSync(path.join(AUDIO, `tl_${id}_${stem}.json`), JSON.stringify(out));
  }
}
