import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../../context/AppContext";
import { api } from "../../api";
import "./BusinessReport.css";

const TABS = [
  ["overview", "Business Overview"],
  ["transactions", "All Transactions"],
  ["modes", "Payment Mode Summary"],
  ["patients", "Patient-wise Payments"],
  ["outstanding", "Outstanding Dues"],
  ["daily", "Daily Collections"],
  ["staff", "Staff-wise Collections"],
  ["doctors", "Doctor-wise Business"],
  ["tests", "Test-wise Revenue"],
  ["adjustments", "Discounts & Refunds"],
];
const MODES = [
  "Cash",
  "UPI",
  "Debit Card",
  "Credit Card",
  "Bank Transfer",
  "Online Payment",
  "Cheque",
  "Other",
];
const PRESETS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["thisWeek", "This Week"],
  ["lastWeek", "Last Week"],
  ["thisMonth", "This Month"],
  ["lastMonth", "Last Month"],
  ["financialYear", "This Financial Year"],
  ["custom", "Custom range"],
];
const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
const dateTime = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(value))
    : "Not Recorded";
const dateOnly = (value) =>
  value
    ? new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(new Date(value))
    : "Not Recorded";
const patientLabel = (patient) =>
  patient
    ? `${patient.patientNumber || "—"} · ${[patient.title, patient.name].filter(Boolean).join(" ")}`
    : "Not Recorded";
