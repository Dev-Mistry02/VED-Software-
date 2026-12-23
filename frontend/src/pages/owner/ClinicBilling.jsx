import { useCallback, useEffect, useState } from "react";
import { Banknote, CreditCard, Plus, Printer, RefreshCw, X } from "lucide-react";
import { addInvoicePayment, createInvoice, listInvoices, refundInvoice } from "../../services/clinicBillingService.js";
import { listPatients } from "../../services/patientsService.js";
import { listDoctors } from "../../services/doctorsService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { SkeletonRows } from "../../components/common/Skeletons.jsx";
import "./ClinicBilling.css";

const EMPTY_FORM = {
  patientId: "", doctorId: "", consultationFee: "0", treatmentCharges: "0",
  medicineCharges: "0", otherCharges: "0", discount: "0", tax: "0", notes: "",
};

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function printInvoice(invoice, toast) {
  const popup = window.open("", "_blank");
  if (!popup) {
    toast.error("Allow pop-ups to print this invoice.");
    return;
  }
  popup.opener = null;
  const rows = (invoice.items || []).map((item) => `<tr><td>${escapeHtml(item.description)}</td><td>${item.quantity}</td><td>${money(item.amount)}</td></tr>`).join("");
  popup.document.write(`<!doctype html><html><head><title>${escapeHtml(invoice.invoiceId)}</title><style>body{font:15px Arial,sans-serif;max-width:760px;margin:40px auto;color:#222}header{border-bottom:2px solid #222;padding-bottom:16px;margin-bottom:24px}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}.total{text-align:right;font-size:18px;font-weight:bold}.signature{margin-top:90px;border-top:1px solid #777;width:240px;padding-top:8px}</style></head><body><header><h1>Clinic Invoice</h1><div>Invoice: ${escapeHtml(invoice.invoiceId)}</div><div>Patient: ${escapeHtml(invoice.patientName)}</div><div>Appointment: ${escapeHtml(invoice.appointmentCode || "—")}</div></header><table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${rows}<tr><td>Consultation fee</td><td>1</td><td>${money(invoice.consultationFee)}</td></tr><tr><td>Treatment charges</td><td>1</td><td>${money(invoice.treatmentCharges)}</td></tr><tr><td>Medicine charges</td><td>1</td><td>${money(invoice.medicineCharges)}</td></tr></tbody></table><p class="total">Total ${money(invoice.totalAmount)}</p><p>Paid ${money(invoice.paidAmount)} · Balance ${money(invoice.balance)}</p><div class="signature">Doctor signature</div><script>window.print()</script></body></html>`);
  popup.document.close();
  toast.success("Invoice opened for printing.");
}

