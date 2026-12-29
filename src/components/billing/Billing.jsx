import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { patientName } from '../../utils/helpers';
import { api } from '../../api';
import './Billing.css';

const BILLS_PER_PAGE = 10;
const SEARCH_DEBOUNCE_MS = 350;
const HISTORY_THROTTLE_MS = 500;
const invoiceDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
const invoiceTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', timeStyle: 'short', hour12: true });

function invoiceBill(invoice) {
  const report = invoice.reportId;
  const patient = invoice.patientId;
  const snapshot = report?.patientSnapshot;
  return {
    id: report?._id || invoice._id,
    backendId: report?._id,
    patientId: patient?._id,
    patientSnapshot: patient || snapshot
      ? { ...snapshot, ...patient, id: patient?.patientNumber || snapshot?.patientNumber }
      : undefined,
    number: report?.reportNumber || '—',
    invoice,
    fee: Number(invoice.total || 0),
    discount: Number(invoice.discount || 0),
    paid: Math.max(0, Number(invoice.paid || 0) - Number(invoice.refunded || 0)),
    balance: Number(invoice.balance || 0),
    paymentMethod: report?.paymentMethod,
  };
}

export default function Billing({
  reports: propReports,
  patients: propPatients,
  onCollect: propOnCollect,
  onInvoice: propOnInvoice,
}) {
  const app = useApp();
  const patients = propPatients || app.data.patients;
  const onCollect = propOnCollect || app.collectPayment;
  const onInvoice = propOnInvoice || app.openInvoice;
  const [pendingInvoices, setPendingInvoices] = useState([]);
  const [history, setHistory] = useState({ rows: [], total: 0, loading: true, error: '' });
  const [pendingLoading, setPendingLoading] = useState(!propReports);
  const [pendingError, setPendingError] = useState('');
  const [collectError, setCollectError] = useState('');
  const [collecting, setCollecting] = useState(false);
  const paymentRequest = useRef(null);
  const lastHistoryRequest = useRef(-Infinity);
  const lastHistoryQuery = useRef('');
  const [completedInvoice, setCompletedInvoice] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [registerStatus, setRegisterStatus] = useState('');
  const [registerType, setRegisterType] = useState('');
  const [pageSize, setPageSize] = useState(BILLS_PER_PAGE);
  const reports = propReports || pendingInvoices;
  const isLoading = !propReports && pendingLoading;

  const [selectedReportId, setSelectedReportId] = useState('');
  const [patientFilter, setPatientFilter] = useState('');
  const [registerSearch, setRegisterSearch] = useState('');
  const [registerPage, setRegisterPage] = useState(1);
  const [justCollectedId, setJustCollectedId] = useState(null);
  const registerQuery = registerSearch.trim().toLowerCase();

  useEffect(() => {
    if (propReports) return;
    const controller = new AbortController();
    setPendingError('');
    async function loadPending() {
      const invoices = [];
      let page = 1, pages = 1;
      do {
        const result = await api.getInvoices({ dueOnly: true, limit: 100, page }, controller.signal);
        if (controller.signal.aborted) return;
        invoices.push(...result.map(invoiceBill).filter(bill => bill.backendId));
        pages = result.pagination?.pages || 1;
      } while (++page <= pages);
      setPendingInvoices(invoices);
    }
    loadPending().catch(error => {
      if (!controller.signal.aborted) setPendingError(error.message || 'Could not load pending dues.');
    }).finally(() => { if (!controller.signal.aborted) setPendingLoading(false); });
    return () => controller.abort();
  }, [propReports, refresh]);

  useEffect(() => {
    if (propReports) return;
    const controller = new AbortController();
    const searchChanged = lastHistoryQuery.current !== registerQuery;
    const delay = Math.max(
      searchChanged ? SEARCH_DEBOUNCE_MS : 0,
      HISTORY_THROTTLE_MS - (performance.now() - lastHistoryRequest.current),
    );
    setHistory(previous => ({ ...previous, loading: true, error: '' }));
    const timer = setTimeout(() => {
      lastHistoryRequest.current = performance.now();
      lastHistoryQuery.current = registerQuery;
      api.getInvoices({
        page: registerPage, limit: pageSize, ...(registerQuery && { search: registerQuery }),
        ...(registerStatus && { status: registerStatus }), ...(registerType && { invoiceTestType: registerType }),
      }, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, result.pagination?.pages || 1);
        if (registerPage > lastPage) { setRegisterPage(lastPage); return; }
        setHistory({ rows: result.map(invoiceBill), total: result.pagination?.total ?? result.length, loading: false, error: '' });
      }).catch(error => {
        if (!controller.signal.aborted) setHistory({ rows: [], total: 0, loading: false, error: error.message || 'Could not load invoices.' });
      });
    }, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [propReports, registerPage, pageSize, registerQuery, registerStatus, registerType, refresh]);

  const filterMatch = (report) => {
    if (!patientFilter.trim()) return true;
    const p = patients.find((pat) => pat.id === report.patientId) || report.patientSnapshot;
    const name = p ? patientName(p) : '';
    const q = patientFilter.toLowerCase();
    return (
      report.number?.toLowerCase().includes(q) ||
      name.toLowerCase().includes(q) ||
      p?.mobile?.includes(q) ||
      p?.id?.toLowerCase().includes(q)
    );
  };

  const pendingReports = reports.filter((r) => {
    const feeNum = Number(r.fee || 0);
    const discNum = Number(r.discount || 0);
    const paidNum = Number(r.paid || 0);
    return Math.max(0, feeNum - discNum - paidNum) > 0;
  });

  const filteredPending = pendingReports.filter(filterMatch);
  const completed = completedInvoice || (justCollectedId && reports.find(report =>
    report.id === justCollectedId && !pendingReports.includes(report)));
  const activeReport = filteredPending.find(report => report.id === selectedReportId) ||
    (completed ? null : filteredPending[0]);

  const selectBill = (id) => {
    setJustCollectedId(null);
    setCompletedInvoice(null);
    setCollectError('');
    setSelectedReportId(id);
  };

  const activePatient = activeReport
    ? patients.find((p) => p.id === activeReport.patientId) || activeReport.patientSnapshot
    : null;

  const reportFee = Number(activeReport?.fee || 0);
  const reportDisc = Number(activeReport?.discount || 0);
  const prevPaid = Number(activeReport?.paid || 0);
  const netTotal = Math.max(0, reportFee - reportDisc);
  const currentDue = Math.max(0, netTotal - prevPaid);

  const [total, setTotal] = useState(() =>
    activeReport ? Number(activeReport.fee || 0).toFixed(2) : '0.00'
  );
  const [discount, setDiscount] = useState(() =>
    activeReport ? Number(activeReport.discount || 0).toFixed(2) : '0.00'
  );
  const [collectingNow, setCollectingNow] = useState(() => {
    if (!activeReport) return '0.00';
    const fee = Number(activeReport.fee || 0);
    const disc = Number(activeReport.discount || 0);
    const pPaid = Number(activeReport.paid || 0);
    const due = Math.max(0, fee - disc - pPaid);
    if (due > 0) return due.toFixed(2);
    if (pPaid === 0) return Math.max(0, fee - disc).toFixed(2);
    return '0.00';
  });
  const [paymentMode, setPaymentMode] = useState(
    () => activeReport?.paymentMethod || 'Cash'
  );

  useEffect(() => {
    if (activeReport) {
      const fee = Number(activeReport.fee || 0);
      const disc = Number(activeReport.discount || 0);
      const pPaid = Number(activeReport.paid || 0);
      const due = Math.max(0, fee - disc - pPaid);
      setTotal(fee.toFixed(2));
      setDiscount(disc.toFixed(2));
      if (due > 0) {
        setCollectingNow(due.toFixed(2));
      } else if (pPaid === 0) {
        setCollectingNow(Math.max(0, fee - disc).toFixed(2));
      } else {
        setCollectingNow('0.00');
      }
      setPaymentMode(activeReport.paymentMethod || 'Cash');
    }
  }, [
    activeReport?.id,
    activeReport?.paid,
    activeReport?.fee,
    activeReport?.discount,
  ]);

  const numTotal = Math.max(0, parseFloat(total) || 0);
  const numDiscount = Math.min(
    numTotal,
    Math.max(0, parseFloat(discount) || 0)
  );
  const numCollecting = Math.max(0, parseFloat(collectingNow) || 0);
  const liveNet = Math.max(0, numTotal - numDiscount);
  const newTotalPaid = Math.min(liveNet, prevPaid + numCollecting);
  const liveRemainingDue = Math.max(0, liveNet - newTotalPaid);
  const dueString = liveRemainingDue.toFixed(2);

  const handleTotalChange = (val) => {
    if (prevPaid > 0) return;
    setTotal(val);
    const t = Math.max(0, parseFloat(val) || 0);
    const d = Math.min(t, Math.max(0, parseFloat(discount) || 0));
    const net = Math.max(0, t - d);
    setCollectingNow(net.toFixed(2));
  };

  const handleDiscountChange = (val) => {
    if (prevPaid > 0) return;
    setDiscount(val);
    const dRaw = parseFloat(val);
    const d = isNaN(dRaw) ? 0 : Math.max(0, dRaw);
    const t = Math.max(0, parseFloat(total) || 0);
    const validDiscount = Math.min(t, d);
    const net = Math.max(0, t - validDiscount);
    setCollectingNow(net.toFixed(2));
  };

  const handleSavePayment = async (event) => {
    event?.preventDefault?.();
    if (!activeReport || collecting) return;
    if (numCollecting <= 0) {
      alert('Please enter an amount to collect.');
      return;
    }
    if (activeReport.invoice && !propOnCollect) {
      if (paymentRequest.current?.inFlight) return;
      const signature = JSON.stringify([activeReport.invoice._id, numCollecting, paymentMode, numDiscount]);
      const requestId = paymentRequest.current?.signature === signature ? paymentRequest.current.id
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      paymentRequest.current = { signature, id: requestId, inFlight: true };
      setCollecting(true);
      setCollectError('');
      try {
        const { invoice } = await api.recordPayment(activeReport.invoice._id, {
          amount: numCollecting, method: paymentMode, discount: numDiscount, clientRequestId: requestId,
        });
        const updated = { ...activeReport, paid: Math.max(0, invoice.paid - (invoice.refunded || 0)),
          balance: invoice.balance, discount: numDiscount, paymentMethod: paymentMode };
        setPendingInvoices(previous => invoice.balance > 0
          ? previous.map(bill => bill.id === updated.id ? updated : bill)
          : previous.filter(bill => bill.id !== updated.id));
        if (invoice.balance === 0) setCompletedInvoice(updated);
        paymentRequest.current = null;
        setRefresh(value => value + 1);
      } catch (error) {
        setCollectError(error.message || 'Could not record payment.');
      } finally {
        if (paymentRequest.current) paymentRequest.current.inFlight = false;
        setCollecting(false);
      }
      return;
    }
    setJustCollectedId(activeReport.id);
    onCollect(activeReport, {
      total: numTotal,
      discount: numDiscount,
      collectingNow: numCollecting,
      received: newTotalPaid,
      paymentMode,
    });
  };

  const patientsById = new Map(patients.map((patient) => [patient.id, patient]));
  const matchingBills = reports.filter((report) => {
    const patient = patientsById.get(report.patientId) || report.patientSnapshot;
    return [report.number, patientName(patient), patient?.patientNumber || report.patientId, patient?.mobile]
      .some((field) => String(field ?? '').toLowerCase().includes(registerQuery));
  });
  const billCount = propReports ? matchingBills.length : history.total;
  const registerPageCount = Math.max(1, Math.ceil(billCount / pageSize));
  const currentRegisterPage = Math.min(registerPage, registerPageCount);
  const registerStart = (currentRegisterPage - 1) * pageSize;
  const visibleBills = propReports ? matchingBills.slice(registerStart, registerStart + pageSize) : history.rows;

  return (
    <div className="billing-section-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">BILLING &amp; COLLECTION</span>
        </div>
      </header>

      {isLoading ? (
        <div className="workspace-loading" role="status" aria-live="polite">
          <span className="workspace-spinner" aria-hidden="true" />
          <span>Loading billing records…</span>
        </div>
      ) : (
        <>
          {(pendingError || collectError) && <p role="alert">{pendingError || collectError}{' '}
            {pendingError && <button type="button" onClick={() => setRefresh(value => value + 1)}>Retry pending dues</button>}
          </p>}
          <form className="billing-receipt-card" onSubmit={handleSavePayment}>
        <div className="billing-receipt-patient-row">
          <div className="billing-receipt-patient-header">
            <label className="billing-receipt-patient-label">
              <span>Patient with pending due / bill</span>
              <select
                className="billing-receipt-patient-select"
                value={activeReport?.id || ''}
                disabled={!filteredPending.length}
                onChange={(event) => selectBill(event.target.value)}
              >
                {!activeReport && (
                  <option value="" disabled>
                    {!pendingReports.length ? 'No outstanding dues' :
                      !filteredPending.length ? 'No matching pending bills' : 'Select a pending bill'}
                  </option>
                )}
                {filteredPending.length > 0 && (
                  <optgroup label="⚠️ Outstanding Dues">
                    {filteredPending.map((report) => {
                      const patient = patients.find(
                        (p) => p.id === report.patientId
                      );
                      const pName = patient
                        ? patientName(patient)
                        : 'Patient unavailable';
                      const feeNum = Number(report.fee || 0);
                      const paidNum = Number(report.paid || 0);
                      const reportDue = Math.max(
                        0,
                        feeNum - Number(report.discount || 0) - paidNum
                      );
                      return (
                        <option key={report.id} value={report.id}>
                          {pName} · {report.number} (Total: ₹{feeNum.toFixed(2)}
                          {paidNum > 0 ? `, Paid: ₹${paidNum.toFixed(2)}` : ''}{' '}
                          | Due: ₹{reportDue.toFixed(2)})
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </label>

            {(pendingReports.length > 4 || patientFilter) && (
              <div className="billing-receipt-filter-box">
                <input
                  type="text"
                  placeholder="Filter patient / report..."
                  value={patientFilter}
                  onChange={(e) => {
                    setPatientFilter(e.target.value);
                    selectBill('');
                  }}
                  className="billing-filter-input"
                  aria-label="Filter patient or report"
                />
              </div>
            )}
          </div>

          {activePatient && (
            <div className="billing-patient-meta">
              <span>
                Patient ID: <b>{activePatient.id}</b>
              </span>
              <span>
                Age / Gender:{' '}
                <b>
                  {activePatient.age} {activePatient.ageUnit || 'Years'} /{' '}
                  {activePatient.gender}
                </b>
              </span>
              <span>
                Mobile: <b>{activePatient.mobile || '—'}</b>
              </span>
              <span>
                Referred by: <b>{activePatient.reference || 'Self'}</b>
              </span>
              <span>
                Report no: <b>{activeReport.number}</b>
              </span>
              <span className="due-badge">
                Outstanding Due: ₹{currentDue.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {activeReport && <>
        {prevPaid > 0 && (
          <div className="billing-due-alert-banner">
            <span className="billing-due-icon">₹</span>
            <div className="billing-due-text">
              <strong>
                Outstanding Due Clearance (Previous Payment: ₹
                {prevPaid.toFixed(2)})
              </strong>
              <span>
                Total service bill is <b>₹{reportFee.toFixed(2)}</b>. The
                patient previously paid <b>₹{prevPaid.toFixed(2)}</b>, leaving
                an outstanding balance of{' '}
                <b className="due-highlight">₹{currentDue.toFixed(2)}</b>. Input
                fields below are preset to collect this due. Full{' '}
                <b>₹{reportFee.toFixed(2)}</b> Tax Invoice will be generated
                upon complete payment.
              </span>
            </div>
          </div>
        )}

        <div className="billing-receipt-grid-row">
          <div className="billing-receipt-field">
            <label>Total Billed (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={total}
              onChange={(e) => handleTotalChange(e.target.value)}
              placeholder="0.00"
              disabled={prevPaid > 0 || Boolean(activeReport?.invoice)}
              title={
                prevPaid > 0
                  ? 'Total billed is locked because a payment was already recorded'
                  : ''
              }
              required
            />
          </div>

          <div className="billing-receipt-field">
            <label>Discount (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={discount}
              onChange={(e) => handleDiscountChange(e.target.value)}
              placeholder="0.00"
              disabled={prevPaid > 0}
              title={
                prevPaid > 0
                  ? 'Discount is locked because a payment was already recorded'
                  : ''
              }
            />
          </div>

          <div className="billing-receipt-field">
            <label>Previously Paid (₹)</label>
            <input
              type="text"
              readOnly
              value={`₹${prevPaid.toFixed(2)}`}
              className="billing-readonly-input"
              title="Amount already paid towards this bill"
            />
          </div>

          <div className="billing-receipt-field">
            <label>
              {prevPaid > 0
                ? 'Collecting Due Amount (₹)'
                : 'Amount Collecting Now (₹)'}
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={currentDue > 0 ? currentDue : liveNet}
              value={collectingNow}
              onChange={(e) => setCollectingNow(e.target.value)}
              placeholder="0.00"
              required
            />
          </div>
        </div>

          <div className="billing-calc-summary">
            <span>
              Total Bill: <b>₹{numTotal.toFixed(2)}</b>
            </span>
            {numDiscount > 0 && (
              <span>
                Discount: <b>−₹{numDiscount.toFixed(2)}</b>
              </span>
            )}
            <span>
              Net: <b>₹{liveNet.toFixed(2)}</b>
            </span>
            <span className="divider">|</span>
            <span>
              Previously Paid: <b>₹{prevPaid.toFixed(2)}</b>
            </span>
            <span>
              Collecting Now:{' '}
              <b className="collect-now-highlight">
                +₹{numCollecting.toFixed(2)}
              </b>
            </span>
            <span className="divider">→</span>
            <span>
              Total Paid After: <b>₹{newTotalPaid.toFixed(2)}</b>
            </span>
            <span>
              Remaining Due:{' '}
              <b
                className={
                  liveRemainingDue > 0 ? 'due-text-red' : 'due-text-green'
                }
              >
                ₹{dueString}
              </b>
            </span>
          </div>

        <div className="billing-receipt-bottom-row">
          <div className="billing-receipt-field">
            <label>Payment mode</label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
            >
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Net Banking">Net Banking</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="billing-receipt-field billing-receipt-due">
            <label>
              {liveRemainingDue === 0
                ? 'Balance Due (Cleared)'
                : 'Remaining Due (₹)'}
            </label>
            <input
              type="text"
              readOnly
              value={dueString}
              className={`billing-due-input ${liveRemainingDue === 0 ? 'billing-due-input-cleared' : ''
                }`}
            />
          </div>

          <div className="billing-receipt-actions">
            <button
              type="submit"
              className="billing-btn-save"
              disabled={numCollecting <= 0 || collecting}
              title="Record payment"
            >
              {prevPaid > 0
                  ? `Collect Due ₹${numCollecting.toFixed(2)}`
                  : liveRemainingDue > 0
                    ? `Collect ₹${numCollecting.toFixed(2)} (Partial Payment)`
                    : `Collect ₹${numCollecting.toFixed(2)} (Full Payment)`}
            </button>
          </div>
        </div>
        </>}

        {completed && (
          <div className="billing-collected-banner">
            <span className="billing-collected-icon">✓</span>
            <div className="billing-collected-text">
              <strong>Payment Completed in Full</strong>
              <span>
                Bill {completed.number} is fully paid (₹
                {Number(completed.paid).toFixed(2)} received) via{' '}
                {completed.paymentMethod || paymentMode} on{' '}
                {completed.paidOn || 'record'}. Outstanding due is ₹0.00.
              </span>
            </div>
            <button
              type="button"
              className="billing-btn-save"
              style={{ marginLeft: 'auto', background: '#0d9488' }}
              onClick={() => onInvoice(completed)}
            >
              🖨️ View / Print Tax Invoice
            </button>
          </div>
        )}
      </form>

      <section className="panel billing-table-panel">
        <header className="billing-table-header">
          <div><h2>Payment &amp; Invoice History</h2><p>View and print paid invoices.</p></div>
          <span className="directory-count">{billCount} bills</span>
        </header>

        <div className="billing-history-filters">
        <label className="billing-register-search">
          <span>Search bills</span>
          <input
            type="search"
            maxLength={120}
            placeholder="Patient name, ID, mobile, invoice or report no."
            value={registerSearch}
            onChange={(event) => {
              setRegisterSearch(event.target.value);
              setRegisterPage(1);
            }}
          />
        </label>
        <div className="billing-history-selects">
          <select aria-label="Investigation type" value={registerType} onChange={event => { setRegisterType(event.target.value); setRegisterPage(1); }} disabled={Boolean(propReports)}>
            <option value="">All Types</option><option value="single">Single Tests</option><option value="panel">Panels</option>
          </select>
          <select aria-label="Invoice status" value={registerStatus} onChange={event => { setRegisterStatus(event.target.value); setRegisterPage(1); }} disabled={Boolean(propReports)}>
            <option value="">All Statuses</option><option>Pending</option><option>Partial</option><option>Paid</option><option>Refunded</option>
          </select>
          <select aria-label="Bills per page" value={pageSize} onChange={event => { setPageSize(Number(event.target.value)); setRegisterPage(1); }}>
            {[10,20,50].map(size => <option key={size} value={size}>{size} / page</option>)}
          </select>
        </div>
        </div>

        <div className="table-scroll billing-history-scroll" tabIndex={0} role="region" aria-label="Invoice history table">
          <table className="app-table billing-table">
            <thead>
              <tr>
                <th>Invoice no.</th>
                <th>Invoice date &amp; time (IST)</th>
                <th>Report no.</th>
                <th>Patient</th>
                <th>Total billed</th>
                <th>Discount</th>
                <th>Received</th>
                <th>Balance due</th>
                <th>Payment mode</th>
                <th>Invoice</th>
              </tr>
            </thead>
            <tbody>
              {!propReports && (history.loading || history.error) ? (
                <tr><td colSpan="10" className="empty">
                  {history.loading ? <span role="status">Loading invoices…</span> :
                    <span role="alert">{history.error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Retry invoices</button></span>}
                </td></tr>
              ) : visibleBills.length ? (
                visibleBills.map((report) => {
                  const feeNum = Number(report.fee || 0);
                  const discNum = Number(report.discount || 0);
                  const paidNum = Number(report.paid || 0);
                  const reportDue = report.balance ?? Math.max(0, feeNum - discNum - paidNum);
                  const patient = patientsById.get(report.patientId) || report.patientSnapshot;
                  const isSelected = report.id === activeReport?.id;
                  const issuedAt = new Date(report.invoice?.issuedAt || report.invoice?.createdAt || NaN);
                  const validDate = Number.isFinite(issuedAt.getTime());
                  const refunded = report.invoice?.status === 'Refunded';
                  const canCollect = reportDue > 0 && Boolean(report.backendId || propReports);
                  return (
                    <tr
                      key={report.id}
                      className={isSelected ? 'billing-row-selected' : ''}
                      onClick={() => {
                        if (!canCollect) return;
                        setPatientFilter('');
                        selectBill(report.id);
                        document.querySelector('.billing-receipt-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      style={{ cursor: canCollect ? 'pointer' : 'default' }}
                    >
                      <td><b>{report.invoice?.invoiceNumber || '—'}</b></td>
                      <td>{validDate ? <time dateTime={issuedAt.toISOString()}>{invoiceDate.format(issuedAt)}<br />{invoiceTime.format(issuedAt)}</time> : '—'}</td>
                      <td>
                        <b>{report.number}</b>
                      </td>
                      <td>
                        <b>
                          {patient
                            ? patientName(patient)
                            : 'Patient unavailable'}
                        </b>
                      </td>
                      <td>₹{feeNum.toFixed(2)}</td>
                      <td>{discNum > 0 ? `₹${discNum.toFixed(2)}` : '—'}</td>
                      <td>₹{paidNum.toFixed(2)}</td>
                      <td>
                        {reportDue > 0 ? (
                          <span
                            className="due-badge"
                            title="Click row to collect due"
                          >
                            ₹{reportDue.toFixed(2)} Due
                          </span>
                        ) : (
                          <span className="status final">{refunded ? 'Refunded' : 'Paid'}</span>
                        )}
                      </td>
                      <td>
                        <span className="payment-mode-tag">
                          {report.paymentMethod || '—'}
                        </span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="secondary small"
                          disabled={reportDue > 0 || refunded}
                          title={
                            reportDue > 0
                              ? `Cannot generate invoice: Collect balance due of ₹${reportDue.toFixed(
                                2
                              )} first`
                              : `View or print full ₹${feeNum.toFixed(
                                2
                              )} Tax Invoice`
                          }
                          onClick={() => onInvoice(report)}
                        >
                          {reportDue > 0 ? 'Due Pending' : 'Invoice'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="10" className="empty">
                    {registerQuery || registerType || registerStatus
                      ? 'No bills match your filters.'
                      : 'No billing records yet. Book tests for a patient to create a bill.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {billCount > 0 && (!history.loading || propReports) && (
          <nav className="billing-register-pagination" aria-label="Collection register pagination">
            <div className="billing-register-page-controls">
              <button type="button" disabled={currentRegisterPage === 1}
                onClick={() => setRegisterPage(currentRegisterPage - 1)}>
                <span aria-hidden="true">‹</span> Previous
              </button>
              <span className="billing-register-page-number" aria-live="polite">
                Page {currentRegisterPage} of {registerPageCount}
              </span>
              <button type="button" disabled={currentRegisterPage === registerPageCount}
                onClick={() => setRegisterPage(currentRegisterPage + 1)}>
                Next <span aria-hidden="true">›</span>
              </button>
            </div>
            <div className="billing-register-page-summary">
              Showing <b>{registerStart + 1}–{registerStart + visibleBills.length}</b> of <b>{billCount}</b> bills
            </div>
          </nav>
        )}
      </section>
        </>
      )}
    </div>
  );
}
