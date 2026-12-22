const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rabobank-pots-core.js');
const L = require('./budget-ledger-core.js');

test('Rabobank-potjes blijven exact de afgesproken tien namen houden', () => {
  assert.deepEqual(R.DEFINITIONS.map(item => item.name), [
    'Abonnementen', 'Leefbudget (vrij spaargeld)', 'Huur, water en elektra', 'Verzekeringen',
    'Vakantie', 'Brandstof', 'Parkeren en wegenbelasting', 'Huis', 'Buffer', 'Jaarlijkse betalingen'
  ]);
  assert.equal(R.records([]).every(item => item.balanceCents === null), true);
});

test('alleen een expliciete gebruikerstoewijzing telt mee in een Rabobank-potje', () => {
  const overview = R.overview({
    saved: [{ id: 'abonnementen', balanceCents: 5000 }],
    month: '2026-12',
    finance: { reservationForMonth: bill => bill.amountCents },
    ledger: { billOccurrences: bill => [bill.expectedDate] },
    bills: [
      { id: 'linked', name: 'Streaming', amountCents: 1200, rabobankPotId: 'abonnementen', expectedDate: '2026-12-28' },
      { id: 'unlinked', name: 'Nog kiezen', amountCents: 900, expectedDate: '2026-12-29' }
    ]
  });
  const subscriptions = overview.find(item => item.id === 'abonnementen');
  assert.equal(subscriptions.monthlyCents, 1200);
  assert.equal(subscriptions.annualCents, 14400);
  assert.equal(subscriptions.coverageCents, 3800);
  assert.equal(subscriptions.bills.length, 1);
});

test('verhoging van een gekoppelde vaste last verlaagt direct de dekking zonder het bank-saldo te wijzigen', () => {
  const overview = R.overview({
    saved: [{ id: 'abonnementen', balanceCents: 1000 }],
    month: '2026-12',
    finance: { reservationForMonth: bill => bill.amountCents },
    ledger: { billOccurrences: () => [] },
    bills: [{ id: 'subscription', name: 'Abonnement', amountCents: 1600, rabobankPotId: 'abonnementen' }]
  });
  const pot = overview.find(item => item.id === 'abonnementen');
  assert.equal(pot.balanceCents, 1000);
  assert.equal(pot.coverageCents, -600);
});


test('Rabobank-keuze blijft bewaard op een terugkerende uitgave', () => {
  const ledger = L.empty();
  const pots = [{ id: 'budget:vast', label: 'Vaste lasten' }];
  const bill = L.addRecurringBill(ledger, {
    name: 'Streaming', amount: '12.00', potId: 'budget:vast',
    frequency: 'monthly', expectedDate: '2026-12-28', startDate: '2026-12-28',
    rabobankPotId: 'abonnementen'
  }, pots, 'streaming');
  assert.equal(bill.rabobankPotId, 'abonnementen');
});
