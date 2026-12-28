// Builds docs/ (GitHub Pages) from the real app, with the phone line replaced by a simulation.
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), w = root + '/web/', d = root + '/docs/';
for (const f of ['app.js', 'styles.css', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.json', 'preview.png', 'legal.html', 'figtree.woff2']) fs.copyFileSync(w + f, d + f);
fs.copyFileSync(root + '/tools/demo/net.js', d + 'net.js'); for (const f of ['insights.js', 'hours.js']) fs.copyFileSync(root + '/server/' + f, d + f);
fs.writeFileSync(d + 'index.html', fs.readFileSync(w + 'index.html', 'utf8').replace('<title>AI Message On Hold</title>', '<title>AI Message On Hold: Demo</title>').replace('content="preview.png"', 'content="https://jamesonflex.github.io/AI-Message-On-Hold/preview.png"').replace('</head>', '<script src="analytics.js"></script>\n</head>'));
// A new address for every build, so phones never mix old and new files.
const v = crypto.createHash('sha256').update(['app.js', 'net.js', 'insights.js', 'hours.js', 'styles.css'].map(f => fs.readFileSync(d + f)).join('')).digest('hex').slice(0, 8), sub = (f, l) => { let t = fs.readFileSync(d + f, 'utf8'); for (const x of l) t = t.replace(new RegExp(`(["'](?:\\./)?${x.replace('.', '\\.')})(["'])`, 'g'), `$1?v=${v}$2`); fs.writeFileSync(d + f, t); };
sub('app.js', ['net.js']); sub('net.js', ['insights.js', 'hours.js']); sub('hours.js', ['insights.js']); sub('index.html', ['app.js', 'styles.css']);
fs.writeFileSync(d + '.nojekyll', ''); console.log('docs/ built');
