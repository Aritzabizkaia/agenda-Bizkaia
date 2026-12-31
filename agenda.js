const CATEGORY_ICONS = {
  "Teatro & Artes Escénicas": "🎭",
  "Monólogos & Humor": "😂",
  "Teatro en Euskera": "🗣️",
  "Danza & Circo": "🎪",
  "Cine & Cineclub": "🎬",
  "Visitas Guiadas": "🧭",
  "Mercadillos": "🛍️",
  "Exposiciones": "🖼️",
  "Patrimonio & Museos": "🏰",
  "Charlas & Talleres": "📚",
  "Geoturismo & Costa": "🌊",
  "Naturaleza & Senderismo": "🥾",
  "Naturaleza & Voluntariado": "🌱",
  "Ciencia & Astronomía": "🔭",
  "Ferias & Mercados": "🎪",
};

const WEEKDAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

const NEAR_KEYWORDS = [
  "portugalete", "santurtzi", "sestao", "barakaldo",
  "getxo", "algorta", "romo", "las arenas", "areeta", "leioa", "erandio",
  "sopela", "berango", "urduliz", "plentzia", "gorliz", "barrika",
  "bilbao", "deusto", "zorrotza", "indautxu", "abando", "otxarkoaga",
  "basurto", "rekalde", "txurdinaga", "santutxu", "casco viejo", "san mames",
  "muskiz", "trapagaran", "valle de trapaga", "ortuella", "abanto", "zierbena",
  "gallarta", "galdames", "las carreras", "sanfuentes",
];

const state = {
  events: [],
  atemporales: [],
  categories: [],
  updatedAt: null,
  when: "all",
  zone: "all",
  slot: "all",
  category: "all",
  query: "",
  limit: 80,
};

