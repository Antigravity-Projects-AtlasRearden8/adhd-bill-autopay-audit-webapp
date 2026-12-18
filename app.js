(() => {
  const STORAGE_KEY = "adhd_bill_audit_v1";

  let state = {
    bills: [],
    cards: []
  };
  let activeFilter = "all";

  // DOM Elements
  const billsContainer = document.getElementById("bills-container");
  const cardsContainer = document.getElementById("cards-container");
  const emptyState = document.getElementById("empty-state");
  const expiryAlertBanner = document.getElementById("expiry-alert-banner");
  const expiryAlertText = document.getElementById("expiry-alert-text");

  const statAction = document.getElementById("stat-action");
  const statCards = document.getElementById("stat-cards");
  const statAutopay = document.getElementById("stat-autopay");
  const statTotal = document.getElementById("stat-total");

  const cardFormSection = document.getElementById("card-form-section");
  const billFormSection = document.getElementById("bill-form-section");
  const billCardSelect = document.getElementById("bill-card");

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.bills) && Array.isArray(parsed.cards)) {
          state = parsed;
        }
      }
    } catch (err) {
      console.error("Failed to load saved state:", err);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function daysUntilDue(dueDay) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let target = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, 28));
    // Handle months with 29-31 days safely
    const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    target = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, daysInThisMonth));

    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
    if (diffDays < -5) {
      // Next month's cycle
      const nextMonthDays = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
      const nextTarget = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(dueDay, nextMonthDays));
      return Math.round((nextTarget - today) / (1000 * 60 * 60 * 24));
    }
    return diffDays;
  }

  function getCardExpiryStatus(expiryStr) {
    const match = /^(\d{2})\/(\d{2})$/.exec((expiryStr || "").trim());
    if (!match) return { status: "unknown", label: "Invalid expiry" };
    const month = parseInt(match[1], 10);
    const year = 2000 + parseInt(match[2], 10);
    if (month < 1 || month > 12) return { status: "unknown", label: "Invalid month" };

    const now = new Date();
    // Card expires at the end of its expiry month
    const expiryEnd = new Date(year, month, 0, 23, 59, 59);
    const diffDays = Math.ceil((expiryEnd - now) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return { status: "expired", label: "Expired" };
    if (diffDays <= 60) return { status: "expiring", label: `Expires in ${diffDays}d` };
    return { status: "ok", label: "Active" };
  }

  function evaluateBill(bill) {
    const daysLeft = daysUntilDue(bill.dueDay);
    const card = state.cards.find((c) => c.id === bill.cardId) || null;
    const cardStatus = card ? getCardExpiryStatus(card.expiry) : null;
    const cardExpiring = cardStatus && (cardStatus.status === "expired" || cardStatus.status === "expiring");

    let needsAction = false;
    let urgency = "ok";
    let statusText = "On track";

    if (bill.mode === "manual") {
      if (bill.paidThisCycle) {
        statusText = "Paid this cycle";
        urgency = "paid";
      } else if (daysLeft < 0) {
        needsAction = true;
        urgency = "urgent";
        statusText = `Overdue by ${Math.abs(daysLeft)}d`;
      } else if (daysLeft === 0) {
        needsAction = true;
        urgency = "urgent";
        statusText = "Due today";
      } else if (daysLeft <= bill.bufferDays) {
        needsAction = true;
        urgency = "warning";
        statusText = `Pay soon (${daysLeft}d left)`;
      } else {
        statusText = `Due in ${daysLeft}d`;
      }
    } else {
      if (cardExpiring) {
        needsAction = true;
        urgency = "warning";
        statusText = "Autopay at risk (card expiring)";
      } else {
        statusText = `Autopay (due in ${daysLeft}d)`;
      }
    }

    return { daysLeft, card, cardStatus, cardExpiring, needsAction, urgency, statusText };
  }

  function renderCardOptions() {
    billCardSelect.innerHTML = '<option value="">None / Bank ACH</option>';
    state.cards.forEach((card) => {
      const opt = document.createElement("option");
      opt.value = card.id;
      opt.textContent = `${card.name} (•••• ${card.last4}, exp ${card.expiry})`;
      billCardSelect.appendChild(opt);
    });
  }

  function renderCards() {
    cardsContainer.innerHTML = "";
    if (state.cards.length === 0) {
      cardsContainer.innerHTML = '<p class="muted">No cards added yet. Add a card to track autopay expiry risks.</p>';
      return;
    }

    state.cards.forEach((card) => {
      const exp = getCardExpiryStatus(card.expiry);
      const isExpiring = exp.status === "expired" || exp.status === "expiring";
      const chip = document.createElement("div");
      chip.className = `card-chip ${isExpiring ? "expiring" : ""}`;
      chip.innerHTML = `
        <div>
          <strong>${escapeHtml(card.name)}</strong> (•••• ${escapeHtml(card.last4)})
          <div class="muted">Exp ${escapeHtml(card.expiry)} &middot; ${escapeHtml(exp.label)}</div>
        </div>
        <button class="btn-danger-text" data-delete-card="${card.id}" type="button" title="Remove card">Remove</button>
      `;
      cardsContainer.appendChild(chip);
    });
  }

  function renderBills() {
    billsContainer.innerHTML = "";

    let actionCount = 0;
    let autopayCount = 0;
    let monthlyTotal = 0;
    const atRiskAutopay = [];

    const evaluated = state.bills.map((bill) => {
      const info = evaluateBill(bill);
      if (info.needsAction) actionCount += 1;
      if (bill.mode === "autopay") autopayCount += 1;
      if (bill.frequency === "monthly") monthlyTotal += Number(bill.amount) || 0;
      else if (bill.frequency === "quarterly") monthlyTotal += (Number(bill.amount) || 0) / 3;
      else if (bill.frequency === "annual") monthlyTotal += (Number(bill.amount) || 0) / 12;

      if (bill.mode === "autopay" && info.cardExpiring) {
        atRiskAutopay.push(bill.name);
      }
      return { bill, info };
    });

    const expiringCardCount = state.cards.filter((c) => {
      const s = getCardExpiryStatus(c.expiry).status;
      return s === "expired" || s === "expiring";
    }).length;

    statAction.textContent = String(actionCount);
    statCards.textContent = String(expiringCardCount);
    statAutopay.textContent = String(autopayCount);
    statTotal.textContent = `$${monthlyTotal.toFixed(0)}`;

    if (atRiskAutopay.length > 0) {
      expiryAlertBanner.classList.remove("hidden");
      expiryAlertText.textContent = `Update your card for: ${atRiskAutopay.join(", ")}.`;
    } else {
      expiryAlertBanner.classList.add("hidden");
    }

    const filtered = evaluated.filter(({ bill, info }) => {
      if (activeFilter === "action") return info.needsAction;
      if (activeFilter === "manual") return bill.mode === "manual";
      if (activeFilter === "autopay") return bill.mode === "autopay";
      if (activeFilter === "expiring") return info.cardExpiring;
      return true;
    });

    if (filtered.length === 0) {
      emptyState.classList.remove("hidden");
      return;
    }
    emptyState.classList.add("hidden");

    filtered.forEach(({ bill, info }) => {
      const cardEl = document.createElement("article");
      cardEl.className = `bill-card status-${info.urgency}`;

      const modeBadge = bill.mode === "autopay"
        ? '<span class="badge badge-autopay">Autopay</span>'
        : '<span class="badge badge-manual">Manual</span>';

      let statusBadge = "";
      if (info.urgency === "urgent") statusBadge = `<span class="badge badge-urgent">${escapeHtml(info.statusText)}</span>`;
      else if (info.urgency === "warning") statusBadge = `<span class="badge badge-warning">${escapeHtml(info.statusText)}</span>`;
      else if (info.urgency === "paid") statusBadge = `<span class="badge badge-paid">Paid</span>`;

      const cardLine = info.card
        ? `Card: ${escapeHtml(info.card.name)} (•••• ${escapeHtml(info.card.last4)}, exp ${escapeHtml(info.card.expiry)})`
        : "Payment: Bank ACH / Unlinked";

      const actionBtn = bill.mode === "manual"
        ? `<button class="btn ${bill.paidThisCycle ? "btn-outline" : "btn-primary"}" data-toggle-paid="${bill.id}" type="button">
             ${bill.paidThisCycle ? "Undo Paid" : "Mark Paid"}
           </button>`
        : `<span class="muted">Auto-handled</span>`;

      cardEl.innerHTML = `
        <div class="bill-top">
          <h3 class="bill-title">${escapeHtml(bill.name)}</h3>
          <span class="bill-amount">$${Number(bill.amount).toFixed(2)}</span>
        </div>
        <div class="badges">
          ${modeBadge}
          ${statusBadge}
        </div>
        <div class="bill-meta">
          <span>Due day: ${bill.dueDay} (${escapeHtml(bill.frequency)}) &middot; Buffer: ${bill.bufferDays}d</span>
          <span>${cardLine}</span>
          <span>Status: ${escapeHtml(info.statusText)}</span>
        </div>
        <div class="bill-actions">
          ${actionBtn}
          <button class="btn-danger-text" data-delete-bill="${bill.id}" type="button">Delete</button>
        </div>
      `;
      billsContainer.appendChild(cardEl);
    });
  }

  function renderAll() {
    renderCardOptions();
    renderCards();
    renderBills();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Event Listeners
  document.getElementById("btn-toggle-card-form").addEventListener("click", () => {
    cardFormSection.classList.toggle("hidden");
    billFormSection.classList.add("hidden");
  });

  document.getElementById("btn-toggle-bill-form").addEventListener("click", () => {
    billFormSection.classList.toggle("hidden");
    cardFormSection.classList.add("hidden");
  });

  document.getElementById("btn-cancel-card").addEventListener("click", () => {
    cardFormSection.classList.add("hidden");
  });

  document.getElementById("btn-cancel-bill").addEventListener("click", () => {
    billFormSection.classList.add("hidden");
  });

  document.getElementById("card-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const card = {
      id: `card_${Date.now()}`,
      name: document.getElementById("card-name").value.trim(),
      last4: document.getElementById("card-last4").value.trim(),
      expiry: document.getElementById("card-expiry").value.trim()
    };
    state.cards.push(card);
    saveState();
    renderAll();
    e.target.reset();
    cardFormSection.classList.add("hidden");
  });

  document.getElementById("bill-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const bill = {
      id: `bill_${Date.now()}`,
      name: document.getElementById("bill-name").value.trim(),
      amount: parseFloat(document.getElementById("bill-amount").value) || 0,
      dueDay: parseInt(document.getElementById("bill-due-day").value, 10) || 1,
      frequency: document.getElementById("bill-frequency").value,
      mode: document.getElementById("bill-mode").value,
      bufferDays: parseInt(document.getElementById("bill-buffer").value, 10) || 5,
      cardId: document.getElementById("bill-card").value || "",
      paidThisCycle: false
    };
    state.bills.push(bill);
    saveState();
    renderAll();
    e.target.reset();
    billFormSection.classList.add("hidden");
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeFilter = btn.dataset.filter;
      renderBills();
    });
  });

  billsContainer.addEventListener("click", (e) => {
    const paidId = e.target.dataset.togglePaid;
    if (paidId) {
      const bill = state.bills.find((b) => b.id === paidId);
      if (bill) {
        bill.paidThisCycle = !bill.paidThisCycle;
        saveState();
        renderBills();
      }
      return;
    }

    const delId = e.target.dataset.deleteBill;
    if (delId) {
      state.bills = state.bills.filter((b) => b.id !== delId);
      saveState();
      renderBills();
    }
  });

  cardsContainer.addEventListener("click", (e) => {
    const delCardId = e.target.dataset.deleteCard;
    if (delCardId) {
      state.cards = state.cards.filter((c) => c.id !== delCardId);
      state.bills.forEach((b) => {
        if (b.cardId === delCardId) b.cardId = "";
      });
      saveState();
      renderAll();
    }
  });

  document.getElementById("btn-reset-cycle").addEventListener("click", () => {
    state.bills.forEach((b) => {
      b.paidThisCycle = false;
    });
    saveState();
    renderBills();
  });

  document.getElementById("btn-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "adhd-bill-audit-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("input-import").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.bills) || !Array.isArray(parsed.cards)) {
          alert("Invalid backup file: expected 'bills' and 'cards' arrays.");
          return;
        }
        state = parsed;
        saveState();
        renderAll();
      } catch (err) {
        alert("Could not parse JSON file.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("btn-load-demo").addEventListener("click", () => {
    const now = new Date();
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const expSoon = `${String(nextMonth.getMonth() + 1).padStart(2, "0")}/${String(nextMonth.getFullYear()).slice(-2)}`;
    const expLater = `11/${String(now.getFullYear() + 2).slice(-2)}`;
    const soonDay = Math.min(28, now.getDate() + 3);

    state = {
      cards: [
        { id: "c1", name: "Main Checking Debit", last4: "4821", expiry: expSoon },
        { id: "c2", name: "Cashback Visa", last4: "9014", expiry: expLater }
      ],
      bills: [
        { id: "b1", name: "Water & Sewer", amount: 68.50, dueDay: soonDay, frequency: "quarterly", mode: "manual", bufferDays: 5, cardId: "", paidThisCycle: false },
        { id: "b2", name: "Electric Utility", amount: 142.00, dueDay: 18, frequency: "monthly", mode: "autopay", bufferDays: 3, cardId: "c1", paidThisCycle: false },
        { id: "b3", name: "Fiber Internet", amount: 75.00, dueDay: 22, frequency: "monthly", mode: "autopay", bufferDays: 3, cardId: "c2", paidThisCycle: false },
        { id: "b4", name: "Trash & Recycling", amount: 32.00, dueDay: Math.max(1, now.getDate() - 1), frequency: "monthly", mode: "manual", bufferDays: 5, cardId: "", paidThisCycle: false }
      ]
    };
    saveState();
    renderAll();
  });

  loadState();
  renderAll();
})();
