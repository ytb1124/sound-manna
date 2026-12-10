// 가사 자막 띠: 무대 바로 아래에 붙는다. public/lyrics/<곡>.json 이 있는 곡에서만 나온다(없으면 아무것도 그리지 않음).
// 시각은 레인 보기와 같은 engine.songTime()(파일 기준 초)을 쓴다. 가사의 t도 tl_*.json의 온셋 시각과 같은 파일 기준 초다.
import { useEffect, useRef, useState } from 'react';
import { engine, useAnimationFrame } from '../../audio/useEngine';
import { Icon } from '../../components/ui/Icon';
import { readJSON, writeJSON } from '../../store/storage';
import { tx } from '../../i18n';
import type { SongId } from '../../types';
import './lyrics.css';

export interface LyricLine {
  t: number;
  end?: number;
  text: string;
}

const KEY = 'manna.lyrics.on';
/** 줄이 끝난 뒤 잠깐(초) 더 보여 준다(박 사이 짧은 쉼에서 깜박이지 않게) */
const LINGER = 0.5;
/** 줄 시작보다 이만큼(초) 일찍 켠다(화면 지연 보정) */
const LEAD = 0.05;

async function loadLines(song: SongId): Promise<LyricLine[]> {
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

/** 지금 시각의 (현재 줄, 다음 줄). 현재 줄이 없으면 -1 */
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

export function Lyrics({ song }: { song: SongId }) {
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [on, setOn] = useState(() => readJSON<boolean>(KEY, true));
  const [pos, setPos] = useState<[number, number]>([-1, 0]);
  const last = useRef('');

  useEffect(() => {
    let alive = true;
    void loadLines(song).then((l) => alive && setLines(l));
    return () => {
      alive = false;
    };
  }, [song]);

  useAnimationFrame(() => {
    const [c, n] = locate(lines, engine.songTime());
    const key = `${c}/${n}`;
    if (key !== last.current) {
      last.current = key;
      setPos([c, n]);
    }
  }, lines.length > 0 && on);

  if (!lines.length) return null;

  const [cur, nxt] = pos;
  const toggle = () => {
    const v = !on;
    setOn(v);
    writeJSON(KEY, v);
  };

  return (
    <div className="lyr" data-off={on ? undefined : ''} role="group" aria-label={tx('가사 자막', 'Lyrics subtitles')}>
      {on && (
        <div className="lyr-text" aria-live="off">
          {cur >= 0 ? (
            <p className="lyr-now">{lines[cur].text}</p>
          ) : (
            <p className="lyr-now lyr-rest" aria-hidden="true">♪</p>
          )}
          <p className="lyr-next">{lines[nxt]?.text ?? ''}</p>
        </div>
      )}
      <button type="button" className="lyr-toggle" aria-pressed={on} onClick={toggle}>
        <Icon name={on ? 'check' : 'close'} size={18} />
        {tx('가사', 'Lyrics')}
      </button>
    </div>
  );
}
