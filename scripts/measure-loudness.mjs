#!/usr/bin/env node
// 곡별 기본 믹스(모든 악기 켬, 악기 크기 0 dB, 보정 없음)를 앱이 재생하는 대로 오프라인에서 합쳐
// 라우드니스(EBU R128)를 잰다. ffmpeg가 필요하다.
//
//   node scripts/measure-loudness.mjs            # 기본: 좌우 펼침 끔(스템이 L=R로 나감, 앱 기본값)
//   node scripts/measure-loudness.mjs --spread   # 설정에서 좌우 펼침을 켠 경우(spreadPan 적용)
//   node scripts/measure-loudness.mjs --raw      # 곡 보정 gainDb를 빼고(0 dB) 잰다 = 보정 전 값
//   node scripts/measure-loudness.mjs --target -23 --tol 0.5   # 목표에서 벗어나면 종료 코드 1
//   node scripts/measure-loudness.mjs --suggest  # 목표에 맞는 gainDb 값을 계산해 보여 준다
//
// 앱의 신호 경로(src/audio/engine.ts)와 같은 가정:
//  - 스템은 모노. 펼침 끔: L=R=스템 × 1. 펼침 켬: StereoPanner(등파워) × √2 보정(PAN_COMP_DB) → 총 파워는 같다.
//  - 악기 크기 기본 0 dB, 마스터 = 곡 gainDb(songs.ts) + 사용자 마스터(기본 0). EQ·컴프레서·리미터 없음.
//  - 합산은 단순 덧셈(amix normalize=0). hbd의 bassOct는 기본 꺼짐이라 넣지 않는다.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? Number(args[args.indexOf(n) + 1]) : d);
const spread = flag('--spread');
const raw = flag('--raw');
const target = opt('--target', -23);
const tol = opt('--tol', 0.5);
const FIRST_SEC = 20;

try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.error('ffmpeg가 필요해요.'); process.exit(2); }

// songs.ts에서 곡별 스템 파일·spreadPan·gainDb를 읽는다(정규식, 형식이 바뀌면 여기를 고친다)
const src = readFileSync(join(root, 'src/config/songs.ts'), 'utf8');
const body = src.slice(src.indexOf('export const SONGS'), src.indexOf('export const SONG_IDS'));
const songs = [...body.matchAll(/\n  (\w+): \{\n    id: '(\w+)'([\s\S]*?)(?=\n  \w+: \{\n    id: |$)/g)].map((m) => {
  const b = m[3];
  const pan = Object.fromEntries([...(b.match(/spreadPan: \{([^}]*)\}/)?.[1] ?? '').matchAll(/(\w+): (-?[\d.]+)/g)].map((x) => [x[1], Number(x[2])]));
  const gain = Number(b.match(/gainDb: (-?[\d.]+)/)?.[1] ?? 0);
  const stems = [...b.matchAll(/\n      (\w+): \{ url: '([^']+)'/g)].map((x) => ({ id: x[1], url: x[2] })).filter((s) => s.id !== 'bassOct');
  return { id: m[2], pan, gain, stems };
});

const db2lin = (d) => 10 ** (d / 20);
function measure(song) {
  const g = db2lin(raw ? 0 : song.gain);
  const inputs = song.stems.flatMap((s) => ['-i', join(root, 'public', s.url)]);
  const chains = song.stems.map((s, i) => {
    let l = 1, r = 1;
    if (spread) {
      const p = song.pan[s.id] ?? 0;
      const x = ((p + 1) / 2) * (Math.PI / 2);
      l = Math.cos(x) * Math.SQRT2; r = Math.sin(x) * Math.SQRT2;
    }
    return `[${i}:a]aformat=sample_fmts=fltp:channel_layouts=mono,pan=stereo|c0=${(l * g).toFixed(6)}*c0|c1=${(r * g).toFixed(6)}*c0[s${i}]`;
  });
  const mix = `${song.stems.map((_, i) => `[s${i}]`).join('')}amix=inputs=${song.stems.length}:normalize=0:duration=longest`;
  const run = (post) => {
    const fc = `${chains.join(';')};${mix},${post}`;
    const p = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', ...inputs, '-filter_complex', fc, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    return p.stderr;
  };
  const parse = (err) => {
    const sum = err.slice(err.lastIndexOf('Summary:'));
    const num = (re) => Number(sum.match(re)?.[1]);
    // 모멘터리(400 ms)는 0.4초부터, 단기(3 s)는 3초부터 값이 믿을 만하다
    const frames = [...err.matchAll(/t: ([\d.]+)\s+TARGET:\S+ LUFS\s+M:\s*(\S+)\s+S:\s*(\S+)/g)].map((f) => ({ t: Number(f[1]), m: Number(f[2]), s: Number(f[3]) }));
    const mMax = Math.max(...frames.filter((f) => f.t >= 0.4).map((f) => f.m).filter(Number.isFinite));
    const sMax = Math.max(...frames.filter((f) => f.t >= 3).map((f) => f.s).filter(Number.isFinite));
    return { I: num(/I:\s+(-?[\d.]+) LUFS/), LRA: num(/LRA:\s+([\d.]+) LU/), TP: num(/Peak:\s+(-?[\d.]+) dBFS/), mMax, sMax };
  };
  const full = parse(run('ebur128=peak=true:framelog=verbose'));
  const head = parse(run(`atrim=0:${FIRST_SEC},ebur128=peak=true:framelog=verbose`));
  return { full, head };
}

const rows = songs.map((s) => ({ s, ...measure(s) }));
const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
console.log(`모드: ${spread ? '좌우 펼침 켬' : '펼침 끔(기본)'} / 곡 보정 ${raw ? '뺌(0 dB)' : '적용'} / 목표 ${target} LUFS ±${tol}`);
console.log('곡       gainDb  통합LUFS  처음20초  TP(dBTP)  LRA   모멘터리최대  단기최대');
for (const { s, full, head } of rows) {
  console.log(`${s.id.padEnd(8)} ${f(raw ? 0 : s.gain, 2).padStart(6)}  ${f(full.I).padStart(8)}  ${f(head.I).padStart(8)}  ${f(full.TP).padStart(9)}  ${f(full.LRA).padStart(4)}  ${f(full.mMax).padStart(11)}  ${f(full.sMax).padStart(8)}`);
}
const spreadI = Math.max(...rows.map((r) => r.full.I)) - Math.min(...rows.map((r) => r.full.I));
console.log(`곡 사이 통합 차이: ${f(spreadI, 2)} LU`);
if (flag('--suggest')) {
  console.log('\n제안 gainDb(현재 곡 보정 위에서 목표에 맞춤):');
  for (const { s, full } of rows) {
    const cur = raw ? 0 : s.gain;
    const next = cur + (target - full.I);
    const tpAfter = full.TP + (next - cur);
    console.log(`${s.id.padEnd(8)} gainDb: ${next.toFixed(2)}  (예상 TP ${tpAfter.toFixed(1)} dBFS${tpAfter > -1 ? ' ← −1 초과!' : ''})`);
  }
}
const bad = rows.filter((r) => Math.abs(r.full.I - target) > tol || r.full.TP > -1);
if (bad.length) { console.log(`\n기준 밖: ${bad.map((r) => r.s.id).join(', ')}`); process.exit(1); }
