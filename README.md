# Agent Crew 기술 블로그

이 서버의 `/home/sejo/blog` 저장소에서 `main` 브랜치에 커밋하면 systemd 타이머가 다음 주기에 웹사이트의 `/blog/`에 배포합니다. 타이머는 약 30초 간격으로 실행되며 커밋의 루트 `index.html`과 `styles.css`를 함께 게시합니다.

서버 최초 설치는 `sudo bash deploy/install-nginx`로 실행합니다. 배포 상태는 `systemctl status agentcrew-blog.timer`, 실행 기록은 `journalctl -u agentcrew-blog.service`에서 확인할 수 있습니다.
