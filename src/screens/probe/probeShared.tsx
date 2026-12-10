import { useEffect, useRef, useState, type ReactNode } from 'react';
import { engine } from '../../audio/engine';
import { asProbeAudioError, getProbeClip, type ClipId } from '../../audio/probeAudio';
import { useEngineState } from '../../audio/useEngine';
import { Icon } from '../../components/ui/Icon';
import { ko, tx } from '../../i18n';
import { logEvent } from '../../store/log';
import { AVAILABLE_A_CUES } from '../../config/probes';
import type { CueId, EmphId, ProbeItem, ProbeSet } from '../../types';
import './probe.css';

export type ProbeStage = 'intro' | 'practice' | 'items' | 'reflect' | 'done';

/** 문항별 무작위값(새로고침해도 유지) */
export interface ItemRand {
  origIsA: boolean; // 유형 A
  sliderStart?: number; // 옛 슬라이더 방식(지금은 쓰지 않음)
  flip: boolean; // 유형 B: true면 화면의 A가 pair[1]
}

export interface ProbeSession {
  set: ProbeSet;
  items: ProbeItem[];
  rand: Record<string, ItemRand>;
  practiceRand: ItemRand;
  index: number;
  stage: ProbeStage;
}

export function makeRand(): ItemRand {
  return { origIsA: Math.random() < 0.5, flip: Math.random() < 0.5 };
}

const skey = (set: number) => `cihall.probeSession2.set${set}`;

export function loadSession(set: ProbeSet): ProbeSession | null {
  try {
    const raw = sessionStorage.getItem(skey(set));
    if (!raw) return null;
    const s = JSON.parse(raw) as ProbeSession;
    if (!s || s.set !== set || !Array.isArray(s.items)) return null;
    return dropUnavailable(s);
  } catch {
    return null;
  }
}
/**
 * 지금 만들 수 없는 A 단서(높낮이·리듬)의 문항을 뺀다. 문항 구성이 바뀌기 전에 저장된 진행 중 세션이
 * 없는 소리를 불러오다 멈추지 않게 한다. 지나온 문항 수만큼 index를 줄인다.
 */
export function dropUnavailable(s: ProbeSession): ProbeSession | null {
  const keep = (it: ProbeItem) => it.kind !== 'A' || it.cue === 'ref' || AVAILABLE_A_CUES.includes(it.cue);
  if (s.items.every(keep)) return s;
  const items = s.items.filter(keep);
  if (!items.length) return null;
  const removedBefore = s.items.slice(0, s.index).filter((it) => !keep(it)).length;
  const rand: ProbeSession['rand'] = {};
  items.forEach((it) => {
    if (s.rand?.[it.id]) rand[it.id] = s.rand[it.id];
  });
  let index = Math.max(0, s.index - removedBefore);
  let stage = s.stage;
  if (stage === 'items' && index >= items.length) {
    stage = 'reflect';
    index = Math.max(0, items.length - 1);
  }
  return { ...s, items, rand, index, stage };
}

export function saveSession(s: ProbeSession) {
  try {
    sessionStorage.setItem(skey(s.set), JSON.stringify(s));
  } catch {
    /* 저장 안 돼도 계속 */
  }
}
export function clearSession(set: ProbeSet) {
  try {
    sessionStorage.removeItem(skey(set));
  } catch {
    /* 무시 */
  }
}

export interface ClipError {
  reason: 'fetch' | 'decode' | 'render' | 'other';
  message: string;
}

