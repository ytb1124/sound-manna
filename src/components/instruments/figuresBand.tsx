// 밴드 연주자 일러스트(보컬·코러스·드럼·일렉기타·키보드). figures.tsx의 네 연주자와 같은 viewBox(200×200)와 같은 사람 그림을 쓴다.
// 부모 InstrumentFigure의 <svg> 안에 넣는 <g>만 돌려준다. 포즈는 props로 받아 그 포즈의 그림만 그린다(CSS에 기대지 않음).
import { useId, type ReactNode } from 'react';
import './figuresBand.css';

export type BandInstrumentId = 'vocal' | 'backVocal' | 'drums' | 'elec' | 'elecBass' | 'keyboard';
export type BandPose = 'idle' | 'sing' | 'hit' | 'strum' | 'pluck' | 'press';

export const BAND_VALID: Record<BandInstrumentId, BandPose[]> = {
  vocal: ['idle', 'sing'],
  backVocal: ['idle', 'sing'],
  drums: ['idle', 'hit'],
  elec: ['idle', 'strum'],
  elecBass: ['idle', 'pluck'],
  keyboard: ['idle', 'press'],
};

const OUT = '#7a5238'; // 외곽선(figures.tsx와 같은 갈색)
const SKIN = '#f4c9a3';
const SLEEVE = '#f7e6c9';
const PANTS = '#d9bc92';
const SHOE = '#8a5a3c';
const CREAM = '#f6efe0';
const DARK = '#3c2e25';
const MID = '#9a7a5e'; // 스탠드·밴드처럼 어두운 배경에서도 보여야 하는 가는 부품
const MOUTH = '#4a3224';

function Defs({ p }: { p: string }) {
  const rg = (id: string, a: string, b: string, c: string) => (
    <radialGradient id={`${p}-${id}`} cx="0.32" cy="0.28" r="0.85">
      <stop offset="0" stopColor={a} />
      <stop offset="0.55" stopColor={b} />
      <stop offset="1" stopColor={c} />
    </radialGradient>
  );
  return (
    <defs>
      {rg('skin', '#fff0dc', SKIN, '#e0a984')}
      {rg('cloth', '#fffaf0', SLEEVE, '#e6cfa8')}
      {rg('wood', '#e8b27a', '#c98b4e', '#9a6234')}
      {rg('woodL', '#f0c999', '#d9a46c', '#b97f48')}
      {rg('woodD', '#b9824f', '#93602f', '#6e4522')}
      {rg('brass', '#fff1a8', '#e3b53c', '#b5811c')}
      {rg('ebony', '#6a5648', '#3c2e25', '#241912')}
      {rg('hair', '#8a6246', '#5a3b2a', '#3d2619')}
    </defs>
  );
}

function Limb({ d, w = 13, color = SLEEVE }: { d: string; w?: number; color?: string }) {
  return (
    <>
      <path d={d} fill="none" stroke={OUT} strokeWidth={w + 5} strokeLinecap="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" />
      <path d={d} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth={w * 0.25} strokeLinecap="round" transform="translate(-1.5 -2)" />
    </>
  );
}

function Hand({ p, x, y, r = 7.5 }: { p: string; x: number; y: number; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill={`url(#${p}-skin)`} stroke={OUT} strokeWidth="2.6" />;
}

type Mouth = 'smile' | 'open' | 'none';

function Head({ p, cx, cy, r = 20, mouth = 'smile' }: { p: string; cx: number; cy: number; r?: number; mouth?: Mouth }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${p}-skin)`} stroke={OUT} strokeWidth="3" />
      <path
        d={`M${cx - r + 1} ${cy - 3} A${r - 1} ${r - 1} 0 0 1 ${cx + r - 1} ${cy - 3} Q${cx} ${cy - r * 0.62} ${cx - r + 1} ${cy - 3} Z`}
        fill={`url(#${p}-hair)`}
        stroke={OUT}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <circle cx={cx - 7} cy={cy + 2} r="2.4" fill={MOUTH} />
      <circle cx={cx + 7} cy={cy + 2} r="2.4" fill={MOUTH} />
      <circle cx={cx - 12} cy={cy + 9} r="3.6" fill="#f19a86" opacity=".5" />
      <circle cx={cx + 12} cy={cy + 9} r="3.6" fill="#f19a86" opacity=".5" />
      {mouth === 'smile' && <path d={`M${cx - 4} ${cy + 10} Q${cx} ${cy + 14} ${cx + 4} ${cy + 10}`} fill="none" stroke={MOUTH} strokeWidth="2" strokeLinecap="round" />}
      {mouth === 'open' && (
        <>
          <ellipse cx={cx} cy={cy + 11} rx="4.6" ry="5" fill={MOUTH} stroke={OUT} strokeWidth="1.2" />
          <ellipse cx={cx} cy={cy + 13.2} rx="2.6" ry="1.8" fill="#f19a86" />
        </>
      )}
      <ellipse cx={cx - 7} cy={cy - 9} rx="5" ry="2.6" fill="#fff" opacity=".28" transform={`rotate(-25 ${cx - 7} ${cy - 9})`} />
    </g>
  );
}

