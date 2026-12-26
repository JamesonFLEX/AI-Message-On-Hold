// Google Analytics 4 for the public demo only. Paste the Measurement ID (G-XXXXXXX) between the quotes to turn it on.
// The live phone app never loads analytics, because it shows caller phone numbers.
const GA_ID = '';
window.track = () => {};
if (GA_ID) { const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.append(s); window.dataLayer = []; window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); gtag('config', GA_ID); window.track = n => gtag('event', n); }
