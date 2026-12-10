import { useCallback, useEffect, useRef, useState } from 'react';
import { nextProbeSet } from '../../config/probes';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { engine, useEngineState } from '../../audio/useEngine';
import { InstrumentCard, VolumeStrip, volumeWord } from '../../components/instruments/InstrumentCard';
import { Lanes } from '../../components/viz/Lanes';
import { Explore, viewOptions } from '../../components/viz/Explore';
import { Segmented } from '../../components/ui/controls';
import { Icon } from '../../components/ui/Icon';
import { SONGS, SONG_ALIASES, SONG_IDS, labelOf } from '../../config/songs';
import { logEvent } from '../../store/log';
import { effectiveInstGain, gainRange, updateProfile, useProfile } from '../../store/profile';
import { useProbeState } from '../../store/probe';
import {
  ALL_INSTRUMENTS, INSTRUMENT_KIND,
  type InstrumentId, type RoomMode, type SectionDef, type SongId, type ViewMode,
} from '../../types';
import { TransportBar } from './TransportBar';
import { AdvancedPanel } from './AdvancedPanel';
import { GuideCards } from './GuideCards';
import { BeatTap } from './BeatTap';
import { Lyrics, LyricsToggle } from './Lyrics';
import { ListenFirst } from './ListenFirst';
import { SongLoadingModal, type SongLoadingInfo } from './SongLoading';
import { ko, tx } from '../../i18n';
import './room.css';

// 세션(페이지를 연 동안) 기억
const openedSongs = new Set<SongId>();
let recalibPending = false;

/** 처음 설정 단계 이름(보정 화면 순서와 같다) */
const calibSteps = () => [
  tx('듣기 환경', 'Your setup'),
  tx('편안한 크기', 'Comfortable volume'),
  tx('좌우', 'Left/right'),
  tx('소리 색', 'Tone'),
  tx('악기 섞기', 'Instrument mix'),
  tx('저음 추가', 'Add bass'),
];

/** 악기 5개 무대: 뒷줄 3(건반·드럼 가운데·베이스) + 앞줄 2(보컬·기타). 그 밖의 구성이면 null */
function bandRows(list: InstrumentId[]): { back: InstrumentId[]; front: InstrumentId[] } | null {
  if (list.length !== 5) return null;
  const keys = list.find((i) => INSTRUMENT_KIND[i] === 'keys');
  const drums = list.find((i) => INSTRUMENT_KIND[i] === 'percussion');
  const bass = list.find((i) => i === 'bass');
  if (!keys || !drums || !bass) return null;
  const back = [keys, drums, bass];
  return { back, front: list.filter((i) => !back.includes(i)) };
}

const listenFirstAtStart = (on: boolean, song: SongId) => on && !openedSongs.has(song);

export default function Room() {
  const params = useParams();
  const raw = params.song ?? 'hbd';
  // 옛 주소(/room/song2)는 곡 2 「네모의 꿈」으로 넘긴다
  const alias = SONG_ALIASES[raw];
  if (alias) return <Navigate to={`/room/${alias}`} replace />;
  const song: SongId = (SONG_IDS as string[]).includes(raw) ? (raw as SongId) : 'hbd';
  return <RoomInner key={song} song={song} />;
}

