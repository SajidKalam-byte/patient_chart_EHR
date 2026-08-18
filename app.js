(function () {
  "use strict";

  /* ================================================================
     0. CONSTANTS & GENERAL UTILITIES
     ================================================================ */
  var TODAY = new Date(2026, 7, 18); // Aug 18, 2026 — fixed so the demo is deterministic

  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function toISO(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function parseISO(s) { var p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  var Fmt = {
    date: function (iso, opts) {
      opts = opts || {};
      var d = parseISO(iso);
      var s = MONTHS[d.getMonth()] + " " + d.getDate();
      if (opts.year !== false) s += ", " + d.getFullYear();
      return s;
    },
    shortDate: function (iso) { var d = parseISO(iso); return MONTHS[d.getMonth()] + " " + d.getDate(); },
    time: function (t) { // "10:30" -> "10:30 AM"
      var parts = t.split(":"); var h = Number(parts[0]); var m = parts[1];
      var ampm = h >= 12 ? "PM" : "AM"; var h12 = h % 12 === 0 ? 12 : h % 12;
      return h12 + ":" + m + " " + ampm;
    },
    daysBetween: function (isoA, isoB) { return Math.round((parseISO(isoB) - parseISO(isoA)) / 86400000); },
    relativeToToday: function (iso) {
      var diff = Fmt.daysBetween(toISO(TODAY), iso);
      if (diff === 0) return "Today";
      if (diff === 1) return "Tomorrow";
      if (diff === -1) return "Yesterday";
      if (diff > 0 && diff <= 13) return "in " + diff + " days";
      if (diff < 0 && diff >= -13) return Math.abs(diff) + " days ago";
      return Fmt.date(iso);
    },
    escape: function (str) {
      if (str == null) return "";
      return String(str).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }
  };

  function icon(name, size, cls) {
    size = size || 16;
    return '<svg class="icon' + (cls ? " " + cls : "") + '" width="' + size + '" height="' + size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#icon-' + name + '"/></svg>';
  }

  /* ================================================================
     1. MOCK CLINICAL DATA — single source of truth
     Entities are normalized and cross-referenced by id. Nothing that
     can be derived (timeline, attention, pulse, what-changed, story
     groupings) is hand-authored twice — see the derivation modules below.
     ================================================================ */
  var Data = {
    patient: {
      id: "pt-1001",
      mrn: "MRN-102394",
      firstName: "John", middleName: "Michael", lastName: "Smith",
      dob: "1985-01-14", sex: "Male", pronouns: "he/him",
      initials: "JS",
      contact: {
        phone: "(555) 012-4487",
        email: "john.smith@example.com",
        address: "482 Maple Grove Ln, Riverton, CA 94582",
        preferred: "Patient portal message"
      },
      criticalAlerts: [
        { id: "al-1", type: "allergy", severity: "critical", label: "Penicillin", detail: "Anaphylaxis — hives, throat swelling (2011)" },
        { id: "al-2", type: "directive", severity: "info", label: "Advance directive on file", detail: "Full code, reviewed Feb 2025" }
      ],
      insurance: [
        { payer: "Meridian Health Plans", planName: "Meridian PPO Choice", memberId: "MHP-88213340", group: "GRP-4471", type: "Primary Medical" },
        { payer: "VisionCare Plus", planName: "VisionCare Basic", memberId: "VC-220091", group: "—", type: "Vision" }
      ],
      pharmacy: { name: "Riverton Community Pharmacy", address: "110 Main St, Riverton, CA 94582", phone: "(555) 012-9040" },
      careTeam: [
        { id: "ct-1", name: "Dr. Elena Chen, MD", role: "Primary Care Physician", specialty: "Internal Medicine", org: "Riverton Family Health", phone: "(555) 013-2200", isPrimary: true },
        { id: "ct-2", name: "Dr. Marcus Owusu, MD", role: "Endocrinologist", specialty: "Endocrinology", org: "Bayview Endocrine Associates", phone: "(555) 019-7743" },
        { id: "ct-3", name: "Dr. Priya Nair, MD", role: "Cardiologist", specialty: "Cardiology", org: "Riverton Heart Center", phone: "(555) 014-6690" },
        { id: "ct-4", name: "Sarah Whitfield, RN", role: "Care Coordinator", specialty: "Chronic Care Management", org: "Riverton Family Health", phone: "(555) 013-2201" }
      ]
    },

    appointments: [
      { id: "ap-1", date: "2026-08-24", time: "10:30", type: "Follow-up Visit", provider: "Dr. Elena Chen", location: "Riverton Family Health — Suite 210", reason: "Statin dose follow-up; blood pressure recheck" }
    ],

    problems: [
      { id: "pr-1", label: "Type 2 Diabetes Mellitus", icdCode: "E11.9", status: "active", priority: "high", onsetDate: "2022-03-10", managingProvider: "Dr. Marcus Owusu", trackedMetric: "hba1c", threadId: "thread-diabetes" },
      { id: "pr-2", label: "Essential Hypertension", icdCode: "I10", status: "active", priority: "high", onsetDate: "2020-06-02", managingProvider: "Dr. Elena Chen", trackedMetric: "bp", threadId: "thread-htn" },
      { id: "pr-3", label: "Hyperlipidemia", icdCode: "E78.5", status: "active", priority: "medium", onsetDate: "2023-01-20", managingProvider: "Dr. Elena Chen", trackedMetric: "ldl", threadId: "thread-lipids" },
      { id: "pr-4", label: "Overweight (history of obesity)", icdCode: "E66.3", status: "active", priority: "medium", onsetDate: "2022-03-10", managingProvider: "Dr. Elena Chen", trackedMetric: "weight", threadId: "thread-weight", note: "Peak BMI 32.1 (2022); improving with structured lifestyle program since Feb 2025." },
      { id: "pr-5", label: "Seasonal Allergic Rhinitis", icdCode: "J30.2", status: "active", priority: "low", onsetDate: "2018-04-01", managingProvider: "Dr. Elena Chen" },
      { id: "pr-6", label: "Right Ankle Sprain", icdCode: "S93.401A", status: "resolved", priority: "low", onsetDate: "2024-07-02", resolvedDate: "2024-08-15", managingProvider: "Dr. Elena Chen" },
      { id: "pr-7", label: "Acute Bronchitis", icdCode: "J20.9", status: "resolved", priority: "low", onsetDate: "2023-11-10", resolvedDate: "2023-11-24", managingProvider: "Dr. Elena Chen" }
    ],

    medications: [
      { id: "m-1", name: "Metformin", dose: "1000 mg", route: "Oral", frequency: "Twice daily", status: "active", startDate: "2022-03-10", prescriber: "Dr. Marcus Owusu", indication: "Type 2 Diabetes Mellitus", relatedProblemId: "pr-1", threadId: "thread-diabetes",
        history: [
          { date: "2022-03-10", action: "started", detail: "Metformin 500 mg twice daily started" },
          { date: "2022-09-12", action: "dose-changed", detail: "Increased to 1000 mg twice daily for glycemic control" }
        ] },
      { id: "m-2", name: "Lisinopril", dose: "20 mg", route: "Oral", frequency: "Once daily", status: "active", startDate: "2020-06-02", prescriber: "Dr. Elena Chen", indication: "Essential Hypertension", relatedProblemId: "pr-2", threadId: "thread-htn",
        history: [
          { date: "2020-06-02", action: "started", detail: "Lisinopril 10 mg once daily started" },
          { date: "2026-08-05", action: "dose-changed", detail: "Increased 10 mg → 20 mg — BP remained above goal" }
        ] },
      { id: "m-3", name: "Atorvastatin", dose: "40 mg", route: "Oral", frequency: "Once daily at bedtime", status: "active", startDate: "2023-01-20", prescriber: "Dr. Elena Chen", indication: "Hyperlipidemia", relatedProblemId: "pr-3", threadId: "thread-lipids",
        history: [ { date: "2023-01-20", action: "started", detail: "Atorvastatin 40 mg once daily started" } ] },
      { id: "m-4", name: "Empagliflozin", dose: "10 mg", route: "Oral", frequency: "Once daily", status: "active", startDate: "2026-08-05", prescriber: "Dr. Marcus Owusu", indication: "Type 2 Diabetes Mellitus (adjunct)", relatedProblemId: "pr-1", threadId: "thread-diabetes",
        history: [ { date: "2026-08-05", action: "started", detail: "Added for additional glycemic and cardiovascular benefit" } ] },
      { id: "m-5", name: "Cetirizine", dose: "10 mg", route: "Oral", frequency: "As needed", status: "active", startDate: "2018-04-10", prescriber: "Dr. Elena Chen", indication: "Seasonal Allergic Rhinitis", relatedProblemId: "pr-5",
        history: [ { date: "2018-04-10", action: "started", detail: "Cetirizine 10 mg PRN started" } ] },
      { id: "m-6", name: "Amoxicillin", dose: "500 mg", route: "Oral", frequency: "Three times daily", status: "discontinued", startDate: "2023-11-10", endDate: "2023-11-20", prescriber: "Dr. Elena Chen", indication: "Acute Bronchitis", relatedProblemId: "pr-7",
        history: [ { date: "2023-11-10", action: "started", detail: "Started for acute bronchitis" }, { date: "2023-11-20", action: "stopped", detail: "Course completed" } ] }
    ],

    allergies: [
      { id: "a-1", allergen: "Penicillin", type: "Drug", reaction: "Hives, throat swelling (anaphylaxis)", severity: "critical", status: "active", onsetDate: "2011-05-01" },
      { id: "a-2", allergen: "Shellfish", type: "Food", reaction: "Mild urticaria", severity: "moderate", status: "active", onsetDate: "2015-09-01" },
      { id: "a-3", allergen: "Latex", type: "Environmental", reaction: "Contact dermatitis", severity: "mild", status: "active", onsetDate: "2019-01-01" }
    ],

    vitals: [
      { date: "2022-03-10", encounterId: "e-0", bp: { systolic: 146, diastolic: 94 }, hr: 82, temp: 98.6, rr: 16, spo2: 98, weight: 96.0, height: 178 },
      { date: "2026-06-15", encounterId: "e-1", bp: { systolic: 138, diastolic: 90 }, hr: 78, temp: 98.4, rr: 16, spo2: 98, weight: 88.0, height: 178 },
      { date: "2026-07-12", encounterId: "e-2", bp: { systolic: 136, diastolic: 88 }, hr: 76, temp: 98.6, rr: 16, spo2: 99, weight: 86.5, height: 178 },
      { date: "2026-08-05", encounterId: "e-3", bp: { systolic: 142, diastolic: 91 }, hr: 80, temp: 98.5, rr: 16, spo2: 98, weight: 85.0, height: 178 },
      { date: "2026-08-18", encounterId: "e-4", bp: { systolic: 128, diastolic: 82 }, hr: 74, temp: 98.4, rr: 15, spo2: 99, weight: 84.0, height: 178 }
    ],

    labs: [
      { id: "lab-1", panelName: "Annual Wellness Panel", date: "2026-06-18", encounterId: "e-1", threadIds: ["thread-diabetes", "thread-lipids"], reviewed: true,
        tests: [
          { name: "HbA1c", value: 8.1, unit: "%", refLow: 4.0, refHigh: 5.7, targetHigh: 7.0, flag: "high", priorValue: 8.6, priorDate: "2025-12-10" },
          { name: "LDL Cholesterol", value: 118, unit: "mg/dL", refLow: 0, refHigh: 99, flag: "borderline-high", priorValue: 124, priorDate: "2025-12-10" },
          { name: "HDL Cholesterol", value: 42, unit: "mg/dL", refLow: 40, refHigh: 200, flag: "normal", priorValue: 40, priorDate: "2025-12-10" },
          { name: "Triglycerides", value: 158, unit: "mg/dL", refLow: 0, refHigh: 149, flag: "high", priorValue: 171, priorDate: "2025-12-10" },
          { name: "eGFR", value: 88, unit: "mL/min", refLow: 90, refHigh: 999, flag: "borderline-low", priorValue: 91, priorDate: "2025-12-10" },
          { name: "Creatinine", value: 1.0, unit: "mg/dL", refLow: 0.7, refHigh: 1.3, flag: "normal", priorValue: 1.0, priorDate: "2025-12-10" }
        ] },
      { id: "lab-2", panelName: "Diabetes & Lipid Recheck", date: "2026-08-12", encounterId: "e-3", threadIds: ["thread-diabetes", "thread-lipids"], reviewed: true,
        tests: [
          { name: "HbA1c", value: 7.2, unit: "%", refLow: 4.0, refHigh: 5.7, targetHigh: 7.0, flag: "high", priorValue: 8.1, priorDate: "2026-06-18" },
          { name: "LDL Cholesterol", value: 142, unit: "mg/dL", refLow: 0, refHigh: 99, flag: "high", priorValue: 118, priorDate: "2026-06-18" },
          { name: "HDL Cholesterol", value: 44, unit: "mg/dL", refLow: 40, refHigh: 200, flag: "normal", priorValue: 42, priorDate: "2026-06-18" },
          { name: "Triglycerides", value: 146, unit: "mg/dL", refLow: 0, refHigh: 149, flag: "normal", priorValue: 158, priorDate: "2026-06-18" },
          { name: "eGFR", value: 90, unit: "mL/min", refLow: 90, refHigh: 999, flag: "normal", priorValue: 88, priorDate: "2026-06-18" },
          { name: "Potassium", value: 4.3, unit: "mmol/L", refLow: 3.5, refHigh: 5.1, flag: "normal", priorValue: 4.2, priorDate: "2026-06-18" }
        ] }
    ],

    imaging: [
      { id: "img-1", date: "2026-07-20", type: "Echocardiogram", bodyPart: "Heart", orderingProvider: "Dr. Priya Nair", threadId: "thread-htn",
        findingsSummary: "Normal LV size and systolic function (EF 60%). No LVH. No significant valvular disease.", reportDocId: "doc-echo" }
    ],

    documents: [
      { id: "doc-cardio", title: "Cardiology Consult Letter", type: "Consult Note", date: "2026-07-15", source: "Dr. Priya Nair — Riverton Heart Center", needsReview: true,
        previewText: "Thank you for referring John for evaluation of borderline-elevated blood pressure. Recommend optimizing oral antihypertensive therapy; echocardiogram to follow to rule out structural changes." },
      { id: "doc-echo", title: "Echocardiogram Report", type: "Imaging Report", date: "2026-07-20", source: "Riverton Heart Center", needsReview: false,
        previewText: "Normal LV size and systolic function (EF 60%). No LVH. No significant valvular disease." },
      { id: "doc-lab-jun", title: "Lab Report — Annual Wellness Panel", type: "Lab Report", date: "2026-06-18", source: "Riverton Family Health Lab", needsReview: false, previewText: "HbA1c 8.1%, LDL 118 mg/dL, Triglycerides 158 mg/dL — see Results for full panel." },
      { id: "doc-lab-aug", title: "Lab Report — Diabetes & Lipid Recheck", type: "Lab Report", date: "2026-08-12", source: "Riverton Family Health Lab", needsReview: false, previewText: "HbA1c 7.2% (improved), LDL 142 mg/dL (newly elevated) — see Results for full panel." },
      { id: "doc-avs-0805", title: "After-Visit Summary — Aug 5, 2026", type: "Visit Summary", date: "2026-08-05", source: "Dr. Elena Chen", needsReview: false, previewText: "Lisinopril increased to 20 mg; Empagliflozin 10 mg started; labs ordered for recheck." },
      { id: "doc-directive", title: "Advance Directive", type: "Legal/Administrative", date: "2025-02-01", source: "Patient-provided", needsReview: false, previewText: "Full code status confirmed. Healthcare proxy: Maria Smith (spouse)." }
    ],

    messages: [
      { id: "msg-1", threadId: "th-1", from: "John Smith", to: "Care Team", date: "2026-08-13", subject: "Question about new medication", body: "Hi, I started the new Empagliflozin last week — is it normal to be urinating more often? Otherwise feeling fine.", read: true, priority: "normal" },
      { id: "msg-2", threadId: "th-1", from: "Sarah Whitfield, RN", to: "John Smith", date: "2026-08-13", subject: "Re: Question about new medication", body: "Hi John — yes, increased urination is expected with this medication and usually settles within a couple of weeks. Please keep monitoring for any dizziness and let us know if it doesn't improve.", read: true, priority: "normal" },
      { id: "msg-3", threadId: "th-2", from: "Riverton Family Health", to: "John Smith", date: "2026-08-12", subject: "Your lab results are ready", body: "Your Diabetes & Lipid Recheck results have been posted to your portal. Dr. Chen will review them at your next visit.", read: true, priority: "normal" },
      { id: "msg-4", threadId: "th-3", from: "Riverton Family Health", to: "John Smith", date: "2026-08-17", subject: "Appointment reminder", body: "This is a reminder of your Follow-up Visit tomorrow, Aug 18 at a time to be confirmed with Dr. Chen.", read: false, priority: "normal" }
    ],

    tasks: [
      { id: "task-1", title: "Medication reconciliation", assignedTo: "Sarah Whitfield, RN", dueDate: "2026-08-18", status: "open", priority: "high", note: "Confirm Empagliflozin tolerance and full med list before today's visit." },
      { id: "task-2", title: "Review cardiology consult note", assignedTo: "Dr. Elena Chen", dueDate: "2026-08-19", status: "open", priority: "medium", relatedDocId: "doc-cardio" },
      { id: "task-3", title: "Order diabetic retinal eye exam referral", assignedTo: "Dr. Elena Chen", dueDate: "2026-08-25", status: "open", priority: "medium", relatedGapId: "pg-1" },
      { id: "task-4", title: "Prior authorization — Empagliflozin refill", assignedTo: "Front Office", dueDate: "2026-08-22", status: "open", priority: "low" },
      { id: "task-5", title: "Send after-visit summary — Aug 5", assignedTo: "Front Office", dueDate: "2026-08-06", status: "done", priority: "low" }
    ],

    carePlans: [
      { id: "cp-1", title: "Diabetes Management Plan", category: "Chronic Disease Management", updatedDate: "2026-08-05",
        goals: [
          { description: "Achieve HbA1c below 7.0%", target: "< 7.0%", current: "7.2%", status: "in-progress" },
          { description: "Sustain 10% total body weight loss", target: "≈ 83 kg", current: "84 kg", status: "in-progress" }
        ] },
      { id: "cp-2", title: "Cardiovascular Risk Reduction Plan", category: "Chronic Disease Management", updatedDate: "2026-08-05",
        goals: [
          { description: "Blood pressure below 130/80 mmHg", target: "< 130/80", current: "128/82", status: "achieved" },
          { description: "LDL cholesterol below 100 mg/dL", target: "< 100 mg/dL", current: "142 mg/dL", status: "not-met" }
        ] }
    ],

    preventiveGaps: [
      { id: "pg-1", measure: "Diabetic retinal eye exam", category: "Screening", lastCompleted: "2025-07-01", dueDate: "2026-07-01", status: "overdue" },
      { id: "pg-2", measure: "Diabetic foot exam", category: "Screening", lastCompleted: "2026-06-15", dueDate: "2027-06-15", status: "current" },
      { id: "pg-3", measure: "Influenza vaccination", category: "Immunization", lastCompleted: "2025-10-15", dueDate: "2026-10-15", status: "upcoming" },
      { id: "pg-4", measure: "Colorectal cancer screening", category: "Screening", lastCompleted: null, dueDate: "2030-01-14", status: "not-yet-due", note: "Due at age 45 per standard guidelines" }
    ],

    immunizations: [
      { id: "im-1", vaccine: "Influenza (2025–2026 season)", date: "2025-10-15", administeredBy: "Riverton Family Health", nextDueDate: "2026-10-15" },
      { id: "im-2", vaccine: "Tdap", date: "2021-05-02", administeredBy: "Riverton Family Health", nextDueDate: "2031-05-02" },
      { id: "im-3", vaccine: "COVID-19 (bivalent booster)", date: "2024-11-01", administeredBy: "Riverton Community Pharmacy", nextDueDate: null },
      { id: "im-4", vaccine: "Hepatitis B series", date: "2010-08-01", administeredBy: "—", nextDueDate: null, complete: true }
    ],

    familyHistory: [
      { relation: "Father", note: "Type 2 Diabetes (dx. age 52), Hypertension; deceased age 68 (myocardial infarction)" },
      { relation: "Mother", note: "Hyperlipidemia; living, age 70" },
      { relation: "Brother", note: "Type 2 Diabetes (dx. age 45)" }
    ],
    socialHistory: [
      { label: "Tobacco", value: "Former smoker, quit 2019 (10 pack-year history)" },
      { label: "Alcohol", value: "Occasional — 2–3 drinks per week" },
      { label: "Physical activity", value: "Walks 30 min, 3×/week; enrolled in structured weight-loss program since Feb 2025" },
      { label: "Diet", value: "Reduced-carbohydrate diet since Jan 2025" },
      { label: "Occupation", value: "Software engineering manager" }
    ],
    surgicalHistory: [
      { procedure: "Appendectomy", date: "2005-06-01", note: "Uncomplicated" },
      { procedure: "Right knee arthroscopy", date: "2016-03-14", note: "Meniscus repair" }
    ],

    referrals: [
      { id: "ref-1", toProvider: "Dr. Priya Nair", specialty: "Cardiology", reason: "Hypertension risk stratification / evaluation", dateOrdered: "2026-06-30", status: "completed", relatedEncounterId: "e-1", threadId: "thread-htn" }
    ],

    encounters: [
      { id: "e-0", date: "2022-03-10", type: "Office Visit", status: "completed", provider: "Dr. Elena Chen", location: "Riverton Family Health",
        reasonForVisit: "New patient visit — fatigue, increased thirst and urination",
        diagnosesAddressed: ["pr-1", "pr-4"], threadIds: ["thread-diabetes", "thread-weight"],
        soap: {
          subjective: "New patient reports 3 months of fatigue, polyuria, and polydipsia. Family history significant for T2DM.",
          objective: "BP 146/94, weight 96.0 kg, BMI 30.3. Random glucose 210 mg/dL in office.",
          assessment: "New diagnosis of Type 2 Diabetes Mellitus. Overweight/obesity contributing.",
          plan: "Start Metformin 500 mg BID. Diabetes education referral. Recheck HbA1c in 3 months. Discuss weight management."
        } },
      { id: "e-1", date: "2026-06-15", type: "Annual Physical", status: "completed", provider: "Dr. Elena Chen", location: "Riverton Family Health",
        reasonForVisit: "Annual wellness examination",
        diagnosesAddressed: ["pr-1", "pr-2", "pr-3", "pr-4", "pr-5"], threadIds: ["thread-diabetes", "thread-htn", "thread-lipids", "thread-weight"],
        soap: {
          subjective: "Feeling generally well. Reports adherence to Metformin and Lisinopril. Continuing weight-loss program, down 8 kg since February.",
          objective: "BP 138/90, HR 78, weight 88.0 kg. Lungs clear, heart regular rate and rhythm, no edema.",
          assessment: "T2DM and hypertension with room for improved control. Lipids not yet optimal. Weight trending favorably.",
          plan: "Order Annual Wellness Panel (HbA1c, lipid panel, CMP, CBC). Consider cardiology referral given borderline BP trend over past year. Continue current medications and lifestyle program."
        },
        changedSinceLast: [] },
      { id: "e-2", date: "2026-07-12", type: "Telehealth Visit", status: "completed", provider: "Dr. Marcus Owusu", location: "Telehealth",
        reasonForVisit: "Diabetes and weight management follow-up",
        diagnosesAddressed: ["pr-1", "pr-4"], threadIds: ["thread-diabetes", "thread-weight"],
        soap: {
          subjective: "Reports good adherence, no hypoglycemic symptoms. Continuing reduced-carbohydrate diet and regular walking.",
          objective: "Weight 86.5 kg, down 1.5 kg since last visit. No acute complaints.",
          assessment: "Glycemic control improving; awaiting recheck labs. Weight loss progressing toward goal.",
          plan: "Continue current regimen. Reinforce lifestyle measures. Will reassess after cardiology consult and repeat labs."
        },
        changedSinceLast: [] },
      { id: "e-3", date: "2026-08-05", type: "Follow-up Visit", status: "completed", provider: "Dr. Elena Chen", location: "Riverton Family Health",
        reasonForVisit: "Blood pressure recheck and diabetes medication adjustment",
        diagnosesAddressed: ["pr-1", "pr-2"], threadIds: ["thread-diabetes", "thread-htn"],
        soap: {
          subjective: "Home BP readings averaging 138–144/88–92 despite adherence to Lisinopril 10 mg. No chest pain, no dyspnea.",
          objective: "BP 142/91, HR 80, weight 85.0 kg. Cardiology echo (Jul 20) reviewed — normal LV function, no LVH.",
          assessment: "Hypertension above goal despite adherence; echo reassuring. Diabetes with room for tighter control.",
          plan: "Increase Lisinopril 10 mg → 20 mg. Start Empagliflozin 10 mg daily for combined glycemic/cardiovascular/renal benefit. Recheck HbA1c and lipid panel in one week. Continue home BP monitoring."
        },
        changedSinceLast: [
          { kind: "medication-changed", label: "Lisinopril dose increased", detail: "10 mg → 20 mg once daily", medicationId: "m-2", sourceRef: { type: "encounter", id: "e-3" } },
          { kind: "medication-started", label: "Empagliflozin started", detail: "10 mg once daily added for glycemic and cardiovascular benefit", medicationId: "m-4", sourceRef: { type: "encounter", id: "e-3" } }
        ] },
      { id: "e-4", date: "2026-08-18", type: "Follow-up Visit", status: "in-progress", provider: "Dr. Elena Chen", location: "Riverton Family Health — Suite 210",
        reasonForVisit: "Review recent labs; diabetes, hypertension and lipid follow-up",
        diagnosesAddressed: ["pr-1", "pr-2", "pr-3"], threadIds: ["thread-diabetes", "thread-htn", "thread-lipids", "thread-weight"],
        soap: {
          subjective: "Reports improved energy. Home BP averaging 126–132/80–84 over the past week. No hypoglycemic episodes on the new regimen. Tolerating Empagliflozin well aside from mild initial increase in urination.",
          objective: "BP 128/82, HR 74, weight 84.0 kg. Recheck labs (Aug 12) show HbA1c improved to 7.2%; LDL newly elevated at 142 mg/dL.",
          assessment: "Diabetes improving on current regimen. Blood pressure at goal on increased Lisinopril. LDL newly elevated — statin intensification indicated.",
          plan: "Increase Atorvastatin 40 mg → 80 mg. Recheck lipid panel in 3 months. Continue home BP monitoring and current diabetes regimen. Return in 6 weeks."
        } }
    ]
  };

  // The encounter immediately before "today" — the reference point for What Changed / Today's Visit.
  var LAST_COMPLETED_ENCOUNTER_ID = "e-3";
  var TODAY_ENCOUNTER_ID = "e-4";

  function byId(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; return null; }
  function findEncounter(id) { return byId(Data.encounters, id); }

  /* ================================================================
     2. STATUS SEMANTICS — one lookup table, reused everywhere
     ================================================================ */
  var StatusMeta = {
    normal: { icon: "check-circle", label: "Normal" },
    attention: { icon: "alert-triangle", label: "Attention" },
    critical: { icon: "alert-octagon", label: "Critical" },
    inactive: { icon: "minus-circle", label: "Inactive" },
    info: { icon: "info", label: "Information" },
    actionRequired: { icon: "clipboard", label: "Action Required" },
    resolved: { icon: "check-circle", label: "Resolved" }
  };
  function badge(status, text, opts) {
    opts = opts || {};
    var meta = StatusMeta[status] || StatusMeta.info;
    var size = opts.size === "sm" ? " badge--sm" : "";
    return '<span class="badge badge--' + status + size + '">' + icon(meta.icon, opts.iconSize || 13) + "<span>" + Fmt.escape(text) + "</span></span>";
  }
  function trendArrowIcon(arrow) {
    return arrow === "down" ? "trending-down" : arrow === "up" ? "trending-up" : "minus";
  }

  /* ================================================================
     3. CONDITION STATUS — single shared trend/status helper
     Used by Patient Pulse, Clinical Story trend annotations, and
     Clinical Attention's condition-derived entries, so a condition's
     status can never disagree between surfaces.
     ================================================================ */
  var ConditionStatus = {
    compute: function (current, prior, opts) {
      opts = opts || {};
      var lowerIsBetter = opts.lowerIsBetter !== false;
      var target = opts.target != null ? opts.target : null;
      var arrow = "flat";
      if (prior != null && current != null) {
        if (current < prior) arrow = "down";
        else if (current > prior) arrow = "up";
      }
      var improvingDir = lowerIsBetter ? "down" : "up";
      var worseningDir = lowerIsBetter ? "up" : "down";
      var status = "stable";
      if (target != null) {
        var atGoal = lowerIsBetter ? current <= target : current >= target;
        status = atGoal ? "stable" : "attention";
      }
      if (arrow === improvingDir) status = "improving";
      else if (arrow === worseningDir) status = "attention";
      return { arrow: arrow, status: status };
    }
  };

  /* ================================================================
     4. PATIENT PULSE — condition-by-condition current state
     ================================================================ */
  var Pulse = {
    build: function () {
      var rows = [];

      // Diabetes — HbA1c
      var hba1cNow = Data.labs[1].tests[0], hba1cPrior = Data.labs[0].tests[0];
      var dm = ConditionStatus.compute(hba1cNow.value, hba1cPrior.value, { lowerIsBetter: true, target: hba1cNow.targetHigh });
      rows.push({
        id: "pulse-diabetes", label: "Diabetes", arrow: dm.arrow, status: dm.status,
        valueText: hba1cNow.value + "% HbA1c", dateText: Fmt.shortDate(Data.labs[1].date),
        priorText: hba1cPrior.value + "% (" + Fmt.shortDate(Data.labs[0].date) + ")",
        sparkline: [8.6, 8.1, 7.2],
        sourceRef: { type: "lab", id: "lab-2" }
      });

      // Hypertension — systolic/diastolic BP
      var bpNow = Data.vitals[4].bp, bpPrior = Data.vitals[3].bp;
      var htn = ConditionStatus.compute(bpNow.systolic, bpPrior.systolic, { lowerIsBetter: true, target: 130 });
      rows.push({
        id: "pulse-htn", label: "Hypertension", arrow: htn.arrow, status: htn.status,
        valueText: bpNow.systolic + "/" + bpNow.diastolic + " mmHg", dateText: Fmt.shortDate(Data.vitals[4].date),
        priorText: bpPrior.systolic + "/" + bpPrior.diastolic + " mmHg (" + Fmt.shortDate(Data.vitals[3].date) + ")",
        sparkline: [138, 136, 142, 128],
        sourceRef: { type: "vitals", id: "2026-08-18" }
      });

      // Hyperlipidemia — LDL
      var ldlNow = Data.labs[1].tests[1], ldlPrior = Data.labs[0].tests[1];
      var lip = ConditionStatus.compute(ldlNow.value, ldlPrior.value, { lowerIsBetter: true, target: 100 });
      rows.push({
        id: "pulse-lipids", label: "Hyperlipidemia", arrow: lip.arrow, status: lip.status,
        valueText: ldlNow.value + " mg/dL LDL", dateText: Fmt.shortDate(Data.labs[1].date),
        priorText: ldlPrior.value + " mg/dL (" + Fmt.shortDate(Data.labs[0].date) + ")",
        sparkline: [124, 118, 142],
        sourceRef: { type: "lab", id: "lab-2" }
      });

      // Weight
      var wNow = Data.vitals[4], wPrior = Data.vitals[3];
      var wt = ConditionStatus.compute(wNow.weight, wPrior.weight, { lowerIsBetter: true, target: 83 });
      rows.push({
        id: "pulse-weight", label: "Weight", arrow: wt.arrow, status: wt.status,
        valueText: wNow.weight + " kg", dateText: Fmt.shortDate(wNow.date),
        priorText: wPrior.weight + " kg (" + Fmt.shortDate(wPrior.date) + ")",
        sparkline: [88.0, 86.5, 85.0, 84.0],
        sourceRef: { type: "vitals", id: "2026-08-18" }
      });

      return rows;
    }
  };

  /* ================================================================
     5. TIMELINE + CLINICAL STORY — derived, never hand-authored
     ================================================================ */
  var Timeline = {
    build: function () {
      var events = [];

      Data.encounters.forEach(function (e) {
        events.push({ id: "tl-enc-" + e.id, date: e.date, type: "encounter", title: e.type, summary: e.reasonForVisit,
          threadIds: e.threadIds || [], sourceRef: { type: "encounter", id: e.id } });
      });
      Data.labs.forEach(function (l) {
        var abnormal = l.tests.filter(function (t) { return t.flag && t.flag !== "normal"; }).length;
        events.push({ id: "tl-lab-" + l.id, date: l.date, type: "lab", title: l.panelName,
          summary: abnormal ? abnormal + " result" + (abnormal > 1 ? "s" : "") + " flagged" : "All results within range",
          threadIds: l.threadIds || [], sourceRef: { type: "lab", id: l.id } });
      });
      Data.imaging.forEach(function (im) {
        events.push({ id: "tl-img-" + im.id, date: im.date, type: "imaging", title: im.type, summary: im.findingsSummary,
          threadIds: im.threadId ? [im.threadId] : [], sourceRef: { type: "imaging", id: im.id } });
      });
      Data.medications.forEach(function (m) {
        m.history.forEach(function (h, i) {
          events.push({ id: "tl-med-" + m.id + "-" + i, date: h.date, type: "medication", title: m.name + " " + h.action.replace("-", " "),
            summary: h.detail, threadIds: m.threadId ? [m.threadId] : [], sourceRef: { type: "medication", id: m.id } });
        });
      });
      Data.referrals.forEach(function (r) {
        events.push({ id: "tl-ref-" + r.id, date: r.dateOrdered, type: "referral", title: "Referral to " + r.specialty,
          summary: r.reason, threadIds: r.threadId ? [r.threadId] : [], sourceRef: { type: "referral", id: r.id } });
      });
      Data.immunizations.forEach(function (im) {
        events.push({ id: "tl-imm-" + im.id, date: im.date, type: "immunization", title: im.vaccine, summary: "Administered by " + im.administeredBy,
          threadIds: [], sourceRef: { type: "immunization", id: im.id } });
      });
      Data.surgicalHistory.forEach(function (s, i) {
        events.push({ id: "tl-proc-" + i, date: s.date, type: "procedure", title: s.procedure, summary: s.note, threadIds: [],
          sourceRef: { type: "procedure", id: "surg-" + i } });
      });
      Data.carePlans.forEach(function (cp) {
        events.push({ id: "tl-cp-" + cp.id, date: cp.updatedDate, type: "care-plan", title: cp.title + " updated",
          summary: cp.goals.map(function (g) { return g.description; }).join("; "), threadIds: [], sourceRef: { type: "care-plan", id: cp.id } });
      });
      // A single representative message worth surfacing on the clinical timeline (not every portal message).
      events.push({ id: "tl-msg-1", date: "2026-08-13", type: "message", title: "Patient message — medication question",
        summary: "Asked about increased urination on Empagliflozin", threadIds: ["thread-diabetes"], sourceRef: { type: "message", id: "msg-1" } });

      events.sort(function (a, b) { return parseISO(b.date) - parseISO(a.date); });
      return events;
    },

    filter: function (events, opts) {
      opts = opts || {};
      return events.filter(function (e) {
        if (opts.types && opts.types.length && opts.types.indexOf(e.type) === -1) return false;
        if (opts.sinceDays != null) {
          var diff = Fmt.daysBetween(e.date, toISO(TODAY));
          if (diff > opts.sinceDays) return false;
        }
        return true;
      });
    },

    // Group into named clinical threads — only where the mock data declares an explicit threadId.
    buildStory: function (events) {
      var THREADS = [
        { id: "thread-diabetes", title: "Diabetes Management" },
        { id: "thread-htn", title: "Hypertension Management" },
        { id: "thread-lipids", title: "Lipid Management" },
        { id: "thread-weight", title: "Weight & Metabolic Health" }
      ];
      var pulseById = {};
      Pulse.build().forEach(function (p) { pulseById[p.id] = p; });
      var threadToPulse = { "thread-diabetes": "pulse-diabetes", "thread-htn": "pulse-htn", "thread-lipids": "pulse-lipids", "thread-weight": "pulse-weight" };

      return THREADS.map(function (t) {
        var memberEvents = events.filter(function (e) { return e.threadIds && e.threadIds.indexOf(t.id) !== -1; })
          .slice().sort(function (a, b) { return parseISO(a.date) - parseISO(b.date); });
        var trend = pulseById[threadToPulse[t.id]] || { status: "stable", arrow: "flat" };
        return { id: t.id, title: t.title, events: memberEvents, trendStatus: trend.status, trendArrow: trend.arrow };
      }).filter(function (t) { return t.events.length > 0; });
    }
  };

  /* ================================================================
     6. WHAT CHANGED SINCE LAST VISIT — derived diff, standalone card
     ================================================================ */
  var WhatChanged = {
    build: function () {
      var last = findEncounter(LAST_COMPLETED_ENCOUNTER_ID);
      var deltas = (last.changedSinceLast || []).slice();

      // Append lab results that came back after the last visit and before today.
      Data.labs.forEach(function (l) {
        if (parseISO(l.date) <= parseISO(last.date)) return;
        l.tests.forEach(function (t) {
          if (t.priorValue == null) return;
          if (t.flag === "high" || t.flag === "low") {
            var wasAbnormal = t.priorValue > (t.refHigh || Infinity) || t.priorValue < (t.refLow || -Infinity) ||
              (t.targetHigh != null && t.priorValue > t.targetHigh);
            var improving = t.value < t.priorValue; // lower-is-better across every test tracked in this demo
            if (improving && wasAbnormal) {
              deltas.push({ kind: "lab-improved", label: t.name + " improved", detail: t.priorValue + " " + t.unit + " → " + t.value + " " + t.unit,
                sourceRef: { type: "lab", id: l.id } });
            } else if (!improving && !wasAbnormal) {
              deltas.push({ kind: "lab-new-abnormal", label: "New abnormal result", detail: t.name + " " + t.value + " " + t.unit,
                sourceRef: { type: "lab", id: l.id } });
            }
          }
        });
      });
      return { sinceDate: last.date, sinceLabel: last.type + " · " + Fmt.date(last.date), deltas: deltas };
    }
  };

  /* ================================================================
     7. TODAY'S VISIT — compact orienting context (not a signature concept)
     ================================================================ */
  var CurrentVisit = {
    build: function () {
      var current = findEncounter(TODAY_ENCOUNTER_ID);
      var prior = findEncounter(LAST_COMPLETED_ENCOUNTER_ID);
      return { current: current, prior: prior };
    }
  };

  /* ================================================================
     8. CLINICAL ATTENTION — prioritized, capped, derived rollup
     ================================================================ */
  var ClinicalAttention = {
    build: function () {
      var items = [];

      // Critical — safety flag, always contextually relevant, never fabricated.
      Data.patient.criticalAlerts.filter(function (a) { return a.severity === "critical"; }).forEach(function (a) {
        items.push({ id: "att-" + a.id, tier: "critical", title: a.label + " allergy on file", detail: "Confirm before prescribing any new medication.", date: null, sourceRef: null });
      });

      // Attention — condition trending the wrong way (from the same Pulse computation).
      Pulse.build().filter(function (p) { return p.status === "attention"; }).forEach(function (p) {
        items.push({ id: "att-" + p.id, tier: "attention", title: p.label + " — " + p.valueText + " remains above target", detail: "Prior: " + p.priorText, date: null, sourceRef: p.sourceRef });
      });

      // Action Required — overdue preventive care + open reconciliation/administrative tasks.
      Data.preventiveGaps.filter(function (g) { return g.status === "overdue"; }).forEach(function (g) {
        items.push({ id: "att-" + g.id, tier: "actionRequired", title: g.measure + " overdue", detail: "Last completed " + Fmt.date(g.lastCompleted), date: g.dueDate, sourceRef: { type: "preventive", id: g.id } });
      });
      Data.tasks.filter(function (t) { return t.status === "open" && t.priority === "high"; }).forEach(function (t) {
        items.push({ id: "att-" + t.id, tier: "actionRequired", title: t.title, detail: "Assigned to " + t.assignedTo + " · due " + Fmt.relativeToToday(t.dueDate), date: t.dueDate, sourceRef: { type: "task", id: t.id } });
      });

      // Information — new, unreviewed documents.
      Data.documents.filter(function (d) { return d.needsReview; }).forEach(function (d) {
        items.push({ id: "att-" + d.id, tier: "info", title: "New " + d.type.toLowerCase() + " available", detail: d.title + " — " + d.source, date: d.date, sourceRef: { type: "document", id: d.id } });
      });

      // Resolved — proof of closure, shown collapsed and de-emphasized.
      var bpNow = Data.vitals[4].bp, bpPrior = Data.vitals[3].bp;
      if (bpNow.systolic < 130 && bpPrior.systolic >= 140) {
        items.push({ id: "att-bp-resolved", tier: "resolved", title: "Blood pressure back at goal", detail: bpPrior.systolic + "/" + bpPrior.diastolic + " → " + bpNow.systolic + "/" + bpNow.diastolic + " mmHg", date: Data.vitals[4].date, sourceRef: { type: "vitals", id: "2026-08-18" } });
      }

      var order = { critical: 0, actionRequired: 1, attention: 2, info: 3, resolved: 4 };
      items.sort(function (a, b) { return order[a.tier] - order[b.tier]; });
      return items;
    }
  };

  /* ================================================================
     9. PROVENANCE — one mechanism: summary -> source -> drawer
     ================================================================ */
  var Provenance = {
    label: function (ref) {
      if (!ref) return null;
      switch (ref.type) {
        case "encounter": var e = findEncounter(ref.id); return e ? e.type + " · " + Fmt.date(e.date) : null;
        case "lab": var l = byId(Data.labs, ref.id); return l ? l.panelName + " · " + Fmt.date(l.date) : null;
        case "imaging": var im = byId(Data.imaging, ref.id); return im ? im.type + " · " + Fmt.date(im.date) : null;
        case "medication": var m = byId(Data.medications, ref.id); return m ? m.name + " history" : null;
        case "vitals": var v = byId(Data.vitals, "x"); return "Vitals · " + Fmt.date(ref.id);
        case "document": var d = byId(Data.documents, ref.id); return d ? d.title : null;
        case "task": var t = byId(Data.tasks, ref.id); return t ? "Task · " + t.title : null;
        case "preventive": var g = byId(Data.preventiveGaps, ref.id); return g ? g.measure : null;
        case "referral": var r = byId(Data.referrals, ref.id); return r ? "Referral · " + r.specialty : null;
        case "message": return "Patient message";
        default: return null;
      }
    },
    link: function (ref, textOverride) {
      if (!ref) return "";
      var label = textOverride || this.label(ref);
      if (!label) return "";
      return '<button type="button" class="source-link" data-open-source=\'' + JSON.stringify(ref).replace(/'/g, "&#39;") + "'>" +
        icon("link", 12) + "<span>Source: " + Fmt.escape(label) + "</span></button>";
    },
    open: function (ref) {
      switch (ref.type) {
        case "encounter": Drawers.open("encounter", ref.id); break;
        case "lab": Drawers.open("lab", ref.id); break;
        case "imaging": Drawers.open("imaging", ref.id); break;
        case "medication": Drawers.open("medication", ref.id); break;
        case "document": Drawers.open("document", ref.id); break;
        case "task": Drawers.open("task", ref.id); break;
        case "preventive": Drawers.open("preventive", ref.id); break;
        case "referral": Drawers.open("referral", ref.id); break;
        case "vitals": Drawers.open("vitals", ref.id); break;
        case "message": Drawers.open("message", "th-1"); break;
      }
    }
  };

  /* ================================================================
     10. SEARCH INDEX — powers the command palette
     ================================================================ */
  var Search = {
    index: function () {
      var out = [];
      Data.problems.forEach(function (p) { out.push({ group: "Problems", label: p.label, sub: p.status + " · " + p.icdCode, action: function () { Nav.goTo("clinical", "problems"); Drawers.open("problem", p.id); } }); });
      Data.medications.forEach(function (m) { out.push({ group: "Medications", label: m.name + " " + m.dose, sub: m.status, action: function () { Nav.goTo("clinical", "medications"); Drawers.open("medication", m.id); } }); });
      Data.allergies.forEach(function (a) { out.push({ group: "Allergies", label: a.allergen, sub: a.severity, action: function () { Nav.goTo("clinical", "allergies"); } }); });
      Data.labs.forEach(function (l) { out.push({ group: "Labs", label: l.panelName, sub: Fmt.date(l.date), action: function () { Drawers.open("lab", l.id); } }); });
      Data.imaging.forEach(function (im) { out.push({ group: "Imaging", label: im.type, sub: Fmt.date(im.date), action: function () { Drawers.open("imaging", im.id); } }); });
      Data.documents.forEach(function (d) { out.push({ group: "Documents", label: d.title, sub: Fmt.date(d.date), action: function () { Drawers.open("document", d.id); } }); });
      Data.encounters.forEach(function (e) { out.push({ group: "Encounters", label: e.type + " — " + e.reasonForVisit, sub: Fmt.date(e.date), action: function () { Nav.goTo("encounters"); Drawers.open("encounter", e.id); } }); });
      Data.messages.forEach(function (m) { out.push({ group: "Messages", label: m.subject, sub: "from " + m.from, action: function () { Nav.goTo("communication", "messages"); } }); });
      Timeline.buildStory(Timeline.build()).forEach(function (t) { out.push({ group: "Clinical Story", label: t.title, sub: t.events.length + " events", action: function () { Nav.goTo("overview"); State.storyMode = "story"; Render.overview(); scrollToId("card-clinical-story"); } }); });
      ClinicalAttention.build().forEach(function (a) { out.push({ group: "Clinical Attention", label: a.title, sub: StatusMeta[a.tier].label, action: function () { Nav.goTo("overview"); scrollToId("card-clinical-attention"); } }); });
      out.push({ group: "Actions", label: "Compose message to patient", sub: "Communication", action: function () { Modals.open("compose-message"); } });
      out.push({ group: "Actions", label: "Create task", sub: "Communication", action: function () { Modals.open("create-task"); } });
      out.push({ group: "Actions", label: "Toggle theme", sub: "Light / Dark", action: function () { Theme.toggle(); } });
      return out;
    },
    score: function (query, text) {
      query = query.toLowerCase(); text = text.toLowerCase();
      if (!query) return 1;
      if (text.indexOf(query) === 0) return 100;
      if (text.indexOf(" " + query) !== -1) return 80;
      if (text.indexOf(query) !== -1) return 60;
      // subsequence match
      var qi = 0;
      for (var i = 0; i < text.length && qi < query.length; i++) if (text[i] === query[qi]) qi++;
      return qi === query.length ? 20 : 0;
    },
    query: function (q) {
      var items = this.index();
      var scored = items.map(function (it) { return { it: it, score: Search.score(q, it.label + " " + it.group) }; })
        .filter(function (s) { return s.score > 0; })
        .sort(function (a, b) { return b.score - a.score; });
      return scored.slice(0, 24).map(function (s) { return s.it; });
    }
  };

  function scrollToId(id) {
    var el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
  function prefersReducedMotion() { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  /* ================================================================
     11. APP STATE
     ================================================================ */
  var State = {
    tab: "overview",
    subtab: { clinical: "problems", results: "labs", care: "plans", communication: "messages" },
    storyMode: "timeline", // 'timeline' | 'story'
    timelineFilter: [],
    focusMode: null,
    overviewCards: JSON.parse(localStorage.getItem("meridian.overviewCards") || "null") || {
      todaysVisit: true, attention: true, whatChanged: true, pulse: true, story: true, upcoming: true, recent: true
    },
    drawerStack: []
  };

  /* ================================================================
     12. RENDER — one function per surface
     ================================================================ */
  var Render = {

    header: function () {
      var p = Data.patient;
      var flags = p.criticalAlerts.map(function (a) {
        return badge(a.severity === "critical" ? "critical" : "info", a.label, { size: "sm" });
      }).join("");
      var highPriority = Data.problems.filter(function (pr) { return pr.status === "active" && pr.priority === "high"; });
      flags += highPriority.map(function (pr) { return badge("inactive", pr.label, { size: "sm" }); }).join("");
      document.getElementById("patient-id-flags").innerHTML = flags;

      var appt = Data.appointments[0];
      document.getElementById("patient-next-appt").textContent = Fmt.date(appt.date) + " · " + Fmt.time(appt.time);
      var pcp = Data.patient.careTeam.filter(function (c) { return c.isPrimary; })[0];
      document.getElementById("patient-pcp").textContent = pcp.name;

      var topAllergy = p.criticalAlerts.filter(function (a) { return a.severity === "critical"; })[0];
      var compact = "John Smith · 41M · " + p.mrn;
      if (topAllergy) compact += " — " + icon("alert-triangle", 12) + " " + topAllergy.label;
      compact += " · Next: " + Fmt.shortDate(appt.date);
      document.getElementById("patient-id-compact-text").innerHTML = compact;

      document.getElementById("patient-more-content").innerHTML =
        '<div class="more-section"><h3>Contact</h3><p>' + p.contact.phone + "<br>" + p.contact.email + "<br>" + p.contact.address + '</p><p class="muted">Preferred contact: ' + p.contact.preferred + "</p></div>" +
        '<div class="more-section"><h3>Care Team</h3>' + p.careTeam.map(function (c) {
          return '<div class="more-row"><strong>' + c.name + "</strong><span>" + c.role + " · " + c.org + "</span></div>";
        }).join("") + "</div>" +
        '<div class="more-section"><h3>Insurance</h3>' + p.insurance.map(function (i) {
          return '<div class="more-row"><strong>' + i.payer + "</strong><span>" + i.planName + " · ID " + i.memberId + "</span></div>";
        }).join("") + "</div>" +
        '<div class="more-section"><h3>Pharmacy</h3><p>' + p.pharmacy.name + "<br>" + p.pharmacy.address + "<br>" + p.pharmacy.phone + "</p></div>";
    },

    overview: function () {
      var grid = document.getElementById("overview-grid");
      var html = "";
      if (State.overviewCards.todaysVisit) html += Render.todaysVisit();
      if (State.overviewCards.attention) html += Render.clinicalAttention();
      if (State.overviewCards.whatChanged) html += Render.whatChanged();
      if (State.overviewCards.pulse) html += Render.patientPulse();
      if (State.overviewCards.story) html += Render.clinicalStory();
      if (State.overviewCards.upcoming) html += Render.upcomingAndGaps();
      if (State.overviewCards.recent) html += Render.recentResults();
      html += Render.customizeControl();
      grid.innerHTML = html;
      Render.wireOverviewInteractions();
    },

    todaysVisit: function () {
      var cv = CurrentVisit.build();
      var c = cv.current, pr = cv.prior;
      return '<div class="todays-visit" id="card-todays-visit">' +
        '<span class="todays-visit__badge">' + (c.status === "in-progress" ? "Today · In Progress" : "Today") + "</span>" +
        '<button type="button" class="todays-visit__link" data-open-source=\'' + JSON.stringify({ type: "encounter", id: c.id }) + "'>" +
          "<strong>" + c.type + "</strong> with " + c.provider + " — " + Fmt.escape(c.reasonForVisit) +
        "</button>" +
        '<span class="todays-visit__sep">·</span>' +
        '<button type="button" class="todays-visit__link todays-visit__link--muted" data-open-source=\'' + JSON.stringify({ type: "encounter", id: pr.id }) + "'>" +
          "Last seen " + Fmt.shortDate(pr.date) + " for " + Fmt.escape(pr.reasonForVisit.split(";")[0].split(" and ")[0]) +
        "</button>" +
      "</div>";
    },

    clinicalAttention: function () {
      var items = ClinicalAttention.build();
      var active = items.filter(function (i) { return i.tier !== "resolved"; });
      var resolved = items.filter(function (i) { return i.tier === "resolved"; });
      var visible = active.slice(0, 6);
      var overflow = active.length - visible.length;

      function row(item, dim) {
        var tierMeta = StatusMeta[item.tier];
        var colorClass = item.tier === "critical" ? "critical" : item.tier === "attention" || item.tier === "actionRequired" ? "attention" : item.tier === "resolved" ? "normal" : "info";
        return '<li class="attention-item attention-item--' + colorClass + (dim ? " attention-item--dim" : "") + '">' +
          '<span class="attention-item__icon">' + icon(tierMeta.icon, 15) + "</span>" +
          '<span class="attention-item__body"><span class="attention-item__title">' + Fmt.escape(item.title) + '</span>' +
          '<span class="attention-item__detail">' + Fmt.escape(item.detail) + "</span></span>" +
          '<span class="attention-item__tier">' + tierMeta.label + "</span>" +
          (item.sourceRef ? Provenance.link(item.sourceRef) : "") +
        "</li>";
      }

      return '<section class="ov-card ov-card--attention" id="card-clinical-attention" aria-labelledby="h-attention">' +
        '<header class="ov-card__header"><h2 id="h-attention">' + icon("bell", 16) + " Clinical Attention</h2>" +
        '<span class="ov-card__count">' + active.length + " item" + (active.length === 1 ? "" : "s") + "</span></header>" +
        '<ul class="attention-list">' + visible.map(function (i) { return row(i, false); }).join("") + "</ul>" +
        (overflow > 0 ? '<button type="button" class="text-btn" data-toggle-attention-overflow>View all ' + active.length + " items</button>" : "") +
        (resolved.length ? '<details class="attention-resolved"><summary>Recently resolved (' + resolved.length + ")</summary><ul class=\"attention-list\">" + resolved.map(function (i) { return row(i, true); }).join("") + "</ul></details>" : "") +
      "</section>";
    },

    whatChanged: function () {
      var wc = WhatChanged.build();
      var iconFor = { "medication-changed": "pill", "medication-started": "pill", "lab-improved": "trending-down", "lab-new-abnormal": "alert-triangle" };
      var toneFor = { "medication-changed": "info", "medication-started": "info", "lab-improved": "normal", "lab-new-abnormal": "attention" };
      return '<section class="ov-card ov-card--changed" id="card-what-changed" aria-labelledby="h-changed">' +
        '<header class="ov-card__header"><h2 id="h-changed">' + icon("activity", 16) + " What Changed Since Last Visit</h2>" +
        '<span class="ov-card__meta">since ' + Fmt.escape(wc.sinceLabel) + "</span></header>" +
        '<ul class="changed-list">' + wc.deltas.map(function (d) {
          return '<li class="changed-item changed-item--' + (toneFor[d.kind] || "info") + '">' +
            '<span class="changed-item__icon">' + icon(iconFor[d.kind] || "info", 15) + "</span>" +
            '<span class="changed-item__body"><strong>' + Fmt.escape(d.label) + "</strong><span>" + Fmt.escape(d.detail) + "</span></span>" +
            (d.sourceRef ? Provenance.link(d.sourceRef) : "") +
          "</li>";
        }).join("") + "</ul>" +
        '<button type="button" class="text-btn" data-view-in-story>View in Clinical Story ' + icon("chevron-right", 13) + "</button>" +
      "</section>";
    },

    patientPulse: function () {
      var rows = Pulse.build();
      function spark(values) {
        var w = 64, h = 22, min = Math.min.apply(null, values), max = Math.max.apply(null, values);
        var range = max - min || 1;
        var pts = values.map(function (v, i) { return (i / (values.length - 1) * w).toFixed(1) + "," + (h - ((v - min) / range) * h).toFixed(1); }).join(" ");
        return '<svg class="sparkline" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      }
      return '<section class="ov-card ov-card--pulse" id="card-patient-pulse" aria-labelledby="h-pulse">' +
        '<header class="ov-card__header"><h2 id="h-pulse">' + icon("activity", 16) + " Patient Pulse</h2></header>" +
        '<ul class="pulse-list">' + rows.map(function (r) {
          return '<li class="pulse-row">' +
            '<span class="pulse-row__label">' + Fmt.escape(r.label) + "</span>" +
            '<span class="pulse-row__trend pulse-row__trend--' + r.status + '">' + icon(trendArrowIcon(r.arrow), 14) + " " + r.status.charAt(0).toUpperCase() + r.status.slice(1) + "</span>" +
            '<span class="pulse-row__spark">' + spark(r.sparkline) + "</span>" +
            '<span class="pulse-row__value">' + Fmt.escape(r.valueText) + '<span class="pulse-row__date">' + r.dateText + "</span></span>" +
            '<span class="pulse-row__prior">prior ' + Fmt.escape(r.priorText) + "</span>" +
            Provenance.link(r.sourceRef) +
          "</li>";
        }).join("") + "</ul>" +
      "</section>";
    },

    clinicalStory: function () {
      var events = Timeline.build();
      var isStory = State.storyMode === "story";
      var body;
      if (isStory) {
        var threads = Timeline.buildStory(events);
        body = threads.map(function (t) {
          return '<div class="story-thread">' +
            '<div class="story-thread__head"><h3>' + Fmt.escape(t.title) + "</h3></div>" +
            '<ol class="story-thread__events">' + t.events.map(function (e) { return Render.timelineItem(e); }).join("") + "</ol>" +
            '<div class="story-thread__trend story-thread__trend--' + t.trendStatus + '">' + icon(trendArrowIcon(t.trendArrow), 14) + " " + t.trendStatus.charAt(0).toUpperCase() + t.trendStatus.slice(1) + "</div>" +
          "</div>";
        }).join("");
      } else {
        var filtered = Timeline.filter(events, { types: State.timelineFilter });
        body = '<ol class="timeline-rail">' + filtered.map(function (e) { return Render.timelineItem(e); }).join("") + "</ol>";
      }
      var types = ["encounter", "lab", "imaging", "medication", "referral", "immunization", "procedure", "care-plan", "message"];
      var filterChips = types.map(function (t) {
        var active = State.timelineFilter.indexOf(t) !== -1;
        return '<button type="button" class="filter-chip' + (active ? " is-active" : "") + '" data-timeline-type="' + t + '">' + t.replace("-", " ") + "</button>";
      }).join("");

      return '<section class="ov-card ov-card--story" id="card-clinical-story" aria-labelledby="h-story">' +
        '<header class="ov-card__header"><h2 id="h-story">' + icon("book", 16) + " Clinical Story</h2>" +
        '<div class="segmented" role="tablist" aria-label="Story view mode">' +
          '<button type="button" role="tab" aria-selected="' + (!isStory) + '" class="segmented__btn' + (!isStory ? " is-active" : "") + '" data-story-mode="timeline">Timeline</button>' +
          '<button type="button" role="tab" aria-selected="' + isStory + '" class="segmented__btn' + (isStory ? " is-active" : "") + '" data-story-mode="story">Story</button>' +
        "</div></header>" +
        (!isStory ? '<div class="filter-row">' + icon("filter", 13) + filterChips + "</div>" : "") +
        '<div class="story-body">' + body + "</div>" +
      "</section>";
    },

    timelineItem: function (e) {
      var iconFor = { encounter: "calendar", lab: "flask", imaging: "image", medication: "pill", referral: "external-link", immunization: "shield", procedure: "activity", "care-plan": "clipboard", message: "message", document: "file-text" };
      return '<li class="timeline-item" data-source-ref=\'' + JSON.stringify(e.sourceRef).replace(/'/g, "&#39;") + "'>" +
        '<span class="timeline-item__dot timeline-item__dot--' + e.type + '">' + icon(iconFor[e.type] || "info", 13) + "</span>" +
        '<span class="timeline-item__date">' + Fmt.shortDate(e.date) + "</span>" +
        '<span class="timeline-item__content"><strong>' + Fmt.escape(e.title) + "</strong><span>" + Fmt.escape(e.summary) + "</span></span>" +
      "</li>";
    },

    upcomingAndGaps: function () {
      var appt = Data.appointments[0];
      var gaps = Data.preventiveGaps.filter(function (g) { return g.status === "overdue" || g.status === "upcoming"; });
      return '<section class="ov-card ov-card--upcoming" id="card-upcoming" aria-labelledby="h-upcoming">' +
        '<header class="ov-card__header"><h2 id="h-upcoming">' + icon("calendar", 16) + " Upcoming Care &amp; Care Gaps</h2></header>" +
        '<div class="upcoming-appt"><strong>' + appt.type + "</strong> — " + Fmt.date(appt.date) + " at " + Fmt.time(appt.time) + "<span>" + appt.provider + " · " + appt.reason + "</span></div>" +
        '<ul class="gap-list">' + gaps.map(function (g) {
          return '<li class="gap-item gap-item--' + (g.status === "overdue" ? "attention" : "info") + '">' + icon(g.status === "overdue" ? "alert-triangle" : "calendar", 14) +
            "<span>" + Fmt.escape(g.measure) + '</span><span class="gap-item__due">' + (g.status === "overdue" ? "overdue since " + Fmt.shortDate(g.dueDate) : "due " + Fmt.shortDate(g.dueDate)) + "</span></li>";
        }).join("") + "</ul>" +
      "</section>";
    },

    recentResults: function () {
      var recent = Data.labs.slice(-1).concat(Data.imaging.slice(-1)).concat(Data.documents.filter(function (d) { return d.needsReview; }));
      return '<section class="ov-card ov-card--recent" id="card-recent-results" aria-labelledby="h-recent">' +
        '<header class="ov-card__header"><h2 id="h-recent">' + icon("file-text", 16) + " Recent Results &amp; Documents</h2></header>" +
        '<ul class="recent-list">' +
          '<li class="recent-item" data-open-source=\'' + JSON.stringify({ type: "lab", id: Data.labs[1].id }) + "'>" + icon("flask", 14) + "<span>" + Data.labs[1].panelName + '</span><span class="recent-item__date">' + Fmt.shortDate(Data.labs[1].date) + "</span></li>" +
          '<li class="recent-item" data-open-source=\'' + JSON.stringify({ type: "imaging", id: Data.imaging[0].id }) + "'>" + icon("image", 14) + "<span>" + Data.imaging[0].type + '</span><span class="recent-item__date">' + Fmt.shortDate(Data.imaging[0].date) + "</span></li>" +
          Data.documents.filter(function (d) { return d.needsReview; }).map(function (d) {
            return '<li class="recent-item recent-item--flag" data-open-source=\'' + JSON.stringify({ type: "document", id: d.id }) + "'>" + icon("file-text", 14) + "<span>" + Fmt.escape(d.title) + '</span><span class="recent-item__flag">' + badge("info", "New", { size: "sm" }) + "</span></li>";
          }).join("") +
        "</ul>" +
      "</section>";
    },

    customizeControl: function () {
      var labels = { todaysVisit: "Today's Visit", attention: "Clinical Attention", whatChanged: "What Changed", pulse: "Patient Pulse", story: "Clinical Story", upcoming: "Upcoming Care & Gaps", recent: "Recent Results" };
      return '<div class="overview-customize">' +
        '<button type="button" class="text-btn text-btn--ghost" id="overview-customize-btn" aria-haspopup="true" aria-expanded="false">' + icon("sliders", 13) + " Customize overview</button>" +
        '<div class="customize-menu" id="overview-customize-menu" hidden>' +
          Object.keys(labels).map(function (k) {
            return '<label class="customize-menu__item"><input type="checkbox" data-card-toggle="' + k + '" ' + (State.overviewCards[k] ? "checked" : "") + ">" + labels[k] + "</label>";
          }).join("") +
        "</div></div>";
    },

    wireOverviewInteractions: function () {
      var grid = document.getElementById("overview-grid");
      grid.addEventListener("click", overviewClickHandler);

      var custBtn = document.getElementById("overview-customize-btn");
      var custMenu = document.getElementById("overview-customize-menu");
      if (custBtn) custBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var open = custMenu.hidden;
        custMenu.hidden = !open;
        custBtn.setAttribute("aria-expanded", String(open));
      });
      document.addEventListener("click", function closeCustomize(ev) {
        if (custMenu && !custMenu.hidden && !custMenu.contains(ev.target) && ev.target !== custBtn) {
          custMenu.hidden = true; custBtn.setAttribute("aria-expanded", "false");
        }
      });
    }
  };

  function overviewClickHandler(ev) {
    var srcBtn = ev.target.closest("[data-open-source]");
    if (srcBtn) { Provenance.open(JSON.parse(srcBtn.getAttribute("data-open-source"))); return; }

    var tlItem = ev.target.closest(".timeline-item[data-source-ref]");
    if (tlItem) { Provenance.open(JSON.parse(tlItem.getAttribute("data-source-ref"))); return; }

    var modeBtn = ev.target.closest("[data-story-mode]");
    if (modeBtn) { State.storyMode = modeBtn.getAttribute("data-story-mode"); Render.overview(); return; }

    var filterChip = ev.target.closest("[data-timeline-type]");
    if (filterChip) {
      var t = filterChip.getAttribute("data-timeline-type");
      var idx = State.timelineFilter.indexOf(t);
      if (idx === -1) State.timelineFilter.push(t); else State.timelineFilter.splice(idx, 1);
      Render.overview();
      return;
    }

    var viewStory = ev.target.closest("[data-view-in-story]");
    if (viewStory) { State.storyMode = "story"; Render.overview(); scrollToId("card-clinical-story"); return; }

    var overflowBtn = ev.target.closest("[data-toggle-attention-overflow]");
    if (overflowBtn) { document.querySelectorAll(".attention-item--dim").forEach(function (n) { n.classList.remove("attention-item--dim"); }); overflowBtn.remove(); return; }

    var toggle = ev.target.closest("[data-card-toggle]");
    if (toggle) {
      var key = toggle.getAttribute("data-card-toggle");
      State.overviewCards[key] = toggle.checked;
      localStorage.setItem("meridian.overviewCards", JSON.stringify(State.overviewCards));
      Render.overview();
      var reopenBtn = document.getElementById("overview-customize-btn");
      var reopenMenu = document.getElementById("overview-customize-menu");
      if (reopenMenu) { reopenMenu.hidden = false; if (reopenBtn) reopenBtn.setAttribute("aria-expanded", "true"); }
    }
  }

  /* ---------- Encounters tab ---------- */
  Render.encounters = function () {
    var list = Data.encounters.slice().sort(function (a, b) { return parseISO(b.date) - parseISO(a.date); });
    var html = '<div class="list-panel"><ul class="record-list">' + list.map(function (e) {
      return '<li class="record-row" data-open-drawer="encounter" data-id="' + e.id + '">' +
        '<span class="record-row__date">' + Fmt.date(e.date) + "</span>" +
        '<span class="record-row__main"><strong>' + e.type + "</strong><span>" + Fmt.escape(e.reasonForVisit) + "</span></span>" +
        '<span class="record-row__meta">' + e.provider + "</span>" +
        (e.status === "in-progress" ? badge("info", "In Progress", { size: "sm" }) : badge("normal", "Completed", { size: "sm" })) +
        icon("chevron-right", 15) +
      "</li>";
    }).join("") + "</ul></div>";
    document.getElementById("encounters-content").innerHTML = html;
  };

  /* ---------- Clinical tab ---------- */
  Render.clinical = function () {
    var sub = State.subtab.clinical;
    var el = document.getElementById("clinical-content");
    var html = "";
    if (sub === "problems") {
      var active = Data.problems.filter(function (p) { return p.status === "active"; });
      var resolved = Data.problems.filter(function (p) { return p.status === "resolved"; });
      html = '<table class="data-table"><thead><tr><th>Problem</th><th>ICD-10</th><th>Onset</th><th>Managing Provider</th><th>Status</th></tr></thead><tbody>' +
        active.map(problemRow).join("") + "</tbody></table>" +
        '<details class="table-disclosure"><summary>Resolved problems (' + resolved.length + ')</summary><table class="data-table"><tbody>' + resolved.map(problemRow).join("") + "</tbody></table></details>";
    } else if (sub === "medications") {
      var activeMeds = Data.medications.filter(function (m) { return m.status === "active"; });
      var oldMeds = Data.medications.filter(function (m) { return m.status !== "active"; });
      html = '<ul class="med-list">' + activeMeds.map(medRow).join("") + "</ul>" +
        '<details class="table-disclosure"><summary>Discontinued (' + oldMeds.length + ')</summary><ul class="med-list">' + oldMeds.map(medRow).join("") + "</ul></details>";
    } else if (sub === "allergies") {
      html = '<table class="data-table"><thead><tr><th>Allergen</th><th>Type</th><th>Reaction</th><th>Severity</th><th>Onset</th></tr></thead><tbody>' +
        Data.allergies.map(function (a) {
          return "<tr><td><strong>" + a.allergen + "</strong></td><td>" + a.type + "</td><td>" + a.reaction + "</td><td>" + badge(a.severity === "critical" ? "critical" : a.severity === "moderate" ? "attention" : "inactive", a.severity, { size: "sm" }) + "</td><td>" + Fmt.date(a.onsetDate) + "</td></tr>";
        }).join("") + "</tbody></table>";
    } else if (sub === "vitals") {
      html = renderVitalsTable();
    } else if (sub === "immunizations") {
      html = '<table class="data-table"><thead><tr><th>Vaccine</th><th>Date</th><th>Administered By</th><th>Next Due</th></tr></thead><tbody>' +
        Data.immunizations.map(function (im) {
          return "<tr><td><strong>" + im.vaccine + "</strong></td><td>" + Fmt.date(im.date) + "</td><td>" + im.administeredBy + "</td><td>" + (im.nextDueDate ? Fmt.date(im.nextDueDate) : "—") + "</td></tr>";
        }).join("") + "</tbody></table>";
    } else if (sub === "history") {
      html = '<div class="history-columns">' +
        '<div class="history-col"><h3>Family History</h3><ul class="plain-list">' + Data.familyHistory.map(function (f) { return "<li><strong>" + f.relation + ":</strong> " + f.note + "</li>"; }).join("") + "</ul></div>" +
        '<div class="history-col"><h3>Social History</h3><ul class="plain-list">' + Data.socialHistory.map(function (s) { return "<li><strong>" + s.label + ":</strong> " + s.value + "</li>"; }).join("") + "</ul></div>" +
        '<div class="history-col"><h3>Surgical History</h3><ul class="plain-list">' + Data.surgicalHistory.map(function (s) { return "<li><strong>" + s.procedure + "</strong> — " + Fmt.date(s.date) + "<br><span class=\"muted\">" + s.note + "</span></li>"; }).join("") + "</ul></div>" +
      "</div>";
    }
    el.innerHTML = html;
  };

  function problemRow(p) {
    return '<tr class="clickable-row" data-open-drawer="problem" data-id="' + p.id + '"><td><strong>' + p.label + "</strong>" + (p.note ? '<br><span class="muted">' + p.note + "</span>" : "") + "</td><td class=\"mono\">" + p.icdCode + "</td><td>" + Fmt.date(p.onsetDate) + "</td><td>" + p.managingProvider + "</td><td>" + badge(p.status === "active" ? "normal" : "inactive", p.status, { size: "sm" }) + "</td></tr>";
  }
  function medRow(m) {
    var lastChange = m.history[m.history.length - 1];
    return '<li class="med-row clickable-row" data-open-drawer="medication" data-id="' + m.id + '">' +
      '<span class="med-row__icon">' + icon("pill", 16) + "</span>" +
      '<span class="med-row__main"><strong>' + m.name + " " + m.dose + "</strong><span>" + m.frequency + " · " + m.indication + "</span></span>" +
      '<span class="med-row__meta">' + (m.status === "active" ? "Started " + Fmt.date(m.startDate) : "Stopped " + Fmt.date(m.endDate)) + "</span>" +
      badge(m.status === "active" ? "normal" : "inactive", m.status, { size: "sm" }) +
      icon("chevron-right", 15) +
    "</li>";
  }
  function renderVitalsTable() {
    var rows = Data.vitals.slice().reverse();
    return '<div class="table-scroll"><table class="data-table data-table--numeric"><thead><tr><th>Date</th><th>BP</th><th>HR</th><th>Temp</th><th>RR</th><th>SpO₂</th><th>Weight</th><th>BMI</th></tr></thead><tbody>' +
      rows.map(function (v) {
        var bmi = (v.weight / Math.pow(v.height / 100, 2)).toFixed(1);
        return "<tr><td>" + Fmt.date(v.date) + "</td><td>" + v.bp.systolic + "/" + v.bp.diastolic + "</td><td>" + v.hr + "</td><td>" + v.temp + "°F</td><td>" + v.rr + "</td><td>" + v.spo2 + "%</td><td>" + v.weight + " kg</td><td>" + bmi + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }

  /* ---------- Results tab ---------- */
  Render.results = function () {
    var sub = State.subtab.results;
    var el = document.getElementById("results-content");
    var html = "";
    if (sub === "labs") {
      html = Data.labs.slice().reverse().map(function (l) {
        return '<div class="panel-card"><div class="panel-card__head clickable-row" data-open-drawer="lab" data-id="' + l.id + '"><strong>' + l.panelName + "</strong><span>" + Fmt.date(l.date) + "</span>" + icon("chevron-right", 15) + "</div>" +
          '<table class="data-table data-table--numeric"><thead><tr><th>Test</th><th>Result</th><th>Reference Range</th><th>Prior</th><th>Flag</th></tr></thead><tbody>' +
          l.tests.map(function (t) {
            var flagTone = t.flag === "normal" ? "normal" : t.flag === "borderline-high" || t.flag === "borderline-low" ? "attention" : "critical" === t.flag ? "critical" : "attention";
            return "<tr><td>" + t.name + "</td><td class=\"mono\">" + t.value + " " + t.unit + "</td><td class=\"muted\">" + t.refLow + "–" + (t.refHigh === 999 ? "∞" : t.refHigh) + " " + t.unit + "</td><td class=\"muted\">" + (t.priorValue != null ? t.priorValue + " " + t.unit + " (" + Fmt.shortDate(t.priorDate) + ")" : "—") + "</td><td>" + (t.flag === "normal" ? badge("normal", "Normal", { size: "sm" }) : badge(flagTone, t.flag.replace("-", " "), { size: "sm" })) + "</td></tr>";
          }).join("") + "</tbody></table></div>";
      }).join("");
    } else if (sub === "imaging") {
      html = Data.imaging.map(function (im) {
        return '<div class="panel-card clickable-row" data-open-drawer="imaging" data-id="' + im.id + '"><div class="panel-card__head"><strong>' + im.type + " — " + im.bodyPart + "</strong><span>" + Fmt.date(im.date) + "</span></div><p>" + im.findingsSummary + '</p><span class="muted">Ordered by ' + im.orderingProvider + "</span></div>";
      }).join("");
    } else if (sub === "documents") {
      html = '<ul class="record-list">' + Data.documents.slice().sort(function (a, b) { return parseISO(b.date) - parseISO(a.date); }).map(function (d) {
        return '<li class="record-row" data-open-drawer="document" data-id="' + d.id + '">' + icon("file-text", 16) +
          '<span class="record-row__main"><strong>' + d.title + "</strong><span>" + d.type + " · " + d.source + "</span></span>" +
          '<span class="record-row__meta">' + Fmt.date(d.date) + "</span>" +
          (d.needsReview ? badge("info", "New", { size: "sm" }) : "") + icon("chevron-right", 15) + "</li>";
      }).join("") + "</ul>";
    }
    el.innerHTML = html;
  };

  /* ---------- Care tab ---------- */
  Render.care = function () {
    var sub = State.subtab.care;
    var el = document.getElementById("care-content");
    var html = "";
    if (sub === "plans") {
      html = Data.carePlans.map(function (cp) {
        return '<div class="panel-card"><div class="panel-card__head"><strong>' + cp.title + "</strong><span>" + Fmt.date(cp.updatedDate) + "</span></div>" +
          '<ul class="goal-list">' + cp.goals.map(function (g) {
            var tone = g.status === "achieved" ? "normal" : g.status === "not-met" ? "attention" : "info";
            return '<li class="goal-item"><span class="goal-item__desc">' + g.description + '</span><span class="goal-item__progress">' + g.current + " → target " + g.target + "</span>" + badge(tone, g.status.replace("-", " "), { size: "sm" }) + "</li>";
          }).join("") + "</ul></div>";
      }).join("");
    } else if (sub === "preventive") {
      html = '<table class="data-table"><thead><tr><th>Measure</th><th>Last Completed</th><th>Due</th><th>Status</th></tr></thead><tbody>' +
        Data.preventiveGaps.map(function (g) {
          var tone = g.status === "overdue" ? "attention" : g.status === "current" ? "normal" : "info";
          return "<tr><td><strong>" + g.measure + "</strong></td><td>" + (g.lastCompleted ? Fmt.date(g.lastCompleted) : "—") + "</td><td>" + Fmt.date(g.dueDate) + "</td><td>" + badge(tone, g.status.replace("-", " "), { size: "sm" }) + "</td></tr>";
        }).join("") + "</tbody></table>";
    } else if (sub === "referrals") {
      html = '<ul class="record-list">' + Data.referrals.map(function (r) {
        return '<li class="record-row"><span class="record-row__date">' + Fmt.date(r.dateOrdered) + '</span><span class="record-row__main"><strong>' + r.specialty + " — " + r.toProvider + "</strong><span>" + r.reason + "</span></span>" + badge("normal", r.status, { size: "sm" }) + "</li>";
      }).join("") + "</ul>";
    } else if (sub === "team") {
      html = '<ul class="team-list">' + Data.patient.careTeam.map(function (c) {
        return '<li class="team-row"><span class="avatar">' + c.name.split(" ")[1].charAt(0) + "</span><span class=\"team-row__main\"><strong>" + c.name + (c.isPrimary ? " · PCP" : "") + "</strong><span>" + c.role + " · " + c.org + "</span></span><span class=\"team-row__phone\">" + c.phone + "</span></li>";
      }).join("") + "</ul>";
    } else if (sub === "coverage") {
      html = '<div class="history-columns">' +
        '<div class="history-col"><h3>Insurance</h3>' + Data.patient.insurance.map(function (i) { return '<p><strong>' + i.payer + "</strong><br>" + i.planName + " · " + i.type + "<br>Member ID " + i.memberId + "</p>"; }).join("") + "</div>" +
        '<div class="history-col"><h3>Pharmacy</h3><p><strong>' + Data.patient.pharmacy.name + "</strong><br>" + Data.patient.pharmacy.address + "<br>" + Data.patient.pharmacy.phone + "</p></div>" +
      "</div>";
    }
    el.innerHTML = html;
  };

  /* ---------- Communication tab ---------- */
  Render.communication = function () {
    var sub = State.subtab.communication;
    var el = document.getElementById("communication-content");
    var html = "";
    if (sub === "messages") {
      var threads = {};
      Data.messages.forEach(function (m) { (threads[m.threadId] = threads[m.threadId] || []).push(m); });
      html = '<div class="panel-toolbar"><button type="button" class="btn btn--primary" id="compose-message-btn">' + icon("plus", 14) + " Compose message</button></div>";
      html += Object.keys(threads).map(function (tid) {
        var msgs = threads[tid];
        return '<div class="message-thread"><h3>' + Fmt.escape(msgs[0].subject) + "</h3>" + msgs.map(function (m) {
          return '<div class="message-bubble' + (!m.read ? " message-bubble--unread" : "") + '"><div class="message-bubble__meta"><strong>' + m.from + "</strong><span>" + Fmt.date(m.date) + "</span></div><p>" + Fmt.escape(m.body) + "</p></div>";
        }).join("") + "</div>";
      }).join("");
    } else if (sub === "tasks") {
      var open = Data.tasks.filter(function (t) { return t.status === "open"; });
      var done = Data.tasks.filter(function (t) { return t.status === "done"; });
      html = '<div class="panel-toolbar"><button type="button" class="btn btn--primary" id="create-task-btn">' + icon("plus", 14) + " Create task</button></div>";
      html += '<ul class="task-list">' + open.map(taskRow).join("") + "</ul>";
      html += '<details class="table-disclosure"><summary>Completed (' + done.length + ')</summary><ul class="task-list">' + done.map(taskRow).join("") + "</ul></details>";
    }
    el.innerHTML = html;
    var composeBtn = document.getElementById("compose-message-btn"); if (composeBtn) composeBtn.addEventListener("click", function () { Modals.open("compose-message"); });
    var taskBtn = document.getElementById("create-task-btn"); if (taskBtn) taskBtn.addEventListener("click", function () { Modals.open("create-task"); });
  };
  function taskRow(t) {
    var tone = t.priority === "high" ? "attention" : t.status === "done" ? "normal" : "info";
    return '<li class="task-row"><input type="checkbox" class="task-checkbox" data-task-id="' + t.id + '" ' + (t.status === "done" ? "checked" : "") + '><span class="task-row__main"><strong>' + t.title + "</strong><span>" + t.assignedTo + " · due " + Fmt.relativeToToday(t.dueDate) + "</span></span>" + badge(tone, t.priority, { size: "sm" }) + "</li>";
  }

  /* ================================================================
     13. NAVIGATION
     ================================================================ */
  var Nav = {
    goTo: function (tab, subtab) {
      State.tab = tab;
      document.querySelectorAll(".nav-tab").forEach(function (btn) {
        var active = btn.getAttribute("data-tab") === tab;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".panel").forEach(function (p) { p.hidden = p.id !== "panel-" + tab; });
      if (subtab && State.subtab[tab] !== undefined) { State.subtab[tab] = subtab; }
      Nav.renderActive();
    },
    renderActive: function () {
      if (State.tab === "overview") Render.overview();
      else if (State.tab === "encounters") Render.encounters();
      else if (State.tab === "clinical") Render.clinical();
      else if (State.tab === "results") Render.results();
      else if (State.tab === "care") Render.care();
      else if (State.tab === "communication") Render.communication();
    },
    wire: function () {
      document.getElementById("sidebar").addEventListener("click", function (ev) {
        var btn = ev.target.closest(".nav-tab");
        if (btn) Nav.goTo(btn.getAttribute("data-tab"));
      });
      ["clinical-subnav", "results-subnav", "care-subnav", "communication-subnav"].forEach(function (id) {
        var el = document.getElementById(id);
        el.addEventListener("click", function (ev) {
          var btn = ev.target.closest(".subnav-btn");
          if (!btn) return;
          el.querySelectorAll(".subnav-btn").forEach(function (b) { b.classList.toggle("is-active", b === btn); b.setAttribute("aria-selected", String(b === btn)); });
          var section = id.replace("-subnav", "");
          State.subtab[section] = btn.getAttribute("data-subtab");
          Nav.renderActive();
        });
      });
      // Generic delegated handler for row-level drawer triggers across all panels.
      document.getElementById("main-content").addEventListener("click", function (ev) {
        var row = ev.target.closest("[data-open-drawer]");
        if (row) Drawers.open(row.getAttribute("data-open-drawer"), row.getAttribute("data-id"));
        var taskCb = ev.target.closest(".task-checkbox");
        if (taskCb) {
          var t = byId(Data.tasks, taskCb.getAttribute("data-task-id"));
          t.status = taskCb.checked ? "done" : "open";
          Toasts.push((t.status === "done" ? "Marked complete: " : "Reopened: ") + t.title);
          Render.communication();
        }
      });
    }
  };

  /* ================================================================
     14. DRAWERS (with back-stack for provenance navigation)
     ================================================================ */
  var Drawers = {
    stack: [],
    open: function (type, id, opts) {
      opts = opts || {};
      if (!opts.replacing && (this.stack.length === 0 || this.stack[this.stack.length - 1].type !== type || this.stack[this.stack.length - 1].id !== id)) {
        this.stack.push({ type: type, id: id });
      }
      this.render();
      document.getElementById("drawer").hidden = false;
      document.getElementById("scrim").hidden = false;
      document.getElementById("drawer-back-btn").hidden = this.stack.length < 2;
      document.body.classList.add("no-scroll");
      trapFocus(document.getElementById("drawer"));
    },
    back: function () {
      if (this.stack.length > 1) { this.stack.pop(); this.render(); document.getElementById("drawer-back-btn").hidden = this.stack.length < 2; }
    },
    close: function () {
      this.stack = [];
      document.getElementById("drawer").hidden = true;
      document.getElementById("scrim").hidden = true;
      document.body.classList.remove("no-scroll");
      releaseFocus();
    },
    render: function () {
      var top = this.stack[this.stack.length - 1];
      var titleEl = document.getElementById("drawer-title"), bodyEl = document.getElementById("drawer-body");
      var content = DrawerContent[top.type] ? DrawerContent[top.type](top.id) : { title: "Details", body: "<p>No content.</p>" };
      titleEl.textContent = content.title;
      bodyEl.innerHTML = content.body;
      bodyEl.scrollTop = 0;
    }
  };

  var DrawerContent = {
    encounter: function (id) {
      var e = findEncounter(id);
      return { title: e.type + " — " + Fmt.date(e.date), body:
        '<div class="drawer-meta">' + e.provider + " · " + e.location + (e.status === "in-progress" ? " " + badge("info", "In Progress", { size: "sm" }) : "") + "</div>" +
        '<h3>Reason for Visit</h3><p>' + Fmt.escape(e.reasonForVisit) + "</p>" +
        '<h3>Subjective</h3><p>' + Fmt.escape(e.soap.subjective) + "</p>" +
        '<h3>Objective</h3><p>' + Fmt.escape(e.soap.objective) + "</p>" +
        '<h3>Assessment</h3><p>' + Fmt.escape(e.soap.assessment) + "</p>" +
        '<h3>Plan</h3><p>' + Fmt.escape(e.soap.plan) + "</p>" +
        (e.changedSinceLast && e.changedSinceLast.length ? '<h3>Changes made at this visit</h3><ul class="plain-list">' + e.changedSinceLast.map(function (c) { return "<li>" + Fmt.escape(c.label) + " — " + Fmt.escape(c.detail) + "</li>"; }).join("") + "</ul>" : "") };
    },
    lab: function (id) {
      var l = byId(Data.labs, id);
      return { title: l.panelName + " — " + Fmt.date(l.date), body:
        '<table class="data-table data-table--numeric"><thead><tr><th>Test</th><th>Result</th><th>Reference Range</th><th>Prior</th><th>Flag</th></tr></thead><tbody>' +
        l.tests.map(function (t) {
          return "<tr><td>" + t.name + "</td><td class=\"mono\">" + t.value + " " + t.unit + "</td><td class=\"muted\">" + t.refLow + "–" + (t.refHigh === 999 ? "∞" : t.refHigh) + "</td><td class=\"muted\">" + (t.priorValue != null ? t.priorValue + " " + t.unit : "—") + "</td><td>" + (t.flag === "normal" ? badge("normal", "Normal", { size: "sm" }) : badge("attention", t.flag.replace("-", " "), { size: "sm" })) + "</td></tr>";
        }).join("") + "</tbody></table>" +
        Provenance.link({ type: "encounter", id: l.encounterId }, "Ordered at " + findEncounter(l.encounterId).type + " · " + Fmt.date(findEncounter(l.encounterId).date)) };
    },
    imaging: function (id) {
      var im = byId(Data.imaging, id);
      return { title: im.type + " — " + Fmt.date(im.date), body: "<p><strong>" + im.bodyPart + "</strong></p><h3>Findings</h3><p>" + Fmt.escape(im.findingsSummary) + "</p><p class=\"muted\">Ordered by " + im.orderingProvider + "</p>" + Provenance.link({ type: "document", id: im.reportDocId }, "Full report") };
    },
    medication: function (id) {
      var m = byId(Data.medications, id);
      return { title: m.name + " " + m.dose, body:
        '<div class="drawer-meta">' + m.frequency + " · " + m.route + " · " + badge(m.status === "active" ? "normal" : "inactive", m.status, { size: "sm" }) + "</div>" +
        "<p><strong>Indication:</strong> " + m.indication + " · <strong>Prescriber:</strong> " + m.prescriber + "</p>" +
        '<h3>Medication timeline</h3><ol class="med-history">' + m.history.map(function (h) {
          return '<li><span class="med-history__date">' + Fmt.date(h.date) + "</span><span>" + Fmt.escape(h.detail) + "</span></li>";
        }).join("") + "</ol>" +
        Provenance.link({ type: "problem", id: m.relatedProblemId }, "Related problem: " + (byId(Data.problems, m.relatedProblemId) || {}).label) };
    },
    problem: function (id) {
      var p = byId(Data.problems, id);
      var meds = Data.medications.filter(function (m) { return m.relatedProblemId === id; });
      return { title: p.label, body: "<div class=\"drawer-meta\">" + p.icdCode + " · onset " + Fmt.date(p.onsetDate) + "</div>" +
        (p.note ? "<p>" + p.note + "</p>" : "") +
        (meds.length ? '<h3>Related medications</h3><ul class="plain-list">' + meds.map(function (m) { return "<li>" + m.name + " " + m.dose + "</li>"; }).join("") + "</ul>" : "") };
    },
    document: function (id) {
      var d = byId(Data.documents, id);
      return { title: d.title, body: "<div class=\"drawer-meta\">" + d.type + " · " + Fmt.date(d.date) + " · " + d.source + "</div><p>" + Fmt.escape(d.previewText) + "</p>" +
        '<button type="button" class="btn btn--secondary" disabled>' + icon("download", 14) + " Download (demo)</button>" };
    },
    task: function (id) {
      var t = byId(Data.tasks, id);
      return { title: t.title, body: "<div class=\"drawer-meta\">Assigned to " + t.assignedTo + " · due " + Fmt.date(t.dueDate) + "</div><p>" + (t.note || "") + "</p>" };
    },
    preventive: function (id) {
      var g = byId(Data.preventiveGaps, id);
      return { title: g.measure, body: "<p><strong>Last completed:</strong> " + (g.lastCompleted ? Fmt.date(g.lastCompleted) : "—") + "</p><p><strong>Due:</strong> " + Fmt.date(g.dueDate) + "</p>" };
    },
    referral: function (id) {
      var r = byId(Data.referrals, id);
      return { title: "Referral — " + r.specialty, body: "<p><strong>To:</strong> " + r.toProvider + "</p><p><strong>Reason:</strong> " + r.reason + "</p><p><strong>Ordered:</strong> " + Fmt.date(r.dateOrdered) + "</p>" };
    },
    vitals: function () {
      return { title: "Vitals — " + Fmt.date("2026-08-18"), body: renderVitalsTable() };
    },
    message: function (threadId) {
      var msgs = Data.messages.filter(function (m) { return m.threadId === threadId; });
      return { title: msgs[0].subject, body: msgs.map(function (m) { return '<div class="message-bubble"><div class="message-bubble__meta"><strong>' + m.from + "</strong><span>" + Fmt.date(m.date) + "</span></div><p>" + Fmt.escape(m.body) + "</p></div>"; }).join("") };
    }
  };

  /* ================================================================
     15. MODALS (short transactions only)
     ================================================================ */
  var Modals = {
    open: function (type, payload) {
      var content = ModalContent[type](payload);
      document.getElementById("modal-title").textContent = content.title;
      document.getElementById("modal-body").innerHTML = content.body;
      document.getElementById("modal").hidden = false;
      document.getElementById("scrim").hidden = false;
      document.body.classList.add("no-scroll");
      trapFocus(document.getElementById("modal"));
      wireModalForm(type);
    },
    close: function () {
      document.getElementById("modal").hidden = true;
      document.getElementById("scrim").hidden = true;
      document.body.classList.remove("no-scroll");
      releaseFocus();
    }
  };
  var ModalContent = {
    "compose-message": function () {
      return { title: "Compose message to patient", body:
        '<form id="modal-form"><label class="field"><span>To</span><input type="text" value="John Smith (Patient Portal)" disabled></label>' +
        '<label class="field"><span>Subject</span><input type="text" name="subject" required></label>' +
        '<label class="field"><span>Message</span><textarea name="body" rows="5" required></textarea></label>' +
        '<div class="modal-actions"><button type="button" class="btn btn--secondary" id="modal-cancel">Cancel</button><button type="submit" class="btn btn--primary">Send message</button></div></form>' };
    },
    "create-task": function () {
      return { title: "Create task", body:
        '<form id="modal-form"><label class="field"><span>Title</span><input type="text" name="title" required></label>' +
        '<label class="field"><span>Assigned to</span><select name="assignedTo"><option>Dr. Elena Chen</option><option>Sarah Whitfield, RN</option><option>Front Office</option></select></label>' +
        '<label class="field"><span>Due date</span><input type="date" name="dueDate" value="2026-08-25"></label>' +
        '<div class="modal-actions"><button type="button" class="btn btn--secondary" id="modal-cancel">Cancel</button><button type="submit" class="btn btn--primary">Create task</button></div></form>' };
    },
    "confirm": function (payload) {
      return { title: payload.title, body: "<p>" + Fmt.escape(payload.message) + '</p><div class="modal-actions"><button type="button" class="btn btn--secondary" id="modal-cancel">Cancel</button><button type="button" class="btn btn--primary" id="modal-confirm">Confirm</button></div>' };
    }
  };
  function wireModalForm(type) {
    var cancel = document.getElementById("modal-cancel");
    if (cancel) cancel.addEventListener("click", Modals.close);
    var form = document.getElementById("modal-form");
    if (form) form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (type === "compose-message") Toasts.push("Message sent to patient portal");
      if (type === "create-task") {
        var fd = new FormData(form);
        Data.tasks.unshift({ id: "task-" + Date.now(), title: fd.get("title"), assignedTo: fd.get("assignedTo"), dueDate: fd.get("dueDate"), status: "open", priority: "medium" });
        Toasts.push("Task created");
        if (State.tab === "communication") Render.communication();
      }
      Modals.close();
    });
  }

  /* ================================================================
     16. COMMAND PALETTE
     ================================================================ */
  var Palette = {
    open: function () {
      var overlay = document.getElementById("command-palette");
      overlay.hidden = false;
      document.getElementById("palette-input").value = "";
      Palette.renderResults("");
      document.getElementById("palette-input").focus();
      trapFocus(overlay);
    },
    close: function () { document.getElementById("command-palette").hidden = true; releaseFocus(); },
    renderResults: function (q) {
      var results = Search.query(q);
      var groups = {};
      results.forEach(function (r) { (groups[r.group] = groups[r.group] || []).push(r); });
      var html = Object.keys(groups).map(function (g) {
        return '<div class="palette__group"><div class="palette__group-label">' + g + "</div>" +
          groups[g].map(function (r, i) {
            return '<div class="palette__row" role="option" tabindex="-1"><span class="palette__row-label">' + Fmt.escape(r.label) + '</span><span class="palette__row-sub">' + Fmt.escape(r.sub) + "</span></div>";
          }).join("") + "</div>";
      }).join("");
      document.getElementById("palette-results").innerHTML = html || '<div class="palette__empty">No matches. Try a medication, lab, or problem name.</div>';
      Palette._flat = results;
      document.querySelectorAll(".palette__row").forEach(function (row, i) {
        row.addEventListener("click", function () { Palette.select(i); });
      });
    },
    select: function (i) {
      var item = Palette._flat[i];
      if (item) { Palette.close(); item.action(); }
    }
  };

  /* ================================================================
     17. TOASTS
     ================================================================ */
  var Toasts = {
    push: function (message, tone) {
      var region = document.getElementById("toast-region");
      var el = document.createElement("div");
      el.className = "toast" + (tone ? " toast--" + tone : "");
      el.innerHTML = icon("check-circle", 15) + "<span>" + Fmt.escape(message) + "</span>";
      region.appendChild(el);
      setTimeout(function () { el.classList.add("toast--out"); setTimeout(function () { el.remove(); }, 200); }, 3200);
    }
  };

  /* ================================================================
     18. THEME
     ================================================================ */
  var Theme = {
    init: function () {
      var saved = localStorage.getItem("meridian.theme");
      if (saved) document.documentElement.setAttribute("data-theme", saved);
    },
    toggle: function () {
      var current = document.documentElement.getAttribute("data-theme");
      var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      var effectiveCurrent = current || (prefersDark ? "dark" : "light");
      var next = effectiveCurrent === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("meridian.theme", next);
      Toasts.push(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
    }
  };

  /* ================================================================
     19. FOCUS MODE — reuses the header's collapsed identity bar
     ================================================================ */
  var FocusMode = {
    enter: function (target) {
      State.focusMode = target;
      document.body.classList.add("focus-mode");
      updateHeaderCollapse();
      Toasts.push("Focus mode: " + target);
    },
    exit: function () {
      State.focusMode = null;
      document.body.classList.remove("focus-mode");
      updateHeaderCollapse();
    },
    toggle: function () { State.focusMode ? this.exit() : this.enter("Reviewing chart"); }
  };

  /* ================================================================
     20. HEADER SCROLL COLLAPSE
     ================================================================ */
  function updateHeaderCollapse() {
    var collapsed = State.focusMode || window.scrollY > 96;
    document.getElementById("patient-id-expanded").hidden = collapsed;
    document.getElementById("patient-id-compact").hidden = !collapsed;
    document.getElementById("app-header").classList.toggle("is-collapsed", !!collapsed);
    syncSidebarOffset();
  }
  // Keeps the sticky sidebar pinned exactly below the header, whatever height
  // the header currently is (expanded vs. collapsed) — avoids hardcoding a pixel value.
  function syncSidebarOffset() {
    var header = document.getElementById("app-header");
    document.getElementById("sidebar").style.top = header.offsetHeight + "px";
  }

  /* ================================================================
     20b. SIDEBAR COLLAPSE
     ================================================================ */
  var Sidebar = {
    init: function () {
      var collapsed = localStorage.getItem("meridian.sidebarCollapsed") === "1";
      this.set(collapsed);
      document.getElementById("sidebar-collapse-btn").addEventListener("click", function () { Sidebar.toggle(); });
    },
    set: function (collapsed) {
      var el = document.getElementById("sidebar");
      el.classList.toggle("is-collapsed", collapsed);
      document.getElementById("sidebar-collapse-btn").setAttribute("aria-expanded", String(!collapsed));
      document.getElementById("sidebar-collapse-btn").title = collapsed ? "Expand sidebar" : "Collapse sidebar";
      localStorage.setItem("meridian.sidebarCollapsed", collapsed ? "1" : "0");
    },
    toggle: function () { this.set(!document.getElementById("sidebar").classList.contains("is-collapsed")); }
  };

  /* ================================================================
     21. FOCUS TRAP (drawers / modals / palette)
     ================================================================ */
  var lastFocused = null;
  function trapFocus(container) {
    lastFocused = document.activeElement;
    var focusables = container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (focusables.length) focusables[0].focus();
    container._trapHandler = function (ev) {
      if (ev.key !== "Tab") return;
      var f = container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { last.focus(); ev.preventDefault(); }
      else if (!ev.shiftKey && document.activeElement === last) { first.focus(); ev.preventDefault(); }
    };
    container.addEventListener("keydown", container._trapHandler);
  }
  function releaseFocus() { if (lastFocused && lastFocused.focus) lastFocused.focus(); lastFocused = null; }

  /* ================================================================
     22. KEYBOARD SHORTCUTS
     ================================================================ */
  function initKeyboard() {
    document.addEventListener("keydown", function (ev) {
      var mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === "k") { ev.preventDefault(); Palette.open(); return; }
      if (ev.key === "Escape") {
        if (!document.getElementById("command-palette").hidden) { Palette.close(); return; }
        if (!document.getElementById("modal").hidden) { Modals.close(); return; }
        if (!document.getElementById("drawer").hidden) { Drawers.close(); return; }
        var popover = document.getElementById("patient-more-popover");
        if (!popover.hidden) { popover.hidden = true; return; }
      }
    });
  }

  /* ================================================================
     23. GLOBAL WIRING
     ================================================================ */
  function initGlobalUI() {
    document.getElementById("scrim").addEventListener("click", function () {
      if (!document.getElementById("drawer").hidden) Drawers.close();
      if (!document.getElementById("modal").hidden) Modals.close();
    });
    document.getElementById("drawer-close-btn").addEventListener("click", function () { Drawers.close(); });
    document.getElementById("drawer-back-btn").addEventListener("click", function () { Drawers.back(); });
    document.getElementById("modal-close-btn").addEventListener("click", function () { Modals.close(); });

    document.getElementById("search-trigger").addEventListener("click", Palette.open);
    document.getElementById("command-palette").addEventListener("click", function (ev) { if (ev.target === document.getElementById("command-palette")) Palette.close(); });
    document.getElementById("palette-input").addEventListener("input", function (ev) { Palette.renderResults(ev.target.value); });

    document.getElementById("theme-toggle-btn").addEventListener("click", Theme.toggle);
    document.getElementById("focus-toggle-btn").addEventListener("click", function () {
      FocusMode.toggle();
      this.setAttribute("aria-pressed", String(!!State.focusMode));
    });
    document.getElementById("user-menu-btn").addEventListener("click", function () { Toasts.push("Signed in as Dr. Elena Chen (demo)"); });

    var moreBtn = document.getElementById("patient-more-btn"), moreBtnCompact = document.getElementById("patient-more-btn-compact"), popover = document.getElementById("patient-more-popover");
    function togglePopover() { popover.hidden = !popover.hidden; }
    moreBtn.addEventListener("click", togglePopover);
    moreBtnCompact.addEventListener("click", togglePopover);
    document.addEventListener("click", function (ev) {
      if (!popover.hidden && !popover.contains(ev.target) && ev.target !== moreBtn && ev.target !== moreBtnCompact) popover.hidden = true;
    });

    window.addEventListener("scroll", updateHeaderCollapse, { passive: true });
  }

  /* ================================================================
     24. BOOTSTRAP
     ================================================================ */
  function init() {
    Theme.init();
    Render.header();
    Nav.wire();
    Sidebar.init();
    Nav.goTo("overview");
    initGlobalUI();
    initKeyboard();
    updateHeaderCollapse();
    window.addEventListener("resize", syncSidebarOffset);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
