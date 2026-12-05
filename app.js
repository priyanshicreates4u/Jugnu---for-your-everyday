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
  const ui = { tab: "home", logOffset: 0, sheet: null, authMode: "signin", authMsg: "", authErr: "", recovery: false, sync: "saved", suggestion: null };

  // ---------- Small helpers ----------
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const now = () => new Date();
  const $ = (sel, root) => (root || document).querySelector(sel);
  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>',
    move: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="2"/><path d="m7 21 3-6 3 2 1 4M10 15l1-5 4 2 3-1M11 10 8 11l-2 3"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3.2"/></svg>',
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
    return { version: 1, profile: null, routine: defaultRoutine(), plans: {}, foodLog: [], weights: [], workoutChecks: {}, updatedAt: 0 };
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
    else if (ui.tab === "log") body = logView();
    else if (ui.tab === "move") body = moveView();
    else body = meView();
    app.innerHTML = '<main class="screen">' + body + "</main>" + tabBar();
  }

  function tabBar() {
    const t = (id, label) => '<button class="tab' + (ui.tab === id ? " on" : "") + '" data-act="tab" data-tab="' + id + '">' + ICONS[id] + "<span>" + label + '</span><i class="pip"></i></button>';
    return '<nav class="tabbar"><div class="in">' + t("home", "Home") + t("log", "Log") +
      '<div style="flex:1"><button class="plus" data-act="quick" aria-label="Quick add">' + ICONS.plus + "</button></div>" +
      t("move", "Move") + t("me", "Me") + "</div></nav>";
  }

  // ----- Sign in -----
  function authView() {
    const up = ui.authMode === "signup";
    return '<div class="auth">' +
      '<img src="icons/icon-192.png" alt="" width="64" height="64" style="border-radius:16px">' +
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
    if (plan && plan.accepted) {
      html += rightNowCard(plan, n) + mealsCard(n) + '<div class="card stack" style="gap:14px">' + weekStars(n) + '<div class="hr"></div>' + quoteBlock(n) + "</div>" + todayList(plan, n);
    } else {
      html += planMyDayCard(n) + mealsCard(n) + '<div class="card">' + quoteBlock(n) + "</div>";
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
    return '<div class="stack"><div class="caps">Today\'s line</div><div class="serif s-28">' + esc(q.t) + "</div>" +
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
    let html = '<div class="caps">' + esc(Fmt.header(n)) + "</div>";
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
    return '<div class="stack tight"><div class="caps">You</div><div class="serif s-52">' + esc(S.profile.name) + "</div></div>" +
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
    return '<div class="caps" style="margin-bottom:6px">Quick add</div><div class="action-list">' +
      row("food", "Log food", "Type what you ate", ' data-slot="' + slot + '"') +
      (planned.length && !isLogged(slot, n) ? row("ate-plan", "I ate my planned " + J.SLOT[slot].name.toLowerCase(), J.planSummary(planned), ' data-slot="' + slot + '"') : "") +
      row("weigh", "Weigh in", "Last: " + Fmt.kg(currentWeight()) + " kg") +
      row("go-move", "Today's workout", w.kind === "session" ? w.session.title + " · " + w.note : w.kind === "rest" ? "Rest day" : "Easy stretch") +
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
      case "signout": {
        if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; await push(); }
        const key = localKey();
        try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
        await sb.auth.signOut();
        user = null; S = null; ui.tab = "home"; render(); break;
      }
    }
  });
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
      if (!ui.sheet && !typing && user && S && S.profile && ui.tab !== "me") render();
    }, 30000);
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }
  start();
})();
