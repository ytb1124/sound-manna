#!/usr/bin/env node
// 곡별 기본 믹스(모든 악기 켬, 악기 크기 0 dB, 보정 없음)를 앱이 재생하는 대로 오프라인에서 합쳐
// 라우드니스(EBU R128)를 잰다. ffmpeg가 필요하다.
//
//   node scripts/measure-loudness.mjs            # 기본: 좌우 펼침 끔(스템이 L=R로 나감, 앱 기본값)
//   node scripts/measure-loudness.mjs --spread   # 설정에서 좌우 펼침을 켠 경우(spreadPan 적용)
//   node scripts/measure-loudness.mjs --raw      # 곡 보정 gainDb와 곡선 gainEnvelope를 빼고 잰다 = 보정 전 값
//   node scripts/measure-loudness.mjs --noenv    # 곡선(gainEnvelope)만 뺀다
//   (표는 곡선 없음/있음 두 줄과 곡선이 있는 곡의 5초 창별 라우드니스·TP를 함께 보여 준다)
//   node scripts/measure-loudness.mjs --target -23 --tol 0.5   # 목표에서 벗어나면 종료 코드 1
//   node scripts/measure-loudness.mjs --suggest  # 목표에 맞는 gainDb 값을 계산해 보여 준다
//
// 앱의 신호 경로(src/audio/engine.ts)와 같은 가정:
//  - 스템은 모노. 펼침 끔: L=R=스템 × 1. 펼침 켬: StereoPanner(등파워) × √2 보정(PAN_COMP_DB) → 총 파워는 같다.
//  - 악기 크기 기본 0 dB, 마스터 = 곡 gainDb(songs.ts) + 사용자 마스터(기본 0), 곡 위치별 gainEnvelope(dB 직선)는 합친 뒤 곱한다. EQ·컴프레서·리미터 없음.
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
const target = opt('--target', -20); // 세 곡의 통합 라우드니스가 −20.0~−20.3이라 −20 기준(곡 사이 차이를 보는 것이 목적)
const tol = opt('--tol', 1);
const FIRST_SEC = 20;
const WIN_END = opt('--win', 60); // 곡선이 있는 곡의 5초 창 보고 범위(초)
// --env t:db,t:db 로 nemo의 곡선을 임시로 바꿔 본다(후보 탐색용)
const envArg = args.includes('--env') ? args[args.indexOf('--env') + 1].split(',').map((p) => { const [t, db] = p.split(':').map(Number); return { t, db }; }) : null;

try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { console.error('ffmpeg가 필요해요.'); process.exit(2); }