/** 클립을 미리 만들어 둔다. 실패하면 한 번 저절로 다시 해 보고, 그래도 안 되면 error를 돌려준다(retry로 다시 시도) */
export function useProbeClips(ids: ClipId[], set: ProbeSet) {
  const key = `${set}:${ids.join('|')}`;
  const [bufs, setBufs] = useState<Partial<Record<ClipId, AudioBuffer>> | null>(null);
  const [error, setError] = useState<ClipError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const auto = useRef({ key: '', n: 0 });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setBufs(null);
    setError(null);
    if (auto.current.key !== key) auto.current = { key, n: 0 };
    const fail = (e: unknown) => {
      const pe = asProbeAudioError(e);
      console.error('[probe] 소리 준비 실패', key, pe.reason, pe.message);
      logEvent({ type: 'probeAudioError', clip: key, reason: pe.reason, message: pe.message.slice(0, 200), attempt: attempt + auto.current.n });
      if (auto.current.n < 1) {
        auto.current.n++;
        timer = setTimeout(() => alive && setAttempt((a) => a + 1), 700);
      } else {
        setError({ reason: pe.reason, message: pe.message });
      }
    };
    const ctx = engine.ctx;
    if (!ctx) {
      fail(new Error('no AudioContext'));
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }
    Promise.all(ids.map((id) => getProbeClip(ctx, id, set)))
      .then((arr) => {
        if (!alive) return;
        const o: Partial<Record<ClipId, AudioBuffer>> = {};
        ids.forEach((id, i) => (o[id] = arr[i]));
        setBufs(o);
      })
      .catch((e) => alive && fail(e));
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  useEffect(() => () => engine.stopClip(), []);
  /** [다시 시도]: 자동 재시도 횟수를 비우고 다시 만든다 */
  const retry = () => {
    auto.current.n = 0;
    setAttempt((a) => a + 1);
  };
  return { bufs, error, retry };
}

/** 소리를 준비하지 못했을 때 보이는 안내와 [다시 시도] 버튼 */
export function ClipFailure({ error, onRetry }: { error: ClipError; onRetry: () => void }) {
  return (
    <div className="card stack" role="alert" style={{ gap: 8 }}>
      <p style={{ margin: 0, fontWeight: 600 }}>
        {tx('소리를 불러오지 못했어요. [다시 시도]를 눌러 보세요.', "We couldn't load the sounds. Please tap [Try again].")}
      </p>
      <p className="small" style={{ margin: 0 }}>
        {error.reason === 'decode'
          ? tx('이 브라우저에서는 소리 파일을 읽지 못해요. 사파리나 크롬에서 열어 주세요.', "This browser can't read the sound file. Please open the page in Safari or Chrome.")
          : tx('계속 안 되면 [넘어가기]를 눌러도 돼요. 소리를 못 불러온 질문으로 따로 기록돼요.', "If it keeps failing, you can tap [Skip]. It is saved as a question whose sound couldn't be loaded.")}
      </p>
      <div>
        <button type="button" className="btn btn-primary" style={{ minHeight: 48 }} onClick={onRetry}>
          {tx('다시 시도', 'Try again')}
        </button>
      </div>
    </div>
  );
}

export function ListenButton({
  label,
  clipId,
  disabled,
  onPress,
}: {
  label: string;
  clipId: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const st = useEngineState();
  const playing = st.clip === clipId;
  return (
    <button type="button" className={`btn probe-listen${playing ? ' is-selected' : ''}`} disabled={disabled} onClick={onPress}>
      <span className="row" style={{ gap: 6, justifyContent: 'center' }}>
        <Icon name={playing ? 'speaker' : 'play'} />
        {label}
      </span>
      {playing && <span className="small" role="status">{tx('소리 나는 중', 'Playing')}</span>}
    </button>
  );
}

export function ProgressBar({ index, total, title }: { index: number; total: number; title?: string }) {
  return (
    <div className="probe-progress">
      <h1 style={{ margin: 0, fontSize: 24 }}>{title ?? tx(ko`잠깐 질문 (${index + 1}/${total})`, `Quick questions (${index + 1}/${total})`)}</h1>
      <div className="probe-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={index + 1} aria-label={tx('진행', 'Progress')}>
        <span style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
    </div>
  );
}

/** 선택 버튼 줄(테두리 + 체크, 강조 색 없음) */
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: ReactNode;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="stack" style={{ gap: 8 }} role="group" aria-label={typeof label === 'string' ? label : undefined}>
      <p className="probe-q">{label}</p>
      <div className="probe-choices">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`btn${value === o.value ? ' is-selected' : ''}`}
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
          >
            <span className="row" style={{ gap: 6, justifyContent: 'center' }}>
              {value === o.value && <Icon name="check" size={18} />}
              {o.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export type { CueId, EmphId };
