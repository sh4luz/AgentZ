/**
 * =========================================
 * 🎬 MOVIE LOGIC – ULTRA LOW RAM
 * Sinhala x5 | English fallback
 * Koyeb 512MB SAFE
 * =========================================
 */

const axios = require("axios");
const cheerio = require("cheerio");

// ================================
// ⚡ Ultra-Light Session Store
// ================================
const S = Object.create(null);
const TTL = 120000;

const getS = (id) => {
  const s = S[id];
  if (!s || Date.now() - s.t > TTL) {
    delete S[id];
    return null;
  }
  return s;
};

const setS = (id, data) => (S[id] = { ...data, t: Date.now() });

// ================================
// 🌐 Single Axios Instance
// ================================
const http = axios.create({
  timeout: 15000,
  maxRedirects: 4,
  headers: {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
  },
});

// ================================
// 🔗 Direct Link Resolver
// ================================
async function resolve(url) {
  try {
    const r = await http.get(url, { responseType: "stream" });
    const u = r.request?.res?.responseUrl || url;
    return /\.(mp4|mkv|avi)$/i.test(u) ? u : null;
  } catch {
    return null;
  }
}

// ================================
// 🇱🇰 Sinhala Providers (Unified)
// ================================
const SINHALA_SITES = [
  { name: "SinhalaSub", search: "https://sinhalasub.lk/?s=" },
  { name: "CineSubz", search: "https://cinesubz.net/?s=" },
  { name: "Baiscopelk", search: "https://baiscopelk.com/?s=" },
  { name: "SubSinhala", search: "https://subsinhalamovies.com/?s=" },
  { name: "FilmySub", search: "https://filmysub.lk/?s=" },
];

async function searchSinhala(query) {
  for (const site of SINHALA_SITES) {
    try {
      const { data } = await http.get(site.search + encodeURIComponent(query));
      const $ = cheerio.load(data);

      const a = $("article h2 a").first();
      if (!a.attr("href")) continue;

      return [{
        title: a.text().trim(),
        link: a.attr("href"),
        image: $("article img").first().attr("src"),
        source: "🇱🇰 " + site.name,
        type: "sinhala",
      }];
    } catch {}
  }
  return [];
}

// ================================
// 📥 Sinhala Download Extract
// ================================
async function getSinhalaLinks(post) {
  const { data } = await http.get(post);
  const $ = cheerio.load(data);

  const out = [];
  const btns = $("a")
    .filter((_, e) =>
      /download|direct|mirror/i.test($(e).text())
    )
    .slice(0, 5);

  for (let i = 0; i < btns.length; i++) {
    const href = $(btns[i]).attr("href");
    if (!href) continue;
    const d = await resolve(href);
    if (d) out.push({ quality: "Direct", url: d });
  }
  return out;
}

// ================================
// 🌍 English – YTS
// ================================
async function searchYTS(q) {
  const { data } = await http.get(
    `https://yts.mx/api/v2/list_movies.json?query_term=${q}&limit=3`
  );
  return data?.data?.movies?.map(m => ({
    title: m.title_long,
    link: m.id,
    image: m.medium_cover_image,
    source: "🌍 YTS",
    type: "yts",
  })) || [];
}

async function getYTSLinks(id) {
  const { data } = await http.get(
    `https://yts.mx/api/v2/movie_details.json?movie_id=${id}`
  );
  return data?.data?.movie?.torrents?.map(t => ({
    quality: `${t.quality}`,
    url: t.url,
  })) || [];
}

// ================================
// 🚀 MAIN HANDLER
// ================================
async function handleMovie(sock, from, text, sender) {
  const m = text.trim();

  // SEARCH
  if (m.startsWith(".movie")) {
    const q = m.slice(6).trim();
    if (!q) return sock.sendMessage(from, { text: "Ex: .movie Avatar" });

    await sock.sendMessage(from, { text: "🔍 Searching..." });

    let res = await searchSinhala(q);
    if (!res.length) res = await searchYTS(q);
    if (!res.length) return sock.sendMessage(from, { text: "❌ Not found" });

    setS(sender, { step: 1, res });

    return sock.sendMessage(from, {
      image: { url: res[0].image },
      caption:
        "🎬 *RESULT*\n\n" +
        res.map((r, i) => `*${i + 1}.* ${r.title}\n${r.source}`).join("\n\n") +
        "\n\nReply number",
    });
  }

  // SELECT
  if (/^\d+$/.test(m)) {
    const s = getS(sender);
    if (!s) return;

    if (s.step === 1) {
      const mv = s.res[m - 1];
      if (!mv) return;

      const links =
        mv.type === "sinhala"
          ? await getSinhalaLinks(mv.link)
          : await getYTSLinks(mv.link);

      if (!links.length)
        return sock.sendMessage(from, { text: "❌ No direct links" });

      setS(sender, { step: 2, links });

      return sock.sendMessage(from, {
        text:
          "⬇️ *DOWNLOADS*\n\n" +
          links.map((l, i) => `*${i + 1}.* ${l.quality}`).join("\n") +
          "\n\nReply number",
      });
    }

    if (s.step === 2) {
      const l = s.links[m - 1];
      delete S[sender];
      if (!l) return;
      return sock.sendMessage(from, {
        text: `⬇️ *Direct Download*\n${l.url}`,
      });
    }
  }
}

module.exports = { handleMovie };
