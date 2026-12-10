// 소리 켜기 관문. AudioContext는 사용자 탭 안에서만 만들 수 있으므로(구성안 7.5절 (1))
// 소리가 필요한 화면은 이 컴포넌트로 감싼다. 이미 켜져 있으면 children을 그대로 보여 준다.
import { useState, type ReactNode } from 'react';
import { engine, useEngineState } from '../audio/useEngine';
import { Icon } from './ui/Icon';
import { tx } from '../i18n';
import { InAppNotice } from './InAppNotice';

export function SoundOnButton({
  onDone, label = tx('소리 켜기', 'Turn on sound'), showHint = true, endIcon,
}: { onDone?: () => void; label?: string; showHint?: boolean; endIcon?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="stack" style={{ alignItems: 'center' }}>
      <button
        type="button"
        className="btn btn-primary btn-lg"
        style={{ minWidth: 200 }}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const ok = await engine.unlock();
          setBusy(false);
          setFailed(!ok);
          if (ok) onDone?.();
        }}
      >
        {!endIcon && <Icon name="speaker" size={22} />}
        {busy ? tx('켜는 중…', 'Turning on…') : label}
        {endIcon}
      </button>
      {showHint && (
        <p className="small muted" style={{ textAlign: 'center' }}>
          {tx('아이폰이라면 무음 모드를 꺼 주세요.', 'On an iPhone, please turn off silent mode.')}
        </p>
      )}
      {failed && (
        <p role="alert" style={{ color: 'var(--error)', fontWeight: 600 }}>
          {tx('소리를 켜지 못했어요. 한 번 더 눌러 주세요.', 'Could not turn on the sound. Please press again.')}
        </p>
      )}
    </div>
  );
}

export function SoundGate({ children }: { children: ReactNode }) {
  const st = useEngineState();
  if (st.unlocked) return <>{children}</>;
  return (
    <main className="page page-narrow">
      <div className="card stack-lg" style={{ alignItems: 'center', textAlign: 'center', marginTop: 32 }}>
        <h2>{tx('먼저 소리를 켜 주세요', 'Please turn on the sound first')}</h2>
        <p>{tx('브라우저에서는 버튼을 한 번 눌러야 소리가 나요.', 'In a browser, you need to press a button once to hear sound.')}</p>
        <SoundOnButton />
        <InAppNotice />
      </div>
    </main>
  );
}

/** 화면이 다시 보였는데 오디오가 멈춰 있으면 띄우는 재개 버튼(7.5절 (1)) */
export function ResumeBanner() {
  const st = useEngineState();
  if (!st.unlocked || st.ctxState === 'running' || st.ctxState === 'none') return null;
  return (
    <div className="resume-banner" role="status">
      <span>{tx('소리가 멈췄어요.', 'The sound stopped.')}</span>
      <button type="button" className="btn btn-sm" style={{ background: '#faf8f4', color: '#1b1b1a' }} onClick={() => void engine.unlock()}>
        <Icon name="speaker" size={18} /> {tx('다시 켜기', 'Turn on again')}
      </button>
    </div>
  );
}