export default function ClinicBilling() {
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState("");
  const [activeInvoice, setActiveInvoice] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [items, setItems] = useState([{ description: "", quantity: 1, unitPrice: "" }]);
  const [payment, setPayment] = useState({ amount: "", method: "cash", reference: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [invoiceRows, patientResult, doctorResult] = await Promise.all([
        listInvoices({ status }),
        listPatients({ status: "active", pageSize: 200 }),
        listDoctors({ status: "active" }),
      ]);
      setInvoices(invoiceRows);
      setPatients(patientResult.patients || []);
      setDoctors(doctorResult.doctors || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { void load(); }, [load]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setItems([{ description: "", quantity: 1, unitPrice: "" }]);
    setModal("create");
  }

  async function submitInvoice(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await createInvoice({ ...form, items: items.filter((item) => item.description.trim() && Number(item.unitPrice) >= 0) });
      toast.success("Invoice created.");
      setModal("");
      await load();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function submitPayment(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await addInvoicePayment(activeInvoice.invoiceId, { ...payment, amount: Number(payment.amount) });
      toast.success("Payment recorded.");
      setModal("");
      await load();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function doRefund(invoice) {
    const rawAmount = window.prompt(`Refund amount (maximum ${money(invoice.paidAmount)}):`, String(invoice.paidAmount));
    if (rawAmount === null) return;
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > invoice.paidAmount) {
      setError("Enter a valid refund amount within the paid balance.");
      toast.error("Enter a valid refund amount within the paid balance.");
      return;
    }
    if (!window.confirm(`Record a refund of ${money(amount)} for ${invoice.invoiceId}?`)) return;
    try {
      await refundInvoice(invoice.invoiceId, { amount });
      toast.success("Refund recorded.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
      toast.error(requestError.message);
    }
  }

  return (
    <main className="dashboard-content clinic-billing-page">
      <header className="dashboard-heading">
        <div><div className="dashboard-date"><Banknote size={14} /> BILLING</div><h1>Invoices and payments</h1><p>Create invoices, collect partial payments, and track balances.</p></div>
        <button type="button" className="patients-primary-button" onClick={openCreate}><Plus size={16} /> Create invoice</button>
      </header>
      {error && <div className="dashboard-error" role="alert"><X size={18} /><div><strong>Billing action failed</strong><span>{error}</span></div></div>}
      <section className="dashboard-section">
        <div className="appointment-filters">
          <label>Status <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All invoices</option><option value="unpaid">Pending</option><option value="partially-paid">Partially paid</option><option value="paid">Paid</option><option value="refunded">Refunded</option><option value="cancelled">Cancelled</option></select></label>
          <button className="billing-refresh-button" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={14} /> Refresh</button>
        </div>
        {loading ? <div role="status" aria-label="Loading invoices"><SkeletonRows rows={5} /></div> : invoices.length === 0 ? <p className="small-empty">No invoices found.</p> : (
          <div className="appointment-list">
            {invoices.map((invoice) => (
              <article className="appointment-item billing-invoice-item" key={invoice.id}>
                <span className="appointment-patient">{invoice.patientName}<small>{invoice.invoiceId}</small></span>
                <span>{formatInvoiceDate(invoice.consultationDate)}</span>
                <span>Total {money(invoice.totalAmount)}<small>Paid {money(invoice.paidAmount)} · Due {money(invoice.balance)}</small></span>
                <span className={`appointment-status status-${invoice.status}`}>{invoice.status}</span>
                <div className="appointment-actions billing-invoice-actions">
                  <button type="button" onClick={() => printInvoice(invoice, toast)}><Printer size={14} /> Print / PDF</button>
                  {invoice.balance > 0 && !["cancelled", "refunded"].includes(invoice.status) && <button type="button" onClick={() => { setActiveInvoice(invoice); setPayment({ amount: String(invoice.balance), method: "cash", reference: "" }); setModal("payment"); }}><CreditCard size={14} /> Record payment</button>}
                  {invoice.paidAmount > 0 && invoice.status !== "cancelled" && <button type="button" onClick={() => void doRefund(invoice)}>Refund</button>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {modal === "create" && (
        <div className="consultation-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(""); }}>
          <section className="consultation-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-create-title">
            <div className="consultation-modal-heading"><div><span className="modal-eyebrow">BILLING</span><h2 id="invoice-create-title">Create invoice</h2></div><button type="button" aria-label="Close dialog" onClick={() => setModal("")}><X size={18} /></button></div>
            <form className="consultation-form" onSubmit={submitInvoice}>
              <label>Patient<select required value={form.patientId} onChange={(event) => setForm((value) => ({ ...value, patientId: event.target.value }))}><option value="">Select patient</option>{patients.map((patient) => <option key={patient.id} value={patient.patientId}>{patient.name} · {patient.patientId}</option>)}</select></label>
              <label>Doctor<select value={form.doctorId} onChange={(event) => setForm((value) => ({ ...value, doctorId: event.target.value }))}><option value="">Select doctor (optional)</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.doctorId}>{doctor.name}</option>)}</select></label>
              <div className="form-grid">
                {["consultationFee", "treatmentCharges", "medicineCharges", "otherCharges", "discount", "tax"].map((key) => <label key={key}>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}<input type="number" min="0" step="0.01" value={form[key]} onChange={(event) => setForm((value) => ({ ...value, [key]: event.target.value }))} /></label>)}
              </div>
              <h3>Additional items</h3>
              {items.map((item, index) => <div className="form-grid billing-line-item" key={index}>
                <label>Description<input value={item.description} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} /></label>
                <label>Quantity<input type="number" min="1" value={item.quantity} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} /></label>
                <label>Unit price<input type="number" min="0" step="0.01" value={item.unitPrice} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, unitPrice: event.target.value } : row))} /></label>
                <button className="billing-remove-item" type="button" aria-label="Remove item" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}><X size={14} /></button>
              </div>)}
              <button className="billing-add-item" type="button" onClick={() => setItems((current) => [...current, { description: "", quantity: 1, unitPrice: "" }])}><Plus size={14} /> Add item</button>
              <label>Notes<textarea rows="2" value={form.notes} onChange={(event) => setForm((value) => ({ ...value, notes: event.target.value }))} /></label>
              {error && <p role="alert">{error}</p>}
              <div className="consultation-form-actions"><button type="button" onClick={() => setModal("")}>Cancel</button><button type="submit" disabled={saving}>{saving ? "Saving…" : "Create invoice"}</button></div>
            </form>
          </section>
        </div>
      )}
      {modal === "payment" && activeInvoice && (
        <div className="consultation-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(""); }}>
          <section className="consultation-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-payment-title">
            <div className="consultation-modal-heading"><div><span className="modal-eyebrow">{activeInvoice.invoiceId}</span><h2 id="invoice-payment-title">Record payment</h2></div><button type="button" aria-label="Close dialog" onClick={() => setModal("")}><X size={18} /></button></div>
            <form className="consultation-form" onSubmit={submitPayment}>
              <label>Amount<input type="number" min="0.01" max={activeInvoice.balance} step="0.01" required value={payment.amount} onChange={(event) => setPayment((value) => ({ ...value, amount: event.target.value }))} /></label>
              <label>Method<select value={payment.method} onChange={(event) => setPayment((value) => ({ ...value, method: event.target.value }))}>{["cash", "upi", "card", "bank-transfer", "other"].map((method) => <option key={method} value={method}>{method.replace("-", " ")}</option>)}</select></label>
              <label>Reference<input maxLength="120" value={payment.reference} onChange={(event) => setPayment((value) => ({ ...value, reference: event.target.value }))} /></label>
              <div className="consultation-form-actions"><button type="button" onClick={() => setModal("")}>Cancel</button><button type="submit" disabled={saving}>{saving ? "Saving…" : "Save payment"}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

function formatInvoiceDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}
