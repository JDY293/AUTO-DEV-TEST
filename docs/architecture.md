# AUTO-DEV-TEST Fullstack v2 — 시스템 아키텍처 설계서

> **문서 상태**: Phase 1 설계 초안 (실제 애플리케이션 코드·DB·CI/CD 미변경 상태)
> **기준 저장소**: `C:\dev\AUTO-DEV-TEST` (`https://github.com/JDY293/AUTO-DEV-TEST`)
> **기존 라이브 배포**: `https://jdy293.github.io/AUTO-DEV-TEST/`

---

## 1. 설계 원칙 및 제약사항

1. **기존 TODO UI 및 기능 보존**: 기존 HTML/CSS/JS 화면과 사용자 경험(등록·수정·삭제·완료 변경·필터·반응형)을 최대한 유지한다.
2. **프레임워크 버전 확정 보류 (빌드 검증 우선)**:
   - Java 21 LTS(로컬 설치 확인: `OpenJDK 21.0.13.1 LTS`)를 기준으로 **Spring Boot 4.x + MyBatis Spring Boot Starter 4.x** 조합을 1순위 후보로 우선 검토한다.
   - Spring Boot 3.4.x를 확정 버전으로 사용하지 않으며, **Phase 2 실제 Gradle 빌드·기동·테스트 검증 전에는 최종 버전을 확정하지 않는다.**
3. **테스트 환경과 실제 DB의 엄격한 분리**: H2(`MODE=Oracle`)는 CI 빠른 검증용 보조 수단일 뿐 실제 Oracle Database Free와 동일하지 않다. 실제 Oracle 연결 검증이 완료되기 전에는 Oracle 연동 완료로 보고하지 않는다.
4. **타 프로젝트 및 기존 스키마 완전 격리**: `MEMO` 스키마 및 타 프로젝트(`simple-todo`, `antigravity-cicd-test`, `MEMO`)에는 일절 접근·수정하지 않는다.
5. **공개 운영 전 인증 필수**: 인증 없는 공개 쓰기 API는 실제 운영 환경에 배포하지 않는다.

---

## 2. 전체 시스템 아키텍처

```text
+-------------------------------------------------------------------+
|  Client Browser (Desktop / Mobile)                                |
|  - Frontend Static App (HTML / CSS / JS)                          |
|  - LocalStorage Legacy Reader & Migration Manager                 |
+-------------------------------+-----------------------------------+
                                | HTTPS (JSON / REST API, CORS Whitelist)
                                v
+-------------------------------------------------------------------+
|  Backend API Server (Java 21 / Spring Boot 4.x 후보)               |
|  - Security / Auth Filter (공개 운영 배포 전 필수 적용)              |
|  - CORS & Input Validation (@Valid)                               |
|  - TodoController -> TodoService -> TodoMapper (MyBatis 4.x 후보) |
|  - GlobalExceptionHandler (표준 ErrorResponse)                     |
+-------------------------------+-----------------------------------+
                                | JDBC (Oracle Thin Driver, Private Network / mTLS)
                                v
+-------------------------------------------------------------------+
|  Oracle Database Free (전용 스키마: AUTO_DEV_TODO)                 |
|  - Table: TB_TODO                                                 |
|  - Sequence: SEQ_TODO_ID                                          |
|  * 기존 MEMO 스키마와 완전 분리                                     |
+-------------------------------------------------------------------+
```

### 기술 스택 후보 및 공식 호환성 요약

| 계층 | 기술 / 후보 버전 | 공식 호환성 확인 내용 | 확정 시점 |
| :--- | :--- | :--- | :--- |
| **Runtime** | **Java 21 LTS** (로컬 확인: Temurin `21.0.13.1`) | Spring Boot 4.x 공식 지원 (최소 Java 17+, Java 21 권장) | 확인 완료 |
| **Backend Framework** | **Spring Boot `4.0.x` (1순위 후보)** / `4.1.x` 검토 | Spring Framework 7, Jakarta EE 11, Jackson 3 기반 | Phase 2 빌드 검증 후 확정 |
| **Persistence** | **`mybatis-spring-boot-starter` `4.0.x` (1순위 후보)** | 공식 매트릭스: Starter `4.0.x` ↔ Boot `4.0.x`, `4.1.x` ↔ Boot `4.1.x` (Starter `3.0.x`는 Boot 4 비호환) | Phase 2 빌드 검증 후 확정 |
| **JDBC Driver** | **`com.oracle.database.jdbc:ojdbc17`** (Oracle 23ai Free 우선) 또는 `ojdbc11` (`ojdbc-bom` 관리) | 둘 다 JDK 21 인증; `ojdbc17`은 Oracle 23ai(23.6+) JDBC 4.3 네이티브 지원 | Phase 2 빌드 및 Phase 3 실 Oracle 연결 후 확정 |
| **Build Tool** | **Gradle Wrapper (`gradlew` / `gradlew.bat`)** | 로컬 Gradle/Maven 미설치 환경에서도 JDK 21만으로 실행 가능, Global Hooks v4 패턴 일치 | Phase 2 스캐폴딩 시 확정 |
| **Frontend** | HTML5 / CSS3 / Vanilla JavaScript + Node `scripts/` | 기존 구조 유지 (`frontend/` 분리) | 확인 완료 |

