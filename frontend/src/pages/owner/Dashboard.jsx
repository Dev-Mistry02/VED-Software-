import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  Mail,
  Plus,
  Phone,
  RefreshCw,
  Users,
  Stethoscope,
  Wallet,
  ClipboardList,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useOutletContext } from "react-router-dom";
import { Link } from "react-router-dom";
import { useOwnerDashboard } from "../../hooks/useOwnerDashboard.js";
import { searchClinicPatients } from "../../services/dashboardService.js";
import ClinicSetup from "../../components/dashboard/ClinicSetup.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAppointmentNotifications } from "../../context/AppointmentNotificationsContext.jsx";

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeDefaultRange(days = 29) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  return { from: localDate(start), to: localDate(end) };
}

function compactDate(value, granularity) {
  const date = new Date(`${value}T00:00:00`);
  if (granularity === "monthly") return new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(date);
  if (granularity === "weekly") return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function groupSeries(series, granularity) {
  if (!series) return [];
  if (granularity === "daily") {
    const stride = series.length > 21 ? Math.ceil(series.length / 21) : 1;
    return series.filter((_, index) => index % stride === 0 || index === series.length - 1)
      .map((item) => ({ ...item, label: compactDate(item.date, "daily") }));
  }
  const groups = new Map();
  for (const item of series) {
    const date = new Date(`${item.date}T00:00:00Z`);
    let key;
    if (granularity === "weekly") {
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      key = date.toISOString().slice(0, 10);
    } else {
      key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
    }
    const group = groups.get(key) ?? { date: key, value: 0 };
    group.value += item.value;
    groups.set(key, group);
  }
  return [...groups.values()].map((item) => ({ ...item, label: compactDate(item.date, granularity) }));
}

function formatCurrency(value, currency = "INR") {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value ?? 0);
  } catch {
    return `${currency} ${(value ?? 0).toLocaleString("en-IN")}`;
  }
}

