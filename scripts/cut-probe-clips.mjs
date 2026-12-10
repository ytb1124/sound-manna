// 잠깐 질문에 쓸 짧은 스템 조각 만들기: node scripts/cut-probe-clips.mjs  (ffmpeg 필요)
// 곡 전체(최대 23 MB)를 받지 않아도 되게, 질문 구간만 public/audio/probe/<곡>_<악기>.flac 으로 자른다.
// 구간 값은 src/audio/probeAudio.ts의 PROBE_SONGS와 같아야 한다.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AUDIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/audio');
const TAIL = 0.4;
const SONGS = {
  hbd: { bpm: 100, start: 0.6, beats: [23, 35], stems: ['piano', 'cajon', 'trumpet', 'bass', 'bass_oct'] },
  nemo: { bpm: 115, start: 0.0894, beats: [108, 124], stems: ['vocal', 'piano', 'elec', 'bass', 'drums'] },
  morning: { bpm: 128, start: -0.0225, beats: [100, 116], stems: ['vocal', 'keyboard', 'bass', 'drums'] },
};

for (const [song, s] of Object.entries(SONGS)) {
  const from = s.start + (s.beats[0] * 60) / s.bpm;
  const len = ((s.beats[1] - s.beats[0]) * 60) / s.bpm + TAIL;
  for (const stem of s.stems) {
    const r = spawnSync(
      'ffmpeg',
      ['-v', 'error', '-y', '-i', `${AUDIO}/${song}_stem_${stem}.flac`, '-ss', String(from), '-t', String(len), '-ac', '1', '-sample_fmt', 's16', `${AUDIO}/probe/${song}_${stem}.flac`],
      { stdio: 'inherit' },
    );
    if (r.status !== 0) process.exit(1);
  }
  console.log(song, from.toFixed(3), len.toFixed(3));
}
