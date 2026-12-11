import { probeSongTitle } from '../../audio/probeAudio';
import type { ProbeSet } from '../../types';
import { InAppNotice } from '../../components/InAppNotice';
import { ko, tx } from '../../i18n';
import './probe.css';

// 안내 문장은 문장마다 한 문단. 낱말과 묶어 읽는 말 중간에서는 줄을 바꾸지 않는다
const glue = (s: string) => s.replace(/시작 소리|청취 포인트|note starts|listening points?/gi, (m) => m.replace(/ /g, ' '));

export default function ProbeIntro({ set, total, onDone }: { set: ProbeSet; total: number; onDone: () => void }) {
  const about = [
    tx('나만의 청취 포인트에는 보통 시작 소리, 밝기, 높낮이, 리듬 같은 것이 있어요.', 'Listening points usually include note starts, brightness, pitch and rhythm.'),
    tx('지금은 그중 하나인 "밝기"가 나의 청취 포인트인지 알아볼 수 있어요.', 'For now you can check whether one of them, brightness, is a listening point of yours.'),
    tx('나머지는 추후 업데이트할 예정이에요.', 'The others are planned for a later update.'),
  ];
  return (
    <main className="page page-narrow probe-page">
      <div className="stack-lg">
        <h1 style={{ margin: 0, fontSize: 24 }}>{tx('시작하기 전에', 'Before you start')}</h1>
        <div className="card card-soft probe-about">
          {about.map((s) => (
            <p key={s}>{glue(s)}</p>
          ))}
        </div>
        <p className="lead probe-lines">
          {tx(
            ko`어떤 소리 변화가 내 귀에 잘 잡히는지 알아보는 ${total}문항이에요. 정답은 없어요.`,
            `${total} questions to find out which sound changes your ears pick up well. There are no right answers.`,
          )}
        </p>
        <p className="probe-lines" style={{ fontWeight: 600 }}>
          {tx(ko`곡 3개를 세 세트로 나눴어요. 지금은 세트 ${set}/3, 「${probeSongTitle(set)}」이에요.`, `Three songs in three sets. This is Set ${set} of 3, "${probeSongTitle(set)}".`).replace(
            /「[^」]*」/g,
            (m) => `${m.replace(/ /g, '\u00a0')}\u2060`, // 제목과 뒤 조사 사이에서 줄을 바꾸지 않는다
          )}
        </p>
        <InAppNotice />
        <div className="probe-actions">
          <button type="button" className="btn btn-lg btn-primary" onClick={onDone}>
            {tx('질문 시작하기', 'Start the questions')}
          </button>
        </div>
      </div>
    </main>
  );
}
