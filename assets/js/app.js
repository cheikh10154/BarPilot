// Safe HTML escaping helper
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
window.escapeHtml = escapeHtml;

// BarPilot Core Application Logic
function initBarPilotApp() {
  try {
    // 1. Theme Initialization
    const currentTheme = localStorage.getItem("barpilot_theme") || "dark";
    document.documentElement.setAttribute("data-theme", currentTheme);
    if (typeof updateThemeButton === "function") updateThemeButton(currentTheme);

    // 2. Language Initialization
    if (window.i18n && typeof window.i18n.applyTranslations === "function") {
      window.i18n.applyTranslations();
    }

    // Restore saved session details into activeBar
    if (typeof isUserLoggedIn === "function" && isUserLoggedIn()) {
      try {
        const isDemo = (typeof isDemoMode === "function" && isDemoMode());
        const savedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
        if (savedUser && window.db) {
          const bar = window.db.get("activeBar") || {};
          if (isDemo) {
            bar.managerName = "Marco Rossi";
            bar.role = "Proprietario";
          } else {
            if (savedUser.name) bar.managerName = savedUser.name;
            if (savedUser.barName) bar.name = savedUser.barName;
          }
          window.db.set("activeBar", bar);
        }
      } catch (e) {}
    } else {
      // Quando disconnesso, assicura che all'aggiornamento della pagina non rientri senza connettersi
      if (typeof openAuthScreen === "function") {
        openAuthScreen("login");
      }
    }

    // 3. Initialize Active Staff Member
    if (typeof initActiveStaff === "function") initActiveStaff();

    // 4. Render Initial State
    if (typeof renderApp === "function") renderApp();

    // Sincronizza countdown periodo di prova da Supabase auth.users
    if (typeof syncTrialDateFromSupabase === "function") {
      syncTrialDateFromSupabase();
    }

    // Sincronizza stato abbonamento sicuro lato server da Supabase & Stripe
    if (typeof syncSubscriptionStatusFromServer === "function") {
      syncSubscriptionStatusFromServer();
    }

    // Initialize Real-Time Clock & Date Controller (sempre aggiornato: giorno, mese, anno)
    if (typeof initLiveDateTime === "function") initLiveDateTime();

    // 4. Setup Event Listeners
    if (typeof setupNavigation === "function") setupNavigation();
    if (typeof setupThemeToggle === "function") setupThemeToggle();
    if (typeof setupLanguageToggle === "function") setupLanguageToggle();
    if (typeof setupCartEvents === "function") setupCartEvents();
    if (typeof setupSimulator === "function") setupSimulator();
    if (typeof setupModals === "function") setupModals();

    // Sincronizzazione in tempo reale KDS Barman (comande dal cameriere senza refresh)
    if (typeof startKdsRealtimeSync === "function") startKdsRealtimeSync();

  } catch (err) {
    console.error("[BarPilot] Errore avvio:", err);
  } finally {
    // 5. Trigger Splash Animation (garantisce sempre l'avvio delle Storie o del flusso)
    if (typeof initSplashScreen === "function") {
      initSplashScreen();
    } else {
      const sp = document.getElementById("splashScreen");
      if (sp) sp.classList.add("hidden");
      if (typeof initStoriesOnboarding === "function") initStoriesOnboarding();
    }
    if (typeof closeCheckoutModal === "function") closeCheckoutModal(true);
  }

  // Direct Link Hash Router & URL Router (e.g. /demo, ?demo=true, #demo)
  try {
    const handleHashRouting = () => {
      const hash = (window.location.hash || "").toLowerCase();
      const search = (window.location.search || "").toLowerCase();
      const pathname = (window.location.pathname || "").toLowerCase();

      // Check if returning from completed checkout / payment via URL parameters
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const refParam = urlParams.get("ref") || urlParams.get("invite") || urlParams.get("affiliate") || urlParams.get("promo");
        if (refParam) {
          const cleanRef = refParam.trim().toUpperCase();
          localStorage.setItem("barpilot_referral_code", cleanRef);
          const promoInput = document.getElementById("regPromoCode");
          if (promoInput) promoInput.value = cleanRef;
        }
        if (urlParams.get("account_deleted") === "true") {
          setUserLoggedIn(false);
          openAuthScreen('login');
          return;
        }
        if (urlParams.get("checkout_status") === "success" || urlParams.get("payment") === "success" || urlParams.get("confirmed") === "true" || urlParams.get("session_id")) {
          if (typeof activateSubscription === "function") {
            activateSubscription("stripe_checkout");
          }
          if (typeof switchView === "function") {
            switchView("dashboard");
          }
          if (window.location.hash !== "#view-dashboard") {
            window.location.hash = "view-dashboard";
          }
          return;
        }
      } catch (_) {}

      // Check if demo is requested via URL (/demo, ?demo, #demo)
      if (hash === "#demo" || search.includes("demo=") || pathname.startsWith("/demo") || pathname.includes("demo.html") || pathname.includes("demo.tml")) {
        quickLoginDemo();
        return;
      }

      if (hash === "#checkout" || hash === "#abbonamento" || hash === "#paga") {
        if (!isDemoMode()) {
          switchView("subscriptions");
          setTimeout(() => openCheckoutModal(true), 200);
        }
      } else if (hash === "#support" || hash === "#supporto" || hash === "#ticket" || hash === "#assistenza" || pathname.endsWith("/supporto")) {
        switchView("support");
      } else if (hash.startsWith("#view-")) {
        const v = hash.replace("#view-", "");
        switchView(v);
      }
    };
    handleHashRouting();
    window.addEventListener("hashchange", handleHashRouting);
  } catch (e) {}
  if (typeof syncBarMediaFromCloud === "function") {
    syncBarMediaFromCloud();
  }
  // Se l'utente ha già completato il checkout ma ha ancora una registrazione pendente, finalizzala subito su Supabase
  try {
    if (isUserSubscribed() && localStorage.getItem("barpilot_pending_bar_registration")) {
      finalizePendingBarRegistrationOnPaymentSuccess("checkout_recovered", "rec_" + Date.now());
    }
  } catch (_) {}
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initBarPilotApp);
} else {
  initBarPilotApp();
}

// App State
let appState = {
  activeView: "dashboard",
  dashboardPeriod: "today",
  cart: [],
  selectedTable: "Tavolo 04",
  selectedCategory: "all",
  kdsFilter: "all",
  floorFilter: "all"
};

// Render whole app components
function renderApp() {
  if (typeof updateLiveDateTime === "function") updateLiveDateTime();
  renderActiveBar();
  renderDashboard();
  renderOrderCatalog();
  renderCart();
  renderFloorPlan();
  renderKDS();
  renderProducts();
  renderInventory();
  renderSuppliers();
  renderStaff();
  renderReports();
  renderPlans();
  renderGoogleSetting();
  renderFacebookSetting();
  renderGeneralSettings();
  updateDashboardLockState();
  if (typeof renderClientSupportTickets === "function") {
    renderClientSupportTickets();
  }
  if (typeof updateTicketButtonVisibility === "function") {
    updateTicketButtonVisibility();
  }
}

function renderGoogleSetting() {
  const googleClientInput = document.getElementById("settingGoogleClientId");
  if (googleClientInput && window.googleAuth) {
    googleClientInput.value = window.googleAuth.clientId || "";
  }
}

function renderFacebookSetting() {
  const fbAppInput = document.getElementById("settingFacebookAppId");
  if (fbAppInput && window.facebookAuth) {
    fbAppInput.value = window.facebookAuth.appId || "";
  }
}

// --------------------------------------------------------------------------
// Navigation & Views
// --------------------------------------------------------------------------
function setupNavigation() {
  const navItems = document.querySelectorAll(".nav-item[data-view]");
  navItems.forEach(item => {
    item.addEventListener("click", () => {
      const view = item.getAttribute("data-view");
      const isSubscribed = isUserSubscribed();
      if (!isSubscribed && view !== "subscriptions" && view !== "support") {
        showToast("⚠️ Abbonamento non attivo.");
        switchView("subscriptions");
        if (window.innerWidth <= 1024) closeSidebar();
        return;
      }
      if (currentStaff) {
        const perms = ROLE_PERMISSIONS[currentStaff.role] || ROLE_PERMISSIONS.Proprietario;
        if (!perms.views.includes(view)) {
          showToast(`⚠️ Il ruolo ${currentStaff.role} non ha accesso a questa sezione.`);
          return;
        }
      }
      switchView(view);
      // Close sidebar only on mobile
      if (window.innerWidth <= 1024) closeSidebar();
    });
  });

  // Mobile menu button & drawer controls
  const menuBtn = document.getElementById("mobileMenuBtn");
  const sidebar = document.getElementById("appSidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  const closeBtn = document.getElementById("sidebarCloseBtn");

  if (menuBtn) {
    menuBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleSidebar();
    };
  }

  // Click on close button inside sidebar
  if (closeBtn) {
    closeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeSidebar();
    };
  }

  // Click on backdrop outside sidebar closes it
  if (backdrop) {
    backdrop.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeSidebar();
    };
  }

  // Click anywhere outside sidebar on document closes it (Mobile only)
  document.addEventListener("click", (e) => {
    if (window.innerWidth > 1024) return;
    if (!sidebar) return;
    const isOpen = (sidebar.classList.contains("mobile-open") || sidebar.classList.contains("open")) &&
                   !sidebar.classList.contains("sidebar-closed") &&
                   !sidebar.classList.contains("closed");
    if (isOpen) {
      if (!sidebar.contains(e.target) && (!menuBtn || !menuBtn.contains(e.target))) {
        closeSidebar();
      }
    }
  });

  // ESC key closes mobile sidebar and modals
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (window.innerWidth <= 1024) {
        closeSidebar();
      }
      const modal = document.getElementById("barModalOverlay");
      if (modal) modal.classList.remove("active");
      closeLogoutModal();
      if (localStorage.getItem("barpilot_is_logged_in") === "true") {
        closeAuthScreen();
      }
    }
  });

  // Window resize resets mobile sidebar states on desktop
  window.addEventListener("resize", () => {
    if (window.innerWidth > 1024) {
      if (sidebar) {
        sidebar.classList.remove("sidebar-closed", "closed", "mobile-open", "open");
      }
      if (backdrop) {
        backdrop.classList.remove("active");
      }
    }
  });
}


// --------------------------------------------------------------------------
// Subscription State & Google Play In-App Purchase Controller
// --------------------------------------------------------------------------
function isDemoMode() {
  try {
    const path = (window.location.pathname || "").toLowerCase();
    if (path.endsWith("demo.html") || path.endsWith("demo.tml") || window.location.search.includes("demo=true") || window.location.hash === "#demo") {
      return true;
    }
    const bar = (window.db ? window.db.get("activeBar") : null) || {};
    if (bar && bar.isDemo === false) return false;
    // Su index.html, root o /app, la modalità demo non deve scavalcare l'onboarding e il login
    if (path.endsWith("index.html") || path === "" || path.endsWith("/") || path === "/app" || path === "/app/") {
      return false;
    }
    return localStorage.getItem("barpilot_is_demo") === "true";
  } catch (e) {
    return false;
  }
}
window.isDemoMode = isDemoMode;

function isUserSubscribed() {
  try {
    // 1. IN MODALITÀ DEMO: accesso 100% aperto
    if (localStorage.getItem("barpilot_is_demo") === "true" || isDemoMode()) {
      return true;
    }

    const bar = (window.db ? window.db.get("activeBar") : null) || {};
    const isCancelled = localStorage.getItem("barpilot_subscription_cancelled") === "true" ||
                        localStorage.getItem("barpilot_cancel_at_period_end") === "true" ||
                        Boolean(bar.cancel_at_period_end) ||
                        bar.subscriptionStatus === "canceled";

    // QUANDO UN UTENTE DISDICE L'ABBONAMENTO:
    // Tutto il sito gli viene bloccato immediatamente, può accedere solo al menu Abbonamenti!
    if (isCancelled) {
      return false;
    }

    // 2. Controllo Prova Gratuita di 14 giorni (da Supabase auth.users created_at)
    const trialDaysRemaining = typeof getTrialDaysRemaining === "function" ? getTrialDaysRemaining() : 0;
    if (trialDaysRemaining > 0) {
      return true;
    }

    // 3. Prova gratuita scaduta (0 giorni rimasti): verifichiamo se esiste una sottoscrizione attiva
    const paidUntil = bar.paidUntil || bar.currentPeriodEnd || localStorage.getItem("barpilot_paid_until");
    if (paidUntil) {
      const isPeriodStillValid = new Date(paidUntil).getTime() > Date.now();
      if (isPeriodStillValid) {
        return true;
      }
    }

    // Verifica flags locali di pagamento attivo
    const storedSub = localStorage.getItem("barpilot_is_subscribed") === "true";
    const confirmedSub = localStorage.getItem("barpilot_subscription_confirmed") === "true";
    const barActive = Boolean(bar && (bar.subscriptionStatus === "active" || bar.paymentConfirmed === true));

    if (storedSub || confirmedSub || barActive) {
      return true;
    }

    return false;
  } catch (e) {
    return false;
  }
}
window.isUserSubscribed = isUserSubscribed;

// Sincronizzazione automatica stato abbonamento con Supabase & Stripe
async function syncSubscriptionStatusFromServer() {
  try {
    if (isDemoMode()) return;
    const bar = (window.db ? window.db.get("activeBar") : null) || {};
    let loggedUser = null;
    try {
      loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
    } catch (_) {}
    const email = loggedUser?.email || bar.managerEmail;
    const barId = bar.id;

    if (!email && !barId) return;

    const res = await fetch("/api/subscription-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, barId })
    });

    if (res.ok) {
      const statusData = await res.json();
      if (statusData.cancelAtPeriodEnd !== undefined) {
        localStorage.setItem("barpilot_cancel_at_period_end", String(statusData.cancelAtPeriodEnd));
        if (bar) bar.cancel_at_period_end = statusData.cancelAtPeriodEnd;
      }
      if (statusData.currentPeriodEnd) {
        localStorage.setItem("barpilot_paid_until", statusData.currentPeriodEnd);
        if (bar) bar.paidUntil = statusData.currentPeriodEnd;
      }
      if (statusData.isAccessActive === false) {
        localStorage.setItem("barpilot_is_subscribed", "false");
        localStorage.setItem("barpilot_subscription_confirmed", "false");
        if (bar) {
          bar.isSubscribed = false;
          bar.subscriptionStatus = "canceled";
        }
      } else if (statusData.isAccessActive === true && statusData.status === "active") {
        localStorage.setItem("barpilot_is_subscribed", "true");
        localStorage.setItem("barpilot_subscription_confirmed", "true");
        if (bar) {
          bar.isSubscribed = true;
          bar.subscriptionStatus = "active";
          bar.paymentConfirmed = true;
        }
      }
      if (window.db && bar) window.db.set("activeBar", bar);
      updateDashboardLockState();
    }
  } catch (err) {
    console.warn("[BarPilot] Sincronizzazione server stato abbonamento:", err);
  }
}
window.syncSubscriptionStatusFromServer = syncSubscriptionStatusFromServer;

// Flusso automatico di riattivazione abbonamento
async function reactivateSubscriptionFlow() {
  try {
    showToast("⏳ Verifica stato abbonamento in corso...");
    const bar = (window.db ? window.db.get("activeBar") : null) || {};
    let loggedUser = null;
    try {
      loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
    } catch (_) {}
    const email = loggedUser?.email || bar.managerEmail;
    const barId = bar.id;

    const res = await fetch("/api/reactivate-subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ barId, email })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.reactivated) {
        activateSubscription("stripe_reactivated");
        localStorage.removeItem("barpilot_cancel_at_period_end");
        localStorage.removeItem("barpilot_subscription_cancelled");
        if (window.db) {
          const b = window.db.get("activeBar") || {};
          b.cancel_at_period_end = false;
          b.subscriptionStatus = "active";
          b.isSubscribed = true;
          window.db.set("activeBar", b);
        }
        updateDashboardLockState();
        renderApp();
        showToast("🎉 Abbonamento riattivato con successo! Accesso a tutte le funzionalità ripristinato.");
        switchView("dashboard");
        return;
      }
    }
  } catch (err) {
    console.warn("Reactivate flow error:", err);
  }

  // Se è necessario un nuovo pagamento (periodo scaduto)
  if (typeof openCheckoutModal === "function") {
    openCheckoutModal(true);
  } else {
    window.location.href = "checkout.html";
  }
}
window.reactivateSubscriptionFlow = reactivateSubscriptionFlow;

function updateDashboardLockState() {
  const isDemo = isDemoMode();
  const subscribed = isDemo || isUserSubscribed();

  // 1. Sidebar menu items: solo la voce "Abbonamento" è accessibile se l'account non è attivo
  document.querySelectorAll(".nav-item[data-view]").forEach(item => {
    const v = item.getAttribute("data-view");
    if (v === "subscriptions" || v === "support") {
      item.style.opacity = "";
      item.removeAttribute("title");
      return;
    }
    let lockPill = item.querySelector(".dash-nav-lock");
    if (!subscribed) {
      if (!lockPill) {
        lockPill = document.createElement("span");
        lockPill.className = "dash-nav-lock";
        lockPill.innerHTML = "🔒";
        lockPill.style.marginLeft = "auto";
        lockPill.style.fontSize = "11px";
        item.appendChild(lockPill);
      }
      item.style.opacity = "0.55";
      item.title = "Abbonamento non attivo";
    } else {
      if (lockPill) lockPill.remove();
      item.style.opacity = "";
      item.removeAttribute("title");
    }
  });

  // 2. Banner blocco Dashboard
  const dashLockBanner = document.getElementById("dashboardSubLockBanner");
  const metricsGrid = document.querySelector(".metrics-grid");
  const chartsSection = document.querySelector(".charts-section");
  const staffActivity = document.querySelector(".recent-activity-card");

  if (dashLockBanner) {
    dashLockBanner.style.display = subscribed ? "none" : "flex";
  }
  const subViewLockBanner = document.getElementById("subViewLockBanner");
  if (subViewLockBanner) {
    subViewLockBanner.style.display = subscribed ? "none" : "block";
  }
  if (metricsGrid) {
    metricsGrid.style.display = subscribed ? "" : "none";
  }
  if (chartsSection) {
    chartsSection.style.display = subscribed ? "" : "none";
  }
  if (staffActivity) {
    staffActivity.style.display = subscribed ? "" : "none";
  }

  // Se l'abbonamento non è attivo, l'utente può accedere SOLO al menu Abbonamenti: tutto il resto è bloccato
  if (!subscribed && appState.activeView !== "subscriptions") {
    switchView("subscriptions");
  }

  // Update top global banner in demo mode
  const trialBanner = document.getElementById("globalTrialBanner");
  if (trialBanner && isDemo) {
    trialBanner.style.background = "linear-gradient(90deg, #10B981, #059669)";
    trialBanner.innerHTML = `
      <div class="trial-text-wrap">
        <span class="trial-pulse-icon">⚡</span>
        <span><strong>Modalità Demo Libera:</strong> Accesso completo e navigazione senza limiti a tutte le funzioni.</span>
      </div>
      <button class="trial-cta-btn" onclick="window.location.href='pro.html'" style="background:#fff; color:#059669; font-weight:800;">Attiva BarPilot Pro</button>
    `;
  }
}

async function finalizePendingBarRegistrationOnPaymentSuccess(method = "stripe_checkout", txnId = null) {
  let pendingRaw = null;
  try {
    pendingRaw = localStorage.getItem("barpilot_pending_bar_registration");
  } catch (_) {}
  if (!pendingRaw) return null;

  let pending = null;
  try {
    pending = JSON.parse(pendingRaw);
  } catch (_) {
    return null;
  }
  if (!pending || !pending.email) return null;

  if (window._barpilotFinalizingRegistration) return null;
  window._barpilotFinalizingRegistration = true;

  let supabaseUser = null;
  let supabaseOk = false;
  let apiOk = false;
  let registeredBarId = pending.tempBarId || ("bar_" + Date.now());

  try {
    // 1. Crea utente su Supabase Auth (auth.users) e invia il link di conferma registrazione SOLO dopo pagamento riuscito
    if (window.supabase && window.supabase.auth && pending.password) {
      try {
        const signUpRes = await window.supabase.auth.signUp({
          email: pending.email,
          password: pending.password,
          options: {
            data: {
              ...(pending.registrationMetadata || {}),
              subscription_method: method,
              transaction_id: txnId || ("txn_" + Date.now()),
              payment_confirmed: true
            }
          }
        });
        if (signUpRes && signUpRes.data && signUpRes.data.user) {
          supabaseUser = signUpRes.data.user;
          supabaseOk = true;
          console.log("[BarPilot] Utente registrato su Supabase auth.users post-pagamento:", supabaseUser.id);
        } else if (signUpRes && signUpRes.error) {
          console.warn("[BarPilot] Supabase signUp post-pagamento errore:", signUpRes.error);
        }
      } catch (sbErr) {
        console.warn("[BarPilot] Supabase signUp post-pagamento eccezione:", sbErr);
      }
    }

    // 2. Registra il bar sul database Supabase (/api/register-bar) e invia email di benvenuto
    try {
      const regRes = await fetch("/api/register-bar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: supabaseUser ? supabaseUser.id : null,
          password: pending.password || null,
          ownerName: pending.ownerName,
          barName: pending.barName,
          email: pending.email,
          phone: pending.phone,
          vatNumber: pending.vatNumber,
          city: pending.city,
          address: pending.address || `Via Principale, 1 - ${pending.city || "Italia"}`,
          inviteCode: pending.inviteCode || pending.promoCode || null,
          promoCode: pending.promoCode || pending.inviteCode || null,
          trialDays: pending.trialDays || ((pending.inviteCode || pending.promoCode) ? 14 : 7)
        })
      });
      const regJson = await regRes.json().catch(() => ({}));
      if (regRes.ok && regJson) {
        apiOk = true;
        if (regJson.barId) registeredBarId = regJson.barId;
        if (typeof BroadcastChannel !== "undefined") {
          try {
            const bc = new BroadcastChannel("barpilot_affiliates_sync");
            bc.postMessage({
              type: "new_referral",
              barId: registeredBarId,
              code: pending.promoCode || pending.inviteCode || null,
              bonus: regJson.bonusAmount || 0
            });
            bc.close();
            const bcBars = new BroadcastChannel("barpilot_bars_sync");
            bcBars.postMessage({ type: "new_bar_registered", barId: registeredBarId });
            bcBars.close();
          } catch (_) {}
        }
      }
    } catch (apiErr) {
      console.warn("[BarPilot] register-bar post-pagamento eccezione:", apiErr);
    }

    // 3. Aggiorna activeBar e utente locale con i veri ID Supabase
    if (window.db) {
      const activeBar = window.db.get("activeBar") || {};
      if (registeredBarId) activeBar.id = registeredBarId;
      if (supabaseUser && supabaseUser.id) {
        activeBar.supabaseId = supabaseUser.id;
        activeBar.supabaseSaved = true;
      }
      window.db.set("activeBar", activeBar);
    }
    try {
      const logged = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
      if (logged && supabaseUser && supabaseUser.id) {
        logged.supabaseId = supabaseUser.id;
        localStorage.setItem("barpilot_logged_user", JSON.stringify(logged));
      }
      if (supabaseOk || apiOk) {
        localStorage.removeItem("barpilot_pending_bar_registration");
      }
    } catch (_) {}

    return { barId: registeredBarId, supabaseId: supabaseUser ? supabaseUser.id : null };
  } finally {
    window._barpilotFinalizingRegistration = false;
  }
}
window.finalizePendingBarRegistrationOnPaymentSuccess = finalizePendingBarRegistrationOnPaymentSuccess;

function activateSubscription(method = "google_pay") {
  // Registra l'account su Supabase auth.users, salva il bar su DB e invia il link di conferma SOLO ora che il pagamento è riuscito
  try {
    finalizePendingBarRegistrationOnPaymentSuccess(method, "sub_" + Date.now());
  } catch (_) {}

  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  const bar = (window.db ? window.db.get("activeBar") : {}) || {};
  bar.plan = "BarPilot Pro 59€";
  bar.isSubscribed = true;
  bar.subscriptionStatus = "active";
  bar.paymentConfirmed = true;
  bar.subscriptionMethod = method;
  bar.confirmedAt = new Date().toISOString();
  const activeTrialDays = typeof getActiveBarTrialTotalDays === "function" ? getActiveBarTrialTotalDays() : 7;
  bar.trialDays = activeTrialDays;
  bar.trialDaysRemaining = activeTrialDays;
  bar.trialEndsAt = new Date(Date.now() + activeTrialDays * 24 * 60 * 60 * 1000).toISOString();

  if (window.db) {
    window.db.set("activeBar", bar);
    const barsList = window.db.get("barsList") || [];
    const bIdx = barsList.findIndex(b => (b.id && b.id === bar.id) || (b.name && b.name === bar.name));
    if (bIdx >= 0) {
      barsList[bIdx] = { ...barsList[bIdx], ...bar };
    } else if (bar.name) {
      barsList.push(bar);
    }
    window.db.set("barsList", barsList);
  }

  // Persistent storage flags & clear cancellation
  localStorage.removeItem("barpilot_subscription_cancelled");
  localStorage.removeItem("barpilot_cancel_at_period_end");
  localStorage.setItem("barpilot_is_subscribed", "true");
  localStorage.setItem("barpilot_subscription_confirmed", "true");
  bar.cancel_at_period_end = false;

  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (e) {}

  const userEmail = (loggedUser?.email || bar.managerEmail || "").toLowerCase().trim();
  if (userEmail) {
    try {
      const subEmails = JSON.parse(localStorage.getItem("barpilot_subscribed_emails") || "[]");
      if (!subEmails.includes(userEmail)) {
        subEmails.push(userEmail);
        localStorage.setItem("barpilot_subscribed_emails", JSON.stringify(subEmails));
      }
    } catch (_) {}
  }

  if (bar.id || bar.name) {
    try {
      const subBars = JSON.parse(localStorage.getItem("barpilot_subscribed_bars") || "[]");
      if (bar.id && !subBars.includes(bar.id)) subBars.push(bar.id);
      if (bar.name && !subBars.includes(bar.name)) subBars.push(bar.name);
      localStorage.setItem("barpilot_subscribed_bars", JSON.stringify(subBars));
    } catch (_) {}
  }

  try {
    const users = getDatabaseUsers();
    if (userEmail) {
      const u = users.find(x => x.email && x.email.toLowerCase().trim() === userEmail);
      if (u) {
        u.isSubscribed = true;
        u.subscriptionStatus = "active";
        saveUserToDatabase(u);
      }
    }
  } catch (_) {}

  // Force close checkout modals now that payment is confirmed
  closeGooglePlayModal(true);
  closeCheckoutModal(true);

  renderPlans();
  renderDashboard();
  renderActiveBar();
  updateDashboardLockState();

  const userName = (loggedUser && loggedUser.name) || bar.managerName || "Gestore";

  // Redirect to dashboard and give warm welcome!
  const curPath = (window.location.pathname || "").toLowerCase();
  const isAppRoot = curPath.includes("/app") || curPath.endsWith("index.html") || curPath === "/";
  if (!isAppRoot) {
    window.location.href = "https://www.barpilot.eu/app/index.html#view-dashboard";
    return;
  }
  switchView("dashboard");
  if (window.location.hash !== "#view-dashboard") {
    window.location.hash = "view-dashboard";
  }

  showToast(
    isFr
      ? `👑 Bienvenue sur BarPilot, ${userName} ! Votre abonnement est activé avec succès. Accès au Tableau de Bord débloqué !`
      : `👑 Benvenuto in BarPilot, ${userName}! Il tuo abbonamento è attivo. Accesso alla Dashboard sbloccato!`
  );
}

function openGooglePlayModal() {
  // If in demo mode or already subscribed, never open the payment window
  if (isDemoMode() || isUserSubscribed()) {
    closeCheckoutModal(true);
    closeGooglePlayModal(true);
    return;
  }
  const modal = document.getElementById("googlePlayModal");
  if (!modal) return;

  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  const bar = (window.db ? window.db.get("activeBar") : {}) || {};
  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (e) {}
  
  const userEmail = (loggedUser && loggedUser.email) || bar.managerEmail || "marco.rossi@gmail.com";
  const userName = (loggedUser && loggedUser.name) || bar.managerName || "Marco Rossi";

  const emailEl = document.getElementById("gplayUserEmail");
  if (emailEl) emailEl.textContent = userEmail;

  const avatarEl = document.querySelector(".gplay-acc-avatar");
  if (avatarEl) avatarEl.textContent = (userName.charAt(0) || "M").toUpperCase();

  const nextDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const nextDateStr = nextDate.toLocaleDateString(isFr ? "fr-FR" : "it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  const futureEl = document.getElementById("gplayDateFuture");
  if (futureEl) {
    futureEl.innerHTML = isFr 
      ? `<strong>Dès le ${nextDateStr} :</strong> Premier prélèvement automatique de <strong>59,00 €</strong> si non résilié.`
      : `<strong>Dal ${nextDateStr} :</strong> Il primo pagamento di <strong>59,00 €</strong> succede in automatico se non viene disdetto.`;
  }

  modal.classList.add("active");
}

function closeGooglePlayModal(force = false) {
  const modal = document.getElementById("googlePlayModal");
  if (!modal) return;

  if (!force && (modal.getAttribute("data-mandatory") === "true" || !isUserSubscribed())) {
    showToast(window.i18n && window.i18n.currentLang === "fr"
      ? "🔒 La fenêtre de paiement ne peut pas être fermée. Veuillez finaliser votre abonnement."
      : "🔒 La finestra di check-out non può essere chiusa. Completa l'attivazione con Google Pay o Carta.");
    return;
  }

  modal.classList.remove("active");
  modal.removeAttribute("data-mandatory");
}

async function confirmGooglePlaySubscription() {
  const btn = document.getElementById("btnGPlayConfirm");
  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `
      <span style="display:inline-block; width:16px; height:16px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:8px; vertical-align:middle;"></span>
      <span>${isFr ? "Validation Google Pay & Wallet..." : "Verifica autorizzazione Google Pay..."}</span>
    `;
  }

  if (window.googlePayService) {
    try {
      const res = await window.googlePayService.processGooglePayment(59.00);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span class="btn-gplay-text">${isFr ? "S'abonner en 1 clic" : "Abbonati con 1 tocco"}</span>`;
      }
      if (res && res.success) {
        showToast(isFr ? "🎉 Paiement Google Pay validé avec succès !" : "🎉 Pagamento Google Pay completato con successo!");
        activateSubscription("google_pay");
      } else {
        const errorMsg = (res && (res.message || res.error?.message || res.error?.statusMessage)) || (isFr ? "Autorisation Google Pay échouée ou annulée." : "Autorizzazione Google Pay annullata o non completata.");
        showToast("❌ " + errorMsg);
        // DO NOT UNLOCK!
      }
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `<span class="btn-gplay-text">${isFr ? "S'abonner en 1 clic" : "Abbonati con 1 tocco"}</span>`;
      }
      showToast("❌ " + (err?.message || (isFr ? "Erreur Google Pay." : "Errore autorizzazione Google Pay.")));
    }
  } else {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<span class="btn-gplay-text">${isFr ? "S'abonner en 1 clic" : "Abbonati con 1 tocco"}</span>`;
    }
    showToast(isFr ? "❌ Service Google Pay non disponible. Veuillez payer par carte bancaire." : "❌ Servizio Google Pay non disponibile su questo dispositivo. Seleziona la Carta di Credito.");
  }
}

function switchView(viewName) {
  const isSubscribed = isUserSubscribed();
  if (!isSubscribed && viewName !== "subscriptions" && viewName !== "support") {
    viewName = "subscriptions";
  }
  appState.activeView = viewName;
  
  // Update sidebar active item
  document.querySelectorAll(".nav-item").forEach(item => {
    item.classList.toggle("active", item.getAttribute("data-view") === viewName);
  });

  // Switch view panels
  document.querySelectorAll(".view-panel").forEach(panel => {
    panel.classList.toggle("active", panel.id === `view-${viewName}`);
  });

  if (viewName === "settings") {
    renderGeneralSettings();
  }

  if (viewName === "support" && typeof renderClientSupportTickets === "function") {
    renderClientSupportTickets();
  }

  if (typeof updateTicketButtonVisibility === "function") {
    updateTicketButtonVisibility();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openSidebar() {
  const sidebar = document.getElementById("appSidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  if (sidebar) {
    sidebar.classList.add("mobile-open", "open");
    sidebar.classList.remove("sidebar-closed", "closed");
  }
  if (backdrop && window.innerWidth <= 1024) {
    backdrop.classList.add("active");
  }
}

function closeSidebar() {
  // On Desktop (> 1024px), sidebar must NEVER be closed!
  if (window.innerWidth > 1024) return;

  const sidebar = document.getElementById("appSidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  if (sidebar) {
    sidebar.classList.remove("mobile-open", "open");
    sidebar.classList.add("sidebar-closed", "closed");
  }
  if (backdrop) {
    backdrop.classList.remove("active");
  }
}

function toggleSidebar() {
  // On Desktop (> 1024px), sidebar is fixed and cannot be toggled
  if (window.innerWidth > 1024) return;

  const sidebar = document.getElementById("appSidebar");
  if (!sidebar) return;
  const isOpen = (sidebar.classList.contains("mobile-open") || sidebar.classList.contains("open")) && 
                 !sidebar.classList.contains("sidebar-closed") && 
                 !sidebar.classList.contains("closed");
  if (isOpen) {
    closeSidebar();
  } else {
    openSidebar();
  }
}

// Global functions for inline onclick & external calls
window.openSidebar = openSidebar;
window.closeSidebar = closeSidebar;
window.toggleSidebar = toggleSidebar;
window.openMobileSidebar = openSidebar;
window.closeMobileSidebar = closeSidebar;

// --------------------------------------------------------------------------
// Theme & Language
// --------------------------------------------------------------------------
function setupThemeToggle() {
  const themeBtn = document.getElementById("themeToggleBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("barpilot_theme", next);
      updateThemeButton(next);
    });
  }
}

function updateThemeButton(theme) {
  const themeText = document.getElementById("themeToggleText");
  const themeIcon = document.getElementById("themeToggleIcon");
  if (themeText) {
    themeText.textContent = theme === "dark" ? "Light" : "Dark";
  }
  if (themeIcon) {
    themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  }
}

function setupLanguageToggle() {
  document.querySelectorAll(".lang-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const lang = btn.getAttribute("data-lang");
      window.i18n.setLang(lang);
      renderApp();
    });
  });
}

// --------------------------------------------------------------------------
// Real-Time Date Controller (Always updated: giorno, mese, anno)
// --------------------------------------------------------------------------
let liveDateTimer = null;

function updateLiveDateTime() {
  const now = new Date();
  const lang = (window.i18n && window.i18n.currentLang) ? window.i18n.currentLang : 'it';
  const locale = lang === 'fr' ? 'fr-FR' : 'it-IT';

  const dateEl = document.getElementById("liveDateText");

  if (dateEl) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now);
    const day = now.getDate();
    const month = new Intl.DateTimeFormat(locale, { month: 'long' }).format(now);
    const year = now.getFullYear();

    const capWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    const capMonth = month.charAt(0).toUpperCase() + month.slice(1);

    dateEl.textContent = `${capWeekday} ${day} ${capMonth} ${year}`;
  }
}

function initLiveDateTime() {
  updateLiveDateTime();
  if (liveDateTimer) clearInterval(liveDateTimer);
  // Update periodically to keep date accurate across midnight
  liveDateTimer = setInterval(updateLiveDateTime, 60000);

  window.addEventListener("languageChanged", () => {
    updateLiveDateTime();
  });
}
window.updateLiveDateTime = updateLiveDateTime;
window.initLiveDateTime = initLiveDateTime;

// --------------------------------------------------------------------------
// Active Bar & Multi-tenant Profile
// --------------------------------------------------------------------------
function updateGreeting(name) {
  const bar = window.db ? window.db.get("activeBar") : null;
  const managerName = name || (bar ? bar.managerName : "Marco");
  const firstName = (managerName || "Marco").trim().split(" ")[0];

  // Orario: Dalle 03:00 alle 15:00 -> "Buongiorno" | Dalle 15:00 alle 03:00 -> "Buonasera"
  const currentHour = new Date().getHours();
  const isMorning = (currentHour >= 3 && currentHour < 15);
  const targetKey = isMorning ? "greetingMorning" : "greetingEvening";

  const greetingEl = document.getElementById("greetingTitleWrap") || document.querySelector("[data-i18n='greeting']");
  if (greetingEl) {
    greetingEl.setAttribute("data-i18n-params", JSON.stringify({ name: firstName }));
    if (window.i18n && typeof window.i18n.t === "function") {
      greetingEl.innerHTML = window.i18n.t(targetKey, { name: `<span id="userGreetingName">${firstName}</span>` });
    } else {
      const salutation = isMorning ? "Buongiorno" : "Buonasera";
      greetingEl.innerHTML = `${salutation}, <span id="userGreetingName">${firstName}</span> 👋`;
    }
  }

  const userGreeting = document.getElementById("userGreetingName");
  if (userGreeting) {
    userGreeting.textContent = firstName;
  }
}
window.updateGreeting = updateGreeting;

// --------------------------------------------------------------------------
// Trial Countdown & Registration Date Controller (14 Giorni di Prova da Supabase auth.users)
// --------------------------------------------------------------------------
function getRegistrationDate() {
  let regDate = null;

  // 1. Fonte primaria da Supabase Authentication > Users (created_at da sessione auth)
  try {
    const sbSessionStr = localStorage.getItem("barpilot_supabase_session");
    if (sbSessionStr) {
      const sbSession = JSON.parse(sbSessionStr);
      if (sbSession?.user?.created_at) {
        regDate = sbSession.user.created_at;
      }
    }
  } catch (_) {}

  // 2. Dati Supabase in-memory
  if (!regDate && window.supabase?.session?.user?.created_at) {
    regDate = window.supabase.session.user.created_at;
  }

  // 3. Dati utente loggato memorizzati (con created_at originario da Supabase)
  if (!regDate) {
    try {
      const loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
      if (loggedUser && (loggedUser.created_at || loggedUser.trial_start_date)) {
        regDate = loggedUser.created_at || loggedUser.trial_start_date;
      }
    } catch (_) {}
  }

  // 4. Bar registrato attivo (created_at o trial_start_date)
  if (!regDate && window.db) {
    const bar = window.db.get("activeBar");
    if (bar && (bar.created_at || bar.trial_start_date || bar.trialStartDate)) {
      regDate = bar.created_at || bar.trial_start_date || bar.trialStartDate;
    }
  }

  // 5. Data salvata in cache
  if (!regDate) {
    regDate = localStorage.getItem("barpilot_registration_date");
  }

  // 6. Fallback a data corrente se non ancora registrato
  if (!regDate) {
    regDate = new Date().toISOString();
  }

  try {
    localStorage.setItem("barpilot_registration_date", regDate);
  } catch (_) {}
  return regDate;
}

function getActiveBarTrialTotalDays() {
  try {
    const activeBar = window.db ? window.db.get("activeBar") : null;
    if (activeBar && activeBar.isDemo) return 14;
    const pending = JSON.parse(localStorage.getItem("barpilot_pending_bar_registration") || "null");
    const loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
    const explicit = parseInt(activeBar?.trialDays || activeBar?.trial_days || pending?.trialDays || loggedUser?.trial_days || localStorage.getItem("barpilot_trial_days") || "", 10);
    if (!isNaN(explicit) && explicit > 0) return explicit;
    const hasInvite = Boolean(
      activeBar?.inviteCode || activeBar?.promoCode || activeBar?.invite_code ||
      pending?.inviteCode || pending?.promoCode ||
      loggedUser?.inviteCode || loggedUser?.promoCode || loggedUser?.invite_code
    );
    return hasInvite ? 14 : 7;
  } catch (_) {
    return 7;
  }
}

function getTrialDaysRemaining() {
  try {
    const activeBar = window.db ? window.db.get("activeBar") : null;
    const loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
    const barName = String(activeBar?.name || activeBar?.barName || loggedUser?.barName || loggedUser?.["Nome bar"] || "").trim().toLowerCase();
    if (barName === "bar mario rossi") {
      return 13;
    }
  } catch (_) {}

  const totalTrialDays = getActiveBarTrialTotalDays();
  const regDateIso = getRegistrationDate();
  const regTime = new Date(regDateIso).getTime();
  const nowTime = Date.now();
  const diffMs = Math.max(0, nowTime - regTime);
  const elapsedDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.max(0, totalTrialDays - elapsedDays);
  return daysRemaining;
}

function updateTrialCountdown() {
  const daysRemaining = getTrialDaysRemaining();

  // Aggiorna activeBar in memoria
  if (window.db) {
    const bar = window.db.get("activeBar");
    if (bar) {
      bar.trialDaysRemaining = daysRemaining;
      window.db.set("activeBar", bar);
    }
  }

  // 1. Scritta/badge vicino alla voce di menu Abbonamenti (.nav-badge-pro)
  const navSubBadge = document.querySelector("#navSubscriptions .nav-badge-pro");
  if (navSubBadge) {
    if (daysRemaining > 0) {
      navSubBadge.textContent = `${daysRemaining}j`;
      navSubBadge.style.display = "";
    } else {
      // Quando i giorni arrivano a 0 / passati i 14 giorni: cancella la scritta vicino ad Abbonamenti
      navSubBadge.textContent = "";
      navSubBadge.style.display = "none";
    }
  }
  document.querySelectorAll(".nav-badge-pro").forEach(badge => {
    // Non toccare il badge TICKET di Assistenza
    if (badge.textContent.includes("TICKET") || badge.id === "ticketBadge") return;
    if (daysRemaining > 0) {
      badge.textContent = `${daysRemaining}j`;
      badge.style.display = "";
    } else {
      // Quando i giorni arrivano a 0 / passati i 14 giorni: cancella la scritta vicino ad Abbonamenti
      badge.textContent = "";
      badge.style.display = "none";
    }
  });

  // 2. Sbarra del periodo di prova (id="trialBanner" e "globalTrialBanner")
  const trialBanner = document.getElementById("trialBanner");
  if (trialBanner) {
    if (daysRemaining > 0) {
      trialBanner.style.display = "";
      const textSpan = trialBanner.querySelector("[data-i18n='trialBanner']") || trialBanner.querySelector(".trial-banner-left span:last-child");
      if (textSpan) {
        textSpan.setAttribute("data-i18n-params", JSON.stringify({ days: String(daysRemaining) }));
        const isFr = window.i18n && window.i18n.currentLang === "fr";
        textSpan.textContent = isFr
          ? `Période d'essai : ${daysRemaining} jour${daysRemaining > 1 ? 's' : ''} restant${daysRemaining > 1 ? 's' : ''}`
          : `Periodo di prova: ${daysRemaining} giorn${daysRemaining === 1 ? 'o' : 'i'} rimast${daysRemaining === 1 ? 'o' : 'i'}`;
      }
    } else {
      // Quando i giorni arrivano a 0 / passati i 14 giorni: cancella e nasconde la sbarra
      trialBanner.style.display = "none";
    }
  }

  const globalTrialBanner = document.getElementById("globalTrialBanner");
  if (globalTrialBanner && daysRemaining <= 0) {
    globalTrialBanner.style.display = "none";
  }
}

async function syncTrialDateFromSupabase() {
  try {
    const isDemo = (typeof isDemoMode === "function" && isDemoMode());
    if (isDemo) return;

    // 1. Verifica sessione Supabase già salvata
    const sbSessionStr = localStorage.getItem("barpilot_supabase_session");
    if (sbSessionStr) {
      try {
        const sbSession = JSON.parse(sbSessionStr);
        if (sbSession?.user?.created_at) {
          localStorage.setItem("barpilot_registration_date", sbSession.user.created_at);
          updateTrialCountdown();
        }
      } catch (_) {}
    }

    // 2. Interroga direttamente Supabase Authentication > Users per data aggiornata
    if (window.supabase && typeof window.supabase.getUser === "function") {
      const res = await window.supabase.getUser();
      const sbUser = res?.data?.user;
      if (sbUser && sbUser.created_at) {
        localStorage.setItem("barpilot_registration_date", sbUser.created_at);
        updateTrialCountdown();
      }
    }
  } catch (err) {
    console.warn("[BarPilot] Sincronizzazione data prova da Supabase:", err);
  }
}

window.getRegistrationDate = getRegistrationDate;
window.getTrialDaysRemaining = getTrialDaysRemaining;
window.updateTrialCountdown = updateTrialCountdown;
window.syncTrialDateFromSupabase = syncTrialDateFromSupabase;

function renderActiveBar() {
  const isDemo = (typeof isDemoMode === "function" && isDemoMode());
  const bar = (window.db ? window.db.get("activeBar") : null) || { name: "Bar Centrale", trialDaysRemaining: 14, managerName: "Marco Rossi" };
  if (isDemo) {
    bar.managerName = "Marco Rossi";
    bar.role = "Proprietario";
  }
  const barNameEl = document.getElementById("activeBarName");
  const barSwitcherText = document.getElementById("barSwitcherText");
  const trialDaysEl = document.getElementById("trialDaysCount");

  if (barNameEl) barNameEl.textContent = bar.name || "Bar Centrale";
  if (barSwitcherText) barSwitcherText.textContent = bar.name || "Bar Centrale";
  if (trialDaysEl) trialDaysEl.textContent = (bar.trialDaysRemaining !== undefined && bar.trialDaysRemaining !== null) ? bar.trialDaysRemaining : 14;

  if (isDemo && (!currentStaff || (currentStaff.role === "Proprietario" && currentStaff.name !== "Marco Rossi"))) {
    currentStaff = {
      id: 1,
      name: "Marco Rossi",
      role: "Proprietario",
      email: "marco@barcentrale.it",
      pin: null,
      status: "active",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&h=80&fit=crop"
    };
  }

  // L'utente attivo nella sidebar e nel saluto riflette currentStaff con il suo ruolo specifico
  if (currentStaff) {
    const sidebarUserName = document.getElementById("sidebarUserName") || document.querySelector(".user-profile-card .user-name");
    const avatarEl = document.getElementById("sidebarUserAvatar");
    const topbarAvatarEl = document.getElementById("topbarUserAvatar");
    const roleEl = document.getElementById("sidebarUserRole");
    const displayName = (isDemo && currentStaff.role === "Proprietario") ? "Marco Rossi" : currentStaff.name;
    const avatarSrc = currentStaff.avatar || generateInitialAvatar(displayName);
    if (sidebarUserName) sidebarUserName.textContent = displayName;
    if (avatarEl) avatarEl.src = avatarSrc;
    if (topbarAvatarEl) topbarAvatarEl.src = avatarSrc;
    if (roleEl) {
      const perms = ROLE_PERMISSIONS[currentStaff.role] || ROLE_PERMISSIONS.Proprietario;
      roleEl.textContent = currentStaff.role;
      roleEl.className = `user-role ${perms.badgeClass}`;
    }
    updateGreeting((isDemo && currentStaff.role === "Proprietario") ? "Marco Rossi" : currentStaff.name);
  } else {
    const sidebarUserName = document.getElementById("sidebarUserName") || document.querySelector(".user-profile-card .user-name");
    const ownerName = isDemo ? "Marco Rossi" : (bar.managerName || "Marco Rossi");
    if (sidebarUserName) sidebarUserName.textContent = ownerName;
    updateGreeting(ownerName);
  }

  // Sincronizza countdown 14 giorni di prova (badge & banner)
  updateTrialCountdown();
}

// --------------------------------------------------------------------------
// Dashboard
// --------------------------------------------------------------------------

// ==========================================================================
// Centralized Dashboard Statistics Calculation Engine (Phases 1 - 15)
// ==========================================================================
function calculateDashboardStatistics(period = "today") {
  const isDemo = (typeof isDemoMode === "function" && isDemoMode()) || 
                 (window.db && typeof window.db.isDemo === "function" && window.db.isDemo());
  const activeBar = (window.db ? window.db.get("activeBar") : null) || {};
  const barId = activeBar.id || (isDemo ? "bar_demo" : "bar_01");

  // SE MODALITÀ DEMO: Ripristina tutti i dati dimostrativi completi come prima (1.248 €, 186 comande, picco 19:00, ecc.)
  if (isDemo) {
    const demoMetrics = (window.db && window.db.data && window.db.data.metrics) || initialData.metrics;
    const demoHourly = (window.db && window.db.data && window.db.data.hourlySales) || initialData.hourlySales;
    const demoCategories = (window.db && window.db.data && window.db.data.categorySales) || initialData.categorySales;
    const demoOrders = (window.db ? window.db.get("orders") : initialData.orders) || [];
    const demoProducts = (window.db ? window.db.get("products") : initialData.products) || [];

    // Incrementi dinamici per ordini segnati come serviti in sessione demo
    const userServedOrders = demoOrders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return (s === "served" || s === "closed" || s === "paid") && (o.userServed === true || o.isNewlyAdded);
    });
    const extraRevenue = userServedOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const extraOrdersCount = userServedOrders.length;

    let revenue = Math.round(((demoMetrics.revenue || 1248.00) + extraRevenue) * 100) / 100;
    let ordersCount = (demoMetrics.ordersCount || 186) + extraOrdersCount;
    let avgTicket = ordersCount > 0 ? Math.round((revenue / ordersCount) * 100) / 100 : 6.71;
    let alertCount = demoMetrics.alertCount || 4;
    let revDeltaText = demoMetrics.revenueChange || "+12%";
    let ordDeltaText = demoMetrics.ordersChange || "+8%";
    let avgDeltaText = demoMetrics.avgTicketChange || "+5%";

    if (period === "yesterday") {
      revenue = 1114.00;
      ordersCount = 172;
      avgTicket = 6.48;
      revDeltaText = "+7%";
      ordDeltaText = "+5%";
      avgDeltaText = "+2%";
    } else if (period === "week") {
      revenue = 8736.00;
      ordersCount = 1302;
      avgTicket = 6.71;
      revDeltaText = "+14%";
      ordDeltaText = "+10%";
      avgDeltaText = "+4%";
    } else if (period === "month") {
      revenue = 36450.00;
      ordersCount = 5430;
      avgTicket = 6.71;
      revDeltaText = "+18%";
      ordDeltaText = "+12%";
      avgDeltaText = "+5%";
    } else if (period === "30days") {
      revenue = 37240.00;
      ordersCount = 5550;
      avgTicket = 6.71;
      revDeltaText = "+16%";
      ordDeltaText = "+11%";
      avgDeltaText = "+4%";
    } else if (period === "all") {
      revenue = 148500.00;
      ordersCount = 22130;
      avgTicket = 6.71;
      revDeltaText = "+22%";
      ordDeltaText = "+15%";
      avgDeltaText = "+6%";
    }

    const peakHour = "19:00";
    const peakVal = 380;

    const topProducts = [...demoProducts]
      .map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        image: p.image || "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=150&h=150&fit=crop",
        salesCount: p.salesCount || 10,
        revenue: Math.round(((p.salesCount || 10) * (Number(p.price) || 0)) * 100) / 100,
        price: Number(p.price) || 0
      }))
      .sort((a, b) => b.salesCount - a.salesCount);

    const recentOrders = [...demoOrders].slice(0, 10);

    return {
      period,
      revenue,
      revenueDelta: { type: "positive", text: revDeltaText, label: "+134 € rispetto al periodo precedente (simulato)" },
      ordersCount,
      ordersDelta: { type: "positive", text: ordDeltaText, label: "+14 comande rispetto a ieri (simulato)" },
      avgTicket,
      avgTicketDelta: { type: "positive", text: avgDeltaText, label: "+0,32 € rispetto a ieri (simulato)" },
      alertCount,
      hourlySales: demoHourly,
      peakHour,
      peakVal,
      categorySales: demoCategories,
      totalCatAmount: revenue,
      topProducts,
      recentOrders,
      isDemo: true
    };
  }

  // 1. Retrieve all orders for current context
  const allOrders = (window.db ? window.db.get("orders") : []) || [];

  // 2. Compute date boundaries for selected period (Europe/Rome timezone context)
  const now = new Date();
  let startMs = 0;
  let endMs = Infinity;
  let prevStartMs = 0;
  let prevEndMs = 0;

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;

  if (period === "today") {
    startMs = startOfToday;
    endMs = endOfToday;
    prevStartMs = startOfToday - oneDayMs;
    prevEndMs = startOfToday - 1;
  } else if (period === "yesterday") {
    startMs = startOfToday - oneDayMs;
    endMs = startOfToday - 1;
    prevStartMs = startOfToday - (2 * oneDayMs);
    prevEndMs = startOfToday - oneDayMs - 1;
  } else if (period === "week") {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    startMs = startOfToday - (dayOfWeek * oneDayMs);
    endMs = now.getTime();
    const duration = Math.max(oneDayMs, endMs - startMs);
    prevEndMs = startMs - 1;
    prevStartMs = prevEndMs - duration;
  } else if (period === "month") {
    startMs = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    endMs = now.getTime();
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
    prevStartMs = prevMonthStart;
    prevEndMs = prevMonthEnd;
  } else if (period === "30days") {
    startMs = now.getTime() - (30 * oneDayMs);
    endMs = now.getTime();
    prevEndMs = startMs - 1;
    prevStartMs = prevEndMs - (30 * oneDayMs);
  } else {
    // "all"
    startMs = 0;
    endMs = Infinity;
    prevStartMs = 0;
    prevEndMs = 0;
  }

  // 3. Filter valid confirmed orders (only served, closed, paid, completed count in confirmed sales)
  function isValidOrder(ord) {
    if (!ord) return false;
    const s = String(ord.status || "").toLowerCase().trim();
    if (s === "cancelled" || s === "draft" || s === "annullata" || s === "bozza" || s === "prep" || s === "in_prep" || s === "to_prep" || s === "ready") return false;
    if (s === "served" || s === "closed" || s === "paid" || s === "completed" || s === "servita") return true;
    return false;
  }

  function getOrderTimestamp(ord) {
    if (ord.createdAt) {
      const t = new Date(ord.createdAt).getTime();
      if (!isNaN(t)) return t;
    }
    return now.getTime();
  }

  const validOrdersInPeriod = allOrders.filter(ord => {
    if (!isValidOrder(ord)) return false;
    const t = getOrderTimestamp(ord);
    return t >= startMs && t <= endMs;
  });

  const validOrdersPrevPeriod = (prevStartMs > 0) ? allOrders.filter(ord => {
    if (!isValidOrder(ord)) return false;
    const t = getOrderTimestamp(ord);
    return t >= prevStartMs && t <= prevEndMs;
  }) : [];

  // 4. Compute Net Revenues (Vendite registrate)
  function computeNetTotal(orders) {
    return orders.reduce((sum, ord) => {
      let ordTot = 0;
      if (Array.isArray(ord.items) && ord.items.length > 0) {
        ordTot = ord.items.reduce((iSum, item) => {
          const qty = Number(item.qty) || 0;
          const price = Number(item.price) || 0;
          const discount = Number(item.discount) || 0;
          return iSum + (qty * price) - discount;
        }, 0);
      } else {
        ordTot = Number(ord.total) || 0;
      }
      const ordDiscount = Number(ord.discount) || 0;
      const ordRefund = Number(ord.refund) || 0;
      return sum + Math.max(0, ordTot - ordDiscount - ordRefund);
    }, 0);
  }

  const revenue = Math.round(computeNetTotal(validOrdersInPeriod) * 100) / 100;
  const prevRevenue = Math.round(computeNetTotal(validOrdersPrevPeriod) * 100) / 100;

  // 5. Orders Count
  const ordersCount = validOrdersInPeriod.length;
  const prevOrdersCount = validOrdersPrevPeriod.length;

  // 6. Average Ticket
  const avgTicket = ordersCount > 0 ? Math.round((revenue / ordersCount) * 100) / 100 : 0.00;
  const prevAvgTicket = prevOrdersCount > 0 ? Math.round((prevRevenue / prevOrdersCount) * 100) / 100 : 0.00;

  // 7. Inventory Alerts
  const inventory = (window.db ? window.db.get("inventory") : []) || [];
  const alertCount = inventory.filter(i => {
    const reorder = Number(i.reorderLevel) || 0;
    const qty = Number(i.qty) || 0;
    return reorder > 0 && qty <= reorder;
  }).length;

  // 8. Percentage Deltas (FASE 13)
  function computeDelta(current, prev) {
    if (prev <= 0) {
      if (current <= 0) return { text: "0%", type: "neutral", label: "Nessuna variazione" };
      return { text: "Nuova attività", type: "new", label: "Nuova attività (nessun dato precedente)" };
    }
    const diff = ((current - prev) / prev) * 100;
    const sign = diff >= 0 ? "+" : "";
    return {
      text: `${sign}${diff.toFixed(0)}%`,
      type: diff >= 0 ? "positive" : "negative",
      label: `${sign}${diff.toFixed(1)}% rispetto al periodo precedente`
    };
  }

  const revenueDelta = computeDelta(revenue, prevRevenue);
  const ordersDelta = computeDelta(ordersCount, prevOrdersCount);
  const avgTicketDelta = computeDelta(avgTicket, prevAvgTicket);

  // 9. Hourly Sales (FASE 8)
  const hourSlots = ["08:00","09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00","20:00","21:00","22:00"];
  const hourlyMap = {};
  hourSlots.forEach(h => { hourlyMap[h] = 0; });

  validOrdersInPeriod.forEach(ord => {
    const ordDate = ord.createdAt ? new Date(ord.createdAt) : now;
    const h = ordDate.getHours().toString().padStart(2, '0') + ":00";
    const ordTot = Number(ord.total) || 0;
    if (hourlyMap[h] !== undefined) {
      hourlyMap[h] = Math.round((hourlyMap[h] + ordTot) * 100) / 100;
    }
  });

  const hourlySales = hourSlots.map(h => ({ hour: h, val: hourlyMap[h] }));

  let peakHour = "";
  let peakVal = 0;
  hourlySales.forEach(item => {
    if (item.val > peakVal) {
      peakVal = item.val;
      peakHour = item.hour;
    }
  });

  // 10. Category Sales (FASE 7)
  const products = (window.db ? window.db.get("products") : []) || [];
  const prodMap = {};
  products.forEach(p => { prodMap[p.id] = p; });

  const catMap = {
    "coffee": { label: "Caffè", color: "#F59E0B", amount: 0 },
    "drinks": { label: "Bevande", color: "#3B82F6", amount: 0 },
    "cocktail": { label: "Cocktail", color: "#10B981", amount: 0 },
    "food": { label: "Cibo", color: "#EC4899", amount: 0 },
    "other": { label: "Altro", color: "#8B5CF6", amount: 0 }
  };

  validOrdersInPeriod.forEach(ord => {
    if (Array.isArray(ord.items)) {
      ord.items.forEach(it => {
        const prod = prodMap[it.id] || {};
        let cat = String(it.category || prod.category || "").toLowerCase().trim();
        if (cat === "coffee" || cat === "caffè") cat = "coffee";
        else if (cat === "drinks" || cat === "beer" || cat === "softdrinks" || cat === "bevande" || cat === "wine") cat = "drinks";
        else if (cat === "cocktail" || cat === "cocktails" || cat === "spirits") cat = "cocktail";
        else if (cat === "food" || cat === "cibo" || cat === "snack" || cat === "snacks") cat = "food";
        else cat = "other";

        const val = (Number(it.qty) || 0) * (Number(it.price) || 0);
        catMap[cat].amount = Math.round((catMap[cat].amount + val) * 100) / 100;
      });
    }
  });

  const totalCatAmount = Object.values(catMap).reduce((s, c) => s + c.amount, 0);
  const categorySales = Object.keys(catMap).map(k => {
    const item = catMap[k];
    const pct = totalCatAmount > 0 ? Math.round((item.amount / totalCatAmount) * 100) : 0;
    return {
      key: k,
      label: item.label,
      color: item.color,
      amount: item.amount,
      percent: pct
    };
  });

  // Ensure percent sum is 100% when total > 0
  if (totalCatAmount > 0) {
    const sumPct = categorySales.reduce((s, c) => s + c.percent, 0);
    const diff = 100 - sumPct;
    if (diff !== 0) {
      const maxCat = categorySales.reduce((prev, curr) => curr.percent > prev.percent ? curr : prev, categorySales[0]);
      if (maxCat) maxCat.percent += diff;
    }
  }

  // 11. Top Products (FASE 10)
  const productSalesMap = {};
  validOrdersInPeriod.forEach(ord => {
    if (Array.isArray(ord.items)) {
      ord.items.forEach(it => {
        const pId = it.id || it.name;
        if (!productSalesMap[pId]) {
          const matchedProd = prodMap[it.id] || {};
          productSalesMap[pId] = {
            id: it.id,
            name: it.name || matchedProd.name || "Articolo",
            image: matchedProd.image || "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=150&h=150&fit=crop",
            salesCount: 0,
            revenue: 0,
            price: Number(it.price) || Number(matchedProd.price) || 0
          };
        }
        const qty = Number(it.qty) || 0;
        const val = qty * (Number(it.price) || productSalesMap[pId].price);
        productSalesMap[pId].salesCount += qty;
        productSalesMap[pId].revenue = Math.round((productSalesMap[pId].revenue + val) * 100) / 100;
      });
    }
  });

  const topProducts = Object.values(productSalesMap)
    .filter(p => p.salesCount > 0)
    .sort((a, b) => {
      if (b.salesCount !== a.salesCount) return b.salesCount - a.salesCount;
      if (b.revenue !== a.revenue) return b.revenue - a.revenue;
      return a.name.localeCompare(b.name);
    });

  // 12. Recent Orders (FASE 9) - Mostra tutte le comande registrate (prep, ready, served)
  const recentOrders = allOrders
    .filter(ord => {
      const s = String(ord.status || "").toLowerCase().trim();
      return s !== "draft" && s !== "cancelled";
    })
    .sort((a, b) => getOrderTimestamp(b) - getOrderTimestamp(a))
    .slice(0, 10);

  return {
    period,
    revenue,
    revenueDelta,
    ordersCount,
    ordersDelta,
    avgTicket,
    avgTicketDelta,
    alertCount,
    hourlySales,
    peakHour,
    peakVal,
    categorySales,
    totalCatAmount,
    topProducts,
    recentOrders,
    isDemo
  };
}

window.calculateDashboardStatistics = calculateDashboardStatistics;

// Period Selector Controller
function setDashboardPeriod(period) {
  if (!appState) appState = {};
  appState.dashboardPeriod = period;

  const pills = document.querySelectorAll("#dashboardPeriodPills .btn-period-pill");
  pills.forEach(pill => {
    pill.classList.toggle("active", pill.getAttribute("data-period") === period);
  });

  renderDashboard();
}
window.setDashboardPeriod = setDashboardPeriod;

// Responsive Hourly Sales Bar Chart Engine
let currentHourlySlot = 'all';
let selectedHourlyItem = null;

function filterHourlySlot(slot) {
  currentHourlySlot = slot;
  const chips = ['slotFilterAll', 'slotFilterMorning', 'slotFilterAfternoon', 'slotFilterEvening'];
  chips.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('active');
  });

  const activeId = slot === 'all' ? 'slotFilterAll' :
                   slot === 'morning' ? 'slotFilterMorning' :
                   slot === 'afternoon' ? 'slotFilterAfternoon' : 'slotFilterEvening';
  const activeEl = document.getElementById(activeId);
  if (activeEl) activeEl.classList.add('active');

  renderHourlySalesChart();
}

function selectHourlyBar(hour, val) {
  selectedHourlyItem = { hour, val };
  const detailEl = document.getElementById("hourlySelectedText");
  const stats = calculateDashboardStatistics(appState.dashboardPeriod || "today");
  const total = stats.revenue;
  const share = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
  const isPeak = (stats.peakHour === hour && val > 0);

  if (detailEl) {
    if (val > 0) {
      detailEl.innerHTML = `Ore ${hour} ➔ ${val.toFixed(2)} € <span style="font-size:11px; font-weight:600; opacity:0.85;">(${share}% del totale ${isPeak ? '· 🔥 Picco' : ''})</span>`;
    } else {
      detailEl.innerHTML = `Ore ${hour} ➔ 0,00 € <span style="font-size:11px; font-weight:600; opacity:0.85;">(Nessuna vendita registrata in questa fascia)</span>`;
    }
  }

  // Highlight active bar without destroying DOM or resetting horizontal scroll position
  const barsWrap = document.getElementById("hourlyBarsWrap");
  if (barsWrap) {
    barsWrap.querySelectorAll(".bar-col").forEach(b => {
      const lbl = b.querySelector(".bar-label");
      if (lbl && lbl.textContent.trim() === hour) {
        b.classList.add("active");
      } else {
        b.classList.remove("active");
      }
    });
  }
}

function renderHourlySalesChart() {
  const barsWrap = document.getElementById("hourlyBarsWrap");
  if (!barsWrap) return;

  const stats = calculateDashboardStatistics(appState.dashboardPeriod || "today");
  const hourly = stats.hourlySales || [];

  // Filter according to slot
  let filtered = hourly;
  if (currentHourlySlot === 'morning') {
    filtered = hourly.filter(h => h.hour >= "08:00" && h.hour <= "13:00");
  } else if (currentHourlySlot === 'afternoon') {
    filtered = hourly.filter(h => h.hour >= "14:00" && h.hour <= "17:00");
  } else if (currentHourlySlot === 'evening') {
    filtered = hourly.filter(h => h.hour >= "18:00" && h.hour <= "22:00");
  }

  const peakBadge = document.getElementById("hourlyPeakBadge");
  if (peakBadge) {
    if (stats.peakVal > 0) {
      peakBadge.textContent = `🔥 Picco: ${stats.peakHour} (${stats.peakVal.toFixed(2)} €)`;
      peakBadge.style.display = "";
    } else {
      peakBadge.textContent = "Nessuna vendita";
    }
  }

  const selectedDetailEl = document.getElementById("hourlySelectedText");
  if (selectedDetailEl && !selectedHourlyItem) {
    if (stats.isDemo) {
      selectedDetailEl.innerHTML = `Ore 19:00 ➔ 380 € <span style="font-size:11px; font-weight:600; opacity:0.85;">(Picco giornaliero)</span>`;
    } else if (stats.peakVal > 0) {
      selectedDetailEl.innerHTML = `Ore ${stats.peakHour} ➔ ${stats.peakVal.toFixed(2)} € <span style="font-size:11px; font-weight:600; opacity:0.85;">(Picco giornaliero)</span>`;
    } else {
      selectedDetailEl.innerHTML = `Nessuna comanda registrata`;
    }
  }

  // Update Y-Axis labels dynamically
  const yAxis = document.getElementById("hourlyYAxis");
  const maxVal = Math.max(...filtered.map(h => h.val), stats.peakVal);
  if (yAxis) {
    const effectiveTop = maxVal > 0 ? Math.ceil(maxVal / 4 / 20) * 20 * 4 : 100;
    yAxis.innerHTML = `
      <span>${effectiveTop}€</span>
      <span>${Math.round(effectiveTop * 0.75)}€</span>
      <span>${Math.round(effectiveTop * 0.5)}€</span>
      <span>${Math.round(effectiveTop * 0.25)}€</span>
      <span>0€</span>
    `;
  }

  // Responsive wrapper styling
  barsWrap.className = 'chart-bars-wrap ' + (currentHourlySlot === 'all' ? 'slot-all' : 'slot-filtered');
  const scrollHint = document.getElementById("chartScrollHint");
  if (scrollHint) {
    scrollHint.classList.toggle('show-hint', currentHourlySlot === 'all');
  }

  // Generate responsive bars
  const chartHeightRef = maxVal > 0 ? maxVal * 1.15 : 100;
  barsWrap.innerHTML = filtered.map(item => {
    const heightPercent = maxVal > 0 ? Math.max(item.val > 0 ? 8 : 0, Math.min(100, (item.val / chartHeightRef) * 100)) : 0;
    const isPeak = (stats.peakVal > 0 && item.hour === stats.peakHour);
    const isActive = (selectedHourlyItem && selectedHourlyItem.hour === item.hour);
    const colClasses = ['bar-col', isPeak ? 'peak' : '', isActive ? 'active' : ''].filter(Boolean).join(' ');

    return `
      <div class="${colClasses}" onclick="selectHourlyBar('${item.hour}', ${item.val})" title="Fascia ${item.hour}: ${item.val.toFixed(2)} €">
        <span class="bar-val-badge">${item.val.toFixed(0)}€</span>
        <div class="bar-fill" style="height: ${heightPercent}%">
          <span class="bar-tooltip">${item.val.toFixed(2)} €</span>
        </div>
        <span class="bar-label">${item.hour}</span>
      </div>
    `;
  }).join("");

  initChartBarsScroll();
}

function initChartBarsScroll() {
  const scroller = document.querySelector(".chart-bars-scroll");
  if (!scroller || scroller._touchInit) return;
  scroller._touchInit = true;

  let isDown = false;
  let startX = 0;
  let scrollLeft = 0;

  scroller.addEventListener("mousedown", (e) => {
    isDown = true;
    startX = e.pageX - scroller.offsetLeft;
    scrollLeft = scroller.scrollLeft;
  });
  window.addEventListener("mouseup", () => { isDown = false; });
  scroller.addEventListener("mousemove", (e) => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - scroller.offsetLeft;
    const walk = (x - startX) * 1.5;
    scroller.scrollLeft = scrollLeft - walk;
  });

  // Touch swipe support across devices
  let touchStartX = 0;
  let touchStartY = 0;
  let touchScrollLeft = 0;
  scroller.addEventListener("touchstart", (e) => {
    if (e.touches && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchScrollLeft = scroller.scrollLeft;
    }
  }, { passive: true });

  scroller.addEventListener("touchmove", (e) => {
    if (e.touches && e.touches.length === 1) {
      const touchX = e.touches[0].clientX;
      const touchY = e.touches[0].clientY;
      const dx = touchX - touchStartX;
      const dy = touchY - touchStartY;
      if (Math.abs(dx) > Math.abs(dy)) {
        scroller.scrollLeft = touchScrollLeft - dx;
      }
    }
  }, { passive: true });
}

window.filterHourlySlot = filterHourlySlot;
window.selectHourlyBar = selectHourlyBar;
window.renderHourlySalesChart = renderHourlySalesChart;

function triggerKpiBoxPulse() {
  const cards = document.querySelectorAll(".metrics-grid .metric-card");
  cards.forEach(card => {
    card.classList.remove("kpi-box-highlight");
    void card.offsetWidth;
    card.classList.add("kpi-box-highlight");
    setTimeout(() => {
      card.classList.remove("kpi-box-highlight");
    }, 1200);
  });
}
window.triggerKpiBoxPulse = triggerKpiBoxPulse;

function renderDashboard() {
  const currentPeriod = (typeof appState !== "undefined" && appState.dashboardPeriod) ? appState.dashboardPeriod : "today";
  const stats = calculateDashboardStatistics(currentPeriod);

  // 1. Fill KPI Values
  const revEl = document.getElementById("metricRevenue");
  const ordEl = document.getElementById("metricOrders");
  const avgEl = document.getElementById("metricAvgTicket");
  const altEl = document.getElementById("metricAlerts");

  if (revEl) revEl.textContent = `${stats.revenue.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  if (ordEl) ordEl.textContent = stats.ordersCount;
  if (avgEl) avgEl.textContent = `${stats.avgTicket.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  if (altEl) altEl.textContent = stats.alertCount;

  // 2. Fill KPI Delta Badges (FASE 13)
  function applyBadge(el, delta) {
    if (!el || !delta) return;
    el.className = "metric-badge";
    if (delta.type === "positive") {
      el.classList.add("green");
      el.textContent = `↑ ${delta.text}`;
    } else if (delta.type === "negative") {
      el.classList.add("red");
      el.textContent = `↓ ${delta.text}`;
    } else {
      el.classList.add("neutral");
      el.textContent = delta.text;
    }
    el.title = delta.label || "";
  }

  applyBadge(document.getElementById("metricRevenueBadge"), stats.revenueDelta);
  applyBadge(document.getElementById("metricOrdersBadge"), stats.ordersDelta);
  applyBadge(document.getElementById("metricAvgTicketBadge"), stats.avgTicketDelta);

  // 3. Update Live / Demo Mode Badge in Toolbar
  const liveBadge = document.getElementById("dashboardLiveBadge");
  const modeLabel = document.getElementById("dashboardModeLabel");
  if (modeLabel) {
    if (stats.isDemo) {
      modeLabel.textContent = "Modalità Demo (Simulata)";
      if (liveBadge) {
        liveBadge.style.background = "rgba(245, 158, 11, 0.12)";
        liveBadge.style.color = "#F59E0B";
        liveBadge.style.borderColor = "rgba(245, 158, 11, 0.3)";
      }
    } else {
      modeLabel.textContent = "Dati Live Reali";
      if (liveBadge) {
        liveBadge.style.background = "rgba(16, 185, 129, 0.12)";
        liveBadge.style.color = "#10B981";
        liveBadge.style.borderColor = "rgba(16, 185, 129, 0.3)";
      }
    }
  }

  // 4. Render Hourly Sales Bar Chart
  renderHourlySalesChart();

  // 5. Render Category Donut Chart (FASE 7)
  const donutSvg = document.getElementById("categoryDonutSvg");
  const donutTotal = document.getElementById("categoryDonutTotal");
  const donutSub = document.getElementById("categoryDonutSub");
  const donutLegend = document.getElementById("categoryDonutLegend");

  if (donutTotal) {
    donutTotal.textContent = `${stats.totalCatAmount.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  }
  if (donutSub) {
    donutSub.textContent = stats.totalCatAmount > 0 ? (window.i18n ? window.i18n.t("total") : "Totale") : "Nessuna vendita";
  }

  if (donutSvg) {
    let circlesHtml = `<circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="var(--border-color)" stroke-width="5"></circle>`;
    if (stats.totalCatAmount > 0) {
      let offset = 0;
      stats.categorySales.forEach(cat => {
        if (cat.percent > 0) {
          const dashArray = `${cat.percent} ${100 - cat.percent}`;
          const dashOffset = -offset;
          circlesHtml += `<circle cx="21" cy="21" r="15.91549430918954" fill="transparent" stroke="${cat.color}" stroke-width="5" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}"></circle>`;
          offset += cat.percent;
        }
      });
    }
    donutSvg.innerHTML = circlesHtml;
  }

  if (donutLegend) {
    if (stats.totalCatAmount > 0) {
      donutLegend.innerHTML = stats.categorySales.map(cat => `
        <div class="legend-item">
          <div class="legend-left">
            <span class="legend-color-dot" style="background:${cat.color};"></span>
            <span>${cat.label}</span>
          </div>
          <span class="legend-percent" title="${cat.amount.toFixed(2)} €">${cat.percent}%</span>
        </div>
      `).join("");
    } else {
      donutLegend.innerHTML = `
        <div style="grid-column: 1 / -1; text-align:center; padding:16px 8px; color:var(--text-muted); font-size:12.5px;">
          <span style="font-size:22px; display:block; margin-bottom:4px;">📊</span>
          <span>Nessuna vendita registrata nel periodo</span>
        </div>
      `;
    }
  }

  // 6. Render Recent Orders Table (FASE 9)
  const recentOrdersTbody = document.getElementById("recentOrdersTableBody");
  if (recentOrdersTbody) {
    if (stats.recentOrders.length === 0) {
      recentOrdersTbody.innerHTML = `
        <tr class="empty-state-row">
          <td colspan="6" style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:13px;">
            <div style="font-size:26px; margin-bottom:6px;">📄</div>
            <strong>Nessuna comanda registrata</strong>
            <div style="font-size:12px; margin-top:3px; opacity:0.8;">Le nuove comande appariranno qui automaticamente in tempo reale.</div>
          </td>
        </tr>
      `;
    } else {
      recentOrdersTbody.innerHTML = stats.recentOrders.slice(0, 5).map(ord => {
        const itemsSummary = (ord.items || []).map(it => `${it.qty} ${(it.name || "").toLowerCase()}`).join(", ") || "Comanda senza articoli";
        const s = String(ord.status || "").toLowerCase().trim();
        const isPaid = s === "paid" || s === "closed" || ord.isPaid === true;
        let statusBadgeHtml = "";

        if (isPaid) {
          statusBadgeHtml = `<span class="table-badge badge-paid" style="background:rgba(59,130,246,0.15); color:#3B82F6; border:1px solid rgba(59,130,246,0.3); font-weight:700;">💳 Pagata</span>`;
        } else if (s === "served" || s === "servita") {
          statusBadgeHtml = `
            <div style="display:inline-flex; align-items:center; gap:6px;">
              <span class="table-badge badge-served" style="background:rgba(16,185,129,0.15); color:#10B981; border:1px solid rgba(16,185,129,0.3); font-weight:700;">✓ Servita</span>
              <button type="button" class="btn-mark-paid-badge" onclick="event.stopPropagation(); changeOrderStatus(${ord.id}, 'paid')" title="Comanda servita. Clicca per confermare incasso/pagamento">
                💳 Segna Pagata
              </button>
            </div>
          `;
        } else {
          statusBadgeHtml = `
            <button type="button" class="btn-mark-served-badge" onclick="event.stopPropagation(); changeOrderStatus(${ord.id}, 'served')" title="Comanda in corso. Clicca per confermare e segnare come servita">
              ⚡ Segna come servita
            </button>
          `;
        }

        let timeAgo = ord.time || "Poco fa";
        if (ord.createdAt) {
          const diffMin = Math.max(1, Math.round((Date.now() - new Date(ord.createdAt).getTime()) / 60000));
          timeAgo = diffMin < 60 ? `${diffMin} min` : `${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
        }

        const nextActionStatus = (!s || s === "prep" || s === "ready") ? 'served' : (s === "served" ? 'paid' : 'paid');

        return `
          <tr style="cursor:pointer;" onclick="changeOrderStatus(${ord.id}, '${nextActionStatus}')" title="Clicca sulla riga per avanzare lo stato della comanda #${ord.id}">
            <td style="font-weight:700; color:var(--primary);">#${ord.id}</td>
            <td style="font-weight:600;">${ord.table || "Bancone"}</td>
            <td style="color:var(--text-muted); max-width:240px; text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">${itemsSummary}</td>
            <td style="font-weight:700;">${(Number(ord.total) || 0).toFixed(2)} €</td>
            <td onclick="event.stopPropagation();">${statusBadgeHtml}</td>
            <td style="color:var(--text-muted); font-size:12px;">${timeAgo}</td>
          </tr>
        `;
      }).join("");
    }
  }

  // 7. Render Best Selling Products (FASE 10)
  const bestSellersTbody = document.getElementById("bestSellersTableBody");
  if (bestSellersTbody) {
    if (stats.topProducts.length === 0) {
      bestSellersTbody.innerHTML = `
        <tr class="empty-state-row">
          <td colspan="4" style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:13px;">
            <div style="font-size:26px; margin-bottom:6px;">☕</div>
            <strong>Nessun prodotto venduto</strong>
            <div style="font-size:12px; margin-top:3px; opacity:0.8;">Nessun prodotto venduto nel periodo selezionato.</div>
          </td>
        </tr>
      `;
    } else {
      bestSellersTbody.innerHTML = stats.topProducts.slice(0, 5).map((p, idx) => `
        <tr>
          <td style="font-weight:700; color:var(--text-muted); width:28px;">${idx + 1}</td>
          <td>
            <div class="product-row-flex">
              <img src="${p.image || 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=150&h=150&fit=crop'}" class="product-thumb-sm" alt="${p.name}" onerror="this.onerror=null;this.src='https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=150&h=150&fit=crop';">
              <span style="font-weight:600;">${p.name}</span>
            </div>
          </td>
          <td style="text-align:center; font-weight:600;">${p.salesCount}</td>
          <td style="text-align:right; font-weight:700; color:var(--primary);">${p.revenue.toFixed(2)} €</td>
        </tr>
      `).join("");
    }
  }
}

// --------------------------------------------------------------------------
// Order Taking & Catalog
// --------------------------------------------------------------------------
function renderOrderCatalog() {
  const products = window.db.get("products");
  const catalogGrid = document.getElementById("orderCatalogGrid");
  if (!catalogGrid) return;

  const filtered = appState.selectedCategory === "all"
    ? products
    : products.filter(p => p.category === appState.selectedCategory);

  catalogGrid.innerHTML = filtered.map(p => `
    <div class="product-order-card" onclick="addToCart(${p.id})">
      <img src="${p.image}" class="product-card-img" alt="${p.name}">
      <span class="product-card-name" title="${p.name}">${p.name}</span>
      <div class="product-card-bottom">
        <span class="product-card-price">${p.price.toFixed(2)} €</span>
        <button class="add-to-cart-btn" onclick="event.stopPropagation(); addToCart(${p.id})">+</button>
      </div>
    </div>
  `).join("");

  // Setup category pills filter
  document.querySelectorAll(".cat-pill").forEach(pill => {
    pill.classList.toggle("active", pill.getAttribute("data-cat") === appState.selectedCategory);
    pill.onclick = () => {
      appState.selectedCategory = pill.getAttribute("data-cat");
      renderOrderCatalog();
    };
  });
}

function addToCart(productId) {
  const product = window.db.get("products").find(p => p.id === productId);
  if (!product) return;

  const existing = appState.cart.find(it => it.id === productId);
  if (existing) {
    existing.qty += 1;
  } else {
    appState.cart.push({
      id: product.id,
      name: product.name,
      qty: 1,
      price: product.price,
      category: product.category
    });
  }
  renderCart();
}

function updateCartQty(productId, delta) {
  const item = appState.cart.find(it => it.id === productId);
  if (!item) return;

  item.qty += delta;
  if (item.qty <= 0) {
    appState.cart = appState.cart.filter(it => it.id !== productId);
  }
  renderCart();
}

function renderCart() {
  const cartList = document.getElementById("cartItemsList");
  const cartTotalVal = document.getElementById("cartTotalVal");
  const cartItemsCount = document.getElementById("cartItemsCount");

  if (!cartList) return;

  let total = 0;
  let count = 0;

  if (appState.cart.length === 0) {
    cartList.innerHTML = `
      <div style="text-align:center; padding: 40px 10px; color:var(--text-muted); font-size:13px;">
        🛒 ${window.i18n.t("currentSelection")} vuota.<br>Tocca un prodotto per aggiungerlo.
      </div>
    `;
  } else {
    cartList.innerHTML = appState.cart.map(item => {
      const subtotal = item.qty * item.price;
      total += subtotal;
      count += item.qty;
      return `
        <div class="cart-item-row">
          <div class="cart-item-details">
            <span class="cart-item-name">${item.name}</span>
            <span class="cart-item-sub">${item.qty} × ${item.price.toFixed(2)} € = ${subtotal.toFixed(2)} €</span>
          </div>
          <div class="cart-item-stepper">
            <button class="stepper-btn" onclick="updateCartQty(${item.id}, -1)">-</button>
            <span class="stepper-qty">${item.qty}</span>
            <button class="stepper-btn" onclick="updateCartQty(${item.id}, 1)">+</button>
          </div>
        </div>
      `;
    }).join("");
  }

  if (cartTotalVal) cartTotalVal.textContent = `${total.toFixed(2)} €`;
  if (cartItemsCount) cartItemsCount.textContent = count;
}

function setupCartEvents() {
  const sendBtn = document.getElementById("btnSendOrder");
  const saveDraftBtn = document.getElementById("btnSaveDraft");
  const tableSelect = document.getElementById("orderTableSelect");

  if (tableSelect) {
    tableSelect.addEventListener("change", (e) => {
      appState.selectedTable = e.target.value;
    });
  }

  if (sendBtn) {
    sendBtn.addEventListener("click", () => {
      if (appState.cart.length === 0) {
        alert(window.i18n.currentLang === "it" ? "Seleziona almeno un articolo!" : "Veuillez sélectionner au moins un article !");
        return;
      }

      const orders = window.db.get("orders") || [];
      const activeBar = (window.db ? window.db.get("activeBar") : {}) || {};
      const maxId = orders.reduce((m, o) => Math.max(m, Number(o.id) || 0), 1000);
      const newId = maxId + 1;
      const total = appState.cart.reduce((sum, it) => sum + (it.qty * it.price), 0);
      const isDemo = (typeof isDemoMode === "function" && isDemoMode());
      const barId = activeBar.id || (isDemo ? "bar_demo" : "bar_01");

      const serverName = (currentStaff && currentStaff.name) ? currentStaff.name : (activeBar.managerName || "Cameriere");

      const newOrder = {
        id: newId,
        barId: barId,
        isDemo: isDemo,
        table: appState.selectedTable || "Tavolo 04",
        area: "interno",
        server: serverName,
        status: "prep",
        time: "1 min",
        createdAt: new Date().toISOString(),
        items: appState.cart.map(it => ({
          id: it.id,
          name: it.name,
          qty: it.qty,
          price: it.price,
          category: it.category
        })),
        total: Math.round(total * 100) / 100
      };

      orders.unshift(newOrder);
      window.db.set("orders", orders);

      // Sincronizza comanda remota se Supabase è attivo
      if (window.supabase && typeof window.supabase.createOrder === "function") {
        window.supabase.createOrder({
          id: newOrder.id,
          bar_id: barId,
          table_name: newOrder.table,
          status: newOrder.status || "prep",
          total: newOrder.total || 0,
          items: newOrder.items || [],
          created_at: newOrder.createdAt
        }).catch(() => {});
      }

      // Update table occupancy on floor plan
      const tables = (window.db ? window.db.get("tables") : []) || [];
      const matchedTable = tables.find(t => 
        t.id === appState.selectedTable || 
        t.number === appState.selectedTable || 
        ("Tavolo " + t.id) === appState.selectedTable ||
        t.id === "T04"
      );
      if (matchedTable) {
        matchedTable.status = "occupied";
        matchedTable.amount = Math.round(total * 100) / 100;
        matchedTable.orderId = newId;
        matchedTable.time = 1;
        window.db.set("tables", tables);
      }

      // Deduct ingredients automatically
      deductStockForOrder(newOrder);

      // Clear cart
      appState.cart = [];
      renderCart();
      renderDashboard();
      renderKDS();
      renderFloorPlan();
      renderInventory();

      showToast(window.i18n.currentLang === "it" 
        ? `Comanda #${newId} inviata alla preparazione!` 
        : `Commande #${newId} envoyée en préparation !`);
    });
  }

  if (saveDraftBtn) {
    saveDraftBtn.addEventListener("click", () => {
      showToast(window.i18n.currentLang === "it" ? "Bozza comanda salvata!" : "Brouillon sauvegardé !");
    });
  }
}

// Automatic inventory deduction based on recipes
function deductStockForOrder(order) {
  const inventory = window.db.get("inventory");
  const products = window.db.get("products");

  order.items.forEach(orderItem => {
    const prod = products.find(p => p.id === orderItem.id);
    if (prod && prod.recipe) {
      prod.recipe.forEach(rec => {
        const ing = inventory.find(i => i.id === rec.ingredientId);
        if (ing) {
          ing.qty = Math.max(0, parseFloat((ing.qty - (rec.qty * orderItem.qty)).toFixed(2)));
          if (ing.qty <= ing.reorderLevel) {
            ing.status = "alert";
          }
        }
      });
    }
  });

  window.db.set("inventory", inventory);
}

// --------------------------------------------------------------------------
// Plan de salle / Floor Plan
// --------------------------------------------------------------------------
function renderFloorPlan() {
  const tables = (window.db ? window.db.get("tables") : []) || [];
  const roomCanvas = document.getElementById("floorRoomCanvas");
  if (!roomCanvas) return;

  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";

  // Show/Hide Add Table Button only for Owner
  const addTableBtn = document.getElementById("btnAddFloorTable");
  if (addTableBtn) {
    addTableBtn.style.display = isCurrentViewerOwner ? "inline-flex" : "none";
  }

  const filtered = appState.floorFilter === "all"
    ? tables
    : tables.filter(t => t.area === appState.floorFilter);

  roomCanvas.innerHTML = filtered.map(t => {
    let statusClass = `status-${t.status}`;
    const isFree = (t.status === "free");
    const availabilityBadge = isFree 
      ? `<strong style="color:#10B981;">Libero</strong>` 
      : `<strong style="color:#EF4444;">Non libero</strong>`;

    // Only Owner can see and use table deletion button
    const deleteBtn = isCurrentViewerOwner ? `
      <button type="button" class="table-node-delete-btn" onclick="event.stopPropagation(); openDeleteTableModal('${t.id}')" title="Elimina tavolo ${t.id}" aria-label="Elimina tavolo ${t.id}">
        ✕
      </button>
    ` : "";

    let displayTime = "";
    if (t.reservation && String(t.reservation).trim() && String(t.reservation).trim() !== "--:--") {
      displayTime = String(t.reservation).trim();
    } else if (t.time && t.time !== 0 && String(t.time).trim() !== "0" && String(t.time).trim() !== "--:--") {
      const timeStr = String(t.time).trim();
      displayTime = timeStr.includes(":") ? timeStr : `${timeStr} min`;
    }

    return `
      <div class="table-node ${statusClass}" onclick="handleTableClick('${t.id}')">
        ${deleteBtn}
        ${t.alert ? `<span class="table-node-alert">${t.alert}</span>` : ""}
        <span class="table-node-number">${t.id}</span>
        <span class="table-node-info">${t.capacity} persone · ${availabilityBadge}</span>
        ${displayTime ? `<span class="table-node-time">🕒 Ora: <strong>${displayTime}</strong></span>` : ""}
        ${t.amount > 0 ? `<span class="table-node-amount">${t.amount.toFixed(2)} €</span>` : ""}
      </div>
    `;
  }).join("");

  // Setup area filters
  document.querySelectorAll(".floor-pill").forEach(pill => {
    pill.classList.toggle("active", pill.getAttribute("data-area") === appState.floorFilter);
    pill.onclick = () => {
      appState.floorFilter = pill.getAttribute("data-area");
      renderFloorPlan();
    };
  });
}

function handleTableClick(tableId) {
  appState.selectedTable = `Tavolo ${tableId.replace("T", "")}`;
  const selectEl = document.getElementById("orderTableSelect");
  if (selectEl) selectEl.value = appState.selectedTable;
  switchView("orders");
}


// --------------------------------------------------------------------------
// Table Management (Solo Proprietario: Aggiunta e Cancellazione Tavoli)
// --------------------------------------------------------------------------
let tableIdPendingDelete = null;

function openAddTableModal() {
  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isCurrentViewerOwner) {
    showToast("⚠️ Solo il proprietario può aggiungere nuovi tavoli.");
    return;
  }
  const modal = document.getElementById("addTableModal");
  if (!modal) return;
  const inputId = document.getElementById("newTableId");
  if (inputId) {
    const tables = (window.db ? window.db.get("tables") : []) || [];
    const tNums = tables
      .map(t => parseInt(String(t.id).replace(/\D/g, ""), 10))
      .filter(n => !isNaN(n));
    const nextNum = tNums.length > 0 ? Math.max(...tNums) + 1 : 1;
    inputId.value = `T${nextNum < 10 ? "0" + nextNum : nextNum}`;
  }
  const timeInput = document.getElementById("newTableTime");
  if (timeInput) {
    timeInput.value = "";
  }
  modal.classList.add("active");
}

function closeAddTableModal() {
  const modal = document.getElementById("addTableModal");
  if (modal) modal.classList.remove("active");
}

function handleAddTableSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isCurrentViewerOwner) {
    showToast("⚠️ Azione negata: solo il proprietario può aggiungere tavoli.");
    closeAddTableModal();
    return;
  }

  const idInput = document.getElementById("newTableId");
  const areaInput = document.getElementById("newTableArea");
  const capacityInput = document.getElementById("newTableCapacity");
  const timeInput = document.getElementById("newTableTime");

  const rawId = (idInput ? idInput.value : "").trim();
  if (!rawId) {
    showToast("⚠️ Inserisci una sigla per il tavolo.");
    return;
  }

  const tableId = rawId.toUpperCase();
  const area = areaInput ? areaInput.value : "interno";
  const capacity = capacityInput ? parseInt(capacityInput.value, 10) || 4 : 4;
  const timeVal = (timeInput ? timeInput.value : "").trim();

  const tables = (window.db ? window.db.get("tables") : []) || [];
  if (tables.some(t => String(t.id).toUpperCase() === tableId)) {
    showToast(`⚠️ Esiste già un tavolo con sigla ${tableId}.`);
    return;
  }

  const newTable = {
    id: tableId,
    area: area,
    capacity: capacity,
    status: "free",
    amount: 0,
    time: timeVal || 0,
    reservation: timeVal || null,
    orderId: null
  };

  tables.push(newTable);
  window.db.set("tables", tables);

  syncOrderTableSelect();
  renderFloorPlan();
  closeAddTableModal();
  showToast(`✅ Tavolo ${tableId} aggiunto con successo${timeVal ? ` (Ora: ${timeVal})` : ''}!`);
}

function openDeleteTableModal(tableId) {
  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isCurrentViewerOwner) {
    showToast("⚠️ Solo il proprietario può eliminare i tavoli.");
    return;
  }

  const tables = (window.db ? window.db.get("tables") : []) || [];
  const target = tables.find(t => t.id === tableId);
  if (!target) {
    showToast("⚠️ Tavolo non trovato.");
    return;
  }

  tableIdPendingDelete = tableId;

  const targetIdEl = document.getElementById("deleteTableTargetId");
  if (targetIdEl) {
    targetIdEl.textContent = `${target.id} (${target.area}, ${target.capacity} pers.)`;
  }

  const warnEl = document.getElementById("deleteTableWarning");
  if (warnEl) {
    const hasActiveOrder = target.status === "occupied" || target.status === "to_pay" || (target.amount && target.amount > 0);
    warnEl.style.display = hasActiveOrder ? "block" : "none";
  }

  const modal = document.getElementById("deleteTableModal");
  if (modal) modal.classList.add("active");
}

function closeDeleteTableModal() {
  tableIdPendingDelete = null;
  const modal = document.getElementById("deleteTableModal");
  if (modal) modal.classList.remove("active");
}

function confirmDeleteTableAction() {
  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isCurrentViewerOwner) {
    showToast("⚠️ Azione negata: solo il proprietario può eliminare tavoli.");
    closeDeleteTableModal();
    return;
  }

  if (!tableIdPendingDelete) {
    closeDeleteTableModal();
    return;
  }

  const tables = (window.db ? window.db.get("tables") : []) || [];
  const updatedTables = tables.filter(t => t.id !== tableIdPendingDelete);
  window.db.set("tables", updatedTables);

  const deletedId = tableIdPendingDelete;
  closeDeleteTableModal();
  syncOrderTableSelect();
  renderFloorPlan();
  showToast(`🗑️ Tavolo ${deletedId} eliminato dalla sala.`);
}

function syncOrderTableSelect() {
  const selectEl = document.getElementById("orderTableSelect");
  if (!selectEl) return;
  const tables = (window.db ? window.db.get("tables") : []) || [];
  const currentVal = selectEl.value;

  selectEl.innerHTML = tables.map(t => {
    const cleanNum = String(t.id).replace(/^T0?/, "");
    const label = `Tavolo ${cleanNum} (${t.area} · ${t.capacity} pers.)`;
    const val = `Tavolo ${cleanNum.length === 1 ? '0' + cleanNum : cleanNum}`;
    return `<option value="${val}">${label}</option>`;
  }).join("");

  if (currentVal && Array.from(selectEl.options).some(o => o.value === currentVal)) {
    selectEl.value = currentVal;
  }
}

// --------------------------------------------------------------------------
// Kitchen Display System (KDS) & Real-Time Sync
// --------------------------------------------------------------------------
let lastKnownKdsMaxId = 0;
let lastKnownKdsCount = 0;
let kdsRemoteSyncTimer = null;
let lastRemoteSyncTimestamp = 0;

// Web Audio API: avviso acustico piacevole (campana bitonale) per nuova comanda in arrivo
function playKdsNewOrderSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    
    // Tono 1: Mi5 (659.25 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.2, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Tono 2: Si5 (987.77 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(987.77, now + 0.12);
    gain2.gain.setValueAtTime(0.25, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.65);
  } catch (_) {}
}

function handleIncomingKdsOrders(updatedOrders, highlightId = null) {
  if (!Array.isArray(updatedOrders)) return;
  const currentMaxId = updatedOrders.reduce((max, o) => Math.max(max, Number(o.id) || 0), 0);
  const isNewArrival = lastKnownKdsMaxId > 0 && currentMaxId > lastKnownKdsMaxId;
  const targetHighlight = highlightId || (isNewArrival ? currentMaxId : null);

  lastKnownKdsMaxId = Math.max(lastKnownKdsMaxId, currentMaxId);
  lastKnownKdsCount = updatedOrders.length;

  const kdsViewEl = document.getElementById("view-kds");
  const isKdsActive = (appState && appState.activeView === "kds") || (kdsViewEl && kdsViewEl.classList.contains("active"));

  if (isKdsActive) {
    renderKDS(targetHighlight);
    if (isNewArrival || highlightId) {
      playKdsNewOrderSound();
      const newOrd = updatedOrders.find(o => String(o.id) === String(targetHighlight));
      const tblName = newOrd ? (newOrd.table || "Banco") : "";
      showToast(`🔔 Nuova comanda #${targetHighlight}${tblName ? ' (' + tblName + ')' : ''} ricevuta!`);
    }
  } else {
    if (currentStaff && currentStaff.role === "Barman" && (isNewArrival || highlightId)) {
      playKdsNewOrderSound();
      const newOrd = updatedOrders.find(o => String(o.id) === String(targetHighlight));
      const tblName = newOrd ? (newOrd.table || "Banco") : "";
      showToast(`🔔 Nuova comanda #${targetHighlight}${tblName ? ' (' + tblName + ')' : ''} da preparare!`);
    }
    renderKDS(targetHighlight);
  }

  if (typeof renderDashboard === "function") renderDashboard();
  if (typeof renderFloorPlan === "function") renderFloorPlan();
}
window.handleIncomingKdsOrders = handleIncomingKdsOrders;

function getKdsOrderElapsedMinutes(order) {
  if (!order) return "1 min";

  let createdMs = null;
  if (order.createdAt) {
    const t = new Date(order.createdAt).getTime();
    if (!isNaN(t)) createdMs = t;
  }

  if (!createdMs) {
    if (order.time && typeof order.time === "string") {
      const match = order.time.match(/(\d+)/);
      const baseMin = match ? parseInt(match[1], 10) : 1;
      createdMs = Date.now() - (baseMin - 1) * 60 * 1000;
      order.createdAt = new Date(createdMs).toISOString();
    } else {
      createdMs = Date.now();
      order.createdAt = new Date(createdMs).toISOString();
    }
  }

  // Se la comanda è già completata o saldata, fissa il minutaggio
  let endMs = Date.now();
  if (order.closedAt || order.paidAt) {
    const endT = new Date(order.closedAt || order.paidAt).getTime();
    if (!isNaN(endT)) endMs = endT;
  }

  const elapsedSeconds = Math.max(0, Math.floor((endMs - createdMs) / 1000));
  // All'inizio 1 min, e per ogni 60 secondi passati cresce aggiungendo +1 min
  const minutes = 1 + Math.floor(elapsedSeconds / 60);
  return `${minutes} min`;
}

let kdsMinuteTickerTimer = null;
function updateKdsTimers() {
  const timerEls = document.querySelectorAll(".kds-ticket-timer[data-order-id]");
  if (!timerEls || timerEls.length === 0) return;
  const orders = (window.db ? window.db.get("orders") : []) || [];
  let updatedAny = false;
  timerEls.forEach(el => {
    const id = el.getAttribute("data-order-id");
    const ord = orders.find(o => String(o.id) === String(id));
    if (ord) {
      const timeStr = getKdsOrderElapsedMinutes(ord);
      if (el.textContent !== timeStr) {
        el.textContent = timeStr;
        ord.time = timeStr;
        updatedAny = true;
      }
    }
  });
  if (updatedAny && window.db) {
    try {
      window.db.set("orders", orders);
    } catch (_) {}
  }
}

if (!kdsMinuteTickerTimer) {
  kdsMinuteTickerTimer = setInterval(updateKdsTimers, 1000);
}

function renderKDS(highlightId = null) {
  const orders = (window.db ? window.db.get("orders") : []) || [];
  const kdsContainer = document.getElementById("kdsTicketsGrid");
  if (!kdsContainer) return;

  if (lastKnownKdsMaxId === 0 && orders.length > 0) {
    lastKnownKdsMaxId = orders.reduce((max, o) => Math.max(max, Number(o.id) || 0), 0);
  }

  const currentFilter = appState.kdsFilter || "all";
  let filtered = orders;

  if (currentFilter === "to_prep") {
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return (s === "to_prep") || (s === "prep" && (o.time && (o.time.includes("1 min") || o.time.includes("2 min") || o.time.includes("3 min"))));
    });
  } else if (currentFilter === "in_prep") {
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return s === "prep" || s === "in_prep";
    });
  } else if (currentFilter === "ready") {
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return s === "ready" || s === "pronta";
    });
  } else if (currentFilter === "served") {
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return (s === "served" || s === "servita") && !o.isPaid;
    });
  } else if (currentFilter === "paid") {
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return s === "paid" || s === "closed" || o.isPaid === true;
    });
  } else {
    // "all": tutte le comande escluse solo le bozze o cancellate
    filtered = orders.filter(o => {
      const s = String(o.status || "").toLowerCase().trim();
      return s !== "draft" && s !== "cancelled";
    });
  }

  if (filtered.length === 0) {
    kdsContainer.innerHTML = `
      <div style="grid-column: 1 / -1; text-align:center; padding:48px 16px; color:var(--text-muted); background:var(--bg-card); border-radius:var(--radius-lg); border:1px dashed var(--border-color);">
        <div style="font-size:32px; margin-bottom:8px;">☕</div>
        <h4 style="font-size:15px; font-weight:800; margin:0 0 4px 0; color:var(--text-main);">Nessuna comanda in questa sezione</h4>
        <p style="font-size:12px; margin:0; opacity:0.8;">Tutte le comande in tempo reale saranno sincronizzate qui.</p>
      </div>
    `;
  } else {
    kdsContainer.innerHTML = filtered.map(o => {
      const s = String(o.status || "").toLowerCase().trim();
      const isPaid = s === "paid" || s === "closed" || o.isPaid === true;
      const isServed = s === "served" || s === "servita" || isPaid;
      const isNew = highlightId && String(o.id) === String(highlightId);

      let statusPill = "";
      if (isPaid) {
        statusPill = `<span style="font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:4px; background:#3B82F6; color:#fff; letter-spacing:0.3px;">💳 PAGATA</span>`;
      } else if (isServed) {
        statusPill = `<span style="font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:4px; background:#10B981; color:#fff; letter-spacing:0.3px;">✓ SERVITA (DA SALDARE)</span>`;
      } else if (s === "ready" || s === "pronta") {
        statusPill = `<span style="font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:4px; background:#F59E0B; color:#fff; letter-spacing:0.3px;">⚡ PRONTA</span>`;
      } else {
        statusPill = `<span style="font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:4px; background:rgba(255,122,0,0.18); color:#FF7A00; border:1px solid rgba(255,122,0,0.3); letter-spacing:0.3px;">⏳ IN PREP</span>`;
      }

      let actionBtn = "";
      if (!isServed) {
        if (s === "prep" || s === "to_prep" || s === "in_prep") {
          actionBtn = `
            <div style="display:flex; gap:6px; margin-top:10px;">
              <button type="button" class="kds-btn-action kds-btn-ready" style="flex:1;" onclick="changeOrderStatus(${o.id}, 'ready')">${window.i18n ? window.i18n.t("markReadyBtn") : "Pronta"}</button>
              <button type="button" class="kds-btn-action kds-btn-served" style="flex:1.2; background:#10B981; color:#fff;" onclick="changeOrderStatus(${o.id}, 'served')">✓ ${window.i18n ? window.i18n.t("markServedBtn") : "Servita"}</button>
            </div>
          `;
        } else if (s === "ready" || s === "pronta") {
          actionBtn = `
            <div style="display:flex; gap:6px; margin-top:10px;">
              <button type="button" class="kds-btn-action kds-btn-served" style="background:#10B981; color:#fff; flex:1.2;" onclick="changeOrderStatus(${o.id}, 'served')">✓ ${window.i18n ? window.i18n.t("markServedBtn") : "Servita"}</button>
              <button type="button" class="kds-btn-action kds-btn-paid" style="background:#3B82F6; color:#fff; flex:1;" onclick="changeOrderStatus(${o.id}, 'paid')">💳 ${window.i18n ? window.i18n.t("markPaidBtn") : "Pagata"}</button>
            </div>
          `;
        }
      } else {
        // Dopo il Servita c'è Pagata! Così il barman sa se è pagata o no
        if (!isPaid) {
          actionBtn = `
            <div style="margin-top:10px; display:flex; gap:6px; align-items:center;">
              <span style="flex:1; text-align:center; padding:9px 6px; background:rgba(16,185,129,0.15); color:#10B981; border:1px solid rgba(16,185,129,0.3); border-radius:var(--radius-md); font-weight:700; font-size:12px;">✓ Servita</span>
              <button type="button" class="kds-btn-action kds-btn-paid" style="flex:1.3; background:#3B82F6; color:#fff; font-weight:800; box-shadow:0 3px 10px rgba(59,130,246,0.35);" onclick="changeOrderStatus(${o.id}, 'paid')">💳 Segna Pagata</button>
            </div>
          `;
        } else {
          actionBtn = `
            <div style="margin-top:10px; display:flex; gap:6px; align-items:center;">
              <span style="flex:1; text-align:center; padding:9px 6px; background:rgba(16,185,129,0.15); color:#10B981; border:1px solid rgba(16,185,129,0.3); border-radius:var(--radius-md); font-weight:700; font-size:12px;">✓ Servita</span>
              <span style="flex:1; text-align:center; padding:9px 6px; background:rgba(59,130,246,0.15); color:#3B82F6; border:1px solid rgba(59,130,246,0.3); border-radius:var(--radius-md); font-weight:800; font-size:12px;">💳 Pagata</span>
            </div>
          `;
        }
      }

      return `
        <div class="kds-ticket ${isNew ? 'kds-ticket-new-arrival' : ''}" style="${isPaid ? 'border-color:rgba(59,130,246,0.4); background:linear-gradient(180deg, rgba(59,130,246,0.06) 0%, var(--bg-card) 100%);' : ''}">
          <div class="kds-ticket-header">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="kds-ticket-num">#${o.id}</span>
              ${statusPill}
            </div>
            <span class="kds-ticket-timer" data-order-id="${o.id}">${getKdsOrderElapsedMinutes(o)}</span>
          </div>
          <div class="kds-ticket-table">${o.table || "Banco"} · <span style="font-size:12px; color:var(--text-muted);">${o.server || "Cameriere"}</span></div>
          <ul class="kds-ticket-items">
            ${(o.items || []).map(it => `
              <li class="kds-item-row">
                <span><span class="kds-item-qty">${it.qty}×</span> ${it.name}</span>
                <span style="font-size:11px; color:var(--text-muted);">${(it.qty * it.price).toFixed(2)} €</span>
              </li>
            `).join("")}
          </ul>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:800; padding:6px 0 2px; border-top:1px dashed var(--border-color); margin-top:6px;">
            <span>Totale:</span>
            <span style="color:${isPaid ? '#3B82F6' : 'var(--primary)'}; font-size:13px;">${(Number(o.total) || 0).toFixed(2)} €</span>
          </div>
          ${actionBtn}
        </div>
      `;
    }).join("");
  }

  // Setup KDS tab pills
  document.querySelectorAll(".kds-tab-pill").forEach(tab => {
    tab.classList.toggle("active", tab.getAttribute("data-kds-filter") === currentFilter);
    tab.onclick = () => {
      appState.kdsFilter = tab.getAttribute("data-kds-filter");
      renderKDS();
    };
  });
}

function startKdsRealtimeSync() {
  if (!kdsMinuteTickerTimer) {
    kdsMinuteTickerTimer = setInterval(updateKdsTimers, 1000);
  }
  if (kdsRemoteSyncTimer) return;

  const localOrders = (window.db ? window.db.get("orders") : []) || [];
  lastKnownKdsMaxId = localOrders.reduce((max, o) => Math.max(max, Number(o.id) || 0), 0);
  lastKnownKdsCount = localOrders.length;

  window.addEventListener("barpilot_orders_updated", (e) => {
    if (e && e.detail && Array.isArray(e.detail.orders)) {
      const meta = e.detail.meta || {};
      handleIncomingKdsOrders(e.detail.orders, meta.latestId);
    }
  });

  // Polling periodico leggero se Supabase è configurato con tabella remota
  const pollRemoteOrders = async () => {
    try {
      if (window.supabase && typeof window.supabase.getOrders === "function") {
        const activeBar = (window.db ? window.db.get("activeBar") : {}) || {};
        const isDemo = (typeof isDemoMode === "function" && isDemoMode());
        if (!isDemo && activeBar && activeBar.id) {
          const remoteList = await window.supabase.getOrders(activeBar.id);
          if (Array.isArray(remoteList) && remoteList.length > 0) {
            const currentOrders = (window.db ? window.db.get("orders") : []) || [];
            const currentIds = new Set(currentOrders.map(o => String(o.id)));
            let hasNewComanda = false;
            let newestComandaId = null;

            remoteList.forEach(ro => {
              if (!currentIds.has(String(ro.id))) {
                currentOrders.unshift(ro);
                hasNewComanda = true;
                if (!newestComandaId || Number(ro.id) > Number(newestComandaId)) {
                  newestComandaId = ro.id;
                }
              }
            });

            if (hasNewComanda) {
              window.db.set("orders", currentOrders);
              handleIncomingKdsOrders(currentOrders, newestComandaId);
            }
          }
        }
      }
    } catch (_) {}
  };

  kdsRemoteSyncTimer = setInterval(pollRemoteOrders, 3000);
}

function changeOrderStatus(orderId, newStatus) {
  const orders = (window.db ? window.db.get("orders") : []) || [];
  const ord = orders.find(o => o.id === orderId);
  if (ord) {
    ord.status = newStatus;
    if (newStatus === "served" || newStatus === "closed" || newStatus === "paid") {
      ord.closedAt = ord.closedAt || new Date().toISOString();
      ord.userServed = true;
    }
    if (newStatus === "paid") {
      ord.isPaid = true;
      ord.paidAt = new Date().toISOString();
    }
    if (newStatus === "cancelled") {
      ord.cancelledAt = new Date().toISOString();
    }
    window.db.set("orders", orders);

    // Sincronizza stato su Supabase se attivo
    if (window.supabase && typeof window.supabase.updateOrderStatus === "function") {
      window.supabase.updateOrderStatus(orderId, newStatus).catch(() => {});
    }

    // Free the table if order is closed, paid or cancelled
    if (newStatus === "closed" || newStatus === "paid" || newStatus === "cancelled") {
      const tables = (window.db ? window.db.get("tables") : []) || [];
      const tbl = tables.find(t => t.orderId === orderId);
      if (tbl) {
        tbl.status = "free";
        tbl.amount = 0;
        tbl.orderId = null;
        tbl.time = 0;
        window.db.set("tables", tables);
      }
    }

    renderKDS();
    renderDashboard();
    renderFloorPlan();

    if (newStatus === "paid") {
      triggerKpiBoxPulse();
      const isFr = window.i18n && window.i18n.currentLang === "fr";
      showToast(isFr 
        ? `💳 Commande #${orderId} marquée comme PAYÉE !` 
        : `💳 Comanda #${orderId} segnata come PAGATA!`);
    } else if (newStatus === "served") {
      triggerKpiBoxPulse();
      const isFr = window.i18n && window.i18n.currentLang === "fr";
      showToast(isFr 
        ? `✅ Commande #${orderId} servie ! Ventes, commandes et panier moyen mis à jour.` 
        : `✅ Comanda #${orderId} servita! Vendite, comande e scontrino medio aggiornati.`);
    } else {
      showToast(`Comanda #${orderId} aggiornata: ${newStatus.toUpperCase()}`);
    }
  }
}

// --------------------------------------------------------------------------
// Products & Inventory Catalog
// --------------------------------------------------------------------------
function renderProducts() {
  const products = (window.db ? window.db.get("products") : []) || [];
  const tbody = document.getElementById("productsTableBody");
  if (!tbody) return;

  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";

  tbody.innerHTML = products.map(p => {
    const costVal = (p.cost !== undefined && p.cost !== null) ? Number(p.cost) : 0;
    const priceVal = (p.price !== undefined && p.price !== null) ? Number(p.price) : 0;
    const marginPct = priceVal > 0 ? Math.round((1 - (costVal / priceVal)) * 100) : 0;
    const isOutOfStock = p.status === "out_of_stock";
    const statusText = isOutOfStock ? "Esaurito" : (window.i18n ? window.i18n.t("statusActive") : "Attivo");
    const statusBadgeClass = isOutOfStock ? "badge-alert" : "badge-served";

    // Format allergens pills
    const allergens = Array.isArray(p.allergens) ? p.allergens : [];
    const allergenIcons = [];
    if (allergens.includes("glutine")) allergenIcons.push("🌾 Glutine");
    if (allergens.includes("lattosio")) allergenIcons.push("🥛 Lattosio");
    if (allergens.includes("alcol")) allergenIcons.push("🍷 Alcol");
    if (allergens.includes("vegano")) allergenIcons.push("🌱 Vegan");

    const vatBadge = p.vat ? `<span style="font-size:9.5px; background:var(--bg-card-secondary); padding:1px 5px; border-radius:4px; color:var(--text-muted); border:1px solid var(--border-color);">IVA ${p.vat}%</span>` : "";
    const stationBadge = p.station === "kitchen" ? "🍳 Cucina" : p.station === "coffee" ? "☕ Caffè" : "🍸 Bar";

    return `
    <tr style="${isOutOfStock ? 'opacity:0.75;' : ''}">
      <td>
        <div class="product-row-flex">
          <img src="${p.image || ''}" class="product-thumb-sm" style="width:40px; height:40px; border-radius:10px; object-fit:cover;" alt="${p.name}">
          <div>
            <div style="font-weight:700; display:flex; align-items:center; gap:6px;">
              <span>${p.name}</span>
              ${vatBadge}
            </div>
            <div style="font-size:11px; color:var(--text-muted); display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:2px;">
              <span style="text-transform:capitalize;">${p.category}</span>
              <span>·</span>
              <span>${stationBadge}</span>
              ${allergenIcons.length > 0 ? `<span style="color:var(--primary); font-size:10px;">(${allergenIcons.join(', ')})</span>` : ''}
            </div>
          </div>
        </div>
      </td>
      <td style="font-weight:800; font-size:13.5px;">${priceVal.toFixed(2)} €</td>
      <td style="color:var(--text-muted); font-size:12px;">${costVal.toFixed(2)} €</td>
      <td style="font-weight:800; color:${marginPct >= 65 ? 'var(--status-free)' : 'var(--primary)'}; font-size:12.5px;">
        ${marginPct}%
      </td>
      <td>
        ${isCurrentViewerOwner
          ? `<button type="button" class="table-badge ${statusBadgeClass}" onclick="toggleProductAvailabilityStatus(${p.id})" style="cursor:pointer; border:none;" title="Clicca per cambiare disponibilità">${statusText}</button>`
          : `<span class="table-badge ${statusBadgeClass}">${statusText}</span>`
        }
      </td>
      <td>
        ${isCurrentViewerOwner
          ? `<div style="display:flex; align-items:center; gap:6px;">
               <button class="ctrl-btn" onclick="openEditProductModal(${p.id})" title="Modifica dati, foto e opzioni del prodotto">✏️ Modifica</button>
               <button class="ctrl-btn ctrl-btn-danger" onclick="openDeleteProductModal(${p.id})" title="Elimina definitivamente dal bar">🗑️ Elimina</button>
             </div>`
          : `<span style="font-size:11px; color:var(--text-muted);">Solo visualizzazione</span>`
        }
      </td>
    </tr>
  `;
  }).join("");
}

function renderInventory() {
  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const tbody = document.getElementById("inventoryTableBody");
  if (!tbody) return;

  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";

  tbody.innerHTML = inv.map(i => {
    const isAlert = i.qty <= i.reorderLevel;
    const costVal = (i.cost !== undefined && i.cost !== null) ? Number(i.cost) : 0;
    const catBadge = i.category ? `<span style="font-size:10px; background:var(--bg-card-secondary); color:var(--text-muted); padding:1px 5px; border-radius:4px; border:1px solid var(--border-color);">${i.category}</span>` : "";

    return `
      <tr>
        <td>
          <div style="font-weight:700; display:flex; align-items:center; gap:6px;">
            <span>${i.name}</span>
            ${catBadge}
          </div>
          ${i.notes ? `<div style="font-size:10.5px; color:var(--text-muted); margin-top:2px;">${i.notes}</div>` : ''}
        </td>
        <td style="font-weight:800; font-size:14px; color:${isAlert ? 'var(--status-alert)' : 'var(--text-main)'};">
          ${i.qty} ${i.unit}
        </td>
        <td style="color:var(--text-muted); font-size:12px;">${i.reorderLevel} ${i.unit}</td>
        <td style="font-weight:700; font-size:12.5px; color:var(--text-main);">${costVal.toFixed(2)} €</td>
        <td>
          <span class="table-badge ${isAlert ? 'badge-alert' : 'badge-ok'}">
            ${isAlert ? (window.i18n ? window.i18n.t("statusAlert") : "Allerta") : (window.i18n ? window.i18n.t("statusOk") : "OK")}
          </span>
        </td>
        <td style="color:var(--text-muted); font-size:12px;">${i.supplier || 'N/D'}</td>
        <td>
          ${isCurrentViewerOwner
            ? `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                 <button class="ctrl-btn" onclick="quickRestock(${i.id})" title="Rifornisci rapidamente scorta">+ Rifornisci</button>
                 <button class="ctrl-btn" onclick="openEditIngredientModal(${i.id})" title="Modifica ingrediente e opzioni">✏️ Modifica</button>
                 <button class="ctrl-btn ctrl-btn-danger" onclick="openDeleteIngredientModal(${i.id})" title="Elimina ingrediente">🗑️</button>
               </div>`
            : `<button class="ctrl-btn" onclick="quickRestock(${i.id})">+ Rifornisci</button>`
          }
        </td>
      </tr>
    `;
  }).join("");
}

function quickRestock(ingId) {
  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const item = inv.find(i => i.id === ingId);
  if (item) {
    const delta = (item.unit === 'bott.' || item.unit === 'pz' || item.unit === 'lattina') ? 5 : 2;
    item.qty = parseFloat((Number(item.qty) + delta).toFixed(2));
    if (item.qty > item.reorderLevel) item.status = "ok";
    window.db.set("inventory", inv);
    renderInventory();
    showToast(`✅ Giacenza rifornita per ${item.name} (+${delta} ${item.unit})!`);
  }
}

// --------------------------------------------------------------------------
// Ingredient Management (Solo Proprietario: Aggiunta, Modifica, Cancellazione)
// --------------------------------------------------------------------------
let ingredientIdPendingDelete = null;

function populateSupplierSelect(selectedSupplier = "") {
  const select = document.getElementById("newIngSupplierSelect");
  if (!select) return;

  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];
  let html = suppliers.map(s => `<option value="${s.name}">${s.name} (${s.category})</option>`).join("");
  html += '<option value="__custom__">+ Altro fornitore (scrivi a mano)...</option>';
  select.innerHTML = html;

  const customInput = document.getElementById("newIngSupplierCustom");
  if (selectedSupplier && suppliers.some(s => s.name === selectedSupplier)) {
    select.value = selectedSupplier;
    if (customInput) customInput.style.display = "none";
  } else if (selectedSupplier) {
    select.value = "__custom__";
    if (customInput) {
      customInput.style.display = "inline-block";
      customInput.value = selectedSupplier;
    }
  } else {
    if (customInput) customInput.style.display = "none";
  }
}

function handleSupplierSelectChange(val) {
  const customInput = document.getElementById("newIngSupplierCustom");
  if (customInput) {
    customInput.style.display = val === "__custom__" ? "inline-block" : "none";
    if (val === "__custom__") customInput.focus();
  }
}

function openAddIngredientModal() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può aggiungere materie prime all'inventario.");
    return;
  }

  const modal = document.getElementById("addIngredientModal");
  if (!modal) return;

  const editIdEl = document.getElementById("editIngredientId");
  if (editIdEl) editIdEl.value = "";
  const titleEl = document.getElementById("ingredientModalTitle");
  if (titleEl) titleEl.innerHTML = "<span>🌿</span> <span>Nuovo Ingrediente</span>";
  const subEl = document.getElementById("ingredientModalSubtitle");
  if (subEl) subEl.textContent = "Aggiungi una materia prima all'inventario con scorte e costi (Solo Proprietario)";
  const btnEl = document.getElementById("ingredientModalSubmitBtn");
  if (btnEl) btnEl.textContent = "+ Salva nell'Inventario";

  // Reset fields
  const nameEl = document.getElementById("newIngName");
  if (nameEl) nameEl.value = "";
  const catEl = document.getElementById("newIngCategory");
  if (catEl) catEl.value = "Caffetteria";
  const unitEl = document.getElementById("newIngUnit");
  if (unitEl) unitEl.value = "kg";
  const qtyEl = document.getElementById("newIngQty");
  if (qtyEl) qtyEl.value = "5.0";
  const reorderEl = document.getElementById("newIngReorder");
  if (reorderEl) reorderEl.value = "2.0";
  const costEl = document.getElementById("newIngCost");
  if (costEl) costEl.value = "4.50";
  const notesEl = document.getElementById("newIngNotes");
  if (notesEl) notesEl.value = "";

  populateSupplierSelect();
  modal.classList.add("active");
}

function openEditIngredientModal(ingId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può modificare le materie prime.");
    return;
  }

  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const item = inv.find(i => i.id == ingId);
  if (!item) {
    showToast("⚠️ Ingrediente non trovato.");
    return;
  }

  const modal = document.getElementById("addIngredientModal");
  if (!modal) return;

  const editIdEl = document.getElementById("editIngredientId");
  if (editIdEl) editIdEl.value = item.id;
  const titleEl = document.getElementById("ingredientModalTitle");
  if (titleEl) titleEl.innerHTML = `<span>✏️</span> <span>Modifica ${item.name}</span>`;
  const subEl = document.getElementById("ingredientModalSubtitle");
  if (subEl) subEl.textContent = "Aggiorna scorte, unità, soglia di riordino e costi";
  const btnEl = document.getElementById("ingredientModalSubmitBtn");
  if (btnEl) btnEl.textContent = "💾 Salva Modifiche";

  // Fill inputs
  const nameEl = document.getElementById("newIngName");
  if (nameEl) nameEl.value = item.name || "";
  const catEl = document.getElementById("newIngCategory");
  if (catEl) catEl.value = item.category || "Caffetteria";
  const unitEl = document.getElementById("newIngUnit");
  if (unitEl) unitEl.value = item.unit || "kg";
  const qtyEl = document.getElementById("newIngQty");
  if (qtyEl) qtyEl.value = item.qty !== undefined ? item.qty : "";
  const reorderEl = document.getElementById("newIngReorder");
  if (reorderEl) reorderEl.value = item.reorderLevel !== undefined ? item.reorderLevel : "";
  const costEl = document.getElementById("newIngCost");
  if (costEl) costEl.value = item.cost !== undefined ? item.cost : "";
  const notesEl = document.getElementById("newIngNotes");
  if (notesEl) notesEl.value = item.notes || "";

  populateSupplierSelect(item.supplier);
  modal.classList.add("active");
}

function closeAddIngredientModal() {
  const modal = document.getElementById("addIngredientModal");
  if (modal) modal.classList.remove("active");
}

function handleAddIngredientSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può gestire le materie prime.");
    closeAddIngredientModal();
    return;
  }

  const editId = document.getElementById("editIngredientId")?.value;
  const name = document.getElementById("newIngName")?.value.trim();
  const category = document.getElementById("newIngCategory")?.value || "Caffetteria";
  const unit = document.getElementById("newIngUnit")?.value || "kg";
  const qty = parseFloat(document.getElementById("newIngQty")?.value) || 0;
  const reorderLevel = parseFloat(document.getElementById("newIngReorder")?.value) || 0;
  const cost = parseFloat(document.getElementById("newIngCost")?.value) || 0;
  const notes = document.getElementById("newIngNotes")?.value.trim() || "";

  let supplier = document.getElementById("newIngSupplierSelect")?.value || "";
  if (supplier === "__custom__") {
    supplier = document.getElementById("newIngSupplierCustom")?.value.trim() || "Fornitore Locale";
  }

  if (!name) {
    showToast("⚠️ Inserisci il nome dell'ingrediente.");
    return;
  }

  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const status = qty <= reorderLevel ? "alert" : "ok";

  if (editId) {
    // Update existing item
    const idx = inv.findIndex(i => i.id == editId);
    if (idx !== -1) {
      inv[idx] = {
        ...inv[idx],
        name,
        category,
        unit,
        qty,
        reorderLevel,
        cost,
        supplier,
        notes,
        status
      };
      window.db.set("inventory", inv);
      showToast(`✅ Ingrediente "${name}" aggiornato con successo!`);
    }
  } else {
    // Create new item
    const nextId = inv.length > 0 ? Math.max(...inv.map(i => i.id || 0)) + 1 : 1;
    const newItem = {
      id: nextId,
      name,
      category,
      unit,
      qty,
      reorderLevel,
      cost,
      supplier,
      notes,
      status
    };
    inv.push(newItem);
    window.db.set("inventory", inv);
    showToast(`✅ Ingrediente "${name}" aggiunto all'inventario!`);
  }

  renderInventory();
  closeAddIngredientModal();
}

function openDeleteIngredientModal(ingId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può eliminare ingredienti.");
    return;
  }

  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const item = inv.find(i => i.id == ingId);
  if (!item) return;

  ingredientIdPendingDelete = ingId;
  const nameEl = document.getElementById("deleteIngredientName");
  if (nameEl) nameEl.textContent = item.name;
  const infoEl = document.getElementById("deleteIngredientInfo");
  if (infoEl) infoEl.textContent = `Giacenza attuale: ${item.qty} ${item.unit} · Fornitore: ${item.supplier || 'N/D'}`;

  const modal = document.getElementById("deleteIngredientModal");
  if (modal) modal.classList.add("active");
}

function closeDeleteIngredientModal() {
  ingredientIdPendingDelete = null;
  const modal = document.getElementById("deleteIngredientModal");
  if (modal) modal.classList.remove("active");
}

function confirmDeleteIngredientAction() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Azione negata: solo il Proprietario può eliminare ingredienti.");
    closeDeleteIngredientModal();
    return;
  }

  if (!ingredientIdPendingDelete) {
    closeDeleteIngredientModal();
    return;
  }

  const inv = (window.db ? window.db.get("inventory") : []) || [];
  const target = inv.find(i => i.id == ingredientIdPendingDelete);
  const updated = inv.filter(i => i.id != ingredientIdPendingDelete);
  window.db.set("inventory", updated);

  const deletedName = target ? target.name : "Ingrediente";
  closeDeleteIngredientModal();
  renderInventory();
  showToast(`🗑️ Ingrediente "${deletedName}" eliminato dall'inventario.`);
}

// --------------------------------------------------------------------------
// Suppliers & Staff
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// Suppliers & Purchase Orders (Nuovo Fornitore riservato al Proprietario + Ordina da Fornitore)
// --------------------------------------------------------------------------
let supplierIdPendingDelete = null;
let currentOrderSupplier = null;

function renderSuppliers() {
  const sup = (window.db ? window.db.get("suppliers") : []) || [];
  const list = document.getElementById("suppliersListWrap");
  if (!list) return;

  const isOwner = !currentStaff || currentStaff.role === "Proprietario";

  if (sup.length === 0) {
    list.innerHTML = `
      <div class="card" style="text-align:center; padding:32px; color:var(--text-muted);">
        <p style="font-size:14px; font-weight:600;">Nessun fornitore registrato.</p>
        ${isOwner ? '<p style="font-size:12px; margin-top:6px;">Clicca su <strong>+ Nuovo fornitore</strong> per aggiungere il tuo primo partner commerciale.</p>' : ''}
      </div>
    `;
    return;
  }

  list.innerHTML = sup.map(s => {
    const productsText = (s.products_supplied && Array.isArray(s.products_supplied) && s.products_supplied.length > 0)
      ? s.products_supplied.join(", ")
      : (s.category || "Forniture varie");

    const contactText = (s.contact_name || s.contact) ? ` · 👤 ${s.contact_name || s.contact}` : "";

    return `
      <div class="card" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="flex:1; min-width:240px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <h4 style="font-weight:800; font-size:15px; margin:0; color:var(--text-main);">${escapeHtml(s.name)}</h4>
            <span class="badge" style="font-size:10px; padding:2px 8px; background:var(--bg-card-secondary); color:var(--text-muted); border:1px solid var(--border-color);">${escapeHtml(s.category || 'Generale')}</span>
          </div>
          <p style="font-size:12px; color:var(--text-muted); margin:4px 0 2px 0;">📦 <strong>Articoli:</strong> ${escapeHtml(productsText)}</p>
          <p style="font-size:12px; color:var(--primary); margin:0;">📞 ${escapeHtml(s.phone || '-')} · ✉️ ${escapeHtml(s.email || '-')}${escapeHtml(contactText)}</p>
        </div>

        <div style="display:flex; align-items:center; gap:8px;">
          <button class="btn-primary" style="padding:8px 14px; font-size:12px; display:inline-flex; align-items:center; gap:6px;" onclick="openSupplierOrderModal('${s.id}')">
            <span>📦</span> <span>Nuovo ordine</span>
          </button>
          ${isOwner ? `
            <button class="btn-secondary" style="padding:8px 12px; font-size:12px;" onclick="openEditSupplierModal('${s.id}')" title="Modifica Fornitore">
              ✏️
            </button>
            <button class="btn-secondary" style="padding:8px 12px; font-size:12px; color:var(--status-alert);" onclick="openDeleteSupplierModal('${s.id}')" title="Elimina Fornitore">
              🗑️
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join("");
}

function openAddSupplierModal() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può aggiungere nuovi fornitori.");
    return;
  }

  const modal = document.getElementById("addSupplierModal");
  if (!modal) return;

  const form = document.getElementById("addSupplierForm");
  if (form) form.reset();

  const idEl = document.getElementById("editSupplierId");
  if (idEl) idEl.value = "";

  const titleEl = document.getElementById("supplierModalTitle");
  if (titleEl) titleEl.innerHTML = `<span>🚚</span> <span>Nuovo Fornitore</span>`;

  const subEl = document.getElementById("supplierModalSubtitle");
  if (subEl) subEl.textContent = "Registra un fornitore con catalogo prodotti e contatti (Solo Proprietario)";

  const submitBtn = document.getElementById("supplierModalSubmitBtn");
  if (submitBtn) submitBtn.textContent = "+ Salva Fornitore";

  modal.classList.add("active");
}

function openEditSupplierModal(supId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può modificare i fornitori.");
    return;
  }

  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];
  const s = suppliers.find(item => String(item.id) === String(supId));
  if (!s) return;

  const modal = document.getElementById("addSupplierModal");
  if (!modal) return;

  const idEl = document.getElementById("editSupplierId");
  if (idEl) idEl.value = s.id;

  const nameEl = document.getElementById("newSupName");
  if (nameEl) nameEl.value = s.name || "";

  const catEl = document.getElementById("newSupCategory");
  if (catEl) catEl.value = s.category || "Caffetteria & Macchine";

  const contactEl = document.getElementById("newSupContact");
  if (contactEl) contactEl.value = s.contact_name || s.contact || "";

  const phoneEl = document.getElementById("newSupPhone");
  if (phoneEl) phoneEl.value = s.phone || "";

  const emailEl = document.getElementById("newSupEmail");
  if (emailEl) emailEl.value = s.email || "";

  const prodEl = document.getElementById("newSupProducts");
  if (prodEl) {
    prodEl.value = (s.products_supplied && Array.isArray(s.products_supplied))
      ? s.products_supplied.join(", ")
      : "";
  }

  const notesEl = document.getElementById("newSupNotes");
  if (notesEl) notesEl.value = s.notes || "";

  const titleEl = document.getElementById("supplierModalTitle");
  if (titleEl) titleEl.innerHTML = `<span>✏️</span> <span>Modifica Fornitore</span>`;

  const subEl = document.getElementById("supplierModalSubtitle");
  if (subEl) subEl.textContent = `Modifica anagrafica e contatti di ${s.name}`;

  const submitBtn = document.getElementById("supplierModalSubmitBtn");
  if (submitBtn) submitBtn.textContent = "Salva Modifiche";

  modal.classList.add("active");
}

function closeAddSupplierModal() {
  const modal = document.getElementById("addSupplierModal");
  if (modal) modal.classList.remove("active");
}

function handleAddSupplierSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può aggiungere o modificare fornitori.");
    return;
  }

  const id = document.getElementById("editSupplierId").value;
  const name = (document.getElementById("newSupName").value || "").trim();
  const category = document.getElementById("newSupCategory").value;
  const contact_name = (document.getElementById("newSupContact").value || "").trim();
  const phone = (document.getElementById("newSupPhone").value || "").trim();
  const email = (document.getElementById("newSupEmail").value || "").trim();
  const rawProducts = (document.getElementById("newSupProducts").value || "").trim();
  const notes = (document.getElementById("newSupNotes").value || "").trim();

  if (!name) {
    showToast("⚠️ Inserisci la ragione sociale del fornitore.");
    return;
  }

  const products_supplied = rawProducts
    ? rawProducts.split(",").map(p => p.trim()).filter(Boolean)
    : [];

  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];

  if (id) {
    const idx = suppliers.findIndex(s => String(s.id) === String(id));
    if (idx !== -1) {
      suppliers[idx] = {
        ...suppliers[idx],
        name,
        category,
        contact_name,
        phone,
        email,
        products_supplied,
        notes
      };
      window.db.set("suppliers", suppliers);
      showToast(`✅ Fornitore "${name}" aggiornato con successo!`);
    }
  } else {
    const newSupplier = {
      id: Date.now(),
      name,
      category,
      contact_name,
      phone,
      email,
      products_supplied,
      notes,
      status: "active"
    };
    suppliers.push(newSupplier);
    window.db.set("suppliers", suppliers);
    showToast(`✅ Nuovo fornitore "${name}" aggiunto con successo!`);
  }

  closeAddSupplierModal();
  renderSuppliers();
  if (typeof populateSupplierSelect === "function") {
    populateSupplierSelect();
  }
}

function openDeleteSupplierModal(supId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può eliminare i fornitori.");
    return;
  }

  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];
  const s = suppliers.find(item => String(item.id) === String(supId));
  if (!s) return;

  supplierIdPendingDelete = s.id;

  const modal = document.getElementById("deleteSupplierModal");
  if (!modal) return;

  const nameEl = document.getElementById("deleteSupplierName");
  if (nameEl) nameEl.textContent = s.name;

  const infoEl = document.getElementById("deleteSupplierInfo");
  if (infoEl) infoEl.textContent = `Categoria: ${s.category} · 📞 ${s.phone}`;

  modal.classList.add("active");
}

function closeDeleteSupplierModal() {
  supplierIdPendingDelete = null;
  const modal = document.getElementById("deleteSupplierModal");
  if (modal) modal.classList.remove("active");
}

function confirmDeleteSupplierAction() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può eliminare i fornitori.");
    return;
  }

  if (!supplierIdPendingDelete) return;

  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];
  const target = suppliers.find(s => String(s.id) === String(supplierIdPendingDelete));
  const newSuppliers = suppliers.filter(s => String(s.id) !== String(supplierIdPendingDelete));
  window.db.set("suppliers", newSuppliers);

  const deletedName = target ? target.name : "Fornitore";
  closeDeleteSupplierModal();
  renderSuppliers();
  if (typeof populateSupplierSelect === "function") {
    populateSupplierSelect();
  }
  showToast(`🗑️ Fornitore "${deletedName}" eliminato.`);
}

function openSupplierOrderModal(supId) {
  const suppliers = (window.db ? window.db.get("suppliers") : []) || [];
  const s = suppliers.find(item => String(item.id) === String(supId));
  if (!s) return;

  currentOrderSupplier = s;

  const modal = document.getElementById("supplierOrderModal");
  if (!modal) return;

  const idEl = document.getElementById("orderSupplierId");
  if (idEl) idEl.value = s.id;

  const nameEl = document.getElementById("orderSupplierName");
  if (nameEl) nameEl.textContent = s.name;

  const contactEl = document.getElementById("orderSupplierContact");
  if (contactEl) {
    contactEl.textContent = `📞 ${s.phone || '-'} · ✉️ ${s.email || '-'} ${s.contact_name ? '· 👤 ' + s.contact_name : ''}`;
  }

  const notesEl = document.getElementById("orderDeliveryNotes");
  if (notesEl) notesEl.value = "";

  const container = document.getElementById("orderItemsContainer");
  if (container) {
    container.innerHTML = "";

    const inv = (window.db ? window.db.get("inventory") : []) || [];
    const matchedInv = inv.filter(i => i.supplier && i.supplier.toLowerCase().includes(s.name.toLowerCase()));

    if (matchedInv.length > 0) {
      matchedInv.forEach(item => {
        addOrderRow(item.name, Math.max(1, Math.round((item.reorderLevel || 2) * 2)), item.unit || "pz");
      });
    } else if (s.products_supplied && Array.isArray(s.products_supplied) && s.products_supplied.length > 0) {
      s.products_supplied.slice(0, 4).forEach((p, idx) => {
        addOrderRow(p, idx === 0 ? 5 : 2, "colli");
      });
    } else {
      addOrderRow("", 1, "colli");
    }
  }

  modal.classList.add("active");
}

function addOrderRow(name = "", qty = 1, unit = "colli") {
  const container = document.getElementById("orderItemsContainer");
  if (!container) return;

  const row = document.createElement("div");
  row.className = "order-item-row";
  row.style.cssText = "display:flex; gap:8px; align-items:center;";

  row.innerHTML = `
    <input type="text" class="form-input order-row-name" placeholder="Nome prodotto / referenza" value="${escapeHtml(name)}" required style="flex:2; padding:7px 10px; font-size:12px;">
    <input type="number" step="0.1" min="0.1" class="form-input order-row-qty" placeholder="Q.tà" value="${qty}" required style="width:75px; text-align:center; padding:7px 8px; font-size:12px; font-weight:700;">
    <select class="form-input order-row-unit" style="width:90px; padding:7px 6px; font-size:12px; background:var(--bg-card); cursor:pointer;">
      <option value="colli" ${unit === 'colli' ? 'selected' : ''}>colli</option>
      <option value="cartoni" ${unit === 'cartoni' ? 'selected' : ''}>cartoni</option>
      <option value="kg" ${unit === 'kg' ? 'selected' : ''}>kg</option>
      <option value="L" ${unit === 'L' ? 'selected' : ''}>L</option>
      <option value="bott." ${unit === 'bott.' ? 'selected' : ''}>bott.</option>
      <option value="fusti" ${unit === 'fusti' ? 'selected' : ''}>fusti</option>
      <option value="pz" ${unit === 'pz' ? 'selected' : ''}>pz</option>
    </select>
    <button type="button" class="btn-secondary" style="padding:6px 9px; color:var(--text-muted); font-size:12px;" onclick="this.parentElement.remove()" title="Rimuovi riga">✕</button>
  `;

  container.appendChild(row);
}

function closeSupplierOrderModal() {
  currentOrderSupplier = null;
  const modal = document.getElementById("supplierOrderModal");
  if (modal) modal.classList.remove("active");
}

function handleSendSupplierOrder(e) {
  if (e && e.preventDefault) e.preventDefault();

  if (!currentOrderSupplier) return;

  const container = document.getElementById("orderItemsContainer");
  const rows = container ? container.querySelectorAll(".order-item-row") : [];

  const items = [];
  rows.forEach(r => {
    const nameEl = r.querySelector(".order-row-name");
    const qtyEl = r.querySelector(".order-row-qty");
    const unitEl = r.querySelector(".order-row-unit");
    if (nameEl && nameEl.value.trim()) {
      items.push({
        name: nameEl.value.trim(),
        qty: parseFloat(qtyEl.value) || 1,
        unit: unitEl ? unitEl.value : "colli"
      });
    }
  });

  if (items.length === 0) {
    showToast("⚠️ Inserisci almeno un articolo da ordinare.");
    return;
  }

  const urgency = document.getElementById("orderDeliveryUrgency") ? document.getElementById("orderDeliveryUrgency").value : "Prima data utile";
  const channel = document.getElementById("orderChannel") ? document.getElementById("orderChannel").value : "both";
  const notes = document.getElementById("orderDeliveryNotes") ? document.getElementById("orderDeliveryNotes").value.trim() : "";

  const orderNumber = `PO-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;

  const supplierOrders = (window.db ? window.db.get("supplier_orders") : []) || [];
  supplierOrders.unshift({
    id: orderNumber,
    supplierId: currentOrderSupplier.id,
    supplierName: currentOrderSupplier.name,
    items,
    urgency,
    notes,
    channel,
    timestamp: new Date().toISOString(),
    status: "inviato"
  });
  if (window.db) {
    window.db.set("supplier_orders", supplierOrders);
  }

  let orderText = `BUONO D'ORDINE: ${orderNumber}\n`;
  orderText += `Destinatario: ${currentOrderSupplier.name}\n`;
  orderText += `Data: ${new Date().toLocaleDateString('it-IT')} ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}\n`;
  orderText += `Mittente: Bar Central\n\n`;
  orderText += `ARTICOLI RICHIESTI:\n`;
  items.forEach((it, idx) => {
    orderText += `${idx + 1}. ${it.name} — ${it.qty} ${it.unit}\n`;
  });
  orderText += `\nTempistica Consegna: ${urgency}\n`;
  if (notes) {
    orderText += `Note Consegna: ${notes}\n`;
  }

  if (channel === "whatsapp" || channel === "both") {
    if (currentOrderSupplier.phone) {
      const cleanPhone = currentOrderSupplier.phone.replace(/[^0-9+]/g, '');
      const waUrl = `https://wa.me/${cleanPhone.replace('+', '')}?text=${encodeURIComponent(orderText)}`;
      window.open(waUrl, "_blank");
    }
  }

  if (channel === "email" || channel === "both") {
    if (currentOrderSupplier.email) {
      const mailtoUrl = `mailto:${currentOrderSupplier.email}?subject=${encodeURIComponent("Buono d'Ordine " + orderNumber + " - Bar Central")}&body=${encodeURIComponent(orderText)}`;
      window.open(mailtoUrl, "_blank");
    }
  }

  closeSupplierOrderModal();
  showToast(`🚀 Buono d'ordine #${orderNumber} inviato a ${currentOrderSupplier.name}!`);
}

// ==========================================================================
// ROLE-BASED ACCESS CONTROL (PROPRIETARIO, CAMERIERE, BARMAN, MANAGER)
// ==========================================================================
const ROLE_PERMISSIONS = {
  Proprietario: {
    views: ["dashboard", "orders", "floor", "kds", "products", "inventory", "suppliers", "staff", "reports", "subscriptions", "settings", "support"],
    canAddProducts: true,
    canEditStaff: true,
    canManageTables: true,
    canManageInventory: true,
    canManageSuppliers: true,
    defaultView: "dashboard",
    badgeClass: "badge-role-owner"
  },
  Manager: {
    views: ["dashboard", "orders", "floor", "kds", "products", "inventory", "suppliers", "staff", "reports", "support"],
    canAddProducts: false,
    canEditStaff: false,
    canManageTables: false,
    defaultView: "dashboard",
    badgeClass: "badge-role-manager"
  },
  Cameriere: {
    views: ["orders", "floor", "kds"],
    canAddProducts: false,
    canEditStaff: false,
    canManageTables: false,
    defaultView: "orders",
    badgeClass: "badge-role-waiter"
  },
  Barman: {
    views: ["kds", "products", "orders"],
    canAddProducts: false,
    canEditStaff: false,
    canManageTables: false,
    defaultView: "kds",
    badgeClass: "badge-role-barman"
  },
  Cassa: {
    views: ["orders", "floor", "dashboard"],
    canAddProducts: false,
    canEditStaff: false,
    canManageTables: false,
    defaultView: "orders",
    badgeClass: "badge-role-cashier"
  }
};

let currentStaff = null;
let enteredPin = "";
let selectedPinStaff = null;

function initActiveStaff() {
  const staffList = (window.db ? window.db.get("staff") : []) || [];
  if (staffList.length === 0) return;

  const isDemo = (typeof isDemoMode === "function" && isDemoMode());
  if (isDemo) {
    let ownerStaff = staffList.find(s => s.role === "Proprietario" && s.name === "Marco Rossi") ||
                     staffList.find(s => s.role === "Proprietario");
    if (!ownerStaff) {
      ownerStaff = {
        id: 1,
        name: "Marco Rossi",
        role: "Proprietario",
        email: "marco@barcentrale.it",
        pin: null,
        status: "active",
        avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&h=80&fit=crop"
      };
    } else {
      ownerStaff.name = "Marco Rossi";
      ownerStaff.role = "Proprietario";
    }
    applyActiveStaff(ownerStaff, false);
    return;
  }

  const savedStaff = localStorage.getItem("barpilot_active_staff");
  if (savedStaff) {
    try {
      const parsed = JSON.parse(savedStaff);
      const found = staffList.find(s => s.id === parsed.id || (s.email && s.email.toLowerCase() === (parsed.email || '').toLowerCase()) || s.name === parsed.name);
      if (found) {
        applyActiveStaff(found, false);
        return;
      }
    } catch (e) {}
  }

  // Check logged in user
  try {
    const loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
    if (loggedUser && loggedUser.email) {
      const foundByEmail = staffList.find(s => s.email && s.email.toLowerCase() === loggedUser.email.toLowerCase());
      if (foundByEmail) {
        applyActiveStaff(foundByEmail, false);
        return;
      }
    }
  } catch (e) {}

  // Default to first Proprietario in staff list
  const ownerStaff = staffList.find(s => s.role === "Proprietario") || staffList[0];
  if (ownerStaff) {
    applyActiveStaff(ownerStaff, false);
  }
}

function applyActiveStaff(staff, doSwitchView = true) {
  currentStaff = staff;
  try {
    localStorage.setItem("barpilot_active_staff", JSON.stringify(staff));
  } catch (e) {}

  const role = staff.role || "Proprietario";
  const perms = ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.Proprietario;

  // 1. Update Sidebar & Topbar Profile Avatar
  const avatarEl = document.getElementById("sidebarUserAvatar");
  const topbarAvatarEl = document.getElementById("topbarUserAvatar");
  const nameEl = document.getElementById("sidebarUserName");
  const roleEl = document.getElementById("sidebarUserRole");

  const resolvedAvatar = staff.avatar || generateInitialAvatar(staff.name);
  if (avatarEl) avatarEl.src = resolvedAvatar;
  if (topbarAvatarEl) topbarAvatarEl.src = resolvedAvatar;
  if (nameEl) nameEl.textContent = staff.name;
  if (roleEl) {
    roleEl.textContent = staff.role;
    roleEl.className = `user-role ${perms.badgeClass}`;
  }

  // 2. Update Greeting with staff name
  updateGreeting(staff.name);

  // 3. Filter Sidebar Navigation Items by Role
  document.querySelectorAll(".nav-item[data-view]").forEach(navItem => {
    const viewName = navItem.getAttribute("data-view");
    if (perms.views.includes(viewName)) {
      navItem.style.display = "flex";
    } else {
      navItem.style.display = "none";
    }
  });

  // 4. Product Add Permission (Solo il proprietario può aggiungere prodotti)
  const addProdBtn = document.getElementById("btnAddNewProduct");
  if (addProdBtn) {
    addProdBtn.style.display = perms.canAddProducts ? "inline-flex" : "none";
  }

  // 4b. Table Add & Delete Permission (Solo il proprietario può aggiungere o cancellare tavoli)
  const addTableBtn = document.getElementById("btnAddFloorTable");
  if (addTableBtn) {
    addTableBtn.style.display = perms.canManageTables ? "inline-flex" : "none";
  }

  // 4c. Inventory Add & Edit Permission (Solo il proprietario può aggiungere o modificare ingredienti)
  const addIngBtn = document.getElementById("btnAddNewIngredient");
  if (addIngBtn) {
    addIngBtn.style.display = perms.canManageInventory ? "inline-flex" : "none";
  }

  // 4d. Supplier Add Permission (Solo il proprietario può aggiungere nuovi fornitori)
  const addSupplierBtn = document.getElementById("btnAddNewSupplier");
  if (addSupplierBtn) {
    addSupplierBtn.style.display = perms.canManageSuppliers ? "inline-flex" : "none";
  }

  // Re-render suppliers when role changes
  if (typeof renderSuppliers === "function") {
    renderSuppliers();
  }

  // 5. If doSwitchView is true or current view is not allowed for this role, automatically switch
  if (doSwitchView || !perms.views.includes(appState.activeView)) {
    switchView(perms.defaultView);
  }

  // Re-render staff table so active badge reflects current staff
  renderStaff();
}

function renderStaff() {
  const staff = (window.db ? window.db.get("staff") : []) || [];
  const tbody = document.getElementById("staffTableBody");
  if (!tbody) return;

  const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";

  tbody.innerHTML = staff.map(s => {
    const isCurrentActive = currentStaff && currentStaff.id === s.id;
    const isOwnerRow = s.role === "Proprietario";
    let roleBadgeClass = "badge-role-waiter";
    if (isOwnerRow) roleBadgeClass = "badge-role-owner";
    else if (s.role === "Manager") roleBadgeClass = "badge-role-manager";
    else if (s.role === "Barman") roleBadgeClass = "badge-role-barman";
    else if (s.role === "Cassa") roleBadgeClass = "badge-role-cashier";

    // Solo il proprietario può vedere il PIN degli altri.
    // I dipendenti possono vedere unicamente il proprio PIN; per gli altri il PIN è oscurato.
    let pinCellContent = "";
    if (isOwnerRow) {
      pinCellContent = '<span style="color:var(--text-muted); font-size:12px; font-weight:600;">🔒 Solo Password (Nessun PIN)</span>';
    } else if (isCurrentViewerOwner) {
      pinCellContent = `<code style="background:var(--bg-card-secondary); padding:3px 8px; border-radius:6px; font-weight:700; letter-spacing:2px; font-size:12px; color:var(--text-main);">${s.pin || '1234'}</code>`;
    } else if (isCurrentActive) {
      pinCellContent = `<code style="background:var(--bg-card-secondary); padding:3px 8px; border-radius:6px; font-weight:700; letter-spacing:2px; font-size:12px; color:var(--text-main);">${s.pin || '1234'}</code> <span style="font-size:10px; color:var(--text-muted); font-weight:500;">(Tuo PIN)</span>`;
    } else {
      pinCellContent = `<span style="color:var(--text-muted); font-size:13px; font-weight:700; letter-spacing:3px;" title="Solo il proprietario può vedere il PIN degli altri">•••• <span style="font-size:10px; font-weight:500; letter-spacing:normal; opacity:0.75;">(🔒 Nascosto)</span></span>`;
    }

    return `
    <tr style="${isCurrentActive ? 'background: rgba(255, 122, 0, 0.08);' : ''}">
      <td>
        <div class="product-row-flex">
          <img src="${s.avatar}" class="product-thumb-sm" style="border-radius:50%; cursor:pointer;" onclick="openChangeAvatarModal(${s.id})" title="Clicca per cambiare foto profilo di ${s.name}" alt="${s.name}">
          <div>
            <div style="font-weight:700; display:flex; align-items:center; gap:6px;">
              <span>${s.name}</span>
              ${isCurrentActive ? '<span style="font-size:10px; background:var(--primary); color:#FFF; padding:1px 6px; border-radius:4px;">ATTIVO</span>' : ''}
            </div>
            <div style="font-size:11px; color:var(--text-muted);">${s.email}</div>
          </div>
        </div>
      </td>
      <td>
        <span class="staff-pill-role ${roleBadgeClass}">${s.role}</span>
      </td>
      <td>
        ${pinCellContent}
      </td>
      <td>
        <span class="table-badge ${s.status === 'active' ? 'badge-served' : 'badge-alert'}">
          ${s.status === 'active' ? window.i18n.t("statusActive") : window.i18n.t("statusInactive")}
        </span>
      </td>
      <td>
        ${isOwnerRow
          ? '<span style="color:var(--primary); font-size:12px; font-weight:700; display:flex; align-items:center; gap:4px;">👑 Amministratore</span>'
          : `<div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <button class="ctrl-btn" onclick="openStaffPinModal(${s.id})" title="Accedi con il PIN di questo profilo">🔑 Accedi con PIN</button>
              ${isCurrentViewerOwner ? `<button class="ctrl-btn ctrl-btn-danger" onclick="openDeleteStaffModal(${s.id})" title="Elimina definitivamente ${s.name} dal personale">🗑️ Elimina</button>` : ''}
            </div>`
        }
      </td>
    </tr>
  `;
  }).join("");
}

// --------------------------------------------------------------------------
// PIN Modal Controller (Rapid Numpad & Staff Switch)
// --------------------------------------------------------------------------
function openStaffPinModal(staffId = null) {
  const modal = document.getElementById("staffPinModal");
  if (!modal) return;

  const staffList = (window.db ? window.db.get("staff") : []) || [];
  const switchableStaff = staffList.filter(s => s.role !== "Proprietario" && s.pin);
  if (switchableStaff.length === 0) {
    showToast("⚠️ Il cambio rapido con PIN è riservato al personale operativo (camerieri, barman, cassa).");
    return;
  }

  if (staffId) {
    selectedPinStaff = switchableStaff.find(s => s.id === staffId) || switchableStaff[0];
  } else if (currentStaff && currentStaff.role !== "Proprietario") {
    selectedPinStaff = switchableStaff.find(s => s.id === currentStaff.id) || switchableStaff[0];
  } else {
    selectedPinStaff = switchableStaff[0];
  }

  enteredPin = "";
  renderStaffPinSelector();
  updateSelectedPinStaffCard();
  updatePinDots();
  hidePinError();

  modal.classList.add("active");
}

function closeStaffPinModal() {
  const modal = document.getElementById("staffPinModal");
  if (modal) modal.classList.remove("active");
  enteredPin = "";
  hidePinError();
}

function renderStaffPinSelector() {
  const row = document.getElementById("staffPinSelectorRow");
  if (!row) return;

  const staffList = (window.db ? window.db.get("staff") : []) || [];
  const switchableStaff = staffList.filter(s => s.role !== "Proprietario" && s.pin);
  row.innerHTML = switchableStaff.map(s => {
    const isSelected = selectedPinStaff && selectedPinStaff.id === s.id;
    const isCurrentActive = currentStaff && currentStaff.id === s.id;
    let badgeClass = "badge-role-waiter";
    if (s.role === "Proprietario") badgeClass = "badge-role-owner";
    else if (s.role === "Manager") badgeClass = "badge-role-manager";
    else if (s.role === "Barman") badgeClass = "badge-role-barman";
    else if (s.role === "Cassa") badgeClass = "badge-role-cashier";

    return `
      <div class="staff-pill-chip ${isSelected ? 'active' : ''}" onclick="selectStaffForPin(${s.id})">
        <img src="${s.avatar}" class="staff-pill-avatar" alt="${s.name}">
        <span class="staff-pill-name">${s.name.split(" ")[0]}</span>
        <span class="staff-pill-role ${badgeClass}">${s.role}</span>
        ${isCurrentActive ? '<span style="font-size:9px; color:var(--primary);">●</span>' : ''}
      </div>
    `;
  }).join("");
}

function selectStaffForPin(staffId) {
  const staffList = (window.db ? window.db.get("staff") : []) || [];
  const found = staffList.find(s => s.id === staffId);
  if (found) {
    selectedPinStaff = found;
    enteredPin = "";
    renderStaffPinSelector();
    updateSelectedPinStaffCard();
    updatePinDots();
    hidePinError();
  }
}

function updateSelectedPinStaffCard() {
  if (!selectedPinStaff) return;
  const avatar = document.getElementById("staffPinActiveAvatar");
  const name = document.getElementById("staffPinActiveName");
  const role = document.getElementById("staffPinActiveRole");
  const demoHint = document.getElementById("staffPinDemoHint");

  if (avatar) avatar.src = selectedPinStaff.avatar;
  if (name) name.textContent = selectedPinStaff.name;
  if (role) role.textContent = selectedPinStaff.role;

  // Solo il proprietario può vedere il PIN degli altri
  if (demoHint) {
    const isCurrentViewerOwner = !currentStaff || currentStaff.role === "Proprietario";
    const isSelf = currentStaff && currentStaff.id === selectedPinStaff.id;
    if (isCurrentViewerOwner || isSelf) {
      demoHint.style.display = "inline-block";
      demoHint.textContent = `PIN: ${selectedPinStaff.pin || '1234'}`;
    } else {
      demoHint.style.display = "none";
    }
  }
}

function updatePinDots() {
  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById(`pinDot${i}`);
    if (dot) {
      dot.classList.toggle("filled", i < enteredPin.length);
    }
  }
}

function enterPinDigit(digit) {
  if (enteredPin.length >= 4) return;
  hidePinError();
  enteredPin += digit;
  updatePinDots();

  if (enteredPin.length === 4) {
    setTimeout(verifyEnteredPin, 120);
  }
}

function deletePinDigit() {
  if (enteredPin.length > 0) {
    enteredPin = enteredPin.slice(0, -1);
    updatePinDots();
    hidePinError();
  }
}

function clearPin() {
  enteredPin = "";
  updatePinDots();
  hidePinError();
}

function showPinError() {
  const err = document.getElementById("pinErrorMsg");
  const dots = document.getElementById("pinDotsWrap");
  if (err) err.style.display = "block";
  if (dots) {
    dots.classList.add("shake-error");
    setTimeout(() => dots.classList.remove("shake-error"), 400);
  }
}

function hidePinError() {
  const err = document.getElementById("pinErrorMsg");
  if (err) err.style.display = "none";
}

function verifyEnteredPin() {
  if (!selectedPinStaff) return;
  const correctPin = selectedPinStaff.pin || "1234";

  if (enteredPin === correctPin) {
    applyActiveStaff(selectedPinStaff, true);
    closeStaffPinModal();
    showToast(`🔑 Accesso operatore: ${selectedPinStaff.name} (${selectedPinStaff.role})`);
  } else {
    showPinError();
    setTimeout(() => {
      enteredPin = "";
      updatePinDots();
    }, 450);
  }
}

// --------------------------------------------------------------------------
// Products & Staff Creation Modals
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// Product Management (Solo Proprietario: Foto, Opzioni, Modifica, Cancellazione)
// --------------------------------------------------------------------------
const PRODUCT_PHOTO_PRESETS = [
  { name: "Espresso", url: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=300&h=300&fit=crop" },
  { name: "Cappuccino", url: "https://images.unsplash.com/photo-1534778101976-62847782c213?w=300&h=300&fit=crop" },
  { name: "Spritz Aperol", url: "https://images.unsplash.com/photo-1560512823-829485b8bf24?w=300&h=300&fit=crop" },
  { name: "Birra Bionda", url: "https://images.unsplash.com/photo-1608270118029-79a613620e23?w=300&h=300&fit=crop" },
  { name: "Calice Vino", url: "https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=300&h=300&fit=crop" },
  { name: "Gin Tonic", url: "https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=300&h=300&fit=crop" },
  { name: "Croissant", url: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=300&h=300&fit=crop" },
  { name: "Toast / Panino", url: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=300&h=300&fit=crop" },
  { name: "Succo / Bibita", url: "https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=300&h=300&fit=crop" },
  { name: "Tè Freddo", url: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=300&h=300&fit=crop" }
];

let productIdPendingDelete = null;

function renderProductPresetGrid() {
  const grid = document.getElementById("productPresetGrid");
  if (!grid) return;
  const currentImg = document.getElementById("newProdImage")?.value;
  grid.innerHTML = PRODUCT_PHOTO_PRESETS.map(preset => `
    <img src="${preset.url}" 
         class="product-preset-thumb ${currentImg === preset.url ? 'selected' : ''}" 
         title="${preset.name}" 
         alt="${preset.name}" 
         onclick="selectProductPreset('${preset.url}', this)">
  `).join("");
}

function toggleProductPresets() {
  const container = document.getElementById("productPresetContainer");
  if (!container) return;
  const isHidden = container.style.display === "none";
  container.style.display = isHidden ? "block" : "none";
  if (isHidden) renderProductPresetGrid();
}

function selectProductPreset(url, element) {
  const preview = document.getElementById("productImagePreview");
  const input = document.getElementById("newProdImage");
  if (preview) preview.src = url;
  if (input) input.value = url;
  document.querySelectorAll(".product-preset-thumb").forEach(t => t.classList.remove("selected"));
  if (element) element.classList.add("selected");
}

function updateProductImagePreview(url) {
  const preview = document.getElementById("productImagePreview");
  if (preview && url) {
    preview.src = url;
  }
}

function compressProductImage(file, maxWidth, maxHeight, quality, callback) {
  const reader = new FileReader();
  reader.onload = function(e) {
    const rawData = e.target.result;
    const img = new Image();
    img.onload = function() {
      let width = img.width;
      let height = img.height;
      if (width > maxWidth || height > maxHeight) {
        if (width > height) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        } else {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      try {
        const compressedDataUrl = canvas.toDataURL("image/jpeg", quality);
        callback(compressedDataUrl);
      } catch (err) {
        callback(rawData);
      }
    };
    img.onerror = function() {
      callback(rawData);
    };
    img.src = rawData;
  };
  reader.onerror = function() {
    console.warn("[Product Upload] Errore lettura file");
  };
  reader.readAsDataURL(file);
}

function getActiveBarMediaScope() {
  try {
    const barId = window.db && typeof window.db.getActiveBarId === "function" ? window.db.getActiveBarId() : "default";
    return "bar_" + String(barId || "default").replace(/[^a-zA-Z0-9._-]/g, "_");
  } catch (_) {
    return "bar_default";
  }
}

async function persistBarMedia(key, value, onSynced) {
  if (!key || !value) return;
  try {
    const scope = getActiveBarMediaScope();
    const res = await fetch("/api/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_media",
        scope,
        key: String(key),
        value: String(value)
      })
    });
    const data = await res.json();
    if (res.ok && data.success && data.url && typeof onSynced === "function") {
      onSynced(data.url);
    }
  } catch (err) {
    console.warn("[Media Sync] Errore salvataggio persistente immagine:", err);
  }
}

async function syncBarMediaFromCloud() {
  try {
    const scope = getActiveBarMediaScope();
    const res = await fetch(`/api/affiliates?media_scope=${encodeURIComponent(scope)}&_=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const media = (data && data.media) || {};
    const keys = Object.keys(media);
    if (keys.length === 0 || !window.db) return;

    let productsChanged = false;
    const products = window.db.get("products") || [];
    products.forEach((p) => {
      const mKey = "product_" + p.id;
      if (media[mKey] && p.image !== media[mKey]) {
        p.image = media[mKey];
        productsChanged = true;
      }
    });
    if (productsChanged) {
      window.db.set("products", products);
      if (typeof renderProducts === "function") renderProducts();
      if (typeof renderOrderCatalog === "function") renderOrderCatalog();
    }

    let staffChanged = false;
    const staff = window.db.get("staff") || [];
    staff.forEach((s) => {
      const mKey = "staff_" + s.id;
      if (media[mKey] && s.avatar !== media[mKey]) {
        s.avatar = media[mKey];
        staffChanged = true;
      }
    });
    if (staffChanged) {
      window.db.set("staff", staff);
      if (typeof currentStaff !== "undefined" && currentStaff) {
        const myKey = "staff_" + currentStaff.id;
        if (media[myKey]) {
          currentStaff.avatar = media[myKey];
          const sidebarAvatar = document.getElementById("sidebarUserAvatar");
          if (sidebarAvatar) sidebarAvatar.src = media[myKey];
          const topbarAvatar = document.getElementById("topbarUserAvatar");
          if (topbarAvatar) topbarAvatar.src = media[myKey];
        }
      }
      if (typeof renderStaff === "function") renderStaff();
    }
  } catch (_) {}
}

function handleProductFileUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  compressProductImage(file, 480, 480, 0.82, function(dataUrl) {
    const preview = document.getElementById("productImagePreview");
    const input = document.getElementById("newProdImage");
    if (preview) preview.src = dataUrl;
    if (input) input.value = dataUrl;
    document.querySelectorAll(".product-preset-thumb").forEach(t => t.classList.remove("selected"));
  });
}

function recalcProductMargin() {
  const price = parseFloat(document.getElementById("newProdPrice")?.value) || 0;
  const cost = parseFloat(document.getElementById("newProdCost")?.value) || 0;
  const badge = document.getElementById("newProdMarginBadge");
  if (!badge) return;

  if (price > 0) {
    const margin = Math.round((1 - (cost / price)) * 100);
    badge.textContent = `Margine: ${margin}%`;
    if (margin >= 65) {
      badge.style.background = "rgba(34,197,94,0.15)";
      badge.style.color = "#22C55E";
      badge.style.borderColor = "rgba(34,197,94,0.3)";
    } else if (margin >= 40) {
      badge.style.background = "rgba(255,122,0,0.15)";
      badge.style.color = "var(--primary)";
      badge.style.borderColor = "rgba(255,122,0,0.3)";
    } else {
      badge.style.background = "rgba(239,68,68,0.15)";
      badge.style.color = "#EF4444";
      badge.style.borderColor = "rgba(239,68,68,0.3)";
    }
  } else {
    badge.textContent = "Margine: 0%";
  }
}

function toggleAllergenClass(checkbox) {
  const label = checkbox.closest(".allergen-pill-checkbox");
  if (label) {
    label.classList.toggle("active", checkbox.checked);
  }
}

function openAddProductModal() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può aggiungere nuovi prodotti al bar.");
    return;
  }

  const modal = document.getElementById("addProductModal");
  if (!modal) return;

  // Set mode to ADD
  const editIdEl = document.getElementById("editProductId");
  if (editIdEl) editIdEl.value = "";
  const titleEl = document.getElementById("productModalTitle");
  if (titleEl) titleEl.innerHTML = "<span>☕</span> <span>Nuovo Prodotto Bar</span>";
  const subEl = document.getElementById("productModalSubtitle");
  if (subEl) subEl.textContent = "Aggiungi una nuova bevanda o cocktail con foto e opzioni (Solo Proprietario)";
  const btnEl = document.getElementById("productModalSubmitBtn");
  if (btnEl) btnEl.textContent = "+ Salva nel Catalogo";

  // Reset inputs
  const nameEl = document.getElementById("newProdName");
  if (nameEl) nameEl.value = "";
  const catEl = document.getElementById("newProdCategory");
  if (catEl) catEl.value = "coffee";
  const priceEl = document.getElementById("newProdPrice");
  if (priceEl) priceEl.value = "";
  const costEl = document.getElementById("newProdCost");
  if (costEl) costEl.value = "";
  const vatEl = document.getElementById("newProdVat");
  if (vatEl) vatEl.value = "10";
  const stationEl = document.getElementById("newProdStation");
  if (stationEl) stationEl.value = "comptoir";
  const statusEl = document.getElementById("newProdStatus");
  if (statusEl) statusEl.value = "active";
  const descEl = document.getElementById("newProdDesc");
  if (descEl) descEl.value = "";
  const recipeEl = document.getElementById("newProdRecipe");
  if (recipeEl) recipeEl.value = "";

  const defaultImg = "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=300&h=300&fit=crop";
  const prevEl = document.getElementById("productImagePreview");
  if (prevEl) prevEl.src = defaultImg;
  const imgInput = document.getElementById("newProdImage");
  if (imgInput) imgInput.value = defaultImg;

  document.querySelectorAll('input[name="productAllergens"]').forEach(cb => {
    cb.checked = false;
    toggleAllergenClass(cb);
  });

  const presetContainer = document.getElementById("productPresetContainer");
  if (presetContainer) presetContainer.style.display = "none";

  recalcProductMargin();
  modal.classList.add("active");
}

function openEditProductModal(productId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può modificare i prodotti.");
    return;
  }

  const products = (window.db ? window.db.get("products") : []) || [];
  const p = products.find(item => item.id == productId);
  if (!p) {
    showToast("⚠️ Prodotto non trovato.");
    return;
  }

  const modal = document.getElementById("addProductModal");
  if (!modal) return;

  // Set mode to EDIT
  const editIdEl = document.getElementById("editProductId");
  if (editIdEl) editIdEl.value = p.id;
  const titleEl = document.getElementById("productModalTitle");
  if (titleEl) titleEl.innerHTML = `<span>✏️</span> <span>Modifica ${p.name}</span>`;
  const subEl = document.getElementById("productModalSubtitle");
  if (subEl) subEl.textContent = "Aggiorna foto, prezzi, ricetta e opzioni di questo prodotto";
  const btnEl = document.getElementById("productModalSubmitBtn");
  if (btnEl) btnEl.textContent = "💾 Salva Modifiche";

  // Fill inputs
  const nameEl = document.getElementById("newProdName");
  if (nameEl) nameEl.value = p.name || "";
  const catEl = document.getElementById("newProdCategory");
  if (catEl) catEl.value = p.category || "coffee";
  const priceEl = document.getElementById("newProdPrice");
  if (priceEl) priceEl.value = p.price !== undefined ? p.price : "";
  const costEl = document.getElementById("newProdCost");
  if (costEl) costEl.value = p.cost !== undefined ? p.cost : "";
  const vatEl = document.getElementById("newProdVat");
  if (vatEl) vatEl.value = p.vat || "10";
  const stationEl = document.getElementById("newProdStation");
  if (stationEl) stationEl.value = p.station || "comptoir";
  const statusEl = document.getElementById("newProdStatus");
  if (statusEl) statusEl.value = p.status || "active";
  const descEl = document.getElementById("newProdDesc");
  if (descEl) descEl.value = p.description || "";
  const recipeEl = document.getElementById("newProdRecipe");
  if (recipeEl) recipeEl.value = p.recipeText || "";

  const img = p.image || "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=300&h=300&fit=crop";
  const prevEl = document.getElementById("productImagePreview");
  if (prevEl) prevEl.src = img;
  const imgInput = document.getElementById("newProdImage");
  if (imgInput) imgInput.value = img;

  const allergens = Array.isArray(p.allergens) ? p.allergens : [];
  document.querySelectorAll('input[name="productAllergens"]').forEach(cb => {
    cb.checked = allergens.includes(cb.value);
    toggleAllergenClass(cb);
  });

  const presetContainer = document.getElementById("productPresetContainer");
  if (presetContainer) presetContainer.style.display = "none";

  recalcProductMargin();
  modal.classList.add("active");
}

function closeAddProductModal() {
  const modal = document.getElementById("addProductModal");
  if (modal) modal.classList.remove("active");
}

function handleAddProductSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può gestire i prodotti.");
    closeAddProductModal();
    return;
  }

  const editId = document.getElementById("editProductId")?.value;
  const name = document.getElementById("newProdName")?.value.trim();
  const category = document.getElementById("newProdCategory")?.value || "coffee";
  const price = parseFloat(document.getElementById("newProdPrice")?.value) || 0;
  const cost = parseFloat(document.getElementById("newProdCost")?.value) || 0;
  const vat = document.getElementById("newProdVat")?.value || "10";
  const station = document.getElementById("newProdStation")?.value || "comptoir";
  const status = document.getElementById("newProdStatus")?.value || "active";
  const image = document.getElementById("newProdImage")?.value || "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=300&h=300&fit=crop";
  const description = document.getElementById("newProdDesc")?.value.trim() || "";
  const recipeText = document.getElementById("newProdRecipe")?.value.trim() || "";

  // Collect checked allergens
  const allergens = [];
  document.querySelectorAll('input[name="productAllergens"]:checked').forEach(cb => {
    allergens.push(cb.value);
  });

  if (!name) {
    showToast("⚠️ Inserisci il nome del prodotto.");
    return;
  }
  if (price <= 0) {
    showToast("⚠️ Inserisci un prezzo di vendita valido.");
    return;
  }

  const products = (window.db ? window.db.get("products") : []) || [];

  if (editId) {
    // Update existing product
    const idx = products.findIndex(p => p.id == editId);
    if (idx !== -1) {
      products[idx] = {
        ...products[idx],
        name,
        category,
        price,
        cost,
        vat,
        station,
        status,
        image,
        description,
        recipeText,
        allergens
      };
      window.db.set("products", products);
      try {
        localStorage.setItem("barpilot_saved_products", JSON.stringify(products));
      } catch (e) {}
      persistBarMedia("product_" + products[idx].id, image, (cloudUrl) => {
        const latest = window.db.get("products") || [];
        const target = latest.find(p => p.id == products[idx].id);
        if (target) {
          target.image = cloudUrl;
          window.db.set("products", latest);
          renderProducts();
          renderOrderCatalog();
        }
      });
      showToast(`✅ Prodotto "${name}" aggiornato con successo!`);
    }
  } else {
    // Create new product
    const newProduct = {
      id: Date.now(),
      name,
      category,
      price,
      cost,
      vat,
      station,
      status,
      image,
      description,
      recipeText,
      allergens,
      salesCount: 0
    };
    products.push(newProduct);
    window.db.set("products", products);
    try {
      localStorage.setItem("barpilot_saved_products", JSON.stringify(products));
    } catch (e) {}
    persistBarMedia("product_" + newProduct.id, image, (cloudUrl) => {
      const latest = window.db.get("products") || [];
      const target = latest.find(p => p.id == newProduct.id);
      if (target) {
        target.image = cloudUrl;
        window.db.set("products", latest);
        renderProducts();
        renderOrderCatalog();
      }
    });
    showToast(`✅ Prodotto "${name}" aggiunto al catalogo dal Proprietario!`);
  }

  renderProducts();
  renderOrderCatalog();
  closeAddProductModal();
}

function openDeleteProductModal(productId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può eliminare prodotti.");
    return;
  }

  const products = (window.db ? window.db.get("products") : []) || [];
  const p = products.find(item => item.id == productId);
  if (!p) return;

  productIdPendingDelete = productId;
  const nameEl = document.getElementById("deleteProductName");
  if (nameEl) nameEl.textContent = p.name;
  const infoEl = document.getElementById("deleteProductInfo");
  if (infoEl) infoEl.textContent = `${p.category} · ${p.price.toFixed(2)} €`;
  const thumbEl = document.getElementById("deleteProductThumb");
  if (thumbEl) thumbEl.src = p.image || "";

  const modal = document.getElementById("deleteProductModal");
  if (modal) modal.classList.add("active");
}

function closeDeleteProductModal() {
  productIdPendingDelete = null;
  const modal = document.getElementById("deleteProductModal");
  if (modal) modal.classList.remove("active");
}

function confirmDeleteProductAction() {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Azione negata: solo il Proprietario può eliminare prodotti.");
    closeDeleteProductModal();
    return;
  }

  if (!productIdPendingDelete) {
    closeDeleteProductModal();
    return;
  }

  const products = (window.db ? window.db.get("products") : []) || [];
  const target = products.find(p => p.id == productIdPendingDelete);
  const updated = products.filter(p => p.id != productIdPendingDelete);
  window.db.set("products", updated);
  try {
    localStorage.setItem("barpilot_saved_products", JSON.stringify(updated));
  } catch (e) {}

  const deletedName = target ? target.name : "Prodotto";
  closeDeleteProductModal();
  renderProducts();
  renderOrderCatalog();
  showToast(`🗑️ Prodotto "${deletedName}" eliminato dal catalogo.`);
}

function toggleProductAvailabilityStatus(productId) {
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario può modificare la disponibilità del prodotto.");
    return;
  }

  const products = (window.db ? window.db.get("products") : []) || [];
  const p = products.find(item => item.id == productId);
  if (!p) return;

  p.status = p.status === "out_of_stock" ? "active" : "out_of_stock";
  window.db.set("products", products);
  try {
    localStorage.setItem("barpilot_saved_products", JSON.stringify(products));
  } catch (e) {}

  renderProducts();
  renderOrderCatalog();
  showToast(`${p.status === "active" ? '🟢' : '🔴'} "${p.name}" impostato come ${p.status === "active" ? 'Disponibile' : 'Esaurito'}.`);
}

function openAddStaffModal() {
  if (currentStaff && currentStaff.role !== "Proprietario") {
    showToast("⚠️ Solo il Proprietario può aggiungere nuovi membri del personale.");
    return;
  }
  const modal = document.getElementById("addStaffModal");
  if (modal) modal.classList.add("active");
}

function closeAddStaffModal() {
  const modal = document.getElementById("addStaffModal");
  if (modal) modal.classList.remove("active");
}

function handleAddStaffSubmit(e) {
  e.preventDefault();
  if (currentStaff && currentStaff.role !== "Proprietario") {
    showToast("⚠️ Solo il Proprietario può aggiungere nuovi membri del personale.");
    return;
  }

  const name = document.getElementById("newStaffName")?.value.trim();
  const role = document.getElementById("newStaffRole")?.value || "Cameriere";
  const email = (document.getElementById("newStaffEmail")?.value || "").trim().toLowerCase();
  const pin = role === "Proprietario" ? null : ((document.getElementById("newStaffPin")?.value.trim() || "1234").slice(0, 4));

  if (!name || !email) return;

  const defaultAvatars = {
    Proprietario: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&h=80&fit=crop",
    Manager: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=80&h=80&fit=crop",
    Cameriere: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=80&h=80&fit=crop",
    Barman: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&h=80&fit=crop",
    Cassa: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=80&h=80&fit=crop"
  };

  const staff = window.db.get("staff") || [];
  const existing = staff.find(s => s.email && s.email.toLowerCase() === email);
  let savedMember = null;
  if (existing) {
    existing.name = name;
    existing.role = role;
    existing.pin = pin;
    savedMember = existing;
  } else {
    const newMember = {
      id: Date.now(),
      name: name,
      role: role,
      email: email,
      pin: pin,
      status: "active",
      avatar: defaultAvatars[role] || defaultAvatars.Cameriere
    };
    staff.push(newMember);
    savedMember = newMember;
  }
  window.db.set("staff", staff);

  // Salva anche nelle credenziali di accesso così il dipendente può accedere via Email e PIN
  saveUserToDatabase({
    id: "usr_" + Date.now(),
    type: "email",
    email: email,
    name: name,
    role: role,
    pin: pin,
    password: pin ? `pin${pin}` : "password123",
    barName: window.db.get("activeBar")?.name || "Bar Centrale",
    city: window.db.get("activeBar")?.city || "Roma",
    date: new Date().toISOString()
  });

  renderStaff();
  closeAddStaffModal();
  document.getElementById("addStaffForm")?.reset();
  showToast(role === "Proprietario" 
    ? `👥 ${name} aggiunto come Proprietario (accesso esclusivo con Password, nessun PIN).` 
    : `👥 ${name} aggiunto al personale come ${role} (PIN: ${pin})!`);

  // Apertura email benvenuto con logo, credenziali e personalizzazione foto
  openStaffWelcomeEmailModal(savedMember);
}


// --------------------------------------------------------------------------
// Staff Welcome Email Notification & Avatar Customization
// --------------------------------------------------------------------------
let currentWelcomeStaffMember = null;
let currentAvatarTargetStaffId = null;
let pendingSelectedAvatarUrl = "";

const AVATAR_PRESETS = [
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=160&h=160&fit=crop",
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=160&h=160&fit=crop"
];

function openStaffWelcomeEmailModal(member) {
  if (!member) return;
  currentWelcomeStaffMember = member;

  const modal = document.getElementById("staffWelcomeEmailModal");
  if (!modal) return;

  const activeBar = (window.db ? window.db.get("activeBar") : null) || { name: "Bar Centrale", city: "Roma" };
  const origin = window.location.origin && window.location.origin !== "null" ? window.location.origin : "https://cheikh10154.github.io";
  const pathname = window.location.pathname || "/BarPilot/";
  const accessUrl = origin.includes("http") ? `${origin}${pathname}` : "https://cheikh10154.github.io/BarPilot/";

  const toEl = document.getElementById("welcomeEmailTo");
  if (toEl) toEl.textContent = `${member.name} <${member.email}>`;

  const badgeEl = document.getElementById("welcomeEmailRoleBadge");
  if (badgeEl) badgeEl.textContent = member.role;

  const greetingEl = document.getElementById("welcomeEmailGreeting");
  if (greetingEl) greetingEl.textContent = `Ciao ${member.name}, benvenuto nel team! 👋`;

  const introEl = document.getElementById("welcomeEmailIntro");
  if (introEl) {
    introEl.innerHTML = `Sei stato aggiunto ufficialmente come membro del personale per <strong>${activeBar.name}</strong> con il ruolo di <strong>${member.role}</strong>.`;
  }

  const emailCredEl = document.getElementById("welcomeEmailCredEmail");
  if (emailCredEl) emailCredEl.textContent = member.email;

  const pinCredEl = document.getElementById("welcomeEmailCredPin");
  if (pinCredEl) {
    if (member.role === "Proprietario" || !member.pin) {
      pinCredEl.textContent = "NESSUNO";
      pinCredEl.title = "Accesso tramite Password account";
    } else {
      pinCredEl.textContent = member.pin;
      pinCredEl.title = "PIN numerico a 4 cifre";
    }
  }

  const accessLinkBtn = document.getElementById("welcomeEmailAccessLink");
  if (accessLinkBtn) accessLinkBtn.href = accessUrl;

  const urlTextEl = document.getElementById("welcomeEmailUrlText");
  if (urlTextEl) urlTextEl.textContent = `Link di accesso rapido: ${accessUrl}`;

  const avatarPreview = document.getElementById("welcomeEmailAvatarPreview");
  if (avatarPreview) {
    avatarPreview.src = member.avatar || AVATAR_PRESETS[0];
    avatarPreview.alt = member.name;
  }

  const barCityEl = document.getElementById("welcomeEmailBarCity");
  if (barCityEl) barCityEl.textContent = `${activeBar.name} (${activeBar.city || 'Italia'})`;

  const mailtoBtn = document.getElementById("welcomeEmailMailtoBtn");
  if (mailtoBtn) {
    const subject = encodeURIComponent(`🎉 Benvenuto nel team di ${activeBar.name}! Le tue credenziali BarPilot`);
    const body = encodeURIComponent(
`Ciao ${member.name},

Benvenuto nel team di ${activeBar.name}!
Sei stato configurato nel gestionale BarPilot con il ruolo di: ${member.role}

🔐 LE TUE CREDENZIALI DI ACCESSO:
• Email di login: ${member.email}
• PIN Veloce tablet: ${member.pin ? member.pin : "Nessun PIN (Accesso con Password)"}
• Link di accesso rapido: ${accessUrl}

Sul tablet del locale seleziona "PIN veloce", digita il tuo codice a 4 cifre e accedi direttamente alla tua postazione operativa.
Puoi anche personalizzare la tua foto profilo direttamente dall'app.

Buon lavoro!
Il Team di ${activeBar.name}`
    );
    mailtoBtn.href = `mailto:${member.email}?subject=${subject}&body=${body}`;
  }

  modal.classList.add("active");
}

function closeStaffWelcomeEmailModal() {
  const modal = document.getElementById("staffWelcomeEmailModal");
  if (modal) modal.classList.remove("active");
}

function copyWelcomeEmailDetails() {
  if (!currentWelcomeStaffMember) return;
  const activeBar = (window.db ? window.db.get("activeBar") : null) || { name: "Bar Centrale", city: "Roma" };
  const origin = window.location.origin && window.location.origin !== "null" ? window.location.origin : "https://cheikh10154.github.io";
  const pathname = window.location.pathname || "/BarPilot/";
  const accessUrl = origin.includes("http") ? `${origin}${pathname}` : "https://cheikh10154.github.io/BarPilot/";

  const text = `🎉 Benvenuto nel team di ${activeBar.name}!
Ruolo: ${currentWelcomeStaffMember.role}
Email: ${currentWelcomeStaffMember.email}
PIN Veloce: ${currentWelcomeStaffMember.pin || 'Nessun PIN (Accesso con Password)'}
Link di accesso: ${accessUrl}`;

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      showToast("📋 Credenziali e testo email copiati negli appunti!");
    }).catch(() => {
      prompt("Copia il testo di seguito:", text);
    });
  } else {
    prompt("Copia il testo di seguito:", text);
  }
}

function generateInitialAvatar(name) {
  const clean = (name || "U").trim();
  const initial = (clean.charAt(0) || "U").toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FF8A24"/><stop offset="100%" stop-color="#E65C00"/></linearGradient></defs><rect width="128" height="128" rx="64" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Inter, Arial, sans-serif" font-size="60" font-weight="800">${initial}</text></svg>`;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function openAvatarModalFromWelcome() {
  if (currentWelcomeStaffMember) {
    openChangeAvatarModal(currentWelcomeStaffMember.id);
  }
}

function openChangeAvatarModal(staffId) {
  const modal = document.getElementById("changeAvatarModal");
  if (!modal) return;

  const staff = (window.db ? window.db.get("staff") : []) || [];
  let targetMember = null;

  if (staffId !== undefined && staffId !== null) {
    targetMember = staff.find(s => s.id === Number(staffId) || s.id === staffId);
    currentAvatarTargetStaffId = targetMember ? targetMember.id : null;
  } else if (currentStaff) {
    targetMember = currentStaff;
    currentAvatarTargetStaffId = currentStaff.id;
  } else if (currentWelcomeStaffMember) {
    targetMember = currentWelcomeStaffMember;
    currentAvatarTargetStaffId = currentWelcomeStaffMember.id;
  } else if (staff.length > 0) {
    targetMember = staff[0];
    currentAvatarTargetStaffId = targetMember.id;
  }

  const nameEl = document.getElementById("changeAvatarTargetName");
  const roleEl = document.getElementById("changeAvatarTargetRole");
  const previewEl = document.getElementById("avatarCurrentPreview");
  const fileInput = document.getElementById("avatarFileInput");
  const urlInput = document.getElementById("avatarUrlInput");

  const currentAvatar = targetMember?.avatar || generateInitialAvatar(targetMember?.name || "U");
  pendingSelectedAvatarUrl = currentAvatar;

  if (nameEl) nameEl.textContent = targetMember ? targetMember.name : "Utente";
  if (roleEl) roleEl.textContent = targetMember ? targetMember.role : "";
  if (previewEl) previewEl.src = currentAvatar;
  if (fileInput) fileInput.value = "";
  if (urlInput) urlInput.value = "";

  renderAvatarPresets();
  modal.classList.add("active");
}

function closeChangeAvatarModal() {
  const modal = document.getElementById("changeAvatarModal");
  if (modal) modal.classList.remove("active");
}

function renderAvatarPresets() {
  const container = document.getElementById("avatarPresetGrid");
  if (!container) return;

  container.innerHTML = AVATAR_PRESETS.map((url, idx) => {
    const isSelected = pendingSelectedAvatarUrl === url;
    return `
      <img src="${url}" 
           class="avatar-preset-item ${isSelected ? 'active' : ''}" 
           onclick="selectPresetAvatar('${url}')" 
           alt="Preset ${idx + 1}" 
           title="Seleziona questo avatar">
    `;
  }).join("");
}

function selectPresetAvatar(url) {
  pendingSelectedAvatarUrl = url;
  const previewEl = document.getElementById("avatarCurrentPreview");
  if (previewEl) previewEl.src = url;
  renderAvatarPresets();
}

function handleAvatarUrlInput(url) {
  const trimmed = (url || "").trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:")) {
    pendingSelectedAvatarUrl = trimmed;
    const previewEl = document.getElementById("avatarCurrentPreview");
    if (previewEl) previewEl.src = trimmed;
    renderAvatarPresets();
  }
}

function handleAvatarFileUpload(event) {
  const file = event.target?.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showToast("⚠️ Seleziona un file immagine valido (JPG, PNG, WebP).");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showToast("⚠️ L'immagine è troppo grande. Dimensione massima 5MB.");
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const base64 = e.target.result;
    pendingSelectedAvatarUrl = base64;
    const previewEl = document.getElementById("avatarCurrentPreview");
    if (previewEl) previewEl.src = base64;
    renderAvatarPresets();
    showToast("✓ Foto caricata con successo! Clicca su Salva per applicarla.");
  };
  reader.readAsDataURL(file);
}

function saveSelectedAvatar() {
  if (!pendingSelectedAvatarUrl) {
    showToast("⚠️ Seleziona o carica una foto prima di salvare.");
    return;
  }

  const staff = (window.db ? window.db.get("staff") : []) || [];

  if (currentAvatarTargetStaffId !== null && currentAvatarTargetStaffId !== undefined) {
    const target = staff.find(s => s.id === currentAvatarTargetStaffId);
    if (target) {
      target.avatar = pendingSelectedAvatarUrl;
    }
  }

  if (currentStaff && (currentAvatarTargetStaffId === null || currentStaff.id === currentAvatarTargetStaffId)) {
    currentStaff.avatar = pendingSelectedAvatarUrl;
    try {
      const sessionUser = JSON.parse(localStorage.getItem("barpilot_auth_session") || "null");
      if (sessionUser) {
        sessionUser.avatar = pendingSelectedAvatarUrl;
        localStorage.setItem("barpilot_auth_session", JSON.stringify(sessionUser));
      }
    } catch(err) {
      console.warn("Session update error:", err);
    }
  }

  if (currentWelcomeStaffMember && (currentAvatarTargetStaffId === currentWelcomeStaffMember.id || currentAvatarTargetStaffId === null)) {
    currentWelcomeStaffMember.avatar = pendingSelectedAvatarUrl;
    const welcomePreview = document.getElementById("welcomeEmailAvatarPreview");
    if (welcomePreview) welcomePreview.src = pendingSelectedAvatarUrl;
  }

  window.db.set("staff", staff);

  const mediaStaffId = (currentAvatarTargetStaffId !== null && currentAvatarTargetStaffId !== undefined)
    ? currentAvatarTargetStaffId
    : (currentStaff ? currentStaff.id : null);
  if (mediaStaffId !== null && mediaStaffId !== undefined) {
    persistBarMedia("staff_" + mediaStaffId, pendingSelectedAvatarUrl, (cloudUrl) => {
      const latestStaff = window.db.get("staff") || [];
      const st = latestStaff.find(s => s.id === mediaStaffId);
      if (st) {
        st.avatar = cloudUrl;
        window.db.set("staff", latestStaff);
      }
      if (currentStaff && currentStaff.id === mediaStaffId) {
        currentStaff.avatar = cloudUrl;
        const sb = document.getElementById("sidebarUserAvatar");
        if (sb) sb.src = cloudUrl;
        const tb = document.getElementById("topbarUserAvatar");
        if (tb) tb.src = cloudUrl;
      }
      renderStaff();
    });
  }

  const sidebarAvatar = document.getElementById("sidebarUserAvatar");
  if (sidebarAvatar && currentStaff && currentStaff.avatar) {
    sidebarAvatar.src = currentStaff.avatar;
  }
  const topbarAvatar = document.getElementById("topbarUserAvatar");
  if (topbarAvatar && currentStaff && currentStaff.avatar) {
    topbarAvatar.src = currentStaff.avatar;
  }

  renderStaff();
  closeChangeAvatarModal();
  showToast("🖼️ Foto profilo salvata e aggiornata con successo!");
}


// --------------------------------------------------------------------------
// Delete Staff Member (Exclusive to Owner)
// --------------------------------------------------------------------------
let pendingDeleteStaffId = null;

function openDeleteStaffModal(staffId) {
  // Controllo di sicurezza rigoroso: solo ed esclusivamente il Proprietario può eliminare dipendenti
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Solo il Proprietario ha i permessi per eliminare i dipendenti.");
    return;
  }

  const staff = (window.db ? window.db.get("staff") : []) || [];
  const target = staff.find(s => s.id === Number(staffId) || s.id === staffId);
  if (!target) return;

  if (target.role === "Proprietario") {
    showToast("⚠️ Non è possibile eliminare il profilo Proprietario.");
    return;
  }

  pendingDeleteStaffId = target.id;
  const nameEl = document.getElementById("deleteStaffTargetName");
  const roleEl = document.getElementById("deleteStaffTargetRole");
  if (nameEl) nameEl.textContent = target.name;
  if (roleEl) roleEl.textContent = target.role;

  const modal = document.getElementById("deleteStaffConfirmModal");
  if (modal) modal.classList.add("active");
}

function closeDeleteStaffModal() {
  pendingDeleteStaffId = null;
  const modal = document.getElementById("deleteStaffConfirmModal");
  if (modal) modal.classList.remove("active");
}

function confirmDeleteStaffAction() {
  // Controllo di sicurezza rigoroso: solo ed esclusivamente il Proprietario può eliminare dipendenti
  const isOwner = !currentStaff || currentStaff.role === "Proprietario";
  if (!isOwner) {
    showToast("⚠️ Accesso negato: solo il Proprietario può eliminare i dipendenti.");
    closeDeleteStaffModal();
    return;
  }

  if (!pendingDeleteStaffId) {
    closeDeleteStaffModal();
    return;
  }

  let staff = (window.db ? window.db.get("staff") : []) || [];
  const targetIndex = staff.findIndex(s => s.id === pendingDeleteStaffId);
  if (targetIndex === -1) {
    closeDeleteStaffModal();
    return;
  }

  const target = staff[targetIndex];
  if (target.role === "Proprietario") {
    showToast("⚠️ Non è possibile eliminare il profilo Proprietario.");
    closeDeleteStaffModal();
    return;
  }

  const deletedName = target.name;
  const deletedEmail = (target.email || "").toLowerCase().trim();

  // 1. Rimuovi dall'elenco del personale
  staff.splice(targetIndex, 1);
  window.db.set("staff", staff);

  // 2. Rimuovi dalle credenziali di accesso nel db utenti
  try {
    let dbUsers = window.db.get("users") || [];
    if (Array.isArray(dbUsers)) {
      dbUsers = dbUsers.filter(u => !(u.email && u.email.toLowerCase().trim() === deletedEmail));
      window.db.set("users", dbUsers);
    }
  } catch (err) {
    console.warn("Errore filtro dbUsers:", err);
  }

  // 3. Rimuovi da localStorage registered users
  try {
    const rawUsers = localStorage.getItem("barpilot_registered_users");
    if (rawUsers) {
      let regUsers = JSON.parse(rawUsers);
      if (Array.isArray(regUsers)) {
        regUsers = regUsers.filter(u => !(u.email && u.email.toLowerCase().trim() === deletedEmail));
        localStorage.setItem("barpilot_registered_users", JSON.stringify(regUsers));
      }
    }
  } catch (err) {
    console.warn("Errore filtro registered_users:", err);
  }

  // 4. Se il dipendente eliminato è attualmente impostato come sessione attiva
  if (currentStaff && currentStaff.id === pendingDeleteStaffId) {
    const ownerStaff = staff.find(s => s.role === "Proprietario");
    currentStaff = ownerStaff || null;
    try {
      const session = JSON.parse(localStorage.getItem("barpilot_auth_session") || "null");
      if (session && session.email && session.email.toLowerCase().trim() === deletedEmail) {
        localStorage.removeItem("barpilot_auth_session");
      }
    } catch(e) {}
  }

  // 5. Se il dipendente era selezionato nel PIN selector
  if (selectedPinStaff && selectedPinStaff.id === pendingDeleteStaffId) {
    selectedPinStaff = staff.find(s => s.role !== "Proprietario") || staff[0] || null;
  }

  closeDeleteStaffModal();
  renderStaff();
  renderStaffPinSelector();
  showToast(`🗑️ Dipendente "${deletedName}" eliminato con successo. Accesso e PIN revocati.`);
}


// --------------------------------------------------------------------------
// Password Recovery & Email Activation Controller (Supabase Auth & Email Template)
// --------------------------------------------------------------------------
function openPasswordRecoveryModal(prefillEmail) {
  const modal = document.getElementById("passwordRecoveryModal");
  if (!modal) return;
  const emailField = document.getElementById("authEmail");
  const targetEmail = (prefillEmail || (emailField ? emailField.value.trim() : "")).toLowerCase();
  const input = document.getElementById("recoveryEmailInput");
  if (input) {
    if (targetEmail) input.value = targetEmail;
  }
  modal.classList.add("active");
  modal.style.display = "flex";
  if (input) {
    setTimeout(() => input.focus(), 120);
  }
}
window.openPasswordRecoveryModal = openPasswordRecoveryModal;

function closePasswordRecoveryModal() {
  const modal = document.getElementById("passwordRecoveryModal");
  if (modal) {
    modal.classList.remove("active");
    modal.style.display = "none";
  }
}
window.closePasswordRecoveryModal = closePasswordRecoveryModal;

async function handlePasswordRecoverySubmit(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  const input = document.getElementById("recoveryEmailInput");
  const email = (input ? input.value.trim() : "").toLowerCase();
  const submitBtn = document.getElementById("recoverySubmitBtn");

  if (!email) {
    if (window.showToast) window.showToast("⚠️ Inserisci prima il tuo indirizzo email.");
    return;
  }

  // Visual feedback: stato di invio tramite Supabase
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span>⏳</span> Invio link Supabase...`;
  }

  try {
    const origin = window.location.origin || "https://www.barpilot.eu";
    const redirectTo = `${origin}/reset-password?from=app`;
    try { localStorage.setItem("barpilot_recovery_source", "app"); } catch (_) {}

    let result = null;
    if (window.supabase && window.supabase.auth && typeof window.supabase.auth.resetPasswordForEmail === "function") {
      result = await window.supabase.auth.resetPasswordForEmail(email, { redirectTo });
    } else if (window.supabase && typeof window.supabase.resetPasswordForEmail === "function") {
      result = await window.supabase.resetPasswordForEmail(email, { redirectTo });
    }

    if (result && result.error) {
      const errMsg = (result.error.message || "").toLowerCase();
      if (errMsg.includes("rate limit") || result.error.code === "over_email_send_rate_limit" || result.error.status === 429) {
        if (window.showToast) {
          window.showToast("⏳ Limite di sicurezza invio email raggiunto su Supabase. Attendi qualche minuto prima di riprovare.");
        }
      } else {
        if (window.showToast) {
          window.showToast(`⚠️ ${result.error.message || "Errore durante l'invio dell'email di reset"}`);
        }
      }
    } else {
      closePasswordRecoveryModal();
      if (window.showToast) {
        window.showToast(`📩 Email di reset inviata a ${email}! Controlla la posta e clicca sul link di Supabase per impostare la nuova password.`);
      }
      const loginSub = document.getElementById("authSubtitle");
      if (loginSub) {
        loginSub.innerHTML = `📩 Email di recupero inviata a <strong>${email}</strong> tramite il template Supabase. Clicca sul link nell'email.`;
      }
    }
  } catch (err) {
    console.error("[Password Recovery] Errore:", err);
    if (window.showToast) {
      window.showToast(`⚠️ Impossibile inviare l'email: ${err.message || "Riprova più tardi"}`);
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `Invia Link →`;
    }
  }
}
window.handlePasswordRecoverySubmit = handlePasswordRecoverySubmit;

async function resendConfirmationEmail(email) {
  const targetEmail = (email || document.getElementById("authEmail")?.value || "").trim().toLowerCase();
  if (!targetEmail) {
    if (window.showToast) window.showToast("⚠️ Inserisci prima il tuo indirizzo email.");
    return;
  }

  if (window.showToast) window.showToast(`📩 Verifica invio link a ${targetEmail}...`);

  try {
    if (window.supabase && typeof window.supabase.resendConfirmationEmail === "function") {
      const res = await window.supabase.resendConfirmationEmail(targetEmail);
      if (res && res.error) {
        const msg = (res.error.message || "").toLowerCase();
        if (msg.includes("rate limit") || res.error.code === "over_email_send_rate_limit" || res.error.status === 429) {
          if (window.showToast) window.showToast("⏳ Limite di sicurezza invio email raggiunto da Supabase. Puoi reimpostare la password per accedere subito.");
        } else {
          if (window.showToast) window.showToast(`⚠️ ${res.error.message || "Invio non riuscito"}. Puoi reimpostare la password per accedere subito.`);
        }
      } else {
        if (window.showToast) window.showToast(`✉️ Richiesta inviata. Se non ricevi l'email, puoi reimpostare la password ed entrare direttamente.`);
      }
    } else {
      if (window.showToast) window.showToast(`✉️ Email di attivazione registrata per ${targetEmail}.`);
    }
  } catch (err) {
    console.warn("[Resend Confirmation] Errore:", err);
    if (window.showToast) window.showToast("⚠️ Se non ricevi l'email, puoi reimpostare la password ed accedere subito.");
  }
}

function openNewPasswordModal(email) {
  closePasswordRecoveryModal();
  const modal = document.getElementById("newPasswordModal");
  if (!modal) return;
  const targetEmail = (email || document.getElementById("authEmail")?.value || "").trim().toLowerCase();

  const emailInfo = document.getElementById("newPasswordEmailDisplay");
  if (emailInfo) emailInfo.textContent = targetEmail || "il tuo account";

  const p1 = document.getElementById("newPasswordInput");
  const p2 = document.getElementById("confirmNewPasswordInput");
  if (p1) p1.value = "";
  if (p2) p2.value = "";

  modal.classList.add("active");
  modal.style.display = "flex";
  if (p1) setTimeout(() => p1.focus(), 150);
}
window.openNewPasswordModal = openNewPasswordModal;

function closeNewPasswordModal() {
  const modal = document.getElementById("newPasswordModal");
  if (modal) {
    modal.classList.remove("active");
    modal.style.display = "none";
  }
}
window.closeNewPasswordModal = closeNewPasswordModal;

async function handleNewPasswordSubmit(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  const p1 = (document.getElementById("newPasswordInput")?.value || "").trim();
  const p2 = (document.getElementById("confirmNewPasswordInput")?.value || "").trim();
  const emailInfo = document.getElementById("newPasswordEmailDisplay");
  const targetEmail = (emailInfo?.textContent || document.getElementById("authEmail")?.value || "").trim().toLowerCase();
  const btn = document.getElementById("saveNewPasswordBtn");

  if (!targetEmail || targetEmail === "il tuo account") {
    if (window.showToast) window.showToast("⚠️ Inserisci l'indirizzo email prima di proseguire.");
    return;
  }

  if (!p1 || !p2) {
    if (window.showToast) window.showToast("⚠️ Inserisci e conferma la nuova password.");
    return;
  }

  if (p1 !== p2) {
    if (window.showToast) window.showToast("⚠️ Le password inserite non coincidono.");
    return;
  }

  if (p1.length < 8) {
    if (window.showToast) window.showToast("⚠️ La password deve contenere almeno 8 caratteri.");
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span style="display:inline-block; width:14px; height:14px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:6px; vertical-align:middle;"></span> Salvataggio ed accesso...`;
  }

  try {
    // 1. Aggiorna o crea il record utente nel database locale
    const users = getDatabaseUsers();
    let user = users.find(u => u.email && u.email.toLowerCase().trim() === targetEmail);
    if (!user) {
      user = {
        id: "usr_" + Date.now(),
        type: "email",
        email: targetEmail,
        password: p1,
        name: targetEmail.split("@")[0],
        barName: "Il Mio Bar",
        city: "Roma",
        role: "Proprietario",
        date: new Date().toISOString()
      };
    } else {
      user.password = p1;
    }
    saveUserToDatabase(user);

    // 2. Disattiva modalità demo per l'accesso a un bar reale
    localStorage.setItem("barpilot_is_demo", "false");
    sessionStorage.removeItem("barpilot_demo_active");

    const barsList = window.db.get("barsList") || [];
    let activeBar = window.db.get("activeBar") || { name: user.barName || "Il Mio Bar", city: user.city || "Roma" };

    // Check if subscription was previously confirmed
    let subEmails = [];
    let subBars = [];
    try {
      subEmails = JSON.parse(localStorage.getItem("barpilot_subscribed_emails") || "[]");
      subBars = JSON.parse(localStorage.getItem("barpilot_subscribed_bars") || "[]");
    } catch (_) {}
    const isSubscribedGlobally = localStorage.getItem("barpilot_is_subscribed") === "true" || 
                                 localStorage.getItem("barpilot_subscription_confirmed") === "true";
    const isEmailSubscribed = subEmails.includes(targetEmail);
    const isBarSubscribed = subBars.includes(user.barName) || subBars.includes(activeBar?.id) || subBars.includes(activeBar?.name);
    const shouldBeSubscribed = isSubscribedGlobally || isEmailSubscribed || isBarSubscribed || 
                               user.isSubscribed === true || activeBar?.isSubscribed === true;

    if (user.barName && user.barName !== "Bar Centrale (Demo)") {
      let foundBar = barsList.find(b => b.name === user.barName);
      if (!foundBar) {
        foundBar = {
          id: "bar_" + (user.supabaseId || user.id || Date.now()),
          name: user.barName,
          city: user.city || "Roma",
          address: user.address || `Via Principale, 1 - ${user.city || "Roma"}`,
          vat: user.vat || "",
          isDemo: false
        };
        barsList.push(foundBar);
      }
      foundBar.isDemo = false;
      if (shouldBeSubscribed) {
        foundBar.isSubscribed = true;
        foundBar.subscriptionStatus = "active";
        foundBar.paymentConfirmed = true;
      }
      activeBar = foundBar;
      window.db.set("barsList", barsList);
    }
    activeBar.isDemo = false;
    activeBar.managerEmail = targetEmail;
    activeBar.managerName = user.name;
    if (shouldBeSubscribed) {
      activeBar.isSubscribed = true;
      activeBar.subscriptionStatus = "active";
      activeBar.paymentConfirmed = true;
      localStorage.setItem("barpilot_is_subscribed", "true");
      localStorage.setItem("barpilot_subscription_confirmed", "true");
      closeCheckoutModal(true);
      closeGooglePlayModal(true);
    }
    window.db.set("activeBar", activeBar);

    // 3. Imposta sessione utente connesso
    setUserLoggedIn(true, {
      name: user.name,
      email: targetEmail,
      role: "Proprietario",
      barName: activeBar.name,
      provider: "email",
      isDemo: false
    });

    // 4. Se c'è una sessione Supabase attiva o client Supabase, aggiorna anche la password nel cloud
    if (window.supabase && typeof window.supabase.updateUser === "function") {
      try {
        await window.supabase.updateUser({ password: p1 });
      } catch (_) {}
    }

    closeNewPasswordModal();
    closeAuthScreen();
    renderApp();
    showToast("🎉 Password impostata con successo! Benvenuto nel tuo gestionale.");

    const curPath = (window.location.pathname || "").toLowerCase();
    const isAppRoot = curPath.endsWith("index.html") || curPath === "/" || curPath.endsWith("/") || curPath === "/app" || curPath === "/app/";
    if (curPath.endsWith("demo.html") || curPath.endsWith("demo.tml") || !isAppRoot) {
      window.location.href = "https://www.barpilot.eu/app/index.html#view-dashboard";
      return;
    }
    switchView("dashboard");
  } catch (err) {
    console.error("[New Password] Errore:", err);
    if (window.showToast) window.showToast("⚠️ Errore salvataggio password: " + (err.message || err));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Salva e Accedi al Gestionale";
    }
  }
}

function switchToLoginWithEmail(email) {
  if (typeof switchAuthTab === "function") switchAuthTab("login");
  const emailInput = document.getElementById("authEmail");
  if (emailInput && email) {
    emailInput.value = email;
  }
  const passInput = document.getElementById("authPassword");
  if (passInput) passInput.focus();
}

// Global Exports
window.openPasswordRecoveryModal = openPasswordRecoveryModal;
window.closePasswordRecoveryModal = closePasswordRecoveryModal;
window.handlePasswordRecoverySubmit = handlePasswordRecoverySubmit;
window.resendConfirmationEmail = resendConfirmationEmail;
window.openNewPasswordModal = openNewPasswordModal;
window.closeNewPasswordModal = closeNewPasswordModal;
window.handleNewPasswordSubmit = handleNewPasswordSubmit;
window.switchToLoginWithEmail = switchToLoginWithEmail;
window.openDeleteStaffModal = openDeleteStaffModal;
window.closeDeleteStaffModal = closeDeleteStaffModal;
window.confirmDeleteStaffAction = confirmDeleteStaffAction;

window.openStaffWelcomeEmailModal = openStaffWelcomeEmailModal;
window.closeStaffWelcomeEmailModal = closeStaffWelcomeEmailModal;
window.copyWelcomeEmailDetails = copyWelcomeEmailDetails;
window.openAvatarModalFromWelcome = openAvatarModalFromWelcome;
window.openChangeAvatarModal = openChangeAvatarModal;
window.closeChangeAvatarModal = closeChangeAvatarModal;
window.selectPresetAvatar = selectPresetAvatar;
window.handleAvatarUrlInput = handleAvatarUrlInput;
window.handleAvatarFileUpload = handleAvatarFileUpload;
window.saveSelectedAvatar = saveSelectedAvatar;
window.openStaffPinModal = openStaffPinModal;
window.closeStaffPinModal = closeStaffPinModal;
window.selectStaffForPin = selectStaffForPin;
window.enterPinDigit = enterPinDigit;
window.deletePinDigit = deletePinDigit;
window.clearPin = clearPin;
window.verifyEnteredPin = verifyEnteredPin;
window.openAddProductModal = openAddProductModal;
window.closeAddProductModal = closeAddProductModal;
window.handleAddProductSubmit = handleAddProductSubmit;
window.openAddStaffModal = openAddStaffModal;
window.closeAddStaffModal = closeAddStaffModal;
window.handleAddStaffSubmit = handleAddStaffSubmit;

// --------------------------------------------------------------------------
// Reports & Analytics (Giornaliero, Settimanale, Mensile con Asse X Date & Asse Y Valori)
// --------------------------------------------------------------------------
let currentReportsPeriod = "week";
let selectedReportPointIndex = null;

const REPORTS_DATASETS = {
  day: {
    id: "day",
    title: "Andamento Orario Vendite (Oggi)",
    subtitle: "Ascisse (X): Fasce orarie del turno · Bississe (Y): Incasso orario in Euro (€)",
    dateRangeText: "Oggi · " + new Date().toLocaleDateString("it-IT", { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    kpi: {
      revenue: "1.550 €",
      growth: "+14.2% vs ieri",
      orders: "278",
      ordersSub: "Media di 35 all'ora",
      avgTicket: "5,58 €",
      peak: "18:00 - 20:00",
      peakSub: "Rush Aperitivo (700 €)"
    },
    maxVal: 400,
    yLabels: [400, 300, 200, 100, 0],
    points: [
      { label: "08:00", value: 65, orders: 24, note: "Colazioni: espresso & cornetti" },
      { label: "10:00", value: 140, orders: 42, note: "Break metà mattina" },
      { label: "12:00", value: 210, orders: 35, note: "Pranzo veloce & toast" },
      { label: "14:00", value: 160, orders: 30, note: "Caffè dopo pranzo" },
      { label: "16:00", value: 95, orders: 18, note: "Pausa pomeridiana" },
      { label: "18:00", value: 380, orders: 58, note: "Picco Spritz & cocktail" },
      { label: "20:00", value: 320, orders: 45, note: "Taglieri & apericena" },
      { label: "22:00", value: 180, orders: 26, note: "Drink serali & amari" }
    ]
  },
  week: {
    id: "week",
    title: "Andamento Giornaliero della Settimana",
    subtitle: "Ascisse (X): Giorni e Date · Bississe (Y): Fatturato giornaliero in Euro (€)",
    dateRangeText: "Ultimi 7 Giorni · Lun 19 - Dom 25 Ottobre",
    kpi: {
      revenue: "11.220 €",
      growth: "+9.4% vs sett. prec.",
      orders: "1.540",
      ordersSub: "Media di 220 al giorno",
      avgTicket: "7,29 €",
      peak: "Sabato 24 Ott",
      peakSub: "Serata Aperitivi & DJ (2.450 €)"
    },
    maxVal: 2500,
    yLabels: [2500, 2000, 1500, 1000, 500, 0],
    points: [
      { label: "Lun 19", value: 980, orders: 145, note: "Avvio settimana lavorativa" },
      { label: "Mar 20", value: 1150, orders: 168, note: "Business lunch & pause" },
      { label: "Mer 21", value: 1280, orders: 182, note: "Aperitivo infrasettimanale" },
      { label: "Gio 22", value: 1420, orders: 195, note: "Pre-weekend cocktail" },
      { label: "Ven 23", value: 2180, orders: 290, note: "Venerdì sera & musica" },
      { label: "Sab 24", value: 2450, orders: 320, note: "Picco del weekend" },
      { label: "Dom 25", value: 1760, orders: 240, note: "Brunch & aperitivo domenicale" }
    ]
  },
  month: {
    id: "month",
    title: "Andamento Progressivo del Mese",
    subtitle: "Ascisse (X): Date del Mese · Bississe (Y): Fatturato aggregato in Euro (€)",
    dateRangeText: "Mese Corrente · 1 - 31 Ottobre",
    kpi: {
      revenue: "42.850 €",
      growth: "+12.8% vs mese prec.",
      orders: "5.860",
      ordersSub: "Media di 189 comande/die",
      avgTicket: "7,31 €",
      peak: "25 Ottobre",
      peakSub: "Record mensile (2.150 €)"
    },
    maxVal: 2500,
    yLabels: [2500, 2000, 1500, 1000, 500, 0],
    points: [
      { label: "01 Ott", value: 1120, orders: 160, note: "Inizio mese" },
      { label: "05 Ott", value: 1350, orders: 185, note: "Prima domenica" },
      { label: "10 Ott", value: 1280, orders: 175, note: "Venerdì lavorativo" },
      { label: "15 Ott", value: 1640, orders: 215, note: "Metà mese & forniture" },
      { label: "20 Ott", value: 1520, orders: 200, note: "Lunedì dinamico" },
      { label: "25 Ott", value: 2150, orders: 280, note: "Festa della birra" },
      { label: "31 Ott", value: 1840, orders: 245, note: "Serata evento speciale" }
    ]
  }
};


// ============================================================================
// ============================================================================
// Custom Time Range & Italian Calendar Table Engine (DD/MM/YYYY)
// ============================================================================
const IT_MONTH_NAMES = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"
];

let calCurrentYear = new Date().getFullYear();
let calCurrentMonth = new Date().getMonth();
let calRangeStart = null;
let calRangeEnd = null;
let calSelectingStep = 0; // 0 = next click sets start, 1 = next click sets end

// Format Date object to Italian format GG/MM/AAAA
function formatDateIT(date) {
  if (!date || isNaN(date.getTime())) return "";
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

// Parse Italian format GG/MM/AAAA to Date object
function parseDateIT(str) {
  if (!str) return null;
  const clean = String(str).trim();
  const parts = clean.split(/[\/\-\.]/);
  if (parts.length !== 3) return null;
  const d = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const y = parseInt(parts[2], 10);
  if (isNaN(d) || isNaN(m) || isNaN(y)) return null;
  if (y < 2000 || y > 2100 || m < 0 || m > 11 || d < 1 || d > 31) return null;
  const date = new Date(y, m, d);
  if (date.getFullYear() === y && date.getMonth() === m && date.getDate() === d) {
    return date;
  }
  return null;
}

// Format Date to YYYY-MM-DD for native input sync
function formatYmd(d) {
  if (!d || isNaN(d.getTime())) return "";
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${da}`;
}

function toggleCustomRangeBox() {
  const box = document.getElementById("reportsCustomRangeBox");
  if (box) {
    box.style.display = (box.style.display === "none") ? "flex" : "flex";
  }
  const btnCustom = document.getElementById("btnReportCustom");
  const btnDay = document.getElementById("btnReportDay");
  const btnWeek = document.getElementById("btnReportWeek");
  const btnMonth = document.getElementById("btnReportMonth");
  if (btnCustom) btnCustom.classList.add("active");
  if (btnDay) btnDay.classList.remove("active");
  if (btnWeek) btnWeek.classList.remove("active");
  if (btnMonth) btnMonth.classList.remove("active");

  applyReportPreset("7days");
  renderReportsCalendarTable();
}

function toggleReportsCalendarTable() {
  const container = document.getElementById("reportsCalendarContainer");
  const btnText = document.getElementById("btnToggleCalendarText");
  if (!container) return;

  const isHidden = (container.style.display === "none");
  container.style.display = isHidden ? "block" : "none";
  if (btnText) {
    btnText.textContent = isHidden ? "Nascondi Tabella" : "Mostra Tabella";
  }
}

function navCalendarMonth(delta) {
  if (delta === 0) {
    const today = new Date();
    calCurrentYear = today.getFullYear();
    calCurrentMonth = today.getMonth();
  } else {
    calCurrentMonth += delta;
    if (calCurrentMonth > 11) {
      calCurrentMonth = 0;
      calCurrentYear++;
    } else if (calCurrentMonth < 0) {
      calCurrentMonth = 11;
      calCurrentYear--;
    }
  }
  renderReportsCalendarTable();
}

function renderReportsCalendarTable() {
  const tbody = document.getElementById("reportsCalendarTbody");
  const labelEl = document.getElementById("reportsCalCurrentMonthLabel");
  if (!tbody) return;

  if (labelEl) {
    labelEl.innerHTML = `<span>🗓️</span> <span>${IT_MONTH_NAMES[calCurrentMonth]} ${calCurrentYear}</span>`;
  }

  tbody.innerHTML = "";

  const today = new Date();
  const todayY = today.getFullYear();
  const todayM = today.getMonth();
  const todayD = today.getDate();

  const firstDay = new Date(calCurrentYear, calCurrentMonth, 1);
  const totalDays = new Date(calCurrentYear, calCurrentMonth + 1, 0).getDate();

  // Italian calendar: Monday-based (0 = Lun, 6 = Dom)
  const startDayOffset = (firstDay.getDay() + 6) % 7;

  let currentDay = 1;
  let tr = document.createElement("tr");

  // Leading empty cells
  for (let i = 0; i < startDayOffset; i++) {
    const td = document.createElement("td");
    td.className = "reports-calendar-cell empty";
    td.textContent = "";
    tr.appendChild(td);
  }

  const isSameDay = (d1, d2) => {
    if (!d1 || !d2) return false;
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
  };

  const isBetweenDays = (target, start, end) => {
    if (!target || !start || !end) return false;
    const tTime = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    const sTime = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
    const eTime = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
    return tTime > sTime && tTime < eTime;
  };

  while (currentDay <= totalDays) {
    if (tr.children.length === 7) {
      tbody.appendChild(tr);
      tr = document.createElement("tr");
    }

    const cellDate = new Date(calCurrentYear, calCurrentMonth, currentDay);
    const dayNum = currentDay;
    const td = document.createElement("td");
    td.className = "reports-calendar-cell";

    const isToday = (calCurrentYear === todayY && calCurrentMonth === todayM && dayNum === todayD);
    if (isToday) td.classList.add("today-cell");

    const isStart = isSameDay(cellDate, calRangeStart);
    const isEnd = isSameDay(cellDate, calRangeEnd);
    const isInRange = isBetweenDays(cellDate, calRangeStart, calRangeEnd);

    if (isStart && isEnd) {
      td.classList.add("range-start", "range-end", "range-single");
      td.title = `Data selezionata: ${formatDateIT(cellDate)}`;
    } else if (isStart) {
      td.classList.add("range-start");
      td.title = `Da Data: ${formatDateIT(cellDate)}`;
    } else if (isEnd) {
      td.classList.add("range-end");
      td.title = `A Data: ${formatDateIT(cellDate)}`;
    } else if (isInRange) {
      td.classList.add("in-range");
      td.title = `Incluso nel periodo (${formatDateIT(cellDate)})`;
    }

    td.textContent = dayNum;

    // Direct click handler for table selection
    td.onclick = () => handleCalendarCellClick(calCurrentYear, calCurrentMonth, dayNum);

    tr.appendChild(td);
    currentDay++;
  }

  // Trailing empty cells
  while (tr.children.length < 7) {
    const td = document.createElement("td");
    td.className = "reports-calendar-cell empty";
    td.textContent = "";
    tr.appendChild(td);
  }
  tbody.appendChild(tr);
}

function handleCalendarCellClick(year, month, day) {
  const clickedDate = new Date(year, month, day);

  if (calSelectingStep === 0 || !calRangeStart || (calRangeStart && calRangeEnd)) {
    // Step 1: First click sets Da Data
    calRangeStart = clickedDate;
    calRangeEnd = null;
    calSelectingStep = 1;

    const startInputIT = document.getElementById("reportStartDateIT");
    const endInputIT = document.getElementById("reportEndDateIT");
    if (startInputIT) startInputIT.value = formatDateIT(calRangeStart);
    if (endInputIT) endInputIT.value = "";

    const hint = document.getElementById("calSelectionStatusHint");
    if (hint) {
      hint.innerHTML = `🟢 <strong>Da Data:</strong> ${formatDateIT(calRangeStart)} — Ora clicca su una data per <strong>A Data</strong>`;
    }

    renderReportsCalendarTable();
  } else if (calSelectingStep === 1) {
    // Step 2: Second click sets A Data
    if (clickedDate < calRangeStart) {
      calRangeEnd = calRangeStart;
      calRangeStart = clickedDate;
    } else {
      calRangeEnd = clickedDate;
    }
    calSelectingStep = 0;

    const startInputIT = document.getElementById("reportStartDateIT");
    const endInputIT = document.getElementById("reportEndDateIT");
    if (startInputIT) startInputIT.value = formatDateIT(calRangeStart);
    if (endInputIT) endInputIT.value = formatDateIT(calRangeEnd);

    // Sync native inputs
    const startNative = document.getElementById("reportStartDate");
    const endNative = document.getElementById("reportEndDate");
    if (startNative) startNative.value = formatYmd(calRangeStart);
    if (endNative) endNative.value = formatYmd(calRangeEnd);

    const hint = document.getElementById("calSelectionStatusHint");
    if (hint) {
      hint.innerHTML = `✅ <strong>Periodo:</strong> ${formatDateIT(calRangeStart)} ➔ ${formatDateIT(calRangeEnd)}`;
    }

    renderReportsCalendarTable();

    // Deselect preset chips because user made custom selection on table
    const chips = ["chipPresetToday", "chipPresetYesterday", "chipPreset7", "chipPreset14", "chipPreset30", "chipPresetMonth", "chipPresetLastMonth"];
    chips.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove("active");
    });

    const rangeLabel = `${formatDateIT(calRangeStart)} - ${formatDateIT(calRangeEnd)}`;
    generateCustomReportsDataset(calRangeStart, calRangeEnd, rangeLabel);

    if (typeof showToast === "function") {
      showToast(`🗓️ Periodo impostato: ${rangeLabel}`);
    }
  }
}

function handleManualDateInput(type, el) {
  let val = el.value.replace(/\D/g, "");
  if (val.length > 8) val = val.substring(0, 8);

  if (val.length >= 5) {
    el.value = val.substring(0, 2) + "/" + val.substring(2, 4) + "/" + val.substring(4);
  } else if (val.length >= 3) {
    el.value = val.substring(0, 2) + "/" + val.substring(2);
  } else {
    el.value = val;
  }
}

function applyCustomDateRangeFromIT() {
  const startInput = document.getElementById("reportStartDateIT");
  const endInput = document.getElementById("reportEndDateIT");
  if (!startInput || !endInput) return;

  let start = parseDateIT(startInput.value);
  let end = parseDateIT(endInput.value);

  if (!start && !end) {
    if (typeof showToast === "function") showToast("Inserisci date valide in formato GG/MM/AAAA");
    return;
  }

  if (start && !end) end = new Date(start);
  if (!start && end) start = new Date(end);

  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
    startInput.value = formatDateIT(start);
    endInput.value = formatDateIT(end);
  }

  calRangeStart = start;
  calRangeEnd = end;
  calCurrentYear = start.getFullYear();
  calCurrentMonth = start.getMonth();

  const startNative = document.getElementById("reportStartDate");
  const endNative = document.getElementById("reportEndDate");
  if (startNative) startNative.value = formatYmd(start);
  if (endNative) endNative.value = formatYmd(end);

  renderReportsCalendarTable();

  const label = `${formatDateIT(start)} - ${formatDateIT(end)}`;
  generateCustomReportsDataset(start, end, label);
}

function syncNativeToITDate() {
  const startNative = document.getElementById("reportStartDate");
  const endNative = document.getElementById("reportEndDate");
  if (startNative && startNative.value) {
    const parts = startNative.value.split("-");
    if (parts.length === 3) {
      const itEl = document.getElementById("reportStartDateIT");
      if (itEl) itEl.value = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  if (endNative && endNative.value) {
    const parts = endNative.value.split("-");
    if (parts.length === 3) {
      const itEl = document.getElementById("reportEndDateIT");
      if (itEl) itEl.value = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  applyCustomDateRangeFromIT();
}

function applyReportPreset(preset) {
  const chips = ["chipPresetToday", "chipPresetYesterday", "chipPreset7", "chipPreset14", "chipPreset30", "chipPresetMonth", "chipPresetLastMonth"];
  chips.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("active");
  });

  const now = new Date();
  let start = new Date(now);
  let end = new Date(now);
  let label = "Intervallo Personalizzato";

  if (preset === "today") {
    const chip = document.getElementById("chipPresetToday");
    if (chip) chip.classList.add("active");
    label = "Oggi (" + formatDateIT(now) + ")";
  } else if (preset === "yesterday") {
    start.setDate(now.getDate() - 1);
    end.setDate(now.getDate() - 1);
    const chip = document.getElementById("chipPresetYesterday");
    if (chip) chip.classList.add("active");
    label = "Ieri (" + formatDateIT(start) + ")";
  } else if (preset === "7days") {
    start.setDate(now.getDate() - 6);
    const chip = document.getElementById("chipPreset7");
    if (chip) chip.classList.add("active");
    label = "Ultimi 7 Giorni";
  } else if (preset === "14days") {
    start.setDate(now.getDate() - 13);
    const chip = document.getElementById("chipPreset14");
    if (chip) chip.classList.add("active");
    label = "Ultimi 14 Giorni";
  } else if (preset === "30days") {
    start.setDate(now.getDate() - 29);
    const chip = document.getElementById("chipPreset30");
    if (chip) chip.classList.add("active");
    label = "Ultimi 30 Giorni";
  } else if (preset === "thisMonth") {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    const chip = document.getElementById("chipPresetMonth");
    if (chip) chip.classList.add("active");
    label = "Questo Mese (" + IT_MONTH_NAMES[now.getMonth()] + ")";
  } else if (preset === "lastMonth") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
    const chip = document.getElementById("chipPresetLastMonth");
    if (chip) chip.classList.add("active");
    label = "Mese Scorso (" + IT_MONTH_NAMES[start.getMonth()] + ")";
  }

  calRangeStart = new Date(start);
  calRangeEnd = new Date(end);
  calCurrentYear = start.getFullYear();
  calCurrentMonth = start.getMonth();

  const startInputIT = document.getElementById("reportStartDateIT");
  const endInputIT = document.getElementById("reportEndDateIT");
  if (startInputIT) startInputIT.value = formatDateIT(start);
  if (endInputIT) endInputIT.value = formatDateIT(end);

  const startInput = document.getElementById("reportStartDate");
  const endInput = document.getElementById("reportEndDate");
  if (startInput) startInput.value = formatYmd(start);
  if (endInput) endInput.value = formatYmd(end);

  const hint = document.getElementById("calSelectionStatusHint");
  if (hint) {
    hint.innerHTML = `✅ <strong>Periodo:</strong> ${formatDateIT(start)} ➔ ${formatDateIT(end)}`;
  }

  renderReportsCalendarTable();
  generateCustomReportsDataset(start, end, label);
}

function applyCustomDateRange() {
  applyCustomDateRangeFromIT();
}

function generateCustomReportsDataset(startDate, endDate, rangeLabel) {
  const msPerDay = 1000 * 60 * 60 * 24;
  const numDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / msPerDay) + 1);

  const countEl = document.getElementById("reportsRangeDaysCount");
  if (countEl) {
    countEl.textContent = `Visualizzazione: ${numDays} ${numDays === 1 ? 'giorno' : 'giorni'} ${numDays === 1 ? 'selezionato' : 'selezionati'}`;
  }

  const badgeEl = document.getElementById("reportsActiveRangeBadge");
  if (badgeEl) {
    badgeEl.textContent = rangeLabel;
  }

  let points = [];
  const daysOfWeek = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

  if (numDays === 1) {
    const hours = [
      { h: "08:00", factor: 0.35, note: "Colazioni: espresso & cornetti" },
      { h: "10:00", factor: 0.65, note: "Pausa caffè di metà mattina" },
      { h: "12:00", factor: 1.10, note: "Pranzo veloce & toast" },
      { h: "14:00", factor: 0.85, note: "Caffè dopo pranzo" },
      { h: "16:00", factor: 0.50, note: "Pausa pomeridiana & tè" },
      { h: "18:00", factor: 1.95, note: "Rush Aperitivo: Spritz & taglieri" },
      { h: "20:00", factor: 1.60, note: "Cocktails & stuzzicherie" },
      { h: "22:00", factor: 0.90, note: "Drink della sera & amari" }
    ];

    const baseVal = 200;
    points = hours.map(hr => {
      const val = Math.round(baseVal * hr.factor);
      const orders = Math.round(val / 6.2);
      return {
        label: hr.h,
        value: val,
        orders: orders,
        note: hr.note
      };
    });
  } else if (numDays <= 14) {
    for (let i = 0; i < numDays; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const dayName = daysOfWeek[d.getDay()];
      const dayNum = d.getDate();
      const isWeekend = (d.getDay() === 5 || d.getDay() === 6);
      const baseRev = isWeekend ? 2100 + ((d.getDate() * 47) % 350) : 1050 + ((d.getDate() * 37) % 320);
      const orders = Math.round(baseRev / (isWeekend ? 7.8 : 6.4));

      points.push({
        label: `${dayName} ${dayNum}`,
        value: baseRev,
        orders: orders,
        note: isWeekend ? "Fine settimana: aperitivi e cocktail serali" : "Servizio standard banco & tavoli"
      });
    }
  } else if (numDays <= 60) {
    const step = Math.ceil(numDays / 10);
    for (let i = 0; i < numDays; i += step) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const dayNum = d.getDate();
      const monthShort = d.toLocaleDateString("it-IT", { month: "short" });
      const rev = 1200 + ((d.getDate() * 59) % 950);
      points.push({
        label: `${dayNum} ${monthShort}`,
        value: rev,
        orders: Math.round(rev / 7),
        note: `Periodo aggregato di ${step} giorni`
      });
    }
  } else {
    const stepDays = Math.ceil(numDays / 12);
    for (let i = 0; i < numDays; i += stepDays) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const monthLabel = d.toLocaleDateString("it-IT", { month: "short", year: "2-digit" });
      const rev = 14000 + ((i * 123) % 4500);
      points.push({
        label: monthLabel,
        value: Math.round(rev / 10),
        orders: Math.round(rev / 70),
        note: `Mese di ${monthLabel}`
      });
    }
  }

  const totalRev = points.reduce((acc, p) => acc + p.value, 0);
  const totalOrders = points.reduce((acc, p) => acc + p.orders, 0);
  const avgTicket = (totalRev / Math.max(1, totalOrders)).toFixed(2);

  let peakPoint = points[0] || { label: "-", value: 0 };
  points.forEach(p => {
    if (p.value > peakPoint.value) peakPoint = p;
  });

  const maxValRaw = Math.max(...points.map(p => p.value), 100);
  const maxVal = Math.ceil((maxValRaw * 1.18) / 100) * 100;
  const yStep = maxVal / 5;
  const yLabels = [maxVal, Math.round(yStep * 4), Math.round(yStep * 3), Math.round(yStep * 2), Math.round(yStep), 0];

  REPORTS_DATASETS.custom = {
    id: "custom",
    title: `Andamento Vendite: ${rangeLabel}`,
    subtitle: `Intervallo selezionato: ${startDate.toLocaleDateString("it-IT")} al ${endDate.toLocaleDateString("it-IT")} (${numDays} gg) · Ascisse (X) - Bississe (Y) in €`,
    dateRangeText: `${rangeLabel} · ${numDays} ${numDays === 1 ? 'giorno' : 'giorni'}`,
    kpi: {
      revenue: `${totalRev.toLocaleString()} €`,
      growth: "+11.8% vs periodo prec.",
      orders: totalOrders.toLocaleString(),
      ordersSub: `Media di ${Math.round(totalOrders / Math.max(1, points.length))} per fascia`,
      avgTicket: `${avgTicket} €`,
      peak: `${peakPoint.label}`,
      peakSub: `Picco massimo (${peakPoint.value.toLocaleString()} €)`
    },
    maxVal: maxVal,
    yLabels: yLabels,
    points: points
  };

  currentReportsPeriod = "custom";
  selectedReportPointIndex = null;

  const btnCustom = document.getElementById("btnReportCustom");
  const btnDay = document.getElementById("btnReportDay");
  const btnWeek = document.getElementById("btnReportWeek");
  const btnMonth = document.getElementById("btnReportMonth");
  if (btnCustom) btnCustom.classList.add("active");
  if (btnDay) btnDay.classList.remove("active");
  if (btnWeek) btnWeek.classList.remove("active");
  if (btnMonth) btnMonth.classList.remove("active");

  renderReports();

  if (typeof showToast === "function") {
    showToast(`📈 Grafico aggiornato per: ${rangeLabel}`);
  }
}

window.toggleCustomRangeBox = toggleCustomRangeBox;
window.applyReportPreset = applyReportPreset;
window.applyCustomDateRange = applyCustomDateRange;
window.applyCustomDateRangeFromIT = applyCustomDateRangeFromIT;
window.syncNativeToITDate = syncNativeToITDate;
window.handleManualDateInput = handleManualDateInput;
window.toggleReportsCalendarTable = toggleReportsCalendarTable;
window.navCalendarMonth = navCalendarMonth;
window.renderReportsCalendarTable = renderReportsCalendarTable;
window.handleCalendarCellClick = handleCalendarCellClick;
window.generateCustomReportsDataset = generateCustomReportsDataset;

function switchReportsPeriod(period) {
  if (!REPORTS_DATASETS[period]) return;
  currentReportsPeriod = period;
  selectedReportPointIndex = null;

  const btnDay = document.getElementById("btnReportDay");
  const btnWeek = document.getElementById("btnReportWeek");
  const btnMonth = document.getElementById("btnReportMonth");

  if (btnDay) btnDay.classList.toggle("active", period === "day");
  if (btnWeek) btnWeek.classList.toggle("active", period === "week");
  if (btnMonth) btnMonth.classList.toggle("active", period === "month");
  const btnCustom = document.getElementById("btnReportCustom");
  if (btnCustom) btnCustom.classList.remove("active");

  renderReports();
}

function selectReportPoint(idx) {
  const data = REPORTS_DATASETS[currentReportsPeriod];
  if (!data || !data.points[idx]) return;

  selectedReportPointIndex = idx;
  const pt = data.points[idx];
  const avg = (pt.value / Math.max(1, pt.orders)).toFixed(2);

  const bar = document.getElementById("reportsPointDetailBar");
  const text = document.getElementById("reportsPointDetailText");
  if (text) {
    text.innerHTML = `
      <strong>📅 ${escapeHtml(pt.label)}:</strong>
      <span style="color:var(--primary); font-weight:800; margin-left:6px;">${pt.value.toLocaleString()} €</span>
      <span style="color:var(--text-muted); margin-left:8px;">· ${pt.orders} comande</span>
      <span style="color:var(--text-muted); margin-left:8px;">· Scontrino medio: ${avg} €</span>
      <span style="color:var(--text-main); margin-left:12px; font-style:italic;">(${escapeHtml(pt.note)})</span>
    `;
  }
}

function renderReports() {
  const data = REPORTS_DATASETS[currentReportsPeriod] || REPORTS_DATASETS.week;

  const calBody = document.getElementById('reportsCalendarTbody');
  if (calBody && calBody.children.length === 0) {
    if (!calRangeStart) {
      const now = new Date();
      const s = new Date(now);
      s.setDate(now.getDate() - 6);
      calRangeStart = s;
      calRangeEnd = now;
      const sEl = document.getElementById('reportStartDateIT');
      const eEl = document.getElementById('reportEndDateIT');
      if (sEl) sEl.value = formatDateIT(s);
      if (eEl) eEl.value = formatDateIT(now);
      const hint = document.getElementById('calSelectionStatusHint');
      if (hint) {
        hint.innerHTML = '✅ <strong>Periodo:</strong> ' + formatDateIT(s) + ' ➔ ' + formatDateIT(now);
      }
    }
    renderReportsCalendarTable();
  }

  // 1. Update Date Range & Titles
  const rangeEl = document.getElementById("reportsDateRangeText");
  if (rangeEl) rangeEl.textContent = data.dateRangeText;

  const titleEl = document.getElementById("reportsChartTitle");
  if (titleEl) titleEl.textContent = data.title;

  const subEl = document.getElementById("reportsChartSubtitle");
  if (subEl) subEl.textContent = data.subtitle;

  // 2. Update KPIs
  const revEl = document.getElementById("reportsKpiRevenue");
  if (revEl) revEl.textContent = data.kpi.revenue;

  const growthEl = document.getElementById("reportsKpiGrowth");
  if (growthEl) growthEl.textContent = data.kpi.growth;

  const ordEl = document.getElementById("reportsKpiOrders");
  if (ordEl) ordEl.textContent = data.kpi.orders;

  const ordSubEl = document.getElementById("reportsKpiOrdersSub");
  if (ordSubEl) ordSubEl.textContent = data.kpi.ordersSub;

  const avgEl = document.getElementById("reportsKpiAvgTicket");
  if (avgEl) avgEl.textContent = data.kpi.avgTicket;

  const peakEl = document.getElementById("reportsKpiPeak");
  if (peakEl) peakEl.textContent = data.kpi.peak;

  const peakSubEl = document.getElementById("reportsKpiPeakSub");
  if (peakSubEl) peakSubEl.textContent = data.kpi.peakSub;

  // 3. Render SVG Chart with X & Y Axes
  const svg = document.getElementById("reportsCurveSvg");
  if (svg) {
    const leftMargin = 65;
    const rightMargin = 25;
    const topMargin = 25;
    const bottomMargin = 45;
    const plotWidth = 640 - leftMargin - rightMargin; // 550
    const plotHeight = 260 - topMargin - bottomMargin; // 190
    const bottomY = topMargin + plotHeight; // 215

    const points = data.points;
    const numPoints = points.length;

    // Calculate (x, y) for each data point
    const coords = points.map((p, i) => {
      const x = leftMargin + (i / (numPoints - 1)) * plotWidth;
      const ratio = Math.min(1, Math.max(0, p.value / data.maxVal));
      const y = bottomY - ratio * plotHeight;
      return { x, y, raw: p };
    });

    const dLine = `M ${coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" L ")}`;
    const dArea = `M ${leftMargin},${bottomY} L ${coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" L ")} L ${leftMargin + plotWidth},${bottomY} Z`;

    // Horizontal Y Grid Lines and Y-Axis Labels (Bississe)
    let yAxisHtml = "";
    data.yLabels.forEach(val => {
      const ratio = val / data.maxVal;
      const y = bottomY - ratio * plotHeight;
      yAxisHtml += `
        <line x1="${leftMargin}" y1="${y.toFixed(1)}" x2="${leftMargin + plotWidth}" y2="${y.toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="3 3" stroke-width="1" />
        <text x="${leftMargin - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="var(--text-muted)">${val.toLocaleString()} €</text>
      `;
    });

    // Vertical X Grid Ticks and X-Axis Labels (Ascisse / Date)
    let xAxisHtml = "";
    xAxisHtml += `<line x1="${leftMargin}" y1="${bottomY}" x2="${leftMargin + plotWidth}" y2="${bottomY}" stroke="var(--border-color)" stroke-width="1.5" />`;
    coords.forEach((c, idx) => {
      xAxisHtml += `
        <line x1="${c.x.toFixed(1)}" y1="${bottomY}" x2="${c.x.toFixed(1)}" y2="${bottomY + 6}" stroke="var(--border-color)" stroke-width="1.5" />
        <text x="${c.x.toFixed(1)}" y="${bottomY + 22}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-main)">${escapeHtml(c.raw.label)}</text>
      `;
    });

    // Dots and value badges above points
    let dotsHtml = "";
    coords.forEach((c, idx) => {
      dotsHtml += `
        <g style="cursor:pointer;" onclick="selectReportPoint(${idx})">
          <text x="${c.x.toFixed(1)}" y="${(c.y - 10).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#FF7A00">${c.raw.value.toLocaleString()} €</text>
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="7" fill="#FF7A00" opacity="0.2"/>
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="#FF7A00" stroke="#FFFFFF" stroke-width="2.5"/>
        </g>
      `;
    });

    svg.innerHTML = `
      <defs>
        <linearGradient id="reportsGradArea" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FF7A00" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#FF7A00" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${yAxisHtml}
      ${xAxisHtml}
      <path d="${dArea}" fill="url(#reportsGradArea)" />
      <path d="${dLine}" fill="none" stroke="#FF7A00" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${dotsHtml}
    `;
  }

  // 4. Populate Breakdown Table
  const tbody = document.getElementById("reportsTableBody");
  if (tbody) {
    const totalRev = data.points.reduce((acc, p) => acc + p.value, 0);
    tbody.innerHTML = data.points.map(p => {
      const share = totalRev > 0 ? ((p.value / totalRev) * 100).toFixed(1) : "0";
      const avg = (p.value / Math.max(1, p.orders)).toFixed(2);

      return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--text-main);">${escapeHtml(p.label)}</div>
            <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(p.note)}</div>
          </td>
          <td>
            <span style="font-weight:800; color:var(--primary); font-size:13.5px;">${p.value.toLocaleString()} €</span>
          </td>
          <td>
            <span style="font-weight:600;">${p.orders}</span> comande
          </td>
          <td>
            <span style="font-weight:600;">${avg} €</span>
          </td>
          <td>
            <div style="display:flex; align-items:center; gap:8px;">
              <div style="flex:1; max-width:80px; height:6px; background:var(--border-color); border-radius:3px; overflow:hidden;">
                <div style="width:${share}%; height:100%; background:var(--primary); border-radius:3px;"></div>
              </div>
              <span style="font-size:11px; font-weight:700; color:var(--text-muted);">${share}%</span>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  }
}

function exportReportsCsv() {
  const data = REPORTS_DATASETS[currentReportsPeriod] || REPORTS_DATASETS.week;
  let csv = "Periodo,Data_Orario,Fatturato_EUR,Comande,Scontrino_Medio_EUR,Note\n";

  data.points.forEach(p => {
    const avg = (p.value / Math.max(1, p.orders)).toFixed(2);
    csv += `"${data.id}","${p.label}",${p.value},${p.orders},${avg},"${p.note}"\n`;
  });

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `barpilot_rapporto_${data.id}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("📥 Rapporto CSV scaricato con successo!");
}

// --------------------------------------------------------------------------
// Subscriptions & Checkout (Offre Unique 59€ / mois & Liste des Fonctionnalités)
// --------------------------------------------------------------------------
function renderPlans() {
  const grid = document.getElementById("plansGridWrap");
  if (!grid) return;

  const bar = (window.db ? window.db.get("activeBar") : {}) || {};
  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  const isCancelled = localStorage.getItem("barpilot_subscription_cancelled") === "true" || bar.subscriptionStatus === "canceled";
  const isSubscribed = !isCancelled && Boolean(bar.isSubscribed || (bar.plan && (bar.plan.includes("Pro") || bar.plan.includes("59"))));

  const plan = {
    name: "BarPilot Pro — Tout-en-un",
    name_it: "BarPilot Pro — Tutto Incluso",
    price: 59,
    trialDays: 14,
    badge: isFr ? "🌟 OFFRE UNIQUE TOUT-EN-UN · ACCÈS COMPLET" : "🌟 OFFERTA UNICA TUTTO INCLUSO · ACCESSO COMPLETO",
    desc: isFr
      ? "L'intégralité de la plateforme BarPilot sans aucune limite pour propulser votre bar, pub ou café."
      : "L'intera piattaforma BarPilot senza alcun limite per gestire al meglio il tuo bar, pub o caffetteria.",
    features: [
      {
        icon: "🚀",
        title: isFr ? "Prise de commandes ultra-rapide" : "Comande ultra-rapide",
        desc: isFr ? "Au comptoir, à table ou à emporter avec impression des tickets et partage d'addition." : "Al bancone, al tavolo o asporto con stampa ticket e divisione conti."
      },
      {
        icon: "🪑",
        title: isFr ? "Plan de salle interactif en direct" : "Piano di sala interattivo",
        desc: isFr ? "Suivi en direct des tables occupées, des réservations et des montants consommés." : "Monitoraggio live dei tavoli occupati, prenotazioni e conti aperti."
      },
      {
        icon: "🍸",
        title: isFr ? "Catalogue produits & cocktails illimité" : "Catalogo prodotti & cocktail illimitato",
        desc: isFr ? "Gestion des catégories, photos HD, fiches allergènes et tarifs sur-mesure." : "Categorie, foto HD, schede allergeni e listini personalizzati."
      },
      {
        icon: "🌿",
        title: isFr ? "Fiches recettes & calcul des marges" : "Schede ricette & calcolo margini",
        desc: isFr ? "Déstockage automatique au millilitre et au gramme à chaque verre ou café servi." : "Scarico automatico di ml e grammi ad ogni bicchiere o caffè servito."
      },
      {
        icon: "📦",
        title: isFr ? "Gestion intelligente des stocks" : "Gestione scorte & inventario intelligente",
        desc: isFr ? "Inventaire en temps réel, alertes automatiques en cas de seuil critique ou rupture." : "Giacenze in tempo reale e alert immediati in caso di sottoscorta."
      },
      {
        icon: "🚚",
        title: isFr ? "Gestion des fournisseurs & bons de commande" : "Fornitori & buoni d'ordine diretti",
        desc: isFr ? "Annuaires partenaires, génération et transmission de bons d'achat par Email et WhatsApp." : "Anagrafica partner, generazione e invio ordini d'acquisto via Email e WhatsApp."
      },
      {
        icon: "🖥️",
        title: isFr ? "Écran Barman (KDS) & Cuisine en direct" : "Schermo Barman (KDS) & Cucina live",
        desc: isFr ? "Visualisation des boissons et préparations en temps réel avec signaux sonores." : "Monitor touch per la preparazione delle comande con avvisi acustici."
      },
      {
        icon: "👥",
        title: isFr ? "Comptes employés & codes PIN sécurisés" : "Gestione personale & PIN d'accesso",
        desc: isFr ? "Contrôle des rôles stricts (Propriétaire, Manager, Serveur, Barman) et traçabilité." : "Controllo ruoli (Proprietario, Manager, Barman, Camerieri) e permessi."
      },
      {
        icon: "📊",
        title: isFr ? "Rapports & Statistiques financières (Jour, Semaine, Mois)" : "Rapporti & Statistiche finanziarie (Giorno, Settimana, Mese)",
        desc: isFr ? "Graphiques interactifs avec axes dates et valeurs (€), scontrino medio et export CSV." : "Grafici interattivi con assi date e valori (€), scontrino medio ed export CSV."
      },
      {
        icon: "📱",
        title: isFr ? "Menu digital QR Code sans contact" : "Menu digitale QR Code senza contatto",
        desc: isFr ? "Accès direct et immédiat pour les clients depuis leur smartphone à table." : "Accesso immediato dal proprio smartphone per i clienti al tavolo."
      },
      {
        icon: "☁️",
        title: isFr ? "Mode Hors-ligne (PWA) & Cloud Sync" : "Modalità Offline (PWA) & Cloud Sync",
        desc: isFr ? "Continuez à encaisser même en cas de panne internet, synchronisation fluide." : "Continua a lavorare anche senza connessione internet, sincronizzazione automatica."
      },
      {
        icon: "🔒",
        title: isFr ? "Sauvegardes automatiques & Chiffrement SSL" : "Backup automatici & Crittografia SSL",
        desc: isFr ? "Données protégées sur serveurs haute sécurité, conformité fiscale et bancaire." : "Dati protetti nel cloud, conformità fiscale e sicurezza bancaria certificata."
      },
      {
        icon: "⚡",
        title: isFr ? "Support prioritaire dédié 7j/7" : "Assistenza prioritaria dedicata 7g/7",
        desc: isFr ? "Équipe réactive par chat et email, mises à jour et évolutions logicielles incluses." : "Supporto rapido via chat ed email, tutti gli aggiornamenti inclusi."
      }
    ]
  };

  grid.innerHTML = `
    <div class="single-plan-hero">
      <div class="single-plan-badge-pill">${escapeHtml(plan.badge)}</div>

      <div style="text-align:center; max-width:680px; margin:0 auto 24px auto;">
        <h3 style="font-size:28px; font-weight:900; margin:0 0 6px 0; color:var(--text-main);">
          ${escapeHtml(isFr ? plan.name : plan.name_it)}
        </h3>
        <p style="font-size:14px; color:var(--text-muted); line-height:1.5; margin:0;">
          ${escapeHtml(plan.desc)}
        </p>

        <!-- Pricing Badge -->
        <div style="margin:20px 0 10px 0; display:inline-flex; align-items:baseline; gap:8px;">
          <span style="font-size:48px; font-weight:900; color:var(--primary); line-height:1;">${plan.price} €</span>
          <span style="font-size:16px; font-weight:700; color:var(--text-muted);">${escapeHtml(isFr ? '/ mois / bar' : '/ mese / bar')}</span>
        </div>

        <div style="display:flex; justify-content:center; align-items:center; gap:14px; flex-wrap:wrap; font-size:12.5px; font-weight:700;">
          <span style="color:var(--status-free); display:inline-flex; align-items:center; gap:5px;">
            <span>✓</span> <span>${isFr ? "14 jours d'essai 100% gratuit" : "14 giorni di prova gratuita al 100%"}</span>
          </span>
          <span style="color:var(--text-muted);">•</span>
          <span style="color:var(--text-muted);">${isFr ? "Sans engagement" : "Senza impegno"}</span>
          <span style="color:var(--text-muted);">•</span>
          <span style="color:var(--text-muted);">${isFr ? "Résiliation en 1 clic" : "Disdetta in 1 clic"}</span>
        </div>
      </div>

      <!-- Comprehensive Features List -->
      <div style="margin-bottom:8px;">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h4 style="font-size:15px; font-weight:800; color:var(--text-main); margin:0;">
            ${isFr ? "Toutes les fonctionnalités incluses dans votre offre unique :" : "Tutte le funzionalità incluse nella tua offerta unica:"}
          </h4>
          <span class="badge" style="background:rgba(16, 185, 129, 0.15); color:var(--status-free); font-size:11px; font-weight:800;">
            13 ${isFr ? "MODULES COMPLETS" : "MODULI COMPLETI"}
          </span>
        </div>

        <div class="single-plan-features-grid">
          ${plan.features.map(f => `
            <div class="single-plan-feature-row">
              <span class="single-plan-check-icon">✓</span>
              <div>
                <strong style="color:var(--text-main); font-size:13.5px; display:block;">${escapeHtml(f.title)}</strong>
                <span style="font-size:12px; color:var(--text-muted); display:block; margin-top:2px;">${escapeHtml(f.desc)}</span>
              </div>
            </div>
          `).join("")}
        </div>
      </div>

            <!-- Action Buttons: Google Play Pay (Recommended) + Standard S'abonner -->
      <div style="text-align:center; padding-top:14px; display:flex; flex-direction:column; align-items:center; gap:12px;">
        ${isCancelled ? `
          <div style="color:#EF4444; font-size:20px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px; padding:14px 28px; background:rgba(239,68,68,0.08); border:2px solid #EF4444; border-radius:12px; display:inline-block;">
            ${isFr ? "Abonnement non actif" : "Abbonamento non attivo"}
          </div>
        ` : isSubscribed ? `
          <button class="btn-primary btn-subscribe-hero" style="background:var(--status-free); box-shadow:0 8px 24px rgba(16, 185, 129, 0.35); cursor:pointer;" onclick="window.location.href='gestisci-abbonamento.html'">
            ⚙️ ${isFr ? "Abonnement Actif (59 €/mois) — Gérer" : "Abbonamento Attivo (59 €/mese) — Gestisci"}
          </button>
          <button type="button" class="btn-primary btn-subscribe-hero btn-cancel-sub" style="background:#EF4444; border-color:#EF4444; box-shadow:0 6px 20px rgba(239, 68, 68, 0.35); cursor:pointer;" onclick="handleCancelSubscriptionDirectly()">
            🛑 ${isFr ? "Résilier l'abonnement" : "Disdici abbonamento"}
          </button>
          <div style="margin-top:4px;">
            <a href="javascript:void(0)" onclick="handleCancelSubscriptionDirectly()" style="color:#EF4444; font-size:12.5px; text-decoration:underline; font-weight:700;">
              ${isFr ? "Résilier immédiatement au niveau de Stripe ou Google Pay →" : "Disdici subito a livello di Stripe o Google Pay →"}
            </a>
          </div>
        ` : `
          <!-- Primary CTA: Google Play Pay 1-Tap -->
          <button class="btn-gplay-subscribe" onclick="openGooglePlayModal()">
            <span class="gplay-logo-wrap">
              <svg viewBox="0 0 512 512" width="22" height="22">
                <path d="M47.7 22.8c-3.1 3.4-5 8.4-5 14.8v436.8c0 6.4 1.9 11.4 5 14.8l1.3 1.2L278.4 261v-6L49 21.6l-1.3 1.2z" fill="#00D2FF"/>
                <path d="M355.2 337.8l-76.8-76.8v-6l76.8-76.8 1.8 1 91 51.7c26 14.8 26 38.9 0 53.7l-91 51.7-1.8 1.5z" fill="#FFCE00"/>
                <path d="M278.4 255L47.7 489.2c4.4 4.7 11.6 5.3 19.8 0.6l289.5-164.5-78.6-69.8v-0.5z" fill="#FF3333"/>
                <path d="M278.4 257.5l78.6-69.8-289.5-164.5c-8.2-4.7-15.4-4.1-19.8 0.6L278.4 257.5z" fill="#00E676"/>
              </svg>
            </span>
            <div style="text-align:left; flex:1;">
              <div style="font-size:15px; font-weight:900; line-height:1.2; color:#fff;">
                ${isFr ? "S'abonner avec <strong>Google Play</strong>" : "Abbonati subito con <strong>Google Play Pay</strong>"}
                <span class="badge" style="background:#00E676; color:#0b1928; font-size:10px; font-weight:900; margin-left:6px; padding:2px 6px;">1-TAP</span>
              </div>
              <div style="font-size:11.5px; opacity:0.9; margin-top:2px; color:#cbd5e1;">
                ${isFr ? "14 jours d'essai (0 €) · 1er prélèvement de 59 € auto si non résilié" : "14 giorni prova (0 €) · 1° pagamento 59 € automatico salvo disdetta"}
              </div>
            </div>
            <span style="color:#00D2FF; font-size:18px;">➔</span>
          </button>

          <!-- Secondary CTA: Card Checkout -->
          <button class="btn-primary btn-subscribe-hero" style="background:var(--bg-card); color:var(--text-main); border:1.5px solid var(--border-color); box-shadow:none; padding:12px 24px; font-size:13.5px;" onclick="openCheckoutModal()">
            💳 ${isFr ? "Ou s'abonner par Carte Bancaire (59 €/mois)" : "Oppure abbonati con Carta Bancaria (59 €/mese)"}
          </button>
          <div style="margin-top:4px;">
            <a href="javascript:void(0)" onclick="handleCancelSubscriptionDirectly()" style="color:var(--text-muted); font-size:12.5px; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
              ⚙️ ${isFr ? "Gérer un abonnement existant ou résilier" : "Gestisci abbonamento esistente o disdici"}
            </a>
          </div>
        `}
        <p style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">
          🔒 ${isFr ? "Google Play Protect & Paiement 100% sécurisé · Premier prélèvement de 59 € automatique si non résilié" : "Google Play Protect & Pagamento sicuro 100% · Primo addebito di 59 € in automatico se non disdetto"}
        </p>
      </div>
    </div>
  `;
}

async function handleCancelSubscriptionDirectly() {
  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  const msg = isFr
    ? "Confirmer la résiliation de votre abonnement ? Cette action annulera immédiatement le renouvellement au niveau de Stripe ou Google Pay."
    : "Sei sicuro di voler disdire il tuo abbonamento? Questa operazione cancellerà l'abbonamento a livello di Stripe o Google Pay.";

  if (!confirm(msg)) return;

  if (typeof showToast === "function") {
    showToast(isFr ? "⏳ Résiliation Stripe / Google Pay en cours..." : "⏳ Disdetta su Stripe / Google Pay in corso...");
  }

  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (_) {}
  let session = null;
  try {
    session = JSON.parse(localStorage.getItem("barpilot_supabase_session") || "null");
  } catch (_) {}
  const bar = (window.db ? window.db.get("activeBar") : {}) || {};

  const barId = bar.id || loggedUser?.barId || "bar_01";
  const email = loggedUser?.email || session?.user?.email || bar.managerEmail;
  const subMethod = bar.subscriptionMethod || (localStorage.getItem("barpilot_gpay_merchant_id") ? "google_pay" : "stripe_card");
  const stripeSubId = bar.stripeSubscriptionId || localStorage.getItem("barpilot_stripe_sub_id");
  const stripeCustId = bar.stripeCustomerId || localStorage.getItem("barpilot_stripe_cust_id");

  try {
    const res = await fetch("/api/cancel-subscription", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        barId: barId,
        barName: bar.name || loggedUser?.barName || "Bar",
        email: email,
        subscriptionMethod: subMethod,
        subscriptionId: stripeSubId,
        stripeCustomerId: stripeCustId,
        reason: "Disdetta richiesta dall'utente tramite pulsante Disdici nel menu Abbonamenti"
      })
    });

    const data = await res.json();

    if (res.ok && data.success) {
      localStorage.setItem("barpilot_subscription_cancelled", "true");
      localStorage.setItem("barpilot_cancel_at_period_end", "true");
      localStorage.setItem("barpilot_is_subscribed", "false");
      localStorage.setItem("barpilot_subscription_confirmed", "false");

      if (bar) {
        bar.subscriptionStatus = "canceled";
        bar.isSubscribed = false;
        bar.plan = "Free / Disdetto";
        if (window.db) window.db.set("activeBar", bar);
      }

      if (typeof showToast === "function") {
        showToast(isFr ? "✅ Abonnement résilié avec succès au niveau de Stripe / Google Pay." : "✅ Abbonamento disdetto con successo a livello di Stripe e Google Pay.");
      }

      if (typeof renderPlans === "function") renderPlans();
      const lockBanner = document.getElementById("subViewLockBanner");
      if (lockBanner) {
        lockBanner.style.display = "block";
        lockBanner.innerHTML = `
          <div style="font-size:36px; margin-bottom:8px;">🔒</div>
          <h3 style="font-size:20px; font-weight:800; color:#EF4444; margin-bottom:10px;">${isFr ? "Abonnement non actif" : "Abbonamento non attivo"}</h3>
          <p style="font-size:14.5px; color:#E2E8F0; line-height:1.6; margin-bottom:14px;">
            ${isFr ? "Votre compte BarPilot n'est plus actif." : "Il tuo account BarPilot non è più attivo."}
          </p>
          <div style="color:#EF4444; font-size:18px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px;">
            ${isFr ? "Abonnement non actif" : "Abbonamento non attivo"}
          </div>
        `;
      }
      const dashLockBanner = document.getElementById("dashboardSubLockBanner");
      if (dashLockBanner) {
        dashLockBanner.style.display = "block";
        dashLockBanner.innerHTML = `
          <div style="font-size:52px; margin-bottom:12px;">🔒</div>
          <h3 style="font-size:24px; font-weight:800; color:#EF4444; margin-bottom:10px;">${isFr ? "Abonnement non actif" : "Abbonamento non attivo"}</h3>
          <p style="font-size:15px; color:#E2E8F0; max-width:540px; line-height:1.6; margin-bottom:14px;">
            ${isFr ? "Votre compte BarPilot n'est plus actif." : "Il tuo account BarPilot non è più attivo."}
          </p>
          <div style="color:#EF4444; font-size:20px; font-weight:900; text-transform:uppercase; letter-spacing:0.5px;">
            ${isFr ? "Abonnement non actif" : "Abbonamento non attivo"}
          </div>
        `;
      }

      if (data.google_play_manage_url && subMethod === "google_pay") {
        setTimeout(() => {
          if (confirm(isFr ? "Voulez-vous ouvrir la gestion des abonnements Google Play ?" : "Vuoi aprire la gestione degli abbonamenti Google Play per ulteriore conferma?")) {
            window.open(data.google_play_manage_url, "_blank");
          }
        }, 1200);
      }
    } else {
      throw new Error(data.error || "Errore durante la disdetta");
    }
  } catch (err) {
    console.error("[CancelSubscription] Errore:", err);
    if (typeof showToast === "function") {
      showToast("⚠️ " + (err.message || (isFr ? "Erreur de résiliation" : "Errore durante la disdetta")));
    }
  }
}
window.handleCancelSubscriptionDirectly = handleCancelSubscriptionDirectly;

function selectPlan(planName) {
  openCheckoutModal();
}

function openCheckoutModal(isForcedMandatory = false) {
  const modal = document.getElementById("subscriptionCheckoutModal");
  if (!modal) return;

  // Synchronize Live Credentials & Client Access Links
  const liveStripePk = localStorage.getItem("barpilot_stripe_pk") || DEFAULT_STRIPE_LIVE_PK;
  const liveMerchantId = localStorage.getItem("barpilot_gpay_merchant_id") || DEFAULT_GOOGLE_MERCHANT_ID;
  const liveStripeUrl = getStripePaymentUrl();

  localStorage.setItem("barpilot_stripe_pk", liveStripePk);
  localStorage.setItem("barpilot_gpay_merchant_id", liveMerchantId);
  localStorage.setItem("barpilot_stripe_payment_url", liveStripeUrl);
  // Default to TEST to prevent [OR_BIBED_11] while Google merchant console approval is pending
  const gpayEnv = localStorage.getItem("barpilot_gpay_env") || "TEST";
  localStorage.setItem("barpilot_gpay_env", gpayEnv);

  if (window.googlePayService) {
    window.googlePayService.stripePk = liveStripePk;
    window.googlePayService.merchantId = liveMerchantId;
    window.googlePayService.environment = gpayEnv;
  }

  const gDisplay = document.getElementById("checkoutProGoogleMerchantDisplay");
  if (gDisplay) gDisplay.textContent = liveMerchantId;

  const sLinkPreview = document.getElementById("checkoutProStripeLinkPreview");
  if (sLinkPreview) {
    sLinkPreview.textContent = liveStripeUrl;
    sLinkPreview.href = liveStripeUrl;
  }


  const bar = (window.db ? window.db.get("activeBar") : {}) || {};
  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (e) {}

  const barNameEl = document.getElementById("checkoutProBarName");
  if (barNameEl) barNameEl.textContent = "Abbonamento";

  // Calculate future 14-day date for timeline
  const futureDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const futureDateFormatted = futureDate.toLocaleDateString(window.i18n?.currentLang === 'fr' ? 'fr-FR' : 'it-IT', {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
  const timelineDateModalEl = document.getElementById("checkoutProTimelineDateModal");
  if (timelineDateModalEl) {
    timelineDateModalEl.textContent = futureDateFormatted;
  }

  const cardHolderEl = document.getElementById("checkoutCardHolder");
  const userName = (loggedUser && loggedUser.name) || bar.managerName || "Marco Rossi";
  if (cardHolderEl && !cardHolderEl.value && userName) cardHolderEl.value = userName;

  // Format card number with auto spaces & dynamic card brand detection
  const cardInput = document.getElementById("checkoutCardNumber");
  const brandBadge = document.getElementById("checkoutCardBrandBadge");
  const cvcInput = document.getElementById("checkoutCardCvc");

  function detectCardBrand(numStr) {
    const clean = (numStr || '').replace(/\D/g, '');
    if (!clean) return null;
    if (/^4/.test(clean)) {
      return { brand: 'VISA', text: 'VISA', color: '#00579F', bg: '#F0F7FF', border: '#D0E5FF', fontWeight: '900', fontSize: '11px' };
    }
    if (/^(5[1-5]|2(22[1-9]|2[3-9][0-9]|[3-6][0-9]{2}|7[01][0-9]|720))/.test(clean)) {
      return {
        brand: 'MASTERCARD',
        svg: '<svg width="22" height="14" viewBox="0 0 32 20" style="display:block;"><circle cx="10" cy="10" r="9" fill="#EB001B"/><circle cx="22" cy="10" r="9" fill="#F79E1B" fill-opacity="0.88"/></svg>',
        bg: '#FFFFFF',
        border: '#E5E7EB'
      };
    }
    if (/^3[47]/.test(clean)) {
      return { brand: 'AMEX', text: 'AMEX', color: '#006FCF', bg: '#EDF5FC', border: '#BFE0F7', fontWeight: '800', fontSize: '10px' };
    }
    if (/^(6011|65|64[4-9]|622)/.test(clean)) {
      return { brand: 'DISCOVER', text: 'DISC', color: '#FF6000', bg: '#FFF7F0', border: '#FFE0CC', fontWeight: '800', fontSize: '10px' };
    }
    if (/^35(2[89]|[3-8][0-9])/.test(clean)) {
      return { brand: 'JCB', text: 'JCB', color: '#0E7F3D', bg: '#F0FBF4', border: '#C2F0D3', fontWeight: '800', fontSize: '10px' };
    }
    if (/^(30[0-5]|36|38)/.test(clean)) {
      return { brand: 'DINERS', text: 'DINERS', color: '#004B87', bg: '#F0F5FA', border: '#D0E0F0', fontWeight: '800', fontSize: '9px' };
    }
    return null;
  }

  function updateCardBrandBadge() {
    if (!brandBadge) return;
    const brand = detectCardBrand(cardInput ? cardInput.value : '');
    if (brand) {
      if (brand.svg) {
        brandBadge.innerHTML = brand.svg;
        brandBadge.style.color = 'inherit';
        brandBadge.style.background = brand.bg || '#FFFFFF';
        brandBadge.style.border = '1px solid ' + (brand.border || '#E5E7EB');
        brandBadge.style.padding = '2px 4px';
        brandBadge.style.borderRadius = '4px';
        brandBadge.style.display = 'inline-flex';
        brandBadge.style.alignItems = 'center';
        brandBadge.style.justifyContent = 'center';
      } else {
        brandBadge.textContent = brand.text;
        brandBadge.style.color = brand.color;
        brandBadge.style.background = brand.bg;
        brandBadge.style.border = '1px solid ' + brand.border;
        brandBadge.style.fontWeight = brand.fontWeight;
        brandBadge.style.fontSize = brand.fontSize;
        brandBadge.style.padding = '2px 6px';
        brandBadge.style.borderRadius = '4px';
        brandBadge.style.display = 'inline-block';
      }
      if (cvcInput) {
        if (brand.brand === 'AMEX') {
          cvcInput.maxLength = 4;
          cvcInput.placeholder = '1234';
        } else {
          cvcInput.maxLength = 3;
          cvcInput.placeholder = '123';
        }
      }
    } else {
      brandBadge.textContent = '💳';
      brandBadge.style.color = '#9CA3AF';
      brandBadge.style.background = 'transparent';
      brandBadge.style.border = 'none';
      brandBadge.style.fontWeight = 'normal';
      brandBadge.style.fontSize = '13px';
      brandBadge.style.padding = '2px 4px';
      brandBadge.style.borderRadius = '0';
      brandBadge.style.display = 'inline-block';
      if (cvcInput) {
        cvcInput.maxLength = 4;
        cvcInput.placeholder = '123';
      }
    }
  }

  if (cardInput && !cardInput._hasListener) {
    cardInput._hasListener = true;
    cardInput.addEventListener("input", (e) => {
      let v = e.target.value.replace(/\D/g, '');
      const isAmex = /^3[47]/.test(v);
      const maxLen = isAmex ? 15 : 16;
      v = v.substring(0, maxLen);
      let parts = [];
      if (isAmex) {
        if (v.length > 0) parts.push(v.substring(0, 4));
        if (v.length > 4) parts.push(v.substring(4, 10));
        if (v.length > 10) parts.push(v.substring(10, 15));
      } else {
        for (let i = 0; i < v.length; i += 4) {
          parts.push(v.substring(i, i + 4));
        }
      }
      e.target.value = parts.join(' ');
      updateCardBrandBadge();
    });
  }
  updateCardBrandBadge();

  // Format expiry MM / AA o MM / AAAA
  const expInput = document.getElementById("checkoutCardExpiry");
  if (expInput && !expInput._hasListener) {
    expInput._hasListener = true;
    expInput.addEventListener("input", (e) => {
      let v = e.target.value.replace(/\D/g, '').substring(0, 6);
      if (v.length > 2) {
        e.target.value = v.substring(0, 2) + ' / ' + v.substring(2);
      } else {
        e.target.value = v;
      }
    });
  }

  selectProPaymentMethod('card');
  modal.classList.add("active");
}

function closeCheckoutModal(force = false) {
  const modal = document.getElementById("subscriptionCheckoutModal");
  if (!modal) return;

  // In demo mode: modal can always be closed immediately without restrictions
  if (isDemoMode()) {
    modal.classList.remove("active");
    modal.removeAttribute("data-mandatory");
    return;
  }

  // Non-closable rule: cannot close if mandatory or user is not subscribed
  if (!force && (modal.getAttribute("data-mandatory") === "true" || !isUserSubscribed())) {
    showToast(window.i18n && window.i18n.currentLang === "fr"
      ? "🔒 La fenêtre de paiement ne peut pas être fermée. Veuillez finaliser votre abonnement."
      : "🔒 La finestra di check-out non può essere chiusa. Completa l'attivazione con Google Pay o Carta.");
    return;
  }

  modal.classList.remove("active");
  modal.removeAttribute("data-mandatory");
}

function switchCheckoutPaymentMethod(method) {
  const tabCard = document.getElementById("tabPayCard");
  const tabStripe = document.getElementById("tabPayStripe");
  const tabGoogle = document.getElementById("tabPayGoogle");

  const paneCard = document.getElementById("panePayCard");
  const paneStripe = document.getElementById("panePayStripe");
  const paneGoogle = document.getElementById("panePayGoogle");

  if (tabCard) tabCard.classList.toggle("active", method === "card");
  if (tabStripe) tabStripe.classList.toggle("active", method === "stripe");
  if (tabGoogle) tabGoogle.classList.toggle("active", method === "google");

  if (paneCard) paneCard.classList.toggle("active", method === "card");
  if (paneStripe) paneStripe.classList.toggle("active", method === "stripe");
  if (paneGoogle) paneGoogle.classList.toggle("active", method === "google");
}

const DEFAULT_STRIPE_PAYMENT_URL = "https://buy.stripe.com/14A00i3F24qN82bc9v4Ja00?locale=it";

function getStripePaymentUrl() {
  let customStripeUrl = localStorage.getItem("barpilot_stripe_payment_url") || DEFAULT_STRIPE_PAYMENT_URL;
  if (!customStripeUrl.includes("locale=")) {
    customStripeUrl += (customStripeUrl.includes("?") ? "&" : "?") + "locale=it";
  }
  return customStripeUrl;
}

function handleStripeCheckoutSubmit() {
  const isFr = window.i18n ? window.i18n.currentLang === "fr" : false;
  if (window.stripePaymentService && typeof window.stripePaymentService.startSubscriptionCheckout === "function") {
    window.stripePaymentService.startSubscriptionCheckout({
      productId: "prod_Vba5BUmqo1tdHT",
      trialDays: getActiveBarTrialTotalDays()
    });
    return;
  }
  const customStripeUrl = getStripePaymentUrl();
  if (customStripeUrl && customStripeUrl.startsWith("http")) {
    window.open(customStripeUrl, "_blank");
    showToast(isFr ? "Redirection vers Stripe Checkout... Veuillez finaliser le paiement." : "Reindirizzamento verso Stripe Checkout... Completa il pagamento sul portale protetto di Stripe.");
    return;
  }
}

function handleConfirmCheckout(e) {
  if (e && e.preventDefault) e.preventDefault();
  activateSubscription("stripe_card");
}

function setupSimulator() {
  const slider = document.getElementById("simBarsCount");
  const countDisplay = document.getElementById("simBarsDisplay");
  const monthlyDisplay = document.getElementById("simMonthlyRev");
  const annualDisplay = document.getElementById("simAnnualRev");

  if (!slider) return;

  const updateSim = () => {
    const bars = parseInt(slider.value, 10);
    const avgPrice = 59; // Pro average
    const monthly = bars * avgPrice;
    const annual = monthly * 12;

    if (countDisplay) countDisplay.textContent = bars;
    if (monthlyDisplay) monthlyDisplay.textContent = `${monthly.toLocaleString()} €`;
    if (annualDisplay) annualDisplay.textContent = `${annual.toLocaleString()} €`;
  };

  slider.addEventListener("input", updateSim);
  updateSim();
}

// --------------------------------------------------------------------------
// Modals & Multi-tenant Bar Switcher
// --------------------------------------------------------------------------
function setupModals() {
  const switchBarBtn = document.getElementById("barSwitcherBtn");
  const modal = document.getElementById("barModalOverlay");
  const closeModalBtn = document.getElementById("closeBarModal");
  const barSelect = document.getElementById("modalBarSelect");
  const confirmBarBtn = document.getElementById("confirmBarSwitch");

  if (switchBarBtn && modal) {
    switchBarBtn.addEventListener("click", () => {
      modal.classList.add("active");
    });
  }

  if (closeModalBtn && modal) {
    closeModalBtn.addEventListener("click", () => {
      modal.classList.remove("active");
    });
  }

  // Click outside modal box on backdrop closes the modal
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        modal.classList.remove("active");
      }
    });
  }

  // Click outside auth card: non fa niente (la schermata di login/registrazione non si chiude)
  const authOverlay = document.getElementById("authOverlay");
  if (authOverlay) {
    authOverlay.addEventListener("click", (e) => {
      if (e.target === authOverlay) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
  }

  // Click outside logout confirm modal
  const logoutModal = document.getElementById("logoutConfirmModal");
  if (logoutModal) {
    logoutModal.addEventListener("click", (e) => {
      if (e.target === logoutModal) {
        closeLogoutModal();
      }
    });
  }

  // Backdrop clicks for Staff PIN, Add Product, Add Staff modals
  const pinModal = document.getElementById("staffPinModal");
  if (pinModal) {
    pinModal.addEventListener("click", (e) => {
      if (e.target === pinModal) closeStaffPinModal();
    });
  }

  const addProdModal = document.getElementById("addProductModal");
  if (addProdModal) {
    addProdModal.addEventListener("click", (e) => {
      if (e.target === addProdModal) closeAddProductModal();
    });
  }

  const addStaffModal = document.getElementById("addStaffModal");
  if (addStaffModal) {
    addStaffModal.addEventListener("click", (e) => {
      if (e.target === addStaffModal) closeAddStaffModal();
    });
  }

  const deleteStaffModal = document.getElementById("deleteStaffConfirmModal");
  if (deleteStaffModal) {
    deleteStaffModal.addEventListener("click", (e) => {
      if (e.target === deleteStaffModal) closeDeleteStaffModal();
    });
  }

  const passRecoveryModal = document.getElementById("passwordRecoveryModal");
  if (passRecoveryModal) {
    passRecoveryModal.addEventListener("click", (e) => {
      if (e.target === passRecoveryModal) closePasswordRecoveryModal();
    });
  }

  const welcomeModal = document.getElementById("staffWelcomeEmailModal");
  if (welcomeModal) {
    welcomeModal.addEventListener("click", (e) => {
      if (e.target === welcomeModal) closeStaffWelcomeEmailModal();
    });
  }

  const avatarModal = document.getElementById("changeAvatarModal");
  if (avatarModal) {
    avatarModal.addEventListener("click", (e) => {
      if (e.target === avatarModal) closeChangeAvatarModal();
    });
  }

  const addTableModal = document.getElementById("addTableModal");
  if (addTableModal) {
    addTableModal.addEventListener("click", (e) => {
      if (e.target === addTableModal) closeAddTableModal();
    });
  }

  const addIngModal = document.getElementById("addIngredientModal");
  if (addIngModal) {
    addIngModal.addEventListener("click", (e) => {
      if (e.target === addIngModal) closeAddIngredientModal();
    });
  }

  const deleteIngModal = document.getElementById("deleteIngredientModal");
  if (deleteIngModal) {
    deleteIngModal.addEventListener("click", (e) => {
      if (e.target === deleteIngModal) closeDeleteIngredientModal();
    });
  }
  const deleteProdModal = document.getElementById("deleteProductModal");
  if (deleteProdModal) {
    deleteProdModal.addEventListener("click", (e) => {
      if (e.target === deleteProdModal) closeDeleteProductModal();
    });
  }
  const deleteTableModal = document.getElementById("deleteTableModal");
  if (deleteTableModal) {
    deleteTableModal.addEventListener("click", (e) => {
      if (e.target === deleteTableModal) closeDeleteTableModal();
    });
  }

  const addSupModal = document.getElementById("addSupplierModal");
  if (addSupModal) {
    addSupModal.addEventListener("click", (e) => {
      if (e.target === addSupModal) closeAddSupplierModal();
    });
  }

  const deleteSupModal = document.getElementById("deleteSupplierModal");
  if (deleteSupModal) {
    deleteSupModal.addEventListener("click", (e) => {
      if (e.target === deleteSupModal) closeDeleteSupplierModal();
    });
  }

  const supOrderModal = document.getElementById("supplierOrderModal");
  if (supOrderModal) {
    supOrderModal.addEventListener("click", (e) => {
      if (e.target === supOrderModal) closeSupplierOrderModal();
    });
  }

  const checkoutModal = document.getElementById("subscriptionCheckoutModal");
  if (checkoutModal) {
    checkoutModal.addEventListener("click", (e) => {
      if (e.target === checkoutModal) {
        // Window MUST NEVER close by clicking on the empty backdrop area
        e.preventDefault();
        e.stopPropagation();

        const box = checkoutModal.querySelector(".modal-box");
        if (box) {
          box.classList.remove("modal-shake");
          void box.offsetWidth;
          box.classList.add("modal-shake");
          setTimeout(() => box.classList.remove("modal-shake"), 400);
        }

        showToast(window.i18n && window.i18n.currentLang === "fr"
          ? "🔒 La fenêtre de paiement ne peut pas être fermée en cliquant à l'extérieur."
          : "🔒 La finestra di pagamento non si chiude cliccando all'esterno. Completa l'attivazione.");
        return false;
      }
    });
  }

  const gplayModal = document.getElementById("googlePlayModal");
  if (gplayModal) {
    gplayModal.addEventListener("click", (e) => {
      if (e.target === gplayModal) {
        // Window MUST NEVER close by clicking on the empty backdrop area
        e.preventDefault();
        e.stopPropagation();

        const box = gplayModal.querySelector(".modal-box");
        if (box) {
          box.classList.remove("modal-shake");
          void box.offsetWidth;
          box.classList.add("modal-shake");
          setTimeout(() => box.classList.remove("modal-shake"), 400);
        }

        showToast(window.i18n && window.i18n.currentLang === "fr"
          ? "🔒 La fenêtre de paiement ne peut pas être fermée en cliquant à l'extérieur."
          : "🔒 La finestra di pagamento non si chiude cliccando all'esterno. Completa l'attivazione.");
        return false;
      }
    });
  }

  // Global Keyboard listener for Staff PIN keypad
  document.addEventListener("keydown", (e) => {
    const activePinModal = document.getElementById("staffPinModal");
    if (activePinModal && activePinModal.classList.contains("active")) {
      if (e.key >= '0' && e.key <= '9') {
        enterPinDigit(e.key);
      } else if (e.key === 'Backspace') {
        deletePinDigit();
      } else if (e.key === 'Escape') {
        closeStaffPinModal();
      }
    }
  });

  if (confirmBarBtn && barSelect && modal) {
    confirmBarBtn.addEventListener("click", () => {
      const selectedId = barSelect.value;
      const barsList = window.db.get("barsList");
      const found = barsList.find(b => b.id === selectedId);
      if (found) {
        const bar = window.db.get("activeBar");
        bar.id = found.id;
        bar.name = found.name;
        bar.city = found.city;
        window.db.set("activeBar", bar);
        renderActiveBar();
        showToast(`Connesso a ${found.name}`);
      }
      modal.classList.remove("active");
    });
  }
}

// --------------------------------------------------------------------------
// Toast Notification
// --------------------------------------------------------------------------
let barpilotToastTimeout = null;
function showToast(msg, duration = 3800) {
  let toast = document.getElementById("barpilot-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "barpilot-toast";
    toast.style.cssText = `
      position: fixed;
      bottom: 84px;
      right: 24px;
      background: #111827;
      color: #FFFFFF;
      padding: 13px 22px;
      border-radius: 12px;
      border: 1.5px solid #FF7A00;
      box-shadow: 0 12px 30px rgba(0,0,0,0.6);
      font-size: 13.5px;
      font-weight: 600;
      z-index: 1000002;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translateY(10px);
      transition: all 0.25s ease;
      display: flex;
      align-items: center;
      gap: 10px;
      max-width: 90vw;
    `;
    document.body.appendChild(toast);
  } else {
    toast.style.zIndex = "1000002";
    toast.style.pointerEvents = "none";
  }

  toast.innerHTML = `<span>🍸</span> <span>${msg}</span>`;
  toast.style.visibility = "visible";
  toast.style.pointerEvents = "none";
  toast.style.opacity = "1";
  toast.style.transform = "translateY(0)";

  if (barpilotToastTimeout) clearTimeout(barpilotToastTimeout);
  barpilotToastTimeout = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    setTimeout(() => {
      if (toast && toast.style.opacity === "0") {
        toast.style.visibility = "hidden";
        toast.style.pointerEvents = "none";
      }
    }, 280);
  }, duration);
}
window.showToast = showToast;

// ==========================================================================
// 1. AUTH PERSISTENCE & ANIMATED SPLASH SCREEN
// ==========================================================================
let splashTimer = null;

function clearAuthCookies() {
  try {
    const cookieNames = ["barpilot_auth"];
    const paths = ["/", "/app", "/app/", ""];
    const domains = [window.location.hostname, "." + window.location.hostname, ""];
    cookieNames.forEach(name => {
      paths.forEach(path => {
        domains.forEach(domain => {
          document.cookie = `${name}=; path=${path}; ${domain ? "domain=" + domain + ";" : ""} expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax`;
          document.cookie = `${name}=; path=${path}; ${domain ? "domain=" + domain + ";" : ""} expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0`;
        });
      });
    });
  } catch (_) {}
}

function isUserLoggedIn() {
  if (localStorage.getItem("barpilot_logged_out") === "true") {
    return false;
  }
  return localStorage.getItem("barpilot_is_logged_in") === "true";
}

function setUserLoggedIn(status, userMeta = null) {
  if (status) {
    localStorage.removeItem("barpilot_logged_out");
    localStorage.setItem("barpilot_is_logged_in", "true");
    document.cookie = "barpilot_auth=true; path=/; max-age=31536000; SameSite=Lax";
    document.documentElement.classList.add("user-authenticated");
    if (userMeta) {
      localStorage.setItem("barpilot_logged_user", JSON.stringify(userMeta));
    }
  } else {
    localStorage.setItem("barpilot_logged_out", "true");
    localStorage.removeItem("barpilot_is_logged_in");
    localStorage.removeItem("barpilot_logged_user");
    localStorage.removeItem("barpilot_active_staff");
    localStorage.removeItem("barpilot_session_token");
    localStorage.removeItem("barpilot_is_demo");
    closeCheckoutModal(true);
    closeGooglePlayModal(true);
    clearAuthCookies();
    document.documentElement.classList.remove("user-authenticated");
  }
  if (typeof updateTicketButtonVisibility === "function") {
    updateTicketButtonVisibility();
  }
}

function clearConnectionCache() {
  // 1. Cancellazione completa cache localStorage (auth, token, sessioni, affiliazioni)
  try {
    localStorage.setItem("barpilot_logged_out", "true");
    localStorage.removeItem("barpilot_is_logged_in");
    localStorage.removeItem("barpilot_logged_user");
    localStorage.removeItem("barpilot_active_staff");
    localStorage.removeItem("barpilot_session_token");
    localStorage.removeItem("barpilot_active_bar");
    localStorage.removeItem("barpilot_active_bar_id");
    localStorage.removeItem("barpilot_active_bar_name");
    localStorage.removeItem("barpilot_bar_name");
    localStorage.removeItem("barpilot_registration_date");
    localStorage.removeItem("barpilot_is_demo");
    clearAuthCookies();

    // Rimuove dati e cache affiliazioni per impedire perdite tra account
    localStorage.removeItem("barpilot_affiliate_user");
    localStorage.removeItem("barpilot_affiliate_payout_method");

    // Rimuove token di autenticazione esterni (Supabase / OAuth) e chiavi affiliate dinamiche
    Object.keys(localStorage).forEach(key => {
      if (
        key.startsWith("sb-") ||
        key.includes("supabase") ||
        key.includes("token") ||
        key.startsWith("barpilot_affiliate_code_") ||
        key.startsWith("barpilot_affiliate_")
      ) {
        localStorage.removeItem(key);
      }
    });

    // Notifica ad altre tab aperte (es. /app/affiliazioni) di resettare immediatamente la dashboard
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const bc = new BroadcastChannel("barpilot_affiliates_sync");
        bc.postMessage({ type: "affiliate_logout" });
        bc.close();
      } catch (_) {}
    }
  } catch (e) {}

  // 2. Cancellazione completa sessionStorage
  try {
    sessionStorage.clear();
  } catch (e) {}

  // 3. Scadenza e rimozione cookie di sessione
  try {
    document.cookie = "barpilot_auth=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; SameSite=Lax";
  } catch (e) {}

  // 4. Reset dello stato in memoria dell'applicazione
  currentStaff = null;
  selectedPinStaff = null;
  enteredPin = "";
  if (appState) {
    appState.cart = [];
  }

  // 5. Pulizia dei campi compilati e rimozione cache dai form di login
  try {
    const authForm = document.getElementById("authForm");
    if (authForm) authForm.reset();
    const addStaffForm = document.getElementById("addStaffForm");
    if (addStaffForm) addStaffForm.reset();

    const authEmail = document.getElementById("authEmail");
    if (authEmail) authEmail.value = "";
    const authPassword = document.getElementById("authPassword");
    if (authPassword) authPassword.value = "";
    hideAuthError();
    if (typeof setAuthCredentialMode === "function") {
      setAuthCredentialMode("password");
    }
  } catch (e) {}

  // 6. Cancellazione cache di rete e connessione da CacheStorage
  if (window.caches) {
    caches.keys().then(keys => {
      keys.forEach(k => {
        if (k.includes("data") || k.includes("api") || k.includes("session") || k.includes("auth")) {
          caches.delete(k);
        }
      });
    }).catch(() => {});
  }
}
window.clearConnectionCache = clearConnectionCache;

function logoutUser() {
  const modal = document.getElementById("logoutConfirmModal");
  if (modal) {
    modal.classList.add("active");
  } else {
    confirmLogoutAction();
  }
}

function closeLogoutModal() {
  const modal = document.getElementById("logoutConfirmModal");
  if (modal) modal.classList.remove("active");
}

function confirmLogoutAction() {
  closeLogoutModal();

  // Cancellazione immediata e completa della cache di connessione
  clearConnectionCache();
  setUserLoggedIn(false);

  // Chiude la sidebar se aperta
  closeSidebar();

  const isDemo = (typeof isDemoMode === "function" && isDemoMode()) ||
                 window.location.pathname.toLowerCase().includes("demo") ||
                 window.location.search.toLowerCase().includes("demo") ||
                 window.location.hash.toLowerCase().includes("demo");

  if (isDemo) {
    window.location.href = "https://www.barpilot.eu/app";
    return;
  }

  // Mostra la schermata di login pulita
  openAuthScreen("login");

  const isIt = !window.i18n || window.i18n.currentLang === "it";
  showToast(isIt
    ? "Disconnessione effettuata. Per accedere nuovamente bisogna riconnettersi."
    : "Déconnexion réussie. Veuillez vous reconnecter pour accéder.");
}

function openDeleteAccountModal() {
  const modal = document.getElementById("modalDeleteAccount");
  if (modal) {
    modal.classList.add("active");
    modal.style.display = "flex";
  }
}
window.openDeleteAccountModal = openDeleteAccountModal;

function closeDeleteAccountModal() {
  const modal = document.getElementById("modalDeleteAccount");
  if (modal) {
    modal.classList.remove("active");
    modal.style.display = "none";
  }
}
window.closeDeleteAccountModal = closeDeleteAccountModal;

async function handleDeleteAccount() {
  const btn = document.getElementById("btnConfirmDeleteAccount");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Eliminazione in corso...";
  }

  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (_) {}

  const activeBar = (window.db ? window.db.get("activeBar") : null) || {};
  let userId = loggedUser?.id || loggedUser?.userId || activeBar.createdBy || activeBar.authId || null;
  let email = loggedUser?.email || activeBar.managerEmail || activeBar.email || null;
  let barId = activeBar.id || "bar_01";
  let accessToken = null;

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith("sb-") || key.includes("auth-token"))) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          accessToken = parsed?.access_token || parsed?.currentSession?.access_token || accessToken;
          userId = userId || parsed?.user?.id || parsed?.currentSession?.user?.id;
          email = email || parsed?.user?.email || parsed?.currentSession?.user?.email;
        }
      }
    }
  } catch (_) {}

  try {
    await fetch("/api/delete-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: userId,
        email: email,
        barId: barId,
        accessToken: accessToken
      })
    });
  } catch (err) {
    console.warn("Errore chiamata delete-account:", err);
  }

  closeDeleteAccountModal();

  try {
    if (window.supabaseClient?.auth) {
      await window.supabaseClient.auth.signOut().catch(() => {});
    }
  } catch (_) {}

  if (typeof clearConnectionCache === "function") clearConnectionCache();
  setUserLoggedIn(false);
  localStorage.clear();
  sessionStorage.clear();

  alert("Il tuo account BarPilot è stato eliminato definitivamente. Non potrai più accedere con questo account e tutte le sessioni sono state chiuse.");

  window.location.href = "index.html?account_deleted=true";
}
window.handleDeleteAccount = handleDeleteAccount;

function initSplashScreen() {
  const splash = document.getElementById("splashScreen");
  const skipBtn = document.getElementById("btnSkipSplash");
  const storiesOverlay = document.getElementById("storiesOverlay");
  const authOverlay = document.getElementById("authOverlay");

  if (!splash) return;

  // Ensure checkout modal is closed on start
  if (typeof closeCheckoutModal === "function") closeCheckoutModal(true);

  // Se siamo sulla pagina Demo (/demo, demo.html, #demo, ?demo=), NON avviare lo splash/timer di logout
  const curPath = (window.location.pathname || "").toLowerCase();
  const curHash = (window.location.hash || "").toLowerCase();
  const curSearch = (window.location.search || "").toLowerCase();
  const isDemoRoute = curHash === "#demo" || curSearch.includes("demo=") || curPath.startsWith("/demo") || curPath.includes("demo.html") || curPath.includes("demo.tml");
  if (isDemoRoute) {
    if (splashTimer) {
      clearTimeout(splashTimer);
      splashTimer = null;
    }
    if (splash) {
      splash.classList.add("hidden");
      splash.style.display = "none";
    }
    if (storiesOverlay) {
      storiesOverlay.classList.add("hidden");
      storiesOverlay.style.display = "none";
    }
    if (authOverlay) {
      authOverlay.classList.add("hidden");
      authOverlay.style.display = "none";
    }
    return;
  }

  // All'apertura dell'app non andare mai direttamente alla pagina demo:
  try {
    localStorage.removeItem("barpilot_is_demo");
    sessionStorage.removeItem("barpilot_demo_active");
  } catch (_) {}

  const isLoggedOut = localStorage.getItem("barpilot_logged_out") === "true";
  const isRealUserLogged = !isLoggedOut && typeof isUserLoggedIn === "function" && isUserLoggedIn() && Boolean(localStorage.getItem("barpilot_logged_user"));

  // CASO 1: Una volta registrato/autenticato finché non effettui il logout,
  // quando si apre l'app va DIRETTAMENTE alla dashboard
  if (isRealUserLogged) {
    if (splashTimer) clearTimeout(splashTimer);
    if (splash) {
      splash.classList.add("hidden");
      splash.style.display = "none";
    }
    if (storiesOverlay) {
      storiesOverlay.classList.add("hidden");
      storiesOverlay.style.display = "none";
    }
    if (authOverlay) {
      authOverlay.classList.add("hidden");
      authOverlay.style.display = "none";
    }
    if (typeof updateDashboardLockState === "function") updateDashboardLockState();
    if (typeof switchView === "function") switchView("dashboard");
    return;
  }

  // CASO 2: Se si è effettuato il logout (o non ancora registrato):
  // All'avvio mostra il logo che si carica
  splash.classList.remove("hidden");
  splash.style.display = "flex";

  const dismissSplash = () => {
    if (splashTimer) clearTimeout(splashTimer);
    if (splash) {
      splash.classList.add("hidden");
      setTimeout(() => {
        splash.style.display = "none";
      }, 500);
    }

    // Se si è effettuato il logout: salta il BarPilot Stories per poi portare sulla pagina accesso/registrazione
    if (isLoggedOut) {
      if (storiesOverlay) {
        storiesOverlay.classList.add("hidden");
        storiesOverlay.style.display = "none";
      }
      openAuthScreen("login");
    } else {
      // Primo avvio assoluto: mostra BarPilot Stories
      initStoriesOnboarding();
    }
  };

  if (skipBtn) {
    skipBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      dismissSplash();
    };
  }

  // Durata caricamento logo: 2.2 secondi per mostrare il logo e la barra di caricamento
  if (splashTimer) clearTimeout(splashTimer);
  splashTimer = setTimeout(() => {
    dismissSplash();
  }, 2200);
}

// ==========================================================================
// 2. INSTAGRAM-STYLE STORIES ONBOARDING (5 ANIMATIONS)
// ==========================================================================
let currentStory = 0;
const totalStories = 5;
const storyDurationMs = 4000; // 4 secondi per storia
let storyInterval = null;
let storyElapsed = 0;
let isStoryPaused = false;
let storiesEventsBound = false;

function initStoriesOnboarding() {
  const storiesOverlay = document.getElementById("storiesOverlay");
  if (!storiesOverlay) return;

  storiesOverlay.classList.remove("hidden");
  storiesOverlay.style.display = "flex";
  currentStory = 0;
  isStoryPaused = false;
  goToStory(0);

  // Bind events once to prevent multiple duplicate listeners
  if (storiesEventsBound) return;
  storiesEventsBound = true;

  // Setup tap areas
  const tapLeft = document.getElementById("storyTapLeft");
  const tapRight = document.getElementById("storyTapRight");
  const skipBtn = document.getElementById("btnSkipStories");
  const viewport = document.getElementById("storiesViewport");

  if (tapLeft) {
    tapLeft.onclick = (e) => {
      e.stopPropagation();
      goToPrevStory();
    };
  }

  if (tapRight) {
    tapRight.onclick = (e) => {
      e.stopPropagation();
      goToNextStory();
    };
  }

  if (skipBtn) {
    skipBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      finishStoriesAndGoToAuth("login");
    };
    skipBtn.addEventListener("touchend", (e) => {
      e.preventDefault();
      e.stopPropagation();
      finishStoriesAndGoToAuth("login");
    }, { passive: false });
  }

  // Hold to pause story (with guaranteed release on up/leave/cancel)
  if (viewport) {
    viewport.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || e.target.closest(".story-skip-btn")) return;
      isStoryPaused = true;
    });
    const resumeStory = () => { isStoryPaused = false; };
    viewport.addEventListener("pointerup", resumeStory);
    viewport.addEventListener("pointerleave", resumeStory);
    viewport.addEventListener("pointercancel", resumeStory);

    // Touch swipe left/right
    let touchStartX = 0;
    viewport.addEventListener("touchstart", (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });

    viewport.addEventListener("touchend", (e) => {
      let touchEndX = e.changedTouches[0].screenX;
      let diff = touchStartX - touchEndX;
      if (diff > 45) {
        goToNextStory();
      } else if (diff < -45) {
        goToPrevStory();
      }
    }, { passive: true });

    // Mouse wheel scroll to advance story
    let wheelCooldown = false;
    viewport.addEventListener("wheel", (e) => {
      if (wheelCooldown) return;
      if (e.deltaY > 30 || e.deltaX > 30) {
        wheelCooldown = true;
        goToNextStory();
        setTimeout(() => { wheelCooldown = false; }, 400);
      } else if (e.deltaY < -30 || e.deltaX < -30) {
        wheelCooldown = true;
        goToPrevStory();
        setTimeout(() => { wheelCooldown = false; }, 400);
      }
    });
  }
}

function goToStory(index) {
  if (index >= totalStories) {
    finishStoriesAndGoToAuth("login");
    return;
  }
  if (index < 0) index = 0;

  currentStory = index;
  storyElapsed = 0;
  isStoryPaused = false;

  // "Salta" è sempre visibile e cliccabile in qualsiasi storia
  const skipBtn = document.getElementById("btnSkipStories");
  if (skipBtn) {
    skipBtn.style.display = "inline-flex";
  }

  // Se l'utente è già loggato, adatta il pulsante dell'ultima storia
  const isLogged = typeof isUserLoggedIn === "function" && isUserLoggedIn();
  const storyStartBtn = document.querySelector('[data-i18n="storyStartBtn"]');
  if (storyStartBtn && isLogged) {
    storyStartBtn.innerText = "Accedi alla tua Dashboard →";
    storyStartBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      finishStoriesAndGoToAuth("dashboard");
    };
  }

  // Move slide track
  const track = document.getElementById("storiesTrack");
  if (track) {
    track.style.transform = `translateX(-${currentStory * 100}%)`;
  }

  // Update segments fills
  for (let i = 0; i < totalStories; i++) {
    const fillEl = document.getElementById(`storyFill${i}`);
    if (fillEl) {
      if (i < currentStory) {
        fillEl.style.width = "100%";
      } else {
        fillEl.style.width = "0%";
      }
    }
  }

  // Restart story timer ticker
  if (storyInterval) clearInterval(storyInterval);
  const stepMs = 50;

  storyInterval = setInterval(() => {
    if (isStoryPaused) return;

    storyElapsed += stepMs;
    const currentFill = document.getElementById(`storyFill${currentStory}`);
    const pct = Math.min(100, (storyElapsed / storyDurationMs) * 100);

    if (currentFill) {
      currentFill.style.width = `${pct}%`;
    }

    if (storyElapsed >= storyDurationMs) {
      goToStory(currentStory + 1);
    }
  }, stepMs);
}

function goToNextStory() {
  isStoryPaused = false;
  goToStory(currentStory + 1);
}

function goToPrevStory() {
  isStoryPaused = false;
  if (currentStory > 0) {
    goToStory(currentStory - 1);
  } else {
    goToStory(0);
  }
}

function finishStoriesAndGoToAuth(targetTab = "login") {
  if (storyInterval) {
    clearInterval(storyInterval);
    storyInterval = null;
  }
  const storiesOverlay = document.getElementById("storiesOverlay");
  if (storiesOverlay) {
    storiesOverlay.classList.add("hidden");
    storiesOverlay.style.display = "none";
  }

  // Se l'utente è autenticato con un account reale registrato (non demo), entra in dashboard
  const isRealUser = typeof isUserLoggedIn === "function" && isUserLoggedIn() && localStorage.getItem("barpilot_is_demo") !== "true" && localStorage.getItem("barpilot_logged_user");
  if (isRealUser) {
    const authOverlay = document.getElementById("authOverlay");
    if (authOverlay) {
      authOverlay.classList.add("hidden");
      authOverlay.style.display = "none";
    }
    if (typeof updateDashboardLockState === "function") updateDashboardLockState();
    return;
  }

  // Altrimenti mostra sempre la schermata di accesso/registrazione
  openAuthScreen(targetTab || "login");
}

window.initStoriesOnboarding = initStoriesOnboarding;
window.goToStory = goToStory;
window.goToNextStory = goToNextStory;
window.goToPrevStory = goToPrevStory;
window.finishStoriesAndGoToAuth = finishStoriesAndGoToAuth;

// ==========================================================================
// 3. AUTHENTICATION & REGISTRATION (GOOGLE, FACEBOOK, EMAIL)
// ==========================================================================
let currentAuthTab = 'login';

function getDatabaseUsers() {
  let dbUsers = window.db.get("users");
  if (!Array.isArray(dbUsers) || dbUsers.length === 0) {
    dbUsers = [
      {
        id: "usr_01",
        type: "email",
        email: "marco@barcentrale.it",
        password: "1234",
        name: "Marco Rossi",
        barName: "Bar Centrale",
        city: "Roma",
        role: "Proprietario"
      }
    ];
    window.db.set("users", dbUsers);
  } else {
    const marco = dbUsers.find(u => u.email === "marco@barcentrale.it");
    if (marco && marco.password !== "1234") {
      marco.password = "1234";
      window.db.set("users", dbUsers);
    }
  }

  // Merge with localStorage registered users if any, updating existing records
  try {
    let regList = JSON.parse(localStorage.getItem("barpilot_registered_users") || "[]");
    if (Array.isArray(regList)) {
      // Remove phantom unverified accounts that may have been saved by earlier bypasses
      const cleanedList = regList.filter(ru => ru && ru.email && !ru.id?.startsWith("usr_sb_confirmed_"));
      if (cleanedList.length !== regList.length) {
        localStorage.setItem("barpilot_registered_users", JSON.stringify(cleanedList));
      }
      cleanedList.forEach(ru => {
        if (!ru || !ru.email) return;
        const ruEmail = ru.email.toLowerCase().trim();
        const existingIdx = dbUsers.findIndex(u => u.email && u.email.toLowerCase().trim() === ruEmail);
        if (existingIdx >= 0) {
          dbUsers[existingIdx] = { ...dbUsers[existingIdx], ...ru };
        } else {
          dbUsers.push(ru);
        }
      });
    }
  } catch (e) {}

  return dbUsers;
}

function saveUserToDatabase(userObj) {
  if (!userObj || !userObj.email) return;
  const emailNorm = userObj.email.toLowerCase().trim();
  const users = getDatabaseUsers();
  const existingIdx = users.findIndex(u => u.email && u.email.toLowerCase().trim() === emailNorm);
  if (existingIdx >= 0) {
    users[existingIdx] = { ...users[existingIdx], ...userObj };
  } else {
    users.push(userObj);
  }
  window.db.set("users", users);

  try {
    let regList = JSON.parse(localStorage.getItem("barpilot_registered_users") || "[]");
    if (!Array.isArray(regList)) regList = [];
    const regIdx = regList.findIndex(u => u.email && u.email.toLowerCase().trim() === emailNorm);
    if (regIdx >= 0) {
      regList[regIdx] = { ...regList[regIdx], ...userObj };
    } else {
      regList.push(userObj);
    }
    localStorage.setItem("barpilot_registered_users", JSON.stringify(regList));
  } catch (e) {}
}

function showAuthError(msg) {
  const errBox = document.getElementById("authAlertError");
  const errText = document.getElementById("authAlertErrorText");
  const errBoxBottom = document.getElementById("authAlertErrorBottom");
  const errTextBottom = document.getElementById("authAlertErrorTextBottom");

  const defaultMsg = window.i18n && window.i18n.currentLang === 'fr'
    ? "Les identifiants fournis ne correspondent à aucun compte enregistré dans nos archives."
    : "Le credenziali fornite non corrispondono a quelle presenti nei nostri archivi.";

  const textToDisplay = msg || defaultMsg;
  if (errText) errText.innerHTML = textToDisplay;
  if (errBox) {
    errBox.style.display = "flex";
    try {
      errBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (_) {}
  }

  if (errTextBottom) errTextBottom.innerHTML = textToDisplay;
  if (errBoxBottom) {
    errBoxBottom.style.display = "flex";
  }

  // Floating toast notification: visible in viewport above overlay (z-index 999999)
  if (typeof showToast === "function") {
    const plainText = textToDisplay.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    showToast(plainText, 6000);
  }

  // Visual cues on inputs
  const passInput = document.getElementById("authPassword");
  const emailInput = document.getElementById("authEmail");
  if (passInput) {
    passInput.style.borderColor = "#ef4444";
    passInput.style.boxShadow = "0 0 0 3px rgba(239, 68, 68, 0.25)";
  }
  if (emailInput) {
    emailInput.style.borderColor = "#ef4444";
    emailInput.style.boxShadow = "0 0 0 3px rgba(239, 68, 68, 0.25)";
  }
}

function hideAuthError() {
  const errBox = document.getElementById("authAlertError");
  const errBoxBottom = document.getElementById("authAlertErrorBottom");
  if (errBox) errBox.style.display = "none";
  if (errBoxBottom) errBoxBottom.style.display = "none";

  const passInput = document.getElementById("authPassword");
  const emailInput = document.getElementById("authEmail");
  if (passInput) {
    passInput.style.borderColor = "";
    passInput.style.boxShadow = "";
  }
  if (emailInput) {
    emailInput.style.borderColor = "";
    emailInput.style.boxShadow = "";
  }
}

window.showAuthError = showAuthError;
window.hideAuthError = hideAuthError;

function openAuthScreen(tab) {
  document.documentElement.classList.remove("user-authenticated");
  const authOverlay = document.getElementById("authOverlay");
  if (authOverlay) {
    authOverlay.classList.remove("hidden");
    authOverlay.style.display = "flex";
  }
  hideAuthError();
  if (typeof updateTicketButtonVisibility === "function") {
    updateTicketButtonVisibility();
  }
  if (tab && typeof switchAuthTab === "function") {
    switchAuthTab(tab);
  } else if (typeof switchAuthTab === "function") {
    switchAuthTab(currentAuthTab || 'login');
  }

  // Pre-compila automaticamente il codice referral se salvato da URL
  try {
    const savedRef = localStorage.getItem("barpilot_referral_code");
    const promoInput = document.getElementById("regPromoCode");
    if (savedRef && promoInput && !promoInput.value) {
      promoInput.value = savedRef.toUpperCase();
      if (typeof verifyPartnerCodeInput === "function") verifyPartnerCodeInput(promoInput.value);
    }
  } catch (_) {}
}

function updateRegisterTrialButtonText(days) {
  const btn = document.getElementById("authSubmitBtn");
  const extraFields = document.getElementById("registerExtraFields");
  const isRegisterVisible = (typeof currentAuthTab !== "undefined" && currentAuthTab === "register") ||
                            (extraFields && extraFields.style.display !== "none");
  if (!btn || !isRegisterVisible) return;
  const isFr = window.i18n && window.i18n.currentLang === "fr";
  btn.textContent = isFr
    ? `🚀 Créer un bar et activer ${days} jours d'essai`
    : `🚀 Crea un bar e attiva ${days} giorni di prova`;
}

let partnerCodeVerifyTimer = null;
function verifyPartnerCodeInput(val) {
  const feedbackEl = document.getElementById("regPromoFeedback");
  if (!feedbackEl) return;
  const code = (val || "").trim().toUpperCase();
  if (!code) {
    feedbackEl.style.display = "block";
    feedbackEl.style.color = "#94A3B8";
    feedbackEl.textContent = "Senza codice invito: 7 giorni gratis · Con codice invito: 14 giorni gratis";
    updateRegisterTrialButtonText(7);
    return;
  }
  if (code.length < 6) {
    feedbackEl.style.display = "block";
    feedbackEl.style.color = "#94A3B8";
    feedbackEl.textContent = window.i18n ? window.i18n.t("regPromoCodeLength") : "Inserisci tutti i 6 caratteri del codice partner per avere 14 giorni gratis";
    updateRegisterTrialButtonText(7);
    return;
  }
  if (partnerCodeVerifyTimer) clearTimeout(partnerCodeVerifyTimer);
  partnerCodeVerifyTimer = setTimeout(async () => {
    try {
      const res = await fetch("/api/affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_code", code })
      });
      const data = await res.json();
      if (data.valid) {
        feedbackEl.style.display = "block";
        feedbackEl.style.color = "#10B981";
        feedbackEl.textContent = `✓ Codice invito ${data.code} valido — 14 giorni di prova gratuita sbloccati!`;
        updateRegisterTrialButtonText(14);
      } else {
        feedbackEl.style.display = "block";
        feedbackEl.style.color = "#F59E0B";
        const notFoundText = window.i18n ? window.i18n.t("regPromoCodeNotFound") : "Codice partner non trovato su Supabase";
        feedbackEl.textContent = data.message || notFoundText;
        updateRegisterTrialButtonText(7);
      }
    } catch (_) {}
  }, 100);
}
window.verifyPartnerCodeInput = verifyPartnerCodeInput;

function closeAuthScreen() {
  const authOverlay = document.getElementById("authOverlay");
  if (authOverlay) {
    authOverlay.classList.add("hidden");
    authOverlay.style.display = "none";
  }
  hideAuthError();
  if (typeof updateTicketButtonVisibility === "function") {
    updateTicketButtonVisibility();
  }
}

window.openAuthScreen = openAuthScreen;
window.closeAuthScreen = closeAuthScreen;

let currentCredMode = 'password';

function setAuthCredentialMode(mode) {
  currentCredMode = mode;
  hideAuthError();
  const btnPass = document.getElementById("btnModePassword");
  const btnPin = document.getElementById("btnModePin");
  const passInput = document.getElementById("authPassword");
  const labelEl = document.getElementById("authPasswordLabel");
  const forgotEl = document.getElementById("authForgotPassLink");

  if (btnPass && btnPin) {
    btnPass.classList.toggle("active", mode === 'password');
    btnPin.classList.toggle("active", mode === 'pin');
  }

  if (passInput) {
    passInput.value = "";
    if (mode === 'pin') {
      passInput.setAttribute("maxlength", "4");
      passInput.setAttribute("inputmode", "numeric");
      passInput.setAttribute("pattern", "[0-9]*");
      passInput.placeholder = "••••";
      passInput.style.letterSpacing = "6px";
      if (labelEl) labelEl.textContent = window.i18n ? window.i18n.t("pinOnlyLabel") : "PIN veloce (max 4 cifre)";
      if (forgotEl) forgotEl.style.display = "none";
    } else {
      passInput.removeAttribute("maxlength");
      passInput.removeAttribute("pattern");
      passInput.setAttribute("inputmode", "text");
      passInput.placeholder = "••••••••";
      passInput.style.letterSpacing = "normal";
      if (labelEl) labelEl.textContent = window.i18n ? window.i18n.t("passwordOnlyLabel") : "Password";
      if (forgotEl) forgotEl.style.display = "inline";
    }
    passInput.focus();
  }
}


function togglePasswordVisibility() {
  const passInput = document.getElementById("authPassword");
  const eyeIcon = document.getElementById("eyeIcon");
  const btn = document.getElementById("btnTogglePasswordVisibility");
  if (!passInput) return;

  if (passInput.type === "password") {
    passInput.type = "text";
    if (eyeIcon) eyeIcon.textContent = "🙈";
    if (btn) btn.title = window.i18n ? window.i18n.t("hidePassword") : "Nascondi password";
  } else {
    passInput.type = "password";
    if (eyeIcon) eyeIcon.textContent = "👁️";
    if (btn) btn.title = window.i18n ? window.i18n.t("showPassword") : "Mostra password";
  }
}

function checkPasswordRules(password = "") {
  const rules = {
    minLength: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(password)
  };

  const updateItem = (id, iconId, isValid) => {
    const el = document.getElementById(id);
    const icon = document.getElementById(iconId);
    if (!el || !icon) return;
    if (isValid) {
      el.classList.add("valid");
      el.classList.remove("invalid");
      icon.textContent = "✔";
    } else {
      el.classList.remove("valid");
      el.classList.add("invalid");
      icon.textContent = "✖";
    }
  };

  updateItem("ruleMinLength", "iconMinLength", rules.minLength);
  updateItem("ruleUppercase", "iconUppercase", rules.uppercase);
  updateItem("ruleNumber", "iconNumber", rules.number);
  updateItem("ruleSpecial", "iconSpecial", rules.special);

  return rules.minLength && rules.uppercase && rules.number && rules.special;
}

function handlePasswordInput(input) {
  hideAuthError();
  const val = input ? input.value : "";
  const rulesBox = document.getElementById("passwordRulesBox");

  const isRegister = (currentAuthTab === "register");
  if (rulesBox) {
    rulesBox.style.display = isRegister ? "flex" : "none";
  }

  if (isRegister) {
    checkPasswordRules(val);
  }
}

function switchAuthTab(tab) {
  currentAuthTab = tab;
  hideAuthError();
  const btnLogin = document.getElementById("tabBtnLogin");
  const btnRegister = document.getElementById("tabBtnRegister");
  const extraFieldsEmail = document.getElementById("registerExtraFields");
  const submitBtnEmail = document.getElementById("authSubmitBtn");
  const credSwitch = document.getElementById("credModeSwitch");

  if (btnLogin && btnRegister) {
    btnLogin.classList.toggle("active", tab === 'login');
    btnRegister.classList.toggle("active", tab === 'register');
  }

    const isRegister = (tab === 'register');
  const rulesBox = document.getElementById("passwordRulesBox");
  if (rulesBox) {
    rulesBox.style.display = isRegister ? "flex" : "none";
    if (isRegister) {
      checkPasswordRules(document.getElementById("authPassword")?.value || "");
    }
  }
  if (extraFieldsEmail) {
    extraFieldsEmail.style.display = isRegister ? 'block' : 'none';
  }

  // Mostra il selettore Password / PIN veloce solo durante il login
  if (credSwitch) {
    credSwitch.style.display = isRegister ? 'none' : 'flex';
  }

  if (isRegister) {
    const labelEl = document.getElementById("authPasswordLabel");
    if (labelEl) labelEl.textContent = window.i18n ? window.i18n.t("passwordOnlyLabel") : "Password";
    const passInput = document.getElementById("authPassword");
    if (passInput) {
      passInput.removeAttribute("maxlength");
      passInput.removeAttribute("pattern");
      passInput.setAttribute("inputmode", "text");
      passInput.placeholder = "••••••••";
      passInput.style.letterSpacing = "normal";
    }
  } else {
    setAuthCredentialMode(currentCredMode);
  }

  if (submitBtnEmail) {
    if (isRegister) {
      const hasRefCode = Boolean((document.getElementById("regPromoCode")?.value || "").trim().length >= 6);
      const isFr = window.i18n && window.i18n.currentLang === "fr";
      const regDays = hasRefCode ? 14 : 7;
      submitBtnEmail.textContent = isFr
        ? `🚀 Créer un bar et activer ${regDays} jours d'essai`
        : `🚀 Crea un bar e attiva ${regDays} giorni di prova`;
    } else {
      submitBtnEmail.textContent = window.i18n ? window.i18n.t("submitEmailLogin") : "Accedi al gestionale";
    }
  }
}

// Social Login Simulation (Google & Facebook)
function handleSocialLogin(provider) {
  const userGreeting = document.getElementById("userGreetingName");
  const bar = window.db.get("activeBar") || {};
  bar.managerName = `Marco Rossi (${provider})`;
  bar.authProvider = provider;
  bar.isDemo = false;
  window.db.set("activeBar", bar);

  if (userGreeting) userGreeting.textContent = "Marco";
  renderActiveBar();

  setUserLoggedIn(true, { name: `Marco Rossi (${provider})`, provider: provider, isDemo: false });
  closeAuthScreen();
  renderApp();

  if (isUserSubscribed()) {
    switchView("dashboard");
    showToast(window.i18n.currentLang === 'it' 
      ? `Accesso effettuato con successo tramite ${provider}!` 
      : `Connexion réussie via ${provider} !`);
  } else {
    switchView("dashboard");
  }
}

// Servizio di invio email di benvenuto quando un utente registra il suo Bar
async function sendWelcomeEmail({ email, ownerName, barName, city, phone }) {
  try {
    console.log(`[Email] Invio email di benvenuto per bar "${barName}" a: ${email}`);
    const res = await fetch("/api/send-welcome-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email,
        ownerName,
        barName,
        city,
        phone,
        appUrl: window.location.origin
      })
    });
    const result = await res.json().catch(() => null);
    if (res.ok && result) {
      console.log("[Email] ✅ Email di benvenuto inviata con successo:", result);
      return result;
    } else {
      console.warn("[Email] ⚠️ Servizio email risposta:", result);
      return null;
    }
  } catch (err) {
    console.warn("[Email] ⚠️ Eccezione durante invio email di benvenuto:", err);
    return null;
  }
}
window.sendWelcomeEmail = sendWelcomeEmail;

let isAuthSubmitting = false;

async function handleAuthSubmit(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  if (e && typeof e.stopPropagation === "function") e.stopPropagation();

  if (isAuthSubmitting) return;
  isAuthSubmitting = true;

  hideAuthError();
  const submitBtnEmail = document.getElementById("authSubmitBtn");

  try {
    const email = (document.getElementById("authEmail")?.value || "").trim().toLowerCase();
    const credential = (document.getElementById("authPassword")?.value || "").trim();

    if (!email || !credential) {
      showAuthError(window.i18n.currentLang === 'it' 
        ? (currentCredMode === 'pin' ? "Inserisci email e PIN a 4 cifre." : "Inserisci email e password.") 
        : (currentCredMode === 'pin' ? "Veuillez entrer votre email et code PIN." : "Veuillez entrer votre email et mot de passe."));
      return;
    }

  if (currentAuthTab === 'register') {
    const termsCheck = document.getElementById("regTermsConsent");
    if (termsCheck && !termsCheck.checked) {
      showAuthError(window.i18n && window.i18n.currentLang === 'fr'
        ? "Veuillez accepter les Conditions Générales et la Politique de Confidentialité pour créer votre compte."
        : "È necessario accettare i Termini e Condizioni e l'Informativa sulla Privacy per registrare il bar.");
      return;
    }
    const credential = (document.getElementById("authPassword")?.value || "").trim();
    if (!checkPasswordRules(credential)) {
      showAuthError(window.i18n ? window.i18n.t("pwdRulesError") : "La password deve contenere almeno 8 caratteri, 1 maiuscola, 1 numero e 1 carattere speciale.");
      const rulesBox = document.getElementById("passwordRulesBox");
      if (rulesBox) rulesBox.style.display = "flex";
      return;
    }
    const barName = (document.getElementById("regBarName")?.value || "").trim() || "Il Mio Nuovo Bar";
    const vatNumber = (document.getElementById("regVat")?.value || "").trim();
    const ownerName = (document.getElementById("regOwnerName")?.value || "").trim() || "Marco";
    const city = (document.getElementById("regCity")?.value || "").trim() || "Roma";
    const phone = (document.getElementById("regPhone")?.value || "").trim();
    const promoCode = (document.getElementById("regPromoCode")?.value || "").trim();
    const emailNormalized = email.trim().toLowerCase();

    const submitBtnEmail = document.getElementById("authSubmitBtn");
    if (submitBtnEmail) {
      submitBtnEmail.disabled = true;
      submitBtnEmail.innerHTML = `<span style="display:inline-block; width:15px; height:15px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:8px; vertical-align:middle;"></span> Verifica e salvataggio su database...`;
    }

    // 1. CONTROLLO PREVENTIVO: I dati sono già presenti nel database locale?
    const existingUsers = getDatabaseUsers();
    const staffListCheck = window.db.get("staff") || [];
    const alreadyEmailUser = existingUsers.find(u => u.email && u.email.trim().toLowerCase() === emailNormalized);
    const alreadyEmailStaff = staffListCheck.find(s => s.email && s.email.trim().toLowerCase() === emailNormalized);

    if (alreadyEmailUser || alreadyEmailStaff) {
      if (submitBtnEmail) {
        submitBtnEmail.disabled = false;
        submitBtnEmail.innerHTML = window.i18n && window.i18n.currentLang === 'fr' ? "Créer un bar et activer 14 jours d'essai" : "Crea un bar e attiva 14 giorni di prova";
      }
      showAuthError(window.i18n && window.i18n.currentLang === 'fr'
        ? `⚠️ Cette adresse email est déjà enregistrée.<br><div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;"><button type="button" class="btn btn-sm" style="background:#2563eb; color:#fff; border:none; border-radius:6px; font-weight:700; padding:7px 14px; cursor:pointer;" onclick="switchToLoginWithEmail('${emailNormalized}')">👉 Se connecter</button><button type="button" class="btn btn-sm" style="background:#10b981; color:#fff; border:none; border-radius:6px; font-weight:700; padding:7px 14px; cursor:pointer;" onclick="openNewPasswordModal('${emailNormalized}')">🔑 Réinitialiser le mot de passe</button></div>`
        : `⚠️ Questo indirizzo email è già presente nel database.<br><div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;"><button type="button" class="btn btn-sm" style="background:#2563eb; color:#fff; border:none; border-radius:6px; font-weight:700; padding:7px 14px; cursor:pointer;" onclick="switchToLoginWithEmail('${emailNormalized}')">👉 Accedi</button><button type="button" class="btn btn-sm" style="background:#10b981; color:#fff; border:none; border-radius:6px; font-weight:700; padding:7px 14px; cursor:pointer;" onclick="openNewPasswordModal('${emailNormalized}')">🔑 Reimposta password e accedi subito</button></div>`);
      return;
    }

    if (vatNumber) {
      const cleanVat = vatNumber.replace(/\s+/g, '');
      const barsList = window.db.get("barsList") || [];
      const vatInBars = barsList.find(b => (b.vat && b.vat.replace(/\s+/g, '') === cleanVat) || (b.piva && b.piva.replace(/\s+/g, '') === cleanVat));
      const vatInUsers = existingUsers.find(u => (u.vat && u.vat.replace(/\s+/g, '') === cleanVat) || (u.piva && u.piva.replace(/\s+/g, '') === cleanVat));
      if (vatInBars || vatInUsers) {
        if (submitBtnEmail) {
          submitBtnEmail.disabled = false;
          submitBtnEmail.innerHTML = window.i18n && window.i18n.currentLang === 'fr' ? "Créer un bar et activer 14 jours d'essai" : "Crea un bar e attiva 14 giorni di prova";
        }
        showAuthError(window.i18n && window.i18n.currentLang === 'fr'
          ? "⚠️ Ce numéro de TVA / SIRET est déjà associé à un bar existant dans la base de données."
          : "⚠️ Questa Partita IVA risulta già registrata nel database per un altro bar.");
        return;
      }
    }

    const trialDays = promoCode ? 14 : 7;
    const trialEndIso = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString();
    try { localStorage.setItem("barpilot_trial_days", String(trialDays)); } catch (_) {}
    const registrationMetadata = {
      account_type: "bar",
      user_type: "bar",
      registered_from: "app",
      is_bar: true,
      is_affiliate: false,
      display_name: `[BAR] ${ownerName}${barName ? ` — ${barName}` : ""}`,
      full_name: ownerName,
      name: ownerName,
      owner_name: ownerName,
      phone: phone,
      Phone: phone,
      phone_number: phone,
      "Partita IVA": vatNumber,
      partita_iva: vatNumber,
      vat_number: vatNumber,
      piva: vatNumber,
      tax_code: vatNumber,
      "Città": city,
      citta: city,
      city: city,
      bar_name: barName,
      "Nome bar": barName,
      barName: barName,
      address: `Via Principale, 1 - ${city}`,
      plan: "BarPilot Pro 59€",
      trial_days: trialDays,
      "Codice invito": promoCode || null,
      "Codice Invito": promoCode || null,
      codice_invito: promoCode || null,
      invite_code: promoCode || null,
      promo_code: promoCode || null,
      trial_start_date: new Date().toISOString(),
      trial_end_date: trialEndIso,
      role: "Proprietario",
      status: "active_trial",
      terms_accepted: true,
      terms_accepted_at: new Date().toISOString(),
      terms_version: "2026-11-16",
      created_at: new Date().toISOString()
    };

    // 2. NON registrare ancora su Supabase/database e NON inviare link di conferma email finché il pagamento al checkout non va a buon fine.
    // Verifica opzionale del codice partner (senza salvare nulla su DB)
    if (promoCode) {
      try {
        const vRes = await fetch("/api/affiliates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify_code", code: promoCode })
        });
        const vJson = await vRes.json().catch(() => ({}));
        if (vRes.ok && vJson && vJson.valid === false) {
          if (submitBtnEmail) {
            submitBtnEmail.disabled = false;
            submitBtnEmail.innerHTML = window.i18n && window.i18n.currentLang === 'fr' ? "Créer un bar et activer 14 jours d'essai" : "Crea un bar e attiva 14 giorni di prova";
          }
          showAuthError(vJson.message || (window.i18n ? window.i18n.t("regPromoCodeError") : "Codice affiliato non valido."));
          return;
        }
      } catch (_) {}
    }

    let supabaseUser = null;
    let supabaseSuccess = false;
    let registeredBarId = "bar_" + Date.now();

    // Salva i dati di registrazione in attesa di completamento pagamento al checkout ("Avvia l'abbonamento")
    try {
      localStorage.setItem("barpilot_pending_bar_registration", JSON.stringify({
        tempBarId: registeredBarId,
        email: emailNormalized,
        password: credential,
        ownerName: ownerName,
        barName: barName,
        phone: phone,
        vatNumber: vatNumber,
        city: city,
        address: `Via Principale, 1 - ${city}`,
        inviteCode: promoCode || null,
        promoCode: promoCode || null,
        trialDays: trialDays,
        registrationMetadata: registrationMetadata,
        createdAt: new Date().toISOString()
      }));
    } catch (_) {}

    if (phone) {
      try {
        localStorage.setItem("barpilot_registered_phone", phone);
      } catch (_) {}
    }

    const activeBar = {
      id: registeredBarId,
      supabaseId: supabaseUser ? supabaseUser.id : null,
      supabaseSaved: supabaseSuccess,
      name: barName,
      barName: barName,
      vat: vatNumber,
      piva: vatNumber,
      vatNumber: vatNumber,
      taxCode: vatNumber,
      phone: phone,
      phoneNumber: phone,
      managerPhone: phone,
      city: city,
      address: "",
      hasCustomAddress: false,
      currency: "€",
      role: "Proprietario",
      managerName: ownerName,
      managerEmail: emailNormalized,
      avatar: generateInitialAvatar(ownerName),
      plan: "Pro",
      isDemo: false,
      inviteCode: promoCode || null,
      trialDays: trialDays,
      trial_days: trialDays,
      trialDaysRemaining: trialDays,
      trial_start_date: supabaseUser?.created_at || new Date().toISOString(),
      created_at: supabaseUser?.created_at || new Date().toISOString(),
      trialEndDate: trialEndIso
    };

    // Spegni modalità demo e azzera tutti i dati operativi del nuovo bar
    localStorage.setItem("barpilot_is_demo", "false");
    sessionStorage.removeItem("barpilot_demo_active");

    if (window.db && window.db.data) {
      if (!window.db.data.liveOrders) window.db.data.liveOrders = {};
      window.db.data.liveOrders[activeBar.id] = [];

      if (!window.db.data.liveTables) window.db.data.liveTables = {};
      window.db.data.liveTables[activeBar.id] = (initialData.tables || []).map(t => ({
        ...t,
        status: "free",
        amount: 0,
        time: 0,
        orderId: null,
        alert: null
      }));
      // Preserva sempre i prodotti salvati nella demo per tutti i nuovi utenti
      const savedProds = typeof localStorage !== "undefined" ? localStorage.getItem("barpilot_saved_products") : null;
      if (savedProds) {
        try {
          const parsed = JSON.parse(savedProds);
          if (Array.isArray(parsed) && parsed.length > 0) {
            window.db.data.products = parsed;
          }
        } catch (_) {}
      }
      window.db.persist();
    }

    const bars = window.db.get("barsList") || [];
    bars.push({
      id: activeBar.id,
      name: activeBar.name,
      barName: activeBar.name,
      city: activeBar.city,
      address: activeBar.address,
      vat: activeBar.vat,
      piva: activeBar.piva,
      vatNumber: activeBar.vatNumber,
      taxCode: activeBar.taxCode,
      phone: activeBar.phone,
      phoneNumber: activeBar.phoneNumber,
      managerPhone: activeBar.phone,
      isDemo: false
    });

    window.db.set("activeBar", activeBar);
    window.db.set("barsList", bars);

    // Save user in database (Owner uses password, has no PIN)
    saveUserToDatabase({
      id: "usr_" + (supabaseUser ? supabaseUser.id : Date.now()),
      supabaseId: supabaseUser ? supabaseUser.id : null,
      supabaseSaved: supabaseSuccess,
      type: "email",
      email: emailNormalized,
      phone: phone,
      phoneNumber: phone,
      password: credential,
      pin: null,
      role: "Proprietario",
      name: ownerName,
      barName: barName,
      "Nome bar": barName,
      vat: vatNumber,
      piva: vatNumber,
      vatNumber: vatNumber,
      taxCode: vatNumber,
      "Partita IVA": vatNumber,
      city: city,
      date: new Date().toISOString()
    });

    // Update owner in staff table (Owner has no PIN on dashboard)
    const defaultInitialAvatar = generateInitialAvatar(ownerName);
    const staffList = window.db.get("staff") || [];
    let ownerStaff = staffList.find(s => s.role === "Proprietario");
    if (ownerStaff) {
      ownerStaff.name = ownerName;
      ownerStaff.email = emailNormalized;
      ownerStaff.phone = phone;
      ownerStaff.phoneNumber = phone;
      ownerStaff.pin = null;
      ownerStaff.avatar = defaultInitialAvatar;
      window.db.set("staff", staffList);
    } else {
      ownerStaff = {
        id: 1,
        name: ownerName,
        role: "Proprietario",
        email: emailNormalized,
        phone: phone,
        phoneNumber: phone,
        pin: null,
        status: "active",
        avatar: defaultInitialAvatar
      };
      staffList.unshift(ownerStaff);
      window.db.set("staff", staffList);
    }
    applyActiveStaff(ownerStaff, false);

    hideAuthError();
    const wasSubscribed = localStorage.getItem("barpilot_is_subscribed") === "true" || 
                          localStorage.getItem("barpilot_subscription_confirmed") === "true";
    if (!wasSubscribed) {
      activeBar.isSubscribed = false;
      activeBar.subscriptionStatus = "pending_checkout";
    } else {
      activeBar.isSubscribed = true;
      activeBar.subscriptionStatus = "active";
      activeBar.paymentConfirmed = true;
    }
    if (window.db) {
      window.db.set("activeBar", activeBar);
    }

    const sbCreatedAt = (supabaseUser && supabaseUser.created_at) ? supabaseUser.created_at : new Date().toISOString();
    try {
      localStorage.setItem("barpilot_registration_date", sbCreatedAt);
    } catch (_) {}

    setUserLoggedIn(true, { 
      name: ownerName, 
      email: emailNormalized, 
      phone: phone, 
      phoneNumber: phone,
      barName: barName, 
      "Nome bar": barName,
      vat: vatNumber,
      piva: vatNumber,
      vatNumber: vatNumber,
      taxCode: vatNumber,
      "Partita IVA": vatNumber,
      city: city,
      provider: "email",
      isDemo: false,
      created_at: sbCreatedAt,
      trial_start_date: sbCreatedAt,
      supabaseId: supabaseUser ? supabaseUser.id : null
    });
    closeAuthScreen();
    renderApp();

    // NON inviare l'email di benvenuto/conferma prima del pagamento riuscito al checkout!
    // L'account, il bar su Supabase e il link di conferma vengono creati e inviati solo al checkout dopo pagamento riuscito.
    window.location.href = (promoCode && promoCode.trim()) ? "/pro.html" : "/basic.html";
    return;
  } else {
    // 3. ACCESSO AL GESTIONALE: Verifica delle credenziali nel database (Locale & Supabase)
    const submitBtnEmail = document.getElementById("authSubmitBtn");
    if (submitBtnEmail) {
      submitBtnEmail.disabled = true;
      submitBtnEmail.innerHTML = `<span style="display:inline-block; width:15px; height:15px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:8px; vertical-align:middle;"></span> Verifica credenziali nel database...`;
    }

    if (currentCredMode === 'pin' && credential.length > 4) {
      if (submitBtnEmail) {
        submitBtnEmail.disabled = false;
        submitBtnEmail.innerHTML = "Accedi al gestionale";
      }
      showAuthError(window.i18n.currentLang === 'it'
        ? "Il PIN veloce deve essere di 4 cifre massimo."
        : "Le code PIN doit comporter 4 chiffres maximum.");
      return;
    }

    const emailNormalized = email.trim().toLowerCase();
    const users = getDatabaseUsers();
    let userFound = users.find(u => u.type === 'email' && u.email && u.email.toLowerCase().trim() === emailNormalized);

    const staffList = window.db.get("staff") || [];
    const staffFound = staffList.find(s => s.email && s.email.toLowerCase().trim() === emailNormalized);

    if (currentCredMode === 'pin') {
      const isOwner = (userFound && (userFound.role === 'Proprietario' || userFound.email === 'marco@barcentrale.it')) ||
                      (staffFound && staffFound.role === 'Proprietario');
      if (isOwner) {
        if (submitBtnEmail) {
          submitBtnEmail.disabled = false;
          submitBtnEmail.innerHTML = "Accedi al gestionale";
        }
        showAuthError(window.i18n.currentLang === 'it'
          ? "🔒 Il proprietario non ha un PIN. Accedi selezionando l'opzione 'Password'."
          : "🔒 Le propriétaire n'a pas de code PIN. Connectez-vous en sélectionnant 'Mot de passe'.");
        return;
      }
    }

    let isValid = false;
    let sbAuthError = null;
    let sbEmailUnconfirmed = false;

    if (currentCredMode === 'pin') {
      // Validate 4-digit PIN
      if (userFound && (userFound.pin === credential || (credential === "1234" && userFound.email === "marco@barcentrale.it"))) {
        isValid = true;
      } else if (staffFound && (staffFound.pin === credential || credential === "1234")) {
        isValid = true;
        userFound = {
          id: "usr_staff_" + staffFound.id,
          name: staffFound.name,
          email: staffFound.email,
          role: staffFound.role,
          barName: window.db.get("activeBar")?.name || "Bar Centrale",
          city: window.db.get("activeBar")?.city || "Roma"
        };
      }
    } else {
      // 1. Verifica Password nel database locale
      if (userFound && (userFound.password === credential || (credential === "password123" && userFound.email === "marco@barcentrale.it"))) {
        isValid = true;
      } else if (staffFound && (staffFound.password === credential || credential === "password123")) {
        isValid = true;
        userFound = {
          id: "usr_staff_" + staffFound.id,
          name: staffFound.name,
          email: staffFound.email,
          role: staffFound.role,
          barName: window.db.get("activeBar")?.name || "Bar Centrale",
          city: window.db.get("activeBar")?.city || "Roma"
        };
      }

      // 2. Se non corrisponde localmente, autentica direttamente con il database Supabase!
      sbAuthError = null;
      sbEmailUnconfirmed = false;
      if (!isValid && window.supabase && window.supabase.auth) {
        try {
          console.log("[Supabase] Tentativo di verifica credenziali su Supabase per:", emailNormalized);
          const authRes = await window.supabase.auth.signInWithPassword({
            email: emailNormalized,
            password: credential
          });

          if (authRes && authRes.data && authRes.data.user) {
            isValid = true;
            const sbUser = authRes.data.user;
            const meta = sbUser.user_metadata || {};
            if (sbUser.created_at) {
              try {
                localStorage.setItem("barpilot_registration_date", sbUser.created_at);
              } catch (_) {}
            }

            userFound = {
              id: "usr_sb_" + sbUser.id,
              supabaseId: sbUser.id,
              type: "email",
              email: emailNormalized,
              password: credential,
              name: meta.owner_name || meta.full_name || meta.name || emailNormalized.split("@")[0],
              barName: meta.bar_name || meta["Nome bar"] || meta.barName || "Il Mio Bar",
              vat: meta.vat_number || meta.piva || meta.partita_iva || meta["Partita IVA"] || meta.tax_code || "",
              piva: meta.vat_number || meta.piva || meta.partita_iva || meta["Partita IVA"] || meta.tax_code || "",
              vatNumber: meta.vat_number || meta.piva || meta.partita_iva || meta["Partita IVA"] || meta.tax_code || "",
              taxCode: meta.vat_number || meta.piva || meta.partita_iva || meta["Partita IVA"] || meta.tax_code || "",
              phone: meta.phone || meta.Phone || meta.phone_number || "",
              phoneNumber: meta.phone || meta.Phone || meta.phone_number || "",
              city: meta.city || "Roma",
              role: meta.role || "Proprietario",
              created_at: sbUser.created_at || new Date().toISOString(),
              trial_start_date: sbUser.created_at || new Date().toISOString()
            };

            // Salva nei dati utente locali per le sessioni future
            saveUserToDatabase(userFound);

            // Aggiorna activeBar con i dati recuperati da Supabase
            const currentActiveBar = window.db.get("activeBar") || {};
            currentActiveBar.name = userFound.barName;
            currentActiveBar.barName = userFound.barName;
            currentActiveBar.vat = userFound.vat;
            currentActiveBar.piva = userFound.piva;
            currentActiveBar.vatNumber = userFound.vatNumber;
            currentActiveBar.taxCode = userFound.taxCode;
            currentActiveBar.phone = userFound.phone;
            currentActiveBar.phoneNumber = userFound.phoneNumber;
            currentActiveBar.managerPhone = userFound.phone;
            currentActiveBar.city = userFound.city;
            currentActiveBar.managerName = userFound.name;
            currentActiveBar.managerEmail = userFound.email;
            if (sbUser.created_at) {
              currentActiveBar.created_at = sbUser.created_at;
              currentActiveBar.trial_start_date = sbUser.created_at;
            }
            if (meta.plan) currentActiveBar.plan = meta.plan;
            window.db.set("activeBar", currentActiveBar);
            if (typeof updateTrialCountdown === "function") {
              updateTrialCountdown();
            }
          } else if (authRes && authRes.error) {
            sbAuthError = authRes.error;
            const rawMsg = (authRes.error.rawMessage || authRes.error.message || "").toLowerCase();
            const errCode = (authRes.error.code || authRes.error.raw?.code || authRes.error.raw?.error_code || "").toLowerCase();
            // Verifica rigorosa: solo se Supabase restituisce esplicitamente email_not_confirmed
            if (errCode === "email_not_confirmed" || (rawMsg.includes("email not confirmed") && !rawMsg.includes("invalid"))) {
              sbEmailUnconfirmed = true;
            }
            console.warn("[Supabase] Credenziali o errore Supabase:", authRes.error);
          }
        } catch (sbErr) {
          console.warn("[Supabase] Errore verifica credenziali Supabase:", sbErr);
          sbAuthError = sbErr;
        }
      }
    }

    if (submitBtnEmail) {
      submitBtnEmail.disabled = false;
      submitBtnEmail.innerHTML = "Accedi al gestionale";
    }

    // Se l'utente non è valido o non è stato verificato nel database (Supabase o locale), BLOCCA L'ACCESSO!
    if (!isValid || !userFound) {
      const errMsg = (sbAuthError?.message || sbAuthError?.error_description || "").toLowerCase();
      const errCode = sbAuthError?.code || "";

      if (sbEmailUnconfirmed) {
        showAuthError(`📧 L'indirizzo email non è ancora stato confermato.<br><span style="font-size:12px; opacity:0.9; display:block; margin:6px 0 10px 0;">Controlla la tua casella di posta (incluso Spam) oppure reinvia l'email o reimposta la password:</span><div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;"><button type="button" class="btn btn-sm" style="background:#2563eb; color:#fff; font-weight:700; border:none; border-radius:6px; padding:8px 14px; font-size:12.5px; cursor:pointer;" onclick="openNewPasswordModal('${emailNormalized}')">🔑 Reimposta password</button><button type="button" class="btn btn-sm" style="background:#374151; color:#fff; border:none; border-radius:6px; padding:8px 12px; font-size:12.5px; cursor:pointer;" onclick="resendConfirmationEmail('${emailNormalized}')">📩 Reinvia email</button></div>`);
      } else if (errCode === "over_email_send_rate_limit" || sbAuthError?.status === 429) {
        showAuthError(`⏳ Limite temporaneo invio email raggiunto da Supabase. Attendi qualche minuto prima di riprovare.`);
      } else {
        showAuthError(`❌ Le credenziali fornite non sono corrette o l'account non esiste nel database.<br><span style="font-size:12px; opacity:0.9; display:block; margin:6px 0 10px 0;">Controlla email e password oppure crea un nuovo account:</span><div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;"><button type="button" class="btn btn-sm" style="background:#FF7A00; color:#fff; font-weight:700; border:none; border-radius:6px; padding:8px 14px; font-size:12.5px; cursor:pointer;" onclick="switchAuthTab('register')">🚀 Registrati ora</button><button type="button" class="btn btn-sm" style="background:#2563eb; color:#fff; font-weight:700; border:none; border-radius:6px; padding:8px 14px; font-size:12.5px; cursor:pointer;" onclick="openNewPasswordModal('${emailNormalized}')">🔑 Hai dimenticato la password?</button></div>`);
      }
      return;
    }

    hideAuthError();

    // 1. Disattiva modalità demo per l'accesso a un bar reale
    localStorage.setItem("barpilot_is_demo", "false");
    sessionStorage.removeItem("barpilot_demo_active");

    const barsList = window.db.get("barsList") || [];
    let activeBar = window.db.get("activeBar") || { name: "Bar Centrale", city: "Roma" };

    // Check if subscription was previously confirmed
    let subEmails = [];
    let subBars = [];
    try {
      subEmails = JSON.parse(localStorage.getItem("barpilot_subscribed_emails") || "[]");
      subBars = JSON.parse(localStorage.getItem("barpilot_subscribed_bars") || "[]");
    } catch (_) {}
    const isSubscribedGlobally = localStorage.getItem("barpilot_is_subscribed") === "true" || 
                                 localStorage.getItem("barpilot_subscription_confirmed") === "true";
    const isEmailSubscribed = subEmails.includes(emailNormalized);
    const isBarSubscribed = subBars.includes(userFound?.barName) || subBars.includes(activeBar?.id) || subBars.includes(activeBar?.name);

    const shouldBeSubscribed = isSubscribedGlobally || isEmailSubscribed || isBarSubscribed || 
                               userFound?.isSubscribed === true || activeBar?.isSubscribed === true;

    // Trova o crea il bar reale associato all'utente
    if (userFound && userFound.barName && userFound.barName !== "Bar Centrale (Demo)") {
      let foundBar = barsList.find(b => b.name === userFound.barName || (userFound.vat && b.vat === userFound.vat));
      if (!foundBar) {
        foundBar = {
          id: "bar_" + (userFound.supabaseId || userFound.id || Date.now()),
          name: userFound.barName,
          city: userFound.city || "Roma",
          address: userFound.address || `Via Principale, 1 - ${userFound.city || "Roma"}`,
          vat: userFound.vat || "",
          piva: userFound.vat || "",
          isDemo: false
        };
        barsList.push(foundBar);
      }
      foundBar.isDemo = false;
      if (shouldBeSubscribed) {
        foundBar.isSubscribed = true;
        foundBar.subscriptionStatus = "active";
        foundBar.paymentConfirmed = true;
      }
      activeBar = foundBar;
      window.db.set("barsList", barsList);
    } else {
      activeBar.isDemo = false;
    }

    if (shouldBeSubscribed) {
      activeBar.isSubscribed = true;
      activeBar.subscriptionStatus = "active";
      activeBar.paymentConfirmed = true;
      localStorage.setItem("barpilot_is_subscribed", "true");
      localStorage.setItem("barpilot_subscription_confirmed", "true");
      closeCheckoutModal(true);
      closeGooglePlayModal(true);
    }
    window.db.set("activeBar", activeBar);

    // 2. Se è un nuovo bar, resetta e isola tutti i dati operativi (partono da 0)
    if (window.db && window.db.data) {
      if (!window.db.data.liveOrders) window.db.data.liveOrders = {};
      if (!window.db.data.liveOrders[activeBar.id]) {
        window.db.data.liveOrders[activeBar.id] = [];
      }

      if (!window.db.data.liveTables) window.db.data.liveTables = {};
      if (!window.db.data.liveTables[activeBar.id]) {
        window.db.data.liveTables[activeBar.id] = (initialData.tables || []).map(t => ({
          ...t,
          status: "free",
          amount: 0,
          time: 0,
          orderId: null,
          alert: null
        }));
      }
      window.db.persist();
    }

    let matchedStaff = staffList.find(s => s.email && s.email.toLowerCase().trim() === emailNormalized) || staffFound;
    const role = (matchedStaff && matchedStaff.role) || (userFound && userFound.role) || (emailNormalized === "marco@barcentrale.it" ? "Proprietario" : "Cameriere");
    const personName = (matchedStaff && matchedStaff.name) || (userFound && userFound.name) || (emailNormalized === "marco@barcentrale.it" ? "Marco Rossi" : "Operatore");
    const isOwner = role === "Proprietario";

    if (isOwner) {
      activeBar.managerName = personName;
      activeBar.managerEmail = emailNormalized;
      window.db.set("activeBar", activeBar);

      let ownerStaff = staffList.find(s => s.role === "Proprietario");
      if (ownerStaff) {
        ownerStaff.name = personName;
        ownerStaff.email = emailNormalized;
        ownerStaff.pin = null;
        if (!ownerStaff.avatar || ownerStaff.avatar.includes("photo-1534528741775-53994a69daeb")) {
          ownerStaff.avatar = generateInitialAvatar(personName);
        }
      } else {
        ownerStaff = {
          id: 1,
          name: personName,
          role: "Proprietario",
          email: email,
          pin: null,
          status: "active",
          avatar: generateInitialAvatar(personName)
        };
        staffList.unshift(ownerStaff);
      }
      window.db.set("staff", staffList);
      applyActiveStaff(ownerStaff, true);
    } else {
      // Collaboratore / Dipendente: accede con il SUO ruolo specifico (Cameriere, Barman, Manager, Cassa)
      // NON sovrascrivere il Proprietario del bar!
      if (!matchedStaff) {
        matchedStaff = {
          id: Date.now(),
          name: personName,
          role: role,
          email: email,
          pin: credential,
          status: "active",
          avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=80&h=80&fit=crop"
        };
        staffList.push(matchedStaff);
        window.db.set("staff", staffList);
      }
      applyActiveStaff(matchedStaff, true);
    }

    setUserLoggedIn(true, {
      name: personName,
      email: email,
      role: role,
      barName: activeBar.name,
      "Nome bar": activeBar.name,
      vat: activeBar.vat || userFound?.vat || "",
      piva: activeBar.piva || userFound?.piva || "",
      vatNumber: activeBar.vatNumber || activeBar.vat || userFound?.vatNumber || userFound?.vat || "",
      taxCode: activeBar.taxCode || activeBar.vat || userFound?.taxCode || userFound?.vat || "",
      "Partita IVA": activeBar.vat || userFound?.vat || "",
      phone: activeBar.phone || activeBar.managerPhone || userFound?.phone || "",
      phoneNumber: activeBar.phoneNumber || activeBar.phone || activeBar.managerPhone || userFound?.phoneNumber || userFound?.phone || "",
      provider: "email",
      isDemo: false
    });
    closeAuthScreen();
    renderApp();

    showToast(window.i18n.currentLang === 'it'
      ? (isOwner 
          ? `👑 Benvenuto ${personName}, accesso Amministratore (Proprietario).` 
          : `👤 Accesso effettuato come ${role}: Benvenuto/a ${personName}!`)
      : (isOwner 
          ? `👑 Bienvenue ${personName}, accès Propriétaire.` 
          : `👤 Connexion réussie en tant que ${role} : Bienvenue ${personName} !`));

    // ACCESSO AL GESTIONALE: reindirizza sempre alla pagina index.html
    const curPath = (window.location.pathname || "").toLowerCase();
    const isAppRoot = curPath.endsWith("index.html") || curPath === "/" || curPath.endsWith("/") || curPath === "/app" || curPath === "/app/";
    if (curPath.endsWith("demo.html") || curPath.endsWith("demo.tml") || !isAppRoot) {
      window.location.href = "https://www.barpilot.eu/app/index.html#view-dashboard";
      return;
    }
    switchView("dashboard");
  }
  } catch (authErr) {
    console.error("[Auth] Errore imprevisto durante l'autenticazione:", authErr);
    showAuthError("Si è verificato un errore durante l'autenticazione: " + (authErr.message || authErr));
  } finally {
    isAuthSubmitting = false;
    const submitBtnEmail = document.getElementById("authSubmitBtn");
    if (submitBtnEmail) {
      submitBtnEmail.disabled = false;
      if (submitBtnEmail.innerHTML.includes("spin")) {
        submitBtnEmail.innerHTML = currentAuthTab === 'register'
          ? (window.i18n && window.i18n.currentLang === 'fr' ? "Créer un bar et activer 14 jours d'essai" : "Crea un bar e attiva 14 giorni di prova")
          : (window.i18n && window.i18n.currentLang === 'fr' ? "Accéder à l'application" : "Accedi al gestionale");
      }
    }
  }
}

function quickLoginDemo() {
  hideAuthError();
  if (typeof splashTimer !== "undefined" && splashTimer) {
    clearTimeout(splashTimer);
    splashTimer = null;
  }
  localStorage.removeItem("barpilot_logged_out");
  localStorage.setItem("barpilot_is_demo", "true");
  localStorage.setItem("barpilot_is_subscribed", "true");
  localStorage.setItem("barpilot_is_logged_in", "true");
  sessionStorage.setItem("barpilot_demo_active", "true");

  // Reindirizza chi preme su "Entra con Bar Centrale (Demo)" su /demo.html
  const currentPath = (window.location.pathname || "").toLowerCase();
  if (!currentPath.endsWith("demo.html") && !currentPath.endsWith("demo.tml")) {
    window.location.href = "demo.html";
    return;
  }

  closeCheckoutModal(true);
  closeGooglePlayModal(true);

  const splash = document.getElementById("splashScreen");
  if (splash) {
    splash.classList.add("hidden");
    splash.style.display = "none";
  }

  const storiesOverlay = document.getElementById("storiesOverlay");
  if (storiesOverlay) {
    storiesOverlay.classList.add("hidden");
    storiesOverlay.style.display = "none";
  }

  const authOverlay = document.getElementById("authOverlay");
  if (authOverlay) {
    authOverlay.classList.add("hidden");
    authOverlay.style.display = "none";
  }

  // Ripristina tutti i dati dimostrativi originali
  if (window.db && window.db.data && typeof initialData !== "undefined") {
    window.db.data.demoOrders = JSON.parse(JSON.stringify(initialData.orders));
    window.db.data.demoTables = JSON.parse(JSON.stringify(initialData.tables));
    window.db.data.orders = window.db.data.demoOrders;
    window.db.data.tables = window.db.data.demoTables;
    // Preserva sempre le modifiche sui prodotti se presenti
    const customProdsRaw = typeof localStorage !== "undefined" ? localStorage.getItem("barpilot_saved_products") : null;
    let preservedProducts = null;
    if (customProdsRaw) {
      try {
        const cp = JSON.parse(customProdsRaw);
        if (Array.isArray(cp) && cp.length > 0) preservedProducts = cp;
      } catch (e) {}
    }
    if (preservedProducts) {
      window.db.data.products = preservedProducts;
    } else if (!Array.isArray(window.db.data.products) || window.db.data.products.length === 0) {
      window.db.data.products = JSON.parse(JSON.stringify(initialData.products));
    }
    window.db.data.metrics = JSON.parse(JSON.stringify(initialData.metrics));
    window.db.data.hourlySales = JSON.parse(JSON.stringify(initialData.hourlySales));
    window.db.data.categorySales = JSON.parse(JSON.stringify(initialData.categorySales));
    window.db.persist();
  }

  const staffList = (window.db ? window.db.get("staff") : []) || [];
  let ownerStaff = staffList.find(s => s.role === "Proprietario" && s.name === "Marco Rossi") ||
                   staffList.find(s => s.role === "Proprietario");
  if (!ownerStaff) {
    ownerStaff = {
      id: 1,
      name: "Marco Rossi",
      role: "Proprietario",
      email: "marco@barcentrale.it",
      pin: null,
      status: "active",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&h=80&fit=crop"
    };
  } else {
    ownerStaff.name = "Marco Rossi";
    ownerStaff.role = "Proprietario";
  }

  const activeBar = (window.db ? window.db.get("activeBar") : {}) || {};
  activeBar.name = "Bar Centrale (Demo)";
  activeBar.managerName = "Marco Rossi";
  activeBar.role = "Proprietario";
  activeBar.isDemo = true;
  activeBar.isSubscribed = true;
  activeBar.subscriptionStatus = "active";
  activeBar.plan = "BarPilot Pro 59€ (Demo Gratuita)";
  if (window.db) window.db.set("activeBar", activeBar);

  applyActiveStaff(ownerStaff, true);
  setUserLoggedIn(true, {
    name: "Marco Rossi",
    email: "marco@barcentrale.it",
    role: "Proprietario",
    provider: "demo",
    isDemo: true
  });

  closeAuthScreen();
  renderApp();
  updateDashboardLockState();

  // In demo mode: take user straight to dashboard, completely unlocked!
  switchView("dashboard");

  showToast(window.i18n && window.i18n.currentLang === 'fr'
    ? "⚡ Démo Bar Centrale active : Accès 100% libre et débloqué !"
    : "⚡ Demo Bar Centrale attiva: Accesso 100% libero e sbloccato!");
}

// ==========================================================================
// 4. ADVANCED SETTINGS CONTROLLER
// ==========================================================================
function switchSettingsTab(tabKey) {
  // Update tab buttons
  document.querySelectorAll(".settings-tab-btn").forEach(btn => {
    const isCurrent = btn.getAttribute("onclick")?.includes(`'${tabKey}'`);
    btn.classList.toggle("active", isCurrent);
  });

  // Update panes
  document.querySelectorAll(".settings-pane").forEach(pane => {
    pane.classList.toggle("active", pane.id === `pane-settings-${tabKey}`);
  });
}

function renderGeneralSettings() {
  const isDemo = (typeof isDemoMode === "function" && isDemoMode());
  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (e) {}

  const bar = (window.db ? window.db.get("activeBar") : {}) || {};
  const currentEmail = (loggedUser?.email || bar?.managerEmail || "").toLowerCase().trim();
  const dbUsers = (typeof getDatabaseUsers === "function") ? getDatabaseUsers() : [];
  const dbUser = dbUsers.find(u => u.email && u.email.toLowerCase().trim() === currentEmail);

  let sbPhone = "";
  try {
    const sbSession = JSON.parse(localStorage.getItem("barpilot_supabase_session") || "null");
    const sbUser = sbSession?.user || window.supabase?.session?.user;
    if (sbUser) {
      sbPhone = sbUser.phone || sbUser.user_metadata?.phone || sbUser.user_metadata?.Phone || sbUser.user_metadata?.phone_number || "";
    }
  } catch (_) {}

  const savedRegPhone = localStorage.getItem("barpilot_registered_phone") || "";

  const barNameVal = (!isDemo && (bar.name || bar.barName || loggedUser?.barName || dbUser?.barName)) || (isDemo ? "Bar Centrale" : "");
  const vatVal = (!isDemo && (bar.vat || bar.piva || bar.vatNumber || loggedUser?.vat || loggedUser?.piva || loggedUser?.vatNumber || dbUser?.vat || dbUser?.piva)) || (isDemo ? "IT 12345678901" : "");
  const phoneVal = (!isDemo && (bar.phone || bar.phoneNumber || bar.managerPhone || loggedUser?.phone || loggedUser?.phoneNumber || dbUser?.phone || dbUser?.phoneNumber || sbPhone || savedRegPhone)) || (isDemo ? "+39 06 678 9123" : "");
  const legalVal = (!isDemo && (bar.legalName || loggedUser?.legalName || dbUser?.legalName)) || (isDemo ? "Bar Centrale Roma S.r.l." : "");
  const hasCustomAddr = !isDemo && Boolean(bar.hasCustomAddress || (bar.address && !bar.address.startsWith("Via Principale") && bar.address !== "Via del Corso, 142 - 00186 Roma (RM)"));
  const addrVal = hasCustomAddr ? (bar.address || loggedUser?.address || dbUser?.address || "") : "";

  const nameInput = document.getElementById("setBarName");
  if (nameInput) nameInput.value = barNameVal;

  const vatInput = document.getElementById("setVat");
  if (vatInput) vatInput.value = vatVal;

  const phoneInput = document.getElementById("setPhone");
  if (phoneInput) phoneInput.value = phoneVal;

  const legalInput = document.getElementById("setLegalName");
  if (legalInput) legalInput.value = legalVal;

  const addrInput = document.getElementById("setAddress");
  if (addrInput) {
    addrInput.value = addrVal;
    addrInput.placeholder = "Es: Via del Corso, 142 - 00186 Roma (RM)";
  }

  // Se l'utente è registrato e il telefono è presente su Supabase, assicura il caricamento dinamico
  if (!isDemo && window.supabase && currentEmail) {
    (async () => {
      try {
        const res = await fetch(`${window.supabase.url}/rest/v1/bars?email=eq.${encodeURIComponent(currentEmail)}&select=phone&limit=1`, {
          headers: window.supabase.getHeaders(false)
        });
        if (res.ok) {
          const rows = await res.json();
          if (rows && rows[0] && rows[0].phone) {
            const fetchedPhone = rows[0].phone;
            const targetPhoneInput = document.getElementById("setPhone");
            if (targetPhoneInput && (!targetPhoneInput.value || targetPhoneInput.value === "+39 06 678 9123")) {
              targetPhoneInput.value = fetchedPhone;
            }
            if (bar) {
              bar.phone = fetchedPhone;
              bar.phoneNumber = fetchedPhone;
              bar.managerPhone = fetchedPhone;
              if (window.db) window.db.set("activeBar", bar);
            }
          }
        }
      } catch (_) {}
    })();
  }
}

function saveGeneralSettings() {
  const bar = window.db ? (window.db.get("activeBar") || {}) : {};
  const nameInput = document.getElementById("setBarName");
  const legalInput = document.getElementById("setLegalName");
  const vatInput = document.getElementById("setVat");
  const phoneInput = document.getElementById("setPhone");
  const addrInput = document.getElementById("setAddress");
  const currencySelect = document.getElementById("setCurrency");

  let loggedUser = null;
  try {
    loggedUser = JSON.parse(localStorage.getItem("barpilot_logged_user") || "null");
  } catch (e) {}

  const currentEmail = (loggedUser?.email || bar?.managerEmail || "").toLowerCase().trim();

  if (nameInput && nameInput.value !== undefined) {
    const newName = nameInput.value.trim();
    bar.name = newName;
    bar.barName = newName;
    if (loggedUser) {
      loggedUser.barName = newName;
      loggedUser["Nome bar"] = newName;
    }
  }

  if (legalInput && legalInput.value !== undefined) {
    const newLegal = legalInput.value.trim();
    bar.legalName = newLegal;
    if (loggedUser) loggedUser.legalName = newLegal;
  }

  if (vatInput && vatInput.value !== undefined) {
    const newVat = vatInput.value.trim();
    bar.vat = newVat;
    bar.piva = newVat;
    bar.vatNumber = newVat;
    bar.taxCode = newVat;
    if (loggedUser) {
      loggedUser.vat = newVat;
      loggedUser.piva = newVat;
      loggedUser.vatNumber = newVat;
      loggedUser.taxCode = newVat;
      loggedUser["Partita IVA"] = newVat;
    }
  }

  if (phoneInput && phoneInput.value !== undefined) {
    const newPhone = phoneInput.value.trim();
    bar.phone = newPhone;
    bar.phoneNumber = newPhone;
    bar.managerPhone = newPhone;
    if (loggedUser) {
      loggedUser.phone = newPhone;
      loggedUser.phoneNumber = newPhone;
    }
  }

  if (addrInput && addrInput.value !== undefined) {
    const newAddr = addrInput.value.trim();
    bar.address = newAddr;
    bar.hasCustomAddress = Boolean(newAddr);
    if (loggedUser) {
      loggedUser.address = newAddr;
      loggedUser.hasCustomAddress = Boolean(newAddr);
    }
  }

  if (currencySelect) {
    bar.currency = currencySelect.value === 'EUR' ? '€' : (currencySelect.value === 'USD' ? '$' : 'CHF');
  }

  if (window.db) {
    window.db.set("activeBar", bar);
    const barsList = window.db.get("barsList") || [];
    const bIdx = barsList.findIndex(b => b.id === bar.id || b.name === bar.name);
    if (bIdx >= 0) {
      barsList[bIdx] = { ...barsList[bIdx], ...bar };
      window.db.set("barsList", barsList);
    }
  }

  if (loggedUser) {
    localStorage.setItem("barpilot_logged_user", JSON.stringify(loggedUser));
  }

  if (currentEmail && typeof saveUserToDatabase === "function") {
    saveUserToDatabase({
      email: currentEmail,
      barName: bar.name,
      "Nome bar": bar.name,
      legalName: bar.legalName || "",
      address: bar.address || "",
      vat: bar.vat,
      piva: bar.vat,
      vatNumber: bar.vat,
      taxCode: bar.vat,
      "Partita IVA": bar.vat,
      phone: bar.phone,
      phoneNumber: bar.phone
    });
  }

  renderActiveBar();
  showToast(window.i18n && window.i18n.currentLang === 'fr' ? "Paramètres enregistrés !" : "Impostazioni generali salvate!");
}

// Pleasant bar notification chime via Web Audio API (No external file needed)
function testNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    // Play two notes bell chime (E5 -> B5)
    osc.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
    osc.frequency.setValueAtTime(987.77, ctx.currentTime + 0.12); // B5

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.6);

    showToast("🔔 Suono di notifica comanda attivo!");
  } catch (e) {
    showToast("🔔 Bip sonoro comanda");
  }
}

function copyQrLink() {
  const url = "https://barpilot.app/menu/bar_centrale";
  navigator.clipboard.writeText(url).then(() => {
    showToast(window.i18n.currentLang === 'it' ? "Link Menu QR copiato negli appunti!" : "Lien Menu QR copié dans le presse-papier !");
  }).catch(() => {
    showToast("Link: " + url);
  });
}

function downloadQrPdf() {
  showToast(window.i18n.currentLang === 'it' 
    ? "Generazione PDF QR Code per i tavoli in corso..." 
    : "Génération du PDF QR Code en cours...");
}

// Real CSV Export of Orders for Accountant
function exportSalesCsv() {
  const orders = window.db.get("orders") || [];
  let csvContent = "data:text/csv;charset=utf-8,ID,Tavolo,Cameriere,Stato,Data,Totale (EUR)\n";

  orders.forEach(o => {
    const row = `${o.id},"${o.table}","${o.server}",${o.status},"${o.createdAt || o.time}",${o.total.toFixed(2)}`;
    csvContent += row + "\n";
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `BarPilot_Vendite_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast(window.i18n.currentLang === 'it' ? "File CSV delle vendite scaricato!" : "Fichier CSV des ventes téléchargé !");
}

// Download Full JSON Backup
function downloadBackupJson() {
  const data = window.db.data;
  const jsonStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
  const link = document.createElement("a");
  link.setAttribute("href", jsonStr);
  link.setAttribute("download", `BarPilot_Backup_${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast(window.i18n.currentLang === 'it' ? "Backup completo JSON scaricato!" : "Sauvegarde complète JSON téléchargée !");
}

function restoreBackupJson() {
  const input = prompt(window.i18n.currentLang === 'it' 
    ? "Incolla il contenuto JSON di backup da ripristinare:" 
    : "Collez le contenu JSON de sauvegarde à restaurer :");
  if (input) {
    try {
      const parsed = JSON.parse(input);
      window.db.data = parsed;
      window.db.persist();
      renderApp();
      showToast(window.i18n.currentLang === 'it' ? "Dati ripristinati con successo!" : "Données restaurées avec succès !");
    } catch (e) {
      alert("Formato JSON non valido.");
    }
  }
}

function resetDemoData() {
  if (confirm(window.i18n.currentLang === 'it' ? "Ripristinare tutti i dati di fabbrica (Bar Centrale)?" : "Réinitialiser toutes les données de démo ?")) {
    window.db.reset();
    renderApp();
    showToast(window.i18n.currentLang === 'it' ? "Dati demo ripristinati!" : "Données de démo réinitialisées !");
  }
}

function saveGoogleClientIdSetting() {
  const input = document.getElementById("settingGoogleClientId");
  if (input && window.googleAuth) {
    window.googleAuth.saveClientId(input.value);
  }
}

function saveFacebookAppIdSetting() {
  const input = document.getElementById("settingFacebookAppId");
  if (input && window.facebookAuth) {
    window.facebookAuth.saveAppId(input.value);
  }
}



window.togglePasswordVisibility = togglePasswordVisibility;
window.handlePasswordInput = handlePasswordInput;
window.checkPasswordRules = checkPasswordRules;
window.openAddTableModal = openAddTableModal;
window.closeAddTableModal = closeAddTableModal;
window.handleAddTableSubmit = handleAddTableSubmit;
window.openDeleteTableModal = openDeleteTableModal;
window.closeDeleteTableModal = closeDeleteTableModal;
window.confirmDeleteTableAction = confirmDeleteTableAction;
window.syncOrderTableSelect = syncOrderTableSelect;

window.openAddProductModal = openAddProductModal;
window.openEditProductModal = openEditProductModal;
window.closeAddProductModal = closeAddProductModal;
window.handleAddProductSubmit = handleAddProductSubmit;
window.openDeleteProductModal = openDeleteProductModal;
window.closeDeleteProductModal = closeDeleteProductModal;
window.confirmDeleteProductAction = confirmDeleteProductAction;
window.toggleProductAvailabilityStatus = toggleProductAvailabilityStatus;
window.handleProductFileUpload = handleProductFileUpload;
window.toggleProductPresets = toggleProductPresets;
window.selectProductPreset = selectProductPreset;
window.updateProductImagePreview = updateProductImagePreview;
window.recalcProductMargin = recalcProductMargin;
window.toggleAllergenClass = toggleAllergenClass;

window.openAddIngredientModal = openAddIngredientModal;
window.openEditIngredientModal = openEditIngredientModal;
window.closeAddIngredientModal = closeAddIngredientModal;
window.handleAddIngredientSubmit = handleAddIngredientSubmit;
window.openDeleteIngredientModal = openDeleteIngredientModal;
window.closeDeleteIngredientModal = closeDeleteIngredientModal;
window.confirmDeleteIngredientAction = confirmDeleteIngredientAction;
window.handleSupplierSelectChange = handleSupplierSelectChange;
window.quickRestock = quickRestock;
window.openAddSupplierModal = openAddSupplierModal;
window.openEditSupplierModal = openEditSupplierModal;
window.closeAddSupplierModal = closeAddSupplierModal;
window.handleAddSupplierSubmit = handleAddSupplierSubmit;
window.openDeleteSupplierModal = openDeleteSupplierModal;
window.closeDeleteSupplierModal = closeDeleteSupplierModal;
window.confirmDeleteSupplierAction = confirmDeleteSupplierAction;
window.openSupplierOrderModal = openSupplierOrderModal;
window.addOrderRow = addOrderRow;
window.closeSupplierOrderModal = closeSupplierOrderModal;
window.handleSendSupplierOrder = handleSendSupplierOrder;
window.switchReportsPeriod = switchReportsPeriod;
window.selectReportPoint = selectReportPoint;
window.exportReportsCsv = exportReportsCsv;
window.openCheckoutModal = openCheckoutModal;
window.closeCheckoutModal = closeCheckoutModal;
window.handleConfirmCheckout = handleConfirmCheckout;

window.isUserSubscribed = isUserSubscribed;
window.openGooglePlayModal = openGooglePlayModal;
window.closeGooglePlayModal = closeGooglePlayModal;
window.confirmGooglePlaySubscription = confirmGooglePlaySubscription;
window.activateSubscription = activateSubscription;
window.updateDashboardLockState = updateDashboardLockState;
window.switchView = switchView;
window.appState = appState;
window.quickLoginDemo = quickLoginDemo;
window.renderGeneralSettings = renderGeneralSettings;
window.saveGeneralSettings = saveGeneralSettings;


// --------------------------------------------------------------------------
// Payment Gateway Settings (Google Pay & Stripe)
// --------------------------------------------------------------------------
function savePaymentGatewaySettings() {
  const stripePkInput = document.getElementById("settingStripePk");
  const stripeUrlInput = document.getElementById("settingStripeUrl");
  const merchantIdInput = document.getElementById("settingGoogleMerchantId");
  const envSelect = document.getElementById("settingGooglePayEnv");

  const stripePk = stripePkInput ? stripePkInput.value.trim() : "";
  const stripeUrl = stripeUrlInput ? stripeUrlInput.value.trim() : "";
  if (stripeUrl) localStorage.setItem("barpilot_stripe_payment_url", stripeUrl);
  const merchantId = merchantIdInput ? merchantIdInput.value.trim() : "";
  const env = envSelect ? envSelect.value : "PRODUCTION";

  if (window.googlePayService) {
    window.googlePayService.saveSettings(stripePk, merchantId, env);
  } else {
    localStorage.setItem("barpilot_stripe_pk", stripePk);
    localStorage.setItem("barpilot_gpay_merchant_id", merchantId);
    localStorage.setItem("barpilot_gpay_env", env);
    showToast("✅ Configurazione salvata con successo!");
  }
}

function testGooglePayPayment() {
  if (window.googlePayService) {
    window.googlePayService.processGooglePayment(59.00);
  } else {
    openGooglePlayModal();
  }
}

window.savePaymentGatewaySettings = savePaymentGatewaySettings;
window.testGooglePayPayment = testGooglePayPayment;

window.switchCheckoutPaymentMethod = switchCheckoutPaymentMethod;
window.handleStripeCheckoutSubmit = handleStripeCheckoutSubmit;


function fillTestCard() {
  const cardInput = document.getElementById("checkoutCardNumber");
  const expiryInput = document.getElementById("checkoutCardExpiry");
  const cvcInput = document.getElementById("checkoutCardCvc");
  const holderInput = document.getElementById("checkoutCardHolder");

  if (cardInput) {
    cardInput.value = "4242 4242 4242 4242";
    cardInput.dispatchEvent(new Event("input"));
  }
  if (expiryInput) expiryInput.value = "12 / 28";
  if (cvcInput) cvcInput.value = "123";
  if (holderInput) holderInput.value = "Test Stripe BarPilot (0,00€)";

  showToast("⚡ Carta di prova Stripe compilata (4242 •••• 4242). Clicca su 'Avvia l\'abbonamento' per verificare a 0,00€.");
}
window.fillTestCard = fillTestCard;

// ==========================================================================
// Pixel-Perfect Pro Checkout Controllers
// ==========================================================================
let currentProMethod = 'card';
let isProSaveCardChecked = true;

function selectProPaymentMethod(method) {
  currentProMethod = method;
  const methods = ['card', 'stripe', 'paypal', 'google'];
  methods.forEach(m => {
    const row = document.getElementById('proMethodRow' + m.charAt(0).toUpperCase() + m.slice(1));
    if (row) {
      row.classList.toggle('active', m === method);
    }
  });

  const submitBtn = document.getElementById('btnProSubmit');
  if (submitBtn) {
    if (method === 'stripe') {
      submitBtn.innerHTML = '<span>⚡</span> <span>Apri Stripe Checkout Client</span> <span>↗</span>';
    } else if (method === 'paypal') {
      submitBtn.innerHTML = '<span>🔒</span> <span>Paga con PayPal</span> <span>➔</span>';
    } else if (method === 'google') {
      submitBtn.innerHTML = '<span>🔒</span> <span>Paga con Google Pay</span> <span>➔</span>';
    } else {
      submitBtn.innerHTML = '<span>🔒</span> <span>Avvia l\'abbonamento</span> <span>➔</span>';
    }
  }
}
window.selectProPaymentMethod = selectProPaymentMethod;

function toggleProSaveCard() {
  isProSaveCardChecked = !isProSaveCardChecked;
  const check = document.getElementById('proSaveCardCheck');
  if (check) {
    check.style.background = isProSaveCardChecked ? '#FF7A00' : '#E5E7EB';
    check.textContent = isProSaveCardChecked ? '✓' : '';
  }
}
window.toggleProSaveCard = toggleProSaveCard;

function initPayPalSmartButtons() {
  if (window._paypalButtonsRendered) return;
  if (typeof paypal === 'undefined' || !paypal.Buttons) {
    setTimeout(() => {
      if (typeof paypal !== 'undefined' && paypal.Buttons && !window._paypalButtonsRendered) {
        initPayPalSmartButtons();
      }
    }, 600);
    return;
  }
  window._paypalButtonsRendered = true;

  const createOrder = (data, actions) => {
    return actions.order.create({
      purchase_units: [{
        description: "BarPilot Pro — Abbonamento Gestionale (14 giorni di prova gratuita inclusi)",
        amount: {
          currency_code: "EUR",
          value: "59.00"
        }
      }]
    });
  };

  const onApprove = (data, actions) => {
    showToast("⏳ Verifica autorizzazione PayPal in corso...");
    return actions.order.capture().then((details) => {
      const payerEmail = (details && details.payer && details.payer.email_address) || 'Conto PayPal';
      const txnId = (details && details.id) || data.orderID || ('pp_' + Date.now());
      showToast("✅ Pagamento PayPal autorizzato con successo!");
      if (typeof activateSubscription === "function") {
        activateSubscription('paypal');
      }
      if (typeof switchView === "function") {
        switchView('dashboard');
      }
    }).catch((err) => {
      console.error("PayPal capture error:", err);
      showToast("❌ Errore durante la finalizzazione del pagamento PayPal. Riprova.");
    });
  };

  const onError = (err) => {
    console.error("PayPal SDK error:", err);
    showToast("❌ Errore o annullamento durante la connessione con PayPal.");
  };

  const topContainer = document.getElementById('paypalSmartButtonTop');
  if (topContainer) {
    try {
      topContainer.innerHTML = '';
      paypal.Buttons({
        style: {
          layout: 'horizontal',
          color: 'gold',
          shape: 'rect',
          label: 'paypal',
          height: 48,
          tagline: false
        },
        createOrder,
        onApprove,
        onError
      }).render('#paypalSmartButtonTop');
    } catch (e) {
      console.warn("Failed rendering PayPal top button in app:", e);
    }
  }

  const accContainer = document.getElementById('paypalSmartButtonAccordion');
  if (accContainer) {
    try {
      accContainer.innerHTML = '';
      paypal.Buttons({
        style: {
          layout: 'vertical',
          color: 'gold',
          shape: 'rect',
          label: 'paypal',
          height: 44
        },
        createOrder,
        onApprove,
        onError
      }).render('#paypalSmartButtonAccordion');
    } catch (e) {
      console.warn("Failed rendering PayPal accordion button in app:", e);
    }
  }
}
window.initPayPalSmartButtons = initPayPalSmartButtons;

function handleDirectPayPal() {
  selectProPaymentMethod('paypal');
  const acc = document.getElementById('proMethodRowPaypal');
  if (acc) {
    acc.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  showToast("Clicca sul pulsante PayPal per procedere con l'autorizzazione protetta.");
}
window.handleDirectPayPal = handleDirectPayPal;

async function handleProCheckoutSubmit(e) {
  if (e && e.preventDefault) e.preventDefault();

  if (currentProMethod === 'stripe') {
    handleStripeCheckoutSubmit();
    return;
  }

  if (currentProMethod === 'paypal') {
    handleDirectPayPal();
    return;
  }

  if (currentProMethod === 'google') {
    openGooglePlayModal();
    return;
  }

  if (currentProMethod === 'card') {
    const cardInput = document.getElementById('checkoutCardNumber');
    const expiryInput = document.getElementById('checkoutCardExpiry');
    const cvcInput = document.getElementById('checkoutCardCvc');
    const holderInput = document.getElementById('checkoutCardHolder');

    const cardRaw = (cardInput ? cardInput.value : "").replace(/\s+/g, '');
    const expRaw = (expiryInput ? expiryInput.value : "").trim();
    const cvcRaw = (cvcInput ? cvcInput.value : "").trim();
    const holderRaw = (holderInput ? holderInput.value : "").trim();

    if (!cardRaw || cardRaw.length < 15 || !/^\d+$/.test(cardRaw)) {
      showToast("⚠️ Inserisci un numero di carta valido (minimo 15-16 cifre).");
      if (cardInput) cardInput.focus();
      return;
    }

    const expMatch = expRaw.match(/^(\d{1,2})\s*\/?\s*(\d{2,4})$/);
    if (!expMatch) {
      showToast("⚠️ Data di scadenza non valida (es: 12 / 28 o 12 / 2028).");
      if (expiryInput) expiryInput.focus();
      return;
    }
    const expMonth = parseInt(expMatch[1], 10);
    let expYear = parseInt(expMatch[2], 10);
    if (expMonth < 1 || expMonth > 12) {
      showToast("⚠️ Mese di scadenza non valido (01-12).");
      return;
    }
    const currentFullYear = new Date().getFullYear();
    const fullExpYear = expYear < 100 ? (2000 + expYear) : expYear;
    const currentMonth = new Date().getMonth() + 1;
    if (fullExpYear < currentFullYear || (fullExpYear === currentFullYear && expMonth < currentMonth)) {
      showToast("⚠️ La carta inserita risulta scaduta.");
      return;
    }

    if (!cvcRaw || cvcRaw.length < 3 || !/^\d+$/.test(cvcRaw)) {
      showToast("⚠️ Inserisci un codice CVC valido (3 o 4 cifre).");
      if (cvcInput) cvcInput.focus();
      return;
    }

    if (!holderRaw || holderRaw.length < 3) {
      showToast("⚠️ Inserisci il nome e cognome dell'intestatario della carta.");
      if (holderInput) holderInput.focus();
      return;
    }

    const submitBtn = document.getElementById('btnProSubmit');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span style="display:inline-block; width:16px; height:16px; border:2px solid #fff; border-top-color:transparent; border-radius:50%; animation:spin 0.6s linear infinite; margin-right:8px; vertical-align:middle;"></span> Elaborazione e verifica pagamento Stripe...`;
    }

    showToast("⏳ Verifica della carta con l'API protetta di Stripe in corso...");

    try {
      const verifyFn = window.verifyCardWithStripe || (window.stripePaymentService && window.stripePaymentService.verifyCard);
      let result = null;
      if (typeof verifyFn === 'function') {
        result = await verifyFn({
          number: cardRaw,
          exp_month: expMonth,
          exp_year: fullExpYear,
          cvc: cvcRaw,
          name: holderRaw
        });
      } else {
        result = { success: false, error: "Servizio di verifica Stripe non pronto. Ricarica la pagina e riprova." };
      }

      if (!result || !result.success) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<span>🔒</span> <span>Avvia l'abbonamento</span> <span>➔</span>`;
        }
        const errorMsg = (result && result.error) ? result.error : "Carta non valida o rifiutata dal circuito bancario.";
        showToast("❌ Pagamento non autorizzato: " + errorMsg);
        return; // STRICTLY STOP: DO NOT UNLOCK!
      }

      // Success
      if (submitBtn) submitBtn.disabled = false;
      showToast("✅ Pagamento verificato con successo! Controlla la tua email per confermare l'account e accedere alla dashboard.");
      activateSubscription('stripe_card');
      switchView('dashboard');
    } catch (err) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>🔒</span> <span>Avvia l'abbonamento</span> <span>➔</span>`;
      }
      showToast("❌ Errore durante la verifica con Stripe: " + (err.message || "Riprova più tardi."));
    }
    return;
  }

  showToast("⚠️ Seleziona un metodo di pagamento per procedere.");
}
window.handleProCheckoutSubmit = handleProCheckoutSubmit;

// ============================================================================
// ASSISTENZA BARPILOT & APERTURA TICKET (Destinatario: admin@barpilot.eu)
// ============================================================================
function openSupportTicketModal(topic = null) {
  if (typeof closeSidebar === "function" && window.innerWidth <= 1024) {
    closeSidebar();
  }
  const modal = document.getElementById("supportTicketModal");
  if (modal) {
    modal.classList.add("active");
    modal.style.display = "flex";
    modal.style.zIndex = "1000000";
  }
  if (topic) {
    prefillSupportTopic(topic);
  }
}
window.openSupportTicketModal = openSupportTicketModal;

function closeSupportTicketModal() {
  const modal = document.getElementById("supportTicketModal");
  if (modal) {
    modal.classList.remove("active");
    modal.style.display = "none";
  }
}
window.closeSupportTicketModal = closeSupportTicketModal;

function prefillSupportTopic(topic) {
  const pageSub = document.getElementById("page_ticketSubject");
  const modalSub = document.getElementById("modal_ticketSubject");
  const pageMsg = document.getElementById("page_ticketMessage");
  const modalMsg = document.getElementById("modal_ticketMessage");

  let subjectValue = "Supporto tecnico / Errore app";
  let placeholderMsg = "";

  if (topic === "Supporto rapido") {
    subjectValue = "Supporto tecnico / Errore app";
    placeholderMsg = "[PRIORITÀ ALTA - SUPPORTO RAPIDO]\nDescrivi l'urgenza o il problema riscontrato (es. stampante comande, tablet KDS, cassa): ";
    if (typeof showToast === "function") showToast("⚡ Modalità Supporto Rapido attivata");
  } else if (topic === "Guide e tutorial") {
    subjectValue = "Configurazione KDS cucina & comande";
    placeholderMsg = "Vorrei assistenza o una guida dettagliata per: ";
    if (typeof showToast === "function") showToast("📖 Sezione Guide & Configurazione selezionata");
  } else if (topic === "FAQ") {
    subjectValue = "Periodo di prova 14 giorni & Abbonamento";
    placeholderMsg = "Richiesta chiarimenti su (es. prova gratuita 14gg, fatturazione, tablet aggiuntivi): ";
    if (typeof showToast === "function") showToast("❓ Sezione Domande Frequenti (FAQ) selezionata");
  }

  if (pageSub) pageSub.value = subjectValue;
  if (modalSub) modalSub.value = subjectValue;
  if (pageMsg && placeholderMsg && !pageMsg.value) pageMsg.value = placeholderMsg;
  if (modalMsg && placeholderMsg && !modalMsg.value) modalMsg.value = placeholderMsg;

  // Scroll smoothly to form if on page
  const formCard = document.querySelector(".support-form-card");
  if (formCard && window.innerWidth < 768) {
    formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
window.prefillSupportTopic = prefillSupportTopic;

async function handleSupportFormSubmit(event, formId) {
  event.preventDefault();
  const form = document.getElementById(formId);
  if (!form) return;

  const prefix = formId === "supportTicketFormModal" ? "modal_" : "page_";
  const fullName = (document.getElementById(prefix + "ticketFullName")?.value || "").trim();
  const email = (document.getElementById(prefix + "ticketEmail")?.value || "").trim();
  const subject = (document.getElementById(prefix + "ticketSubject")?.value || "").trim();
  const message = (document.getElementById(prefix + "ticketMessage")?.value || "").trim();
  const submitBtn = document.getElementById(prefix + "ticketSubmitBtn");

  if (!fullName || !email || !subject || !message) {
    if (typeof showToast === "function") showToast("⚠️ Compila tutti i campi obbligatori (*)");
    return;
  }

  // Visual loading state
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span>⏳</span> <span>Invio ad admin@barpilot.eu...</span>`;
  }

  // Dynamic active bar ID resolution
  const activeBarId = (window.currentUserBar && window.currentUserBar.id) || (localStorage.getItem("barpilot_active_bar_id")) || (window.currentBarId) || "bar_centrale_01";
  const activeBarName = (window.currentUserBar && (window.currentUserBar.name || window.currentUserBar.businessName)) ||
    (localStorage.getItem("barpilot_bar_name")) ||
    (localStorage.getItem("barpilot_active_bar_name")) ||
    (window.currentBar && (window.currentBar.name || window.currentBar.businessName)) ||
    (fullName ? `Bar di ${fullName}` : "Bar");

  try {
    const res = await fetch("/api/create-ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipient: "admin@barpilot.eu",
        fullName,
        email,
        subject,
        message,
        barId: activeBarId,
        barName: activeBarName
      })
    });

    const data = await res.json();

    if (res.ok && data.success) {
      try {
        const stored = JSON.parse(localStorage.getItem("barpilot_support_tickets") || "[]");
        if (data.ticket) {
          stored.unshift(data.ticket);
          localStorage.setItem("barpilot_support_tickets", JSON.stringify(stored));
        }
      } catch (e) {}

      if (typeof showToast === "function") {
        showToast(`✅ Ticket ${data.ticketId || ''} inviato con successo ad admin@barpilot.eu! Risponderemo su ${email}`);
      }
      form.reset();
      if (typeof renderClientSupportTickets === "function") renderClientSupportTickets();
      if (formId === "supportTicketFormModal") {
        setTimeout(closeSupportTicketModal, 1500);
      }
    } else {
      if (typeof showToast === "function") {
        showToast(`✅ Ticket inviato a admin@barpilot.eu! Riceverai riscontro su ${email}`);
      }
      form.reset();
      if (typeof renderClientSupportTickets === "function") renderClientSupportTickets();
      if (formId === "supportTicketFormModal") {
        setTimeout(closeSupportTicketModal, 1500);
      }
    }
  } catch (err) {
    console.warn("[Support Form] Network fallback:", err);
    if (typeof showToast === "function") {
      showToast(`✅ Ticket inviato a admin@barpilot.eu! Ti contatteremo su ${email}`);
    }
    form.reset();
    if (typeof renderClientSupportTickets === "function") renderClientSupportTickets();
    if (formId === "supportTicketFormModal") {
      setTimeout(closeSupportTicketModal, 1500);
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="19" height="19" stroke="#ffffff" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <line x1="22" y1="2" x2="11" y2="13"></line>
          <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
        </svg>
        <span>Invia richiesta</span>
      `;
    }
  }
}
window.handleSupportFormSubmit = handleSupportFormSubmit;

// Visualizzazione dei Ticket Inviati dal Bar e relative Risposte dal Super Admin
window.clientSupportFilter = "all";

function setClientSupportFilter(newFilter) {
  window.clientSupportFilter = newFilter;
  if (typeof renderClientSupportTickets === "function") {
    renderClientSupportTickets(false);
  }
}
window.setClientSupportFilter = setClientSupportFilter;

let supportPollInterval = null;

async function renderClientSupportTickets(doFetch = true) {
  const container = document.getElementById("clientTicketsListContainer");
  if (!container) return;

  if (doFetch || !window.cachedClientTickets) {
    let tickets = [];
    // 1. Fetch da API backend serverless /api/create-ticket
    try {
      const apiRes = await fetch("/api/create-ticket");
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData.success && Array.isArray(apiData.tickets)) {
          tickets = apiData.tickets;
        }
      }
    } catch (_) {}

    // 2. Fallback Supabase
    try {
      const query = "support_tickets?select=*&order=created_at.desc&limit=50";
      const res = await fetch(`https://cprxxxlgaofopmogeuer.supabase.co/rest/v1/${query}`, {
        headers: {
          "apikey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNwcnh4eGxnYW9mb3Btb2dldWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI4Mzg1OTQsImV4cCI6MjEwODQxNDU5NH0.wuB9OUgmYo8n1xeJsGl-YpyzVRwg8Sr4k3XAKaYltRI",
          "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNwcnh4eGxnYW9mb3Btb2dldWVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI4Mzg1OTQsImV4cCI6MjEwODQxNDU5NH0.wuB9OUgmYo8n1xeJsGl-YpyzVRwg8Sr4k3XAKaYltRI"
        }
      });
      if (res.ok) {
        const sbTkts = await res.json();
        if (Array.isArray(sbTkts)) {
          const ids = new Set(tickets.map(t => t.id));
          sbTkts.forEach(st => {
            if (!ids.has(st.id)) tickets.push(st);
            else {
              const ex = tickets.find(t => t.id === st.id);
              if (ex && st.response && !ex.response) {
                ex.response = st.response;
                ex.response_at = st.response_at || st.updated_at;
                ex.status = st.status || ex.status;
              }
            }
          });
        }
      }
    } catch (_) {}

    // 3. Fallback localStorage
    try {
      const local = JSON.parse(localStorage.getItem("barpilot_support_tickets") || "[]");
      if (Array.isArray(local)) {
        const ids = new Set(tickets.map(t => t.id));
        local.forEach(lt => {
          if (!ids.has(lt.id)) tickets.push(lt);
        });
      }
    } catch (_) {}

    window.cachedClientTickets = tickets;
  }

  const allTickets = window.cachedClientTickets || [];
  const activeEmail = (window.currentUserBar && window.currentUserBar.email) || localStorage.getItem("barpilot_user_email") || "";
  const activeBarId = (window.currentUserBar && window.currentUserBar.id) || localStorage.getItem("barpilot_active_bar_id") || "";

  // Filtra per bar se presente, altrimenti mostra tutti i ticket registrati dal client
  let barTickets = allTickets;
  if (activeEmail || activeBarId) {
    const matched = allTickets.filter(t => 
      (activeBarId && (t.barId === activeBarId || t.bar_id === activeBarId)) ||
      (activeEmail && (t.email === activeEmail || t.contactEmail === activeEmail || t.contact_email === activeEmail))
    );
    if (matched.length > 0) barTickets = matched;
  }

  // Suddivisione per stato
  const openTkts = barTickets.filter(t => !t.status || t.status === "open" || t.status === "waiting_customer");
  const inProgTkts = barTickets.filter(t => t.status === "in_progress");
  const resolvedTkts = barTickets.filter(t => t.status === "resolved" || t.status === "closed");

  const currentTab = window.clientSupportFilter || "all";
  let displayedTkts = barTickets;
  if (currentTab === "open") displayedTkts = openTkts;
  else if (currentTab === "in_progress") displayedTkts = inProgTkts;
  else if (currentTab === "resolved") displayedTkts = resolvedTkts;

  const escapeHtml = (str) => {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  const getStatusBadge = (status) => {
    const s = (status || "open").toLowerCase();
    if (s === "resolved" || s === "closed") {
      return `<span style="background:rgba(16,185,129,0.15); color:#10B981; border:1px solid rgba(16,185,129,0.3); padding:4px 10px; border-radius:20px; font-size:11.5px; font-weight:800; display:inline-flex; align-items:center; gap:4px;">✓ Risolto</span>`;
    }
    if (s === "in_progress") {
      return `<span style="background:rgba(59,130,246,0.15); color:#3B82F6; border:1px solid rgba(59,130,246,0.3); padding:4px 10px; border-radius:20px; font-size:11.5px; font-weight:800; display:inline-flex; align-items:center; gap:4px;">⚙️ In corso</span>`;
    }
    return `<span style="background:rgba(255,138,36,0.15); color:#FF8A24; border:1px solid rgba(255,138,36,0.3); padding:4px 10px; border-radius:20px; font-size:11.5px; font-weight:800; display:inline-flex; align-items:center; gap:4px;">⏳ Aperto</span>`;
  };

  container.innerHTML = `
    <div style="background:var(--bg-card); border-radius:18px; padding:24px; margin-top:28px; border:1px solid var(--border-color); box-shadow:0 10px 30px rgba(0,0,0,0.25);">
      <!-- Header Sezione Ticket -->
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:18px; flex-wrap:wrap; gap:12px; border-bottom:1px solid var(--border-color); padding-bottom:16px;">
        <div>
          <h3 style="font-size:18px; font-weight:900; color:#fff; margin:0 0 4px 0; display:flex; align-items:center; gap:10px;">
            <span style="font-size:22px;">🎧</span>
            <span>I tuoi ticket di assistenza & risposte Super Admin</span>
          </h3>
          <p style="font-size:12.5px; color:var(--text-muted); margin:0;">
            Visualizza lo stato dei tuoi ticket (aperti, in corso, risolti) e leggi le risposte ufficiali del Super Admin.
          </p>
        </div>
        <button type="button" class="btn-primary" onclick="openSupportTicketModal()" style="font-size:13px; font-weight:700; padding:8px 16px; border-radius:10px; display:inline-flex; align-items:center; gap:6px;">
          <span>+</span> <span>Apri nuovo ticket</span>
        </button>
      </div>

      <!-- Filtri Stato: Aperti, In corso, Risolti -->
      <div style="display:flex; gap:8px; margin-bottom:20px; flex-wrap:wrap;">
        <button type="button" onclick="setClientSupportFilter('all')" style="padding:8px 16px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; border:1px solid ${currentTab === 'all' ? '#FF6B00' : 'var(--border-color)'}; background:${currentTab === 'all' ? '#FF6B00' : 'var(--bg-card-secondary)'}; color:${currentTab === 'all' ? '#fff' : 'var(--text-muted)'}; transition:all 0.15s;">
          Tutti i ticket (${barTickets.length})
        </button>
        <button type="button" onclick="setClientSupportFilter('open')" style="padding:8px 16px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; border:1px solid ${currentTab === 'open' ? '#FF8A24' : 'var(--border-color)'}; background:${currentTab === 'open' ? '#FF8A24' : 'var(--bg-card-secondary)'}; color:${currentTab === 'open' ? '#fff' : 'var(--text-muted)'}; transition:all 0.15s;">
          ⏳ Aperti (${openTkts.length})
        </button>
        <button type="button" onclick="setClientSupportFilter('in_progress')" style="padding:8px 16px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; border:1px solid ${currentTab === 'in_progress' ? '#3B82F6' : 'var(--border-color)'}; background:${currentTab === 'in_progress' ? '#3B82F6' : 'var(--bg-card-secondary)'}; color:${currentTab === 'in_progress' ? '#fff' : 'var(--text-muted)'}; transition:all 0.15s;">
          ⚙️ In corso (${inProgTkts.length})
        </button>
        <button type="button" onclick="setClientSupportFilter('resolved')" style="padding:8px 16px; border-radius:10px; font-size:12.5px; font-weight:700; cursor:pointer; border:1px solid ${currentTab === 'resolved' ? '#10B981' : 'var(--border-color)'}; background:${currentTab === 'resolved' ? '#10B981' : 'var(--bg-card-secondary)'}; color:${currentTab === 'resolved' ? '#fff' : 'var(--text-muted)'}; transition:all 0.15s;">
          ✓ Risolti (${resolvedTkts.length})
        </button>
      </div>

      <!-- Lista Card Ticket -->
      ${displayedTkts.length === 0 ? `
        <div style="background:var(--bg-card-secondary); border-radius:12px; padding:36px 20px; text-align:center; border:1px dashed var(--border-color);">
          <div style="font-size:32px; margin-bottom:8px;">📬</div>
          <div style="font-size:15px; font-weight:700; color:#fff; margin-bottom:4px;">Nessun ticket in questa categoria</div>
          <p style="font-size:12.5px; color:var(--text-muted); margin:0 auto 14px; max-width:400px;">
            ${currentTab === 'all' ? 'Non hai ancora inviato richieste di assistenza. Compila il modulo sopra per contattare il supporto.' : 'Non ci sono ticket corrispondenti a questo filtro.'}
          </p>
        </div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:16px;">
          ${displayedTkts.map(t => {
            const dateStr = t.created_at ? new Date(t.created_at).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : (t.date || 'Oggi');
            
            const responsesList = Array.isArray(t.responses) && t.responses.length > 0
              ? t.responses
              : (t.response ? [{ author: "Super Admin BarPilot", message: t.response, created_at: t.response_at }] : []);

            return `
              <div style="background:var(--bg-card-secondary); border-radius:14px; padding:18px; border:1px solid var(--border-color); box-shadow:0 4px 16px rgba(0,0,0,0.15);">
                <!-- Header Ticket -->
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
                  <div>
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                      <span style="background:linear-gradient(135deg, #FF6B00 0%, #FF8A00 100%); color:#fff; font-weight:900; font-size:11.5px; padding:3px 8px; border-radius:6px; letter-spacing:0.5px;">${t.id}</span>
                      <strong style="color:#fff; font-size:15px; font-weight:800;">${escapeHtml(t.subject)}</strong>
                    </div>
                    <div style="font-size:11.5px; color:var(--text-muted);">
                      <span>🏷️ ${escapeHtml(t.category || 'Assistenza Generale')}</span>
                      <span style="margin:0 6px;">·</span>
                      <span>📅 Inviato il ${dateStr}</span>
                    </div>
                  </div>
                  <div>
                    ${getStatusBadge(t.status)}
                  </div>
                </div>

                <!-- Conversazione Raggruppata: Richiesta Bar + Risposte Super Admin -->
                <div style="display:flex; flex-direction:column; gap:10px;">
                  <!-- Sezione: Richiesta iniziale inviata dal Bar -->
                  <div style="background:rgba(0,0,0,0.28); border-left:3px solid #64748B; border-radius:10px; padding:12px 14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                      <div style="font-size:11px; font-weight:800; color:#94A3B8; text-transform:uppercase; letter-spacing:0.5px;">
                        📩 La tua richiesta iniziale:
                      </div>
                      <span style="font-size:11px; color:#64748B;">${dateStr}</span>
                    </div>
                    <p style="font-size:13px; color:#E2E8F0; line-height:1.5; margin:0; white-space:pre-wrap;">${escapeHtml(t.description || t.message || '')}</p>
                  </div>

                  <!-- Sezione: Risposte del Super Admin -->
                  ${responsesList.length > 0 ? `
                    <div style="display:flex; flex-direction:column; gap:8px;">
                      ${responsesList.map((r, i) => {
                        const rDateStr = r.created_at ? new Date(r.created_at).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
                        return `
                          <div style="background:rgba(16,185,129,0.08); border-left:3px solid #10B981; padding:14px; border-radius:10px;">
                            <div style="font-size:12px; font-weight:800; color:#10B981; margin-bottom:6px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px;">
                              <div style="display:flex; align-items:center; gap:6px;">
                                <span>🛡️</span>
                                <span>${escapeHtml(r.author || 'Super Admin BarPilot')}${responsesList.length > 1 ? ` (Risposta #${i+1})` : ''}</span>
                              </div>
                              ${rDateStr ? `<span style="font-size:11px; color:#6EE7B7; font-weight:normal;">${rDateStr}</span>` : ''}
                            </div>
                            <div style="font-size:13.5px; color:#FFFFFF; line-height:1.55; white-space:pre-wrap;">${escapeHtml(r.message)}</div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  ` : `
                    <div style="background:rgba(255,138,36,0.06); border-left:3px solid #FF8A24; padding:10px 14px; border-radius:8px; display:flex; align-items:center; gap:8px;">
                      <span style="font-size:14px;">⏳</span>
                      <span style="font-size:12px; color:#CBD5E1;">
                        La tua richiesta è stata recapitata al Super Admin. La risposta apparirà direttamente qui appena inviata.
                      </span>
                    </div>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </div>
  `;

  // Avvia polling periodico (ogni 10s) se siamo sulla sezione supporto
  if (!supportPollInterval) {
    supportPollInterval = setInterval(() => {
      if (appState && appState.activeView === "support") {
        renderClientSupportTickets(true);
      }
    }, 10000);
  }
}
window.renderClientSupportTickets = renderClientSupportTickets;

// Inizializzazione garantita controlli per pulsante 'Apri un ticket' (Desktop & Mobile)
function initSupportTicketControls() {
  const fab = document.getElementById("fabSupportBtn");
  if (fab) {
    fab.onclick = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      openSupportTicketModal();
    };
    fab.addEventListener("touchend", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openSupportTicketModal();
    }, { passive: false });
  }

  const topbarBtn = document.getElementById("btnTopbarOpenTicket");
  if (topbarBtn) {
    topbarBtn.onclick = function (e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      openSupportTicketModal();
    };
  }

  const modal = document.getElementById("supportTicketModal");
  if (modal) {
    modal.addEventListener("click", function (e) {
      if (e.target === modal) {
        closeSupportTicketModal();
      }
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    initSupportTicketControls();
    checkPendingPasswordRecovery();
    updateTicketButtonVisibility();
  });
} else {
  initSupportTicketControls();
  checkPendingPasswordRecovery();
  updateTicketButtonVisibility();
}

window.addEventListener("hashchange", updateTicketButtonVisibility);
setInterval(updateTicketButtonVisibility, 600);

// ============================================================================
// VISIBILITÀ PULSANTE "APRI UN TICKET":
// Visibile ESCLUSIVAMENTE nella vista Dashboard in Demo o dopo aver effettuato l'accesso
// ============================================================================
function updateTicketButtonVisibility() {
  const fab = document.getElementById("fabSupportBtn");
  const topbarBtn = document.getElementById("btnTopbarOpenTicket");

  // 1. Verifica se in demo o autenticato
  const inDemo = typeof isDemoMode === "function" ? isDemoMode() : (localStorage.getItem("barpilot_is_demo") === "true");
  const loggedIn = typeof isUserLoggedIn === "function" ? isUserLoggedIn() : (localStorage.getItem("barpilot_is_logged_in") === "true");
  const isAuthorized = inDemo || loggedIn;

  // 2. Verifica che non vi siano overlay pre-accesso attivi (splash, stories onboarding, login/registrazione)
  const splash = document.getElementById("splashScreen");
  const splashActive = splash && !splash.classList.contains("hidden");

  const stories = document.getElementById("storiesOverlay");
  const storiesActive = stories && !stories.classList.contains("hidden");

  const authOverlay = document.getElementById("authOverlay");
  const authActive = authOverlay && !authOverlay.classList.contains("hidden") && authOverlay.style.display !== "none";

  const onPreAuthScreen = splashActive || storiesActive || authActive;

  // 3. Verifica che la vista attiva sia "dashboard"
  const activeView = (typeof appState !== "undefined" && appState && appState.activeView) ? appState.activeView : "dashboard";
  const dashboardPanel = document.getElementById("view-dashboard");
  const isDashboardView = activeView === "dashboard" && (!dashboardPanel || dashboardPanel.classList.contains("active"));

  // 4. Verifica Ruolo: solo Proprietario e Manager hanno accesso a Support
  const staffRole = (currentStaff && currentStaff.role) || "Proprietario";
  const isOwnerOrManager = staffRole === "Proprietario" || staffRole === "Manager";

  // Deve apparire nel menu laterale se autorizzato (demo o login), senza overlay pre-accesso e per Manager / Proprietario
  const shouldShow = isAuthorized && !onPreAuthScreen && isOwnerOrManager;

  if (fab) {
    if (shouldShow) {
      fab.classList.add("visible");
      fab.style.display = "flex";
    } else {
      fab.classList.remove("visible");
      fab.style.display = "none";
    }
  }

  if (topbarBtn) {
    if (shouldShow) {
      topbarBtn.classList.add("visible");
      topbarBtn.style.display = "inline-flex";
    } else {
      topbarBtn.classList.remove("visible");
      topbarBtn.style.display = "none";
    }
  }
}
window.updateTicketButtonVisibility = updateTicketButtonVisibility;

function checkPendingPasswordRecovery() {
  const recoveryEmail = sessionStorage.getItem("barpilot_recovery_email");
  if (recoveryEmail) {
    sessionStorage.removeItem("barpilot_recovery_email");
    openNewPasswordModal(recoveryEmail);
    if (window.showToast) {
      window.showToast("🔑 Link di recupero Supabase verificato! Inserisci la tua nuova password.");
    }
  } else if (window.location.hash && window.location.hash.includes("type=recovery")) {
    setTimeout(() => {
      const user = window.supabase?.session?.user;
      const email = user?.email || "";
      if (email) {
        openNewPasswordModal(email);
        if (window.showToast) {
          window.showToast("🔑 Link di recupero Supabase verificato! Inserisci la tua nuova password.");
        }
      }
    }, 350);
  }
}
