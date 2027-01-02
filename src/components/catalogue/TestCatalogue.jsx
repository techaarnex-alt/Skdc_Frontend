import FormulaManagement from './FormulaManagement';
import React, { useState, useEffect, useCallback, useMemo, useReducer } from 'react';
import { useApp } from '../../context/AppContext';
import { api } from '../../api';
import { scheduleCatalogueRead } from './scheduleCatalogueRead';
import { loadPrintableCatalogue, openCataloguePrint } from './cataloguePrint';
import CategoryNav from './CategoryNav';
import CatalogueTable from './CatalogueTable';
import TestView from './TestView';
import TestEdit from './TestEdit';
import Breadcrumbs from './Breadcrumbs';
import ReorderModal from './ReorderModal';
import './TestCatalogue.css';

// URL Parser for nested catalogue routing
const parseCataloguePath = () => {
  const pathname = window.location.pathname;
  // Match patterns:
  // /test-catalogue/:category/:testId/edit
  // /test-catalogue/:category/new
  // /test-catalogue/:category/:testId
  // /test-catalogue/:category
  // /test-catalogue
  const segments = pathname.replace(/^\/test-catalogue\/?/, '').split('/').filter(Boolean);

  if (segments.length === 0) {
    return { mode: 'list', category: 'All', testId: null };
  }

  const category = decodeURIComponent(segments[0]);

  if (segments[1] === 'new') {
    return { mode: 'new', category, testId: null };
  }

  if (segments.length >= 2) {
    const testId = decodeURIComponent(segments[1]);
    const isEdit = segments[2] === 'edit';
    return { mode: isEdit ? 'edit' : 'view', category, testId };
  }

  return { mode: 'list', category, testId: null };
};