const requestId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function HistoryModal({ invoiceId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api
      .getPaymentHistory(invoiceId)
      .then((result) => live && setData(result))
      .catch(
        (err) =>
          live && setError(err.message || "Could not load payment history."),
      );
    return () => {
      live = false;
    };
  }, [invoiceId]);
  return (
    <div className="business-modal-backdrop" onMouseDown={onClose}>
      <section
        className="business-modal"
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">PAYMENT HISTORY</span>
            <h2>{data?.invoice?.invoiceNumber || "Loading…"}</h2>
          </div>
          <button className="secondary" onClick={onClose}>
            Close
          </button>
        </header>
        {error && <p className="business-error">{error}</p>}
        {!data && !error && (
          <p className="business-loading">Loading transaction timeline…</p>
        )}
        {data && (
          <>
            <div className="history-total">
              <span>
                Original bill <b>{money(data.invoice.total)}</b>
              </span>
              <span>
                Net payable <b>{money(data.invoice.netPayable)}</b>
              </span>
              <span>
                Current balance <b>{money(data.invoice.pending)}</b>
              </span>
            </div>
            <ol className="payment-timeline">
              {data.timeline.length ? (
                data.timeline.map((entry) => (
                  <li
                    className={entry.kind === "Refund" ? "refund" : ""}
                    key={entry.id}
                  >
                    <div>
                      <b>
                        {entry.kind} · {entry.method}
                      </b>
                      <small>
                        {dateTime(entry.paidAt)} · Ref: {entry.reference}
                      </small>
                      <small>
                        Collected by:{" "}
                        {entry.receivedBy?.name ||
                          entry.receivedBy?.username ||
                          "Not Recorded"}
                      </small>
                    </div>
                    <div>
                      <b>
                        {entry.kind === "Refund" ? "-" : "+"}
                        {money(entry.amount)}
                      </b>
                      <small>Balance: {money(entry.balanceAfter)}</small>
                    </div>
                  </li>
                ))
              ) : (
                <li className="empty">
                  No payment transaction is recorded for this invoice.
                </li>
              )}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}

function PaymentModal({ invoice, refund = false, onClose, onSaved }) {
  const [amount, setAmount] = useState(
    refund ? invoice.received : invoice.pending,
  );
  const [method, setMethod] = useState(refund ? "Other" : "Cash");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        amount: Number(amount),
        method,
        reference,
        clientRequestId: requestId(),
      };
      if (refund) await api.recordRefund(invoice.id, payload);
      else await api.recordPayment(invoice.id, payload);
      onSaved();
    } catch (err) {
      setError(err.message || "Transaction could not be recorded.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="business-modal-backdrop" onMouseDown={onClose}>
      <form
        className="business-modal payment-dialog"
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <span className="eyebrow">
              {refund ? "REFUND" : "RECEIVE PAYMENT"}
            </span>
            <h2>{invoice.invoiceNumber}</h2>
            <p>{patientLabel(invoice.patient)}</p>
          </div>
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="payment-dialog-summary">
          <span>
            Net payable <b>{money(invoice.netPayable)}</b>
          </span>
          <span>
            Received <b>{money(invoice.received)}</b>
          </span>
          <span>
            {refund ? "Refundable" : "Pending"}{" "}
            <b>{money(refund ? invoice.received : invoice.pending)}</b>
          </span>
        </div>
        <label>
          Amount
          <input
            required
            type="number"
            min="0.01"
            max={refund ? invoice.received : invoice.pending}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          Payment mode
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {MODES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Transaction / reference ID
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Optional reference"
          />
        </label>
        {error && <p className="business-error">{error}</p>}
        <button disabled={saving}>
          {saving ? "Saving…" : refund ? "Record refund" : "Record payment"}
        </button>
      </form>
    </div>
  );
}

function TransactionTable({ rows, onHistory }) {
  return (
    <section className="panel business-table-panel">
      <h2>Payment transactions</h2>
      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th>Date & time (IST)</th>
              <th>Invoice</th>
              <th>Patient</th>
              <th>Mode</th>
              <th>Reference</th>
              <th>Amount</th>
              <th>Collected by</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>{dateTime(row.paidAt)}</td>
                  <td>{row.invoice?.invoiceNumber || "Not Recorded"}</td>
                  <td>{patientLabel(row.invoice?.patientId)}</td>
                  <td>
                    <span className="business-pill">
                      {row.kind} · {row.method}
                    </span>
                  </td>
                  <td>{row.reference}</td>
                  <td
                    className={
                      row.kind === "Refund"
                        ? "amount-negative"
                        : "amount-positive"
                    }
                  >
                    {row.kind === "Refund" ? "-" : "+"}
                    {money(row.amount)}
                  </td>
                  <td>
                    {row.receivedBy?.name ||
                      row.receivedBy?.username ||
                      "Not Recorded"}
                  </td>
                  <td>
                    <button
                      className="secondary small"
                      onClick={() => onHistory(row.invoice?._id)}
                    >
                      History
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="8" className="empty">
                  No transactions match the filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function InvoiceTable({ rows, onHistory, onRefund }) {
  return (
    <section className="panel business-table-panel">
      <h2>Patient-wise payment details</h2>
      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th>Patient</th>
              <th>Invoice</th>
              <th>Tests</th>
              <th>Gross</th>
              <th>Discount</th>
              <th>Received</th>
              <th>Pending</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <b>{patientLabel(row.patient)}</b>
                    <small>{row.patient?.mobile || "No mobile"}</small>
                  </td>
                  <td>
                    {row.invoiceNumber}
                    <small>{dateOnly(row.issuedAt)}</small>
                  </td>
                  <td>{row.tests?.join(", ") || "Not Recorded"}</td>
                  <td>{money(row.total)}</td>
                  <td>{money(row.discount)}</td>
                  <td>{money(row.received)}</td>
                  <td>{money(row.pending)}</td>
                  <td>
                    <span
                      className={`business-status ${row.status.toLowerCase()}`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="secondary small"
                      onClick={() => onHistory(row.id)}
                    >
                      History
                    </button>
                    {onRefund && row.received > 0 && (
                      <button
                        className="secondary small"
                        onClick={() => onRefund(row)}
                      >
                        Refund
                      </button>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="9" className="empty">
                  No invoice matches the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function OutstandingTable({ rows, onHistory, onPay }) {
  return (
    <section className="panel business-table-panel">
      <h2>Outstanding dues</h2>
      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th>Patient</th>
              <th>Invoice</th>
              <th>Net payable</th>
              <th>Received</th>
              <th>Due</th>
              <th>Last payment</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>{patientLabel(row.patient)}</td>
                  <td>{row.invoiceNumber}</td>
                  <td>{money(row.netPayable)}</td>
                  <td>{money(row.received)}</td>
                  <td className="amount-negative">{money(row.pending)}</td>
                  <td>{dateTime(row.lastPaymentAt)}</td>
                  <td>
                    <button className="small" onClick={() => onPay(row)}>
                      Receive payment
                    </button>
                    <button
                      className="secondary small"
                      onClick={() => onHistory(row.id)}
                    >
                      History
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="7" className="empty">
                  There are no outstanding dues for these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function DailyTable({ rows }) {
  return (
    <section className="panel business-table-panel">
      <h2>Daily collection register</h2>
      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Transactions</th>
              <th>Received</th>
              <th>Refunds</th>
              <th>Net collection</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.date}>
                  <td>{dateOnly(`${row.date}T00:00:00+05:30`)}</td>
                  <td>{row.transactions}</td>
                  <td>{money(row.received)}</td>
                  <td>{money(row.refunds)}</td>
                  <td>
                    <b>{money(row.net)}</b>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="empty">
                  No collection is recorded in this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function SummaryTable({ title, rows, amountKey, countKey }) {
  return (
    <section className="panel business-table-panel">
      <h2>{title}</h2>
      <div className="table-scroll">
        <table className="app-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Count</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((row) => (
                <tr key={row.name}>
                  <td>{row.name}</td>
                  <td>{row[countKey]}</td>
                  <td>
                    <b>{money(row[amountKey])}</b>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="3" className="empty">
                  No data is recorded in this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PaymentModeSummary({ rows }) {
  return (
    <section className="business-mode-grid" aria-label="Payment mode summary">
      {MODES.map((method) => {
        const row = rows.find((item) => item.method === method);
        const count = row?.count ?? 0;
        return (
          <article key={method} className={count > 0 ? "has-payments" : ""}>
            <h3>{method}</h3>
            <strong>{money(row?.amount)}</strong>
            <small>
              {count} {count === 1 ? "transaction" : "transactions"}
            </small>
          </article>
        );
      })}
    </section>
  );
}

export default function BusinessReport() {
  const { currentUser } = useApp();
  const [tab, setTab] = useState("overview");
  const [filters, setFilters] = useState({
    datePreset: "thisMonth",
    patientName: "",
    invoiceNumber: "",
    paymentMode: "All",
    paymentStatus: "All",
    startDate: "",
    endDate: "",
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyId, setHistoryId] = useState(null);
  const [paymentInvoice, setPaymentInvoice] = useState(null);
  const [refundInvoice, setRefundInvoice] = useState(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api.getBusinessReport(filters));
    } catch (err) {
      setError(err.message || "Business report could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [filters]);
  useEffect(() => {
    load();
  }, [load]);
  const setFilter = (name, value) =>
    setFilters((current) => ({ ...current, [name]: value }));
  const reset = () =>
    setFilters({
      datePreset: "thisMonth",
      patientName: "",
      invoiceNumber: "",
      paymentMode: "All",
      paymentStatus: "All",
      startDate: "",
      endDate: "",
    });
  const canRefund = ["administrator", "billing"].includes(currentUser?.role);
  const exported = useMemo(
    () =>
      !data
        ? []
        : [
            [
              "Invoice",
              "Patient",
              "Gross bill",
              "Discount",
              "Net payable",
              "Received",
              "Pending",
              "Status",
            ],
            ...data.invoices.map((row) => [
              row.invoiceNumber,
              patientLabel(row.patient),
              row.total,
              row.discount,
              row.netPayable,
              row.received,
              row.pending,
              row.status,
            ]),
          ],
    [data],
  );
  const closeTransaction = () => {
    setPaymentInvoice(null);
    setRefundInvoice(null);
    load();
  };
  const openRecords = (target, updates = {}) => {
    setFilters((current) => ({ ...current, ...updates }));
    setTab(target);
  };
  const overview = data?.overview;
  return (
    <div className="page-container business-container">
      <header className="page-head business-page-head">
        <div>
          <span className="eyebrow">FINANCE / BUSINESS REPORTS</span>
          <h1>Business Reports & Payment Management</h1>
          <p>
            Database-backed billing, collections and outstanding balances. All
            times are shown in IST.
          </p>
        </div>
      </header>
      <section className="business-filter-bar panel">
        <label>
          Date range
          <select
            value={filters.datePreset}
            onChange={(e) => setFilter("datePreset", e.target.value)}
          >
            {PRESETS.map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {filters.datePreset === "custom" && (
          <>
            <label>
              From
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => setFilter("startDate", e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => setFilter("endDate", e.target.value)}
              />
            </label>
          </>
        )}
        <label>
          Patient
          <input
            value={filters.patientName}
            placeholder="Name, ID or mobile"
            onChange={(e) => setFilter("patientName", e.target.value)}
          />
        </label>
        <label>
          Invoice
          <input
            value={filters.invoiceNumber}
            placeholder="Invoice number"
            onChange={(e) => setFilter("invoiceNumber", e.target.value)}
          />
        </label>
        <label>
          Mode
          <select
            value={filters.paymentMode}
            onChange={(e) => setFilter("paymentMode", e.target.value)}
          >
            <option>All</option>
            {MODES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={filters.paymentStatus}
            onChange={(e) => setFilter("paymentStatus", e.target.value)}
          >
            <option>All</option>
            <option>Paid</option>
            <option>Partially Paid</option>
            <option>Unpaid</option>
            <option>Refunded</option>
          </select>
        </label>
        <div className="business-filter-actions">
          <button className="secondary" onClick={reset}>
            Clear
          </button>
          <button className="secondary" onClick={load}>
            Refresh
          </button>
          <button
            className="secondary"
            onClick={() => download(exported, "SKDC-business-report.csv")}
          >
            CSV
          </button>
          <button
            className="secondary"
            onClick={() => download(exported, "SKDC-business-report.xls", true)}
          >
            Excel
          </button>
          <button onClick={() => window.print()}>Print / PDF</button>
        </div>
      </section>
      <nav className="business-tabs">
        {TABS.map(([id, label]) => (
          <button
            type="button"
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
            key={id}
          >
            {label}
          </button>
        ))}
      </nav>
      {loading && (
        <section className="panel business-loading">
          Loading financial records…
        </section>
      )}
      {error && <section className="panel business-error">{error}</section>}
      {!loading && !error && data && (
        <>
          {tab === "overview" && (
            <Overview overview={overview} data={data} onOpen={openRecords} />
          )}
          {tab === "transactions" && (
            <TransactionTable
              rows={data.transactions.rows}
              onHistory={setHistoryId}
            />
          )}
          {tab === "modes" && <PaymentModeSummary rows={data.paymentModes} />}
          {tab === "patients" && (
            <InvoiceTable rows={data.invoices} onHistory={setHistoryId} />
          )}
          {tab === "outstanding" && (
            <OutstandingTable
              rows={data.outstanding}
              onHistory={setHistoryId}
              onPay={setPaymentInvoice}
            />
          )}
          {tab === "daily" && <DailyTable rows={data.dailyCollections} />}
          {tab === "staff" && (
            <SummaryTable
              title="Staff-wise collections"
              rows={data.charts.staffCollections}
              amountKey="amount"
              countKey="count"
            />
          )}
          {tab === "doctors" && (
            <SummaryTable
              title="Doctor-wise business"
              rows={data.charts.doctorRevenue}
              amountKey="amount"
              countKey="invoices"
            />
          )}
          {tab === "tests" && (
            <SummaryTable
              title="Test-wise revenue"
              rows={data.charts.testRevenue}
              amountKey="amount"
              countKey="count"
            />
          )}
          {tab === "adjustments" && (
            <section className="panel business-adjustments">
              <h2>Discounts & Refunds</h2>
              <div className="business-adjustment-cards">
                <span>
                  Discount given <b>{money(overview.totalDiscount)}</b>
                </span>
                <span>
                  Refunds issued <b>{money(overview.totalRefund)}</b>
                </span>
              </div>
              <InvoiceTable
                rows={data.invoices.filter(
                  (row) => row.discount > 0 || row.refunded > 0,
                )}
                onHistory={setHistoryId}
                onRefund={canRefund ? setRefundInvoice : null}
              />
            </section>
          )}
        </>
      )}
      {historyId && (
        <HistoryModal
          invoiceId={historyId}
          onClose={() => setHistoryId(null)}
        />
      )}
      {paymentInvoice && (
        <PaymentModal
          invoice={paymentInvoice}
          onClose={() => setPaymentInvoice(null)}
          onSaved={closeTransaction}
        />
      )}
      {refundInvoice && (
        <PaymentModal
          invoice={refundInvoice}
          refund
          onClose={() => setRefundInvoice(null)}
          onSaved={closeTransaction}
        />
      )}
    </div>
  );
}

function Overview({ overview, data, onOpen }) {
  const cards = [
    [
      "Today’s total billing",
      overview.todayBilling,
      "patients",
      { datePreset: "today" },
    ],
    [
      "Today’s received payment",
      overview.todayReceived,
      "transactions",
      { datePreset: "today" },
    ],
    [
      "Today’s pending payment",
      overview.todayPending,
      "outstanding",
      { datePreset: "today" },
    ],
    ["Total revenue", overview.totalReceived, "transactions", {}],
    ["Total outstanding dues", overview.totalOutstanding, "outstanding", {}],
    ["Total discount given", overview.totalDiscount, "adjustments", {}],
    ["Total refund amount", overview.totalRefund, "adjustments", {}],
    ["Total patients", overview.totalPatients, "patients", {}, true],
    [
      "Fully paid bills",
      overview.fullyPaidBills,
      "patients",
      { paymentStatus: "Paid" },
      true,
    ],
    [
      "Partially paid bills",
      overview.partiallyPaidBills,
      "patients",
      { paymentStatus: "Partially Paid" },
      true,
    ],
    [
      "Unpaid bills",
      overview.unpaidBills,
      "patients",
      { paymentStatus: "Unpaid" },
      true,
    ],
    [
      "Refunded bills",
      overview.refundedBills,
      "patients",
      { paymentStatus: "Refunded" },
      true,
    ],
  ];
  const highest = Math.max(
    ...data.charts.revenueTrend.map((row) => row.received),
    1,
  );
  return (
    <>
      <section className="business-metrics-grid">
        {cards.map(([label, value, target, filters, count]) => (
          <button
            type="button"
            className="business-metric-card"
            onClick={() => onOpen(target, filters)}
            key={label}
          >
            <span>{label}</span>
            <b>{count ? value : money(value)}</b>
            <small>View records →</small>
          </button>
        ))}
      </section>
      <section className="business-grid-two">
        <article className="panel business-chart">
          <h2>Collection trend</h2>
          {data.charts.revenueTrend.length ? (
            data.charts.revenueTrend.map((row) => (
              <div className="business-bar-row" key={row.date}>
                <span>{dateOnly(`${row.date}T00:00:00+05:30`)}</span>
                <i>
                  <em
                    style={{
                      width: `${Math.max(3, (row.received / highest) * 100)}%`,
                    }}
                  />
                </i>
                <b>{money(row.received)}</b>
              </div>
            ))
          ) : (
            <p className="empty">No collection in this period.</p>
          )}
        </article>
        <article className="panel business-chart">
          <h2>Payment mode distribution</h2>
          {data.paymentModes.length ? (
            data.paymentModes.map((row) => (
              <div className="business-mode-row" key={row.method}>
                <span>
                  {row.method}
                  <small>
                    {row.count} transaction{row.count === 1 ? "" : "s"}
                  </small>
                </span>
                <b>{money(row.amount)}</b>
              </div>
            ))
          ) : (
            <p className="empty">No successful payment was recorded.</p>
          )}
        </article>
      </section>
    </>
  );
}