// songs.ts에서 곡별 스템 파일·spreadPan·gainDb를 읽는다(정규식, 형식이 바뀌면 여기를 고친다)
const src = readFileSync(join(root, 'src/config/songs.ts'), 'utf8');
const body = src.slice(src.indexOf('export const SONGS'), src.indexOf('export const SONG_IDS'));
const songs = [...body.matchAll(/\n  (\w+): \{\n    id: '(\w+)'([\s\S]*?)(?=\n  \w+: \{\n    id: |$)/g)].map((m) => {
  const b = m[3];
  const pan = Object.fromEntries([...(b.match(/spreadPan: \{([^}]*)\}/)?.[1] ?? '').matchAll(/(\w+): (-?[\d.]+)/g)].map((x) => [x[1], Number(x[2])]));
  const gain = Number(b.match(/gainDb: (-?[\d.]+)/)?.[1] ?? 0);
  const stems = [...b.matchAll(/\n      (\w+): \{ url: '([^']+)'/g)].map((x) => ({ id: x[1], url: x[2] })).filter((s) => s.id !== 'bassOct');
  const env = [...(b.match(/gainEnvelope: \[([\s\S]*?)\]/)?.[1] ?? '').matchAll(/t: ([\d.]+), db: (-?[\d.]+)/g)].map((x) => ({ t: Number(x[1]), db: Number(x[2]) }));
  return { id: m[2], pan, gain, env, stems };
});

const f0 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-').padStart(6);
const db2lin = (d) => 10 ** (d / 20);
// gainEnvelope를 ffmpeg volume 식(t초 → 배율)으로: 점 사이 dB 직선, 양 끝은 유지
function envExpr(env) {
  let e = String(env[env.length - 1].db);
  for (let i = env.length - 1; i >= 1; i--) {
    const a = env[i - 1], b = env[i];
    e = `if(lt(t,${b.t}),${a.db}+(${b.db - a.db})*(t-${a.t})/${b.t - a.t},${e})`;
  }
  return `if(lt(t,${env[0].t}),${env[0].db},${e})`;
}
function measure(song0, useEnv, envOverride) {
  const song = envOverride ? { ...song0, env: envOverride } : song0;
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
  const mix = `${song.stems.map((_, i) => `[s${i}]`).join('')}amix=inputs=${song.stems.length}:normalize=0:duration=longest`
    + (useEnv && song.env.length ? `,volume='pow(10,(${envExpr(song.env)})/20)':eval=frame` : '');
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
  const heads = Object.fromEntries([20, 25, 30].map((n) => [n, parse(run(`atrim=0:${n},ebur128=peak=true:framelog=verbose`))]));
  const head = heads[FIRST_SEC];
  const wins = [];
  if (song.env.length || envOverride) {
    for (let a = 0; a < WIN_END; a += 5) {
      const w = parse(run(`atrim=${a}:${a + 5},ebur128=peak=true:framelog=verbose`));
      wins.push({ a, I: w.I, TP: w.TP });
    }
  }
  return { full, head, heads, wins };
}

if (flag('--scan')) {
  // 곡마다 시작 보정(dB)을 0~8로 바꿔 가며 처음 20/25/30초 라우드니스와 처음 30초 TP를 본다. 램프 끝은 곡의 gainEnvelope 마지막 점 t(없으면 --end 곡=초)
  for (const s of songs) {
    const endT = s.env.length ? s.env[s.env.length - 1].t : opt('--end', 25);
    console.log(`\n${s.id} (램프 끝 ${endT}초)  시작dB  20초  25초  30초  TP30`);
    for (let b = opt('--min', 0); b <= opt('--max', 8); b += 0.5) {
      const m = measure(s, true, b === 0 ? [{ t: 0, db: 0 }] : [{ t: 0, db: b }, { t: endT, db: 0 }]);
      console.log(`  ${b.toFixed(1).padStart(5)}  ${f0(m.heads[20].I)}  ${f0(m.heads[25].I)}  ${f0(m.heads[30].I)}  ${f0(m.heads[30].TP)}`);
    }
  }
  process.exit(0);
}
const useEnvNow = !raw && !flag('--noenv');
if (envArg) songs.find((s) => s.id === 'nemo').env = envArg;
const rows = songs.map((s) => ({ s, ...measure(s, useEnvNow) }));
const before = songs.map((s) => ({ s, ...measure(s, false) }));
const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-');
console.log(`모드: ${spread ? '좌우 펼침 켬' : '펼침 끔(기본)'} / 곡 보정 ${raw ? '뺌(0 dB)' : '적용'} / 곡선 ${useEnvNow ? '적용' : '뺌'} / 목표 ${target} LUFS ±${tol}`);
const head = '곡       gainDb  통합LUFS  처음20초  처음25초  처음30초  TP(dBTP)  처음30초TP  LRA   모멘터리최대  단기최대';
const line = (r) => `${r.s.id.padEnd(8)} ${f(raw ? 0 : r.s.gain, 2).padStart(6)}  ${f(r.full.I).padStart(8)}  ${f(r.heads[20].I).padStart(8)}  ${f(r.heads[25].I).padStart(8)}  ${f(r.heads[30].I).padStart(8)}  ${f(r.full.TP).padStart(9)}  ${f(r.heads[30].TP).padStart(10)}  ${f(r.full.LRA).padStart(4)}  ${f(r.full.mMax).padStart(11)}  ${f(r.full.sMax).padStart(8)}`;
console.log('\n[곡선 없음]'); console.log(head); before.forEach((r) => console.log(line(r)));
console.log('\n[곡선 적용]'); console.log(head); rows.forEach((r) => console.log(line(r)));
for (const [i, r] of rows.entries()) {
  if (!r.wins.length) continue;
  console.log(`\n${r.s.id} 5초 창별(곡선 없음): ` + before[i].wins.map((w) => `${w.a}-${w.a + 5}초 ${f(w.I)} LUFS / TP ${f(w.TP)}`).join(' | '));
  console.log(`${r.s.id} 5초 창별(${useEnvNow ? '곡선 적용' : '곡선 뺌'}): ` + r.wins.map((w) => `${w.a}-${w.a + 5}초 ${f(w.I)} LUFS / TP ${f(w.TP)}`).join(' | '));
  const h = r.head.TP;
  console.log(`${r.s.id} 처음 20초 TP ${f(h)} dBTP ${h > -1 ? '← −1 dBTP 초과!' : '(≤ −1 OK)'}`);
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