function dateLabel(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function dateOnlyLabel(value) {
  if (!value) return "Date unavailable";
  const dateKey = typeof value === "string" ? value.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateLabel(value);
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

function dateRangeLabel(from, to) {
  if (!from || !to) return "";
  const format = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${format.format(new Date(`${from}T00:00:00.000Z`))} – ${format.format(new Date(`${to}T00:00:00.000Z`))}`;
}

function registrationDateLabel(value) {
  if (!value) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function patientInitials(name = "") {
  return String(name || "").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "P";
}

function timeLabel(value) {
  if (!value) return "Time unavailable";
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export default function Dashboard() {
  const toast = useToast();
  const { subscribeToNewRequests } = useAppointmentNotifications();
  const { searchQuery = "" } = useOutletContext();
  const defaultRange = useMemo(() => makeDefaultRange(), []);
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [period, setPeriod] = useState("daily");
  const [scheduleExpanded, setScheduleExpanded] = useState(false);
  const [patientsExpanded, setPatientsExpanded] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState("");
  const filters = useMemo(() => ({
    from,
    to,
    expandSchedule: scheduleExpanded,
    expandPatients: patientsExpanded,
  }), [from, to, scheduleExpanded, patientsExpanded]);
  const { data, loading, error, refresh, updatedAt } = useOwnerDashboard(filters);
  const revenueSeries = useMemo(() => groupSeries(data?.revenue.current, period), [data?.revenue.current, period]);
  const appointmentStats = useMemo(() => {
    const requestsByDate = new Map();
    (data?.todaysAppointmentRequests || []).forEach((request) => {
      const date = request.preferredDate
        ? String(request.preferredDate).slice(0, 10)
        : localDate(new Date(request.createdAt));
      requestsByDate.set(date, (requestsByDate.get(date) || 0) + 1);
    });
    return (data?.appointmentStats || []).map((item) => ({
      ...item,
      appointments: item.appointments ?? item.value ?? 0,
      websiteRequests: item.websiteRequests ?? requestsByDate.get(item.date) ?? 0,
    }));
  }, [data]);
  const scheduleRows = useMemo(() => [
    ...(data?.todaysAppointments || []).map((appointment) => ({ ...appointment, kind: "appointment" })),
    ...(data?.todaysAppointmentRequests || []).map((request) => ({ ...request, kind: "request" })),
  ], [data]);
  const visibleScheduleRows = scheduleExpanded ? scheduleRows : scheduleRows.slice(0, 3);
  const recentPatients = data?.recentPatients || [];
  const visibleRecentPatients = patientsExpanded ? recentPatients : recentPatients.slice(0, 3);
  const scheduleHasMore = Boolean(data?.todaysScheduleHasMore || scheduleRows.length > 3);
  const patientsHaveMore = Boolean(data?.recentPatientsHasMore || recentPatients.length > 3);
  const hasRevenueData = Boolean((data?.revenue?.current || []).some((item) => Number(item.value) !== 0));
  const hasPatientGrowthData = Boolean((data?.patientGrowth || []).some((item) => Number(item.value) !== 0));
  const hasAppointmentStatsData = Boolean(appointmentStats.some((item) => Number(item.appointments) !== 0 || Number(item.websiteRequests) !== 0));
  const setupRequired = error === "No active clinic branch is configured.";
  const selectedRangeLabel = dateRangeLabel(from, to);

  async function refreshDashboard() {
    const refreshed = await refresh();
    if (refreshed === true) toast.success("Dashboard refreshed.");
    else if (refreshed === false) toast.error("Dashboard could not be refreshed.");
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [searchQuery]);

  useEffect(() => subscribeToNewRequests(() => { void refresh(); }), [refresh, subscribeToNewRequests]);

  useEffect(() => {
    if (debouncedQuery.length < 2) {
      setSearchResults([]);
      setSearchError("");
      return undefined;
    }
    searchClinicPatients(debouncedQuery)
      .then((members) => {
        if (searchQuery.length > 0) {
          setSearchResults(members.map((member) => ({
            id: member.id,
            title: member.name,
            subtitle: member.subtitle,
          })));
          setSearchError("");
        }
      })
      .catch((requestError) => {
        if (searchQuery.length > 0) setSearchError(requestError.message);
      });
    return () => { };
  }, [debouncedQuery]);

  const today = new Date();
  const dateString = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(today);

  function applyQuickRange(days) {
    const range = makeDefaultRange(days - 1);
    setFrom(range.from);
    setTo(range.to);
  }

  function handleDateChange(setter, value, otherDate, isStart) {
    setter(value);
    if (isStart && value > otherDate) setTo(value);
    if (!isStart && value < otherDate) setFrom(value);
  }

  return (
    <main className="dashboard-content">
      <div className="dashboard-heading">
        <div>
          <div className="dashboard-date"><CalendarDays size={14} /> {dateString}</div>
          <h1>Welcome to AppointFlow</h1>
          <p>Here’s what’s happening with your appointments today.</p>
        </div>
        <div className="dashboard-filters">
          <label className="filter-control date-filter">
            <CalendarDays size={15} />
            <input aria-label="Start date" type="date" value={from} max={to} onChange={(event) => handleDateChange(setFrom, event.target.value, to, true)} />
            <span>–</span>
            <input aria-label="End date" type="date" value={to} min={from} max={localDate(new Date())} onChange={(event) => handleDateChange(setTo, event.target.value, from, false)} />
          </label>
        </div>
      </div>

      <div className="range-presets" aria-label="Quick date range">
        {[["Today", 1], ["7 days", 7], ["30 days", 30]].map(([label, days]) => {
          const currentRange = makeDefaultRange(days - 1);
          const active = from === currentRange.from && to === currentRange.to;
          return <button className={active ? "active" : ""} onClick={() => applyQuickRange(days)} key={label}>{label}</button>;
        })}
        {updatedAt && <span className="dashboard-refresh-status">Updated {new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(updatedAt)}</span>}
        <button className="refresh-button" onClick={refreshDashboard} disabled={loading}><RefreshCw size={13} className={loading ? "refreshing" : ""} /> Refresh</button>
      </div>

      {error && (
        setupRequired ? <ClinicSetup onComplete={refresh} /> : <div className="dashboard-error" role="alert">
          <AlertCircle size={18} /><div><strong>Dashboard data couldn’t load</strong><span>{error}</span></div>
          <button onClick={refreshDashboard}>Try again</button>
        </div>
      )}

      {!data && loading ? (
        <DashboardSkeleton />
      ) : data ? (
        <>
          <section className="kpi-grid" aria-label="Key performance indicators">
            <div className="kpi-card">
              <span className="kpi-icon"><Users size={17} /></span>
              <div>
                <strong className="kpi-period">Total Patients</strong>
                <div className="kpi-value">{data.kpis.totalPatients.toLocaleString()}</div>
                <div className="kpi-bottom">{data.kpis.activePatients.toLocaleString()} active now</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><CalendarDays size={17} /></span>
              <div>
                <strong className="kpi-period">Today's Appointments</strong>
                <div className="kpi-value">{data.kpis.todaysAppointments.toLocaleString()}</div>
                <div className="kpi-upcoming">Upcoming: {data.kpis.upcomingAppointments}</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><CheckCircle2 size={17} /></span>
              <div>
                <strong className="kpi-period">Completed Appointments</strong>
                <div className="kpi-value">{(data.kpis.completedAppointments ?? data.kpis.completedConsultations).toLocaleString()}</div>
                <div className="kpi-bottom">Today</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><Mail size={17} /></span>
              <div>
                <strong className="kpi-period">Cancelled Appointments</strong>
                <div className="kpi-value">{data.kpis.cancelledAppointments.toLocaleString()}</div>
                <div className="kpi-bottom">This period</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><CreditCard size={17} /></span>
              <div>
                <strong className="kpi-period">Pending Payments</strong>
                <div className="kpi-value">{formatCurrency(data.kpis.pendingPayments, data.currency)}</div>
                <div className="kpi-bottom">Awaiting collection</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><CalendarDays size={17} /></span>
              <div>
                <strong className="kpi-period">Total Doctors</strong>
                <div className="kpi-value">{(data.kpis.totalDoctors ?? data.kpis.availableDoctors).toLocaleString()}</div>
                <div className="kpi-bottom">Active clinicians</div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><Wallet size={17} /></span>
              <div><strong className="kpi-period">Today's Revenue</strong><div className="kpi-value">{formatCurrency(data.kpis.todayRevenue, data.currency)}</div><div className="kpi-bottom">{data.kpis.todayPaymentCount || 0} payment transactions today</div></div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon"><ClipboardList size={17} /></span>
              <div><strong className="kpi-period">Today's Follow-ups</strong><div className="kpi-value">{(data.kpis.todayFollowUps || 0).toLocaleString()}</div><div className="kpi-bottom">Scheduled for today</div></div>
            </div>
          </section>
          
          <section className="dashboard-section dashboard-quick-actions" aria-label="Quick actions">
            <h2>Quick actions</h2>
            <div className="quick-action-links">
              <Link to="/app/patients"><Plus size={15} /> Add patient</Link>
              <Link to="/app/appointments"><CalendarDays size={15} /> Book appointment</Link>
              <Link to="/app/doctors"><Stethoscope size={15} /> Add doctor</Link>
              <Link to="/app/billing"><CreditCard size={15} /> Create invoice</Link>
            </div>
          </section>

          <section className="dashboard-section today-revenue-section" aria-labelledby="today-revenue-title">
            <div className="today-revenue-summary">
              <div>
                <span className="section-eyebrow">COLLECTED TODAY · AFTER REFUNDS</span>
                <h2 id="today-revenue-title">{formatCurrency(data.kpis.todayRevenue, data.currency)}</h2>
                <p>{data.kpis.todayPaymentCount || 0} payment transactions recorded today</p>
              </div>
              <Link to="/app/billing">View billing <ArrowRight size={14} /></Link>
            </div>
            {data.todayPayments?.length ? (
              <div className="today-revenue-transactions">
                {data.todayPayments.map((payment) => (
                  <div key={payment.id} className="today-revenue-transaction">
                    <span className="today-revenue-payment-icon"><CreditCard size={16} /></span>
                    <span className="today-revenue-payment-copy">
                      <strong>{payment.patientName || "Patient"}</strong>
                      <small>{payment.invoiceId} · {payment.method || "Payment"} · {timeLabel(payment.paidAt)}</small>
                    </span>
                    <strong className={payment.status === "refunded" ? "today-revenue-refund" : ""}>
                      {payment.status === "refunded" ? "−" : "+"}{formatCurrency(payment.amount, data.currency)}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="today-revenue-empty">No payments or refunds recorded today. Record a payment from an invoice in billing.</p>
            )}
          </section>


          <section className="dashboard-section" id="revenue-chart">
            <div className="appointment-schedule-heading">
              <div><h2>Revenue in selected range</h2><p>{selectedRangeLabel}</p></div>
            </div>
            <div className="statistics-chart">
              {hasRevenueData ? <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={(data.revenue?.current || []).map((item) => ({ ...item, label: compactDate(item.date, "daily") }))}>
                  <CartesianGrid stroke="#e4ebe0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="value" stroke="#16803c" fill="#16803c1a" />
                </AreaChart>
              </ResponsiveContainer> : <p className="small-empty chart-empty-state">No paid revenue or refunds were recorded for {selectedRangeLabel}.</p>}
            </div>
          </section>

          <section className="dashboard-section" id="appointment-schedule">
            <div className="appointment-schedule-heading">
              <div><h2>Today's Appointment Schedule</h2><p>Booked appointments and website requests with a preferred date today. Flexible requests received today are also included.</p></div>
              {scheduleHasMore && <button className="dashboard-see-more" type="button" aria-expanded={scheduleExpanded} aria-controls="today-appointment-rows" disabled={loading} onClick={() => setScheduleExpanded((expanded) => !expanded)}>{loading ? "Loading…" : scheduleExpanded ? "See less" : "See more"}</button>}
            </div>
            {scheduleRows.length ? (
              <div className="appointment-list">
                <div id="today-appointment-rows">
                  {visibleScheduleRows.map((item) => item.kind === "request" ? (
                    <div key={`request-${item.id}`} className="appointment-item website-appointment-request">
                      <span className="appointment-patient">{item.patientName}<small>{item.requestCode} · Website request</small></span>
                      <span className="appointment-doctor">Not yet assigned</span>
                      <span className="appointment-time">
                        {item.preferredPeriod ? `Preferred ${item.preferredPeriod}`
                          : item.preferredDate ? `Preferred ${dateOnlyLabel(item.preferredDate)}`
                            : `Flexible · received ${timeLabel(item.createdAt)}`}
                      </span>
                      <span className="appointment-status status-request">Request · {item.status}</span>
                    </div>
                  ) : (
                    <div key={`appointment-${item.id}`} className="appointment-item">
                      <span className="appointment-patient">{item.patientName}<small>{item.appointmentId}</small></span>
                      <span className="appointment-doctor">{item.doctorName}</span>
                      <span className="appointment-time">{item.startTime} - {item.endTime}</span>
                      <span className={`appointment-status status-${item.status}`}>{item.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : <p className="small-empty">No appointments or website requests for today.</p>}
          </section>

          <section className="dashboard-section recent-patient-registrations" id="recent-patients">
            <div className="recent-patients-heading">
              <div>
                <h2>Recent Patient Registrations</h2>
                <p>New patients in the selected date range</p>
              </div>
              {recentPatients.length > 0 && <span>{visibleRecentPatients.length} shown</span>}
              {patientsHaveMore && <button className="dashboard-see-more" type="button" aria-expanded={patientsExpanded} aria-controls="recent-patient-rows" disabled={loading} onClick={() => setPatientsExpanded((expanded) => !expanded)}>{loading ? "Loading…" : patientsExpanded ? "See less" : "See more"}</button>}
            </div>
            {recentPatients.length > 0 ? (
              <div className="recent-patients-list" id="recent-patient-rows">
                {visibleRecentPatients.map((patient) => (
                  <div key={patient.id} className="recent-patient-item">
                    <span className="recent-patient-avatar" aria-hidden="true">{patientInitials(patient.name)}</span>
                    <span className="recent-patient-copy">
                      <strong>{patient.name || "Unnamed patient"}</strong>
                      <small>{patient.patientId ? `Patient ID ${patient.patientId}` : "Patient record"}</small>
                    </span>
                    <span className="recent-patient-phone"><Phone size={14} />{patient.phone || "Phone not added"}</span>
                    <span className="recent-patient-date">
                      <small>REGISTERED</small>
                      <span>{registrationDateLabel(patient.createdAt)}</span>
                    </span>
                  </div>
                ))}
              </div>
            ) : <p className="small-empty">No recent patient registrations.</p>}
          </section>

          <section className="dashboard-section" id="recent-payments">
            <div className="appointment-schedule-heading">
              <div><h2>Recent Payments</h2><p>Latest recorded payment and refund transactions.</p></div>
              <Link to="/app/billing">View billing <ArrowRight size={14} /></Link>
            </div>
            {data.recentPayments?.length ? (
              <div className="appointment-list">
                {data.recentPayments.map((payment) => (
                  <div key={payment.id} className="appointment-item">
                    <span className="appointment-patient">{payment.patientName || "Patient"}<small>{payment.invoiceId}</small></span>
                    <span>{formatCurrency(payment.status === "refunded" ? -payment.amount : payment.amount, data.currency)} · {payment.method || "—"}</span>
                    <span>{dateLabel(payment.paidAt)}</span>
                    <span className="appointment-status">{payment.status === "refunded" ? "Refunded" : "Paid"}</span>
                  </div>
                ))}
              </div>
            ) : <p className="small-empty">No payment or refund transactions have been recorded yet.</p>}
          </section>

          <section className="dashboard-section" id="upcoming-follow-ups">
            <div className="appointment-schedule-heading">
              <div><h2>Upcoming patient follow-ups</h2><p>Scheduled visits from today onward.</p></div>
              <Link to="/app/follow-ups">View follow-ups <ArrowRight size={14} /></Link>
            </div>
            {data.upcomingFollowUps?.length ? (
              <div className="recent-patients-list">
                {data.upcomingFollowUps.map((followUp) => (
                  <div key={followUp.id} className="recent-patient-item">
                    <strong>{followUp.patientName}</strong>
                    <span>
                      {dateOnlyLabel(followUp.followUpDate)} · {followUp.doctorName || "No doctor assigned"}
                      {followUp.startTime ? ` · ${followUp.startTime}${followUp.endTime ? `–${followUp.endTime}` : ""}` : ""}
                    </span>
                    {followUp.phone && <small>{followUp.phone}</small>}
                    {followUp.notes && <small>{followUp.notes}</small>}
                    <small>Status: {followUp.status}</small>
                  </div>
                ))}
              </div>
            ) : <p className="small-empty">No scheduled follow-ups from today onward.</p>}
          </section>

          <section className="dashboard-section" id="patient-growth">
            <div className="appointment-schedule-heading">
              <div><h2>Patient registration growth</h2><p>{selectedRangeLabel}</p></div>
            </div>
            <div className="statistics-chart">
              {hasPatientGrowthData ? <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={data.patientGrowth || []}>
                  <CartesianGrid stroke="#e4ebe0" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(value) => compactDate(value, "daily")} tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="value" stroke="#0f766e" fill="#0f766e1a" />
                </AreaChart>
              </ResponsiveContainer> : <p className="small-empty chart-empty-state">No patient registrations were recorded for {selectedRangeLabel}.</p>}
            </div>
          </section>

          <section className="dashboard-section" id="appointment-statistics">
            <div className="appointment-schedule-heading">
              <div><h2>Appointment Statistics</h2><p>Booked appointments and website requests for {selectedRangeLabel}.</p></div>
            </div>
            <div className="statistics-chart">
              {hasAppointmentStatsData ? <ResponsiveContainer width="100%" height={250}>
                <BarChart data={appointmentStats} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#e4ebe0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={22} />
                  <YAxis tick={{ fill: "#687568", fontSize: 10 }} axisLine={false} tickLine={false} width={56} />
                  <Tooltip content={<AppointmentStatsTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="appointments" name="Booked appointments" fill="#16803c" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="websiteRequests" name="Website requests" fill="#d39a32" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer> : <p className="small-empty chart-empty-state">No booked appointments or website requests were recorded in the selected range.</p>}
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-skeleton" role="status" aria-label="Loading dashboard data">
      <div className="skeleton-kpis" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div className="dashboard-skeleton-card" key={index}>
            <span className="dashboard-skeleton-block dashboard-skeleton-icon" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-label" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-value" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-caption" />
          </div>
        ))}
      </div>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
        <div className="dashboard-skeleton-actions">
          {Array.from({ length: 4 }, (_, index) => <span className="dashboard-skeleton-block" key={index} />)}
        </div>
      </section>

      <section className="dashboard-section dashboard-skeleton-section dashboard-skeleton-revenue" aria-hidden="true">
        <div>
          <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-caption" />
          <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-revenue-value" />
          <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
        </div>
        <span className="dashboard-skeleton-block dashboard-skeleton-link" />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
        <span className="dashboard-skeleton-block dashboard-skeleton-chart" />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <div className="dashboard-skeleton-heading">
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
          </div>
          <span className="dashboard-skeleton-block dashboard-skeleton-link" />
        </div>
        <DashboardSkeletonRows count={3} />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <div className="dashboard-skeleton-heading">
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
          </div>
          <span className="dashboard-skeleton-block dashboard-skeleton-link" />
        </div>
        <DashboardSkeletonRows count={3} />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <div className="dashboard-skeleton-heading">
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
          </div>
          <span className="dashboard-skeleton-block dashboard-skeleton-link" />
        </div>
        <DashboardSkeletonRows count={2} />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <div className="dashboard-skeleton-heading">
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
          </div>
          <span className="dashboard-skeleton-block dashboard-skeleton-link" />
        </div>
        <DashboardSkeletonRows count={2} />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
        <span className="dashboard-skeleton-block dashboard-skeleton-chart" />
      </section>

      <section className="dashboard-section dashboard-skeleton-section" aria-hidden="true">
        <div className="dashboard-skeleton-heading">
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-subtitle" />
          </div>
        </div>
        <span className="dashboard-skeleton-block dashboard-skeleton-chart" />
      </section>
    </div>
  );
}

function DashboardSkeletonRows({ count }) {
  return (
    <div className="dashboard-skeleton-rows">
      {Array.from({ length: count }, (_, index) => (
        <div className="dashboard-skeleton-row" key={index}>
          <span className="dashboard-skeleton-block dashboard-skeleton-avatar" />
          <div>
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-row-title" />
            <span className="dashboard-skeleton-block dashboard-skeleton-line dashboard-skeleton-row-subtitle" />
          </div>
          <span className="dashboard-skeleton-block dashboard-skeleton-row-end" />
        </div>
      ))}
    </div>
  );
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const value = payload[0].value;
  return <div className="chart-tooltip"><strong>{value.toLocaleString()}</strong></div>;
}

function AppointmentStatsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <strong>{item.label}</strong>
      <span>Booked appointments: {item.appointments}</span>
      <span>Website requests: {item.websiteRequests}</span>
    </div>
  );
}