const els = {
  list: document.getElementById("agendaList"),
  subtitle: document.getElementById("agendaSubtitle"),
  search: document.getElementById("searchInput"),
  clearSearch: document.getElementById("clearSearchBtn"),
  whenChips: document.getElementById("whenChips"),
  slotChips: document.getElementById("slotChips"),
  catChips: document.getElementById("categoryChips"),
};

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toIsoDate(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function todayIso() {
  return toIsoDate(new Date());
}

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

function normalizeStr(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function splitVenueAndMuni(location) {
  const raw = String(location || "").trim();
  const m = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m) return { venue: m[2].trim(), muni: m[1].trim() };
  return { venue: raw, muni: "" };
}

function formatTravelBadge(item) {
  const txt = String(item.travel_time || "").trim();
  const low = txt.toLowerCase();
  if (!txt || low.includes("metro") || low.includes("a pie")) return "";
  if (typeof item.minutes !== "number" || item.minutes <= 50) return "";
  return `🚗 ${txt}`;
}

function isNearZone(item) {
  const loc = normalizeStr(item.location || "");
  return NEAR_KEYWORDS.some((kw) => loc.includes(kw));
}

function extractHourMinutes(item) {
  const dateStr = String(item.date_str || "");
  let m = dateStr.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m && item.description) m = String(item.description).match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

function matchesZone(item) {
  if (state.zone === "all") return true;
  if (state.zone === "near") return isNearZone(item);
  if (state.zone === "car") return !isNearZone(item);
  return true;
}

function matchesSlot(item) {
  if (state.slot === "all") return true;
  const hm = extractHourMinutes(item);
  if (hm === null) return false;
  if (state.slot === "morning") return hm >= 240 && hm < 14 * 60;
  if (state.slot === "afternoon") return hm >= 14 * 60 && hm < 19 * 60 + 30;
  if (state.slot === "night") return hm >= 19 * 60 + 30 || hm < 240;
  return true;
}

function renderWhenChips() {
  const parts = [
    `<button type="button" class="chip ${state.when === "all" ? "active" : ""}" data-when="all">Todos</button>`,
    `<button type="button" class="chip ${state.when === "today" ? "active" : ""}" data-when="today">Hoy</button>`,
  ];
  for (let i = 1; i <= 6; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const val = `day:${toIsoDate(d)}`;
    const label = `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}`;
    parts.push(`<button type="button" class="chip ${state.when === val ? "active" : ""}" data-when="${val}">${label}</button>`);
  }
  parts.push(`<button type="button" class="chip ${state.when === "upcoming" ? "active" : ""}" data-when="upcoming">Próximos</button>`);
  parts.push(`<button type="button" class="chip ${state.when === "atemporal" ? "active" : ""}" data-when="atemporal">Atemporales</button>`);
  els.whenChips.innerHTML = parts.join("");
}

function getActiveDataset() {
  const raw =
    state.when === "atemporal"
      ? state.atemporales
      : state.when === "all"
      ? [...state.events, ...state.atemporales]
      : state.events;
  return raw.filter((item) => item.category !== "Infantil & Familia");
}

function matchesWhen(item, today) {
  if (state.when === "all") return true;
  if (state.when === "atemporal") return item.kind === "atemporal";
  if (item.kind !== "event") return false;
  if (state.when === "upcoming") return !item.is_seasonal;
  if (item.is_seasonal || !item.start_date || !item.end_date) return false;
  if (state.when === "today") return item.start_date <= today && item.end_date >= today;
  if (state.when.startsWith("day:")) {
    const target = state.when.slice(4);
    return item.start_date <= target && item.end_date >= target;
  }
  return true;
}

function isTemporalFilterActive() {
  return state.when === "today" || state.when === "upcoming" || state.when.startsWith("day:");
}

function isGuidedTourItem(item) {
  return item.category === "Visitas Guiadas" || item.has_guided_tour === true;
}

function filteredItems() {
  const today = todayIso();
  const q = normalizeStr(state.query.trim());

  const list = getActiveDataset().filter((item) => {
    if (!matchesWhen(item, today)) return false;
    if (!matchesZone(item)) return false;
    if (!matchesSlot(item)) return false;
    if (state.category === "Visitas Guiadas") {
      if (!isGuidedTourItem(item)) return false;
    } else if (state.category !== "all" && item.category !== state.category) {
      return false;
    }
    if (q) {
      const hay = normalizeStr(`${item.title} ${item.location} ${item.description} ${item.category} ${item.source}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (isTemporalFilterActive()) {
    list.sort((a, b) => {
      const ia = state.categories.indexOf(a.category);
      const ib = state.categories.indexOf(b.category);
      const ca = ia === -1 ? 999 : ia;
      const cb = ib === -1 ? 999 : ib;
      if (ca !== cb) return ca - cb;
      if (a.category !== b.category) return a.category.localeCompare(b.category);
      const da = a.start_date || "9999-12-31";
      const db = b.start_date || "9999-12-31";
      if (da !== db) return da.localeCompare(db);
      return (a.title || "").localeCompare(b.title || "");
    });
  }

  return list;
}

function renderCategoryChips() {
  const today = todayIso();
  const q = normalizeStr(state.query.trim());
  const base = getActiveDataset().filter((item) => {
    if (!matchesWhen(item, today)) return false;
    if (!matchesZone(item)) return false;
    if (!matchesSlot(item)) return false;
    if (q) {
      const hay = normalizeStr(`${item.title} ${item.location} ${item.description} ${item.category}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const counts = {};
  for (const item of base) counts[item.category] = (counts[item.category] || 0) + 1;
  const guidedCount = base.filter(isGuidedTourItem).length;
  counts["Visitas Guiadas"] = guidedCount;

  const orderedCats = [
    "Visitas Guiadas",
    "Mercadillos",
    ...state.categories.filter((c) => c !== "Visitas Guiadas" && c !== "Mercadillos"),
  ];
  for (const cName of Object.keys(counts)) {
    if (!orderedCats.includes(cName)) orderedCats.push(cName);
  }

  let html = `<button type="button" class="chip ${state.category === "all" ? "active" : ""}" data-cat="all">Todas (${base.length})</button>`;
  for (const cat of orderedCats) {
    const c = counts[cat] || 0;
    if (c === 0 && cat !== "Visitas Guiadas" && cat !== "Mercadillos" && state.category !== cat) continue;
    const ico = CATEGORY_ICONS[cat] || "✨";
    const isGuided = cat === "Visitas Guiadas";
    const isMarket = cat === "Mercadillos";
    const shortName = isGuided ? "Visitas Guiadas" : isMarket ? "Mercadillos" : cat.split("&")[0].trim();
    const cls = `chip${isGuided ? " chip-guided" : isMarket ? " chip-market" : ""}${state.category === cat ? " active" : ""}`;
    html += `<button type="button" class="${cls}" data-cat="${escapeHtml(cat)}">${ico} ${escapeHtml(shortName)} (${c})</button>`;
  }
  els.catChips.innerHTML = html;
}

function dateBadgeMeta(item, today, tomorrow) {
  if (item.kind === "atemporal") return { cls: "", label: `♾️ ${item.date_str || item.month || "Atemporal"}` };
  if (!item.is_seasonal && item.start_date && item.end_date) {
    if (item.start_date <= today && item.end_date >= today) return { cls: "today", label: `HOY · ${item.date_str}` };
    if (item.start_date === tomorrow) return { cls: "soon", label: `MAÑANA · ${item.date_str}` };
  }
  return { cls: "", label: item.date_str || item.month };
}

function applySearchFilter(text) {
  state.query = text;
  els.search.value = text;
  state.limit = 80;
  els.clearSearch.classList.toggle("hidden", !text);
  renderList();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderList() {
  renderCategoryChips();
  const items = filteredItems();
  const today = todayIso();
  const tomorrow = addDaysIso(1);

  const updLabel = state.updatedAt ? ` · Act. ${state.updatedAt.slice(0, 10)}` : "";
  els.subtitle.textContent = `${items.length} planes${updLabel}`;

  const qNorm = normalizeStr(state.query.trim());
  const isSingleDay = state.when === "today" || state.when.startsWith("day:");
  let regularForDay = [];
  let regularHeaderLabel = "♾️ Visitas guiadas regulares abiertas este día";
  if ((state.category === "Visitas Guiadas" || state.category === "Mercadillos") && isSingleDay) {
    const targetIso = state.when === "today" ? today : state.when.slice(4);
    const mmdd = targetIso.slice(5);
    if (!["12-25", "01-01", "01-06"].includes(mmdd)) {
      const dow = new Date(`${targetIso}T12:00:00`).getDay();
      const existingNorms = items.map((x) => normalizeStr(`${x.title} ${x.location}`));
      const isMarketCat = state.category === "Mercadillos";
      if (isMarketCat) regularHeaderLabel = "🛍️ Mercadillos habituales abiertos este día";
      regularForDay = state.atemporales.filter((it) => {
        if (isMarketCat) {
          if (it.category !== "Mercadillos") return false;
        } else {
          if (!isGuidedTourItem(it)) return false;
        }
        if (!Array.isArray(it.weekdays) || !it.weekdays.includes(dow)) return false;
        if (!matchesZone(it)) return false;
        if (state.slot !== "all" && extractHourMinutes(it) !== null && !matchesSlot(it)) return false;
        if (qNorm) {
          const hay = normalizeStr(`${it.title} ${it.location} ${it.description} ${it.category} ${it.source}`);
          if (!hay.includes(qNorm)) return false;
        }
        const itKey = normalizeStr(it.title);
        const dup = existingNorms.some((ex) => {
          const words = itKey.split(/\s+/).filter((w) => w.length > 4);
          return words.length >= 2 && words.filter((w) => ex.includes(w)).length >= Math.min(3, words.length);
        });
        return !dup;
      });
    }
  }

  let atempGuidedCount = 0;
  let ctaLabel = "";
  if (state.category === "Visitas Guiadas" && isTemporalFilterActive()) {
    atempGuidedCount = state.atemporales.filter((it) => {
      if (!isGuidedTourItem(it)) return false;
      if (!matchesZone(it)) return false;
      if (qNorm) {
        const hay = normalizeStr(`${it.title} ${it.location} ${it.description} ${it.category} ${it.source}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    }).length;
    ctaLabel = `🧭 Ver también las ${atempGuidedCount} visitas guiadas permanentes / con reserva ♾️`;
  } else if (state.category === "Mercadillos" && isTemporalFilterActive()) {
    atempGuidedCount = state.atemporales.filter((it) => {
      if (it.category !== "Mercadillos") return false;
      if (!matchesZone(it)) return false;
      if (qNorm) {
        const hay = normalizeStr(`${it.title} ${it.location} ${it.description} ${it.category} ${it.source}`);
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    }).length;
    ctaLabel = `🛍️ Ver todos los ${atempGuidedCount} mercadillos habituales ♾️`;
  }
  const guidedCtaHtml = atempGuidedCount > 0
    ? `<div class="guided-cta-wrap"><button type="button" class="guided-cta-btn" id="showAllGuidedBtn">${escapeHtml(ctaLabel)}</button></div>`
    : "";

  const renderCardHtml = (item, descId) => {
    const ico = CATEGORY_ICONS[item.category] || "✨";
    const badge = dateBadgeMeta(item, today, tomorrow);
    const { venue, muni } = splitVenueAndMuni(item.location);
    const travelBadge = formatTravelBadge(item);
    const mapHref = `https://maps.apple.com/?q=${encodeURIComponent(item.location || "Bizkaia")}`;
    const webHref = item.url && item.url.startsWith("http") ? item.url : "#";
    return `
      <article class="event-card">
        <div class="card-top-row">
          <span class="date-badge ${badge.cls}">${escapeHtml(badge.label)}</span>
          <div class="card-top-right">
            ${travelBadge ? `<span class="travel-pill">${escapeHtml(travelBadge)}</span>` : ""}
            ${item.category !== "Visitas Guiadas" && item.has_guided_tour ? `<span class="cat-ico-pill guided-pill" title="Incluye visitas guiadas">🧭 Guiada</span>` : ""}
            <span class="cat-ico-pill" title="${escapeHtml(item.category)}">${ico}</span>
          </div>
        </div>
        <div class="venue-row">
          ${venue ? `<button type="button" class="venue-btn" data-venue-filter="${escapeHtml(venue)}" title="Filtrar eventos en ${escapeHtml(venue)}">📍 ${escapeHtml(venue)}</button>` : ""}
          ${muni ? `<span class="muni-tag">${escapeHtml(muni)}</span>` : ""}
        </div>
        <h2 class="card-title">${escapeHtml(item.title)}</h2>
        ${item.description ? `<p class="card-desc hidden" id="${descId}">${escapeHtml(item.description)}</p>` : ""}
        <div class="card-footer">
          ${item.description ? `<button type="button" class="details-toggle" data-toggle-desc="${descId}" aria-expanded="false">▾ Detalles</button>` : ""}
          <div class="card-btns">
            <a href="${mapHref}" target="_blank" rel="noopener" class="map-btn" aria-label="Ver en mapa">🗺️</a>
            ${webHref !== "#" ? `<a href="${escapeHtml(webHref)}" target="_blank" rel="noopener" class="web-btn">Web ↗</a>` : ""}
          </div>
        </div>
      </article>
    `;
  };

  if (!items.length && !regularForDay.length) {
    els.list.innerHTML = `<div class="empty-state">No hay planes con esos filtros.<br>Prueba a quitar la franja horaria, cambiar entre Cerca/Coche o limpiar la búsqueda.${guidedCtaHtml}</div>`;
    const ctaEmpty = document.getElementById("showAllGuidedBtn");
    if (ctaEmpty) {
      ctaEmpty.addEventListener("click", () => {
        state.when = "all";
        state.limit = 80;
        renderWhenChips();
        renderList();
      });
    }
    return;
  }

  const totalShown = items.length + regularForDay.length;
  els.subtitle.textContent = `${totalShown} planes${updLabel}`;

  const visible = items.slice(0, state.limit);
  const groupByCat = isTemporalFilterActive() && state.category === "all";
  let lastCat = null;
  const parts = [];

  visible.forEach((item, idx) => {
    const ico = CATEGORY_ICONS[item.category] || "✨";
    if (groupByCat && item.category !== lastCat) {
      lastCat = item.category;
      const catCount = items.filter((x) => x.category === item.category).length;
      parts.push(`<div class="cat-group-header">${ico} ${escapeHtml(item.category)} <span>(${catCount})</span></div>`);
    }
    parts.push(renderCardHtml(item, `desc-${idx}`));
  });

  if (regularForDay.length) {
    parts.push(`<div class="cat-group-header">${regularHeaderLabel} <span>(${regularForDay.length})</span></div>`);
    regularForDay.forEach((item, idx) => {
      parts.push(renderCardHtml(item, `desc-reg-${idx}`));
    });
  }

  const moreBtn = items.length > state.limit
    ? `<div class="load-more-wrap"><button type="button" class="action-pill" id="loadMoreBtn">Mostrar más (${items.length - state.limit} restantes)</button></div>`
    : "";

  els.list.innerHTML = parts.join("") + guidedCtaHtml + moreBtn;
  const ctaBtn = document.getElementById("showAllGuidedBtn");
  if (ctaBtn) {
    ctaBtn.addEventListener("click", () => {
      state.when = "all";
      state.limit = 80;
      renderWhenChips();
      renderList();
    });
  }
  const loadBtn = document.getElementById("loadMoreBtn");
  if (loadBtn) {
    loadBtn.addEventListener("click", () => {
      state.limit += 80;
      renderList();
    });
  }
}

async function fetchAgenda() {
  const resp = await fetch("./agenda_data.json", { cache: "no-store" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  state.events = data.events || [];
  state.atemporales = data.atemporales || [];
  state.categories = data.categories || [];
  state.updatedAt = data.updated_at || null;
  renderWhenChips();
  renderList();
}

els.whenChips.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-when]");
  if (!btn) return;
  state.when = btn.dataset.when;
  state.limit = 80;
  for (const b of els.whenChips.querySelectorAll("[data-when]")) b.classList.toggle("active", b === btn);
  renderList();
});

els.slotChips.addEventListener("click", (ev) => {
  const zoneBtn = ev.target.closest("[data-zone]");
  if (zoneBtn) {
    const val = zoneBtn.dataset.zone;
    state.zone = state.zone === val ? "all" : val;
    state.limit = 80;
    for (const b of els.slotChips.querySelectorAll("[data-zone]")) {
      const on = b.dataset.zone === state.zone;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
    renderList();
    return;
  }
  const slotBtn = ev.target.closest("[data-slot]");
  if (slotBtn) {
    const val = slotBtn.dataset.slot;
    state.slot = state.slot === val ? "all" : val;
    state.limit = 80;
    for (const b of els.slotChips.querySelectorAll("[data-slot]")) {
      const on = b.dataset.slot === state.slot;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
    renderList();
  }
});

els.catChips.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-cat]");
  if (!btn) return;
  state.category = btn.dataset.cat;
  state.limit = 80;
  renderList();
});

els.list.addEventListener("click", (ev) => {
  const venueBtn = ev.target.closest("[data-venue-filter]");
  if (venueBtn) {
    applySearchFilter(venueBtn.dataset.venueFilter || "");
    return;
  }
  const descBtn = ev.target.closest("[data-toggle-desc]");
  if (descBtn) {
    const target = document.getElementById(descBtn.dataset.toggleDesc);
    if (!target) return;
    const isHidden = target.classList.toggle("hidden");
    descBtn.textContent = isHidden ? "▾ Detalles" : "▴ Ocultar";
    descBtn.setAttribute("aria-expanded", String(!isHidden));
  }
});

els.search.addEventListener("input", () => {
  state.query = els.search.value;
  state.limit = 80;
  els.clearSearch.classList.toggle("hidden", !state.query);
  renderList();
});

els.clearSearch.addEventListener("click", () => applySearchFilter(""));

renderWhenChips();
fetchAgenda().catch((err) => {
  els.list.innerHTML = `<div class="empty-state">Error cargando agenda: ${escapeHtml(err.message)}</div>`;
});
