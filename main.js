// ------------------------ UTIL ------------------------
/** Pilih header pertama yang ada dari kandidat */
function pickHeader(headers, candidates) {
  const map = new Map(headers.map((h) => [h.toLowerCase().trim(), h]));
  for (const cand of candidates) {
    const key = cand.toLowerCase().trim();
    if (map.has(key)) return map.get(key);
  }
  return null;
}

/** Bersihkan label: hapus URL/hashtag, rapikan spasi, dan potong */
function cleanLabel(title, artist) {
  const strip = (s) =>
    String(s || "")
      .replace(/https?:\/\/\S+/gi, "") // hapus URL
      .replace(/#[^\s#]+/g, "") // hapus hashtag
      .replace(/\s+/g, " ") // spasi ganda -> tunggal
      .trim();

  let t = strip(title);
  let a = strip(artist);
  let combined = a ? `${t} — ${a}` : t;
  if (combined.length > 70) combined = combined.slice(0, 67) + "…";
  return combined || "Tidak diketahui";
}

/** Konversi string angka ke number (dukung: 1,234,567 | 1.234.567 | 1.2M | 3,4 juta | 750K | 2B) */
function parseNumberSmart(raw) {
  if (raw === null || raw === undefined) return NaN;
  let s = String(raw).trim();
  if (!s) return NaN;

  const lower = s.toLowerCase();

  // Ambil angka utama (mendukung 1.234,56 atau 1,234.56 atau 1234.56)
  const m = lower.match(/(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)/);
  if (!m) return NaN;

  let numStr = m[0];

  // Tentukan apakah tanda koma/titik adalah pemisah ribuan atau desimal
  const hasDot = numStr.includes(".");
  const hasComma = numStr.includes(",");

  if (hasDot && hasComma) {
    // Ambil yang paling kanan sebagai desimal
    if (numStr.lastIndexOf(".") > numStr.lastIndexOf(",")) {
      numStr = numStr.replace(/,/g, "");
    } else {
      numStr = numStr.replace(/\./g, "").replace(",", ".");
    }
  } else if (hasComma) {
    // Jika pola ribuan: 1,234,567 => hapus koma
    if (/^\d{1,3}(,\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/,/g, "");
    } else {
      numStr = numStr.replace(",", ".");
    }
  } else if (hasDot) {
    // Jika pola ribuan: 1.234.567 => hapus titik
    if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/\./g, "");
    } // else dot sudah desimal yang benar
  }

  let value = parseFloat(numStr);
  if (isNaN(value)) return NaN;

  // Cek suffix
  const after = lower.slice(m.index + m[0].length).trim();
  // Ambil kata pertama setelah angka (untuk "juta", "rb", dll)
  const suffixMatch = after.match(/^([a-z\u00C0-\u024F]+)/i);
  const suffix = suffixMatch ? suffixMatch[1] : "";

  if (/^(k|rb|ribu)$/.test(suffix)) value *= 1e3;
  else if (/^(m|jt|juta|mn)$/.test(suffix)) value *= 1e6;
  else if (/^(b|bn|milyar|billion)$/.test(suffix)) value *= 1e9;

  return value;
}

/** Cari header terbaik untuk title/artist/views/likes/comments dari berbagai kemungkinan */
function resolveHeaders(headers) {
  const titleH = pickHeader(headers, [
    "Title",
    "Video Title",
    "Track Name",
    "Track",
    "Song",
    "Name",
  ]);
  const artistH = pickHeader(headers, [
    "Artist",
    "Channel",
    "Channel Name",
    "Singer",
    "Creator",
  ]);
  const viewsH = pickHeader(headers, [
    "Views",
    "View Count",
    "Views Count",
    "view_count",
    "Total Views",
  ]);
  const likesH = pickHeader(headers, [
    "Likes",
    "Like Count",
    "likes",
    "Likes Count",
  ]);
  const commentsH = pickHeader(headers, [
    "Comments",
    "Comment Count",
    "comments",
  ]);
  return { titleH, artistH, viewsH, likesH, commentsH };
}

