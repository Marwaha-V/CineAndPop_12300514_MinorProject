const state = {
  user: null,
  city: "All Cities",
  search: "",
  language: "All",
  format: "All",
  genre: "All",
  movies: [],
  currentMovie: null,
  currentShows: [],
  selectedDate: null,
  seatData: null,
  selectedSeats: [],
  snacks: [],
  snackQty: {},
  promos: [],
  appliedPromo: null,
  paymentMethod: "UPI (Cine & Pop Pay)",
  authMode: "login",
  soundEnabled: true,
  qrTimerInterval: null,
  uiLang: "en",
  mood: "all",
  holdSessionToken: "sess_" + Math.random().toString(36).slice(2, 11),
  holdTimerInterval: null,
  holdExpiresAt: null,
};

// -------------------- WEB AUDIO API SYNTHESIZER --------------------
let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playSeatSound(selected = true) {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const now = ctx.currentTime;
    const startFreq = selected ? 440 : 580;
    const endFreq = selected ? 880 : 330;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.08);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  } catch (_) {}
}

function playSnackCrunch() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const bufferSize = ctx.sampleRate * 0.08;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1600;
    filter.Q.value = 3;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  } catch (_) {}
}

function playPaymentChime() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      const noteTime = now + idx * 0.09;
      gain.gain.setValueAtTime(0, noteTime);
      gain.gain.linearRampToValueAtTime(0.18, noteTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, noteTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(noteTime);
      osc.stop(noteTime + 0.36);
    });
  } catch (_) {}
}

function playErrorSound() {
  if (!state.soundEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.18);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  } catch (_) {}
}

// -------------------- HELPERS --------------------
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showToast(msg, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.borderColor = isError ? "#ef4444" : "#8b5cf6";
  el.classList.remove("hidden");
  if (isError) playErrorSound();
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Something went wrong");
  }
  return data;
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  if (id === "trailerModal") {
    const iframe = document.getElementById("trailerIframe");
    if (iframe) iframe.src = "";
  }
  if (id === "gatewayModal") {
    clearInterval(state.qrTimerInterval);
  }
  document.getElementById(id).classList.add("hidden");
}

function switchView(viewName) {
  ["viewHome", "viewTimeline", "viewPoll", "viewMovieDetail", "viewBookings", "viewAdmin"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });
  document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));

  if (viewName === "home") {
    document.getElementById("viewHome").classList.remove("hidden");
    document.getElementById("navHomeBtn").classList.add("active");
  } else if (viewName === "timeline") {
    document.getElementById("viewTimeline").classList.remove("hidden");
    document.getElementById("navTimelineBtn")?.classList.add("active");
    loadTimeline();
  } else if (viewName === "poll") {
    document.getElementById("viewPoll").classList.remove("hidden");
    document.getElementById("navPollBtn")?.classList.add("active");
    renderPollBuilder();
  } else if (viewName === "detail") {
    document.getElementById("viewMovieDetail").classList.remove("hidden");
  } else if (viewName === "bookings") {
    document.getElementById("viewBookings").classList.remove("hidden");
    document.getElementById("navBookingsBtn").classList.add("active");
    loadMyBookings();
  } else if (viewName === "admin") {
    document.getElementById("viewAdmin").classList.remove("hidden");
    document.getElementById("navAdminBtn").classList.add("active");
    loadAdminOverview();
  }
}

let timelineShowsCache = [];
let activeTimelineSlot = "ALL";

async function loadTimeline() {
  const listEl = document.getElementById("timelineList");
  if (!listEl) return;
  listEl.innerHTML = `<p class="muted-text">Loading tonight's live schedule...</p>`;
  const data = await api(`/api/timeline?city=${encodeURIComponent(state.city)}`);
  timelineShowsCache = data.shows || [];
  renderTimelineItems();
}

function renderTimelineItems() {
  const listEl = document.getElementById("timelineList");
  if (!listEl) return;
  const filtered = activeTimelineSlot === "ALL"
    ? timelineShowsCache
    : timelineShowsCache.filter((s) => s.show_time === activeTimelineSlot);

  if (!filtered.length) {
    listEl.innerHTML = `<p class="muted-text">No shows found for this time slot in ${escapeHtml(state.city)}.</p>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(
      (s) => `
    <div class="timeline-item">
      <div class="timeline-time">${escapeHtml(s.show_time)}</div>
      <img class="timeline-thumb" src="${escapeHtml(s.poster)}" alt="${escapeHtml(s.movie_title)}" onerror="this.src='/api/poster/${s.movie_id}.svg'" />
      <div>
        <div class="bold-text">${escapeHtml(s.movie_title)}</div>
        <div class="muted-text">${escapeHtml(s.language)} · ★ ${escapeHtml(s.rating)} · ${escapeHtml(s.format)}</div>
      </div>
      <div>
        <div style="font-weight:600;">${escapeHtml(s.theater_name)}</div>
        <div class="muted-text">${escapeHtml(s.area)}, ${escapeHtml(s.city)} · ₹${s.base_price}+</div>
      </div>
      <button class="btn-primary btn-sm timeline-book-btn" data-show-id="${s.id}">Book Seats →</button>
    </div>`
    )
    .join("");

  listEl.querySelectorAll(".timeline-book-btn").forEach((btn) => {
    btn.onclick = () => openSeatSelection(Number(btn.dataset.showId));
  });
}

function renderPollBuilder() {
  const picker = document.getElementById("pollMoviePicker");
  if (!picker) return;
  picker.innerHTML = (state.movies || [])
    .slice(0, 12)
    .map(
      (m, idx) => `
    <label class="poll-pick-item">
      <input type="checkbox" class="poll-chk" value="${m.id}" ${idx < 3 ? "checked" : ""} />
      <span style="flex:1;font-weight:600;font-size:0.88rem;">${escapeHtml(m.title)}</span>
      <span class="muted-text" style="font-size:0.76rem;">${escapeHtml(m.language)} · ★ ${escapeHtml(m.rating)}</span>
    </label>`
    )
    .join("");
}

function renderActivePoll(poll) {
  const emptyMsg = document.getElementById("pollEmptyMsg");
  const wrap = document.getElementById("pollResultsWrap");
  if (!wrap || !emptyMsg) return;
  emptyMsg.classList.add("hidden");
  wrap.classList.remove("hidden");

  const totalVotes = poll.options.reduce((sum, o) => sum + (o.votes || 0), 0);
  const shareUrl = `${window.location.origin}/?poll=${poll.poll_code}`;
  const leader = [...poll.options].sort((a, b) => (b.votes || 0) - (a.votes || 0))[0];

  wrap.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap;">
      <span class="badge-accent">POLL ${escapeHtml(poll.poll_code)}</span>
      <button class="btn-secondary btn-sm" id="copyPollUrlBtn">Copy Shareable Link</button>
    </div>
    ${poll.options
      .map((o) => {
        const pct = totalVotes > 0 ? Math.round(((o.votes || 0) / totalVotes) * 100) : 0;
        return `
      <div class="poll-option-row">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${escapeHtml(o.title)}</strong>
          <span class="muted-text">${o.votes || 0} votes (${pct}%)</span>
        </div>
        <div class="poll-bar-track"><div class="poll-bar-fill" style="width:${pct}%"></div></div>
        <button class="btn-secondary btn-sm poll-vote-btn" data-mid="${o.movie_id}">Vote for This</button>
      </div>`;
      })
      .join("")}
    <button class="btn-primary btn-full mt-16" id="bookPollWinnerBtn">
      Book Leading Movie: ${escapeHtml(leader.title)} →
    </button>
  `;

  document.getElementById("copyPollUrlBtn").onclick = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(shareUrl);
    showToast(`Poll link copied: ${shareUrl}`);
  };
  wrap.querySelectorAll(".poll-vote-btn").forEach((btn) => {
    btn.onclick = async () => {
      const updated = await api(`/api/polls/${poll.poll_code}/vote`, {
        method: "POST",
        body: JSON.stringify({ movie_id: Number(btn.dataset.mid) }),
      });
      playSeatSound(true);
      renderActivePoll(updated);
    };
  });
  document.getElementById("bookPollWinnerBtn").onclick = () => openMovieDetail(leader.movie_id);
}

function formatDateBadge(isoStr) {
  const d = new Date(isoStr + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d - today) / 86400000);
  const label = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  if (diff === 0) return `Today · ${label}`;
  if (diff === 1) return `Tomorrow · ${label}`;
  return label;
}

function getSeatTier(seatId) {
  const r = seatId[0];
  if (r === "A") return "Recliner";
  if (["B", "C", "D"].includes(r)) return "Prime";
  return "Classic";
}

// -------------------- INIT & AUTH --------------------
async function initApp() {
  const loader = document.getElementById("appLoader");
  const barFill = document.getElementById("loaderBarFill");
  const pctEl = document.getElementById("loaderPct");
  const statusEl = document.getElementById("loaderStatusText");
  const giftBox = document.getElementById("giftBoxWrap");

  const startTs = Date.now();
  const totalMs = 4600;
  let pctTimer = null;

  if (loader && barFill && pctEl) {
    pctTimer = setInterval(() => {
      const elapsed = Date.now() - startTs;
      const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
      barFill.style.width = `${pct}%`;
      pctEl.textContent = `${pct}%`;
      if (statusEl) {
        if (pct < 35) statusEl.textContent = "Dimming the Auditorium Lights...";
        else if (pct < 75) statusEl.textContent = "Preparing Zero-Fee Tickets & Punjab Cinemas...";
        else statusEl.textContent = "Parting the Theatre Curtains...";
      }
      if (pct >= 92 && giftBox) {
        giftBox.classList.add("open");
      }
      if (pct >= 100) {
        clearInterval(pctTimer);
      }
    }, 50);
  }

  bindEvents();
  try {
    await Promise.all([loadMe(), loadCities(), loadSnacks(), loadPromos()]);
    await loadMovies();
  } finally {
    const elapsed = Date.now() - startTs;
    const waitMs = Math.max(0, totalMs - elapsed);
    setTimeout(() => {
      if (pctTimer) clearInterval(pctTimer);
      if (barFill) barFill.style.width = "100%";
      if (pctEl) pctEl.textContent = "100%";
      if (giftBox) giftBox.classList.add("open");
      setTimeout(() => {
        if (loader) loader.classList.add("unwrap");
        setTimeout(() => {
          if (loader) loader.classList.add("fade-out");
        }, 900);
      }, 350);
    }, waitMs);
  }
}

async function loadMe() {
  const data = await api("/api/me");
  state.user = data.user;
  renderAuthArea();
}

