// 오디오 엔진. 구성안 7.5절 스케치를 TypeScript로 옮겼다.
// 그래프: 스템마다 [소스 → 뮤트 게인 → 사용자 게인 → 저음 쉘프 → (펼침일 때만 패너) → 분석기] → EQ 저음 → EQ 또렷함 → 밸런스 → 마스터 → (원음 | CI 체험 보코더) → 출력
// 단서 질문·보정 클립은 clipIn(EQ 뒤)으로 들어가 마스터 크기·라우팅만 적용된다(4.4절).

import { SONGS, beatToSec, envelopeDb, hasBassOct, instrumentsOf, type SongConfig } from '../config/songs';
import { effectiveInstGain, profileStore, updateProfile } from '../store/profile';
import { tx } from '../i18n';
import { createStore } from '../store/storage';
import type { InstrumentId, PlaceholderShape, Profile, SectionDef, SongId, StemId } from '../types';
import { ALL_INSTRUMENTS, INSTRUMENT_KIND, LANE_ORDER } from '../types';
import { placeholderOnsets, renderStem } from './placeholder';
import { analyzeBuffer, fetchTimeline, fillRing, rmsAt, type Timeline } from './timeline';
import { Vocoder, type VocoderOptions } from './vocoder';

/** 오디오 노드를 만들어 두는 스템 전체. 곡마다 실제로 쓰는 스템은 activeStems()다 */
const ALL_STEMS: StemId[] = [...ALL_INSTRUMENTS, 'bassOct'];
const allInst = (v: boolean) => Object.fromEntries(ALL_INSTRUMENTS.map((i) => [i, v])) as Record<InstrumentId, boolean>;
const dbToLin = (db: number) => Math.pow(10, db / 20);
const PAN_COMP_DB = 20 * Math.log10(Math.SQRT2); // pan 0 모노 입력의 −3.01 dB 보상
const RAMP = 0.02; // 솔로/뮤트 램프 20 ms (5.1절)
// 자리표시 스템은 피크를 같은 값으로 맞춘다. 네 스템 피크가 겹쳐도 약 −4 dBFS라 마스터 +6 dB에서도 클리핑 여유가 거의 있다.
// 컴프레서·리미터는 쓰지 않는다(구성안 5.4절 설계 선택).
const PLACEHOLDER_PEAK_DB = -16;
/** 곡을 불러오는 진행(내려받기 → 풀기·분석). 단서 질문 같은 다른 화면은 쓰지 않는다 */
export interface LoadProgress {
  phase: 'download' | 'decode';
  /** 전체 진행 0–100. 내려받기가 0–90(Content-Length 합계 기준, 없으면 끝난 스템 수 기준), 풀기·분석이 나머지 10(스템 하나가 끝날 때마다 오른다). 소리를 들을 수 있게 되면 팝업이 닫힌다 */
  pct: number;
  /** 끝낸 스템 수 / 전체 스템 수(풀기 단계에서 센다) */
  done: number;
  total: number;
}
/** 전체 진행 막대에서 내려받기가 차지하는 몫(%). 나머지는 풀기·분석 */
const DOWNLOAD_SHARE = 90;
const decodePct = (done: number, total: number) => Math.min(100, DOWNLOAD_SHARE + Math.floor(((100 - DOWNLOAD_SHARE) * done) / Math.max(1, total)));
/**
 * 풀어 둔 곡은 컴퓨터에서 최근 두 곡, 휴대폰·태블릿에서 한 곡만 들고 있는다.
 * 풀린 스템은 곡 하나에 50~150MB라, 두 곡을 들고 있으면 아이폰 Safari가 메모리 때문에 탭을 새로고침한다.
 */
const CACHE_SONGS = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : 2;

interface StemNode {
  id: StemId;
  buffer: AudioBuffer | null;
  timeline: Timeline | null;
  src: AudioBufferSourceNode | null;
  mute: GainNode;
  user: GainNode;
  shelf: BiquadFilterNode;
  pan: StereoPannerNode;
  analyser: AnalyserNode;
  spread: boolean;
  appliedDb: number;
  soloCompDb: number;
}

export interface EngineState {
  ctxState: AudioContextState | 'none';
  unlocked: boolean;
  songId: SongId | null;
  loading: boolean;
  error: string | null;
  playing: boolean;
  duration: number;
  /** 현재 선택한 구간(null = 전체) */
  section: SectionDef | null;
  repeat: boolean;
  on: Record<InstrumentId, boolean>;
  /** 골라 듣기로 하나만 고른 악기(둘 이상이면 null). 솔로 크기 맞춤은 이 경우에만 쓴다 */
  solo: InstrumentId | null;
  /** 골라 듣기로 고른 악기들(비어 있으면 모두 함께) */
  soloSet: InstrumentId[];
  /** [원래 소리]: 보정(EQ·믹스·저음 도움)을 잠시 끔 */
  bypass: boolean;
  alternating: InstrumentId | null;
  /** 지금 재생 중인 클립 id(단서 질문 A/B 등) */
  clip: string | null;
  sources: Partial<Record<StemId, 'file' | 'placeholder'>>;
  /** 곡을 불러오는 중이면 진행 상태 */
  loadProgress: LoadProgress | null;
  /** CI 소리 체험(청인용 보코더). 저장하지 않고, 합주실을 나가면 꺼진다 */
  vocoder: VocoderOptions & { on: boolean };
}

const initialState: EngineState = {
  ctxState: 'none',
  unlocked: false,
  songId: null,
  loading: false,
  error: null,
  playing: false,
  duration: 0,
  section: null,
  repeat: false,
  on: allInst(true),
  solo: null,
  soloSet: [],
  bypass: false,
  alternating: null,
  clip: null,
  sources: {},
  loadProgress: null,
  vocoder: { on: false, channels: 8, carrier: 'noise' },
};

