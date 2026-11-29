// iPhone has no app store build, so offer "Add to Home Screen": the site then opens full screen
// with its own icon, like an app. Shown only in iOS Safari, and only until dismissed.
import { useState } from 'react';

const KEY = 'dtgym.installHintDismissed';

function shouldShow(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === '1'; } catch { /* private mode */ }
  return ios && !standalone && !dismissed;
}

export function InstallHint() {
  const [show, setShow] = useState(shouldShow);
  if (!show) return null;
  const dismiss = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ }
    setShow(false);
  };
  return (
    <div className="notice row" style={{ justifyContent: 'space-between', marginBottom: 16 }} role="note">
      <span>On iPhone: tap <strong>Share</strong> <span aria-hidden="true">⎋</span> then <strong>Add to Home Screen</strong> to use DTGym like an app.</span>
      <button className="btn ghost" onClick={dismiss}>Got it</button>
    </div>
  );
}
