// 곡을 불러오는 중 팝업. 곡 하나의 스템 파일을 받는 진행(바이트)을 눈금 있는 막대로 보여 준다.
// 막대 길이 + 숫자(%) + 글자 상태를 함께 쓴다(색만으로 알리지 않음).
// 별도 화면이 아니라 안내 팝업(ListenFirst) 안에 들어가거나, 안내가 없을 때는 같은 모양의 팝업(SongLoadingModal)으로 뜬다.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { LoadProgress } from '../../audio/engine';
import { ko, tx } from '../../i18n';
import './songLoading.css';

const TICKS = [0, 25, 50, 75, 100];

export interface SongLoadingInfo {
  title: string;
  progress: LoadProgress | null;
  error: string | null;
  onRetry: () => void;
}

/** 팝업 안에 들어가는 내용(곡 이름 · 진행 글자 · 눈금 막대 · 다시 시도) */
export function SongLoadingBody({ title, progress, error, onRetry }: SongLoadingInfo) {
  const decoding = progress?.phase === 'decode';
  const pct = progress?.pct ?? 0;
  const status = error
    ? error
    : decoding
      ? tx(ko`소리를 준비하는 중 (${progress!.done} / ${progress!.total})`, `Getting the sound ready (${progress!.done} of ${progress!.total})`)
      : tx(ko`불러오는 중 ${pct}%`, `Loading ${pct}%`);
  return (
    <div className="song-loading stack" aria-busy={!error}>
      <h2 id="lf-title" className="song-loading-title">{title}</h2>
      <p className="song-loading-status" role={error ? 'alert' : 'status'} aria-live="polite">{status}</p>
      <div
        className={'song-gauge' + (decoding ? ' is-decoding' : '') + (error ? ' is-error' : '')}
        role="progressbar"
        aria-label={tx('곡 불러오기 진행', 'Song loading progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={decoding ? tx('소리를 준비하는 중', 'Getting the sound ready') : tx(ko`${pct}퍼센트`, `${pct} percent`)}
      >
        <div className="song-gauge-track">
          <div className="song-gauge-fill" style={{ width: `${pct}%` }} />
        </div>
        {/* 눈금: 막대 아래 자. 5%마다 한 칸, 25%마다 긴 눈금 */}
        {Array.from({ length: 21 }, (_, i) => (
          <span key={i} className={'song-gauge-tick' + (i % 5 === 0 ? ' is-major' : '')} style={{ left: `${i * 5}%` }} aria-hidden="true" />
        ))}
      </div>
      <div className="song-gauge-scale" aria-hidden="true">
        {TICKS.map((t) => (
          <span key={t} style={{ left: `${t}%` }}>{t}</span>
        ))}
      </div>
      {error ? (
        <div className="row">
          <button type="button" className="btn btn-primary" autoFocus onClick={onRetry}>{tx('다시 시도', 'Try again')}</button>
        </div>
      ) : (
        <p id="lf-load-desc" className="small muted" style={{ margin: 0 }}>{tx('악기별 소리 파일을 받고 있어요. 다 받으면 바로 들을 수 있어요.', 'We are downloading the sound file for each instrument. You can listen as soon as it finishes.')}</p>
      )}
    </div>
  );
}

/** 안내 팝업이 없는 경우(이미 안내를 마친 곡): 같은 모양의 팝업으로 불러오는 진행만 보여 주고, 다 받으면 닫힌다 */
export function SongLoadingModal(info: SongLoadingInfo) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return createPortal(
    <div className="lf-backdrop">
      <div ref={ref} tabIndex={-1} className="lf-modal card" role="dialog" aria-modal="true" aria-labelledby="lf-title" aria-describedby="lf-load-desc">
        <SongLoadingBody {...info} />
      </div>
    </div>,
    document.body,
  );
}