function Torso({ p, x, y, w, h }: { p: string; x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={w * 0.4} fill={`url(#${p}-cloth)`} stroke={OUT} strokeWidth="3" />
      <ellipse cx={x + w * 0.32} cy={y + h * 0.22} rx={w * 0.14} ry={h * 0.1} fill="#fff" opacity=".45" />
    </g>
  );
}

function Leg({ x, y, h, w = 15 }: { x: number; y: number; h: number; w?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={w / 2} fill={PANTS} stroke={OUT} strokeWidth="3" />
      <ellipse cx={x + w / 2 + 2} cy={y + h} rx={w * 0.85} ry="6" fill={SHOE} stroke={OUT} strokeWidth="2.6" />
    </g>
  );
}

const Shadow = ({ cx = 100, rx = 70 }: { cx?: number; rx?: number }) => <ellipse cx={cx} cy="189" rx={rx} ry="7.5" fill="#3a2418" opacity=".2" />;

/** 줄 모양 막대(스탠드·막대기): 외곽선 + 속 */
const Rod = ({ d, w = 4, core = MID }: { d: string; w?: number; core?: string }) => (
  <>
    <path d={d} fill="none" stroke={OUT} strokeWidth={w + 2.6} strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} fill="none" stroke={core} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

/** 소리 줄: 점선이 아니라 짧은 호 */
const Sound = ({ d, op = 1 }: { d: string; op?: number }) => (
  <path d={d} fill="none" stroke={OUT} strokeWidth="2.6" strokeLinecap="round" strokeOpacity={op} />
);

/** 마이크 머리(그물 무늬 + 하이라이트) */
function MicHead({ p, cx, cy, rx = 6.5, ry = 6.5 }: { p: string; cx: number; cy: number; rx?: number; ry?: number }) {
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="2.6" />
      <path d={`M${cx - rx + 1.5} ${cy} H${cx + rx - 1.5} M${cx} ${cy - ry + 1.5} V${cy + ry - 1.5}`} stroke="#efe6d2" strokeOpacity=".55" strokeWidth="1" />
      <ellipse cx={cx - rx * 0.35} cy={cy - ry * 0.4} rx={rx * 0.28} ry={ry * 0.2} fill="#fff" opacity=".5" />
    </g>
  );
}

// ───────── 리드 보컬: 서서 손마이크 ─────────
function Vocal({ p, pose }: { p: string; pose: BandPose }) {
  const sing = pose === 'sing';
  return (
    <>
      <Shadow cx={100} rx={62} />
      <Leg x={82} y={128} h={52} />
      <Leg x={104} y={128} h={52} />
      <g className={'b-bob b-vocal-' + pose}>
        <Torso p={p} x={72} y={70} w={56} h={62} />
        {/* 왼팔: 대기 = 내림 / 노래 = 바깥으로 펼침 */}
        {sing ? (
          <>
            <Limb d="M78 84 Q56 86 50 66" />
            <Hand p={p} x={49} y={63} />
          </>
        ) : (
          <>
            <Limb d="M78 84 Q64 102 68 120" />
            <Hand p={p} x={68} y={123} />
          </>
        )}
        <Head p={p} cx={100} cy={46} r={20} mouth={sing ? 'open' : 'smile'} />
        {/* 손마이크: 입 앞 */}
        <Rod d="M128 72 L120 62" w={6} />
        <MicHead p={p} cx={116} cy={58} />
        <Limb d="M122 84 Q142 90 130 72" />
        <Hand p={p} x={129} y={71} />
        {sing && (
          <g className="b-snd">
            <Sound d="M140 44 Q148 54 140 64" />
            <Sound d="M148 38 Q159 54 148 70" op={0.6} />
            <Sound d="M66 36 Q58 44 62 54" op={0.6} />
          </g>
        )}
      </g>
    </>
  );
}

