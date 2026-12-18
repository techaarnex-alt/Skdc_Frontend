export async function waitForReportPages(stack) {
  if (!stack) throw new Error('Report preview is unavailable.');
  await document.fonts?.ready;
  for (let frame = 0; frame < 120; frame++) {
    const state = stack.dataset.paginationState;
    if (state === 'font') throw new Error('Report font failed to load.');
    if (state === 'ready') {
      await Promise.all([...stack.querySelectorAll('img')].map(image => image.decode()));
      if (stack.dataset.paginationState === 'ready') return Array.from(stack.querySelectorAll('.report-paper'));
    }
    if (state === 'overflow') throw new Error('A report row exceeds the available page space.');
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  throw new Error('Report pagination did not finish.');
}

export async function createReportPdf(stack) {
  const sheets = await waitForReportPages(stack);
  if (!sheets.length) throw new Error('The report has no pages.');
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  for (const [index, sheet] of sheets.entries()) {
    const canvas = await html2canvas(sheet, { scale: 3, useCORS: true, backgroundColor: '#ffffff',
      onclone: async doc => { await doc.fonts.load('14px "Playfair Display"'); await doc.fonts.ready; } });
    if (!canvas.width || !canvas.height) throw new Error('Report page capture is empty.');
    if (index > 0) pdf.addPage();
    pdf.addImage(canvas, 'PNG', 0, 0, width, height, undefined, 'FAST');
    canvas.width = 0;
    canvas.height = 0;
  }
  return pdf.output('blob');
}
