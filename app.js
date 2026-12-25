(() => {
  const LEGACY_KEY = "dashboard-iqbal:tasks";
  const STATUSES = ["todo", "progress", "done"];
  const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG;
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  // ---------- State ----------
  let tasks = [];
  let transactions = [];
  let user = null;
  let loading = true;
  let channel = null;
  let page = localStorage.getItem("dashboard-iqbal:page") || "todo";
  let query = "";
  let activeTab = "todo";
  let editingId = null;
  let editingTxId = null;
  let txType = "expense";
  let selectedMonth = todayStr().slice(0, 7); // YYYY-MM

  const fromRow = (r) => ({
    id: r.id,
    title: r.title,
    note: r.note || "",
    due: r.due,
    status: r.status,
    createdAt: Date.parse(r.created_at),
    doneAt: r.done_at ? Date.parse(r.done_at) : null,
  });

  const fromTxRow = (r) => ({
    id: r.id,
    type: r.type,
    amount: Number(r.amount),
    note: r.note || "",
    date: r.tx_date,
    createdAt: Date.parse(r.created_at),
  });

  async function fetchAll() {
    const [tRes, txRes] = await Promise.all([
      sb.from("tasks").select("*").order("created_at", { ascending: false }),
      sb.from("transactions").select("*").order("tx_date", { ascending: false }).order("created_at", { ascending: false }),
    ]);
    loading = false;
    if (tRes.error) { console.error(tRes.error); toast("Gagal memuat task: " + tRes.error.message); }
    else tasks = tRes.data.map(fromRow);

    if (txRes.error) { console.error(txRes.error); }
    else transactions = txRes.data.map(fromTxRow);

    render();
    renderFinance();
  }

  let refetchTimer;
  const refetchSoon = () => { clearTimeout(refetchTimer); refetchTimer = setTimeout(fetchAll, 300); };

  function subscribe() {
    if (channel) sb.removeChannel(channel);
    channel = sb
      .channel("sync-" + user.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `user_id=eq.${user.id}` }, refetchSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions", filter: `user_id=eq.${user.id}` }, refetchSoon)
      .subscribe();
  }

  // Pindahin task lama yang tersimpan lokal (versi sebelum sinkron) ke database
  async function migrateLegacy() {
    let old = [];
    try { old = JSON.parse(localStorage.getItem(LEGACY_KEY)) || []; } catch {}
    if (!old.length) return;
    const rows = old.map((t) => ({
      title: String(t.title).slice(0, 120),
      note: t.note || "",
      due: t.due || null,
      status: STATUSES.includes(t.status) ? t.status : "todo",
      created_at: new Date(t.createdAt || Date.now()).toISOString(),
      done_at: t.doneAt ? new Date(t.doneAt).toISOString() : null,
    }));
    const { error } = await sb.from("tasks").insert(rows);
    if (!error) { localStorage.removeItem(LEGACY_KEY); toast(`${rows.length} task lama dipindahkan`); }
  }

  // ---------- Helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const ICON = {
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
  };

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function dueInfo(due, status) {
    if (!due) return null;
    const d = new Date(due + "T00:00:00");
    const t = new Date(todayStr() + "T00:00:00");
    const diff = Math.round((d - t) / 86400000);
    const label = d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: d.getFullYear() !== t.getFullYear() ? "numeric" : undefined });
    if (status === "done") return { label, cls: "" };
    if (diff < 0) return { label: `${label} · Terlambat`, cls: "late" };
    if (diff === 0) return { label: "Hari ini", cls: "soon" };
    if (diff === 1) return { label: "Besok", cls: "soon" };
    return { label, cls: "" };
  }

  // ---------- Header ----------
  function renderHeader() {
    const h = new Date().getHours();
    const sapa = h < 11 ? "Selamat pagi" : h < 15 ? "Selamat siang" : h < 18 ? "Selamat sore" : "Selamat malam";
    $("#greeting").textContent = `${sapa}, Iqbal`;
    $("#today").textContent = new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }

  // ---------- Render ----------
  function render() {
    const counts = { todo: 0, progress: 0, done: 0 };
    tasks.forEach((t) => counts[t.status]++);
    const total = tasks.length;
    const pct = total ? Math.round((counts.done / total) * 100) : 0;

    $("#countTodo").textContent = counts.todo;
    $("#countProgress").textContent = counts.progress;
    $("#countDone").textContent = counts.done;
    $("#pctValue").textContent = pct;
    $("#pctBar").style.width = pct + "%";
    $("#pctText").textContent = `${counts.done} dari ${total} task selesai`;
    $$("[data-count]").forEach((el) => (el.textContent = counts[el.dataset.count]));

    const q = query.trim().toLowerCase();
    const visible = tasks.filter((t) => !q || t.title.toLowerCase().includes(q) || (t.note || "").toLowerCase().includes(q));

    STATUSES.forEach((status) => {
      const list = $(`[data-list="${status}"]`);
      const items = visible
        .filter((t) => t.status === status)
        .sort((a, b) => {
          if (status === "done") return (b.doneAt || 0) - (a.doneAt || 0);
          if (a.due && b.due) return a.due.localeCompare(b.due);
          if (a.due) return -1;
          if (b.due) return 1;
          return b.createdAt - a.createdAt;
        });

      list.innerHTML = items.length
        ? items.map(taskHTML).join("")
        : `<div class="empty">${loading ? "Memuat..." : q ? "Tidak ada task yang cocok" : emptyText(status)}</div>`;
    });

    $$(".column").forEach((c) => c.classList.toggle("show", c.dataset.col === activeTab));
    $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === activeTab));
  }

  function emptyText(status) {
    return { todo: "Belum ada task. Yuk tambahin!", progress: "Belum ada yang dikerjakan", done: "Belum ada yang selesai" }[status];
  }

  function taskHTML(t) {
    const due = dueInfo(t.due, t.status);
    let actions = "";
    if (t.status === "todo") actions = `<button class="mini-btn go" data-act="progress">Mulai</button><button class="mini-btn ok" data-act="done">Selesai</button>`;
    else if (t.status === "progress") actions = `<button class="mini-btn" data-act="todo">Tunda</button><button class="mini-btn ok" data-act="done">Selesai</button>`;
    else actions = `<button class="mini-btn" data-act="todo">Buka lagi</button>`;

    return `
      <div class="task" data-id="${t.id}" data-status="${t.status}">
        <button class="check" data-act="toggle" title="${t.status === "done" ? "Tandai belum selesai" : "Tandai selesai"}">${ICON.check}</button>
        <div class="task-body">
          <div class="task-title">${esc(t.title)}</div>
          ${t.note ? `<div class="task-note">${esc(t.note)}</div>` : ""}
          <div class="task-meta">
            ${due ? `<span class="chip ${due.cls}">${ICON.cal}${esc(due.label)}</span>` : ""}
            <div class="task-actions">${actions}</div>
          </div>
        </div>
        <button class="icon-btn task-edit" data-act="edit" title="Edit">${ICON.edit}</button>
      </div>`;
  }

  // ---------- Actions ----------
  async function setStatus(id, status) {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    const prev = { status: t.status, doneAt: t.doneAt };
    t.status = status;
    t.doneAt = status === "done" ? Date.now() : null;
    render();
    const msg = { todo: "Dipindah ke To Do", progress: "Mulai dikerjakan 💪", done: "Task selesai 🎉" }[status];
    toast(msg);
    const { error } = await sb
      .from("tasks")
      .update({ status, done_at: t.doneAt ? new Date(t.doneAt).toISOString() : null })
      .eq("id", id);
    if (error) { Object.assign(t, prev); render(); toast("Gagal menyimpan, coba lagi"); }
  }

  $("#board").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const id = btn.closest(".task").dataset.id;
    const t = tasks.find((x) => x.id === id);
    const act = btn.dataset.act;
    if (act === "edit") return openModal(t);
    if (act === "toggle") return setStatus(id, t.status === "done" ? "todo" : "done");
    setStatus(id, act);
  });

  // Tabs (mobile)
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (!b) return;
    activeTab = b.dataset.tab;
    render();
  });

  // Search (desktop + mobile, synced)
  const searchInputs = [$("#searchInput"), $("#searchInputMobile")];
  searchInputs.forEach((inp) =>
    inp.addEventListener("input", () => {
      query = inp.value;
      searchInputs.forEach((o) => o !== inp && (o.value = query));
      if (page === "finance") renderFinance();
      else render();
    })
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      e.preventDefault();
      $("#searchInput").focus();
    }
    if (e.key === "Escape") {
      if (!modal.hidden) closeModal();
      if (!$("#txModal").hidden) closeTxModal();
    }
  });

  // Clear done
  $("#clearDoneBtn").addEventListener("click", async () => {
    const n = tasks.filter((t) => t.status === "done").length;
    if (!n) return toast("Belum ada task selesai");
    if (!confirm(`Hapus ${n} task yang sudah selesai?`)) return;
    const { error } = await sb.from("tasks").delete().eq("status", "done");
    if (error) return toast("Gagal menghapus");
    tasks = tasks.filter((t) => t.status !== "done");
    render();
    toast(`${n} task dihapus`);
  });

  // ---------- Modal ----------
  const modal = $("#modal");
  const form = $("#taskForm");

  function openModal(task = null) {
    editingId = task ? task.id : null;
    $("#modalTitle").textContent = task ? "Edit Task" : "Tambah Task";
    $("#fTitle").value = task ? task.title : "";
    $("#fNote").value = task ? task.note || "" : "";
    $("#fDue").value = task ? task.due || "" : "";
    $("#fStatus").value = task ? task.status : (window.matchMedia("(max-width: 860px)").matches ? activeTab : "todo");
    $("#deleteBtn").hidden = !task;
    modal.hidden = false;
    setTimeout(() => $("#fTitle").focus(), 50);
  }
  function closeModal() { modal.hidden = true; editingId = null; }

  $("#addBtn").addEventListener("click", () => (page === "finance" ? openTxModal() : openModal()));
  $("#fabBtn").addEventListener("click", () => (page === "finance" ? openTxModal() : openModal()));
  $("#closeModal").addEventListener("click", closeModal);
  $("#cancelBtn").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("#fTitle").value.trim();
    if (!title) return;
    const data = {
      title,
      note: $("#fNote").value.trim(),
      due: $("#fDue").value || null,
      status: $("#fStatus").value,
    };
    const submitBtn = form.querySelector('[type="submit"]');
    submitBtn.disabled = true;

    let error;
    if (editingId) {
      const t = tasks.find((x) => x.id === editingId);
      let doneAt = t.doneAt;
      if (data.status === "done" && t.status !== "done") doneAt = Date.now();
      if (data.status !== "done") doneAt = null;
      ({ error } = await sb
        .from("tasks")
        .update({ ...data, done_at: doneAt ? new Date(doneAt).toISOString() : null })
        .eq("id", editingId));
      if (!error) { Object.assign(t, data, { doneAt }); toast("Task diperbarui"); }
    } else {
      let row;
      ({ data: row, error } = await sb
        .from("tasks")
        .insert({ ...data, done_at: data.status === "done" ? new Date().toISOString() : null })
        .select()
        .single());
      if (!error) { tasks.push(fromRow(row)); toast("Task ditambahkan"); }
    }
    submitBtn.disabled = false;
    if (error) { console.error(error); return toast("Gagal menyimpan: " + error.message); }
    activeTab = data.status;
    closeModal();
    render();
  });

  $("#deleteBtn").addEventListener("click", async () => {
    if (!editingId || !confirm("Hapus task ini?")) return;
    const id = editingId;
    const { error } = await sb.from("tasks").delete().eq("id", id);
    if (error) return toast("Gagal menghapus");
    tasks = tasks.filter((t) => t.id !== id);
    closeModal();
    render();
    toast("Task dihapus");
  });

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 1800);
  }

  // ---------- PWA: install & service worker ----------
  let deferredPrompt = null;
  const installBtns = [$("#installBtnSide"), $("#installBtnMobile")];
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtns.forEach((b) => (b.hidden = false));
  });
  installBtns.forEach((b) =>
    b.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtns.forEach((x) => (x.hidden = true));
    })
  );
  window.addEventListener("appinstalled", () => toast("Aplikasi terpasang ✅"));

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }

  // ---------- Page Switch ----------
  function setPage(p) {
    page = p === "finance" ? "finance" : "todo";
    localStorage.setItem("dashboard-iqbal:page", page);
    $("#pageTodo").hidden = page !== "todo";
    $("#pageFinance").hidden = page !== "finance";
    $("#addBtnLabel").textContent = page === "finance" ? "Catat Transaksi" : "Tambah Task";
    $$("[data-page]").forEach((el) => el.classList.toggle("active", el.dataset.page === page));
    if (page === "finance") renderFinance();
    else render();
  }
  $$("[data-page]").forEach((el) => el.addEventListener("click", () => setPage(el.dataset.page)));

  // ---------- Finance ----------
  const rp = (n) => (n < 0 ? "-Rp " : "Rp ") + Math.abs(Math.round(n)).toLocaleString("id-ID");
  const TX_ICON = {
    expense: '<svg viewBox="0 0 24 24"><path d="M7 17L17 7M17 7H8M17 7v9"/></svg>',
    income: '<svg viewBox="0 0 24 24"><path d="M17 7L7 17M7 17h9M7 17V8"/></svg>',
  };

  function renderFinance() {
    const today = todayStr();
    const curMonth = today.slice(0, 7);
    const q = query.trim().toLowerCase();
    const matchQ = (tx) => !q || (tx.note || "").toLowerCase().includes(q) || String(tx.amount).includes(q);

    // Hari ini (otomatis reset saat tanggal berubah)
    const todayTxs = transactions.filter((t) => t.date === today && matchQ(t));
    let tOut = 0, tIn = 0;
    transactions.filter((t) => t.date === today).forEach((t) => (t.type === "expense" ? (tOut += t.amount) : (tIn += t.amount)));

    $("#finTodayOut").textContent = rp(tOut);
    $("#finTodayIn").textContent = rp(tIn);
    const tCount = transactions.filter((t) => t.date === today).length;
    $("#finTodayCount").textContent = `${tCount} transaksi hari ini`;
    $("#finTodayBadge").textContent = todayTxs.length;
    $("#finTodayDateLabel").textContent = new Date(today + "T00:00:00").toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short" });

    $("#finTodayList").innerHTML = todayTxs.length
      ? todayTxs.map(txHTML).join("")
      : `<div class="empty">${q ? "Tidak ada transaksi yang cocok" : "Belum ada transaksi hari ini"}</div>`;

    // Ringkasan bulan berjalan di kartu atas
    let cmIn = 0, cmOut = 0;
    transactions.filter((t) => t.date.startsWith(curMonth)).forEach((t) => (t.type === "income" ? (cmIn += t.amount) : (cmOut += t.amount)));
    $("#finMonthNet").textContent = rp(cmIn - cmOut);
    $("#finMonthRatio").textContent = `Masuk ${rp(cmIn)} · Keluar ${rp(cmOut)}`;

    // Panel Rekap Bulanan (bisa ganti bulan)
    const [y, m] = selectedMonth.split("-").map(Number);
    $("#finMonthLabel").textContent = new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
    const monthTxs = transactions.filter((t) => t.date.startsWith(selectedMonth) && matchQ(t));
    let mIn = 0, mOut = 0;
    const byDay = {};
    monthTxs.forEach((t) => {
      if (t.type === "income") mIn += t.amount;
      else mOut += t.amount;
      if (!byDay[t.date]) byDay[t.date] = { in: 0, out: 0 };
      if (t.type === "income") byDay[t.date].in += t.amount;
      else byDay[t.date].out += t.amount;
    });

    $("#recapIn").textContent = rp(mIn);
    $("#recapOut").textContent = rp(mOut);
    const netEl = $("#recapNet");
    netEl.textContent = rp(mIn - mOut);
    netEl.className = mIn - mOut >= 0 ? "text-green" : "text-orange";
    const totalFlow = mIn + mOut;
    $("#recapBar").style.width = (totalFlow ? Math.round((mOut / totalFlow) * 100) : 0) + "%";

    const days = Object.keys(byDay).sort((a, b) => b.localeCompare(a));
    $("#finMonthDays").innerHTML = days.length
      ? days
          .map((d) => {
            const label = new Date(d + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
            const { in: din, out: dout } = byDay[d];
            return `<div class="day-row">
              <span class="day-date">${d === today ? "Hari ini" : label}</span>
              <div class="day-nums">
                ${din ? `<span class="text-green">+${rp(din)}</span>` : ""}
                ${dout ? `<span class="text-orange">-${rp(dout)}</span>` : ""}
              </div>
            </div>`;
          })
          .join("")
      : `<div class="empty">Belum ada catatan di bulan ini</div>`;
  }

  function txHTML(t) {
    const label = t.note || (t.type === "income" ? "Pemasukan" : "Pengeluaran");
    const time = new Date(t.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    return `
      <div class="tx" data-tx="${t.id}">
        <div class="tx-icon ${t.type}">${TX_ICON[t.type]}</div>
        <div class="tx-body">
          <div class="tx-title">${esc(label)}</div>
          <div class="tx-sub">${t.type === "income" ? "Pemasukan" : "Pengeluaran"} · ${time}</div>
        </div>
        <div class="tx-amount ${t.type}">${t.type === "income" ? "+" : "-"}${rp(t.amount)}</div>
      </div>`;
  }

  function shiftMonth(delta) {
    const [y, m] = selectedMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    selectedMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    renderFinance();
  }
  $("#prevMonthBtn").addEventListener("click", () => shiftMonth(-1));
  $("#nextMonthBtn").addEventListener("click", () => shiftMonth(1));

  // Modal Transaksi
  const txModal = $("#txModal");
  const txForm = $("#txForm");

  function setTxType(type) {
    txType = type;
    $$(".type-btn", txModal).forEach((b) => b.classList.toggle("active", b.dataset.type === type));
  }
  $("#txTypeSwitch").addEventListener("click", (e) => {
    const b = e.target.closest(".type-btn");
    if (b) setTxType(b.dataset.type);
  });
  $("#txAmount").addEventListener("input", (e) => {
    const digits = e.target.value.replace(/\D/g, "");
    e.target.value = digits ? Number(digits).toLocaleString("id-ID") : "";
  });

  function openTxModal(tx = null) {
    editingTxId = tx ? tx.id : null;
    $("#txModalTitle").textContent = tx ? "Edit Transaksi" : "Catat Transaksi";
    setTxType(tx ? tx.type : "expense");
    $("#txAmount").value = tx ? tx.amount.toLocaleString("id-ID") : "";
    $("#txNote").value = tx ? tx.note : "";
    $("#txDate").value = tx ? tx.date : todayStr();
    $("#txDeleteBtn").hidden = !tx;
    txModal.hidden = false;
    setTimeout(() => $("#txAmount").focus(), 50);
  }
  function closeTxModal() { txModal.hidden = true; editingTxId = null; }

  $("#finTodayList").addEventListener("click", (e) => {
    const row = e.target.closest("[data-tx]");
    if (!row) return;
    const tx = transactions.find((x) => x.id === row.dataset.tx);
    if (tx) openTxModal(tx);
  });

  $("#closeTxModal").addEventListener("click", closeTxModal);
  $("#txCancelBtn").addEventListener("click", closeTxModal);
  txModal.addEventListener("click", (e) => { if (e.target === txModal) closeTxModal(); });

  txForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = Number($("#txAmount").value.replace(/\D/g, ""));
    if (!amount || amount <= 0) return toast("Masukkan nominal yang valid");
    const payload = {
      type: txType,
      amount,
      note: $("#txNote").value.trim(),
      tx_date: $("#txDate").value || todayStr(),
    };
    const btn = txForm.querySelector('[type="submit"]');
    btn.disabled = true;
    let error;
    if (editingTxId) {
      ({ error } = await sb.from("transactions").update(payload).eq("id", editingTxId));
      if (!error) {
        const tx = transactions.find((x) => x.id === editingTxId);
        if (tx) Object.assign(tx, { type: payload.type, amount: payload.amount, note: payload.note, date: payload.tx_date });
        toast("Transaksi diperbarui");
      }
    } else {
      let row;
      ({ data: row, error } = await sb.from("transactions").insert(payload).select().single());
      if (!error) { transactions.unshift(fromTxRow(row)); toast("Transaksi dicatat"); }
    }
    btn.disabled = false;
    if (error) { console.error(error); return toast("Gagal menyimpan: " + error.message); }
    selectedMonth = payload.tx_date.slice(0, 7);
    closeTxModal();
    renderFinance();
  });

  $("#txDeleteBtn").addEventListener("click", async () => {
    if (!editingTxId || !confirm("Hapus transaksi ini?")) return;
    const id = editingTxId;
    const { error } = await sb.from("transactions").delete().eq("id", id);
    if (error) return toast("Gagal menghapus");
    transactions = transactions.filter((t) => t.id !== id);
    closeTxModal();
    renderFinance();
    toast("Transaksi dihapus");
  });

  // ---------- Auth ----------
  let authMode = "login";
  function setAuthMode(mode) {
    authMode = mode;
    const login = mode === "login";
    $("#authTitle").textContent = login ? "Masuk ke Dashboard" : "Buat Akun";
    $("#authSubmit").textContent = login ? "Masuk" : "Daftar";
    $("#authSwitchText").textContent = login ? "Belum punya akun?" : "Sudah punya akun?";
    $("#authSwitch").textContent = login ? "Daftar" : "Masuk";
    $("#aPass").autocomplete = login ? "current-password" : "new-password";
    authMessage("");
  }
  function authMessage(msg, ok = false) {
    const el = $("#authMsg");
    el.hidden = !msg;
    el.textContent = msg;
    el.classList.toggle("ok", ok);
  }
  const AUTH_ERRORS = {
    "Invalid login credentials": "Email atau password salah.",
    "Email not confirmed": "Email belum dikonfirmasi. Cek inbox kamu.",
    "User already registered": "Email ini sudah terdaftar, silakan masuk.",
  };

  $("#authSwitch").addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login"));

  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#aEmail").value.trim();
    const password = $("#aPass").value;
    const btn = $("#authSubmit");
    btn.disabled = true;
    authMessage("");
    const { data, error } =
      authMode === "login"
        ? await sb.auth.signInWithPassword({ email, password })
        : await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    btn.disabled = false;
    if (error) return authMessage(AUTH_ERRORS[error.message] || error.message);
    if (authMode === "signup" && !data.session) {
      setAuthMode("login");
      authMessage("Akun dibuat! Cek email kamu untuk konfirmasi, lalu masuk.", true);
    }
  });

  $$(".logout-btn").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("Keluar dari akun?")) return;
      await sb.auth.signOut();
    })
  );

  function showScreen(name) {
    $("#splash").hidden = true;
    $("#auth").hidden = name !== "auth";
    $("#app").hidden = name !== "app";
    $("#fabBtn").hidden = name !== "app";
  }

  async function handleSession(session) {
    const newUser = session ? session.user : null;
    if (newUser && user && newUser.id === user.id) return; // token refresh, abaikan
    user = newUser;
    if (!user) {
      if (channel) { sb.removeChannel(channel); channel = null; }
      tasks = [];
      transactions = [];
      showScreen("auth");
      return;
    }
    $("#userEmail").textContent = user.email;
    $("#userAvatar").textContent = (user.email || "I")[0].toUpperCase();
    showScreen("app");
    setPage(page);
    loading = true;
    render();
    await migrateLegacy();
    await fetchAll();
    subscribe();
  }

  sb.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => handleSession(session), 0);
  });

  // Refresh saat aplikasi dibuka lagi dari background
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && user) fetchAll();
  });
  window.addEventListener("online", () => user && fetchAll());

  // ---------- Init ----------
  let lastDay = todayStr();
  renderHeader();
  render();
  setInterval(() => {
    renderHeader();
    if (todayStr() !== lastDay) {
      lastDay = todayStr();
      render();
      if (page === "finance") renderFinance();
    }
  }, 60000);
})();
