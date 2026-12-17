export function normalizeReportItem(item, previous = {}) {
  return {
    ...previous,
    reportItemId: item._id ?? previous.reportItemId,
    name: item.testNameSnapshot ?? previous.name,
    unit: item.unitSnapshot ?? previous.unit ?? '',
    range: item.rangeSnapshot ?? previous.range ?? '',
    category: item.categorySnapshot ?? previous.category ?? '',
    rate: item.rateSnapshot ?? previous.rate,
    alertable: item.alertableSnapshot ?? previous.alertable,
    bookedServiceId: item.bookedServiceId ?? previous.bookedServiceId,
    bookableTestId: item.bookableTestId ?? previous.bookableTestId,
    parameterDefId: item.parameterDefId ?? previous.parameterDefId,
    testId: item.testId ?? previous.testId,
    testType: item.testType ?? previous.testType,
    parentPanelName: item.parentPanelName ?? previous.parentPanelName,
    displayOrder: item.displayOrder ?? previous.displayOrder,
    inputType: item.inputType ?? previous.inputType,
    resultConfig: item.resultConfig ?? previous.resultConfig,
    legacyResultOptions: item.legacyResultOptions ?? previous.legacyResultOptions,
    selectedOptions: item.selectedOptions ?? previous.selectedOptions,
    formulaSnapshot: item.formulaSnapshot ?? previous.formulaSnapshot,
    calculation: item.calculation ?? previous.calculation,
    calculationOverride: item.calculationOverride === undefined ? previous.calculationOverride : item.calculationOverride,
    calculationSourceSelections: item.calculationSourceSelections ?? previous.calculationSourceSelections,
    collectionVerification: item.collectionVerification,
    specimenContext: item.specimenContext ?? previous.specimenContext,
    resultDisplay: item.resultDisplay !== undefined
      ? item.resultDisplay
      : (item.value !== undefined && !item.formulaSnapshot && !item.selectedOptions ? undefined : previous.resultDisplay),
    widal: item.widal,
    resultFlag: item.resultFlag ?? previous.resultFlag,
    optional: item.optional ?? previous.optional,
    value: item.value ?? previous.value ?? '',
    remark: item.remark ?? previous.remark ?? '',
  };
}

export function normalizeReportItems(items, previous = []) {
  const byId = new Map(previous.filter((row) => row.reportItemId).map((row) => [String(row.reportItemId), row]));
  return items.map((item) => normalizeReportItem(item, byId.get(String(item._id))));
}
