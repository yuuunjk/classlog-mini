/* 학급일지 미니 (classlog-mini) service worker — v1.0.0 r2
   · 오프라인 캐시: classlog-mini-v1.0.0-r2
   · student/CSV 민감 정보는 앱 localStorage 에만 있고, 여기 캐시에는 정적 파일만 담아요
   · 캐시 정리는 classlog-mini-* 만 (같은 주소의 다른 앱 캐시는 건드리지 않아요) */
var CACHE = "classlog-mini-v1.0.0-r2";
var ASSETS = [
  "./", "./index.html", "./manifest.json",
  "./css/styles.css?v=1.0.0-r2", "./css/lock.css?v=1.0.0-r2", "./js/app.js?v=1.0.0-r2",
  "./css/styles.css", "./css/lock.css", "./js/app.js",
  "./fonts/busanL.woff2", "./fonts/busanM.woff2", "./fonts/busanB.woff2",
  "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"
];

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(ASSETS); }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return /^classlog-mini/i.test(k) && k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  var url;
  try{ url = new URL(req.url); }catch(err){ return; }
  if(url.origin !== self.location.origin) return;      /* Apps Script 등 외부 요청은 그대로 */
  if(req.mode === "navigate"){
    e.respondWith(
      fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put("./index.html", copy); });
        return res;
      }).catch(function(){ return caches.match("./index.html"); })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); });
        return res;
      });
    })
  );
});
