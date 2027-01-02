export async function loadPrintableCatalogue(api, signal) {
  const [{ categories }, firstPage] = await Promise.all([
    api.getCatalogueCategories(signal),
    api.getCatalogueTests('All', { page: 1, limit: 0 }, signal),
  ]);

  const readTests = (result) => {
    const tests = Array.isArray(result) ? result : result?.tests;
    if (!Array.isArray(tests)) throw new Error('The catalogue returned an invalid test list.');
    return tests;
  };

  const groups = new Map(categories.map(category => [
    String(category.id || category._id), { name: category.name, tests: [] },
  ]));

  const addTests = (tests) => {
    for (const test of tests) {
      const categoryId = String(test.categoryId || test.category);
      if (!groups.has(categoryId)) {
        groups.set(categoryId, { name: test.category, tests: [] });
      }
      groups.get(categoryId).tests.push(test);
    }
  };

  addTests(readTests(firstPage));
  for (let page = 2; page <= firstPage.pagination?.pages; page += 1) {
    const result = await api.getCatalogueTests('All', { page, limit: firstPage.pagination.limit }, signal);
    addTests(readTests(result));
  }

  return [...groups.values()].filter(group => group.tests.length > 0);
}

export function openCataloguePrint(preview, groups) {
  const printDocument = document.implementation.createHTMLDocument('SKDC-Test-Availability');
  const charset = printDocument.createElement('meta');
  charset.setAttribute('charset', 'utf-8');
  printDocument.head.prepend(charset);
  renderCataloguePrint(printDocument, groups);

  const button = printDocument.createElement('button');
  button.type = 'button';
  button.className = 'print-action';
  button.textContent = 'Print / Save PDF';
  printDocument.body.prepend(button);

  // Launch the native dialog from the preview's own document after navigation.
  const script = printDocument.createElement('script');
  script.textContent = `
    document.querySelector('.print-action').addEventListener('click', () => window.print());
    window.addEventListener('load', () => {
      URL.revokeObjectURL(window.location.href);
      window.setTimeout(() => window.print(), 0);
    }, { once: true });
  `;
  printDocument.body.append(script);

  const url = URL.createObjectURL(new Blob(
    ['<!doctype html>', printDocument.documentElement.outerHTML],
    { type: 'text/html;charset=utf-8' },
  ));
  try {
    preview.location.replace(url);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function renderCataloguePrint(document, groups) {
  const style = document.createElement('style');
  style.textContent = `
    @page { size: A4 portrait; margin: 0; }
    body { margin: 12mm; color: #000; background: #fff; font: 11pt Arial, sans-serif; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #000; padding: 5px 8px; text-align: left; }
    thead { display: table-header-group; break-inside: avoid; }
    thead th:first-child { width: 13%; }
    thead th:last-child { width: 20%; text-align: right; }
    td:last-child { text-align: right; }
    tr, .category-start { page-break-inside: avoid; break-inside: avoid; }
    .category-heading { page-break-after: avoid; break-after: avoid; }
    .category-heading th { text-align: center; }
    .page-spacing { display: none; }
    .print-action { margin-bottom: 12px; }
    @media print {
      body { margin-block: 0; }
      .print-action { display: none; }
      tfoot { display: table-footer-group; break-inside: avoid; }
      .page-spacing { display: table-row; }
      .page-spacing td { height: 12mm; border: 0; padding: 0; }
    }
  `;
  document.head.append(style);

  if (groups.length === 0) {
    document.body.textContent = 'No saved tests in the catalogue.';
    return;
  }

  const table = document.createElement('table');
  const head = table.createTHead();
  // Repeated row groups provide spacing even when the print dialog uses no margins.
  for (const group of [head, table.createTFoot()]) {
    const spacing = group.insertRow();
    spacing.className = 'page-spacing';
    spacing.setAttribute('aria-hidden', 'true');
    spacing.insertCell().colSpan = 3;
  }
  const header = head.insertRow();
  for (const label of ['SR No.', 'Test Name', 'Price']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }

  let serial = 1;
  for (const { name, tests } of groups) {
    // Keep the heading and first test together in a single row group.
    const start = table.createTBody();
    start.className = 'category-start';
    const heading = start.insertRow();
    heading.className = 'category-heading';
    const title = document.createElement('th');
    title.colSpan = 3;
    title.textContent = name;
    heading.append(title);

    const rest = tests.length > 1 ? table.createTBody() : null;
    tests.forEach((test, index) => {
      const row = (index === 0 ? start : rest).insertRow();
      row.insertCell().textContent = serial++;
      row.insertCell().textContent = test.name;
      row.insertCell().textContent = test.rate == null ? '—' : `₹${test.rate}`;
    });
  }
  document.body.replaceChildren(table);
}
