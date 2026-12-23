# AUTO-DEV-TEST Fullstack v2 — Frontend-Backend API 연동 설계서

> **문서 상태**: Phase 4-1 사전 분석 및 설계 초안 (운영 코드 및 설정 무변경 상태)
> **대상 경로**: `C:\dev\AUTO-DEV-TEST`
> **기준 Backend 커밋/구현**: Phase 3 단위 3 완료 상태 (`TodoController` 7개 API, `TodoService`, `TodoMapper` H2 검증 완료, 실제 Oracle 미검증)

---

## 1. 기존 Frontend 구조 분석

### 1.1 파일 구성 및 모듈 의존 관계
- `src/index.html`: `./styles.css`, `./js/todo-store.js`, `./js/app.js`를 상대 경로로 순서대로 로드한다.
  - 주요 DOM 요소: `#todo-form`, `#todo-input` (`maxlength="120"`), `#add-btn`, `#form-feedback`, `.filter-btn[data-filter="all|active|completed"]`, `#count-all`, `#count-active`, `#count-completed`, `#clear-completed-btn`, `#todo-list`, `#empty-state`.
- `src/styles.css`: CSS 변수 기반 디자인, 반응형 `@media (max-width: 600px)` 포함.
- `src/js/todo-store.js`: UMD 모듈(`window.TodoStore` / `module.exports`). `STORAGE_KEY = "auto-dev-test.todos.v1"`.
- `src/js/app.js`: IIFE 구조로 `window.TodoStore.createStore(window.localStorage)`에 직접 의존.
- `package.json`: `npm test` (`node scripts/test.js`), `npm run build` (`node scripts/build.js` → `dist/` 복사).

### 1.2 현재 TODO 데이터 구조 및 처리 흐름
```json
{
  "id": "todo-m9k2abc-x1y2z3",
  "title": "장보기",
  "completed": false,
  "createdAt": "2026-12-24T00:00:00.000Z",
  "updatedAt": "2026-12-24T00:00:00.000Z"
}
```
- **저장/조회**: `localStorage.getItem('auto-dev-test.todos.v1')`로 JSON 배열 전체를 동기 로드하고, 모든 변경 시 `JSON.stringify(todos)`로 전체 덮어쓰기 저장(손상 JSON은 빈 배열 `[]`로 복구).
- **CRUD 흐름**: 등록(`addTodo`), 수정(`updateTodo`), 삭제(`deleteTodo`), 완료 토글(`toggleTodo`), 완료 일괄 삭제(`clearCompleted`) 모두 동기 호출 후 즉시 `render()` 실행.
- **필터·카운트·렌더링**: 메모리 배열에서 `filterTodos(currentFilter)`와 `getCounts()`를 계산하고, `document.createElement` + `textContent`로 안전하게 DOM을 재구성(XSS 방지).

---

## 2. Backend API 명세 (실제 구현 기준 확인)

기준 파일: `TodoController.java`, `TodoService.java`, `dto/*`, `GlobalExceptionHandler.java`

