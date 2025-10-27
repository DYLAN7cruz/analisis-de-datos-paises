// ===== Utilidades =====
const $ = id => document.getElementById(id);
const fmt = n => (n === null || n === undefined || isNaN(n) ? "—" : new Intl.NumberFormat("es-EC").format(n));
const unique = arr => [...new Set(arr)];

let RAW_ROWS = [];
let FILTERED_ROWS = [];
let COUNTRIES = [];
let YEARS = [];
let histChart, scatterChart, compareChart;

function computeStats(values) {
  const v = values.filter(x => Number.isFinite(x));
  if (v.length === 0) return { max:null, min:null, sum:null, mean:null, mode:null, variance:null, stdev:null };
  let modeVal = null;
  try { modeVal = ss.mode(v); } catch { modeVal = null; }
  return {
    max: ss.max(v), min: ss.min(v),
    sum: v.reduce((a,b)=>a+b,0),
    mean: ss.mean(v), mode: modeVal,
    variance: ss.variance(v), stdev: ss.standardDeviation(v)
  };
}

function renderStats(stats) {
  const map = [
    ["Máximo", stats.max], ["Mínimo", stats.min], ["Suma", stats.sum],
    ["Promedio", stats.mean], ["Moda", stats.mode],
    ["Varianza", stats.variance], ["Desv. Estándar", stats.stdev],
  ];
  $("statsGrid").innerHTML = map.map(([k,v]) =>
    `<div class="stat"><div class="k">${k}</div><div class="v">${fmt(v)}</div></div>`
  ).join("");
}

function buildHistogram(values, binCount = 10) {
  const v = values.filter(Number.isFinite);
  if (v.length === 0) return { labels: [], counts: [] };
  const min = ss.min(v), max = ss.max(v);
  const width = (max - min) / binCount || 1;
  const counts = new Array(binCount).fill(0);
  for (const val of v) {
    let idx = Math.floor((val - min) / width);
    if (idx >= binCount) idx = binCount - 1;
    counts[idx]++;
  }
  const labels = counts.map((_, i) => {
    const a = min + i * width, b = a + width;
    return `${fmt(Math.round(a))}–${fmt(Math.round(b))}`;
  });
  return { labels, counts };
}

// ===== Poblar selects =====
function populateSelect(selectEl, options, { placeholder = null } = {}) {
  selectEl.innerHTML = "";
  if (placeholder !== null) {
    const opt = document.createElement("option");
    opt.value = ""; opt.textContent = placeholder;
    selectEl.appendChild(opt);
  }
  for (const value of options) {
    const opt = document.createElement("option");
    opt.value = String(value);
    opt.textContent = String(value);
    selectEl.appendChild(opt);
  }
}

// ===== Carga del JSON local =====
(async function init() {
  try {
    $("loadStatus").textContent = "Cargando datos incluidos…";
    const res = await fetch("data/credits.json");
    const json = await res.json();
    onDataLoaded(json);
  } catch (e) {
    $("loadStatus").textContent = "Error al cargar data/credits.json";
    console.error(e);
  }
})();

function normalizeRow(r) {
  return {
    country: String(r.country ?? r.Country ?? r["Country Name"] ?? "").trim(),
    year: Number(r.year ?? r.Year),
    credits: Number(r.credits ?? r.value ?? r.amount)
  };
}

function onDataLoaded(rows) {
  RAW_ROWS = rows.map(normalizeRow).filter(r => r.country && Number.isFinite(r.year) && Number.isFinite(r.credits));

  COUNTRIES = unique(RAW_ROWS.map(r => r.country)).sort((a,b)=>a.localeCompare(b));
  YEARS = unique(RAW_ROWS.map(r => r.year)).sort((a,b)=>a-b);

  // Poblar selects principales
  populateSelect($("countrySelect"), COUNTRIES, { placeholder: "Seleccione país…" });
  populateSelect($("yearSelect"), YEARS, { placeholder: "Todos" });

  // Poblar selects de comparación
  populateSelect($("cmpCountryA"), COUNTRIES, { placeholder: "Seleccione país A…" });
  populateSelect($("cmpCountryB"), COUNTRIES, { placeholder: "Seleccione país B…" });
  populateSelect($("cmpYearSelect"), YEARS, { placeholder: "Todos" });

  $("loadStatus").textContent = `Filas: ${RAW_ROWS.length}. Países: ${COUNTRIES.length}. Años: ${YEARS[0]}–${YEARS[YEARS.length-1]}`;

  // Acción por defecto: seleccionar primer país y "Todos" los años
  $("countrySelect").value = COUNTRIES[0] ?? "";
  $("yearSelect").value = "";
  filterAndRender();
}

