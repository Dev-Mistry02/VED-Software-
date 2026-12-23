import { useCallback, useEffect, useMemo, useState } from "react";
import { Users, Plus, Search, X, CheckCircle, ChevronDown, MoreHorizontal, SlidersHorizontal, UserRound } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { listDoctors, createDoctor, getDoctor, updateDoctor, toggleDoctorStatus } from "../../services/doctorsService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";
import "./Doctors.css";

const EMPTY_DOCTOR_FORM = {
  doctorId: "", name: "", specialization: "", qualification: "", phone: "",
  email: "", consultationFee: "", availableDays: [], workingHours: "",
  appointmentDuration: 30, status: "active",
};

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

export default function Doctors() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [doctors, setDoctors] = useState([]);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_DOCTOR_FORM);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const params = useMemo(() => ({
    q: query, status, page, pageSize,
  }), [query, status, page, pageSize]);

  const loadDoctors = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listDoctors(params);
      setDoctors(data.doctors);
      setPage(1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { loadDoctors(); }, [loadDoctors]);

  function openCreate() {
    setForm({ ...EMPTY_DOCTOR_FORM, status: "active" });
    setModal({ type: "create" });
  }

  function openEdit(doctor) {
    setError("");
    setModal({ type: "edit", doctor });
    setForm({
      doctorId: doctor.doctorId,
      name: doctor.name,
      specialization: doctor.specialization || "",
      qualification: doctor.qualification || "",
      phone: doctor.phone || "",
      email: doctor.email || "",
      consultationFee: doctor.consultationFee || 0,
      availableDays: doctor.availableDays || ["monday", "tuesday", "wednesday", "thursday", "friday"],
      workingHours: doctor.workingHours || "09:00 - 17:00",
      appointmentDuration: doctor.appointmentDuration || 30,
      status: doctor.status || "active",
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
      if (modal.type === "create") await createDoctor(form);
      if (modal.type === "edit") await updateDoctor(form.doctorId, form);
      toast.success(modal.type === "create" ? "Doctor added." : "Doctor details updated.");
      setModal(null);
      await loadDoctors();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  const visibleDoctors = doctors.filter((doctor) => {
    if (status !== "all" && doctor.status !== status) return false;
    return true;
  });

  const totalPages = Math.ceil(visibleDoctors.length / pageSize);
  const paginatedDoctors = visibleDoctors.slice((page - 1) * pageSize, page * pageSize);

  // Render pagination inline
  let paginationElement = null;
  if (visibleDoctors.length > 0) {
    paginationElement = (
      <div className="doctors-pagination">
        <span>Showing <strong>{visibleDoctors.length}</strong> of <strong>{visibleDoctors.length}</strong> doctors</span>
        <div className="pagination-controls">
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M15 18l-6-6 6-6"/></svg></button>
          <span>Page {page} of {Math.ceil(visibleDoctors.length / pageSize) || 1}</span>
          <button type="button" aria-label="Next page" disabled={page >= Math.ceil(visibleDoctors.length / pageSize)} onClick={() => setPage((value) => Math.min(Math.ceil(visibleDoctors.length / pageSize), value + 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M9 9l6 6-6 6"/></svg></button>
        </div>
      </div>
    );
  }

  return (
    <main className="doctors-page">
      <div className="doctors-heading">
        <div><div className="doctors-kicker"><span /> DOCTOR DIRECTORY</div><h1>Doctors</h1><p>Manage your clinic doctors and schedules.</p></div>
        <button className="doctors-primary-button" type="button" onClick={openCreate}><Plus size={16} /> Add new doctor</button>
      </div>

      {error && <div className="doctors-alert" role="alert"><CheckCircle size={16} /> <span>{error}</span></div>}

      <section className="doctors-panel">
        <div className="doctors-toolbar">
          <div className="doctors-search">
            <Search size={16} />
            <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Search name, specialization or doctor ID" aria-label="Search doctors" />
            {queryInput && <button type="button" onClick={() => setQueryInput("")} aria-label="Clear search"><X size={14} /></button>}
          </div>
          <label className="doctor-status-wrap">
            <CheckCircle size={14} />
            <select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All doctors</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
            <ChevronDown size={13} />
          </label>
        </div>

        {(loading || doctors.length === 0) && (
          <div className="doctors-empty">
            {loading ? <div role="status" aria-label="Loading doctors"><SkeletonRows rows={5} /></div> : <div><span className="empty-doctor-icon"><Users size={20} /></span><strong>No doctors found</strong><small>Try changing your filters or add a new doctor.</small></div>}
          </div>
        )}

        {!loading && doctors.length > 0 && (
          <div className="doctors-table-wrap">
            <table className="doctors-table">
              <thead><tr><th>Doctor ID</th><th>Full name</th><th>Specialization</th><th>Phone</th><th>Email</th><th>Fee</th><th>Actions</th></tr></thead>
              <tbody>
                {paginatedDoctors.map((doctor) => (
                  <tr key={doctor.id}>
                    <td>{doctor.doctorId}</td><td>{doctor.name}</td><td>{doctor.specialization || "—"}</td><td>{doctor.phone || "—"}</td><td>{doctor.email || "—"}</td><td>{doctor.consultationFee || "—"}</td>
                    <td>
                      <button type="button" onClick={() => openEdit(doctor)}><SlidersHorizontal size={14} /> Edit</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {paginationElement}
      </section>

      {modal && (
        <div className="doctor-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="doctor-modal" role="dialog" aria-modal="true" aria-labelledby="doctor-modal-title">
            <div className="doctor-modal-heading">
              <div><span className="modal-eyebrow">{modal.type === "create" ? "ADD NEW DOCTOR" : "EDIT DOCTOR"}</span><h2 id="doctor-modal-title">{modal.type === "create" ? "Add new doctor" : "Edit doctor"}</h2></div>
              <button type="button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button>
            </div>
            <form className="doctor-form" onSubmit={submitForm}>
              <label>Doctor ID<input name="doctorId" value={form.doctorId} onChange={onFieldChange} placeholder="Generated if left blank" /></label>
              <label>Full name<input name="name" value={form.name} onChange={onFieldChange} required /></label>
              <label>Specialization<input name="specialization" value={form.specialization} onChange={onFieldChange} required /></label>
              <label>Qualification<input name="qualification" value={form.qualification} onChange={onFieldChange} /></label>
              <label>Phone<input name="phone" type="tel" value={form.phone} onChange={onFieldChange} required /></label>
              <label>Email<input name="email" type="email" value={form.email} onChange={onFieldChange} /></label>
              <label>Consultation fee<input name="consultationFee" type="number" min="0" value={form.consultationFee} onChange={onFieldChange} /></label>
              <label>Appointment duration<input name="appointmentDuration" type="number" min="15" max="120" value={form.appointmentDuration} onChange={onFieldChange} /></label>
              <label>Working hours<input name="workingHours" value={form.workingHours} onChange={onFieldChange} /></label>
              <div className="doctor-modal-actions">
                <button type="button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit">Save</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}