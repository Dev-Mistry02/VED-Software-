import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, FileText } from "lucide-react";
import { getPatient } from "../../services/patientsService.js";
import { listAppointmentRequests, listAppointments } from "../../services/appointmentsService.js";
import { listConsultations } from "../../services/consultationService.js";
import { listPrescriptions } from "../../services/prescriptionService.js";
import { listInvoices } from "../../services/clinicBillingService.js";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";
import "./ClinicPatientProfile.css";

const TABS = ["Overview", "Appointments", "Medical records", "Prescriptions", "Billing"];

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

export default function ClinicPatientProfile() {
  const { patientId } = useParams();
  const [patient, setPatient] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [appointmentRequests, setAppointmentRequests] = useState([]);
  const [consultations, setConsultations] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [tab, setTab] = useState("Overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      getPatient(patientId),
      listAppointments({ patientId }),
      listAppointmentRequests({ patientId, status: "all" }),
      listConsultations({ patientId }),
      listPrescriptions({ patientId }),
      listInvoices({ patientId }),
    ]).then(([patientResult, appointmentResult, requestResult, consultationResult, prescriptionResult, invoiceResult]) => {
      if (!active) return;
      setPatient(patientResult.patient);
      setAppointments(appointmentResult.appointments || []);
      setAppointmentRequests(requestResult.requests || []);
      setConsultations(consultationResult.consultations || []);
      setPrescriptions(prescriptionResult || []);
      setInvoices(invoiceResult || []);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [patientId]);

  const appointmentHistory = [
    ...appointments.map((item) => ({
      ...item,
      historyType: "appointment",
      historyDate: item.appointmentDate,
    })),
    ...appointmentRequests.map((item) => ({
      ...item,
      historyType: "request",
      historyDate: item.preferredDate || item.createdAt,
    })),
  ].sort((a, b) => new Date(b.historyDate || 0) - new Date(a.historyDate || 0));

  if (loading) return <main className="dashboard-content" role="status" aria-label="Loading patient profile"><header className="dashboard-heading"><div><span className="app-skeleton-block app-skeleton-line" style={{ width: 160 }} /><span className="app-skeleton-block app-skeleton-line" style={{ width: 260, height: 28, marginTop: 12 }} /><span className="app-skeleton-block app-skeleton-line" style={{ width: 220, marginTop: 12 }} /></div></header><section className="dashboard-section"><SkeletonRows rows={5} /></section></main>;
  if (error || !patient) return <main className="dashboard-content"><div className="dashboard-error" role="alert">{error || "Patient profile not found."}</div><Link to="/app/patients">Return to patients</Link></main>;

  return (
    <main className="dashboard-content">
      <header className="dashboard-heading">
        <div><Link to="/app/patients"><ArrowLeft size={15} /> Patients</Link><div className="dashboard-date">PATIENT PROFILE · {patient.patientId}</div><h1>{patient.name}</h1><p>{patient.phone} · Registered {dateLabel(patient.registrationDate || patient.createdAt)}</p></div>
        <Link className="patients-primary-button" to="/app/appointments"><CalendarDays size={15} /> Book appointment</Link>
      </header>
      <nav className="patient-profile-tabs" aria-label="Patient record sections">
        {TABS.map((item) => <button type="button" className={tab === item ? "active" : ""} key={item} onClick={() => setTab(item)}>{item}</button>)}
      </nav>
      {tab === "Overview" && (
        <div className="dashboard-section patient-profile-details">
          <h2>Patient information</h2>
          <dl>
            <div className="patient-detail"><dt>Date of birth</dt><dd>{dateLabel(patient.dateOfBirth)}</dd></div>
            <div className="patient-detail"><dt>Gender</dt><dd>{patient.gender || "—"}</dd></div>
            <div className="patient-detail"><dt>WhatsApp</dt><dd>{patient.whatsappNumber || "—"}</dd></div>
            <div className="patient-detail"><dt>Email</dt><dd>{patient.email || "—"}</dd></div>
            <div className="patient-detail"><dt>Address</dt><dd>{patient.address || "—"}</dd></div>
            <div className="patient-detail"><dt>Emergency contact</dt><dd>{patient.emergencyContact?.name || "—"} {patient.emergencyContact?.phone || ""}</dd></div>
            <div className="patient-detail"><dt>Blood group</dt><dd>{patient.bloodGroup || "—"}</dd></div>
            <div className="patient-detail"><dt>Allergies</dt><dd>{patient.allergies || "—"}</dd></div>
            <div className="patient-detail"><dt>Medical history</dt><dd>{patient.medicalHistory || "—"}</dd></div>
          </dl>
        </div>
      )}
      {tab === "Appointments" && <RecordList rows={appointmentHistory} empty="No appointment history." render={(item) => item.historyType === "request"
        ? <><strong>{item.preferredDate ? dateLabel(item.preferredDate) : `Request received ${dateLabel(item.createdAt)}`}</strong><span>Website request · {item.appointmentType.replaceAll("-", " ")} · {item.status}</span><small>{item.preferredPeriod ? `Preferred ${item.preferredPeriod}` : "No preferred time"} · {item.requestCode}</small></>
        : <><strong>{dateLabel(item.appointmentDate)} · {item.startTime}–{item.endTime}</strong><span>{item.doctorName} · {item.status}</span><small>{item.reasonForVisit || item.appointmentId}</small></>} />}
      {tab === "Medical records" && <RecordList rows={consultations} empty="No consultation records." render={(item) => <><strong>{dateLabel(item.consultationDate)} · {item.doctorName}</strong><span>Diagnosis: {item.diagnosis || "Not recorded"}</span><small>{item.treatmentPlan || item.symptoms || "No clinical notes"}</small></>} />}
      {tab === "Prescriptions" && <RecordList rows={prescriptions} empty="No prescriptions." render={(item) => <><strong>{item.medicineName}</strong><span>{item.dosage} · {item.frequency} · {item.duration}</span><small>{dateLabel(item.consultationDate)} · {item.instructions || "No additional instructions"}</small></>} />}
      {tab === "Billing" && <RecordList rows={invoices} empty="No invoices." render={(item) => <><strong>{item.invoiceId} · {item.status}</strong><span>Total ₹{item.totalAmount} · Paid ₹{item.paidAmount}</span><small>Balance ₹{item.balance}</small></>} />}
    </main>
  );
}

function RecordList({ rows, empty, render }) {
  return (
    <section className="dashboard-section patient-record-list">
      {rows.length ? <div className="recent-patients-list">{rows.map((row) => <article className="recent-patient-item" key={row.id}><FileText size={16} /><div>{render(row)}</div></article>)}</div> : <p className="small-empty">{empty}</p>}
    </section>
  );
}