function renderAuthArea() {
  const area = document.getElementById("authArea");
  const adminTab = document.getElementById("navAdminBtn");

  if (state.user) {
    if (state.user.is_admin) {
      adminTab.classList.remove("hidden");
    } else {
      adminTab.classList.add("hidden");
    }
    area.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="muted-text">Hi, <strong>${escapeHtml(state.user.name.split(" ")[0])}</strong></span>
        <button class="btn-ghost btn-sm" id="logoutBtn">Logout</button>
      </div>
    `;
    document.getElementById("logoutBtn").addEventListener("click", logoutUser);
  } else {
    adminTab.classList.add("hidden");
    area.innerHTML = `<button class="btn-primary btn-sm" id="openAuthBtn">Sign In</button>`;
    document.getElementById("openAuthBtn").addEventListener("click", () => openModal("authModal"));
  }
}

async function logoutUser() {
  await api("/api/logout", { method: "POST" });
  state.user = null;
  renderAuthArea();
  switchView("home");
  showToast("Signed out successfully.");
}

// -------------------- CITIES, MOVIES & FILTERS --------------------
async function loadCities() {
  const data = await api("/api/cities");
  const select = document.getElementById("citySelect");
  select.innerHTML = `<option value="All Cities">All Cities</option>` +
    data.cities.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
}

async function loadMovies() {
  const grid = document.getElementById("moviesGrid");
  if (grid) {
    grid.innerHTML = Array.from({ length: 8 })
      .map(
        () => `
      <div class="skeleton-card">
        <div class="skeleton-poster"></div>
        <div class="skeleton-line lg"></div>
        <div class="skeleton-line sm"></div>
      </div>`
      )
      .join("");
  }
  const params = new URLSearchParams({
    city: state.city,
    search: state.search,
    language: state.language,
    format: state.format,
    genre: state.genre,
  });
  const data = await api(`/api/movies?${params.toString()}`);
  state.movies = data.movies;
  renderFilters(data.filters);
  renderHero(data.movies);
  renderTop10Row(data.movies);
  renderMoviesGrid(data.movies);
  renderAuthPosterMarquee(data.movies);
}

function renderAuthPosterMarquee(movies) {
  const cols = [
    document.getElementById("authCol1"),
    document.getElementById("authCol2"),
    document.getElementById("authCol3"),
  ];
  if (!cols[0] || !movies || !movies.length) return;
  cols.forEach((colEl, cIdx) => {
    const slice = movies.filter((_, i) => i % 3 === cIdx);
    const items = slice.length ? slice : movies.slice(0, 5);
    const doubled = [...items, ...items];
    colEl.innerHTML = doubled
      .map(
        (m) =>
          `<img src="${escapeHtml(m.poster)}" alt="${escapeHtml(m.title)}" onerror="this.src='/api/poster/${m.id}.svg'" />`
      )
      .join("");
  });
}

function renderTop10Row(movies) {
  const rowEl = document.getElementById("top10Row");
  const secEl = document.getElementById("top10Section");
  if (!rowEl || !secEl) return;
  if (!movies || !movies.length) {
    secEl.classList.add("hidden");
    return;
  }
  secEl.classList.remove("hidden");
  const top10 = [...movies]
    .sort((a, b) => (b.rating || 0) - (a.rating || 0))
    .slice(0, 10);

  rowEl.innerHTML = top10
    .map(
      (m, i) => `
    <div class="top10-card" data-id="${m.id}">
      <span class="top10-rank">${i + 1}</span>
      <div class="top10-poster-box">
        <img src="${escapeHtml(m.poster)}" alt="${escapeHtml(m.title)}" onerror="this.src='/api/poster/${m.id}.svg'" />
        <span class="top10-rating">★ ${escapeHtml(m.rating)}</span>
      </div>
      <div class="top10-title">${escapeHtml(m.title)}</div>
    </div>`
    )
    .join("");

  rowEl.querySelectorAll(".top10-card").forEach((card) => {
    card.onclick = () => openMovieDetail(Number(card.dataset.id));
  });
}

function renderFilters(filters) {
  const langEl = document.getElementById("langPills");
  const langs = ["All", ...filters.languages];
  langEl.innerHTML = langs
    .map(
      (l) =>
        `<button class="pill-btn ${state.language === l ? "active" : ""}" data-lang="${escapeHtml(l)}">${escapeHtml(l)}</button>`
    )
    .join("");
  langEl.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      state.language = btn.dataset.lang;
      loadMovies();
    };
  });

  const fmtEl = document.getElementById("formatPills");
  const fmts = ["All", ...filters.formats];
  fmtEl.innerHTML = fmts
    .map(
      (f) =>
        `<button class="pill-btn ${state.format === f ? "active" : ""}" data-fmt="${escapeHtml(f)}">${escapeHtml(f)}</button>`
    )
    .join("");
  fmtEl.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      state.format = btn.dataset.fmt;
      loadMovies();
    };
  });

  const genreSel = document.getElementById("genreSelect");
  genreSel.innerHTML =
    `<option value="All">All Genres</option>` +
    filters.genres
      .map(
        (g) =>
          `<option value="${escapeHtml(g)}" ${state.genre === g ? "selected" : ""}>${escapeHtml(g)}</option>`
      )
      .join("");
}

let heroAutoTimer = null;
let heroSlideIndex = 0;

function renderHero(moviesInput) {
  const hero = document.getElementById("heroBanner");
  const list = Array.isArray(moviesInput)
    ? (moviesInput.filter((m) => m.is_featured).length ? moviesInput.filter((m) => m.is_featured) : moviesInput).slice(0, 6)
    : moviesInput
    ? [moviesInput]
    : [];

  if (!list.length) {
    hero.classList.add("hidden");
    return;
  }
  hero.classList.remove("hidden");

  if (heroSlideIndex >= list.length) heroSlideIndex = 0;
  const featured = list[heroSlideIndex];
  const nextMovie = list[(heroSlideIndex + 1) % list.length];

  hero.innerHTML = `
    <div class="hero-backdrop" style="background-image:url('${escapeHtml(featured.poster)}')"></div>
    <div class="hero-scrim"></div>
    <div class="hero-content">
      <span class="hero-tag">FEATURED IN ${escapeHtml(state.city.toUpperCase())} · ${heroSlideIndex + 1}/${list.length}</span>
      <h1>${escapeHtml(featured.title)}</h1>
      <p class="muted-text hero-desc">${escapeHtml(featured.description)}</p>
      <div class="hero-meta">
        <span>★ ${escapeHtml(featured.rating)}/10 (${escapeHtml(featured.votes)} votes)</span>
        <span>• ${escapeHtml(featured.language)}</span>
        <span>• ${escapeHtml(featured.duration_mins)} mins</span>
        <span>• ${escapeHtml(featured.certification)}</span>
      </div>
      <div class="hero-actions">
        <button class="btn-primary" id="heroBookBtn">Book Tickets Now →</button>
        <button class="btn-trailer" id="heroTrailerBtn">▶ Watch Trailer</button>
      </div>
      <div class="hero-dots">
        ${list
          .map(
            (_, i) =>
              `<button class="hero-dot ${i === heroSlideIndex ? "active" : ""}" data-slide="${i}" aria-label="Slide ${i + 1}"></button>`
          )
          .join("")}
      </div>
    </div>
    <div class="hero-stage-3d">
      ${
        list.length > 1
          ? `<img class="hero-poster-back" src="${escapeHtml(nextMovie.poster)}" alt="${escapeHtml(nextMovie.title)}" onerror="this.src='/api/poster/${nextMovie.id}.svg'" />`
          : ""
      }
      <img class="hero-poster hero-poster-front" src="${escapeHtml(featured.poster)}" alt="${escapeHtml(featured.title)}"
           onerror="this.src='/api/poster/${featured.id}.svg'" />
    </div>
    ${
      list.length > 1
        ? `<button class="hero-nav-btn prev" id="heroPrevBtn" aria-label="Previous">‹</button>
           <button class="hero-nav-btn next" id="heroNextBtn" aria-label="Next">›</button>`
        : ""
    }
  `;

  document.getElementById("heroBookBtn").onclick = () => openMovieDetail(featured.id);
  document.getElementById("heroTrailerBtn").onclick = () => openTrailerModal(featured);

  hero.querySelectorAll(".hero-dot").forEach((dot) => {
    dot.onclick = () => {
      heroSlideIndex = Number(dot.dataset.slide);
      renderHero(list);
    };
  });

  const prevBtn = document.getElementById("heroPrevBtn");
  const nextBtn = document.getElementById("heroNextBtn");
  if (prevBtn) {
    prevBtn.onclick = () => {
      heroSlideIndex = (heroSlideIndex - 1 + list.length) % list.length;
      renderHero(list);
    };
  }
  if (nextBtn) {
    nextBtn.onclick = () => {
      heroSlideIndex = (heroSlideIndex + 1) % list.length;
      renderHero(list);
    };
  }

  if (heroAutoTimer) clearInterval(heroAutoTimer);
  if (list.length > 1) {
    heroAutoTimer = setInterval(() => {
      if (!hero.matches(":hover")) {
        heroSlideIndex = (heroSlideIndex + 1) % list.length;
        renderHero(list);
      }
    }, 5500);
  }

  if (window.applyFullLanguage && state.uiLang === "pa") window.applyFullLanguage();
}

function renderMoviesGrid(movies) {
  document.getElementById("activeCityLabel").textContent = state.city;
  document.getElementById("movieCountLabel").textContent = `${movies.length} movie(s) available`;
  const grid = document.getElementById("moviesGrid");

  if (movies.length === 0) {
    grid.innerHTML = `<div class="admin-card"><p class="muted-text">No movies matched your filters. Try selecting "All Cities" or clearing the search query.</p></div>`;
    return;
  }

  grid.innerHTML = movies
    .map((m) => {
      const go = m.verdict_go ?? 22;
      const tp = m.verdict_timepass ?? 6;
      const sk = m.verdict_skip ?? 2;
      const tot = Math.max(1, go + tp + sk);
      const goPct = Math.round((go / tot) * 100);
      const tpPct = Math.round((tp / tot) * 100);
      let vLabel = `${goPct}% Go For It`;
      let vCls = "go";
      if (tp > go && tp >= sk) {
        vLabel = `${tpPct}% Timepass`;
        vCls = "tp";
      } else if (sk > go && sk > tp) {
        vLabel = `Skip`;
        vCls = "sk";
      }
      const tv = m.theatre_votes ?? 24;
      const ov = m.ott_votes ?? 5;
      const tPct = Math.round((tv / Math.max(1, tv + ov)) * 100);
      const watchTag = tPct >= 50 ? `Theatre Worthy (${tPct}%)` : `Wait for OTT (${100 - tPct}%)`;

      return `
    <article class="movie-card" data-id="${m.id}">
      <div class="movie-poster-wrap">
        ${m.match_score ? `<span class="match-badge">${m.match_score}% AI Match</span>` : ""}
        <img src="${escapeHtml(m.poster)}" alt="${escapeHtml(m.title)}" onerror="this.src='/api/poster/${m.id}.svg'" />
        <span class="verdict-pill ${vCls}">${vLabel}</span>
        <button class="movie-trailer-tag" data-trailer-id="${m.id}" title="Watch Trailer">▶ Trailer</button>
      </div>
      <div class="movie-card-body">
        <div class="movie-card-title">${escapeHtml(m.title)}</div>
        <div class="muted-text">${escapeHtml(m.genre)} · ${escapeHtml(m.language)}</div>
        <span class="theatre-badge">${watchTag}</span>
        <div class="format-tags">
          ${m.formats_list.map((f) => `<span class="format-tag">${escapeHtml(f)}</span>`).join("")}
        </div>
      </div>
    </article>`;
    })
    .join("");

  grid.querySelectorAll(".movie-card").forEach((card) => {
    card.onclick = (e) => {
      if (e.target.closest(".movie-trailer-tag")) {
        e.stopPropagation();
        const m = state.movies.find((x) => x.id === Number(card.dataset.id));
        if (m) openTrailerModal(m);
        return;
      }
      openMovieDetail(Number(card.dataset.id));
    };
  });
}

// -------------------- MOVIE DETAIL & SHOWTIMES --------------------
async function openMovieDetail(movieId) {
  const data = await api(`/api/movies/${movieId}?city=${encodeURIComponent(state.city)}`);
  state.currentMovie = data.movie;
  state.currentShows = data.shows;

  const dates = [...new Set(data.shows.map((s) => s.show_date))];
  state.selectedDate = dates[0] || null;

  const m = data.movie;
  const castArr = (m.cast_names || "Featured Cast").split(",").map((c) => c.trim()).filter(Boolean);
  const castChipsHtml = castArr
    .map((actor) => {
      const initials = actor
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      return `<span class="cast-chip"><i class="cast-avatar">${escapeHtml(initials)}</i>${escapeHtml(actor)}</span>`;
    })
    .join("");

  document.getElementById("movieDetailHero").innerHTML = `
    <div class="detail-backdrop" style="background-image:url('${escapeHtml(m.poster)}')"></div>
    <div class="detail-scrim"></div>
    <img class="detail-poster-img" src="${escapeHtml(m.poster)}" alt="${escapeHtml(m.title)}" onerror="this.src='/api/poster/${m.id}.svg'" />
    <div class="detail-info-col">
      <span class="hero-tag">${escapeHtml(m.certification)} · ${escapeHtml(m.language)}</span>
      <h2>${escapeHtml(m.title)}</h2>
      <p class="muted-text" style="margin:8px 0 12px;">${escapeHtml(m.description)}</p>
      <p class="muted-text"><strong>Genre:</strong> ${escapeHtml(m.genre)} &nbsp;|&nbsp; <strong>Duration:</strong> ${escapeHtml(m.duration_mins)} mins</p>
      <div class="cast-chips">${castChipsHtml}</div>
      <div id="detailVerdictPanel" class="verdict-detail-box"></div>
      <div class="hero-actions mt-16">
        <button class="btn-trailer" id="detailTrailerBtn">▶ Watch Official Trailer</button>
      </div>
      <div class="format-tags" style="margin-top:14px;">
        ${m.formats_list.map((f) => `<span class="format-tag">${escapeHtml(f)}</span>`).join("")}
      </div>
    </div>
  `;

  renderDetailVerdictPanel(m);
  loadMovieReviews(m.id);
  document.getElementById("detailTrailerBtn").onclick = () => openTrailerModal(m);

  const revForm = document.getElementById("addReviewForm");
  if (revForm) {
    revForm.onsubmit = async (e) => {
      e.preventDefault();
      const verdict = document.getElementById("reviewVerdictSelect").value;
      const comment = document.getElementById("reviewCommentInput").value.trim();
      if (!comment) return;
      await api(`/api/movies/${m.id}/reviews`, {
        method: "POST",
        body: JSON.stringify({ verdict, comment }),
      });
      document.getElementById("reviewCommentInput").value = "";
      playSeatSound(true);
      showToast("No-spoiler reaction posted!");
      loadMovieReviews(m.id);
    };
  }

  renderDateTabs(dates);
  renderTheatersForDate();
  switchView("detail");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function openTrailerModal(movie) {
  const iframe = document.getElementById("trailerIframe");
  document.getElementById("trailerModalTitle").textContent = `${movie.title} — Official Trailer`;
  document.getElementById("trailerModalSub").textContent = `${movie.genre} · ${movie.language}`;
  iframe.src = "";
  openModal("trailerModal");

  let embedUrl = movie.trailer_url && movie.trailer_url.includes("embed") && !movie.trailer_url.includes("dQw4w9WgXcQ")
    ? movie.trailer_url
    : "";
  if (!embedUrl) {
    try {
      const res = await api(`/api/movies/${movie.id}/trailer`);
      embedUrl = res.trailer_url;
      movie.trailer_url = embedUrl;
    } catch (_) {
      embedUrl = `https://www.youtube.com/embed?listType=search&list=${encodeURIComponent(movie.title + " official trailer")}`;
    }
  }
  const sep = embedUrl.includes("?") ? "&" : "?";
  iframe.src = `${embedUrl}${sep}autoplay=1`;
}

