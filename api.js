/* 로컬패스 — 한국조폐공사 공공데이터 OpenAPI 연동 모듈
 *
 * 공공데이터포털(data.go.kr)의 한국조폐공사 데이터는 odcloud.kr 표준 오픈API로 제공된다.
 *   - 통합 가맹점기본정보 : data.go.kr/data/15119539  (가맹점명·주소·위경도·표준산업분류 등)
 *   - 지역사랑상품권 결제정보 : data.go.kr/data/15108292  (지역·업종별 결제건수·결제금액)
 *   - 행정표준코드 법정동코드 : data.go.kr/data/15077871
 *
 * 운영 시 사용법(브라우저 직접호출은 serviceKey 노출/CORS 이슈가 있어 서버·프록시 경유 권장):
 *   localStorage.setItem('lp_serviceKey', '<발급받은 디코딩 serviceKey>');
 *   localStorage.setItem('lp_merchantEndpoint', 'https://api.odcloud.kr/api/15119539/v1/uddi:....');
 *   localStorage.setItem('lp_paymentEndpoint',  'https://api.odcloud.kr/api/15108292/v1/uddi:....');
 *   그리고 URL에 ?live=1 을 붙이면 로컬패스가 실데이터로 동작한다.
 *
 * 키/엔드포인트가 없거나 호출이 실패하면 번들 데모 데이터(data/dataset.js)로 자동 폴백한다.
 */
window.LP_API = (function () {
  "use strict";

  function cfg(k) {
    try { return localStorage.getItem(k) || ""; } catch (e) { return ""; }
  }
  function qs() {
    return new URLSearchParams(location.search);
  }
  function liveEnabled() {
    const p = qs();
    if (p.get("live") === "1") {
      if (p.get("serviceKey")) { try { localStorage.setItem("lp_serviceKey", p.get("serviceKey")); } catch (e) {} }
      return true;
    }
    return false;
  }

  // odcloud 표준 응답: { data:[{...}], page, perPage, totalCount, currentCount }
  async function fetchPage(endpoint, key, page, perPage) {
    const url = endpoint
      + (endpoint.indexOf("?") === -1 ? "?" : "&")
      + "page=" + page + "&perPage=" + perPage
      + "&serviceKey=" + encodeURIComponent(key)
      + "&returnType=JSON";
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status + " " + endpoint);
    const j = await res.json();
    return j.data || j.body || j.items || [];
  }
  async function fetchAll(endpoint, key, perPage, maxPages) {
    const out = [];
    for (let p = 1; p <= maxPages; p++) {
      const rows = await fetchPage(endpoint, key, p, perPage);
      out.push.apply(out, rows);
      if (rows.length < perPage) break;
    }
    return out;
  }

  // 응답 키 이름이 데이터셋 버전마다 달라서 후보 키들로 관대하게 매핑
  function pick(row, keys, dflt) {
    for (const k of keys) {
      for (const rk of Object.keys(row)) {
        if (rk === k || rk.replace(/\s/g, "") === k) {
          const v = row[rk];
          if (v !== undefined && v !== null && v !== "") return v;
        }
      }
    }
    return dflt;
  }
  function num(v) { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isNaN(n) ? null : n; }

  function catOf(name) {
    const food = ["한식", "분식", "일식", "중식", "카페", "제과", "치킨", "음식", "식당", "고기", "커피"];
    const med = ["약국", "의원", "병원", "치과", "한의", "의료"];
    if (food.some(s => (name || "").indexOf(s) >= 0)) return "음식점";
    if (med.some(s => (name || "").indexOf(s) >= 0)) return "의료";
    return "생활";
  }
  const ICON = { "음식점": "🍚", "의료": "🏥", "생활": "🛒" };

  // 가맹점기본정보 row -> 로컬패스 가맹점 스키마
  function mapMerchant(row, i) {
    const name = pick(row, ["가맹점명", "상호명", "업체명"], "가맹점" + i);
    const sub = pick(row, ["표준산업분류코드명", "업종", "업종명", "업태"], "");
    const cat = catOf(sub || name);
    const addr = pick(row, ["소재지도로명주소", "도로명주소", "주소", "소재지지번주소"], "");
    const lat = num(pick(row, ["위도", "lat", "y"], null));
    const lng = num(pick(row, ["경도", "lng", "x"], null));
    const dong = (addr.match(/(\S+동)\b/) || [])[1] || pick(row, ["읍면동명", "법정동명"], "");
    return {
      id: "ODC-" + (pick(row, ["가맹점관리번호", "번호", "id"], i)),
      name: name, catMajor: cat, catMinor: sub || cat, icon: ICON[cat],
      sido: pick(row, ["시도명", "시도"], ""), sigungu: pick(row, ["시군구명", "시군구"], ""), dong: dong,
      addr: addr, lat: lat, lng: lng,
      useGiftCard: true,
      giftCardType: pick(row, ["상품권종류", "상품권명"], "지역사랑상품권"),
      payCount: 0, payAmount: 0, paySeries: [],
      access: { wheelchair: null, ramp: null, stepFree: null, accessibleToilet: null, verified: false, source: null, verifiedAt: null },
      phone: pick(row, ["대표전화번호", "전화번호", "연락처"], ""),
      updatedAt: pick(row, ["데이터기준일자", "기준일자", "갱신일"], ""),
    };
  }

  // 결제정보 -> 동/업종 키별 결제 활성도 합산
  function indexPayments(rows) {
    const byDong = {};
    rows.forEach(r => {
      const dong = pick(r, ["읍면동명", "행정동명", "법정동명", "동명"], "");
      const cnt = num(pick(r, ["결제건수", "이용건수", "건수"], 0)) || 0;
      const amt = num(pick(r, ["결제금액", "이용금액", "금액"], 0)) || 0;
      if (!byDong[dong]) byDong[dong] = { count: 0, amount: 0 };
      byDong[dong].count += cnt; byDong[dong].amount += amt;
    });
    return byDong;
  }

  async function load() {
    if (!liveEnabled()) return null;
    const key = cfg("lp_serviceKey");
    const mEnd = cfg("lp_merchantEndpoint");
    if (!key || !mEnd) { console.warn("[LP_API] serviceKey/endpoint 미설정 → 데모 데이터 사용"); return null; }
    try {
      const mrows = await fetchAll(mEnd, key, 500, 6);
      let merchants = mrows.map(mapMerchant).filter(m => m.lat && m.lng);
      const pEnd = cfg("lp_paymentEndpoint");
      if (pEnd) {
        const prows = await fetchAll(pEnd, key, 500, 4);
        const idx = indexPayments(prows);
        merchants.forEach(m => {
          const agg = idx[m.dong];
          if (agg) {
            // 동 단위 합계를 가맹점 수로 균등 배분(데모 추정)
            m.payCount = Math.max(1, Math.round(agg.count / 20));
            m.payAmount = Math.round(agg.amount / 20);
            m.paySeries = [{ month: "2026-05", count: m.payCount, amount: m.payAmount }];
          }
        });
      }
      if (!merchants.length) throw new Error("매핑된 가맹점 0건");
      console.info("[LP_API] 실데이터 로드:", merchants.length, "건");
      return merchants;
    } catch (e) {
      console.error("[LP_API] 실데이터 호출 실패 → 데모 데이터 폴백:", e.message);
      return null;
    }
  }

  return { load: load, liveEnabled: liveEnabled };
})();
