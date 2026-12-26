import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  HeartHandshake,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import {
  createAppointmentRequest,
  getCachedPublicClinic,
  getPublicClinic,
} from "../../services/publicClinicService.js";
import { useToast } from "../../context/ToastContext.jsx";
import "./PatientSite.css";

const EMPTY_REQUEST = {
  name: "",
  phone: "",
  email: "",
  appointmentType: "consultation",
  preferredDate: "",
  preferredPeriod: "",
  contactConsent: true,
  whatsappOptIn: true,
};

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatAddress(address = {}) {
  return [address.street, address.city, address.state, address.pinCode].filter(Boolean).join(", ");
}

export default function PatientSite() {
  const toast = useToast();
  const cachedClinic = getCachedPublicClinic();
  const [clinic, setClinic] = useState(cachedClinic);
  const [clinicError, setClinicError] = useState("");
  const [form, setForm] = useState(EMPTY_REQUEST);
  const [submitting, setSubmitting] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [requestResult, setRequestResult] = useState("");

  useEffect(() => {
    let active = true;
    if (cachedClinic?.name) {
      document.title = `${cachedClinic.name} | Patient care`;
    }
    getPublicClinic()
      .then((result) => {
        if (active) {
          setClinic(result);
          setClinicError("");
          document.title = `${result.name} | Patient care`;
        }
      })
      .catch((error) => {
        if (active) setClinicError(error.message);
      });
    return () => { active = false; };
  }, []);

  function updateForm(event) {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  }

  async function submitRequest(event) {
    event.preventDefault();
    setSubmitting(true);
    setRequestError("");
    setRequestResult("");
    try {
      const result = await createAppointmentRequest(form);
      setRequestResult(`${result.message} Reference: ${result.requestCode}`);
      toast.success(`${result.message} Reference: ${result.requestCode}`);
      setForm(EMPTY_REQUEST);
    } catch (error) {
      setRequestError(error.message);
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  const address = formatAddress(clinic?.address);
  const phoneLink = clinic?.phone ? clinic.phone.replace(/[^\d+]/g, "") : "";

  return (
    <main className="patient-site">
      <header className="patient-site-header">
        <a className="patient-site-brand" href="#home" aria-label="VED Clinic home">
          <span className="patient-site-logo">VED</span>
          <span><strong>{clinic?.name || "VED Clinic"}</strong><small>CARE, WITH YOU IN MIND</small></span>
        </a>
        <nav className="patient-site-nav" aria-label="Main navigation">
          <a href="#care">Our approach</a>
          <a href="#services">Appointments</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="patient-site-header-cta" href="#request-appointment">Request an appointment <ArrowRight size={15} /></a>
      </header>

      {clinicError && <div className="patient-site-notice" role="status">{clinicError}</div>}

      <section className="patient-site-hero" id="home">
        <div className="patient-site-hero-copy">
          <span className="patient-site-eyebrow"><span /> WELCOME TO {clinic?.name?.toUpperCase() || "VED CLINIC"}</span>
          <h1>Care that makes room for <em>you.</em></h1>
          <p>From your first appointment to the follow-up, we make it easier to stay connected with your care team.</p>
          <div className="patient-site-hero-actions">
            <a className="patient-site-primary-button" href="#request-appointment">Request an appointment <ArrowRight size={16} /></a>
            <a className="patient-site-text-link" href="#care">Get to know us <span>↓</span></a>
          </div>
          <div className="patient-site-hero-points">
            <span><Check size={14} /> A simple way to request a visit</span>
            <span><Check size={14} /> The clinic confirms your time</span>
          </div>
        </div>
        <div className="patient-site-hero-art" aria-label="Appointment request illustration">
          <div className="patient-site-art-orbit patient-site-art-orbit-one" />
          <div className="patient-site-art-orbit patient-site-art-orbit-two" />
          <div className="patient-site-appointment-card">
            <div className="patient-site-appointment-card-top">
              <span className="patient-site-art-icon"><CalendarDays size={20} /></span>
              <span className="patient-site-art-status"><span /> REQUEST A VISIT</span>
            </div>
            <strong>Your next step, made simple.</strong>
            <p>Choose a preferred date and the clinic team will get in touch to confirm.</p>
            <div className="patient-site-art-steps">
              <span className="complete"><Check size={12} /></span><i />
              <span>2</span><i />
              <span>3</span>
            </div>
            <div className="patient-site-art-labels"><small>Request</small><small>Confirm</small><small>Visit</small></div>
          </div>
          <span className="patient-site-art-decoration patient-site-art-decoration-one"><HeartHandshake size={22} /></span>
          <span className="patient-site-art-decoration patient-site-art-decoration-two"><ShieldCheck size={20} /></span>
        </div>
      </section>

      <section className="patient-site-trust-strip" aria-label="Patient care values">
        <span><HeartHandshake size={18} /> Thoughtful, patient-first care</span>
        <span><CalendarDays size={18} /> Appointments made clearer</span>
        <span><ShieldCheck size={18} /> Your information handled with care</span>
      </section>

      <section className="patient-site-section patient-site-care" id="care">
        <div className="patient-site-section-intro">
          <span className="patient-site-eyebrow">A BETTER CARE EXPERIENCE</span>
          <h2>Support at every step of your visit.</h2>
          <p>Good care is more than one appointment. We help make each step—from planning your visit to following up—feel straightforward.</p>
        </div>
        <div className="patient-site-care-grid">
          <article className="patient-site-care-card">
            <span className="patient-site-care-icon"><CalendarDays size={20} /></span>
            <span className="patient-site-card-number">01</span>
            <h3>Plan your visit</h3>
            <p>Send an appointment request at a time that works for you. Our team will confirm the details with you.</p>
          </article>
          <article className="patient-site-care-card">
            <span className="patient-site-care-icon"><Stethoscope size={20} /></span>
            <span className="patient-site-card-number">02</span>
            <h3>Meet your care team</h3>
            <p>Get the time you need to discuss your concerns during your consultation.</p>
          </article>
          <article className="patient-site-care-card">
            <span className="patient-site-care-icon"><HeartHandshake size={20} /></span>
            <span className="patient-site-card-number">03</span>
            <h3>Stay connected</h3>
            <p>Follow-up visits help you keep in touch with the clinic after your appointment.</p>
          </article>
        </div>
      </section>

      <section className="patient-site-visit-band" id="services">
        <div>
          <span className="patient-site-eyebrow">VISIT OPTIONS</span>
          <h2>Start with the visit you need.</h2>
          <p>Choose an appointment type when you send your request. The clinic team will contact you to confirm availability.</p>
        </div>
        <div className="patient-site-visit-options">
          <span><Check size={15} /> Consultation</span>
          <span><Check size={15} /> Follow-up</span>
          <span><Check size={15} /> Check-up</span>
          <a href="#request-appointment">Request a visit <ArrowRight size={15} /></a>
        </div>
      </section>

      <section className="patient-site-section patient-site-booking" id="request-appointment">
        <div className="patient-site-booking-copy">
          <span className="patient-site-eyebrow">WE’RE HERE TO HELP</span>
          <h2>Request an appointment.</h2>
          <p>Share your WhatsApp number and preferred visit time. VED Clinic can send appointment updates to the number you provide.</p>
          <div className="patient-site-booking-note"><Clock3 size={17} /><span><strong>Not a confirmed booking</strong><small>Your appointment is confirmed only after the clinic contacts you.</small></span></div>
          <p className="patient-site-privacy-note">Please don’t include medical or sensitive health information in this form.</p>
        </div>
        <form className="patient-site-form" onSubmit={submitRequest}>
          <div className="patient-site-form-heading"><span>APPOINTMENT REQUEST</span><strong>Tell us how to reach you</strong></div>
          <div className="patient-site-form-grid">
            <label>Your name<input name="name" autoComplete="name" maxLength="120" required value={form.name} onChange={updateForm} placeholder="Full name" /></label>
            <label>WhatsApp number<input name="phone" type="tel" autoComplete="tel" maxLength="25" required value={form.phone} onChange={updateForm} placeholder="Include country code if outside India" /></label>
            <label className="patient-site-field-wide">Email <span>(optional)</span><input name="email" type="email" autoComplete="email" maxLength="254" value={form.email} onChange={updateForm} placeholder="you@example.com" /></label>
            <label>Visit type<select name="appointmentType" value={form.appointmentType} onChange={updateForm}><option value="consultation">Consultation</option><option value="follow-up">Follow-up</option><option value="check-up">Check-up</option><option value="procedure">Procedure</option><option value="telehealth">Telehealth</option></select></label>
            <label>Preferred date<input name="preferredDate" type="date" min={localDate(new Date())} value={form.preferredDate} onChange={updateForm} /></label>
            <label className="patient-site-field-wide">Preferred time <span>(optional)</span><select name="preferredPeriod" value={form.preferredPeriod} onChange={updateForm}><option value="">No preference</option><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="evening">Evening</option></select></label>
          </div>
          {requestError && <p className="patient-site-form-message error" role="alert">{requestError}</p>}
          {requestResult && <p className="patient-site-form-message success" role="status">{requestResult}</p>}
          <label className="patient-site-consent">
            <input
              name="whatsappOptIn"
              type="checkbox"
              checked={form.whatsappOptIn}
              onChange={updateForm}
            />
            <span>I agree to receive appointment updates on WhatsApp.</span>
          </label>
          <button className="patient-site-primary-button patient-site-submit" type="submit" disabled={submitting}>{submitting ? "Sending request…" : "Send appointment request"} <ArrowRight size={16} /></button>
        </form>
      </section>

      <section className="patient-site-contact" id="contact">
        <div className="patient-site-contact-heading"><span className="patient-site-eyebrow">GET IN TOUCH</span><h2>We’re here when you need us.</h2></div>
        <div className="patient-site-contact-details">
          {clinic?.phone && <a href={`tel:${phoneLink}`}><Phone size={17} /><span><small>CALL THE CLINIC</small><strong>{clinic.phone}</strong></span></a>}
          {clinic?.email && <a href={`mailto:${clinic.email}`}><Mail size={17} /><span><small>EMAIL</small><strong>{clinic.email}</strong></span></a>}
          {address && <div><MapPin size={17} /><span><small>VISIT US</small><strong>{address}</strong></span></div>}
          {clinic?.workingHours && <div><Clock3 size={17} /><span><small>CLINIC HOURS</small><strong>{clinic.workingHours}</strong></span></div>}
          {!clinic && !clinicError && <span className="patient-site-contact-loading">Loading clinic contact details…</span>}
          {clinicError && <span className="patient-site-contact-loading">Clinic contact details couldn’t be loaded. Please try again later.</span>}
        </div>
      </section>

      <footer className="patient-site-footer">
        <a className="patient-site-brand" href="#home"><span className="patient-site-logo">VED</span><span><strong>{clinic?.name || "VED Clinic"}</strong><small>CARE, WITH YOU IN MIND</small></span></a>
        <span>© {new Date().getFullYear()} {clinic?.name || "VED Clinic"}. All rights reserved.</span>
      </footer>
    </main>
  );
}
