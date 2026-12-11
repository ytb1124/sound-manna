import { useEffect, useRef, useState } from 'react';
import { engine } from '../../audio/engine';
import { getProbeClip, probeSongTitle, type ClipId } from '../../audio/probeAudio';
import type { ProbeSet } from '../../types';
import { AVAILABLE_A_CUES } from '../../config/probes';
import { Icon } from '../../components/ui/Icon';
import { InAppNotice } from '../../components/InAppNotice';
import { ko, tx } from '../../i18n';
import { logEvent } from '../../store/log';
import { asProbeAudioError } from '../../audio/probeAudio';
import './probe.css';

const ORDER: ClipId[] = ['orig', ...AVAILABLE_A_CUES];

export default function ProbeIntro({ set, total, onDone }: { set: ProbeSet; total: number; onDone: () => void }) {
  const [pos, setPos] = useState<number | null>(null); // 지금 몇 번째(0~4), null = 재생 안 함
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);

  useEffect(
    () => () => {
      run.current++;
      engine.stopClip();
    },
    [],
  );

  const start = async () => {
    const my = ++run.current;
    const ctx = engine.ctx;
    if (!ctx) return;
    setFinished(false);
    setFailed(false);
    setBusy(true);
    try {
      let bufs: AudioBuffer[];
      try {
        bufs = await Promise.all(ORDER.map((id) => getProbeClip(ctx, id, set)));
      } catch {
        await new Promise((r) => setTimeout(r, 700)); // 한 번 저절로 다시 해 본다
        bufs = await Promise.all(ORDER.map((id) => getProbeClip(ctx, id, set)));
      }
      if (run.current !== my) return;
      setBusy(false);
      const playAt = (i: number) => {
        if (run.current !== my) return;
        if (i >= ORDER.length) {
          setPos(null);
          setFinished(true);
          return;
        }
        setPos(i);
        engine.playClip(bufs[i], `intro-${i}`, { onEnded: () => playAt(i + 1) });
      };
      playAt(0);
    } catch (e) {
      const pe = asProbeAudioError(e);
      console.error('[probe] 소리 준비 실패(안내)', pe.reason, pe.message);
      logEvent({ type: 'probeAudioError', clip: 'intro', reason: pe.reason, message: pe.message.slice(0, 200), attempt: 2 });
      if (run.current === my) setFailed(true);
      setBusy(false);
    }
  };

  const playing = pos !== null;
  return (
    <main className="page page-narrow probe-page">
      <div className="stack-lg">
        <h1 style={{ margin: 0, fontSize: 24 }}>{tx('먼저 소리를 들어 볼게요', "First, let's listen to the sounds")}</h1>
        <p className="card card-soft" style={{ margin: 0, whiteSpace: 'pre-line' }}>
          {tx(
            '음악을 알아듣는 나만의 청취 포인트는 사람마다 달라요. 보통 음이 시작되는 방식, 소리의 밝기, 음의 높낮이, 리듬 같은 것이 있어요.\n지금은 이런 걸 알아볼 수 있어요.\n· 음이 "탁" 하고 시작하는 소리와 "스르르" 시작하는 소리가 다르게 들리는지\n· 쨍한 소리와 먹먹한 소리가 다르게 들리는지\n· 노래나 베이스처럼 한 부분을 키우면 더 잘 들리는지\n높낮이와 리듬은 추후 업데이트할 예정이에요.',
            "Everyone has their own listening points for following music. Common ones are how a note starts, brightness, pitch and rhythm.\nFor now we can check:\n· whether a sharp note start and a gentle one sound different to you\n· whether a bright sound and a muffled one sound different to you\n· whether boosting one part, like the singing or the bass, makes it easier to hear\nPitch and rhythm are planned for a later update.",
          )}
        </p>
        <p className="lead" style={{ margin: 0 }}>
          {tx(
            ko`어떤 소리 변화가 내 귀에 잘 잡히는지 알아보는 ${total}문항이에요. 정답은 없어요.`,
            `${total} questions to find out which sound changes your ears pick up well. There are no right answers.`,
          )}
        </p>
        <p style={{ margin: 0, fontWeight: 600 }}>
          {tx(ko`이번 세트(${set})는 「${probeSongTitle(set)}」의 한 부분을 들어요.`, `Set ${set} uses a short part of "${probeSongTitle(set)}".`)}
        </p>
        <p style={{ margin: 0 }}>
          {tx(ko`질문에 나올 소리 ${ORDER.length}개를 한 번씩 이어서 들려 드려요. 30초쯤 걸려요.`, `We'll play the ${ORDER.length} sounds from the questions, one after another. It takes about 30 seconds.`)}
        </p>
        <InAppNotice />
        <div className="card stack" aria-live="polite">
          {busy && <p style={{ margin: 0 }}>{tx('소리를 준비하고 있어요…', 'Getting the sounds ready…')}</p>}
          {playing && (
            <p style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
              <Icon name="speaker" /> {tx('소리', 'Sound')} {pos + 1}/{ORDER.length}
            </p>
          )}
          {failed && (
            <p role="alert" style={{ margin: 0, fontWeight: 600 }}>
              {tx('소리를 불러오지 못했어요. [다시 시도]를 눌러 보세요.', "We couldn't load the sounds. Please tap [Try again].")}
            </p>
          )}
          {!busy && !playing && !finished && !failed && <p style={{ margin: 0 }}>{tx('준비되면 눌러 주세요.', "Tap when you're ready.")}</p>}
          {finished && <p style={{ margin: 0 }}>{tx('모두 들었어요. 다시 들어도 되고, 바로 시작해도 돼요.', 'You heard them all. You can listen again or start now.')}</p>}
          <div className="probe-actions">
            {!playing && (
              <button type="button" className="btn btn-lg" disabled={busy} onClick={start}>
                <Icon name="play" /> {failed ? tx('다시 시도', 'Try again') : finished ? tx('다시 듣기', 'Listen again') : tx('이어서 듣기', 'Play all')}
              </button>
            )}
            {playing && (
              <button
                type="button"
                className="btn btn-lg"
                onClick={() => {
                  run.current++;
                  engine.stopClip();
                  setPos(null);
                }}
              >
                {tx('멈추기', 'Stop')}
              </button>
            )}
          </div>
        </div>
        <div className="probe-actions">
          <button type="button" className={`btn btn-lg ${finished ? 'btn-primary' : ''}`} onClick={onDone}>
            {finished ? tx('질문 시작하기', 'Start the questions') : tx('건너뛰기', 'Skip')}
          </button>
        </div>
      </div>
    </main>
  );
}
