// Jugnu's logic: the sky, the day planner, the workout and meal plans, food parsing and targets.
// No screen code here; app.js draws everything.
(function () {
  "use strict";
  const D = window.JUGNU_DATA;

  // ---------- Time helpers ----------
  const pad = (n) => String(n).padStart(2, "0");
  const MIN = 60 * 1000;

  /** "HH:MM" → minutes after midnight */
  function hm(text) {
    const [h, m] = String(text || "0:0").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }
  function hmText(minutes) {
    const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ":" + pad(m % 60);
  }
  /** That clock time on the given calendar day */
  function at(day, text) {
    const d = new Date(day);
    d.setHours(0, 0, 0, 0);
    return new Date(d.getTime() + hm(text) * MIN);
  }
  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }
  /** Days turn over at 4 AM, so a late night still counts as the same day. */
  function dayStart(date) {
    return startOfDay(new Date(new Date(date).getTime() - 4 * 60 * MIN));
  }
  function dayKey(date) {
    const d = dayStart(date);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function fromKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  function roundUp(date, step) {
    const d = new Date(date);
    d.setSeconds(0, 0);
    const extra = (step - (d.getMinutes() % step)) % step;
    return new Date(d.getTime() + extra * MIN);
  }
  function nextMonday(from) {
    const d = startOfDay(from || new Date());
    const ahead = (8 - d.getDay()) % 7; // getDay: 0 Sunday, 1 Monday
    return addDays(d, ahead);
  }
  function minutesBetween(a, b) {
    return Math.round((new Date(b) - new Date(a)) / MIN);
  }

  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const Fmt = {
    time(d) {
      d = new Date(d);
      const h = d.getHours() % 12 || 12;
      return h + ":" + pad(d.getMinutes()) + " " + (d.getHours() < 12 ? "AM" : "PM");
    },
    short(d) {
      d = new Date(d);
      return (d.getHours() % 12 || 12) + ":" + pad(d.getMinutes());
    },
    range(a, b) { return Fmt.short(a) + " – " + Fmt.short(b); },
    dayMonth(d) { d = new Date(d); return d.getDate() + " " + MONTHS[d.getMonth()]; },
    dayMonthShort(d) { d = new Date(d); return d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3); },
    weekday(d) { return WEEKDAYS[new Date(d).getDay()]; },
    header(d) { return Fmt.weekday(d) + " · " + Fmt.dayMonth(d); },
    duration(minutes) {
      const h = Math.floor(minutes / 60), m = minutes % 60;
      if (h === 0) return m + " min";
      if (m === 0) return h + " h";
      return h + " h " + m + " min";
    },
    num(n) { return Math.round(n).toLocaleString("en-IN"); },
    kg(n) { return (Math.round(n * 10) / 10).toFixed(1); },
  };

  // ---------- Sky ----------
  const STOPS = [
    [0, 0x0c0c12], [270, 0x0e0d1a], [345, 0x2d2547], [405, 0xf3c9c4], [480, 0xfbeae4], [630, 0xfff6d8],
    [870, 0xfff1cc], [990, 0xfde1cf], [1080, 0xf7c9cf], [1140, 0xd7e3f4], [1200, 0xa9bce0], [1240, 0x233055],
    [1275, 0x0c0c12], [1410, 0x12112a], [1440, 0x0c0c12],
  ].map(([m, c]) => [m, [(c >> 16) & 255, (c >> 8) & 255, c & 255]]);

  function rgbAt(minute) {
    let m = minute % 1440;
    if (m < 0) m += 1440;
    for (let i = 0; i < STOPS.length - 1; i++) {
      const [am, ac] = STOPS[i], [bm, bc] = STOPS[i + 1];
      if (m >= am && m <= bm) {
        const t = bm > am ? (m - am) / (bm - am) : 0;
        return ac.map((v, k) => v + (bc[k] - v) * t);
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  const css = (c) => "rgb(" + c.map((v) => Math.round(v)).join(",") + ")";
  function luminance(c) {
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }
  function phaseAt(minute) {
    if (minute >= 300 && minute < 600) return ["sunrise", "Sunrise"];
    if (minute >= 600 && minute < 960) return ["day", "Day"];
    if (minute >= 960 && minute < 1110) return ["golden", "Golden hour"];
    if (minute >= 1110 && minute < 1230) return ["blue", "Blue hour"];
    return ["night", "Night"];
  }
  const PALETTES = {
    night: { ink: "#F4EFE4", muted: "#A29FB0", surface: "22,22,31", line: "rgba(244,239,228,.2)", accent: "#F3D27A", onAccent: "#0C0C12", dark: true },
    sunrise: { ink: "#2A1B18", muted: "#7A5C55", surface: "255,247,243", line: "rgba(42,27,24,.18)", accent: "#E97B5F", onAccent: "#2A1B18" },
    day: { ink: "#231C0B", muted: "#6E6346", surface: "255,252,240", line: "rgba(35,28,11,.18)", accent: "#F2BE22", onAccent: "#231C0B" },
    golden: { ink: "#2B160E", muted: "#7C5444", surface: "255,241,231", line: "rgba(43,22,14,.18)", accent: "#F08A4B", onAccent: "#2B160E" },
    blue: { ink: "#101C33", muted: "#4C5D7A", surface: "238,243,251", line: "rgba(16,28,51,.18)", accent: "#3E63B5", onAccent: "#FFFFFF" },
  };
  /** The sky right now at the top, fading into the sky 90 minutes ahead at the bottom. */
  function sky(date, lookAhead = 90) {
    const d = new Date(date);
    const minute = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    const top = rgbAt(minute);
    const [phase, phaseName] = phaseAt(Math.floor(minute));
    const dark = luminance(top) < 0.18;
    const p = dark ? PALETTES.night : PALETTES[phase === "night" ? "blue" : phase];
    return Object.assign({}, p, {
      phase, phaseName, dark: !!dark,
      top: css(top), middle: css(rgbAt(minute + lookAhead * 0.35)), bottom: css(rgbAt(minute + lookAhead)),
    });
  }

  // ---------- Foods ----------
  const UNITS = {
    roti: { counted: true }, piece: { counted: true }, slice: { counted: true }, scoop: { counted: true }, fistful: { counted: true },
    katori: { ml: 150 }, bowl: { ml: 150 }, plate: { ml: 300 }, glass: { ml: 250 }, cup: { ml: 150 }, tsp: { ml: 5 }, tbsp: { ml: 15 },
    g: {},
  };
  function formatAmount(v) {
    if (Math.abs(v - 0.5) < 0.001) return "½";
    if (Math.abs(v - Math.round(v)) < 0.001) return String(Math.round(v));
    if (Math.abs(v * 2 - Math.round(v * 2)) < 0.001) return Math.floor(v) + "½";
    return v.toFixed(1);
  }
  function unitLabel(unit, amount) {
    const n = formatAmount(amount), one = Math.abs(amount - 1) < 0.001;
    switch (unit) {
      case "g": return n + " g";
      case "roti": return n + " roti";
      case "piece": return one ? "1 piece" : n + " pieces";
      case "slice": return one ? "1 slice" : n + " slices";
      case "scoop": return one ? "1 scoop" : n + " scoops";
      case "fistful": return one ? "a fistful" : n + " fistfuls";
      case "katori": return n + " katori";
      case "bowl": return one ? "1 bowl" : n + " bowls";
      case "plate": return one ? "1 plate" : n + " plates";
      case "glass": return one ? "1 glass" : n + " glasses";
      case "cup": return one ? "1 cup" : n + " cups";
      default: return n + " " + unit;
    }
  }
  function unitStep(unit) { return unit === "g" ? 25 : unit === "tsp" || unit === "tbsp" ? 1 : 0.5; }

  const FOODS = D.foods;
  const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));
  function normalise(text) {
    return String(text).toLowerCase()
      .replace(/(\d)([a-z])/g, "$1 $2")
      .replace(/[^a-z0-9.\s]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/^\.+|\.+$/g, ""))
      .filter(Boolean);
  }
  const PHRASES = {};
  let LONGEST = 1;
  for (const f of FOODS) {
    for (const p of [f.name, ...f.aliases]) {
      const words = normalise(p);
      const key = words.join(" ");
      if (key && !PHRASES[key]) PHRASES[key] = f;
      LONGEST = Math.max(LONGEST, words.length);
    }
  }
  function searchFoods(text) {
    const q = normalise(text).join(" ");
    if (!q) return FOODS.slice();
    const scored = [];
    for (const f of FOODS) {
      const names = [f.name, ...f.aliases].map((n) => normalise(n).join(" "));
      let s = null;
      if (names.includes(q)) s = 0;
      else if (names.some((n) => n.startsWith(q))) s = 1;
      else if (names.some((n) => n.includes(q))) s = 2;
      if (s !== null) scored.push([f, s]);
    }
    return scored.sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }

  // ---------- Food parser ----------
  const NUMBER_WORDS = {
    a: 1, an: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5, panch: 5,
    six: 6, chhe: 6, seven: 7, eight: 8, ten: 10, half: 0.5, aadha: 0.5, adha: 0.5, aadhi: 0.5, adhi: 0.5, quarter: 0.25,
    dedh: 1.5, dhai: 2.5, dhaai: 2.5, couple: 2,
  };
  const UNIT_WORDS = {
    katori: "katori", katoris: "katori", kathori: "katori", bowl: "bowl", bowls: "bowl", plate: "plate", plates: "plate",
    glass: "glass", glasses: "glass", gilas: "glass", cup: "cup", cups: "cup", mug: "cup", tsp: "tsp", teaspoon: "tsp",
    teaspoons: "tsp", chammach: "tsp", tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp", spoon: "tbsp", spoons: "tbsp",
    piece: "piece", pieces: "piece", pc: "piece", pcs: "piece", slice: "slice", slices: "slice", scoop: "scoop", scoops: "scoop",
    fistful: "fistful", handful: "fistful", handfuls: "fistful", mutthi: "fistful", muthi: "fistful",
    g: "g", gm: "g", gms: "g", gram: "g", grams: "g", ml: "g",
  };
  const SIZE_WORDS = { small: 0.75, chhota: 0.75, chota: 0.75, medium: 1, big: 1.5, large: 1.5, bada: 1.5, full: 1 };
  const FILLER = new Set(["of", "ki", "ka", "ke", "some", "little", "thoda", "thodi", "bit", "homemade", "ghar", "wala", "wali",
    "mein", "in", "the", "my", "had", "ate", "khaya", "khayi", "for", "lunch", "dinner", "breakfast", "snack", "x", "approx", "about", "around"]);

  function numberOf(word) {
    if (/^\d+(\.\d+)?$/.test(word)) return parseFloat(word);
    const parts = word.split("/");
    if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1]) && +parts[1] !== 0) return parts[0] / parts[1];
    return Object.prototype.hasOwnProperty.call(NUMBER_WORDS, word) ? NUMBER_WORDS[word] : null;
  }
  function chunks(text) {
    let t = String(text).toLowerCase();
    t = t.replace(/(\d+)\s+and\s+(a\s+)?half/g, "$1.5");
    t = t.replace(/(\d)\s*½/g, "$1.5").replace(/½/g, " 0.5 ");
    return t.replace(/[,;+&\n]|\band\b|\baur\b|\bthen\b/g, "|").split("|").map((s) => s.trim()).filter(Boolean);
  }
  function longestMatch(words, i) {
    const max = Math.min(LONGEST, words.length - i);
    for (let len = max; len >= 1; len--) {
      const slice = words.slice(i, i + len);
      if (numberOf(slice[0]) !== null || UNIT_WORDS[slice[0]]) return null;
      const f = PHRASES[slice.join(" ")];
      if (f) return [f, len];
      const last = slice[len - 1];
      if (last.length > 3 && last.endsWith("s")) {
        const a = slice.slice(0, -1).concat(last.slice(0, -1)).join(" ");
        if (PHRASES[a]) return [PHRASES[a], len];
        if (last.endsWith("es")) {
          const b = slice.slice(0, -1).concat(last.slice(0, -2)).join(" ");
          if (PHRASES[b]) return [PHRASES[b], len];
        }
      }
    }
    return null;
  }
  function amountIn(food, count, typed) {
    if (!typed) {
      if (count == null) return food.typical;
      if (food.unit === "g") return count >= 10 ? count : count * food.typical;
      return count;
    }
    const n = count == null ? 1 : count;
    if (typed === food.unit) return n;
    if (typed === "g") return food.grams ? n / food.grams : food.typical;
    const tml = UNITS[typed] && UNITS[typed].ml;
    if (tml) {
      const fml = UNITS[food.unit] && UNITS[food.unit].ml;
      if (fml) return (n * tml) / fml;
      if (food.grams) return (n * tml) / food.grams;
      return n;
    }
    if (UNITS[food.unit] && UNITS[food.unit].counted) return n;
    if (food.unit === "g") return n * food.typical;
    return n;
  }
  let uid = 0;
  const newID = () => Date.now().toString(36) + "-" + (uid++).toString(36) + "-" + Math.random().toString(36).slice(2, 7);

  function parseChunk(chunk) {
    const words = normalise(chunk);
    const results = [];
    let count = null, unit = null, size = 1, lastExplicit = true;
    const unknown = [];
    let i = 0;
    while (i < words.length) {
      const w = words[i];
      const match = longestMatch(words, i);
      if (match) {
        const [food, len] = match;
        results.push({ id: newID(), raw: words.slice(i, i + len).join(" "), food, amount: amountIn(food, count, unit) * size });
        lastExplicit = count != null || unit != null;
        count = null; unit = null; size = 1;
        i += len;
        continue;
      }
      const n = numberOf(w);
      if (n !== null && !(w === "a" && count != null)) {
        count = count != null && n < 1 ? count + n : n;
      } else if (UNIT_WORDS[w]) unit = UNIT_WORDS[w];
      else if (SIZE_WORDS[w]) size = SIZE_WORDS[w];
      else if (!FILLER.has(w)) unknown.push(w);
      i++;
    }
    if (results.length && !lastExplicit && (count != null || unit != null)) {
      const last = results[results.length - 1];
      last.amount = amountIn(last.food, count, unit) * size;
      last.raw = chunk;
    }
    if (!results.length && unknown.length) results.push({ id: newID(), raw: chunk, food: null, amount: count == null ? 1 : count });
    return results;
  }
  function parseFood(text) { return chunks(text).flatMap(parseChunk); }
  function kcalOf(food, amount) { return food ? food.kcal * amount : 0; }
  function proteinOf(food, amount) { return food ? food.protein * amount : 0; }

  // ---------- Meals ----------
  const SLOTS = [
    { id: "morning", name: "On waking", time: "08:00" },
    { id: "breakfast", name: "Breakfast", time: "09:45" },
    { id: "lunch", name: "Lunch", time: "13:30" },
    { id: "snack", name: "Snack", time: "17:00" },
    { id: "dinner", name: "Dinner", time: "21:00" },
  ];
  const SLOT = Object.fromEntries(SLOTS.map((s) => [s.id, s]));
  function slotAt(date) {
    const d = new Date(date), m = d.getHours() * 60 + d.getMinutes();
    if (m >= 240 && m < 555) return "morning";
    if (m >= 555 && m < 720) return "breakfast";
    if (m >= 720 && m < 960) return "lunch";
    if (m >= 960 && m < 1170) return "snack";
    return "dinner";
  }
  const PLAN_AVERAGE = 1725;
  /** The plan for a meal, with roti added or taken away to fit this person's calorie target. */
  function plannedItems(slotId, date, target) {
    let items = slotId === "morning" ? D.morning : (D.plan[String(dayStart(date).getDay())] || {})[slotId] || [];
    items = items.map(([id, amount]) => ({ food: FOOD_BY_ID[id], amount })).filter((x) => x.food);
    const extra = Math.max(-2, Math.min(4, Math.round(((target || PLAN_AVERAGE) - PLAN_AVERAGE) / 80)));
    if (extra !== 0 && (slotId === "lunch" || slotId === "dinner")) {
      // Share the change between lunch and dinner: dinner takes the first one.
      const mine = slotId === "dinner" ? Math.ceil(extra / 2) : Math.trunc(extra / 2);
      if (mine !== 0) {
        const roti = items.find((x) => x.food.id === "roti");
        if (roti) roti.amount = Math.max(0, roti.amount + mine);
        else if (mine > 0) items.push({ food: FOOD_BY_ID.roti, amount: mine });
        items = items.filter((x) => x.amount > 0);
      }
    }
    return items;
  }
  function planSummary(items) {
    return items.map(({ food, amount }) => {
      const name = food.name.toLowerCase();
      if (food.unit === "roti" || food.unit === "piece") return Math.abs(amount - 1) < 0.001 ? name : formatAmount(amount) + " " + name;
      if (food.unit === "g") return formatAmount(amount) + " g " + name;
      return Math.abs(amount - 1) < 0.001 ? name : unitLabel(food.unit, amount) + " " + name;
    }).join(", ");
  }
  function planTotals(items) {
    return items.reduce((s, x) => ({ kcal: s.kcal + x.food.kcal * x.amount, protein: s.protein + x.food.protein * x.amount }), { kcal: 0, protein: 0 });
  }

  // ---------- Targets ----------
  const ACTIVITY = { sitting: 1.2, light: 1.375, active: 1.45 };
  function age(profile, date) { return Math.max(16, new Date(date || Date.now()).getFullYear() - (profile.birthYear || 1990)); }
  function maintenance(profile, kg, date) {
    const resting = 10 * kg + 6.25 * (profile.heightCm || 165) - 5 * age(profile, date) + (profile.sex === "male" ? 5 : -161);
    return resting * (ACTIVITY[profile.activity] || 1.375);
  }
  /** Calories a day: about 0.75 kg a week down at most (never under 1,400 for women, 1,600 for men), or maintenance. */
  function calorieTarget(profile, kg, date) {
    const keep = maintenance(profile, kg, date);
    let target = keep;
    if (profile.goalKg && kg > profile.goalKg + 0.2) {
      const weeksLeft = Math.max(4, (new Date(profile.goalDate || Date.now()) - new Date(date || Date.now())) / (7 * 86400000));
      const perDay = (((kg - profile.goalKg) / weeksLeft) * 7700) / 7;
      const deficit = Math.min(850, Math.max(300, perDay));
      target = Math.max(profile.sex === "male" ? 1600 : 1400, keep - deficit);
    }
    return Math.round(target / 50) * 50;
  }
  function proteinTarget(profile, kg) {
    const base = profile.goalKg && profile.goalKg < kg ? profile.goalKg : kg;
    return Math.round((base * 1.25) / 5) * 5;
  }

  // ---------- Workouts ----------
  const WARM_UP = "Warm up for 5 minutes: march on the spot, circle your arms, hips and ankles, and do 8 slow cat-cows.";
  const COOL_DOWN = "Cool down for 5 minutes: stretch hamstrings, glutes, chest and calves for 30 seconds each, then hug your knees to your chest.";
  const KNEE_RULE = "No jumping, deep squats, lunges or kneeling on a hard floor. Sharp knee pain means stop.";
  const E = (name, dose, tip) => ({ name, dose, tip });
  const SESSIONS = {
    homeA: { id: "homeA", title: "Legs and core", place: "home", minutes: 45, intro: "Rest 45–60 seconds between sets.", finish: null, exercises: [
      E("Sit-to-stand from a chair", "3 × 10", "Knees in line with your toes; hands on thighs if needed"), E("Glute bridge", "3 × 12"),
      E("Calf raise, holding a wall", "3 × 15"), E("Side-lying leg raise", "2 × 12 each side"), E("Clamshell", "2 × 12 each side"),
      E("Dead bug", "3 × 8 each side"), E("Bird dog", "2 × 8 each side", "Knees on a folded blanket")] },
    homeB: { id: "homeB", title: "Upper body and core", place: "home", minutes: 45, intro: "Rest 45–60 seconds between sets.", finish: null, exercises: [
      E("Wall push-up", "3 × 10", "Week 2: hands on the kitchen counter"), E("One-arm row with a water bottle or bag", "3 × 12 each side", "Other hand on a chair"),
      E("Seated overhead press with two bottles", "3 × 10"), E("Lying Y-raise", "2 × 10", "Face down, thumbs up"), E("Glute bridge march", "2 × 10 each side"),
      E("Plank, hands on the bed or counter", "3 × 20 sec"), E("Standing side bend with a bottle", "2 × 12 each side")] },
    homeC: { id: "homeC", title: "Easy cardio", place: "home", minutes: 40, intro: "Four rounds: 45 seconds on, 15 seconds off, a minute's rest between rounds.", finish: "Finish with 10 minutes of stretching.", exercises: [
      E("March with big arm swings", "45 sec"), E("Step-out jacks", "45 sec", "Step out as the arms go up, no jump"), E("Standing punches", "45 sec"),
      E("Standing elbow-to-knee crunch", "45 sec", "Gently"), E("Side step-touch", "45 sec")] },
    gymA: { id: "gymA", title: "Full body A", place: "gym", minutes: 50, intro: "5 minutes on the cycle to warm up. Rest about a minute between sets.", finish: "Finish with 10 minutes on the recumbent cycle.", exercises: [
      E("Leg press", "3 × 10", "Feet high and wide; stop before your knees complain"), E("Lat pulldown", "3 × 10"), E("Chest press machine", "3 × 10"),
      E("Seated cable row", "3 × 12"), E("Hip abduction machine", "2 × 15"), E("Plank", "3 × 20–30 sec")] },
    gymB: { id: "gymB", title: "Full body B", place: "gym", minutes: 50, intro: "5 minutes on the cycle to warm up. Rest about a minute between sets.", finish: "Finish with 10 minutes of incline walking.", exercises: [
      E("Dumbbell Romanian deadlift", "3 × 10", "Light and slow, a small bend in the knees"), E("Hip thrust or glute bridge", "3 × 10"),
      E("Seated dumbbell shoulder press", "3 × 10"), E("Assisted pull-up or close-grip pulldown", "3 × 8"), E("Lying leg curl", "3 × 12"),
      E("Cable Pallof press", "2 × 10 each side")] },
    gymC: { id: "gymC", title: "Gym cardio", place: "gym", minutes: 40, intro: "Steady and easy on the knees.", finish: "Finish with 10 minutes of stretching.", exercises: [
      E("Recumbent cycle or elliptical", "15 min"), E("Incline treadmill walk", "15 min", "5–8% incline, 4–5 km/h, hold the rails lightly")] },
  };
  /** { kind: "session", session, note } | { kind: "rest" } | { kind: "notStarted", starts } */
  function workoutDay(date, routine) {
    const start = startOfDay(fromKey(routine.workoutPlanStart));
    const today = dayStart(date);
    const days = Math.round((today - start) / 86400000);
    if (days < 0) return { kind: "notStarted", starts: start };
    const wd = today.getDay();
    if (wd === 0 || wd === 4) return { kind: "rest" }; // Sunday, Thursday
    const homeDays = routine.homeWorkoutDays || 14;
    if (!routine.gym || days < homeDays) {
      const week = Math.floor(days / 7);
      const note = routine.gym
        ? "Home · week " + (week + 1) + " of " + Math.max(1, Math.round(homeDays / 7)) + (week >= 1 ? " · one more set" : "")
        : "Home · week " + (week + 1) + (week >= 1 ? " · one more set" : "");
      const even = week % 2 === 0;
      if (wd === 1 || wd === 5) return { kind: "session", session: even ? SESSIONS.homeA : SESSIONS.homeB, note };
      if (wd === 3) return { kind: "session", session: even ? SESSIONS.homeB : SESSIONS.homeA, note };
      return { kind: "session", session: SESSIONS.homeC, note };
    }
    const gymWeek = Math.floor((days - homeDays) / 7);
    const note = "Gym · week " + (gymWeek + 1);
    if (wd === 1) return { kind: "session", session: SESSIONS.gymA, note };
    if (wd === 3) return { kind: "session", session: SESSIONS.gymB, note };
    if (wd === 5) return { kind: "session", session: gymWeek % 2 === 0 ? SESSIONS.gymA : SESSIONS.gymB, note };
    return { kind: "session", session: SESSIONS.gymC, note };
  }

  // ---------- Day planner ----------
  /** Suggests the day around the fixed blocks, starting from when the person woke up. */
  function suggestDay(date, wokeAt, routine) {
    const d = dayStart(date);
    const wd = d.getDay();
    const work = routine.work || {};
    const walk = routine.walk || {};
    const isWorkDay = !!work.on && (work.days || []).includes(wd);
    const workStart = at(d, work.start || "10:30"), workEnd = at(d, work.end || "18:30");
    const walkOn = !!walk.on;
    const walkStart = at(d, walk.start || "19:30"), walkEnd = at(d, walk.end || "20:30");
    // An evening walk shapes the evening (nap before it, dinner and study after it); a morning one only moves the workout.
    const eveningWalk = walkOn && hm(walk.start || "19:30") >= 15 * 60;
    let checkIn = at(d, routine.checkIn || "23:30");
    if (hm(routine.checkIn || "23:30") < 240) checkIn = new Date(checkIn.getTime() + 86400000);
    const blocks = [];
    const add = (kind, title, note, start, end, isFixed, status) =>
      blocks.push({ id: newID(), kind, title, note: note || null, start: new Date(start).toISOString(), end: new Date(end).toISOString(), isFixed, status });

    // Morning workout: 30 minutes after waking, done 30 minutes before work. None on rest days.
    const w = workoutDay(new Date(d.getTime() + 12 * 60 * MIN), routine); // midday, so the 4 AM turnover can't shift the day
    let workout = null;
    if (w.kind === "session") workout = { title: w.session.title, note: w.note, minutes: routine.workoutMinutes || w.session.minutes };
    else if (w.kind === "notStarted") workout = { title: "Easy stretch", note: "Workouts start " + Fmt.weekday(w.starts) + " " + Fmt.dayMonth(w.starts), minutes: 15 };
    if (workout) {
      let ws = roundUp(new Date(new Date(wokeAt).getTime() + 30 * MIN), 5);
      if (walkOn && !eveningWalk && ws < walkEnd && new Date(ws.getTime() + workout.minutes * MIN) > walkStart) ws = roundUp(new Date(walkEnd.getTime() + 10 * MIN), 5);
      const latest = isWorkDay ? new Date(workStart.getTime() - 30 * MIN) : new Date((eveningWalk ? walkStart : at(d, "19:00")).getTime() - 120 * MIN);
      const full = new Date(ws.getTime() + workout.minutes * MIN);
      if (full <= latest) add("workout", workout.title, workout.note, ws, full, false, "suggested");
      else if (latest - ws >= 20 * MIN) add("workout", workout.title, "Short one today", ws, latest, false, "suggested");
    }
    if (isWorkDay) add("work", "Work", null, workStart, workEnd, true, "planned");

    // Nap: after work (or mid-afternoon), ending 5 minutes before the walk.
    if ((routine.napMinutes || 0) >= 15) {
      const napStart = isWorkDay ? new Date(workEnd.getTime() + 10 * MIN) : at(d, "15:00");
      const napLatest = eveningWalk ? new Date(walkStart.getTime() - 5 * MIN) : new Date(napStart.getTime() + routine.napMinutes * MIN);
      const napEnd = new Date(Math.min(napStart.getTime() + routine.napMinutes * MIN, napLatest.getTime()));
      if (napEnd - napStart >= 15 * MIN) add("nap", "Power nap", null, napStart, napEnd, false, "suggested");
    }
    if (walkOn) add("walk", "Walk", null, walkStart, walkEnd, true, "planned");

    // Study (or reading): after the walk and dinner, at least the minimum.
    if ((routine.studyMinutes || 0) > 0) {
      const after = eveningWalk ? walkEnd : (isWorkDay ? new Date(workEnd.getTime() + 60 * MIN) : at(d, "19:30"));
      const studyStart = roundUp(new Date(after.getTime() + (routine.dinnerMinutes || 45) * MIN), 15);
      const room = new Date(checkIn.getTime() - 15 * MIN);
      const minEnd = new Date(studyStart.getTime() + routine.studyMinutes * MIN);
      if (minEnd <= room) {
        const spare = minutesBetween(minEnd, room);
        const goal = Fmt.duration(routine.studyMinutes);
        add("study", routine.studyLabel || "Study", spare >= 20 ? "Goal " + goal + " · " + spare + " min more if you're flowing" : "Goal " + goal,
          studyStart, minEnd, false, "suggested");
      }
    }
    add("checkIn", "Check-in", "Before bed · two minutes", checkIn, new Date(checkIn.getTime() + 10 * MIN), false, "suggested");
    return blocks.sort((a, b) => new Date(a.start) - new Date(b.start));
  }


  // ---------- Music ----------
  // Picks for each part of the day. Seeds from JM; "Play" opens a Spotify search, so no account linking is needed.
  const M = (title, artist) => ({ id: (title + "|" + (artist || "")).toLowerCase(), title, artist: artist || "" });
  const MUSIC = {
    morning: { name: "the morning", line: "Devotional, to start slow", picks: [
      M("Shiv Tandav Stotram"), M("Hanuman Chalisa"), M("Achyutam Keshavam"), M("Gayatri Mantra"), M("Raghupati Raghav Raja Ram")] },
    work: { name: "work", line: "English pop, light enough to think to", picks: [
      M("Castle on the Hill", "Ed Sheeran"), M("Espresso", "Sabrina Carpenter"), M("Cruel Summer", "Taylor Swift"), M("Shivers", "Ed Sheeran"),
      M("Please Please Please", "Sabrina Carpenter"), M("Shake It Off", "Taylor Swift"), M("Feather", "Sabrina Carpenter"), M("Love Story", "Taylor Swift")] },
    workout: { name: "your workout", line: "Pumped Hindi and English pop", picks: [
      M("Get On The Floor"), M("Malhari", "Vishal Dadlani"), M("Zinda", "Siddharth Mahadevan"), M("Kar Har Maidaan Fateh", "Sukhwinder Singh, Shreya Ghoshal"),
      M("Badtameez Dil", "Benny Dayal"), M("Can't Hold Us", "Macklemore & Ryan Lewis"), M("Levitating", "Dua Lipa"), M("Kala Chashma", "Badshah, Neha Kakkar")] },
    walk: { name: "the walk", line: "Easy and upbeat, to keep you moving", picks: [
      M("Ilahi", "Arijit Singh"), M("Safarnama", "Lucky Ali"), M("Matargashti", "Mohit Chauhan"), M("Galway Girl", "Ed Sheeran"),
      M("Sooraj Dooba Hai", "Arijit Singh, Aditi Singh Sharma"), M("Levitating", "Dua Lipa")] },
    study: { name: "studying", line: "No words, just space to think", picks: [
      M("Cornfield Chase", "Hans Zimmer"), M("Experience", "Ludovico Einaudi"), M("Weightless", "Marconi Union"), M("Clair de Lune", "Claude Debussy"),
      M("Nuvole Bianche", "Ludovico Einaudi"), M("Time", "Hans Zimmer")] },
    winddown: { name: "winding down", line: "Slow Hindi to land the day", picks: [
      M("Yun Hi", "Mohit Chauhan"), M("Tum Se Hi", "Mohit Chauhan"), M("Kun Faya Kun", "A. R. Rahman, Javed Ali, Mohit Chauhan"),
      M("Agar Tum Saath Ho", "Arijit Singh, Alka Yagnik"), M("Phir Le Aaya Dil", "Arijit Singh"), M("Tujhe Kitna Chahne Lage", "Arijit Singh")] },
  };
  /** Which music fits right now: the block you're in first, then the time of day. */
  function musicMoment(date, plan, focusing) {
    if (focusing) return "study";
    const d = new Date(date);
    const live = plan && plan.blocks.find((b) => b.status !== "skipped" && new Date(b.start) <= d && d < new Date(b.end));
    if (live) {
      if (live.kind === "workout") return "workout";
      if (live.kind === "walk") return "walk";
      if (live.kind === "study") return "study";
      if (live.kind === "work") return "work";
      if (live.kind === "checkIn" || live.kind === "nap") return "winddown";
    }
    const m = d.getHours() * 60 + d.getMinutes();
    if (m >= 240 && m < 630) return "morning";
    if (m >= 630 && m < 1110) return "work";
    if (m >= 1110 && m < 1260) return "walk";
    if (m >= 1260 && m < 1380) return "study";
    return "winddown";
  }
  const spotifyLink = (pick) => "https://open.spotify.com/search/" + encodeURIComponent((pick.title + " " + pick.artist).trim());

  // ---------- Quotes ----------
  const QUOTES = D.quotes;
  const QUOTE_STEP = (() => {
    const n = QUOTES.length;
    const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
    let s = Math.max(1, Math.floor(n * 0.618));
    while (gcd(s, n) !== 1) s++;
    return s;
  })();
  /** The same line all day, a new one each morning. */
  function quoteFor(date) {
    const d = dayStart(date);
    const dayNumber = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    const n = QUOTES.length;
    return QUOTES[(((dayNumber % n) * QUOTE_STEP) % n + n) % n];
  }

  window.Jugnu = {
    hm, hmText, at, startOfDay, addDays, dayStart, dayKey, fromKey, roundUp, nextMonday, minutesBetween, Fmt, WEEKDAYS,
    sky, FOODS, FOOD_BY_ID, searchFoods, parseFood, kcalOf, proteinOf, unitLabel, unitStep, formatAmount,
    SLOTS, SLOT, slotAt, plannedItems, planSummary, planTotals,
    ACTIVITY, maintenance, calorieTarget, proteinTarget,
    WARM_UP, COOL_DOWN, KNEE_RULE, SESSIONS, workoutDay, suggestDay, quoteFor, newID, QUOTES, MONTHS,
    MUSIC, musicMoment, spotifyLink,
  };
})();
