import { useState } from "react";
import { setupClinic } from "../../services/dashboardService.js";
import { useToast } from "../../context/ToastContext.jsx";

const INITIAL_FORM = {
  clinicName: "",
  clinicPhone: "",
  clinicEmail: "",
  address: { street: "", city: "", state: "", pinCode: "" },
  currency: "INR",
  timezone: "Asia/Kolkata",
};

export default function ClinicSetup({ onComplete }) {
  const toast = useToast();
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function updateAddress(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, address: { ...current.address, [name]: value } }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await setupClinic(form);
      await onComplete();
      toast.success("Clinic setup completed.");
    } catch (requestError) {
      const message = requestError.status === 404
        ? "Clinic setup is not available in the running backend yet. Restart the backend, then try again."
        : requestError.message;
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-section">
      <h2>Set up your clinic</h2>
      <p>Enter your clinic details to initialize the workspace and load the dashboard.</p>
      <form className="consultation-form" onSubmit={submit}>
        <label>Clinic name<input required maxLength="120" value={form.clinicName} onChange={(event) => setForm((current) => ({ ...current, clinicName: event.target.value }))} /></label>
        <div className="form-grid">
          <label>Phone<input required type="tel" maxLength="25" value={form.clinicPhone} onChange={(event) => setForm((current) => ({ ...current, clinicPhone: event.target.value }))} /></label>
          <label>Email<input required type="email" maxLength="254" value={form.clinicEmail} onChange={(event) => setForm((current) => ({ ...current, clinicEmail: event.target.value }))} /></label>
        </div>
        <div className="form-grid">
          <label>Street address<input required name="street" maxLength="180" value={form.address.street} onChange={updateAddress} /></label>
          <label>City<input required name="city" maxLength="100" value={form.address.city} onChange={updateAddress} /></label>
          <label>State<input required name="state" maxLength="100" value={form.address.state} onChange={updateAddress} /></label>
          <label>PIN code<input required name="pinCode" maxLength="10" value={form.address.pinCode} onChange={updateAddress} /></label>
        </div>
        <div className="form-grid">
          <label>Currency<select value={form.currency} onChange={(event) => setForm((current) => ({ ...current, currency: event.target.value }))}>
            {["INR", "USD", "GBP", "EUR", "AED"].map((currency) => <option key={currency} value={currency}>{currency}</option>)}
          </select></label>
          <label>Timezone<input required maxLength="64" value={form.timezone} onChange={(event) => setForm((current) => ({ ...current, timezone: event.target.value }))} /></label>
        </div>
        {error && <p className="dashboard-error" role="alert">{error}</p>}
        <button type="submit" className="patients-primary-button" disabled={saving}>{saving ? "Setting up…" : "Set up clinic"}</button>
      </form>
    </section>
  );
}
