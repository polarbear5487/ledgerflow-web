import { useEffect } from 'react';

export function feedbackMode() {
  if (typeof navigator.vibrate === 'function') return 'vibrate';
  // WebKit 17.4+ may expose native switch feedback on touch devices.
  if (navigator.maxTouchPoints > 0 && 'switch' in document.createElement('input')) return 'switch';
  return 'visual';
}

export function pulse(host: HTMLElement) {
  try {
    const mode = feedbackMode();
    if (mode === 'vibrate') {
      navigator.vibrate(12);
    } else if (mode === 'switch') {
      const control = document.createElement('input');
      control.type = 'checkbox';
      control.setAttribute('switch', '');
      control.setAttribute('data-skip-haptic', '');
      control.tabIndex = -1;
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none;width:1px;height:1px;overflow:hidden';
      label.append(control);
      host.append(label);
      try { label.click(); } finally { label.remove(); }
    }
  } catch { /* A device may block haptic feedback. Actions must still work. */ }
}

export function useHaptics(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    function tap(e: MouseEvent) {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const button = e.target.closest<HTMLElement>('button:enabled,input[type=checkbox]:enabled');
      if (!button || button.hasAttribute('data-skip-haptic')) return;
      pulse(button.closest('dialog') ?? document.body);
    }
    document.addEventListener('click', tap, true);
    return () => document.removeEventListener('click', tap, true);
  }, [enabled]);
}
