import api from "./api.js";

export async function listInvoices(filters) {
  const { data } = await api.get("/api/clinic/billing", { params: filters });
  return data.invoices;
}

export async function createInvoice(input) {
  const { data } = await api.post("/api/clinic/billing", input);
  return data.invoice;
}

export async function addInvoicePayment(invoiceId, input) {
  const { data } = await api.post(`/api/clinic/billing/${encodeURIComponent(invoiceId)}/payments`, input);
  return data.invoice;
}

export async function refundInvoice(invoiceId, input) {
  const { data } = await api.post(`/api/clinic/billing/${encodeURIComponent(invoiceId)}/refunds`, input);
  return data.invoice;
}
