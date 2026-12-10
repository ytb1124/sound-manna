import { Link, useNavigate } from 'react-router-dom';
import { SoundOnButton } from '../components/SoundGate';
import { Icon } from '../components/ui/Icon';
import { InstrumentFigure } from '../components/instruments/InstrumentCard';
import { useEngineState } from '../audio/useEngine';
import { useProfile } from '../store/profile';
import { useProbeState } from '../store/probe';
import { INSTRUMENTS } from '../types';
import { tx } from '../i18n';
import './calibrate/calibrate.css';
import './start.css';

// 처음에는 소리 맞추기로, 이미 맞춘 뒤에는 합주실로 바로 들어간다.
export default function Start() {
  const st = useEngineState();
  const profile = useProfile();
  const probe = useProbeState();
  const nav = useNavigate();
  const start = () => nav(profile.calibrated ? '/room/hbd' : '/calibrate');
  const startLabel = tx('시작하기', 'Start');

  // 진행 순서에서 지금 단계(0: 소리 맞추기, 1: 합주실, 2: 잠깐 질문, 3: 나의 청취 포인트)
  const now = !profile.calibrated ? 0 : probe.completedSets.length > 0 ? 3 : 1;
  // 줄바꿈(\n)은 그대로 보이게 한다(start-lines: white-space: pre-line).
  const songIntro = tx(
    '만나 합주실에서 세 곡을 골라 들어 보세요.\n「생일 축하합니다」 · 「네모의 꿈」 · 「Toward the Morning」',
    'Pick any of three songs in the Manna Ensemble Room.\n“Happy Birthday to You” · “Nemo’s Dream” · “Toward the Morning”',
  ).replace(/「[^」]*」|“[^”]*”/g, (m) => m.replace(/ /g, '\u00a0')); // 곡 제목 안에서는 줄을 바꾸지 않는다
  const steps = [
    tx('1. 소리 맞추기', '1. Sound setup'),
    tx('2. 만나 합주실', '2. Manna Ensemble Room'),
    tx('3. 잠깐 질문에 답하기', '3. Answer a few quick questions'),
    tx('4. 나의 청취 포인트 보기', '4. See My Listening Points'),
  ];

  const cta = st.unlocked ? (
    <button type="button" className="btn btn-primary btn-lg" onClick={start}>
      {startLabel} <Icon name="chevronRight" />
    </button>
  ) : (
    <SoundOnButton label={startLabel} onDone={start} endIcon={<Icon name="chevronRight" />} showHint={false} />
  );

  return (
    <main className="page start-page">
      <div className="start-hero">
        <header className="start-intro stack">
          <h1 className="start-title">{tx('소리와 만나', 'Sound Manna')}</h1>
          <p className="lead start-lines">
            {tx(
              '음악을 잘 듣는지 테스트하는 곳이 아니라,\n나만의 청취 포인트를\n함께 찾아보는 곳이에요.',
              "This isn't a test of how well you hear music.\nIt's a place to find\nyour own listening points together.",
            )}
          </p>
          <p className="start-song start-lines">{songIntro}</p>
          {/* 좁은 화면에서는 첫 화면에서 바로 누를 수 있게 소개 바로 아래에 둔다(넓은 화면에서는 숨김) */}
          <div className="start-cta start-cta-narrow">{cta}</div>
        </header>

        <div className="start-stage" aria-hidden="true">
          <div className="start-stage-floor" />
          <div className="start-stage-curtain is-l" />
          <div className="start-stage-curtain is-r" />
          <div className="start-stage-valance" />
          <div className="start-stage-band">
            {INSTRUMENTS.map((id) => (
              <span key={id} className="start-stage-player">
                <InstrumentFigure id={id} on />
              </span>
            ))}
          </div>
          <div className="start-stage-lip" />
        </div>
      </div>

      <section className="start-flow stack" aria-labelledby="flow-h">
        <h2 id="flow-h">{tx('이렇게 진행해요', 'How it works')}</h2>
        <ol className="cal-flow start-steps">
          {steps.map((s, i) => (
            <li key={s} className={i < now ? 'is-done' : i === now ? 'is-now' : undefined} aria-current={i === now ? 'step' : undefined}>
              {i < now && <Icon name="check" size={18} />}
              {s}
            </li>
          ))}
        </ol>
        <p style={{ margin: 0 }}>{tx('모두 해서 15–20분쯤 걸려요.', 'It takes about 15–20 minutes in total.')}</p>
        <div className="start-actions">
          <div className="start-cta start-cta-wide">{cta}</div>
          <Link to="/about" className="btn btn-ghost btn-sm start-about">
            {tx('이 앱에 대해 더 알아보기', 'Learn more about this app')}
          </Link>
        </div>
      </section>
    </main>
  );
}
