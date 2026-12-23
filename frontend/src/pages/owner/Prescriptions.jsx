import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, X, CheckCircle, Users, MoreHorizontal, UserRound, Printer } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { listPrescriptions, createPrescription, updatePrescription } from "../../services/prescriptionService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";

const EMPTY_PRESCRIPTION_FORM = {
  patientId: "", doctorId: "", date: "", medicines: [{ medicineName: "", dosage: "", frequency: "", duration: "", instructions: "", beforeAfterFood: "" }],
  additionalNotes: "", status: "active",
};

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function dateInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function printablePrescription(prescription, toast) {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast.error("Allow pop-ups to print this prescription.");
    return;
  }
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const medicines = (prescription.medicines?.length ? prescription.medicines : [prescription])
    .map((medicine) => `<tr><td>${safe(medicine.medicineName)}</td><td>${safe(medicine.dosage)}</td><td>${safe(medicine.frequency)}</td><td>${safe(medicine.duration)}</td><td>${safe(medicine.beforeAfterFood)}</td><td>${safe(medicine.instructions)}</td></tr>`)
    .join("");
  popup.opener = null;
  popup.document.write(`<!doctype html><html><head><title>Prescription</title><style>body{font:15px Arial,sans-serif;max-width:760px;margin:40px auto;color:#222}header{border-bottom:2px solid #222;padding-bottom:16px}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{padding:9px;border:1px solid #ccc;text-align:left}.signature{margin-top:100px;border-top:1px solid #777;width:240px;padding-top:8px}</style></head><body><header><h1>Clinic Prescription</h1><p>Patient: ${safe(prescription.patientName)} · Doctor: ${safe(prescription.doctorName)}</p><p>Date: ${safe(dateLabel(prescription.consultationDate))}</p></header><table><thead><tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Food</th><th>Instructions</th></tr></thead><tbody>${medicines}</tbody></table><p>${safe(prescription.additionalNotes)}</p><div class="signature">Doctor signature</div><script>window.print()</script></body></html>`);
  popup.document.close();
  toast.success("Prescription opened for printing.");
}

