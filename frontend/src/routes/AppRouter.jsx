import { Navigate, Route, Routes } from "react-router-dom";
import Dashboard from "../pages/owner/Dashboard.jsx";
import OwnerLayout from "../layouts/OwnerLayout.jsx";
import Patients from "../pages/owner/Patients.jsx";
import ClinicPatientProfile from "../pages/owner/ClinicPatientProfile.jsx";
import WhatsAppManagement from "../pages/owner/WhatsAppManagement.jsx";
import Doctors from "../pages/owner/Doctors.jsx";
import Consultations from "../pages/owner/Consultations.jsx";
import Prescriptions from "../pages/owner/Prescriptions.jsx";
import Appointments from "../pages/owner/Appointments.jsx";
import ClinicBilling from "../pages/owner/ClinicBilling.jsx";
import FollowUps from "../pages/owner/FollowUps.jsx";
import Reports from "../pages/owner/Reports.jsx";
import Settings from "../pages/owner/Settings.jsx";
import PatientSite from "../pages/public/PatientSite.jsx";
export default function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<PatientSite />} />
      <Route path="/clinic/ved" element={<PatientSite />} />
      <Route path="/app" element={<OwnerLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="patients" element={<Patients />} />
        <Route path="patients/:patientId" element={<ClinicPatientProfile />} />
        <Route path="doctors" element={<Doctors />} />
        <Route path="appointments" element={<Appointments />} />
        <Route path="consultations" element={<Consultations />} />
        <Route path="medical-records" element={<Consultations />} />
        <Route path="prescriptions" element={<Prescriptions />} />
        <Route path="billing" element={<ClinicBilling />} />
        <Route path="follow-ups" element={<FollowUps />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="whatsapp" element={<WhatsAppManagement />} />
        <Route path="reminder-history" element={<WhatsAppManagement />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
