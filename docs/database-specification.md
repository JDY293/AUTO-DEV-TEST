# AUTO-DEV-TEST Fullstack v2 — 데이터베이스 설계서

> **문서 상태**: Phase 1 설계 초안 (DDL 미실행, Oracle 미접속 상태)
> **대상 DBMS**: Oracle Database Free (전용 스키마)
> **보호 원칙**: 기존 `MEMO` 스키마 및 타 프로젝트 데이터베이스 객체에는 일절 접근·수정하지 않는다.

---

## 1. Oracle 스키마 격리 설계

- **전용 스키마(사용자) 제안**: `AUTO_DEV_TODO`
- **최소 권한 원칙**:
  - `CREATE SESSION`, `CREATE TABLE`, `CREATE SEQUENCE`, `CREATE INDEX` 권한 및 전용 테이블스페이스 quota만 부여한다.
  - `DBA` 권한이나 `MEMO` 스키마에 대한 `SELECT ANY TABLE` 등 광범위 권한을 부여하지 않는다.
- **환경 분리**:
  - 로컬 개발: 로컬 Oracle Database Free (`FREEPDB1`) 내 `AUTO_DEV_TODO` 스키마
  - CI 테스트: H2 인메모리 DB (`MODE=Oracle`) — **실제 Oracle DB가 아니므로 Oracle 연동 검증 근거로 간주하지 않는다.**
  - 클라우드 운영: 별도 Oracle Database 서버(예: Autonomous Database) 내 전용 스키마

---

## 2. 시퀀스 및 테이블 DDL 설계

### 2.1 시퀀스 — `SEQ_TODO_ID`
```sql
CREATE SEQUENCE SEQ_TODO_ID
  START WITH 1
  INCREMENT BY 1
  NOCACHE
  NOCYCLE;
```
- **목적**: `TB_TODO.TODO_ID` 기본키 생성.
- **참고**: 추후 대량 트래픽 환경으로 확장 시 `CACHE 20` 전환을 검토할 수 있으나, 초기 개발·검증 단계에서는 순차 확인이 용이한 `NOCACHE`를 기본안으로 둔다.

### 2.2 테이블 — `TB_TODO`
```sql
CREATE TABLE TB_TODO (
  TODO_ID       NUMBER(19)          NOT NULL,
  TODO_TITLE    VARCHAR2(500 CHAR)  NOT NULL,
  COMPLETED_YN  CHAR(1)             DEFAULT 'N' NOT NULL,
  REG_DTM       TIMESTAMP           DEFAULT SYSTIMESTAMP NOT NULL,
  UPD_DTM       TIMESTAMP           DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT PK_TB_TODO PRIMARY KEY (TODO_ID),
  CONSTRAINT CK_TB_TODO_COMPLETED_YN CHECK (COMPLETED_YN IN ('Y', 'N'))
);
```

> **문자 길이 주의사항 (`VARCHAR2(500 CHAR)` vs `VARCHAR2(500 BYTE)`)**:
> Oracle 기본 길이 의미론이 `BYTE`인 환경에서 UTF-8 한글은 1자당 3바이트를 차지한다. 따라서 한글 500자 입력을 안전하게 수용하려면 `VARCHAR2(500 CHAR)` 사용을 권장하며, 실제 Oracle 검증 시 `NLS_LENGTH_SEMANTICS` 및 한글 최대 길이 입력 테스트를 반드시 수행한다.

### 2.3 컬럼 상세 명세

| 컬럼명 | Oracle 타입 | Null | 기본값 | 제약조건 / 설명 |
| :--- | :--- | :---: | :--- | :--- |
| `TODO_ID` | `NUMBER(19)` | NO | — | PK (`PK_TB_TODO`), `SEQ_TODO_ID.NEXTVAL`로 채번 |
| `TODO_TITLE` | `VARCHAR2(500 CHAR)` | NO | — | 할 일 제목 (애플리케이션에서 trim 후 1~500자 검증) |
| `COMPLETED_YN` | `CHAR(1)` | NO | `'N'` | 완료 여부 (`'Y'` 또는 `'N'`, `CK_TB_TODO_COMPLETED_YN`) |
| `REG_DTM` | `TIMESTAMP` | NO | `SYSTIMESTAMP` | 최초 등록 일시 |
| `UPD_DTM` | `TIMESTAMP` | NO | `SYSTIMESTAMP` | 최종 수정 일시 (수정/완료 변경 시 갱신) |

### 2.4 인덱스 설계
```sql
-- 필터링(COMPLETED_YN) + 최신순 정렬(REG_DTM DESC, TODO_ID DESC) 조회 최적화
CREATE INDEX IDX_TB_TODO_STATUS_REG
  ON TB_TODO (COMPLETED_YN, REG_DTM DESC, TODO_ID DESC);
```

---

## 3. 컬럼과 Java 도메인/DTO 매핑

| DB 컬럼 | Java Domain (`TodoEntity`) | API DTO (`TodoResponse`) | 변환 규칙 |
| :--- | :--- | :--- | :--- |
| `TODO_ID` | `Long todoId` | `Long id` | 1:1 매핑 |
| `TODO_TITLE` | `String todoTitle` | `String title` | 1:1 매핑 |
| `COMPLETED_YN` | `String completedYn` | `boolean completed` | `'Y'` ↔ `true`, `'N'` ↔ `false` |
| `REG_DTM` | `LocalDateTime regDtm` / `OffsetDateTime` | `String createdAt` (ISO-8601) | 타임존 일관성 유지 |
| `UPD_DTM` | `LocalDateTime updDtm` / `OffsetDateTime` | `String updatedAt` (ISO-8601) | 수정/완료 변경 시 `SYSTIMESTAMP` 갱신 |

