# 청주 아파트 매물 — 모바일 웹앱

폰에서 앱처럼 열어 보는 청주 아파트 매물 화면입니다.
네이버페이 부동산과 호갱노노에서 모은 **매매·전세·월세 매물 목록**을 동네, 거래유형, 출처로 걸러 봅니다.

- 배포 주소: **https://ji6748.github.io/Chungju-apt/**
- 공개 매물 스냅샷을 보여 주는 **개인 열람용** 화면입니다. 검색엔진에는 노출되지 않도록 `noindex`와 `robots.txt`를 걸어 두었습니다.
- 계약 전 가격·권리관계는 반드시 중개사와 확인하세요.

## 화면에서 할 수 있는 것

| 요소 | 설명 |
|---|---|
| 상단 거래유형 탭 | 전체 / 월세 / 전세 / 매매 — 지금 조건에서의 건수를 함께 표시 |
| 동네 칩 | 전체 + 데이터에 있는 동(용암동·금천동·방서동·영운동·탑동·문화동·용정동)과 건수 |
| 구 | 지금은 상당구 하나라 부제에 표시됩니다. 서원·흥덕·청원 데이터가 추가되면 구 선택 칩 줄이 자동으로 나타납니다. |
| 출처 | 전체 / 네이버 / 호갱노노 |
| 검색 | 단지명(동/호 포함) 검색 |
| 정렬 | 최신 확인순 / 낮은 가격순 / 높은 가격순 / 넓은 면적순 |
| 카드 | 거래유형·가격·출처·단지명·동·층/향·전용/공급면적·평형·확인일·중개사·원문 링크 |
| 더 보기 | 24건씩 이어서 불러옵니다 (스크롤하면 자동으로 이어짐) |

**평형 표기**: `전용 84.7㎡ (34평형) · 공급 114㎡`처럼 평형은 **공급면적 기준**으로 환산했습니다.
흔히 말하는 "34평형"이 공급면적 112㎡ 전후를 뜻하기 때문입니다.

## 홈 화면에 추가

- **iPhone(Safari)**: 공유 버튼 → `홈 화면에 추가`
- **Android(Chrome)**: 우측 상단 메뉴 → `앱 설치` 또는 `홈 화면에 추가`

홈 화면에서 열면 주소창 없이 전체 화면으로 뜨고, 한 번 열어 둔 화면은 오프라인에서도 껍데기가 열립니다.
(매물 데이터는 열 때마다 최신 `data.json`을 먼저 확인합니다.)

## 폴더 구조

```
.
├─ index.html          화면 뼈대
├─ styles.css          모바일 우선 스타일 (다크 모드 포함)
├─ app.js              필터·정렬·렌더링 (외부 라이브러리 없음)
├─ data.json           매물 데이터 + 요약 통계 (build_data.py로 생성)
├─ build_data.py       수집 결과 records.json → data.json 변환기
├─ manifest.json       PWA 매니페스트
├─ sw.js               서비스 워커 (앱 셸 캐시 + data.json 네트워크 우선)
├─ icons/              앱 아이콘 (192/512/apple-touch/ svg)
├─ robots.txt          검색엔진 수집 차단
└─ .nojekyll           GitHub Pages에서 Jekyll 처리 생략
```

## 데이터 갱신 방법

1. PC에서 `cheongju_apt_dashboard` 수집기를 돌려 `out/records.json`을 만듭니다.
2. 이 폴더에서 변환기를 실행합니다.

   ```bash
   python3 build_data.py --src ../cheongju_apt_dashboard/out/records.json
   ```

   `data.json`에 `generated_at`, `summary`(거래유형·출처·동별 건수)가 함께 들어갑니다.
   수집기에서 확인일자 자리에 원문 URL이 밀려 들어간 호갱노노 레코드는 이 단계에서 자동 보정됩니다.
3. `data.json`을 커밋·푸시하면 GitHub Pages에 반영됩니다.

`data.json`만 바꾸면 서비스 워커가 네트워크 우선으로 새 데이터를 받아옵니다.
`index.html`·`styles.css`·`app.js`를 고쳤다면 `sw.js`의 `CACHE` 이름(현재 `cj-apt-v1.0.1`) 버전을 올려 주세요.

## 로컬 미리보기

```bash
python3 -m http.server 8000
# http://localhost:8000
```

`index.html`을 파일로 바로 열면 브라우저가 `data.json`을 못 읽습니다. 반드시 HTTP 서버로 열어 주세요.

## 배포

- GitHub Pages 주소: <https://ji6748.github.io/Chungju-apt/>
- 현재 Pages는 `gh-pages` 브랜치 루트(`/`)를 바라봅니다. `main`과 내용은 같습니다.
  GitHub 연결 앱에 Pages 관리 권한이 없어 API로 소스를 `main`으로 바꾸지 못해, `gh-pages` 브랜치를 올려 Pages를 활성화했습니다.
- `main`을 고친 뒤 배포하려면:

  ```bash
  git push origin main
  git push origin main:gh-pages
  ```

  저장소 **Settings → Pages → Build and deployment → Source**를 `Deploy from a branch` → `main` / `(root)`로 바꾸면 `main` 푸시만으로 배포됩니다.
- 모든 경로는 상대 경로(`./data.json`, `./sw.js`)라서 `https://ji6748.github.io/Chungju-apt/` 같은 하위 경로에서도 그대로 동작합니다.
- `sw.js`의 캐시 범위도 `./` 기준이라 저장소 이름이 바뀌어도 따라갑니다.

## 주의

- 매물 정보는 수집 시점의 스냅샷입니다. 이미 팔렸거나 가격이 바뀐 매물이 있을 수 있습니다.
- 네이버페이 부동산·호갱노노의 이용약관과 저작권은 사용자 책임입니다. 개인적인 열람 용도로만 쓰세요.
- 이 저장소와 페이지에는 이름·연락처·주소 같은 개인정보를 넣지 않았습니다.
