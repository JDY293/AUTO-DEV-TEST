# AUTO-DEV-TEST Fullstack v2 — REST API 명세서

> **문서 상태**: Phase 1 설계 초안
> **Base Path**: `/api/todos`
> **Content-Type**: `application/json; charset=UTF-8`
> **보안 전제**: 로컬 개발 단계 이후 **공개 운영 배포 전 인증(Authentication) 도입이 필수 Go-Live 조건**이다. 인증 없는 공개 쓰기 API는 운영 환경에 배포하지 않는다.

---

## 1. 공통 데이터 모델

### 1.1 TodoItem 응답 객체
```json
{
  "id": 101,
  "title": "Spring Boot API 설계 완료",
  "completed": false,
  "createdAt": "2026-12-24T00:10:00Z",
  "updatedAt": "2026-12-24T00:10:00Z"
}
```

| 필드 | JSON 타입 | 설명 | DB 매핑 |
| :--- | :--- | :--- | :--- |
| `id` | `number` (int64) | Oracle Sequence(`SEQ_TODO_ID`)로 생성된 고유 ID | `TB_TODO.TODO_ID` |
| `title` | `string` | 공백 트림된 할 일 제목 (1~500자) | `TB_TODO.TODO_TITLE` |
| `completed` | `boolean` | 완료 여부 (`true` / `false`) | `TB_TODO.COMPLETED_YN` (`'Y'`/`'N'`) |
| `createdAt` | `string` (ISO-8601) | 최초 등록 시각 | `TB_TODO.REG_DTM` |
| `updatedAt` | `string` (ISO-8601) | 최종 수정 시각 | `TB_TODO.UPD_DTM` |

### 1.2 카운트 요약 객체 (`counts`)
```json
{
  "total": 5,
  "active": 3,
  "completed": 2
}
```

### 1.3 표준 오류 응답 (`ErrorResponse`)
```json
{
  "timestamp": "2026-12-24T00:10:00Z",
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "할 일 제목은 1자 이상 500자 이하로 입력해야 합니다.",
  "path": "/api/todos",
  "fieldErrors": [
    {
      "field": "title",
      "reason": "must not be blank"
    }
  ]
}
```

---

## 2. 엔드포인트 전체 명세

### 2.1 할 일 목록 조회 — `GET /api/todos`
- **Query Parameter**:
  - `filter` (선택, 기본값 `all`): `all` | `active` | `completed`
- **정렬 기준**: `REG_DTM DESC, TODO_ID DESC` (최신 등록순)
- **성공 응답 (`200 OK`)**:
```json
{
  "items": [
    {
      "id": 102,
      "title": "두 번째 할 일",
      "completed": false,
      "createdAt": "2026-12-24T00:12:00Z",
      "updatedAt": "2026-12-24T00:12:00Z"
    }
  ],
  "counts": {
    "total": 2,
    "active": 1,
    "completed": 1
  }
}
```
- **오류 응답**:
  - `400 Bad Request` (`INVALID_FILTER`): `filter`가 `all`, `active`, `completed` 외의 값일 때.

---

### 2.2 할 일 단건 조회 — `GET /api/todos/{id}`
- **Path Parameter**: `id` (양의 정수 `Long`, 필수)
- **성공 응답 (`200 OK`)**: `TodoItem` 단건 JSON
- **오류 응답**:
  - `400 Bad Request` (`INVALID_PARAMETER`): `id`가 숫자가 아니거나 `<= 0`일 때
  - `404 Not Found` (`TODO_NOT_FOUND`): 해당 `id`의 레코드가 존재하지 않을 때

---

### 2.3 할 일 등록 — `POST /api/todos`
- **Request Headers (선택 — 중복 요청/마이그레이션 재시도 방지)**:
  - `Idempotency-Key` (선택, 최대 100자): LocalStorage 마이그레이션 재시도 등 중복 등록 방지가 필요한 요청에서 클라이언트가 결정적 키(예: `migrate:<localTodoId>`)를 전달할 수 있다.
- **Request Body**:
```json
{
  "title": "장보기",
  "completed": false
}
```
  - `title` (필수, `string`): 앞뒤 공백 trim 후 1~500자.
  - `completed` (선택, `boolean`, 기본값 `false`): 마이그레이션 시 기존 완료 상태 보존을 위해 허용.
- **성공 응답 (`201 Created`)**:
  - Header: `Location: /api/todos/{id}`
  - Body: 생성된 `TodoItem` 단건 JSON
- **오류 응답**:
  - `400 Bad Request` (`VALIDATION_ERROR`): `title` 누락, 공백만 입력, 500자 초과, JSON 파싱 오류.

---

### 2.4 할 일 제목 수정 — `PUT /api/todos/{id}`
- **Path Parameter**: `id` (양의 정수 `Long`, 필수)
- **Request Body**:
```json
{
  "title": "수정된 할 일 제목"
}
```
  - `title` (필수, `string`): 앞뒤 공백 trim 후 1~500자.