/** Format angka ke label indah (misal 12345678 -> 12.35M) */
function formatCompact(n) {
  if (!isFinite(n)) return "-";
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (abs >= 1e3) return (n / 1e3).toFixed(2) + "K";
  return n.toLocaleString();
}

// ------------------------ DATA ------------------------
function parseCSVWithPapa(path) {
  return new Promise((resolve, reject) => {
    Papa.parse(path, {
      download: true,
      header: true,
      skipEmptyLines: true,
      complete: (res) => resolve(res.data),
      error: (err) => reject(err),
    });
  });
}

// ------------------------ CHART ------------------------
let chart;
let rawRows = [];

async function loadData() {
  rawRows = await parseCSVWithPapa("youtube-top-100-songs-2025.csv");
}

function buildDataset(metric = "views", topN = 10) {
  if (!rawRows.length) return { labels: [], values: [], info: "" };

  const headers = Object.keys(rawRows[0]);
  const { titleH, artistH, viewsH, likesH, commentsH } =
    resolveHeaders(headers);

  // Tentukan kolom target
  const metricHeader =
    {
      views: viewsH,
      likes: likesH,
      comments: commentsH,
    }[metric] || viewsH;

  if (!metricHeader) {
    return {
      labels: [],
      values: [],
      info: `Kolom untuk metrik "${metric}" tidak ditemukan di CSV.`,
    };
  }

  // Bentuk baris bersih
  const rows = rawRows
    .map((r) => {
      const title = r[titleH] ?? "";
      const artist = r[artistH] ?? "";
      const val = parseNumberSmart(r[metricHeader]);
      return {
        label: cleanLabel(title, artist),
        value: val,
      };
    })
    .filter((d) => d.label && isFinite(d.value));

  // Urutkan dan ambil Top N
  const top = rows.sort((a, b) => b.value - a.value).slice(0, topN);

  return {
    labels: top.map((d) => d.label),
    values: top.map((d) => d.value),
    info: `Sumber: ${top.length} item • Kolom judul: ${
      titleH || "-"
    } • Kolom metrik: ${metricHeader}`,
  };
}

function renderChart(metric = "views", topN = 10) {
  const { labels, values, info } = buildDataset(metric, topN);

  const metaEl = document.getElementById("meta");
  metaEl.textContent = info;

  const ctx = document.getElementById("songChart").getContext("2d");
  if (chart) chart.destroy();

  chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: `Top ${topN} berdasarkan ${metric}`,
          data: values,
          backgroundColor: [
            "#3b82f6",
            "#6366f1",
            "#8b5cf6",
            "#a855f7",
            "#ec4899",
            "#06b6d4",
            "#0ea5e9",
            "#14b8a6",
            "#22c55e",
            "#f59e0b",
          ],
          borderColor: "#0f172a",
          borderWidth: 1.5,
          hoverBackgroundColor: "#a855f7",
        },
      ],
    },
    options: {
      indexAxis: "y", // bar horizontal → label panjang lebih rapi
      maintainAspectRatio: false,
      responsive: true,
      plugins: {
        legend: { display: false },
        title: {
          display: true,
          text: `Top ${topN} Lagu YouTube 2025 berdasarkan ${metric}`,
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const raw = ctx.raw;
              return `${formatCompact(raw)} ${metric}`;
            },
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: {
            callback: (v) => formatCompact(v),
          },
          title: {
            display: true,
            text: metric[0].toUpperCase() + metric.slice(1),
          },
        },
        y: {
          ticks: { autoSkip: false, maxTicksLimit: 12 },
        },
      },
    },
  });
}

