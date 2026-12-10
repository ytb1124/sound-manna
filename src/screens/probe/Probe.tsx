import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { engine } from '../../audio/engine';
import { probeSongTitle } from '../../audio/probeAudio';
import { buildSet } from '../../config/probes';
import { ko, tx } from '../../i18n';
import { addReflection, completeSet, markPracticed, probeStore } from '../../store/probe';
import type { CueId, ProbeItem, ProbeSet } from '../../types';
import ProbeA from './ProbeA';
import ProbeB from './ProbeB';
import ProbeIntro from './ProbeIntro';
import Reflection from './Reflection';
import { clearSession, loadSession, makeRand, saveSession, type ProbeSession } from './probeShared';

function createSession(set: ProbeSet): ProbeSession {
  const avoid: CueId[] = probeStore
    .get()
    .responses.flatMap((r) => (r.set !== set && r.kind === 'A' && r.isRepeat && r.cue !== 'ref' ? [r.cue] : []));
  const items = buildSet(set, avoid);
  const rand: ProbeSession['rand'] = {};
  items.forEach((it) => (rand[it.id] = makeRand()));
  return { set, items, rand, practiceRand: makeRand(), index: 0, stage: 'intro' };
}

export default function Probe() {
  const { set: param } = useParams();
  const set: ProbeSet = param === 'set3' ? 3 : param === 'set2' ? 2 : 1;
  const following = set < 3 ? ((set + 1) as ProbeSet) : null;
  const nav = useNavigate();
  const [session, setSession] = useState<ProbeSession>(() => loadSession(set) ?? createSession(set));
  const [confirmExit, setConfirmExit] = useState(false);

  // 라우트의 세트가 바뀌면 새로 시작
  useEffect(() => {
    if (session.set !== set) setSession(loadSession(set) ?? createSession(set));
  }, [set, session.set]);
  useEffect(() => {
    if (session.stage !== 'done') saveSession(session);
  }, [session]);
  useEffect(() => () => engine.stopClip(), []);

  const patch = (p: Partial<ProbeSession>) => setSession((s) => ({ ...s, ...p }));
  const total = session.items.length;
  const intro = session.stage === 'intro';
  const afterIntro = () => patch({ stage: probeStore.get().practiced ? 'items' : 'practice' });

  const practiceItem = useMemo<ProbeItem>(() => ({ kind: 'A', id: 'practice', cue: 'bright' }), []);

  const next = () => {
    if (session.index + 1 >= total) patch({ stage: 'reflect' });
    else patch({ index: session.index + 1 });
  };

  const exit = (
    <div className="probe-exit">
      {confirmExit ? (
        <>
          <span>{tx('여기서 그만할까요? 지금까지 한 답은 저장돼 있어요.', 'Stop here? Your answers so far are saved.')}</span>
          <button type="button" className="btn btn-sm" onClick={() => setConfirmExit(false)}>{tx('계속할게요', 'Keep going')}</button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              engine.stopClip();
              nav('/room/hbd');
            }}
          >
            {tx('그만하고 나가기', 'Stop and leave')}
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmExit(true)}>{tx('그만하고 나가기', 'Stop and leave')}</button>
      )}
    </div>
  );

  if (session.stage === 'done') {
    return (
      <main className="page page-narrow probe-page">
        <div className="stack-lg">
          <h1 style={{ margin: 0, fontSize: 24 }}>{tx(ko`세트 ${set}까지 마쳤어요`, `You finished Set ${set}`)}</h1>
          <p className="lead" style={{ margin: 0 }}>
            {tx('수고하셨어요. 어떤 소리를 바꿨는지는 [나의 청취 포인트]에서 알려 드려요.', 'Thank you. You can see which sounds we changed in [My Listening Points].')}
          </p>
          <div className="stack">
            <Link to="/report" className="btn btn-lg btn-primary">{tx('나의 청취 포인트 보기', 'See My Listening Points')}</Link>
            <Link to="/room/hbd" className="btn btn-lg">{tx('합주실로', 'Go to the Ensemble Room')}</Link>
          </div>
          {following && (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small" style={{ margin: 0 }}>{tx(ko`다음 세트(${following})의 곡은 「${probeSongTitle(following)}」이에요. 지금 꼭 하지 않아도 돼요.`, `Set ${following} uses "${probeSongTitle(following)}". You don't have to do it right now.`)}</p>
              <div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    clearSession(following);
                    nav(`/probe/set${following}`);
                  }}
                >
                  {tx(ko`세트 ${following} 해 보기`, `Try Set ${following}`)}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  if (intro) {
    return (
      <>
        <ProbeIntro key={set} set={set} total={total} onDone={afterIntro} />
      </>
    );
  }

  const item = session.items[session.index];
  return (
    <main className="page page-narrow probe-page">
      <div className="stack-lg">
        {exit}
        {session.stage === 'practice' && (
          <ProbeA
            key="practice"
            set={set}
            item={practiceItem as Extract<ProbeItem, { kind: 'A' }>}
            rand={session.practiceRand}
            index={0}
            total={1}
            practice
            onNext={() => {
              markPracticed();
              patch({ stage: 'items' });
            }}
          />
        )}
        {session.stage === 'items' && item && item.kind === 'A' && (
          <ProbeA key={item.id} set={set} item={item} rand={session.rand[item.id]} index={session.index} total={total} onNext={next} />
        )}
        {session.stage === 'items' && item && item.kind === 'B' && (
          <ProbeB key={item.id} set={set} item={item} rand={session.rand[item.id]} index={session.index} total={total} onNext={next} />
        )}
        {session.stage === 'reflect' && (
          <Reflection
            onSubmit={(chips, text) => {
              addReflection({ set, chips, text, revised: null, at: new Date().toISOString() });
              completeSet(set);
              clearSession(set);
              patch({ stage: 'done' });
            }}
          />
        )}
      </div>
    </main>
  );
}
