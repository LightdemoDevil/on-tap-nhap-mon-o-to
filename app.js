(() => {
  "use strict";

  const ALL_QUESTIONS = window.QUIZ_QUESTIONS || [];
  const PARTS = window.QUIZ_PARTS || [];
  const STORAGE_KEY = "nhap_mon_o_to_quiz_v1";
  const EXAM_SIZE = 30;
  const EXAM_DURATION_SEC = 20 * 60; // 20 phút
  const EXAM_PASS_SCORE = 24; // 80%

  // ==================== STATE ====================
  let store = loadStore();
  let state = {
    view: "home",
    // Practice / Review session
    practiceTitle: "",
    practiceMode: "practice", // "practice" | "review"
    practiceSectionId: null,
    practiceItems: [], // [{ q, options: [{key, text, images?}], correctKey, userKey }]
    practiceIndex: 0,
    sheetMode: "default", // "default" | "collapsed" | "expanded"
    // Exam session
    examNumber: store.examCount || 1,
    examItems: [],
    examIndex: 0,
    examFlags: {}, // { displayIdx: true }
    examSecondsLeft: EXAM_DURATION_SEC,
    examTimerId: null,
    examStartedAt: 0,
    // Result session
    resultFilter: "all",
    resultTimeUsed: 0,
    resultTimeLeft: 0,
  };

  function defaultStore() {
    return {
      shuffleQ: true,
      shuffleA: true,
      // Global latest result per original question id: { status: "correct"|"wrong", pickedKey }
      progress: {},
      // Saved practice session order per sectionId: { ids: [...], optOrders: { qId: [keys] }, answers: { qId: origKey } }
      sessions: {},
      examCount: 0,
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultStore();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultStore(), parsed);
    } catch {
      return defaultStore();
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota errors
    }
  }

  // ==================== UTILS ====================
  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function isPositionalRefOption(text) {
    return /(ý\s*trên|phụ\s*tải\s*trên|tất\s*cả\s*đều\s*đúng)/i.test(text || "");
  }

  function buildShuffledOptions(q, shuffleAnswers, fixedKeyOrder) {
    if (fixedKeyOrder && fixedKeyOrder.length === q.options.length) {
      return fixedKeyOrder
        .map((k) => q.options.find((o) => o.key === k))
        .filter(Boolean);
    }
    if (!shuffleAnswers) {
      return q.options.slice();
    }
    // Pin positional references ("Cả 3 ý trên", "Tất cả đều đúng", ...) at the end
    const pinned = [];
    const movable = [];
    for (const opt of q.options) {
      if (isPositionalRefOption(opt.text)) {
        pinned.push(opt);
      } else {
        movable.push(opt);
      }
    }
    return shuffleArray(movable).concat(pinned);
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function normalizeVN(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function switchView(name) {
    state.view = name;
    document.querySelectorAll(".view").forEach((el) => el.classList.remove("active"));
    byId(`view-${name}`).classList.add("active");
    window.scrollTo(0, 0);
  }

  function renderImages(container, imgs) {
    container.innerHTML = "";
    if (!imgs || !imgs.length) {
      container.classList.add("hidden");
      return;
    }
    container.classList.remove("hidden");
    imgs.forEach((src) => {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "Hình minh họa câu hỏi";
      img.loading = "lazy";
      img.addEventListener("click", () => openImageModal(src));
      container.appendChild(img);
    });
  }

  function openImageModal(src) {
    const modal = byId("img-modal");
    const target = byId("img-modal-target");
    target.src = src;
    modal.classList.remove("hidden");
  }

  function closeImageModal() {
    byId("img-modal").classList.add("hidden");
    byId("img-modal-target").src = "";
  }

  // ==================== HOME VIEW ====================
  function computeStats(questions) {
    let ok = 0;
    let bad = 0;
    for (const q of questions) {
      const p = store.progress[q.id];
      if (!p) continue;
      if (p.status === "correct") ok++;
      else if (p.status === "wrong") bad++;
    }
    return { total: questions.length, ok, bad };
  }

  function renderHome() {
    byId("toggle-shuffle-q").checked = !!store.shuffleQ;
    byId("toggle-shuffle-a").checked = !!store.shuffleA;

    const listEl = byId("section-list");
    listEl.innerHTML = "";

    const wrongQuestions = ALL_QUESTIONS.filter(
      (q) => store.progress[q.id] && store.progress[q.id].status === "wrong"
    );

    const sections = [
      { id: "all", title: "Toàn bộ câu hỏi", questions: ALL_QUESTIONS },
      ...PARTS.map((p) => ({
        id: p.id,
        title: p.title,
        questions: ALL_QUESTIONS.filter((q) => q.part === p.id),
      })),
    ];

    if (wrongQuestions.length > 0) {
      sections.push({
        id: "wrong",
        title: "Ôn lại câu làm sai",
        questions: wrongQuestions,
      });
    }

    sections.forEach((sec) => {
      const st = computeStats(sec.questions);
      const okPct = st.total ? (st.ok / st.total) * 100 : 0;
      const badPct = st.total ? (st.bad / st.total) * 100 : 0;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "section-card";
      btn.innerHTML = `
        <div class="section-top">
          <div class="section-title">${sec.title}</div>
          <div class="section-count">${st.total} câu</div>
        </div>
        <div class="progress-track">
          <div class="progress-seg-ok" style="width:${okPct}%"></div>
          <div class="progress-seg-bad" style="width:${badPct}%"></div>
        </div>
        <div class="progress-dots">
          <span class="dot-item"><span class="dot ok"></span> ${st.ok} đúng</span>
          <span class="dot-item"><span class="dot bad"></span> ${st.bad} sai</span>
        </div>
      `;
      btn.addEventListener("click", () => startPractice(sec.id, sec.title, sec.questions, false));
      listEl.appendChild(btn);
    });
  }

  function handleSearch(query) {
    const trimmed = query.trim();
    const clearBtn = byId("search-clear");
    const resEl = byId("search-results");
    const homeSections = byId("home-sections");

    clearBtn.classList.toggle("hidden", !trimmed);
    if (!trimmed) {
      resEl.classList.add("hidden");
      resEl.innerHTML = "";
      homeSections.classList.remove("hidden");
      return;
    }

    const qNorm = normalizeVN(trimmed);
    const matches = ALL_QUESTIONS.filter((q) => {
      const hay = normalizeVN(`Câu ${q.id} ${q.question} ${q.options.map((o) => o.text).join(" ")}`);
      return hay.includes(qNorm);
    });

    homeSections.classList.add("hidden");
    resEl.classList.remove("hidden");
    resEl.innerHTML = "";

    if (!matches.length) {
      resEl.innerHTML = `<div class="search-item"><div class="search-item-text">Không tìm thấy câu hỏi phù hợp.</div></div>`;
      return;
    }

    matches.slice(0, 40).forEach((q) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "search-item";
      item.innerHTML = `
        <div class="search-item-head">Câu ${q.id} • ${PARTS.find((p) => p.id === q.part)?.short || ""}</div>
        <div class="search-item-text">${q.question}</div>
      `;
      item.addEventListener("click", () => {
        startPractice("search", `Kết quả tìm kiếm (${matches.length})`, matches, true, matches.indexOf(q));
      });
      resEl.appendChild(item);
    });
  }

  // ==================== PRACTICE / REVIEW ====================
  function startPractice(sectionId, title, questions, forceFresh, startIndex = 0) {
    if (!questions.length) return;
    const saved = !forceFresh && sectionId !== "wrong" && sectionId !== "search" ? store.sessions[sectionId] : null;
    let items = [];

    if (saved && saved.ids && saved.ids.length === questions.length) {
      const mapById = Object.fromEntries(questions.map((q) => [q.id, q]));
      items = saved.ids
        .map((id) => {
          const q = mapById[id];
          if (!q) return null;
          const opts = buildShuffledOptions(q, store.shuffleA, saved.optOrders?.[id]);
          return {
            q,
            options: opts,
            correctKey: q.answer,
            userKey: saved.answers?.[id] || null,
          };
        })
        .filter(Boolean);
    }

    if (items.length !== questions.length) {
      const ordered = store.shuffleQ && sectionId !== "search" ? shuffleArray(questions) : questions.slice();
      const optOrders = {};
      items = ordered.map((q) => {
        const opts = buildShuffledOptions(q, store.shuffleA, null);
        optOrders[q.id] = opts.map((o) => o.key);
        return {
          q,
          options: opts,
          correctKey: q.answer,
          userKey: null,
        };
      });
      if (sectionId !== "wrong" && sectionId !== "search") {
        store.sessions[sectionId] = {
          ids: items.map((it) => it.q.id),
          optOrders,
          answers: {},
        };
        saveStore();
      }
    }

    state.practiceMode = "practice";
    state.practiceSectionId = sectionId;
    state.practiceTitle = title;
    state.practiceItems = items;
    state.practiceIndex = Math.max(0, Math.min(startIndex, items.length - 1));
    state.sheetMode = "default";
    updateSheetClass();
    byId("practice-reset").classList.remove("hidden");
    renderPractice();
    switchView("practice");
  }

  function startReviewFromExam(idx) {
    state.practiceMode = "review";
    state.practiceSectionId = "review";
    state.practiceTitle = `Xem lại - Đề ${state.examNumber}`;
    state.practiceItems = state.examItems;
    state.practiceIndex = idx;
    state.sheetMode = "default";
    updateSheetClass();
    byId("practice-reset").classList.add("hidden");
    renderPractice();
    switchView("practice");
  }

  function updateSheetClass() {
    const sheet = byId("practice-sheet");
    sheet.classList.remove("collapsed", "expanded");
    if (state.sheetMode === "collapsed") sheet.classList.add("collapsed");
    if (state.sheetMode === "expanded") sheet.classList.add("expanded");
  }

  function renderPractice() {
    byId("practice-title").textContent = state.practiceTitle;
    const items = state.practiceItems;
    const idx = state.practiceIndex;
    const item = items[idx];
    if (!item) return;

    // Horizontal tabs
    const tabsEl = byId("practice-tabs");
    tabsEl.innerHTML = "";
    items.forEach((it, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "q-tab";
      btn.textContent = `Câu ${i + 1}`;
      if (it.userKey) {
        btn.classList.add(it.userKey === it.correctKey ? "correct" : "wrong");
      }
      if (i === idx) btn.classList.add("active");
      btn.addEventListener("click", () => {
        state.practiceIndex = i;
        renderPractice();
      });
      tabsEl.appendChild(btn);
    });
    const activeTab = tabsEl.querySelector(".q-tab.active");
    if (activeTab) {
      activeTab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }

    // Question text
    const showOrig = item.q.id !== idx + 1;
    byId("practice-question-text").textContent = showOrig
      ? `Câu ${idx + 1} (gốc #${item.q.id}): ${item.q.question}`
      : `Câu ${idx + 1}: ${item.q.question}`;

    // Images
    renderImages(byId("practice-images"), item.q.images);

    // Options
    const optsEl = byId("practice-options");
    optsEl.innerHTML = "";
    const answered = item.userKey !== null;
    const isReview = state.practiceMode === "review";

    item.options.forEach((opt, oi) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-card";

      let radioIcon = "";
      if (answered || isReview) {
        if (opt.key === item.correctKey) {
          btn.classList.add("state-correct");
          radioIcon = "✓";
        } else if (opt.key === item.userKey) {
          btn.classList.add("state-wrong-picked");
          radioIcon = "✕";
        }
      }

      btn.innerHTML = `
        <span class="option-radio">${radioIcon}</span>
        <span class="option-label-text">${oi + 1}. ${opt.text}</span>
      `;

      if (!isReview) {
        btn.addEventListener("click", () => {
          item.userKey = opt.key;
          const isOk = opt.key === item.correctKey;
          store.progress[item.q.id] = {
            status: isOk ? "correct" : "wrong",
            pickedKey: opt.key,
          };
          if (state.practiceSectionId && store.sessions[state.practiceSectionId]) {
            store.sessions[state.practiceSectionId].answers[item.q.id] = opt.key;
          }
          saveStore();
          renderPractice();
        });
      }
      optsEl.appendChild(btn);
    });

    // Answer hint banner
    const hintEl = byId("practice-hint");
    if (answered) {
      const isOk = item.userKey === item.correctKey;
      const correctPos = item.options.findIndex((o) => o.key === item.correctKey) + 1;
      hintEl.className = `answer-hint ${isOk ? "ok" : "bad"}`;
      hintEl.textContent = isOk
        ? `Chính xác! Đáp án đúng là lựa chọn ${correctPos}.`
        : `Chưa đúng. Đáp án đúng là lựa chọn ${correctPos}.`;
    } else if (isReview) {
      const correctPos = item.options.findIndex((o) => o.key === item.correctKey) + 1;
      hintEl.className = "answer-hint bad";
      hintEl.textContent = `Bạn chưa trả lời câu này. Đáp án đúng là lựa chọn ${correctPos}.`;
    } else {
      hintEl.className = "answer-hint hidden";
    }

    // Bottom sheet 6-column grid
    const gridEl = byId("practice-grid");
    gridEl.innerHTML = "";
    items.forEach((it, i) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "q-tile";
      tile.textContent = i + 1;
      if (it.userKey) {
        tile.classList.add(it.userKey === it.correctKey ? "correct" : "wrong");
      }
      if (i === idx) tile.classList.add("current");
      if (isReview && state.examFlags[i]) tile.classList.add("flagged");
      tile.addEventListener("click", () => {
        state.practiceIndex = i;
        if (state.sheetMode === "expanded") {
          state.sheetMode = "default";
          updateSheetClass();
        }
        renderPractice();
        byId("practice-scroll").scrollTop = 0;
        window.scrollTo(0, 0);
      });
      gridEl.appendChild(tile);
    });
  }

  // ==================== EXAM MODE (Screenshot 3) ====================
  function startExam() {
    stopExamTimer();
    store.examCount = (store.examCount || 0) + 1;
    saveStore();
    state.examNumber = store.examCount;

    const pool = store.shuffleQ ? shuffleArray(ALL_QUESTIONS) : ALL_QUESTIONS.slice();
    const picked = pool.slice(0, Math.min(EXAM_SIZE, pool.length));
    state.examItems = picked.map((q) => ({
      q,
      options: buildShuffledOptions(q, store.shuffleA, null),
      correctKey: q.answer,
      userKey: null,
    }));
    state.examIndex = 0;
    state.examFlags = {};
    state.examSecondsLeft = EXAM_DURATION_SEC;
    state.examStartedAt = Date.now();

    renderExam();
    switchView("exam");
    startExamTimer();
  }

  function startExamTimer() {
    stopExamTimer();
    const timerEl = byId("exam-timer");
    const tick = () => {
      timerEl.textContent = formatMMSS(state.examSecondsLeft);
      timerEl.classList.toggle("urgent", state.examSecondsLeft <= 120);
    };
    tick();
    state.examTimerId = setInterval(() => {
      state.examSecondsLeft--;
      tick();
      if (state.examSecondsLeft <= 0) {
        submitExam(true);
      }
    }, 1000);
  }

  function stopExamTimer() {
    if (state.examTimerId) {
      clearInterval(state.examTimerId);
      state.examTimerId = null;
    }
  }

  function renderExam() {
    const items = state.examItems;
    const idx = state.examIndex;
    const item = items[idx];
    if (!item) return;

    byId("exam-counter").textContent = `${idx + 1}/${items.length}`;

    // Mini grid
    const miniGrid = byId("exam-mini-grid");
    miniGrid.innerHTML = "";
    items.forEach((it, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini-tile";
      btn.textContent = i + 1;
      if (it.userKey) {
        btn.classList.add(it.userKey === it.correctKey ? "correct" : "wrong");
      }
      if (i === idx) btn.classList.add("current");
      if (state.examFlags[i]) btn.classList.add("flagged");
      btn.addEventListener("click", () => {
        state.examIndex = i;
        renderExam();
        window.scrollTo(0, 0);
      });
      miniGrid.appendChild(btn);
    });

    // Flag icon state
    byId("exam-flag").classList.toggle("active", !!state.examFlags[idx]);

    // Question text
    byId("exam-question-text").textContent = `Câu ${idx + 1}: ${item.q.question}`;

    // Images
    renderImages(byId("exam-images"), item.q.images);

    // Options (auto-grade immediately on selection)
    const optsEl = byId("exam-options");
    optsEl.innerHTML = "";
    const answered = item.userKey !== null;
    item.options.forEach((opt, oi) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-card";

      let radioIcon = "";
      if (answered) {
        if (opt.key === item.correctKey) {
          btn.classList.add("state-correct");
          radioIcon = "✓";
        } else if (opt.key === item.userKey) {
          btn.classList.add("state-wrong-picked");
          radioIcon = "✕";
        }
      }

      btn.innerHTML = `
        <span class="option-radio">${radioIcon}</span>
        <span class="option-label-text">${oi + 1}. ${opt.text}</span>
      `;
      btn.addEventListener("click", () => {
        if (item.userKey !== null) return;
        item.userKey = opt.key;
        store.progress[item.q.id] = {
          status: opt.key === item.correctKey ? "correct" : "wrong",
          pickedKey: opt.key,
        };
        saveStore();
        renderExam();
      });
      optsEl.appendChild(btn);
    });

    // Answer hint banner
    const hintEl = byId("exam-hint");
    if (answered) {
      const isOk = item.userKey === item.correctKey;
      const correctPos = item.options.findIndex((o) => o.key === item.correctKey) + 1;
      hintEl.className = `answer-hint ${isOk ? "ok" : "bad"}`;
      hintEl.textContent = isOk
        ? `Chính xác! Đáp án đúng là lựa chọn ${correctPos}.`
        : `Chưa đúng. Đáp án đúng là lựa chọn ${correctPos}.`;
    } else {
      hintEl.className = "answer-hint hidden";
    }
  }

  function submitExam(auto = false) {
    const unanswered = state.examItems.filter((it) => !it.userKey).length;
    if (!auto && unanswered > 0) {
      const ok = confirm(`Bạn còn ${unanswered} câu chưa trả lời. Bạn vẫn muốn nộp bài?`);
      if (!ok) return;
    }
    stopExamTimer();

    state.resultTimeLeft = Math.max(0, state.examSecondsLeft);
    state.resultTimeUsed = Math.max(0, EXAM_DURATION_SEC - state.resultTimeLeft);
    state.resultFilter = "all";

    // Update global progress
    state.examItems.forEach((it) => {
      if (it.userKey) {
        store.progress[it.q.id] = {
          status: it.userKey === it.correctKey ? "correct" : "wrong",
          pickedKey: it.userKey,
        };
      }
    });
    saveStore();

    renderResult();
    switchView("result");
  }

  // ==================== RESULT VIEW (Screenshot 2) ====================
  function renderResult() {
    const items = state.examItems;
    const total = items.length;
    const correct = items.filter((it) => it.userKey && it.userKey === it.correctKey).length;
    const wrong = items.filter((it) => it.userKey && it.userKey !== it.correctKey).length;
    const unanswered = total - correct - wrong;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const pass = correct >= Math.min(EXAM_PASS_SCORE, total);

    byId("result-title").textContent = `Thi thử - Đề ${state.examNumber}`;

    const card = byId("result-card");
    card.classList.toggle("pass", pass);
    card.classList.toggle("fail", !pass);
    byId("result-badge").textContent = pass ? "✓" : "✕";
    byId("result-status-text").textContent = pass
      ? "Chúc mừng! Bạn đã ĐẠT"
      : "Rất tiếc! Bạn CHƯA ĐẠT";
    byId("result-score").textContent = `${correct}/${total}`;
    byId("result-pass-note").textContent = `Điểm đạt là ${EXAM_PASS_SCORE}/${total} câu`;
    byId("result-percent").textContent = `${pct}%`;

    const circ = 2 * Math.PI * 42;
    const ringFg = byId("ring-fg");
    ringFg.style.strokeDasharray = `${circ}`;
    ringFg.style.strokeDashoffset = `${circ * (1 - pct / 100)}`;

    byId("result-time-used").textContent = formatMMSS(state.resultTimeUsed);
    byId("result-time-left").textContent = formatMMSS(state.resultTimeLeft);

    byId("cnt-all").textContent = total;
    byId("cnt-correct").textContent = correct;
    byId("cnt-wrong").textContent = wrong;
    byId("cnt-unanswered").textContent = unanswered;

    document.querySelectorAll(".filter-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.filter === state.resultFilter);
    });

    const grid = byId("result-grid");
    grid.innerHTML = "";
    items.forEach((it, i) => {
      const status = !it.userKey
        ? "unanswered"
        : it.userKey === it.correctKey
        ? "correct"
        : "wrong";
      if (state.resultFilter !== "all" && state.resultFilter !== status) return;

      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "q-tile";
      if (status === "correct") tile.classList.add("correct");
      if (status === "wrong") tile.classList.add("wrong");
      if (state.examFlags[i]) tile.classList.add("flagged");
      tile.textContent = i + 1;
      tile.addEventListener("click", () => startReviewFromExam(i));
      grid.appendChild(tile);
    });
  }

  // ==================== EVENTS ====================
  byId("btn-start-exam").addEventListener("click", startExam);

  byId("toggle-shuffle-q").addEventListener("change", (e) => {
    store.shuffleQ = e.target.checked;
    saveStore();
  });

  byId("toggle-shuffle-a").addEventListener("change", (e) => {
    store.shuffleA = e.target.checked;
    saveStore();
  });

  byId("search-input").addEventListener("input", (e) => handleSearch(e.target.value));
  byId("search-clear").addEventListener("click", () => {
    byId("search-input").value = "";
    handleSearch("");
  });

  byId("btn-reset-all").addEventListener("click", () => {
    if (!confirm("Xóa toàn bộ lịch sử làm bài và tiến độ ôn tập?")) return;
    store.progress = {};
    store.sessions = {};
    saveStore();
    renderHome();
  });

  // Practice controls
  byId("practice-back").addEventListener("click", () => {
    if (state.practiceMode === "review") {
      renderResult();
      switchView("result");
    } else {
      renderHome();
      switchView("home");
    }
  });

  byId("practice-reset").addEventListener("click", () => {
    const label = store.shuffleQ || store.shuffleA ? "làm lại và xáo trộn lại đề" : "làm lại từ đầu";
    if (!confirm(`Bạn muốn ${label} cho phần này?`)) return;
    const rawQs = state.practiceItems.map((it) => it.q);
    startPractice(state.practiceSectionId, state.practiceTitle, rawQs, true, 0);
  });

  byId("sheet-toggle").addEventListener("click", () => {
    const order = ["default", "expanded", "collapsed"];
    const next = order[(order.indexOf(state.sheetMode) + 1) % order.length];
    state.sheetMode = next;
    updateSheetClass();
  });

  // Exam controls
  byId("exam-back").addEventListener("click", () => {
    stopExamTimer();
    renderHome();
    switchView("home");
  });

  byId("exam-prev").addEventListener("click", () => {
    if (state.examIndex > 0) {
      state.examIndex--;
      renderExam();
      window.scrollTo(0, 0);
    }
  });

  byId("exam-next").addEventListener("click", () => {
    if (state.examIndex < state.examItems.length - 1) {
      state.examIndex++;
      renderExam();
      window.scrollTo(0, 0);
    }
  });

  byId("exam-flag").addEventListener("click", () => {
    const i = state.examIndex;
    state.examFlags[i] = !state.examFlags[i];
    renderExam();
  });

  byId("exam-toggle-grid").addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Result controls
  byId("result-back").addEventListener("click", () => {
    renderHome();
    switchView("home");
  });

  byId("result-retry").addEventListener("click", startExam);

  document.querySelectorAll(".filter-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.resultFilter = btn.dataset.filter;
      renderResult();
    });
  });

  // Image lightbox
  byId("img-modal").addEventListener("click", closeImageModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeImageModal();
  });

  // Init
  renderHome();
})();
