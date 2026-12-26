// Builds docs/ (GitHub Pages) from the real app, with the phone line replaced by a simulation.
import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), w = root + '/web/', d = root + '/docs/';
for (const f of ['app.js', 'styles.css', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.json', 'preview.png']) fs.copyFileSync(w + f, d + f);
fs.copyFileSync(root + '/tools/demo/net.js', d + 'net.js');
fs.writeFileSync(d + 'index.html', fs.readFileSync(w + 'index.html', 'utf8').replace('<title>AI Message On Hold</title>', '<title>AI Message On Hold: Demo</title>').replace('content="preview.png"', 'content="https://jamesonflex.github.io/AI-Message-On-Hold/preview.png"').replace('</head>', '<script src="analytics.js"></script>\n</head>'));
fs.writeFileSync(d + '.nojekyll', ''); console.log('docs/ built');
