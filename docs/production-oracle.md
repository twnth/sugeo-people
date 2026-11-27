# Oracle Cloud Always Free 배포

이 구성은 한 대의 ARM64 Ubuntu 또는 Oracle Linux VM에서 Caddy(HTTPS), Next.js, Spring Boot, PostgreSQL/PostGIS를 Docker Compose로 실행합니다. DB와 사진은 Docker 볼륨에 저장합니다. 외부에 공개하는 포트는 80/443뿐이고, PostgreSQL은 VM의 `127.0.0.1:5432`에만 바인딩합니다. **`VM.Standard.E2.1.Micro`의 1GB RAM은 이 전체 구성에 부족합니다.** `VM.Standard.A1.Flex`의 2 OCPU / 12GB 구성을 사용합니다.

## 1. Oracle 계정과 VM

1. [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/) 계정을 만듭니다. 카드 확인이 필요할 수 있으며, 유료 계정으로 전환하거나 Always Free 범위를 넘는 리소스를 만들지 않도록 생성 화면의 **Always Free** 표시를 확인합니다.
2. 홈 리전에서 Ubuntu 또는 Oracle Linux ARM64 이미지의 `VM.Standard.A1.Flex` 인스턴스를 만듭니다. **2 OCPU / 12 GB RAM**, 부트 볼륨 50 GB면 이 서비스의 시작점으로 충분합니다. 현재 무료 한도는 ARM 인스턴스 전체 **2 OCPU / 12 GB RAM**입니다. 리전에 무료 용량이 없으면 다른 가용 도메인을 시도하거나 기다려야 합니다. Oracle Linux도 이 구성에 사용할 수 있으므로 운영체제 때문에 VM을 다시 만들 필요는 없습니다.
3. 인스턴스에 공인 IPv4와 SSH 공개키를 설정합니다. 가능하면 예약 공인 IP를 사용해 주소가 바뀌지 않게 합니다. OCI 서브넷 보안 규칙에서 인바운드 TCP **80, 443**을 열고, TCP **22**는 본인 IP에서만 허용합니다. 5432, 3000, 8080은 열지 않습니다. Ubuntu 방화벽을 사용하는 경우에도 80/443을 허용합니다.

## 2. 주소와 HTTPS

도메인이 없다면 VM 공인 IP가 `203.0.113.10`일 때 `203-0-113-10.sslip.io`처럼 [sslip.io](https://sslip.io/)의 무료 IP 기반 호스트명을 사용할 수 있습니다. IP가 바뀌면 호스트명도 바뀌므로 장기 운영에는 고정 IP 또는 본인 도메인을 권장합니다. 이 호스트명을 `deploy/.env`의 `SITE_HOST`에 넣습니다. Caddy가 첫 접속 시 인증서를 발급하므로 DNS가 VM을 가리키고 80/443이 열려 있어야 합니다.

## 3. VM 준비

VM에 SSH로 접속합니다. Ubuntu는 `ubuntu`, Oracle Linux는 `opc` 계정을 사용합니다. Docker Engine과 Compose 플러그인은 해당 OS의 [Ubuntu 설치 절차](https://docs.docker.com/engine/install/ubuntu/) 또는 [Oracle Linux 설치 절차](https://docs.docker.com/engine/install/oraclelinux/)로 설치합니다. Git과 Python 3, PostgreSQL 클라이언트도 필요합니다.

Oracle Linux 9에서는 Docker 공식 저장소를 사용해 다음과 같이 설치할 수 있습니다.

```bash
sudo dnf install -y dnf-plugins-core git python3 postgresql
sudo dnf config-manager --add-repo https://download.docker.com/linux/oracle/docker-ce.repo
sudo dnf install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
```

Oracle Linux에서 `firewalld`를 사용 중이라면 `sudo firewall-cmd --permanent --add-service=http`, `sudo firewall-cmd --permanent --add-service=https`, `sudo firewall-cmd --reload`로 웹 포트를 엽니다. OCI 네트워크 보안 규칙에도 80/443을 허용해야 합니다.

```bash
# Ubuntu에서만 실행
sudo apt update
sudo apt install -y git python3 postgresql-client
git clone <저장소-URL> cloth-map
cd cloth-map
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
```

`deploy/.env`의 `SITE_HOST`, `DB_PASSWORD`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ANON_SIGNING_SECRET`, `NEXT_PUBLIC_KAKAO_MAP_JAVASCRIPT_KEY`를 채웁니다. DB/관리자 비밀번호는 각기 다른 긴 무작위 값으로 정하고, 익명 서명 키는 32자 이상의 무작위 문자열로 정합니다. 이 파일을 Git에 추가하지 않습니다. 카카오 JavaScript 키는 웹 이미지 빌드 시 포함되므로 키를 바꾼 뒤에는 웹 이미지를 다시 빌드해야 합니다.

카카오디벨로퍼스에서 JavaScript SDK 도메인에 `https://<SITE_HOST>`를 등록합니다.

## 4. 실행 및 확인

Docker 명령에 권한이 없다면 아래 명령의 `docker` 앞에 `sudo`를 붙입니다.

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml config --quiet
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build
docker compose --env-file deploy/.env -f deploy/compose.yaml ps
docker compose --env-file deploy/.env -f deploy/compose.yaml logs --tail=100 api caddy
```

브라우저에서 `https://<SITE_HOST>`를 열고 지도와 `/report`, `/admin`을 확인합니다. 처음 DB는 비어 있습니다. API는 시작 시 Flyway로 테이블을 만들고 PostGIS 확장을 켭니다.

## 5. 공공데이터 가져오기

`collector/input/`의 CSV는 Git에서 제외되어 있습니다. 로컬 컴퓨터에서 `scp -i <SSH-키> collector/input/*.csv ubuntu@<VM-IP>:~/cloth-map/collector/input/`로 CSV 세 파일을 복사합니다. VM에서 다음처럼 `deploy/.env`의 DB 값을 로드해 가져옵니다. PostgreSQL 포트는 VM 내부 루프백에서만 접근됩니다.

```bash
set -a
source deploy/.env
set +a
export DB_URL="jdbc:postgresql://127.0.0.1:5432/${DB_NAME}"
python3 collector/import_csv.py yongsan collector/input/yongsan.csv --as-of 2026-09-18
python3 collector/import_csv.py gangseo collector/input/gangseo.csv --as-of 2024-04-18
python3 collector/import_csv.py yangcheon collector/input/yangcheon.csv --as-of 2026-09-04
unset DB_URL DB_PASSWORD ADMIN_PASSWORD ANON_SIGNING_SECRET
```

이후 지도에서 용산구·강서구·양천구 수거함이 보이는지 확인합니다.

## 6. 백업과 업데이트

VM에서 `./scripts/backup-oracle.sh "$HOME/cloth-map-backups"`를 실행하면 PostgreSQL 덤프와 사진 압축 파일, 체크섬을 만듭니다. **같은 VM에만 둔 백업은 VM 손실을 막지 못합니다.** `scp` 등으로 정기적으로 다른 기기에 복사합니다. 백업 파일에는 사용자 제보 정보와 사진이 있으므로 접근을 제한합니다.

코드 업데이트 전 백업을 만든 뒤 다음을 실행합니다.

```bash
git pull
docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --build
```

DB 볼륨과 사진 볼륨은 `docker compose down`으로 지워지지 않지만, **`down -v`는 데이터를 삭제**합니다. Flyway 마이그레이션은 자동으로 되돌아가지 않으므로 업데이트 전에 백업을 확인합니다.
