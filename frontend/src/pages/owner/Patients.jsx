import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays, CheckCircle, ChevronDown, Mail, MoreHorizontal,
  Plus, Search, SlidersHorizontal, UserRound, Users, X,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { listPatients, createPatient, getPatient, updatePatient, archivePatient, restorePatient } from "../../services/patientsService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonTableRows } from "../../components/common/Skeletons.jsx";
import "./Patients.css";

const EMPTY_PATIENT_FORM = {
  patientId: "", name: "", dateOfBirth: "", gender: "", phone: "", whatsappNumber: "",
  email: "", address: "", emergencyContactName: "", emergencyContactPhone: "",
  emergencyContactRelationship: "", bloodGroup: "", allergies: "", medicalHistory: "",
  whatsappConsent: false, status: "active",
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

function calculateAge(value) {
  if (!value) return null;
  const birthDate = new Date(value);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  if (today.getMonth() < birthDate.getMonth() || (today.getMonth() === birthDate.getMonth() && today.getDate() < birthDate.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
}

function PatientActionsMenu({ patient, onView, onEdit, onArchive, onRestore }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function closeMenu() {
      setOpen(false);
    }

    function handleOutsidePointer(event) {
      if (!triggerRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) {
        closeMenu();
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        closeMenu();
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handleOutsidePointer);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [open]);

  function toggleMenu() {
    if (open) {
      setOpen(false);
      return;
    }

    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 175;
    const menuHeight = 120;
    const top = rect.bottom + menuHeight + 4 <= window.innerHeight - 8
      ? rect.bottom + 4
      : Math.max(8, rect.top - menuHeight - 4);
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    setPosition({ top, left });
    setOpen(true);
  }

  const actions = [
    { label: "View profile", Icon: UserRound, onClick: onView },
    { label: "Edit", Icon: SlidersHorizontal, onClick: onEdit },
    patient.status === "active"
      ? { label: "Archive", Icon: CalendarDays, onClick: onArchive }
      : { label: "Restore to active", Icon: CheckCircle, onClick: onRestore },
  ];

  return (
    <div className="patient-actions-menu">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Actions for ${patient.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleMenu}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && position && createPortal(
        <div ref={menuRef} className="patient-action-popover" role="menu" style={position}>
          {actions.map(({ label, Icon, onClick }) => (
            <button key={label} type="button" role="menuitem" onClick={() => { setOpen(false); onClick(); }}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

export default function Patients() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [patients, setPatients] = useState([]);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [branchId, setBranchId] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_PATIENT_FORM);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const params = useMemo(() => ({
    q: query, status, branchId, page, pageSize,
  }), [query, status, branchId, page, pageSize]);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listPatients(params);
      setPatients(data.patients);
      setPage(1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [params]);

  useEffect(() => { loadPatients(); }, [loadPatients]);

  function openCreate() {
    setError("");
    setForm({ ...EMPTY_PATIENT_FORM, status: "active" });
    setModal({ type: "create" });
  }

  function openEdit(patient) {
    setError("");
    setModal({ type: "edit", patient });
    setForm({
      patientId: patient.patientId,
      name: patient.name,
      dateOfBirth: dateInputValue(patient.dateOfBirth),
      gender: patient.gender || "",
      phone: patient.phone,
      whatsappNumber: patient.whatsappNumber || "",
      whatsappConsent: Boolean(patient.whatsappConsent),
      email: patient.email || "",
      address: patient.address || "",
      emergencyContactName: patient.emergencyContact?.name || "",
      emergencyContactPhone: patient.emergencyContact?.phone || "",
      emergencyContactRelationship: patient.emergencyContact?.relationship || "",
      bloodGroup: patient.bloodGroup || "",
      allergies: patient.allergies || "",
      medicalHistory: patient.medicalHistory || "",
      status: patient.status || "active",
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
      if (modal.type === "create") await createPatient(form);
      if (modal.type === "edit") await updatePatient(form.patientId, form);
      toast.success(modal.type === "create" ? "Patient added." : "Patient details updated.");
      setModal(null);
      await loadPatients();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  async function handleArchivePatient(patientId) {
    if (window.confirm("Are you sure you want to archive this patient?")) {
      setError("");
      try {
        await archivePatient(patientId);
        await loadPatients();
        toast.success("Patient archived.");
      } catch (requestError) {
        setError(requestError.message);
        toast.error(requestError.message);
      }
    }
  }

  async function handleRestorePatient(patientId) {
    if (!window.confirm("Restore this patient to active status?")) return;
    setError("");
    try {
      await restorePatient(patientId);
      await loadPatients();
      toast.success("Patient restored.");
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  const visiblePatients = patients.filter((patient) => {
    if (status !== "all" && patient.status !== status) return false;
    return true;
  });

  const totalPages = Math.ceil(visiblePatients.length / pageSize);
  const paginatedPatients = visiblePatients.slice((page - 1) * pageSize, page * pageSize);

  return (
    <main className="patients-page">
      <div className="patients-heading">
        <div>
          <div className="patients-kicker"><span /> CUSTOMER DIRECTORY</div>
          <h1>Patients</h1>
          <p>Manage patient profiles and appointment history.</p>
        </div>
        <div className="patients-heading-actions">
          <button className="patients-primary-button" type="button" onClick={openCreate}>
            <Plus size={16} /> Add new patient
          </button>
        </div>
      </div>

      {error && (
        <div className="patients-alert patients-alert-error" role="alert">
          <CheckCircle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss message"><X size={14} /></button>
        </div>
      )}

      <section className="patients-panel">
        <div className="patients-toolbar">
          <div className="patients-search">
            <Search size={16} />
            <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Search name, phone or patient ID" aria-label="Search patients" />
            {queryInput && <button type="button" onClick={() => setQueryInput("")} aria-label="Clear search"><X size={14} /></button>}
          </div>
          <div className="patients-filters">
            <label className="patient-status-wrap"><Search size={14} /><select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All patients</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select><ChevronDown size={13} /></label>
            <label className="patient-branch-wrap"><Users size={14} /><select aria-label="Filter by branch" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1); }}>
              <option value="all">All branches</option>
            </select><ChevronDown size={13} /></label>
          </div>
        </div>

        <div className="patients-table-wrap">
          <table className="patients-table">
            <thead><tr>
              <th><input type="checkbox" aria-label="Select all visible patients" /></th>
              <th>Patient ID</th>
              <th>Patient</th>
              <th>Phone</th>
              <th>WhatsApp</th>
              <th>Email</th>
              <th>Registered</th>
              <th>Status</th>
              <th className="actions-heading">Actions</th>
            </tr></thead>
            <tbody>
              {loading ? (
                <SkeletonTableRows rows={7} columns={9} />
              ) : patients.length === 0 ? (
                <tr><td className="patients-table-message" colSpan="9"><span className="empty-patients-icon"><Users size={20} /></span><strong>No patients found</strong><small>Try changing your filters or add a new patient.</small></td></tr>
              ) : paginatedPatients.map((patient) => (
                <tr key={patient.id}>
                  <td><input type="checkbox" aria-label={`Select ${patient.name}`} /></td>
                  <td><span className="patient-id">{patient.patientId}</span></td>
                  <td><button type="button" className="patient-profile-link" onClick={() => navigate(`/app/patients/${encodeURIComponent(patient.patientId)}`)}><span className="patient-avatar">{initials(patient.name)}</span><span className="patient-name-copy"><strong>{patient.name}</strong><small>{patient.phone || "—"}</small></span></button></td>
                  <td>{patient.phone || "—"}</td>
                  <td>{patient.whatsappNumber || "—"}</td>
                  <td>{patient.email || "—"}</td>
                  <td>{dateLabel(patient.registrationDate || patient.createdAt)}</td>
                  <td>
                    <span className={`patient-status-badge ${patient.status === "active" ? "active" : "archived"}`}>
                      {patient.status === "active" ? "Active" : "Archived"}
                    </span>
                  </td>
                  <td className="patient-actions"><PatientActionsMenu
                    patient={patient}
                    onView={() => navigate(`/app/patients/${encodeURIComponent(patient.patientId)}`)}
                    onEdit={() => openEdit(patient)}
                    onArchive={() => handleArchivePatient(patient.id)}
                    onRestore={() => handleRestorePatient(patient.id)}
                  /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {visiblePatients.length > 0 && (
          <div className="patients-pagination">
            <span>Showing <strong>{visiblePatients.length}</strong> of <strong>{visiblePatients.length}</strong> patients</span>
            <div className="pagination-controls">
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M15 18l-6-6 6-6"/></svg></button>
              <span>Page {page} of {Math.ceil(visiblePatients.length / pageSize) || 1}</span>
              <button type="button" aria-label="Next page" disabled={page >= Math.ceil(visiblePatients.length / pageSize)} onClick={() => setPage((value) => Math.min(Math.ceil(visiblePatients.length / pageSize), value + 1))}><svg width="15" height="15" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="2" d="M9 9l6 6-6 6"/></svg></button>
            </div>
          </div>
        )}
      </section>

      {modal && (
        <div className="patient-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="patient-modal" role="dialog" aria-modal="true" aria-labelledby="patient-modal-title">
            <div className="patient-modal-heading">
              <div><span className="modal-eyebrow">{modal.type === "create" ? "ADD NEW CUSTOMER" : "EDIT CUSTOMER"}</span>
                <h2 id="patient-modal-title">{modal.type === "create" ? "Add new patient" : "Edit patient"}</h2>
              </div>
              <button type="button" className="patient-modal-close" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button>
            </div>

            <form className="patient-form" onSubmit={submitForm}>
              {modal.loading && <p className="profile-loading">Loading patient details…</p>}
              {!modal.loading && <>
                <section className="patient-form-section">
                  <h3>Personal details</h3>
                  <label>Full name<input name="name" value={form.name} onChange={onFieldChange} required maxLength="120" autoFocus /></label>
                  <div className="patient-form-grid">
                    <label>Date of birth<input name="dateOfBirth" type="date" max={new Date().toISOString().split("T")[0]} value={form.dateOfBirth} onChange={onFieldChange} />{form.dateOfBirth && <small>Age: {calculateAge(form.dateOfBirth) ?? "—"}</small>}</label>
                    <label>Gender <span>(optional)</span><select name="gender" value={form.gender} onChange={onFieldChange}><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="non-binary">Non-binary</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
                  </div>
                  <div className="patient-form-grid">
                    <label>Phone<input name="phone" type="tel" value={form.phone} onChange={onFieldChange} required maxLength="25" /></label>
                    <label>WhatsApp number <span>(optional)</span><input name="whatsappNumber" type="tel" value={form.whatsappNumber} onChange={onFieldChange} maxLength="25" /></label>
                  </div>
                  <label className="patient-consent-option"><input name="whatsappConsent" type="checkbox" checked={form.whatsappConsent} onChange={onFieldChange} /><span>Patient has explicitly consented to appointment messages on WhatsApp.</span></label>
                  <label>Email<input name="email" type="email" value={form.email} onChange={onFieldChange} maxLength="254" /></label>
                  <label>Address <span>(optional)</span><textarea name="address" rows="2" maxLength="500" value={form.address} onChange={onFieldChange} /></label>
                </section>
                <section className="patient-form-section">
                  <h3>Emergency contact <span>(optional)</span></h3>
                  <div className="patient-form-grid">
                    <label>Contact name<input name="emergencyContactName" value={form.emergencyContactName} onChange={onFieldChange} maxLength="120" /></label>
                    <label>Contact number<input name="emergencyContactPhone" type="tel" value={form.emergencyContactPhone} onChange={onFieldChange} maxLength="25" /></label>
                  </div>
                  <label>Relationship<input name="emergencyContactRelationship" value={form.emergencyContactRelationship} onChange={onFieldChange} maxLength="60" placeholder="e.g. Parent, partner" /></label>
                </section>
                <section className="patient-form-section">
                  <h3>Medical information</h3>
                  <div className="patient-form-grid">
                    <label>Blood group <span>(optional)</span><input name="bloodGroup" value={form.bloodGroup} onChange={onFieldChange} /></label>
                    <label>Allergies <span>(optional)</span><input name="allergies" value={form.allergies} onChange={onFieldChange} /></label>
                  </div>
                  <label>Medical history <span>(optional)</span><textarea name="medicalHistory" rows="3" maxLength="1000" value={form.medicalHistory} onChange={onFieldChange} placeholder="General medical history" /></label>
                </section>
              </>}
              <div className="patient-modal-actions">
                <button type="button" className="patients-secondary-button" onClick={() => setModal(null)}>Cancel</button>
                <button type="submit" className="patients-primary-button" disabled={modal.loading}>Save</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}