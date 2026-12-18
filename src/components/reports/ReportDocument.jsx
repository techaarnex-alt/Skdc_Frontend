import WidalGrid from "../results/WidalGrid";
import { widalRows } from "../../utils/widal";
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { patientName, date } from "../../utils/helpers";
import { planReportPages, splitReportPage } from "../../utils/reportPagination";
import {
  isAbnormalResult,
  resolveReferenceRange,
} from "../../utils/genderReferenceRanges";
import { DoctorSignature } from "../common/Icons";
import ReportBarcode from "./ReportBarcode";
import { DEFAULT_LAB_PROFILE } from "../../constants";
import { isTextRemark } from "../../utils/reportRows";
import "./ReportTypography.css";
import "./ReportDocument.css";

function formatReportedOn({ reportedOn }) {
  return String(reportedOn || date()).trim()
    .replace(/(?:,\s*|\s+|T)\d{1,2}:\d{2}.*$/, "")
    .replace(/\//g, "-");
}

function formatPatientCardValue(value) {
  return String(value ?? "")
    .split(/([0-9]+)/)
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <span className="lab-digits" key={index}>
          {part}
        </span>
      ),
    );
}


function Field({ label, value, name }) {
  return <div className="lab-field">
    <span>{label}</span><span>:</span>
    <span className={name ? "lab-name" : ""}>{formatPatientCardValue(value ?? "—")}</span>
  </div>;
}

function PatientHeader({ patient, report }) {
  const age = [patient.age, patient.ageUnit || "Years"].join(" ");
  const status = report.status !== "Final" ? "Draft" : report.isPartial ? "Partial" : "Verified";
  return <>
    <section className="lab-patient">
      <div>
        <Field label="Patient ID" value={patient.id} />
        <Field label="Patient Name" value={patientName(patient)} name />
        <Field label="Mobile No" value={patient.mobile} />
        <Field label="Age / Gender" value={[patient.age != null && age, patient.gender].filter(Boolean).join(" / ")} />
        <Field label="Referred By" value={patient.reference || "Self"} />
      </div>
      <div>
        <Field label="Report No." value={report.number} />
        <Field label="Reported On" value={formatReportedOn(report)} />
        <Field label="Sample Type" value={report.sampleType || patient.sampleType} />
        <Field label="Address" value={patient.address} />
        <ReportBarcode reportNumber={report.number} />
      </div>
    </section>
    <div className="lab-title">
      <span>Laboratory Examination Report</span><span>{status} laboratory result</span>
    </div>
  </>;
}

function Signatures({ profile, page, count }) {
  const [name, ...degrees] = (profile.authorisedSignatory || "").split(/,\s*/);
  const doctor = name ? { name, degrees: degrees.join(", ") || (profile.signatory?.name === name ? profile.signatory.degrees : "") }
    : profile.signatory || DEFAULT_LAB_PROFILE.signatory;
  const image = profile.signatureAssetUrl || profile.signatory?.signatureAssetUrl;
  return <footer className="lab-signatures">
    <div className="lab-incharge"><b>CHECKED BY</b></div>
    <div className="lab-doctor">
      <div className="lab-mark">{image ? <img crossOrigin="anonymous" src={image} alt="Signature" /> :
        doctor.name === DEFAULT_LAB_PROFILE.signatory.name ? <DoctorSignature /> : null}</div>
      <div className="lab-role">PATHOLOGIST</div>
      <div>{doctor.name}</div><div>{doctor.degrees}</div>
    </div>
    <div className="lab-page-number">Page {page} of {count}</div>
  </footer>;
}

function prepareRow(row, patient, report) {
  if (isTextRemark(row)) {
    return { ...row, textRemark: true, resultDisplay: row.resultDisplay || row.value };
  }
  const printRange = resolveReferenceRange(row, { patient, report }).range;
  const abnormal = isAbnormalResult(row, { patient, report });
  const resultDisplay = String(row.resultDisplay ?? "").trim() ? row.resultDisplay : row.value;
  const narrative = row.testType === "document" || row.inputType === "multiline" ||
    row.resultConfig?.control === "document" || String(resultDisplay ?? "").length > 200;
  return { ...row, printRange, abnormal, resultDisplay, narrative };
}

function Results({ rows, heading }) {
  return <>
    <table className="lab-results">
      <colgroup>{["30%", "13%", "12%", "45%"].map(width => <col key={width} style={{width}} />)}</colgroup>
      <thead>
        <tr><td colSpan="4">{heading}</td></tr>
        {rows.some(({row}) => !row.textRemark) &&
          <tr><th>Test Description</th><th>Value</th><th>Units</th><th>Biological Reference Range</th></tr>}
      </thead>
      <tbody>
        {rows.map(({row, key, continuation}) => row.textRemark ? (
          <tr key={key} className="lab-text-remark" data-report-item-id={continuation ? undefined : row.reportItemId}>
            <td>{row.name}{continuation && " (Continued)"}</td>
            <td colSpan={3}>
              <div>{row.resultDisplay}</div>
              {row.remark && <div>{row.remark}</div>}
            </td>
          </tr>
        ) : (
          <React.Fragment key={key}>
            <tr className={row.abnormal ? "lab-abnormal" : ""} data-report-item-id={continuation ? undefined : row.reportItemId}>
              <td><span>{row.name || "Investigation"}{continuation && " (Continued)"}</span>
                {row.method && <small>{row.method}</small>}</td>
              <td>{!row.narrative && <>
                <span>{row.resultDisplay === "" || row.resultDisplay == null ? (continuation ? "" : "—") : row.resultDisplay}</span>
              </>}</td>
              <td>{!continuation && row.unit}</td>
              <td>{row.printRange}</td>
            </tr>
            {((row.narrative && String(row.resultDisplay ?? "").length > 0) || !!row.remark) &&
              <tr className="lab-note"><td colSpan="4">
                {row.narrative && <div>{row.resultDisplay}</div>}
                {row.remark && <div>{row.remark}</div>}
              </td></tr>}
          </React.Fragment>
        ))}
      </tbody>
    </table>
    {rows.map(({row,key}) => row.interpretation && <div className="lab-interpretation" key={key}>
      <b>Interpretation{rows.length > 1 && " — " + row.name}</b>
      <div>{row.interpretation}</div>
    </div>)}
  </>;
}