// ------------------------ INIT ------------------------
async function init() {
  await loadData();
  renderChart("views", 10);

  document.getElementById("applyBtn").addEventListener("click", () => {
    const metric = document.getElementById("metricSelect").value;
    const topN = Math.max(
      5,
      Math.min(30, parseInt(document.getElementById("topN").value || "10", 10))
    );
    renderChart(metric, topN);
  });
  // ===================== Tambahan Visualisasi Pie & Line Chart =====================
  const headers = Object.keys(rawRows[0]);
  const { artistH, viewsH } = resolveHeaders(headers);
  if (!artistH || !viewsH) {
    console.warn(
      "Kolom artist atau views tidak ditemukan, skip chart tambahan"
    );
    return;
  }

  // === PIE CHART: Distribusi total views per artis (Top 5) ===
  const artistViews = {};
  rawRows.forEach((r) => {
    const artist = r[artistH] || "Unknown";
    const views = parseNumberSmart(r[viewsH]);
    if (isFinite(views))
      artistViews[artist] = (artistViews[artist] || 0) + views;
  });

  const topArtists = Object.entries(artistViews)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  if (window.pieChart) window.pieChart.destroy();
  let pieCanvas = document.getElementById("artistChart");
  if (!pieCanvas) {
    const div = document.createElement("div");
    div.className = "chart-small";
    div.innerHTML = `<h2>Distribusi Views per Artis (Top 5)</h2><canvas id="artistChart"></canvas>`;
    document.querySelector(".container").appendChild(div);
    pieCanvas = document.getElementById("artistChart");
  }

  const ctxPie = pieCanvas.getContext("2d");
  window.pieChart = new Chart(ctxPie, {
    type: "doughnut",
    data: {
      labels: topArtists.map(([a]) => a),
      datasets: [
        {
          data: topArtists.map(([, v]) => v),
          backgroundColor: [
            "#3b82f6",
            "#8b5cf6",
            "#f59e0b",
            "#06b6d4",
            "#ef4444",
          ],
          hoverOffset: 10,
        },
      ],
    },
    options: {
      plugins: {
        title: {
          display: true,
          text: "Distribusi Views per Artis (Top 5)",
          color: "#a855f7",
        },
        legend: { position: "bottom", labels: { color: "#e2e8f0" } },
      },
    },
  });

  // === LINE CHART: Rata-rata views berdasarkan ranking (10 per kelompok) ===
  const sortedViews = rawRows
    .map((r) => parseNumberSmart(r[viewsH]))
    .filter((v) => isFinite(v))
    .sort((a, b) => b - a);

  const groupSize = 10;
  const avgGroups = [];
  for (let i = 0; i < sortedViews.length; i += groupSize) {
    const chunk = sortedViews.slice(i, i + groupSize);
    const avg = chunk.reduce((a, b) => a + b, 0) / chunk.length;
    avgGroups.push(avg);
  }

  if (window.lineChart) window.lineChart.destroy();
  let lineCanvas = document.getElementById("trendChart");
  if (!lineCanvas) {
    const div = document.createElement("div");
    div.className = "chart-small";
    div.innerHTML = `<h2>Rata-rata Views per Ranking</h2><canvas id="trendChart"></canvas>`;
    document.querySelector(".container").appendChild(div);
    lineCanvas = document.getElementById("trendChart");
  }

  const ctxLine = lineCanvas.getContext("2d");
  window.lineChart = new Chart(ctxLine, {
    type: "line",
    data: {
      labels: avgGroups.map(
        (_, i) => `Rank ${i * groupSize + 1}-${(i + 1) * groupSize}`
      ),
      datasets: [
        {
          label: "Rata-rata Views",
          data: avgGroups,
          borderColor: "#3b82f6",
          backgroundColor: "rgba(59,130,246,0.2)",
          fill: true,
          tension: 0.3,
        },
      ],
    },
    options: {
      plugins: {
        title: {
          display: true,
          text: "Rata-rata Views per Ranking",
          color: "#a855f7",
        },
        legend: { display: false },
      },
      scales: {
        y: { ticks: { color: "#e2e8f0", callback: (v) => formatCompact(v) } },
        x: { ticks: { color: "#94a3b8" } },
      },
    },
  });
  // =======================================================================
}

init();