export default function TestCatalogue() {
  const formulaId = new URLSearchParams(window.location.search).get('formula');
  const [showFormulas, setShowFormulas] = useState(Boolean(formulaId));
  const { currentUser } = useApp();
  const canManageFormulas = ['administrator', 'pathologist'].includes(currentUser?.role);

  // Route state
  const [route, setRoute] = useState(parseCataloguePath);
  const [notice, setNotice] = useState('');
  const [printLoading, setPrintLoading] = useState(false);
  const [printError, setPrintError] = useState('');

  const handlePrintCatalogue = async () => {
    setPrintError('');
    const preview = window.open('about:blank', '_blank');
    if (!preview) {
      setPrintError('Print preview was blocked. Allow pop-ups for this site and try again.');
      return;
    }

    setPrintLoading(true);
    try {
      preview.opener = null;
      preview.document.title = 'SKDC-Test-Availability';
      preview.document.body.textContent = 'Loading saved test catalogue…';
      const groups = await loadPrintableCatalogue(api, AbortSignal.timeout(30000));
      if (preview.closed) return;
      openCataloguePrint(preview, groups);
    } catch (error) {
      preview.close();
      const message = error.name === 'TimeoutError'
        ? 'Loading the saved catalogue timed out. Please try again.'
        : error.message || 'Please try again.';
      setPrintError(`Could not open the test catalogue print preview. ${message}`);
    } finally {
      setPrintLoading(false);
    }
  };

  // Categories & Dynamic Counts
  const [categoriesData, setCategoriesData] = useState({ categories: [], totals: {} });
  const [categoryRevision, refreshCategories] = useReducer(n => n + 1, 0);

  // Tests list state
  const [tests, setTests] = useState([]);
  const [testsLoading, setTestsLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, pages: 1 });
  const [searchQuery, setSearchQuery] = useState('');
  const [search, setSearch] = useState('');
  const [testTypeFilter, setTestTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [listRevision, refreshTests] = useReducer(n => n + 1, 0);

  // Commit a new query and its page reset together, after typing stops.
  const query = searchQuery.trim();
  useEffect(() => {
    if (!query || query === search) return;
    const timer = setTimeout(() => {
      setSearch(query);
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, search]);

  // Modals
  const [showCategoryReorderModal, setShowCategoryReorderModal] = useState(false);

  // Synchronize route with browser history
  const navigateTo = useCallback((path) => {
    window.history.pushState({}, '', path);
    setRoute(parseCataloguePath());
  }, []);

  // Listen to popstate for browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseCataloguePath());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => scheduleCatalogueRead(async signal => {
    try {
      const data = await api.getCatalogueCategories(signal);
      if (!signal.aborted) setCategoriesData(data || { categories: [], totals: {} });
    } catch (error) {
      if (!signal.aborted) setNotice(error.message || 'Could not load categories.');
    }
  }), [categoryRevision]);

  useEffect(() => {
    if (route.mode !== 'list') return;
    return scheduleCatalogueRead(async signal => {
      setTestsLoading(true);
      const params = { page: currentPage, limit: pageSize };
      if (search) params.search = search;
      if (testTypeFilter !== 'all') params.testType = testTypeFilter;
      if (statusFilter !== 'all') params.status = statusFilter;

      try {
        const res = await api.getCatalogueTests(route.category, params, signal);
        if (signal.aborted) return;
        const rows = Array.isArray(res) ? res : (res?.tests || []);
        setTests(rows);
        setPagination(res?.pagination || {
          page: currentPage, limit: pageSize, total: rows.length, pages: 1,
        });
      } catch (error) {
        if (signal.aborted) return;
        setTests([]);
        setPagination({ page: currentPage, limit: pageSize, total: 0, pages: 1 });
        setNotice(error.message || 'Could not load catalogue tests.');
      } finally {
        if (!signal.aborted) setTestsLoading(false);
      }
    });
  }, [route.mode, route.category, currentPage, pageSize, search, testTypeFilter, statusFilter, listRevision]);

  // Reset pagination when category, search or filters change
  const handleCategorySelect = (cat) => {
    setCurrentPage(1);
    setSearchQuery('');
    setSearch('');
    setTestTypeFilter('all');
    setStatusFilter('all');
    navigateTo(`/test-catalogue/${encodeURIComponent(cat)}`);
  };

  const handleSearchChange = (q) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearch('');
      setCurrentPage(1);
    }
  };

  const handlePageSizeChange = (size) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  // Save category reordering (Level 1 Reordering)
  const handleSaveCategoryOrder = async (orderedCategoryNames) => {
    await api.reorderCatalogueCategories(orderedCategoryNames);
    refreshCategories();
    setNotice('Category order updated successfully.');
    setTimeout(() => setNotice(''), 3000);
  };

  // Delete test
  const handleDeleteTest = async (test) => {
    const testName = test.name || 'this test';
    if (!window.confirm(`Are you sure you want to remove "${testName}" from the catalogue?`)) {
      return;
    }

    try {
      await api.deleteCatalogueTest(test.id || test._id);
      setNotice(`"${testName}" has been removed from catalogue.`);
      setTimeout(() => setNotice(''), 3000);
      refreshCategories();
      refreshTests();
    } catch (err) {
      alert(err.message || 'Failed to remove test');
    }
  };

  // Build Breadcrumbs
  const breadcrumbs = useMemo(() => {
    const list = [
      { label: 'Test Catalogue', path: '/test-catalogue' },
    ];

    if (route.category && route.category !== 'All') {
      list.push({
        label: route.category,
        path: `/test-catalogue/${encodeURIComponent(route.category)}`,
      });
    }

    if (route.mode === 'new') {
      list.push({ label: 'New Test', path: '' });
    } else if (route.mode === 'view' || route.mode === 'edit') {
      const currentTest = tests.find((t) => String(t.id || t._id) === String(route.testId));
      const testName = currentTest?.name || 'Test Details';
      list.push({
        label: testName,
        path: `/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}`,
      });
      if (route.mode === 'edit') {
        list.push({ label: 'Edit', path: '' });
      }
    }

    return list;
  }, [route, tests]);

  return (
    <div className="catalogue-container page-container">
      {/* Top Header */}
      <header className="page-head catalogue-page-head">
        <div>
          <span className="eyebrow">TEST CATALOGUE</span>
          <p className="page-head-subtext">
            Nested test catalogue management with 3-level ordering, parameters &amp; rates.
          </p>
        </div>
        <div className="catalogue-page-head-actions">
          {canManageFormulas && <button type="button" className="secondary" onClick={() => setShowFormulas((current) => !current)}>
            {showFormulas ? 'Close Formula Management' : 'Formula Management'}
          </button>}
          <button type="button" className="secondary" onClick={handlePrintCatalogue} disabled={printLoading}>
            {printLoading ? 'Loading print preview…' : 'Print test availability / Save PDF'}
          </button>
        </div>
      </header>

      {/* Breadcrumb Navigation */}
      <Breadcrumbs crumbs={breadcrumbs} onNavigate={navigateTo} />

      {/* Category Navigation Tabs (Phases 2 & 3) */}
      <CategoryNav
        categories={categoriesData.categories}
        totals={categoriesData.totals}
        selectedCategory={route.category || 'All'}
        onSelectCategory={handleCategorySelect}
        onOpenCategoryReorder={() => setShowCategoryReorderModal(true)}
      />

      {canManageFormulas && showFormulas && <FormulaManagement initialId={formulaId} />}

      {notice && <div className="catalogue-notice-banner">{notice}</div>}
      {printError && <div className="catalogue-notice-banner" role="alert">{printError}</div>}

      {/* Dynamic Route View Switching (Phases 3, 4, 5, 6) */}
      {route.mode === 'list' && (
        <section className="panel catalogue-main-panel">
          <CatalogueTable
            tests={tests}
            totalTests={pagination.total}
            category={route.category || 'All'}
            searchQuery={searchQuery}
            onSearchChange={handleSearchChange}
            testTypeFilter={testTypeFilter}
            onTestTypeFilterChange={value => { setTestTypeFilter(value); setCurrentPage(1); }}
            statusFilter={statusFilter}
            onStatusFilterChange={value => { setStatusFilter(value); setCurrentPage(1); }}
            pageSize={pageSize}
            onPageSizeChange={handlePageSizeChange}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            totalPages={pagination.pages}
            loading={testsLoading}
            onViewTest={(test) =>
              navigateTo(
                `/test-catalogue/${encodeURIComponent(test.category || route.category)}/${encodeURIComponent(test.id || test._id)}`
              )
            }
            onDeleteTest={handleDeleteTest}
            onAddNewTest={() =>
              navigateTo(`/test-catalogue/${encodeURIComponent(route.category === 'All' ? 'Haematology' : route.category)}/new`)
            }
          />
        </section>
      )}

      {route.mode === 'view' && route.testId && (
        <section className="panel catalogue-main-panel">
          <TestView
            testId={route.testId}
            category={route.category}
            onBack={() => navigateTo(`/test-catalogue/${encodeURIComponent(route.category)}`)}
            onEdit={() =>
              navigateTo(`/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}/edit`)
            }
            onEditParameter={() =>
              navigateTo(`/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}/edit`)
            }
            noticeMessage={notice}
          />
        </section>
      )}

      {(route.mode === 'edit' || route.mode === 'new') && (
        <section className="panel catalogue-main-panel">
          <TestEdit
            testId={route.testId}
            category={route.category}
            isNew={route.mode === 'new'}
            onBack={() => {
              if (route.mode === 'edit') {
                navigateTo(`/test-catalogue/${encodeURIComponent(route.category)}/${encodeURIComponent(route.testId)}`);
              } else {
                navigateTo(`/test-catalogue/${encodeURIComponent(route.category)}`);
              }
            }}
            onSaveSuccess={(savedTest, action) => {
              refreshCategories();
              setNotice(`Test "${savedTest.name}" has been ${action} successfully.`);
              setTimeout(() => setNotice(''), 3000);
              navigateTo(
                `/test-catalogue/${encodeURIComponent(savedTest.category || route.category)}/${encodeURIComponent(savedTest.id || savedTest._id)}`
              );
            }}
          />
        </section>
      )}

      {/* Category Reorder Modal (Level 1 Reordering) */}
      {showCategoryReorderModal && (
        <ReorderModal
          title="Reorder Test Categories (Level 1)"
          items={categoriesData.categories.map((c) => ({
            id: c.name,
            name: c.name,
            order: c.order,
            count: c.catalogueTestCount,
          }))}
          onClose={() => setShowCategoryReorderModal(false)}
          onSave={handleSaveCategoryOrder}
        />
      )}
    </div>
  );
}