---

## 3. 영역별 구성

### 3.1 Frontend (`frontend/`)
- **UI 계층 (`index.html`, `styles.css`, `app.js`)**: 기존 TODO 화면 및 반응형 레이아웃 유지. 비동기 API 호출 중 로딩/오류 피드백 상태 추가.
- **API 클라이언트 (`js/todo-api.js`)**: `fetch` 기반 REST API 호출, 공통 오류 파싱, 타임아웃/네트워크 오류 처리.
- **환경 설정 (`js/config.js`)**: `API_BASE_URL`을 분리하여 로컬(`http://localhost:8080`)과 클라우드 백엔드 URL을 코드 변경 없이 주입.
- **LocalStorage 마이그레이션 계층 (`js/todo-store.js`, `js/migration.js`)**:
  - 기존 `auto-dev-test.todos.v1` 원본 데이터를 **삭제하지 않고 보존**한다.
  - 항목별 이관 상태를 별도 메타 키(`auto-dev-test.migration.v2`)에 기록하여 부분 실패 시 실패 항목만 재시도하고 중복 이관을 방지한다.

### 3.2 Backend (`backend/`)
- **Controller (`TodoController`)**: `/api/todos` REST 엔드포인트, `@Valid` 검증, 표준 HTTP 상태 코드 반환.
- **Service (`TodoService`)**: 비즈니스 규칙(제목 trim, 길이 검증, 존재 여부 검증, 트랜잭션 경계 `@Transactional`).
- **Mapper (`TodoMapper` + `TodoMapper.xml`)**: MyBatis XML Mapper 기반 SQL 분리, `#{}` 파라미터 바인딩 강제(`${}` 사용 금지), `SEQ_TODO_ID.NEXTVAL` 기반 PK 생성.
- **Config & Exception**: CORS 화이트리스트 설정, 전역 예외 처리기(`GlobalExceptionHandler`), 운영 배포 전 인증/인가 필터.

### 3.3 Database (Oracle Database Free)
- **전용 스키마**: `AUTO_DEV_TODO` (기존 `MEMO` 스키마 접근 금지).
- **객체**: `TB_TODO` 테이블, `SEQ_TODO_ID` 시퀀스, 상태/등록일 복합 인덱스.

---

## 4. 데이터 흐름

### 4.1 일반 CRUD 흐름
1. 사용자가 브라우저 UI에서 등록/수정/완료 변경/삭제/필터 액션 수행.
2. `app.js`가 `todo-api.js`를 통해 Backend REST API 비동기 호출 (`fetch`).
3. `TodoController`가 요청 검증 후 `TodoService` 호출.
4. `TodoService`가 트랜잭션 내에서 `TodoMapper`를 통해 Oracle DB(`TB_TODO`, `SEQ_TODO_ID`) 조회·갱신.
5. JSON 응답 반환 → `app.js`가 화면 목록과 카운트 배지(`전체`/`진행 중`/`완료`)를 재렌더링.

### 4.2 LocalStorage → Oracle DB 마이그레이션 흐름 (부분 실패 및 재시도)
1. 앱 초기 로드 시 `localStorage.getItem('auto-dev-test.todos.v1')`에 기존 항목이 있고, Backend 연결이 정상인 경우 마이그레이션 안내 배너를 표시한다.
2. 사용자가 "DB로 이전"을 실행하면 각 로컬 항목에 대해 결정적 `clientMigrationId`(기존 로컬 `id`)를 부여해 메타 키(`auto-dev-test.migration.v2`)에 항목별 상태(`pending` / `migrated` / `failed`)를 추적한다.
3. 항목별로 `POST /api/todos`를 순차 실행(또는 소규모 배치)하며:
   - 성공한 항목은 `migrated` + 서버 반환 `todoId`를 메타 키에 기록.
   - 실패한 항목(네트워크 오류, 일시적 5xx 등)은 `failed` + 오류 사유를 기록하고 나머지 항목 처리를 계속 진행(**부분 실패 허용**).