---

## 4. MyBatis Mapper 설계 (`TodoMapper` + `TodoMapper.xml`)

- **위치**:
  - Interface: `backend/src/main/java/com/autodev/todo/mapper/TodoMapper.java`
  - XML: `backend/src/main/resources/mapper/TodoMapper.xml`
- **보안 규칙**: 모든 동적/정적 파라미터에 `#{}` 바인딩만 사용하며 `${}` 문자열 치환은 전면 금지한다.
- **주요 쿼리 메서드 설계**:
  - `selectTodos(@Param("completedYn") String completedYn)`: `completedYn`이 `null`이면 전체, `'N'`이면 진행 중, `'Y'`이면 완료 조회 (`ORDER BY REG_DTM DESC, TODO_ID DESC`).
  - `selectTodoCounts()`: `COUNT(*)` 및 `SUM(CASE WHEN COMPLETED_YN = 'Y' THEN 1 ELSE 0 END)`로 `total`/`active`/`completed` 단건 집계.
  - `selectTodoById(@Param("todoId") Long todoId)`: PK 단건 조회.
  - `insertTodo(TodoEntity entity)`: `<selectKey keyProperty="todoId" resultType="long" order="BEFORE">SELECT SEQ_TODO_ID.NEXTVAL FROM DUAL</selectKey>` 후 `INSERT INTO TB_TODO (...) VALUES (#{todoId}, #{todoTitle}, #{completedYn}, SYSTIMESTAMP, SYSTIMESTAMP)`.
  - `updateTodoTitle(@Param("todoId") Long todoId, @Param("todoTitle") String todoTitle)`: `UPDATE TB_TODO SET TODO_TITLE = #{todoTitle}, UPD_DTM = SYSTIMESTAMP WHERE TODO_ID = #{todoId}`.
  - `updateTodoCompleted(@Param("todoId") Long todoId, @Param("completedYn") String completedYn)`: `UPDATE TB_TODO SET COMPLETED_YN = #{completedYn}, UPD_DTM = SYSTIMESTAMP WHERE TODO_ID = #{todoId}`.
  - `deleteTodoById(@Param("todoId") Long todoId)`: PK 단건 삭제.
  - `deleteCompletedTodos()`: `DELETE FROM TB_TODO WHERE COMPLETED_YN = 'Y'`.

---

## 5. 환경변수 및 DB 연결 방식

### 5.1 환경변수 목록 (`.env.example` 제공, 실제 값 커밋 금지)
- `DB_URL`: 예) `jdbc:oracle:thin:@//localhost:1521/FREEPDB1`
- `DB_USERNAME`: 예) `AUTO_DEV_TODO`
- `DB_PASSWORD`: 사용자 로컬/시크릿 저장소에서만 주입 (평문 커밋·로그 출력 금지)
- `SPRING_PROFILES_ACTIVE`: `local` | `test` | `prod`
- `CORS_ALLOWED_ORIGINS`: 허용 Origin 쉼표 구분 목록

### 5.2 JDBC Driver 및 커넥션 풀
- **Driver**: `oracle.jdbc.OracleDriver` (`ojdbc17` 우선 검토, `ojdbc11` 대안 — Phase 2 빌드 및 Phase 3 실 Oracle 연결로 확정).
- **Pool**: HikariCP (`connection-test-query: SELECT 1 FROM DUAL`, `maximum-pool-size: 10`, `minimum-idle: 2`, `connection-timeout: 10000`).
- **클라우드 전환 대비**: Oracle Autonomous Database(mTLS Wallet 또는 TLS) 연결 시 코드 수정 없이 `DB_URL` 및 Wallet 경로 환경변수(`TNS_ADMIN`) 교체만으로 전환 가능하도록 설계한다.

---

## 6. 실제 Oracle 검증 항목 (Phase 3 필수 체크리스트)

> H2(`MODE=Oracle`) 테스트 통과만으로는 Oracle 연동을 완료로 보고하지 않는다. 아래 항목을 **실제 Oracle Database Free**에 연결해 직접 검증해야 한다.

1. `AUTO_DEV_TODO` 전용 스키마 로그인 및 `SELECT 1 FROM DUAL` 헬스체크 통과
2. `SEQ_TODO_ID.NEXTVAL` 채번 및 연속 등록 시 PK 단조 증가 확인
3. `TB_TODO` CRUD 7개 API 전체 실제 Oracle 왕복 성공 및 `REG_DTM`/`UPD_DTM` `SYSTIMESTAMP` 기록 확인
4. `CK_TB_TODO_COMPLETED_YN` 제약조건 동작 확인 (`'Y'`/`'N'` 외 값 삽입 거부)
5. 한글 500자(UTF-8 멀티바이트) 제목 저장 및 조회 무손실 확인
6. 서버 재기동 후 Oracle DB 데이터 영속성 확인
7. `MEMO` 스키마 무영향 확인 (접근·변경 없음)