export default function Prescriptions() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [prescriptions, setPrescriptions] = useState([]);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_PRESCRIPTION_FORM);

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

  const loadPrescriptions = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listPrescriptions(params);
      setPrescriptions(data);
      setPage(1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { loadPrescriptions(); }, [loadPrescriptions]);

  function openCreate() {
    setForm({ ...EMPTY_PRESCRIPTION_FORM, medicines: [{ medicineName: "", dosage: "", frequency: "", duration: "", instructions: "", beforeAfterFood: "" }], status: "active" });
    setModal({ type: "create" });
  }

  function openEdit(prescription) {
    setError("");
    setModal({ type: "edit", prescription });
    setForm({
      prescriptionId: prescription.prescriptionId,
      patientId: prescription.patientCode || prescription.patientId?.patientId || "",
      doctorId: prescription.doctorCode || prescription.doctorId?.doctorId || "",
      date: dateInputValue(prescription.consultationDate),
      medicines: prescription.medicines?.length ? prescription.medicines : [{
        medicineName: prescription.medicineName || "",
        dosage: prescription.dosage || "",
        frequency: prescription.frequency || "",
        duration: prescription.duration || "",
        instructions: prescription.instructions || "",
        beforeAfterFood: prescription.beforeAfterFood || "",
      }],
      additionalNotes: prescription.additionalNotes || "",
      status: prescription.status || "active",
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
      if (modal.type === "create") await createPrescription(form);
      if (modal.type === "edit") await updatePrescription(modal.prescription.id, form);
      toast.success(modal.type === "create" ? "Prescription created." : "Prescription updated.");
      setModal(null);
      await loadPrescriptions();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  const visiblePrescriptions = prescriptions.filter((p) => {
    if (query && !p.medicineName.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  const totalPages = Math.ceil(visiblePrescriptions.length / pageSize);
  const paginatedPrescriptions = visiblePrescriptions.slice((page - 1) * pageSize, page * pageSize);

  // Render pagination separately to avoid JSX && syntax issues
  let paginationContent = null;
  if (visiblePrescriptions.length > 0) {
    paginationContent = (
      <div className="prescriptions-pagination">
        <span>Showing <strong>{visiblePrescriptions.length}</strong> of <strong>{visiblePrescriptions.length}</strong> prescriptions</span>
        <div className="pagination-controls">
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M15 18l-6-6 6-6"/></svg></button>
          <span>Page {page} of {Math.ceil(visiblePrescriptions.length / pageSize) || 1}</span>
          <button type="button" aria-label="Next page" disabled={page >= Math.ceil(visiblePrescriptions.length / pageSize)} onClick={() => setPage((value) => Math.min(Math.ceil(visiblePrescriptions.length / pageSize), value + 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M9 9l6 6-6 6"/></svg></button>
        </div>
      </div>
    );
  }

  return (
    <main className="prescriptions-page">
      <div className="prescriptions-heading">
        <div>
          <div className="prescriptions-kicker"><span /> PRESCRIPTIONS</div>
          <h1>Prescriptions</h1>
          <p>Manage patient prescriptions and medication.</p>
        </div>
        <div className="prescriptions-heading-actions">
          <button className="prescriptions-primary-button" type="button" onClick={openCreate}>
            <Plus size={16} /> New prescription
          </button>
        </div>
      </div>

      {error && (
        <div className="prescriptions-alert" role="alert">
          <CheckCircle size={16} /> <span>{error}</span>
        </div>
      )}

      {(loading || prescriptions.length === 0) && (
        <div className="prescriptions-empty">
          {loading ? <div role="status" aria-label="Loading prescriptions"><SkeletonRows rows={5} /></div> : <div><span className="empty-prescriptions-icon"><Users size={20} /></span><strong>No prescriptions found</strong><small>Try changing your filters or add a new prescription.</small></div>}
        </div>
      )}

      {!loading && prescriptions.length > 0 && (
        <div className="prescriptions-table-wrap">
          <table className="prescriptions-table">
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all visible prescriptions" /></th>
              <th>Patient</th>
              <th>Medicine</th>
              <th>Dosage</th>
              <th>Frequency</th>
              <th>Duration</th>
              <th>Status</th>
              <th className="actions-heading">Actions</th>
            </tr></thead>
            <tbody>
              {paginatedPrescriptions.map((prescription) => (
                <tr key={prescription.id}>
                  <td><input type="checkbox" aria-label={`Select ${prescription.medicineName}`} /></td>
                  <td><span className="patient-name">{prescription.patientName}</span><small>{prescription.patientPhone}</small></td>
                  <td><span className="medicine-name">{prescription.medicineName}{prescription.medicines?.length > 1 ? ` +${prescription.medicines.length - 1}` : ""}</span></td>
                  <td><span className="dosage">{prescription.dosage}</span></td>
                  <td><span className="frequency">{prescription.frequency}</span></td>
                  <td><span className="duration">{prescription.duration}</span></td>
                  <td>
                    <span className={`status-badge ${prescription.status === "active" ? "active" : prescription.status === "completed" ? "completed" : "pending"}`}>
                      {prescription.status}
                    </span>
                  </td>
                  <td className="prescription-actions">
                    <details className="prescription-actions-menu">
                      <summary aria-label={`Actions for ${prescription.medicineName}`}><MoreHorizontal size={17} /></summary>
                      <div className="prescription-action-popover">
                        <button type="button" onClick={() => openEdit(prescription)}><UserRound size={14} /> Edit</button>
                        <button type="button" onClick={() => printablePrescription(prescription, toast)}><Printer size={14} /> Print / PDF</button>
                      </div>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paginationContent}

      {modal && (
        <div className="prescription-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="prescription-modal" role="dialog" aria-modal="true" aria-labelledby="prescription-modal-title">
            <div className="prescription-modal-heading">
              <div><span className="modal-eyebrow">{modal.type === "create" ? "NEW PRESCRIPTION" : "EDIT PRESCRIPTION"}</span>
                <h2 id="prescription-modal-title">{modal.type === "create" ? "New prescription" : "Edit prescription"}</h2>
              </div>
              <button type="button" className="prescription-modal-close" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button>
            </div>
            <form className="prescription-form" onSubmit={submitForm}>
              <section className="prescription-form-section">
                <h3>Patient</h3>
                <div className="form-grid">
                  <label>Patient ID<input name="patientId" value={form.patientId} onChange={onFieldChange} required /></label>
                  <label>Doctor ID<input name="doctorId" value={form.doctorId} onChange={onFieldChange} required /></label>
                </div>
              </section>
              <label>Prescription date<input name="date" type="date" required value={form.date} onChange={onFieldChange} /></label>
              <section className="prescription-form-section">
                <h3>Medicines</h3>
                {form.medicines.map((medicine, index) => (
                  <div className="prescription-medicine-form" key={index}>
                    <div className="form-grid">
                      <label>Medicine name<input required maxLength="120" value={medicine.medicineName} onChange={(event) => updateMedicine(index, "medicineName", event.target.value)} /></label>
                      <label>Dosage<input value={medicine.dosage} onChange={(event) => updateMedicine(index, "dosage", event.target.value)} /></label>
                      <label>Frequency<input value={medicine.frequency} onChange={(event) => updateMedicine(index, "frequency", event.target.value)} /></label>
                      <label>Duration<input value={medicine.duration} onChange={(event) => updateMedicine(index, "duration", event.target.value)} /></label>
                      <label>Food<select value={medicine.beforeAfterFood} onChange={(event) => updateMedicine(index, "beforeAfterFood", event.target.value)}><option value="">Not specified</option><option value="before-food">Before food</option><option value="after-food">After food</option><option value="with-food">With food</option><option value="anytime">Anytime</option></select></label>
                      <label>Instructions<textarea rows="2" value={medicine.instructions} onChange={(event) => updateMedicine(index, "instructions", event.target.value)} /></label>
                    </div>
                    {form.medicines.length > 1 && <button type="button" onClick={() => setForm((current) => ({ ...current, medicines: current.medicines.filter((_, itemIndex) => itemIndex !== index) }))}>Remove medicine</button>}
                  </div>
                ))}
                <button type="button" onClick={() => setForm((current) => ({ ...current, medicines: [...current.medicines, { medicineName: "", dosage: "", frequency: "", duration: "", instructions: "", beforeAfterFood: "" }] }))}><Plus size={14} /> Add medicine</button>
                <label>Additional notes<textarea name="additionalNotes" rows="3" maxLength="1000" value={form.additionalNotes} onChange={onFieldChange} /></label>
              </section>
              <div className="prescription-form-actions">
                <button type="button" className="patients-secondary-button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="patients-primary-button">Save</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );

  function updateMedicine(index, key, value) {
    setForm((current) => ({
      ...current,
      medicines: current.medicines.map((medicine, itemIndex) => itemIndex === index ? { ...medicine, [key]: value } : medicine),
    }));
  }
}