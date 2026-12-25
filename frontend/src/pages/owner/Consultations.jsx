import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Mail, CheckCircle2, X, Search, Users, Clock3, Plus, MoreHorizontal, UserRound } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { listConsultations, createConsultation, updateConsultation } from "../../services/consultationService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";

const EMPTY_CONSULTATION_FORM = {
  patientId: "", doctorId: "", date: "", symptoms: "", diagnosis: "",
  treatmentPlan: "", followUpRequired: false, followUpDate: "", followUpInstructions: "", whatsappReminderEnabled: false, status: "pending",
};

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function dateInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

export default function Consultations() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [consultations, setConsultations] = useState([]);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_CONSULTATION_FORM);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const params = useMemo(() => ({
    q: query, page, pageSize,
  }), [query, page, pageSize]);

  const loadConsultations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listConsultations(params);
      setConsultations(data.consultations);
      setPage(1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { loadConsultations(); }, [loadConsultations]);

  function openCreate() {
    setForm({ ...EMPTY_CONSULTATION_FORM, status: "pending" });
    setModal({ type: "create" });
  }

  function openEdit(consultation) {
    setError("");
    setModal({ type: "edit", consultation });
    setForm({
      consultationId: consultation.consultationId,
      patientId: consultation.patientCode || consultation.patientId?.patientId || "",
      doctorId: consultation.doctorCode || consultation.doctorId?.doctorId || "",
      date: dateInputValue(consultation.consultationDate),
      symptoms: consultation.symptoms || "",
      diagnosis: consultation.diagnosis || "",
      treatmentPlan: consultation.treatmentPlan || "",
      followUpDate: dateInputValue(consultation.followUpDate),
      followUpRequired: Boolean(consultation.followUpDate),
      followUpInstructions: consultation.followUpInstructions || consultation.notes || "",
      whatsappReminderEnabled: Boolean(consultation.whatsappReminderEnabled),
      status: consultation.status || "pending",
    });
  }

  function onFieldChange(event) {
    const { name, value, checked, type } = event.target;
    setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  }

  async function submitForm(event) {
    event.preventDefault();
    setError("");
    try {
      if (modal.type === "create") await createConsultation(form);
      if (modal.type === "edit") await updateConsultation(modal.consultation.id, {
        ...form,
        consultationDate: form.date,
      });
      toast.success(modal.type === "create" ? "Consultation created." : "Consultation updated.");
      setModal(null);
      await loadConsultations();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  const visibleConsultations = consultations.filter((c) => {
    if (query && !c.patientName.toLowerCase().includes(query.toLowerCase()) && !c.doctorName.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  const totalPages = Math.ceil(visibleConsultations.length / pageSize);
  const paginatedConsultations = visibleConsultations.slice((page - 1) * pageSize, page * pageSize);

  const showPagination = visibleConsultations.length > 0;

  return (
    <main className="consultations-page">
      <div className="consultations-heading">
        <div>
          <div className="consultations-kicker"><span /> CONSULTATIONS</div>
          <h1>Consultations</h1>
          <p>Manage patient consultations and clinical notes.</p>
        </div>
        <div className="consultations-heading-actions">
          <button className="consultations-primary-button" type="button" onClick={openCreate}><Plus size={16} /> New consultation</button>
        </div>
      </div>

      {error && <div className="consultations-alert" role="alert"><CheckCircle2 size={16} /> <span>{error}</span></div>}

      {(loading || consultations.length === 0) && (
        <div className="consultations-empty">
          {loading ? <div role="status" aria-label="Loading consultations"><SkeletonRows rows={5} /></div> : <div><span className="empty-consultations-icon"><Users size={20} /></span><strong>No consultations found</strong><small>Try changing your filters or add a new consultation.</small></div>}
        </div>
      )}

      {!loading && consultations.length > 0 && (
        <div className="consultations-table-wrap">
          <table className="consultations-table">
            <thead><tr>
              <th>Patient</th><th>Doctor</th><th>Date</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {paginatedConsultations.map((consultation) => (
                <tr key={consultation.id}>
                  <td><span className="patient-name">{consultation.patientName}</span><small>{consultation.patientPhone}</small></td>
                  <td>{consultation.doctorName}</td>
                  <td>{dateLabel(consultation.consultationDate)}</td>
                  <td><span className={`status-badge ${consultation.status === "completed" ? "completed" : "pending"}`}>{consultation.status}</span></td>
                  <td>
                    <button type="button" onClick={() => openEdit(consultation)}><UserRound size={14} /> Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showPagination && (
        <div className="consultations-pagination">
          <span>Showing <strong>{visibleConsultations.length}</strong> consultations</span>
          <div className="pagination-controls">
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
            <span>Page {page} of {totalPages || 1}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</button>
          </div>
        </div>
      )}

      {modal && (
        <div className="consultation-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="consultation-modal" role="dialog" aria-modal="true" aria-labelledby="consultation-modal-title">
            <div className="consultation-modal-heading">
              <div><span className="modal-eyebrow">{modal.type === "create" ? "NEW CONSULTATION" : "EDIT CONSULTATION"}</span><h2 id="consultation-modal-title">{modal.type === "create" ? "New consultation" : "Edit consultation"}</h2></div>
              <button type="button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button>
            </div>
            <form className="consultation-form" onSubmit={submitForm}>
              <label>Patient ID<input name="patientId" value={form.patientId} onChange={onFieldChange} required /></label>
              <label>Doctor ID<input name="doctorId" value={form.doctorId} onChange={onFieldChange} required /></label>
              <label>Visit date<input name="date" type="date" value={form.date} onChange={onFieldChange} required /></label>
              <label>Symptoms<textarea name="symptoms" value={form.symptoms} onChange={onFieldChange} /></label>
              <label>Diagnosis<textarea name="diagnosis" value={form.diagnosis} onChange={onFieldChange} /></label>
              <label>Treatment plan<textarea name="treatmentPlan" value={form.treatmentPlan} onChange={onFieldChange} /></label>
              <fieldset className="consultation-followup-section">
                <legend>Follow-up Management</legend>
                <label>Follow-up Required
                  <select name="followUpRequired" value={String(form.followUpRequired)} onChange={(event) => setForm((current) => ({ ...current, followUpRequired: event.target.value === "true" }))}>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                </label>
                {form.followUpRequired && (
                  <>
                    <label>Follow-up Date<input name="followUpDate" type="date" min={form.date || undefined} value={form.followUpDate} onChange={onFieldChange} required /></label>
                    <label>Follow-up Instructions<textarea name="followUpInstructions" rows="3" maxLength="1000" value={form.followUpInstructions} onChange={onFieldChange} /></label>
                    <label><input name="whatsappReminderEnabled" type="checkbox" checked={form.whatsappReminderEnabled} onChange={onFieldChange} /> WhatsApp Reminder</label>
                  </>
                )}
              </fieldset>
              <label>Status<select name="status" value={form.status} onChange={onFieldChange}><option value="pending">Pending</option><option value="in-progress">In progress</option><option value="completed">Completed</option></select></label>
              <div className="consultation-form-actions">
                <button type="button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" disabled={loading}>{loading ? "Saving…" : "Save"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}