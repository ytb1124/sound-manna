import { useEffect, useState } from 'react';
import { SoundOnButton } from '../../components/SoundGate';
import { Icon } from '../../components/ui/Icon';
import { engine, useEngineState } from '../../audio/useEngine';
import { baseClip, getProbeClip, probeSongTitle, type ClipId } from '../../audio/probeAudio';
import { ko, tx } from '../../i18n';
import { FEEL_WORD, summarizeCueLine, type CueSummary } from '../../store/reportRules';

/** 한 단서의 원본 vs 편집본 A/B 다시 듣기. 세트를 끝내기 전에는 어느 쪽이 바뀐 소리인지 알려 주지 않는다 */
function Replay({ cue, revealed }: { cue: CueSummary; revealed: boolean }) {
  const st = useEngineState();
  const [busy, setBusy] = useState<string | null>(null);
  // 공개 전에는 단서마다 정해진 순서로 "소리 1/2"만 보여 준다
  const swap = !revealed && (cue.id.charCodeAt(0) + cue.id.length) % 2 === 0;
  const parts: { which: 'orig' | 'edit'; clip: ClipId; label: string }[] = [
    { which: 'orig', clip: baseClip(cue.aCue), label: revealed ? tx('원본 듣기', 'Play original') : '' },
    { which: 'edit', clip: cue.aCue, label: revealed ? tx('바꾼 소리 듣기', 'Play changed sound') : '' },
  ];
  const ordered = swap ? [parts[1], parts[0]] : parts;

  useEffect(
    () => () => {
      if (engine.store.get().clip?.startsWith('rep_')) engine.stopClip();
    },
    [],
  );

  if (!st.unlocked) return <SoundOnButton label={tx('소리 켜고 들어 보기', 'Turn on sound and listen')} />;

  const play = async (p: (typeof parts)[number]) => {
    const id = `rep_${cue.id}_${p.which}`;
    if (st.clip === id) {
      engine.stopClip();
      return;
    }
    if (!engine.ctx) return;
    setBusy(id);
    try {
      const buf = await getProbeClip(engine.ctx, p.clip, cue.replaySet);
      engine.playClip(buf, id);
    } catch {
      /* 소리를 만들지 못하면 조용히 넘어간다(눌러도 아무 일이 없을 뿐) */
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="row" role="group" aria-label={tx(ko`${cue.label} 다시 들어 보기`, `Listen again: ${cue.label}`)}>
      {ordered.map((p, i) => {
        const id = `rep_${cue.id}_${p.which}`;
        const playing = st.clip === id;
        const text = revealed ? p.label : tx(ko`소리 ${i + 1} 듣기`, `Play sound ${i + 1}`);
        return (
          <button key={id} type="button" className="btn" aria-pressed={playing} disabled={busy === id} onClick={() => void play(p)}>
            <Icon name={playing ? 'pause' : 'play'} size={20} />
            {busy === id ? tx('준비 중…', 'Getting ready…') : playing ? tx(ko`${text} (멈추기)`, `${text} (stop)`) : text}
          </button>
        );
      })}
    </div>
  );
}

export function CueCard({
  cue,
  revealed,
  refCaution,
  openRequest,
}: {
  cue: CueSummary;
  revealed: boolean;
  refCaution: boolean;
  /** "다음에 해 볼 것"에서 이 카드를 열어 달라는 요청 */
  openRequest: { id: string; n: number } | null;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(false);
  useEffect(() => {
    if (openRequest && openRequest.id === cue.id) {
      setOpen(true);
      setDetail(true);
    }
  }, [openRequest, cue.id]);
  const { feel, pick, say } = cue;
  const headingId = `rep-cue-${cue.id}`;
  const line = summarizeCueLine(cue);
  const showFeel = cue.aAvailable ? feel.level !== null : true;
  const showSay = say.chipCount > 0 || say.notes.length > 0;
  return (
    <section className="card card-soft stack" aria-labelledby={headingId} id={headingId + '-card'} tabIndex={-1}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <h3 id={headingId}>{cue.label}</h3>
        <div className="rep-tags">
          {feel.shaky && <span className="tag">{tx('아직 흔들려요', 'Not steady yet')}</span>}
          {feel.once && <span className="tag">{tx('한 번만 들었어요', 'Heard only once')}</span>}
        </div>
      </div>
      {cue.instrument && <p className="small muted">{tx('관련 악기', 'Related instrument')}: {cue.instrument}</p>}

      {line ? <p className="rep-word">{line}</p> : <p className="muted">{tx('세트 1을 마치면 채워져요', 'This fills in after you finish Set 1')}</p>}

      {cue.bySet.length > 0 && (
        <ul className="rep-list small">
          {cue.bySet.map((x) => (
            <li key={x.set}>
              <strong>{probeSongTitle(x.set)}</strong>: {FEEL_WORD[x.level]}
            </li>
          ))}
        </ul>
      )}

      {line && (
        <details className="rep-details" open={detail} onToggle={(e) => setDetail(e.currentTarget.open)}>
          <summary>{tx('자세히 보기', 'See details')}</summary>
          <div className="rep-cols" style={{ marginTop: 8 }}>
            {showFeel && (
              <div className="rep-col">
                <h4>{tx('차이가 들렸나요', 'Could you hear a difference?')}</h4>
                {!cue.aAvailable ? (
                  <p className="muted">{tx('이 질문은 지금 준비 중이에요', 'This question is being prepared')}</p>
                ) : (
                  feel.level && (
                    <>
                      <p className="rep-word">{FEEL_WORD[feel.level]}</p>
                      <p className="small muted">{tx(ko`${feel.n}번 표시했어요`, feel.n === 1 ? 'You rated it once' : `You rated it ${feel.n} times`)}</p>
                      {refCaution && <p className="small">{tx('차이가 없을 때도 다르다고 느끼는 편이에요. 값을 조심해서 보세요.', 'You tend to feel a difference even when there is none. Read these values with care.')}</p>}
                    </>
                  )
                )}
              </div>
            )}
            {pick.appeared > 0 && (
              <div className="rep-col">
                <h4>{tx('더 잘 들린 것', 'What sounded clearer')}</h4>
                <p className="rep-word">{tx(ko`${pick.appeared}번 중 ${pick.chosen}번`, `${pick.chosen} of ${pick.appeared} times`)}</p>
                <p className="small">{tx('"더 또렷해요"로 골랐어요', 'you picked it as clearer')}</p>
                {pick.chosen > 0 && (
                  <p className="small">
                    {pick.sure > 0 && <span className="rep-strong">{tx(ko`확실해요 ${pick.sure}번`, `Sure: ${pick.sure}`)} </span>}
                    {pick.some > 0 && <span>{tx(ko`조금 ${pick.some}번`, `Somewhat: ${pick.some}`)} </span>}
                    {pick.unsure > 0 && <span className="rep-faint">{tx(ko`잘 모르겠어요 ${pick.unsure}번`, `Not sure: ${pick.unsure}`)}</span>}
                  </p>
                )}
                {pick.differentGood > 0 && <p className="small">{tx('더 또렷한 쪽과 더 좋은 쪽이 달랐어요', 'The clearer one and the one you liked better were different')}</p>}
              </div>
            )}
            {showSay && (
              <div className="rep-col">
                <h4>{tx('내가 선택한 것', 'What you chose')}</h4>
                {say.chipCount > 0 && <p className="rep-word">{tx(ko`${say.chipCount}번 골랐어요`, say.chipCount === 1 ? 'Picked once' : `Picked ${say.chipCount} times`)}</p>}
                {say.notes.slice(0, 2).map((n, i) => (
                  <p key={i} className="rep-quote small">"{n}"</p>
                ))}
              </div>
            )}
          </div>
        </details>
      )}

      {cue.aAvailable && (
        <div className="stack" style={{ gap: 8 }}>
          <div>
            <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <Icon name="headphones" size={20} /> {tx('다시 들어 보기', 'Listen again')}
            </button>
          </div>
          {open && (
            <>
              <p className="small muted" style={{ margin: 0 }}>{tx(ko`「${probeSongTitle(cue.replaySet)}」의 소리예요`, `These sounds are from "${probeSongTitle(cue.replaySet)}"`)}</p>
              <Replay cue={cue} revealed={revealed} />
            </>
          )}
        </div>
      )}
    </section>
  );
}
