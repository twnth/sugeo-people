# 수거주민 Render 운영 배포

이 문서는 [render.yaml](../render.yaml)의 구성을 사용합니다. Next.js 웹은 공개 웹 서비스, Spring API는 내부 전용 서비스, PostgreSQL 17은 관리형 데이터베이스로 둡니다. API의 사진은 5GB 영속 디스크에 저장합니다. 세 서비스와 DB는 싱가포르 리전에 배치합니다.

[Render 요금표](https://render.com/pricing) 기준으로 이 설정의 기본 비용은 웹 $7, API $25, DB $19와 저장공간 비용을 합쳐 월 약 $54부터입니다. 대역폭과 빌드 사용량에 따라 추가 비용이 생길 수 있습니다. 서비스 생성 전에 대시보드의 예상 비용을 확인하세요.

## 배포 전 확인

1. GitHub 저장소의 배포할 커밋을 확정합니다. 로컬 `.env`, `web/.env.local`, `collector/input/*.csv`는 Git에 포함하지 않습니다.
2. Render에서 Blueprint를 만들기 전에 요금제와 예상 월 비용을 확인합니다. Blueprint는 웹, API, DB와 디스크를 생성합니다. 자동 배포는 꺼 두었으며, 첫 생성 시에는 초기 배포가 시작됩니다.
3. Blueprint 생성 화면에서 `NEXT_PUBLIC_KAKAO_MAP_JAVASCRIPT_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`를 입력합니다. 기존 로컬 비밀번호를 그대로 재사용하지 않습니다. `ANON_SIGNING_SECRET`은 Render가 생성합니다.
4. Render에 발급된 웹 주소를 카카오디벨로퍼스의 JavaScript SDK 도메인에 등록합니다. 커스텀 도메인을 쓰면 해당 도메인도 등록합니다. 지도 키는 웹 빌드 시 반영되므로 키를 바꾼 뒤에는 웹을 다시 배포합니다.
5. Render 웹 서비스의 첫 배포와 API의 Flyway 마이그레이션이 성공했는지 확인합니다. API는 내부 주소로만 접근합니다. 브라우저 API 요청은 Next.js의 `/api/v1` 프록시를 거칩니다.

## 초기 수거함 데이터

`collector/input/`의 원본 CSV는 Git에서 제외되어 있습니다. 새 DB로 배포하면 지도는 비어 있습니다. 로컬의 용산구, 강서구, 양천구 CSV를 가져와야 합니다.

1. Render 데이터베이스의 외부 연결 허용 목록에 작업 중인 컴퓨터의 공인 IP를 일시적으로 추가합니다. 데이터베이스 대시보드에서 외부 호스트, DB 이름, 사용자명, 비밀번호를 확인합니다.
2. 로컬에 `psql`과 Python 3가 있는지 확인하고, 프로젝트 루트에서 아래 명령을 실행합니다. 비밀번호는 터미널 입력으로 받아 명령 기록에 남기지 않습니다.

```bash
read -r "DB_HOST?Render DB 외부 호스트: "
read -r "DB_NAME?DB 이름: "
read -r "DB_USER?DB 사용자: "
read -rs "DB_PASSWORD?DB 비밀번호: "
echo
export DB_URL="jdbc:postgresql://${DB_HOST}:5432/${DB_NAME}?sslmode=require" DB_USER DB_PASSWORD
python3 collector/import_csv.py yongsan collector/input/yongsan.csv --as-of 2026-09-18
python3 collector/import_csv.py gangseo collector/input/gangseo.csv --as-of 2024-04-18
python3 collector/import_csv.py yangcheon collector/input/yangcheon.csv --as-of 2026-09-04
unset DB_URL DB_USER DB_PASSWORD DB_HOST DB_NAME
```

3. 가져오기가 끝나면 외부 연결 허용 목록을 다시 비웁니다. 웹 지도에서 세 자치구의 수거함이 표시되는지 확인합니다.

## 공개 전 확인과 운영

- 웹 주소에서 지도 로딩, 주소 검색, 출처 필터, 수거함 상세, 길찾기 링크를 확인합니다.
- `/api/v1/boxes?swLat=37.4&swLng=126.8&neLat=37.7&neLng=127.2`가 JSON을 반환하는지 확인합니다. 관리자 화면은 별도로 로그인과 제보 검토 흐름을 확인합니다.
- 제보 사진 한 장을 업로드한 뒤 API 재배포 후에도 열리는지 확인합니다. 사진 디스크는 한 API 인스턴스에만 연결되므로 API를 수평 확장하지 않습니다.
- Render의 DB 백업 설정과 API 디스크 스냅샷을 확인합니다. 디스크가 붙은 API는 재배포 때 잠시 중단될 수 있습니다.
- 배포 후 문제가 생기면 Render에서 이전 웹/API 배포 버전으로 되돌립니다. DB 마이그레이션은 자동으로 되돌아가지 않으므로 스키마 변경 전에 백업을 확보합니다.
