# Agent Crew 기술 블로그

이 서버의 `/home/sejo/blog` 작업 폴더에서 루트 `index.html` 또는 `styles.css`를 저장하면 systemd 타이머가 약 30초 간격으로 변경을 확인하고 두 파일을 웹사이트의 `/blog/`에 함께 게시합니다. 커밋과 푸시는 필요하지 않습니다.

서버 최초 설치는 `sudo bash deploy/install-nginx`로 실행합니다. 배포 상태는 `systemctl status agentcrew-blog.timer`, 실행 기록은 `journalctl -u agentcrew-blog.service`에서 확인할 수 있습니다.
