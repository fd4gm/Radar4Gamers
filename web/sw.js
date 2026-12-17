// Service worker do Radar4Gamers.
// App (HTML/CSS/JS/ícones/sons): cache primeiro, atualizado em segundo plano.
// Dados (data/*.json): rede primeiro, com o cache como reserva offline.
const VERSAO = 'radar-v2';
const APP = [
  './', './index.html', './manifest.webmanifest',
  './css/tokens.css', './css/app.css',
  './js/app.js', './js/config.js', './js/util.js', './js/grafico.js', './js/sons.js',
  './fontes/rubik.woff2', './fontes/montserrat.woff2', './fontes/montserrat-italic.woff2',
  './icones/logo-horizontal-fundo-escuro.svg', './icones/favicon.svg', './icones/icone-pwa-padrao-192x192.png',
  ...['hover-1', 'hover-2', 'hover-3', 'hover-4', 'hover-5', 'click-1', 'click-2', 'click-3', 'click-4', 'abrir-1', 'abrir-2', 'fechar-1', 'fechar-2', 'alternar-1', 'alternar-2', 'sucesso-1', 'sucesso-2', 'erro-1', 'erro-2', 'alerta-1', 'alerta-2', 'inicio-1'].map((s) => `./sfx/${s}.mp3`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== 'radar-dados' && k !== 'radar-imagens').map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // dados: rede primeiro
  if (url.origin === location.origin && url.pathname.includes('/data/')) {
    e.respondWith(
      fetch(req).then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open('radar-dados').then((c) => c.put(req, copia)); }
        return r;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || new Response('{"erro":"offline"}', { status: 503, headers: { 'Content-Type': 'application/json' } }))),
    );
    return;
  }

  // imagens das lojas: cache com limite simples
  if (req.destination === 'image' && url.origin !== location.origin) {
    e.respondWith(
      caches.open('radar-imagens').then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        try {
          const r = await fetch(req);
          if (r.ok || r.type === 'opaque') {
            c.put(req, r.clone());
            c.keys().then((ks) => { if (ks.length > 600) ks.slice(0, ks.length - 600).forEach((k) => c.delete(k)); });
          }
          return r;
        } catch { return new Response('', { status: 504 }); }
      }),
    );
    return;
  }

  // app: cache primeiro + atualiza em segundo plano
  if (url.origin === location.origin) {
    e.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => {
        const rede = fetch(req).then((r) => {
          if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(req, copia)); }
          return r;
        }).catch(() => hit || caches.match('./index.html'));
        return hit || rede;
      }),
    );
  }
});
