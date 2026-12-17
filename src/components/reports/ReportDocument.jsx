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
import { DoctorSignature, LetterheadLogo } from "../common/Icons";
import ReportBarcode from "./ReportBarcode";
import "./ReportDocument.css";

const reportTimeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatReportedOn({ reportedOn, finalisedAt }) {
  const value = String(reportedOn || date()).trim();
  const reportedDate = value.replace(
    /^(\d{2})\/(\d{2})\/(\d{4})\b/,
    "$1-$2-$3",
  );
  if (!finalisedAt || /\d{1,2}:\d{2}/.test(value)) return reportedDate;

  const timestamp = new Date(finalisedAt);
  if (Number.isNaN(timestamp.getTime())) return reportedDate;

  return `${reportedDate}, ${reportTimeFormat.format(timestamp)}`;
}

function formatPatientCardValue(value) {
  return String(value ?? "")
    .split(/([0-9]+)/)
    .map((part, index) =>
      index % 2 === 0 ? (
        part
      ) : (
        <span className="patient-card-digits" key={index}>
          {part}
        </span>
      ),
    );
}

function formatReportPatientName(patient) {
  return patientName({
    ...patient,
    name: String(patient.name ?? "")
      .toLowerCase()
      .replace(/(^|[\s-])\p{L}/gu, (initial) => initial.toUpperCase()),
  });
}

