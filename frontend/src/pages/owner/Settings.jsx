import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock3,
  X,
  Save,
  Volume2,
} from "lucide-react";
import { getClinicSettings, saveClinicSettings } from "../../services/clinicSettingsService.js";
import { getWhatsAppOverview } from "../../services/whatsappService.js";
import { useAppointmentNotifications } from "../../context/AppointmentNotificationsContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";

const EMPTY = {
  clinicName: "",
  clinicPhone: "",
  clinicEmail: "",
  currency: "INR",
  timezone: "Asia/Kolkata",
  whatsappNumber: "",
  workingHours: "",
  appointmentDuration: 30,
  defaultConsultationFee: 0,
  invoicePrefix: "INV",
  reminderDefaultHours: 24,
  reminderAdditionalHours: 2,
  reminder24hTemplate: "",
  reminder2hTemplate: "",
  greetingTemplate: "",
  followUpTemplate: "",
  reminderTemplateLanguage: "en",
  prescriptionTemplate: "",
  invoiceTemplate: "",
  alertOnReminderFailure: true,
  dailySummaryEnabled: true,
  soundAlertsEnabled: false,
  automationsPaused: false,
  address: { street: "", city: "", state: "", pinCode: "" },
};

const TIMEZONES = ["Asia/Kolkata", "UTC", "America/New_York"];

function Toggle({ checked, label, onChange }) {
  return (
    <button
      type="button"
      className={`settings-toggle${checked ? " checked" : ""}`}
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={onChange}
    >
      <span />
    </button>
  );
}

