#!/usr/bin/env python3
"""청주 아파트 매물 대시보드 수집 결과 -> 모바일 웹앱 data.json

사용:
    python3 build_data.py
    python3 build_data.py --src ../cheongju_apt_dashboard/out/records.json --out data.json

하는 일
1. 대시보드 수집기의 records.json(표준 레코드 목록)을 읽습니다.
2. 앱에 필요한 메타데이터(수집 시각, 요약 통계, 구/동/출처 목록)를 붙입니다.
3. 수집기에서 열이 한 칸 밀려 확인일자 자리에 원문 URL이 들어간 레코드
   (호갱노노 일부)를 바로잡습니다. 원본 파일은 건드리지 않습니다.
4. 가격 범위 표기("3억 5,000 ~ 3억 6,000")의 상한을 range_max_text로 뽑습니다.
5. 구조 검증을 통과하면 UTF-8 JSON으로 저장합니다.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SRC = os.path.normpath(
    os.path.join(HERE, "..", "cheongju_apt_dashboard", "out", "records.json")
)
DEFAULT_OUT = os.path.join(HERE, "data.json")
DEFAULT_UPDATES = os.path.normpath(
    os.path.join(HERE, "..", "cheongju_apt_dashboard", "out", "updates.json")
)

SOURCE_KEYS = {
    "네이버페이부동산": "naver",
    "네이버": "naver",
    "호갱노노": "hogangnono",
}
SOURCE_LABELS = {"naver": "네이버", "hogangnono": "호갱노노"}
TRADES = ("매매", "전세", "월세")
PYEONG_BUCKETS = ("20미만", "20대", "30대", "40이상", "미상")
PYEONG_PER_M2 = 3.305785
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL_RE = re.compile(r"^https?://")


def read_json(path: str):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def collection_time(updates_path: str, src_path: str) -> dt.datetime:
    """수집 시트의 '마지막 업데이트' 값을 우선 쓰고, 없으면 원본 파일 시각."""
    try:
        payload = read_json(updates_path)
        for sheet in payload if isinstance(payload, list) else []:
            for row in sheet.get("values", []):
                if len(row) >= 2 and "마지막 업데이트" in str(row[0]):
                    stamp = dt.datetime.strptime(str(row[1]).strip(), "%Y-%m-%d %H:%M")
                    return stamp.replace(tzinfo=dt.timezone(dt.timedelta(hours=9)))
    except (OSError, ValueError, TypeError):
        pass
    return dt.datetime.fromtimestamp(os.path.getmtime(src_path)).astimezone(
        dt.timezone(dt.timedelta(hours=9))
    )


def pyeong_of(supply, exclusive):
    """공급면적(없으면 전용면적)을 평으로 환산해 반올림한다. 둘 다 없으면 None."""
    area = supply if isinstance(supply, (int, float)) and supply > 0 else exclusive
    if not isinstance(area, (int, float)) or area <= 0:
        return None
    return int(round(area / PYEONG_PER_M2))


def pyeong_bucket(pyeong):
    if pyeong is None:
        return "미상"
    if pyeong < 20:
        return "20미만"
    if pyeong < 30:
        return "20대"
    if pyeong < 40:
        return "30대"
    return "40이상"


def clean_record(raw: dict, index: int) -> dict:
    source = (raw.get("source") or "").strip()
    source_key = SOURCE_KEYS.get(source, "naver")

    confirm = raw.get("confirm_date")
    url = raw.get("url")
    confirm = confirm.strip() if isinstance(confirm, str) else None
    url = url.strip() if isinstance(url, str) else None

    # 수집기 열 밀림 보정: 확인일자 자리에 원문 URL이 들어온 경우
    if confirm and URL_RE.match(confirm):
        if not url:
            url = confirm
        confirm = None
    if confirm and not DATE_RE.match(confirm):
        confirm = None
    if url and not URL_RE.match(url):
        url = None

    price_text = (raw.get("price_text") or "").strip()
    range_max_text = None
    if "~" in price_text:
        tail = price_text.split("~", 1)[1].strip()
        # "매매 3억 5,000 ~ 3억 6,000" -> "3억 6,000"
        # "월세 3,000/140 ~ 3,000/150" -> "3,000/150"
        range_max_text = tail or None

    seed = f"{source_key}|{raw.get('complex_name')}|{raw.get('building_name')}|{price_text}|{index}"
    rec = {
        "id": hashlib.sha1(seed.encode("utf-8")).hexdigest()[:10],
        "source": source,
        "source_key": source_key,
        "source_label": SOURCE_LABELS[source_key],
        "gu": (raw.get("gu") or "").strip(),
        "dong": (raw.get("dong") or "").strip(),
        "complex_name": (raw.get("complex_name") or "").strip(),
        "building_name": raw.get("building_name") or None,
        "trade_type": (raw.get("trade_type") or "").strip(),
        "price_text": price_text,
        "range_max_text": range_max_text,
        "deposit_manwon": raw.get("deposit_manwon"),
        "monthly_manwon": raw.get("monthly_manwon"),
        "area_supply": raw.get("area_supply"),
        "area_label": raw.get("area_label") or None,
        "area_exclusive": raw.get("area_exclusive"),
        "pyeong": pyeong_of(raw.get("area_supply"), raw.get("area_exclusive")),
        "floor_text": raw.get("floor_text") or None,
        "direction": raw.get("direction") or None,
        "confirm_date": confirm,
        "realtor": (raw.get("realtor") or "").strip() or None,
        "url": url,
    }
    if rec["monthly_manwon"] in (0, ""):
        rec["monthly_manwon"] = None
    return rec


def validate(records: list[dict], summary: dict) -> list[str]:
    errors: list[str] = []
    if len(records) != summary["total"]:
        errors.append("summary.total != len(records)")
    ids = [r["id"] for r in records]
    if len(ids) != len(set(ids)):
        errors.append("duplicate record ids")
    for i, r in enumerate(records):
        tag = f"records[{i}]"
        if r["trade_type"] not in TRADES:
            errors.append(f"{tag}: bad trade_type {r['trade_type']!r}")
        if not isinstance(r["deposit_manwon"], int):
            errors.append(f"{tag}: deposit_manwon not int")
        if r["trade_type"] == "월세" and not isinstance(r["monthly_manwon"], int):
            errors.append(f"{tag}: 월세 without monthly_manwon")
        for key in ("area_supply", "area_exclusive"):
            if r[key] is not None and not isinstance(r[key], (int, float)):
                errors.append(f"{tag}: {key} not number")
        if r["pyeong"] != pyeong_of(r["area_supply"], r["area_exclusive"]):
            errors.append(f"{tag}: pyeong mismatch")
        if (r["area_supply"] is None and r["area_exclusive"] is None) != (r["pyeong"] is None):
            errors.append(f"{tag}: pyeong without area")
        if r["confirm_date"] and not DATE_RE.match(r["confirm_date"]):
            errors.append(f"{tag}: bad confirm_date {r['confirm_date']!r}")
        if r["url"] and not URL_RE.match(r["url"]):
            errors.append(f"{tag}: bad url {r['url']!r}")
        if not r["complex_name"]:
            errors.append(f"{tag}: empty complex_name")
    return errors


def build(src: str, out: str, updates: str) -> dict:
    raw = read_json(src)
    if not isinstance(raw, list):
        raise SystemExit("records.json must be a JSON array")
    records = [clean_record(item, i) for i, item in enumerate(raw)]

    by_trade = Counter(r["trade_type"] for r in records)
    by_source = Counter(r["source_label"] for r in records)
    by_dong = Counter(r["dong"] for r in records)
    by_gu = Counter(r["gu"] for r in records)
    by_pyeong = Counter(pyeong_bucket(r["pyeong"]) for r in records)
    stamp = collection_time(updates, src)

    summary = {
        "total": len(records),
        "by_trade": {t: by_trade.get(t, 0) for t in TRADES},
        "by_source": {k: by_source.get(v, 0) for k, v in SOURCE_LABELS.items()},
        "by_dong": dict(by_dong.most_common()),
        "by_gu": dict(by_gu.most_common()),
        "by_pyeong": {k: by_pyeong.get(k, 0) for k in PYEONG_BUCKETS},
        "complex_count": len({r["complex_name"] for r in records}),
        "with_url": sum(1 for r in records if r["url"]),
        "with_realtor": sum(1 for r in records if r["realtor"]),
        "missing_confirm": sum(1 for r in records if not r["confirm_date"]),
    }

    errors = validate(records, summary)
    if errors:
        print("data validation failed:", file=sys.stderr)
        for err in errors[:30]:
            print(" -", err, file=sys.stderr)
        raise SystemExit(1)

    payload = {
        "schema_version": 1,
        "title": "청주 아파트 매물",
        "generated_at": stamp.isoformat(),
        "generated_at_label": stamp.strftime("%Y-%m-%d %H:%M"),
        "summary": summary,
        "records": records,
    }
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    return payload


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--updates", default=DEFAULT_UPDATES)
    args = ap.parse_args()

    payload = build(args.src, args.out, args.updates)
    s = payload["summary"]
    size = os.path.getsize(args.out)
    print(json.dumps({
        "out": os.path.abspath(args.out),
        "bytes": size,
        "generated_at": payload["generated_at_label"],
        "total": s["total"],
        "by_trade": s["by_trade"],
        "by_source": s["by_source"],
        "by_dong": s["by_dong"],
        "by_pyeong": s["by_pyeong"],
        "complex_count": s["complex_count"],
        "with_url": s["with_url"],
        "with_realtor": s["with_realtor"],
        "missing_confirm": s["missing_confirm"],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