4. 부분 실패 발생 시 성공 건수·실패 건수를 명확히 표시하고 **"실패 항목만 재시도"** 버튼을 제공한다.
5. 재시도 시 `migrated` 상태인 항목은 건너뛰어 **중복 이관을 방지**한다.
6. 모든 항목 이관 완료 후에도 **원본 LocalStorage 키(`auto-dev-test.todos.v1`)는 삭제하지 않고 보존**하며, 메타 키의 완료 플래그로 자동 재이관 배너 재표시를 막는다.

---

## 5. 프로젝트 디렉터리 구조 (목표 구조)

```text
C:\dev\AUTO-DEV-TEST\
├── .github/
│   └── workflows/
│       └── ci-cd.yml                  # Frontend + Backend 분리 CI -> GitHub Pages 배포
├── docs/                              # 설계 문서 4종 (Phase 1 산출물)
│   ├── architecture.md
│   ├── api-specification.md
│   ├── database-specification.md
│   └── development-plan.md
├── frontend/                          # 정적 웹앱 (기존 src/, scripts/, package.json 이전)
│   ├── package.json
│   ├── scripts/
│   │   ├── test.js
│   │   └── build.js                   # frontend/dist/ 생성
│   └── src/
│       ├── index.html
│       ├── styles.css
│       └── js/
│           ├── config.js
│           ├── todo-api.js
│           ├── todo-store.js
│           ├── migration.js
│           └── app.js
├── backend/                           # Java 21 / Spring Boot / MyBatis
│   ├── gradlew
│   ├── gradlew.bat
│   ├── gradle/wrapper/
│   ├── build.gradle
│   ├── settings.gradle
│   ├── .env.example
│   └── src/
│       ├── main/
│       │   ├── java/com/autodev/todo/
│       │   └── resources/
│       │       ├── application.yml
│       │       ├── application-local.yml
│       │       ├── application-prod.yml
│       │       ├── mapper/TodoMapper.xml
│       │       └── sql/oracle-schema.sql
│       └── test/
│           ├── java/com/autodev/todo/
│           └── resources/
│               ├── application-test.yml
│               └── schema-h2-oracle.sql
└── .gitignore
```

---

## 6. 로컬 개발 환경 및 배포 구조

### 6.1 로컬 개발 환경
- **Frontend**: `frontend/`에서 `npm test`, `npm run build` 실행, 정적 서버(`http://127.0.0.1:4173`)로 브라우저 QA.
- **Backend**: `backend/`에서 `./gradlew test`(단위 + H2 CI 테스트), `./gradlew bootRun --args='--spring.profiles.active=local'`(실제 로컬 Oracle Database Free 연결, 환경변수로 DB 접속 정보 주입).
- **Database**: 로컬 Oracle Database Free(`localhost:1521/FREEPDB1`), 전용 스키마 `AUTO_DEV_TODO`.

### 6.2 분리 배포 구조 (클라우드 확장 대비)
- **Frontend Hosting**: GitHub Pages (`https://jdy293.github.io/AUTO-DEV-TEST/`) — `frontend/dist/` 정적 산출물 자동 배포 유지.
- **Backend Hosting**: 별도 Java 21 지원 서버/컨테이너(예: Cloud Run, OCI Compute/Container, AWS ECS 등) — HTTPS 종단, 환경변수/Secret Manager 주입.
- **Database Hosting**: 별도 Oracle Database 서버(예: Oracle Cloud Autonomous Database / Private Subnet Oracle Free) — 인터넷 직접 포트 노출 금지.

---

## 7. 보안 경계 (Security Boundaries)

| 경계 | 통제 정책 |
| :--- | :--- |
| **Browser ↔ Backend API** | 운영 환경 HTTPS 필수, CORS 화이트리스트(`CORS_ALLOWED_ORIGINS`, `*` 금지), **공개 운영 배포 전 인증(JWT/Session 등) 필수 적용**, 입력값 길이/형식 검증(`@Valid`) |
| **Backend ↔ Oracle DB** | DB 포트(1521) 외부 인터넷 차단(Private Network / Loopback / mTLS Wallet), 환경변수 기반 자격증명 주입(하드코딩 금지), MyBatis `#{}` 바인딩 강제 |
| **Repository / CI/CD** | `.env`, `.env.*`, Oracle Wallet, `.pem`/`.key` 파일 `.gitignore` 등록 및 커밋 차단, GitHub Actions 최소 권한(`contents: read`, `deploy`만 `pages: write`, `id-token: write`) |
| **Workspace / Schema** | `AUTO_DEV_TODO` 전용 스키마만 사용; `MEMO` 스키마 및 `simple-todo`, `antigravity-cicd-test` 접근·수정 금지 |