// ───────── 코러스: 스탠드 마이크 + 헤드폰, 한 손은 귀에 ─────────
function BackVocal({ p, pose }: { p: string; pose: BandPose }) {
  const sing = pose === 'sing';
  const cx = 86;
  const cy = 50;
  return (
    <>
      <Shadow cx={102} rx={72} />
      <Leg x={68} y={128} h={52} w={14} />
      <Leg x={90} y={128} h={52} w={14} />
      {/* 마이크 스탠드 */}
      <ellipse cx="140" cy="186" rx="17" ry="4.6" fill={MID} stroke={OUT} strokeWidth="2.4" />
      <Rod d="M140 184 V80" w={4} />
      <Rod d="M140 82 Q138 62 120 61" w={3.4} />
      <MicHead p={p} cx={114} cy={61} rx={8} ry={5.6} />
      <g className={'b-bob b-backVocal-' + pose}>
        {/* 긴 머리 */}
        <path d={`M${cx - 20} ${cy - 2} Q${cx - 25} ${cy + 36} ${cx - 12} ${cy + 42} L${cx + 12} ${cy + 42} Q${cx + 25} ${cy + 36} ${cx + 20} ${cy - 2} Z`} fill={`url(#${p}-hair)`} stroke={OUT} strokeWidth="2.6" strokeLinejoin="round" />
        <Torso p={p} x={62} y={76} w={50} h={56} />
        <g transform={`rotate(-6 ${cx} ${cy + 18})`}>
          <Head p={p} cx={cx} cy={cy} r={19} mouth={sing ? 'open' : 'smile'} />
          {/* 헤드폰 */}
          <path d={`M${cx - 20} ${cy - 1} C${cx - 22} ${cy - 36} ${cx + 22} ${cy - 36} ${cx + 20} ${cy - 1}`} fill="none" stroke={OUT} strokeWidth="7" strokeLinecap="round" />
          <path d={`M${cx - 20} ${cy - 1} C${cx - 22} ${cy - 36} ${cx + 22} ${cy - 36} ${cx + 20} ${cy - 1}`} fill="none" stroke={MID} strokeWidth="3.6" strokeLinecap="round" />
          <rect x={cx - 25} y={cy - 8} width="10" height="19" rx="4.5" fill={MID} stroke={OUT} strokeWidth="2.4" />
          <rect x={cx + 15} y={cy - 8} width="10" height="19" rx="4.5" fill={MID} stroke={OUT} strokeWidth="2.4" />
        </g>
        {/* 왼손: 헤드폰(귀)에 */}
        <Limb d="M66 90 Q44 86 56 64" />
        <Hand p={p} x={58} y={60} />
        {/* 오른팔: 대기 = 내림 / 노래 = 스탠드를 잡음 */}
        {sing ? (
          <>
            <Limb d="M108 90 Q130 96 139 80" />
            <Hand p={p} x={140} y={78} />
          </>
        ) : (
          <>
            <Limb d="M108 90 Q120 106 114 122" />
            <Hand p={p} x={114} y={125} />
          </>
        )}
        {sing && (
          <g className="b-snd">
            <Sound d="M54 44 Q46 52 50 62" />
            <Sound d="M44 38 Q34 52 40 68" op={0.6} />
          </g>
        )}
      </g>
    </>
  );
}

