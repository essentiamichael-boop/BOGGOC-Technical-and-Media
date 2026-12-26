/* SAMPLE DATA ONLY. Every person, item and event here is fictional.
   Edit freely, then use Settings > Reset demo data to load your changes.
   Dates are built relative to today so the dashboard always has something to show. */
window.Hub = window.Hub || {};

Hub.createDemoData = function () {
  const pad = (n) => String(n).padStart(2, "0");
  const day = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const at = (offset, time) => `${day(offset)}T${time}`;

  const functionalAreas = [
    ["area_audio", "Audio Operations", "Sound system, mixer, microphones and audio monitoring."],
    ["area_proj", "Projection & Display", "Slides, videos, screens and projectors."],
    ["area_media", "Media Production", "Approved recording, coverage and media-file stewardship."],
    ["area_elec", "Electrical & Lighting", "Lighting and technical electrical systems. Authorised people only for repairs."],
    ["area_equip", "Equipment & Maintenance", "Equipment register, storage and fault follow-up."],
    ["area_ops", "Operations & Reporting", "Coordination, attendance and reports."]
  ].map(([id, name, description]) => ({ id, name, description, active: true }));

  const worker = (n, fullName, role, areas, skills, level, extra) => Object.assign({
    id: "user_00" + n, fullName: fullName + " (demo)", displayName: fullName.split(" ")[0],
    email: fullName.split(" ")[0].toLowerCase() + "@example.com", phone: "", role, active: true,
    functionalAreaIds: areas, skills, level, availability: "", electricalAuthorised: false,
    notes: "Fictional sample record.", createdAt: day(-90)
  }, extra || {});

  const users = [
    worker(1, "Daniel Sample", "Department Head", ["area_ops"], ["Planning", "Reporting"], "Team Lead/Trainer"),
    worker(2, "Grace Example", "Team Leader / Supervisor", ["area_audio", "area_proj"], ["Mixing", "Microphone setup"], "Team Lead/Trainer"),
    worker(3, "Samuel Mock", "Department Worker", ["area_audio"], ["Microphone setup", "Cable handling"], "Competent Operator", { availability: "Sundays and midweek" }),
    worker(4, "Esther Placeholder", "Department Worker", ["area_proj", "area_media"], ["Slides", "Video playback"], "Competent Operator", { availability: "Sundays" }),
    worker(5, "Peter Demo", "Department Worker", ["area_media"], ["Camera", "File backup"], "Beginner"),
    worker(6, "Ruth Testcase", "Department Worker", ["area_elec", "area_equip"], ["Lighting", "Inspection records"], "Competent Operator", { electricalAuthorised: true }),
    worker(7, "Joseph Fictive", "Department Worker", ["area_equip", "area_audio"], ["Inventory"], "Beginner")
  ];

  const service = (id, title, type, offset, start, end, status) => ({
    id, title, type, date: day(offset), startTime: start, endTime: end,
    venue: "Main auditorium (sample)", status, notes: "Sample record.", workerIds: [], report: {}
  });
  const services = [
    service("svc_001", "Sunday Service", "Sunday Service", 1, "09:00", "11:30", "In Preparation"),
    service("svc_002", "Midweek Service", "Midweek Service", 4, "18:00", "19:30", "Scheduled"),
    service("svc_003", "Special Programme (sample)", "Special Programme", 13, "16:00", "19:00", "Draft"),
    service("svc_004", "Sunday Service", "Sunday Service", -6, "09:00", "11:30", "Completed")
  ];
  services[3].report = {
    mediaStatus: "Recorded and backed up (sample)", recordingRef: "Sample drive folder: Recordings/Sunday",
    actionsTaken: "Swapped a noisy microphone cable.", recommendations: "Label spare cables before the next service.",
    author: "Grace Example (demo)"
  };

  // Checklist templates: phase -> [title, functional area, priority, required, minutes from start]
  const phases = {
    before: [
      ["Sound system powered and tested", "area_audio", "High", true, -60],
      ["Microphones checked", "area_audio", "High", true, -45],
      ["Projection / display working", "area_proj", "High", true, -45],
      ["Slides and videos received and tested", "area_proj", "Normal", true, -40],
      ["Lighting checked", "area_elec", "Normal", true, -40],
      ["Recording setup checked, where applicable", "area_media", "Normal", false, -30],
      ["Cables safely arranged", "area_elec", "High", true, -30],
      ["Required support personnel present", "area_ops", "Normal", true, -20]
    ],
    during: [
      ["Audio levels monitored", "area_audio", "Normal", true, 15],
      ["Slides advanced correctly", "area_proj", "Normal", true, 15],
      ["Lighting monitored", "area_elec", "Low", true, 30],
      ["Recording monitored, where applicable", "area_media", "Low", false, 30],
      ["Technical issues logged and communicated", "area_ops", "Normal", true, 60]
    ],
    after: [
      ["Systems shut down correctly", "area_audio", "High", true, 165],
      ["Microphones and accessories counted", "area_audio", "Normal", true, 170],
      ["Equipment returned and stored", "area_equip", "Normal", true, 180],
      ["Faults recorded", "area_equip", "Normal", true, 180],
      ["Recordings saved and backed up", "area_media", "Normal", false, 185],
      ["Area left orderly", "area_ops", "Low", true, 190]
    ]
  };
  const templatePhases = {};
  let t = 0;
  Object.keys(phases).forEach((phase) => {
    templatePhases[phase] = phases[phase].map(([title, functionalAreaId, priority, required, offsetMin]) => ({
      id: "tpl_item_" + (++t), title, description: "", functionalAreaId, priority, required, offsetMin
    }));
  });
  const checklistTemplates = [{ id: "tpl_001", name: "Standard service checklist", serviceType: "Sunday Service", phases: templatePhases, active: true }];

  const owner = { area_audio: "user_003", area_proj: "user_004", area_elec: "user_006", area_media: "user_005", area_ops: "user_001", area_equip: "user_007" };
  const checklistItems = [];
  let c = 0;
  const clock = (start, offsetMin) => {
    const [h, m] = start.split(":").map(Number);
    const total = Math.min(1439, Math.max(0, h * 60 + m + offsetMin));
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  };
  services.forEach((svc) => {
    if (svc.status === "Draft") return;
    Object.keys(templatePhases).forEach((phase) => templatePhases[phase].forEach((tpl) => {
      checklistItems.push({
        id: "item_" + String(++c).padStart(3, "0"), serviceId: svc.id, templateItemId: tpl.id, phase,
        title: tpl.title, description: "", functionalAreaId: tpl.functionalAreaId,
        assigneeId: owner[tpl.functionalAreaId], priority: tpl.priority, required: tpl.required,
        dueAt: `${svc.date}T${clock(svc.startTime, tpl.offsetMin)}`,
        status: svc.status === "Completed" ? "Completed" : "Not started", note: "",
        completedAt: svc.status === "Completed" ? `${svc.date}T${clock(svc.startTime, tpl.offsetMin)}` : null,
        completedBy: svc.status === "Completed" ? owner[tpl.functionalAreaId] : null
      });
    }));
  });
  const set = (index, patch) => Object.assign(checklistItems.filter((i) => i.serviceId === "svc_001")[index], patch);
  const done = (by, time) => ({ status: "Completed", completedBy: by, completedAt: at(0, time) });
  set(0, done("user_003", "10:05"));
  set(1, done("user_003", "10:20"));
  set(2, { status: "In progress" });
  set(3, { status: "Blocked", note: "Sample: waiting for the slides from the programme contact." });
  set(4, done("user_006", "11:00"));

  const duty = (id, serviceId, title, functionalAreaId, assigneeId, backupAssigneeId, offset, time, priority, status, needsBackup) => ({
    id, serviceId, title, functionalAreaId, assigneeId, backupAssigneeId, collaboratorIds: [],
    dueAt: at(offset, time), priority, status, needsBackup, electrical: false, instructions: "Sample duty."
  });
  const dutyAssignments = [
    duty("task_001", "svc_001", "Operate the mixer", "area_audio", "user_003", "user_002", 1, "08:00", "High", "Not started", true),
    duty("task_002", "svc_001", "Run slides and display", "area_proj", "user_004", "", 1, "08:15", "High", "In progress", true),
    duty("task_003", "svc_001", "Operate recording", "area_media", "", "", 1, "08:30", "Normal", "Not started", false),
    duty("task_004", "svc_002", "Set up microphones", "area_audio", "user_003", "", 4, "17:00", "Normal", "Not started", false),
    duty("task_005", "", "Update the equipment storage labels", "area_equip", "user_007", "", -2, "17:00", "Low", "Not started", false),
    duty("task_006", "svc_004", "Lighting cover", "area_elec", "user_006", "", -6, "08:00", "Normal", "Completed", false)
  ];

  const item = (id, name, category, quantity, condition, operationalStatus, location, custodianId) => ({
    id, name: name + " (sample)", category, brandModel: "", serialNumber: "", quantity, condition, operationalStatus,
    location, custodianId, acquiredAt: "", lastInspectionAt: day(-20), notes: "Sample record, not a real inventory count."
  });
  const equipment = [
    item("eq_001", "Digital mixer", "Mixers", 1, "Good", "Working", "Sound desk", "user_002"),
    item("eq_002", "Handheld wireless microphone", "Microphones", 4, "Fair", "Needs Attention", "Audio cabinet", "user_003"),
    item("eq_003", "Projector", "Projection/display", 1, "Good", "Working", "Ceiling mount", "user_004"),
    item("eq_004", "Stage light", "Lighting", 2, "Damaged", "Faulty", "Store room", "user_006"),
    item("eq_005", "HDMI cable", "Cables/adapters", 5, "Unknown", "Unknown", "Store room", "user_007")
  ];
  const equipmentMovements = [{
    id: "move_001", equipmentId: "eq_005", quantity: 1, issuedTo: "Esther Placeholder (demo)", issuedBy: "Joseph Fictive (demo)",
    issuedAt: at(-3, "17:30"), expectedReturnAt: at(2, "12:00"), returnedAt: "", conditionOnReturn: ""
  }];

  const fault = (id, title, description, equipmentId, priority, status, assignedTo, ago, dueIn, electrical) => ({
    id, title, description, equipmentId, systemName: "", location: "Main auditorium (sample)", reportedBy: "user_003",
    reportedAt: at(-ago, "12:15"), dueAt: day(dueIn), priority, impact: "Sample impact note.", assignedTo, status,
    electrical, resolutionNotes: "", resolvedAt: "", updates: [], updatedAt: at(-ago, "12:15")
  });
  const faultReports = [
    fault("fault_001", "Microphone signal drops", "One handheld microphone cuts out now and then.", "eq_002", "High", "In Progress", "user_002", 5, -2, false),
    fault("fault_002", "Stage light casing cracked", "Do not use until a competent, authorised person has checked it.", "eq_004", "Critical", "Acknowledged", "user_006", 1, 0, true),
    fault("fault_003", "Spare HDMI cable is loose", "Picture flickers when the cable is moved.", "eq_005", "Low", "Reported", "", 2, 12, false),
    fault("fault_004", "Projector image out of focus", "Focus adjusted and tested.", "eq_003", "Normal", "Resolved", "user_004", 9, -2, false)
  ];
  Object.assign(faultReports[3], { resolutionNotes: "Refocused and checked with a test slide (sample).", resolvedAt: at(-7, "17:00") });

  const attendance = [["user_002", "Present"], ["user_003", "Present"], ["user_004", "Late"], ["user_006", "Present"], ["user_007", "Excused"]]
    .map(([workerId, status], n) => ({ id: "att_00" + (n + 1), eventId: "svc_004", workerId, status, recordedBy: "user_001", recordedAt: at(-6, "12:00"), note: "" }));
  services[0].workerIds = ["user_002", "user_005", "user_006"];
  services[3].workerIds = ["user_002", "user_003", "user_004", "user_007"];

  const trainingSessions = [{
    id: "train_001", title: "Microphone handling basics", date: day(-12), facilitator: "Grace Example (demo)",
    topics: "Placement, batteries, safe storage", functionalAreaIds: ["area_audio"], attendeeIds: ["user_003", "user_007"],
    outcomes: { user_003: "Practised placement confidently.", user_007: "Needs more practice with battery checks." },
    followUp: "Repeat battery checks with a partner.", notes: "Sample session."
  }];
  const announcements = [
    { id: "ann_001", title: "Arrive early on Sunday", body: "Sample notice: setup checks begin one hour before the service.", category: "Service Instructions", authorId: "user_001", createdAt: day(-1), expiresAt: day(7), pinned: true, readBy: [] },
    { id: "ann_002", title: "Report unsafe equipment", body: "Sample notice: stop using it, isolate it only if safe and you are authorised, and tell the competent person.", category: "Safety", authorId: "user_001", createdAt: day(-5), expiresAt: "", pinned: false, readBy: [] }
  ];
  const technicalRequirements = [{
    id: "req_001", programmeId: "svc_003", requestedBy: "Programme contact (sample)", status: "Under Review", notes: "",
    requirements: { duration: "3 hours", expectedAttendance: "150", microphones: "4 handheld, 1 keyboard input", projection: "Yes", media: "Opening video and slides", lighting: "Stage wash", photography: "Photos of the programme", livestream: "Not confirmed", power: "Coordinate with Power and Transport" }
  }];
  const activityLog = [
    { id: "log_003", actorId: "user_006", action: "completed", entityType: "checklist", entityId: "svc_001", timestamp: at(0, "11:00"), summary: "Completed “Lighting checked”" },
    { id: "log_002", actorId: "user_003", action: "completed", entityType: "checklist", entityId: "svc_001", timestamp: at(0, "10:20"), summary: "Completed “Microphones checked”" },
    { id: "log_001", actorId: "user_003", action: "reported", entityType: "fault", entityId: "fault_002", timestamp: at(-1, "12:15"), summary: "Reported “Stage light casing cracked”" }
  ];

  return {
    version: 1,
    settings: {
      displayName: "Technical, Media & Electrical Services Department", shortName: "TME Services",
      oversight: "Church leadership (to be confirmed)",
      serviceTypes: ["Sunday Service", "Midweek Service", "Special Programme", "Department Meeting"],
      categories: ["Audio", "Microphones", "Mixers", "Speakers", "Projection/display", "Computers", "Cameras", "Lighting", "Electrical accessories", "Cables/adapters", "Other"],
      levels: ["Beginner", "Competent Operator", "Team Lead/Trainer"]
    },
    users, functionalAreas, services, checklistTemplates, checklistItems, dutyAssignments, equipment,
    equipmentMovements, faultReports, attendance, trainingSessions, announcements, technicalRequirements,
    reports: [], reportNotes: {}, activityLog
  };
};
