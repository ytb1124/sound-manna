// 곡을 불러오는 중 화면. 곡 하나의 스템 파일을 받는 진행(바이트)을 눈금 있는 막대로 보여 준다.
// 막대 길이 + 숫자(%) + 글자 상태를 함께 쓴다(색만으로 알리지 않음).
import type { LoadProgress } from '../../audio/engine';
import { ko, tx } from '../../i18n';
import './songLoading.css';

const TICKS = [0, 25, 50, 75, 100];

export function SongLoading({ title, progress, error, onRetry }: { title: string; progress: LoadProgress | null; error: string | null; onRetry: () => void }) {
  const decoding = progress?.phase === 'decode';
  const pct = progress?.pct ?? 0;
  const status = error
    ? error
    : decoding
      ? tx(ko`소리를 준비하는 중 (${progress!.done} / ${progress!.total})`, `Getting the sound ready (${progress!.done} of ${progress!.total})`)
      : tx(ko`불러오는 중 ${pct}%`, `Loading ${pct}%`);
  return (
    <section className="card song-loading stack" aria-label={tx('곡 불러오기', 'Loading the song')} aria-busy={!error}>
      <p className="song-loading-title">{title}</p>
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
          <button type="button" className="btn btn-primary" onClick={onRetry}>{tx('다시 시도', 'Try again')}</button>
        </div>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>{tx('악기별 소리 파일을 받고 있어요. 다 받으면 바로 들을 수 있어요.', 'We are downloading the sound file for each instrument. You can listen as soon as it finishes.')}</p>
      )}
    </section>
  );
}
