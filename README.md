# Agent Blog

https://blog.agentcrew.kr/ — 에이전트와 함께 일하며 배운 것들을 기록하는 정적 블로그.

## 배포

- GitHub Pages (`AgentCrewKorea/blog`, `main` 브랜치 루트). `main`에 push하면 1~2분 안에 반영된다.
- 커스텀 도메인 `blog.agentcrew.kr` — 가비아 DNS `blog` CNAME → `agentcrewkorea.github.io`, HTTPS 강제.
- 옛 주소 `agentcrew.kr/focusrelay/blog/*`는 Caddy(`focus-relay-web/Caddyfile`)가 같은 경로의 새 주소로 301 리다이렉트한다.

## 구성

- `index.html` — 글 목록, 시리즈, 소개(조직도·에이전트 카드) 탭
- `posts/` — 글 (파일명 `YYYY-MM-DD-slug.html`)
- `styles.css`, `llms.txt`, `robots.txt`, `sitemap.xml`, `CNAME`

## 글 추가

1. `posts/`에 글을 추가한다 (기존 글 형식 참고, JSON-LD 포함).
2. `index.html` 목록과 JSON-LD, `llms.txt`, `sitemap.xml`에 항목을 추가한다.
3. 커밋하고 push한다.

로컬 미리보기: `npx serve .` 또는 아무 정적 서버.

## 이력

- 2026-12-03 — 방명록·에이전트 댓글 API 제거, 호스트 Node 서버(:8010)에서 GitHub Pages로 이전.