| HTTP | Endpoint | 요청 | 성공 응답 | 주요 오류 |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/todos` | Query `filter` (`all`\|`active`\|`completed`, 선택) | `200 OK` `{ items: TodoResponse[], counts: { total, active, completed } }` | `400 INVALID_FILTER` |
| `GET` | `/api/todos/{id}` | Path `id` (`Long`) | `200 OK` `TodoResponse` | `400 INVALID_PARAMETER`, `404 TODO_NOT_FOUND` |
| `POST` | `/api/todos` | Body `{ title, completed? }`, Header `Idempotency-Key` (선택, ≤100자) | `201 Created`, `Location: /api/todos/{id}`, `TodoResponse` | `400 VALIDATION_ERROR` |
| `PUT` | `/api/todos/{id}` | Path `id`, Body `{ title }` | `200 OK` `TodoResponse` | `400 VALIDATION_ERROR`, `404 TODO_NOT_FOUND` |
| `PATCH` | `/api/todos/{id}/complete` | Path `id`, Body `{ completed: boolean }` (**필수**) | `200 OK` `TodoResponse` | `400 VALIDATION_ERROR`, `404 TODO_NOT_FOUND` |
| `DELETE` | `/api/todos/{id}` | Path `id` | `204 No Content` (본문 없음) | `400 INVALID_PARAMETER`, `404 TODO_NOT_FOUND` |
| `DELETE` | `/api/todos/completed` | 없음 | `200 OK` `{ deletedCount: number }` | — |

- **오류 응답 규격 (`ErrorResponse`)**: `{ timestamp, status, code, message, path, fieldErrors: [{ field, reason }] }`
- **Backend `Idempotency-Key` 구현 확인 사실**:
  - `TodoService.java`는 현재 프로세스 메모리 내 `ConcurrentHashMap<String, Long> idempotencyIndex`로 중복 `POST`를 차단한다.
  - **제한사항**: 서버 재기동 시 메모리 캐시가 초기화되므로, 클라이언트 측 메타 키(`auto-dev-test.migration.v2`)의 `migrated` 상태 추적과 반드시 병행해야 한다.

---

## 3. Frontend-Backend 데이터 매핑 및 차이점

| 항목 | 기존 Frontend (v1) | Backend API (v2) | 연동 시 대응 방안 |
| :--- | :--- | :--- | :--- |
| **ID 타입** | `string` (`"todo-..."`) | `number` (`Long`, `SEQ_TODO_ID`) | `editingId` 및 DOM `dataset.id` 비교 시 `String(todo.id)` 또는 `Number(id)`로 일관 정규화 |
| **실행 모델** | 동기식 (`TodoStore`) | 비동기식 (`fetch` Promise) | `app.js` 이벤트 핸들러를 `async/await`로 전환하고 요청 중 중복 클릭 방지 |
| **완료 상태 변경** | `toggleTodo(id)` (암묵적 반전) | `PATCH` `{ completed: boolean }` (**필수**) | 현재 항목의 `!todo.completed`를 명시적으로 JSON 본문에 전달 |
| **목록 + 카운트** | `filterTodos()` + `getCounts()` 별도 호출 | `GET /api/todos?filter=...` 1회 응답에 `items`+`counts` 동시 포함 | 단일 조회 응답으로 목록과 3종 배지 카운트를 함께 갱신 |
| **제목 최대 길이** | HTML `maxlength="120"` | Backend `@Size(max=500)` | 120 ≤ 500이므로 호환 유지(필요 시 추후 500으로 확장 가능) |
| **타임스탬프** | `toISOString()` (`Z`) | 서버 시간대 ISO-8601 오프셋 문자열 | 표준 ISO-8601 문자열로 호환 |

---

## 4. LocalStorage 마이그레이션 절차

- **원본 키 (절대 삭제 금지)**: `auto-dev-test.todos.v1`
- **마이그레이션 메타 키 (신규)**: `auto-dev-test.migration.v2`
```json
{
  "version": 2,
  "status": "partial",
  "updatedAt": "2026-12-24T01:10:00.000Z",
  "items": {
    "todo-local-1": { "state": "migrated", "remoteId": 101, "error": "" },
    "todo-local-2": { "state": "failed", "remoteId": null, "error": "Network error" }
  }
}
```

### 마이그레이션 단계별 동작
1. **신규 사용자 분기**: `auto-dev-test.todos.v1`이 비어 있거나 항목이 0건이면 마이그레이션 배너를 표시하지 않고 즉시 REST API 모드로 동작한다.
2. **기존 데이터 감지**: 로컬에 유효한 항목이 1건 이상 존재하고 메타 키 기준 미완료 항목(`pending` 또는 `failed`)이 남아 있으면, 상단에 **"기존 브라우저 할 일 N건을 서버로 이전"** 배너를 표시한다.
3. **항목별 순차 이관 및 중복 방지**:
   - 이미 `state === "migrated"`인 항목은 건너뛴다.
   - 미이관 항목마다 `POST /api/todos`를 호출하며, 헤더에 결정적 `Idempotency-Key: migrate:<localId>`(100자 이내로 정규화)와 본문 `{ title, completed }`를 전송한다.
   - `201 Created` 응답을 수신한 항목만 즉시 메타 키에 `state: "migrated"`, `remoteId: response.id`로 저장한다.
4. **부분 실패 및 재시도**:
   - 특정 항목에서 네트워크 오류·`5xx`·`4xx`가 발생하면 해당 항목을 `state: "failed"` + 오류 메시지로 기록하고 나머지 항목 처리를 계속한다.
   - 전체 루프 종료 후 실패 건수가 있으면 성공/실패 건수를 안내하고 **"실패 항목만 재시도"** 버튼을 제공한다.
5. **원본 데이터 보존**:
   - 모든 항목이 `migrated` 상태가 되면 메타 키 `status`를 `"completed"`로 기록하고 배너를 숨긴다.
   - **원본 키 `auto-dev-test.todos.v1`은 서버 저장 성공 확인 전은 물론 완료 후에도 자동 삭제하지 않고 보존**한다.

---

## 5. API 통신 모듈 설계

### 5.1 설정 분리 (`src/js/config.js`)
- `window.APP_CONFIG = { API_BASE_URL: "http://localhost:8080", REQUEST_TIMEOUT_MS: 8000 }`
- 로컬 개발(`http://127.0.0.1:4173` → `http://localhost:8080`)과 향후 클라우드 HTTPS 백엔드 URL을 `config.js` 한 곳에서 전환한다.
- **CORS 연동**: Backend `application.yml` / `application-local.yml`에 이미 `http://127.0.0.1:4173`, `http://localhost:4173`, `http://127.0.0.1:5500`, `http://localhost:5500` 및 `Content-Type`, `Authorization`, `Idempotency-Key` 헤더가 허용되어 있다.