function renderDateTabs(dates) {
  const el = document.getElementById("dateTabs");
  if (!dates.length) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = dates
    .map(
      (d) =>
        `<button class="date-tab ${state.selectedDate === d ? "active" : ""}" data-date="${d}">${escapeHtml(formatDateBadge(d))}</button>`
    )
    .join("");
  el.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      state.selectedDate = btn.dataset.date;
      renderDateTabs(dates);
      renderTheatersForDate();
    };
  });
}

function renderTheatersForDate() {
  const container = document.getElementById("theatersList");
  const filtered = state.currentShows.filter((s) => s.show_date === state.selectedDate);

  if (!filtered.length) {
    container.innerHTML = `<p class="muted-text">No shows available in ${escapeHtml(state.city)}. Try switching to All Cities.</p>`;
    return;
  }

  const grouped = {};
  filtered.forEach((s) => {
    if (!grouped[s.theater_id]) {
      grouped[s.theater_id] = {
        name: s.theater_name,
        city: s.city,
        area: s.area,
        amenities: s.amenities,
        shows: [],
      };
    }
    grouped[s.theater_id].shows.push(s);
  });

  container.innerHTML = Object.values(grouped)
    .map(
      (th) => `
    <div class="theater-card">
      <div>
        <h4>${escapeHtml(th.name)}</h4>
        <p class="muted-text">${escapeHtml(th.area)}, ${escapeHtml(th.city)}</p>
        <div class="amenity-badges">
          ${(th.amenities || "Dolby Atmos").split(",").map((a) => `<span class="amenity-chip">${escapeHtml(a.trim())}</span>`).join("")}
        </div>
      </div>
      <div class="showtime-slots">
        ${th.shows
          .map((s) => {
            const occ = s.occupancy_pct || 0;
            const crowdCls = occ >= 75 ? "crowd-high" : occ >= 35 ? "crowd-med" : "crowd-low";
            const crowdLbl = s.crowd_status || "Available";
            return `
          <button class="slot-btn" data-show-id="${s.id}">
            <strong>${escapeHtml(s.show_time)}</strong>
            <small>${escapeHtml(s.format)} · ₹${s.base_price}+</small>
            <span class="crowd-pill ${crowdCls}">● ${occ}% ${escapeHtml(crowdLbl)}</span>
          </button>`;
          })
          .join("")}
      </div>
    </div>`
    )
    .join("");

  container.querySelectorAll(".slot-btn").forEach((btn) => {
    btn.onclick = () => openSeatSelection(Number(btn.dataset.showId));
  });
}

// -------------------- SEAT MAP & CHECKOUT --------------------
async function openSeatSelection(showId) {
  const data = await api(`/api/shows/${showId}/seats?token=${encodeURIComponent(state.holdSessionToken)}`);
  state.seatData = data;
  state.selectedSeats = [];
  state.snackQty = {};
  state.appliedPromo = null;
  clearSeatHoldTimer();
  document.getElementById("promoInput").value = "";
  document.getElementById("promoStatusMsg").textContent = "";

  const sh = data.show;
  document.getElementById("seatModalTitle").textContent = sh.movie_title;
  document.getElementById("seatModalSub").textContent =
    `${sh.theater_name}, ${sh.city} · ${formatDateBadge(sh.show_date)} · ${sh.show_time} (${sh.format})`;

  document.getElementById("stepSeats").classList.remove("hidden");
  document.getElementById("stepCheckout").classList.add("hidden");

  renderSeatMap();
  updateSeatBar();
  openModal("seatModal");
}

function renderSeatMap() {
  const { rows, cols, tiers, booked_seats, held_seats } = state.seatData;
  const bookedSet = new Set(booked_seats || []);
  const heldSet = new Set(held_seats || []);
  const selectedSet = new Set(state.selectedSeats);
  const container = document.getElementById("seatGridContainer");

  let htmlStr = "";
  let lastTier = "";

  rows.forEach((r) => {
    const tier = getSeatTier(r);
    if (tier !== lastTier) {
      htmlStr += `<div class="tier-header">${tier.toUpperCase()} · ₹${tiers[tier]}</div>`;
      lastTier = tier;
    }

    htmlStr += `<div class="seat-row"><span class="row-label">${r}</span>`;
    cols.forEach((c) => {
      if (c === 7) htmlStr += `<span class="aisle-gap"></span>`;
      const seatId = `${r}${c}`;
      const isSold = bookedSet.has(seatId);
      const isHeld = !isSold && heldSet.has(seatId);
      const isSel = selectedSet.has(seatId);
      const cls = [
        "seat-btn",
        tier === "Recliner" ? "recliner" : "",
        isSold ? "sold" : "",
        isHeld ? "held" : "",
        isSel ? "selected" : "",
      ]
        .filter(Boolean)
        .join(" ");

      htmlStr += `<button class="${cls}" data-seat="${seatId}" ${isSold || isHeld ? "disabled" : ""}>${c}</button>`;
    });
    htmlStr += `</div>`;
  });

  container.innerHTML = htmlStr;
  container.querySelectorAll(".seat-btn:not(:disabled)").forEach((btn) => {
    btn.onclick = () => toggleSeat(btn.dataset.seat);
    btn.onmouseenter = () => updateSeatViewPreview(btn.dataset.seat);
  });
}

function updateSeatViewPreview(seatId) {
  const el = document.getElementById("seatViewPreview");
  if (!el || !seatId) return;
  const row = seatId[0];
  const col = parseInt(seatId.slice(1), 10);
  const isCenter = col >= 4 && col <= 9;
  let score = isCenter ? 94 : 82;
  let viewDesc = "Eye-Level Center View";
  if (row === "A") {
    score = isCenter ? 96 : 87;
    viewDesc = "VIP Recliner · 18° Tilt";
  } else if (row === "C" || row === "D") {
    score = isCenter ? 99 : 88;
    viewDesc = "Dolby Atmos Sweet Spot";
  } else if (row === "F" || row === "G") {
    score = isCenter ? 85 : 76;
    viewDesc = "Front-Row Immersive Angle";
  }
  el.textContent = `Seat ${seatId}: ${score}% Acoustic Score · ${viewDesc}`;
}

