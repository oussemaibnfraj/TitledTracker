// Local preview only. Production uses plain static assets.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const types = {
  '.html': 'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.png':'image/png', '.webp':'image/webp', '.woff2':'font/woff2',
  '.svg':'image/svg+xml', '.json':'application/json'
};
const server = http.createServer((req,res) => {
  const url = req.url.split('?')[0];
  const file = url === '/' ? 'index.html' : url.slice(1);
  const type = types[path.extname(file)];
  if (!type || !/^(index\.html|(assets|js|css|data)\/[\w.-]+)$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  fs.readFile(path.join(__dirname,file), (err,data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':type,'Cache-Control':'no-cache'});
    res.end(data);
  });
});
server.listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port;
  console.log('TitledTracker is running at ' + url);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('explorer.exe',[url], () => {});
  }
});
