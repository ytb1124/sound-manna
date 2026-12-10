// 가사 줄을 보컬 구절(phrase) 시작에 맞춰 public/lyrics/<곡>.json 으로 만든다.
// 사용: node scripts/align-lyrics.mjs <곡 id> <가사.txt> [--gap 1.2] [--section-gap 2.5] [--dry]
//   가사.txt: 한 줄에 가사 한 줄, 빈 줄 = 구간 나눔(후렴 앞 등).
//   --gap          온셋 사이가 이 초(기본 1.2) 이상 벌어지면 새 구절로 본다.
//   --section-gap  빈 줄 다음 줄은, 앞이 이 초(기본 2.5) 이상 쉰 구절에서 시작하게 맞춘다(없으면 그냥 다음 구절).
//   --dry          파일을 쓰지 않고 표만 본다.
// 읽는 것: public/audio/tl_<곡>_vocal.json (scripts/analyze-stems.mjs가 만든 온셋). 시각은 레인 보기와 같은 파일 기준 초.
// 줄 수가 구절 수보다 많으면 남는 줄은 시간을 못 받아 건너뛰고 알린다. 표를 보고 JSON의 t·end를 손으로 고친다.
// 주의: 가사 원문은 저작권 자료이므로 허락받은 것만 넣는다. 이 저장소에는 곡 2·3 가사 파일을 두지 않았다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  if (i < 0) return def;
  const v = Number(args[i + 1]);
  args.splice(i, 2);
  return v;
};
const gap = opt('--gap', 1.2);
const sectionGap = opt('--section-gap', 2.5);
const dry = args.includes('--dry');
const pos = args.filter((a) => !a.startsWith('--'));
const [song, txtPath] = pos;
if (!song || !txtPath) {
  console.error('사용: node scripts/align-lyrics.mjs <곡 id> <가사.txt> [--gap 1.2] [--section-gap 2.5] [--dry]');
  process.exit(1);
}

const tlFile = path.join(ROOT, `public/audio/tl_${song}_vocal.json`);
if (!fs.existsSync(tlFile)) {
  console.error(`보컬 타임라인이 없어요: ${tlFile}`);
  process.exit(1);
}
const onsets = JSON.parse(fs.readFileSync(tlFile, 'utf8')).onsets;

// 구절 = 온셋 묶음. start = 첫 온셋, end = 마지막 온셋 + 여음, before = 앞 구절 끝과의 쉼
const phrases = [];
for (const o of onsets) {
  const prev = phrases[phrases.length - 1];
  const last = prev?.on[prev.on.length - 1];
  if (prev && o.t - last.t < gap) prev.on.push(o);
  else phrases.push({ on: [o] });
}
let prevEnd = 0;
for (const p of phrases) {
  const l = p.on[p.on.length - 1];
  p.start = p.on[0].t;
  p.end = l.t + (l.d ?? 0.4);
  p.before = p.start - prevEnd;
  prevEnd = p.end;
}

// 가사 읽기
const rows = [];
let brk = false;
for (const raw of fs.readFileSync(txtPath, 'utf8').split(/\r?\n/)) {
  const s = raw.trim();
  if (!s) {
    brk = rows.length > 0;
    continue;
  }
  rows.push({ text: s, brk });
  brk = false;
}

const lines = [];
const skipped = [];
let pi = 0;
for (const r of rows) {
  if (r.brk) {
    const k = phrases.findIndex((p, i) => i >= pi && p.before >= sectionGap);
    if (k >= 0) pi = k;
  }
  const p = phrases[pi++];
  if (!p) {
    skipped.push(r.text);
    continue;
  }
  const next = phrases[pi];
  lines.push({ t: +p.start.toFixed(2), end: +Math.min(p.end, next ? next.start : Infinity).toFixed(2), text: r.text });
}

console.log(`${song}: 구절 ${phrases.length}개, 가사 ${rows.length}줄`);
console.log('줄  시작(초)  끝(초)  앞 쉼  글');
lines.forEach((l, i) => {
  const ph = phrases.find((p) => +p.start.toFixed(2) === l.t);
  console.log(`${String(i + 1).padStart(2)}  ${l.t.toFixed(2).padStart(8)}  ${l.end.toFixed(2).padStart(6)}  ${(ph?.before ?? 0).toFixed(1).padStart(5)}  ${l.text}`);
});
if (skipped.length) console.log(`\n구절이 모자라 시간을 못 받은 줄 ${skipped.length}개(JSON에 넣지 않음): ${skipped.join(' / ')}`);
if (phrases.length > lines.length) console.log(`\n가사가 없는 구절 ${phrases.length - lines.length}개(간주 등). --gap 값을 바꿔 보세요.`);

if (dry) console.log('\n(--dry: 파일을 쓰지 않았어요)');
else {
  const out = path.join(ROOT, `public/lyrics/${song}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `{\n "lines": [\n${lines.map((l) => '  ' + JSON.stringify(l)).join(',\n')}\n ]\n}\n`);
  console.log(`\n썼어요: ${path.relative(ROOT, out)} (표를 보고 t·end를 손으로 고쳐요)`);
}