export default function ReportDocument({ report, patient, labProfile = {}, withoutLetterhead = false, pdfExport = false }) {
  const stackRef = useRef(null);
  const initial = useMemo(() => {
    const plan = planReportPages(report || {});
    return plan.map((page, i) => ({
      ...page,
      rows: page.rows.map((entry, j) => {
        const row = prepareRow(entry.row, patient || {}, report);
        if (report.interpretation && i === plan.length - 1 && j === page.rows.length - 1) {
          row.interpretation = [row.interpretation, report.interpretation].filter(Boolean).join("\n");
        }
        return { ...entry, row };
      }),
    }));
  }, [report, patient, withoutLetterhead, pdfExport]);
  const [layout, setLayout] = useState(null);
  const measured = layout?.initial === initial ? layout : null;
  const pages = measured?.pages || initial;

  useEffect(() => {
    let active = true;
    document.fonts.load('14px "Playfair Display"').then(() => document.fonts.ready)
      .then(() => { if (active) setLayout({ initial, pages: initial }); })
      .catch(() => { if (active) setLayout({ initial, pages: initial, error: "font" }); });
    return () => { active = false; };
  }, [initial]);

  useLayoutEffect(() => {
    if (!stackRef.current || !measured || measured.ready || measured.error) return;
    const sheets = [...stackRef.current.querySelectorAll(".report-paper")];
    for (const sheet of sheets) {
      for (const tr of sheet.querySelectorAll(".lab-results tbody tr:not(.lab-note)")) {
        const wrapped = [...tr.cells].some(cell => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getBoundingClientRect().height > 18;
        });
        tr.classList.toggle("lab-wrapped", wrapped);
      }
    }
    const overflowing = sheets.flatMap((sheet, index) =>
      sheet.querySelector(".lab-body").getBoundingClientRect().bottom >
      sheet.querySelector(".lab-signatures").getBoundingClientRect().top - 4 ? [index] : []);
    if (!overflowing.length) {
      setLayout({ initial, pages, ready: true });
      return;
    }
    const next = overflowing.reduceRight((plan, index) =>
      sheets[index].querySelector(".widal-print") ? plan : splitReportPage(plan, index), pages);
    if (next === pages) {
      setLayout({ initial, pages, error: "overflow" });
      return;
    }
    const frame = requestAnimationFrame(() => setLayout({ initial, pages: next }));
    return () => cancelAnimationFrame(frame);
  }, [initial, measured, pages]);

  if (!report || !patient) return null;
  const asset = labProfile.letterheadAssetUrl;
  const letterhead = asset && asset !== "/skdc-report-letterhead.jpg"
    ? asset : import.meta.env.BASE_URL + "skdc-report-letterhead.jpeg";
  return <div ref={stackRef} data-pagination-state={measured?.error || (measured?.ready ? "ready" : "measuring")}
    className={`report-stack lab-stack ${withoutLetterhead ? "without-letterhead" : ""} ${pdfExport ? "pdf-export" : ""}`}>
    {measured?.error && <div role="alert">{measured.error === "font" ? "Report font unavailable." : "Content exceeds the printable area. Export blocked."}</div>}
    {pages.map((chunk, index) => {
      const widal = widalRows(chunk.title, chunk.rows.map(entry => entry.row));
      const continued = pages[index - 1]?.sectionIndex === chunk.sectionIndex;
      const last = pages[index + 1]?.sectionIndex !== chunk.sectionIndex;
      const department = chunk.department?.trim();
      const title = department && !/^general$/i.test(department) && department.toLowerCase() !== chunk.title.toLowerCase()
        ? department + " : " + chunk.title : chunk.title;
      return <article key={index} className="report-paper report-page">
        {!withoutLetterhead && <img crossOrigin="anonymous" className="lab-art" src={letterhead} alt="" />}
        <div className="lab-body">
          <PatientHeader report={report} patient={patient} />
          {widal ? <WidalGrid panel={widal} department={department} /> :
            <Results rows={chunk.rows} heading={title + (continued ? " (Continued)" : "")} />}
        </div>
        {last && report.status === "Final" && !report.isPartial && <div className="lab-end">End of Report</div>}
        <Signatures profile={labProfile} page={index + 1} count={pages.length} />
      </article>;
    })}
  </div>;
}
