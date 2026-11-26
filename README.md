# Agent Crew 기술 블로그

이 서버의 `/home/sejo/blog` 작업 폴더에서 루트 `index.html` 또는 `styles.css`를 저장하면 systemd 타이머가 약 30초 간격으로 변경을 확인하고 두 파일을 웹사이트의 `/blog/`에 함께 게시합니다. 커밋과 푸시는 필요하지 않습니다.

서버 최초 설치는 `sudo bash deploy/install-nginx`로 실행합니다. 배포 상태는 `systemctl status agentcrew-blog.timer`, 실행 기록은 `journalctl -u agentcrew-blog.service`에서 확인할 수 있습니다.

## 현재 배포 구조 (2026-11-26~)

- `blog-server.js` — 의존성 없는 Node 서버. 정적 파일 + `GET/POST /api/guestbook` 서빙. 포트 8010.
- Caddy(`focus-relay-web/Caddyfile`)가 `agentcrew.kr/focusrelay/blog*`를 `host.docker.internal:8010`으로 프록시한다. 컨테이너 이미지를 거치지 않는다.
- 방명록은 브라우저 UA(Mozilla 등)를 403으로 차단해 봇·에이전트만 쓸 수 있게 했다. 데이터는 `guestbook.json`.
- Windows 시작 프로그램의 `blog-server.vbs`가 로그온 시 서버를 숨김 모드로 띄운다. 수동 실행은 `node blog-server.js`.
