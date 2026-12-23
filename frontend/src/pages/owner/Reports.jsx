import { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { downloadReportCsv, getReport } from "../../services/reportsService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonTableRows } from "../../components/common/Skeletons.jsx";

const REPORTS = [
  ["appointments", "Appointments"],
  ["patients", "Patient registrations"],
  ["doctor-wise", "Doctor-wise appointments"],
  ["revenue", "Revenue"],
  ["pending-payments", "Pending payments"],
  ["cancelled-appointments", "Cancelled appointments"],
  ["follow-ups", "Follow-ups"],
];

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function Reports() {
  const toast = useToast();
  const [type, setType] = useState("appointments");
  const [from, setFrom] = useState(localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(localDate());
  const [result, setResult] = useState({ columns: [], rows: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const params = { type, from, to };
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setResult(await getReport(params));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [type, from, to]);

  useEffect(() => { void load(); }, [load]);

  async function exportCsv() {
    setError("");
    try {
      const blob = await downloadReportCsv(params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `clinic-${type}-${from}-${to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Report exported.");
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  return (
    <main className="dashboard-content">
      <header className="dashboard-heading"><div><div className="dashboard-date">ANALYTICS</div><h1>Reports</h1><p>Review clinic activity and export date-filtered records.</p></div></header>
      {error && <div className="dashboard-error" role="alert"><strong>Report failed</strong><span>{error}</span></div>}
      <section className="dashboard-section">
        <div className="appointment-filters">
          <label>Report <select value={type} onChange={(event) => setType(event.target.value)}>{REPORTS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label>From <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>To <input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label>
          <button type="button" onClick={() => void exportCsv()}><Download size={14} /> Export CSV</button>
          <button type="button" onClick={() => { toast.success("Opening print dialog."); window.print(); }}><Printer size={14} /> Print / PDF</button>
        </div>
        {loading ? <div className="patients-table-wrap" role="status" aria-label="Loading report"><table className="patients-table"><thead><tr>{Array.from({ length: 6 }, (_, index) => <th key={index}><span className="app-skeleton-block app-skeleton-line" /></th>)}</tr></thead><tbody><SkeletonTableRows rows={7} columns={6} /></tbody></table></div> : result.rows.length === 0 ? <p className="small-empty">No records were found for this report and date range.</p> : (
          <div className="patients-table-wrap">
            <table className="patients-table">
              <thead><tr>{result.columns.map((column) => <th key={column}>{column.replaceAll(/([A-Z])/g, " $1")}</th>)}</tr></thead>
              <tbody>{result.rows.map((row, index) => <tr key={row.id || row.appointmentId || row.invoiceId || row.patientId || index}>{result.columns.map((column) => <td key={column}>{String(row[column] ?? "—")}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
