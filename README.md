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
| 동네 칩 | 전체 + 데이터에 있는 동(용암동·방서동·금천동·탑동·용담동·용정동·영운동·북문로3가·문화동 등)과 건수 |
| 평형 칩 | 전체 / 20평 미만 / 20평대 / 30평대 / 40평대 이상 — 공급면적(없으면 전용면적) 기준 |
| 구 | 지금은 상당구 하나라 부제에 표시됩니다. 서원·흥덕·청원 데이터가 추가되면 구 선택 칩 줄이 자동으로 나타납니다. |
| 출처 | 전체 / 네이버 / 호갱노노 |
| 테마 | 헤더 우측 🌙/☀️ 버튼으로 라이트 ↔ 다크 전환. 라이트가 기본이고, 고른 테마는 `localStorage`(`cj-apt-theme-v1`)에 저장돼 새로고침해도 유지됩니다. 폰의 시스템 다크 설정은 따르지 않습니다. |
| 검색 | 단지명(동/호 포함) 검색 |
| 정렬 | 최신 확인순 / 낮은 가격순 / 높은 가격순 / 넓은 면적순 |
| 카드 | 거래유형·가격·출처·단지명·동·층/향·**평수(예: 33평)**·공급/전용면적·확인일·중개사·원문 링크 |
| 더 보기 | 24건씩 이어서 불러옵니다 (스크롤하면 자동으로 이어짐) |

**평형 표기**: 카드에는 `33평 (공급 108 / 전용 85㎡)`처럼 **평수를 앞에 크게** 보여 줍니다.
평형은 **공급면적 ÷ 3.3058**을 반올림한 값이고, 공급면적이 없는 매물만 전용면적으로 환산합니다.
흔히 말하는 "34평형"이 공급면적 112㎡ 전후를 뜻하기 때문입니다.
필터의 평형 구간도 같은 값으로 나눕니다(20평 미만 / 20평대 / 30평대 / 40평대 이상).

## 홈 화면에 추가

- **iPhone(Safari)**: 공유 버튼 → `홈 화면에 추가`
- **Android(Chrome)**: 우측 상단 메뉴 → `앱 설치` 또는 `홈 화면에 추가`

홈 화면에서 열면 주소창 없이 전체 화면으로 뜨고, 한 번 열어 둔 화면은 오프라인에서도 껍데기가 열립니다.
(매물 데이터는 열 때마다 최신 `data.json`을 먼저 확인합니다.)

## 폴더 구조

```
.
├─ index.html          화면 뼈대
├─ styles.css          모바일 우선 스타일 (라이트 기본 + `html[data-theme="dark"]` 다크 테마)
├─ app.js              필터·정렬·렌더링 (외부 라이브러리 없음)
├─ data.json           매물 데이터 + 요약 통계(평형 포함) (build_data.py로 생성)
├─ build_data.py       수집 결과 records.json → data.json 변환기
├─ manifest.json       PWA 매니페스트
├─ sw.js               서비스 워커 (앱 셸 캐시 + data.json 네트워크 우선)
├─ icons/              앱 아이콘 (192/512/apple-touch/ svg)
├─ robots.txt          검색엔진 수집 차단
└─ .nojekyll           GitHub Pages에서 Jekyll 처리 생략
```

## 데이터 갱신 방법

1. `cheongju_apt_dashboard`에서 상당구 동별 매물을 끝까지 스크롤해 모읍니다
   (네이버페이 부동산 `out/full/naver_<법정동코드>.tsv`, 호갱노노 `out/raw/hogang_*.tsv`).
2. 표준 레코드로 합칩니다(중복 제거 포함).

   ```bash
   python3 ../cheongju_apt_dashboard/out/normalize_full.py   # → out/records.json
   ```

3. 구글 시트용 payload를 만들고 시트에 올립니다(요약·전체매물·월세·전세·매매).

   ```bash
   python3 ../cheongju_apt_dashboard/out/build_sheet.py      # → out/updates.json
   gog sheets batch-update --data-json @../cheongju_apt_dashboard/out/updates.json 1pkGxqIprvri1CPCUho3lSkvtDCJaspzuvKEj60YUHOk
   ```

4. 이 폴더에서 변환기를 실행해 `data.json`을 만듭니다.

   ```bash
   python3 build_data.py --src ../cheongju_apt_dashboard/out/records.json
   ```

   `data.json`에 `generated_at`, `summary`(거래유형·출처·동별·평형별 건수), 레코드별 `pyeong`이 들어갑니다.
   수집기에서 확인일자 자리에 원문 URL이 밀려 들어간 호갱노노 레코드는 이 단계에서 자동 보정됩니다.
5. `data.json`을 커밋·푸시하면 GitHub Pages에 반영됩니다.

### 검증

```bash
python3 tests/validate_static.py   # 데이터/스키마/평형 계산/HTML·CSS·JS 정적 검사
python3 tests/ui_check.py          # 실제 브라우저 필터 동작(평형 포함) + 스크린샷
python3 tests/live_check.py        # 배포된 GitHub Pages 실사용 검사
```

`data.json`만 바꾸면 서비스 워커가 네트워크 우선으로 새 데이터를 받아옵니다.
`index.html`·`styles.css`·`app.js`를 고쳤다면 `sw.js`의 `CACHE` 이름(현재 `cj-apt-v1.1.1`) 버전을 올려 주세요.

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
