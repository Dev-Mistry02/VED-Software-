import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpRight, BadgeCheck, BarChart3, CalendarDays, Check, CheckCheck,
  ChevronLeft, ChevronRight, CircleAlert, Clock3, Eye, FileText, Link2,
  LoaderCircle, LockKeyhole, MessageCircle, RefreshCw, Search, Send,
  Settings2, ShieldCheck, Smartphone, Users, X,
} from "lucide-react";
import {
  completeWhatsAppConnection, disconnectWhatsApp, getWhatsAppConnectionOptions,
  getWhatsAppOverview, listWhatsAppConsent, listWhatsAppMessages, listWhatsAppTemplates,
  listEligibleAppointmentReminders, listWhatsAppReminders, retryWhatsAppMessage,
  sendAppointmentReminder, sendWhatsAppTest, startWhatsAppConnection, updateWhatsAppConsent,
} from "../../services/whatsappService.js";
import { useLocation, useSearchParams } from "react-router-dom";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonChart, SkeletonRows } from "../../components/common/Skeletons.jsx";
import { getClinicSettings, saveClinicSettings } from "../../services/clinicSettingsService.js";
import "./WhatsAppManagement.css";

const TABS = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "templates", label: "Templates", icon: FileText },
  { id: "history", label: "Message History", icon: MessageCircle },
  { id: "reminders", label: "Appointment Reminders", icon: CalendarDays },
  { id: "failed", label: "Failed Messages", icon: CircleAlert },
  { id: "settings", label: "Settings", icon: Settings2 },
];

function formatDate(value, withTime = true) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", {
    day: "numeric", month: "short", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

function formatPhone(value = "") {
  const digits = value.replace(/\D/g, "");
  return digits.length > 4 ? `•••• ••• ${digits.slice(-4)}` : value || "—";
}

function Notice({ message, error, onClose }) {
  if (!message) return null;
  return (
    <div className={`wa-notice${error ? " error" : ""}`} role={error ? "alert" : "status"}>
      {error ? <CircleAlert size={15} /> : <BadgeCheck size={15} />}
      <span>{message}</span>
      <button type="button" aria-label="Dismiss" onClick={onClose}><X size={14} /></button>
    </div>
  );
}

function StatusBadge({ status }) {
  const Icon = status === "read" ? CheckCheck : status === "delivered" ? CheckCheck
    : status === "sent" ? Check : status === "queued" ? Clock3 : CircleAlert;
  return <span className={`wa-status ${status}`}><Icon size={12} />{status}</span>;
}

function MetricCard({ icon: Icon, label, value, tone = "", detail }) {
  return (
    <article className="wa-metric-card">
      <span className={`wa-metric-icon ${tone}`}><Icon size={17} /></span>
      <span className="wa-metric-copy"><small>{label}</small><strong>{value}</strong>{detail && <small className="wa-metric-detail">{detail}</small>}</span>
    </article>
  );
}

function EmptyState({ icon: Icon = MessageCircle, title, detail, action }) {
  return (
    <div className="wa-empty-state">
      <span><Icon size={20} /></span><strong>{title}</strong><p>{detail}</p>{action}
    </div>
  );
}

function TemplatePreview({ template }) {
  return (
    <div className="wa-template-preview">
      <div className="wa-preview-brand"><span>C</span><strong>Clinic</strong><small>WhatsApp Business</small></div>
      {template.components.map((component, index) => component.text ? (
        <p className={`wa-preview-${component.type}`} key={`${component.type}-${index}`}>
          {component.text.replace(/\{\{\d+\}\}/g, "Alex")}
        </p>
      ) : null)}
      <small className="wa-preview-time">Now <CheckCheck size={12} /></small>
    </div>
  );
}

