(function () {
  "use strict";

  var EDGE_FUNCTION_URL =
    "https://uhjstvlhlkcewmquhrnj.supabase.co/functions/v1/wasla-ai-assistant";
  var SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVoanN0dmxobGtjZXdtcXVocm5qIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzNzU3MDUsImV4cCI6MjExMDk1MTcwNX0.XpTZ-mxoY89WDcQ4dYzubev65hcxFOJ67iK7ikoVNuA";

  var PROFILE_KEY = "wasla_ai_profile_v1";
  var HISTORY_KEY = "wasla_ai_history_v1";

  var state = {
    busy: false,
    history: [],
    profile: { major: "", level: "", interests: "", goal: "" },
    focusOppId: "",
    focusOpp: null,
  };

  var els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderMarkdown(raw) {
    var safe = escapeHtml(raw);
    var lines = safe.split(/\r?\n/);
    var html = [];
    var inUl = false;
    var inOl = false;

    function closeLists() {
      if (inUl) {
        html.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        html.push("</ol>");
        inOl = false;
      }
    }

    function inlineFormat(line) {
      return line
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(
          /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g,
          '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
        );
    }

    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (!trimmed) {
        closeLists();
        continue;
      }

      if (/^([-*_]){3,}$/.test(trimmed)) {
        closeLists();
        html.push("<hr />");
        continue;
      }

      var hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (hMatch) {
        closeLists();
        html.push("<h4>" + inlineFormat(hMatch[1]) + "</h4>");
        continue;
      }

      var ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) {
          html.push("</ol>");
          inOl = false;
        }
        if (!inUl) {
          html.push("<ul>");
          inUl = true;
        }
        html.push("<li>" + inlineFormat(ulMatch[1]) + "</li>");
        continue;
      }

      var olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (olMatch) {
        if (inUl) {
          html.push("</ul>");
          inUl = false;
        }
        if (!inOl) {
          html.push("<ol>");
          inOl = true;
        }
        html.push("<li>" + inlineFormat(olMatch[1]) + "</li>");
        continue;
      }

      closeLists();
      html.push("<p>" + inlineFormat(trimmed) + "</p>");
    }

    closeLists();
    return html.join("");
  }

  function loadState() {
    try {
      var p = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
      if (p && typeof p === "object") {
        state.profile = {
          major: String(p.major || ""),
          level: String(p.level || ""),
          interests: String(p.interests || ""),
          goal: String(p.goal || ""),
        };
      }
    } catch (e) {}

    try {
      var h = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      if (Array.isArray(h)) {
        state.history = h.slice(-30);
      }
    } catch (e) {}
  }

  function saveProfile(showToast) {
    state.profile = {
      major: els.profMajor.value.trim(),
      level: els.profLevel.value.trim(),
      interests: els.profInterests.value.trim(),
      goal: els.profGoal.value.trim(),
    };
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
    } catch (e) {}

    if (showToast && els.profileSaveStatus) {
      els.profileSaveStatus.textContent = "تم حفظ ملفك الدراسي ✓";
      clearTimeout(saveProfile._t);
      saveProfile._t = setTimeout(function () {
        els.profileSaveStatus.textContent = "";
      }, 2200);
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(-30)));
    } catch (e) {}
  }

  function scrollToBottom() {
    if (!els.messagesWrap) return;
    requestAnimationFrame(function () {
      els.messagesWrap.scrollTop = els.messagesWrap.scrollHeight;
    });
  }

  function toggleWelcome() {
    if (!els.welcomeScreen) return;
    if (state.history.length > 0) {
      els.welcomeScreen.classList.add("hidden");
    } else {
      els.welcomeScreen.classList.remove("hidden");
    }
  }

  function buildRecommendedCards(recommended) {
    if (!Array.isArray(recommended) || !recommended.length) return null;
    var grid = document.createElement("div");
    grid.className = "ai-rec-grid";

    recommended.forEach(function (opp) {
      var card = document.createElement("div");
      card.className = "ai-rec-card";

      var rawHref =
        opp.link && /^https?:\/\//i.test(opp.link)
          ? opp.link
          : opp.categoryUrl || "index.html";
      if (rawHref.indexOf("/?") === 0) {
        rawHref = "index.html" + rawHref.slice(1);
      } else if (rawHref === "/") {
        rawHref = "index.html";
      }
      var safeHref =
        /^https?:\/\//i.test(rawHref) || /^index\.html(\?.*)?$/i.test(rawHref)
          ? rawHref
          : "index.html";
      var external = /^https?:\/\//i.test(safeHref);

      card.innerHTML =
        '<div class="ai-rec-top">' +
        '<span class="ai-rec-badge">' + escapeHtml(opp.typeLabel || "فرصة") + "</span>" +
        '<span class="ai-rec-deadline"><i class="far fa-clock"></i> ' +
        escapeHtml(opp.deadline || "مفتوح") +
        "</span>" +
        "</div>" +
        '<div class="ai-rec-title">' + escapeHtml(opp.name) + "</div>" +
        '<div class="ai-rec-org"><i class="fas fa-building"></i> ' +
        escapeHtml(opp.organization || "منصة وصلة") +
        "</div>" +
        '<a class="ai-rec-link" href="' +
        escapeHtml(safeHref) +
        '"' +
        (external ? ' target="_blank" rel="noopener noreferrer"' : "") +
        '><span>' +
        (external ? "التقديم / التفاصيل" : "استعرض في وصلة") +
        '</span><i class="fas fa-arrow-left"></i></a>';

      grid.appendChild(card);
    });

    return grid;
  }

  function appendMessageDOM(msg, opts) {
    opts = opts || {};
    var row = document.createElement("div");
    row.className = "ai-msg-row " + (msg.role === "user" ? "user" : "assistant");
    if (opts.isError) row.classList.add("is-error");

    var avatar = document.createElement("div");
    avatar.className = "ai-msg-avatar";
    avatar.innerHTML =
      msg.role === "user" ? '<i class="fas fa-user"></i>' : '<i class="fas fa-robot"></i>';

    var content = document.createElement("div");
    content.className = "ai-msg-content";

    var bubble = document.createElement("div");
    bubble.className = "ai-bubble";

    if (opts.loading) {
      bubble.innerHTML =
        '<div class="ai-typing" aria-label="جاري الكتابة"><span></span><span></span><span></span></div>';
    } else if (msg.role === "user") {
      bubble.textContent = msg.content;
    } else {
      bubble.innerHTML = renderMarkdown(msg.content);
    }

    content.appendChild(bubble);

    if (msg.role !== "user" && !opts.loading) {
      var recGrid = buildRecommendedCards(msg.recommended);
      if (recGrid) content.appendChild(recGrid);

      if (!opts.isError) {
        var meta = document.createElement("div");
        meta.className = "ai-msg-meta";
        var copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "ai-copy-btn";
        copyBtn.innerHTML = '<i class="far fa-copy"></i><span>نسخ الرد</span>';
        copyBtn.addEventListener("click", function () {
          navigator.clipboard &&
            navigator.clipboard.writeText(msg.content).then(function () {
              copyBtn.innerHTML = '<i class="fas fa-check"></i><span>تم النسخ</span>';
              setTimeout(function () {
                copyBtn.innerHTML = '<i class="far fa-copy"></i><span>نسخ الرد</span>';
              }, 1600);
            });
        });
        meta.appendChild(copyBtn);
        content.appendChild(meta);
      }
    }

    row.appendChild(avatar);
    row.appendChild(content);
    els.messagesContainer.appendChild(row);
    scrollToBottom();
    return row;
  }

  function renderAllMessages() {
    els.messagesContainer.innerHTML = "";
    toggleWelcome();
    state.history.forEach(function (msg) {
      appendMessageDOM(msg);
    });
  }

  function autoResizeInput() {
    var el = els.chatInput;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 150) + "px";
  }

  function setBusy(busy) {
    state.busy = busy;
    if (els.sendBtn) {
      els.sendBtn.disabled = busy;
      els.sendBtn.innerHTML = busy
        ? '<i class="fas fa-spinner fa-spin"></i>'
        : '<i class="fas fa-paper-plane"></i>';
    }
    if (els.recommendFromProfileBtn) {
      els.recommendFromProfileBtn.disabled = busy;
    }
  }

  function closeMobileSidebar() {
    if (els.aiSidebar) els.aiSidebar.classList.remove("open");
    if (els.sidebarBackdrop) els.sidebarBackdrop.classList.remove("open");
  }

  function openMobileSidebar() {
    if (els.aiSidebar) els.aiSidebar.classList.add("open");
    if (els.sidebarBackdrop) els.sidebarBackdrop.classList.add("open");
  }

  function renderFocusBanner() {
    if (!els.focusOppBanner) return;
    if (!state.focusOppId) {
      els.focusOppBanner.classList.add("hidden");
      return;
    }
    var opp = state.focusOpp;
    if (els.focusOppTitle) {
      els.focusOppTitle.textContent = (opp && (opp.name || opp.title)) || "الفرصة المحددة";
    }
    if (els.focusOppMeta) {
      var metaParts = [];
      if (opp && opp.typeLabel) metaParts.push(opp.typeLabel);
      if (opp && opp.country) metaParts.push(opp.country);
      if (opp && opp.deadline) metaParts.push("آخر موعد: " + opp.deadline);
      els.focusOppMeta.textContent = metaParts.join("  •  ");
    }
    if (els.focusOppLink) {
      els.focusOppLink.href = "index.html?id=" + encodeURIComponent(state.focusOppId);
    }
    els.focusOppBanner.classList.remove("hidden");
  }

  function lookupLocalOpportunity(oppId) {
    try {
      var cards = JSON.parse(localStorage.getItem("luxen_general_cards") || "[]");
      var found = cards.find(function (c) {
        return c && String(c.id) === String(oppId);
      });
      if (!found) return null;
      return {
        id: String(found.id),
        name: found.name || "",
        typeLabel: found.type || "",
        country: found.country || "",
        deadline: found.noDeadline || found.noDates ? "غير محدد" : found.deadline || (found.openNow ? "مفتوح الآن" : "غير محدد"),
      };
    } catch (e) {
      return null;
    }
  }

  async function sendMessage(text) {
    var clean = String(text || "").trim();
    if (!clean || state.busy) return;

    closeMobileSidebar();
    saveProfile(false);

    var userMsg = { role: "user", content: clean };
    state.history.push(userMsg);
    saveHistory();
    toggleWelcome();
    appendMessageDOM(userMsg);

    els.chatInput.value = "";
    autoResizeInput();

    setBusy(true);
    var loadingRow = appendMessageDOM({ role: "assistant", content: "" }, { loading: true });

    try {
      var payloadMessages = state.history.slice(-14).map(function (m) {
        return { role: m.role, content: m.content };
      });

      var res = await fetch(EDGE_FUNCTION_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: "Bearer " + SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          messages: payloadMessages,
          profile: state.profile,
          focusOppId: state.focusOppId || undefined,
        }),
      });

      var data = await res.json().catch(function () {
        return null;
      });

      loadingRow.remove();

      if (data && data.focusedOpportunity && state.focusOppId) {
        state.focusOpp = data.focusedOpportunity;
        renderFocusBanner();
      }

      if (!res.ok || !data || !data.reply) {
        var errText =
          (data && data.error) ||
          "تعذر الاتصال بالمساعد الذكي حالياً. تأكد من اتصالك بالإنترنت وحاول مجدداً.";
        appendMessageDOM({ role: "assistant", content: errText }, { isError: true });
      } else {
        var botMsg = {
          role: "assistant",
          content: data.reply,
          recommended: Array.isArray(data.recommended) ? data.recommended : [],
        };
        state.history.push(botMsg);
        saveHistory();
        appendMessageDOM(botMsg);
      }
    } catch (err) {
      loadingRow.remove();
      appendMessageDOM(
        {
          role: "assistant",
          content: "حدث خطأ في الاتصال بالشبكة. يرجى المحاولة مرة أخرى بعد لحظات.",
        },
        { isError: true },
      );
    } finally {
      setBusy(false);
      els.chatInput.focus();
    }
  }

  function init() {
    els.aiSidebar = $("aiSidebar");
    els.sidebarBackdrop = $("sidebarBackdrop");
    els.openSidebarBtn = $("openSidebarBtn");
    els.closeSidebarBtn = $("closeSidebarBtn");
    els.newChatBtn = $("newChatBtn");
    els.profileForm = $("profileForm");
    els.profMajor = $("profMajor");
    els.profLevel = $("profLevel");
    els.profInterests = $("profInterests");
    els.profGoal = $("profGoal");
    els.profileSaveStatus = $("profileSaveStatus");
    els.recommendFromProfileBtn = $("recommendFromProfileBtn");
    els.welcomeScreen = $("welcomeScreen");
    els.messagesWrap = $("messagesWrap");
    els.messagesContainer = $("messagesContainer");
    els.chatForm = $("chatForm");
    els.chatInput = $("chatInput");
    els.sendBtn = $("sendBtn");
    els.focusOppBanner = $("focusOppBanner");
    els.focusOppTitle = $("focusOppTitle");
    els.focusOppMeta = $("focusOppMeta");
    els.focusOppLink = $("focusOppLink");
    els.clearFocusBtn = $("clearFocusBtn");

    loadState();

    els.profMajor.value = state.profile.major;
    els.profLevel.value = state.profile.level;
    els.profInterests.value = state.profile.interests;
    els.profGoal.value = state.profile.goal;

    renderAllMessages();

    // Auto-save profile fields
    [els.profMajor, els.profLevel, els.profInterests, els.profGoal].forEach(function (field) {
      field.addEventListener("change", function () {
        saveProfile(true);
      });
    });

    // Recommend from profile button
    els.profileForm.addEventListener("submit", function (e) {
      e.preventDefault();
      saveProfile(true);
      var parts = [];
      if (state.profile.major) parts.push("تخصصي: " + state.profile.major);
      if (state.profile.level) parts.push("مرحلتي: " + state.profile.level);
      if (state.profile.interests) parts.push("اهتماماتي: " + state.profile.interests);
      if (state.profile.goal) parts.push("أبحث عن: " + state.profile.goal);

      var prompt = parts.length
        ? "رشّح لي أفضل الفرص المناسبة لي بناءً على بياناتي (" +
          parts.join("، ") +
          ")، واشرح لي أهم شروط التقديم عليها."
        : "رشّح لي أفضل الفرص المتاحة حالياً على منصة وصلة، واشرح لي أهم شروط التقديم عليها.";
      sendMessage(prompt);
    });

    // Chat form submit
    els.chatForm.addEventListener("submit", function (e) {
      e.preventDefault();
      sendMessage(els.chatInput.value);
    });

    els.chatInput.addEventListener("input", autoResizeInput);
    els.chatInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage(els.chatInput.value);
      }
    });

    // Quick chips & starter cards
    document.querySelectorAll("[data-prompt]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var prompt = btn.getAttribute("data-prompt");
        if (prompt) sendMessage(prompt);
      });
    });

    // New chat
    els.newChatBtn.addEventListener("click", function () {
      if (state.busy) return;
      state.history = [];
      saveHistory();
      renderAllMessages();
      els.chatInput.focus();
    });

    // Mobile drawer
    if (els.openSidebarBtn) els.openSidebarBtn.addEventListener("click", openMobileSidebar);
    if (els.closeSidebarBtn) els.closeSidebarBtn.addEventListener("click", closeMobileSidebar);
    if (els.sidebarBackdrop) els.sidebarBackdrop.addEventListener("click", closeMobileSidebar);

    // Focused opportunity quick chips & clear button
    document.querySelectorAll("[data-focus-prompt]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var prompt = btn.getAttribute("data-focus-prompt");
        if (prompt) sendMessage(prompt);
      });
    });

    if (els.clearFocusBtn) {
      els.clearFocusBtn.addEventListener("click", function () {
        state.focusOppId = "";
        state.focusOpp = null;
        renderFocusBanner();
      });
    }

    // Optional ?oppId= or ?q= URL parameter
    try {
      var params = new URLSearchParams(window.location.search);
      var oppId = params.get("oppId");
      var q = params.get("q");
      if (oppId && oppId.trim()) {
        state.focusOppId = oppId.trim();
        state.focusOpp = lookupLocalOpportunity(state.focusOppId);
        renderFocusBanner();
        var oppName = state.focusOpp && state.focusOpp.name ? "«" + state.focusOpp.name + "»" : "هذه الفرصة";
        sendMessage(
          "اشرح لي تفاصيل وشروط التقديم على فرصة " +
            oppName +
            "، وإيه الأوراق المطلوبة والخطوات اللي أعملها عشان أقدّم عليها صح؟",
        );
      } else if (q && q.trim()) {
        sendMessage(q.trim());
      }
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", init);
})();
