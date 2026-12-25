import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Plus, RotateCcw, Search, UserRound, X } from "lucide-react";
import "./FollowUps.css";
import { createFollowUp, listFollowUps, retryFollowUpReminder, updateFollowUp } from "../../services/followUpsService.js";
import { listPatients } from "../../services/patientsService.js";
import { listDoctors } from "../../services/doctorsService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";

function todayKey() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

export default function FollowUps() {
  const toast = useToast();
  const [followUps, setFollowUps] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [bucket, setBucket] = useState("upcoming");
  const [statusFilter, setStatusFilter] = useState("scheduled");
  const [search, setSearch] = useState("");
  const [rescheduleId, setRescheduleId] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ patientId: "", doctorId: "", followUpDate: todayKey(), notes: "", whatsappReminderEnabled: true });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [followUpRows, patientResult, doctorResult] = await Promise.all([
        listFollowUps({ status: statusFilter, q: search, ...(bucket === "today" || bucket === "overdue" ? { bucket } : {}) }),
        listPatients({ status: "active", pageSize: 200 }),
        listDoctors({ status: "active" }),
      ]);
      setFollowUps(followUpRows);
      setPatients(patientResult.patients || []);
      setDoctors(doctorResult.doctors || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [bucket, statusFilter, search]);

  useEffect(() => { void load(); }, [load]);

  const visible = followUps.filter((item) => {
    if (bucket === "all") return true;
    if (bucket === "today") return ["pending", "scheduled"].includes(item.status) && todayKey() === todayKeyDate(item.followUpDate);
    if (bucket === "overdue") return ["pending", "scheduled"].includes(item.status) && todayKeyDate(item.followUpDate) < todayKey();
    return ["pending", "scheduled"].includes(item.status) && todayKeyDate(item.followUpDate) >= todayKey();
  });

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createFollowUp(form);
      toast.success("Follow-up scheduled.");
      setModal(false);
      setForm({ patientId: "", doctorId: "", followUpDate: todayKey(), notes: "", whatsappReminderEnabled: true });
      await load();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function complete(item) {
    try {
      await updateFollowUp(item.id, { status: "completed" });
      toast.success("Follow-up marked complete.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  async function cancel(item) {
    try {
      await updateFollowUp(item.id, { status: "cancelled", whatsappReminderEnabled: false });
      toast.success("Follow-up cancelled.");
      await load();
    } catch (requestError) {
      toast.error(requestError.message);
    }
  }

  async function retry(item) {
    try {
      await retryFollowUpReminder(item.id);
      toast.success("Failed reminder queued for retry.");
      await load();
    } catch (requestError) {
      toast.error(requestError.message);
    }
  }

  async function saveReschedule() {
    if (!rescheduleId || !rescheduleDate) return;
    try {
      await updateFollowUp(rescheduleId, { followUpDate: rescheduleDate });
      toast.success("Follow-up rescheduled.");
      setRescheduleId("");
      setRescheduleDate("");
      await load();
    } catch (requestError) {
      toast.error(requestError.message);
    }
  }

  return (
    <main className="dashboard-content">
      <header className="dashboard-heading">
        <div><div className="dashboard-date"><CalendarDays size={14} /> PATIENT CARE</div><h1>Follow-ups</h1><p>Schedule and track patient follow-up visits.</p></div>
        <button type="button" className="patients-primary-button" onClick={() => setModal(true)}><Plus size={16} /> Schedule follow-up</button>
      </header>
      {error && <div className="dashboard-error" role="alert"><X size={18} /><div><strong>Follow-up request failed</strong><span>{error}</span></div></div>}
      <section className="dashboard-section followups-panel">
        <div className="followups-toolbar">
          <label className="followups-search">
            <Search size={16} />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search patient or phone..." />
          </label>
          <label>Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All</option><option value="pending">Pending</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label>Show
            <select value={bucket} onChange={(event) => setBucket(event.target.value)}>
              <option value="upcoming">Upcoming</option><option value="today">Today</option><option value="overdue">Overdue</option><option value="all">All follow-ups</option>
            </select>
          </label>
        </div>
        {loading ? <div role="status" aria-label="Loading follow-ups"><SkeletonRows rows={4} /></div> : visible.length === 0 ? <p className="small-empty">No follow-ups in this view.</p> : (
          <div className="followups-list">
            {visible.map((item) => (
              <article className="followup-card" key={item.id}>
                <div className="followup-person">
                  <span className="followup-avatar"><UserRound size={18} /></span>
                  <div><strong>{item.patientName}</strong><small>{item.patientPhone || "Phone not available"}</small></div>
                </div>
                <div className="followup-meta">
                  <span><small>Doctor</small><strong>{item.doctorName || "No doctor assigned"}</strong></span>
                  <span><small>Follow-up date</small><strong><CalendarDays size={14} /> {dateLabel(item.followUpDate)}</strong></span>
                </div>
                <div className="followup-statuses">
                  <span className={`followup-badge status-${item.status}`}>{item.status}</span>
                  <span className={`followup-badge reminder-${item.reminderStatus || "pending"}`}>
                    WhatsApp: {item.reminderStatus || "pending"}
                  </span>
                </div>
                {item.notes && <p className="followup-notes">{item.notes}</p>}
                <div className="followup-actions">
                  {["pending", "scheduled"].includes(item.status) && <button className="followup-action complete" type="button" onClick={() => void complete(item)}><Check size={14} /> Complete</button>}
                  {["pending", "scheduled"].includes(item.status) && <button className="followup-action" type="button" onClick={() => { setRescheduleId(item.id); setRescheduleDate(todayKeyDate(item.followUpDate)); }}><CalendarDays size={14} /> Reschedule</button>}
                  {["pending", "scheduled"].includes(item.status) && <button className="followup-action danger" type="button" onClick={() => void cancel(item)}><X size={14} /> Cancel</button>}
                  {item.reminderStatus === "failed" && <button className="followup-action" type="button" onClick={() => void retry(item)}><RotateCcw size={14} /> Retry reminder</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {rescheduleId && (
        <section className="dashboard-section followup-reschedule">
          <div><span className="modal-eyebrow">RESCHEDULE</span><h3>New follow-up date</h3></div>
          <label><input type="date" min={todayKey()} value={rescheduleDate} onChange={(event) => setRescheduleDate(event.target.value)} /></label>
          <div className="followup-reschedule-actions">
            <button type="button" className="patients-primary-button" onClick={() => void saveReschedule()}>Save date</button>
            <button type="button" className="followup-close" onClick={() => { setRescheduleId(""); setRescheduleDate(""); }}>Close</button>
          </div>
        </section>
      )}
      {modal && (
        <div className="consultation-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}>
          <section className="consultation-modal" role="dialog" aria-modal="true" aria-labelledby="follow-up-title">
            <div className="consultation-modal-heading"><div><span className="modal-eyebrow">PATIENT CARE</span><h2 id="follow-up-title">Schedule follow-up</h2></div><button type="button" aria-label="Close dialog" onClick={() => setModal(false)}><X size={18} /></button></div>
            <form className="consultation-form" onSubmit={submit}>
              <label>Patient<select required value={form.patientId} onChange={(event) => setForm((current) => ({ ...current, patientId: event.target.value }))}><option value="">Select patient</option>{patients.map((patient) => <option key={patient.id} value={patient.patientId}>{patient.name} · {patient.patientId}</option>)}</select></label>
              <label>Doctor<select value={form.doctorId} onChange={(event) => setForm((current) => ({ ...current, doctorId: event.target.value }))}><option value="">No doctor assigned</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.doctorId}>{doctor.name}</option>)}</select></label>
              <label>Follow-up date<input type="date" required min={todayKey()} value={form.followUpDate} onChange={(event) => setForm((current) => ({ ...current, followUpDate: event.target.value }))} /></label>
              <label>Notes<textarea rows="3" maxLength="1000" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></label>
              <label><input type="checkbox" checked={form.whatsappReminderEnabled} onChange={(event) => setForm((current) => ({ ...current, whatsappReminderEnabled: event.target.checked }))} /> WhatsApp Reminder</label>
              {error && <p role="alert">{error}</p>}
              <div className="consultation-form-actions"><button type="button" onClick={() => setModal(false)}>Cancel</button><button type="submit" disabled={saving}>{saving ? "Saving…" : "Schedule"}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

function todayKeyDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
