// Demo server of the probe: logs every request as it arrives and stores the app's report.
const http = require('http');
const fs = require('fs');
const out = process.argv[2];
const arrivals = [];
http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
        const body = Buffer.concat(chunks).toString('latin1');
        if (url.pathname === '/report') {
            fs.writeFileSync(out, JSON.stringify({report: JSON.parse(Buffer.concat(chunks).toString('utf8')), arrivals}, null, 1));
            return res.end('ok');
        }
        if (url.pathname === '/log') { console.log('app:', body); return res.end('ok'); }
        if (url.pathname === '/file') {
            const size = Number(url.searchParams.get('size'));
            res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': size});
            return res.end(Buffer.alloc(size, 120));
        }
        const status = /^\/status\/(\d+)/.exec(url.pathname);
        if (status) {
            const type = url.searchParams.get('type');
            res.writeHead(Number(status[1]), {'X-Probe': 'yes', 'Set-Cookie': ['a=1', 'b=2'], ...(type ? {'Content-Type': type} : {})});
            return res.end(status[1] === '204' ? undefined : '{"code":' + status[1] + '}');
        }
        arrivals.push({method: req.method, url: req.url, contentType: req.headers['content-type'], auth: !!req.headers.authorization, bytes: chunks.reduce((n, c) => n + c.length, 0), allBytes: chunks.length > 0 && Buffer.concat(chunks).includes(Buffer.from([...Array(256).keys()])), body: body.slice(0, 700)});
        const redirect = /^\/redirect\/(\d+)/.exec(url.pathname);
        if (redirect) {
            res.writeHead(Number(redirect[1]), {Location: `http://${req.headers.host}/upload${url.search}`, 'Content-Length': 0});
            return res.end();
        }
        const post = req.method === 'POST';
        res.writeHead(post ? 200 : 405, {'Content-Type': 'application/json', ...(post ? {} : {Allow: 'POST'})});
        res.end(JSON.stringify({method: req.method, body}));
    });
}).listen(19076, '127.0.0.1', () => console.log('probe server listening'));
