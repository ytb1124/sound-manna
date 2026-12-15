import { useRef, useState } from 'react';
import { engine } from '../../audio/engine';
import { type ClipId } from '../../audio/probeAudio';
import { Chip } from '../../components/ui/controls';
import { Icon } from '../../components/ui/Icon';
import { CHIPS } from '../../config/probes';
import { tx } from '../../i18n';
import { addProbeResponse } from '../../store/probe';
import type { ChipId, ProbeItem, ProbeSet } from '../../types';
import { ClipFailure, ListenButton, ProgressBar, useProbeClips, type ItemRand } from './probeShared';

type ItemA = Extract<ProbeItem, { kind: 'A' }>;

/** 5단계 차이 평정. 값은 예전 0–100 슬라이더와 같은 칸에 저장한다(reportRules의 기준값이 그대로 맞는다) */
const SCALE: { value: number; label: string }[] = [
  { value: 0, get label() { return tx('똑같아요', 'The same'); } },
  { value: 25, get label() { return tx('조금 달라요', 'A little different'); } },
  { value: 50, get label() { return tx('꽤 달라요', 'Quite different'); } },
  { value: 75, get label() { return tx('많이 달라요', 'Very different'); } },
  { value: 100, get label() { return tx('아주 달라요', 'Extremely different'); } },
];

export default function ProbeA({
  set,
  item,
  rand,
  index,
  total,
  practice,
  onNext,
}: {
  set: ProbeSet;
  item: ItemA;
  rand: ItemRand;
  index: number;
  total: number;
  practice?: boolean;
  onNext: () => void;
}) {
  const edited: ClipId = item.cue === 'ref' ? 'orig' : item.cue;
  const original = 'orig';
  const { bufs, error, retry } = useProbeClips([original, edited], set);
  const [listens, setListens] = useState({ A: 0, B: 0 });
  const [value, setValue] = useState<number | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [chips, setChips] = useState<ChipId[]>([]);
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const done = useRef(false);

  // 연습은 A=원본, B=바꾼 소리로 고정해 두 소리가 어떻게 다른지 바로 알 수 있게 한다
  const origIsA = practice || rand.origIsA;
  const clipFor = (side: 'A' | 'B'): ClipId => ((side === 'A') === origIsA ? original : edited);
  const listen = (side: 'A' | 'B') => {
    const b = bufs?.[clipFor(side)];
    if (!b) return;
    engine.playClip(b, `probe-${side}`);
    setListens((l) => ({ ...l, [side]: l[side] + 1 }));
  };

  const heard = listens.A + listens.B > 0;
  const canNext = heard && value !== null;
  const why = !heard
    ? tx('소리 A나 B를 한 번 들어 주세요.', 'Please listen to sound A or B once.')
    : value === null
      ? tx('얼마나 다른지 다섯 개 중 하나를 골라 주세요.', 'Please pick one of the five to say how different they are.')
      : '';

  const finish = (skip: boolean) => {
    if (done.current) return;
    done.current = true;
    engine.stopClip();
    const failed = skip && !!error && !bufs; // 소리를 준비하지 못해 넘어간 것(일부러 넘어간 것과 구분)
    if (!practice) {
      addProbeResponse({
        kind: 'A',
        set,
        itemId: item.id,
        cue: item.cue,
        isRepeat: !!item.repeatOf,
        origIsA: rand.origIsA,
        sliderStart: null,
        scale: '5pt',
        rating: skip ? null : value,
        ...(failed ? { failed: true } : {}),
        chips: skip ? [] : chips,
        otherText: skip || !chips.includes('other') ? '' : other.trim(),
        note: skip ? '' : note.trim(),
        listensA: listens.A,
        listensB: listens.B,
        at: new Date().toISOString(),
      });
    }
    onNext();
  };

  const toggle = (id: ChipId) => setChips((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <div className="stack-lg">
      <ProgressBar index={index} total={total} title={practice ? tx('연습', 'Practice') : undefined} />
      {practice && <p className="small" style={{ margin: 0 }}>{tx('연습이에요. 저장하지 않아요.', 'This is practice. Nothing is saved.')}</p>}
      <p style={{ margin: 0 }}>
        {tx(
          '두 소리를 원하는 만큼 들어 보세요. 정답은 없으니 느낀 만큼만 표시해 주세요.',
          'Listen to the two sounds as many times as you like. There are no right answers. Just mark what you feel.',
        )}
      </p>
      {error && <ClipFailure error={error} onRetry={retry} />}
      {!bufs && !error && <p style={{ margin: 0 }} role="status">{tx('소리를 준비하고 있어요…', 'Getting the sounds ready…')}</p>}
      <div className="probe-listen-row">
        <ListenButton label={tx('소리 A 듣기', 'Play sound A')} clipId="probe-A" disabled={!bufs} onPress={() => listen('A')} />
        <ListenButton label={tx('소리 B 듣기', 'Play sound B')} clipId="probe-B" disabled={!bufs} onPress={() => listen('B')} />
      </div>

      <div className="stack" style={{ gap: 8 }} role="group" aria-labelledby="probe-scale-l">
        <p className="probe-q" id="probe-scale-l">{tx('두 소리가 얼마나 달라요?', 'How different are the two sounds?')}</p>
        <div className="probe-scale">
          {SCALE.map((o) => (
            <button
              key={o.value}
              type="button"
              className={`btn${value === o.value ? ' is-selected' : ''}`}
              aria-pressed={value === o.value}
              onClick={() => setValue(o.value)}
            >
              <span className="row" style={{ gap: 6, justifyContent: 'center' }}>
                {value === o.value && <Icon name="check" size={18} />}
                {o.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        <div>
          <button type="button" className="btn" aria-expanded={showWhy} aria-controls="probe-why-box" onClick={() => setShowWhy((v) => !v)}>
            {tx('(선택) 무엇이 달랐는지 적기', '(Optional) Write what was different')}
          </button>
        </div>
        {showWhy && (
          <div className="stack" style={{ gap: 8 }} id="probe-why-box">
            <p className="probe-q" id="probe-chips-l">{tx('무엇이 다르게 느껴졌나요? (여러 개 골라도 돼요)', 'What felt different? (You can pick more than one)')}</p>
            <div className="probe-chips" role="group" aria-labelledby="probe-chips-l">
              {CHIPS.map((c) => (
                <Chip key={c.id} pressed={chips.includes(c.id)} onClick={() => toggle(c.id)}>
                  {c.label}
                </Chip>
              ))}
            </div>
            {chips.includes('other') && (
              <input className="input" aria-label={tx('기타: 어떤 점이 달랐나요', 'Other: what was different')} maxLength={60} value={other} onChange={(e) => setOther(e.target.value)} placeholder={tx('어떤 점이 달랐나요?', 'What was different?')} />
            )}
            <input className="input" aria-label={tx('한 줄로 적어 볼까요? (선택)', 'Want to write a line about it? (optional)')} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('예: 두 번째가 덜 톡 튀었어요', 'e.g., The second one was less punchy')} />
          </div>
        )}
      </div>

      <div className="stack probe-foot" style={{ gap: 8 }}>
        {!canNext && <p className="probe-why small" role="status" style={{ margin: 0 }}>{why}</p>}
        <div className="probe-actions">
          <button type="button" className="btn btn-lg btn-primary" disabled={!canNext} onClick={() => finish(false)}>{tx('다음', 'Next')}</button>
          <button type="button" className="btn btn-lg" onClick={() => finish(true)}>{tx('넘어가기', 'Skip')}</button>
        </div>
      </div>
    </div>
  );
}