function clearSeatHoldTimer() {
  if (state.holdTimerInterval) {
    clearInterval(state.holdTimerInterval);
    state.holdTimerInterval = null;
  }
  const badge = document.getElementById("seatHoldTimerBadge");
  if (badge) badge.classList.add("hidden");
}

function startSeatHoldTimer(expiresAtEpoch) {
  clearSeatHoldTimer();
  const badge = document.getElementById("seatHoldTimerBadge");
  const timerEl = document.getElementById("seatHoldTimer");
  if (!badge || !timerEl) return;
  badge.classList.remove("hidden");

  const tick = () => {
    const rem = Math.max(0, expiresAtEpoch - Math.floor(Date.now() / 1000));
    const mins = String(Math.floor(rem / 60)).padStart(2, "0");
    const secs = String(rem % 60).padStart(2, "0");
    timerEl.textContent = `${mins}:${secs}`;
    if (rem <= 0) {
      clearSeatHoldTimer();
      state.selectedSeats = [];
      renderSeatMap();
      updateSeatBar();
      showToast("5-minute seat hold expired. Please re-select seats.", true);
    }
  };
  tick();
  state.holdTimerInterval = setInterval(tick, 1000);
}

async function toggleSeat(seatId) {
  const idx = state.selectedSeats.indexOf(seatId);
  if (idx >= 0) {
    state.selectedSeats.splice(idx, 1);
    playSeatSound(false);
  } else {
    if (state.selectedSeats.length >= 8) {
      showToast("Maximum 8 seats allowed per booking.", true);
      return;
    }
    state.selectedSeats.push(seatId);
    playSeatSound(true);
    updateSeatViewPreview(seatId);
  }

  if (state.seatData) {
    const showId = state.seatData.show.id;
    try {
      if (state.selectedSeats.length > 0) {
        const res = await api(`/api/shows/${showId}/hold`, {
          method: "POST",
          body: JSON.stringify({
            seats: state.selectedSeats,
            session_token: state.holdSessionToken,
          }),
        });
        startSeatHoldTimer(res.expires_at);
      } else {
        await api(`/api/shows/${showId}/release`, {
          method: "POST",
          body: JSON.stringify({ session_token: state.holdSessionToken }),
        });
        clearSeatHoldTimer();
      }
    } catch (err) {
      state.selectedSeats = state.selectedSeats.filter((s) => s !== seatId);
      showToast(err.message, true);
    }
  }

  renderSeatMap();
  updateSeatBar();
}

function getSeatSubtotal() {
  if (!state.seatData) return 0;
  const { tiers } = state.seatData;
  return state.selectedSeats.reduce((sum, s) => sum + tiers[getSeatTier(s)], 0);
}

function updateSeatBar() {
  const count = state.selectedSeats.length;
  document.getElementById("selectedCount").textContent = count;
  document.getElementById("selectedSeatsText").textContent = count
    ? state.selectedSeats.slice().sort().join(", ")
    : "None";
  document.getElementById("seatTotalDisplay").textContent = `₹${getSeatSubtotal()}`;
  document.getElementById("toSnacksBtn").disabled = count === 0;
}

// -------------------- SNACKS, PROMOS & PAYMENT --------------------
async function loadSnacks() {
  const data = await api("/api/snacks");
  state.snacks = data.snacks;
}

async function loadPromos() {
  const data = await api("/api/promos");
  state.promos = data.promos;
}

function openCheckoutStep() {
  if (!state.user) {
    showToast("Please sign in to proceed with checkout.", true);
    openModal("authModal");
    return;
  }
  document.getElementById("stepSeats").classList.add("hidden");
  document.getElementById("stepCheckout").classList.remove("hidden");
  renderSnacksList();
  renderPromoHints();
  updateSummary();
}

function renderSnacksList() {
  const el = document.getElementById("snacksList");
  el.innerHTML = state.snacks
    .map((sn) => {
      const qty = state.snackQty[sn.id] || 0;
      return `
      <div class="snack-item">
        <div class="snack-info">
          <span class="snack-emoji">${sn.emoji}</span>
          <div>
            <strong>${escapeHtml(sn.name)}</strong>
            <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(sn.description)} · ₹${sn.price}</div>
          </div>
        </div>
        <div class="qty-ctrl">
          <button class="qty-btn" data-sn="${sn.id}" data-delta="-1">−</button>
          <span>${qty}</span>
          <button class="qty-btn" data-sn="${sn.id}" data-delta="1">+</button>
        </div>
      </div>`;
    })
    .join("");

  el.querySelectorAll(".qty-btn").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.sn);
      const delta = Number(btn.dataset.delta);
      const next = Math.max(0, Math.min(10, (state.snackQty[id] || 0) + delta));
      if (delta > 0) playSnackCrunch();
      state.snackQty[id] = next;
      renderSnacksList();
      updateSummary();
    };
  });
}

function renderPromoHints() {
  const el = document.getElementById("promoHints");
  el.innerHTML = state.promos
    .map(
      (p) =>
        `<button type="button" class="promo-chip" data-code="${escapeHtml(p.code)}" title="${escapeHtml(p.description)}">
          ${escapeHtml(p.code)}
        </button>`
    )
    .join("");
  el.querySelectorAll(".promo-chip").forEach((btn) => {
    btn.onclick = () => {
      document.getElementById("promoInput").value = btn.dataset.code;
      applyPromoCode();
    };
  });
}

async function applyPromoCode() {
  const code = document.getElementById("promoInput").value.trim().toUpperCase();
  const msgEl = document.getElementById("promoStatusMsg");
  try {
    const res = await api("/api/promos/validate", {
      method: "POST",
      body: JSON.stringify({
        code,
        show_id: state.seatData.show.id,
        seats: state.selectedSeats,
      }),
    });
    state.appliedPromo = { code: res.code, discount: res.discount_amount };
    msgEl.style.color = "#34d399";
    msgEl.textContent = res.message;
    updateSummary();
  } catch (err) {
    state.appliedPromo = null;
    msgEl.style.color = "#fca5a5";
    msgEl.textContent = err.message;
    updateSummary();
  }
}

function getFinalTotal() {
  const seatSub = getSeatSubtotal();
  const snacksSub = state.snacks.reduce((sum, sn) => sum + sn.price * (state.snackQty[sn.id] || 0), 0);
  const convFee = 0;
  const discount = state.appliedPromo ? state.appliedPromo.discount : 0;
  return Math.max(0, seatSub + snacksSub + convFee - discount);
}

function updateSummary() {
  const seatSub = getSeatSubtotal();
  const snacksSub = state.snacks.reduce((sum, sn) => sum + sn.price * (state.snackQty[sn.id] || 0), 0);
  const convFee = 0;
  const discount = state.appliedPromo ? state.appliedPromo.discount : 0;
  const total = getFinalTotal();

  document.getElementById("summaryDetails").innerHTML = `
    <div class="summary-line">
      <span>Tickets (${state.selectedSeats.length}: ${escapeHtml(state.selectedSeats.join(", "))})</span>
      <span>₹${seatSub}</span>
    </div>
    <div class="summary-line">
      <span>Food &amp; Beverages</span>
      <span>₹${snacksSub}</span>
    </div>
    <div class="summary-line" style="color:#4ade80;">
      <span>Convenience Fee (Zero-Fee Promise)</span>
      <span>₹0</span>
    </div>
    ${
      document.getElementById("inSeatDeliveryToggle")?.checked
        ? `<div class="summary-line" style="color:#a78bfa;">
             <span>🪑 In-Seat Interval Delivery</span>
             <span>Included (Free)</span>
           </div>`
        : ""
    }
    ${
      discount > 0
        ? `<div class="summary-line" style="color:#34d399;">
             <span>Promo (${escapeHtml(state.appliedPromo.code)})</span>
             <span>−₹${discount}</span>
           </div>`
        : ""
    }
    <div class="summary-line summary-total">
      <span>Total Payable</span>
      <span>₹${total}</span>
    </div>
  `;
  document.getElementById("finalPayAmount").textContent = `₹${total}`;
}

// -------------------- CINE & POP PAY SIMULATED GATEWAY --------------------
function openPaymentGateway() {
  const total = getFinalTotal();
  document.getElementById("gwAmountDisplay").textContent = `₹${total}`;
  document.getElementById("gwBankAmount").textContent = total;

  // Render QR Code in gateway
  renderQrCode(
    "gwQrBox",
    `upi://pay?pa=cinepop.cinema@razorpay&pn=CineAndPop&am=${total}&cu=INR&tn=CINEPOP-BOOKING`
  );

  // Start 3-minute simulated countdown
  startQrTimer(180);

  // Reset tab to UPI
  switchGatewayTab("upi");

  closeModal("seatModal");
  openModal("gatewayModal");
}

function switchGatewayTab(tabKey) {
  document.querySelectorAll(".gw-nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.gwTab === tabKey);
  });
  document.getElementById("gwTabUpi").classList.toggle("hidden", tabKey !== "upi");
  document.getElementById("gwTabCard").classList.toggle("hidden", tabKey !== "card");
  document.getElementById("gwTabNetbanking").classList.toggle("hidden", tabKey !== "netbanking");
  document.getElementById("gwOtpScreen").classList.add("hidden");
  document.getElementById("gwProcessingScreen").classList.add("hidden");
}

function startQrTimer(seconds) {
  clearInterval(state.qrTimerInterval);
  let rem = seconds;
  const timerEl = document.getElementById("gwTimerText");
  function tick() {
    const mins = Math.floor(rem / 60);
    const secs = rem % 60;
    timerEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    if (rem <= 0) {
      clearInterval(state.qrTimerInterval);
      timerEl.textContent = "Expired. Regenerating...";
    }
    rem--;
  }
  tick();
  state.qrTimerInterval = setInterval(tick, 1000);
}

async function executeGatewayProcessing(paymentMethodTitle, gatewayRef) {
  document.getElementById("gwTabUpi").classList.add("hidden");
  document.getElementById("gwTabCard").classList.add("hidden");
  document.getElementById("gwTabNetbanking").classList.add("hidden");
  document.getElementById("gwOtpScreen").classList.add("hidden");
  document.getElementById("gwProcessingScreen").classList.remove("hidden");

  const titleEl = document.getElementById("gwProcessTitle");
  const subEl = document.getElementById("gwProcessSub");
  const barEl = document.getElementById("gwProgressBar");

  titleEl.textContent = "Contacting Bank Gateway...";
  subEl.textContent = "Encrypting transaction details with 256-bit SSL";
  barEl.style.width = "35%";

  await new Promise((r) => setTimeout(r, 650));
  titleEl.textContent = "Verifying Fraud & Concurrency Locks...";
  subEl.textContent = "Checking SQLite seat reservation locks";
  barEl.style.width = "75%";

  await new Promise((r) => setTimeout(r, 650));
  titleEl.textContent = "Payment Approved!";
  subEl.textContent = "Issuing Digital Cine & Pop M-Ticket...";
  barEl.style.width = "100%";

  const snacksPayload = Object.entries(state.snackQty)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ id: Number(id), qty }));

  try {
    const res = await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        show_id: state.seatData.show.id,
        seats: state.selectedSeats,
        snacks: snacksPayload,
        promo_code: state.appliedPromo ? state.appliedPromo.code : "",
        payment_method: paymentMethodTitle,
        payment_gateway_ref: gatewayRef,
      }),
    });
    playPaymentChime();
    closeModal("gatewayModal");
    showToast("Payment Successful! Welcome to Cine & Pop 🍿");
    openTicketModal(res.booking);
  } catch (err) {
    closeModal("gatewayModal");
    showToast(err.message, true);
  }
}

