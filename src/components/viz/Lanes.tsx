// 레인 보기(구성안 7.1). 시간은 오른쪽→왼쪽, 재생선 고정. 모든 시각은 engine.songTime() 하나만 쓴다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { engine, useAnimationFrame, useEngineState } from '../../audio/useEngine';
import { effectiveInstGain, profileStore } from '../../store/profile';
import type { InstrumentId, MotionLevel } from '../../types';
import { ALL_INSTRUMENTS, INSTRUMENT_KIND, INSTRUMENT_LABEL, INSTRUMENT_SHORT, isPercussion } from '../../types';
import { ko, tx } from '../../i18n';
import './viz.css';

export interface VizColors {
  lane: Record<InstrumentId, string>;
  soft: string;
  ink: string;
  body: string;
  muted: string;
  hair: string;
  primary: string;
}

const LANE_FALLBACK: Record<InstrumentId, string> = {
  piano: '#7e22ce', cajon: '#c2410c', bass: '#1e3a8a', trumpet: '#a16207',
  vocal: '#be123c', leadVocal: '#be123c', backVocal: '#0f766e', elec: '#15803d', drums: '#c2410c', keyboard: '#7e22ce',
};

export function readColors(el: Element): VizColors {
  const cs = getComputedStyle(el);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  return {
    lane: Object.fromEntries(ALL_INSTRUMENTS.map((id) => [id, v(`--lane-${id}`, LANE_FALLBACK[id])])) as Record<InstrumentId, string>,
    soft: v('--surface-soft', '#faf5e8'),
    ink: v('--ink', '#0a0a0a'),
    body: v('--body-strong', '#1a1a1a'),
    muted: v('--muted', '#5f5f5f'),
    hair: v('--hairline-strong', '#999'),
    primary: v('--primary', '#0a0a0a'),
  };
}

