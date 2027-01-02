import { createAuthSession } from './authSession';
// Relative URLs use the Vite proxy during local development. Set
// VITE_API_BASE_URL (for example, https://api.example.com/api/v1) after deployment.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

const getAuthHeaders = () => ({ 'Content-Type': 'application/json' });

const handleResponse = async (res) => {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errorMsg = json.message || json.error?.message || `The API returned HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}.`;
    const err = new Error(errorMsg);
    err.status = res.status;
    err.error = json.error;
    throw err;
  }
  if (json.data && typeof json.data === 'object') {
    json.data._apiMessage = json.message || 'Operation successful';
    json.data._success = json.success;
  }
  if (Array.isArray(json.data) && json.meta?.pagination) json.data.pagination = json.meta.pagination;
  return json.data;
};

export const session = createAuthSession(API_BASE, handleResponse);

async function request(path, method = 'GET', body, signal, cache) {
  return handleResponse(await session.request(API_BASE + path, {
    method, headers: getAuthHeaders(), signal, cache,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
}
const backendApi = {
  resultOptionTemplates() {
    return request('/result-option-templates');
  },
  formulas(path = '', method, body) {
    return request('/formulas' + path, method, body);
  },
  dependencyCandidates(testId, parameterId, formulaId, version, variable, search, signal) {
    const query = new URLSearchParams({ formulaId, version, variable, search });
    return request('/test-catalogue/tests/' + encodeURIComponent(testId) + '/parameters/' +
      encodeURIComponent(parameterId) + '/dependency-candidates?' + query, 'GET', undefined, signal);
  },
  saveCalculationInputs(reportId, data) {
    return request('/reports/' + encodeURIComponent(reportId) + '/results/calculation-inputs', 'PATCH', data);
  },
  parameterConfig(testId, paramId, action = 'result-config', method, body) {
    return request('/test-catalogue/tests/' + encodeURIComponent(testId) +
      '/parameters/' + encodeURIComponent(paramId) + '/' + action, method, body);
  },
  reportFormulaPreviews(id, signal) {
    return request('/reports/' + encodeURIComponent(id) + '/results/formula-previews', 'GET', undefined, signal);
  },
  applyApprovedFormulas(id, expectedVersion, refreshStale = false, preserveItemIds = [], correctFinal) {
    return request('/reports/' + encodeURIComponent(id) + '/results/apply-approved-formulas', 'POST', { expectedVersion, refreshStale, preserveItemIds, correctFinal });
  },
  previewReportResults(id, items, signal, expectedVersion, correctFinal) {
    return request('/reports/' + encodeURIComponent(id) + '/results/preview', 'POST', { items, expectedVersion, correctFinal }, signal);
  },
  async getReportReadyNotifications(signal) {
    const res = await session.request(`${API_BASE}/dashboard/report-notifications`, {
      headers: getAuthHeaders(),
      cache: 'no-store',
      signal,
    });
    return handleResponse(res);
  },

  async login(identifier, password) {
    const clean = String(identifier || '').trim();
    const isEmail = clean.includes('@');
    const body = isEmail ? { email: clean, username: clean, password } : { username: clean, password };
    return session.login(body);
  },

  async getMe() {
    const res = await session.request(`${API_BASE}/me`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async updateProfile(payload) {
    const res = await session.request(`${API_BASE}/auth/profile`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  logout: session.logout,

  async forgetPassword(payload) {
    const body = typeof payload === 'string' ? { email: payload } : payload;
    const res = await fetch(`${API_BASE}/auth/forget-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async resetPassword(payload) {
    const send = payload.otp ? fetch : session.request;
    const res = await send(`${API_BASE}/auth/password-reset`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await handleResponse(res);
    if (!payload.otp) session.invalidate();
    return data;
  },

  async getPatients(params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await session.request(`${API_BASE}/patients?${query}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async createPatient(payload) {
    const res = await session.request(`${API_BASE}/patients`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async getPatient(id) {
    const res = await session.request(`${API_BASE}/patients/${encodeURIComponent(id)}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async updatePatient(id, payload) {
    const res = await session.request(`${API_BASE}/patients/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async getDoctors() {
    const res = await session.request(`${API_BASE}/doctors?limit=100`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async createDoctor(payload) {
    const res = await session.request(`${API_BASE}/doctors`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async updateDoctor(id, payload) {
    const res = await session.request(`${API_BASE}/doctors/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async getDoctorEarnings(id, params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await session.request(`${API_BASE}/doctors/${id}/earnings?${query}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async getTests(params = {}) {
    const query = new URLSearchParams({ limit: 1500, ...params }).toString();
    const res = await session.request(`${API_BASE}/tests?${query}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async createTest(payload) {
    const res = await session.request(`${API_BASE}/tests`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async updateTest(id, payload) {
    const res = await session.request(`${API_BASE}/tests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async deleteTest(id) {
    const res = await session.request(`${API_BASE}/tests/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async getReports(params = {}) {
    const query = new URLSearchParams(params).toString();
    const res = await session.request(`${API_BASE}/reports?${query}`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  getReport(id, signal) {
    return request('/reports/' + encodeURIComponent(id), 'GET', undefined, signal);
  },

  async createReport(payload) {
    const res = await session.request(`${API_BASE}/reports`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async updateReport(id, payload) {
    const res = await session.request(`${API_BASE}/reports/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async saveResults(reportId, items, expectedVersion, correctFinal) {
    const res = await session.request(`${API_BASE}/reports/${reportId}/results`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ items, expectedVersion, correctFinal }),
    });
    return handleResponse(res);
  },

  async finalizeReport(reportId, payload) {
    const body = Array.isArray(payload) ? { items: payload } : payload;
    const res = await session.request(`${API_BASE}/reports/${encodeURIComponent(reportId)}/finalize`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async reorderReportItems(reportId, orderedItemIds) {
    const res = await session.request(`${API_BASE}/reports/${encodeURIComponent(reportId)}/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orderedItemIds }),
    });
    return handleResponse(res);
  },

  async getInvoices(params = {}, signal) {
    const query = new URLSearchParams(params).toString();
    const res = await session.request(`${API_BASE}/invoices${query ? `?${query}` : '?limit=100'}`, {
      headers: getAuthHeaders(),
      signal,
    });
    return handleResponse(res);
  },

  async recordPayment(invoiceId, payload) {
    const res = await session.request(`${API_BASE}/invoices/${invoiceId}/payments`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async getPaymentHistory(invoiceId) {
    return request(`/invoices/${encodeURIComponent(invoiceId)}/payments`);
  },

  async recordRefund(invoiceId, payload) {
    return request(`/invoices/${encodeURIComponent(invoiceId)}/refunds`, 'POST', payload);
  },

  async getBusinessReport(params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
    ).toString();
    return request(`/billing/business-report${query ? `?${query}` : ''}`);
  },

  async getBillingSummary() {
    const res = await session.request(`${API_BASE}/billing/summary`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async getDashboardStats() {
    const res = await session.request(`${API_BASE}/dashboard/stats`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },


  async getTestGroups() {
    const res = await session.request(`${API_BASE}/test-groups`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  getReportLayout(signal) {
    return request('/laboratory/report-layout', 'GET', undefined, signal);
  },

  updateReportLayout(layout) {
    return request('/laboratory/report-layout', 'PATCH', { layout });
  },

  async getLaboratory() {
    const res = await session.request(`${API_BASE}/laboratory`, {
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async updateLaboratory(payload) {
    const res = await session.request(`${API_BASE}/laboratory`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  addReportInterpretation(id, payload) {
    return request('/reports/' + encodeURIComponent(id) + '/interpretations', 'POST', payload);
  },
  // Nested Test Catalogue API
  getCatalogueCategories(signal) {
    return request('/test-catalogue/categories', 'GET', undefined, signal, 'no-store');
  },

  getCatalogueTests(category = 'All', params = {}, signal) {
    const query = new URLSearchParams(params).toString();
    const cat = encodeURIComponent(category || 'All');
    return request(`/test-catalogue/categories/${cat}/tests?${query}`, 'GET', undefined, signal, 'no-store');
  },

  getCatalogueTest(testId, signal) {
    return request(`/test-catalogue/tests/${encodeURIComponent(testId)}`, 'GET', undefined, signal);
  },

  async createCatalogueTest(category, payload) {
    const cat = encodeURIComponent(category || 'Others');
    const res = await session.request(`${API_BASE}/test-catalogue/categories/${cat}/tests`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async updateCatalogueTest(testId, payload) {
    const res = await session.request(`${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async deleteCatalogueTest(testId) {
    const res = await session.request(`${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return handleResponse(res);
  },

  async reorderCatalogueCategories(orderedCategoryNames) {
    const res = await session.request(`${API_BASE}/test-catalogue/categories/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orderedCategoryNames }),
    });
    return handleResponse(res);
  },

  async reorderCategoryTests(category, orderedTestIds) {
    const cat = encodeURIComponent(category || 'All');
    const res = await session.request(`${API_BASE}/test-catalogue/categories/${cat}/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orderedTestIds }),
    });
    return handleResponse(res);
  },

  async reorderTestParameters(testId, orderedParamIds) {
    const res = await session.request(`${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/reorder`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify({ orderedParamIds }),
    });
    return handleResponse(res);
  },

  async addCatalogueParameter(testId, payload) {
    const res = await session.request(`${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}/parameters`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    return handleResponse(res);
  },

  async updateCatalogueParameter(testId, paramId, payload) {
    const res = await session.request(
      `${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(paramId)}`,
      {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    return handleResponse(res);
  },

  async removeCatalogueParameter(testId, paramId) {
    const res = await session.request(
      `${API_BASE}/test-catalogue/tests/${encodeURIComponent(testId)}/parameters/${encodeURIComponent(paramId)}`,
      {
        method: 'DELETE',
        headers: getAuthHeaders(),
      }
    );
    return handleResponse(res);
  },
};

export const api = backendApi;
