import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Clock3, Plus, Search, X } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  listAppointments,
  listAppointmentRequests,
  createAppointment,
  updateAppointment,
  updateAppointmentRequestStatus,
  cancelAppointment,
  checkInAppointment,
} from "../../services/appointmentsService.js";
import { listPatients } from "../../services/patientsService.js";
import { listDoctors } from "../../services/doctorsService.js";
import { useAppointmentNotifications } from "../../context/AppointmentNotificationsContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonChart, SkeletonRows } from "../../components/common/Skeletons.jsx";

const EMPTY_FORM = {
  patientId: "",
  doctorId: "",
  appointmentDate: "",
  startTime: "",
  endTime: "",
  appointmentType: "consultation",
  reasonForVisit: "",
  notes: "",
};

function dateKey(value) {
  const date = value ? new Date(value) : new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

function chartDateLabel(value) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function patientNamesSummary(names) {
  const uniqueNames = [...new Set(names)];
  const visibleNames = uniqueNames.slice(0, 8).join(", ");
  return `${visibleNames || "None"}${uniqueNames.length > 8 ? `, +${uniqueNames.length - 8} more` : ""}`;
}

function AppointmentChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="appointment-chart-tooltip">
      <strong>{item.label}</strong>
      <span>Appointments ({item.appointmentCount}): {patientNamesSummary(item.appointmentPatients)}</span>
      <span>Website requests ({item.requestCount}): {patientNamesSummary(item.requestPatients)}</span>
    </div>
  );
}

