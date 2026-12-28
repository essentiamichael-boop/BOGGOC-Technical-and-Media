/* Department reports stored in Supabase. */
(function () {
  const { h, badge, button, link, fmt, names, options, panel, pageHead, table, filtered, facts, form, toast, empty } = Hub.ui;
  const TYPES = [
    ["daily_operations", "Daily operations"], ["weekly_report", "Weekly report"],
    ["service_readiness", "Service readiness"], ["equipment", "Equipment"],
    ["maintenance", "Maintenance"], ["attendance", "Attendance"],
    ["incident", "Incident"], ["general", "General"]
  ];
  const state = { q: "", type: "", from: "", to: "", area: "" };
  const me = () => Hub.auth.userId;
  const typeLabel = value => (TYPES.find(x => x[0] === value) || [value, value])[1];

  Hub.forms.report = function (preset) {
    const p = preset || {};
    const areas = options.areas(Hub.auth.isHead() ? "Department-wide" : "").filter(([id]) => !id || Hub.auth.isHead() || Hub.auth.manages(id) || (Hub.auth.user && Hub.auth.user.functionalAreaIds.includes(id)));
    form("Submit department report", [
      { name: "title", label: "Report title", value: p.title, required: true, wide: true },
      { name: "type", label: "Report type", type: "select", options: TYPES, value: p.type || "general" },
      { name: "functionalAreaId", label: "Functional area", type: "select", options: areas, value: p.functionalAreaId || "", required: !Hub.auth.isHead() },
      { name: "date", label: "Report date", type: "date", value: p.date || Hub.store.today(), required: true },
      { name: "periodStart", label: "Period start (optional)", type: "date", value: p.periodStart },
      { name: "periodEnd", label: "Period end (optional)", type: "date", value: p.periodEnd },
      { name: "content", label: "Report content", type: "textarea", value: p.content, required: true },
      { name: "highlights", label: "Highlights", type: "textarea", value: p.highlights },
      { name: "challenges", label: "Challenges", type: "textarea", value: p.challenges },
      { name: "recommendations", label: "Recommendations", type: "textarea", value: p.recommendations }
    ], async v => {
      if (v.periodStart && v.periodEnd && v.periodStart > v.periodEnd) return { periodEnd: "The period end must be on or after the start date." };
      if (v.functionalAreaId && !Hub.auth.isHead() && !Hub.auth.manages(v.functionalAreaId)) return { functionalAreaId: "Choose a functional area you manage." };
      const remote = await Hub.repository.insert("department_reports", {
        title: v.title, report_type: v.type, functional_area_id: v.functionalAreaId || null,
        report_date: v.date, period_start: v.periodStart || null, period_end: v.periodEnd || null,
        report_content: v.content, highlights: v.highlights || null, challenges: v.challenges || null,
        recommendations: v.recommendations || null, status: "submitted", submitted_by: me()
      });
      Hub.store.applyRemote("insert", "reports", {
        id: remote.id, title: remote.title, type: remote.report_type, functionalAreaId: remote.functional_area_id || "",
        date: remote.report_date, content: remote.report_content, highlights: remote.highlights || "",
        challenges: remote.challenges || "", recommendations: remote.recommendations || "",
        status: "Submitted", submittedBy: remote.submitted_by, reviewedBy: "", reviewNotes: "",
        createdAt: remote.created_at, updatedAt: remote.updated_at
      });
      toast("Report submitted for review");
    }, "Submit report");
  };

  function review(report) {
    if (!Hub.auth.isHead() || report.status !== "Submitted") return toast("Only the Department Head can review submitted reports", "bad");
    form("Review report", [
      { name: "reviewNotes", label: "Review notes", type: "textarea", value: report.reviewNotes }
    ], async v => {
      await Hub.repository.call("review_department_report", { p_report_id: report.id, p_review_notes: v.reviewNotes || null });
      Hub.store.applyRemote("update", "reports", Object.assign({}, report, {
        status: "Reviewed", reviewedBy: me(), reviewNotes: v.reviewNotes || "", reviewedAt: new Date().toISOString()
      }));
      toast("Report reviewed");
    }, "Complete review");
  }

  function reportDetail(report) {
    return [
      h("p", null, link("Back to reports", "#/reports")),
      pageHead(report.title, `${typeLabel(report.type)} · ${fmt.date(report.date)}`, [
        badge(report.status),
        Hub.auth.isHead() && report.status === "Submitted" && button("Review report", () => review(report), { kind: "primary" })
      ]),
      panel("Report information", facts([
        ["Functional area", names.area(report.functionalAreaId)],
        ["Submitted by", names.user(report.submittedBy)],
        ["Submitted", fmt.dateTime(report.createdAt)],
        ["Reviewed by", report.reviewedBy ? names.user(report.reviewedBy) : "Not reviewed"],
        ["Review notes", report.reviewNotes]
      ])),
      panel("Report content", report.content || "No content supplied."),
      panel("Highlights", report.highlights || "None recorded."),
      panel("Challenges", report.challenges || "None recorded."),
      panel("Recommendations", report.recommendations || "None recorded.")
    ];
  }

  function exportCsv(rows) {
    const headings = ["Title", "Type", "Area", "Date", "Status", "Submitted by", "Content", "Highlights", "Challenges", "Recommendations", "Review notes"];
    const cell = value => {
      let text = String(value == null ? "" : value);
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return "\"" + text.replace(/"/g, '""') + "\"";
    };
    const csv = [headings, ...rows.map(r => [r.title, typeLabel(r.type), names.area(r.functionalAreaId), r.date, r.status,
      names.user(r.submittedBy), r.content, r.highlights, r.challenges, r.recommendations, r.reviewNotes])]
      .map(row => row.map(cell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    const a = h("a", { href: url, download: "boggoc-department-reports.csv" });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("CSV exported");
  }

  Hub.screens.reports = function ([id]) {
    if (id) {
      const report = Hub.store.get("reports", id);
      return report ? reportDetail(report) : empty("That report is not available.", link("Back to reports", "#/reports", "primary"));
    }
    const reports = Hub.store.all("reports").slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return [
      pageHead("Reports", "Submit, review and retain department reports.", [
        button("Submit report", () => Hub.forms.report(), { kind: "primary", icon: "plus" }),
        button("Export CSV", () => exportCsv(reports), { disabled: !reports.length })
      ]),
      filtered([
        { key: "q", label: "Search reports" },
        { key: "type", label: "Report type", type: "select", options: options.list(TYPES, "All types") },
        { key: "from", label: "From", type: "date" },
        { key: "to", label: "To", type: "date" },
        { key: "area", label: "Functional area", type: "select", options: options.areas("All areas") }
      ], state, f => panel("Submitted reports", table([
        ["Report", r => link(r.title, "#/reports/" + r.id)],
        ["Type", r => typeLabel(r.type)],
        ["Area", r => names.area(r.functionalAreaId)],
        ["Date", r => fmt.date(r.date)],
        ["Submitted by", r => names.user(r.submittedBy)],
        ["Status", r => badge(r.status)],
        ["Review", r => Hub.auth.isHead() && r.status === "Submitted" ? button("Review", () => review(r), { kind: "small primary" }) : r.reviewNotes || "—"]
      ], reports.filter(r => (!f.type || r.type === f.type) && (!f.from || r.date >= f.from) &&
        (!f.to || r.date <= f.to) && (!f.area || r.functionalAreaId === f.area) &&
        (matches(r.title + " " + r.content, f.q))), "No reports match the filters.")))
    ];
  };
})();