/** iOS Safari의 오디오 세션 종류(지원하는 브라우저에서만) */
function setSessionType(type: 'playback' | 'auto') {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (!nav.audioSession || nav.audioSession.type === type) return;
  try {
    nav.audioSession.type = type;
  } catch {
    /* 무시 */
  }
}

// 잠재우기는 아이폰·아이패드의 재생 표시 때문에 넣었다. 다른 기기에서는 필요 없고, 다시 깨울 때 Safari에서 소리가 깨질 수 있다
const IS_IOS =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

class AudioEngine {
  readonly store = createStore<EngineState>(initialState);
  ctx: AudioContext | null = null;
  private eqLow!: BiquadFilterNode;
  private eqMid!: BiquadFilterNode;
  private balance!: StereoPannerNode;
  private master!: GainNode;
  /** 곡 위치에 따른 보정 곡선(songs.ts gainEnvelope)을 받는 곡 단위 게인. 클립은 거치지 않는다 */
  private songEnv!: GainNode;
  /** 곡 곡선을 이 시각(컨텍스트 시각)의 곡 위치까지 예약했다 */
  private envCursor: { t: number; pos: number } | null = null;
  private dry!: GainNode;
  private wet!: GainNode;
  private vocoder: Vocoder | null = null;
  /** 클립 입력(EQ 뒤) */
  private clipIn!: GainNode;
  private stems = {} as Record<StemId, StemNode>;
  private song: SongConfig | null = null;
  private preview: Partial<Profile> | null = null;
  private startCtxTime = 0;
  private startOffset = 0;
  private pausedAt = 0;
  private loopRegion: { start: number; end: number } | null = null;
  private monitorTimer: number | null = null;
  private clipSrc: AudioBufferSourceNode | null = null;
  private clipGain: GainNode | null = null;
  private syncTimer: number | null = null;
  private syncStart = 0;
  private syncInterval = 0.6;
  private burst: AudioBuffer | null = null;
  // 아무 소리도 안 날 때 오디오를 잠재운다. 아이폰은 오디오가 켜져 있는 동안 화면 위(다이내믹 아일랜드)에
  // "재생 중" 표시를 계속 띄우기 때문이다. 소리를 낼 때(wake) 다시 깨운다.
  private idleTimer: number | null = null;
  private sleeping = false;
  private cache = new Map<string, { songId: SongId; buffers: Partial<Record<StemId, AudioBuffer>>; timelines: Partial<Record<StemId, Timeline>>; sources: EngineState['sources'] }>();
  private loadCtl: AbortController | null = null;
  /** 지금 곡의 버퍼가 모두 준비됐는가 */
  private ready = false;
  private loadSeq = 0;

