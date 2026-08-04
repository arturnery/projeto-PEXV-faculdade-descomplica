/*
 * Service worker do Venda do Dia.
 *
 * O README da primeira versão mandava o dono "adicionar à tela inicial",
 * mas não havia manifest nem service worker: o Chrome não oferecia a
 * instalação e, sem sinal, o app simplesmente não abria. Numa mercearia
 * com internet instável isso é justamente quando ele mais precisa abrir.
 */

const CACHE = 'venda-do-dia-v2.1';

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './src/app.js',
  './src/dom.js',
  './src/id.js',
  './src/catalog.js',
  './src/money.js',
  './src/sales.js',
  './src/storage.js',
  './src/report.js',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(
        chaves.filter((chave) => chave !== CACHE).map((chave) => caches.delete(chave)),
      ))
      .then(() => self.clients.claim()),
  );
});

/*
 * Estratégia: responde do cache na hora e atualiza em segundo plano.
 *
 * O app abre instantaneamente mesmo sem rede, e uma versão nova do código
 * passa a valer na abertura seguinte. Para um app de balcão, abrir rápido
 * vale mais do que ter sempre o código mais recente no primeiro toque.
 */
self.addEventListener('fetch', (evento) => {
  const { request } = evento;

  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;

  evento.respondWith(
    caches.match(request).then((emCache) => {
      const daRede = fetch(request)
        .then((resposta) => {
          if (resposta && resposta.ok) {
            const copia = resposta.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copia));
          }
          return resposta;
        })
        .catch(() => emCache);

      return emCache || daRede;
    }),
  );
});