/** 폭에 맞는 캔버스(ResizeObserver, devicePixelRatio). 높이는 폭에 따라 정한다 */
export function useFitCanvas(heightFor: (w: number) => number) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 300, h: 180, dpr: 1 });
  const hf = useRef(heightFor);
  hf.current = heightFor;
  // 캔버스가 나중에 생기는 경우(펼쳐야 보이는 박자 띠 등)에도 맞추도록, 그릴 때마다 지금 캔버스를 확인한다.
  // (예전에는 처음 한 번만 확인해서, 나중에 생긴 캔버스는 기본 크기 300×150이 늘어나 흐릿하고 크게 보였다)
  const watched = useRef<{ el: HTMLCanvasElement | null; ro: ResizeObserver | null }>({ el: null, ro: null });
  useEffect(() => {
    const c = ref.current;
    if (c === watched.current.el) return;
    watched.current.ro?.disconnect();
    watched.current = { el: c, ro: null };
    if (!c) return;
    const fit = () => {
      const w = Math.max(100, Math.floor(c.getBoundingClientRect().width));
      const h = hf.current(w);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      size.current = { w, h, dpr };
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.height = `${h}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    watched.current.ro = ro;
  });
  useEffect(() => () => {
    // 떼어질 때 감시를 끊고 기억도 비운다(다시 붙으면 처음부터 다시 맞춘다)
    watched.current.ro?.disconnect();
    watched.current = { el: null, ro: null };
  }, []);
  return { ref, size };
}

const AHEAD = 4;
const MOTION_K: Record<MotionLevel, number> = { off: 0, calm: 0.35, normal: 0.7, vivid: 1.1 };
const LABEL_W_WIDE = 92;
const LABEL_W_NARROW = 82;
/** 드럼 줄 높이는 다른 줄의 이 배수. 위 칸 스네어, 아래 칸 킥 */
const DRUM_WEIGHT = 2;
const DRUM_SNARE_Y = 0.42;
const DRUM_KICK_Y = 0.8;
const isSnareKind = (k?: string) => k === 'snare' || k === 'slap';

/**
 * 악기 표식 모양. 색이 아니라 모양과 이름 글자로도 구분한다(한 곡 안에서 모양이 겹치지 않게 짰다).
 * 곡 1: 네모(카혼)·세로 타원(베이스)·마름모(피아노)·삼각형(트럼펫)
 * 곡 2: 동그라미(보컬)·마름모(피아노)·세로 타원(베이스)·위쪽 삼각형(일렉)·네모(드럼)
 * 곡 3: 동그라미(메인 보컬)·가로 타원(코러스)·십자(키보드)·세로 타원(베이스)·네모(드럼)
 */
function glyph(g: CanvasRenderingContext2D, id: InstrumentId, x: number, y: number, s: number) {
  g.beginPath();
  if (isPercussion(id)) g.rect(x - s, y - s, s * 2, s * 2); // 네모
  else if (id === 'bass') g.ellipse(x, y, s * 0.7, s * 1.1, 0, 0, Math.PI * 2); // 세로 타원
  else if (id === 'vocal' || id === 'leadVocal') g.arc(x, y, s, 0, Math.PI * 2); // 동그라미
  else if (id === 'backVocal') g.ellipse(x, y, s * 1.2, s * 0.65, 0, 0, Math.PI * 2); // 가로 타원
  else if (id === 'keyboard') {
    const t = s * 0.38; // 십자
    g.moveTo(x - t, y - s);
    g.lineTo(x + t, y - s);
    g.lineTo(x + t, y - t);
    g.lineTo(x + s, y - t);
    g.lineTo(x + s, y + t);
    g.lineTo(x + t, y + t);
    g.lineTo(x + t, y + s);
    g.lineTo(x - t, y + s);
    g.lineTo(x - t, y + t);
    g.lineTo(x - s, y + t);
    g.lineTo(x - s, y - t);
    g.lineTo(x - t, y - t);
    g.closePath();
  } else if (id === 'elec') {
    g.moveTo(x, y - s); // 위쪽 삼각형
    g.lineTo(x + s, y + s * 0.8);
    g.lineTo(x - s, y + s * 0.8);
    g.closePath();
  } else if (id === 'piano') {
    g.moveTo(x, y - s); // 마름모
    g.lineTo(x + s, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s, y);
    g.closePath();
  } else {
    g.moveTo(x - s, y + s * 0.8); // 삼각형
    g.lineTo(x + s, y);
    g.lineTo(x - s, y - s * 0.8);
    g.closePath();
  }
}

export function Lanes(p: { on: Record<InstrumentId, boolean>; pitchLines: boolean; bassEmphasis: boolean; motion: MotionLevel }) {
  // 넓은 화면(무대 | 보기 나란히)에서는 오른쪽 칸이 세로로 넉넉해 레인을 키운다
  // 드럼 줄은 킥·스네어 두 칸이라 한 줄보다 높게 잡는다(DRUM_WEIGHT)
  const { ref, size } = useFitCanvas((w) => {
    const extra = engine.percussionId() === 'drums' ? 56 : 0;
    return (window.matchMedia('(min-width: 1024px)').matches ? Math.round(Math.min(380, Math.max(260, window.innerHeight * 0.42))) : w < 520 ? 196 : 184) + extra;
  });
  const colors = useRef<VizColors | null>(null);
  const frameNo = useRef(0);
  const st = useEngineState();
  const [hasPitch, setHasPitch] = useState(false);
  const props = useRef(p);
  props.current = p;

  useEffect(() => {
    const check = () => setHasPitch(engine.instruments().some((i) => !isPercussion(i) && !!engine.timeline(i)?.pitch));
    check();
  }, [st.songId, st.loading]);

  const draw = useCallback(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    if (!colors.current || frameNo.current++ % 45 === 0) colors.current = readColors(c);
    const col = colors.current;
    const { w, h, dpr } = size.current;
    const { on, pitchLines, bassEmphasis, motion } = props.current;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = col.soft;
    g.fillRect(0, 0, w, h);

    const labelW = w < 420 ? LABEL_W_NARROW : LABEL_W_WIDE;
    const px = Math.max(labelW + 24, w * 0.3);
    const pps = (w - px - 8) / AHEAD;
    const behind = (px - labelW) / pps;
    const t = engine.songTime();
    const prof = profileStore.get();
    const inst = effectiveInstGain(prof, st.songId);
    const k = MOTION_K[motion];
    const order = engine.laneOrder();
    const weights = order.map((i) => (i === 'drums' ? DRUM_WEIGHT : 1));
    const unit = (h - 8) / weights.reduce((a, b) => a + b, 0);
    const tops: number[] = [];
    weights.reduce((acc, wt, i) => { tops[i] = acc; return acc + wt * unit; }, 0);
    const showBars = pitchLines;

    order.forEach((id, idx) => {
      const laneH = weights[idx] * unit;
      const y0 = 4 + tops[idx];
      const cy = y0 + laneH / 2;
      const drumRows = id === 'drums'; // 킥·스네어 두 칸
      const isOn = on[id];
      const tl = engine.timeline(id);
      const base = isOn ? col.lane[id] : col.muted;
      const heavy = id === 'bass' && bassEmphasis;
      // 레인 바탕과 중심선
      g.fillStyle = isOn ? withAlpha(base, heavy ? 0.22 : 0.1) : withAlpha(col.muted, 0.08);
      g.fillRect(labelW, y0 + 2, w - labelW, laneH - 4);
      if (heavy) {
        g.strokeStyle = base;
        g.lineWidth = 2;
        g.strokeRect(labelW + 1, y0 + 3, w - labelW - 2, laneH - 6);
      }
      // 이름 + 아이콘
      g.fillStyle = base;
      glyph(g, id, 14, drumRows ? y0 + 12 : cy, 7);
      if (isOn) g.fill();
      else {
        g.lineWidth = 2;
        g.strokeStyle = col.muted;
        g.stroke();
      }
      g.font = `700 ${w < 420 ? 14 : 15}px system-ui, -apple-system, 'Noto Sans KR', sans-serif`;
      g.textBaseline = 'middle';
      g.fillStyle = isOn ? col.body : col.muted;
      g.fillText(INSTRUMENT_SHORT[id], 28, drumRows ? y0 + 12 : cy - (isOn ? 0 : 8));
      if (drumRows) {
        // 칸 이름은 이름 칸 안에, 점이 놓이는 높이에 맞춰 쓴다
        g.font = `600 14px system-ui, -apple-system, 'Noto Sans KR', sans-serif`;
        g.fillStyle = isOn ? col.body : col.muted;
        if (isOn) {
          g.fillText(tx('스네어', 'Snare'), 28, y0 + laneH * DRUM_SNARE_Y);
          g.fillText(tx('킥', 'Kick'), 28, y0 + laneH * DRUM_KICK_Y);
        } else g.fillText(tx('꺼짐', 'Off'), 28, y0 + laneH * 0.62);
        g.strokeStyle = withAlpha(col.hair, 0.5);
        g.lineWidth = 1;
        g.setLineDash([2, 4]);
        g.beginPath();
        g.moveTo(labelW, y0 + laneH * DRUM_SNARE_Y);
        g.lineTo(w, y0 + laneH * DRUM_SNARE_Y);
        g.moveTo(labelW, y0 + laneH * DRUM_KICK_Y);
        g.lineTo(w, y0 + laneH * DRUM_KICK_Y);
        g.stroke();
        g.setLineDash([]);
      }
      if (!isOn && !drumRows) {
        g.font = `600 14px system-ui, -apple-system, 'Noto Sans KR', sans-serif`;
        g.fillText(tx('꺼짐', 'Off'), 28, cy + 10);
      }
      if (!tl) return;

      // 피치 라인 또는 음 길이 막대
      if (!isPercussion(id) && showBars) {
        const pitch = tl.pitch;
        if (pitch) {
          g.beginPath();
          let pen = false;
          const step = 3;
          for (let x = labelW; x <= w; x += step) {
            const tt = t + (x - px) / pps;
            const i = Math.floor(tt / tl.hop);
            const v = i >= 0 && i < pitch.length ? pitch[i] : 0;
            if (v <= 0) {
              pen = false;
              continue;
            }
            const y = y0 + laneH - 6 - v * (laneH - 12);
            if (!pen) {
              g.moveTo(x, y);
              pen = true;
            } else g.lineTo(x, y);
          }
          g.strokeStyle = base;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.lineWidth = (INSTRUMENT_KIND[id] === 'wind' || INSTRUMENT_KIND[id] === 'voice' ? 4 : 2.5) * (heavy ? 1.6 : 1);
          g.globalAlpha = isOn ? 1 : 0.6;
          g.stroke();
          g.globalAlpha = 1;
        } else {
          for (const o of tl.onsets) {
            if (!o.dur) continue;
            const x1 = px + (o.t - t) * pps;
            const x2 = px + (o.t + o.dur - t) * pps;
            if (x2 < labelW || x1 > w) continue;
            const a = Math.max(labelW, x1);
            const b = Math.min(w, x2);
            if (b <= a) continue;
            const bh = INSTRUMENT_KIND[id] === 'wind' || INSTRUMENT_KIND[id] === 'voice' ? 8 : heavy ? 12 : 6;
            g.fillStyle = isOn ? withAlpha(base, 0.55) : withAlpha(col.muted, 0.35);
            g.fillRect(a, cy - bh / 2, b - a, bh);
          }
        }
      }

      // 온셋 원
      const vol = Math.min(1.3, Math.pow(10, (inst[id] ?? 0) / 20));
      const maxR = drumRows ? laneH * 0.17 : laneH / 2 - 2;
      for (const o of tl.onsets) {
        const dt = o.t - t; // + = 앞으로 올 것
        if (dt > AHEAD + 0.2 || dt < -(behind + 0.2)) continue;
        const x = px + dt * pps;
        if (x < labelW - 4) continue;
        const power = Math.min(1, o.strength * (isOn ? vol : 0.6));
        let r = w < 520 ? 3 + power * 6 : 4 + power * 8; // 번잡하지 않게(Fourney 지침)
        if (isOn && k > 0 && dt <= 0 && dt > -0.4) r *= 1 + k * Math.exp(-(-dt) / 0.12); // 지나가는 순간 커졌다 줄어듦
        r = Math.min(r, maxR);
        let y = cy;
        if (drumRows) y = y0 + laneH * (isSnareKind(o.kind) ? DRUM_SNARE_Y : DRUM_KICK_Y);
        else if (isPercussion(id)) y = o.kind === 'slap' ? y0 + laneH * 0.3 : y0 + laneH * 0.72;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        if (isOn) {
          g.globalAlpha = 0.35 + 0.65 * power;
          g.fillStyle = base;
          g.fill();
          g.globalAlpha = 1;
          g.lineWidth = 1.5;
          g.strokeStyle = col.ink;
          g.globalAlpha = 0.5;
          g.stroke();
          g.globalAlpha = 1;
        } else {
          g.lineWidth = 2;
          g.strokeStyle = col.muted;
          g.stroke();
        }
      }
    });

    // 재생선
    g.strokeStyle = col.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(px, 2);
    g.lineTo(px, h - 2);
    g.stroke();
  }, [ref, size, st.songId]);

  useAnimationFrame(draw, true);

  const own = engine.instruments();
  const nullPitch = own.every((i) => isPercussion(i) || !engine.timeline(i)?.pitch);
  const perc = engine.percussionId();
  // 곡 1의 기존 문구는 그대로 두고, 다른 곡은 그 곡의 악기 이름으로 새로 만든다
  const names = engine.laneOrder().map((i) => INSTRUMENT_LABEL[i]).join(', ');
  const laneLabel = st.songId === 'hbd' || !st.songId
    ? tx('악기별 줄: 위에서부터 트럼펫, 피아노, 베이스, 카혼. 동그라미는 소리가 나는 순간', 'One row per instrument: from the top, trumpet, piano, bass, cajon. Circles show when a sound plays')
    : tx(ko`악기별 줄: 위에서부터 ${names}. 동그라미는 소리가 나는 순간`, `One row per instrument: from the top, ${names}. Circles show when a sound plays`);
  return (
    <div className="viz-wrap">
      <div className="viz-canvas-box">
        <canvas
          ref={ref}
          className="viz-canvas"
          role="img"
          aria-label={laneLabel}
        />
      </div>
      <div className="viz-legend">
        {perc === 'cajon' && <span>{tx("카혼 줄: 아래는 가운데를 치는 '쿵', 위는 가장자리를 치는 '탁'", 'Cajon row: bottom is the deep "boom" from the center, top is the sharp "tak" from the edge')}</span>}
        {perc === 'drums' && <span>{tx('드럼 줄: 아래 칸은 킥(큰북), 위 칸은 스네어(작은북). 하이햇·심벌은 표시하지 않아요', 'Drums row: the lower row is the kick (bass drum), the upper row is the snare. Hi-hat and cymbals are not shown')}</span>}
        <span>{tx('세로선은 지금 들리는 순간, 그 오른쪽은 곧 나올 소리', 'The vertical line is what you hear now. To its right are sounds coming next')}</span>
      </div>
      {p.pitchLines && (nullPitch || !hasPitch) && <p className="viz-note">{tx('음높이 정보가 있는 악기만 선으로 표시해요.', 'Pitch lines appear for instruments with pitch data.')}</p>}
    </div>
  );
}

export function withAlpha(color: string, a: number): string {
  // #rrggbb → rgba. 그 밖의 형식은 globalAlpha 없이 그대로 쓴다
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
