// 앱 안 브라우저(인앱) 판별과 "기본 브라우저로 열기" 주소 만들기. 순수 함수라 따로 확인할 수 있다.

export type InAppKind = 'kakao' | 'line' | 'other';
export interface InAppInfo {
  kind: InAppKind;
  ios: boolean;
  android: boolean;
}

const IN_APP_RE = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|\bDaumApps|\bLine\//i;

/** 앱 안 브라우저면 정보를, 아니면 null */
export function detectInApp(ua: string): InAppInfo | null {
  if (!IN_APP_RE.test(ua)) return null;
  const kind: InAppKind = /KAKAOTALK/i.test(ua) ? 'kakao' : /\bLine\//i.test(ua) ? 'line' : 'other';
  return { kind, ios: /iPhone|iPad|iPod/i.test(ua), android: /Android/i.test(ua) };
}

export type OpenAction = { type: 'navigate'; href: string } | { type: 'copy' };

/** 앱 안 브라우저에서 기본 브라우저로 여는 방법. 믿을 만한 방법이 없으면 주소 복사 */
export function openExternalAction(info: InAppInfo, url: string): OpenAction {
  if (info.kind === 'kakao') return { type: 'navigate', href: 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url) };
  if (info.kind === 'line') {
    const u = new URL(url);
    u.searchParams.set('openExternalBrowser', '1');
    return { type: 'navigate', href: u.toString() };
  }
  if (info.android) {
    const u = new URL(url);
    const target = u.host + u.pathname + u.search;
    return { type: 'navigate', href: `intent://${target}#Intent;scheme=${u.protocol.replace(':', '')};S.browser_fallback_url=${encodeURIComponent(url)};end` };
  }
  return { type: 'copy' };
}

/** 주소 복사(clipboard, 안 되면 execCommand) */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 방법으로 */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
