const EVENT_TIME = '5:00–10:00 pm';

const storeOverrides = new Map([
  ['2026-07-14:Grove Station', 'shell']
]);

function wednesdaysBetween(startDate, endDate) {
  const dates = [];
  const cursor = new Date(`${startDate}T12:00:00Z`);
  const end = new Date(`${endDate}T12:00:00Z`);
  while (cursor <= end) {
    if (cursor.getUTCDay() === 3) dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

const schedules = {
  'Windsor Doral': [
    '2026-08-11', '2026-09-01', '2026-09-22', '2026-10-13',
    '2026-11-03', '2026-11-24', '2026-12-15'
  ],
  'Céntrico Doral': [
    '2026-08-18', '2026-09-08', '2026-09-29', '2026-10-20',
    '2026-11-10', '2026-12-01', '2026-12-22',
    '2027-01-05', '2027-01-26', '2027-02-16', '2027-03-09', '2027-03-30', '2027-04-20', '2027-05-11', '2027-06-01', '2027-06-22'
  ],
  'Mirador Doral': [
    '2026-08-25', '2026-09-15', '2026-10-06', '2026-10-27',
    '2026-11-17', '2026-12-08', '2026-12-29',
    '2027-01-12', '2027-02-02', '2027-02-23', '2027-03-16', '2027-04-06', '2027-04-27', '2027-05-18', '2027-06-08', '2027-06-29'
  ],
  'Remi on the River': [
    '2026-08-04', '2026-08-19', '2026-09-02', '2026-09-16',
    ...wednesdaysBetween('2026-09-23', '2026-12-30')
      .map(date => date === '2026-10-21' ? '2026-10-19' : date),
    ...wednesdaysBetween('2027-01-06', '2027-06-30')
  ],
  'Grove Station': [
    '2026-07-14', '2026-08-14', '2026-08-27', '2026-09-11', '2026-09-24', '2026-10-08',
    '2026-10-22', '2026-11-05', '2026-11-19', '2026-12-03', '2026-12-17'
  ],
  'Solena Miramar': ['2026-07-29', '2026-09-25'],
  'AMLI 8800': [
    '2026-10-09', '2026-10-15',
    '2026-10-26', '2026-10-29', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23',
    '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28',
    '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22', '2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29'
  ],
  'Universidad de Miami': ['2026-10-15']
};

export function listPropertyVisits(year = 2026) {
  return Object.entries(schedules)
    .flatMap(([propertyName, dates]) => dates.map(date => ({
      id: `${date}:${propertyName}`,
      date,
      propertyName,
      eventTime: EVENT_TIME,
      storeKey: storeOverrides.get(`${date}:${propertyName}`) || 'original'
    })))
    .filter(visit => visit.date.startsWith(`${year}-`))
    .sort((a, b) => a.date.localeCompare(b.date) || a.propertyName.localeCompare(b.propertyName));
}

function rowsByVisit(rows) {
  return new Map((rows || []).map(row => [
    `${String(row.store_key || 'original')}:${String(row.visit_date)}`,
    row
  ]));
}

export function combineVisitSales(visits, paymentRows = [], refundRows = []) {
  const payments = rowsByVisit(paymentRows);
  const refunds = rowsByVisit(refundRows);
  const primaryVisitByKey = new Map();
  for (const visit of visits) {
    const visitKey = `${visit.storeKey || 'original'}:${visit.date}`;
    const current = primaryVisitByKey.get(visitKey);
    if (!current || visit.propertyName === 'Remi on the River') {
      primaryVisitByKey.set(visitKey, visit);
    }
  }
  const combined = visits.map(visit => {
    const visitKey = `${visit.storeKey || 'original'}:${visit.date}`;
    const isPrimaryVisit = primaryVisitByKey.get(visitKey)?.id === visit.id;
    const payment = isPrimaryVisit ? (payments.get(visitKey) || {}) : {};
    const refund = isPrimaryVisit ? (refunds.get(visitKey) || {}) : {};
    const paymentsCents = Number(payment.payment_amount_cents) || 0;
    const tipsCents = Number(payment.payment_tip_cents) || 0;
    const paymentTaxCents = Number(payment.payment_tax_cents) || 0;
    const feesCents = Number(payment.payment_fee_cents) || 0;
    const refundedAmountCents = Number(refund.refund_amount_cents) || 0;
    const refundedTipsCents = Number(refund.refund_tip_cents) || 0;
    const refundedTaxCents = Number(refund.refund_tax_cents) || 0;
    const refundedFeesCents = Number(refund.refund_fee_cents) || 0;
    const refundsCents = refundedAmountCents + refundedTipsCents + refundedFeesCents;
    return {
      ...visit,
      paymentsCents,
      tipsCents,
      taxCents: Math.max(0, paymentTaxCents - refundedTaxCents),
      feesCents,
      refundsCents,
      netSalesCents: Math.max(0, paymentsCents - paymentTaxCents - Math.max(0, refundedAmountCents - refundedTaxCents)),
      netCents: paymentsCents + tipsCents + feesCents - refundsCents,
      transactions: Number(payment.transactions) || 0,
      refunds: Number(refund.refunds) || 0
    };
  });
  // Owner-confirmed tax-exempt catering payment collected on October 15.
  // Reclassify within that day's Clover total; never add a second income.
  const amli = combined.find(visit => visit.date === '2026-10-15' && visit.propertyName === 'AMLI 8800' && visit.storeKey === 'original');
  const university = combined.find(visit => visit.date === '2026-10-15' && visit.propertyName === 'Universidad de Miami' && visit.storeKey === 'original');
  if (amli && university && amli.paymentsCents >= 180000 && amli.netSalesCents >= 180000 && amli.transactions >= 1) {
    for (const field of ['paymentsCents', 'netSalesCents', 'netCents']) {
      amli[field] -= 180000;
      university[field] += 180000;
    }
    amli.transactions -= 1;
    university.transactions += 1;
  }
  return combined;
}

export function summarizeVisitsByProperty(visits) {
  const totals = new Map();
  for (const visit of visits) {
    const row = totals.get(visit.propertyName) || {
      propertyName: visit.propertyName,
      visits: 0,
      completedVisits: 0,
      netCents: 0,
      netSalesCents: 0,
      taxCents: 0,
      tipsCents: 0,
      refundsCents: 0,
      transactions: 0
    };
    row.visits += 1;
    if (visit.transactions || visit.refunds) row.completedVisits += 1;
    row.netCents += Number(visit.netCents) || 0;
    row.netSalesCents += Number(visit.netSalesCents) || 0;
    row.taxCents += Number(visit.taxCents) || 0;
    row.tipsCents += Number(visit.tipsCents) || 0;
    row.refundsCents += Number(visit.refundsCents) || 0;
    row.transactions += Number(visit.transactions) || 0;
    totals.set(visit.propertyName, row);
  }
  return [...totals.values()].sort((a, b) => a.propertyName.localeCompare(b.propertyName));
}
