(() => {
  "use strict";

  const prefix = "fitness-tracker.v1.";
  const habitTypes = [
    { key: "nutrition", short: "Food", full: "Stayed on my calorie plan" },
    { key: "movement", short: "Exercise", full: "Completed planned movement" },
    { key: "sleep", short: "Sleep", full: "Met my sleep goal" }
  ];
  const get = (id) => document.getElementById(id);
  const preview = new URLSearchParams(window.location.search).has("preview");
  const themeButton = document.querySelector(".theme-toggle");
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(prefix + key));
    } catch {
      return null;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(prefix + key, JSON.stringify(value));
    } catch {
      const notice = get("storage-notice");
      notice.textContent = "This browser couldn’t save your changes. They may be lost when you leave the page.";
      notice.hidden = false;
    }
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const dark = theme === "dark";
    themeButton.setAttribute("aria-checked", String(dark));
    themeButton.querySelector(".theme-tooltip").textContent = dark ? "Dark mode" : "Light mode";
  }

  const storedTheme = preview ? null : read("theme");
  let savedTheme = storedTheme === "light" || storedTheme === "dark" ? storedTheme : null;
  applyTheme(savedTheme ?? (systemTheme.matches ? "dark" : "light"));
  if (preview) {
    document.documentElement.dataset.preview = "true";
    document.body.inert = true;
    return;
  }
  systemTheme.addEventListener("change", (event) => {
    if (!savedTheme) applyTheme(event.matches ? "dark" : "light");
  });
  themeButton.addEventListener("click", () => {
    savedTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(savedTheme);
    save("theme", savedTheme);
  });

  initPageSwitcher();
  const calculator = get("calculator");
  if (calculator) initCalculator(calculator);
  else if (get("progress-graph")) initGraph();
  else initCalendar();

  function initPageSwitcher() {
    const nav = document.querySelector(".topbar nav");
    const switcher = document.createElement("select");
    switcher.className = "page-switcher";
    switcher.setAttribute("aria-label", "Switch Fitness Tracker page");
    const current = nav.querySelector('[aria-current="page"]').href;
    for (const link of nav.querySelectorAll("a")) {
      const selected = link.href === current;
      switcher.append(new Option(link.textContent.trim(), link.href, selected, selected));
    }
    switcher.addEventListener("change", () => {
      const destination = switcher.value;
      switcher.value = current;
      window.location.assign(destination);
    });
    nav.append(switcher);
  }

  function initCalculator(form) {
    const activityFactors = { sedentary: 1.2, light: 1.375, moderate: 1.55, very: 1.725, extra: 1.9 };
    const bmiCategories = [
      { minimum: 30, label: "Obesity range", color: "red" },
      { minimum: 25, label: "Overweight range", color: "orange" },
      { minimum: 18.5, label: "Healthy weight range", color: "green" },
      { minimum: 0, label: "Underweight range", color: "orange" }
    ];
    const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
    const bmiFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const kcal = (value) => `${numberFormat.format(value)} kcal/day`;

    function showEstimates(values) {
      const height = Number(values.height);
      const weight = Number(values.weight);
      const target = Number(values.target);
      const age = Number(values.age);
      const deficit = Number(values.deficit);
      const factor = activityFactors[values.activity];
      const sexOffset = values.sex === "male" ? 5 : -161;
      const heightSquared = (height / 100) ** 2;
      const bmi = weight / heightSquared;
      const targetBmi = target / heightSquared;
      const current = (10 * weight + 6.25 * height - 5 * age + sexOffset) * factor;
      const goal = (10 * target + 6.25 * height - 5 * age + sexOffset) * factor;
      const intake = current - deficit;
      let message = "";
      if (deficit > 0 && (bmi < 18.5 || targetBmi < 18.5)) {
        message = "A deficit estimate is unavailable when the current or target BMI is below 18.5.";
      } else if (deficit > 0 && target >= weight) {
        message = "A calorie deficit applies to a target weight below your current weight.";
      } else if (deficit > 0 && intake < 1000) {
        message = "This deficit would put the estimate below 1,000 kcal per day, so no intake estimate is displayed.";
      }
      const category = bmiCategories.find(({ minimum }) => bmi >= minimum);
      const roundedBmi = Math.round(bmi * 10) / 10;
      const crossesCategory = bmiCategories.some(({ minimum }) => bmi < minimum && roundedBmi >= minimum);
      get("bmi-result").textContent = `${crossesCategory ? "<" : ""}${bmiFormat.format(bmi)}`;
      const categoryBadge = get("bmi-category");
      categoryBadge.textContent = category.label;
      categoryBadge.dataset.color = category.color;
      get("current-result").textContent = current > 0 ? kcal(current) : "Unavailable";
      get("target-result").textContent = goal > 0 ? kcal(goal) : "Unavailable";
      get("deficit-result").textContent = deficit === 0 ? "No deficit set" : message ? "Unavailable" : kcal(intake);
      const notice = get("calculation-notice");
      notice.textContent = message;
      notice.hidden = !message;
      get("results").hidden = false;
    }

    const saved = read("calculator");
    if (saved) {
      for (const field of Object.keys(saved)) {
        const input = form.elements.namedItem(field);
        if (input) input.value = saved[field];
      }
      if (form.checkValidity()) showEstimates(saved);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      showEstimates(values);
      save("calculator", values);
    });
    form.addEventListener("reset", () => {
      get("results").hidden = true;
      const notice = get("storage-notice");
      try {
        localStorage.removeItem(prefix + "calculator");
        notice.hidden = true;
      } catch {
        notice.textContent = "This browser couldn’t clear the saved calculator details.";
        notice.hidden = false;
      }
    });
  }

  function dayKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function shiftDay(date, offset) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
  }

  function countChecks(day) {
    return habitTypes.filter(({ key }) => day?.[key]).length;
  }

  function loadHabitPeriod(saveStart = true) {
    const today = shiftDay(new Date(), 0);
    const stored = read("habits");
    const start = stored?.start ? new Date(`${stored.start}T00:00:00`) : today;
    const sprintStart = Number.isNaN(start.getTime()) ? today : start;
    const habits = stored?.days ?? {};
    const dates = Array.from({ length: 21 }, (_, index) => shiftDay(sprintStart, index));
    function persistHabits() {
      save("habits", { start: dayKey(sprintStart), days: habits });
    }
    if (saveStart && (!stored?.start || sprintStart !== start)) persistHabits();
    return { today, dates, habits, persistHabits };
  }

  function onHabitDataChange(refresh) {
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) refresh();
    });
    window.addEventListener("storage", (event) => {
      if (event.key === prefix + "habits") refresh();
    });
  }

  function initGraph() {
    const bars = get("chart-bars");
    const labels = get("chart-days");
    labels.replaceChildren(...Array.from({ length: 21 }, (_, index) => {
      const label = document.createElement("span");
      label.textContent = index + 1;
      return label;
    }));

    function renderGraph({ today, dates, habits }) {
      let hasData = false;
      const columns = dates.map((date, index) => {
        const checks = habits[dayKey(date)];
        const count = countChecks(checks);
        const available = date <= today && (index > 0 || date < today || count > 0);
        const column = document.createElement("li");
        column.className = "chart-column";
        const label = `Day ${index + 1}: ${available ? `${count} ${count === 1 ? "check" : "checks"}` : "no data yet"}`;
        column.setAttribute("aria-label", label);
        if (available) {
          hasData = true;
          const bar = document.createElement("span");
          bar.className = "chart-bar";
          bar.dataset.checks = count;
          bar.setAttribute("aria-hidden", "true");
          column.title = label;
          column.append(bar);
        }
        return column;
      });
      bars.replaceChildren(...columns);
      get("graph-empty").hidden = hasData;
    }

    renderGraph(loadHabitPeriod());
    onHabitDataChange(() => renderGraph(loadHabitPeriod(false)));
  }

  function initCalendar() {
    let period = loadHabitPeriod();
    const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
    const rangeFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
    const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
    const calendar = get("calendar");
    const previous = get("prev-month");
    const next = get("next-month");
    const monthStart = (date) => new Date(date.getFullYear(), date.getMonth(), 1);
    let month = monthStart(period.today);

    function updateTally() {
      const { dates, habits } = period;
      const completed = dates.filter((date) => countChecks(habits[dayKey(date)]) === habitTypes.length).length;
      get("completed-days").textContent = `${completed} / 21`;
    }

    function renderCalendar() {
      const { today, dates, habits, persistHabits } = period;
      const sprintStart = dates[0];
      const last = dates.at(-1);
      const sprint = new Set(dates.map(dayKey));
      const firstMonth = Math.min(monthStart(sprintStart), monthStart(today));
      const lastMonth = Math.max(monthStart(last), monthStart(today));
      if (month < firstMonth || month > lastMonth) month = monthStart(today);
      get("date-range").textContent = rangeFormat.formatRange(sprintStart, last);
      get("month-title").textContent = monthFormat.format(month);
      previous.disabled = month.getTime() <= firstMonth;
      next.disabled = month.getTime() >= lastMonth;
      const weekdayOffset = (month.getDay() + 6) % 7;
      const monthLength = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const cellCount = Math.ceil((weekdayOffset + monthLength) / 7) * 7;
      const cells = Array.from({ length: cellCount }, (_, index) => {
        const date = shiftDay(month, index - weekdayOffset);
        const key = dayKey(date);
        const cell = document.createElement("div");
        cell.className = "day";
        if (date.getMonth() !== month.getMonth()) {
          cell.classList.add("is-outside");
          cell.setAttribute("aria-hidden", "true");
          return cell;
        }
        cell.classList.toggle("is-outside", !sprint.has(key));
        const isToday = key === dayKey(today);
        cell.classList.toggle("is-today", isToday);
        const time = document.createElement("time");
        time.dateTime = key;
        time.textContent = date.getDate();
        if (isToday) time.setAttribute("aria-current", "date");
        cell.append(time);
        if (!sprint.has(key)) return cell;

        const state = habits[key] ?? {};
        cell.classList.toggle("is-complete", countChecks(state) === habitTypes.length);
        for (const habit of habitTypes) {
          const label = document.createElement("label");
          label.className = "habit";
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.checked = Boolean(state[habit.key]);
          checkbox.setAttribute("aria-label", `${habit.full}, ${dateFormat.format(date)}`);
          const caption = document.createElement("span");
          caption.textContent = habit.short;
          label.append(checkbox, caption);
          cell.append(label);
          checkbox.addEventListener("change", () => {
            state[habit.key] = checkbox.checked;
            habits[key] = state;
            cell.classList.toggle("is-complete", countChecks(state) === habitTypes.length);
            updateTally();
            persistHabits();
          });
        }
        return cell;
      });
      calendar.replaceChildren(...cells);
    }

    function changeMonth(offset) {
      month = new Date(month.getFullYear(), month.getMonth() + offset, 1);
      renderCalendar();
      if (offset < 0 && previous.disabled) next.focus();
      if (offset > 0 && next.disabled) previous.focus();
    }

    function refreshCalendar() {
      period = loadHabitPeriod(false);
      updateTally();
      renderCalendar();
    }

    get("reset-progress").addEventListener("click", () => {
      if (!window.confirm("Clear your 21-day progress and start a new tracker?")) return;
      const notice = get("storage-notice");
      try {
        localStorage.removeItem(prefix + "habits");
      } catch {
        notice.textContent = "This browser couldn’t clear your saved habit progress.";
        notice.hidden = false;
        return;
      }
      notice.hidden = true;
      month = monthStart(new Date());
      refreshCalendar();
    });

    previous.addEventListener("click", () => changeMonth(-1));
    next.addEventListener("click", () => changeMonth(1));
    updateTally();
    renderCalendar();
    onHabitDataChange(refreshCalendar);
  }
})();
