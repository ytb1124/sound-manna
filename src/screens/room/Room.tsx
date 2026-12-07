import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { engine, useEngineState } from '../../audio/useEngine';
import { InstrumentCard, VolumeStrip, volumeWord } from '../../components/instruments/InstrumentCard';
import { Lanes } from '../../components/viz/Lanes';
import { Explore } from '../../components/viz/Explore';
import { SyncCard } from '../../components/viz/SyncCard';
import { Segmented } from '../../components/ui/controls';
import { Icon } from '../../components/ui/Icon';
import { SONGS } from '../../config/songs';
import { logEvent } from '../../store/log';
import { effectiveInstGain, gainRange, updateProfile, useProfile } from '../../store/profile';
import { useProbeState } from '../../store/probe';
import {
  INSTRUMENTS, INSTRUMENT_LABEL,
  type InstrumentId, type MotionLevel, type RoomMode, type SongId, type ViewMode,
} from '../../types';
import { TransportBar } from './TransportBar';
import { AdvancedPanel } from './AdvancedPanel';
import { GuideCards } from './GuideCards';
import { BeatTap } from './BeatTap';
import { ListenFirst } from './ListenFirst';
import { ko, tx } from '../../i18n';
import './room.css';

// 세션(페이지를 연 동안) 기억
const openedSongs = new Set<SongId>();
let syncCardDismissed = false;
let recalibPending = false;

/** 처음 설정 단계 이름(보정 화면 순서와 같다) */
const calibSteps = () => [
  tx('듣기 환경', 'Your setup'),
  tx('편안한 크기', 'Comfortable volume'),
  tx('좌우', 'Left/right'),
  tx('소리 색', 'Tone'),
  tx('악기 섞기', 'Instrument mix'),
  tx('저음 도움', 'Bass help'),
];

const MOTIONS: { v: MotionLevel; label: string }[] = [
  { v: 'vivid', get label() { return tx('크게', 'Large'); } },
  { v: 'normal', get label() { return tx('보통', 'Medium'); } },
  { v: 'calm', get label() { return tx('작게', 'Small'); } },
];

export default function Room() {
  const params = useParams();
  const song: SongId = params.song === 'song2' ? 'song2' : 'hbd';
  return <RoomInner key={song} song={song} />;
}