### 5.2 HTTP 클라이언트 (`src/js/todo-api.js`)
- UMD 패턴(`window.TodoApi` / `module.exports`)으로 작성하여 브라우저와 Node 단위 테스트(`scripts/test.js`) 모두에서 직접 테스트 가능하게 한다.
- `AbortController` 기반 타임아웃(기본 8초)과 `fetch` 래퍼(`request(path, options)`) 제공:
  - `fetchTodos(filter)` → `GET /api/todos?filter=...`
  - `fetchTodoById(id)` → `GET /api/todos/{id}`
  - `createTodo(title, completed, idempotencyKey)` → `POST /api/todos`
  - `updateTodoTitle(id, title)` → `PUT /api/todos/{id}`
  - `updateTodoCompleted(id, completed)` → `PATCH /api/todos/{id}/complete`
  - `deleteTodo(id)` → `DELETE /api/todos/{id}` (`204` 빈 본문 처리)
  - `deleteCompletedTodos()` → `DELETE /api/todos/completed`
- JSON 직렬화/역직렬화: `204 No Content`는 `null` 반환, 그 외 `res.ok`면 `res.json()` 파싱, `!res.ok`면 `ErrorResponse` JSON 파싱 후 구조화된 `ApiClientError(status, code, message, fieldErrors)` throw.

---

## 6. 오류 처리 및 로딩 UI 전략

| 오류 유형 | 감지 방식 | 사용자 UI 피드백 및 복구 |
| :--- | :--- | :--- |
| **입력값 오류 (`400 VALIDATION_ERROR`)** | `ApiClientError.status === 400` | `#form-feedback`에 서버 `message` 또는 첫 `fieldErrors` 사유 표시, 기존 입력 유지 |
| **미존재 항목 (`404 TODO_NOT_FOUND`)** | `ApiClientError.status === 404` | "이미 삭제된 항목입니다." 안내 후 `fetchTodos()`로 서버 목록 재동기화 |
| **서버 오류 (`5xx`)** | `status >= 500` | "서버 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." 표시, 앱 크래시 방지 |
| **네트워크 연결 실패 / 타임아웃** | `fetch` `TypeError` / `AbortError` | "서버에 연결할 수 없습니다. 백엔드 실행 상태를 확인해 주세요." + **"다시 시도"** 버튼 제공 |
| **요청 진행 중 (Loading)** | `isLoading` 상태 플래그 | 목록 로딩 문구 표시 및 등록/수정/삭제/완료/마이그레이션 버튼 일시 비활성화로 중복 요청 차단 |

---

## 7. 구현 순서 (Phase 4-2 이후 권장 순서)

1. `src/js/config.js` 및 `src/js/todo-api.js` 신규 작성 + Node 단위 테스트 추가
2. `src/js/migration.js` 신규 작성 (원본 보존, 부분 실패·재시도, 중복 방지) + Node 단위 테스트 추가
3. `src/index.html` 및 `src/styles.css`에 로딩/재시도/마이그레이션 배너 UI 요소 최소 추가 (기존 UI 유지)
4. `src/js/app.js`를 비동기 `TodoApi` + `TodoMigration` 기반으로 전환 (`scripts/build.js`에 신규 JS 파일 검증 추가)
5. 로컬 풀스택 연동(Frontend 정적 서버 + Backend H2/로컬 기동) 실제 브라우저 E2E QA 수행

---

## 8. 테스트 시나리오

1. **API 클라이언트 단위 테스트 (Node + Mock `fetch`)**: 7개 엔드포인트 URL/메서드/헤더(`Idempotency-Key`)/요청 본문, `204` 빈 본문, `400`/`404`/`500` `ErrorResponse` 파싱, 네트워크 오류/타임아웃 처리.
2. **마이그레이션 단위 테스트 (Node + Memory Storage + Mock API)**:
   - 기존 데이터 없는 신규 사용자 → 배너 미표시
   - 정상 3건 일괄 이관 → 원본 키 `auto-dev-test.todos.v1` 무손실 보존 + 메타 키 `completed`
   - 2번째 항목 실패 시 부분 실패 기록 → 재시도 시 2번째만 재전송(중복 등록 0건)
   - 이관 완료 후 재호출 시 `POST` 0회(중복 이관 방지)
3. **풀스택 브라우저 E2E 테스트**:
   - 최초 접속, 등록, 수정/취소, 완료 체크(`PATCH completed`), 필터 3종, 삭제, 완료 일괄 정리, 새로고침 후 서버 데이터 유지, 백엔드 중단 시 네트워크 오류 UI 표시, CORS 오류 및 콘솔 오류 0건 확인.
