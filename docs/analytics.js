// Google Analytics 4 for the public demo only. Paste the Measurement ID (G-XXXXXXX) between the quotes to turn it on.
// Nothing loads until the visitor says yes. The live app never loads analytics, because it shows caller phone numbers.
const GA_ID = '';
window.track = () => {};
(() => {
  if (!GA_ID) return; const key = 'aimoh-stats'; let said = null; try { said = localStorage.getItem(key); } catch {}
  const on = () => { const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.append(s); window.dataLayer = []; window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); gtag('config', GA_ID); window.track = n => gtag('event', n); };
  if (said === 'yes') return on(); if (said === 'no') return;
  addEventListener('DOMContentLoaded', () => { const d = document.createElement('dialog'); d.setAttribute('aria-label', 'Visit statistics'); d.innerHTML = '<form method="dialog"><h2>Count this visit?</h2><p class="dim">Google Analytics cookies tell us how the demo is used. The demo works the same either way.</p><button value="yes">Yes, count it</button><button value="no">No thanks</button></form>'; d.onclose = () => { const v = d.returnValue === 'yes' ? 'yes' : 'no'; try { localStorage.setItem(key, v); } catch {} if (v === 'yes') on(); d.remove(); }; document.body.append(d); d.show(); d.style.cssText = 'position:fixed;inset:auto 0 16px;margin:auto;z-index:30'; });
})();