// ===== Filtros y estadísticas =====
$("btnFilter").addEventListener("click", filterAndRender);
$("countrySelect").addEventListener("change", filterAndRender);
$("yearSelect").addEventListener("change", filterAndRender);

function filterAndRender() {
  if (RAW_ROWS.length === 0) return;
  const c = $("countrySelect").value || null;
  const yStr = $("yearSelect").value;
  const y = yStr ? Number(yStr) : null;

  FILTERED_ROWS = RAW_ROWS.filter(r =>
    (!c || r.country === c) &&
    (!y || r.year === y)
  );

  const title = c ? `Estadísticas de "${c}"${Number.isFinite(y) ? ` (año ${y})` : ""}` : "Resultados del filtro";
  $("statsTitle").textContent = title;

  const values = FILTERED_ROWS.map(r => r.credits);
  renderStats(computeStats(values));
  drawHist(values);
  drawScatter(FILTERED_ROWS.map(r => ({ x: r.year, y: r.credits })));
}

// ===== Gráficos =====
function drawHist(values) {
  const { labels, counts } = buildHistogram(values, 10);
  const ctx = $("histChart");
  histChart?.destroy();
  histChart = new Chart(ctx, {
    type: "bar",
    data: { labels, datasets: [{ label: "Frecuencia", data: counts }] },
    options: { responsive: true, scales: { y: { beginAtZero: true } }, plugins: { legend: { display:false } } }
  });
}

function drawScatter(points) {
  const ctx = $("scatterChart");
  scatterChart?.destroy();
  scatterChart = new Chart(ctx, {
    type: "scatter",
    data: { datasets: [{ label: "Año vs Créditos", data: points, pointRadius: 3 }] },
    options: {
      responsive: true,
      scales: {
        x: { type: "linear", title: { display: true, text: "Año" } },
        y: { title: { display: true, text: "Créditos" } }
      }
    }
  });
}

// ===== Comparación =====
$("btnCompare").addEventListener("click", () => {
  const a = $("cmpCountryA").value || null;
  const b = $("cmpCountryB").value || null;
  const yStr = $("cmpYearSelect").value;
  const y = yStr ? Number(yStr) : null;

  if (!a || !b) { drawCompare([]); return; }

  const rowsA = RAW_ROWS.filter(r => r.country === a && (!y || r.year === y));
  const rowsB = RAW_ROWS.filter(r => r.country === b && (!y || r.year === y));

  const statA = computeStats(rowsA.map(r => r.credits));
  const statB = computeStats(rowsB.map(r => r.credits));

  const labels = ["Máx","Mín","Prom","Desv"];
  const dataA = [statA.max, statA.min, statA.mean, statA.stdev];
  const dataB = [statB.max, statB.min, statB.mean, statB.stdev];

  drawCompare([
    { label: a, data: dataA },
    { label: b, data: dataB }
  ], labels);
});

function drawCompare(series, labels=["Máx","Mín","Prom","Desv"]) {
  const ctx = $("compareChart");
  compareChart?.destroy();
  compareChart = new Chart(ctx, {
    type: "radar",
    data: { labels, datasets: series },
    options: { responsive: true, plugins: { legend: { position: "bottom" } }, scales: { r: { beginAtZero:true } } }
  });
}

// ===== Exportar =====
$("btnExportCSV").addEventListener("click", () => {
  if (FILTERED_ROWS.length === 0) return;
  const headers = ["country","year","credits"];
  const csv = [headers.join(","), ...FILTERED_ROWS.map(r => `${r.country},${r.year},${r.credits}`)].join("\n");
  const blob = new Blob([csv], { type:"text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "filtrado.csv"; a.click(); URL.revokeObjectURL(url);
});

$("btnExportPNG").addEventListener("click", () => {
  const canvases = ["histChart","scatterChart","compareChart"]
    .map(id => $(id))
    .filter(cv => cv && cv.toDataURL);
  canvases.forEach((cv, i) => {
    const link = document.createElement("a");
    link.href = cv.toDataURL("image/png");
    link.download = `grafico_${i+1}.png`;
    link.click();
  });
});
