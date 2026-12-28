/* Shared building blocks. All text goes in through textContent (never innerHTML),
   so anything a user types is shown as plain text. */
window.Hub = window.Hub || {};

(function () {
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else if (key === "class") el.className = value;
      else if (key === "value") el.dataset.value = value;
      else el.setAttribute(key, value === true ? "" : value);
    });
    children.flat(Infinity).forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    });
    if (attrs && attrs.value !== undefined && attrs.value !== null) el.value = attrs.value;
    return el;
  }

  const ICONS = {
    dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
    services: "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4",
    roster: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-5",
    team: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M18 15c3 .5 4 3 4 6",
    profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.2 3.3-7 8-7s8 2.8 8 7",
    equipment: "M3 7h18v13H3zM8 7V4h8v3M3 13h18",
    faults: "M12 3l10 18H2zM12 10v5M12 18v.01",
    attendance: "M4 5h16v15H4zM8 12l3 3 5-6",
    reports: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
    training: "M2 8l10-5 10 5-10 5zM6 11v6c4 3 8 3 12 0v-6",
    announcements: "M4 10v4h4l9 5V5L8 10zM20 9v6",
    settings: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6h4V4zM6 14v6h4v-6z",
    more: "M4 6h16M4 12h16M4 18h16",
    plus: "M12 5v14M5 12h14",
    check: "M5 13l4 4L19 7",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 3",
    alert: "M12 3l10 18H2zM12 10v5M12 18v.01",
    block: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM6 6l12 12",
    dash: "M6 12h12",
    close: "M6 6l12 12M18 6L6 18",
    print: "M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z",
    sun: "M12 3v2M12 19v2M3 12h2M19 12h2M5.64 5.64l1.42 1.42M16.94 16.94l1.42 1.42M18.36 5.64l-1.42 1.42M7.06 16.94l-1.42 1.42M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
    moon: "M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5z"
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", ICONS[name] || ICONS.dash);
    svg.append(path);
    return svg;
  }

  // Every status in the app and its meaning colour
  const TONES = {
    good: ["Completed", "Ready", "Working", "Excellent", "Good", "Present", "Resolved", "Active", "Confirmed", "Strong", "Satisfactory"],
    warn: ["In progress", "In Progress", "In Preparation", "Fair", "Needs Attention", "Under Repair", "Late", "Acknowledged", "Awaiting Parts/Support", "Reported", "High", "Poor", "Under Review", "Needs Clarification", "Needs work", "Needs backup", "Out"],
    bad: ["Blocked", "Damaged", "Faulty", "Absent", "Critical", "Overdue", "Unassigned", "No backup"]
  };
  const toneOf = (label) => Object.keys(TONES).find((t) => TONES[t].includes(label)) || "";
  function badge(label, tone) {
    const t = tone === undefined ? toneOf(label) : tone;
    const name = label === "Blocked" ? "block" : t === "good" ? "check" : t === "bad" ? "alert" : t === "warn" ? "clock" : "dash";
    return h("span", { class: "badge " + t }, icon(name), label);
  }

  const button = (label, onclick, opts = {}) =>
    h("button", { type: "button", class: "btn " + (opts.kind || ""), onclick, disabled: opts.disabled, title: opts.title }, opts.icon && icon(opts.icon), label);
  const link = (label, href, kind, iconName) => h("a", { class: kind === undefined ? "" : "btn " + kind, href }, iconName && icon(iconName), label);

  const parseDate = (s) => new Date(s.length === 10 ? s + "T00:00" : s);
  const fmt = {
    date: (s) => (s ? parseDate(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "Not set"),
    dateTime: (s) => (s ? parseDate(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Not set")
  };

  // Names for IDs
  const names = {
    user: (id) => (!id ? "Unassigned" : Hub.store.get("users", id) ? Hub.store.get("users", id).fullName : "Unavailable worker"),
    area: (id) => (Hub.store.get("functionalAreas", id) || { name: "No area" }).name,
    service: (id) => {
      const s = Hub.store.get("services", id);
      return s ? `${s.title}, ${fmt.date(s.date)}` : "Department task";
    },
    equipment: (id) => (Hub.store.get("equipment", id) || {}).name || "Not linked"
  };
  const options = {
    users: (blank) => (blank ? [["", blank]] : []).concat(Hub.store.where("users", (u) => u.active).map((u) => [u.id, u.fullName])),
    areas: (blank) => (blank ? [["", blank]] : []).concat(Hub.store.where("functionalAreas", (a) => a.active).map((a) => [a.id, a.name])),
    services: (blank) => (blank ? [["", blank]] : []).concat(Hub.store.all("services").slice().sort((a, b) => a.date.localeCompare(b.date)).map((s) => [s.id, `${s.title}, ${fmt.date(s.date)}`])),
    list: (values, blank) => (blank ? [["", blank]] : []).concat(values.map((v) => [v, v]))
  };

  function storedLabel(value) {
    if (names.area(value) !== "No area") return names.area(value);
    const user = Hub.store.get("users", value);
    if (user) return user.fullName + (user.active ? "" : " (inactive)");
    return String(value).startsWith("user_") ? "Unavailable worker" : value;
  }

  /* Who may be given work. Every assignment is checked here, both to fill dropdowns and again on save.
     DEMO SAFEGUARD ONLY: a real system must enforce this on the server/database. */
  const staff = {
    active(id) { const u = id && Hub.store.get("users", id); return !!u && u.active; },
    // Returns "" when the person is eligible, otherwise the reason to show
    problem(id, { areaId, electrical } = {}) {
      if (!id) return "";
      const u = Hub.store.get("users", id);
      if (!u || !u.active) return "The selected worker record is unavailable. Choose an active, authorised person or leave the item unassigned and escalate.";
      if (areaId && !u.functionalAreaIds.includes(areaId)) return `${u.fullName} does not belong to ${names.area(areaId)}. Choose someone from that area or clear the assignment.`;
      if (electrical && !u.electricalAuthorised) return `${u.fullName} is not authorised for electrical work. Choose an authorised person or leave unassigned and escalate.`;
      return "";
    },
    // Eligible people, plus anyone already chosen (clearly marked) so nothing is dropped silently
    choices(limits, chosen, blank) {
      const list = Hub.store.where("users", (u) => !staff.problem(u.id, limits)).map((u) => [u.id, u.fullName]);
      [].concat(chosen || []).filter((id) => id && !list.some(([v]) => v === id))
        .forEach((id) => list.push([id, names.user(id) + " (not eligible)"]));
      return (blank ? [["", blank]] : []).concat(list);
    }
  };

  function select(opts, value, attrs) {
    const el = h("select", attrs, opts.map(([v, l]) => h("option", { value: v }, l)));
    // Keep a stored value selectable even if it has since been disabled in settings
    if (value && !opts.some(([v]) => v === value)) el.append(h("option", { value }, storedLabel(value)));
    el.value = value === undefined || value === null ? (opts[0] ? opts[0][0] : "") : value;
    return el;
  }

  let openDialog = null;
  function closeModal() {
    if (openDialog) { openDialog.close(); openDialog.remove(); openDialog = null; }
  }
  function modal(title, body) {
    closeModal();
    const dialog = h("dialog", { "aria-label": title },
      h("div", { class: "dialog-head" }, h("h2", null, title),
        h("button", { type: "button", class: "btn small icon-only", "aria-label": "Close", onclick: closeModal }, icon("close"))),
      h("div", { class: "dialog-body" }, body));
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeModal(); });
    document.body.append(dialog);
    openDialog = dialog;
    dialog.showModal();
    return dialog;
  }

  /* form(title, fields, onSave, submitLabel)
     field: { name, label, type, value, options, required, wide, hint, min, max }
     onSave(values) may return { fieldName: "message" } to show errors and keep the form open. */
  let fieldCounter = 0;
  function form(title, fields, onSave, submitLabel = "Save") {
    const controls = {};
    const errors = {};
    const dynamic = [];
    const initial = {};
    fields.filter(Boolean).forEach((f) => { initial[f.name] = f.value === undefined || f.value === null ? "" : f.value; });
    const optionsFor = (f, values) => (typeof f.options === "function" ? f.options(values) : f.options);
    const rows = fields.filter(Boolean).map((f) => {
      const id = "f" + (++fieldCounter);
      const error = h("span", { class: "error", id: id + "e", role: "alert" });
      errors[f.name] = error;
      const wide = f.wide || f.type === "textarea" || f.type === "multi" ? " wide" : "";
      if (f.type === "multi") {
        const holder = h("div", { class: "field" });
        const fill = (opts, chosen) => holder.replaceChildren(...(opts.length
          ? opts.map(([v, l]) => h("label", { class: "check" }, h("input", { type: "checkbox", "data-key": v, checked: chosen.includes(v) }), l))
          : [h("p", { class: "muted" }, "Nothing to choose yet.")]));
        fill(optionsFor(f, initial), f.value || []);
        controls[f.name] = { get: () => [...holder.querySelectorAll("input:checked")].map((i) => i.dataset.key), get el() { return holder.querySelector("input"); } };
        let shown = JSON.stringify(optionsFor(f, initial));
        if (typeof f.options === "function") dynamic.push((values) => {
          const next = f.options(values);
          if (JSON.stringify(next) !== shown) { shown = JSON.stringify(next); fill(next, values[f.name]); }
        });
        return h("fieldset", { class: "field" + wide }, h("legend", null, f.label), holder, error);
      }
      let input;
      if (f.type === "select") {
        input = select(optionsFor(f, initial), f.value, { id });
        let shown = JSON.stringify(optionsFor(f, initial));
        if (typeof f.options === "function") dynamic.push((values) => {
          const next = f.options(values);
          if (JSON.stringify(next) === shown) return;
          shown = JSON.stringify(next);
          const chosen = input.value;
          input.replaceChildren(...next.map(([v, l]) => h("option", { value: v }, l)));
          input.value = chosen;
        });
      }
      else if (f.type === "textarea") input = h("textarea", { id, value: f.value || "" });
      else if (f.type === "checkbox") {
        input = h("input", { id, type: "checkbox", checked: !!f.value });
        controls[f.name] = { get: () => input.checked, el: input };
        return h("div", { class: "field" + wide }, h("label", { class: "check" }, input, f.label), f.hint && h("span", { class: "muted small" }, f.hint), error);
      } else input = h("input", { id, type: f.type || "text", min: f.min, max: f.max, value: f.value === undefined ? "" : f.value });
      input.setAttribute("aria-describedby", id + "e");
      controls[f.name] = { get: () => input.value.trim(), el: input };
      return h("div", { class: "field" + wide },
        h("label", { for: id }, f.label + (f.required ? " (required)" : "")), input,
        f.hint && h("span", { class: "muted small" }, f.hint), error);
    });

    const el = h("form", { novalidate: true, onsubmit: async (event) => {
      event.preventDefault();
      const values = {};
      const problems = {};
      fields.filter(Boolean).forEach((f) => {
        values[f.name] = controls[f.name].get();
        errors[f.name].textContent = "";
        if (controls[f.name].el) controls[f.name].el.removeAttribute("aria-invalid");
        const v = values[f.name];
        if (f.required && (v === "" || (Array.isArray(v) && !v.length))) problems[f.name] = "Fill in this field.";
        else if (f.type === "number" && v !== "" && (Number(v) < (f.min ?? -Infinity) || !Number.isInteger(Number(v)))) problems[f.name] = `Enter a whole number of at least ${f.min ?? 0}.`;
      });
      let result = Object.keys(problems).length ? problems : onSave(values);
      if (result && typeof result.then === "function") {
        const submit = el.querySelector('button[type="submit"]');
        if (submit) { submit.disabled = true; submit.textContent = "Saving…"; }
        try { result = await result; }
        catch (error) {
          console.error(error);
          if (submit) { submit.disabled = false; submit.textContent = submitLabel; }
          toast(error && error.message ? error.message : "The change could not be saved. Please try again.", "bad");
          return;
        }
        if (submit) { submit.disabled = false; submit.textContent = submitLabel; }
      }
      if (result && Object.keys(result).length) {
        Object.entries(result).forEach(([name, message]) => {
          if (!errors[name]) return toast(message, "bad");
          errors[name].textContent = message;
          if (controls[name].el) controls[name].el.setAttribute("aria-invalid", "true");
        });
        const first = (controls[Object.keys(result)[0]] || {}).el;
        if (first) first.focus();
        return;
      }
      closeModal();
      Hub.app.refresh();
    } },
      h("div", { class: "form" }, rows),
      h("div", { class: "dialog-foot" }, button("Cancel", closeModal), h("button", { type: "submit", class: "btn primary" }, submitLabel)));
    if (dynamic.length) el.addEventListener("change", () => {
      const values = {};
      Object.entries(controls).forEach(([name, control]) => { values[name] = control.get(); });
      dynamic.forEach((update) => update(values));
    });
    modal(title, el);
  }

  function confirm(title, message, actionLabel, onYes, onCancel) {
    modal(title, [h("p", null, message), h("div", { class: "dialog-foot" },
      button(onCancel ? "Go back" : "Cancel", () => { closeModal(); if (onCancel) onCancel(); }),
      button(actionLabel, async (event) => {
        const control = event.currentTarget;
        control.disabled = true;
        try {
          const result = onYes();
          if (result && typeof result.then === "function") await result;
          closeModal();
          Hub.app.refresh();
        } catch (error) {
          console.error(error);
          control.disabled = false;
          toast(error && error.message ? error.message : "The action could not be completed. Please try again.", "bad");
        }
      }, { kind: "danger" }))]);
  }

  function toast(message, tone) {
    // Never report a plain success when the browser refused to store the change
    if (!Hub.store.persistent) {
      message += ". NOT stored: browser storage is full or blocked, so this will be lost on reload.";
      tone = "bad";
    }
    const el = h("div", { class: "toast " + (tone || "") }, message);
    document.getElementById("toasts").append(el);
    setTimeout(() => el.remove(), 3500);
  }

  const empty = (message, action) => h("div", { class: "empty" }, h("p", null, message), action);
  const notice = (message, tone, iconName) => h("div", { class: "notice " + (tone || "") }, icon(iconName || "alert"), h("p", null, message));
  const panel = (title, content, action) => h("section", { class: "panel" }, h("header", null, h("h2", null, title), action), content);
  const pageHead = (title, subtitle, actions) =>
    h("div", { class: "page-head no-print" }, h("div", null, h("h1", null, title), h("p", null, subtitle)), h("div", { class: "actions" }, actions));
  const facts = (pairs) => h("dl", { class: "facts" }, pairs.map(([k, v]) => [h("dt", null, k), h("dd", null, v === "" || v === undefined ? "Not set" : v)]));
  const list = (items, emptyMessage) => (items.length ? h("ul", { class: "list" }, items.map((i) => h("li", null, i))) : empty(emptyMessage));

  // columns: [header, (row) => content]
  function table(columns, rows, emptyMessage) {
    if (!rows.length) return empty(emptyMessage);
    return h("div", { class: "table-wrap" }, h("table", { class: "cards" },
      h("thead", null, h("tr", null, columns.map(([head]) => h("th", { scope: "col" }, head)))),
      h("tbody", null, rows.map((row) => h("tr", null, columns.map(([head, cell]) => h("td", { "data-label": head }, h("span", null, cell(row)))))))));
  }

  /* Filter bar plus results. Only the results are redrawn, so typing keeps focus.
     defs: { key, label, type: "search"|"date"|"select", options } */
  function filtered(defs, state, draw) {
    const results = h("div");
    const redraw = () => results.replaceChildren(...[draw(state)].flat(Infinity).filter(Boolean));
    const bar = h("div", { class: "filters no-print" }, defs.map((d) => {
      const id = "f" + (++fieldCounter);
      const control = d.type === "select" ? select(d.options, state[d.key] || "", { id }) : h("input", { id, type: d.type || "search", value: state[d.key] || "" });
      control.addEventListener(d.type === "select" || d.type === "date" ? "change" : "input", () => { state[d.key] = control.value; redraw(); });
      return h("div", { class: "field" }, h("label", { for: id }, d.label), control);
    }));
    redraw();
    // On phones the filters fold away so the records come first
    const narrow = window.matchMedia("(max-width: 640px)").matches && defs.length > 2;
    return [narrow ? h("details", { class: "filter-toggle no-print", open: defs.some((d) => d.key !== "queue" && state[d.key]) }, h("summary", null, "Filters"), bar) : bar, results];
  }
  const matches = (text, query) => !query || text.toLowerCase().includes(query.toLowerCase());

  const statusCounts = (items) => {
    const count = (s) => items.filter((i) => i.status === s).length;
    const applicable = items.length - count("Not applicable");
    const completed = count("Completed");
    return { completed, inProgress: count("In progress"), blocked: count("Blocked"), notStarted: count("Not started"), na: count("Not applicable"), applicable, percent: applicable ? Math.round((completed / applicable) * 100) : 0 };
  };
  const SEGMENT = { "Completed": "good", "In progress": "warn", "Blocked": "bad", "Not applicable": "na", "Not started": "" };
  // Readiness meter: one segment per item. hrefFor(item) makes segments clickable.
  function meter(items, hrefFor) {
    const c = statusCounts(items);
    const summary = `${c.completed} of ${c.applicable} applicable checks completed, ${c.inProgress} in progress, ${c.blocked} blocked, ${c.notStarted} not started, ${c.na} not applicable.`;
    return h("div", null,
      h("div", { class: "meter", role: "group", "aria-label": summary }, items.map((i) =>
        h(hrefFor ? "a" : "i", { class: SEGMENT[i.status], href: hrefFor && hrefFor(i), title: `${i.title}: ${i.status}`, "aria-label": hrefFor && `${i.title}: ${i.status}` }))),
      h("div", { class: "legend" }, [["good", "Completed", c.completed], ["warn", "In progress", c.inProgress], ["bad", "Blocked", c.blocked], ["", "Not started", c.notStarted], ["na", "Not applicable", c.na]]
        .map(([tone, label, n]) => h("span", null, h("i", { class: tone }), `${label}: ${n}`))));
  }

  const CLOSED_FAULTS = ["Resolved", "Closed"];
  const rules = {
    isOpenFault: (f) => !CLOSED_FAULTS.includes(f.status),
    // Assignments that are no longer valid. Worked out on screen; stored history is never rewritten.
    dutyProblems(d) {
      return [d.assigneeId, d.backupAssigneeId, ...(d.collaboratorIds || [])].filter(Boolean)
        .filter((id) => staff.problem(id, { electrical: d.electrical }))
        .map((id) => `${names.user(id)}: ${staff.active(id) ? "not authorised for electrical work" : "inactive or unavailable"}`);
    },
    dutyReview: (d) => (["Completed", "Cancelled"].includes(d.status) ? [] : rules.dutyProblems(d)),
    faultReview(f) {
      if (!rules.isOpenFault(f) || !f.assignedTo || !staff.problem(f.assignedTo, { electrical: f.electrical })) return [];
      return [`${names.user(f.assignedTo)}: ${staff.active(f.assignedTo) ? "not authorised for electrical work" : "inactive or unavailable"}`];
    },
    isOverdueFault: (f) => !CLOSED_FAULTS.includes(f.status) && !!f.dueAt && f.dueAt < Hub.store.today(),
    isDone: (t) => ["Completed", "Not applicable", "Cancelled"].includes(t.status),
    isOverdue: (t) => !["Completed", "Not applicable", "Cancelled"].includes(t.status) && !!t.dueAt && t.dueAt < Hub.store.now().slice(0, 16),
    // Required check still open within 24 hours of the start (or after it)
    needsAttention(item) {
      const s = Hub.store.get("services", item.serviceId);
      if (!s || !item.required || item.phase !== "before" || rules.isDone(item) || ["Completed", "Cancelled"].includes(s.status)) return false;
      return new Date(`${s.date}T${s.startTime}`) - new Date() < 24 * 3600 * 1000;
    },
    // People scheduled for a service: duty owners, collaborators and anyone added by name
    scheduledIds(eventId) {
      const session = Hub.store.get("trainingSessions", eventId);
      if (session) return session.attendeeIds.slice();
      const ids = new Set((Hub.store.get("services", eventId) || {}).workerIds || []);
      Hub.store.where("dutyAssignments", (d) => d.serviceId === eventId && d.status !== "Cancelled")
        .forEach((d) => [d.assigneeId, d.backupAssigneeId, ...(d.collaboratorIds || [])].forEach((id) => id && ids.add(id)));
      Hub.store.where("checklistItems", item => item.serviceId === eventId && item.status !== "Cancelled")
        .forEach(item => item.assigneeId && ids.add(item.assigneeId));
      return [...ids];
    }
  };

  Hub.ui = { staff, h, icon, badge, button, link, fmt, names, options, select, modal, closeModal, form, confirm, toast, empty, notice, panel, pageHead, facts, list, table, filtered, matches, statusCounts, meter, rules };
  Hub.screens = {};
})();