export default function Settings() {
  const { setSoundPreference, soundError, testSound } = useAppointmentNotifications();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getClinicSettings()
      .then((settings) => {
        if (active) {
          setForm((current) => ({
            ...current,
            ...settings,
            address: { ...current.address, ...(settings.address || {}) },
          }));
          setSoundPreference(Boolean(settings.soundAlertsEnabled));
        }
      })
      .catch((requestError) => {
        if (active) setLoadError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    getWhatsAppOverview()
      .then((overview) => {
        if (active) setAccount(overview.account);
      })
      .catch((requestError) => {
        if (active) setConnectionError(requestError.message);
      });

    return () => { active = false; };
  }, [setSoundPreference]);

  function updateAddress(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, address: { ...current.address, [name]: value } }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setLoadError("");
    try {
      const settings = await saveClinicSettings({
        ...form,
        appointmentDuration: Number(form.appointmentDuration),
        defaultConsultationFee: Number(form.defaultConsultationFee),
        reminderDefaultHours: Number(form.reminderDefaultHours),
        reminderAdditionalHours: Number(form.reminderAdditionalHours),
      });
      setForm((current) => ({
        ...current,
        ...settings,
        address: { ...current.address, ...(settings.address || {}) },
      }));
      setSoundPreference(Boolean(settings.soundAlertsEnabled));
      toast.success("Workspace settings saved.");
    } catch (requestError) {
      setLoadError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleSoundAlerts() {
    const enabled = !form.soundAlertsEnabled;
    setForm((current) => ({ ...current, soundAlertsEnabled: enabled }));
    setSoundPreference(enabled);
    if (enabled && !(await testSound())) {
      toast.error("Sound alerts are enabled, but the notification sound could not play.");
      return;
    }
    toast.success(enabled ? "Sound alerts enabled." : "Sound alerts disabled.");
  }

  async function handleTestSound() {
    if (await testSound()) toast.success("Notification sound played.");
    else toast.error("The notification sound could not play.");
  }

  async function verifyConnection() {
    setCheckingConnection(true);
    setConnectionError("");
    try {
      const overview = await getWhatsAppOverview();
      setAccount(overview.account);
      if (overview.account?.connected) {
        toast.success("WhatsApp Cloud API connection verified.");
      } else {
        const message = "No active WhatsApp Cloud API connection was found. Connect an account from WhatsApp.";
        setConnectionError(message);
        toast.error(message);
      }
    } catch (requestError) {
      setConnectionError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setCheckingConnection(false);
    }
  }

  async function toggleAutomations() {
    setSaving(true);
    setLoadError("");
    try {
      const automationsPaused = !form.automationsPaused;
      const settings = await saveClinicSettings({ automationsPaused });
      setForm((current) => ({ ...current, ...settings }));
      toast.success(automationsPaused ? "Automations paused." : "Automations resumed.");
    } catch (requestError) {
      setLoadError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const clinicName = form.clinicName || "Clinic workspace";
  const timezoneOptions = [...new Set([...TIMEZONES, form.timezone].filter(Boolean))];

  return (
    <>
      <main className="settings-content">
          <form className="settings-form" onSubmit={submit}>
            <section className="settings-page-heading">
              <div>
                <h1>Workspace Settings</h1>
                <p>Manage {clinicName} profile, WhatsApp Cloud API credentials, and admin alerts.</p>
              </div>
              <button type="submit" className="settings-primary-button" disabled={saving || loading}>
                <Save size={17} />{saving ? "Saving..." : "Save Changes"}
              </button>
            </section>

            {loadError && <div className="settings-alert" role="alert"><AlertTriangle size={17} /><span>{loadError}</span><button type="button" aria-label="Dismiss error" onClick={() => setLoadError("")}><X size={15} /></button></div>}
            {loading ? <SettingsLoadingSkeleton /> : loadError && !form.clinicName ? (
              <section className="settings-card"><p>Settings could not be loaded. Resolve the backend error and reload this page.</p></section>
            ) : (
              <>
                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div><h2>Clinic Profile</h2><p>Shown in WhatsApp business headers and appointment confirmations.</p></div>
                  </div>
                  <div className="settings-grid">
                    <label className="settings-field"><span>Workspace Name</span><input type="text" maxLength="120" value={form.clinicName} onChange={(event) => setForm((current) => ({ ...current, clinicName: event.target.value }))} /></label>
                    <label className="settings-field"><span>Support Phone</span><input type="tel" maxLength="25" value={form.clinicPhone} onChange={(event) => setForm((current) => ({ ...current, clinicPhone: event.target.value }))} /></label>
                    <label className="settings-field"><span>Primary Admin</span><input type="email" value={form.clinicEmail || "Not configured"} disabled /></label>
                    <label className="settings-field"><span>Default Timezone</span><span className="settings-select-wrap"><select value={form.timezone || "Asia/Kolkata"} onChange={(event) => setForm((current) => ({ ...current, timezone: event.target.value }))}>{timezoneOptions.map((timezone) => <option value={timezone} key={timezone}>{timezone}</option>)}</select><ChevronDown size={16} /></span></label>
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading settings-card-heading-row">
                    <div><h2>WhatsApp Cloud API</h2><p>Meta Business integration for automated template dispatch.</p></div>
                    <span className={`settings-connection-badge${account?.connected ? " connected" : ""}`}><i />{account?.connected ? "Connected" : "Not connected"}</span>
                  </div>
                  <div className="settings-grid">
                    <label className="settings-field"><span>Phone Number ID</span><input className="settings-mono" value={account?.phoneNumberId || "Not connected"} readOnly /></label>
                    <label className="settings-field"><span>WhatsApp Business Account ID</span><input className="settings-mono" value={account?.businessAccountId || "Not connected"} readOnly /></label>
                  </div>
                  {connectionError && <p className="settings-inline-error" role="alert">{connectionError}</p>}
                  {account?.connectionWarning && <p className="settings-inline-warning" role="status">{account.connectionWarning}</p>}
                  <div className="settings-card-actions">
                    <button type="button" className="settings-secondary-button" onClick={verifyConnection} disabled={checkingConnection}>
                      {checkingConnection ? <Clock3 size={15} className="settings-spin" /> : <Check size={15} />}
                      {checkingConnection ? "Verifying..." : "Verify Connection"}
                    </button>
                  </div>
                </section>

                <section className="settings-card settings-notifications-card">
                  <div className="settings-card-heading"><div><h2>Admin Notifications</h2><p>Control how your operations team receives delivery alerts.</p></div></div>
                  <div className="settings-switch-row">
                    <div><strong>Alert on failed reminder delivery</strong><p>Notify admin immediately when a WhatsApp message fails.</p></div>
                    <Toggle label="Alert on failed reminder delivery" checked={Boolean(form.alertOnReminderFailure)} onChange={() => setForm((current) => ({ ...current, alertOnReminderFailure: !current.alertOnReminderFailure }))} />
                  </div>
                  <div className="settings-switch-row">
                    <div><strong>Daily summary report</strong><p>Send an 08:00 PM clinic digest of appointments and delivery rates.</p></div>
                    <Toggle label="Daily summary report" checked={Boolean(form.dailySummaryEnabled)} onChange={() => setForm((current) => ({ ...current, dailySummaryEnabled: !current.dailySummaryEnabled }))} />
                  </div>
                  <div className="settings-switch-row">
                    <div><strong>Sound alert for new appointment requests</strong><p>Play a chime when a patient submits a website request. Save Changes to keep this preference.</p></div>
                    <div className="settings-notification-controls">
                      <button type="button" className="settings-test-sound-button" onClick={() => void handleTestSound()} aria-label="Test notification sound"><Volume2 size={14} /> Test sound</button>
                      <Toggle label="Sound alert for new appointment requests" checked={Boolean(form.soundAlertsEnabled)} onChange={toggleSoundAlerts} />
                    </div>
                  </div>
                  {soundError && <p className="settings-inline-error" role="alert">{soundError}</p>}
                </section>

                <section className="settings-danger-card">
                  <div><h2>{form.automationsPaused ? "Automations Paused" : "Pause All Automations"}</h2><p>{form.automationsPaused ? "Scheduled WhatsApp reminder dispatches are currently paused." : `Immediately halt scheduled WhatsApp reminder dispatches across ${clinicName}.`}</p></div>
                  <button type="button" className={form.automationsPaused ? "resume" : ""} onClick={toggleAutomations} disabled={saving}>{saving ? "Saving..." : form.automationsPaused ? "Resume All" : "Pause All"}</button>
                </section>

                <details className="settings-advanced">
                  <summary>Appointment, billing, and reminder defaults <ChevronDown size={16} /></summary>
                  <div className="settings-advanced-content">
                    <div className="settings-grid">
                      <label className="settings-field"><span>Clinic email</span><input type="email" maxLength="254" value={form.clinicEmail} onChange={(event) => setForm((current) => ({ ...current, clinicEmail: event.target.value }))} /></label>
                      <label className="settings-field"><span>Street address</span><input name="street" value={form.address.street || ""} onChange={updateAddress} /></label>
                      <label className="settings-field"><span>City</span><input name="city" value={form.address.city || ""} onChange={updateAddress} /></label>
                      <label className="settings-field"><span>State</span><input name="state" value={form.address.state || ""} onChange={updateAddress} /></label>
                      <label className="settings-field"><span>PIN code</span><input name="pinCode" value={form.address.pinCode || ""} onChange={updateAddress} /></label>
                      <label className="settings-field"><span>Currency</span><select value={form.currency || "INR"} onChange={(event) => setForm((current) => ({ ...current, currency: event.target.value }))}><option value="INR">INR</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option><option value="AED">AED</option></select></label>
                      <label className="settings-field"><span>Working hours</span><input value={form.workingHours || ""} onChange={(event) => setForm((current) => ({ ...current, workingHours: event.target.value }))} placeholder="09:00 - 17:00" /></label>
                      <label className="settings-field"><span>Appointment duration (minutes)</span><input type="number" min="5" max="240" value={form.appointmentDuration ?? 30} onChange={(event) => setForm((current) => ({ ...current, appointmentDuration: event.target.value }))} /></label>
                      <label className="settings-field"><span>Default consultation fee</span><input type="number" min="0" step="0.01" value={form.defaultConsultationFee ?? 0} onChange={(event) => setForm((current) => ({ ...current, defaultConsultationFee: event.target.value }))} /></label>
                      <label className="settings-field"><span>Invoice prefix</span><input maxLength="12" value={form.invoicePrefix || "INV"} onChange={(event) => setForm((current) => ({ ...current, invoicePrefix: event.target.value }))} /></label>
                      <label className="settings-field"><span>Primary reminder (hours before)</span><input type="number" min="1" max="168" value={form.reminderDefaultHours ?? 24} onChange={(event) => setForm((current) => ({ ...current, reminderDefaultHours: event.target.value }))} /></label>
                      <label className="settings-field"><span>Additional reminder (hours before)</span><input type="number" min="0" max="168" value={form.reminderAdditionalHours ?? 2} onChange={(event) => setForm((current) => ({ ...current, reminderAdditionalHours: event.target.value }))} /></label>
                      <label className="settings-field"><span>24-hour approved template</span><input maxLength="120" value={form.reminder24hTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, reminder24hTemplate: event.target.value }))} /></label>
                      <label className="settings-field"><span>2-hour approved template</span><input maxLength="120" value={form.reminder2hTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, reminder2hTemplate: event.target.value }))} /></label>
                      <label className="settings-field"><span>Greeting approved template</span><input maxLength="120" value={form.greetingTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, greetingTemplate: event.target.value }))} placeholder="ved_clinic_greeting" /></label>
                      <label className="settings-field"><span>Follow-up approved template</span><input maxLength="120" value={form.followUpTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, followUpTemplate: event.target.value }))} placeholder="doctor_follow_up_reminder" /></label>
                      <label className="settings-field"><span>Template language</span><input maxLength="20" value={form.reminderTemplateLanguage || "en"} onChange={(event) => setForm((current) => ({ ...current, reminderTemplateLanguage: event.target.value }))} /></label>
                      <label className="settings-field settings-field-wide"><span>Prescription template</span><textarea rows="3" maxLength="5000" value={form.prescriptionTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, prescriptionTemplate: event.target.value }))} /></label>
                      <label className="settings-field settings-field-wide"><span>Invoice template</span><textarea rows="3" maxLength="5000" value={form.invoiceTemplate || ""} onChange={(event) => setForm((current) => ({ ...current, invoiceTemplate: event.target.value }))} /></label>
                    </div>
                  </div>
                </details>
              </>
            )}
          </form>
        </main>

    </>
  );
}