// ───────── 드럼: 킥·스네어·하이햇·크래시 ─────────
function Cymbal({ p, cx, cy, rx = 19, tilt = 0 }: { p: string; cx: number; cy: number; rx?: number; tilt?: number }) {
  return (
    <g transform={tilt ? `rotate(${tilt} ${cx} ${cy})` : undefined}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={rx * 0.2} fill={`url(#${p}-brass)`} stroke={OUT} strokeWidth="2.8" />
      <ellipse cx={cx} cy={cy - 0.5} rx={rx * 0.22} ry={rx * 0.07} fill="#b5811c" stroke={OUT} strokeWidth="1.2" />
      <ellipse cx={cx - rx * 0.4} cy={cy - 1} rx={rx * 0.22} ry="0.9" fill="#fff" opacity=".6" />
    </g>
  );
}

function Stick({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return (
    <>
      <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke={OUT} strokeWidth="6.4" strokeLinecap="round" />
      <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke="#efe6d2" strokeWidth="3.4" strokeLinecap="round" />
    </>
  );
}

function Drums({ p, pose }: { p: string; pose: BandPose }) {
  const hit = pose === 'hit';
  return (
    <>
      <Shadow cx={102} rx={84} />
      {/* 스탠드(몸 뒤·옆) */}
      <Rod d="M62 112 V184 M62 168 L48 184 M62 168 L76 184" w={3.4} />
      <Rod d="M166 82 V184 M166 168 L152 184 M166 168 L180 184" w={3.4} />
      <Rod d="M138 134 V160 M138 160 L124 184 M138 160 L152 184" w={3.2} />
      {/* 연주자 */}
      <g className={'b-bob b-drums-' + pose}>
        <rect x="79" y="108" width="42" height="18" rx="9" fill={PANTS} stroke={OUT} strokeWidth="3" />
        <Torso p={p} x={76} y={62} w={48} h={52} />
        <Head p={p} cx={100} cy={41} r={19} />
      </g>
      {/* 킥 드럼 */}
      <circle cx="100" cy="152" r="33" fill={`url(#${p}-wood)`} stroke={OUT} strokeWidth="3.4" />
      <circle cx="100" cy="152" r="25" fill={CREAM} stroke={OUT} strokeWidth="2.4" />
      <circle cx="100" cy="152" r="7" fill="none" stroke={OUT} strokeOpacity=".5" strokeWidth="2" />
      <ellipse cx="86" cy="140" rx="8" ry="3" fill="#fff" opacity=".6" transform="rotate(-35 86 140)" />
      {/* 스네어 */}
      <rect x="118" y="118" width="40" height="20" rx="3" fill={`url(#${p}-woodL)`} stroke={OUT} strokeWidth="3" />
      <path d="M126 122 V134 M134 122 V134 M142 122 V134 M150 122 V134" stroke={OUT} strokeOpacity=".4" strokeWidth="1.6" />
      <ellipse cx="138" cy="118" rx="20" ry="5.6" fill={CREAM} stroke={OUT} strokeWidth="2.6" />
      {/* 심벌 */}
      <Cymbal p={p} cx={62} cy={108} rx={18} />
      <Cymbal p={p} cx={62} cy={103} rx={18} />
      <Cymbal p={p} cx={166} cy={78} rx={20} tilt={-8} />
      {/* 팔 + 스틱 */}
      {hit ? (
        <>
          <Stick x1={80} y1={94} x2={53} y2={103} />
          <Limb d="M82 76 Q64 84 74 93" />
          <Hand p={p} x={76} y={93} />
          <Stick x1={122} y1={98} x2={143} y2={116} />
          <Limb d="M118 76 Q138 86 126 97" />
          <Hand p={p} x={125} y={97} />
          <g className="b-imp" fill="none" stroke={OUT} strokeWidth="2.4" strokeLinecap="round">
            <path d="M46 90 L50 95 M38 98 L44 100 M46 112 L50 109" />
            <path d="M150 108 L146 112 M134 108 L137 112 M156 118 L151 118" />
          </g>
        </>
      ) : (
        <>
          <Stick x1={80} y1={92} x2={56} y2={72} />
          <Limb d="M82 76 Q66 80 74 88" />
          <Hand p={p} x={75} y={88} />
          <Stick x1={120} y1={92} x2={142} y2={72} />
          <Limb d="M118 76 Q134 82 124 90" />
          <Hand p={p} x={125} y={89} />
        </>
      )}
    </>
  );
}

// ───────── 일렉기타: 몸통 두 뿔·짧은 목·여섯 줄, 피크 든 손 ─────────
function Elec({ p, pose }: { p: string; pose: BandPose }) {
  const strum = pose === 'strum';
  const body = 'M-22 -8 C-31 -12 -28 -28 -15 -25 C-6 -23 0 -17 8 -22 C20 -30 33 -16 29 -3 C37 6 34 21 22 25 C12 29 0 25 -8 27 C-19 31 -31 25 -25 15 Z';
  return (
    <>
      <Shadow cx={104} rx={70} />
      <Leg x={88} y={130} h={50} w={14} />
      <Leg x={110} y={130} h={50} w={14} />
      <g className={'b-bob b-elec-' + pose}>
        <Torso p={p} x={82} y={70} w={50} h={62} />
        <Head p={p} cx={108} cy={46} r={19} mouth="smile" />
        {/* 어깨끈 */}
        <Rod d="M97 72 Q114 92 133 118" w={3.4} />
      </g>
      {/* 기타(오른쪽 아래 몸통, 목은 왼쪽 위로) */}
      <g transform="translate(106 130) rotate(16)">
        {/* 목·헤드 */}
        <rect x="-93" y="-6" width="14" height="12" rx="3" fill={`url(#${p}-woodD)`} stroke={OUT} strokeWidth="2.6" />
        <rect x="-80" y="-4.5" width="64" height="9" rx="2" fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="2.6" />
        <path d="M-70 -4 V4 M-60 -4 V4 M-51 -4 V4 M-43 -4 V4 M-36 -4 V4 M-29 -4 V4" stroke="#efe6d2" strokeOpacity=".7" strokeWidth="1" />
        <g fill="#efe6d2" stroke={OUT} strokeWidth="1.2">
          <circle cx="-90" cy="-8" r="1.9" /><circle cx="-85" cy="-8" r="1.9" /><circle cx="-80.5" cy="-8" r="1.9" />
          <circle cx="-90" cy="8" r="1.9" /><circle cx="-85" cy="8" r="1.9" /><circle cx="-80.5" cy="8" r="1.9" />
        </g>
        {/* 몸통 */}
        <path d={body} fill={`url(#${p}-woodD)`} stroke={OUT} strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M-8 -14 C0 -12 10 -12 16 -8 C24 -2 24 14 16 20 C8 24 -4 22 -10 18 C-4 8 -4 -4 -8 -14 Z" fill={`url(#${p}-woodL)`} stroke={OUT} strokeOpacity=".55" strokeWidth="1.6" />
        <rect x="-8" y="-8" width="5" height="17" rx="1.6" fill={DARK} stroke={OUT} strokeWidth="1.6" />
        <rect x="3" y="-9" width="5" height="19" rx="1.6" fill={DARK} stroke={OUT} strokeWidth="1.6" />
        <rect x="15" y="-9" width="4" height="18" rx="1.6" fill="#efe6d2" stroke={OUT} strokeWidth="1.6" />
        <circle cx="14" cy="17" r="2.6" fill="#efe6d2" stroke={OUT} strokeWidth="1.4" />
        <circle cx="21" cy="14" r="2.6" fill="#efe6d2" stroke={OUT} strokeWidth="1.4" />
        {/* 여섯 줄 */}
        <g stroke="#efe6d2" strokeWidth=".8" strokeLinecap="round">
          {[-3.4, -2, -0.7, 0.7, 2, 3.4].map((y) => <path key={y} d={`M-79 ${y} L17 ${y * 1.6}`} />)}
        </g>
        <ellipse cx="-15" cy="-15" rx="5" ry="2" fill="#fff" opacity=".35" transform="rotate(-20 -15 -15)" />
      </g>
      {/* 기타 선(앰프로) */}
      <path d="M118 148 Q132 186 168 184" fill="none" stroke={OUT} strokeOpacity=".55" strokeWidth="1.8" strokeLinecap="round" />
      {/* 왼손: 지판 */}
      <Limb d="M88 88 Q62 94 50 113" />
      <Hand p={p} x={49} y={114} />
      {/* 오른손: 피크 */}
      {strum ? (
        <>
          <Limb d="M128 88 Q148 116 113 138" />
          <path d="M99 134 l8 -3 l-3 8 z" fill={`url(#${p}-brass)`} stroke={OUT} strokeWidth="1.6" strokeLinejoin="round" />
          <Hand p={p} x={113} y={138} />
          <g className="b-imp" fill="none" stroke={OUT} strokeWidth="2.4" strokeLinecap="round">
            <path d="M96 118 Q89 130 96 144" />
            <path d="M88 114 Q79 130 88 148" strokeOpacity=".55" />
          </g>
        </>
      ) : (
        <>
          <Limb d="M128 88 Q146 106 112 126" />
          <path d="M99 123 l8 -3 l-3 8 z" fill={`url(#${p}-brass)`} stroke={OUT} strokeWidth="1.6" strokeLinejoin="round" />
          <Hand p={p} x={113} y={126} />
        </>
      )}
    </>
  );
}

// ───────── 일렉베이스: 아주 긴 목(머리 높이까지)·굵은 네 줄·짙은 몸통, 손가락으로 뜯는 손 ─────────
function ElecBass({ p, pose }: { p: string; pose: BandPose }) {
  const pluck = pose === 'pluck';
  const body = 'M-24 -8 C-27 -20 -19 -28 -10 -22 C-4 -18 2 -20 8 -27 C18 -32 27 -20 25 -7 C33 3 31 19 19 24 C10 27 0 24 -9 26 C-22 29 -31 19 -24 9 Z';
  const frets = [-118, -106, -95, -85, -76, -68, -61, -54, -48, -42, -37];
  return (
    <>
      <Shadow cx={108} rx={74} />
      <Leg x={88} y={130} h={50} w={14} />
      <Leg x={114} y={130} h={50} w={14} />
      <g className={'b-bob b-elecBass-' + pose}>
        <Torso p={p} x={86} y={70} w={50} h={62} />
        <Head p={p} cx={112} cy={46} r={19} mouth="smile" />
        {/* 어깨끈 */}
        <Rod d="M101 72 Q124 90 142 122" w={3.4} />
      </g>
      {/* 베이스(낮게 메고, 긴 목이 왼쪽 위로 비스듬히) */}
      <g transform="translate(126 142) rotate(34)">
        {/* 큰 헤드스톡과 튜닝 페그 네 개 */}
        <path d="M-146 -9 H-126 V9 H-146 Q-151 0 -146 -9 Z" fill={`url(#${p}-woodD)`} stroke={OUT} strokeWidth="2.8" strokeLinejoin="round" />
        <g fill="#efe6d2" stroke={OUT} strokeWidth="1.4">
          <circle cx="-143" cy="-13" r="3.2" /><circle cx="-136" cy="-13" r="3.2" /><circle cx="-129.5" cy="-13" r="3.2" /><circle cx="-123" cy="-13" r="3.2" />
        </g>
        {/* 목: 길고 지판이 넓다 */}
        <rect x="-128" y="-6.5" width="106" height="13" rx="2" fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="2.8" />
        <g stroke="#efe6d2" strokeOpacity=".7" strokeWidth="1">
          {frets.map((x) => <path key={x} d={`M${x} -6 V6`} />)}
        </g>
        <g fill="#efe6d2" stroke={OUT} strokeWidth=".8"><circle cx="-80" cy="0" r="1.5" /><circle cx="-57" cy="0" r="1.5" /></g>
        {/* 몸통: 짙은 색 */}
        <path d={body} fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M-20 4 C-24 14 -18 24 -8 22" fill="none" stroke="#efe6d2" strokeOpacity=".4" strokeWidth="1.8" strokeLinecap="round" />
        {/* 밝은 픽가드 */}
        <path d="M-8 -15 C0 -13 10 -13 16 -9 C24 -3 24 13 16 19 C8 23 -4 21 -10 17 C-4 8 -4 -4 -8 -14 Z" fill={CREAM} stroke={OUT} strokeWidth="1.8" />
        {/* P(가운데)·J(브리지 쪽) 픽업 */}
        <rect x="-4" y="-10" width="6" height="19" rx="1.6" fill={DARK} stroke={OUT} strokeWidth="1.6" />
        <rect x="8" y="-8" width="5" height="17" rx="1.6" fill={DARK} stroke={OUT} strokeWidth="1.6" />
        <rect x="17" y="-9" width="5" height="18" rx="1.6" fill={MID} stroke={OUT} strokeWidth="1.6" />
        <circle cx="12" cy="17" r="2.4" fill={DARK} stroke={OUT} strokeWidth="1.2" />
        {/* 굵은 네 줄 */}
        <g stroke="#efe6d2" strokeWidth="1.7" strokeLinecap="round">
          {[-4.5, -1.5, 1.5, 4.5].map((y) => <path key={y} d={`M-126 ${y * 0.75} L20 ${y * 1.4}`} />)}
        </g>
        <ellipse cx="-15" cy="-16" rx="5" ry="2" fill="#fff" opacity=".3" transform="rotate(-20 -15 -16)" />
        <circle cx="4" cy="24.5" r="2.6" fill={MID} stroke={OUT} strokeWidth="1.4" />
      </g>
      {/* 케이블(앰프로) */}
      <path d="M116 165 Q122 190 150 187 T186 180" fill="none" stroke={MID} strokeWidth="2" strokeLinecap="round" />
      {/* 왼손: 멀리 뻗어 지판 위쪽을 잡음 */}
      <Limb d="M92 88 Q66 86 46 98" />
      <Hand p={p} x={45} y={99} />
      {/* 오른손: 손가락으로 뜯기 */}
      {pluck ? (
        <>
          <Limb d="M132 88 Q154 118 124 141" />
          <Hand p={p} x={123} y={141} />
          <path d="M114 137 l7 3 M113 142 l8 1" stroke={OUT} strokeWidth="2.4" strokeLinecap="round" />
          <g className="b-imp" fill="none" stroke={OUT} strokeWidth="2.4" strokeLinecap="round">
            <path d="M100 124 Q94 136 101 148" />
            <path d="M92 120 Q84 136 93 152" strokeOpacity=".55" />
          </g>
        </>
      ) : (
        <>
          <Limb d="M132 88 Q152 108 125 130" />
          <Hand p={p} x={124} y={131} />
        </>
      )}
    </>
  );
}

// ───────── 키보드(신디사이저): X자 스탠드, 정면 ─────────
function Keyboard({ p, pose }: { p: string; pose: BandPose }) {
  const press = pose === 'press';
  // 관객이 보는 쪽: 앞(아래)이 패널·뒷면, 안쪽(위, 연주자 배 앞)이 건반. 윗면은 원근으로 아래가 더 넓다.
  const n = 17;
  const kwF = 132 / n; // 건반 안쪽 가장자리(y=94) 한 칸 너비
  const kwN = 138 / n; // 건반 바깥쪽(y=105) 한 칸 너비
  const down = press ? [6, 10] : [];
  const blacks: number[] = [];
  for (let i = 0; i < n - 1; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) blacks.push(i + 1);
  return (
    <>
      <Shadow cx={100} rx={80} />
      <Leg x={84} y={130} h={46} w={14} />
      <Leg x={104} y={130} h={46} w={14} />
      {/* X자 스탠드 */}
      <Rod d="M50 128 L150 184 M150 128 L50 184" w={3.6} />
      <Rod d="M64 150 H136" w={3} />
      <g className={'b-bob b-keyboard-' + pose}>
        <Torso p={p} x={74} y={62} w={52} h={60} />
        <Head p={p} cx={100} cy={40} r={19} mouth="smile" />
      </g>
      {/* 신디사이저: 앞면(관객 쪽, 뒷면 단자) */}
      <rect x="28" y="115" width="144" height="15" rx="4" fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="3.4" />
      <g fill={MID} stroke={OUT} strokeWidth="1.2">
        <circle cx="48" cy="123" r="2.4" /><circle cx="58" cy="123" r="2.4" /><circle cx="68" cy="123" r="2.4" />
      </g>
      <path d="M130 123 H156" stroke="#efe6d2" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
      {/* 윗면: 안쪽(연주자 쪽)이 건반, 바깥쪽(관객 쪽)이 조작 패널 */}
      <path d="M28 117 L34 94 H166 L172 117 Z" fill={`url(#${p}-ebony)`} stroke={OUT} strokeWidth="3.4" strokeLinejoin="round" />
      <g fill="#efe6d2" stroke={OUT} strokeWidth="1.2">
        <circle cx="44" cy="111" r="2.6" /><circle cx="55" cy="111" r="2.6" /><circle cx="66" cy="111" r="2.6" />
      </g>
      <path d="M84 111 H104" stroke="#efe6d2" strokeWidth="2" strokeLinecap="round" />
      <rect x="92" y="108.5" width="4" height="5" rx="1" fill={`url(#${p}-brass)`} stroke={OUT} strokeWidth="1.2" />
      <rect x="120" y="107.5" width="28" height="7" rx="2" fill="#f6efe0" fillOpacity=".92" stroke={OUT} strokeWidth="1.4" />
      <rect x="155" y="108.5" width="8" height="5" rx="2" fill={`url(#${p}-brass)`} stroke={OUT} strokeWidth="1.2" />
      {/* 건반 */}
      <path d="M31 105.5 L34 94 H166 L169 105.5 Z" fill={CREAM} stroke={OUT} strokeWidth="2.2" strokeLinejoin="round" />
      <g stroke={OUT} strokeOpacity=".45" strokeWidth="1.1">
        {Array.from({ length: n - 1 }, (_, i) => <path key={i} d={`M${34 + (i + 1) * kwF} 94.5 L${31 + (i + 1) * kwN} 105`} />)}
      </g>
      {down.map((i) => <path key={i} d={`M${34 + i * kwF} 94.5 H${34 + (i + 1) * kwF} L${31 + (i + 1) * kwN} 105 H${31 + i * kwN} Z`} fill="#e6cfa8" stroke={OUT} strokeOpacity=".7" strokeWidth="1.2" />)}
      {blacks.map((b) => <rect key={b} x={34 + b * kwF - 2} y="94.8" width="4" height={down.includes(b) || down.includes(b - 1) ? 4.5 : 6.5} rx="1.2" fill="#2a1a10" />)}
      {/* 팔: 몸 앞 건반 위로 */}
      {press ? (
        <>
          <Limb d="M80 80 Q58 92 84 100" />
          <Hand p={p} x={86} y={101} r={8} />
          <Limb d="M120 80 Q142 92 116 100" />
          <Hand p={p} x={114} y={101} r={8} />
          <g className="b-imp" fill="none" stroke={OUT} strokeWidth="2.4" strokeLinecap="round">
            <path d="M72 91 L66 88 M72 98 L65 99 M128 91 L134 88 M128 98 L135 99" />
          </g>
        </>
      ) : (
        <>
          <Limb d="M80 80 Q60 90 82 97" />
          <Hand p={p} x={85} y={97} />
          <Limb d="M120 80 Q140 90 118 97" />
          <Hand p={p} x={115} y={97} />
        </>
      )}
    </>
  );
}

/** 좌우를 뒤집어 그리는 연주자 */
const MIRRORED: BandInstrumentId[] = ['elec', 'elecBass'];

export function BandFigureArt({ id, pose }: { id: BandInstrumentId; pose: BandPose }) {
  const p = 'b' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const shown: BandPose = BAND_VALID[id].includes(pose) ? pose : 'idle';
  let art: ReactNode;
  switch (id) {
    case 'vocal': art = <Vocal p={p} pose={shown} />; break;
    case 'backVocal': art = <BackVocal p={p} pose={shown} />; break;
    case 'drums': art = <Drums p={p} pose={shown} />; break;
    case 'elec': art = <Elec p={p} pose={shown} />; break;
    case 'elecBass': art = <ElecBass p={p} pose={shown} />; break;
    case 'keyboard': art = <Keyboard p={p} pose={shown} />; break;
  }
  return (
    <g data-band={id} data-band-pose={shown}>
      <Defs p={p} />
      {/* 기타·일렉 베이스는 좌우를 뒤집어 그린다(그림만 뒤집히고 글자는 이 안에 없다). 그림자·자세는 그대로 */}
      {MIRRORED.includes(id) ? <g data-mirror="" transform="translate(200 0) scale(-1 1)">{art}</g> : art}
    </g>
  );
}