  constructor() {
    profileStore.subscribe(() => this.applySettings());
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.patch({ ctxState: this.ctx ? this.ctx.state : 'none' });
      });
    }
  }

  get state() {
    return this.store.get();
  }
  /** 일부러 잠재운 상태는 '켜짐'으로 알린다(멈춤 안내 띠가 뜨지 않게) */
  private reportState() {
    if (!this.ctx) return;
    const s = this.ctx.state;
    this.patch({ ctxState: this.sleeping && s === 'suspended' ? 'running' : s });
  }

  /** 소리를 내기 직전에 부른다: 잠재운 오디오를 깨운다 */
  private wake() {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (!this.ctx || this.ctx.state === 'running') {
      this.sleeping = false;
      return;
    }
    const c = this.ctx;
    setSessionType('playback');
    void c.resume().catch(() => undefined).finally(() => {
      // 깨우지 못했으면(사용자 탭 밖 등) 실제 상태를 알려 [다시 켜기] 띠가 뜨게 한다
      this.sleeping = false;
      this.reportState();
    });
  }

  /** 소리가 다 멈춘 뒤 잠시 기다렸다가 오디오를 잠재운다 */
  private sleepSoon(ms = 4000) {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = null;
    if (!IS_IOS) return;
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      const c = this.ctx;
      if (!c || c.state !== 'running' || this.state.playing || this.clipSrc || this.syncTimer !== null) return;
      // 질문 화면에서는 두 소리를 번갈아 견주므로 중간에 잠재우지 않는다
      if (window.location.pathname.includes('/probe')) return;
      this.sleeping = true;
      // 'playback'으로 두면 아이폰이 화면 위 재생 표시를 남겨 둔다. 쉬는 동안만 'auto'로 돌린다
      void c.suspend().then(() => {
        if (this.sleeping) setSessionType('auto');
      }).catch(() => {
        this.sleeping = false;
        this.reportState();
      });
    }, ms);
  }

  private patch(p: Partial<EngineState>) {
    this.store.set((s) => ({ ...s, ...p }));
  }

  // ───────── (1) 잠금 해제: [소리 켜기] 탭 안에서 호출 ─────────
  async unlock(): Promise<boolean> {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      setSessionType('playback'); // 실험적(iOS 무음 스위치), 실기기 확인 필요 [98]
      this.buildGraph();
      this.ctx.onstatechange = () => this.reportState();
    }
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        /* 사용자 활성화 밖이면 실패할 수 있다 */
      }
    }
    const b = new AudioBufferSourceNode(this.ctx, { buffer: this.ctx.createBuffer(1, 1, this.ctx.sampleRate) });
    b.connect(this.ctx.destination);
    b.start();
    const ok = this.ctx.state === 'running';
    this.patch({ ctxState: this.ctx.state, unlocked: ok });
    if (ok) {
      if (!profileStore.get().audioUnlocked) updateProfile({ audioUnlocked: true });
      this.playBurst(); // 짧은 카혼 자리표시 소리
      this.sleepSoon();
    }
    return ok;
  }

  private buildGraph() {
    const ctx = this.ctx!;
    this.eqLow = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 500, gain: 0 });
    this.eqMid = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1700, Q: 0.9, gain: 0 });
    this.balance = new StereoPannerNode(ctx, { pan: 0 });
    this.master = new GainNode(ctx, { gain: 1 });
    this.songEnv = new GainNode(ctx, { gain: 1 });
    this.clipIn = new GainNode(ctx, { gain: 1 });
    this.dry = new GainNode(ctx, { gain: 1 });
    this.wet = new GainNode(ctx, { gain: 0 });
    this.eqLow.connect(this.eqMid).connect(this.balance).connect(this.master).connect(this.dry).connect(ctx.destination);
    this.songEnv.connect(this.eqLow);
    this.wet.connect(ctx.destination);
    this.clipIn.connect(this.balance);
    for (const id of ALL_STEMS) {
      const s: StemNode = {
        id,
        buffer: null,
        timeline: null,
        src: null,
        mute: new GainNode(ctx, { gain: id === 'bassOct' ? 0 : 1 }),
        user: new GainNode(ctx, { gain: 1 }),
        shelf: new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 300, gain: 0 }),
        pan: new StereoPannerNode(ctx, { pan: 0 }),
        analyser: new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0.6, minDecibels: -100, maxDecibels: -30 }),
        spread: false,
        appliedDb: 0,
        soloCompDb: 0,
      };
      this.stems[id] = s;
      this.connectStem(s, false);
    }
    this.applySettings();
  }

  private connectStem(s: StemNode, spread: boolean) {
    s.mute.disconnect();
    s.user.disconnect();
    s.shelf.disconnect();
    s.pan.disconnect();
    s.analyser.disconnect();
    // 뮤트를 분석기 앞에 둬서 꺼진 악기는 분석값도 0이 되게 한다(7.5절)
    s.mute.connect(s.user).connect(s.shelf);
    if (spread) s.shelf.connect(s.pan).connect(s.analyser);
    else s.shelf.connect(s.analyser); // 모노 → 스테레오 업믹스는 L=R
    s.analyser.connect(this.songEnv);
    s.spread = spread;
  }

  // ───────── 설정 반영 ─────────
  /** 보정 화면의 A/B 비교: 프로필을 바꾸지 않고 소리만 미리 바꾼다. null이면 해제 */
  setPreview(p: Partial<Profile> | null) {
    this.preview = p;
    this.applySettings();
  }

  private settings(): Profile {
    const base = profileStore.get();
    return this.preview ? { ...base, ...this.preview } : base;
  }

  private ramp(param: AudioParam, value: number, tc = 0.01) {
    const t = this.ctx!.currentTime;
    param.cancelScheduledValues(t);
    param.setValueAtTime(param.value, t);
    param.setTargetAtTime(value, t, tc);
  }

  applySettings() {
    if (!this.ctx) return;
    const p = this.settings();
    const { bypass } = this.state;
    const songId = this.state.songId;
    this.ramp(this.master.gain, dbToLin(p.masterGainDb + (this.song?.gainDb ?? 0))); // 곡 보정(songs.ts gainDb) + 사용자 마스터. 곡 곡선은 songEnv가 따로 곱한다
    this.ramp(this.eqLow.gain, bypass ? 0 : p.eqLowDb);
    this.ramp(this.eqMid.gain, bypass ? 0 : p.eqMidDb);
    this.eqMid.frequency.setValueAtTime(p.eqMidHz, this.ctx.currentTime);
    this.ramp(this.balance.pan, p.stereo ? p.balance : 0);
    const spread = p.stereo && p.spread;
    const inst = this.preview?.instGainDb ?? effectiveInstGain(p, songId);
    for (const id of ALL_STEMS) {
      const s = this.stems[id];
      if (s.spread !== spread) this.connectStem(s, spread);
    }
    const assist = bypass ? 'none' : p.bassAssist;
    this.ramp(this.stems.bass.shelf.gain, assist === 'boost' ? 6 : 0);
    for (const id of this.instruments()) this.setStemGain(id, bypass ? 0 : inst[id]);
    this.updateBassOct();
  }

  private soloComp(id: InstrumentId): number {
    const p = this.settings();
    if (this.state.solo !== id || !p.soloLoudnessMatch) return 0;
    const s = this.stems[id];
    // 상한: 6 dB와 피크 여유(−1 dBTP − 스템 피크) 중 작은 값(7.5절)
    const headroom = -1 - (s.timeline?.peakDb ?? -20);
    return Math.max(0, Math.min(s.soloCompDb, 6, headroom));
  }

  private setStemGain(id: InstrumentId, db: number) {
    const s = this.stems[id];
    const total = db + this.soloComp(id);
    s.appliedDb = total;
    this.ramp(s.user.gain, dbToLin(total + (s.spread ? PAN_COMP_DB : 0)));
  }

  private updateBassOct() {
    const p = this.settings();
    const o = this.stems.bassOct;
    // 옥타브 위 베이스 스템은 곡 1에만 있다. 다른 곡에서는 항상 꺼 둔다
    const active = hasBassOct(this.state.songId) && !this.state.bypass && p.bassAssist === 'octaveUp' && this.state.on.bass;
    const t = this.ctx!.currentTime;
    o.mute.gain.cancelScheduledValues(t);
    o.mute.gain.setValueAtTime(o.mute.gain.value, t);
    o.mute.gain.linearRampToValueAtTime(active ? 1 : 0, t + RAMP);
    // 원 베이스 아래 −6 dB로 섞는다(4.2절)
    const db = this.stems.bass.appliedDb - 6;
    o.appliedDb = db;
    this.ramp(o.user.gain, dbToLin(db + (o.spread ? PAN_COMP_DB : 0)));
  }

  // ───────── 곡 불러오기 ─────────
  /** 곡 하나의 스템 목록(악기 + 있으면 bassOct) */
  private activeStems(song: SongConfig | null = this.song): StemId[] {
    const s = song ?? SONGS.hbd;
    return [...s.instruments, ...(s.stems.bassOct ? (['bassOct'] as StemId[]) : [])];
  }

  /** 지금 곡의 악기 목록(카드 순서). 곡을 아직 안 열었으면 곡 1 */
  instruments(): InstrumentId[] {
    return instrumentsOf(this.state.songId);
  }

  /** 지금 곡의 악기를 레인·탐색 보기 순서(높은 소리 → 낮은 소리)로 */
  laneOrder(): InstrumentId[] {
    const own = this.instruments();
    return LANE_ORDER.filter((i) => own.includes(i));
  }

  /** 지금 곡의 타악기(박자 잡는 악기). 없으면 null */
  percussionId(): InstrumentId | null {
    return this.instruments().find((i) => INSTRUMENT_KIND[i] === 'percussion') ?? null;
  }

  /**
   * 곡 하나만 불러온다(다른 곡은 건드리지 않는다). 이미 풀어 둔 곡은 다시 받지 않는다.
   * 다른 곡을 열면 받던 것은 멈춘다.
   */
  async loadSong(id: SongId): Promise<void> {
    if (!this.ctx) return;
    const shape = profileStore.get().placeholderShape;
    if (this.state.songId === id && this.ready && !this.state.loading && this.loadedShape === shape) return;
    if (this.state.songId === id && this.state.loading) return; // 같은 곡을 받는 중
    const seq = ++this.loadSeq;
    this.loadCtl?.abort();
    const ctl = (this.loadCtl = new AbortController());
    this.stopSources();
    this.stopAlternate();
    this.ready = false;
    this.song = SONGS[id];
    this.patch({ songId: id, loading: true, error: null, playing: false, section: null, repeat: false, solo: null, soloSet: [], on: allInst(true), loadProgress: null });
    this.pausedAt = 0;
    this.loopRegion = null;
    this.setEnvStatic(0);
    // 새 곡을 풀기 전에 이전 곡의 소리를 먼저 놓아야 두 곡이 한꺼번에 메모리에 오르지 않는다
    for (const sid of ALL_STEMS) this.stems[sid].buffer = null;
    if (CACHE_SONGS === 1) {
      for (const [k, v] of this.cache) if (v.songId !== id) this.cache.delete(k);
    }
    try {
      let reported = false;
      const data = await this.buildSongBuffers(this.song, shape, ctl.signal, (loadProgress) => {
        reported = true;
        if (seq === this.loadSeq) this.patch({ loadProgress });
      });
      if (seq !== this.loadSeq) return;
      // 막대가 100%에 닿은 모습을 잠깐 보여 준 뒤 안내 내용으로 넘어가게 한다
      // (이미 풀어 둔 곡을 다시 열 때는 진행이 없었으므로 기다리지 않는다)
      if (reported) {
        this.patch({ loadProgress: { phase: 'decode', pct: 100, done: this.song.instruments.length, total: this.song.instruments.length } });
        await new Promise((r) => setTimeout(r, 350));
        if (seq !== this.loadSeq) return;
      }
      for (const sid of ALL_STEMS) {
        this.stems[sid].buffer = data.buffers[sid] ?? null;
        this.stems[sid].timeline = data.timelines[sid] ?? null;
      }
      // 곡마다 다른 좌우 위치(펼침)
      for (const i of ALL_INSTRUMENTS) this.stems[i].pan.pan.value = this.song.spreadPan[i] ?? 0;
      this.computeSoloComp();
      this.loadedShape = shape;
      this.ready = true;
      this.patch({ loading: false, loadProgress: null, duration: data.buffers[this.song.instruments[0]]!.duration, sources: data.sources });
      for (const i of ALL_INSTRUMENTS) this.applyOn(i, true, 0);
      this.applySettings();
    } catch (e) {
      if (seq !== this.loadSeq) return; // 다른 곡으로 옮겨 가서 멈춘 것
      this.patch({ loading: false, loadProgress: null, songId: null, error: tx('소리를 불러오지 못했어요. 다시 시도해 주세요.', "We couldn't load the sound. Please try again.") });
      console.warn(e);
    }
  }
  private loadedShape: PlaceholderShape | null = null;

  /** 곡을 받는 중에 합주실을 떠날 때: 내려받기를 멈추고 처음 상태로 돌린다 */
  cancelLoad() {
    if (!this.state.loading) return;
    this.loadSeq++;
    this.loadCtl?.abort();
    this.loadCtl = null;
    this.ready = false;
    this.patch({ loading: false, loadProgress: null, songId: null });
  }

  /** 자리표시 모양을 바꾼 뒤 다시 만든다 */
  async reloadSong() {
    const id = this.state.songId;
    if (!id) return;
    this.cache.clear();
    this.patch({ songId: null });
    await this.loadSong(id);
  }

  private async buildSongBuffers(song: SongConfig, shape: PlaceholderShape, signal: AbortSignal, onProgress: (p: LoadProgress) => void) {
    const key = `${song.id}:${shape}:${this.ctx!.sampleRate}`;
    const hit = this.cache.get(key);
    if (hit) {
      // 최근에 쓴 순서로 다시 넣는다
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    const ctx = this.ctx!;
    const buffers: Partial<Record<StemId, AudioBuffer>> = {};
    const timelines: Partial<Record<StemId, Timeline>> = {};
    const sources: EngineState['sources'] = {};
    const ids = this.activeStems(song);

    // 1) 내려받기: 스템 파일을 한꺼번에 받으며 바이트로 진행을 센다
    const raw: Partial<Record<StemId, ArrayBuffer>> = {};
    const files = ids.filter((sid) => song.stems[sid]?.url);
    const got = new Map<StemId, { loaded: number; total: number | null; done: boolean }>();
    const report = () => {
      const all = [...got.values()];
      const known = all.length === files.length && all.every((g) => g.total !== null);
      let pct = 0;
      if (known) {
        const total = all.reduce((a, g) => a + (g.total ?? 0), 0);
        pct = total > 0 ? (all.reduce((a, g) => a + Math.min(g.loaded, g.total ?? g.loaded), 0) / total) * 100 : 0;
      } else if (files.length) {
        // Content-Length를 모르면 끝난 스템 수로 센다
        pct = (all.filter((g) => g.done).length / files.length) * 100;
      }
      onProgress({ phase: 'download', pct: Math.min(DOWNLOAD_SHARE, Math.floor((pct * DOWNLOAD_SHARE) / 100)), done: 0, total: ids.length });
    };
    report();
    await Promise.all(
      files.map(async (sid) => {
        const url = song.stems[sid]!.url!;
        const rec = { loaded: 0, total: null as number | null, done: false };
        got.set(sid, rec);
        raw[sid] = await fetchBytes(url, signal, (loaded, total) => {
          rec.loaded = loaded;
          rec.total = total;
          report();
        });
        rec.done = true;
        report();
      }),
    );

    // 2) 풀기: 두 곡을 동시에 디코딩하지 않는다(9절). 스템은 하나씩 처리한다.
    let done = 0;
    onProgress({ phase: 'decode', pct: decodePct(done, ids.length), done, total: ids.length });
    for (const sid of ids) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      const src = song.stems[sid];
      const bytes = raw[sid];
      if (src?.url && bytes) {
        const decoded = await ctx.decodeAudioData(bytes);
        raw[sid] = undefined; // 풀고 나면 원본 바이트는 놓는다
        const mono = toMono(ctx, decoded);
        buffers[sid] = mono;
        // 타악기는 크기 변화만으로 정확하다. 음높이 있는 악기는 이어지는 음도 찾도록 스펙트럼 변화를 더한다
        // 시각 계산은 버퍼 자신의 표본 빈도로 한다(장치 빈도와 다르게 풀리는 브라우저가 있어도 시간이 밀리지 않게)
        const perc = INSTRUMENT_KIND[sid as InstrumentId] === 'percussion';
        // 미리 만든 음 시작(JSON)이 있으면 여기서 다시 찾지 않는다(긴 곡에서 시간과 메모리를 많이 쓴다)
        const ext = src.timelineUrl ? await fetchTimeline(src.timelineUrl) : null;
        let tl = analyzeBuffer(mono.getChannelData(0), mono.sampleRate, ext?.onsets, { melodic: !perc, percussion: perc });
        if (ext) tl = { ...tl, ...Object.fromEntries(Object.entries(ext).filter(([, v]) => v != null)) } as Timeline;
        if (!perc) fillRing(tl); // JSON에 d가 없으면 RMS로 어림한다
        timelines[sid] = tl;
        sources[sid] = 'file';
      } else {
        const data = renderStem(sid, song, ctx.sampleRate, { shape });
        normalizePeak(data, PLACEHOLDER_PEAK_DB);
        const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
        buf.copyToChannel(data, 0);
        buffers[sid] = buf;
        const ptl = analyzeBuffer(data, ctx.sampleRate, placeholderOnsets(sid, song, shape));
        if (INSTRUMENT_KIND[sid as InstrumentId] !== 'percussion') fillRing(ptl);
        timelines[sid] = ptl;
        sources[sid] = 'placeholder';
      }
      done++;
      onProgress({ phase: 'decode', pct: decodePct(done, ids.length), done, total: ids.length });
      await new Promise((r) => setTimeout(r, 0)); // 화면이 멈추지 않게 양보
    }
    const out = { songId: song.id, buffers, timelines, sources };
    this.cache.set(key, out);
    // 오래된 곡부터 버린다(지금 곡은 남긴다)
    for (const k of [...this.cache.keys()]) {
      if (this.cache.size <= CACHE_SONGS) break;
      if (this.cache.get(k)!.songId !== song.id) this.cache.delete(k);
    }
    return out;
  }

  /** 솔로 크기 맞춤값 = 합주 크기 − 스템 크기(사전 계산, 7.5절) */
  private computeSoloComp() {
    const own = this.instruments();
    const ins = own.map((i) => this.stems[i].timeline!);
    const mixPow = ins.reduce((a, tl) => a + Math.pow(10, tl.loudnessDb / 10), 0);
    const mixDb = 10 * Math.log10(mixPow);
    for (const i of own) this.stems[i].soloCompDb = mixDb - this.stems[i].timeline!.loudnessDb;
  }

  get songConfig() {
    return this.song;
  }

  // ───────── CI 소리 체험(보코더) ─────────
  setVocoder(p: Partial<VocoderOptions & { on: boolean }>) {
    const next = { ...this.state.vocoder, ...p };
    this.patch({ vocoder: next });
    if (!this.ctx) return;
    const old = this.vocoder;
    const changed = !old || p.channels !== undefined || p.carrier !== undefined;
    if (next.on && changed) {
      // 새 보코더를 만들고 50 ms 뒤 옛것을 치운다(교대 중 끊김 없게)
      const v = new Vocoder(this.ctx, next);
      this.master.connect(v.input);
      v.output.connect(this.wet);
      this.vocoder = v;
      if (old) window.setTimeout(() => old.dispose(), 50);
    }
    this.ramp(this.dry.gain, next.on ? 0 : 1, 0.015);
    this.ramp(this.wet.gain, next.on ? 1 : 0, 0.015);
    if (!next.on && old) {
      this.vocoder = null;
      window.setTimeout(() => old.dispose(), 120);
    }
  }

  timeline(id: StemId): Timeline | null {
    return this.stems[id]?.timeline ?? null;
  }

  analyser(id: StemId): AnalyserNode | null {
    return this.stems[id]?.analyser ?? null;
  }

  // ───────── 곡 보정 곡선(gainEnvelope) ─────────
  /** 지금 곡 곡선의 게인(dB). 곡선이 없으면 0 */
  get songEnvDb(): number {
    return this.ctx ? 20 * Math.log10(Math.max(1e-6, this.songEnv.gain.value)) : 0;
  }

  /** 멈춘 상태: 곡 위치 pos의 값으로 짧게 옮긴다(곡 불러오기·일시정지·찾기·구간 바꿈) */
  private setEnvStatic(pos: number) {
    if (!this.ctx) return;
    this.envCursor = null;
    const g = this.songEnv.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(dbToLin(envelopeDb(this.song, pos)), t + 0.02);
  }

  /** 재생 시작: 지금 값에서 pos의 값으로 start(컨텍스트 시각)까지 이어 붙인 뒤 곡선을 예약한다 */
  private startEnv(pos: number, start: number) {
    const e = this.song?.gainEnvelope;
    const g = this.songEnv.gain;
    const now = this.ctx!.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(dbToLin(envelopeDb(this.song, pos)), start);
    this.envCursor = e ? { t: start, pos } : null;
    this.pumpEnv();
  }

  /**
   * 곡선을 앞으로 3초 치 예약한다(재생 중 감시 타이머가 계속 부른다). dB로 직선 = 진폭으로는 지수이므로 0.1초 단위로 잘라 선형 램프를 잇는다.
   * 반복 구간 끝에서는 10 ms 램프로 곡 처음 값으로 돌아간다(오디오 소스의 반복과 같은 시각).
   */
  private pumpEnv() {
    const c = this.envCursor;
    const e = this.song?.gainEnvelope;
    if (!c || !e || !this.ctx || !this.state.playing) return;
    const g = this.songEnv.gain;
    const until = this.ctx.currentTime + 3;
    const last = e[e.length - 1].t;
    const L = this.loopRegion && this.loopRegion.end - this.loopRegion.start > 0.3 ? this.loopRegion : null;
    let { t, pos } = c;
    while (t < until) {
      const regionEnd = L ? L.end : Infinity;
      if (pos >= last) {
        // 곡선이 끝난 뒤는 값이 일정하다. 반복이 없으면 더 예약할 게 없다
        if (!L) { t = Infinity; break; }
        t += regionEnd - pos;
        pos = regionEnd;
      } else {
        const step = Math.min(0.1, last - pos, regionEnd - pos);
        t += step;
        pos += step;
        g.linearRampToValueAtTime(dbToLin(envelopeDb(this.song, pos)), t);
      }
      if (L && pos >= L.end - 1e-9) {
        g.setValueAtTime(dbToLin(envelopeDb(this.song, L.end)), t);
        g.linearRampToValueAtTime(dbToLin(envelopeDb(this.song, L.start)), t + 0.01);
        pos = L.start;
      }
    }
    this.envCursor = { t, pos };
  }

  // ───────── (3) 재생 ─────────
  play(offset?: number) {
    if (!this.ctx || !this.ready) return;
    this.stopClip();
    this.wake();
    let off = offset ?? this.pausedAt;
    const dur = this.state.duration;
    const sec = this.state.section;
    const region = sec ? { start: sec.start, end: sec.end } : { start: 0, end: dur };
    if (off < region.start || off >= region.end - 0.05) off = region.start;
    this.loopRegion = this.state.repeat ? region : null;
    const t0 = this.ctx.currentTime + 0.05; // 모든 스템을 같은 시각에 시작
    for (const id of this.activeStems()) {
      const s = this.stems[id];
      if (s.src) {
        const old = s.src;
        old.onended = () => old.disconnect();
        old.stop(t0); // 새 소스와 같은 시각에 교대(무음 구간 없음)
      }
      s.src = new AudioBufferSourceNode(this.ctx, {
        buffer: s.buffer,
        loop: !!this.loopRegion,
        loopStart: this.loopRegion?.start ?? 0,
        loopEnd: this.loopRegion?.end ?? 0,
      });
      s.src.connect(s.mute);
      s.src.start(t0, off);
    }
    this.startCtxTime = t0;
    this.startOffset = off;
    this.patch({ playing: true });
    this.startEnv(off, t0);
    this.startMonitor();
  }

  pause() {
    if (!this.ctx) return;
    this.pausedAt = this.position();
    this.stopSources();
    this.patch({ playing: false });
    this.setEnvStatic(this.pausedAt);
    this.sleepSoon();
  }

  togglePlay() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(t: number) {
    const clamped = Math.max(0, Math.min(t, this.state.duration - 0.05));
    this.pausedAt = clamped;
    if (this.state.playing) this.play(clamped);
    else this.setEnvStatic(clamped);
  }

  /** 구간 선택(null = 전체). repeat = 그 구간을 반복 */
  setSection(section: SectionDef | null, repeat: boolean) {
    const changed = section?.id !== this.state.section?.id;
    this.patch({ section, repeat });
    const start = section ? section.start : 0;
    if (this.state.playing) this.play(changed ? start : this.position());
    else if (changed) {
      this.pausedAt = start;
      this.setEnvStatic(start);
    }
  }

  private stopSources() {
    for (const id of ALL_STEMS) {
      const s = this.stems[id];
      if (s?.src) {
        try {
          s.src.stop();
        } catch {
          /* 이미 멈춤 */
        }
        s.src.disconnect();
        s.src = null;
      }
    }
    this.stopMonitor();
  }

  /** 재생 위치(스피커 지연 미반영). 일시정지·구간 처리용 */
  position(): number {
    if (!this.ctx || !this.state.playing) return this.pausedAt;
    return this.fold(this.ctx.currentTime - this.startCtxTime + this.startOffset);
  }

  private fold(t: number) {
    const L = this.loopRegion;
    if (L && t >= L.end) t = L.start + ((t - L.start) % (L.end - L.start));
    return Math.max(0, t);
  }

  // ───────── (4) 지연 보정: 시각 계산 함수는 하나 ─────────
  /** 지금 스피커에서 나는 소리의 컨텍스트 시각 */
  audibleCtxTime(withUserOffset = true): number {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const userOffsetSec = withUserOffset ? profileStore.get().sync.userOffsetMs / 1000 : 0; // + = 그림을 더 늦춤
    const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.contextTime && ts.contextTime > 0 && ts.performanceTime) {
      const viaTs = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
      // 사파리(18.6에서 확인)는 getOutputTimestamp가 지금 시각을 그대로 돌려줘 출력 지연이 빠진다.
      // 이렇게 지금 시각과 거의 같으면 믿지 않고, 아래의 지연 값(baseLatency + outputLatency)으로 보정한다.
      if (ctx.currentTime - viaTs > 0.001) return viaTs - userOffsetSec;
    }
    const out = typeof ctx.outputLatency === 'number' ? ctx.outputLatency : 0;
    return ctx.currentTime - (ctx.baseLatency || 0) - out - userOffsetSec;
  }

  /** 지금 들리는 곡 위치(초). 레인·연주자 애니메이션·탐색 보기 모두 이 값을 쓴다 */
  songTime(): number {
    if (!this.ctx || !this.state.playing) return this.pausedAt;
    const t = this.audibleCtxTime() - this.startCtxTime + this.startOffset;
    if (t < this.startOffset) return this.startOffset;
    return this.fold(t);
  }

  /** 연주자 그림 움직임 크기(0–1): 미리 분석한 RMS × 사용자 볼륨 × 켬/끔(5.2절) */
  level(id: InstrumentId): number {
    if (!this.state.playing || !this.state.on[id]) return 0;
    const s = this.stems[id];
    if (!s) return 0;
    return Math.min(1, rmsAt(s.timeline ?? undefined, this.songTime()) * dbToLin(s.appliedDb));
  }

  latencyInfo() {
    const c = this.ctx;
    return {
      sampleRate: c?.sampleRate ?? null,
      baseLatency: c?.baseLatency ?? null,
      outputLatency: c && typeof c.outputLatency === 'number' ? c.outputLatency : null,
      outputTimestamp: !!c?.getOutputTimestamp,
    };
  }

  // ───────── 솔로 · 켜고 끄기 ─────────
  private applyOn(id: InstrumentId, on: boolean, fade = RAMP) {
    const g = this.stems[id].mute.gain;
    const t = this.ctx!.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(on ? 1 : 0, t + Math.max(fade, 0.001));
  }

  private setOnMap(on: Record<InstrumentId, boolean>, soloSet: InstrumentId[]) {
    if (!this.ctx) return;
    this.patch({ on, solo: soloSet.length === 1 ? soloSet[0] : null, soloSet });
    for (const i of ALL_INSTRUMENTS) this.applyOn(i, on[i]);
    this.applySettings(); // 솔로 크기 맞춤 반영
  }

  /** 한 악기만(솔로). null이면 모두 함께 */
  solo(id: InstrumentId | null) {
    if (id === null) return this.allOn();
    this.setSolo([id]);
  }

  /** 골라 듣기: 고른 악기들만 듣는다. 비어 있으면 모두 함께 */
  setSolo(ids: InstrumentId[]) {
    if (ids.length === 0) return this.allOn();
    this.stopAlternate();
    const on = allInst(false);
    for (const i of ids) on[i] = true;
    this.setOnMap(on, [...ids]);
  }

  setOn(id: InstrumentId, value: boolean) {
    this.setOnMap({ ...this.state.on, [id]: value }, []);
  }

  allOn() {
    this.stopAlternate();
    this.setOnMap(allInst(true), []);
  }

  setBypass(v: boolean) {
    this.patch({ bypass: v });
    this.applySettings();
  }

  // ───────── 번갈아 듣기: 한 악기를 2마디마다 켰다 껐다(5.1절) ─────────
  private altTimer: number | null = null;
  startAlternate(id: InstrumentId) {
    this.stopAlternate();
    if (!this.song) return;
    const bar = beatToSec(this.song, this.song.meter) - beatToSec(this.song, 0);
    const period = bar * 2;
    this.patch({ alternating: id });
    this.setOnMap(allInst(true), []);
    let last: boolean | null = null;
    this.altTimer = window.setInterval(() => {
      if (!this.state.playing) return;
      const t = this.position() - this.song!.startOffsetSec;
      const on = Math.floor(t / period) % 2 === 0;
      if (on !== last) {
        last = on;
        this.patch({ on: { ...this.state.on, [id]: on } });
        this.applyOn(id, on);
        this.updateBassOct();
      }
    }, 30);
  }

  stopAlternate() {
    if (this.altTimer !== null) window.clearInterval(this.altTimer);
    this.altTimer = null;
    if (this.state.alternating) this.patch({ alternating: null });
  }

  // ───────── 재생 감시(곡 끝, 구간 끝) ─────────
  private startMonitor() {
    this.stopMonitor();
    this.monitorTimer = window.setInterval(() => {
      this.pumpEnv();
      if (!this.state.playing || this.loopRegion) return;
      const end = this.state.section ? this.state.section.end : this.state.duration;
      const raw = this.ctx!.currentTime - this.startCtxTime + this.startOffset;
      if (raw >= end) {
        this.pause();
        this.pausedAt = this.state.section ? this.state.section.start : 0;
        this.setEnvStatic(this.pausedAt);
      }
    }, 50);
  }
  private stopMonitor() {
    if (this.monitorTimer !== null) window.clearInterval(this.monitorTimer);
    this.monitorTimer = null;
  }

  // ───────── 클립(단서 질문 A/B, 보정 미리 듣기) ─────────
  /**
   * 마스터 크기와 라우팅(모노/스테레오, 좌우)만 적용하고 EQ·믹스·저음 도움은 적용하지 않는다(4.4절).
   * 다른 클립이나 곡 재생은 멈춘다.
   */
  playClip(buffer: AudioBuffer, id: string, opts: { loop?: boolean; onEnded?: () => void } = {}) {
    if (!this.ctx) return;
    // 탭 안에서 불리므로 여기서 다시 켠다(iOS는 멈춤·interrupted 상태가 될 수 있다)
    if (this.state.playing) this.pause();
    this.stopClip();
    this.wake();
    const g = new GainNode(this.ctx, { gain: 1 });
    const src = new AudioBufferSourceNode(this.ctx, { buffer, loop: !!opts.loop });
    src.connect(g).connect(this.clipIn);
    src.onended = () => {
      if (this.clipSrc === src) {
        this.clipSrc = null;
        this.patch({ clip: null });
        opts.onEnded?.();
        this.sleepSoon();
      }
      g.disconnect();
    };
    src.start(this.ctx.currentTime + 0.02);
    this.clipSrc = src;
    this.clipGain = g;
    this.patch({ clip: id });
  }

  stopClip() {
    if (this.clipSrc) {
      const src = this.clipSrc;
      this.clipSrc = null;
      const g = this.clipGain!;
      const t = this.ctx!.currentTime;
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 0.01);
      try {
        src.stop(t + 0.012);
      } catch {
        /* 무시 */
      }
      this.patch({ clip: null });
      this.sleepSoon();
    }
  }

  // ───────── 화면-소리 맞추기: 0.6초 간격 짧은 소리(7.4절) ─────────
  private getBurst(): AudioBuffer {
    if (this.burst) return this.burst;
    const ctx = this.ctx!;
    const n = Math.round(0.12 * ctx.sampleRate);
    const data = new Float32Array(n);
    let b = 0;
    for (let i = 0; i < n; i++) {
      // 짧은 핑크풍 잡음 버스트(슬랩 톤 자리표시)
      b = 0.97 * b + (Math.random() * 2 - 1) * 0.3;
      data[i] = b * Math.exp(-i / ctx.sampleRate / 0.03) * 0.9;
    }
    this.burst = ctx.createBuffer(1, n, ctx.sampleRate);
    this.burst.copyToChannel(data, 0);
    return this.burst;
  }

  playBurst(at?: number) {
    if (!this.ctx) return;
    this.wake();
    if (this.syncTimer === null && !this.state.playing && !this.clipSrc) this.sleepSoon();
    const src = new AudioBufferSourceNode(this.ctx, { buffer: this.getBurst() });
    src.connect(this.clipIn);
    src.start(at ?? this.ctx.currentTime + 0.02);
  }

  startSyncClicks(interval = 0.6) {
    if (!this.ctx) return;
    this.stopSyncClicks();
    if (this.state.playing) this.pause();
    this.syncInterval = interval;
    this.syncStart = this.ctx.currentTime + 0.1;
    let next = 0;
    const schedule = () => {
      const horizon = this.ctx!.currentTime + 0.3;
      while (this.syncStart + next * interval < horizon) {
        this.playBurst(this.syncStart + next * interval);
        next++;
      }
    };
    schedule();
    this.syncTimer = window.setInterval(schedule, 100);
  }

  stopSyncClicks() {
    if (this.syncTimer !== null) window.clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.sleepSoon();
  }

  /** 깜빡임 표시용: 지금 들리는 클릭으로부터 지난 시간(초). 클릭 중이 아니면 null */
  /** 탭으로 맞추기: 지금 누른 순간이 가장 가까운 클릭보다 몇 초 늦은지(− = 빠름). 사용자 보정값은 빼고 잰다 */
  syncTapError(): number | null {
    if (this.syncTimer === null) return null;
    const t = this.audibleCtxTime(false) - this.syncStart;
    if (t < -this.syncInterval / 2) return null;
    const k = Math.round(t / this.syncInterval);
    return t - k * this.syncInterval;
  }

  syncPhase(): number | null {
    if (this.syncTimer === null) return null;
    const t = this.audibleCtxTime() - this.syncStart;
    if (t < 0) return null;
    return t % this.syncInterval;
  }

  /** 단서 질문 편집본 등 버퍼를 만들 때 쓰는 샘플레이트 */
  get sampleRate() {
    return this.ctx?.sampleRate ?? 48000;
  }

  /** 곡의 구간 목록(초) */
  sections(songId: SongId): SectionDef[] {
    const song = SONGS[songId];
    const lines = song.lines.map((l) => ({
      id: l.id,
      label: l.label,
      start: beatToSec(song, l.startBeat),
      end: beatToSec(song, l.endBeat),
    }));
    return lines;
  }
}

