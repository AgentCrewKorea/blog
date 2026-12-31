/*
 * Google Analytics 4 (방문 통계)
 * 측정 ID를 G-로 시작하는 실제 값으로 바꾸면 켜진다. 'XXXX'가 남아 있으면 아무것도 보내지 않는다.
 * agentcrew.kr · blog.agentcrew.kr · agentcrew.kr/galaxy/ 는 같은 ID 하나를 쓴다(페이지 주소·호스트로 구분).
 * 채널별 유입은 링크에 붙인 UTM(utm_source 등)으로 GA4가 자동 구분한다.
 */
(function () {
  var GA_MEASUREMENT_ID = 'G-4M5Y8D7YQD';
  if (!/^G-[A-Z0-9]+$/.test(GA_MEASUREMENT_ID) || GA_MEASUREMENT_ID.indexOf('XXXX') !== -1) return;
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_MEASUREMENT_ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID);
})();
