# AUTO-DEV-TEST Fullstack v2 — 단계별 개발 및 검증 계획서

> **문서 상태**: Phase 1 설계 초안
> **전제 조건**: 실제 실행·검증하지 않은 항목은 성공으로 보고하지 않으며, CI에서 실행하지 못한 실제 Oracle 테스트 등은 `NOT VERIFIED`로 투명하게 구분한다.

---

## 1. 프레임워크 버전 확정 정책

- **Spring Boot 3.4.x를 확정 버전으로 사용하지 않는다.**
- Java 21 LTS(로컬 설치 확인: `OpenJDK 21.0.13.1 LTS`) 기준으로 **Spring Boot 4.x + MyBatis Spring Boot Starter 4.x**를 1순위 후보로 우선 검토한다.
- 공식 호환 매트릭스 확인 결과:
  - `mybatis-spring-boot-starter` `4.0.x` (MyBatis-Spring `4.0`) ↔ Spring Boot `4.0.x` (Java 17+)
  - `mybatis-spring-boot-starter` `4.1.x` (MyBatis-Spring `4.1`) ↔ Spring Boot `4.1.x` (Java 17+)
  - `ojdbc17` (Oracle 23ai / JDBC 4.3, JDK 17/21 네이티브) 또는 `ojdbc11` (`ojdbc-bom` 관리)
- **확정 게이트**: Phase 2에서 Gradle Wrapper로 실제 의존성 해석·컴파일·애플리케이션 컨텍스트 기동·테스트 통과를 확인한 뒤 최종 버전을 확정한다. 만약 Spring Boot 4.x 조합에서 해결 불가능한 서드파티 충돌이 발견되면 원인을 기록하고 사용자 승인 하에 대안을 선정한다.

---

## 2. Phase별 개발 계획 및 완료 조건

| Phase | 목표 및 작업 범위 | 완료 조건 (Exit Criteria) |
| :--- | :--- | :--- |
| **Phase 1** *(현재)* | 기존 프로젝트 분석, 기술 호환성 검토, `docs/` 4개 설계 문서 작성 | 4개 설계 문서 완성, 기존 코드/설정/Git 무변경 확인 |
| **Phase 2** | 디렉터리 재구성(`frontend/` 분리 + 기존 테스트/빌드 회귀 통과) 및 `backend/` Gradle Wrapper + Spring Boot 4.x + MyBatis 4.x 스캐폴딩 | `frontend` `npm test`/`npm run build` 통과, `backend` `./gradlew test`/`./gradlew bootJar` 통과, **최종 프레임워크 버전 확정** |
| **Phase 3** | Backend 7개 REST API + MyBatis XML Mapper 구현, 단위/H2 CI 통합 테스트 작성, 로컬 Oracle Database Free(`AUTO_DEV_TODO`) 전용 스키마 DDL 실행 및 실제 Oracle 통합 테스트 | 단위 테스트 통과, H2 CI 테스트 통과, **실제 Oracle 7개 검증 항목 통과** (미실행 시 Oracle 연동 `NOT VERIFIED` 표기) |
| **Phase 4** | Frontend REST API 클라이언트(`todo-api.js`) 연동, `app.js` 비동기 전환, LocalStorage 마이그레이션(부분 실패·재시도·중복 방지·원본 보존) 구현, 풀스택 브라우저 E2E QA | 브라우저에서 등록/수정/삭제/완료(`completed` 필수 PATCH)/필터/새로고침 유지/부분 실패 마이그레이션 재시도/모바일 레이아웃/콘솔 오류 0건 통과 |
| **Phase 5** | `.github/workflows/ci-cd.yml` 확장(Frontend+Backend 분리 검증 → Pages 배포), 운영 공개 배포 전 **인증 설계·구현**, Commit·Push 및 GitHub Actions/Pages 검증 | `frontend-test` + `backend-test` → `frontend-build` + `backend-build` → `deploy-pages` 전부 `success`, 운영 API 인증 적용 전 공개 배포 차단 정책 준수 |

---

## 3. 테스트 전략 (3계층 분리)

H2 Oracle Mode와 실제 Oracle DB를 절대 동일시하지 않고, 테스트를 3개 계층으로 분리하여 각각 독립적으로 보고한다.

### 3.1 계층 1 — 단위 테스트 (Unit Test)
- **Frontend**: `frontend/scripts/test.js` — `todo-api.js` 목(Mock) 응답 처리, `migration.js` 부분 실패·재시도·중복 방지·원본 보존 로직, HTML/CSS/JS 구문 검사.
- **Backend**: JUnit 5 + Mockito — `TodoService` 비즈니스 규칙(trim, 길이 제한, 미존재 ID `404`), `TodoController` (`@WebMvcTest` / MockMvc) 입력값 검증(`PATCH` `completed` 누락 시 `400`).

### 3.2 계층 2 — H2 CI 통합 테스트 (H2 `MODE=Oracle`)
- **목적**: GitHub Actions CI에서 외부 Oracle DB 없이 Spring 컨텍스트, MyBatis XML 파싱, `SEQ_TODO_ID.NEXTVAL`, 7개 API 엔드포인트 전체 흐름을 빠르게 회귀 검증.
- **제한 명시**: H2 통과는 **CI 통합 테스트 PASS**로만 보고하며, Oracle 호환성 완료 근거로 사용하지 않는다.

