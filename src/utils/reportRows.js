// Text parameters use the observation itself as the printable remark.
export function isTextRemark(row) {
  return row.inputType === 'text' && !row.formulaSnapshot && !row.widal &&
    row.testType !== 'document' && !row.legacyResultOptions?.length &&
    (!row.resultConfig?.control || ['text', 'textarea'].includes(row.resultConfig.control));
}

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
    needsReview: item.needsReview ?? previous.needsReview ?? false,
    parameterType: item.parameterType ?? previous.parameterType,
    interpretationTemplateId: item.interpretationTemplateId ?? previous.interpretationTemplateId,
    interpretationOrder: item.interpretationOrder ?? previous.interpretationOrder,
    contentFormat: item.contentFormat ?? previous.contentFormat ?? "plain",
    showTextRemark: item.showTextRemark ?? previous.showTextRemark ?? true,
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
    method: item.methodSnapshot ?? item.method ?? previous.method,
    interpretation: item.interpretation ?? previous.interpretation,
    remark: item.remark ?? previous.remark ?? '',
  };
}

export function normalizeReportItems(items, previous = []) {
  const byId = new Map(previous.filter((row) => row.reportItemId).map((row) => [String(row.reportItemId), row]));
  return items.map((item) => normalizeReportItem(item, byId.get(String(item._id))));
}
