import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import ReportList from './ReportList';
import EditReportModal from './EditReportModal';
import './Reports.css';

export default function Reports() {
  const { finalReports, data, openReport, reportPage, reportPages, setReportPage, workspaceLoading } = useApp();
  const [editingReport, setEditingReport] = useState(null);

  const editingPatient = editingReport
    ? data.patients.find(
        (p) => p.id === editingReport.patientId || p.backendId === editingReport.patientId
      )
    : null;

  return (
    <div className="page-container reports-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">REPORTS</span>
        </div>
      </header>
      <section className="panel reports-panel">
        <ReportList
          reports={finalReports}
          patients={data.patients}
          loading={workspaceLoading}
          loadingMessage="Loading reports…"
          onOpen={openReport}
          onEdit={(report) => setEditingReport(report)}
        />
        {!workspaceLoading && reportPages > 1 && <nav aria-label="Report pages" className="flex items-center justify-center gap-3 py-3">
          <button className="secondary small" disabled={reportPage <= 1} onClick={() => setReportPage(reportPage - 1)}>Previous</button>
          <span>Page {reportPage} of {reportPages}</span>
          <button className="secondary small" disabled={reportPage >= reportPages} onClick={() => setReportPage(reportPage + 1)}>Next</button>
        </nav>}
      </section>

      {editingReport && (
        <EditReportModal
          report={editingReport}
          patient={editingPatient}
          isOpen={Boolean(editingReport)}
          onClose={() => setEditingReport(null)}
        />
      )}
    </div>
  );
}