export default function Appointments() {
  const { connected, subscribeToNewRequests } = useAppointmentNotifications();
  const toast = useToast();
  const [appointments, setAppointments] = useState([]);
  const [appointmentRequests, setAppointmentRequests] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [from, setFrom] = useState(dateKey());
  const [to, setTo] = useState(dateKey());
  const [status, setStatus] = useState("all");
  const [requestStatus, setRequestStatus] = useState("pending");
  const [updatingRequestId, setUpdatingRequestId] = useState("");
  const [doctorId, setDoctorId] = useState("all");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [newRequestCount, setNewRequestCount] = useState(0);
  const refreshDataRef = useRef(null);

  const filters = useMemo(() => ({
    from, to, status, q: query.trim(), ...(doctorId !== "all" ? { doctorId } : {}),
  }), [from, to, status, query, doctorId]);

  const visibleRequests = useMemo(() => {
    const search = query.trim().toLowerCase();
    return appointmentRequests.filter((item) => {
      const requestDate = dateKey(item.preferredDate || item.createdAt);
      if (requestDate < from || requestDate > to) return false;
      if (!search) return true;
      return [item.name, item.requestCode, item.phone, item.email]
        .some((value) => String(value || "").toLowerCase().includes(search));
    });
  }, [appointmentRequests, from, to, query]);

  const scheduleItems = useMemo(() => [
    ...appointments.map((item) => ({
      ...item,
      kind: "appointment",
      scheduleDate: dateKey(item.appointmentDate),
    })),
    ...visibleRequests.map((item) => ({
      ...item,
      kind: "request",
      scheduleDate: dateKey(item.preferredDate || item.createdAt),
    })),
  ].sort((a, b) => (a.scheduleDate || "9999-12-31").localeCompare(b.scheduleDate || "9999-12-31")), [appointments, visibleRequests]);

  const scheduleChartData = useMemo(() => {
    const byDate = new Map();
    function addEntry(date, type, patientName) {
      if (!date || date < from || date > to) return;
      const item = byDate.get(date) || {
        date,
        label: chartDateLabel(date),
        appointmentCount: 0,
        requestCount: 0,
        appointmentPatients: [],
        requestPatients: [],
      };
      const isAppointment = type === "appointment";
      const countKey = isAppointment ? "appointmentCount" : "requestCount";
      const patientKey = isAppointment ? "appointmentPatients" : "requestPatients";
      item[countKey] += 1;
      item[patientKey].push(patientName || "Patient");
      byDate.set(date, item);
    }

    appointments.forEach((item) => addEntry(dateKey(item.appointmentDate), "appointment", item.patientName));
    visibleRequests.forEach((item) => addEntry(dateKey(item.preferredDate || item.createdAt), "request", item.name));
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [appointments, visibleRequests, from, to]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [appointmentResult, requestResult, patientResult, doctorResult] = await Promise.all([
        listAppointments(filters),
        listAppointmentRequests({ status: requestStatus }),
        listPatients({ status: "active", pageSize: 200 }),
        listDoctors({ status: "active" }),
      ]);
      setAppointments(appointmentResult.appointments || []);
      setAppointmentRequests(requestResult.requests || []);
      setPatients(patientResult.patients || []);
      setDoctors(doctorResult.doctors || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [filters, requestStatus]);

  useEffect(() => { void loadData(); }, [loadData]);
  useEffect(() => { refreshDataRef.current = loadData; }, [loadData]);

  useEffect(() => subscribeToNewRequests(() => {
      setNewRequestCount((count) => count + 1);
      void refreshDataRef.current?.();
    }), [subscribeToNewRequests]);

  function startCreate() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, appointmentDate: dateKey() });
    setModalOpen(true);
  }

  function startReschedule(appointment) {
    setEditing(appointment);
    setForm({
      patientId: appointment.patientId?.patientId || appointment.patientCode || "",
      doctorId: appointment.doctorId?.doctorId || appointment.doctorCode || "",
      appointmentDate: dateKey(appointment.appointmentDate),
      startTime: appointment.startTime || "",
      endTime: appointment.endTime || "",
      appointmentType: appointment.appointmentType || "consultation",
      reasonForVisit: appointment.reasonForVisit || "",
      notes: appointment.notes || "",
    });
    setModalOpen(true);
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (editing) await updateAppointment(editing.appointmentId, form);
      else await createAppointment(form);
      toast.success(editing ? "Appointment rescheduled." : "Appointment booked.");
      setModalOpen(false);
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(action, appointment) {
    setError("");
    try {
      if (action === "cancel") {
        if (!window.confirm(`Cancel appointment ${appointment.appointmentId}?`)) return;
        await cancelAppointment(appointment.appointmentId);
      } else if (action === "check-in") {
        await checkInAppointment(appointment.appointmentId);
      } else {
        await updateAppointment(appointment.appointmentId, { status: action });
      }
      const messages = {
        cancel: "Appointment cancelled.",
        "check-in": "Patient checked in.",
        "in-consultation": "Visit started.",
        completed: "Appointment marked completed.",
      };
      toast.success(messages[action] || "Appointment status updated.");
      if (status !== "all") {
        setStatus("all");
        return;
      }
      await loadData();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  async function changeRequestStatus(requestId, nextStatus) {
    setError("");
    setUpdatingRequestId(requestId);
    try {
      const updatedRequest = await updateAppointmentRequestStatus(requestId, nextStatus);
      setAppointmentRequests((current) => current
        .map((item) => item.id === requestId ? { ...item, status: updatedRequest.status } : item));
      if (requestStatus !== "all") setRequestStatus("all");
      toast.success("Website request status updated.");
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setUpdatingRequestId("");
    }
  }

  return (
    <main className="appointments-page dashboard-content">
      <header className="dashboard-heading">
        <div><div className="dashboard-date"><CalendarDays size={14} /> APPOINTMENT SCHEDULE</div><h1>Appointments</h1><p>Book visits, manage schedules, and update appointment status.</p></div>
        <button type="button" className="patients-primary-button" onClick={startCreate}><Plus size={16} /> Book appointment</button>
      </header>

      {error && <div className="dashboard-error" role="alert"><X size={18} /><div><strong>Appointment action failed</strong><span>{error}</span></div></div>}

      <section className="dashboard-section appointment-schedule-section">
        <div className="appointment-schedule-heading">
          <div><h2>Appointments</h2><p>Website requests appear here by preferred date, or received date if flexible, and stay unconfirmed until scheduled.</p></div>
          <span className={`appointment-live-indicator${connected ? " connected" : ""}`} role="status"><i />{connected ? "Live updates connected" : "Live updates disconnected"}</span>
        </div>
        {newRequestCount > 0 && <div className="appointment-realtime-notice" role="status">
          {newRequestCount} new website appointment request{newRequestCount === 1 ? "" : "s"} received.
          <button type="button" onClick={() => setNewRequestCount(0)}>Dismiss</button>
        </div>}
        <div className="appointment-filters">
          <label>From <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>To <input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label>
          <label>Doctor <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)}><option value="all">All doctors</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.doctorId}>{doctor.name}</option>)}</select></label>
          <label>Status <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option>{["scheduled", "confirmed", "checked-in", "in-consultation", "completed", "cancelled", "no-show"].map((item) => <option key={item} value={item}>{item.replaceAll("-", " ")}</option>)}</select></label>
          <label>Request status <select value={requestStatus} onChange={(event) => setRequestStatus(event.target.value)}><option value="pending">Pending</option><option value="contacted">Contacted</option><option value="scheduled">Scheduled</option><option value="closed">Closed</option><option value="all">All requests</option></select></label>
          <label className="appointment-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search patient, doctor, or request" /></label>
        </div>
        {loading ? <div className="app-skeleton-loading" role="status" aria-label="Loading appointments"><SkeletonRows rows={4} /></div> : scheduleItems.length === 0 ? <p className="small-empty">No appointments or website requests match these filters.</p> : (
          <div className="appointment-list">
            {scheduleItems.map((item) => item.kind === "request" ? (
              <article className="appointment-item website-appointment-request" key={`request-${item.id}`}>
                <span className="appointment-patient">{item.name}<small>{item.requestCode} · Website request</small></span>
                <span className="appointment-request-contact"><a href={`tel:${item.phone}`}>{item.phone}</a>{item.email && <a href={`mailto:${item.email}`}>{item.email}</a>}</span>
                <span className="appointment-time"><CalendarDays size={13} /> {item.preferredDate ? formatDate(item.preferredDate) : `Flexible · received ${formatDate(item.createdAt)}`} <Clock3 size={13} /> {item.appointmentType.replaceAll("-", " ")}{item.preferredPeriod ? ` · ${item.preferredPeriod}` : ""}</span>
                <span className="appointment-status status-request">Request · {item.status}</span>
                <label className="appointment-request-status" aria-label={`Request status for ${item.name}`}>
                  <select value={item.status} disabled={updatingRequestId === item.id} onChange={(event) => void changeRequestStatus(item.id, event.target.value)}>
                    {["pending", "contacted", "scheduled", "closed"].map((itemStatus) => <option key={itemStatus} value={itemStatus}>{itemStatus}</option>)}
                  </select>
                </label>
              </article>
            ) : (
              <article className="appointment-item" key={`appointment-${item.id}`}>
                <span className="appointment-patient">{item.patientName}<small>{item.appointmentId}</small></span>
                <span className="appointment-doctor">{item.doctorName}</span>
                <span className="appointment-time"><CalendarDays size={13} /> {formatDate(item.appointmentDate)} <Clock3 size={13} /> {item.startTime}–{item.endTime}</span>
                <span className={`appointment-status status-${item.status}`}>{item.status}</span>
                <div className="appointment-actions">
                  <button type="button" onClick={() => startReschedule(item)}>Reschedule</button>
                  {["scheduled", "confirmed"].includes(item.status) && <button type="button" onClick={() => void changeStatus("check-in", item)}>Check in</button>}
                  {item.status === "checked-in" && <button type="button" onClick={() => void changeStatus("in-consultation", item)}>Start visit</button>}
                  <button
                    type="button"
                    disabled={["cancelled", "completed", "no-show"].includes(item.status)}
                    onClick={() => void changeStatus("completed", item)}
                    aria-label={`Mark ${item.patientName}'s appointment completed`}
                  >
                    <Check size={14} /> Complete
                  </button>
                  <button
                    type="button"
                    disabled={["cancelled", "completed", "no-show"].includes(item.status)}
                    onClick={() => void changeStatus("cancel", item)}
                    aria-label={`Cancel ${item.patientName}'s appointment`}
                  >
                    Cancel
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section appointments-chart-section">
        <div className="appointment-schedule-heading">
          <div><h2>Appointment trends</h2><p>Daily appointments and website requests; hover over a date to see patient names.</p></div>
        </div>
        {loading ? <div className="app-skeleton-loading" role="status" aria-label="Loading appointment trends"><SkeletonChart /></div> : scheduleChartData.length ? (
          <div className="statistics-chart">
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={scheduleChartData}>
                <CartesianGrid stroke="#e4ebe0" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis allowDecimals={false} tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip content={<AppointmentChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Area type="monotone" dataKey="appointmentCount" name="Appointments" stroke="#0f766e" fill="#0f766e1a" strokeWidth={2} />
                <Area type="monotone" dataKey="requestCount" name="Website requests" stroke="#d39a32" fill="#d39a321a" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="small-empty">No dated appointments or website requests to chart.</p>}
      </section>

      {modalOpen && (
        <div className="consultation-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <section className="consultation-modal" role="dialog" aria-modal="true" aria-labelledby="appointment-form-title">
            <div className="consultation-modal-heading"><div><span className="modal-eyebrow">{editing ? "RESCHEDULE APPOINTMENT" : "NEW APPOINTMENT"}</span><h2 id="appointment-form-title">{editing ? "Reschedule appointment" : "Book appointment"}</h2></div><button type="button" aria-label="Close dialog" onClick={() => setModalOpen(false)}><X size={18} /></button></div>
            <form className="consultation-form" onSubmit={submit}>
              <label>Patient<select required value={form.patientId} onChange={(event) => setForm((value) => ({ ...value, patientId: event.target.value }))}><option value="">Select patient</option>{patients.map((patient) => <option key={patient.id} value={patient.patientId}>{patient.name} · {patient.patientId}</option>)}</select></label>
              <label>Doctor<select required value={form.doctorId} onChange={(event) => setForm((value) => ({ ...value, doctorId: event.target.value }))}><option value="">Select doctor</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.doctorId}>{doctor.name} · {doctor.specialization}</option>)}</select></label>
              <label>Date<input type="date" required min={dateKey()} value={form.appointmentDate} onChange={(event) => setForm((value) => ({ ...value, appointmentDate: event.target.value }))} /></label>
              <div className="form-grid"><label>Start time<input type="time" required value={form.startTime} onChange={(event) => setForm((value) => ({ ...value, startTime: event.target.value }))} /></label><label>End time<input type="time" required value={form.endTime} onChange={(event) => setForm((value) => ({ ...value, endTime: event.target.value }))} /></label></div>
              <label>Appointment type<select value={form.appointmentType} onChange={(event) => setForm((value) => ({ ...value, appointmentType: event.target.value }))}><option value="consultation">Consultation</option><option value="follow-up">Follow-up</option><option value="check-up">Check-up</option><option value="procedure">Procedure</option><option value="telehealth">Telehealth</option></select></label>
              <label>Reason for visit<input maxLength="300" value={form.reasonForVisit} onChange={(event) => setForm((value) => ({ ...value, reasonForVisit: event.target.value }))} /></label>
              <label>Appointment notes<textarea maxLength="1000" rows="3" value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} /></label>
              {error && <p role="alert">{error}</p>}
              <div className="consultation-form-actions"><button type="button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Book appointment"}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