function RoomInner({ song }: { song: SongId }) {
  const profile = useProfile();
  const motion = profile.viz.motion === 'off' ? 'off' : 'normal';
  const st = useEngineState();
  const probe = useProbeState();
  const nav = useNavigate();
  const sections = engine.sections(song);

  const [mode, setMode] = useState<RoomMode>('solo');
  // 듣기 우선 안내를 보일지는 처음 그릴 때 정한다(곡을 받는 팝업이 안내 팝업으로 이어지므로 나중에 바뀌면 팝업이 깜빡인다)
  const [listenFirst, setListenFirst] = useState(() => profile.viz.listenFirst && !openedSongs.has(song));
  const [guideFloat, setGuideFloat] = useState(false); // 떠 있는 안내 카드가 보이는 중(두 칸 배치에 안내 칸을 만든다)
  const [view, setViewState] = useState<ViewMode>(() => (listenFirstAtStart(profile.viz.listenFirst, song) ? 'off' : profile.viz.defaultView));
  const [showCalib, setShowCalib] = useState(false);
  const [songsOpen, setSongsOpenState] = useState(() => { try { return localStorage.getItem('room-songs-open') === '1'; } catch { return false; } });
  const setSongsOpen = (v: boolean) => { setSongsOpenState(v); try { localStorage.setItem('room-songs-open', v ? '1' : '0'); } catch { /* 저장 못 해도 동작은 한다 */ } };
  const songBarRef = useRef<HTMLButtonElement>(null);
  const [showRecalib, setShowRecalib] = useState(false);
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const instruments = SONGS[song].instruments;
  const band = bandRows(instruments);
  const stageOrder = band ? [...band.back, ...band.front] : instruments;
  const [blindNums, setBlindNums] = useState<Record<InstrumentId, number>>(() => Object.fromEntries(ALL_INSTRUMENTS.map((id) => [id, instruments.indexOf(id) + 1])) as Record<InstrumentId, number>);
  // 이 곡의 소리가 모두 준비됐을 때만 무대를 보여 준다. 그전에는 불러오는 화면
  const ready = st.songId === song && !st.loading && !st.error;
  // started: 누른 손짓으로 재생을 시작했다. 보이는 안내판은 상태만 쓰고, 이 사실은 화면 읽기용 글에만 덧붙인다
  const [announcement, setAnnouncement] = useState<{ text: () => string; started: boolean } | null>(null);
  const announce = (text: () => string, started = false) => setAnnouncement({ text, started });

  // 직접 멈추면 "재생을 시작했어요" 알림을 거둔다(다시 재생해도 되살아나지 않게)
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !st.playing) setAnnouncement((a) => (a?.started ? { ...a, started: false } : a));
    wasPlaying.current = st.playing;
  }, [st.playing]);

  // 마운트: 곡 불러오기, 듣기 우선 흐름, 곡 바꾼 뒤 카드
  useEffect(() => {
    void engine.loadSong(song);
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
      engine.cancelLoad(); // 받는 중에 떠나면 내려받기를 멈춘다
      document.documentElement.style.removeProperty('--transport-h');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song]);

  // 재생 막대 높이만큼 본문 여백(막대는 곡이 준비된 뒤에 생긴다)
  useEffect(() => {
    const el = document.querySelector('.room-transport');
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--transport-h', `${(el as HTMLElement).offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  // 안내 팝업이 닫히고(또는 곡이 준비되고) 나면 좁은 화면에서는 무대 칸이 화면 맨 위에 오도록 한 번 부드럽게 올린다.
  // 무대 칸이 붙어 있으므로 아래의 보기가 함께 보인다. 사용자가 직접 스크롤하면 더 건드리지 않는다.
  const autoScrolled = useRef(false);
  useEffect(() => {
    if (!ready || listenFirst || autoScrolled.current) return;
    let userMoved = false;
    const mark = () => { userMoved = true; };
    const evs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true, once: true }));
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      autoScrolled.current = true;
      const dock = document.querySelector<HTMLElement>('.room-dock');
      if (userMoved || !dock || getComputedStyle(dock).position !== 'sticky') return;
      const top = dock.getBoundingClientRect().top;
      if (top <= 4) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: window.scrollY + top, behavior: reduce ? 'auto' : 'smooth' });
    }));
    return () => { cancelAnimationFrame(raf); evs.forEach((e) => window.removeEventListener(e, mark)); };
  }, [ready, listenFirst]);

  // 스페이스 = 재생/일시정지
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const t = e.target as HTMLElement | null;
      if (t && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY'].includes(t.tagName) || t.isContentEditable)) return;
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

  // ───────── 연주자 ─────────
  /** 멈춘 상태에서 누른 결과가 들리는 것이면 지금 위치에서 재생을 시작한다(누른 손짓 안에서 불러야 아이폰에서도 소리가 난다) */
  const startIfPaused = (audible: boolean) => {
    if (!audible || !ready || engine.state.playing) return false;
    logEvent({ type: 'play', songPos: engine.position(), song });
    engine.play();
    return true;
  };
  const press = (id: InstrumentId, asToggle: boolean) => {
    engine.stopAlternate();
    const pos = engine.position();
    if (asToggle) {
      const on = !st.on[id];
      engine.setOn(id, on);
      logEvent({ type: 'toggle', instrument: id, mode: 'toggle', songPos: pos, song, on });
      // 켠 악기가 실제로 들릴 때만(고른 악기가 따로 있으면 그 악기만 들린다) 재생을 시작한다
      const started = startIfPaused(on && (st.soloSet.length === 0 || st.soloSet.includes(id)));
      announce(() => `${labelOf(song, id)} ${on ? tx('켜짐', 'on') : tx('꺼짐', 'off')}`, started);
    } else {
      // 골라 듣기는 더해 가는 방식: 누르면 듣는 악기에 더하고, 다시 누르면 뺀다. 모두 빠지면 모두 함께 듣는다.
      const cur = st.soloSet;
      const adding = !cur.includes(id);
      const next = adding ? [...cur, id] : cur.filter((x) => x !== id);
      engine.setSolo(next);
      logEvent({ type: adding ? 'solo' : 'unsolo', instrument: id, mode: 'solo', songPos: pos, song, set: next });
      const started = startIfPaused(adding); // 빼는 누름은 재생을 시작하지 않는다
      announce(() => soloStatus(next), started);
    }
  };
  /** 골라 듣기로 지금 들리는 악기를 알리는 글. 비었으면 모두 함께 들린다고 분명히 말한다 */
  const soloStatus = (set: InstrumentId[]) => {
    if (set.length === 0) return tx('고른 악기가 없어서 모두 함께 들려요', 'No instrument picked, so all play together');
    if (set.length === 1) return tx(ko`${labelOf(song, set[0])}만 들려요`, `${labelOf(song, set[0])} only`);
    const names = set.map((i) => labelOf(song, i)).join(', ');
    return tx(ko`들리는 악기: ${names}`, `Playing: ${names}`);
  };
  // 고른 악기도 끈 악기도 없으면 모두 함께 들리는 중
  const allTogetherNow = st.soloSet.length === 0 && instruments.every((i) => st.on[i]);
  const allTogether = () => {
    engine.allOn();
    if (st.soloSet.length) logEvent({ type: 'unsolo', instrument: null, mode, songPos: engine.position(), song, set: [] });
    announce(() => tx('모두 함께 들려요', 'All together'));
  };
  const soloFromCard = (id: InstrumentId) => {
    engine.stopAlternate();
    engine.setSolo([id]); // 안내 카드·박자 맞추기는 그 악기 하나만 듣는다
    logEvent({ type: 'solo', instrument: id, mode, songPos: engine.position(), song, set: [id] });
    announce(() => soloStatus([id]));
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
    announce(() => `${blind && !revealed ? tx(ko`악기 ${blindNums[id]}`, `Instrument ${blindNums[id]}`) : labelOf(song, id)} ${volumeWord(v)}`);
  };

  const changeMode = (m: RoomMode) => {
    setMode(m);
    announce(() => m === 'solo' ? tx('골라 듣기: 누른 악기만 들려요', 'Hear one: only the instrument you tap plays') : tx('빼고 듣기: 누른 악기를 끄거나 켜요', 'Leave out: tap an instrument to turn it off or on'));
  };

  const toggleBlind = (v: boolean) => {
    setBlind(v);
    setRevealed(false);
    if (v) {
      const nums = instruments.map((_, i) => i + 1).sort(() => Math.random() - 0.5);
      setBlindNums(Object.fromEntries(instruments.map((id, i) => [id, nums[i]])) as Record<InstrumentId, number>);
    }
  };

  // 반복은 단추 하나. 고른 구간(A–D 줄 또는 전체)을 그대로 되풀이한다. 전체 + 반복 = 곡 전체 반복
  const repeatLog = (section: SectionDef | null) => logEvent({ type: 'loop', section: section ? section.id : 'whole', song });
  const sectionControls = (
    <details className="room-sections">
      <summary className="room-pill">
        {sections.find((s) => s.id === st.section?.id)?.label ?? tx('전체', 'Whole')}
        {st.repeat && <Icon name="repeat" size={16} />}
        <Icon name="chevronDown" size={16} />
      </summary>
      <div className="room-pills room-section-options" role="group" aria-label={tx('구간', 'Section')}>
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            className="room-pill"
            aria-pressed={st.section?.id === s.id}
            title={SONGS[song].lines.find((l) => l.id === s.id)?.note}
            onClick={() => {
              const sel = st.section?.id === s.id ? null : s;
              engine.setSection(sel, st.repeat); // 반복을 켜 둔 채 구간을 바꾸면 새 구간을 되풀이한다
              if (st.repeat) repeatLog(sel);
            }}
          >
            {s.label}
          </button>
        ))}
        <button
          type="button"
          className="room-pill"
          aria-pressed={st.section === null}
          onClick={() => {
            engine.setSection(null, st.repeat);
            if (st.repeat && st.section) repeatLog(null);
          }}
        >
          {tx('전체', 'Whole')}
        </button>
        <button
          type="button"
          className="room-pill"
          aria-pressed={st.repeat}
          onClick={() => {
            engine.setSection(st.section, !st.repeat);
            if (!st.repeat) repeatLog(st.section);
          }}
        >
          <Icon name={st.repeat ? 'check' : 'repeat'} size={18} />
          {tx('반복', 'Loop')}
        </button>
      </div>
    </details>
  );
  const sectionNote = SONGS[song].lines.find((l) => l.id === st.section?.id)?.note;

  const changeSong = (id: SongId) => {
    if (id === song) return;
    recalibPending = true;
    setSongsOpen(false);
    nav(`/room/${id}`);
  };

  const loadingInfo: SongLoadingInfo = {
    title: SONGS[song].title,
    progress: st.songId === song ? st.loadProgress : null,
    error: st.error,
    onRetry: () => void engine.loadSong(song),
  };

  const sets = probe.completedSets;
  const nextSet = nextProbeSet(sets);
  const probeTarget = nextSet ? `/probe/set${nextSet}` : '/report';

  return (
    <main className="page room-page" inert={!ready}>
      <div className="stack-lg">
        <header className="room-head">
          <h1 className="room-title">{SONGS[song].title}</h1>
          {/* 곡 이름 제목은 화면에서 숨기고(읽기 프로그램은 읽음) 곡 고르기 막대가 제목 자리를 맡는다 */}
          {/* 곡 고르기: 세 곡을 늘 펼쳐 둔다. 지금 곡은 채운 칸 + 체크 + 글자로, 다른 곡은 누르면 바로 그 곡을 불러온다 */}
          <nav className="room-songs" aria-label={tx('곡 고르기', 'Choose a song')} onKeyDown={(e) => {
            if (e.key === 'Escape' && songsOpen) { e.stopPropagation(); setSongsOpen(false); songBarRef.current?.focus(); }
          }}>
            <button ref={songBarRef} type="button" className="room-songs-bar" aria-expanded={songsOpen} aria-controls="room-songs-list" onClick={() => setSongsOpen(!songsOpen)}>
              <Icon name="music" size={18} />
              <span className="room-songs-bar-label">{tx('곡 바꾸기', 'Change song')}</span>
              <span className="room-songs-bar-now"><span className="room-songs-bar-no">{tx(ko`곡 ${SONG_IDS.indexOf(song) + 1}`, `Song ${SONG_IDS.indexOf(song) + 1}`)}</span> · {SONGS[song].title}</span>
              <Icon name="chevronDown" size={18} className="room-songs-bar-chev" />
            </button>
            <div className="room-songs-list" id="room-songs-list" hidden={!songsOpen}>
              {SONG_IDS.map((id, n) => (
                <button key={id} type="button" className="room-song" aria-current={id === song ? 'true' : undefined} onClick={() => changeSong(id)}>
                  <span className="room-song-no">{id === song && <Icon name="check" size={16} />}<span className="room-song-n">{tx(ko`곡 ${n + 1}`, `Song ${n + 1}`)}</span>{id === song && <span className="room-song-now"> · {tx('지금 곡', 'Now')}</span>}</span>
                  <span className="room-song-title">{SONGS[id].title}</span>
                </button>
              ))}
            </div>
          </nav>
          <div className="room-head-actions">
            <LyricsToggle song={song} />
            <button type="button" className="btn btn-sm" aria-expanded={showCalib} onClick={() => setShowCalib(!showCalib)}>
              <Icon name="sliders" size={18} />{tx('소리 맞추기', 'Sound setup')}
            </button>
          </div>
        </header>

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
        {/* 곡을 받는 동안에도 무대·보기 칸은 처음부터 최종 배치로 그려 둔다(악기 목록은 곡 설정에서 이미 안다).
            받는 진행은 별도 화면이 아니라 안내 팝업 안에 나오고, 팝업이 떠 있는 동안 뒤 화면은 눌리지 않는다. */}
        {/* 넓은 화면: 왼쪽 듣기(연주자) · 오른쪽 보기(그림)를 나란히. 좁은 화면은 위아래 */}
        <div className="room-stage" data-guide={listenFirst && guideFloat ? 'on' : 'off'}>
        {/* 듣기 순서 안내: 넓은 화면은 오른쪽(보기) 칸 맨 위, 좁은 화면은 무대 위. 무대를 밀어내지 않는다 */}
        {listenFirst && (
          <ListenFirst
            loading={ready ? null : loadingInfo}
            onFloat={setGuideFloat}
            onView={(v) => setView(v)}
            onDone={() => {
              setListenFirst(false);
              setView(profile.viz.defaultView, false);
            }}
          />
        )}
        <section className="room-listen stack-lg" aria-label={tx('듣기', 'Listen')}>
          <div className="room-dock">
          {/* 듣는 방식: 골라 듣기 · 빼고 듣기 · 모두 함께 듣기를 한 묶음으로. 앞의 둘은 방식, 마지막은 "모두 켜기" 동작이며
              고른·끈 악기가 없을 때(= 모두 함께 들리는 중) 체크와 함께 선택된 모양이 된다. 무대 칸 가운데에 둔다 */}
          <div className="room-mode-row">
            <div className="seg room-modeseg" role="group" aria-label={tx('듣는 방식', 'Listen')}>
              <button type="button" aria-pressed={mode === 'solo'} onClick={() => changeMode('solo')}>
                <Icon name="headphones" size={20} />
                {tx('골라 듣기', 'Hear one')}
              </button>
              <button type="button" aria-pressed={mode === 'toggle'} onClick={() => changeMode('toggle')}>
                <Icon name="speakerOff" size={20} />
                {tx('빼고 듣기', 'Leave out')}
              </button>
              <button type="button" className="room-all" aria-pressed={allTogetherNow} onClick={allTogether}>
                <Icon name={allTogetherNow ? 'check' : 'music'} size={20} />
                {tx('모두 함께 듣기', 'All together')}
              </button>
            </div>
          </div>
        {/* 소극장 무대: 연주자를 누르면 듣는다 */}
        <div className="room-theater" data-hint={announcement?.text() ? undefined : '1'}>
          <div className="room-th-back" aria-hidden="true" />
          <div className="room-th-floor" aria-hidden="true" />
          <div className="room-th-curtain is-l" aria-hidden="true" />
          <div className="room-th-curtain is-r" aria-hidden="true" />
          <div className="room-th-valance" aria-hidden="true" />
          {(() => {
            const status = announcement?.text() ||
              (mode === 'solo'
                ? tx('골라 듣기: 누른 악기만 들려요', 'Hear one: only the instrument you tap plays')
                : tx('빼고 듣기: 누른 악기를 끄거나 켜요', 'Leave out: tap an instrument to turn it off or on'));
            // 재생 시작 알림은 실제로 재생 중일 때만(직접 멈추면 사라진다)
            const note = announcement?.started && st.playing ? tx('재생을 시작했어요', 'Playback started') : '';
            return (
              <>
                <p className="room-live" aria-hidden="true">{status}</p>
                <p className="sr-only" role="status" aria-live="polite">{note ? `${status}. ${note}` : status}</p>
              </>
            );
          })()}
          <div className="room-cards" data-band={band ? '' : undefined} style={{ ['--cols' as string]: instruments.length }}>
            {stageOrder.map((id) => (

              <InstrumentCard
                key={id}
                id={id}
                figure={SONGS[song].figure?.[id]}
                song={song}
                row={band ? (band.back.includes(id) ? 'back' : 'front') : undefined}
                on={st.on[id]}
                selected={st.soloSet.includes(id)}
                soloCount={st.soloSet.length}
                mode={mode}
                motion={motion}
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
        <Lyrics song={song} />
        </div>

        <details className="room-disclosure">
          <summary>
            <Icon name="sliders" size={20} />
            {tx('악기별 음량 조절', 'Instrument volume')}
            <Icon name="chevronDown" size={18} />
          </summary>
          <div className="room-vols">
            {instruments.map((id) => {
              const name = blind && !revealed ? tx(ko`악기 ${blindNums[id]}`, `Instrument ${blindNums[id]}`) : labelOf(song, id);
              return (
                <div key={id} className="room-vol">
                  <span className="room-vol-name" aria-hidden="true">{name}</span>
                  <VolumeStrip name={name} v={{ value: gains[id], min: range.min, max: range.max, step: range.step, onChange: (v) => setGain(id, v) }} />
                </div>
              );
            })}
          </div>
        </details>

        {blind && !revealed && (
          <div className="card card-soft row" role="note" style={{ justifyContent: 'space-between' }}>
            <p>{tx('악기 그림과 이름을 잠시 가렸어요. 어떤 악기인지 들어 보고 [이름 보기]를 눌러 확인해 보세요.', 'The instrument pictures and names are hidden for now. Listen, guess each instrument, then tap [Show names] to check.')}</p>
            <button type="button" className="btn btn-primary" onClick={() => { setRevealed(true); logEvent({ type: 'blind', value: 'reveal' }); }}>{tx('이름 보기', 'Show names')}</button>
          </div>
        )}
        </section>
        <section className="room-see stack" aria-label={tx('보기', 'View')}>
        <div className="room-viewbar">
          <Segmented<ViewMode>
            label={tx('눈으로 보기', 'View')}
            hideLabel
            value={view}
            onChange={(v) => setView(v)}
            options={viewOptions()}
          />
        </div>

        {view !== 'off' && !(blind && !revealed) ? (
          <div className="room-viz">
            {!ready ? (
              <div className="room-viz-pending" aria-hidden="true" />
            ) : view === 'lanes' ? (
              <Lanes on={st.on} pitchLines={profile.viz.pitchLines} bassEmphasis={profile.bassVizEmphasis} motion={motion} />
            ) : (
              <Explore on={st.on} view={view} />
            )}
          </div>
        ) : (
          <div className="card card-soft room-viz-off" role="note">
            <Icon name={blind && !revealed ? 'eyeOff' : 'headphones'} size={32} />
            {blind && !revealed ? (
              <p>{tx('이름을 확인하면 그림이 다시 보여요.', 'The picture comes back after you show the names.')}</p>
            ) : (
              <p>{tx('지금은 그림 없이 소리에만 귀 기울여 보세요.', 'For now, focus only on the sound, without the picture.')}</p>
            )}
          </div>
        )}
        </section>
        <div className="room-more stack-lg">
        {/* 곡을 바꾼 뒤 크기 다시 맞추기 권유: 무대·보기를 밀어내지 않도록 보기 아래의 얇은 띠로 둔다 */}
        {showRecalib && (
          <div className="room-recalib card card-tone peach" role="region" aria-label={tx('크기 다시 맞추기', 'Set volume again')}>
            <p>{tx('크기만 다시 맞출까요? (10초)', 'Set just the volume again? (10 seconds)')}</p>
            <div className="room-recalib-actions">
              <Link className="btn btn-primary btn-sm" to={`/calibrate/2?only=1&next=/room/${song}`}>{tx('맞추기', 'Adjust')}</Link>
              <button type="button" className="btn btn-sm" onClick={() => setShowRecalib(false)}>{tx('건너뛰기', 'Skip')}</button>
            </div>
          </div>
        )}
        {st.section && sectionNote && <p className="small muted" style={{ margin: 0 }}>{st.section.label}: {sectionNote}</p>}

        <div className="room-tools">
          <AdvancedPanel song={song} blind={blind} onBlind={toggleBlind} onReveal={() => { setRevealed(true); logEvent({ type: 'blind', value: 'reveal' }); }} revealed={revealed} />
          <BeatTap song={song} onSolo={soloFromCard} />
        </div>

        <GuideCards song={song} onSolo={soloFromCard} />

        <div className="row">
          <Link className="btn btn-block" to={probeTarget}>
            {probeTarget === '/report' ? tx('나의 청취 포인트 보기', 'See My Listening Points') : tx('청취 포인트 찾으러 가기 (4–5분)', 'Find my listening points (4–5 min)')}
            <Icon name="chevronRight" size={18} />
          </Link>
          {sets.includes(1) && sets.includes(2) && (
            <Link className="btn btn-sm btn-ghost" to="/probe/set1">{tx('잠깐 질문 다시 하기', 'Do Quick questions again')}</Link>
          )}
        </div>
        </div>
        </div>
      </div>
      {!ready && !listenFirst && <SongLoadingModal {...loadingInfo} />}
      <TransportBar song={song} extra={sectionControls} />
    </main>
  );
}