export default function ReportDocument({
  report,
  patient,
  labProfile = {},
  withoutLetterhead = false,
  pdfExport = false,
}) {
  const stackRef = useRef(null);
  const initial = useMemo(
    () => planReportPages(report || {}),
    [
      report,
      patient?.gender,
      patient?.age,
      patient?.ageUnit,
      withoutLetterhead,
      pdfExport,
    ],
  );
  const [layout, setLayout] = useState(null);
  const measured = layout?.initial === initial ? layout : null;
  const pages = measured?.pages || initial;

  useEffect(() => {
    let mounted = true;
    document.fonts?.ready.then(() => {
      if (mounted) setLayout(null);
    });
    const reflow = () => setLayout(null);
    window.addEventListener("resize", reflow);
    return () => {
      mounted = false;
      window.removeEventListener("resize", reflow);
    };
  }, [initial]);

  useLayoutEffect(() => {
    if (!stackRef.current || measured?.ready) return;
    const sheets = Array.from(
      stackRef.current.querySelectorAll(".report-paper"),
    );
    const overflowingPages = sheets.flatMap((sheet, index) => {
      const table = sheet.querySelector(".report-table, .widal-print");
      const end = sheet.querySelector(".report-end");
      const signature = sheet.querySelector(".signature");
      const footerTop = Math.min(
        signature.getBoundingClientRect().top,
        end?.getBoundingClientRect().top ?? Infinity,
      );
      return table.getBoundingClientRect().bottom > footerTop - 4
        ? [index]
        : [];
    });
    if (!overflowingPages.length) {
      setLayout({ initial, pages, ready: true });
      return;
    }
    const next = overflowingPages.reduceRight(
      (plan, index) => splitReportPage(plan, index),
      pages,
    );
    if (next === pages) {
      setLayout({ initial, pages, ready: true, overflow: true });
      return;
    }
    const frame = requestAnimationFrame(() =>
      setLayout({ initial, pages: next }),
    );
    return () => cancelAnimationFrame(frame);
  }, [initial, measured, pages]);

  if (!report || !patient) return null;

  const labPhones =
    labProfile.phones && labProfile.phones.length
      ? labProfile.phones.join(" · ")
      : "7380529916 · 8188826799";
  const labEmail =
    labProfile.email || "shreekrishnadiagnostic1feb2024@gmail.com";
  const labAddress =
    labProfile.address ||
    "Shop No. 7, 8, BP Square, Kalyanipuram, Haibat Mau Mawaiya, Near SGPGI, Raebareli Road, Lucknow - 226014";
  return (
    <div
      ref={stackRef}
      data-pagination-state={
        measured?.overflow
          ? "overflow"
          : measured?.ready
            ? "ready"
            : "measuring"
      }
      className={`report-stack ${
        withoutLetterhead ? "without-letterhead" : ""
      } ${pdfExport ? "pdf-export" : ""}`}
    >
      {pages.map((chunk, index) => {
        const widal = widalRows(
          chunk.title,
          chunk.rows.map((entry) => entry.row),
        );
        const last = index === pages.length - 1;
        const continued =
          index > 0 && pages[index - 1].sectionIndex === chunk.sectionIndex;
        const isTestStart = !continued;
        const department = String(chunk.department || "").trim();
        const baseHeading =
          department &&
          department.toLowerCase() !== "general" &&
          department.toLowerCase() !==
            String(chunk.title || "")
              .trim()
              .toLowerCase()
            ? `${department} : ${chunk.title}`
            : chunk.title;
        const heading = baseHeading + (continued ? " (Continued)" : "");
        // const continued = index > 0 && pages[index - 1].sectionIndex === chunk.sectionIndex;
        // const heading = chunk.title + (continued ? ' (Continued)' : '');
        return (
          <article
            key={index}
            className={`report-paper ${
              isTestStart ? "first-page" : "continuation-page"
            }`}
          >
            <div className="report-art" aria-hidden="true">
              <img
                className="report-letterhead-image"
                src={`${import.meta.env.BASE_URL}skdc-report-letterhead.jpeg`}
                alt=""
              />
              <div className="report-letterhead-clear-area" />
            </div>
            <div className="report-watermark" aria-hidden="true" />
            <div className="report-content">
              {isTestStart ? (
                <>
                  <header className="report-letterhead">
                    <div className="report-letterhead-brand">
                      <LetterheadLogo />
                      <span>
                        <b>Shree Krishna</b>
                        <strong>
                          Diagnostic Center <em>(SKDC)</em>
                        </strong>
                      </span>
                    </div>
                    <div className="report-letterhead-contact">
                      <b>
                        Pathology <i>•</i> Health Care
                      </b>
                      <span>{labPhones}</span>
                      <small>{labEmail}</small>
                    </div>
                    <p>{labAddress}</p>
                  </header>
                  <section className="patient-card">
                    <div>
                      <p>
                        <b>Patient ID</b>
                        <span>: {formatPatientCardValue(patient.id)}</span>
                      </p>
                      <p>
                        <b>Patient Name</b>
                        <span>
                          :{" "}
                          <span className="report-patient-name">
                            {formatPatientCardValue(
                              formatReportPatientName(patient),
                            )}
                          </span>
                        </span>
                      </p>
                      <p>
                        <b>Mobile No</b>
                        <span>: {formatPatientCardValue(patient.mobile)}</span>
                      </p>
                      <p>
                        <b>Age / Gender</b>
                        <span>
                          : {formatPatientCardValue(patient.age)}{" "}
                          {formatPatientCardValue(patient.ageUnit || "Years")} /{" "}
                          {formatPatientCardValue(
                            String(patient.gender || "").toUpperCase(),
                          )}
                        </span>
                      </p>
                      <p>
                        <b>Referred By</b>
                        <span>
                          :{" "}
                          {formatPatientCardValue(patient.reference || "Self")}
                        </span>
                      </p>
                    </div>
                    <div>
                      <p>
                        <b>Lab Code</b>
                        <span>: {formatPatientCardValue(report.number)}</span>
                      </p>
                      <p>
                        <b>Registered On</b>
                        <span>
                          :{" "}
                          {formatPatientCardValue(
                            report.registeredOn || patient.registeredOn || "—",
                          )}
                        </span>
                      </p>
                      <p>
                        <b>Collected On</b>
                        <span>
                          :{" "}
                          {formatPatientCardValue(
                            report.collectedOn || patient.collectedOn || "—",
                          )}
                        </span>
                      </p>
                      <p>
                        <b>Reported On</b>
                        <span>
                          : {formatPatientCardValue(formatReportedOn(report))}
                        </span>
                      </p>
                      <ReportBarcode reportNumber={report.number} />
                    </div>
                  </section>
                  <div className="report-title">
                    <span>Laboratory Examination Report</span>
                    <small>
                      {report.status !== "Final"
                        ? "Draft"
                        : report.isPartial
                          ? "Partial"
                          : "Verified"}{" "}
                      laboratory result
                    </small>
                  </div>
                </>
              ) : (
                <div className="continuation-title">
                  {report.isPartial && (
                    <small>Partial laboratory result </small>
                  )}
                  <b>
                    Report No. : {report.number} ·{" "}
                    <span className="report-patient-name">
                      {formatReportPatientName(patient)}
                    </span>{" "}
                    ({patient.id})
                  </b>
                </div>
              )}
              {widal ? (
                <WidalGrid panel={widal} department={department} />
              ) : (
                <table className="report-table">
                  <thead>
                    <tr className="department">
                      <td colSpan="4">{heading}</td>
                    </tr>
                    <tr>
                      <th>Test Description</th>
                      <th>
                        <span className="report-observed">
                          <span className="report-observed-value"> value</span>
                        </span>
                      </th>
                      <th>Units</th>
                      <th>Biological Reference Range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chunk.rows.map(({ row: test, key, continuation }) => {
                      const rawDisplay = test.resultDisplay;
                      const hasDisplay =
                        rawDisplay !== undefined &&
                        rawDisplay !== null &&
                        String(rawDisplay).trim() !== "";
                      const observed = continuation
                        ? (rawDisplay ?? "")
                        : hasDisplay
                          ? rawDisplay
                          : (test.value ?? "");
                      const hasObserved =
                        observed !== undefined &&
                        observed !== null &&
                        String(observed).trim() !== "";
                      const abnormal =
                        !continuation &&
                        isAbnormalResult(test, { patient, report });
                      const referenceRange = continuation
                        ? ""
                        : resolveReferenceRange(test, { patient, report })
                            .range;
                      const narrative =
                        test.testType === "document" ||
                        test.inputType === "multiline" ||
                        test.resultConfig?.control === "document" ||
                        String(observed ?? "").length > 200;
                      return (
                        <React.Fragment key={key}>
                          <tr
                            data-report-item-id={
                              continuation ? undefined : test.reportItemId
                            }
                            className={abnormal ? "out-of-range" : ""}
                          >
                            <td>
                              <b className="report-test-name">
                                {(test.name || "Investigation").toUpperCase()}
                                {continuation ? " (Continued)" : ""}
                              </b>
                              {/* {!continuation && <small>Method / As per laboratory protocol</small>} */}
                            </td>
                            <td>
                              <span
                                className={`report-observed${abnormal ? " is-out-of-range" : ""}`}
                              >
                                {!narrative && (
                                  <b className="report-observed-value">
                                    {hasObserved
                                      ? observed
                                      : continuation
                                        ? ""
                                        : "—"}
                                  </b>
                                )}
                              </span>
                            </td>
                            <td>{continuation ? "" : test.unit}</td>
                            <td>{referenceRange}</td>
                          </tr>
                          {((narrative && hasObserved) || test.remark) && (
                            <tr className="report-narrative-row">
                              <td colSpan="4">
                                {narrative && hasObserved && (
                                  <div>{observed}</div>
                                )}
                                {test.remark && (
                                  <small className="report-row-remark">
                                    {test.remark}
                                  </small>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {last && <div className="report-end">End of Report</div>}
              <div className="report-checked-by">CHECKED BY</div>
              <footer className="signature">
                <span className="signature-image">
                  <DoctorSignature />
                </span>
                <b className="signature-credentials">M.B.B.S., M.D.(PATH)</b>
              </footer>
            </div>
            <div className="report-page-number">
              Page {index + 1} of {pages.length}
            </div>
          </article>
        );
      })}
    </div>
  );
}
