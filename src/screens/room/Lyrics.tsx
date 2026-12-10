// 가사 자막 띠: 무대 바로 아래에 붙는다. public/lyrics/<곡>.json 이 있는 곡에서만 나온다(없으면 아무것도 그리지 않음).
// 시각은 레인 보기와 같은 engine.songTime()(파일 기준 초)을 쓴다. 가사의 t도 tl_*.json의 온셋 시각과 같은 파일 기준 초다.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { engine, useAnimationFrame } from '../../audio/useEngine';
import { Icon } from '../../components/ui/Icon';
import { readJSON, writeJSON } from '../../store/storage';
import { tx, useLang } from '../../i18n';
import type { SongId } from '../../types';
import './lyrics.css';

export interface LyricLine {
  t: number;
  end?: number;
  text: string;
  /** 영어 화면에서 보일 자연스러운 번역. 없으면 원문(이미 영어인 줄, 번역하지 않는 곡) */
  en?: string;
}

const KEY = 'manna.lyrics.on';

// 가사 켜기/끄기는 방 위쪽 머리줄의 토글과 무대 아래 띠가 함께 쓴다
const subs = new Set<() => void>();
let onNow: boolean | null = null;
const getOn = () => (onNow ??= readJSON<boolean>(KEY, true));
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function setOn(v: boolean) {
  onNow = v;
  writeJSON(KEY, v);
  subs.forEach((f) => f());
}
const cache = new Map<SongId, LyricLine[]>();

/** 그 곡의 가사 줄(없으면 빈 배열) */
function useLines(song: SongId): LyricLine[] {
  const [lines, setLines] = useState<LyricLine[]>(() => cache.get(song) ?? []);
  useEffect(() => {
    let alive = true;
    const hit = cache.get(song);
    if (hit) setLines(hit);
    else {
      setLines([]);
      void fetchLines(song).then((l) => {
        cache.set(song, l);
        if (alive) setLines(l);
      });
    }
    return () => {
      alive = false;
    };
  }, [song]);
  return lines;
}
/** 줄이 끝난 뒤 잠깐(초) 더 보여 준다(박 사이 짧은 쉼에서 깜박이지 않게) */
const LINGER = 0.5;
/** 줄 시작보다 이만큼(초) 일찍 켠다(화면 지연 보정) */
const LEAD = 0.05;

async function fetchLines(song: SongId): Promise<LyricLine[]> {
  try {
    const r = await fetch(`/lyrics/${song}.json`);
    if (!r.ok) return [];
    const j = (await r.json()) as { lines?: LyricLine[] };
    return (j.lines ?? [])
      .filter((l) => typeof l.t === 'number' && typeof l.text === 'string' && l.text.trim())
      .sort((a, b) => a.t - b.t);
  } catch {
    return [];
  }
}

/** 지금 시각의 (현재 줄, 다음 줄). 현재 줄이 없으면 -1. 화면에는 현재 줄만 쓴다 */
function locate(lines: LyricLine[], t: number): [number, number] {
  let i = -1;
  for (let k = 0; k < lines.length; k++) {
    if (lines[k].t - LEAD <= t) i = k;
    else break;
  }
  if (i >= 0) {
    const l = lines[i];
    const nextT = lines[i + 1]?.t ?? Infinity;
    const until = Math.min((l.end ?? nextT) + LINGER, nextT - LEAD);
    if (t >= until) return [-1, i + 1];
    return [i, i + 1];
  }
  return [-1, 0];
}

/** 가사 켜기/끄기 토글. 가사가 있는 곡에서만 나온다(방 위쪽 머리줄에 둔다) */
export function LyricsToggle({ song }: { song: SongId }) {
  const lines = useLines(song);
  const on = useSyncExternalStore(subscribe, getOn);
  if (!lines.length) return null;
  return (
    <button type="button" className="btn btn-sm lyr-toggle" aria-pressed={on} onClick={() => setOn(!on)}>
      <Icon name={on ? 'check' : 'close'} size={18} />
      {tx('가사', 'Lyrics')}
    </button>
  );
}

/** 가사 자막 띠. 가사가 없거나 꺼져 있으면 아무것도 그리지 않는다(빈 자리 없음) */
export function Lyrics({ song }: { song: SongId }) {
  const lines = useLines(song);
  const on = useSyncExternalStore(subscribe, getOn);
  const lang = useLang();
  const [pos, setPos] = useState<[number, number]>([-1, 0]);
  const last = useRef('');

  useAnimationFrame(() => {
    const [c, n] = locate(lines, engine.songTime());
    const key = `${c}/${n}`;
    if (key !== last.current) {
      last.current = key;
      setPos([c, n]);
    }
  }, lines.length > 0 && on);

  if (!lines.length || !on) return null;

  const [cur] = pos;
  return (
    <div className="lyr" role="group" aria-label={tx('가사 자막', 'Lyrics subtitles')}>
      <div className="lyr-text" aria-live="off">
        {cur >= 0 ? (
          <p className="lyr-now">{(lang === 'en' && lines[cur].en) || lines[cur].text}</p>
        ) : (
          <p className="lyr-now lyr-rest" aria-hidden="true">♪</p>
        )}
      </div>
    </div>
  );
}
