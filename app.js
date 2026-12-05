// Jugnu web app: screens, saving and sign-in. Logic lives in logic.js, foods and quotes in data.js.
(function () {
  "use strict";
  const J = window.Jugnu;
  const { Fmt } = J;
  const CFG = window.JUGNU_CONFIG || {};
  const sb = CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase
    ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
    : null;

  const app = document.getElementById("app");
  const sheetRoot = document.getElementById("sheet-root");
  let user = null;     // { id, email }
  let S = null;        // everything this person has saved
  const ui = { tab: "home", logOffset: 0, sheet: null, authMode: "signin", authMsg: "", authErr: "", recovery: false, sync: "saved", suggestion: null,
    focusLen: 45, focusLabel: "Study", focusResult: null, lbOffset: 0, lbDay: null };

  // ---------- Small helpers ----------
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const now = () => new Date();
  const $ = (sel, root) => (root || document).querySelector(sel);
  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="2"/><path d="m7 21 3-6 3 2 1 4M10 15l1-5 4 2 3-1M11 10 8 11l-2 3"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg>',
    focus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2.5 14 10l7.5 2-7.5 2-2 7.5-2-7.5-7.5-2 7.5-2z"/></svg>',
    lookback: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  };
  const star = (cls) => '<span class="star ' + (cls || "") + '" aria-hidden="true"></span>';
  function toast(text) {
    const t = $("#toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // ---------- Sky ----------
  function applySky() {
    const s = J.sky(now());
    const r = document.documentElement.style;
    r.setProperty("--top", s.top); r.setProperty("--middle", s.middle); r.setProperty("--bottom", s.bottom);
    r.setProperty("--ink", s.ink); r.setProperty("--muted", s.muted); r.setProperty("--surface", s.surface);
    r.setProperty("--line", s.line); r.setProperty("--accent", s.accent); r.setProperty("--on-accent", s.onAccent);
    document.documentElement.style.colorScheme = s.dark ? "dark" : "light";
    // Ripples start where the sun (or the moon) is: left at dawn, high at noon, right at dusk.
    const d = now(), m = d.getHours() * 60 + d.getMinutes();
    const dayT = Math.min(1, Math.max(0, (m - 330) / (1110 - 330)));
    const nightT = Math.min(1, ((m - 1110 + 1440) % 1440) / (1440 - (1110 - 330)));
    const t = m >= 330 && m < 1110 ? dayT : nightT;
    r.setProperty("--sun-x", (12 + 76 * t).toFixed(1) + "%");
    r.setProperty("--sun-y", (24 - 14 * Math.sin(Math.PI * t)).toFixed(1) + "%");
    r.setProperty("--ripple", s.dark ? "rgba(169,188,224,.16)" : "rgba(255,255,255,.55)");
    r.setProperty("--glow", s.dark ? "rgba(243,210,122,.10)" : "rgba(255,255,255,.45)");
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", s.top);
    return s;
  }

  // ---------- State ----------
  function defaultRoutine() {
    return {
      usualWake: "08:00",
      work: { on: true, start: "10:30", end: "18:30", days: [1, 2, 3, 4, 5] },
      walk: { on: true, start: "19:30", end: "20:30" },
      workoutMinutes: 45, napMinutes: 45, studyMinutes: 90, dinnerMinutes: 45, checkIn: "23:30",
      workoutPlanStart: J.dayKey(new Date(J.nextMonday(now()).getTime() + 12 * 3600000)), homeWorkoutDays: 14, gym: true,
    };
  }
  function freshState() {
    return { version: 2, profile: null, routine: defaultRoutine(), plans: {}, foodLog: [], weights: [], workoutChecks: {},
      focus: [], focusRun: null, checkins: {}, notes: [], music: { loved: [], skipped: {} }, starredQuotes: [], updatedAt: 0 };
  }
  const localKey = () => "jugnu:" + (user ? user.id : "local");
  function readLocal() {
    try { const raw = localStorage.getItem(localKey()); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeLocal() {
    try { localStorage.setItem(localKey(), JSON.stringify(S)); } catch (e) { /* storage full or blocked: the cloud copy still saves */ }
  }
  function normalise(state) {
    const base = freshState();
    const s = Object.assign(base, state || {});
    s.routine = Object.assign(defaultRoutine(), s.routine || {});
    s.plans = s.plans || {}; s.foodLog = s.foodLog || []; s.weights = s.weights || []; s.workoutChecks = s.workoutChecks || {};
    s.focus = s.focus || []; s.checkins = s.checkins || {}; s.notes = s.notes || []; s.starredQuotes = s.starredQuotes || [];
    s.music = Object.assign({ loved: [], skipped: {} }, s.music || {});
    if (s.focusRun === undefined) s.focusRun = null;
    // Older plans called the bedtime block "Wind down".
    Object.values(s.plans).forEach((p) => (p.blocks || []).forEach((b) => { if (b.kind === "checkIn" && b.title === "Wind down") { b.title = "Check-in"; b.note = "Before bed · two minutes"; } }));
    return s;
  }
  let pushTimer = null;
  function save() {
    S.updatedAt = Date.now();
    writeLocal();
    if (sb && user && user.id !== "local") {
      ui.sync = "saving";
      clearTimeout(pushTimer);
      pushTimer = setTimeout(push, 1200);
    }
  }
  async function push() {
    if (!sb || !user) return;
    const { error } = await sb.from("jugnu_state").upsert({ user_id: user.id, data: S, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    ui.sync = error ? "offline" : "saved";
    if (error) console.warn("Jugnu sync:", error.message);
    if (ui.tab === "me" && !ui.sheet) render();
  }
  window.addEventListener("online", () => { if (ui.sync === "offline") push(); });

  async function loadState() {
    const local = readLocal();
    let remote = null;
    if (sb && user && user.id !== "local") {
      const { data, error } = await sb.from("jugnu_state").select("data").eq("user_id", user.id).maybeSingle();
      if (error) { ui.sync = "offline"; console.warn("Jugnu load:", error.message); }
      else remote = data ? data.data : null;
    }
    if (remote && (!local || (remote.updatedAt || 0) >= (local.updatedAt || 0))) {
      S = normalise(remote);
      writeLocal();
    } else {
      S = normalise(local);
      if (local && sb && user && user.id !== "local") push();
    }
  }

  // ---------- Derived data ----------
  const currentWeight = () => (S.weights.length ? S.weights[S.weights.length - 1].kg : S.profile.startKg);
  const startWeight = () => (S.weights.length ? S.weights[0].kg : S.profile.startKg);
  const calorieTarget = (date) => J.calorieTarget(S.profile, currentWeight(), date || now());
  const proteinTarget = () => J.proteinTarget(S.profile, currentWeight());
  const planFor = (date) => S.plans[J.dayKey(date)] || null;
  const foodOn = (date, slot) => {
    const key = J.dayKey(date);
    return S.foodLog.filter((e) => e.dayKey === key && (!slot || e.slot === slot)).sort((a, b) => new Date(a.time) - new Date(b.time));
  };
  const totalsOn = (date) => foodOn(date).reduce((s, e) => ({ kcal: s.kcal + e.kcal, protein: s.protein + e.protein }), { kcal: 0, protein: 0 });
  const isLogged = (slot, date) => foodOn(date, slot).length > 0;
  const plannedFor = (slot, date) => J.plannedItems(slot, date, calorieTarget(date));
  /** A moment on that day that is safe from the 4 AM turnover. */
  const midday = (date) => new Date(J.dayStart(date).getTime() + 12 * 3600000);

  // ---------- Actions ----------
  function logPlanned(slot, date, time) {
    const key = J.dayKey(date);
    for (const { food, amount } of plannedFor(slot, date)) {
      S.foodLog.push({ id: J.newID(), dayKey: key, slot, time: new Date(time || now()).toISOString(), foodId: food.id, name: food.name,
        amount, unit: food.unit, kcal: food.kcal * amount, protein: food.protein * amount, fromPlan: true });
    }
    save();
    toast("Logged your " + J.SLOT[slot].name.toLowerCase());
  }
  function setBlock(date, id, change) {
    const plan = planFor(date);
    if (!plan) return;
    const b = plan.blocks.find((x) => x.id === id);
    if (!b) return;
    change(b, plan);
    plan.blocks.sort((a, c) => new Date(a.start) - new Date(c.start));
    save();
  }
  function finishWorkout(date) {
    const plan = planFor(date);
    if (plan) plan.blocks.forEach((b) => { if (b.kind === "workout") b.status = "done"; });
    save();
    toast("Workout done. Star earned ✦");
  }

  // ---------- Rendering ----------
  function render() {
    applySky();
    if (!user) { app.innerHTML = authView(); return; }
    if (ui.recovery) { app.innerHTML = recoveryView(); return; }
    if (!S.profile) { app.innerHTML = setupView(); return; }
    let body = "";
    if (ui.tab === "home") body = homeView();
    else if (ui.tab === "focus") body = focusView();
    else if (ui.tab === "log") body = logView();
    else if (ui.tab === "lookback") body = lookbackView();
    else if (ui.tab === "move") body = moveView();
    else body = meView();
    app.innerHTML = '<main class="screen">' + body + "</main>" + tabBar();
    if (ui.tab === "focus") startNebula(); else stopNebula();
  }

  function tabBar() {
    const t = (id, label) => '<button class="tab' + (ui.tab === id ? " on" : "") + '" data-act="tab" data-tab="' + id + '">' + ICONS[id] + "<span>" + label + '</span><i class="pip"></i></button>';
    return '<nav class="tabbar"><div class="in">' + t("home", "Home") + t("focus", "Focus") +
      '<div style="flex:1"><button class="plus" data-act="quick" aria-label="Quick add">' + ICONS.plus + "</button></div>" +
      t("log", "Log") + t("lookback", "Look back") + "</div></nav>";
  }

  // ----- Sign in -----
  function authView() {
    const up = ui.authMode === "signup";
    return '<div class="auth">' +
      '<img src="icon-192.png" alt="" width="64" height="64" style="border-radius:16px">' +
      '<div class="serif s-56">Jugnu</div>' +
      '<div class="serif s-25 muted">A day planner that twinkles: your day, your meals and your moves, kindly.</div>' +
      '<div class="seg"><button class="' + (up ? "" : "on") + '" data-act="auth-mode" data-mode="signin">Sign in</button>' +
      '<button class="' + (up ? "on" : "") + '" data-act="auth-mode" data-mode="signup">Create account</button></div>' +
      '<form class="stack" data-form="auth">' +
      '<label class="field">Email<input class="input" type="email" name="email" autocomplete="email" required></label>' +
      '<label class="field">Password<input class="input" type="password" name="password" minlength="6" autocomplete="' + (up ? "new-password" : "current-password") + '" required></label>' +
      (ui.authErr ? '<div class="error">' + esc(ui.authErr) + "</div>" : "") +
      (ui.authMsg ? '<div class="notice">' + esc(ui.authMsg) + "</div>" : "") +
      '<button class="pill" type="submit">' + (up ? "Create my account" : "Sign in") + "</button></form>" +
      (up ? '<div class="small muted">At least 6 characters. Your plans and logs are private to your account.</div>'
          : '<button class="link" data-act="forgot">Forgot password?</button>') +
      "</div>";
  }
  function recoveryView() {
    return '<div class="auth"><div class="serif s-46">Set a new password</div>' +
      '<form class="stack" data-form="recovery"><label class="field">New password<input class="input" type="password" name="password" minlength="6" autocomplete="new-password" required></label>' +
      (ui.authErr ? '<div class="error">' + esc(ui.authErr) + "</div>" : "") +
      '<button class="pill" type="submit">Save password</button></form></div>';
  }

  // ----- First-time setup and settings share one form -----
  function timeInput(name, value) { return '<input class="input" type="time" name="' + name + '" value="' + esc(value) + '">'; }
  function seg(name, value, options) {
    return '<div class="seg" data-seg="' + name + '">' + options.map(([v, l]) =>
      '<button type="button" class="' + (String(v) === String(value) ? "on" : "") + '" data-act="seg" data-name="' + name + '" data-value="' + esc(v) + '">' + esc(l) + "</button>").join("") +
      '</div><input type="hidden" name="' + name + '" value="' + esc(value) + '">';
  }
  function toggleRow(name, label, on) {
    return '<div class="row between"><span>' + esc(label) + '</span><label class="toggle"><input type="checkbox" name="' + name + '" data-act="toggle-section" data-section="' + name + '"' + (on ? " checked" : "") + "><span></span></label></div>";
  }
  function select(name, value, options) {
    return '<select class="input" name="' + name + '">' + options.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(value) ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select>";
  }
  function profileForm(isSetup) {
    const p = S.profile || { name: "", birthYear: "", sex: "female", heightCm: 167.6, startKg: "", goalKg: "", goalDate: J.dayKey(J.addDays(now(), 182)), activity: "active" };
    const r = S.routine;
    const totalIn = Math.round((p.heightCm || 167.6) / 2.54);
    const ft = Math.floor(totalIn / 12), inch = totalIn % 12;
    const lose = isSetup ? true : !!p.goalKg;
    const dayBtns = ["S", "M", "T", "W", "T", "F", "S"].map((l, i) =>
      '<button type="button" class="' + (r.work.days.includes(i) ? "on" : "") + '" data-act="day" data-day="' + i + '" aria-label="' + J.WEEKDAYS[i] + '">' + l + "</button>").join("");
    return '<form class="stack" data-form="profile" style="gap:16px">' +
      '<div class="card stack"><div class="caps">You</div>' +
      '<label class="field">Name<input class="input" name="name" value="' + esc(p.name) + '" placeholder="What should Jugnu call you?" required></label>' +
      '<div class="row"><label class="field grow">Year you were born<input class="input" name="birthYear" type="number" inputmode="numeric" min="1930" max="2015" value="' + esc(p.birthYear) + '" required></label></div>' +
      seg("sex", p.sex, [["female", "Female"], ["male", "Male"]]) +
      '<div class="row"><label class="field grow">Height (feet)' + select("ft", ft, [[4, "4 ft"], [5, "5 ft"], [6, "6 ft"], [7, "7 ft"]]) + '</label><label class="field grow">Inches' +
      select("in", inch, Array.from({ length: 12 }, (_, i) => [i, i + " in"])) + "</label></div>" +
      '<label class="field">Weight now (kg)<input class="input" name="startKg" type="number" inputmode="decimal" step="0.1" min="30" max="250" value="' + esc(isSetup ? p.startKg : currentWeight()) + '" required></label>' +
      "</div>" +

      '<div class="card stack"><div class="caps">Goal</div>' +
      seg("goal", lose ? "lose" : "keep", [["lose", "Lose weight"], ["keep", "Stay as I am"]]) +
      '<div data-section-body="goal" class="stack ' + (lose ? "" : "hidden") + '"><div class="row">' +
      '<label class="field grow">Goal weight (kg)<input class="input" name="goalKg" type="number" inputmode="decimal" step="0.5" min="30" max="250" value="' + esc(p.goalKg || "") + '"></label>' +
      '<label class="field grow">By<input class="input" name="goalDate" type="date" value="' + esc(p.goalDate || "") + '"></label></div></div>' +
      '<div class="caps" style="margin-top:6px">How active is your day?</div>' +
      seg("activity", p.activity, [["sitting", "Mostly sitting"], ["light", "Daily walk"], ["active", "Workouts too"]]) +
      "</div>" +

      '<div class="card stack"><div class="caps">Your day</div>' +
      '<label class="field">I usually wake up at' + timeInput("usualWake", r.usualWake) + "</label>" +
      toggleRow("workOn", "Fixed work hours", r.work.on) +
      '<div data-section-body="workOn" class="stack ' + (r.work.on ? "" : "hidden") + '"><div class="row">' +
      '<label class="field grow">From' + timeInput("workStart", r.work.start) + '</label><label class="field grow">To' + timeInput("workEnd", r.work.end) + "</label></div>" +
      '<div class="days">' + dayBtns + '</div><input type="hidden" name="workDays" value="' + r.work.days.join(",") + '"></div>' +
      toggleRow("walkOn", "A daily walk", r.walk.on) +
      '<div data-section-body="walkOn" class="row ' + (r.walk.on ? "" : "hidden") + '">' +
      '<label class="field grow">From' + timeInput("walkStart", r.walk.start) + '</label><label class="field grow">To' + timeInput("walkEnd", r.walk.end) + "</label></div>" +
      '<div class="row"><label class="field grow">Nap' + select("napMinutes", r.napMinutes, [[0, "No nap"], [20, "20 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"]]) + "</label>" +
      '<label class="field grow">Study or reading' + select("studyMinutes", r.studyMinutes, [[0, "None"], [30, "30 min"], [60, "1 hour"], [90, "1½ hours"], [120, "2 hours"], [180, "3 hours"]]) + "</label></div>" +
      '<label class="field">Wind down before bed at' + timeInput("checkIn", r.checkIn) + "</label>" +
      "</div>" +

      '<div class="card stack"><div class="caps">Morning workouts</div>' +
      seg("gym", r.gym ? "yes" : "no", [["yes", "Home, then gym"], ["no", "Home only"]]) +
      '<div class="row"><label class="field grow">Starts on<input class="input" type="date" name="workoutPlanStart" value="' + esc(r.workoutPlanStart) + '"></label>' +
      '<label class="field grow">Length' + select("workoutMinutes", r.workoutMinutes, [[30, "30 min"], [45, "45 min"], [60, "1 hour"]]) + "</label></div>" +
      '<div class="small muted">Gentle on the knees: no jumping, deep squats or lunges. Thursdays and Sundays are rest days.</div>' +
      "</div>" +
      (ui.formErr ? '<div class="error">' + esc(ui.formErr) + "</div>" : "") +
      '<button class="pill" type="submit">' + (isSetup ? "Start using Jugnu" : "Save changes") + "</button></form>";
  }
  function setupView() {
    return '<main class="screen"><div class="stack tight"><div class="caps">Welcome to Jugnu</div>' +
      '<div class="serif s-46">Let\'s set up your day.</div>' +
      '<div class="muted small">Two minutes. Jugnu uses this to suggest your day and work out how much to eat. You can change all of it later.</div></div>' +
      profileForm(true) + "</main>";
  }
  function readProfileForm(form) {
    const f = new FormData(form);
    const g = (k) => (f.get(k) == null ? "" : String(f.get(k)).trim());
    const name = g("name");
    const birthYear = parseInt(g("birthYear"), 10);
    const startKg = parseFloat(g("startKg"));
    const lose = g("goal") === "lose";
    const goalKg = lose ? parseFloat(g("goalKg")) : null;
    if (!name) return "Please add your name.";
    if (!(birthYear > 1920 && birthYear < 2020)) return "Please check the year you were born.";
    if (!(startKg >= 30 && startKg <= 250)) return "Please check your weight.";
    if (lose && !(goalKg >= 30 && goalKg < startKg)) return "Your goal weight should be less than your weight now.";
    const heightCm = Math.round((parseInt(g("ft"), 10) * 12 + parseInt(g("in"), 10)) * 2.54 * 10) / 10;
    const profile = Object.assign({}, S.profile || {}, {
      name, birthYear, sex: g("sex") || "female", heightCm, activity: g("activity") || "light",
      goalKg: lose ? goalKg : null, goalDate: lose ? (g("goalDate") || J.dayKey(J.addDays(now(), 182))) : null,
    });
    if (!S.profile) profile.startKg = startKg;
    const routine = Object.assign({}, S.routine, {
      usualWake: g("usualWake") || "08:00",
      work: { on: !!f.get("workOn"), start: g("workStart") || "10:30", end: g("workEnd") || "18:30", days: g("workDays").split(",").filter((x) => x !== "").map(Number) },
      walk: { on: !!f.get("walkOn"), start: g("walkStart") || "19:30", end: g("walkEnd") || "20:30" },
      napMinutes: +g("napMinutes"), studyMinutes: +g("studyMinutes"), checkIn: g("checkIn") || "23:30",
      gym: g("gym") !== "no", workoutPlanStart: g("workoutPlanStart") || S.routine.workoutPlanStart, workoutMinutes: +g("workoutMinutes") || 45,
    });
    return { profile, routine, startKg };
  }

  // ----- Home -----
  function greetingWord() {
    const h = now().getHours();
    return h >= 4 && h < 12 ? "Good morning," : h < 17 && h >= 12 ? "Good afternoon," : h >= 17 && h < 21 ? "Good evening," : "Good night,";
  }
  function homeView() {
    const n = now(), sky = J.sky(n), plan = planFor(n);
    let html = '<div class="row between"><div class="caps">' + esc(Fmt.header(n)) + " · " + sky.phaseName + "</div>" +
      '<button class="avatar" data-act="tab" data-tab="me" aria-label="Settings">' + esc(initials()) + "</button></div>" +
      '<div><div class="serif s-42">' + greetingWord() + '</div><div class="row" style="align-items:flex-start;gap:8px"><span class="script" style="font-size:50px">' + esc(S.profile.name) + "</span>" +
      '<span style="color:var(--accent);margin-top:10px">' + star() + "</span></div></div>";
    const evening = n.getHours() >= 21 || n.getHours() < 4;
    if (plan && plan.accepted) {
      html += rightNowCard(plan, n) + (evening ? checkinCard(n) : "") + workoutCard(n) + mealsCard(n) + musicCard(n) +
        '<div class="card stack" style="gap:14px">' + weekStars(n) + '<div class="hr"></div>' + quoteBlock(n) + "</div>" + todayList(plan, n);
    } else {
      html += planMyDayCard(n) + (evening ? checkinCard(n) : "") + mealsCard(n) + musicCard(n) + '<div class="card">' + quoteBlock(n) + "</div>";
    }
    return html;
  }
  function initials() {
    const parts = S.profile.name.trim().split(/\s+/);
    return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : S.profile.name.slice(0, 2);
  }
  function defaultWake(n) {
    const usual = J.at(J.dayStart(n), S.routine.usualWake);
    return n < usual ? J.roundUp(new Date(n.getTime() - 5 * 60000), 5) : usual;
  }
  function planMyDayCard(n) {
    const key = J.dayKey(n);
    if (!ui.suggestion || ui.suggestion.key !== key) {
      const woke = defaultWake(n);
      ui.suggestion = { key, wokeAt: woke.toISOString(), blocks: J.suggestDay(n, woke, S.routine) };
    }
    const sgn = ui.suggestion;
    const rows = sgn.blocks.map((b) =>
      '<div class="plan-row ' + (b.isFixed ? "" : "suggested") + '"><span class="time">' + Fmt.range(b.start, b.end) + '</span><span class="grow">' + esc(b.title) +
      (b.note ? '<div class="tiny muted">' + esc(b.note) + "</div>" : "") + "</span>" + (b.isFixed ? '<span class="muted">' + ICONS.lock + "</span>" : "") + "</div>").join("");
    return '<div class="card stack" style="gap:14px"><div class="caps ink">Plan my day</div>' +
      '<div class="row between base"><div><div class="caps">You woke up at</div><div class="serif s-52">' + Fmt.short(sgn.wokeAt) + "</div></div>" +
      '<label class="link" style="position:relative">Change<input type="time" data-act="wake" value="' + J.hmText(new Date(sgn.wokeAt).getHours() * 60 + new Date(sgn.wokeAt).getMinutes()) + '" style="position:absolute;inset:0;opacity:0"></label></div>' +
      '<div class="stack" style="gap:7px">' + rows + "</div>" +
      '<div class="tiny muted">Dotted blocks are suggestions; the locked ones are fixed.</div>' +
      '<button class="pill" data-act="start-day">Start my day</button></div>';
  }
  function rightNowCard(plan, n) {
    const live = (b) => b.status !== "skipped" && b.status !== "done";
    const cur = plan.blocks.find((b) => live(b) && new Date(b.start) <= n && n < new Date(b.end));
    const next = plan.blocks.find((b) => live(b) && new Date(b.start) > n);
    if (cur) {
      const total = new Date(cur.end) - new Date(cur.start), done = n - new Date(cur.start);
      return '<div class="card stack"><div class="caps">Right now</div><div class="row between base"><div class="serif s-46">' + esc(cur.title) + "</div>" +
        '<div class="small muted">until ' + Fmt.time(cur.end) + "</div></div>" + bar(done / total) +
        '<div class="row between"><div class="row"><span class="small muted">' + Fmt.duration(Math.max(1, J.minutesBetween(n, cur.end))) + " left</span>" +
        (cur.kind === "workout" ? '<button class="link" data-act="tab" data-tab="move">See the moves</button>' : "") + "</div>" +
        '<button class="pill sm" style="width:auto" data-act="block-done" data-id="' + cur.id + '">' + star("sm") + " Done</button></div></div>";
    }
    if (next) {
      return '<div class="card stack"><div class="caps">Up next</div><div class="serif s-46">' + esc(next.title) + "</div>" +
        '<div class="small muted">at ' + Fmt.time(next.start) + " · in " + Fmt.duration(Math.max(1, J.minutesBetween(n, next.start))) + "</div></div>";
    }
    const stars = plan.blocks.filter((b) => b.status === "done").length;
    return '<div class="card stack"><div class="caps">That\'s the day</div><div class="serif s-46">Rest now.</div><div class="small muted">' + stars + " stars today.</div></div>";
  }
  function bar(p) { return '<div class="bar"><i style="width:' + Math.max(0, Math.min(1, p)) * 100 + '%"></i></div>'; }
  function mealsCard(n) {
    const t = totalsOn(n), target = calorieTarget(n);
    const current = J.slotAt(n);
    const order = J.SLOTS.map((s) => s.id);
    const next = order.slice(order.indexOf(current)).find((s) => !isLogged(s, n));
    let html = '<div class="card stack"><div class="row between base"><div class="caps">Food today</div><div class="small medium">' +
      Fmt.num(t.kcal) + " of " + Fmt.num(target) + " kcal</div></div>" + bar(t.kcal / target) +
      '<div class="small muted">Protein ' + Math.round(t.protein) + " of " + proteinTarget() + ' g</div><div class="hr"></div>';
    if (next) {
      const items = plannedFor(next, n), tot = J.planTotals(items);
      html += '<div class="caps">' + J.SLOT[next].name + " · " + Fmt.time(J.at(J.dayStart(n), J.SLOT[next].time)) + "</div>" +
        '<div class="serif s-25">' + esc(J.planSummary(items)) + "</div>" +
        '<div class="small muted">about ' + Math.round(tot.kcal) + " kcal · " + Math.round(tot.protein) + " g protein</div>" +
        '<div class="pills"><button class="pill sm" data-act="ate-plan" data-slot="' + next + '">✓ I ate this</button>' +
        '<button class="pill sm ghost" data-act="food" data-slot="' + next + '">Something else</button></div>';
    } else {
      html += '<div class="serif s-25">Every meal today is logged.</div>';
    }
    return html + "</div>";
  }
  function weekStars(n) {
    let html = '<div class="week" aria-label="Stars for the last seven days">';
    for (let back = 6; back >= 0; back--) {
      const d = J.addDays(midday(n), -back);
      const p = S.plans[J.dayKey(d)];
      const stars = p ? p.blocks.filter((b) => b.status === "done").length : 0;
      const size = stars === 0 ? 8 : 10 + Math.min(stars, 6) * 2;
      html += '<div class="' + (back === 0 ? "today" : "") + '"><span class="star" style="width:' + size + "px;height:" + size + "px;color:" + (stars ? "var(--ink)" : "var(--line)") + '"></span>' + J.WEEKDAYS[d.getDay()][0] + "</div>";
    }
    return html + "</div>";
  }
  function quoteBlock(n) {
    const q = J.quoteFor(n);
    const qi = J.QUOTES.indexOf(q), starred = S.starredQuotes.includes(qi);
    return '<div class="stack"><div class="row between"><div class="caps">Today\'s line</div><button class="icon-btn' + (starred ? " on" : "") + '" data-act="star-quote" data-i="' + qi + '" aria-label="' + (starred ? "Unstar this line" : "Keep this line") + '">' + star("sm") + "</button></div>" +
      '<div class="serif s-28">' + esc(q.t) + "</div>" +
      (q.o ? '<div class="small muted">' + esc(q.o) + "</div>" : "") + '<div class="small muted">' + esc(q.s) + "</div></div>";
  }
  function todayList(plan, n) {
    const live = plan.blocks.filter((b) => b.status !== "skipped");
    const stars = plan.blocks.filter((b) => b.status === "done").length;
    const rows = plan.blocks.map((b) => {
      const isNow = new Date(b.start) <= n && n < new Date(b.end) && b.status === "planned";
      const slipped = !b.isFixed && b.status === "planned" && new Date(b.end) < n;
      let trailing = "";
      if (b.status === "done") trailing = star();
      else if (isNow) trailing = '<span class="chip">now</span>';
      else if (slipped) trailing = '<span class="chip ghost" data-act="move-now" data-id="' + b.id + '">slipped · move</span>';
      else if (b.isFixed) trailing = '<span class="muted">' + ICONS.lock + "</span>";
      return '<button class="list-row' + (isNow ? " now" : "") + (b.status === "skipped" ? " skipped" : "") + '" data-act="block" data-id="' + b.id + '">' +
        '<span class="time">' + Fmt.short(b.start) + '</span><span class="main"><div class="title">' + esc(b.title) + "</div>" +
        (b.note && b.status !== "skipped" ? '<div class="note">' + esc(b.note) + "</div>" : "") + "</span>" + trailing + "</button>";
    }).join("");
    return '<div class="card pad-16"><div class="row between" style="margin-bottom:8px"><div class="caps">Today · ' + stars + " of " + live.length + ' stars</div>' +
      '<button class="link" data-act="replan">Re-plan</button></div>' + rows + "</div>";
  }

  // ----- Log -----
  function logView() {
    const n = now(), day = J.addDays(midday(n), ui.logOffset), isToday = ui.logOffset === 0;
    const title = isToday ? "Today" : ui.logOffset === -1 ? "Yesterday" : Fmt.weekday(day);
    const t = totalsOn(day), target = calorieTarget(day), left = target - Math.round(t.kcal);
    let html = '<div class="stack tight"><div class="row between"><div class="caps">' + esc(Fmt.header(day)) + "</div>" +
      '<div class="row" style="gap:18px"><button class="link" style="text-decoration:none;font-size:18px" data-act="log-day" data-dir="-1" aria-label="Day before">‹</button>' +
      '<button class="link" style="text-decoration:none;font-size:18px;' + (isToday ? "opacity:.3" : "") + '" data-act="log-day" data-dir="1" aria-label="Day after"' + (isToday ? " disabled" : "") + ">›</button></div></div>" +
      '<div class="serif s-52">' + title + "</div></div>";
    html += '<div class="card stack"><div class="caps">Eaten</div><div class="row base"><span class="serif s-52">' + Fmt.num(t.kcal) + "</span>" +
      '<span class="small muted">of ' + Fmt.num(target) + ' kcal</span><span class="grow"></span><span class="small medium">' +
      (left >= 0 ? Fmt.num(left) + " left" : Fmt.num(-left) + " over") + "</span></div>" + bar(t.kcal / target) +
      '<div class="row between small muted" style="margin-top:4px"><span>Protein</span><span>' + Math.round(t.protein) + " of " + proteinTarget() + " g</span></div>" + bar(t.protein / proteinTarget()) + "</div>";
    html += '<div class="card pad-16"><div class="caps" style="margin-bottom:6px">Meals</div>' + J.SLOTS.map((s) => mealSection(s, day, isToday)).join("") +
      '<button class="pill sm" style="margin-top:14px" data-act="food" data-slot="' + (isToday ? J.slotAt(n) : "lunch") + '">＋ Add food</button></div>';
    html += weightCard(n) + timeline(day);
    return html;
  }
  function mealSection(slot, day, isToday) {
    const entries = foodOn(day, slot.id);
    const kcal = entries.reduce((s, e) => s + e.kcal, 0);
    let html = '<div style="padding:10px 0;border-top:1px solid var(--line)"><div class="row base"><span class="strong">' + slot.name + '</span><span class="tiny muted">' +
      Fmt.time(J.at(J.dayStart(day), slot.time)) + '</span><span class="grow"></span>' + (entries.length ? '<span class="small">' + Math.round(kcal) + " kcal</span>" : "") + "</div>";
    if (!entries.length) {
      html += '<div class="small muted" style="margin:4px 0 6px">Plan: ' + esc(J.planSummary(plannedFor(slot.id, day))) + "</div>" +
        '<div class="row" style="gap:16px"><button class="link" data-act="ate-plan" data-slot="' + slot.id + '" data-past="' + (isToday ? "" : "1") + '">I ate this</button>' +
        '<button class="link" data-act="food" data-slot="' + slot.id + '">Something else</button></div>';
    } else {
      html += entries.map((e) => '<button class="list-row" style="border-top:0;padding:5px 0" data-act="entry" data-id="' + e.id + '"><span class="main"><span>' + esc(e.name) + "</span> " +
        (e.unit ? '<span class="small muted">' + esc(J.unitLabel(e.unit, e.amount)) + "</span>" : "") + '</span><span class="small muted">' + Math.round(e.kcal) + "</span></button>").join("");
    }
    return html + "</div>";
  }
  function weightCard(n) {
    const isMonday = J.dayStart(n).getDay() === 1;
    const today = J.dayKey(n);
    const due = isMonday && !S.weights.some((w) => J.dayKey(w.date) === today);
    const change = currentWeight() - startWeight();
    let html = '<div class="card stack"><div class="caps' + (due ? " ink" : "") + '">' + (due ? "It's Monday: weigh-in day" : "Weight") + "</div>" +
      '<div class="row base"><span class="serif s-46">' + Fmt.kg(currentWeight()) + '</span><span class="small muted">kg</span><span class="grow"></span>' +
      (S.profile.goalKg ? '<span class="small muted">goal ' + Fmt.kg(S.profile.goalKg).replace(".0", "") + " kg</span>" : "") + "</div>";
    if (S.weights.length > 1) {
      html += '<div class="small">' + (change <= 0 ? Fmt.kg(-change) + " kg down" : Fmt.kg(change) + " kg up") + " since " + Fmt.dayMonth(S.weights[0].date) + "</div>";
    }
    html += '<div class="small muted">Today\'s target at this weight: ' + Fmt.num(calorieTarget(n)) + " kcal.</div>";
    if (S.weights.length) {
      html += '<div class="row" style="gap:16px">' + S.weights.slice(-4).map((w) => '<div><div class="small medium">' + Fmt.kg(w.kg) + '</div><div class="tiny muted">' + Fmt.dayMonthShort(w.date) + "</div></div>").join("") + "</div>";
    }
    return html + '<button class="pill sm' + (due ? "" : " ghost") + '" data-act="weigh">' + (due ? "Log today's weight" : "Log weight") + "</button></div>";
  }
  function timeline(day) {
    const items = [];
    const plan = planFor(day);
    if (plan && plan.accepted) plan.blocks.filter((b) => b.status !== "skipped").forEach((b) =>
      items.push({ time: b.start, title: b.title, detail: Fmt.range(b.start, b.end), done: b.status === "done" }));
    J.SLOTS.forEach((s) => {
      const es = foodOn(day, s.id);
      if (!es.length) return;
      items.push({ time: es[0].time, title: s.name, detail: es.map((e) => e.name.toLowerCase()).join(", ") + " · " + Math.round(es.reduce((a, e) => a + e.kcal, 0)) + " kcal", done: true });
    });
    const key = J.dayKey(day);
    S.weights.filter((w) => J.dayKey(w.date) === key).forEach((w) => items.push({ time: w.date, title: "Weigh-in", detail: Fmt.kg(w.kg) + " kg", done: true }));
    S.focus.filter((f) => J.dayKey(f.start) === key).forEach((f) => items.push({ time: f.start, title: "Focus · " + f.label,
      detail: f.minutesDone + " min · " + (f.status === "supernova" ? "supernova ✦" : f.status === "star" ? "a star ✦" : "drifted"), done: f.status !== "drifted" }));
    S.notes.filter((x) => J.dayKey(x.time) === key).forEach((x) => items.push({ time: x.time, title: "Note", detail: x.text, done: true }));
    if (S.checkins[key]) items.push({ time: S.checkins[key].time, title: "Check-in", detail: (S.checkins[key].words || []).filter(Boolean).join(" · "), done: true });
    items.sort((a, b) => new Date(a.time) - new Date(b.time));
    let html = '<div class="card pad-16"><div class="caps" style="margin-bottom:10px">The day</div>';
    if (!items.length) html += '<div class="small muted">Nothing here yet. Plan the day on Home, or log a meal.</div>';
    items.forEach((it, i) => {
      html += '<div class="tl"><span class="t">' + Fmt.short(it.time) + '</span><span class="rail"><span class="dot' + (it.done ? " done" : "") + '"></span>' +
        (i < items.length - 1 ? '<span class="line"></span>' : "") + '</span><span class="body"><div class="medium">' + esc(it.title) + '</div><div class="tiny muted">' + esc(it.detail) + "</div></span></div>";
    });
    return html + "</div>";
  }

  // ----- Move (today's workout) -----
  function moveView() {
    const n = now(), w = J.workoutDay(midday(n), S.routine);
    let html = '<button class="back" data-act="tab" data-tab="home">‹ Home</button><div class="caps">' + esc(Fmt.header(n)) + "</div>";
    if (w.kind === "rest") {
      return html + '<div class="card stack"><div class="serif s-52">Rest day</div><div class="serif s-25 muted">Muscles grow on rest days. The walk still counts, so keep that one.</div></div>' + nextSessions(n);
    }
    if (w.kind === "notStarted") {
      return html + '<div class="card stack"><div class="serif s-52">Easy stretch</div><div class="serif s-25 muted">Workouts start ' + Fmt.weekday(w.starts) + " " + Fmt.dayMonth(w.starts) +
        ". Until then, 15 easy minutes of stretching: hamstrings, glutes, chest and calves.</div></div>" + nextSessions(n);
    }
    const s = w.session, checks = S.workoutChecks[J.dayKey(n)] || [];
    const done = s.exercises.filter((_, i) => checks.includes(i)).length;
    const plan = planFor(n);
    const block = plan && plan.blocks.find((b) => b.kind === "workout");
    html += '<div class="stack tight"><div class="caps">' + esc(w.note) + " · " + s.minutes + ' min</div><div class="serif s-52">' + esc(s.title) + "</div></div>" +
      '<div class="card stack">' + (s.place === "home" ? '<div class="small">' + J.WARM_UP + "</div>" : "") + '<div class="small muted">' + esc(s.intro) + "</div></div>" +
      '<div class="card pad-16">' + s.exercises.map((e, i) => {
        const on = checks.includes(i);
        return '<button class="ex' + (on ? " done" : "") + '" data-act="ex" data-i="' + i + '"><span class="check">' + (on ? star("sm") : "") + '</span>' +
          '<span class="grow"><span class="row between base"><span class="name medium">' + esc(e.name) + '</span><span class="small">' + esc(e.dose) + "</span></span>" +
          (e.tip ? '<span class="tiny muted" style="display:block">' + esc(e.tip) + "</span>" : "") + "</span></button>";
      }).join("") + "</div>" +
      '<div class="card stack">' + (s.finish ? '<div class="small">' + esc(s.finish) + "</div>" : "") + (s.place === "home" ? '<div class="small">' + J.COOL_DOWN + "</div>" : "") +
      '<div class="tiny muted">' + J.KNEE_RULE + "</div>" + bar(done / s.exercises.length) +
      (block && block.status === "done" ? '<div class="notice">' + star("sm") + " Done today. Lovely.</div>" : '<button class="pill" data-act="finish-workout">' + star("sm") + " Done, earn the star</button>") + "</div>";
    return html + nextSessions(n);
  }
  function nextSessions(n) {
    let rows = "";
    for (let i = 1; i <= 6; i++) {
      const d = J.addDays(midday(n), i), w = J.workoutDay(d, S.routine);
      const label = w.kind === "session" ? w.session.title + " · " + w.note.split(" · ")[0] : w.kind === "rest" ? "Rest" : "Easy stretch";
      rows += '<div class="row between small" style="padding:6px 0;border-top:1px solid var(--line)"><span>' + Fmt.weekday(d) + '</span><span class="muted">' + esc(label) + "</span></div>";
    }
    return '<div class="card pad-16"><div class="caps" style="margin-bottom:6px">Coming up</div>' + rows + "</div>";
  }

  // ----- Me (settings) -----
  function meView() {
    const n = now();
    const syncText = !sb ? "Saved on this phone only. Accounts switch on once Jugnu is connected to its database."
      : ui.sync === "offline" ? "Offline: saved on this phone, and will sync when you're back online."
      : ui.sync === "saving" ? "Saving…" : "Saved to your account" + (user.email ? " (" + user.email + ")" : "") + ".";
    return '<button class="back" data-act="tab" data-tab="home">‹ Home</button><div class="stack tight"><div class="caps">You</div><div class="serif s-52">' + esc(S.profile.name) + "</div></div>" +
      '<div class="card stack"><div class="caps">Your daily targets</div><div class="row between"><span>Eat</span><span class="strong">' + Fmt.num(calorieTarget(n)) + " kcal</span></div>" +
      '<div class="row between"><span>Protein</span><span class="strong">' + proteinTarget() + " g</span></div>" +
      '<div class="small muted">' + (S.profile.goalKg ? "Worked out from your latest weight (" + Fmt.kg(currentWeight()) + " kg), height and age, aiming for " + Fmt.kg(S.profile.goalKg).replace(".0", "") + " kg by " + Fmt.dayMonth(J.fromKey(S.profile.goalDate)) + ", at most about 0.75 kg a week." : "Worked out to keep your weight where it is.") +
      " Rough estimates: the scale over three weeks is the real test.</div></div>" +
      profileForm(false) +
      '<div class="card stack"><div class="caps">On your phone</div><div class="small">iPhone: open Jugnu in Safari, tap Share, then <b>Add to Home Screen</b>.<br>Android: open it in Chrome, tap ⋮, then <b>Install app</b> or <b>Add to Home screen</b>.</div></div>' +
      '<div class="card stack"><div class="caps">Account</div><div class="small">' + esc(syncText) + "</div>" +
      (sb ? '<button class="pill sm ghost" data-act="signout">Sign out</button>' : "") + "</div>" +
      '<div class="tiny muted" style="text-align:center">Jugnu web · step 2 · Instrument Serif, Instrument Sans and Indie Flower (SIL Open Font License)</div>';
  }

  // ---------- Sheets ----------
  function openSheet(kind, data) {
    ui.sheet = Object.assign({ kind }, data || {});
    renderSheet();
    requestAnimationFrame(() => {
      const s = $(".sheet", sheetRoot), c = $(".scrim", sheetRoot);
      if (s) s.classList.add("open");
      if (c) c.classList.add("open");
      const f = $("[data-autofocus]", sheetRoot);
      if (f) setTimeout(() => f.focus(), 260);
    });
  }
  function closeSheet(after) {
    const s = $(".sheet", sheetRoot), c = $(".scrim", sheetRoot);
    if (s) s.classList.remove("open");
    if (c) c.classList.remove("open");
    ui.sheet = null;
    setTimeout(() => { if (!ui.sheet) sheetRoot.innerHTML = ""; render(); if (after) after(); }, 220);
  }
  function renderSheet() {
    const sh = ui.sheet;
    if (!sh) { sheetRoot.innerHTML = ""; return; }
    let inner = "";
    if (sh.kind === "quick") inner = quickSheet();
    else if (sh.kind === "food") inner = foodSheet();
    else if (sh.kind === "picker") inner = pickerSheet();
    else if (sh.kind === "weigh") inner = weighSheet();
    else if (sh.kind === "block") inner = blockSheet();
    else if (sh.kind === "entry") inner = entrySheet();
    else if (sh.kind === "checkin") inner = checkinSheet();
    else if (sh.kind === "note") inner = noteSheet();
    else if (sh.kind === "focus-stop") inner = focusStopSheet();
    const wasOpen = $(".sheet.open", sheetRoot);
    sheetRoot.innerHTML = '<div class="scrim' + (wasOpen ? " open" : "") + '" data-act="close"></div><div class="sheet' + (wasOpen ? " open" : "") + '" role="dialog" aria-modal="true"><div class="grab"></div>' + inner + "</div>";
  }
  function sheetHeader(title, right) {
    return '<div class="row between" style="margin-bottom:14px"><button class="link" data-act="close">Cancel</button><div class="strong">' + esc(title) + "</div>" + (right || '<span style="width:44px"></span>') + "</div>";
  }

  function quickSheet() {
    const n = now(), slot = J.slotAt(n), planned = plannedFor(slot, n);
    const w = J.workoutDay(midday(n), S.routine);
    const row = (act, title, detail, extra) => '<button data-act="' + act + '"' + (extra || "") + '><div class="medium">' + esc(title) + '</div><div class="small muted">' + esc(detail) + "</div></button>";
    const evening = n.getHours() >= 20 || n.getHours() < 4;
    const checked = !!S.checkins[J.dayKey(n)];
    return '<div class="caps" style="margin-bottom:6px">Quick add</div><div class="action-list">' +
      (S.focusRun ? row("go-focus", "Back to your focus", "A star is forming") : row("go-focus", "Start a focus timer", "Grow a star while you study")) +
      (evening && !checked ? row("checkin", "Tonight's check-in", "Two minutes, then today's star lights up") : "") +
      row("food", "Log food", "Type what you ate", ' data-slot="' + slot + '"') +
      (planned.length && !isLogged(slot, n) ? row("ate-plan", "I ate my planned " + J.SLOT[slot].name.toLowerCase(), J.planSummary(planned), ' data-slot="' + slot + '"') : "") +
      row("weigh", "Weigh in", "Last: " + Fmt.kg(currentWeight()) + " kg") +
      row("go-move", "Today's workout", w.kind === "session" ? w.session.title + " · " + w.note : w.kind === "rest" ? "Rest day" : "Easy stretch") +
      row("note", "Jot a note", "A thought to keep") +
      (!evening && !checked ? row("checkin", "Check-in", "How today feels, in two minutes") : "") +
      "</div>";
  }

  // Food: type it, Jugnu finds it.
  function foodSheet() {
    const sh = ui.sheet;
    const slotOptions = J.SLOTS.map((s) => [s.id, s.name]);
    const planned = plannedFor(sh.slot, sh.date);
    return sheetHeader(sh.past ? "Log food · " + Fmt.dayMonth(sh.date) : "Log food", '<button class="link" data-act="food-add">Add</button>') +
      '<div class="stack">' +
      '<label class="field">What did you eat?<textarea class="input" data-act="food-text" data-autofocus placeholder="2 roti, dal, bhindi, curd" autocapitalize="off" autocomplete="off" spellcheck="false">' + esc(sh.text || "") + "</textarea></label>" +
      '<div class="tiny muted">Separate foods with commas. Amounts like 2, half, 1 katori, a glass, 100 g or big bowl all work.</div>' +
      frequentChips() +
      '<label class="field">Meal' + select("slot", sh.slot, slotOptions).replace("<select", '<select data-act="food-slot"') + "</label>" +
      (!sh.text && planned.length ? '<button class="pill sm ghost" data-act="food-use-plan" style="height:auto;padding:10px 14px;flex-direction:column;align-items:flex-start;gap:2px"><span class="medium">Use the plan</span><span class="tiny muted" style="text-align:left">' + esc(J.planSummary(planned)) + "</span></button>" : "") +
      '<div id="found">' + foundList() + "</div>" +
      '<button class="pill" data-act="food-add">Add to ' + esc(J.SLOT[sh.slot].name.toLowerCase()) + "</button></div>";
  }
  function foundList() {
    const sh = ui.sheet;
    if (!sh.items || !sh.items.length) return "";
    let kcal = 0, protein = 0;
    const rows = sh.items.map((it) => {
      if (it.food) {
        const k = it.food.kcal * it.amount, p = it.food.protein * it.amount;
        kcal += k; protein += p;
        return '<div class="found"><button class="main" style="background:none;border:0;padding:0;text-align:left;color:var(--ink)" data-act="food-pick" data-id="' + it.id + '"><div>' + esc(it.food.name) + "</div>" +
          '<div class="tiny muted">' + esc(J.unitLabel(it.food.unit, it.amount)) + " · " + Math.round(k) + " kcal · " + Math.round(p) + " g protein</div></button>" +
          '<div class="stepper"><button data-act="food-amt" data-id="' + it.id + '" data-dir="-1" aria-label="Less">−</button><button data-act="food-amt" data-id="' + it.id + '" data-dir="1" aria-label="More">+</button></div></div>';
      }
      const manual = parseFloat(it.manual || "") || 0;
      kcal += manual;
      return '<div class="found" style="flex-direction:column;align-items:stretch"><div>“' + esc(it.raw) + '”</div><div class="tiny muted">Jugnu doesn\'t know this one yet. Pick a close food, or type its calories.</div>' +
        '<div class="row between"><button class="link" data-act="food-pick" data-id="' + it.id + '">Pick a food</button><span class="row"><input class="input" style="width:90px;padding:8px 10px" inputmode="numeric" data-act="food-manual" data-id="' + it.id + '" value="' + esc(it.manual || "") + '" placeholder="0"><span class="small muted">kcal</span></span></div></div>';
    }).join("");
    return '<div class="caps" style="margin-top:6px">Jugnu found</div>' + rows +
      '<div class="row between" style="padding:10px 0;border-top:1px solid var(--line)"><span class="strong">Total</span><span>about ' + Math.round(kcal) + " kcal · " + Math.round(protein) + " g protein</span></div>" +
      '<div class="tiny muted">Rough, home-cooking numbers. The trend over weeks is what counts.</div>';
  }
  function refreshFound() { const f = $("#found", sheetRoot); if (f) f.innerHTML = foundList(); }
  function addFood() {
    const sh = ui.sheet;
    const items = (sh.items || []).filter((it) => it.food || (parseFloat(it.manual) || 0) > 0);
    if (!items.length) { toast("Type what you ate first"); return; }
    const key = J.dayKey(sh.date);
    const time = sh.past ? J.at(J.dayStart(sh.date), J.SLOT[sh.slot].time) : now();
    for (const it of items) {
      if (it.food) S.foodLog.push({ id: J.newID(), dayKey: key, slot: sh.slot, time: time.toISOString(), foodId: it.food.id, name: it.food.name, amount: it.amount, unit: it.food.unit,
        kcal: it.food.kcal * it.amount, protein: it.food.protein * it.amount, fromPlan: false });
      else S.foodLog.push({ id: J.newID(), dayKey: key, slot: sh.slot, time: time.toISOString(), foodId: null, name: it.raw.charAt(0).toUpperCase() + it.raw.slice(1),
        amount: 1, unit: null, kcal: parseFloat(it.manual), protein: 0, fromPlan: false });
    }
    save();
    closeSheet(() => toast("Added to " + J.SLOT[sh.slot].name.toLowerCase()));
  }
  function pickerSheet() {
    const sh = ui.sheet;
    return sheetHeader("Pick a food") + '<input class="input" data-act="picker-q" data-autofocus placeholder="Search foods" value="' + esc(sh.q || "") + '">' +
      '<div id="picker-list" class="action-list" style="margin-top:8px">' + pickerList(sh.q || "") + "</div>";
  }
  function pickerList(q) {
    return J.searchFoods(q).slice(0, 60).map((f) => '<button data-act="picker-choose" data-food="' + f.id + '"><div>' + esc(f.name) + '</div><div class="small muted">' +
      esc(J.unitLabel(f.unit, f.typical)) + " · " + Math.round(f.kcal * f.typical) + " kcal · " + Math.round(f.protein * f.typical) + " g protein</div></button>").join("") ||
      '<div class="small muted" style="padding:12px 0">No food by that name. Go back and type its calories instead.</div>';
  }
  function weighSheet() {
    const kg = Fmt.kg(currentWeight());
    return sheetHeader("Weigh in", '<button class="link" data-act="weigh-save">Save</button>') +
      '<div class="stack"><label class="field">Today\'s weight (kg)<input class="input" data-act="weigh-kg" data-autofocus type="number" inputmode="decimal" step="0.1" min="30" max="250" value="' + kg + '" style="font-size:34px;font-weight:600"></label>' +
      '<div class="small muted" id="weigh-target">Daily target at this weight: ' + Fmt.num(J.calorieTarget(S.profile, +kg, now())) + " kcal</div>" +
      '<div class="tiny muted">Weigh in on Monday mornings, after the loo and before breakfast. Single days jump around; the trend over a few weeks is what counts.</div>' +
      '<button class="pill" data-act="weigh-save">Save</button></div>';
  }
  function blockSheet() {
    const b = ui.sheet.block;
    const btn = (act, label, cls) => '<button data-act="' + act + '" class="' + (cls || "") + '">' + label + "</button>";
    return '<div class="stack tight" style="margin-bottom:8px"><div class="serif s-34">' + esc(b.title) + '</div><div class="small muted">' + Fmt.range(b.start, b.end) + "</div></div>" +
      '<div class="action-list">' +
      (b.kind === "workout" ? btn("b-moves", "See the moves") : "") +
      (b.kind === "checkIn" && !S.checkins[J.dayKey(now())] ? btn("b-checkin", "Do the check-in now") : "") +
      (b.kind === "study" ? btn("b-focus", "Start a focus timer") : "") +
      (b.status !== "done" ? btn("b-done", "Done, earn the star ✦") : btn("b-undo", "Not done yet")) +
      (!b.isFixed ? btn("b-push", "Push back 30 minutes") + btn("b-now", "Move to now") : "") +
      (b.status !== "skipped" ? btn("b-skip", "Skip today", "danger") : "") +
      btn("close", "Cancel") + "</div>";
  }
  function entrySheet() {
    const e = ui.sheet.entry;
    const step = e.unit ? J.unitStep(e.unit) : 0;
    return '<div class="stack tight" style="margin-bottom:8px"><div class="serif s-34">' + esc(e.name) + '</div><div class="small muted">' +
      (e.unit ? esc(J.unitLabel(e.unit, e.amount)) + " · " : "") + Math.round(e.kcal) + " kcal · " + Math.round(e.protein) + " g protein</div></div>" +
      '<div class="action-list">' +
      (e.unit ? '<button data-act="e-amt" data-dir="1">More: ' + esc(J.unitLabel(e.unit, e.amount + step)) + "</button>" : "") +
      (e.unit && e.amount - step > 0 ? '<button data-act="e-amt" data-dir="-1">Less: ' + esc(J.unitLabel(e.unit, e.amount - step)) + "</button>" : "") +
      '<button data-act="e-remove" class="danger">Remove</button><button data-act="close">Cancel</button></div>';
  }

  // ---------- Home extras: check-in, workout and music cards ----------
  function checkinCard(n) {
    const c = S.checkins[J.dayKey(n)];
    if (c) {
      return '<div class="card stack"><div class="caps">Tonight\'s check-in</div><div class="serif s-28">Today\'s star is lit ' + star() + "</div>" +
        ((c.words || []).filter(Boolean).length ? '<div class="small muted">' + esc(c.words.filter(Boolean).join(" · ")) + "</div>" : "") + "</div>";
    }
    return '<div class="card stack"><div class="caps ink">Tonight\'s check-in</div><div class="serif s-28">How did today feel?</div>' +
      '<div class="small muted">Two minutes: your mood, one good thing and three words. Then today\'s star lights up.</div>' +
      '<button class="pill sm" data-act="checkin">Start the check-in</button></div>';
  }
  function workoutCard(n) {
    if (n.getHours() >= 13) return "";
    const w = J.workoutDay(midday(n), S.routine);
    if (w.kind !== "session") return "";
    const plan = planFor(n), block = plan && plan.blocks.find((b) => b.kind === "workout");
    if (block && (block.status === "done" || block.status === "skipped")) return "";
    const checks = S.workoutChecks[J.dayKey(n)] || [];
    return '<div class="card stack"><div class="row between base"><div class="caps">Today\'s moves</div><div class="small muted">' + esc(w.note.split(" · ").slice(0, 2).join(" · ")) + "</div></div>" +
      '<div class="serif s-28">' + esc(w.session.title) + '</div><div class="small muted">' + checks.length + " of " + w.session.exercises.length + " moves ticked · " + w.session.minutes + " min, easy on the knees</div>" +
      '<button class="pill sm ghost" data-act="tab" data-tab="move">See the moves</button></div>';
  }
  const dayNumber = (date) => { const d = J.dayStart(date); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
  function musicPicks(moment) {
    const set = J.MUSIC[moment], today = J.dayKey(now());
    const ok = set.picks.filter((p) => !(S.music.skipped[p.id] && S.music.skipped[p.id] >= today));
    const loved = ok.filter((p) => S.music.loved.includes(p.id));
    const rest = ok.filter((p) => !S.music.loved.includes(p.id));
    const k = rest.length ? dayNumber(now()) % rest.length : 0;
    return loved.concat(rest.slice(k), rest.slice(0, k));
  }
  function musicCard(n, forced) {
    const moment = forced || J.musicMoment(n, planFor(n), !!S.focusRun);
    const set = J.MUSIC[moment];
    const picks = musicPicks(moment).slice(0, 3);
    const rows = picks.map((p) => {
      const loved = S.music.loved.includes(p.id);
      return '<div class="song"><div class="main"><div class="t">' + esc(p.title) + '</div><div class="a">' + esc(p.artist || "Pick any version you like") + "</div></div>" +
        '<button class="icon-btn' + (loved ? " on" : "") + '" data-act="music-love" data-id="' + esc(p.id) + '" aria-label="' + (loved ? "Loved" : "Love it") + '">♥</button>' +
        '<button class="icon-btn" data-act="music-skip" data-id="' + esc(p.id) + '" aria-label="Not now">✕</button>' +
        '<a class="icon-btn" href="' + esc(J.spotifyLink(p)) + '" target="_blank" rel="noopener" aria-label="Play ' + esc(p.title) + ' on Spotify">▶</a></div>';
    }).join("");
    return '<div class="card pad-16"><div class="caps">Music for ' + esc(set.name) + '</div><div class="small muted" style="margin:2px 0 6px">' + esc(set.line) + "</div>" +
      (rows || '<div class="small muted">You\'ve set these aside for now. They\'ll be back in a few days.</div>') +
      '<div class="tiny muted" style="margin-top:8px">▶ plays it in Spotify. ♥ keeps a song near the top; ✕ hides it for three days.</div></div>';
  }

  // ---------- Focus: a cloud pulls together into a star ----------
  const focusRemaining = () => (S.focusRun ? Math.max(0, new Date(S.focusRun.start).getTime() + S.focusRun.minutes * 60000 - Date.now()) : 0);
  function clock(ms) {
    const sec = Math.ceil(ms / 1000), h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s2 = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(s2).padStart(2, "0");
  }
  const stardust = () => {
    let stars = 0;
    Object.values(S.plans).forEach((p) => { stars += (p.blocks || []).filter((b) => b.status === "done").length; });
    return stars * 10 + S.focus.reduce((a, f) => a + (f.minutesDone || 0), 0);
  };
  function resultTitle(r) { return r.status === "supernova" ? "Supernova!" : r.status === "star" ? "A star is born" : "The cloud drifted"; }
  function focusView() {
    const n = now(), run = S.focusRun, res = !run && ui.focusResult;
    const today = J.dayKey(n);
    const todays = S.focus.filter((f) => J.dayKey(f.start) === today);
    const todayMin = todays.reduce((a, f) => a + f.minutesDone, 0);
    let html = '<div class="stack tight"><div class="caps">' + esc(Fmt.header(n)) + " · Focus</div><div class=\"serif s-46\">" +
      (run ? "A star is forming" : res ? resultTitle(res) : "Grow a star") + "</div></div>" +
      '<div class="nebula-wrap"><canvas id="nebula" aria-hidden="true"></canvas></div>';
    if (run) {
      html += '<div class="timer" id="focus-timer">' + clock(focusRemaining()) + "</div>" +
        '<div class="small muted" style="text-align:center;margin-top:-10px">' + esc(run.label) + " · " + run.minutes + " min" + (run.minutes >= 90 ? " · ends in a supernova" : "") + "</div>" +
        '<div class="card small" style="text-align:center">Stay with it. Leave this screen if you need to, the timer keeps going. Stopping early lets the cloud drift apart.</div>' +
        '<button class="pill ghost" data-act="focus-stop">Stop early</button>';
    } else if (res) {
      const line = res.status === "drifted"
        ? res.minutes + " minutes still count as stardust. The next cloud is waiting."
        : res.minutes + " minutes of " + esc(res.label.toLowerCase()) + (res.status === "supernova" ? ": a big star's ending, scattering stardust everywhere." : ", and a new star in your sky.");
      html += '<div class="card stack" style="text-align:center"><div class="serif s-25">' + line + "</div>" +
        (res.away ? '<div class="small muted">You stepped away ' + res.away + (res.away === 1 ? " time." : " times.") + "</div>" : "") + "</div>" +
        '<button class="pill" data-act="focus-again">Grow another</button>';
    } else {
      const lens = [[25, ""], [45, ""], [60, ""], [90, "supernova"], [120, "supernova"]];
      html += '<div class="card stack"><label class="field">What are you focusing on?<input class="input" data-act="focus-label" value="' + esc(ui.focusLabel) + '" maxlength="40"></label>' +
        '<div class="caps">How long</div><div class="lengths">' + lens.map(([m, tag]) =>
          '<button class="' + (ui.focusLen === m ? "on" : "") + '" data-act="focus-len" data-m="' + m + '">' + m + " min" + (tag ? "<small>nova</small>" : "") + "</button>").join("") + "</div>" +
        '<button class="pill" data-act="focus-start">' + star("sm") + " Start</button></div>" +
        '<div class="card stack"><div class="caps">Black holes</div><div class="small">Instagram and YouTube pull you in. Before you start, silence them: on iPhone, Settings → Focus → turn on a Focus that allows only calls; on Android, Digital Wellbeing → Focus mode, then pick Instagram and YouTube.</div></div>';
    }
    html += musicCard(n, "study");
    html += '<div class="card stack"><div class="caps">Your stardust</div><div class="stats">' +
      '<div><div class="n">' + todayMin + '</div><div class="l">min today</div></div>' +
      '<div><div class="n">' + todays.filter((f) => f.status !== "drifted").length + '</div><div class="l">stars today</div></div>' +
      '<div><div class="n">' + Fmt.num(stardust()) + '</div><div class="l">stardust in all</div></div></div>' +
      (todays.length ? todays.slice().reverse().map((f) => '<div class="row between small" style="border-top:1px solid var(--line);padding-top:8px"><span>' + Fmt.short(f.start) + " · " + esc(f.label) + '</span><span class="muted">' +
        f.minutesDone + " min · " + (f.status === "supernova" ? "supernova" : f.status === "star" ? "star" : "drifted") + "</span></div>").join("") : "") +
      '<div class="tiny muted">Every finished block earns 10 stardust, and every minute of focus earns 1.</div></div>';
    return html;
  }
  function startFocus() {
    S.focusRun = { id: J.newID(), start: now().toISOString(), minutes: ui.focusLen, label: (ui.focusLabel || "Focus").trim() || "Focus", away: 0 };
    ui.focusResult = null;
    save(); render();
  }
  function completeFocus(early) {
    const r = S.focusRun;
    if (!r) return;
    const elapsed = Math.round((Date.now() - new Date(r.start).getTime()) / 60000);
    const minutesDone = Math.max(0, Math.min(r.minutes, elapsed));
    const status = early ? "drifted" : r.minutes >= 90 ? "supernova" : "star";
    S.focus.push({ id: r.id, start: r.start, end: now().toISOString(), minutes: r.minutes, minutesDone, label: r.label, status, away: r.away || 0 });
    S.focusRun = null;
    if (!early) {
      const plan = planFor(r.start);
      const study = plan && plan.blocks.find((b) => b.kind === "study" && b.status !== "done");
      if (study) study.status = "done";
    }
    ui.focusResult = { status, minutes: minutesDone, label: r.label, away: r.away || 0 };
    save();
    if (!early) toast(status === "supernova" ? "Supernova! ✦" : "A star is born ✦");
    if (!ui.sheet) render();
  }
  let nebula = null;
  function stopNebula() { if (nebula) cancelAnimationFrame(nebula.raf); nebula = null; }
  function startNebula() {
    const canvas = $("#nebula");
    if (!canvas) { stopNebula(); return; }
    stopNebula();
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth || 300;
    canvas.width = canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const parts = Array.from({ length: 160 }, () => ({ a: rnd() * 6.283, r: 0.16 + Math.pow(rnd(), 0.7) * 0.84, sp: (0.04 + rnd() * 0.14) * (rnd() < 0.5 ? -1 : 1), s: 0.6 + rnd() * 1.7, tw: rnd() * 6.283 }));
    const cs = getComputedStyle(document.documentElement);
    nebula = { canvas, ctx, size, parts, ink: cs.getPropertyValue("--ink").trim(), accent: cs.getPropertyValue("--accent").trim(), raf: 0, last: 0,
      still: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches };
    const loop = (ts) => {
      if (!nebula) return;
      nebula.raf = requestAnimationFrame(loop);
      if (ts - nebula.last < 40) return;
      nebula.last = ts;
      drawNebula(nebula.still ? 0 : ts / 1000);
    };
    nebula.raf = requestAnimationFrame(loop);
  }
  function starPath(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2, rad = i % 2 === 0 ? r : r * 0.3;
      ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
    }
    ctx.closePath();
  }
  function drawNebula(t) {
    const { ctx, size, parts, ink, accent } = nebula;
    const c = size / 2, R = size * 0.46;
    ctx.clearRect(0, 0, size, size);
    const res = !S.focusRun && ui.focusResult;
    const drifted = res && res.status === "drifted";
    const p = S.focusRun ? Math.min(1, 1 - focusRemaining() / (S.focusRun.minutes * 60000)) : res && !drifted ? 1 : 0;
    const pull = p * p * (3 - 2 * p);
    const spread = drifted ? 1.5 : 1;
    ctx.fillStyle = ink;
    for (const q of parts) {
      const ang = q.a + t * q.sp * (1 + 2.5 * pull);
      const rr = R * q.r * (1 - 0.84 * pull) * spread;
      ctx.globalAlpha = (drifted ? 0.14 : 0.22 + 0.38 * (1 - pull)) * (0.65 + 0.35 * Math.sin(t * 1.6 + q.tw));
      ctx.beginPath();
      ctx.arc(c + Math.cos(ang) * rr, c + Math.sin(ang) * rr * 0.86, q.s * (1 - 0.35 * pull), 0, 6.283);
      ctx.fill();
    }
    if (!drifted) {
      const glowR = 12 + 80 * pull;
      const g = ctx.createRadialGradient(c, c, 0, c, c, glowR);
      g.addColorStop(0, accent);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.2 + 0.6 * pull;
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c, c, glowR, 0, 6.283); ctx.fill();
      ctx.globalAlpha = 0.45 + 0.55 * pull;
      ctx.fillStyle = accent;
      starPath(ctx, c, c, 3 + 24 * pull + (res ? 3 * Math.sin(t * 3) : 0));
      ctx.fill();
      if (res && res.status === "supernova") {
        ctx.strokeStyle = accent; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const ph = (t * 0.3 + i / 3) % 1;
          ctx.globalAlpha = (1 - ph) * 0.6;
          ctx.beginPath(); ctx.arc(c, c, 24 + ph * R, 0, 6.283); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  function focusStopSheet() {
    const r = S.focusRun;
    const done = r ? Math.max(0, Math.round((Date.now() - new Date(r.start).getTime()) / 60000)) : 0;
    return '<div class="stack tight" style="margin-bottom:8px"><div class="serif s-34">Let the cloud drift?</div><div class="small muted">You\'ve grown ' + done + " of " + (r ? r.minutes : 0) +
      " minutes. Stopping now means no star this time, but the minutes still count as stardust.</div></div>" +
      '<div class="action-list"><button data-act="close">Keep going</button><button class="danger" data-act="focus-end">Stop now</button></div>';
  }

  // ---------- Check-in and notes ----------
  const MOODS = [[1, "Heavy", 6], [2, "Low", 9], [3, "Okay", 12], [4, "Good", 16], [5, "Glowing", 21]];
  const LEVELS = { energy: [[1, "Low"], [2, "Okay"], [3, "High"]], stress: [[1, "Calm"], [2, "Some"], [3, "A lot"]] };
  function checkinSheet() {
    const c = ui.sheet.c;
    const segBtns = (name) => '<div class="seg">' + LEVELS[name].map(([v, l]) =>
      '<button type="button" class="' + (c[name] === v ? "on" : "") + '" data-act="ci-set" data-k="' + name + '" data-v="' + v + '">' + l + "</button>").join("") + "</div>";
    return sheetHeader("Tonight's check-in", '<button class="link" data-act="ci-save">Save</button>') +
      '<div class="stack" style="gap:16px">' +
      '<div class="stack"><div class="caps">How was today?</div><div class="moods">' + MOODS.map(([v, l, sz]) =>
        '<button type="button" class="' + (c.mood === v ? "on" : "") + '" data-act="ci-set" data-k="mood" data-v="' + v + '"><span class="star" style="width:' + sz + "px;height:" + sz + 'px"></span>' + l + "</button>").join("") + "</div></div>" +
      '<div class="row"><div class="stack grow"><div class="caps">Energy</div>' + segBtns("energy") + '</div></div>' +
      '<div class="stack"><div class="caps">Stress</div>' + segBtns("stress") + "</div>" +
      '<label class="field">Sleep last night' + select("ci-sleep", c.sleep, [[4, "4 hours or less"], [5, "5 hours"], [6, "6 hours"], [7, "7 hours"], [8, "8 hours"], [9, "9 hours"], [10, "10 hours or more"]]).replace("<select", '<select data-act="ci-sleep"') + "</label>" +
      '<label class="field">One good thing today<textarea class="input" data-act="ci-good" placeholder="Even a small one counts" style="min-height:64px">' + esc(c.good || "") + "</textarea></label>" +
      '<div class="stack"><div class="caps">Three words for today</div><div class="words3">' + [0, 1, 2].map((i) =>
        '<input class="input" data-act="ci-word" data-i="' + i + '" maxlength="20" value="' + esc(c.words[i] || "") + '" placeholder="' + ["calm", "busy", "proud"][i] + '">').join("") + "</div></div>" +
      '<button class="pill" data-act="ci-save">' + star("sm") + " Light today's star</button></div>";
  }
  function saveCheckin() {
    const c = ui.sheet.c, n = now(), key = J.dayKey(n);
    if (!c.mood) { toast("Pick how today felt first"); return; }
    S.checkins[key] = { mood: c.mood, energy: c.energy || null, stress: c.stress || null, sleep: +c.sleep || null, good: (c.good || "").trim(),
      words: c.words.map((w) => (w || "").trim().toLowerCase()).filter(Boolean), time: n.toISOString() };
    const plan = planFor(n);
    if (plan) plan.blocks.forEach((b) => { if (b.kind === "checkIn") b.status = "done"; });
    save();
    closeSheet(() => toast("Today's star is lit ✦"));
  }
  function noteSheet() {
    return sheetHeader("Jot a note", '<button class="link" data-act="note-save">Save</button>') +
      '<div class="stack"><textarea class="input" data-act="note-text" data-autofocus placeholder="A thought, an idea, something to remember" style="min-height:120px">' + esc(ui.sheet.text || "") + "</textarea>" +
      '<button class="pill" data-act="note-save">Save note</button></div>';
  }

  // ---------- Food: the foods you eat most come first ----------
  function frequentChips() {
    const since = Date.now() - 60 * 86400000, counts = {};
    S.foodLog.forEach((e) => { if (e.foodId && new Date(e.time).getTime() >= since) counts[e.foodId] = (counts[e.foodId] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => J.FOOD_BY_ID[id]).filter(Boolean);
    if (!top.length) return "";
    return '<div class="stack tight"><div class="caps">Your usual</div><div class="row" style="flex-wrap:wrap;gap:6px">' + top.map((f) =>
      '<button class="chip ghost" style="padding:6px 10px;font-size:13px" data-act="chip-food" data-food="' + f.id + '">+ ' + esc(f.name) + "</button>").join("") + "</div></div>";
  }

  // ---------- Look back ----------
  function monthDays(y, mo) {
    const out = [], count = new Date(y, mo + 1, 0).getDate();
    for (let d = 1; d <= count; d++) {
      const date = new Date(y, mo, d, 12), key = J.dayKey(date), plan = S.plans[key];
      const focus = S.focus.filter((f) => J.dayKey(f.start) === key);
      out.push({ d, date, key, stars: plan ? plan.blocks.filter((b) => b.status === "done").length : 0,
        focusMin: focus.reduce((a, f) => a + f.minutesDone, 0), nova: focus.some((f) => f.status === "supernova"), checkin: S.checkins[key] || null,
        notes: S.notes.filter((x) => J.dayKey(x.time) === key) });
    }
    return out;
  }
  function wordCounts(days) {
    const counts = {};
    days.forEach((d) => d.checkin && (d.checkin.words || []).forEach((w) => { if (w) counts[w] = (counts[w] || 0) + 1; }));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }
  function postcard(y, mo) {
    const days = monthDays(y, mo), name = J.MONTHS[mo];
    const stars = days.reduce((a, d) => a + d.stars, 0), focusH = days.reduce((a, d) => a + d.focusMin, 0) / 60;
    const checks = days.filter((d) => d.checkin).length;
    if (!stars && !checks && !focusH) return '<div class="postcard"><div class="caps">Postcard · ' + name + '</div><div class="serif s-25" style="margin-top:8px">A quiet month in the sky.</div></div>';
    const best = days.reduce((a, d) => (d.stars > a.stars ? d : a), days[0]);
    const words = wordCounts(days).slice(0, 3).map((w) => w[0]);
    const goods = days.filter((d) => d.checkin && d.checkin.good).map((d) => d.checkin.good);
    const ws = S.weights.filter((w) => { const d = new Date(w.date); return d.getFullYear() === y && d.getMonth() === mo; });
    const kg = ws.length > 1 ? ws[ws.length - 1].kg - ws[0].kg : null;
    return '<div class="postcard"><div class="caps">Postcard · ' + name + " " + y + '</div><div class="stack" style="margin-top:10px;gap:8px;padding-right:56px">' +
      '<div class="serif s-25">Dear ' + esc(S.profile.name) + ",</div>" +
      '<div>In ' + name + " you lit <b>" + stars + "</b> stars" + (focusH >= 0.5 ? ", focused for <b>" + (Math.round(focusH * 10) / 10) + "</b> hours" : "") +
      (checks ? " and checked in on <b>" + checks + "</b> evenings" : "") + ".</div>" +
      (best && best.stars ? "<div>Your brightest day was " + Fmt.weekday(best.date) + " " + best.d + " " + name + ", with " + best.stars + " stars.</div>" : "") +
      (kg !== null && Math.abs(kg) >= 0.1 ? "<div>The scale moved " + (kg < 0 ? Fmt.kg(-kg) + " kg down" : Fmt.kg(kg) + " kg up") + ".</div>" : "") +
      (words.length ? "<div>Your words: <i>" + esc(words.join(", ")) + "</i>.</div>" : "") +
      (goods.length ? "<div>One good thing: “" + esc(goods[goods.length - 1]) + "”</div>" : "") +
      '<div class="script" style="font-size:24px;margin-top:4px">Love, Jugnu ✦</div></div></div>';
  }
  function skyMap(days, isCurrent, todayKey, monthName) {
    const W = 340, H = 250;
    let seed = days.length * 97 + days[0].date.getMonth() * 13 + days[0].date.getFullYear();
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pts = days.map((d, i) => ({ d, x: 26 + (i % 7) * 48 + (rnd() - 0.5) * 22, y: 52 + Math.floor(i / 7) * 40 + (rnd() - 0.5) * 18 }));
    const lit = pts.filter((p) => p.d.checkin);
    let svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(monthName) + ' as a night sky: one star per day">';
    for (let i = 0; i < 40; i++) svg += '<circle cx="' + (rnd() * W).toFixed(1) + '" cy="' + (rnd() * H).toFixed(1) + '" r="' + (0.4 + rnd() * 0.6).toFixed(2) + '" fill="#f4efe4" opacity="' + (0.15 + rnd() * 0.25).toFixed(2) + '"/>';
    if (lit.length > 1) svg += '<polyline points="' + lit.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ") + '" fill="none" stroke="#f4efe4" stroke-opacity=".28" stroke-width="1"/>';
    pts.forEach(({ d, x, y }) => {
      const future = isCurrent && d.key > todayKey;
      const sel = ui.lbDay === d.key;
      if (future || !d.stars) {
        svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="1.4" fill="#f4efe4" opacity="' + (future ? 0.15 : 0.4) + '"/>';
      } else {
        const r = 3.5 + Math.min(d.stars, 8) * 1.1, k = r * 0.3;
        const pts8 = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 ? k : r; return (x + Math.cos(a) * rr).toFixed(1) + "," + (y + Math.sin(a) * rr).toFixed(1); }).join(" ");
        svg += '<polygon points="' + pts8 + '" fill="' + (d.checkin ? "#F3D27A" : "#f4efe4") + '"/>';
        if (d.nova) svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (r + 5).toFixed(1) + '" fill="none" stroke="#F3D27A" stroke-opacity=".6"/>';
      }
      if (d.key === todayKey) svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="13" fill="none" stroke="#f4efe4" stroke-opacity=".35" stroke-dasharray="2 3"/>';
      if (sel) svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" fill="none" stroke="#F3D27A" stroke-width="1.5"/>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (y + 19).toFixed(1) + '" fill="#f4efe4" opacity=".45" font-size="8" text-anchor="middle" font-family="Instrument Sans, sans-serif">' + d.d + "</text>";
      if (!future) svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="17" fill="transparent" style="cursor:pointer" data-act="lb-day" data-key="' + d.key + '"><title>' + d.d + " " + esc(monthName) + "</title></circle>";
    });
    return svg + "</svg>";
  }
  function dayDetail(d) {
    const c = d.checkin, food = foodOn(d.date).reduce((a, e) => a + e.kcal, 0);
    const mood = c ? MOODS.find((m) => m[0] === c.mood) : null;
    return '<div class="card stack"><div class="row between base"><div class="caps">' + esc(Fmt.header(d.date)) + '</div><button class="link" data-act="lb-day" data-key="">Close</button></div>' +
      '<div class="serif s-28">' + d.stars + (d.stars === 1 ? " star" : " stars") + (mood ? " · " + mood[1].toLowerCase() : "") + "</div>" +
      '<div class="small muted">' + [d.focusMin ? d.focusMin + " min focus" + (d.nova ? " · supernova" : "") : "", food ? Fmt.num(food) + " kcal eaten" : "", c && c.sleep ? c.sleep + " h sleep" : ""].filter(Boolean).join(" · ") + "</div>" +
      (c && c.words && c.words.length ? '<div class="serif s-22">' + esc(c.words.join(" · ")) + "</div>" : "") +
      (c && c.good ? '<div class="small">Good thing: “' + esc(c.good) + "”</div>" : "") +
      d.notes.map((x) => '<div class="small muted">Note · ' + esc(x.text) + "</div>").join("") + "</div>";
  }
  function lookbackView() {
    const n = now(), todayKey = J.dayKey(n), today = J.dayStart(n);
    const base = new Date(today.getFullYear(), today.getMonth() + ui.lbOffset, 1);
    const y = base.getFullYear(), mo = base.getMonth(), name = J.MONTHS[mo], isCurrent = ui.lbOffset === 0;
    const days = monthDays(y, mo);
    const stars = days.reduce((a, d) => a + d.stars, 0), focusMin = days.reduce((a, d) => a + d.focusMin, 0), checks = days.filter((d) => d.checkin).length;
    let html = '<div class="row between"><div class="stack tight"><div class="caps">Look back · ' + y + '</div><div class="serif s-52">' + name + "</div></div>" +
      '<div class="month-nav"><button data-act="lb-month" data-dir="-1" aria-label="Month before">‹</button><button data-act="lb-month" data-dir="1" aria-label="Month after"' + (isCurrent ? " disabled" : "") + ">›</button></div></div>";
    if (!isCurrent) html += postcard(y, mo);
    else if (today.getDate() <= 7) {
      const prev = new Date(y, mo - 1, 1), prevDays = monthDays(prev.getFullYear(), prev.getMonth());
      if (prevDays.some((d) => d.stars || d.checkin || d.focusMin))
        html += '<div class="caps">Your ' + J.MONTHS[prev.getMonth()] + " postcard arrived</div>" + postcard(prev.getFullYear(), prev.getMonth());
    }
    html += '<div class="sky-map"><div class="label">' + name + " · " + stars + " stars</div>" + skyMap(days, isCurrent, todayKey, name) + "</div>" +
      '<div class="tiny muted" style="margin-top:-12px">One star per day: bigger means more blocks done. Gold stars are days you checked in, joined into this month\'s constellation; a ring is a supernova. Tap a day.</div>';
    const sel = ui.lbDay && days.find((d) => d.key === ui.lbDay);
    if (sel) html += dayDetail(sel);
    html += '<div class="card"><div class="stats"><div><div class="n">' + stars + '</div><div class="l">stars</div></div><div><div class="n">' + (Math.round((focusMin / 60) * 10) / 10) +
      '</div><div class="l">hours of focus</div></div><div><div class="n">' + checks + '</div><div class="l">check-ins</div></div></div></div>';
    if (isCurrent) {
      const ago = new Date(today.getFullYear(), today.getMonth() - 1, today.getDate(), 12);
      const agoKey = J.dayKey(ago), agoC = S.checkins[agoKey], agoPlan = S.plans[agoKey];
      if (agoC || agoPlan) {
        html += '<div class="card stack"><div class="caps">A month ago today</div>' +
          (agoC && agoC.words && agoC.words.length ? '<div class="serif s-28">' + esc(agoC.words.join(" · ")) + "</div>" : "") +
          (agoC && agoC.good ? '<div class="small">“' + esc(agoC.good) + "”</div>" : "") +
          (agoPlan ? '<div class="small muted">You lit ' + agoPlan.blocks.filter((b) => b.status === "done").length + " stars that day.</div>" : "") + "</div>";
      }
    }
    const goods = days.filter((d) => d.checkin && d.checkin.good).reverse();
    html += '<div class="card pad-16"><div class="caps" style="margin-bottom:6px">Jar of good things</div>' +
      (goods.length ? goods.slice(0, 14).map((d) => '<div class="jar-note"><div class="serif s-22">“' + esc(d.checkin.good) + '”</div><div class="tiny muted">' + esc(Fmt.weekday(d.date)) + " " + d.d + " " + name + "</div></div>").join("")
        : '<div class="small muted">Empty for now. Each evening\'s check-in drops one good thing in here.</div>') + "</div>";
    const words = wordCounts(days);
    if (words.length) {
      const max = words[0][1];
      html += '<div class="card stack"><div class="caps">Your words this month</div><div class="wordcloud">' + words.slice(0, 14).map(([w, c]) =>
        '<span style="font-size:' + Math.round(17 + (c / max) * 17) + 'px">' + esc(w) + "</span>").join("") + "</div></div>";
    }
    const notes = days.flatMap((d) => d.notes).reverse();
    if (notes.length) html += '<div class="card pad-16"><div class="caps" style="margin-bottom:6px">Notes</div>' + notes.slice(0, 20).map((x) =>
      '<div class="jar-note"><div class="small">' + esc(x.text) + '</div><div class="tiny muted">' + esc(Fmt.dayMonthShort(x.time)) + " · " + Fmt.time(x.time) + "</div></div>").join("") + "</div>";
    if (S.starredQuotes.length) html += '<div class="card pad-16"><div class="caps" style="margin-bottom:6px">Lines you kept</div>' + S.starredQuotes.map((i) => J.QUOTES[i]).filter(Boolean).map((q) =>
      '<div class="jar-note"><div class="serif s-22">' + esc(q.t) + '</div><div class="tiny muted">' + esc(q.s) + "</div></div>").join("") + "</div>";
    if (isCurrent) html += '<div class="tiny muted" style="text-align:center">Your ' + name + " postcard arrives on 1 " + J.MONTHS[(mo + 1) % 12] + ".</div>";
    return html;
  }

  // ---------- Events ----------
  document.addEventListener("click", async (ev) => {
    const el = ev.target.closest("[data-act]");
    if (!el) return;
    const act = el.dataset.act;
    const n = now();
    switch (act) {
      case "tab": ui.tab = el.dataset.tab; if (ui.tab === "log") ui.logOffset = 0; render(); window.scrollTo(0, 0); break;
      case "quick": openSheet("quick"); break;
      case "close": closeSheet(); break;
      case "auth-mode": ui.authMode = el.dataset.mode; ui.authErr = ""; ui.authMsg = ""; render(); break;
      case "forgot": {
        const email = ($('input[name="email"]') || {}).value;
        if (!email) { ui.authErr = "Type your email above first, then tap Forgot password."; render(); break; }
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        ui.authErr = error ? error.message : ""; ui.authMsg = error ? "" : "Check your email for a link to set a new password.";
        render(); break;
      }
      case "seg": {
        const wrap = el.closest("[data-seg]");
        wrap.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === el));
        const hidden = wrap.nextElementSibling;
        if (hidden) hidden.value = el.dataset.value;
        if (el.dataset.name === "goal") { const g = $('[data-section-body="goal"]'); if (g) g.classList.toggle("hidden", el.dataset.value !== "lose"); }
        break;
      }
      case "day": {
        el.classList.toggle("on");
        const form = el.closest("form");
        const days = Array.from(form.querySelectorAll("[data-act='day'].on")).map((b) => b.dataset.day);
        form.querySelector('input[name="workDays"]').value = days.join(",");
        break;
      }
      case "start-day": {
        const sgn = ui.suggestion;
        const blocks = sgn.blocks.map((b) => Object.assign({}, b, { status: b.status === "suggested" ? "planned" : b.status }));
        S.plans[sgn.key] = { wokeAt: sgn.wokeAt, accepted: true, blocks };
        ui.suggestion = null;
        save(); render(); toast("Your day is set. Go twinkle ✦"); break;
      }
      case "replan": delete S.plans[J.dayKey(n)]; ui.suggestion = null; save(); render(); break;
      case "block-done": setBlock(n, el.dataset.id, (b) => { b.status = "done"; }); render(); toast("Star earned ✦"); break;
      case "move-now": ev.stopPropagation(); moveToNow(el.dataset.id); render(); break;
      case "block": {
        const plan = planFor(n);
        const block = plan && plan.blocks.find((b) => b.id === el.dataset.id);
        if (block) openSheet("block", { block });
        break;
      }
      case "b-moves": closeSheet(() => { ui.tab = "move"; render(); }); break;
      case "b-done": setBlock(n, ui.sheet.block.id, (b) => { b.status = "done"; }); closeSheet(() => toast("Star earned ✦")); break;
      case "b-undo": setBlock(n, ui.sheet.block.id, (b) => { b.status = "planned"; }); closeSheet(); break;
      case "b-skip": setBlock(n, ui.sheet.block.id, (b) => { b.status = "skipped"; }); closeSheet(); break;
      case "b-push": setBlock(n, ui.sheet.block.id, (b) => { const s = 30 * 60000; b.start = new Date(new Date(b.start).getTime() + s).toISOString(); b.end = new Date(new Date(b.end).getTime() + s).toISOString(); b.status = "planned"; }); closeSheet(); break;
      case "b-now": moveToNow(ui.sheet.block.id); closeSheet(); break;
      case "ate-plan": {
        const slot = el.dataset.slot;
        const day = ui.tab === "log" && !ui.sheet ? J.addDays(midday(n), ui.logOffset) : n;
        const time = el.dataset.past ? J.at(J.dayStart(day), J.SLOT[slot].time) : n;
        if (ui.sheet) closeSheet(() => { logPlanned(slot, day, time); render(); });
        else { logPlanned(slot, day, time); render(); }
        break;
      }
      case "food": {
        const day = ui.tab === "log" && !ui.sheet ? J.addDays(midday(n), ui.logOffset) : n;
        const data = { slot: el.dataset.slot || J.slotAt(n), date: day, past: J.dayKey(day) !== J.dayKey(n), text: "", items: [] };
        if (ui.sheet) closeSheet(() => openSheet("food", data)); else openSheet("food", data);
        break;
      }
      case "food-use-plan": {
        const sh = ui.sheet;
        const planned = plannedFor(sh.slot, sh.date);
        sh.text = J.planSummary(planned);
        sh.items = planned.map((x) => ({ id: J.newID(), raw: x.food.name.toLowerCase(), food: x.food, amount: x.amount }));
        renderSheet(); break;
      }
      case "food-amt": {
        const it = ui.sheet.items.find((x) => x.id === el.dataset.id);
        if (it && it.food) { const step = J.unitStep(it.food.unit); it.amount = Math.max(step, Math.round((it.amount + step * +el.dataset.dir) * 100) / 100); refreshFound(); }
        break;
      }
      case "food-pick": {
        const foodSheetState = ui.sheet;
        const it = foodSheetState.items.find((x) => x.id === el.dataset.id);
        ui.sheet = { kind: "picker", q: it && it.food ? "" : (it ? it.raw : ""), back: foodSheetState, itemId: el.dataset.id };
        if (!J.searchFoods(ui.sheet.q).length) ui.sheet.q = "";
        renderSheet(); setTimeout(() => { const q = $('[data-act="picker-q"]'); if (q) q.focus(); }, 50); break;
      }
      case "picker-choose": {
        const food = J.FOOD_BY_ID[el.dataset.food];
        const back = ui.sheet.back;
        const it = back.items.find((x) => x.id === ui.sheet.itemId);
        if (it && food) { if (!it.food || it.food.unit !== food.unit) it.amount = food.typical; it.food = food; }
        ui.sheet = back; renderSheet(); break;
      }
      case "food-add": addFood(); break;
      case "weigh": if (ui.sheet) closeSheet(() => openSheet("weigh")); else openSheet("weigh"); break;
      case "weigh-save": {
        const kg = parseFloat(($('[data-act="weigh-kg"]', sheetRoot) || {}).value);
        if (!(kg >= 30 && kg <= 250)) { toast("Please check the number"); break; }
        const key = J.dayKey(n);
        S.weights = S.weights.filter((w) => J.dayKey(w.date) !== key);
        S.weights.push({ id: J.newID(), date: n.toISOString(), kg: Math.round(kg * 10) / 10 });
        S.weights.sort((a, b) => new Date(a.date) - new Date(b.date));
        save(); closeSheet(() => toast("Weight saved")); break;
      }
      case "go-move": closeSheet(() => { ui.tab = "move"; render(); }); break;
      case "ex": {
        const key = J.dayKey(n);
        const set = new Set(S.workoutChecks[key] || []);
        const i = +el.dataset.i;
        if (set.has(i)) set.delete(i); else set.add(i);
        S.workoutChecks[key] = Array.from(set);
        save(); render(); break;
      }
      case "finish-workout": finishWorkout(n); render(); break;
      case "log-day": ui.logOffset = Math.min(0, ui.logOffset + +el.dataset.dir); render(); break;
      case "entry": {
        const entry = S.foodLog.find((e) => e.id === el.dataset.id);
        if (entry) openSheet("entry", { entry });
        break;
      }
      case "e-amt": {
        const e = S.foodLog.find((x) => x.id === ui.sheet.entry.id);
        if (e && e.unit) {
          const step = J.unitStep(e.unit), amount = e.amount + step * +el.dataset.dir;
          if (amount > 0) { const k = amount / e.amount; e.kcal *= k; e.protein *= k; e.amount = amount; save(); }
        }
        closeSheet(); break;
      }
      case "e-remove": S.foodLog = S.foodLog.filter((x) => x.id !== ui.sheet.entry.id); save(); closeSheet(); break;
      case "star-quote": {
        const i = +el.dataset.i;
        S.starredQuotes = S.starredQuotes.includes(i) ? S.starredQuotes.filter((x) => x !== i) : S.starredQuotes.concat(i);
        save(); render(); toast(S.starredQuotes.includes(i) ? "Kept in Look back ✦" : "Removed");
        break;
      }
      case "go-focus": if (ui.sheet) closeSheet(() => { ui.tab = "focus"; render(); window.scrollTo(0, 0); }); else { ui.tab = "focus"; render(); window.scrollTo(0, 0); } break;
      case "b-focus": closeSheet(() => { ui.tab = "focus"; ui.focusLabel = "Study"; render(); window.scrollTo(0, 0); }); break;
      case "checkin": if (ui.sheet) closeSheet(openCheckin); else openCheckin(); break;
      case "b-checkin": closeSheet(openCheckin); break;
      case "ci-set": ui.sheet.c[el.dataset.k] = +el.dataset.v; renderSheet(); break;
      case "ci-save": saveCheckin(); break;
      case "note": { const open = () => openSheet("note", { text: "" }); if (ui.sheet) closeSheet(open); else open(); break; }
      case "note-save": {
        const text = (ui.sheet.text || "").trim();
        if (!text) { toast("Write something first"); break; }
        S.notes.push({ id: J.newID(), time: now().toISOString(), text });
        save(); closeSheet(() => toast("Note saved"));
        break;
      }
      case "music-love": {
        const id = el.dataset.id, loved = S.music.loved;
        S.music.loved = loved.includes(id) ? loved.filter((x) => x !== id) : loved.concat(id);
        delete S.music.skipped[id];
        save(); render(); break;
      }
      case "music-skip": {
        const id = el.dataset.id;
        S.music.skipped[id] = J.dayKey(J.addDays(midday(n), 3));
        S.music.loved = S.music.loved.filter((x) => x !== id);
        save(); render(); toast("Set aside for three days"); break;
      }
      case "focus-len": ui.focusLen = +el.dataset.m; render(); break;
      case "focus-start": startFocus(); break;
      case "focus-stop": openSheet("focus-stop"); break;
      case "focus-end": closeSheet(() => completeFocus(true)); break;
      case "focus-again": ui.focusResult = null; render(); break;
      case "chip-food": {
        const f = J.FOOD_BY_ID[el.dataset.food], sh = ui.sheet;
        if (!f || !sh) break;
        sh.text = (sh.text ? sh.text.replace(/[,\s]+$/, "") + ", " : "") + f.name.toLowerCase();
        sh.items = J.parseFood(sh.text);
        const ta = $('[data-act="food-text"]', sheetRoot);
        if (ta) ta.value = sh.text;
        const usePlan = $('[data-act="food-use-plan"]', sheetRoot);
        if (usePlan) usePlan.classList.add("hidden");
        refreshFound(); break;
      }
      case "lb-month": ui.lbOffset = Math.min(0, ui.lbOffset + +el.dataset.dir); ui.lbDay = null; render(); break;
      case "lb-day": ui.lbDay = el.dataset.key || null; render(); break;
      case "signout": {
        if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; await push(); }
        const key = localKey();
        try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
        await sb.auth.signOut();
        user = null; S = null; ui.tab = "home"; render(); break;
      }
    }
  });
  function openCheckin() {
    const ex = S.checkins[J.dayKey(now())];
    const c = ex ? { mood: ex.mood, energy: ex.energy, stress: ex.stress, sleep: ex.sleep || 7, good: ex.good || "", words: (ex.words || []).concat("", "", "").slice(0, 3) }
      : { mood: null, energy: null, stress: null, sleep: 7, good: "", words: ["", "", ""] };
    openSheet("checkin", { c });
  }
  function moveToNow(id) {
    setBlock(now(), id, (b) => {
      const len = new Date(b.end) - new Date(b.start), start = J.roundUp(now(), 15);
      b.start = start.toISOString(); b.end = new Date(start.getTime() + len).toISOString(); b.status = "planned";
    });
  }

  document.addEventListener("input", (ev) => {
    const el = ev.target;
    const act = el.dataset && el.dataset.act;
    if (act === "food-text") {
      ui.sheet.text = el.value;
      ui.sheet.items = J.parseFood(el.value);
      refreshFound();
      const usePlan = $('[data-act="food-use-plan"]', sheetRoot);
      if (usePlan) usePlan.classList.toggle("hidden", !!el.value);
    } else if (act === "food-manual") {
      const it = ui.sheet.items.find((x) => x.id === el.dataset.id);
      if (it) it.manual = el.value;
      const keep = el.selectionStart;
      refreshFound();
      const again = $('[data-act="food-manual"][data-id="' + el.dataset.id + '"]', sheetRoot);
      if (again) { again.focus(); try { again.setSelectionRange(keep, keep); } catch (e) { /* number inputs can't set a caret */ } }
    } else if (act === "focus-label") {
      ui.focusLabel = el.value;
    } else if (act === "ci-good") {
      ui.sheet.c.good = el.value;
    } else if (act === "ci-word") {
      ui.sheet.c.words[+el.dataset.i] = el.value;
    } else if (act === "note-text") {
      ui.sheet.text = el.value;
    } else if (act === "picker-q") {
      ui.sheet.q = el.value;
      const list = $("#picker-list", sheetRoot);
      if (list) list.innerHTML = pickerList(el.value);
    } else if (act === "weigh-kg") {
      const kg = parseFloat(el.value), t = $("#weigh-target", sheetRoot);
      if (t && kg >= 30) t.textContent = "Daily target at this weight: " + Fmt.num(J.calorieTarget(S.profile, kg, now())) + " kcal";
    }
  });
  document.addEventListener("change", (ev) => {
    const el = ev.target;
    const act = el.dataset && el.dataset.act;
    if (act === "food-slot") { ui.sheet.slot = el.value; renderSheet(); }
    else if (act === "ci-sleep") { ui.sheet.c.sleep = +el.value; }
    else if (act === "wake" && el.value) {
      const n = now(), woke = J.at(J.dayStart(n), el.value);
      ui.suggestion = { key: J.dayKey(n), wokeAt: woke.toISOString(), blocks: J.suggestDay(n, woke, S.routine) };
      render();
    } else if (act === "toggle-section") {
      const body = $('[data-section-body="' + el.dataset.section + '"]');
      if (body) body.classList.toggle("hidden", !el.checked);
    }
  });
  document.addEventListener("submit", async (ev) => {
    const form = ev.target;
    ev.preventDefault();
    if (form.dataset.form === "auth") {
      const email = form.email.value.trim(), password = form.password.value;
      ui.authErr = ""; ui.authMsg = "";
      const button = form.querySelector("button[type=submit]");
      button.disabled = true;
      if (ui.authMode === "signup") {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) ui.authErr = friendlyAuthError(error);
        else if (!data.session) { ui.authMsg = "Almost there: check your email and tap the link to confirm, then sign in here."; ui.authMode = "signin"; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) ui.authErr = friendlyAuthError(error);
      }
      render();
    } else if (form.dataset.form === "recovery") {
      const { error } = await sb.auth.updateUser({ password: form.password.value });
      if (error) { ui.authErr = friendlyAuthError(error); render(); return; }
      ui.recovery = false; ui.authErr = ""; toast("Password saved"); render();
    } else if (form.dataset.form === "profile") {
      const result = readProfileForm(form);
      if (typeof result === "string") { ui.formErr = result; render(); window.scrollTo(0, document.body.scrollHeight); return; }
      ui.formErr = "";
      const first = !S.profile;
      S.profile = result.profile;
      S.routine = result.routine;
      if (first) S.weights = [{ id: J.newID(), date: now().toISOString(), kg: result.startKg }];
      else if (Math.abs(result.startKg - currentWeight()) >= 0.05) {
        const key = J.dayKey(now());
        S.weights = S.weights.filter((w) => J.dayKey(w.date) !== key);
        S.weights.push({ id: J.newID(), date: now().toISOString(), kg: result.startKg });
      }
      ui.suggestion = null;
      save();
      ui.tab = "home"; render(); window.scrollTo(0, 0);
      toast(first ? "Welcome, " + S.profile.name + " ✦" : "Saved");
    }
  });
  function friendlyAuthError(error) {
    const m = (error && error.message) || "";
    if (/invalid login/i.test(m)) return "That email and password don't match. Try again, or tap Forgot password.";
    if (/already registered|already exists/i.test(m)) return "This email already has an account. Sign in instead.";
    if (/password/i.test(m) && /6|short|weak/i.test(m)) return "Please use a password with at least 6 characters.";
    if (/email not confirmed/i.test(m)) return "Please confirm your email first: check your inbox for the link.";
    if (/rate limit/i.test(m)) return "Too many tries just now. Please wait a few minutes and try again.";
    return m || "Something went wrong. Please try again.";
  }

  // ---------- Start ----------
  async function signedIn(sessionUser) {
    user = { id: sessionUser.id, email: sessionUser.email };
    await loadState();
    render();
  }
  async function start() {
    applySky();
    if (!sb) {
      user = { id: "local", email: null };
      await loadState();
      render();
    } else {
      app.innerHTML = '<div class="auth"><div class="serif s-46">Jugnu</div><div class="muted">Waking up…</div></div>';
      sb.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") { ui.recovery = true; if (session && session.user && (!user || user.id !== session.user.id)) signedIn(session.user); else render(); return; }
        if (event === "SIGNED_IN" && session && (!user || user.id !== session.user.id)) { setTimeout(() => signedIn(session.user), 0); }
        if (event === "SIGNED_OUT") { user = null; S = null; render(); }
      });
      const { data } = await sb.auth.getSession();
      if (data.session) await signedIn(data.session.user);
      else if (!user) render();
    }
    setInterval(() => {
      applySky();
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (!ui.sheet && !typing && user && S && S.profile && ui.tab !== "me" && ui.tab !== "focus") render();
    }, 30000);
    // The focus timer: a second-by-second clock, and the star when time is up (even if you were on another screen).
    setInterval(() => {
      if (!S || !S.focusRun) return;
      if (focusRemaining() <= 0) completeFocus(false);
      else { const el = $("#focus-timer"); if (el) el.textContent = clock(focusRemaining()); }
    }, 1000);
    document.addEventListener("visibilitychange", () => {
      if (!S) return;
      if (document.hidden) {
        if (S.focusRun) { S.focusRun.away = (S.focusRun.away || 0) + 1; save(); }
      } else {
        applySky();
        if (S.focusRun && focusRemaining() <= 0) completeFocus(false);
        else if (!ui.sheet && user && S.profile) render();
      }
    });
    // A soft ripple in the sky wherever you tap.
    const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still) document.addEventListener("pointerdown", (e) => {
      const fx = $("#sky-fx");
      if (!fx || fx.querySelectorAll("b").length > 4) return;
      const b = document.createElement("b");
      b.style.left = e.clientX + "px";
      b.style.top = e.clientY + "px";
      fx.appendChild(b);
      setTimeout(() => b.remove(), 1500);
    }, { passive: true });
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }
  start();
})();
