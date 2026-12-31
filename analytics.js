// GA4 (agent-room-archive#118) — 측정 ID 하나로 여러 사이트 공유, 호스트명으로 구분됨
(function () {
  var id = 'G-4M5Y8D7YQD';
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', id);
})();
