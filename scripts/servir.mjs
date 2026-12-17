#!/usr/bin/env node
// Servidor local simples para testar o site: npm run servir  ->  http://127.0.0.1:5173
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const PORTA = Number(process.env.PORT ?? 5173);
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8',
};

http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const arq = path.join(RAIZ, path.normalize(p).replace(/^([/\\])+/, ''));
    if (!arq.startsWith(RAIZ)) { res.writeHead(403).end(); return; }
    const dados = await fs.readFile(arq);
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(dados);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('não encontrado');
  }
}).listen(PORTA, '127.0.0.1', () => console.log(`Radar4Gamers em http://127.0.0.1:${PORTA}`));
