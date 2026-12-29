import { normalizeReportItems } from '../utils/reportRows';
import { createReportPdf, waitForReportPages } from '../utils/reportPdf';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from 'react';
import { api, session } from '../api';
import { useReportReadyNotifications } from './useReportReadyNotifications';
import {
  STORAGE_KEY,
  CATALOGUE_VERSION,
  DEFAULT_LAB_PROFILE,
} from '../constants';
import {
  load,
  normalise,
  normaliseDoctor,
  mergeDoctors,
  mergeCatalogue,
  catalogueDetails,
  patientName,
  date,
  isToday,
  makeId,
  printDocument,
} from '../utils/helpers';

export const AppContext = createContext(null);

const reportNotificationRoles = ['administrator', 'receptionist', 'technician', 'pathologist'];

const fetchDraftReports = async () => {
  const reports = [];
  const limit = 100;
  for (let page = 1; ; page += 1) {
    const rows = await api.getReports({ status: 'Draft', page, limit });
    reports.push(...rows);
    if (rows.length < limit) return reports;
  }
};

export function AppProvider({ children }) {
  const getInitialView = () => {
    try {
      const pathname = window.location.pathname;
      if (pathname.startsWith('/test-catalogue') || pathname.startsWith('/tests')) return 'tests';
      if (pathname.startsWith('/patients')) return 'patients';
      if (pathname.startsWith('/billing')) return 'billing';
      if (pathname.startsWith('/results')) return 'results';
      if (pathname.startsWith('/reports')) return 'reports';
      if (pathname.startsWith('/doctors')) return 'doctors';
      if (pathname.startsWith('/business')) return 'business';
      if (pathname.startsWith('/profile')) return 'profile';
      if (pathname === '/setting/report-layout') return 'reportlayout';
      if (pathname.startsWith('/setting')) return 'setting';
      if (pathname.startsWith('/newreport')) return 'newreport';
    } catch { }
    return 'dashboard';
  };

  const [data, setData] = useState(load);
  const [view, setView] = useState(getInitialView);
  const [selectedId, setSelectedId] = useState(null);
  const [invoiceId, setInvoiceId] = useState(null);
  const [selectedInvoiceBill, setSelectedInvoiceBill] = useState(null);
  const [patientRecordId, setPatientRecordId] = useState(null);
  const [newReportPatientId, setNewReportPatientId] = useState('');
  const [newReportDoctorId, setNewReportDoctorId] = useState('');
  const [bookingFee, setBookingFee] = useState(0);
  const [testBookingLoading, setTestBookingLoading] = useState(false);
  const [testBookingApiInfo, setTestBookingApiInfo] = useState(null);
  const [testBookingRawJson, setTestBookingRawJson] = useState(null);
  const [showApiResponse, setShowApiResponse] = useState(false);
  const [bookingPickerKey, setBookingPickerKey] = useState(0);
  const [registrationGender, setRegistrationGender] = useState('');
  const [reportPrintMode, setReportPrintMode] = useState(null);
  const [reportPrintOption, setReportPrintOption] = useState('with');
  const [reportPdfMode, setReportPdfMode] = useState(null);
  const [isGeneratingReportPdf, setIsGeneratingReportPdf] = useState(false);
  const [patientSearch, setPatientSearch] = useState('');
  const registrationRef = useRef(null);
  const [notice, setNotice] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'forgot' | 'reset'
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [authNoticeType, setAuthNoticeType] = useState('error');
  const [loginError, setLoginError] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('skdc-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('skdc-sidebar-collapsed', String(next));
      } catch { }
      return next;
    });
  };

  const [loggedIn, setLoggedIn] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  // This feed is only visible on the dashboard, so polling it anywhere else
  // would be an unnecessary background request.
  const canViewReportNotifications =
    loggedIn && view === 'dashboard' && reportNotificationRoles.includes(currentUser?.role);
  const reportReady = useReportReadyNotifications(
    canViewReportNotifications,
    currentUser?._id || currentUser?.id
  );
  const [labProfile, setLabProfile] = useState(DEFAULT_LAB_PROFILE);
  const [testGroups, setTestGroups] = useState([]);
  const [dashboardStats, setDashboardStats] = useState(null);
  const workspaceSyncRef = useRef(0);
  const [workspaceSyncing, setWorkspaceSyncing] = useState(false);
  const [syncedWorkspaceKey, setSyncedWorkspaceKey] = useState('');
  const [reportPage, setReportPage] = useState(1);
  const [reportPages, setReportPages] = useState(1);
  const currentWorkspaceKey = loggedIn && ['reports', 'results', 'patientrecord'].includes(view)
    ? `${view}:${view === 'reports' ? reportPage : view === 'patientrecord' ? (patientRecordId || '') : ''}`
    : '';
  const workspaceLoading = Boolean(currentWorkspaceKey) && (workspaceSyncing || syncedWorkspaceKey !== currentWorkspaceKey);

  useEffect(() => {
    let cancelled = false;
    let retry;
    const unwatch = session.watch(() => {
      clearTimeout(retry);
      setLoggedIn(false);
      setCurrentUser(null);
      setAuthChecking(false);
      setView('dashboard');
      localStorage.removeItem(STORAGE_KEY);
      setData(load());
      setPatientSearch('');
      setTestBookingRawJson(null);
      setTestBookingApiInfo(null);
      setDashboardStats(null);
      setReportPage(1);
      setReportPages(1);
      setWorkspaceSyncing(false);
      setSyncedWorkspaceKey('');
      setTestGroups([]);
      setLabProfile(DEFAULT_LAB_PROFILE);
      setSelectedId(null);
      setInvoiceId(null);
      setSelectedInvoiceBill(null);
      setPatientRecordId(null);
      setNewReportPatientId('');
      setNewReportDoctorId('');
      setShowPassword(false);
      setNotice('');
    });
    async function restore() {
      try {
        const user = await session.restore(() => api.getMe());
        if (cancelled) return;
        setCurrentUser(user);
        setLoggedIn(Boolean(user));
        setAuthChecking(false);
      } catch (error) {
        if (cancelled) return;
        if (error.status === 401) setAuthChecking(false);
        else retry = setTimeout(restore, 5000);
      }
    }
    restore();
    return () => {
      cancelled = true;
      clearTimeout(retry);
      unwatch();
    };
  }, []);

  // Ensure no test groups are read/stored in localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('skdc-test-groups');
    } catch { }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname;
      if (pathname.startsWith('/test-catalogue') || pathname.startsWith('/tests')) {
        setView('tests');
      } else if (pathname.startsWith('/patients')) {
        setView('patients');
      } else if (pathname.startsWith('/billing')) {
        setView('billing');
      } else if (pathname.startsWith('/results')) {
        setView('results');
      } else if (pathname.startsWith('/reports')) {
        setView('reports');
      } else if (pathname.startsWith('/doctors')) {
        setView('doctors');
      } else if (pathname.startsWith('/business')) {
        setView('business');
      } else if (pathname.startsWith('/profile')) {
        setView('profile');
      } else if (pathname === '/setting/report-layout') {
        setView('reportlayout');
      } else if (pathname.startsWith('/setting')) {
        setView('setting');
      } else if (pathname.startsWith('/newreport')) {
        setView('newreport');
      } else if (pathname === '/' || pathname === '/dashboard') {
        setView('dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (newReportPatientId) {
      const patient = data.patients.find((p) => p.id === newReportPatientId);
      if (patient) {
        setNewReportDoctorId(patient.doctorId || '');
      }
    } else {
      setNewReportDoctorId('');
    }
  }, [newReportPatientId, data.patients]);

  const loadTestBookingData = async () => {
    try {
      setTestBookingLoading(true);
      const [groupRes, doctorsData, testsData] = await Promise.all([
        api.getTestGroups().catch(() => null),
        api.getDoctors().catch(() => null),
        api.getTests().catch(() => null),
      ]);

      const fetchedGroups = Array.isArray(groupRes) ? groupRes : groupRes?.data || [];
      if (groupRes) {
        setTestBookingRawJson(groupRes);
        setTestBookingApiInfo({
          status: 'success',
          count: Array.isArray(fetchedGroups) ? fetchedGroups.length : 0,
          message: groupRes._apiMessage || groupRes.message || 'Test groups retrieved successfully',
        });
      }

      if (Array.isArray(fetchedGroups) && fetchedGroups.length) {
        const processedGroups = fetchedGroups.map((g, idx) => ({
          id: g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          backendId: g._id,
          name: g.name,
          order: g.order !== undefined ? g.order : idx + 1,
          description: g.description,
          category: g.category,
          catalogTests: Array.isArray(g.tests) ? g.tests : [],
          recordType: g.recordType || 'catalog_category',
          tests:
            Array.isArray(g.tests) && g.tests.length
              ? g.tests
              : g.testNames && g.testNames.length
                ? g.testNames
                : Array.isArray(g.testIds)
                  ? g.testIds.map((t) => (typeof t === 'object' && t ? t.name : t))
                  : (g.tests || []).map((t) => (typeof t === 'object' && t ? t.name : t)),
          testObjects: Array.isArray(g.testIds) ? g.testIds : [],
          panels: Array.isArray(g.panels) ? g.panels : [],
          rawGroup: g,
        }));
        setTestGroups(processedGroups);

        const extractedTests = fetchedGroups.flatMap((g) =>
          (Array.isArray(g.testIds) ? g.testIds : []).map((t) => ({
            id: t._id,
            backendId: t._id,
            name: t.name,
            category: t.category || g.category,
            unit: t.unit || '',
            range: t.referenceRange || '',
            rate: t.rate || 0,
            alertable: t.alertable !== false,
          }))
        );

        setData((current) => {
          const next = { ...current };
          let changed = false;
          if (
            extractedTests.length ||
            (Array.isArray(testsData) && testsData.length)
          ) {
            const allNewTests = [
              ...(Array.isArray(testsData)
                ? testsData.map((t) => ({
                  id: t._id,
                  backendId: t._id,
                  name: t.name,
                  category: t.category,
                  unit: t.unit || '',
                  range: t.referenceRange || '',
                  rate: t.rate || 0,
                  alertable: t.alertable !== false,
                }))
                : []),
              ...extractedTests,
            ];
            next.tests = mergeCatalogue(allNewTests);
            changed = true;
          }
          if (Array.isArray(doctorsData) && doctorsData.length) {
            next.doctors = mergeDoctors(
              doctorsData.map((d) => ({
                id: d._id,
                backendId: d._id,
                doctorCode: d.doctorCode,
                name: d.name,
                specialty: d.specialty || '',
                mobile: d.mobile || '',
                address: d.address || '',
                referralPercentage: d.referralPercentage || 0,
              }))
            );
            changed = true;
          }
          if (changed) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          }
          return next;
        });
      }
    } catch (err) {
      console.warn('Backend loadTestBookingData error:', err);
    } finally {
      setTestBookingLoading(false);
    }
  };

  useEffect(() => {
    // The patient registration form and the booking page are the only places
    // that need the full booking catalogue.
    if (loggedIn && (view === 'patients' || view === 'newreport')) {
      loadTestBookingData();
    }
  }, [loggedIn, view]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice('');
    }, 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const save = (next) => {
    const updated = normalise(typeof next === 'function' ? next(data) : next);
    setData(updated);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(updated)); }
    catch { /* A full browser cache must not interrupt a successful server save. */ }
  };

  const syncWithBackend = async (requestedView = view) => {
    // Request only the data used by the active workspace. The booking
    // catalogue is loaded separately above because it is shared by the
    // patient-registration and booking screens.
    const requestId = ++workspaceSyncRef.current;
    const targetKey = ['reports', 'results', 'patientrecord'].includes(requestedView)
      ? `${requestedView}:${requestedView === 'reports' ? reportPage : requestedView === 'patientrecord' ? (patientRecordId || '') : ''}`
      : '';
    if (targetKey) {
      setSyncedWorkspaceKey('');
      setWorkspaceSyncing(true);
    }
    try {
      const needsPatients = ['patients', 'newreport'].includes(requestedView);
      const needsDoctors = requestedView === 'doctors';
      const needsDashboardStats = requestedView === 'dashboard';
      const reportParams =
        requestedView === 'dashboard'
          ? { limit: 10 }
          : requestedView === 'reports'
            ? { status: 'Final', limit: 100, page: reportPage }
            : requestedView === 'doctors'
              ? { limit: 100 }
              : requestedView === 'patientrecord' && patientRecordId
                ? {
                  patientId:
                    data.patients.find((patient) => patient.id === patientRecordId)?.backendId ||
                    patientRecordId,
                  limit: 100,
                }
                : null;
      const [
        fetchedPatients,
        recentReports,
        draftReports,
        fetchedDoctors,
        fetchedTests,
        fetchedGroups,
        fetchedLab,
        fetchedDashboardStats,
      ] = await Promise.all([
        needsPatients ? api.getPatients({ limit: 100 }).catch(() => null) : null,
        reportParams ? api.getReports(reportParams).catch(() => null) : null,
        requestedView === 'results' ? fetchDraftReports().catch(() => null) : null,
        needsDoctors ? api.getDoctors().catch(() => null) : null,
        null,
        null,
        null,
        needsDashboardStats ? api.getDashboardStats().catch(() => null) : null,
      ]);
      if (requestId !== workspaceSyncRef.current) return;
      if (requestedView === 'reports' && recentReports) {
        const pages = Math.max(1, recentReports.pagination?.pages || 1);
        setReportPages(pages);
        if (reportPage > pages) {
          setReportPage(pages);
          return;
        }
      }
      const fetchedReports = draftReports
        ? [...new Map([...draftReports, ...(recentReports || [])].map((report) => [report._id, report])).values()]
        : recentReports;

      if (needsDashboardStats) {
        setDashboardStats(fetchedDashboardStats);
      }

      if (fetchedLab) {
        setLabProfile({
          letterheadAssetUrl: fetchedLab.letterheadAssetUrl,
          signatureAssetUrl: fetchedLab.signatureAssetUrl,
          name: fetchedLab.name || 'Shree Krishna Diagnostic Center (SKDC)',
          tagline:
            fetchedLab.tagline || 'Pathology & Healthcare Diagnostic Centre',
          address:
            fetchedLab.address ||
            'Shop No. 7, 8, BP Square, Kalyanipuram, Haibat Mau Mawaiya, Near SGPGI, Raebareli Road, Lucknow - 226014',
          phones:
            fetchedLab.phones && fetchedLab.phones.length
              ? fetchedLab.phones
              : ['7380529916', '8188826799'],
          email: fetchedLab.email || 'shreekrishnadiagnostic1feb2024@gmail.com',
          certificateNumber:
            fetchedLab.medicalCertificate || 'CMEE26151240',
          registrationAuthority:
            fetchedLab.registrationDetails ||
            '',
          signatory: fetchedLab.signatory || {
            name: 'Dr. Iqra Sheikh',
            degrees: 'M.B.B.S., M.D. (Path)',
            designation: 'Consultant Pathologist',
          },
          authorisedSignatory:
            fetchedLab.authorisedSignatory ||
            'Dr. Iqra Sheikh, M.B.B.S., M.D. (Path)',
        });
      }

      if (Array.isArray(fetchedGroups) && fetchedGroups.length) {
        const processedGroups = fetchedGroups.map((g, idx) => ({
          id: g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          backendId: g._id,
          name: g.name,
          order: g.order !== undefined ? g.order : idx + 1,
          description: g.description,
          category: g.category,
          catalogTests: Array.isArray(g.tests) ? g.tests : [],
          recordType: g.recordType || 'catalog_category',
          tests:
            Array.isArray(g.tests) && g.tests.length
              ? g.tests
              : g.testNames && g.testNames.length
                ? g.testNames
                : Array.isArray(g.testIds)
                  ? g.testIds.map((t) => (typeof t === 'object' && t ? t.name : t))
                  : (g.tests || []).map((t) => (typeof t === 'object' && t ? t.name : t)),
          testObjects: Array.isArray(g.testIds) ? g.testIds : [],
          panels: Array.isArray(g.panels) ? g.panels : [],
          rawGroup: g,
        }));
        setTestGroups(processedGroups);
      }

      setData((current) => {
        let changed = false;
        const next = { ...current };

        if (Array.isArray(fetchedPatients) && fetchedPatients.length) {
          next.patients = fetchedPatients.map((p) => ({
            id: p.patientNumber || p._id,
            backendId: p._id,
            title: p.title || '',
            name: p.name,
            age: p.age,
            ageUnit: p.ageUnit || 'Years',
            gender: p.gender,
            mobile: p.mobile || '',
            email: p.email || '',
            aadhaar: p.aadhaar || '',
            patientHistory: p.patientHistory || '',
            onlineReportRequested: Boolean(p.onlineReportRequested),
            doctorId: p.doctorId?._id || p.doctorId || '',
            reference: p.doctorNameSnapshot || p.doctorId?.name || 'Self',
            address: p.address || '',
            sampleType: p.sampleType || 'Blood',
            registeredOn:
              p.registeredOn ||
              (p.createdAt
                ? new Intl.DateTimeFormat('en-IN', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                }).format(new Date(p.createdAt))
                : date()),
            collectedOn: p.collectedOn || '',
            createdAt: p.createdAt,
          }));
          changed = true;
        }

        if (Array.isArray(fetchedReports)) {
          next.reports = fetchedReports.map((r) => {
            const existingLocal = (current.reports || []).find(
              (lr) =>
                lr.id === r._id ||
                lr.backendId === r._id ||
                lr.number === r.reportNumber
            );
            const reportFee = Number(
              r.fee !== undefined ? r.fee : existingLocal?.fee || 0
            );
            const reportDiscount = Number(
              r.discount !== undefined
                ? r.discount
                : existingLocal?.discount || 0
            );
            const reportPaid = Number(
              r.paid !== undefined ? r.paid : existingLocal?.paid || 0
            );
            const reportDue = Math.max(
              0,
              reportFee - reportDiscount - reportPaid
            );
            return {
              id: r._id,
              backendId: r._id,
              number: r.reportNumber,
              patientId:
                r.patientSnapshot?.patientNumber ||
                r.patientId?._id ||
                r.patientId,
              patientSnapshot: r.patientSnapshot,
              status: r.status,
              createdOn: new Intl.DateTimeFormat('en-IN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              }).format(new Date(r.createdAt)),
              registeredOn:
                r.registeredOn ||
                (r.createdAt
                  ? new Intl.DateTimeFormat('en-IN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  }).format(new Date(r.createdAt))
                  : date()),
              createdAt: r.createdAt,
              sampleType: r.sampleType || existingLocal?.sampleType || 'Blood',
              collectedOn: r.collectedOn || existingLocal?.collectedOn || '',
              reportedOn: r.reportedOn || existingLocal?.reportedOn || '',
              isPartial: r.isPartial ?? false,
              finalResultIds: r.finalResultIds,
              finalisedAt: r.finalisedAt,
              fee: reportFee,
              discount: reportDiscount,
              paid: reportPaid,
              paymentMethod:
                r.paymentMethod || existingLocal?.paymentMethod || 'Cash',
              paidOn: r.paidOn || existingLocal?.paidOn || '',
              isCollected: Boolean(
                r.isCollected ||
                existingLocal?.isCollected ||
                (reportPaid > 0 && reportDue === 0)
              ),
              doctorId: r.doctorId || '',
              doctorPercentage: r.doctorSnapshot?.referralPercentage || 0,
              testGroups: r.testGroupNames || [],
              version: r.version,
              calculationInputs: r.calculationInputs || [],
              bookedServices: r.bookedServices || [],
              invoice: r.invoice || null,
              hasCustomItemOrder: Boolean(r.hasCustomItemOrder),
              tests: normalizeReportItems(r.items || []),
            };
          });
          changed = true;
        }

        if (Array.isArray(fetchedDoctors) && fetchedDoctors.length) {
          next.doctors = mergeDoctors(
            fetchedDoctors.map((d) => ({
              id: d._id,
              backendId: d._id,
              doctorCode: d.doctorCode,
              name: d.name,
              specialty: d.specialty || '',
              mobile: d.mobile || '',
              address: d.address || '',
              referralPercentage: d.referralPercentage || 0,
            }))
          );
          changed = true;
        }

        const groupTests = (
          Array.isArray(fetchedGroups) ? fetchedGroups : []
        ).flatMap((g) =>
          (Array.isArray(g.testIds) ? g.testIds : []).map((t) => ({
            id: t._id,
            backendId: t._id,
            name: t.name,
            category: t.category || g.category,
            unit: t.unit || '',
            range: t.referenceRange || '',
            rate: t.rate || 0,
            alertable: t.alertable !== false,
          }))
        );

        if (
          groupTests.length ||
          (Array.isArray(fetchedTests) && fetchedTests.length)
        ) {
          next.tests = mergeCatalogue([
            ...(Array.isArray(fetchedTests)
              ? fetchedTests.map((t) => ({
                id: t._id,
                backendId: t._id,
                code: t.code || t.testCode || '',
                name: t.name || t.investigation,
                investigation: t.investigation || t.name,
                category: t.category || 'General',
                unit: t.unit || '',
                range: t.referenceRange || t.range || '',
                rate: t.rate !== undefined ? Number(t.rate) : Number(t.pricing?.mrp || t.pricing?.net || 0),
                alertable: t.alertable !== false,
                method: t.method || '',
                sampleInstructions: t.sampleInstructions || '',
              }))
              : []),
            ...groupTests,
          ]);
          changed = true;
        }

        if (changed) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
          catch { /* The server page is still available if storage is full. */ }
        }
        return next;
      });
    } catch (error) {
      // Individual requests are handled independently above, but retain the
      // existing screen data if the API is temporarily unavailable.
      console.warn('Workspace data load failed:', error);
    } finally {
      if (requestId === workspaceSyncRef.current) {
        if (targetKey) setSyncedWorkspaceKey(targetKey);
        setWorkspaceSyncing(false);
      }
    }
  };

  const activeRecordSyncId = view === 'patientrecord' ? patientRecordId : '';
  useEffect(() => {
    if (loggedIn && view !== 'tests') {
      syncWithBackend();
    }
    return () => {
      workspaceSyncRef.current++;
      setSyncedWorkspaceKey('');
    };
  }, [loggedIn, view, reportPage, activeRecordSyncId]);

  useEffect(() => {
    const syncStorage = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const incoming = normalise(JSON.parse(event.newValue));
        // A different tab may be showing only drafts or the latest dashboard rows.
        setData(current => ({ ...incoming, reports: current.reports }));
      } catch { }
    };
    window.addEventListener('storage', syncStorage);
    return () => window.removeEventListener('storage', syncStorage);
  }, []);

  // Computed state
  const selected = data.reports.find((report) => report.id === selectedId);
  const selectedPatient = selected && (
    data.patients.find(patient => patient.id === selected.patientId) ||
    (selected.patientSnapshot && { ...selected.patientSnapshot, id: selected.patientSnapshot.patientNumber || selected.patientId })
  );
  const invoiceReport = selectedInvoiceBill?.id === invoiceId
    ? selectedInvoiceBill
    : data.reports.find((report) => report.id === invoiceId);
  const invoicePatient =
    invoiceReport &&
    (data.patients.find((patient) => patient.id === invoiceReport.patientId) || invoiceReport.patientSnapshot);
  const recordPatient = data.patients.find(
    (patient) => patient.id === patientRecordId
  );
  const finalReports = data.reports.filter(
    (report) => report.status === 'Final'
  );
  const totalPatients = Number.isFinite(dashboardStats?.metrics?.registeredPatients)
    ? dashboardStats.metrics.registeredPatients
    : data.patients.length;
  const todayPatients = data.patients.filter((p) =>
    isToday(p.registeredOn || p.createdOn || p.createdAt)
  ).length;
  const todayBookings = data.reports.filter((r) =>
    isToday(r.registeredOn || r.createdOn || r.createdAt)
  ).length;
  const pendingReports = Number.isFinite(dashboardStats?.metrics?.draftReports)
    ? dashboardStats.metrics.draftReports
    : data.reports.filter(
      (report) => report.status === 'Draft' || report.status === 'Pending'
    ).length;
  const todayRevenue = dashboardStats?.metrics?.todayReceived;
  const todayRelease = data.reports.filter(
    (r) =>
      (r.status === 'Final' || r.status === 'Completed') &&
      isToday(r.createdOn || r.createdAt || r.registeredOn)
  ).length;
  const latestReport =
    data.reports && data.reports.length > 0 ? data.reports[0] : null;
  const latestPatient = latestReport
    ? data.patients.find((p) => p.id === latestReport.patientId)
    : null;
  const catalogue = data.tests;

  const chosenInvestigations = (form) => {
    const individuallySelected = form.getAll('tests').map((t) => String(t).trim()).filter(Boolean);
    const bookableTestIds = form.getAll('bookableTestIds').map((id) => String(id).trim()).filter(Boolean);
    const selectedGroupIds = form.getAll('testGroups').map((g) => String(g).trim()).filter(Boolean);

    // ONLY expand genuine orderable panels (recordType === 'panel'), NEVER department categories!
    const panelTests = testGroups
      .filter((group) => group.recordType === 'panel' && (selectedGroupIds.includes(group.id) || selectedGroupIds.includes(group.name)))
      .flatMap((group) => (group.tests || []).map((t) => (typeof t === 'string' ? t : t.name)));

    const allNames = Array.from(new Set([...individuallySelected, ...panelTests]));
    const resolvedTests = [];
    const seen = new Set();

    // 1. Resolve by bookableTestIds if present
    for (const testId of bookableTestIds) {
      for (const group of testGroups) {
        const tests = Array.isArray(group.tests) ? group.tests : [];
        const match = tests.find((t) => t && String(t.id || t._id) === testId);
        if (match && typeof match === 'object') {
          const key = (match.name || testId).toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            let rate = match.name && match.name.toLowerCase() === 'hemoglobin' ? 500 : (Number(match.rate) || 0);
            if (!rate && match.parameters?.[0]?.rate) rate = Number(match.parameters[0].rate);
            if (!rate && match.pricing?.mrp) rate = Number(match.pricing.mrp);

            resolvedTests.push({
              id: String(match.id || match._id),
              name: match.name,
              category: group.name,
              categoryId: group.backendId || group._id,
              unit: match.unit || match.parameters?.[0]?.unit || '',
              range: match.referenceRange || match.parameters?.[0]?.referenceRange || '',
              rate,
            });
          }
        }
      }
    }

    // 2. Resolve remaining names
    for (const name of allNames) {
      const cleanLower = String(name || '').trim().toLowerCase();
      if (seen.has(cleanLower)) continue;
      seen.add(cleanLower);

      let found = false;
      for (const group of testGroups) {
        if (Array.isArray(group.tests)) {
          const matchedTest = group.tests.find((t) => {
            const tName = typeof t === 'string' ? t : t?.name || t?.investigation;
            return String(tName || '').trim().toLowerCase() === cleanLower;
          });
          if (matchedTest && typeof matchedTest === 'object') {
            let rate = matchedTest.name && matchedTest.name.toLowerCase() === 'hemoglobin' ? 500 : (Number(matchedTest.rate) || 0);
            let unit = matchedTest.unit || '';
            let range = matchedTest.referenceRange || '';

            if (Array.isArray(matchedTest.parameters) && matchedTest.parameters.length > 0) {
              const pWithRate = matchedTest.parameters.find(
                (p) => p && p.rate !== undefined && p.rate !== null && Number(p.rate) > 0
              );
              if (pWithRate) rate = Number(pWithRate.rate);
              else if (matchedTest.parameters[0]?.rate !== undefined)
                rate = Number(matchedTest.parameters[0].rate);

              if (!unit && matchedTest.parameters[0]?.unit) unit = matchedTest.parameters[0].unit;
              if (!range && matchedTest.parameters[0]?.referenceRange) range = matchedTest.parameters[0].referenceRange;
            }
            if (!rate && matchedTest.rate) rate = Number(matchedTest.rate);
            if (!rate && matchedTest.pricing?.mrp) rate = Number(matchedTest.pricing.mrp);

            resolvedTests.push({
              id: String(matchedTest._id || matchedTest.id || name),
              name: matchedTest.name || name,
              category: group.name,
              categoryId: group.backendId || group._id,
              unit,
              range,
              rate,
            });
            found = true;
            break;
          }
        }
      }

      if (!found) {
        const match = catalogue.find(
          (t) => (t.name || t.investigation || '').trim().toLowerCase() === cleanLower
        );
        if (match) {
          resolvedTests.push({
            id: String(match.id || match._id || name),
            name: match.name || name,
            category: match.category || 'General',
            unit: match.unit || '',
            range: match.range || match.referenceRange || '',
            rate: match.name && match.name.toLowerCase() === 'hemoglobin' ? 500 : Number(match.rate || 0),
          });
        } else {
          resolvedTests.push({
            id: name,
            name,
            rate: cleanLower === 'hemoglobin' ? 500 : 0,
            unit: '',
            range: '',
          });
        }
      }
    }

    const genuinePanelIds = testGroups
      .filter((g) => g.recordType === 'panel' && (selectedGroupIds.includes(g.id) || selectedGroupIds.includes(g.name)))
      .map((g) => g.name);

    return {
      tests: resolvedTests,
      bookableTestIds: resolvedTests.map((t) => t.id).filter(Boolean),
      groups: genuinePanelIds,
    };
  };

  const registerPatient = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const chosen = chosenInvestigations(form);
    const doctorId = String(form.get('doctorId') || '');
    const referringDoctor = data.doctors.find(
      (doctor) => doctor.id === doctorId || doctor.backendId === doctorId
    );

    const title = String(form.get('title') || '');
    const rawName = String(form.get('name') || '').trim();
    const firstName = String(form.get('firstName') || '').trim();
    const lastName = String(form.get('lastName') || '').trim();
    const name = rawName || [firstName, lastName].filter(Boolean).join(' ');
    const age = Number(form.get('age'));
    const ageUnit = String(form.get('ageUnit') || 'Years');
    const gender = String(form.get('gender') || '');
    const mobile = String(form.get('mobile') || '').trim();
    const email = String(form.get('email') || '').trim();
    const aadhaar = String(form.get('aadhaar') || '').trim();
    const patientHistory = String(form.get('patientHistory') || '').trim();
    const onlineReportRequested =
      form.get('onlineReportRequested') === 'on' ||
      form.get('onlineReportRequested') === 'true' ||
      Boolean(form.get('onlineReportRequested'));
    const address = String(form.get('address') || '').trim();
    const sampleType =
      String(form.get('sampleType') || 'Blood').trim() || 'Blood';
    const registeredOn =
      String(form.get('registeredOn') || date()).trim() || date();
    const collectedOn =
      String(form.get('collectedOn') || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get('reportedOn') || '').trim();
    const feeOverrideRaw = form.get('feeOverride');
    const feeOverride = feeOverrideRaw !== null && feeOverrideRaw !== '' ? Number(feeOverrideRaw) : null;
    const paidAmount = Number(form.get('paidAmount') || 0);

    let backendResult = null;
    let apiMsg = '';
    let apiErr = '';
    try {
      backendResult = await api.createPatient({
        title,
        name,
        age,
        ageUnit,
        gender,
        mobile,
        email,
        aadhaar,
        patientHistory,
        onlineReportRequested,
        address,
        sampleType,
        registeredOn,
        collectedOn,
        reportedOn,
        feeOverride: feeOverride !== null ? feeOverride : undefined,
        doctorId:
          referringDoctor?.backendId ||
          (referringDoctor?.id?.length === 24 ? referringDoctor.id : (doctorId && doctorId !== 'Self' ? doctorId : undefined)),
        tests: chosen.tests.map((t) => t.name),
        bookableTestIds: chosen.bookableTestIds,
        testGroups: chosen.groups,
      });
      if (backendResult) {
        apiMsg = backendResult._apiMessage || 'Patient registered successfully';
      }
    } catch (err) {
      setNotice(err.message || 'Patient registration failed.');
      return;
    }

    const createdPatient = backendResult?.patient;
    const createdReport = backendResult?.report;

    const patient = {
      id: createdPatient?.patientNumber || makeId('SKDC', data.patients.length),
      backendId: createdPatient?._id,
      title,
      name,
      age,
      ageUnit,
      gender,
      mobile,
      email,
      aadhaar,
      patientHistory,
      onlineReportRequested,
      sampleType,
      registeredOn,
      collectedOn: createdPatient?.collectedOn || collectedOn,
      doctorId: referringDoctor?.id || '',
      reference: referringDoctor?.name || 'Self',
      address,
    };

    const report = createdReport
      ? {
        id: createdReport._id,
        backendId: createdReport._id,
        number: createdReport.reportNumber,
        version: createdReport.version,
        patientId: patient.id,
        sampleType,
        registeredOn: createdReport.registeredOn || registeredOn,
        collectedOn: createdReport.collectedOn || collectedOn,
        reportedOn: createdReport.reportedOn || reportedOn,
        isPartial: createdReport.isPartial ?? false,
        finalResultIds: createdReport.finalResultIds,
        finalisedAt: createdReport.finalisedAt,
        status: createdReport.status || 'Draft',
        createdOn: registeredOn,
        fee: Number(createdReport.fee || 0),
        paid: Number(createdReport.paid || 0),
        doctorId: referringDoctor?.id || '',
        doctorPercentage: referringDoctor?.referralPercentage || 0,
        testGroups: chosen.groups,
        bookedServices: createdReport.bookedServices || [],
        hasCustomItemOrder: Boolean(createdReport.hasCustomItemOrder),
        tests: normalizeReportItems(createdReport.items || []),
      }
      : chosen.tests.length > 0
        ? {
          id: crypto.randomUUID(),
          number: makeId('SKDC-R', data.reports.length),
          patientId: patient.id,
          sampleType,
          registeredOn,
          collectedOn,
          reportedOn,
          status: 'Draft',
          createdOn: registeredOn,
          fee:
            feeOverride !== null
              ? feeOverride
              : chosen.tests.reduce(
                (total, test) => total + Number(test.rate || 0),
                0
              ),
          paid: paidAmount,
          doctorId: referringDoctor?.id || '',
          doctorPercentage: referringDoctor?.referralPercentage || 0,
          testGroups: chosen.groups,
          bookedServices: chosen.tests.map((t) => ({
            categoryName: t.category || '',
            name: t.name,
            rateSnapshot: Number(t.rate || (t.name?.toLowerCase() === 'hemoglobin' ? 500 : 0)),
            testType: t.testType || 'investigation',
          })),
          tests: chosen.tests.map((test) => ({ ...test, value: '' })),
        }
        : null;

    save({
      ...data,
      patients: [patient, ...data.patients],
      reports: report ? [report, ...data.reports] : data.reports,
    });
    formElement?.reset?.();
    setRegistrationGender('');
    setBookingPickerKey((key) => key + 1);

    if (backendResult) {
      setNotice({
        message: apiMsg || 'Patient registered successfully',
        type: 'success',
      });
    } else if (apiErr) {
      setNotice({
        message: apiErr,
        type: 'warning',
      });
    } else {
      setNotice({
        message: 'Patient registered successfully',
        type: 'success',
      });
    }
    return backendResult ? { success: true, patient: { ...patient, ...createdPatient, id: patient.id } } : { success: true, patient };
  };

  const updatePatient = async (patientId, payload) => {
    const existing = data.patients.find(
      (p) => p.id === patientId || p.backendId === patientId
    );
    const identifier = existing?.backendId || patientId;

    let backendResult = null;
    let apiMsg = '';
    let apiErr = '';

    try {
      backendResult = await api.updatePatient(identifier, payload);
      if (backendResult) {
        apiMsg = backendResult._apiMessage || 'Patient updated successfully';
      }
    } catch (err) {
      console.warn('Backend updatePatient fallback:', err);
      apiErr = err.message || 'Server connection error';
    }

    const referringDoctor = data.doctors.find(
      (doc) => doc.id === payload.doctorId || doc.backendId === payload.doctorId
    );

    const updatedPatient = {
      ...existing,
      ...payload,
      id: existing?.id || patientId,
      backendId: existing?.backendId || (backendResult?._id ? backendResult._id : undefined),
      title: payload.title !== undefined ? payload.title : existing?.title || '',
      name: payload.name !== undefined ? payload.name.trim() : existing?.name || '',
      age: payload.age !== undefined ? Number(payload.age) : existing?.age,
      ageUnit: payload.ageUnit || existing?.ageUnit || 'Years',
      gender: payload.gender || existing?.gender || '',
      mobile: payload.mobile !== undefined ? payload.mobile.trim() : existing?.mobile || '',
      email: payload.email !== undefined ? payload.email.trim() : existing?.email || '',
      aadhaar: payload.aadhaar !== undefined ? payload.aadhaar.trim() : existing?.aadhaar || '',
      patientHistory: payload.patientHistory !== undefined ? payload.patientHistory.trim() : existing?.patientHistory || '',
      onlineReportRequested: payload.onlineReportRequested !== undefined ? Boolean(payload.onlineReportRequested) : existing?.onlineReportRequested || false,
      address: payload.address !== undefined ? payload.address.trim() : existing?.address || '',
      sampleType: payload.sampleType !== undefined ? payload.sampleType : existing?.sampleType || 'Blood',
      registeredOn: payload.registeredOn !== undefined ? payload.registeredOn : existing?.registeredOn || '',
      doctorId: referringDoctor?.id || payload.doctorId || '',
      reference: referringDoctor?.name || (payload.doctorId ? 'Self' : existing?.reference || 'Self'),
    };

    save((current) => ({
      ...current,
      patients: current.patients.map((p) =>
        p.id === updatedPatient.id || (updatedPatient.backendId && p.backendId === updatedPatient.backendId)
          ? updatedPatient
          : p
      ),
      reports: current.reports.map((r) =>
        r.patientId === updatedPatient.id
          ? {
            ...r,
            sampleType: updatedPatient.sampleType || r.sampleType,
          }
          : r
      ),
    }));

    if (backendResult) {
      setNotice({
        message: apiMsg || 'Patient details updated successfully',
        type: 'success',
      });
    } else if (apiErr) {
      setNotice({
        message: `Saved locally: ${apiErr}`,
        type: 'warning',
      });
    } else {
      setNotice({
        message: 'Patient details updated successfully',
        type: 'success',
      });
    }

    return updatedPatient;
  };

  const updateReport = async (reportId, payload) => {
    const existing = data.reports.find(
      (r) => r.id === reportId || r.backendId === reportId || r.number === reportId
    );
    const identifier = existing?.backendId || existing?.id || reportId;

    const backendResult = await api.updateReport(identifier, { ...payload, expectedVersion: existing?.version });
    const updatedReport = {
      ...existing,
      id: existing?.id || backendResult._id,
      backendId: backendResult._id,
      status: backendResult.status,
      version: backendResult.version,
      calculationInputs: backendResult.calculationInputs ?? existing?.calculationInputs,
      sampleType: backendResult.sampleType,
      reportedOn: backendResult.reportedOn,
      isPartial: backendResult.isPartial ?? false,
      finalResultIds: backendResult.finalResultIds,
      finalisedAt: backendResult.finalisedAt,
      collectedOn: backendResult.collectedOn,
      fee: backendResult.fee,
      discount: backendResult.discount,
      paid: backendResult.paid,
      bookedServices: backendResult.bookedServices ?? existing?.bookedServices,
      tests: backendResult.items ? normalizeReportItems(backendResult.items, existing?.tests) : existing?.tests || [],
    };
    save((current) => ({
      ...current,
      reports: current.reports.map((report) => report.id === updatedReport.id ? updatedReport : report),
    }));
    setNotice({ message: backendResult._apiMessage || 'Report updated successfully', type: 'success' });
    return updatedReport;
  };

  const syncSavedReport = (reportId, serverReport) => {
    if (!serverReport) return;
    const targetId = String(reportId || serverReport._id || serverReport.id || '');
    if (!targetId) return;
    save((current) => ({
      ...current,
      reports: current.reports.map((item) => {
        if (
          String(item.backendId || '') !== targetId &&
          String(item.id || '') !== targetId &&
          String(item.number || '') !== targetId
        ) {
          return item;
        }
        return {
          ...item,
          id: item.id || serverReport._id,
          backendId: serverReport._id || item.backendId,
          status: serverReport.status ?? item.status,
          version: serverReport.version ?? item.version,
          reportedOn: serverReport.reportedOn ?? item.reportedOn,
          isPartial: serverReport.isPartial ?? false,
          finalResultIds: serverReport.finalResultIds,
          finalisedAt: serverReport.finalisedAt,
          sampleType: serverReport.sampleType ?? item.sampleType,
          collectedOn: serverReport.collectedOn ?? item.collectedOn,
          calculationInputs: serverReport.calculationInputs ?? item.calculationInputs,
          bookedServices: serverReport.bookedServices ?? item.bookedServices,
          hasCustomItemOrder: serverReport.hasCustomItemOrder ?? item.hasCustomItemOrder,
          tests: Array.isArray(serverReport.items)
            ? normalizeReportItems(serverReport.items, item.tests)
            : item.tests,
        };
      }),
    }));
  };

  const finalise = async (report, event, allowPartial = false, confirmPartial = false, finalisationPassword) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const customReportedOn =
      String(values.get('reportedOn') || date()).trim() || date();
    const nameCounts = new Map();
    for (const row of report.tests || []) {
      nameCounts.set(row.name, (nameCounts.get(row.name) || 0) + 1);
    }
    const tests = report.tests.map((test) => {
      const idKey = test.reportItemId ? String(test.reportItemId) : '';
      const allowNameFallback = !idKey && nameCounts.get(test.name) === 1;
      const formVal = idKey
        ? values.get(idKey)
        : (allowNameFallback ? values.get(test.name) : null);
      const formRemark = idKey
        ? values.get(`${idKey}-remark`)
        : (allowNameFallback ? values.get(`${test.name}-remark`) : null);
      const isChoice = Array.isArray(test.optionIds);
      return {
        ...test,
        value: isChoice
          ? String(test.value ?? '').trim()
          : String(test.value !== undefined ? test.value : (formVal ?? '')).trim(),
        unit: String(values.get(`${idKey || test.name}-unit`) || test.unit || '').trim(),
        range: String(values.get(`${idKey || test.name}-range`) || test.range || '').trim(),
        remark: String(test.remark !== undefined ? test.remark : (formRemark ?? '')).trim(),
      };
    });
    if (!allowPartial && tests.some((test) => !test.optional && !(test.formulaSnapshot || test.resultConfig?.control === 'calculated') &&
        (test.optionIds ? !test.optionIds.length : !String(test.value ?? '').trim()))) {
      setNotice('Enter every observed value before finalising.');
      return;
    }

    const targetId = report.backendId || report.id;
    if (!targetId) {
      setNotice('This report must be saved on the server before finalization.');
      return;
    }
    let finalized;
    {
      try {
        const resultsPayload = tests.map((t) => ({
          reportItemId: t.reportItemId,
          testName: t.name,
          ...((t.formulaSnapshot || t.resultConfig?.control === 'calculated')
            ? (t.override ? { override: t.override } : {})
            : t.widal ? { widal: t.widal } : t.optionIds ? { optionIds: t.optionIds } : { value: t.value }),
          remark: t.remark,
          showTextRemark: t.showTextRemark,
          contentFormat: t.contentFormat,
          reviewed: t.reviewed,
        }));
        finalized = await api.finalizeReport(targetId, {
          expectedVersion: report.version,
          correctFinal: report.correctFinal,
          items: resultsPayload,
          reportedOn: customReportedOn,
          allowPartial, confirmPartial, finalisationPassword,
        });
        reportReady.refresh.current?.();
      } catch (err) {
        if (err.status === 403 || err.status === 429) return { passwordError: err.message };
        setNotice(err.message || 'Could not finalise the report.');
        return;
      }
    }

    const updated = {
      ...report,
      correctFinal: false,
      status: finalized?.status || 'Final',
      version: finalized?.version,
      isPartial: finalized?.isPartial ?? false,
      finalResultIds: finalized?.finalResultIds,
      reportedOn: finalized?.reportedOn || customReportedOn,
      finalisedAt: finalized?.finalisedAt ?? report.finalisedAt,
      calculationInputs: finalized?.calculationInputs ?? report.calculationInputs,
      bookedServices: finalized?.bookedServices ?? report.bookedServices,
      tests: finalized?.items ? normalizeReportItems(finalized.items, tests) : tests,
    };
    save((current) => ({
      ...current,
      reports: current.reports.map((item) =>
        item.id === report.id ? updated : item
      ),
    }));
    setSelectedId(updated.id);
    setReportPage(1);
    window.history.replaceState({}, '', '/reports');
    setView('preview');
    setNotice('Report finalised and ready to print.');
  };

  const openReport = (report) => {
    setSelectedId(report.id);
    setView('preview');
    if (report?.backendId) {
      api.getReport(report.backendId).then((fresh) => {
        if (fresh?._id) syncSavedReport(report.backendId, fresh);
      }).catch(() => {});
    }
  };

  const openInvoice = (report) => {
    const fee = Number(report.fee || 0);
    const discount = Number(report.discount || 0);
    const paid = Number(report.paid || 0);
    const due = Math.max(0, fee - discount - paid);
    if (due > 0) {
      setNotice(
        `Collect remaining balance of ₹${due.toFixed(
          2
        )} before generating the invoice for ${report.number}.`
      );
      return;
    }
    setSelectedInvoiceBill(report.invoice ? report : null);
    setInvoiceId(report.id);
    setView('invoice');
  };

  const reorderReportTests = async (reportId, orderedItemIds) => {
    try {
      const targetId = String(reportId);
      const res = await api.reorderReportItems(targetId, orderedItemIds);
      if (res) {
        setData((current) => {
          const next = { ...current };
          next.reports = (next.reports || []).map((r) => {
            if (
              String(r.id) === targetId ||
              String(r.backendId) === targetId ||
              String(r.number) === targetId
            ) {
              const newTests = res.items ? normalizeReportItems(res.items, r.tests) : r.tests;

              return {
                ...r,
                version: res.version,
                bookedServices: res.bookedServices ?? r.bookedServices,
                hasCustomItemOrder: true,
                tests: newTests,
              };
            }
            return r;
          });
          return next;
        });
        setNotice({
          message: 'Investigation order saved successfully.',
          type: 'success',
        });
        return res;
      }
    } catch (err) {
      console.warn('Backend reorderReportTests error:', err);
      throw err;
    }
  };

  const shareReportPdf = async () => {
    if (!selected) return;
    const outputMode = reportPrintOption;
    const fileName = `SKDC-Report-${selected.number}${outputMode === 'without' ? '-without-letterhead' : ''
      }.pdf`;
    setReportPdfMode(outputMode);
    setIsGeneratingReportPdf(true);
    try {
      await new Promise((resolve) =>
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(resolve)
        )
      );
      const pdf = await createReportPdf(document.querySelector('.preview-container .report-stack'));
      const file = new File([pdf], fileName, { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({
            files: [file],
            title: `Report ${selected.number}`,
          });
        } catch (error) {
          if (error?.name !== 'AbortError') throw error;
        }
      } else {
        const downloadUrl = URL.createObjectURL(pdf);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = fileName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        setNotice('PDF generated and downloaded. It is ready to share.');
      }
    } catch {
      setNotice('Unable to generate the PDF. Please try again.');
    } finally {
      setReportPdfMode(null);
      setIsGeneratingReportPdf(false);
    }
  };

  const printCatalogue = () => {
    document.body.classList.add('print-catalogue');
    printDocument('SKDC-Test-Availability');
    window.setTimeout(
      () => document.body.classList.remove('print-catalogue'),
      1000
    );
  };

  const createReport = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const patientId = form.get('patientId');
    const chosen = chosenInvestigations(form);
    if (!patientId || !chosen.tests.length) {
      setNotice({
        title: 'Validation',
        message:
          'Choose a patient and at least one test group or individual investigation.',
        type: 'warning',
      });
      return;
    }
    const patient = data.patients.find((item) => item.id === patientId);
    const formDoctorId = String(
      form.get('doctorId') || newReportDoctorId || ''
    ).trim();
    const doctorIdToUse = formDoctorId || patient?.doctorId || '';
    const referringDoctor = data.doctors.find(
      (doctor) => doctor.id === doctorIdToUse || doctor.backendId === doctorIdToUse
    );
    const inputFee = Number(form.get('fee') || 0);
    const calculatedFee = chosen.tests.reduce(
      (total, test) => total + Number(test.rate || 0),
      0
    );
    const fee = inputFee > 0 ? inputFee : calculatedFee;
    const sampleType =
      String(form.get('sampleType') || patient?.sampleType || 'Blood').trim() ||
      'Blood';
    const registeredOn =
      String(
        form.get('registeredOn') || patient?.registeredOn || date()
      ).trim() || date();
    const collectedOn =
      String(form.get('collectedOn') || registeredOn).trim() || registeredOn;
    const reportedOn = String(form.get('reportedOn') || '').trim();

    let backendReport = null;
    let apiMsg = '';
    let apiErr = '';
    try {
      const patientIdentifier = patient?.backendId || patient?.id;
      const backendDoctorId =
        referringDoctor?.backendId ||
        (referringDoctor?.id?.length === 24 ? referringDoctor.id : undefined);
      try {
        backendReport = await api.createReport({
          patientId: patientIdentifier,
          doctorId: backendDoctorId,
          feeOverride: fee,
          sampleType,
          registeredOn,
          collectedOn,
          reportedOn,
          tests: chosen.tests.map((t) => t.name),
          bookableTestIds: chosen.tests.map((t) => t.id).filter(Boolean),
          testGroups: chosen.groups,
        });
      } catch (innerErr) {
        if (
          patient &&
          (innerErr.message?.toLowerCase().includes('not found') ||
            innerErr.status === 404)
        ) {
          const regResult = await api.createPatient({
            title: patient.title || '',
            name: patient.name,
            age: patient.age,
            ageUnit: patient.ageUnit || 'Years',
            gender: patient.gender,
            mobile: patient.mobile || '',
            address: patient.address || '',
            sampleType,
            registeredOn,
            collectedOn,
            reportedOn,
            doctorId: backendDoctorId,
            tests: [],
          });
          if (regResult?.patient?._id) {
            patient.backendId = regResult.patient._id;
            backendReport = await api.createReport({
              patientId: regResult.patient._id,
              doctorId: backendDoctorId,
              feeOverride: fee,
              sampleType,
              registeredOn,
              collectedOn,
              reportedOn,
              tests: chosen.tests.map((t) => t.name),
              bookableTestIds: chosen.tests.map((t) => t.id).filter(Boolean),
              testGroups: chosen.groups,
            });
          }
        } else {
          throw innerErr;
        }
      }

      if (backendReport) {
        apiMsg = backendReport._apiMessage || 'Draft report created successfully';
      }
    } catch (err) {
      setNotice(err.message || 'Booking failed.');
      return;
    }

    const report = backendReport
      ? {
        id: backendReport._id,
        backendId: backendReport._id,
        number: backendReport.reportNumber,
        patientId,
        sampleType,
        registeredOn: backendReport.registeredOn || registeredOn,
        collectedOn: backendReport.collectedOn || collectedOn,
        reportedOn: backendReport.reportedOn || reportedOn,
        isPartial: backendReport.isPartial ?? false,
        finalResultIds: backendReport.finalResultIds,
        finalisedAt: backendReport.finalisedAt,
        status: backendReport.status || 'Draft',
        createdOn: registeredOn,
        fee: Number(backendReport.fee || fee || 0),
        paid: Number(backendReport.paid || 0),
        doctorId: referringDoctor?.id || backendReport.doctorId || '',
        doctorBackendId: referringDoctor?.backendId,
        doctorPercentage:
          referringDoctor?.referralPercentage ??
          backendReport.doctorSnapshot?.referralPercentage ??
          0,
        testGroups: chosen.groups,
        version: backendReport.version,
        calculationInputs: backendReport.calculationInputs || [],
        bookedServices: backendReport.bookedServices || [],
        invoice: backendReport.invoice || null,
        hasCustomItemOrder: Boolean(backendReport.hasCustomItemOrder),
        tests: normalizeReportItems(backendReport.items || []),
      }
      : {
        id: crypto.randomUUID(),
        number: makeId('SKDC-R', data.reports.length),
        patientId,
        sampleType,
        registeredOn,
        collectedOn,
        reportedOn,
        status: 'Draft',
        createdOn: registeredOn,
        fee,
        paid: 0,
        doctorId: referringDoctor?.id || '',
        doctorBackendId: referringDoctor?.backendId,
        doctorPercentage: referringDoctor?.referralPercentage || 0,
        testGroups: chosen.groups,
        bookedServices: chosen.tests.map((t) => ({
          name: t.name,
          rateSnapshot: Number(t.rate || (t.name?.toLowerCase() === 'hemoglobin' ? 500 : 0)),
          testType: t.testType || 'investigation',
        })),
        tests: chosen.tests.map((test) => ({ ...test, value: '' })),
      };

    const updatedPatients = data.patients.map((p) => {
      if (p.id === patientId && referringDoctor) {
        return {
          ...p,
          doctorId: referringDoctor.id,
          reference: referringDoctor.name,
        };
      }
      return p;
    });

    save({
      ...data,
      patients: updatedPatients,
      reports: [report, ...data.reports],
    });
    formElement?.reset?.();
    setNewReportPatientId('');
    setNewReportDoctorId('');
    setBookingFee(0);

    if (backendReport) {
      setNotice({
        message: apiMsg || 'Draft report created successfully',
        type: 'success',
      });
    } else if (apiErr) {
      setNotice({
        message: apiErr,
        type: 'warning',
      });
    } else {
      setNotice({
        message: 'Draft report created successfully',
        type: 'success',
      });
    }

    setView('results');
  };

  const addTest = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const test = catalogueDetails({
      code: String(form.get('code') || '').trim().toUpperCase(),
      name: String(form.get('name') || '').trim(),
      category: String(form.get('category') || '').trim(),
      unit: String(form.get('unit') || '').trim(),
      range: String(form.get('range') || '').trim(),
      rate: form.get('rate'),
    });
    if (!test.name) return;
    if (
      catalogue.some(
        (item) => (item.name || '').toLowerCase() === test.name.toLowerCase()
      )
    ) {
      setNotice('This investigation already exists.');
      return;
    }
    let backendTest = null;
    try {
      backendTest = await api.createTest({
        code: test.code,
        name: test.name,
        category: test.category || 'Biochemistry',
        unit: test.unit || '',
        referenceRange: test.range,
        rate: Number(test.rate || 0),
      });
      setNotice(`✓ ${test.name} added to the test catalogue.`);
    } catch (err) {
      console.warn('Backend add test fallback:', err);
      setNotice(`${test.name} added to the test catalogue.`);
    }
    const saved = {
      ...test,
      backendId: backendTest?._id,
      id: backendTest?._id || test.name,
    };
    save({ ...data, tests: [...catalogue, saved] });
    formElement?.reset?.();
  };

  const saveTest = async (originalName, draft) => {
    const updated = catalogueDetails({ ...draft, name: originalName });
    const existing = catalogue.find((t) => t.name === originalName);
    const targetId =
      existing?.backendId ||
      (existing?.id && String(existing.id).length === 24
        ? existing.id
        : null) ||
      originalName;
    let savedBackendId = existing?.backendId;
    try {
      const backendTest = await api.updateTest(targetId, {
        name: updated.name,
        category: updated.category,
        unit: updated.unit,
        referenceRange: updated.range,
        rate: Number(updated.rate || 0),
        alertable: updated.alertable !== false,
      });
      if (backendTest?._id) {
        savedBackendId = backendTest._id;
        updated.backendId = backendTest._id;
        updated.id = backendTest._id;
      }
      setNotice(`✓ ${updated.name} updated successfully.`);
    } catch (err) {
      console.warn('Backend update test fallback:', err);
      setNotice(`${updated.name} updated.`);
    }
    save({
      ...data,
      tests: catalogue.map((test) =>
        test.name === originalName
          ? {
            ...updated,
            backendId: savedBackendId,
            id: savedBackendId || test.id,
          }
          : test
      ),
    });
  };

  const removeTest = async (name) => {
    const existing = catalogue.find((t) => t.name === name);
    const targetId =
      existing?.backendId ||
      (existing?.id && String(existing.id).length === 24
        ? existing.id
        : null) ||
      name;
    try {
      await api.deleteTest(targetId);
      setNotice(`✓ ${name} removed from the catalogue.`);
    } catch (err) {
      console.warn('Backend delete test fallback:', err);
      setNotice(`${name} removed from the catalogue.`);
    }
    save({ ...data, tests: catalogue.filter((test) => test.name !== name) });
  };

  const addDoctor = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const raw = {
      name: String(form.get('name')).trim(),
      specialty: String(form.get('specialty')).trim(),
      mobile: String(form.get('mobile')).trim(),
      address: String(form.get('address')).trim(),
      referralPercentage: form.get('referralPercentage'),
    };
    if (!raw.name) return;
    let backendDoctor = null;
    try {
      backendDoctor = await api.createDoctor({
        name: raw.name,
        specialty: raw.specialty,
        mobile: raw.mobile,
        address: raw.address,
        referralPercentage: Number(raw.referralPercentage || 0),
      });
    } catch (err) {
      console.warn('Backend add doctor fallback:', err);
    }
    const doctor = normaliseDoctor({
      id: backendDoctor?._id || crypto.randomUUID(),
      backendId: backendDoctor?._id,
      doctorCode:
        backendDoctor?.doctorCode || makeId('DR', data.doctors.length),
      name: raw.name,
      specialty: raw.specialty,
      mobile: raw.mobile,
      address: raw.address,
      referralPercentage: raw.referralPercentage,
    });
    save({ ...data, doctors: [doctor, ...data.doctors] });
    formElement?.reset?.();
    setNotice(`${doctor.name} saved to the referring doctor directory.`);
  };

  const updateDoctor = async (doctorId, draft) => {
    const updated = normaliseDoctor({ ...draft, id: doctorId });
    if (!updated.name) {
      setNotice('A doctor or organisation name is required.');
      return;
    }
    const existing = data.doctors.find((d) => d.id === doctorId);
    if (existing?.backendId || (doctorId && doctorId.length === 24)) {
      try {
        await api.updateDoctor(existing?.backendId || doctorId, {
          name: updated.name,
          specialty: updated.specialty,
          mobile: updated.mobile,
          address: updated.address,
          referralPercentage: Number(updated.referralPercentage || 0),
        });
      } catch (err) {
        console.warn('Backend update doctor fallback:', err);
      }
    }
    save({
      ...data,
      doctors: data.doctors.map((doctor) =>
        doctor.id === doctorId ? updated : doctor
      ),
    });
    setNotice(`${updated.name} updated.`);
  };

  const collectPayment = async (report, paymentData) => {
    const isObject = typeof paymentData === 'object' && paymentData !== null;
    const prevPaid = Number(report.paid || 0);
    const numTotal =
      isObject && paymentData.total !== undefined
        ? Number(paymentData.total)
        : Number(report.fee || 0);
    const numDiscount =
      isObject && paymentData.discount !== undefined
        ? Number(paymentData.discount)
        : Number(report.discount || 0);
    const paymentMethod =
      (isObject && (paymentData.paymentMode || paymentData.paymentMethod)) ||
      report.paymentMethod ||
      'Cash';

    let collectingNow = 0;
    if (isObject) {
      if (paymentData.collectingNow !== undefined) {
        collectingNow = Number(paymentData.collectingNow);
      } else if (paymentData.amount !== undefined) {
        collectingNow = Number(paymentData.amount);
      } else if (paymentData.received !== undefined) {
        const rVal = Number(paymentData.received);
        collectingNow = rVal >= prevPaid ? rVal - prevPaid : rVal;
      }
    } else {
      collectingNow = Number(paymentData || 0);
    }
    collectingNow = Math.max(0, collectingNow);

    const netPayable = Math.max(0, numTotal - numDiscount);
    const newTotalPaid = Math.min(netPayable, prevPaid + collectingNow);
    const newDue = Math.max(0, netPayable - newTotalPaid);

    if (report.backendId || (report.id && report.id.length === 24)) {
      try {
        const invoices = await api.getInvoices({
          reportId: report.backendId || report.id,
        });
        if (Array.isArray(invoices) && invoices.length) {
          await api.recordPayment(invoices[0]._id, {
            amount: collectingNow,
            method: paymentMethod,
            discount: numDiscount,
          });
        }
      } catch (err) {
        console.warn('Backend payment recording fallback:', err);
      }
    }

    save({
      ...data,
      reports: data.reports.map((item) =>
        item.id === report.id
          ? {
            ...item,
            fee: numTotal,
            discount: numDiscount,
            paid: newTotalPaid,
            paymentMethod: paymentMethod,
            paidOn: date(),
            isCollected: newDue === 0,
          }
          : item
      ),
    });

    const p = data.patients.find((item) => item.id === report.patientId);
    const pName = p ? patientName(p) : 'Patient';
    if (newDue === 0) {
      setNotice({
        title: 'Payment complete',
        message:
          prevPaid > 0
            ? `Due cleared: ₹${collectingNow.toFixed(
              2
            )} collected for ${pName} (${report.number
            }). Full bill of ₹${numTotal.toFixed(
              2
            )} is now Paid in Full. Tax Invoice is ready to print.`
            : `Full payment of ₹${collectingNow.toFixed(
              2
            )} recorded for ${pName} (${report.number
            }). Tax Invoice is ready to print.`,
        type: 'success',
      });
    } else {
      setNotice({
        title: 'Partial payment recorded',
        message: `Partial payment of ₹${collectingNow.toFixed(
          2
        )} recorded for ${pName} (${report.number
          }). Remaining due: ₹${newDue.toFixed(
            2
          )}. Tax invoice will be generated upon full payment.`,
        type: 'warning',
      });
    }
  };

  useEffect(() => {
    if (!reportPrintMode || !selected) return;
    let cancelled = false;
    const print = async () => {
      try {
        await waitForReportPages(document.querySelector('.preview-container .report-stack'));
        if (!cancelled) printDocument('SKDC-Report-' + selected.number);
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      } finally {
        if (!cancelled) setReportPrintMode(null);
      }
    };
    print();
    return () => { cancelled = true; };
  }, [reportPrintMode, selected]);

  const handleLogin = async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const username = String(values.get('username') || '').trim();
    const password = String(values.get('password') || '').trim();
    setLoginError('');

    if (!username || !password) {
      setLoginError('Please enter username/email and password.');
      return;
    }

    try {
      setAuthLoading(true);
      const loginRes = await api.login(username, password);
      if (!loginRes || !loginRes.user) {
        throw new Error('Invalid login response from server.');
      }
      setCurrentUser(loginRes.user);
      if (loginRes.user.laboratory) {
        const lab = loginRes.user.laboratory;
        setLabProfile((prev) => ({
          ...prev,
          name: lab.name || prev.name,
          letterheadAssetUrl: lab.letterheadAssetUrl || prev.letterheadAssetUrl,
          signatureAssetUrl: lab.signatureAssetUrl || prev.signatureAssetUrl,
          address: lab.address || prev.address,
          phones:
            lab.phones && lab.phones.length ? lab.phones : prev.phones,
          email: lab.email || prev.email,
          certificateNumber: lab.medicalCertificate || prev.certificateNumber,
          authorisedSignatory:
            lab.authorisedSignatory || prev.authorisedSignatory,
          registrationAuthority:
            lab.registrationDetails || prev.registrationAuthority,
        }));
      }
      setLoggedIn(true);
      setLoginError('');
      setNotice({ message: `Welcome, ${loginRes.user.name || loginRes.user.username}.`, type: 'success' });
    } catch (err) {
      setLoggedIn(false);
      setLoginError(err.message || 'Invalid username or password');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const isEmail = identifier.includes('@');
      const payload = isEmail ? { email: identifier } : { username: identifier };
      const res = await api.forgetPassword(payload);

      const emailReturned = res?.email || identifier;
      setMaskedEmail(emailReturned);
      setAuthMode('reset');

      let msg = `OTP sent to ${emailReturned}. Valid for 10 minutes.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType('success');
    } catch (err) {
      setAuthNotice(
        err.message ||
        'Failed to send OTP. Please check the email/username and try again.'
      );
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    const identifier = forgotIdentifier.trim();
    if (!identifier) return;

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const isEmail = identifier.includes('@');
      const payload = isEmail ? { email: identifier } : { username: identifier };
      const res = await api.forgetPassword(payload);

      let msg = `A new OTP has been sent to ${res?.email || identifier}.`;
      if (res?.devOtp) {
        msg += ` [Dev OTP: ${res.devOtp}]`;
      }
      setAuthNotice(msg);
      setAuthNoticeType('success');
    } catch (err) {
      setAuthNotice(err.message || 'Failed to resend OTP.');
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    if (newPassword.length < 6) {
      setAuthNotice('Password must be at least 6 characters long.');
      setAuthNoticeType('error');
      return;
    }
    if (newPassword !== confirmPassword) {
      setAuthNotice('Passwords do not match. Please re-enter.');
      setAuthNoticeType('error');
      return;
    }
    if (!resetOtp.trim()) {
      setAuthNotice('Please enter the 6-digit OTP code.');
      setAuthNoticeType('error');
      return;
    }

    try {
      setAuthLoading(true);
      setAuthNotice('');
      const identifier = forgotIdentifier.trim();
      const isEmail = identifier.includes('@');
      const payload = {
        ...(isEmail ? { email: identifier } : { username: identifier }),
        otp: resetOtp.trim(),
        newPassword,
      };

      await api.resetPassword(payload);

      setAuthMode('login');
      setResetOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({
        title: 'Password reset successful',
        message:
          'Your password has been reset successfully! You can now log in with your new password.',
        type: 'success',
      });
    } catch (err) {
      setAuthNotice(
        err.message || 'Failed to reset password. Please verify the OTP.'
      );
      setAuthNoticeType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch (err) {
      console.warn('Logout error:', err);
    }
  };

  const value = {
    canViewReportNotifications,
    reportReadyNotifications: reportReady.notifications,
    reportNotificationsUnavailable: reportReady.unavailable,
    data,
    setData,
    view,
    setView,
    selectedId,
    setSelectedId,
    invoiceId,
    setInvoiceId,
    patientRecordId,
    setPatientRecordId,
    newReportPatientId,
    setNewReportPatientId,
    newReportDoctorId,
    setNewReportDoctorId,
    bookingFee,
    setBookingFee,
    testBookingLoading,
    setTestBookingLoading,
    testBookingApiInfo,
    setTestBookingApiInfo,
    testBookingRawJson,
    setTestBookingRawJson,
    showApiResponse,
    setShowApiResponse,
    bookingPickerKey,
    setBookingPickerKey,
    registrationGender,
    setRegistrationGender,
    reportPrintMode,
    setReportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    reportPdfMode,
    setReportPdfMode,
    isGeneratingReportPdf,
    setIsGeneratingReportPdf,
    patientSearch,
    setPatientSearch,
    registrationRef,
    notice,
    setNotice,
    showPassword,
    setShowPassword,
    authMode,
    setAuthMode,
    forgotIdentifier,
    setForgotIdentifier,
    maskedEmail,
    setMaskedEmail,
    resetOtp,
    setResetOtp,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showNewPassword,
    setShowNewPassword,
    authLoading,
    setAuthLoading,
    authNotice,
    setAuthNotice,
    authNoticeType,
    setAuthNoticeType,
    loginError,
    setLoginError,
    loggedIn,
    setLoggedIn,
    authChecking,
    currentUser,
    setCurrentUser,
    labProfile,
    setLabProfile,
    testGroups,
    setTestGroups,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleSidebar,

    // Computed
    selected,
    selectedPatient,
    invoiceReport,
    invoicePatient,
    recordPatient,
    finalReports,
    reportPage, reportPages, setReportPage,
    workspaceLoading,
    totalPatients,
    todayPatients,
    todayBookings,
    pendingReports,
    todayRevenue,
    todayRelease,
    latestReport,
    latestPatient,
    catalogue,

    // Methods
    save,
    syncWithBackend,
    loadTestBookingData,
    chosenInvestigations,
    registerPatient,
    updatePatient,
    updateReport,
    syncSavedReport,
    finalise,
    openReport,
    openInvoice,
    shareReportPdf,
    printCatalogue,
    createReport,
    addTest,
    saveTest,
    removeTest,
    addDoctor,
    updateDoctor,
    collectPayment,
    handleLogin,
    handleLogout,
    handleSendOtp,
    handleResendOtp,
    handleResetPassword,
    reorderReportTests,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
