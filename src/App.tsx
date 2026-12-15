import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ResumeBanner, SoundGate } from './components/SoundGate';
import { useProfile } from './store/profile';
import { storageAvailable } from './store/storage';
import About from './screens/About';
import InstrumentGallery from './components/instruments/InstrumentGallery';
import Calibrate from './screens/calibrate/Calibrate';
import Probe from './screens/probe/Probe';
import Report from './screens/report/Report';
import Room from './screens/room/Room';
import Settings from './screens/Settings';
import Start from './screens/Start';
import Join from './screens/Join';
import SyncDebug from './screens/dev/SyncDebug';
import LyricsTap from './screens/dev/LyricsTap';
import { initResearch } from './store/research';
import { IS_PREVIEW, loadOverrides, useOverrides } from './store/textOverrides';
import { initPreview } from './preview';
import { Icon } from './components/ui/Icon';
import { setLang, tx, useLang } from './i18n';

// 사이트맵(구성안 3.1절). 주소는 # 없는 방식(/room/hbd). 정적 호스팅의 새로고침·직접 입력은 public/404.html과 main.tsx가 처리한다.

// 관리자 문구 수정 화면은 문구 목록이 커서 열 때만 불러온다
const Admin = lazy(() => import('./screens/admin/Admin'));

function TopBar() {
  const { pathname } = useLocation();
  // 단서 질문 중에는 다른 곳으로 새지 않게 메뉴를 줄인다
  const minimal = pathname.startsWith('/probe') || pathname.startsWith('/admin');
  // 관리자 화면은 한국어 문구만 다룬다
  const admin = pathname.startsWith('/admin');
  return (
    <header className="topbar">
      <NavLink to="/" className="brand" aria-label={tx('소리와 만나 처음으로', 'Sound Manna home')}>
        <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="8" fill="var(--primary)" />
          <circle cx="24" cy="40" r="9" fill="var(--on-primary)" />
          <rect x="31" y="14" width="5" height="27" rx="2.5" fill="var(--on-primary)" />
          <path d="M36 14c8 2 12 6 12 12" stroke="var(--on-primary)" strokeWidth="5" fill="none" strokeLinecap="round" />
        </svg>
        {tx('소리와 만나', 'Sound Manna')}
      </NavLink>
      {!minimal && (
        <nav aria-label={tx('주 메뉴', 'Main menu')}>
          <NavLink to="/room/hbd">{tx('만나 합주실', 'Manna Ensemble Room')}</NavLink>
          <NavLink to="/report">{tx('나의 청취 포인트', 'My Listening Points')}</NavLink>
          <NavLink to="/settings">{tx('설정', 'Settings')}</NavLink>
        </nav>
      )}
      {!admin && <LangSwitch />}
    </header>
  );
}

/** 우측 상단 언어 전환. 지금 언어가 아닌 쪽 이름을 그 언어로 보여 준다 */
function LangSwitch() {
  const lang = useLang();
  const next = lang === 'ko' ? 'en' : 'ko';
  return (
    <button
      type="button"
      className="lang-switch"
      lang={next}
      aria-label={next === 'en' ? 'Switch to English' : '한국어로 바꾸기'}
      onClick={() => setLang(next)}
    >
      <Icon name="globe" size={18} />
      {next === 'en' ? 'English' : '한국어'}
    </button>
  );
}

/** <html lang>과 탭 제목을 지금 언어에 맞춘다 */
function LangSync() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'ko' ? '소리와 만나' : 'Sound Manna';
  }, [lang]);
  return null;
}

function ThemeSync() {
  const p = useProfile();
  useEffect(() => {
    const el = document.documentElement;
    if (p.viz.theme === 'system') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', p.viz.theme);
    // 휴대폰 브라우저의 위쪽 색을 화면 바탕색에 맞춘다
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const paint = () => document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(el).getPropertyValue('--canvas').trim());
    paint();
    dark.addEventListener('change', paint);
    return () => dark.removeEventListener('change', paint);
  }, [p.viz.theme]);
  return null;
}

function StorageNotice() {
  if (storageAvailable()) return null;
  return (
    <p role="status" className="small" style={{ textAlign: 'center', padding: 8, background: 'var(--surface-strong)', margin: 0 }}>
      {tx('이 기기에서는 기록이 남지 않아요. 창을 닫으면 설정과 답이 사라져요.', "This device can't save your progress. Your settings and answers will be lost when you close this window.")}
    </p>
  );
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  // 관리자 미리보기 창: 문구는 관리자 화면이 보내 주고, 연구 데이터는 보내지 않는다
  useEffect(() => (IS_PREVIEW ? initPreview() : initResearch()), []);
  useEffect(() => void (IS_PREVIEW || loadOverrides()), []);
  useLang(); // 언어가 바뀌면 전체를 다시 그린다(문구는 tx()가 그릴 때 읽는다)
  useOverrides(); // 관리자가 고친 문구를 받아 오면 다시 그린다
  return (
    <BrowserRouter>
      <LangSync />
      <ThemeSync />
      <ScrollTop />
      {/* 해시 라우터와 충돌하지 않도록 href 대신 포커스 이동으로 건너뛴다 */}
      <button
        type="button"
        className="sr-only skip-link"
        onClick={() => document.getElementById('main')?.focus()}
      >
        {tx('본문으로 건너뛰기', 'Skip to main content')}
      </button>
      <TopBar />
      <StorageNotice />
      <ResumeBanner />
      <div id="main" tabIndex={-1} style={{ outline: 'none' }}>
        <Routes>
          <Route path="/" element={<Start />} />
          <Route path="/calibrate" element={<SoundGate><Calibrate /></SoundGate>} />
          <Route path="/calibrate/:step" element={<SoundGate><Calibrate /></SoundGate>} />
          <Route path="/room/:song" element={<SoundGate><Room /></SoundGate>} />
          <Route path="/room" element={<Navigate to="/room/hbd" replace />} />
          <Route path="/probe/:set" element={<SoundGate><Probe /></SoundGate>} />
          <Route path="/report" element={<Report />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/about" element={<About />} />
          <Route path="/join" element={<Join />} />
          <Route path="/admin" element={<Suspense fallback={<p className="page muted">불러오는 중…</p>}><Admin /></Suspense>} />
          {/* 개발용: 악기 UI 모든 상태 보기 */}
          {import.meta.env.DEV && <Route path="/dev/instruments" element={<InstrumentGallery />} />}
          {import.meta.env.DEV && <Route path="/dev/sync" element={<SyncDebug />} />}
          {import.meta.env.DEV && <Route path="/dev/lyrics-tap" element={<LyricsTap />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