### 3.3 계층 3 — 실제 Oracle 통합 테스트 (`@Tag("oracle")`, `local` 프로파일)
- **목적**: 실제 Oracle Database Free(`AUTO_DEV_TODO` 스키마)에서 JDBC 드라이버, `VARCHAR2(500 CHAR)` 한글 저장, `SEQ_TODO_ID`, `SYSTIMESTAMP`, `CHECK` 제약조건, 트랜잭션, 재기동 영속성을 실증.
- **보고 원칙**: CI에서 실행되지 않으므로 CI 보고서에는 `Oracle Integration Test: NOT VERIFIED (CI 환경 미연결)`로 명시하고, 로컬/스테이징 실측 결과를 별도로 첨부한다.

### 3.4 LocalStorage 마이그레이션 필수 테스트 시나리오
1. **정상 일괄 이관**: 기존 3건(완료 1, 미완료 2) 이관 후 DB 반영 및 원본 키(`auto-dev-test.todos.v1`) 무손실 보존 확인.
2. **부분 실패 및 재시도**: 3건 중 2번째 항목 요청 시 네트워크/500 오류를 주입 → 1·3번째는 `migrated`, 2번째만 `failed` 기록 → "실패 항목만 재시도" 클릭 시 2번째만 재전송되어 총 3건이 중복 없이 DB에 저장되는지 검증.
3. **중복 이관 방지**: 완료된 상태에서 새로고침 또는 재실행 시 이미 `migrated`인 항목이 재등록되지 않는지 검증.

---

## 4. CI/CD 전략

- **Job 분리 및 의존성**:
  - `frontend-test` (`frontend/`, `npm test`) & `backend-test` (`backend/`, `./gradlew test` — 계층 1+2 실행)
  - `frontend-build` (`needs: [frontend-test, backend-test]`, `frontend/dist/` 업로드) & `backend-build` (`needs: [frontend-test, backend-test]`, `./gradlew bootJar -x test`)
  - `deploy-pages` (`needs: [frontend-build, backend-build]`, `if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')`)
- **실패 차단 보장**: Frontend 또는 Backend 중 하나라도 테스트·빌드가 실패하면 GitHub Pages 배포를 차단한다.
- **Global Hooks v4 연동**: 커밋/Push 전 `frontend` `npm test`와 `backend` `./gradlew test` 실행 및 `codeFingerprint` 일치 검증을 유지한다.

---

## 5. 보안 및 운영 배포 계획

1. **공개 배포 전 인증 필수 (Go-Live Blocker)**:
   - 인증 없는 공개 쓰기 API(`/api/todos` POST/PUT/PATCH/DELETE)는 실제 운영 환경에 배포하지 않는다.
   - 운영 배포 전 Spring Security 기반 인증(JWT 또는 세션 로그인) + 사용자별 데이터 접근 통제를 별도 Phase(또는 Phase 5 게이트)로 완료해야 한다.
2. **비밀정보 및 네트워크 보안**:
   - DB 계정/비밀번호는 환경변수/Secret Manager로만 주입(`.env` 및 Wallet 파일 `.gitignore` 등록).
   - Oracle DB 포트는 인터넷에 직접 공개하지 않고 Private Network / mTLS 경로로만 Backend에서 접속.
   - CORS는 허용 Origin(`https://jdy293.github.io`, 로컬 개발 Origin)만 화이트리스트 등록.
3. **분리 호스팅**:
   - Frontend: GitHub Pages (`https://jdy293.github.io/AUTO-DEV-TEST/`)
   - Backend + Oracle DB: 사용자 승인 후 별도 클라우드 인프라에 배포(GitHub Pages에서 Java/Oracle 실행 불가 명시).

---

## 6. 예상 위험 및 대응 방법

| 위험 | 발생 가능성 | 대응 방법 |
| :--- | :---: | :--- |
| Spring Boot 4.x + MyBatis 4.x + `ojdbc17` 초기 빌드/설정 차이 (Jackson 3, Jakarta EE 11, 모듈화) | 중 | Phase 2에서 최소 스캐폴딩으로 즉시 실제 `./gradlew test` 및 `bootJar` 기동 검증 후 버전 확정 |
| H2 Oracle Mode와 실제 Oracle 간 SQL/타입/UTF-8 바이트 길이 차이 | 중 | 3계층 테스트 분리, `VARCHAR2(500 CHAR)` 명시, 실제 Oracle 7개 체크리스트 필수 수행 |
| LocalStorage 마이그레이션 중 네트워크 끊김으로 부분 실패 또는 중복 생성 | 중 | 항목별 상태 메타 키(`pending`/`migrated`/`failed`) + 실패 항목만 재시도 + `Idempotency-Key` + 원본 키 보존 |
| 기존 `frontend/` 이동 시 GitHub Pages 배포 경로 불일치 | 낮음 | `ci-cd.yml`의 `working-directory`와 `upload-pages-artifact` 경로(`./frontend/dist`)를 동시 갱신 및 로컬 검증 |
| `MEMO` 스키마 또는 타 프로젝트(`simple-todo`, `antigravity-cicd-test`) 오접근 | 낮음 | 전용 스키마 `AUTO_DEV_TODO`만 사용, 작업 대상 경로 `C:\dev\AUTO-DEV-TEST` 고정 |
