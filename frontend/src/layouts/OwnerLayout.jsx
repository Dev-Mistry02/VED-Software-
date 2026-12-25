import { useEffect, useState } from "react";
import {
  Bell,
  CalendarDays,
  History,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Stethoscope,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { getClinicSettings } from "../services/clinicSettingsService.js";
import { getWhatsAppOverview } from "../services/whatsappService.js";
import "../pages/owner/Settings.css";

const navigation = [
  { label: "Dashboard", to: "/app/dashboard", icon: LayoutDashboard },
  { label: "Appointments", to: "/app/appointments", icon: CalendarDays },
  { label: "Patients", to: "/app/patients", icon: Users },
  { label: "WhatsApp", to: "/app/whatsapp", icon: MessageCircle },
  { label: "Follow-ups", to: "/app/follow-ups", icon: Stethoscope },
  { label: "Reminder History", to: "/app/reminder-history", icon: History },
  { label: "Settings", to: "/app/settings", icon: Settings },
];

function isActiveRoute(pathname, to) {
  if (to === "/app/patients") return pathname.startsWith(to);
  if (to === "/app/reminder-history") return pathname === to;
  return pathname === to;
}

function getPageTitle(pathname) {
  if (pathname.startsWith("/app/patients")) return "Patients";
  const titles = {
    "/app/appointments": "Appointments",
    "/app/doctors": "Doctors",
    "/app/consultations": "Consultations",
    "/app/medical-records": "Medical Records",
    "/app/prescriptions": "Prescriptions",
    "/app/billing": "Billing",
    "/app/follow-ups": "Follow-ups",
    "/app/reports": "Reports",
    "/app/whatsapp": "WhatsApp",
    "/app/reminder-history": "Reminder History",
    "/app/settings": "Settings",
  };
  return titles[pathname] || "Dashboard";
}

function getInitials(value = "") {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "C";
}

export default function OwnerLayout() {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [whatsappStatus, setWhatsappStatus] = useState("Checking connection");
  const [whatsappConnected, setWhatsappConnected] = useState(false);
  const [clinicName, setClinicName] = useState("Clinic workspace");
  const [clinicLoadError, setClinicLoadError] = useState("");
  useEffect(() => {
    let active = true;
    getClinicSettings()
      .then((settings) => {
        if (active) setClinicName(settings.clinicName || "Clinic workspace");
      })
      .catch((requestError) => {
        if (active) setClinicLoadError(requestError.message);
      });
    getWhatsAppOverview()
      .then((overview) => {
        if (!active) return;
        const connected = Boolean(overview.account?.connected);
        setWhatsappConnected(connected);
        setWhatsappStatus(connected ? "Connected" : "Not connected");
      })
      .catch(() => {
        if (active) setWhatsappStatus("Status unavailable");
      });
    return () => { active = false; };
  }, []);

  const pageTitle = getPageTitle(location.pathname);
  const clinicInitials = getInitials(clinicName);

  return (
    <div className="owner-shell owner-shell-workspace">
      <div className="settings-screen workspace-screen">
        {mobileNavOpen && (
          <button
            className="settings-mobile-backdrop"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
        <aside className={`settings-sidebar${mobileNavOpen ? " mobile-open" : ""}`}>
          <div className="settings-brand">
            <Link to="/app/dashboard" aria-label="AppointFlow dashboard">
              <span className="settings-brand-icon"><CalendarDays size={19} /></span>
              <span className="settings-brand-copy"><strong>AppointFlow</strong><small>{clinicLoadError ? "Workspace details unavailable" : clinicName}</small></span>
            </Link>
            {mobileNavOpen && (
              <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}>
                <X size={19} />
              </button>
            )}
          </div>
          <nav className="settings-nav" aria-label="Main navigation">
            {navigation.map(({ label, to, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className={`settings-nav-link${isActiveRoute(location.pathname, to) ? " active" : ""}`}
                onClick={() => setMobileNavOpen(false)}
              >
                <Icon size={19} strokeWidth={1.8} />
                <span>{label}</span>
                {to === "/app/whatsapp" && whatsappConnected && (
                  <span className="settings-nav-dot" aria-label="Connected" />
                )}
              </Link>
            ))}
          </nav>
          <div className="settings-sidebar-status">
            <div className="settings-sidebar-status-title">
              <MessageCircle size={16} />
              <strong>WhatsApp Cloud API</strong>
            </div>
            <p>
              <span className={`settings-status-dot${whatsappConnected ? " connected" : ""}`} />
              {whatsappStatus}
            </p>
          </div>
        </aside>

        <div className="settings-main">
          <header className="settings-topbar">
            <div className="settings-topbar-title">
              <button
                type="button"
                className="settings-menu-button"
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu size={21} />
              </button>
              <strong>{pageTitle}</strong>
            </div>
            <label className="settings-global-search">
              <Search size={17} />
              <input
                type="search"
                aria-label="Global search"
                placeholder="Search patient or phone..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </label>
            <div className="settings-topbar-actions">
              <Link to="/app/dashboard#action-required" className="settings-icon-button" aria-label="Notifications">
                <Bell size={19} /><i />
              </Link>
              <Link to="/app/settings" className="settings-icon-button" aria-label="Settings">
                <Settings size={19} />
              </Link>
              <div className="settings-admin">
                <span>{clinicInitials}</span>
                <div><strong>{clinicName}</strong><small>Clinic administrator</small></div>
              </div>
            </div>
          </header>
          <Outlet context={{ searchQuery, setSearchQuery }} />
        </div>
      </div>
    </div>
  );
}