/**
 * 파일을 받으며 진행(받은 바이트, 전체 바이트)을 알린다. 전체 크기는 Content-Length로 알고,
 * 헤더가 없거나 압축 전송(Content-Encoding)이라 받은 바이트와 크기가 어긋나면 null(모름)로 알린다.
 */
export async function fetchBytes(url: string, signal: AbortSignal, onProgress: (loaded: number, total: number | null) => void): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const len = Number(res.headers.get('content-length'));
  const total = Number.isFinite(len) && len > 0 && !res.headers.get('content-encoding') ? len : null;
  onProgress(0, total);
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress(buf.byteLength, total ?? buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out.buffer;
}

function toMono(ctx: AudioContext, b: AudioBuffer): AudioBuffer {
  if (b.numberOfChannels === 1) return b;
  const out = ctx.createBuffer(1, b.length, b.sampleRate);
  const d = out.getChannelData(0);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const ch = b.getChannelData(c);
    for (let i = 0; i < ch.length; i++) d[i] += ch[i] / b.numberOfChannels;
  }
  return out;
}

/** 피크를 목표 dBFS로 맞춘다 */
export function normalizePeak(data: Float32Array, targetDb: number) {
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  if (!peak) return;
  const g = dbToLin(targetDb) / peak;
  for (let i = 0; i < data.length; i++) data[i] *= g;
}

/** 소리가 나는 부분의 RMS를 목표 dBFS로 맞춘다 */
export function normalizeTo(data: Float32Array, targetDb: number) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i] * data[i];
    if (v > 1e-7) {
      s += v;
      n++;
    }
  }
  if (!n) return;
  const cur = 10 * Math.log10(s / n);
  const g = dbToLin(targetDb - cur);
  for (let i = 0; i < data.length; i++) data[i] *= g;
}

export const engine = new AudioEngine();
if (import.meta.env.DEV) (window as unknown as { __engine: AudioEngine }).__engine = engine;
