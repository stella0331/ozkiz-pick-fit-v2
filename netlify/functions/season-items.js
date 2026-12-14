// [시즌 아이템 파악] 탭용 API.
//   GET /api/season-items?options=1                  → 필터 선택지(개발년도·시즌·복종·진행상태)를 노션 제품DB 설정에서 그대로 읽어옴
//   GET /api/season-items?year=2027&season=봄&cursor=… → 조건에 맞는 제품을 노션에서 한 페이지(100개)씩 실시간 조회
// 코디 보드용 캐시(/api/products)와 달리 진행상태로 거르지 않아요. 샘플·개발 단계 신상까지 모두 세기 위해서예요.
const {
  notionFetch,
  queryDatabasePage,
  NotionRateLimitError,
  getTitle,
  getSelect,
  getMultiSelect,
  getStatus,
  getDate,
} = require("./_notion");

const PRODUCT_DB_ID = "5d2ae3562c064494b6b1f0fc6469aa8a";

function optionNames(prop) {
  if (!prop) return [];
  const src = prop.select || prop.multi_select || prop.status;
  return (src?.options || []).map((o) => o.name).filter(Boolean);
}

function mapItem(page) {
  return {
    id: page.id,
    url: page.url || "",
    name: getTitle(page, "제품명"),
    category: getSelect(page, "복종"),
    season: getMultiSelect(page, "시즌"),
    year: getSelect(page, "개발년도"),
    gender: getSelect(page, "성별"),
    status: getStatus(page, "진행상태"),
    arrivalDate: getDate(page, "입고일"),
  };
}

exports.handler = async (event) => {
  const headers = { "Content-Type": "application/json" };
  const q = event.queryStringParameters || {};
  try {
    if (q.options === "1") {
      const db = await notionFetch(`/databases/${PRODUCT_DB_ID}`);
      const p = db.properties || {};
      return {
        statusCode: 200,
        headers: { ...headers, "Cache-Control": "public, max-age=600" },
        body: JSON.stringify({
          years: optionNames(p["개발년도"]),
          seasons: optionNames(p["시즌"]),
          categories: optionNames(p["복종"]),
          statuses: optionNames(p["진행상태"]),
        }),
      };
    }

    const year = (q.year || "").trim();
    if (!year) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "개발연도를 선택해주세요." }) };
    }
    const and = [
      { property: "브랜드", select: { equals: "오즈키즈" } },
      { property: "개발년도", select: { equals: year } },
    ];
    const season = (q.season || "").trim();
    if (season) and.push({ property: "시즌", multi_select: { contains: season } });

    const { results, hasMore, nextCursor } = await queryDatabasePage(PRODUCT_DB_ID, q.cursor || undefined, { and });
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ items: results.map(mapItem), hasMore, nextCursor }),
    };
  } catch (err) {
    if (err instanceof NotionRateLimitError) {
      return { statusCode: 429, headers, body: JSON.stringify({ error: "rate_limited", retryAfter: err.retryAfter }) };
    }
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
