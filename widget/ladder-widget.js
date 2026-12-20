// 天梯流派小工具（Scriptable）：顯示傳奇聯賽前 50 名流行的配兵流派，點一下開啟天梯頁
// 安裝：iPhone 裝 Scriptable → 新增腳本貼上整份內容 → 主畫面新增 Scriptable 小工具 → 長按編輯，Script 選這支
// 支援小、中、大三種尺寸；在 Scriptable 內直接執行可預覽中尺寸

const COHORT = "50";
const PAGE_URL = "https://st010447.github.io/ClashReport/#ladder";
const DATA_URL = "https://raw.githubusercontent.com/St010447/ClashReport/ladder-data/ladder.json";
const ROWS = { small: 3, medium: 4, large: 8 };

const palette = {
  bg1: new Color("#1d313a"), bg2: new Color("#121f26"),
  gold: new Color("#f1d18a"), text: new Color("#eef3f5"), dim: new Color("#9db0b8"),
  bar: new Color("#86d4c1"), barBack: new Color("#2b3f48"),
  up: new Color("#86d4c1"), down: new Color("#f2a07b"),
};

// 讀取資料；失敗時改用上次快取，離線也看得到
async function loadData() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.cacheDirectory(), "ladder-widget.json");
  try {
    const req = new Request(DATA_URL);
    req.timeoutInterval = 20;
    const data = await req.loadJSON();
    if (!data.summary) throw new Error("格式不符");
    fm.writeString(cache, JSON.stringify(data));
    return { data, offline: false };
  } catch (e) {
    if (fm.fileExists(cache)) return { data: JSON.parse(fm.readString(cache)), offline: true };
    throw e;
  }
}

const typeIds = type => type.split("-");
const unitName = (data, id) => data.units[id]?.name ?? "新兵種";
const typeName = (data, type) => typeIds(type).map(id => unitName(data, id)).join("＋");

async function icon(data, id) {
  const url = data.units[id]?.icon;
  if (!url) return null;
  try { return await new Request(url).loadImage(); } catch { return null; }
}

function topTypes(data, count) {
  const s = data.summary[COHORT];
  const rows = s.types.filter(t => t.players.length || t.attacks >= s.attacks * 0.03).slice(0, count);
  const most = Math.max(1, ...rows.map(t => t.players.length));
  return { s, rows, most };
}

function addRow(parent, data, entry, s, most, family, icons) {
  const row = parent.addStack();
  row.centerAlignContent();
  row.spacing = 6;
  const size = family === "small" ? 18 : 22;
  for (const id of typeIds(entry.type).slice(0, 2)) {
    const img = icons[id];
    if (img) { const i = row.addImage(img); i.imageSize = new Size(size, size); i.cornerRadius = 4; }
  }
  const body = row.addStack();
  body.layoutVertically();
  body.spacing = 2;

  const top = body.addStack();
  top.centerAlignContent();
  const name = top.addText(typeName(data, entry.type));
  name.font = Font.semiboldSystemFont(family === "small" ? 11 : 12);
  name.textColor = palette.text;
  name.lineLimit = 1;
  name.minimumScaleFactor = 0.7;
  top.addSpacer();
  const pct = Math.round(entry.players.length / s.players * 100);
  const count = top.addText(entry.players.length + "人 " + pct + "%");
  count.font = Font.boldSystemFont(family === "small" ? 10 : 11);
  count.textColor = palette.gold;
  count.lineLimit = 1;

  const barWidth = family === "small" ? 90 : family === "medium" ? 190 : 230;
  const bar = body.addStack();
  bar.size = new Size(barWidth, 5);
  bar.backgroundColor = palette.barBack;
  bar.cornerRadius = 2.5;
  const fill = bar.addStack();
  fill.size = new Size(Math.max(3, barWidth * entry.players.length / most), 5);
  fill.backgroundColor = palette.bar;
  fill.cornerRadius = 2.5;
  bar.addSpacer();

  if (family !== "small") {
    const meta = body.addStack();
    const triple = Math.round(entry.triples / entry.attacks * 100);
    const t = meta.addText("三星 " + triple + "%");
    t.font = Font.systemFont(10);
    t.textColor = palette.dim;
    meta.addSpacer(8);
    if (entry.change !== null && entry.change !== 0) {
      const c = meta.addText((entry.change > 0 ? "▲ " : "▼ ") + Math.abs(entry.change).toFixed(1));
      c.font = Font.systemFont(10);
      c.textColor = entry.change > 0 ? palette.up : palette.down;
    }
  }
}

async function build() {
  const family = config.widgetFamily || "medium";
  const w = new ListWidget();
  w.url = PAGE_URL;
  w.setPadding(12, 14, 10, 14);
  const gradient = new LinearGradient();
  gradient.colors = [palette.bg1, palette.bg2];
  gradient.locations = [0, 1];
  w.backgroundGradient = gradient;
  w.refreshAfterDate = new Date(Date.now() + 60 * 60 * 1000);

  let result;
  try {
    result = await loadData();
  } catch (e) {
    const t = w.addText("天梯資料讀取失敗");
    t.font = Font.boldSystemFont(13);
    t.textColor = palette.text;
    const d = w.addText(String(e.message || e));
    d.font = Font.systemFont(10);
    d.textColor = palette.dim;
    return w;
  }
  const { data, offline } = result;
  const { s, rows, most } = topTypes(data, ROWS[family] ?? 4);

  const head = w.addStack();
  head.centerAlignContent();
  const title = head.addText(family === "small" ? "天梯前 " + COHORT : "天梯前 " + COHORT + " 流行配兵");
  title.font = Font.boldSystemFont(family === "small" ? 12 : 13);
  title.textColor = palette.gold;
  head.addSpacer();
  const updated = new Date(data.updated);
  const stamp = head.addText((offline ? "離線 " : "") + (updated.getMonth() + 1) + "/" + updated.getDate());
  stamp.font = Font.systemFont(10);
  stamp.textColor = offline ? palette.down : palette.dim;
  w.addSpacer(6);

  // 圖示一次載入，避免逐列等待
  const ids = [...new Set(rows.flatMap(r => typeIds(r.type).slice(0, 2)))];
  const loaded = await Promise.all(ids.map(id => icon(data, id)));
  const icons = Object.fromEntries(ids.map((id, i) => [id, loaded[i]]));

  rows.forEach((entry, i) => {
    addRow(w, data, entry, s, most, family, icons);
    if (i < rows.length - 1) w.addSpacer(family === "small" ? 5 : 6);
  });
  w.addSpacer();
  return w;
}

const widget = await build();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
