import { useEffect, useRef, useState } from 'react';
import { engine, useAnimationFrame } from '../../audio/useEngine';
import { Icon } from '../ui/Icon';
import { INSTRUMENT_KIND, type InstrumentId, type MotionLevel, type RoomMode, type SongId } from '../../types';
import { InstrumentFigure, type FigurePose } from './figures';
import { getLang, ko, tx } from '../../i18n';
import { labelOf, type FigureKey } from '../../config/songs';
import { dbToLevel, loudnessWord, loudnessZone } from '../../config/loudness';
import './instruments.css';

export { InstrumentFigure };

export interface InstrumentCardProps {
  id: InstrumentId;
  on: boolean;
  selected: boolean;
  /** 골라 듣기로 지금 고른 악기 수(여러 개를 더해 듣는 중인지 가른다) */
  soloCount?: number;
  mode: RoomMode;
  motion: MotionLevel;
  animate?: boolean;
  blindNumber?: number;
  revealed?: boolean;
  compact?: boolean;
  /** 어느 곡의 무대인가(곡마다 다른 악기 이름을 쓴다) */
  song?: SongId;
  /** 곡이 정한 다른 연주자 그림(예: 일렉 베이스) */
  figure?: FigureKey;
  /** 5인 무대에서 뒷줄(건반·드럼·베이스)인지 앞줄(보컬·기타)인지 */
  row?: 'back' | 'front';
  /** 있으면 카드 아래에 크기 조절 줄을 붙인다(누르는 영역과 분리) */
  volume?: VolumeProps;
  onPress: () => void;
  onLongPress?: () => void;
}

export interface VolumeProps {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}

/** dB 대신 0–10 크기 척도(매핑 때 쓰는 표현)로 보여 준다 */
export function volumeWord(db: number): string {
  const n = dbToLevel(db);
  return `${n} · ${loudnessWord(n)}`;
}

export function VolumeStrip({ name, v }: { name: string; v: VolumeProps }) {
  const n = dbToLevel(v.value);
  const lo = dbToLevel(v.min);
  const hi = dbToLevel(v.max);
  const set = (x: number) => v.onChange(Math.max(v.min, Math.min(v.max, x)));
  return (
    <div className="inst-vol" role="group" aria-label={tx(ko`${name} 크기`, `${name} volume`)}>
      <button type="button" className="inst-vol-btn" aria-label={tx(ko`${name} 작게`, `${name} softer`)} disabled={v.value <= v.min} onClick={() => set(v.value - v.step)}>
        <Icon name="minus" size={20} />
      </button>
      <div className="inst-vol-mid">
        <span className="inst-vol-word" aria-live="polite">
          <b className={'inst-vol-num is-' + loudnessZone(n)}>{n}</b>
          <span className="inst-vol-txt">{loudnessWord(n)}</span>
        </span>
        <span className="inst-vol-steps" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((k) => (
            <span
              key={k}
              className={'inst-vol-seg is-' + loudnessZone(k) + (k <= n ? ' is-lit' : '') + (k === 6 ? ' is-home' : '') + (k < lo || k > hi ? ' is-out' : '')}
            />
          ))}
        </span>
      </div>
      <button type="button" className="inst-vol-btn" aria-label={tx(ko`${name} 크게`, `${name} louder`)} disabled={v.value >= v.max} onClick={() => set(v.value + v.step)}>
        <Icon name="plus" size={20} />
      </button>
    </div>
  );
}

const COEF: Record<MotionLevel, number> = { off: 0, calm: 0.35, normal: 0.7, vivid: 1 };

/** t 이하의 마지막 온셋 (이진 탐색) */
function lastOnset<T extends { t: number }>(arr: T[], t: number): T | null {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].t <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans >= 0 ? arr[ans] : null;
}

function reducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function InstrumentCard(p: InstrumentCardProps) {
  const { id, on, selected, soloCount = 0, mode, motion, animate = true, blindNumber, revealed = false, compact = false } = p;
  const cardRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const last = useRef({ pose: 'idle' as FigurePose, fi: 0, pulse: 0 });
  // 보컬·드럼·일렉·키보드 같은 밴드 그림은 포즈마다 다른 그림만 React가 그린다(figuresBand.tsx).
  // 그래서 data-pose 속성만 바꿔서는 움직이지 않으므로, 포즈가 바뀔 때만 상태로도 넘겨 다시 그린다.
  const [figPose, setFigPose] = useState<FigurePose>('idle');
  const lastLoud = useRef(-Infinity);

  const hidden = blindNumber !== undefined && !revealed;
  const coef = Math.min(COEF[motion], reducedMotion() ? 0.35 : 1);
  const live = animate && coef > 0 && on && !hidden;

  const apply = (pose: FigurePose, fi: number, pulse: number, level: number) => {
    const el = cardRef.current;
    if (!el) return;
    const l = last.current;
    const q = Math.round(fi * 20) / 20;
    const svg = el.querySelector('svg.inst-fig') as SVGSVGElement | null;
    if (svg) {
      if (l.pose !== pose) svg.setAttribute('data-pose', pose);
      if (l.fi !== q) svg.style.setProperty('--fi', String(q));
      if (l.pulse !== pulse) svg.style.setProperty('--pulse', String(pulse));
    }
    el.style.setProperty('--inst-level', level.toFixed(2));
    if (l.pose !== pose) setFigPose(pose);
    l.pose = pose;
    l.fi = q;
    l.pulse = pulse;
  };

  useAnimationFrame(() => {
    const now = engine.songTime();
    const playing = engine.store.get().playing;
    const lv = playing ? engine.level(id) : 0;
    let pose: FigurePose = 'idle';
    let pulse = 0;
    if (playing && lv > 0) {
      // 온셋(소리가 시작하는 순간)에 맞춰 짧게 움직이는 악기: 이 id만 포즈 이름과 길이가 다르다
      const o = lastOnset(engine.timeline(id)?.onsets ?? [], now);
      const since = o ? now - o.t : Infinity;
      if (id === 'cajon') {
        if (o && since <= 0.12) pose = o.kind === 'bassTone' ? 'hitCenter' : o.kind === 'slap' ? 'hitEdge' : 'idle';
      } else if (id === 'drums') {
        if (since <= 0.12) pose = 'hit';
      } else if (id === 'bass') {
        if (since <= 0.15) pose = 'pluck';
      } else if (id === 'elec') {
        if (since <= 0.15) pose = 'strum';
      } else if (INSTRUMENT_KIND[id] === 'keys') {
        if (since <= 0.14) pose = 'press'; // 피아노·키보드
      }
    }
    if (INSTRUMENT_KIND[id] === 'voice' && playing) {
      // 노래는 이어서 부르므로 크기가 있는 동안 'sing'. 낱말 사이 짧은 쉼에는 입을 닫지 않는다
      if (lastLoud.current > now) lastLoud.current = -Infinity;
      if (lv > 0.05) lastLoud.current = now;
      if (now - lastLoud.current <= 0.25) pose = 'sing';
    }
    if (id === 'trumpet' && playing) {
      if (lastLoud.current > now) lastLoud.current = -Infinity; // 되감기
      if (lv > 0.05) {
        lastLoud.current = now;
        pose = 'blow';
        const o = lastOnset(engine.timeline('trumpet')?.onsets ?? [], now);
        if (o && now - o.t <= 0.08) pulse = 1;
      } else if (now - lastLoud.current > 0.4) pose = 'rest';
    }
    let fi = Math.min(1, lv * 1.5) * coef;
    if (pose !== 'idle') fi = Math.max(fi, 0.3 * coef);
    apply(pose, fi, pulse, lv);
  }, live);

  // 정지 상태(켬/끔만 표시)로 되돌리기
  useEffect(() => {
    if (!live) apply('idle', 0, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const clear = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };
  const down = () => {
    fired.current = false;
    if (!p.onLongPress) return;
    clear();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      fired.current = true;
      p.onLongPress?.();
    }, 500);
  };
  const click = () => {
    if (fired.current) {
      fired.current = false;
      return;
    }
    p.onPress();
  };

  const name = hidden ? tx(ko`악기 ${blindNumber}`, `Instrument ${blindNumber}`) : labelOf(p.song, id);
  const onTxt = on ? tx('켜짐', 'On') : tx('꺼짐', 'Off');
  const hint =
    mode === 'toggle'
      ? on ? tx('누르면 끄기', 'Tap to turn off') : tx('누르면 켜기', 'Tap to turn on')
      : selected
        ? soloCount > 1 ? tx('누르면 빼요', 'Tap to take it out') : tx('누르면 모두 함께 들어요', 'Tap to hear all together')
        : soloCount > 0 ? tx('누르면 더해 들어요', 'Tap to add it')
        : getLang() === 'en'
          ? `Tap to hear only ${hidden ? name : labelOf(p.song, id)}`
          : `누르면 ${hidden ? name : labelOf(p.song, id)}만 들어요`;
  const label = `${name}, ${onTxt}${selected ? (soloCount > 1 ? tx(', 고른 악기', ', picked') : tx(', 혼자 듣는 중', ', playing alone')) : ''}, ${hint}`;

  const card = (
    <button
      ref={cardRef}
      type="button"
      className={'inst-card' + (p.row ? ' is-row-' + p.row : '') + (selected && !p.volume ? ' is-selected' : '') + (compact ? ' is-compact' : '') + (p.volume ? ' is-boxed' : '') + (on ? ' is-on' : ' is-off')}
      aria-label={label}
      aria-pressed={mode === 'toggle' ? on : selected}
      onClick={click}
      onPointerDown={down}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={p.onLongPress ? (e) => e.preventDefault() : undefined}
    >
      <span className="inst-art" aria-hidden="true">
        {hidden ? (
          <span className={'inst-blind-num' + (on ? '' : ' is-off')}>{blindNumber}</span>
        ) : (
          <InstrumentFigure id={id} on={on} pose={figPose} figure={p.figure} />
        )}
      </span>
      {/* 이름표: 보통 카드에서는 display: contents라 모양이 그대로고, 합주실 무대에서만 한 장의 이름표가 된다 */}
      <span className="inst-plate">
        <span className="inst-name" aria-hidden="true">{name}</span>
        <span className={'inst-state' + (on ? '' : ' is-off')} aria-hidden="true">
          <Icon name={on ? 'on' : 'off'} size={18} />
          {/* 켜진 악기는 무대에서 체크 아이콘만(글자는 꺼짐일 때만). 읽어 주는 이름표(aria-label)에는 그대로 있다 */}
          <span className={on ? 'inst-state-txt is-quiet' : 'inst-state-txt'}>{onTxt}</span>
        </span>
      </span>
      <span className="inst-tags" aria-hidden="true">
        {selected && <span className="inst-tag">{soloCount > 1 ? tx('고른 악기', 'Picked') : tx('혼자 듣는 중', 'Alone')}</span>}
        {blindNumber !== undefined && revealed && <span className="inst-tag is-soft">{tx(ko`악기 ${blindNumber}`, `Instrument ${blindNumber}`)}</span>}
      </span>
    </button>
  );
  if (!p.volume) return card;
  return (
    <div className={'inst-cardbox' + (selected ? ' is-selected' : '')}>
      {card}
      <VolumeStrip name={name} v={p.volume} />
    </div>
  );
}