- **동작**: `TODO_TITLE`과 `UPD_DTM`을 갱신한다. (`COMPLETED_YN`, `REG_DTM`은 유지)
- **성공 응답 (`200 OK`)**: 수정된 `TodoItem` 단건 JSON
- **오류 응답**:
  - `400 Bad Request` (`VALIDATION_ERROR`): `title` 누락, 공백, 500자 초과
  - `404 Not Found` (`TODO_NOT_FOUND`): 대상 `id` 미존재

---

### 2.5 할 일 완료 상태 변경 — `PATCH /api/todos/{id}/complete`
> **설계 수정사항 반영**: `completed` 필드는 **필수(Required)**이며, 누락 시 토글 처리하지 않고 `400 Bad Request`를 반환한다. 이를 통해 네트워크 재시도 시에도 **완전한 멱등성(Idempotency)**을 보장한다.

- **Path Parameter**: `id` (양의 정수 `Long`, 필수)
- **Request Body**:
```json
{
  "completed": true
}
```
  - `completed` (**필수**, `boolean`): `true` → DB `'Y'`, `false` → DB `'N'`. `null` 또는 누락 허용 안 함.
- **성공 응답 (`200 OK`)**: 갱신된 `TodoItem` 단건 JSON
- **오류 응답**:
  - `400 Bad Request` (`VALIDATION_ERROR`): `completed` 누락, `null`, 또는 boolean이 아닌 타입(문자열/숫자 등)
  - `404 Not Found` (`TODO_NOT_FOUND`): 대상 `id` 미존재

---

### 2.6 할 일 단건 삭제 — `DELETE /api/todos/{id}`
- **Path Parameter**: `id` (양의 정수 `Long`, 필수)
- **성공 응답 (`204 No Content`)**: 본문 없음
- **오류 응답**:
  - `400 Bad Request` (`INVALID_PARAMETER`): 잘못된 `id` 형식
  - `404 Not Found` (`TODO_NOT_FOUND`): 대상 `id` 미존재

---

### 2.7 완료된 할 일 일괄 삭제 — `DELETE /api/todos/completed`
- **동작**: `COMPLETED_YN = 'Y'`인 모든 레코드를 삭제한다. 완료 항목이 0건이어도 오류가 아닌 정상 응답을 반환한다(멱등).
- **성공 응답 (`200 OK`)**:
```json
{
  "deletedCount": 2
}
```

---

## 3. 입력값 검증 및 오류 코드 요약

| 검증 대상 | 규칙 | 실패 시 HTTP Status / Code |
| :--- | :--- | :--- |
| `title` | `null` 불가, `trim().length()` 1~500자, Oracle `VARCHAR2(500)` 바이트/문자 초과 방지 | `400` / `VALIDATION_ERROR` |
| `completed` (`PATCH`) | `@NotNull Boolean` 필수 (`true` 또는 `false`만 허용) | `400` / `VALIDATION_ERROR` |
| `id` (Path) | 양의 정수 `Long` (`> 0`) | `400` / `INVALID_PARAMETER` |
| `filter` (Query) | `all`, `active`, `completed` 중 하나 | `400` / `INVALID_FILTER` |
| 미존재 리소스 | DB 조회/수정/삭제 결과 0건 | `404` / `TODO_NOT_FOUND` |
| 서버/DB 내부 오류 | 스택트레이스 노출 금지, 일반화된 메시지 반환 | `500` / `INTERNAL_SERVER_ERROR` |
| 미인증 요청 (운영 배포 시) | 인증 토큰/세션 누락 또는 만료 | `401` / `UNAUTHORIZED` |

---

## 4. 중복 요청, 부분 실패 및 재시도 고려사항

1. **멱등 메서드 보장**:
   - `GET`, `PUT /api/todos/{id}`, `PATCH /api/todos/{id}/complete` (`completed` 필수), `DELETE /api/todos/completed`는 동일 요청 재전송 시 동일한 최종 상태를 보장한다.
   - `DELETE /api/todos/{id}` 재시도 시 이미 삭제된 항목은 `404`를 반환하므로 클라이언트가 이를 안전하게 처리한다.
2. **UI 중복 클릭 방지**:
   - 등록/수정/삭제/완료 변경 요청 진행 중에는 해당 버튼을 비활성화(`disabled`)하여 더블 클릭에 의한 중복 `POST`를 방지한다.
3. **LocalStorage 마이그레이션 부분 실패 및 재시도 전략**:
   - 클라이언트는 LocalStorage 원본 키(`auto-dev-test.todos.v1`)를 보존하고, 별도 메타 키(`auto-dev-test.migration.v2`)에 항목별 상태(`pending` / `migrated` / `failed`, `remoteId`, `lastError`)를 저장한다.
   - 항목별 `POST /api/todos` 호출 시 실패가 발생해도 이미 `migrated`로 기록된 항목은 건너뛰고 `failed` 항목만 재시도한다.
   - 타임아웃 등 불확실한 실패 시 중복 생성을 막기 위해 `Idempotency-Key` 헤더(또는 마이그레이션 항목별 중복 방지 전략)를 Phase 3~4에서 함께 검증한다.
   - 네트워크 오류(`TypeError`) 또는 `5xx`는 재시도 대상으로 분류하고, `400`(입력값 오류)은 사용자 수정 안내 대상으로 분류한다.
