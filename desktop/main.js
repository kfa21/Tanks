// TankForge desktop launcher (Windows 10/11).
// Serves the bundled single-file app on loopback and opens a chromeless window.
// Built to a standalone .exe with: bun build --compile desktop/main.js --outfile dist/TankForge.exe
import appHtml from './app-html.js';

const args = process.argv.slice(2);
const noOpen = args.includes('--no-open');
const wanted = Number(args.find((a) => /^\d+$/.test(a))) || 4571;

let server = null;
let port = wanted;
for (let p = wanted; p < wanted + 25 && !server; p++) {
  try {
    server = Bun.serve({
      hostname: '127.0.0.1',
      port: p,
      fetch(req) {
        const url = new URL(req.url);
        if (url.pathname === '/health') return new Response('ok', { headers: { 'content-type': 'text/plain' } });
        if (url.pathname === '/favicon.ico') return new Response(null, { status: 204 });
        return new Response(appHtml, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
          },
        });
      },
    });
    port = p;
  } catch (e) {
    // port busy - try the next one
  }
}

if (!server) {
  console.error('TankForge: no free local port available (tried ' + wanted + '-' + (wanted + 24) + ')');
  process.exit(1);
}

const url = `http://127.0.0.1:${port}/`;
console.log('');
console.log('  TankForge - storage tank design & construction suite');
console.log('  ---------------------------------------------------');
console.log('  Running at ' + url);
console.log('  Close this window (or press Ctrl+C) to stop.');
console.log('');

function openBrowser(target) {
  const candidates = [
    process.env['ProgramFiles(x86)'] && `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
    process.env.ProgramFiles && `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
    process.env.ProgramFiles && `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env['ProgramFiles(x86)'] && `${process.env['ProgramFiles(x86)']}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);

  for (const exe of candidates) {
    try {
      Bun.spawn([exe, `--app=${target}`, '--window-size=1540,980', '--disable-features=Translate'], {
        stdout: 'ignore', stderr: 'ignore',
      });
      return true;
    } catch (e) {
      // try next browser
    }
  }
  try {
    Bun.spawn(['cmd', '/c', 'start', '', target], { stdout: 'ignore', stderr: 'ignore' });
    return true;
  } catch (e) {
    console.log('Open this URL in your browser: ' + target);
    return false;
  }
}

if (!noOpen) openBrowser(url);

process.on('SIGINT', () => { server.stop(); process.exit(0); });
