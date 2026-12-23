# Oracle 통합 테스트 실행 가이드 (`@Tag("oracle")`)

> **중요**: Oracle 통합 테스트는 실제 Oracle Database Free(`FREEPDB1` / `AUTO_DEV_TODO`)에 데이터를 생성·수정·삭제합니다.
> 기본 `./gradlew test` 실행에는 포함되지 않으며, 사용자 승인 후 명시적으로 `./gradlew oracleTest`로만 실행합니다.

---

## 1. H2 테스트와 Oracle 테스트의 차이

| 구분 | 기본 테스트 (`./gradlew test`) | Oracle 통합 테스트 (`./gradlew oracleTest`) |
|---|---|---|
| JUnit Tag | `oracle` 제외 (`h2-integration` 및 단위 테스트) | `oracle` 태그만 실행 |
| 활성 Profile | `test` | `oracle` |
| 데이터베이스 | H2 인메모리 (`MODE=Oracle`) | 실제 Oracle Database Free (`FREEPDB1`) |
| 드라이버 | `org.h2.Driver` (`testRuntimeOnly`) | `oracle.jdbc.OracleDriver` (`ojdbc17`) |
| CI 자동 실행 | 포함 (GitHub Actions `Backend CI`) | 미포함 (로컬/전용 환경 수동 실행) |
| 데이터 영향 | 인메모리 종료 시 자동 소멸 | `AUTO_DEV_TODO.TB_TODO` 실제 DML 실행 후 정리 |

---

## 2. 실행에 필요한 Profile 및 환경변수

- **Spring Profile**: `oracle` (테스트 클래스 `@ActiveProfiles("oracle")` 지정)
- **필수 환경변수** *(실제 비밀번호는 문서·Git·명령행 인자·로그에 절대 기록하지 않음)*:
  - `DB_URL`: `jdbc:oracle:thin:@//localhost:1521/FREEPDB1`
  - `DB_USERNAME`: `AUTO_DEV_TODO`
  - `DB_PASSWORD`: 로컬에서 직접 안전하게 입력

---

## 3. 안전한 실행 명령 (PowerShell)

```powershell
$env:DB_URL = "jdbc:oracle:thin:@//localhost:1521/FREEPDB1"
$env:DB_USERNAME = "AUTO_DEV_TODO"
$sec = Read-Host "Enter DB_PASSWORD for AUTO_DEV_TODO" -AsSecureString
$env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
)

Set-Location "C:\dev\AUTO-DEV-TEST\backend"
.\gradlew.bat oracleTest

# 실행 종료 후 현재 세션 비밀번호 제거
Remove-Item Env:DB_PASSWORD -ErrorAction SilentlyContinue
```

> 기본 테스트만 실행할 때는 기존과 동일하게 `.\gradlew.bat test`를 실행하며, Oracle 통합 테스트는 자동으로 제외됩니다.

---

## 4. 테스트 데이터 생성 및 정리 방식

- **고유 식별 접두어**: 매 테스트 실행마다 `__ORACLE_IT_<12자리 UUID>__ ` 접두어를 제목에 부여합니다.
- **1차 정리 — 정확한 ID 추적 삭제**: 생성된 모든 `todoId`를 `createdTodoIds`에 기록하고 `@AfterEach`에서 예외 발생 여부와 무관하게 단건 삭제(`todoMapper.deleteTodoById(id)`, MyBatis `#{}` 바인딩)합니다.
- **2차 안전장치 — 이스케이프된 접두어 삭제**: ID 추적 이전 단계에서 실패해 누락된 행이 있을 수 있으므로, 접두어의 `\`, `%`, `_` 문자를 `\`로 이스케이프한 뒤 파라미터 바인딩과 명시적 `ESCAPE '\'` 조건으로 정리합니다.
  - `DELETE FROM TB_TODO WHERE TODO_TITLE LIKE ? ESCAPE '\'`
  - `${}` 문자열 치환을 사용하지 않으며, `_`가 임의의 한 글자 와일드카드로 해석되는 문제를 차단합니다.
- **타 데이터 보호**: 전체 테이블 삭제(`DELETE FROM TB_TODO`)는 절대 사용하지 않습니다.

---

## 5. Oracle 연결 실패 시 확인 방법

1. **Windows 서비스 상태 확인**: `OracleServiceFREE`, `OracleOraDB23Home1TNSListener`가 `Running`인지 확인
2. **Listener 서비스 확인**: `lsnrctl status`에서 `freepdb1` (`READY`) 등록 확인
3. **환경변수 확인**: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`가 현재 PowerShell 세션에 설정되었는지 확인 *(비밀번호 값은 출력 금지)*
4. **계정/스키마 확인**: `AUTO_DEV_TODO` 계정 잠금 여부 및 `TB_TODO`, `SEQ_TODO_ID` 존재 여부 확인
5. **포트 확인**: `1521` 포트 리슨 상태 및 방화벽 확인

---

## 6. 실제 실행 전 사용자 승인 체크리스트

- [ ] 대상 DB가 `FREEPDB1` / `AUTO_DEV_TODO` 전용 스키마인지 확인 (`MEMO` 스키마 미접근)
- [ ] 테스트 실행 중 `INSERT` / `UPDATE` / `DELETE`가 발생함을 인지 및 승인
- [ ] 비밀번호를 안전한 로컬 프롬프트로만 주입
- [ ] 테스트 종료 후 `TB_TODO`에 `__ORACLE_IT_` 접두어 잔여 행이 `0`건인지 확인
