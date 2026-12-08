// 노션 '정한 활동 아카이브' DB → data/activities.json + images/
// 필요한 환경변수: NOTION_TOKEN (노션 통합 시크릿), NOTION_DATABASE_ID
import { mkdir, writeFile, rm } from "node:fs/promises";

const TOKEN = process.env.NOTION_TOKEN;
const DB_ID = (process.env.NOTION_DATABASE_ID || "").replace(/-/g, "");
if (!TOKEN || !DB_ID) {
  console.error("NOTION_TOKEN 과 NOTION_DATABASE_ID 를 설정해 주세요.");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  "Notion-Version": "2022-06-28",
  "Content-Type": "application/json",
};

async function queryAll() {
  const rows = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/databases/${DB_ID}/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({ page_size: 100, start_cursor: cursor }),
    });
    if (!res.ok) throw new Error(`Notion API ${res.status}: ${await res.text()}`);
    const json = await res.json();
    rows.push(...json.results);
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor);
  return rows;
}

const text = (rich = []) => rich.map((t) => t.plain_text).join("");
const names = (p) => (p?.multi_select || (p?.select ? [p.select] : [])).map((o) => o.name);

function extFrom(url, contentType) {
  const m = url.split("?")[0].match(/\.(jpe?g|png|gif|webp|avif)$/i);
  if (m) return m[1].toLowerCase().replace("jpeg", "jpg");
  if (contentType?.includes("png")) return "png";
  if (contentType?.includes("webp")) return "webp";
  if (contentType?.includes("gif")) return "gif";
  return "jpg";
}

async function downloadImage(file, id) {
  const url = file.type === "file" ? file.file.url : file.external?.url;
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const ext = extFrom(url, res.headers.get("content-type"));
    const path = `images/${id}.${ext}`;
    await writeFile(path, Buffer.from(await res.arrayBuffer()));
    return path;
  } catch (e) {
    console.warn(`이미지 다운로드 실패 (${id}): ${e.message}`);
    return null;
  }
}

const pages = await queryAll();
await rm("images", { recursive: true, force: true });
await mkdir("images", { recursive: true });
await mkdir("data", { recursive: true });

const items = [];
for (const page of pages) {
  const p = page.properties;
  const date = p.DATE?.date;
  if (!date?.start) continue; // 날짜 없는 행(템플릿 등)은 제외
  const id = page.id.replace(/-/g, "");
  const files = p["Top Image"]?.files || [];
  items.push({
    id,
    title: text(p.TITLE?.title),
    start: date.start.slice(0, 10),
    end: date.end ? date.end.slice(0, 10) : null,
    category: names(p.CATEGORY),
    detail: names(p.DETAIL),
    channel: names(p.CHANNEL),
    url: p.URL?.url || null,
    memo: text(p.MEMO?.rich_text),
    image: files.length ? await downloadImage(files[0], id) : null,
  });
}

items.sort((a, b) => a.start.localeCompare(b.start));
await writeFile(
  "data/activities.json",
  JSON.stringify({ updated: new Date().toISOString(), items }, null, 2)
);
console.log(`${items.length}건 저장 완료`);
