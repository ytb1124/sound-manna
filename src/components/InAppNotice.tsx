// 앱 안 브라우저(카카오톡·인스타그램·페이스북·네이버·라인 등)에서는 소리가 불안정할 수 있어 기본 브라우저로 열기를 권한다.
import { useState } from 'react';
import { tx } from '../i18n';
import { copyText, detectInApp, openExternalAction } from '../utils/inApp';

const DISMISS_KEY = 'cihall.inAppNotice.dismissed';
const dismissedBefore = () => {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
};

export function InAppNotice() {
  const info = detectInApp(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const [hidden, setHidden] = useState(dismissedBefore);
  const [copied, setCopied] = useState<null | boolean>(null);
  if (!info || hidden) return null;

  const copy = async () => setCopied(await copyText(window.location.href));
  const open = () => {
    const act = openExternalAction(info, window.location.href);
    if (act.type === 'copy') {
      void copy();
      return;
    }
    window.location.href = act.href;
    // 1.5초 뒤에도 이 화면이 그대로 보이면 열리지 않은 것이니 주소를 복사해 준다
    window.setTimeout(() => {
      if (document.visibilityState === 'visible') void copy();
    }, 1500);
  };

  return (
    <div className="card card-soft stack" role="note" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <p className="small" style={{ margin: 0, flex: 1 }}>
          {tx('사파리나 크롬에서 열면 소리가 더 안정적이에요.', 'Sound is more stable when you open this in Safari or Chrome.')}
        </p>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-label={tx('안내 닫기', 'Close this notice')}
          onClick={() => {
            try {
              sessionStorage.setItem(DISMISS_KEY, '1');
            } catch {
              /* 무시 */
            }
            setHidden(true);
          }}
        >
          ×
        </button>
      </div>
      <div>
        <button type="button" className="btn btn-primary" style={{ minHeight: 48 }} onClick={open}>
          {tx('기본 브라우저로 열기', 'Open in default browser')}
        </button>
      </div>
      {copied !== null && (
        <p className="small" role="status" style={{ margin: 0 }}>
          {copied
            ? tx('링크를 복사했어요. 사파리에 붙여 넣어 주세요.', 'Link copied. Please paste it into Safari.')
            : tx('링크를 복사하지 못했어요. 주소창의 주소를 직접 복사해 주세요.', "Couldn't copy the link. Please copy the address yourself.")}
        </p>
      )}
      {(copied !== null || (info.ios && info.kind === 'other')) && (
        <p className="small muted" style={{ margin: 0 }}>
          {tx('오른쪽 위 ⋯ 메뉴 → \'외부 브라우저로 열기\'도 돼요.', "You can also use the ⋯ menu at the top right → 'Open in external browser'.")}
        </p>
      )}
    </div>
  );
}
