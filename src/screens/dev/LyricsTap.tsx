// 개발용: 노래를 들으며 가사 줄이 시작될 때마다 눌러 public/lyrics/<곡>.json 시각을 맞춘다(배포 빌드에서는 빠진다).
// 사용: /dev/lyrics-tap?song=morning. 스페이스(또는 큰 버튼) = 지금 줄 시작, 백스페이스 = 한 줄 되돌리기.
// 줄을 누르면 그 줄 2초 앞부터 다시 틀고 거기서부터 이어서 누른다. 결과는 localStorage('manna.lyricsTap.<곡>')에 저장된다.
// 화면 문구가 아니라 tx()를 쓰지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { engine, useEngineState } from '../../audio/useEngine';
import type { SongId } from '../../types';

type Line = { t: number; end?: number; text: string };
/** 사람이 소리를 듣고 누르기까지 늦는 시간(초). 누른 시각에서 이만큼 뺀다 */
const REACT = 0.15;

export default function LyricsTap() {
  const song = (new URLSearchParams(location.search).get('song') || 'morning') as SongId;
  const key = `manna.lyricsTap.${song}`;
  const st = useEngineState();
  const [orig, setOrig] = useState<Line[]>([]);
  const [taps, setTaps] = useState<(number | null)[]>([]);
  const [idx, setIdx] = useState(0);
  const [now, setNow] = useState(0);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    void fetch(`/lyrics/${song}.json`).then((r) => r.json()).then((j: { lines: Line[] }) => {
      setOrig(j.lines);
      const saved = localStorage.getItem(key);
      const s = saved ? (JSON.parse(saved) as (number | null)[]) : null;
      setTaps(s && s.length === j.lines.length ? s : j.lines.map(() => null));
    });
  }, [song, key]);

  useEffect(() => {
    if (taps.length) localStorage.setItem(key, JSON.stringify(taps));
  }, [taps, key]);

  // 결과는 콘솔에서 __lyricsTapResult()로 꺼낸다
  useEffect(() => {
    (window as unknown as { __lyricsTapResult?: () => unknown }).__lyricsTapResult = () => ({ lines: result() });
  });

  useEffect(() => {
    let raf = 0;
    const f = () => { setNow(engine.songTime()); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);

  const ensure = async () => {
    await engine.unlock();
    if (engine.state.songId !== song) await engine.loadSong(song);
  };

  const tap = useCallback(() => {
    if (!engine.state.playing) return;
    const t = Math.max(0, +(engine.songTime() - REACT).toFixed(2));
    setTaps((p) => { const n = [...p]; if (idx < n.length) n[idx] = t; return n; });
    setIdx((i) => Math.min(i + 1, orig.length));
  }, [idx, orig.length]);

  const undo = useCallback(() => {
    setIdx((i) => {
      const j = Math.max(0, i - 1);
      setTaps((p) => { const n = [...p]; n[j] = null; return n; });
      return j;
    });
  }, []);

  const jumpTo = async (i: number) => {
    await ensure();
    const ref = taps[i - 1] ?? taps[i] ?? orig[i]?.t ?? 0;
    setIdx(i);
    engine.play(Math.max(0, ref - 2));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); tap(); }
      else if (e.code === 'Backspace') { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tap, undo]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${idx}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [idx]);

  const done = taps.filter((x) => x !== null).length;
  const result = () => orig.map((l, i) => {
    const t = taps[i] ?? l.t;
    const next = taps[i + 1] ?? orig[i + 1]?.t;
    const dur = Math.max(2, (l.end ?? l.t + 3) - l.t);
    const end = next !== undefined ? Math.min(next - 0.05, t + dur) : t + dur;
    return { t: +t.toFixed(2), end: +Math.max(t + 0.5, end).toFixed(2), text: l.text };
  });

  const big = { fontSize: 20, padding: '16px 20px', minHeight: 64 } as const;
  return (
    <main className="page" style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: 24 }}>가사 탭 맞추기 · {song}</h1>
      <p className="muted">재생한 뒤, 가사 한 줄이 <b>불리기 시작할 때</b> 스페이스바(또는 아래 큰 버튼)를 눌러 주세요. 잘못 눌렀으면 백스페이스. 줄을 누르면 그 줄 조금 앞부터 다시 틀어요. 누른 기록은 자동으로 저장돼요.</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <button type="button" className="btn btn-primary" style={big} onClick={async () => { await ensure(); setIdx(0); engine.play(0); }}>처음부터 재생</button>
        <button type="button" className="btn" style={big} onClick={async () => { await ensure(); if (engine.state.playing) engine.pause(); else engine.play(); }}>{st.playing ? '일시정지' : '이어서 재생'}</button>
        <button type="button" className="btn" style={big} onClick={undo}>되돌리기</button>
      </div>
      <button type="button" className="btn btn-primary" style={{ ...big, width: '100%', minHeight: 96, fontSize: 24 }} onClick={tap} disabled={!st.playing}>
        지금! ({idx + 1 <= orig.length ? `${idx + 1}번째 줄` : '끝'})
      </button>
      <p style={{ fontVariantNumeric: 'tabular-nums', margin: '8px 0' }}>지금 {now.toFixed(2)}초 · 누른 줄 {done}/{orig.length}{st.loading ? ' · 불러오는 중…' : ''}</p>
      <ol ref={listRef} style={{ listStyle: 'none', padding: 0, maxHeight: '50vh', overflow: 'auto', border: '1px solid var(--hairline-strong)', borderRadius: 8 }}>
        {orig.map((l, i) => (
          <li key={i} data-i={i}>
            <button type="button" onClick={() => void jumpTo(i)} style={{ all: 'unset', display: 'flex', gap: 12, width: '100%', boxSizing: 'border-box', padding: '10px 12px', cursor: 'pointer', background: i === idx ? 'var(--primary)' : 'transparent', color: i === idx ? 'var(--on-primary)' : undefined, fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ width: 28 }}>{i + 1}</span>
              <span style={{ width: 64 }}>{taps[i] !== null && taps[i] !== undefined ? `${taps[i]!.toFixed(2)}` : '—'}</span>
              <span style={{ width: 56, opacity: 0.6 }}>{l.t.toFixed(1)}</span>
              <span>{l.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="muted" style={{ fontSize: 14 }}>칸: 번호 · 누른 시각 · 원래 시각 · 가사</p>
    </main>
  );
}
