import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// 주소를 # 없는 형태로 맞춘다(App이 그리기 전에).
// 1) public/404.html이 넘긴 주소: /?p=/room/hbd  → /room/hbd
// 2) 예전에 퍼진 해시 주소:      /#/room/hbd    → /room/hbd  (해시 안의 ?only=1 같은 값도 옮긴다)
// 같은 페이지에서 #/… 링크로 옮겨 가도(새로 불러오지 않음) 똑같이 바꾸고 화면을 옮긴다
window.addEventListener('hashchange', () => {
  if (!window.location.hash.startsWith('#/')) return;
  normalizeUrl();
  window.dispatchEvent(new PopStateEvent('popstate'));
});

normalizeUrl();
function normalizeUrl() {
  const url = new URL(window.location.href);
  let path: string | null = null;
  let hashQuery = '';
  const p = url.searchParams.get('p');
  if (p && p.startsWith('/')) {
    path = p;
    url.searchParams.delete('p');
  } else if (url.hash.startsWith('#/')) {
    const h = url.hash.slice(1);
    const i = h.indexOf('?');
    path = i < 0 ? h : h.slice(0, i);
    hashQuery = i < 0 ? '' : h.slice(i + 1);
  }
  if (path === null) return;
  const sp = new URLSearchParams(url.search);
  new URLSearchParams(hashQuery).forEach((v, k) => sp.set(k, v));
  const qs = sp.toString();
  window.history.replaceState(window.history.state, '', path + (qs ? `?${qs}` : ''));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
