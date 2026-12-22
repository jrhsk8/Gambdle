// Copies GAME_VERSION from src/core.js to the two other places that need it. Run after changing it:
//   npm run stamp
//   version.txt   tells tabs that are already open that there's a newer version
//   index.html    adds ?v=1.107 to every script and stylesheet, so a browser never mixes files saved
//                 from an old version with new ones
// npm test calls versionProblems() and fails if either was missed.

const fs = require('fs');
const path = require('path');

const at = f => path.join(__dirname, '..', '..', f);
const read = f => fs.readFileSync(at(f), 'utf8');
const gameVersion = () => read('src/core.js').match(/GAME_VERSION = 'v([^']+)'/)[1];
const stampHTML = (html, v) => html.replace(/((?:src|href)="src\/[^"?]+\.(?:js|css))(?:\?v=[^"]*)?"/g, `$1?v=${v}"`);

function versionProblems() {
  const v = gameVersion(), html = read('index.html'), problems = [];
  if (read('version.txt').trim() !== 'v' + v) problems.push('version.txt');
  if (stampHTML(html, v) !== html) problems.push('index.html');
  return problems;
}

if (require.main === module) {
  const v = gameVersion();
  fs.writeFileSync(at('version.txt'), 'v' + v + '\n');
  fs.writeFileSync(at('index.html'), stampHTML(read('index.html'), v));
  console.log(`version.txt and index.html now say ${v}`);
}

module.exports = { versionProblems };