function SettingsLoadingSkeleton() {
  return (
    <div className="settings-loading-skeleton" role="status" aria-label="Loading workspace settings">
      <section className="settings-card" aria-hidden="true">
        <div className="settings-card-heading">
          <div><span className="app-skeleton-block settings-skeleton-title" /><span className="app-skeleton-block settings-skeleton-description" /></div>
        </div>
        <div className="settings-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="settings-skeleton-field" key={index}>
              <span className="app-skeleton-block settings-skeleton-label" />
              <span className="app-skeleton-block settings-skeleton-input" />
            </div>
          ))}
        </div>
      </section>
      <section className="settings-card" aria-hidden="true">
        <div className="settings-card-heading">
          <div><span className="app-skeleton-block settings-skeleton-title" /><span className="app-skeleton-block settings-skeleton-description" /></div>
          <span className="app-skeleton-block settings-skeleton-badge" />
        </div>
        <div className="settings-grid">
          {Array.from({ length: 2 }, (_, index) => (
            <div className="settings-skeleton-field" key={index}>
              <span className="app-skeleton-block settings-skeleton-label" />
              <span className="app-skeleton-block settings-skeleton-input" />
            </div>
          ))}
        </div>
        <span className="app-skeleton-block settings-skeleton-button" />
      </section>
      <section className="settings-card settings-notifications-card" aria-hidden="true">
        <div className="settings-card-heading">
          <div><span className="app-skeleton-block settings-skeleton-title" /><span className="app-skeleton-block settings-skeleton-description" /></div>
        </div>
        {Array.from({ length: 3 }, (_, index) => (
          <div className="settings-skeleton-switch-row" key={index}>
            <div><span className="app-skeleton-block settings-skeleton-switch-title" /><span className="app-skeleton-block settings-skeleton-description" /></div>
            <span className="app-skeleton-block settings-skeleton-toggle" />
          </div>
        ))}
      </section>
      <section className="settings-danger-card" aria-hidden="true">
        <span className="app-skeleton-block settings-skeleton-title" />
        <span className="app-skeleton-block settings-skeleton-button" />
      </section>
    </div>
  );
}
