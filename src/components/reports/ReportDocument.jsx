import InterpretationContent from "../common/InterpretationContent";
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
import { reportLayoutStyles } from "../../utils/reportLayout";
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


function appendFormattedNodes(target, text) {
  target.textContent = "";
  for (const [index, part] of String(text ?? "").split(/([0-9]+)/).entries()) {
    if (!part) continue;
    if (index % 2 === 0) {
      target.append(document.createTextNode(part));
    } else {
      const span = document.createElement("span");
      span.className = "lab-digits";
      span.textContent = part;
      target.append(span);
    }
  }
}

function Field({ label, value, name, maxLines, fontReady }) {
  const raw = String(value ?? "—");
  const valueRef = useRef(null);
  const [clamped, setClamped] = useState(null);

  useLayoutEffect(() => {
    const el = valueRef.current;
    if (!el || !maxLines || !raw) {
      setClamped(null);
      return;
    }
    const measure = () => {
      if (!el.isConnected || el.clientWidth <= 0) return;
      const probe = el.cloneNode(false);
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.pointerEvents = "none";
      probe.style.left = "0";
      probe.style.top = "0";
      probe.style.width = "100%";
      probe.style.maxHeight = "none";
      probe.style.overflow = "visible";
      probe.style.whiteSpace = maxLines === 1 ? "nowrap" : "normal";
      probe.style.overflowWrap = maxLines === 1 ? "normal" : "anywhere";
      el.appendChild(probe);
      try {
        const style = getComputedStyle(probe);
        const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 14) * 1.45;
        const maxHeight = lineHeight * maxLines + 2;
        const fits = () => maxLines === 1
          ? probe.scrollWidth <= el.clientWidth + 0.5
          : probe.offsetHeight <= maxHeight && probe.scrollWidth <= el.clientWidth + 0.5;

        appendFormattedNodes(probe, raw);
        if (fits()) {
          setClamped(prev => (prev === null ? prev : null));
          return;
        }

        const chars = Array.from(raw);
        let low = 0;
        let high = chars.length - 1;
        let best = "...";
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          const prefix = chars.slice(0, mid).join("").trimEnd();
          const candidate = (prefix || chars.slice(0, mid).join("")) + "...";
          appendFormattedNodes(probe, candidate);
          if (fits()) {
            best = candidate;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        setClamped(prev => (prev?.raw === raw && prev.text === best ? prev : { raw, text: best }));
      } finally {
        probe.remove();
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [raw, maxLines, fontReady]);

  const cls = [
    "lab-field-value",
    name ? "lab-name" : "",
    maxLines === 1 ? "lab-field-clamp-1" : maxLines === 2 ? "lab-field-clamp-2" : "",
  ].filter(Boolean).join(" ");
  const shown = clamped?.raw === raw ? clamped.text : raw;

  return <div className="lab-field">
    <span>{label}</span><span>:</span>
    <span ref={valueRef} className={cls}>{formatPatientCardValue(shown)}</span>
  </div>;
}

function PatientHeader({ patient, report, fontReady }) {
  const age = [patient.age, patient.ageUnit || "Years"].join(" ");
  const status = report.status !== "Final" ? "Draft" : report.isPartial ? "Partial" : "Verified";
  return <>
    <section className="lab-patient">
      <div>
        <Field label="Patient ID" value={patient.id} />
        <Field label="Patient Name" value={patientName(patient)} name maxLines={1} fontReady={fontReady} />
        <Field label="Mobile No" value={patient.mobile} />
        <Field label="Age / Gender" value={[patient.age != null && age, patient.gender].filter(Boolean).join(" / ")} />
        <Field label="Referred By" value={patient.reference || "Self"} maxLines={1} fontReady={fontReady} />
      </div>
      <div>
        <Field label="Report No." value={report.number} />
        <Field label="Reported On" value={formatReportedOn(report)} />
        <Field label="Sample Type" value={report.sampleType || patient.sampleType} />
        <Field label="Address" value={patient.address} maxLines={2} fontReady={fontReady} />
        <ReportBarcode reportNumber={report.number} />
      </div>
    </section>
    {/* <div className="lab-title">
      <span>Laboratory Examination Report</span><span>{status} laboratory result</span>
    </div> */}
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

function Results({ rows, heading, customLayout }) {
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
          <tr key={key} className="lab-text-remark" data-layout-row-key={key} data-report-item-id={continuation ? undefined : row.reportItemId}>
            <td colSpan={4}>
              {customLayout ? <div className="lab-interpretation-layout">
                <b>{row.name}{continuation && " (Continued)"}</b>
                <InterpretationContent value={row.resultDisplay} contentFormat={row.contentFormat} />
                {row.remark && <div>{row.remark}</div>}
              </div> : <>
                <b>{row.name}{continuation && " (Continued)"}</b>
                <InterpretationContent value={row.resultDisplay} contentFormat={row.contentFormat} />
                {row.remark && <div>{row.remark}</div>}
              </>}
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

export default function ReportDocument({ report, patient, labProfile = {}, withoutLetterhead = false, pdfExport = false, layoutConfig = null }) {
  const stackRef = useRef(null);
  const initial = useMemo(() => {
    const plan = planReportPages(report || {}, layoutConfig);
    return plan.map((page, i) => ({
      ...page,
      rows: page.rows.map((entry, j) => {
        const row = prepareRow(entry.row, patient || {}, report);
        if (!layoutConfig && report?.interpretation && i === plan.length - 1 && j === page.rows.length - 1) {
          row.interpretation = [row.interpretation, report.interpretation].filter(Boolean).join("\n");
        }
        return { ...entry, row };
      }),
    }));
  }, [report, patient, withoutLetterhead, pdfExport, layoutConfig]);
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
    const scale = sheets[0] ? sheets[0].getBoundingClientRect().width / sheets[0].offsetWidth : 1;
    const boundary = sheet => Math.min(
      sheet.querySelector('.lab-signatures').getBoundingClientRect().top,
      layoutConfig ? sheet.getBoundingClientRect().bottom - layoutConfig.bottom * (96 / 25.4) * scale : Infinity,
    );
    for (const sheet of sheets) {
      for (const tr of sheet.querySelectorAll(".lab-results tbody tr:not(.lab-note)")) {
        const wrapped = [...tr.cells].some(cell => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getBoundingClientRect().height > 18 * scale;
        });
        tr.classList.toggle("lab-wrapped", wrapped);
      }
    }
    const overflowing = sheets.flatMap((sheet, index) =>
      sheet.querySelector(".lab-body").getBoundingClientRect().bottom >
      boundary(sheet) - 4 * scale ? [index] : []);
    if (!overflowing.length) {
      setLayout({ initial, pages, ready: true });
      return;
    }
    const next = overflowing.reduceRight((plan, index) => {
      const sheet = sheets[index];
      if (sheet.querySelector('.widal-print')) return plan;
      const row = [...sheet.querySelectorAll('[data-layout-row-key]')].at(-1);
      const element = row?.querySelector('.interpretation-content');
      const trailingHeight = element && layoutConfig
        ? Math.max(0, sheet.querySelector('.lab-body').getBoundingClientRect().bottom - element.getBoundingClientRect().bottom)
        : 0;
      const measurement = element ? { element, key: row.dataset.layoutRowKey, availableHeight:
        boundary(sheet) - element.getBoundingClientRect().top - trailingHeight - 12 * scale } : null;
      return splitReportPage(plan, index, measurement, layoutConfig);
    }, pages);
    if (next === pages) {
      setLayout({ initial, pages, error: "overflow" });
      return;
    }
    const frame = requestAnimationFrame(() => setLayout({ initial, pages: next }));
    return () => cancelAnimationFrame(frame);
  }, [initial, measured, pages, layoutConfig]);

  if (!report || !patient) return null;
  const asset = labProfile.letterheadAssetUrl;
  const letterhead = asset && asset !== "/skdc-report-letterhead.jpg"
    ? asset : import.meta.env.BASE_URL + "skdc-report-letterhead.jpeg";
  return <div ref={stackRef} data-pagination-state={measured?.error || (measured?.ready ? "ready" : "measuring")}
    style={reportLayoutStyles(layoutConfig)}
    className={`report-stack lab-stack ${layoutConfig ? "custom-report-layout" : ""} ${withoutLetterhead ? "without-letterhead" : ""} ${pdfExport ? "pdf-export" : ""}`}>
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
          <PatientHeader report={report} patient={patient} fontReady={Boolean(measured)} />
          {widal ? <WidalGrid panel={widal} department={department} /> :
            <Results rows={chunk.rows} customLayout={Boolean(layoutConfig)} heading={title + (continued ? " (Continued)" : "")} />}
        </div>
        {last && report.status === "Final" && !report.isPartial && <div className="lab-end">End of Report</div>}
        <Signatures profile={labProfile} page={index + 1} count={pages.length} />
      </article>;
    })}
  </div>;
}