function MessageTable({ messages, failed, retryingId, onRetry }) {
  if (!messages.length) {
    return <EmptyState
      icon={failed ? BadgeCheck : MessageCircle}
      title={failed ? "No failed messages" : "No messages yet"}
      detail={failed ? "Failed deliveries that can be retried will appear here." : "Messages sent through this WhatsApp account will appear here."}
    />;
  }
  return (
    <div className="wa-table-scroll">
      <table className="wa-table">
        <thead><tr><th>Recipient</th><th>Template</th><th>Delivery</th><th>Sent</th>{failed && <th>Action</th>}</tr></thead>
        <tbody>
          {messages.map((message) => (
            <tr key={message.id}>
              <td><span className="wa-recipient"><strong>{message.memberName}</strong><small>{formatPhone(message.recipient)}</small></span></td>
              <td><span className="wa-template-cell">{message.templateName || message.message}<small>{message.category} · {message.templateLanguage || "—"}</small></span></td>
              <td><span className="wa-delivery-cell"><StatusBadge status={message.status} />{message.errorCode && <small>Code {message.errorCode}</small>}</span></td>
              <td><time>{formatDate(message.createdAt)}</time></td>
              {failed && <td>
                {message.retryable ? (
                  <button className="wa-retry-button" type="button" disabled={retryingId === message.id} onClick={() => onRetry(message)}>
                    {retryingId === message.id ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} Retry
                  </button>
                ) : <span className="wa-not-retryable">Not eligible</span>}
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReminderHistoryTable({ reminders, retryingId, onRetry }) {
  if (!reminders.length) {
    return <EmptyState icon={CalendarDays} title="No appointment reminders yet" detail="Sent and failed appointment reminders will be listed here." />;
  }
  return (
    <div className="wa-table-scroll">
      <table className="wa-table">
        <thead><tr><th>Patient</th><th>WhatsApp number</th><th>Appointment</th><th>Reminder</th><th>Sent</th><th>Status</th><th>Error</th><th>Action</th></tr></thead>
        <tbody>{reminders.map((reminder) => (
          <tr key={reminder.id}>
            <td>{reminder.patientName}</td>
            <td>{reminder.whatsappNumber}</td>
            <td>{formatDate(reminder.appointmentDate)} · {reminder.appointmentTime}</td>
            <td>{reminder.reminderType}</td>
            <td>{formatDate(reminder.sentAt)}</td>
            <td><StatusBadge status={reminder.status} /></td>
            <td>{reminder.errorMessage || reminder.errorCode || "—"}</td>
            <td>{reminder.status === "failed"
              ? <button className="wa-retry-button" type="button" disabled={retryingId === `${reminder.appointmentId}:${reminder.reminderType}`} onClick={() => onRetry(reminder)}>
                {retryingId === `${reminder.appointmentId}:${reminder.reminderType}` ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} Retry
              </button>
              : "—"}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function WhatsAppManagement() {
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [overview, setOverview] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [messages, setMessages] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [eligibleAppointments, setEligibleAppointments] = useState([]);
  const [messageStatus, setMessageStatus] = useState("all");
  const [messagePage, setMessagePage] = useState(1);
  const [messagePagination, setMessagePagination] = useState({ pages: 1, total: 0 });
  const [members, setMembers] = useState([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberPage, setMemberPage] = useState(1);
  const [memberPagination, setMemberPagination] = useState({ pages: 1, total: 0 });
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [connectionOptions, setConnectionOptions] = useState([]);
  const [selectedBusinessNumber, setSelectedBusinessNumber] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [testingTemplate, setTestingTemplate] = useState("");
  const [retryingId, setRetryingId] = useState("");
  const [sendingReminderId, setSendingReminderId] = useState("");
  const [savingConsentId, setSavingConsentId] = useState("");
  const [reminderSettings, setReminderSettings] = useState({
    reminderDefaultHours: 24,
    reminderAdditionalHours: 2,
    reminder24hTemplate: "",
    reminder2hTemplate: "",
    greetingTemplate: "",
    followUpTemplate: "",
    reminderTemplateLanguage: "en",
    automationsPaused: false,
  });
  const [savingReminderSettings, setSavingReminderSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sectionLoading, setSectionLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (location.pathname.endsWith("/reminder-history")) {
      setTab("reminders");
    } else if (location.pathname.endsWith("/whatsapp")) {
      setTab("overview");
    }
  }, [location.pathname]);

  const loadOverview = useCallback(async () => {
    const data = await getWhatsAppOverview();
    setOverview(data);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getWhatsAppOverview(), getClinicSettings()])
      .then(([overviewResult, settingsResult]) => {
        if (!active) return;
        if (overviewResult.status === "fulfilled") {
          setOverview(overviewResult.value);
        } else {
          setError(overviewResult.reason?.message || "Unable to load WhatsApp account status.");
        }
        if (settingsResult.status === "fulfilled") {
          const settings = settingsResult.value;
          setReminderSettings((current) => ({
            ...current,
            reminderDefaultHours: settings.reminderDefaultHours ?? 24,
            reminderAdditionalHours: settings.reminderAdditionalHours ?? 2,
            reminder24hTemplate: settings.reminder24hTemplate || "",
            reminder2hTemplate: settings.reminder2hTemplate || "",
            greetingTemplate: settings.greetingTemplate || "",
            followUpTemplate: settings.followUpTemplate || "",
            reminderTemplateLanguage: settings.reminderTemplateLanguage || "en",
            automationsPaused: Boolean(settings.automationsPaused),
          }));
        } else {
          setError(settingsResult.reason?.message || "Unable to load reminder settings.");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const loadTemplates = useCallback(async () => {
    setSectionLoading(true);
    setError("");
    try {
      const data = await listWhatsAppTemplates();
      setTemplates(data.templates);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSectionLoading(false);
    }
  }, []);

  const loadMessages = useCallback(async () => {
    setSectionLoading(true);
    setError("");
    try {
      const data = await listWhatsAppMessages({
        status: tab === "failed" ? "failed" : tab === "history" && messageStatus !== "all" ? messageStatus : undefined,
        page: messagePage,
        pageSize: tab === "overview" ? 5 : 10,
      });
      setMessages(data.messages);
      setMessagePagination(data.pagination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSectionLoading(false);
    }
  }, [messagePage, messageStatus, tab]);

  const loadReminders = useCallback(async () => {
    setSectionLoading(true);
    setError("");
    try {
      const [history, eligible] = await Promise.all([
        listWhatsAppReminders(),
        listEligibleAppointmentReminders(),
      ]);
      setReminders(history);
      setEligibleAppointments(eligible);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSectionLoading(false);
    }
  }, []);

  const loadConsent = useCallback(async () => {
    setSectionLoading(true);
    setError("");
    try {
      const data = await listWhatsAppConsent({ q: memberSearch, page: memberPage, pageSize: 10 });
      setMembers(data.members);
      setMemberPagination(data.pagination);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSectionLoading(false);
    }
  }, [memberPage, memberSearch]);

  const loadConnectionOptions = useCallback(async () => {
    setSectionLoading(true);
    setError("");
    try {
      const data = await getWhatsAppConnectionOptions();
      const options = data.accounts.flatMap((account) => account.phoneNumbers.map((phone) => ({
        ...phone,
        businessAccountId: account.businessAccountId,
        businessName: account.businessName,
      })));
      setConnectionOptions(options);
      if (options.length) {
        setSelectedBusinessNumber(`${options[0].businessAccountId}:${options[0].phoneNumberId}`);
      }
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSectionLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (tab === "templates" && overview?.account.connected && !templates.length) void loadTemplates();
  }, [loadTemplates, overview?.account.connected, tab, templates.length]);

  useEffect(() => {
    if (tab === "overview" || tab === "history" || tab === "failed") void loadMessages();
  }, [loadMessages, tab]);

  useEffect(() => {
    if (tab === "reminders") void loadReminders();
  }, [loadReminders, tab]);

  useEffect(() => {
    if (tab === "settings" && overview?.account.connected) void loadConsent();
  }, [loadConsent, overview?.account.connected, tab]);

  const analytics = overview?.analytics;
  const usage = analytics?.usage;
  const maxDaily = Math.max(1, ...(analytics?.daily || []).map((day) => day.sent + day.failed));

  const connection = overview?.account;
  useEffect(() => {
    const result = searchParams.get("whatsapp");
    if (!result) return;
    setTab("settings");
    if (result === "choose") {
      toast.success("Meta authorization succeeded. Choose the WhatsApp number for this clinic.");
      void loadConnectionOptions();
    } else if (result === "connected") {
      toast.success("WhatsApp Business account connected securely.");
    } else {
      const reason = searchParams.get("reason");
      const message = reason === "cancelled"
        ? "WhatsApp authorization was cancelled. Try connecting again."
        : reason === "expired"
          ? "WhatsApp authorization expired. Start the connection again."
          : reason === "provider"
            ? "Meta rejected the authorization request. The Meta app must be active, the redirect URI must match exactly, and the signed-in user must have app or tester access."
            : reason === "exchange"
              ? "Meta rejected the authorization code. Verify the App ID and App Secret match the Meta app, and confirm the OAuth redirect URI exactly matches the backend callback URL."
              : "WhatsApp authorization could not be completed. Check the Meta app credentials and try again.";
      setError(message);
      toast.error(message);
    }
    setSearchParams({}, { replace: true });
  }, [loadConnectionOptions, searchParams, setSearchParams, toast]);

  async function connectWithMeta() {
    setConnecting(true);
    setError("");
    try {
      const { authorizationUrl } = await startWhatsAppConnection();
      const target = new URL(authorizationUrl);
      if (target.protocol !== "https:" || target.hostname !== "www.facebook.com") {
        throw new Error("The clinic API returned an invalid Meta authorization URL.");
      }
      toast.success("Opening secure WhatsApp connection.");
      window.location.assign(target.toString());
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
      setConnecting(false);
    }
  }

  async function selectBusinessNumber(event) {
    event.preventDefault();
    const [businessAccountId, phoneNumberId] = selectedBusinessNumber.split(":");
    if (!businessAccountId || !phoneNumberId) {
      const message = "Choose a WhatsApp Business phone number.";
      setError(message);
      toast.error(message);
      return;
    }
    setConnecting(true);
    setError("");
    try {
      const { account: connectedAccount } = await completeWhatsAppConnection({ businessAccountId, phoneNumberId });
      await loadOverview();
      setConnectionOptions([]);
      setTemplates([]);
      toast.success(`Connected ${connectedAccount.displayPhoneNumber || "WhatsApp Business"} to this clinic.`);
      setSearchParams({}, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setConnecting(false);
    }
  }

  async function removeConnection() {
    if (!window.confirm("Disconnect this clinic’s WhatsApp Business account? Sending will stop until it is reconnected.")) return;
    setDisconnecting(true);
    setError("");
    try {
      await disconnectWhatsApp();
      setOverview((current) => current ? { ...current, account: { ...current.account, connected: false, status: "disconnected" } } : current);
      setTemplates([]);
      toast.success("WhatsApp account disconnected.");
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setDisconnecting(false);
    }
  }

  async function testTemplate(template) {
    setTestingTemplate(`${template.name}:${template.language}`);
    setError("");
    try {
      const result = await sendWhatsAppTest({ templateName: template.name, language: template.language });
      toast.success(`${result.message} The test is addressed to the clinic contact on file.`);
      await Promise.all([loadOverview(), loadMessages()]);
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setTestingTemplate("");
    }
  }

  async function retryMessage(message) {
    setRetryingId(message.id);
    setError("");
    try {
      await retryWhatsAppMessage(message.id);
      toast.success("The approved template was submitted to WhatsApp again.");
      await Promise.all([loadOverview(), loadMessages()]);
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
      await loadMessages();
    } finally {
      setRetryingId("");
    }
  }

  async function sendReminder(appointment, reminderType) {
    const key = `${appointment.appointmentId}:${reminderType}`;
    setSendingReminderId(key);
    setError("");
    try {
      await sendAppointmentReminder({ appointmentId: appointment.appointmentId, reminderType });
      toast.success("Appointment reminder sent successfully.");
      await loadReminders();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
      await loadReminders();
    } finally {
      setSendingReminderId("");
    }
  }

  async function changeConsent(member, field, value) {
    setSavingConsentId(member.id);
    setError("");
    try {
      const updated = await updateWhatsAppConsent(member.id, { [field]: value });
      setMembers((current) => current.map((item) => item.id === member.id ? { ...item, ...updated } : item));
      toast.success(`${member.name}’s WhatsApp preferences were updated.`);
      await loadOverview();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSavingConsentId("");
    }
  }

  async function saveReminderSettings(event) {
    event.preventDefault();
    setSavingReminderSettings(true);
    setError("");
    try {
      const settings = await saveClinicSettings({
        reminderDefaultHours: Number(reminderSettings.reminderDefaultHours),
        reminderAdditionalHours: Number(reminderSettings.reminderAdditionalHours),
        reminder24hTemplate: reminderSettings.reminder24hTemplate.trim(),
        reminder2hTemplate: reminderSettings.reminder2hTemplate.trim(),
        greetingTemplate: reminderSettings.greetingTemplate.trim(),
        followUpTemplate: reminderSettings.followUpTemplate.trim(),
        reminderTemplateLanguage: reminderSettings.reminderTemplateLanguage.trim(),
        automationsPaused: Boolean(reminderSettings.automationsPaused),
      });
      setReminderSettings((current) => ({
        ...current,
        reminderDefaultHours: settings.reminderDefaultHours ?? current.reminderDefaultHours,
        reminderAdditionalHours: settings.reminderAdditionalHours ?? current.reminderAdditionalHours,
        reminder24hTemplate: settings.reminder24hTemplate || "",
        reminder2hTemplate: settings.reminder2hTemplate || "",
        greetingTemplate: settings.greetingTemplate || "",
        followUpTemplate: settings.followUpTemplate || "",
        reminderTemplateLanguage: settings.reminderTemplateLanguage || "en",
        automationsPaused: Boolean(settings.automationsPaused),
      }));
      toast.success("WhatsApp reminder settings saved.");
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSavingReminderSettings(false);
    }
  }

  function changeTab(nextTab) {
    setError("");
    setTab(nextTab);
    if (nextTab === "history" || nextTab === "failed") {
      setMessagePage(1);
      if (nextTab === "history") setMessageStatus("all");
    }
  }

  if (loading) {
    return (
      <main className="whatsapp-page" role="status" aria-label="Loading WhatsApp workspace">
        <header className="wa-page-heading">
          <div><span className="app-skeleton-block app-skeleton-line" style={{ width: 210, height: 13 }} /><span className="app-skeleton-block app-skeleton-line" style={{ width: 280, maxWidth: "70%", height: 9, marginTop: 12 }} /></div>
          <span className="app-skeleton-block" style={{ width: 230, height: 58 }} />
        </header>
        <div className="wa-tabs" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <span className="app-skeleton-block app-skeleton-line" style={{ width: 90, height: 28 }} key={index} />)}</div>
        <div className="app-skeleton-card-grid" aria-hidden="true">{Array.from({ length: 4 }, (_, index) => <div className="app-skeleton-card" key={index}><span className="app-skeleton-block" /><span className="app-skeleton-block app-skeleton-line" /><span className="app-skeleton-block app-skeleton-line" /></div>)}</div>
        <section className="wa-overview-grid" aria-hidden="true" style={{ marginTop: 12 }}>
          <div className="wa-panel"><SkeletonChart /></div>
          <div className="wa-panel"><SkeletonRows rows={4} /></div>
        </section>
      </main>
    );
  }

  return (
    <main className="whatsapp-page">
      <header className="wa-page-heading">
        <div><div className="wa-eyebrow"><span /> COMMUNICATIONS</div><h1>{location.pathname.endsWith("/reminder-history") ? "Reminder history" : "WhatsApp reminder automation"}</h1><p>{location.pathname.endsWith("/reminder-history") ? "Review sent, scheduled, and failed appointment reminders." : "Manage appointment reminders and patient communications."}</p></div>
        <div className={`wa-account-chip${connection?.connected ? " connected" : ""}`}><span /><div><strong>{connection?.connected ? "Account connected" : "Not connected"}</strong><small>{connection?.connected ? connection.displayPhoneNumber || "WhatsApp Business" : "Connect your own WhatsApp Business account"}</small></div></div>
      </header>

      <Notice message={error} error onClose={() => setError("")} />

      <nav className="wa-tabs" aria-label="WhatsApp management sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} className={tab === id ? "active" : ""} onClick={() => changeTab(id)}>
            <Icon size={15} /><span>{label}</span>{id === "failed" && usage?.failed > 0 && <b>{usage.failed}</b>}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <section className="wa-section">
          {!connection?.connected && (
            <div className="wa-connect-prompt"><span><Smartphone size={20} /></span><div><h2>Connect your WhatsApp Business account</h2><p>Clinic credentials are encrypted by the backend and never returned to your browser.</p></div><button className="wa-button primary" type="button" onClick={() => setTab("settings")}>Open settings <ArrowUpRight size={14} /></button></div>
          )}
          <div className="wa-section-heading"><div><h2>Usage overview</h2><p>WhatsApp activity from the last 30 days.</p></div><span className="wa-period-badge">LAST 30 DAYS</span></div>
          <div className="wa-metrics-grid">
            <MetricCard icon={Send} label="Messages sent" value={(usage?.sent ?? 0).toLocaleString()} detail="Accepted by WhatsApp" />
            <MetricCard icon={CheckCheck} label="Delivered" value={(usage?.delivered ?? 0).toLocaleString()} tone="green" detail={`${usage?.read ?? 0} read`} />
            <MetricCard icon={CircleAlert} label="Failed messages" value={(usage?.failed ?? 0).toLocaleString()} tone="amber" detail="Check failed messages tab" />
            <MetricCard icon={Users} label="Patient opt-ins" value={(analytics?.consent?.optedIn ?? 0).toLocaleString()} tone="blue" detail={`${analytics?.consent?.marketingOptIn ?? 0} marketing opt-ins`} />
          </div>
          <div className="wa-overview-grid">
            <section className="wa-panel wa-usage-panel">
              <div className="wa-panel-heading"><div><h3>Message activity</h3><p>Daily sends and failures</p></div><span className="wa-chart-legend"><i /> Sent <i className="failed-dot" /> Failed</span></div>
              {analytics?.daily?.length ? (
                <div className="wa-chart" aria-label="Daily WhatsApp messages in the last 30 days">
                  {analytics.daily.map((day) => (
                    <div className="wa-chart-day" key={day.date} title={`${day.date}: ${day.sent} sent, ${day.failed} failed`}>
                      <span className="wa-chart-bars"><i style={{ height: `${Math.max(3, (day.sent / maxDaily) * 100)}%` }} /><i className="failed-bar" style={{ height: `${Math.max(3, (day.failed / maxDaily) * 100)}%` }} /></span>
                      <small>{new Date(`${day.date}T00:00:00`).getDate() % 5 === 1 ? new Date(`${day.date}T00:00:00`).toLocaleDateString("en", { day: "numeric", month: "short" }) : ""}</small>
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon={BarChart3} title="No activity to chart" detail="Message activity will appear here after the first delivery." />}
              <div className="wa-usage-foot"><span>Usage count is based on clinic delivery logs.</span><span>{usage?.estimatedCost ? `Estimated cost: $${usage.estimatedCost.toFixed(2)}` : "Billing cost is not provided by the WhatsApp API"}</span></div>
            </section>
            <section className="wa-panel wa-account-panel">
              <div className="wa-panel-heading"><div><h3>WhatsApp account</h3><p>Your clinic’s business number</p></div><span className={`wa-connected-label${connection?.connected ? "" : " disconnected"}`}><i />{connection?.connected ? "Connected" : "Disconnected"}</span></div>
              <div className="wa-phone-card"><span className="wa-phone-icon"><Smartphone size={17} /></span><div><small>Business phone number</small><strong>{connection?.displayPhoneNumber || "Not connected"}</strong><small>{connection?.verifiedName || "No business profile"}</small></div></div>
              <div className="wa-account-details"><span><small>Phone number ID</small><strong>{connection?.phoneNumberId || "—"}</strong></span><span><small>Business account ID</small><strong>{connection?.businessAccountId || "—"}</strong></span>{connection?.qualityRating && <span><small>Quality rating</small><strong className="quality-rating">{connection.qualityRating}</strong></span>}</div>
              <button className="wa-text-button" type="button" onClick={() => setTab("settings")}>{connection?.connected ? "Manage connection" : "Connect account"} <ChevronRight size={14} /></button>
            </section>
          </div>
          <section className="wa-panel wa-recent-panel">
            <div className="wa-panel-heading"><div><h3>Latest messages</h3><p>Recent activity from your account</p></div><button type="button" className="wa-text-button" onClick={() => changeTab("history")}>View history <ArrowUpRight size={13} /></button></div>
            {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading messages"><SkeletonRows rows={5} /></div>
              : <MessageTable messages={messages} failed={false} />}
          </section>
        </section>
      )}

      {tab === "templates" && (
        <section className="wa-section">
          <div className="wa-section-heading"><div><h2>Approved templates</h2><p>Templates approved for this clinic’s WhatsApp Business account.</p></div><button className="wa-button secondary" type="button" disabled={!connection?.connected || sectionLoading} onClick={() => void loadTemplates()}><RefreshCw size={13} /> Refresh</button></div>
          {!connection?.connected ? <EmptyState icon={Link2} title="Connect an account to see templates" detail="Approved templates are loaded directly from your clinic’s WhatsApp Business account." action={<button className="wa-button primary" type="button" onClick={() => setTab("settings")}>Open settings</button>} />
            : sectionLoading ? <div className="wa-loading app-skeleton-card-grid" role="status" aria-label="Loading approved templates">{Array.from({ length: 3 }, (_, index) => <div className="app-skeleton-card" key={index}><span className="app-skeleton-block" /><span className="app-skeleton-block app-skeleton-line" /><span className="app-skeleton-block app-skeleton-line" /></div>)}</div>
              : templates.length ? (
                <div className="wa-template-grid">
                  {templates.map((template) => (
                    <article className="wa-template-card" key={`${template.name}:${template.language}`}>
                      <div className="wa-template-top"><span className="wa-template-icon"><FileText size={16} /></span><span className="wa-approved"><i /> Approved</span></div>
                      <h3>{template.name.replaceAll("_", " ")}</h3>
                      <div className="wa-template-meta"><span>{template.category}</span><span>{template.language}</span></div>
                      <TemplatePreview template={template} />
                      <div className="wa-template-actions"><button className="wa-button secondary" type="button" onClick={() => setSelectedTemplate(template)}><Eye size={13} /> Preview</button><button className="wa-button primary" type="button" disabled={!template.supportedForTest || testingTemplate === `${template.name}:${template.language}`} title={template.supportedForTest ? "Sends to the clinic contact phone on file" : "Templates with media, named variables, or interactive buttons cannot be test-sent here"} onClick={() => void testTemplate(template)}>{testingTemplate === `${template.name}:${template.language}` ? <LoaderCircle size={13} className="spin" /> : <Send size={13} />} Test</button></div>
                      {!template.supportedForTest && <small className="wa-template-hint">Preview only · unsupported test parameters</small>}
                    </article>
                  ))}
                </div>
              ) : <EmptyState icon={FileText} title="No approved templates found" detail="Create and get a message template approved in Meta Business Manager, then refresh." />}
        </section>
      )}

      {tab === "history" && (
        <section className="wa-section">
          <div className="wa-section-heading"><div><h2>Message history</h2><p>Delivery updates are synchronized from WhatsApp webhooks.</p></div><label className="wa-filter"><span>Status</span><select value={messageStatus} onChange={(event) => { setMessageStatus(event.target.value); setMessagePage(1); }}><option value="all">All statuses</option><option value="queued">Queued</option><option value="sent">Sent</option><option value="delivered">Delivered</option><option value="read">Read</option><option value="failed">Failed</option></select></label></div>
          <section className="wa-panel"><div className="wa-table-heading"><div><h3>WhatsApp messages</h3><p>{messagePagination.total} total records</p></div><button className="wa-icon-button" type="button" aria-label="Refresh messages" onClick={() => void loadMessages()}><RefreshCw size={14} /></button></div>
            {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading messages"><SkeletonRows rows={5} /></div> : <MessageTable messages={messages} failed={false} />}
            <Pagination page={messagePagination.page || 1} pages={messagePagination.pages || 1} setPage={setMessagePage} />
          </section>
        </section>
      )}

      {tab === "failed" && (
        <section className="wa-section">
          <div className="wa-section-heading"><div><h2>Failed messages</h2><p>Retry is available only for transient failures and consent-eligible recipients.</p></div><button className="wa-button secondary" type="button" onClick={() => void loadMessages()}><RefreshCw size={13} /> Refresh</button></div>
          <section className="wa-panel"><div className="wa-table-heading"><div><h3>Delivery failures</h3><p>{messagePagination.total} failed records</p></div></div>
            {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading failed messages"><SkeletonRows rows={5} /></div> : <MessageTable messages={messages} failed retryingId={retryingId} onRetry={retryMessage} />}
            <Pagination page={messagePagination.page || 1} pages={messagePagination.pages || 1} setPage={setMessagePage} />
          </section>
        </section>
      )}

      {tab === "reminders" && (
        <section className="wa-section">
          <div className="wa-section-heading">
            <div><h2>Appointment reminders</h2><p>Send approved templates to patients with recorded WhatsApp consent. Failed reminders can be safely retried.</p></div>
            <button className="wa-button secondary" type="button" disabled={sectionLoading} onClick={() => void loadReminders()}><RefreshCw size={13} /> Refresh</button>
          </div>
          <section className="wa-panel">
            <div className="wa-table-heading"><div><h3>Upcoming eligible appointments</h3><p>Appointments in the next 30 days</p></div></div>
            {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading appointments"><SkeletonRows rows={4} /></div> : eligibleAppointments.length ? (
              <div className="wa-table-scroll"><table className="wa-table">
                <thead><tr><th>Patient</th><th>WhatsApp number</th><th>Appointment</th><th>Doctor</th><th>24-hour reminder</th><th>2-hour reminder</th></tr></thead>
                <tbody>{eligibleAppointments.map((appointment) => (
                  <tr key={appointment.appointmentId}>
                    <td>{appointment.patientName}</td><td>{appointment.whatsappNumber}</td>
                    <td>{formatDate(appointment.appointmentDate, false)} · {appointment.startTime}</td><td>{appointment.doctorName}</td>
                    {["24h-before", "2h-before"].map((type) => {
                      const status = appointment.reminders[type];
                      const key = `${appointment.appointmentId}:${type}`;
                      return <td key={type}>{status && status.status !== "failed"
                        ? <StatusBadge status={status.status} />
                        : <button className="wa-retry-button" type="button" disabled={sendingReminderId === key} onClick={() => void sendReminder(appointment, type)}>
                          {sendingReminderId === key ? <LoaderCircle size={13} className="spin" /> : status ? <RefreshCw size={13} /> : <Send size={13} />}
                          {status ? "Retry" : "Send"}
                        </button>}</td>;
                    })}
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <EmptyState icon={CalendarDays} title="No eligible appointments" detail="Appointments appear when they are scheduled, upcoming, and the patient has a WhatsApp number and consent." />}
          </section>
          <section className="wa-panel">
            <div className="wa-table-heading"><div><h3>Reminder history</h3><p>{reminders.length} latest records</p></div></div>
            {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading reminder history"><SkeletonRows rows={4} /></div>
              : <ReminderHistoryTable reminders={reminders} retryingId={sendingReminderId} onRetry={(reminder) => void sendReminder({ appointmentId: reminder.appointmentId }, reminder.reminderType)} />}
          </section>
        </section>
      )}

      {tab === "settings" && (
        <section className="wa-section">
          <div className="wa-section-heading"><div><h2>WhatsApp settings</h2><p>Manage your clinic’s account connection and patient consent.</p></div></div>
          <div className="wa-settings-grid">
            <section className="wa-panel wa-settings-panel">
              <div className="wa-panel-heading"><div><h3>Business account connection</h3><p>Connect your own WhatsApp Cloud API account.</p></div><LockKeyhole size={17} className="wa-panel-accent" /></div>
              {connection?.connected && <div className="wa-connected-summary"><span><i /> Connected</span><strong>{connection.displayPhoneNumber} · {connection.verifiedName}</strong><small>Credentials are stored encrypted by the clinic backend. The access token is never returned.</small></div>}
              <p className="wa-oauth-description">Authorize securely with Meta. The clinic backend completes the token exchange on the server and never sends access tokens to the browser.</p>
              <button className="wa-button primary wa-meta-connect" type="button" disabled={connecting} onClick={() => void connectWithMeta()}>{connecting ? <LoaderCircle size={14} className="spin" /> : <Link2 size={14} />}{connection?.connected ? "Reconnect with Meta" : "Connect with Meta"}</button>
              {connectionOptions.length > 0 && (
                <form className="wa-account-choice" onSubmit={selectBusinessNumber}>
                  <label>Select the WhatsApp number for this clinic<select value={selectedBusinessNumber} onChange={(event) => setSelectedBusinessNumber(event.target.value)}>{connectionOptions.map((option) => <option key={`${option.businessAccountId}:${option.phoneNumberId}`} value={`${option.businessAccountId}:${option.phoneNumberId}`}>{option.businessName} · {option.displayPhoneNumber || option.phoneNumberId}</option>)}</select></label>
                  <button className="wa-button primary" type="submit" disabled={connecting}>{connecting ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Connect selected number</button>
                  <small>Meta authorization expires shortly. If the selection fails, reconnect with Meta.</small>
                </form>
              )}
              {connection?.connected && <button className="wa-disconnect-button" type="button" disabled={disconnecting} onClick={() => void removeConnection()}>{disconnecting ? "Disconnecting…" : "Disconnect this account"}</button>}
              <div className="wa-security-callout"><ShieldCheck size={15} /><span><strong>Clinic credentials stay private</strong><small>Tokens are encrypted with an API-only key and are not included in any response sent to the browser.</small></span></div>
            </section>
            <section className="wa-panel wa-member-consent-panel">
              <div className="wa-panel-heading"><div><h3>Patient consent preferences</h3><p>Only message patients who have opted in to WhatsApp.</p></div><span className="wa-consent-total">{overview?.analytics?.consent?.optedIn ?? 0} opted in</span></div>
              {!connection?.connected ? <EmptyState icon={Link2} title="Connect WhatsApp first" detail="You can review and manage preferences after linking the clinic’s account." />
                : <>
                  <label className="wa-member-search"><Search size={14} /><input value={memberSearch} placeholder="Find a patient…" onChange={(event) => { setMemberSearch(event.target.value); setMemberPage(1); }} /></label>
                  <div className="wa-consent-table-wrap">
                    {sectionLoading ? <div className="wa-inline-loading" role="status" aria-label="Loading patient preferences"><SkeletonRows rows={5} /></div> : members.length ? (
                      <div className="wa-consent-list">
                        {members.map((member) => (
                          <article className="wa-consent-row" key={member.id}>
                            <span className="wa-member-avatar">{member.name.slice(0, 1).toUpperCase()}</span>
                            <span className="wa-member-name"><strong>{member.name}</strong><small>{formatPhone(member.phone)}</small></span>
                            <div className="wa-consent-controls">
                              <label title="WhatsApp opt-in"><input type="checkbox" checked={member.whatsappOptIn} disabled={savingConsentId === member.id} onChange={(event) => void changeConsent(member, "whatsappOptIn", event.target.checked)} /><span>WhatsApp</span></label>
                              <label title="Marketing consent"><input type="checkbox" checked={member.marketingConsent} disabled={!member.whatsappOptIn || savingConsentId === member.id} onChange={(event) => void changeConsent(member, "marketingConsent", event.target.checked)} /><span>Marketing</span></label>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : <EmptyState icon={Users} title="No patients found" detail="Try another search." />}
                  </div>
                  <Pagination page={memberPage} pages={memberPagination.pages || 1} setPage={setMemberPage} />
                  <p className="wa-consent-footnote"><ShieldCheck size={12} /> Record consent only when the member has explicitly given or withdrawn it. Marketing messages require separate marketing consent.</p>
                </>}
            </section>
            <section className="wa-panel wa-reminder-settings-panel">
              <div className="wa-panel-heading">
                <div><h3>Reminder automation</h3><p>Configure the timing and approved templates.</p></div>
                <Clock3 size={17} className="wa-panel-accent" />
              </div>
              <form className="wa-connect-form" onSubmit={saveReminderSettings}>
                <div className="wa-reminder-form-grid">
                  <fieldset className="wa-reminder-fieldset">
                    <legend><span className="wa-reminder-step">1</span> Reminder schedule</legend>
                    <div className="wa-reminder-field-row">
                      <label>
                        <span className="wa-field-label">Primary reminder</span>
                        <span className="wa-field-control">
                          <input type="number" min="1" max="168" value={reminderSettings.reminderDefaultHours} onChange={(event) => setReminderSettings((current) => ({ ...current, reminderDefaultHours: event.target.value }))} />
                          <span>hours before</span>
                        </span>
                      </label>
                      <label>
                        <span className="wa-field-label">Additional reminder</span>
                        <span className="wa-field-control">
                          <input type="number" min="0" max="168" value={reminderSettings.reminderAdditionalHours} onChange={(event) => setReminderSettings((current) => ({ ...current, reminderAdditionalHours: event.target.value }))} />
                          <span>hours before</span>
                        </span>
                      </label>
                    </div>
                  </fieldset>

                  <fieldset className="wa-reminder-fieldset">
                    <legend><span className="wa-reminder-step">2</span> WhatsApp templates</legend>
                    <div className="wa-reminder-field-row">
                      <label>
                        <span className="wa-field-label">24-hour template</span>
                        <input value={reminderSettings.reminder24hTemplate} onChange={(event) => setReminderSettings((current) => ({ ...current, reminder24hTemplate: event.target.value }))} placeholder="appointment_reminder_24h" />
                        <small>Exact approved template name</small>
                      </label>
                      <label>
                        <span className="wa-field-label">2-hour template</span>
                        <input value={reminderSettings.reminder2hTemplate} onChange={(event) => setReminderSettings((current) => ({ ...current, reminder2hTemplate: event.target.value }))} placeholder="appointment_reminder_2h" />
                        <small>Exact approved template name</small>
                      </label>
                      <label>
                        <span className="wa-field-label">Greeting template</span>
                        <input value={reminderSettings.greetingTemplate} onChange={(event) => setReminderSettings((current) => ({ ...current, greetingTemplate: event.target.value }))} placeholder="ved_clinic_greeting" />
                        <small>Sent after a new appointment form submission</small>
                      </label>
                      <label>
                        <span className="wa-field-label">Doctor follow-up template</span>
                        <input value={reminderSettings.followUpTemplate} onChange={(event) => setReminderSettings((current) => ({ ...current, followUpTemplate: event.target.value }))} placeholder="doctor_follow_up_reminder" />
                        <small>Sent at 9:00 AM IST on the follow-up date</small>
                      </label>
                    </div>
                  </fieldset>

                  <fieldset className="wa-reminder-fieldset wa-reminder-status-fieldset">
                    <legend><span className="wa-reminder-step">3</span> Delivery settings</legend>
                    <div className="wa-reminder-status-grid">
                      <label>
                        <span className="wa-field-label">Template language</span>
                        <input maxLength="20" value={reminderSettings.reminderTemplateLanguage} onChange={(event) => setReminderSettings((current) => ({ ...current, reminderTemplateLanguage: event.target.value }))} placeholder="en" />
                      </label>
                      <label>
                        <span className="wa-field-label">Automation status</span>
                        <select value={reminderSettings.automationsPaused ? "paused" : "active"} onChange={(event) => setReminderSettings((current) => ({ ...current, automationsPaused: event.target.value === "paused" }))}>
                          <option value="active">Active — send reminders</option>
                          <option value="paused">Paused — stop sending</option>
                        </select>
                      </label>
                    </div>
                  </fieldset>
                </div>
                <div className="wa-reminder-form-footer">
                  <span className={reminderSettings.automationsPaused ? "wa-reminder-state paused" : "wa-reminder-state"}>
                    <i /> {reminderSettings.automationsPaused ? "Automation is paused" : "Automation is active"}
                  </span>
                  <button className="wa-button primary" type="submit" disabled={savingReminderSettings}>
                    {savingReminderSettings ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
                    Save reminder settings
                  </button>
                </div>
              </form>
            </section>
          </div>
        </section>
      )}

      {selectedTemplate && (
        <div className="wa-modal-backdrop" role="presentation" onClick={() => setSelectedTemplate(null)}>
          <section className="wa-template-modal" role="dialog" aria-modal="true" aria-labelledby="wa-preview-title" onClick={(event) => event.stopPropagation()}>
            <div className="wa-modal-heading"><div><h2 id="wa-preview-title">{selectedTemplate.name.replaceAll("_", " ")}</h2><p>Approved WhatsApp template · {selectedTemplate.language}</p></div><button type="button" aria-label="Close preview" onClick={() => setSelectedTemplate(null)}><X size={16} /></button></div>
            <TemplatePreview template={selectedTemplate} />
            <div className="wa-modal-foot"><span><BadgeCheck size={13} /> Approved · {selectedTemplate.category}</span><button className="wa-button primary" type="button" disabled={!selectedTemplate.supportedForTest} onClick={() => { setSelectedTemplate(null); void testTemplate(selectedTemplate); }}><Send size={13} /> Test to clinic contact</button></div>
          </section>
        </div>
      )}
    </main>
  );
}

function Pagination({ page, pages, setPage }) {
  if (pages <= 1) return null;
  return (
    <div className="wa-pagination"><span>Page {page} of {pages}</span><div><button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={15} /></button><button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage((current) => Math.min(pages, current + 1))}><ChevronRight size={15} /></button></div></div>
  );
}