// -------------------- E-TICKET & QR CODE --------------------
function openTicketModal(booking) {
  const snacksText =
    booking.snacks && booking.snacks.length
      ? booking.snacks.map((s) => `${s.name} ×${s.qty}`).join(", ")
      : "None";

  document.getElementById("printableTicket").innerHTML = `
    <div class="ticket-top">
      <img src="${escapeHtml(booking.poster)}" alt="${escapeHtml(booking.movie_title)}" onerror="this.src='/api/poster/${booking.movie_id}.svg'" />
      <div>
        <span class="status-badge status-${escapeHtml(booking.status)}">${escapeHtml(booking.status)}</span>
        <h3 style="margin-top:6px;">${escapeHtml(booking.movie_title)}</h3>
        <p class="muted-text">${escapeHtml(booking.language)} · ${escapeHtml(booking.format)} · ${escapeHtml(booking.certification)}</p>
      </div>
    </div>

    <div class="ticket-meta-grid">
      <div><small>THEATER</small><strong>${escapeHtml(booking.theater_name)}</strong></div>
      <div><small>CITY</small><strong>${escapeHtml(booking.city)}</strong></div>
      <div><small>DATE &amp; TIME</small><strong>${escapeHtml(booking.show_date)} · ${escapeHtml(booking.show_time)}</strong></div>
      <div><small>SCREEN &amp; SEATS</small><strong>${escapeHtml(booking.screen_name)} · ${escapeHtml(booking.seats.join(", "))}</strong></div>
      <div><small>SNACKS</small><strong>${escapeHtml(snacksText)}</strong></div>
      <div><small>AMOUNT PAID</small><strong>₹${booking.total_amount} (${escapeHtml(booking.payment_method)})</strong></div>
    </div>

    <div class="ticket-qr-area">
      <div id="ticketQrBox" class="qr-box"></div>
      <div style="font-weight:800;letter-spacing:2px;font-size:1.05rem;">${escapeHtml(booking.booking_code)}</div>
      <p class="muted-text" style="font-size:0.75rem;">Show this QR at the cinema entrance</p>
    </div>
  `;

  renderQrCode("ticketQrBox", `CINEPOP|${booking.booking_code}|${booking.movie_title}|${booking.seats.join(",")}`);
  openModal("ticketModal");
}

function renderQrCode(elementId, payload) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.innerHTML = "";
  if (typeof window.QRCode === "function") {
    new window.QRCode(el, {
      text: payload,
      width: 128,
      height: 128,
      colorDark: "#09090d",
      colorLight: "#ffffff",
    });
    return;
  }

  // Offline SVG QR Fallback
  let cells = "";
  let hash = 7;
  for (let i = 0; i < payload.length; i++) hash = (hash * 31 + payload.charCodeAt(i)) & 0xffffff;
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const corner = (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      const bit = ((hash >> ((r * 11 + c) % 24)) ^ (r * 3 + c)) & 1;
      if (corner || bit) {
        cells += `<rect x="${c * 10 + 9}" y="${r * 10 + 9}" width="9" height="9" fill="#09090d"/>`;
      }
    }
  }
  el.innerHTML = `<svg width="128" height="128" viewBox="0 0 128 128">${cells}</svg>`;
}

// -------------------- MY BOOKINGS --------------------
async function loadMyBookings() {
  const container = document.getElementById("bookingsList");
  if (!state.user) {
    container.innerHTML = `<div class="admin-card"><p class="muted-text">Please sign in to view your bookings.</p></div>`;
    return;
  }
  const data = await api("/api/bookings");
  if (!data.bookings.length) {
    container.innerHTML = `<div class="admin-card"><p class="muted-text">No bookings yet. Pick a movie to book your first ticket on Cine & Pop!</p></div>`;
    return;
  }

  container.innerHTML = data.bookings
    .map(
      (b) => `
    <div class="booking-card">
      <div class="booking-left">
        <img src="${escapeHtml(b.poster)}" alt="${escapeHtml(b.movie_title)}" onerror="this.src='/api/poster/${b.movie_id}.svg'" />
        <div>
          <span class="status-badge status-${escapeHtml(b.status)}">${escapeHtml(b.status)}</span>
          <h4 style="margin:4px 0;">${escapeHtml(b.movie_title)} (${escapeHtml(b.format)})</h4>
          <p class="muted-text">${escapeHtml(b.theater_name)}, ${escapeHtml(b.city)}</p>
          <p class="muted-text">${escapeHtml(b.show_date)} · ${escapeHtml(b.show_time)} · Seats: <strong>${escapeHtml(b.seats.join(", "))}</strong></p>
          <p class="muted-text">Code: <strong>${escapeHtml(b.booking_code)}</strong> · Paid: <strong>₹${b.total_amount}</strong></p>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-secondary btn-sm view-ticket-btn" data-id="${b.id}">View M-Ticket</button>
        ${
          b.status === "CONFIRMED"
            ? `<button class="btn-danger btn-sm cancel-booking-btn" data-id="${b.id}">Cancel Ticket</button>`
            : ""
        }
      </div>
    </div>`
    )
    .join("");

  container.querySelectorAll(".view-ticket-btn").forEach((btn) => {
    btn.onclick = () => {
      const booking = data.bookings.find((x) => x.id === Number(btn.dataset.id));
      if (booking) openTicketModal(booking);
    };
  });

  container.querySelectorAll(".cancel-booking-btn").forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm("Cancel this ticket and release the seats?")) return;
      try {
        await api(`/api/bookings/${btn.dataset.id}/cancel`, { method: "POST" });
        showToast("Ticket cancelled & seats released.");
        loadMyBookings();
      } catch (err) {
        showToast(err.message, true);
      }
    };
  });
}

// -------------------- ADMIN PANEL --------------------
async function loadAdminOverview() {
  try {
    const data = await api("/api/admin/overview");
    const st = data.stats;
    document.getElementById("adminStats").innerHTML = `
      <div class="stat-card"><span class="muted-text">Total Revenue</span><strong>₹${st.total_revenue}</strong></div>
      <div class="stat-card"><span class="muted-text">Confirmed Bookings</span><strong>${st.confirmed_bookings}</strong></div>
      <div class="stat-card"><span class="muted-text">Active Movies</span><strong>${st.total_movies}</strong></div>
      <div class="stat-card"><span class="muted-text">Registered Users</span><strong>${st.total_users}</strong></div>
    `;

    document.getElementById("sMovieId").innerHTML = data.movies
      .map((m) => `<option value="${m.id}">${escapeHtml(m.title)}</option>`)
      .join("");
    document.getElementById("sTheaterId").innerHTML = data.theaters
      .map((t) => `<option value="${t.id}">${escapeHtml(t.city)} — ${escapeHtml(t.name)}</option>`)
      .join("");
    document.getElementById("sDate").value = new Date().toISOString().split("T")[0];

    document.getElementById("adminMoviesList").innerHTML = data.movies
      .map(
        (m) => `
      <div class="mini-row">
        <span><strong>${escapeHtml(m.title)}</strong> (${escapeHtml(m.language)})</span>
        <button class="btn-danger btn-sm del-movie-btn" data-id="${m.id}">Delete</button>
      </div>`
      )
      .join("");

    document.querySelectorAll(".del-movie-btn").forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("Delete this movie and all its showtimes?")) return;
        await api(`/api/admin/movies/${btn.dataset.id}`, { method: "DELETE" });
        showToast("Movie removed.");
        loadAdminOverview();
        loadMovies();
      };
    });

    document.getElementById("adminBookingsTable").innerHTML = data.bookings
      .map(
        (b) => `
      <tr>
        <td><strong>${escapeHtml(b.booking_code)}</strong></td>
        <td>${escapeHtml(b.user_name)}<br><small class="muted-text">${escapeHtml(b.user_email)}</small></td>
        <td>${escapeHtml(b.movie_title)}<br><small class="muted-text">${escapeHtml(b.show_date)} ${escapeHtml(b.show_time)}</small></td>
        <td>${escapeHtml(b.seats.join(", "))}</td>
        <td>₹${b.total_amount}</td>
        <td><span class="status-badge status-${escapeHtml(b.status)}">${escapeHtml(b.status)}</span></td>
      </tr>`
      )
      .join("");
  } catch (err) {
    showToast(err.message, true);
  }
}