function RoomInner({ song }: { song: SongId }) {
  const profile = useProfile();
  const st = useEngineState();
  const probe = useProbeState();
  const nav = useNavigate();
  const sections = engine.sections(song);

  const [mode, setMode] = useState<RoomMode>('solo');
  const [view, setViewState] = useState<ViewMode>(profile.viz.defaultView);
  const [listenFirst, setListenFirst] = useState(false);
  const [showSwitch, setShowSwitch] = useState(false);
  const [showCalib, setShowCalib] = useState(false);
  const [showRecalib, setShowRecalib] = useState(false);
  const [showSync, setShowSync] = useState(false);
  // 맞추기 카드는 소리를 멈추고 클릭음을 내므로, 먼저 묻고 사용자가 [맞추기]를 누를 때만 연다
  const [syncOpen, setSyncOpen] = useState(false);
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [blindNums, setBlindNums] = useState<Record<InstrumentId, number>>(() => Object.fromEntries(INSTRUMENTS.map((id, i) => [id, i + 1])) as Record<InstrumentId, number>);
  const [announcement, setAnnouncement] = useState<{ text: () => string } | null>(null);
  const announce = (text: () => string) => setAnnouncement({ text });

  // 마운트: 곡 불러오기, 듣기 우선 흐름, 곡 바꾼 뒤 카드
  useEffect(() => {
    void engine.loadSong(song);
    if (profile.viz.listenFirst && !openedSongs.has(song)) {
      setListenFirst(true);
      setViewState('off');
    }
    openedSongs.add(song);
    if (recalibPending) {
      recalibPending = false;
      setShowRecalib(true);
    }
    return () => {
      engine.pause();
      engine.stopAlternate();
      engine.setPreview(null);
      engine.setBypass(false);
      engine.setVocoder({ on: false });
      document.documentElement.style.removeProperty('--transport-h');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song]);

  // 재생 막대 높이만큼 본문 여백
  useEffect(() => {
    const el = document.querySelector('.room-transport');
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--transport-h', `${(el as HTMLElement).offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 스페이스 = 재생/일시정지
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const t = e.target as HTMLElement | null;
      if (t && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(t.tagName) || t.isContentEditable)) return;
      e.preventDefault();
      logEvent({ type: engine.state.playing ? 'pause' : 'play', songPos: engine.position(), song });
      engine.togglePlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [song]);

  const setView = useCallback((v: ViewMode, fromUser = true) => {
    setViewState(v);
    if (fromUser) logEvent({ type: 'view', value: v });
  }, []);

  // 처음 시각화를 켤 때 30초 맞춤 카드
  useEffect(() => {
    if (view !== 'off' && !syncCardDismissed && profile.sync.calibratedAt == null && profile.sync.method === 'auto') {
      setShowSync(true);
    }
  }, [view, profile.sync.calibratedAt, profile.sync.method]);

  const setMotion = (m: MotionLevel) => {
    updateProfile({ viz: { ...profile.viz, motion: m } });
    logEvent({ type: 'motion', value: m });
  };

  // ───────── 연주자 ─────────
  const press = (id: InstrumentId, asToggle: boolean) => {
    engine.stopAlternate();
    const pos = engine.position();
    if (asToggle) {
      const on = !st.on[id];
      engine.setOn(id, on);
      logEvent({ type: 'toggle', instrument: id, mode: 'toggle', songPos: pos, song, on });
      announce(() => `${INSTRUMENT_LABEL[id]} ${on ? tx('켜짐', 'on') : tx('꺼짐', 'off')}`);
    } else if (st.solo === id) {
      engine.allOn();
      logEvent({ type: 'unsolo', instrument: id, mode: 'solo', songPos: pos, song });
      announce(() => tx('모두 함께 들려요', 'All together'));
    } else {
      engine.solo(id);
      logEvent({ type: 'solo', instrument: id, mode: 'solo', songPos: pos, song });
      announce(() => tx(ko`${INSTRUMENT_LABEL[id]}만 들려요`, `Only ${INSTRUMENT_LABEL[id]} is playing`));
    }
  };
  const allTogether = () => {
    engine.allOn();
    if (st.solo) logEvent({ type: 'unsolo', instrument: st.solo, mode, songPos: engine.position(), song });
    announce(() => tx('모두 함께 들려요', 'All together'));
  };
  const soloFromCard = (id: InstrumentId) => {
    engine.stopAlternate();
    engine.solo(id);
    logEvent({ type: 'solo', instrument: id, mode, songPos: engine.position(), song });
    announce(() => tx(ko`${INSTRUMENT_LABEL[id]}만 들려요`, `Only ${INSTRUMENT_LABEL[id]} is playing`));
    if (!engine.state.playing) engine.play();
  };

  // 카드 아래 크기 조절: 바로 이 곡에 저장한다
  const gains = effectiveInstGain(profile, song);
  const range = gainRange(profile);
  const setGain = (id: InstrumentId, v: number) => {
    const from = gains[id];
    if (from === v) return;
    if (st.bypass) engine.setBypass(false); // 보정 없이 듣는 중이면 바꾼 크기가 안 들리므로 끈다
    updateProfile((p) => ({ songOverrides: { ...p.songOverrides, [song]: { instGainDb: { ...effectiveInstGain(p, song), [id]: v } } } }));
    logEvent({ type: 'gain', instrument: id, fromDb: from, toDb: v, song });
    announce(() => `${blind && !revealed ? tx(ko`악기 ${blindNums[id]}`, `Instrument ${blindNums[id]}`) : INSTRUMENT_LABEL[id]} ${volumeWord(v)}`);
  };

  const changeMode = (m: RoomMode) => {
    setMode(m);
    announce(() => m === 'solo' ? tx('골라 듣기: 누른 악기만 들려요', 'Solo: you hear only the instrument you press') : tx('빼고 듣기: 누른 악기를 끄거나 켜요', 'Mute: press an instrument to turn it off or on'));
  };

  const toggleBlind = (v: boolean) => {
    setBlind(v);
    setRevealed(false);
    if (v) {
      const nums = INSTRUMENTS.map((_, i) => i + 1).sort(() => Math.random() - 0.5);
      setBlindNums(Object.fromEntries(INSTRUMENTS.map((id, i) => [id, nums[i]])) as Record<InstrumentId, number>);
    }
  };

  // ───────── 구간(재생 막대) · 보기(레인 위) 컨트롤 ─────────
  const sectionControls = (
    <div className="room-pills" role="group" aria-label={tx('구간', 'Section')}>
        <span className="small" style={{ fontWeight: 600 }}>{tx('구간', 'Section')}</span>
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className="room-pill"
            aria-pressed={st.section?.id === s.id}
            title={SONGS[song].lines.find((l) => l.id === s.id)?.note}
            onClick={() => {
              const sel = st.section?.id === s.id ? null : s;
              engine.setSection(sel, st.repeat && !!sel);
              if (sel && st.repeat) logEvent({ type: 'loop', section: sel.id, song });
            }}
          >
            {s.label}
          </button>
        ))}
        <button type="button" className="room-pill" aria-pressed={st.section === null} onClick={() => engine.setSection(null, false)}>
          {tx('전체', 'Whole song')}
        </button>
        <button
          type="button"
          className="room-pill"
          aria-pressed={st.repeat}
          disabled={!st.section}
          onClick={() => {
            engine.setSection(st.section, !st.repeat);
            if (!st.repeat && st.section) logEvent({ type: 'loop', section: st.section.id, song });
          }}
        >
          <Icon name="repeat" size={18} />
          {tx('반복', 'Loop')}
        </button>
    </div>
  );
  const viewControls = (
    <div className="room-viewbar">
      <Segmented<ViewMode>
        label={tx('눈으로 보기', 'View')}
        value={view}
        onChange={(v) => setView(v)}
        options={[{ value: 'off', label: tx('끔', 'Off') }, { value: 'lanes', label: tx('악기별', 'Instruments') }, { value: 'explore', label: tx('자세히', 'Details') }]}
      />
      <Segmented<MotionLevel>
        label={tx('움직임 크기', 'Motion')}
        value={profile.viz.motion}
        onChange={setMotion}
        options={MOTIONS.map((m) => ({ value: m.v, label: m.label }))}
      />
    </div>
  );
  const line3Note = SONGS[song].lines.find((l) => l.id === 'line3')?.note;

  const changeSong = (id: SongId) => {
    setShowSwitch(false);
    if (id === song) return;
    recalibPending = true;
    nav(`/room/${id}`);
  };

  const sets = probe.completedSets;
  const probeTarget = !sets.includes(1) ? '/probe/set1' : !sets.includes(2) ? '/probe/set2' : '/report';

  return (
    <main className="page room-page">
      <div className="stack-lg">
        <header className="room-head">
          <button type="button" className="btn btn-sm" aria-expanded={showSwitch} onClick={() => setShowSwitch(!showSwitch)}>
            <Icon name="chevronLeft" size={18} />{tx('곡 바꾸기', 'Change song')}
          </button>
          <h1>{SONGS[song].title}</h1>
          {/* 듣는 방식(어떻게 누를지)과 모두 함께 듣기: 넓은 화면은 제목과 한 줄 */}
          <div className="room-mode-row">
            <Segmented<RoomMode>
              label={tx('듣는 방식', 'Listen')}
              value={mode}
              onChange={changeMode}
              options={[
                { value: 'solo', label: tx('골라 듣기', 'Solo'), icon: <Icon name="headphones" size={20} /> },
                { value: 'toggle', label: tx('빼고 듣기', 'Mute'), icon: <Icon name="speakerOff" size={20} /> },
              ]}
            />
            <button type="button" className="btn btn-primary room-all" onClick={allTogether}>
              <Icon name="music" size={20} />
              {tx('모두 함께 듣기', 'All together')}
            </button>
          </div>
          <button type="button" className="btn btn-sm" aria-expanded={showCalib} onClick={() => setShowCalib(!showCalib)}>
            <Icon name="sliders" size={18} />{tx('소리 맞추기', 'Sound setup')}
          </button>
        </header>

        {showSwitch && (
          <div className="card room-songlist" role="group" aria-label={tx('곡 고르기', 'Choose a song')}>
            {(['hbd', 'song2'] as SongId[]).map((id) => (
              <button key={id} type="button" className="btn" aria-pressed={id === song} onClick={() => changeSong(id)}>
                <span>{SONGS[id].title}</span>
              </button>
            ))}
          </div>
        )}
        {showCalib && (
          <div className="card stack" role="group" aria-label={tx('소리 맞추기 단계', 'Sound setup steps')}>
            <p style={{ margin: 0 }}>{tx('다시 맞출 단계를 골라 주세요.', 'Choose a step to set up again.')}</p>
            <div className="row">
              {calibSteps().map((label, i) => (
                <Link key={label} className="btn btn-sm" to={`/calibrate/${i + 1}?only=1&next=/room/${song}`}>
                  {label}
                </Link>
              ))}
            </div>
          </div>
        )}
        {showRecalib && (
          <div className="card card-tone peach stack" role="region" aria-label={tx('크기 다시 맞추기', 'Set volume again')}>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 18 }}>{tx('크기만 다시 맞출까요? (10초)', 'Set just the volume again? (10 seconds)')}</p>
            <div className="row">
              <Link className="btn btn-primary btn-sm" to={`/calibrate/2?only=1&next=/room/${song}`}>{tx('맞추기', 'Set up')}</Link>
              <button type="button" className="btn btn-sm" onClick={() => setShowRecalib(false)}>{tx('건너뛰기', 'Skip')}</button>
            </div>
          </div>
        )}

        {st.loading && <p className="muted" role="status">{tx('곡을 불러오는 중이에요…', 'Loading the song…')}</p>}
        {st.error && <p role="alert" style={{ color: 'var(--error)' }}>{st.error}</p>}

        {/* 넓은 화면: 왼쪽 듣기(연주자) · 오른쪽 보기(그림)를 나란히. 좁은 화면은 위아래 */}
        <div className="room-stage">
        {/* 듣기 순서 안내: 넓은 화면은 오른쪽(보기) 칸 맨 위, 좁은 화면은 무대 위. 무대를 밀어내지 않는다 */}
        {listenFirst && (
          <div className="room-guide">
          <ListenFirst
            onView={(v) => setView(v)}
            onDone={() => {
              setListenFirst(false);
              setView(profile.viz.defaultView, false);
            }}
          />
          </div>
        )}
        <section className="room-listen stack-lg" aria-label={tx('듣기', 'Listen')}>
        {/* 소극장 무대: 연주자를 누르면 듣는다 */}
        <div className="room-theater">
          <div className="room-th-back" aria-hidden="true" />
          <div className="room-th-floor" aria-hidden="true" />
          <div className="room-th-curtain is-l" aria-hidden="true" />
          <div className="room-th-curtain is-r" aria-hidden="true" />
          <div className="room-th-valance" aria-hidden="true" />
          <p className="room-live" role="status" aria-live="polite">
            {announcement?.text() ||
              (mode === 'solo'
                ? tx('골라 듣기: 누른 악기만 들려요', 'Solo: you hear only the instrument you press')
                : tx('빼고 듣기: 누른 악기를 끄거나 켜요', 'Mute: press an instrument to turn it off or on'))}
          </p>
          <div className="room-cards">
            {INSTRUMENTS.map((id) => (
              <InstrumentCard
                key={id}
                id={id}
                on={st.on[id]}
                selected={st.solo === id}
                mode={mode}
                motion={profile.viz.motion}
                animate={profile.viz.motion !== 'off'}
                blindNumber={blind ? blindNums[id] : undefined}
                revealed={revealed}
                onPress={() => press(id, mode === 'toggle')}
                onLongPress={() => press(id, mode === 'solo')}
              />
            ))}
          </div>
          <div className="room-th-lip" aria-hidden="true" />
          <div className="room-th-seats" aria-hidden="true" />
        </div>

        {/* 무대 앞: 연주자마다 크기 조절(바로 위 연주자와 같은 순서) */}
        <div className="room-vols">
          {INSTRUMENTS.map((id) => {
            const name = blind && !revealed ? tx(ko`악기 ${blindNums[id]}`, `Instrument ${blindNums[id]}`) : INSTRUMENT_LABEL[id];
            return (
              <div key={id} className="room-vol">
                <span className="room-vol-name" aria-hidden="true">{name}</span>
                <VolumeStrip name={name} v={{ value: gains[id], min: range.min, max: range.max, step: range.step, onChange: (v) => setGain(id, v) }} />
              </div>
            );
          })}
        </div>

        {blind && !revealed && (
          <div className="card card-soft row" role="note" style={{ justifyContent: 'space-between' }}>
            <p>{tx('악기 그림과 이름을 잠시 가렸어요. 어떤 악기인지 들어 보고 [이름 보기]를 눌러 확인해 보세요.', 'The instrument pictures and names are hidden for now. Listen, guess each instrument, then press [Show names] to check.')}</p>
            <button type="button" className="btn btn-primary" onClick={() => { setRevealed(true); logEvent({ type: 'blind', value: 'reveal' }); }}>{tx('이름 보기', 'Show names')}</button>
          </div>
        )}
        </section>
        <section className="room-see stack" aria-label={tx('보기', 'View')}>
        {viewControls}

        {view !== 'off' && !(blind && !revealed) ? (
          <div className="room-viz">
            {view === 'lanes' ? (
              <Lanes on={st.on} pitchLines={profile.viz.pitchLines} bassEmphasis={profile.bassVizEmphasis} motion={profile.viz.motion} />
            ) : (
              <Explore on={st.on} />
            )}
          </div>
        ) : (
          <div className="card card-soft room-viz-off" role="note">
            <Icon name={blind && !revealed ? 'eyeOff' : 'headphones'} size={32} />
            {listenFirst ? (
              <p>{tx('지금은 그림 없이 소리에만 귀 기울여 보세요.', 'For now, focus only on the sound, without the picture.')}</p>
            ) : blind && !revealed ? (
              <p>{tx('이름을 확인하면 그림이 다시 보여요.', 'The picture comes back after you show the names.')}</p>
            ) : (
              <>
                <p>{tx('그림을 켜면 들리는 소리를 눈으로 함께 볼 수 있어요.', 'Turn on the picture to see the sound while you hear it.')}</p>
                <div className="row" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setView('lanes')}>{tx('악기별로 보기', 'Show by instrument')}</button>
                  <button type="button" className="btn btn-sm" onClick={() => setView('explore')}>{tx('자세히 보기', 'Show details')}</button>
                </div>
              </>
            )}
          </div>
        )}
        </section>
        <div className="room-more stack-lg">
        {showSync && view !== 'off' && (
          syncOpen ? (
            <SyncCard onClose={() => { syncCardDismissed = true; setShowSync(false); setSyncOpen(false); }} />
          ) : (
            <div className="card card-soft stack" role="region" aria-label={tx('화면과 소리 맞추기 제안', 'Suggestion: sync picture and sound')}>
              <h3>{tx('화면과 소리를 맞춰 볼까요? (30초)', 'Sync the picture and sound? (30 seconds)')}</h3>
              <p>{tx('그림이 소리보다 늦거나 빠르게 움직이면 맞출 수 있어요. 맞추는 동안 음악은 잠시 멈춰요.', 'If the picture moves later or earlier than the sound, you can fix it. The music pauses while you do this.')}</p>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => setSyncOpen(true)}>{tx('맞추기', 'Sync')}</button>
                <button type="button" className="btn" onClick={() => { syncCardDismissed = true; setShowSync(false); }}>{tx('나중에', 'Later')}</button>
              </div>
            </div>
          )
        )}

        <div className="room-body-controls">{sectionControls}</div>
        {st.section?.id === 'line3' && line3Note && <p className="small muted" style={{ margin: 0 }}>{tx('3줄:', 'Line 3:')} {line3Note}</p>}

        <AdvancedPanel song={song} blind={blind} onBlind={toggleBlind} onReveal={() => { setRevealed(true); logEvent({ type: 'blind', value: 'reveal' }); }} revealed={revealed} />

        <GuideCards song={song} onSolo={soloFromCard} />

        <BeatTap song={song} onSolo={soloFromCard} />

        <div className="row">
          <Link className="btn btn-block" to={probeTarget}>
            {probeTarget === '/report' ? tx('나의 청취 단서 보기', 'See My Listening Cues') : tx('잠깐 질문 하러 가기 (4–5분)', 'Go to Quick questions (4–5 min)')}
            <Icon name="chevronRight" size={18} />
          </Link>
          {sets.includes(1) && sets.includes(2) && (
            <Link className="btn btn-sm btn-ghost" to="/probe/set1">{tx('잠깐 질문 다시 하기', 'Do Quick questions again')}</Link>
          )}
        </div>
        </div>
        </div>
      </div>
      <TransportBar song={song} extra={sectionControls} />
    </main>
  );
}