// -------------------- EVENT BINDINGS --------------------
function bindEvents() {
  document.getElementById("brandHomeBtn").onclick = (e) => {
    e.preventDefault();
    switchView("home");
  };
  document.getElementById("navHomeBtn").onclick = () => switchView("home");
  document.getElementById("navTimelineBtn").onclick = () => switchView("timeline");
  document.getElementById("navPollBtn").onclick = () => switchView("poll");
  document.getElementById("navBookingsBtn").onclick = () => switchView("bookings");
  document.getElementById("navAdminBtn").onclick = () => switchView("admin");
  document.getElementById("backToHomeBtn").onclick = () => switchView("home");

  // Sound FX Toggle
  const sndBtn = document.getElementById("soundToggleBtn");
  if (sndBtn) {
    sndBtn.onclick = () => {
      state.soundEnabled = !state.soundEnabled;
      sndBtn.textContent = state.soundEnabled ? "🔊 SFX ON" : "🔇 SFX OFF";
      showToast(state.soundEnabled ? "Audio effects enabled" : "Audio muted");
    };
  }

  document.getElementById("citySelect").onchange = async (e) => {
    state.city = e.target.value;
    loadMovies();
    if (state.city && state.city !== "All Cities") {
      try {
        const res = await api("/api/theaters/discover", {
          method: "POST",
          body: JSON.stringify({ city: state.city }),
        });
        if (res.added_theaters > 0) {
          showToast(`Discovered ${res.added_theaters} real cinema(s) in ${state.city}!`);
          loadMovies();
        }
      } catch (_) {}
    }
    if (state.currentMovie && !document.getElementById("viewMovieDetail").classList.contains("hidden")) {
      openMovieDetail(state.currentMovie.id);
    }
  };

  let searchTimer;
  document.getElementById("searchInput").oninput = (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = e.target.value.trim();
      loadMovies();
    }, 220);
  };

  document.getElementById("genreSelect").onchange = (e) => {
    state.genre = e.target.value;
    loadMovies();
  };

  document.querySelectorAll("[data-close]").forEach((el) => {
    el.onclick = () => closeModal(el.dataset.close);
  });

  document.getElementById("toSnacksBtn").onclick = openCheckoutStep;
  document.getElementById("backToSeatsBtn").onclick = () => {
    document.getElementById("stepCheckout").classList.add("hidden");
    document.getElementById("stepSeats").classList.remove("hidden");
  };

  document.getElementById("applyPromoBtn").onclick = applyPromoCode;
  document.getElementById("openGatewayBtn").onclick = openPaymentGateway;
  document.getElementById("printTicketBtn").onclick = () => window.print();

  // Gateway Tab Switching
  document.querySelectorAll(".gw-nav-btn").forEach((btn) => {
    btn.onclick = () => switchGatewayTab(btn.dataset.gwTab);
  });

  // Gateway Simulated Actions
  document.getElementById("simUpiApproveBtn").onclick = () => {
    executeGatewayProcessing("UPI (Cine & Pop Pay)", `cnp_upi_${Date.now()}`);
  };

  // Virtual Card Live Update Listeners
  const cardNumInput = document.getElementById("gwCardNum");
  const cardHolderInput = document.getElementById("gwCardHolder");
  const cardExpInput = document.getElementById("gwCardExp");

  if (cardNumInput) {
    cardNumInput.oninput = (e) => {
      let val = e.target.value.replace(/\D/g, "").substring(0, 16);
      let formatted = val.match(/.{1,4}/g)?.join(" ") || val;
      e.target.value = formatted;
      document.getElementById("vcardNumDisplay").textContent = formatted || "•••• •••• •••• ••••";
      const netEl = document.getElementById("vcardNetwork");
      if (val.startsWith("4")) netEl.textContent = "VISA";
      else if (val.startsWith("5")) netEl.textContent = "MASTERCARD";
      else if (val.startsWith("6")) netEl.textContent = "RUPAY";
      else netEl.textContent = "CARD";
    };
  }

  if (cardHolderInput) {
    cardHolderInput.oninput = (e) => {
      document.getElementById("vcardHolderDisplay").textContent =
        e.target.value.toUpperCase() || "CARD HOLDER";
    };
  }

  if (cardExpInput) {
    cardExpInput.oninput = (e) => {
      let val = e.target.value.replace(/\D/g, "").substring(0, 4);
      if (val.length >= 3) val = val.substring(0, 2) + "/" + val.substring(2);
      e.target.value = val;
      document.getElementById("vcardExpDisplay").textContent = val || "MM/YY";
    };
  }

  document.getElementById("gwCardForm").onsubmit = (e) => {
    e.preventDefault();
    document.getElementById("gwTabCard").classList.add("hidden");
    document.getElementById("gwOtpScreen").classList.remove("hidden");
  };

  document.getElementById("fillOtpBtn").onclick = () => {
    document.getElementById("gwOtpInput").value = "842910";
  };

  document.getElementById("confirmOtpBtn").onclick = () => {
    const otp = document.getElementById("gwOtpInput").value.trim();
    if (!otp || otp.length < 4) {
      showToast("Please enter the 6-digit OTP.", true);
      return;
    }
    executeGatewayProcessing("Credit/Debit Card (3D Secure)", `cnp_card_${Date.now()}`);
  };

  // Bank Tile Click
  document.querySelectorAll(".bank-tile").forEach((tile) => {
    tile.onclick = () => {
      document.querySelectorAll(".bank-tile").forEach((t) => t.classList.remove("active"));
      tile.classList.add("active");
    };
  });

  document.getElementById("simBankPayBtn").onclick = () => {
    const activeBank = document.querySelector(".bank-tile.active")?.dataset.bank || "NetBanking";
    executeGatewayProcessing(`NetBanking (${activeBank})`, `cnp_nb_${Date.now()}`);
  };

  // Auth Modal Tabs & Form
  document.getElementById("tabLogin").onclick = () => {
    state.authMode = "login";
    document.getElementById("tabLogin").classList.add("active");
    document.getElementById("tabRegister").classList.remove("active");
    document.getElementById("authName").classList.add("hidden");
    document.getElementById("authTitle").textContent = "Sign In to Cine & Pop";
    document.getElementById("authSubmitBtn").textContent = "Sign In";
  };

  document.getElementById("tabRegister").onclick = () => {
    state.authMode = "register";
    document.getElementById("tabRegister").classList.add("active");
    document.getElementById("tabLogin").classList.remove("active");
    document.getElementById("authName").classList.remove("hidden");
    document.getElementById("authTitle").textContent = "Create Cine & Pop Account";
    document.getElementById("authSubmitBtn").textContent = "Create Account";
  };

  document.getElementById("fillUserDemo").onclick = () => {
    document.getElementById("tabLogin").click();
    document.getElementById("authEmail").value = "demo@cinepop.in";
    document.getElementById("authPassword").value = "demo123";
  };

  document.getElementById("fillAdminDemo").onclick = () => {
    document.getElementById("tabLogin").click();
    document.getElementById("authEmail").value = "admin@cinepop.in";
    document.getElementById("authPassword").value = "admin123";
  };

  document.getElementById("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;
    const name = document.getElementById("authName").value.trim();

    try {
      const endpoint = state.authMode === "login" ? "/api/login" : "/api/register";
      const payload = state.authMode === "login" ? { email, password } : { name, email, password };
      const data = await api(endpoint, { method: "POST", body: JSON.stringify(payload) });
      state.user = data.user;
      renderAuthArea();
      playPaymentChime();

      const overlay = document.getElementById("authSuccessOverlay");
      const sTitle = document.getElementById("authSuccessTitle");
      const sSub = document.getElementById("authSuccessSub");
      const splitDlg = document.querySelector(".auth-split-dialog");
      if (overlay && sTitle && sSub) {
        sTitle.textContent = state.authMode === "login"
          ? `Welcome Back, ${data.user.name.split(" ")[0]}!`
          : `VIP Pass Activated, ${data.user.name.split(" ")[0]}!`;
        sSub.textContent = "Unlocking Cine & Pop...";
        overlay.classList.remove("hidden");
        if (splitDlg) splitDlg.classList.add("auth-celebrate");
        setTimeout(() => {
          closeModal("authModal");
          overlay.classList.add("hidden");
          if (splitDlg) splitDlg.classList.remove("auth-celebrate");
          showToast(`Welcome to Cine & Pop, ${data.user.name}!`);
        }, 1350);
      } else {
        closeModal("authModal");
        showToast(`Welcome to Cine & Pop, ${data.user.name}!`);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  };

  // Admin Forms
  document.getElementById("addMovieForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/admin/movies", {
        method: "POST",
        body: JSON.stringify({
          title: document.getElementById("mTitle").value,
          tagline: document.getElementById("mTagline").value,
          genre: document.getElementById("mGenre").value,
          language: document.getElementById("mLang").value,
          formats: document.getElementById("mFormats").value,
          duration_mins: document.getElementById("mDuration").value,
          certification: document.getElementById("mCert").value,
          cast_names: document.getElementById("mCast").value,
          theme_color: document.getElementById("mColor").value,
          poster_url: document.getElementById("mPosterUrl").value,
          trailer_url: document.getElementById("mTrailerUrl") ? document.getElementById("mTrailerUrl").value : "",
          description: document.getElementById("mDesc").value,
          auto_schedule: document.getElementById("mAutoShows").checked,
        }),
      });
      e.target.reset();
      showToast("Movie published & scheduled!");
      loadAdminOverview();
      loadMovies();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  document.getElementById("addShowForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("/api/admin/shows", {
        method: "POST",
        body: JSON.stringify({
          movie_id: Number(document.getElementById("sMovieId").value),
          theater_id: Number(document.getElementById("sTheaterId").value),
          show_date: document.getElementById("sDate").value,
          show_time: document.getElementById("sTime").value,
          format: document.getElementById("sFormat").value,
          screen_name: document.getElementById("sScreen").value,
          base_price: Number(document.getElementById("sPrice").value),
        }),
      });
      showToast("Showtime added!");
      loadAdminOverview();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  // -------------------- LIVE SYNC REAL MOVIES & PUNJAB THEATERS --------------------
  const syncLiveBtn = document.getElementById("syncLiveBtn");
  if (syncLiveBtn) {
    syncLiveBtn.onclick = async () => {
      syncLiveBtn.disabled = true;
      syncLiveBtn.textContent = "⏳ Syncing Live Data...";
      try {
        const res = await api("/api/admin/sync-live", { method: "POST" });
        showToast(`Synced ${res.updated_posters} real posters, +${res.added_movies} movies, +${res.added_theaters} Punjab cinemas!`);
        loadAdminOverview();
        loadCities();
        loadMovies();
      } catch (err) {
        showToast(err.message, true);
      } finally {
        syncLiveBtn.disabled = false;
        syncLiveBtn.textContent = "🔄 Sync Real Movies & Punjab Theaters";
      }
    };
  }

  // -------------------- AI MOOD MATCHER --------------------
  const moodPills = document.getElementById("moodPills");
  if (moodPills) {
    moodPills.querySelectorAll("button").forEach((btn) => {
      btn.onclick = async () => {
        moodPills.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.mood = btn.dataset.mood;
        if (state.mood === "all") {
          loadMovies();
          return;
        }
        try {
          const rec = await api(`/api/movies/recommend?mood=${encodeURIComponent(state.mood)}`);
          state.movies = rec.movies;
          renderMoviesGrid(rec.movies);
          showToast(`AI Mood Matcher: Ranked ${rec.movies.length} movies for "${state.mood.toUpperCase()}"!`);
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  }

  // -------------------- GROUP SPLIT-PAY --------------------
  const splitToggle = document.getElementById("splitPayToggle");
  const splitBody = document.getElementById("splitPayBody");
  const splitSel = document.getElementById("splitCountSelect");
  const splitAmt = document.getElementById("splitPerPersonAmt");
  const copySplitBtn = document.getElementById("copySplitLinkBtn");

  function refreshSplitPay() {
    if (!splitAmt || !splitSel) return;
    const total = getFinalTotal();
    const count = Number(splitSel.value || 2);
    const perPerson = Math.ceil(total / count);
    splitAmt.textContent = `₹${perPerson}`;
  }

  if (splitToggle && splitBody) {
    splitToggle.onchange = () => {
      splitBody.classList.toggle("hidden", !splitToggle.checked);
      refreshSplitPay();
    };
  }
  if (splitSel) {
    splitSel.onchange = refreshSplitPay;
  }
  if (copySplitBtn) {
    copySplitBtn.onclick = () => {
      const total = getFinalTotal();
      const count = Number(splitSel ? splitSel.value : 2);
      const perPerson = Math.ceil(total / count);
      const movieTitle = state.seatData ? state.seatData.show.movie_title : "Movie";
      const msg = `Cine & Pop Group Split: ${movieTitle} | Seats: ${state.selectedSeats.join(", ")} | Total: ₹${total} (${count} friends = ₹${perPerson}/person) | Pay via Cine & Pop Pay!`;
      if (navigator.clipboard) navigator.clipboard.writeText(msg);
      showToast(`Split link copied! ₹${perPerson} per friend.`);
    };
  }

  // Hook refreshSplitPay into summary updates
  const origFinalAmtEl = document.getElementById("finalPayAmount");
  if (origFinalAmtEl) {
    const obs = new MutationObserver(refreshSplitPay);
    obs.observe(origFinalAmtEl, { childList: true, characterData: true, subtree: true });
  }

  // -------------------- FULL-SITE GURMUKHI PUNJABI LOCALIZATION --------------------
  const fullI18n = {
    en: {
      brand: "Cine & Pop",
      brandBadge: "CINEMAS",
      navHome: "Now Showing",
      navBookings: "My Bookings",
      navAdmin: "Admin Panel",
      moviesPrefix: "Movies in",
      aiTitle: "AI Mood Matcher",
      aiSub: "Personalized TF-IDF Match Score",
      searchPh: "Search movies, Punjabi cinema, actors, languages...",
      langBtn: "EN | ਪੰਜਾਬੀ",
      soundOn: "SFX ON",
      signIn: "Sign In",
      allCities: "All Cities",
      moodAll: "All Moods",
      moodComedy: "Pollywood & Comedy",
      moodAction: "Action & Thrills",
      moodScifi: "Sci-Fi & IMAX",
      moodRomance: "Date Night",
      moodFamily: "Family Fun",
      triviaBadge: "TRIVIA REWARD",
      triviaPrompt: "Answer 1 quick cinema question to unlock an instant ₹50 OFF (TRIVIA50)!",
      triviaBtn: "Play Quick Trivia →",
      heroBook: "Book Tickets Now →",
      heroTrailer: "Watch Trailer",
      autoPickTitle: "Smart Seat Auto-Picker",
      autoPickBtn: "Auto-Pick Best Seats",
      seatPreviewDefault: "Select any seat to preview screen angle & Dolby acoustic score",
      toSnacksBtn: "Add Snacks & Review →",
      screenLabel: "ALL EYES THIS WAY PLEASE",
      hypeLabel: "Community Hype",
      mustWatch: "Must Watch",
      trailerTag: "▶ Trailer",
      commuteTitle: "'Leave By' Commute Timer",
      splitTitle: "Group Split-Pay",
      inSeatText: "In-Seat Interval Delivery — Deliver snacks directly to my seats during intermission",
    },
    pa: {
      brand: "ਸਿਨੇ ਅਤੇ ਪੌਪ",
      brandBadge: "ਸਿਨੇਮਾ",
      navHome: "ਹੁਣ ਚੱਲ ਰਹੀਆਂ ਫ਼ਿਲਮਾਂ",
      navBookings: "ਮੇਰੀਆਂ ਟਿਕਟਾਂ",
      navAdmin: "ਐਡਮਿਨ ਪੈਨਲ",
      moviesPrefix: "ਫ਼ਿਲਮਾਂ:",
      aiTitle: "AI ਮੂਡ ਮੈਚਰ",
      aiSub: "AI ਮੂਡ ਅਤੇ ਪਸੰਦ ਅਨੁਸਾਰ ਚੋਣ",
      searchPh: "ਫ਼ਿਲਮਾਂ, ਪੰਜਾਬੀ ਸਿਨੇਮਾ, ਕਲਾਕਾਰ ਖੋਜੋ...",
      langBtn: "ਪੰਜਾਬੀ | EN",
      soundOn: "ਸਾਊਂਡ ਚਾਲੂ",
      signIn: "ਸਾਈਨ ਇਨ",
      allCities: "ਸਾਰੇ ਸ਼ਹਿਰ",
      moodAll: "ਸਾਰੇ ਮੂਡ",
      moodComedy: "ਪੰਜਾਬੀ ਅਤੇ ਕਾਮੇਡੀ",
      moodAction: "ਐਕਸ਼ਨ ਅਤੇ ਥ੍ਰਿਲਰ",
      moodScifi: "ਸਾਇੰਸ-ਫਾਈ ਅਤੇ IMAX",
      moodRomance: "ਰੋਮਾਂਟਿਕ",
      moodFamily: "ਪਰਿਵਾਰਕ ਮਨੋਰੰਜਨ",
      triviaBadge: "ਟ੍ਰੀਵੀਆ ਇਨਾਮ",
      triviaPrompt: "₹50 ਦੀ ਛੋਟ (TRIVIA50) ਪਾਉਣ ਲਈ 1 ਆਸਾਨ ਸਵਾਲ ਦਾ ਜਵਾਬ ਦਿਓ!",
      triviaBtn: "ਸਵਾਲ ਖੇਡੋ →",
      heroBook: "ਹੁਣੇ ਟਿਕਟਾਂ ਬੁੱਕ ਕਰੋ →",
      heroTrailer: "ਟ੍ਰੇਲਰ ਦੇਖੋ",
      autoPickTitle: "ਸਮਾਰਟ ਸੀਟ ਆਟੋ-ਪਿਕਰ",
      autoPickBtn: "ਵਧੀਆ ਸੀਟਾਂ ਚੁਣੋ",
      seatPreviewDefault: "ਸਕ੍ਰੀਨ ਐਂਗਲ ਅਤੇ ਡੌਲਬੀ ਸਾਊਂਡ ਸਕੋਰ ਦੇਖਣ ਲਈ ਕੋਈ ਵੀ ਸੀਟ ਚੁਣੋ",
      toSnacksBtn: "ਸਨੈਕਸ ਅਤੇ ਸਮੀਖਿਆ →",
      screenLabel: "ਸਾਰਿਆਂ ਦੀਆਂ ਨਜ਼ਰਾਂ ਇਸ ਪਾਸੇ",
      hypeLabel: "ਦਰਸ਼ਕਾਂ ਦਾ ਉਤਸ਼ਾਹ",
      mustWatch: "ਜ਼ਰੂਰ ਦੇਖੋ",
      trailerTag: "▶ ਟ੍ਰੇਲਰ",
      commuteTitle: "ਘਰੋਂ ਨਿਕਲਣ ਦਾ ਸਮਾਂ",
      splitTitle: "ਗਰੁੱਪ ਸਪਲਿਟ-ਪੇ",
      inSeatText: "ਇੰਟਰਵਲ ਵਿੱਚ ਸੀਟ 'ਤੇ ਹੀ ਸਨੈਕਸ ਡਿਲੀਵਰੀ",
    },
  };

  window.applyFullLanguage = function applyFullLanguage() {
    const t = fullI18n[state.uiLang] || fullI18n.en;
    document.querySelectorAll(".brand-logo").forEach((el) => {
      if (!el.closest("#appLoader")) el.textContent = t.brand;
    });
    document.querySelectorAll(".brand-badge").forEach((el) => {
      if (!el.closest("#appLoader")) el.textContent = t.brandBadge;
    });
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt("navHomeBtn", t.navHome);
    setTxt("navBookingsBtn", t.navBookings);
    setTxt("navAdminBtn", t.navAdmin);
    setTxt("moviesHeadingPrefix", t.moviesPrefix);
    setTxt("aiMoodSub", t.aiSub);
    setTxt("startTriviaBtn", t.triviaBtn);
    setTxt("heroBookBtn", t.heroBook);
    setTxt("heroTrailerBtn", t.heroTrailer);
    setTxt("autoPickBtn", t.autoPickBtn);
    setTxt("toSnacksBtn", t.toSnacksBtn);
    setTxt("openAuthBtn", t.signIn);
    setTxt("soundToggleBtn", state.soundEnabled ? t.soundOn : (state.uiLang === "pa" ? "ਸਾਊਂਡ ਬੰਦ" : "SFX OFF"));

    const searchEl = document.getElementById("searchInput");
    if (searchEl) searchEl.placeholder = t.searchPh;

    const sparkEl = document.querySelector(".ai-spark");
    if (sparkEl) {
      const svg = sparkEl.querySelector("svg");
      sparkEl.textContent = " " + t.aiTitle;
      if (svg) sparkEl.prepend(svg);
    }

    const moodMap = {
      all: t.moodAll,
      comedy: t.moodComedy,
      action: t.moodAction,
      scifi: t.moodScifi,
      romance: t.moodRomance,
      family: t.moodFamily,
    };
    document.querySelectorAll("#moodPills button").forEach((b) => {
      if (moodMap[b.dataset.mood]) b.textContent = moodMap[b.dataset.mood];
    });

    const triviaBadgeEl = document.querySelector(".trivia-badge");
    if (triviaBadgeEl) triviaBadgeEl.textContent = t.triviaBadge;
    const triviaPromptEl = document.getElementById("triviaPromptText");
    if (triviaPromptEl && !triviaPromptEl.textContent.includes("TRIVIA50 UNLOCKED")) {
      triviaPromptEl.textContent = t.triviaPrompt;
    }

    const filterLabels = document.querySelectorAll(".filters-bar .filter-group label");
    if (filterLabels.length >= 3) {
      filterLabels[0].textContent = state.uiLang === "pa" ? "ਭਾਸ਼ਾ" : "Language";
      filterLabels[1].textContent = state.uiLang === "pa" ? "ਫਾਰਮੈਟ" : "Format";
      filterLabels[2].textContent = state.uiLang === "pa" ? "ਸ਼ੈਲੀ" : "Genre";
    }

    const cityOpt0 = document.querySelector("#citySelect option[value='All Cities']");
    if (cityOpt0) cityOpt0.textContent = t.allCities;
    if (state.city === "All Cities") setTxt("activeCityLabel", t.allCities);

    document.querySelectorAll(".movie-trailer-tag").forEach((el) => (el.textContent = t.trailerTag));
    document.querySelectorAll(".hype-row .muted-text").forEach((el) => (el.textContent = t.hypeLabel));
    document.querySelectorAll(".hype-btn").forEach((el) => {
      const num = el.textContent.match(/\d+/)?.[0] || "42";
      el.textContent = `${num} ${t.mustWatch}`;
    });

    const screenLbl = document.querySelector(".screen-label");
    if (screenLbl) screenLbl.textContent = t.screenLabel;
    const autoPickTitleEl = document.querySelector(".autopick-left strong");
    if (autoPickTitleEl) autoPickTitleEl.textContent = t.autoPickTitle;
    const seatPrevEl = document.getElementById("seatViewPreview");
    if (seatPrevEl && (seatPrevEl.textContent.includes("Select any seat") || seatPrevEl.textContent.includes("ਸਕ੍ਰੀਨ ਐਂਗਲ"))) {
      seatPrevEl.textContent = t.seatPreviewDefault;
    }

    const langBtnEl = document.getElementById("langToggleBtn");
    if (langBtnEl) {
      const span = langBtnEl.querySelector("span");
      if (span) span.textContent = t.langBtn;
      else langBtnEl.textContent = t.langBtn;
    }
  };

  const langBtn = document.getElementById("langToggleBtn");
  if (langBtn) {
    langBtn.onclick = () => {
      state.uiLang = state.uiLang === "en" ? "pa" : "en";
      window.applyFullLanguage();
      showToast(state.uiLang === "pa" ? "ਪੂਰੀ ਵੈੱਬਸਾਈਟ ਪੰਜਾਬੀ ਵਿੱਚ ਬਦਲ ਦਿੱਤੀ ਗਈ ਹੈ!" : "Switched to English UI");
    };
  }

  // -------------------- SMART AUTO-PICK BEST SEATS --------------------
  const autoPickBtn = document.getElementById("autoPickBtn");
  if (autoPickBtn) {
    autoPickBtn.onclick = async () => {
      if (!state.seatData) return;
      const needed = Number(document.getElementById("autoPickCount")?.value || 2);
      const taken = new Set([...(state.seatData.booked_seats || []), ...(state.seatData.held_seats || [])]);
      const rowOrder = ["C", "D", "B", "E", "A", "F", "G"];
      let bestPick = null;
      let bestDist = 999;

      for (const r of rowOrder) {
        for (let startCol = 1; startCol <= 13 - needed; startCol++) {
          const block = [];
          let ok = true;
          for (let k = 0; k < needed; k++) {
            const sid = `${r}${startCol + k}`;
            if (taken.has(sid)) {
              ok = false;
              break;
            }
            block.push(sid);
          }
          if (ok) {
            const mid = startCol + (needed - 1) / 2;
            const dist = Math.abs(mid - 6.5) + rowOrder.indexOf(r) * 1.5;
            if (dist < bestDist) {
              bestDist = dist;
              bestPick = block;
            }
          }
        }
      }

      if (!bestPick) {
        showToast(`Could not find ${needed} contiguous seats together.`, true);
        return;
      }

      state.selectedSeats = bestPick;
      playSeatSound(true);
      updateSeatViewPreview(bestPick[0]);
      try {
        const res = await api(`/api/shows/${state.seatData.show.id}/hold`, {
          method: "POST",
          body: JSON.stringify({ seats: bestPick, session_token: state.holdSessionToken }),
        });
        startSeatHoldTimer(res.expires_at);
      } catch (err) {
        showToast(err.message, true);
      }
      renderSeatMap();
      updateSeatBar();
      showToast(`✨ Auto-Picked best ${needed} seats: ${bestPick.join(", ")}`);
    };
  }

  // -------------------- TRIVIA REWARD QUIZ --------------------
  const startTriviaBtn = document.getElementById("startTriviaBtn");
  const triviaPrompt = document.getElementById("triviaPromptText");
  const triviaActions = document.getElementById("triviaActions");
  if (startTriviaBtn && triviaPrompt && triviaActions) {
    startTriviaBtn.onclick = () => {
      triviaPrompt.innerHTML = "<strong>Q:</strong> Which Punjabi blockbuster starred Diljit Dosanjh &amp; Neeru Bajwa in 2024?";
      triviaActions.innerHTML = `
        <button class="btn-secondary btn-sm trivia-opt" data-ok="1">Jatt &amp; Juliet 3</button>
        <button class="btn-secondary btn-sm trivia-opt" data-ok="0">Sholay</button>
        <button class="btn-secondary btn-sm trivia-opt" data-ok="0">Avatar</button>
      `;
      triviaActions.querySelectorAll(".trivia-opt").forEach((opt) => {
        opt.onclick = () => {
          if (opt.dataset.ok === "1") {
            playPaymentChime();
            const promoIn = document.getElementById("promoInput");
            if (promoIn) promoIn.value = "TRIVIA50";
            triviaPrompt.innerHTML = "🎉 <strong>Correct!</strong> Code <strong>TRIVIA50</strong> (₹50 OFF) unlocked &amp; ready at checkout!";
            triviaActions.innerHTML = `<span class="badge-accent">TRIVIA50 UNLOCKED</span>`;
            showToast("Unlocked TRIVIA50 (₹50 OFF)!");
          } else {
            showToast("Not quite! Hint: Diljit & Neeru Bajwa 😉", true);
          }
        };
      });
    };
  }

  // -------------------- 'LEAVE BY' COMMUTE TIMER --------------------
  const commuteDist = document.getElementById("commuteDist");
  const commuteMode = document.getElementById("commuteMode");
  const leaveByEl = document.getElementById("leaveByTimeBadge");
  const inSeatToggle = document.getElementById("inSeatDeliveryToggle");

  function updateCommuteTimer() {
    if (!leaveByEl || !state.seatData) return;
    const rawTime = state.seatData.show.show_time || "07:30 PM";
    const m = rawTime.match(/(\d+):(\d+)\s*(AM|PM)/i);
    if (!m) {
      leaveByEl.textContent = "15m before show";
      return;
    }
    let hr = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ampm = m[3].toUpperCase();
    if (ampm === "PM" && hr !== 12) hr += 12;
    if (ampm === "AM" && hr === 12) hr = 0;

    const totalShowMins = hr * 60 + min;
    const travelMins = Math.round(Number(commuteDist?.value || 25) * Number(commuteMode?.value || 1.0)) + 15;
    let leaveMins = (totalShowMins - travelMins + 1440) % 1440;
    const lHr24 = Math.floor(leaveMins / 60);
    const lMin = leaveMins % 60;
    const lAmpm = lHr24 >= 12 ? "PM" : "AM";
    const lHr12 = lHr24 % 12 === 0 ? 12 : lHr24 % 12;
    leaveByEl.textContent = `Leave by ${String(lHr12).padStart(2, "0")}:${String(lMin).padStart(2, "0")} ${lAmpm}`;
  }

  if (commuteDist) commuteDist.onchange = updateCommuteTimer;
  if (commuteMode) commuteMode.onchange = updateCommuteTimer;
  if (inSeatToggle) inSeatToggle.onchange = () => { if (state.selectedSeats.length) updateSummary(); };

  const toSnacksBtn = document.getElementById("toSnacksBtn");
  if (toSnacksBtn) {
    toSnacksBtn.addEventListener("click", updateCommuteTimer);
  }

  // -------------------- TONIGHT TIMELINE & WATCH-PARTY POLL --------------------
  document.getElementById("timelineSlotFilters")?.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      document.getElementById("timelineSlotFilters").querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeTimelineSlot = btn.dataset.slot;
      renderTimelineItems();
    };
  });

  const createPollBtn = document.getElementById("createPollBtn");
  if (createPollBtn) {
    createPollBtn.onclick = async () => {
      const checked = Array.from(document.querySelectorAll(".poll-chk:checked")).map((c) => Number(c.value));
      if (checked.length < 2 || checked.length > 4) {
        showToast("Please select between 2 and 4 movies.", true);
        return;
      }
      try {
        const poll = await api("/api/polls", {
          method: "POST",
          body: JSON.stringify({ movie_ids: checked, city: state.city }),
        });
        renderActivePoll(poll);
        showToast(`Watch-Party Poll ${poll.poll_code} created!`);
      } catch (err) {
        showToast(err.message, true);
      }
    };
  }

  const urlPoll = new URLSearchParams(window.location.search).get("poll");
  if (urlPoll) {
    api(`/api/polls/${encodeURIComponent(urlPoll)}`).then((poll) => {
      switchView("poll");
      renderActivePoll(poll);
    }).catch(() => {});
  }
}

document.addEventListener("DOMContentLoaded", initApp);


// ==================== MOCTALE VERDICT PANEL & NO-SPOILER MICRO-REVIEWS ====================
function renderDetailVerdictPanel(m) {
  const panel = document.getElementById("detailVerdictPanel");
  if (!panel) return;
  const go = m.verdict_go ?? 22;
  const tp = m.verdict_timepass ?? 6;
  const sk = m.verdict_skip ?? 2;
  const tot = Math.max(1, go + tp + sk);
  const goP = Math.round((go / tot) * 100);
  const tpP = Math.round((tp / tot) * 100);
  const skP = Math.max(0, 100 - goP - tpP);

  const tv = m.theatre_votes ?? 24;
  const ov = m.ott_votes ?? 5;
  const tPct = Math.round((tv / Math.max(1, tv + ov)) * 100);

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-size:0.84rem;">
      <strong>Community Verdict: <span style="color:#6ee7b7;">${goP}% Go For It</span> · <span style="color:#fcd34d;">${tpP}% Timepass</span> · <span style="color:#fca5a5;">${skP}% Skip</span></strong>
      <span class="theatre-badge">${tPct}% Theatre Worthy</span>
    </div>
    <div class="verdict-meter-track">
      <div class="vm-go" style="width:${goP}%"></div>
      <div class="vm-tp" style="width:${tpP}%"></div>
      <div class="vm-sk" style="width:${skP}%"></div>
    </div>
    <div class="verdict-vote-row">
      <button class="btn-secondary btn-sm v-vote-btn" data-verdict="go">Go For It (${go})</button>
      <button class="btn-secondary btn-sm v-vote-btn" data-verdict="timepass">Timepass (${tp})</button>
      <button class="btn-secondary btn-sm v-vote-btn" data-verdict="skip">Skip (${sk})</button>
      <span style="flex:1;"></span>
      <button class="btn-secondary btn-sm w-vote-btn" data-mode="theatre">Theatre Worthy (${tv})</button>
      <button class="btn-secondary btn-sm w-vote-btn" data-mode="ott">Wait for OTT (${ov})</button>
    </div>
  `;

  panel.querySelectorAll(".v-vote-btn").forEach((btn) => {
    btn.onclick = async () => {
      const updated = await api(`/api/movies/${m.id}/verdict`, {
        method: "POST",
        body: JSON.stringify({ verdict: btn.dataset.verdict }),
      });
      Object.assign(m, updated);
      playSeatSound(true);
      renderDetailVerdictPanel(m);
      showToast("Verdict vote recorded!");
    };
  });

  panel.querySelectorAll(".w-vote-btn").forEach((btn) => {
    btn.onclick = async () => {
      const updated = await api(`/api/movies/${m.id}/verdict`, {
        method: "POST",
        body: JSON.stringify({ watch_mode: btn.dataset.mode }),
      });
      Object.assign(m, updated);
      playSeatSound(true);
      renderDetailVerdictPanel(m);
      showToast("Theatre vs OTT vote recorded!");
    };
  });
}

async function loadMovieReviews(movieId) {
  const listEl = document.getElementById("movieReviewsList");
  if (!listEl) return;
  const res = await api(`/api/movies/${movieId}/reviews`);
  listEl.innerHTML = (res.reviews || [])
    .map((r) => {
      const cls = r.verdict === "Go For It" ? "go" : r.verdict === "Timepass" ? "tp" : "sk";
      return `
    <div class="review-card">
      <div class="review-card-head">
        <strong>${escapeHtml(r.author_name)}</strong>
        <span class="verdict-pill ${cls}" style="position:static;">${escapeHtml(r.verdict)}</span>
      </div>
      <p class="muted-text" style="font-size:0.84rem;">"${escapeHtml(r.comment)}"</p>
    </div>`;
    })
    .join("");
}
