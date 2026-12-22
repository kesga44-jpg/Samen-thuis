(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  root.SamenThuisRabobankPots = core;
})(globalThis, function () {
  'use strict';

  // De namen volgen precies de bestaande Rabobank-potjes. Deze lijst verandert geen bankrekening
  // en vult nooit zelf een uitgave in; alleen een gebruiker koppelt terugkerende uitgaven.
  const DEFINITIONS = Object.freeze([
    ['abonnementen', 'Abonnementen'],
    ['leefbudget', 'Leefbudget (vrij spaargeld)'],
    ['huur-water-elektra', 'Huur, water en elektra'],
    ['verzekeringen', 'Verzekeringen'],
    ['vakantie', 'Vakantie'],
    ['brandstof', 'Brandstof'],
    ['parkeren-wegenbelasting', 'Parkeren en wegenbelasting'],
    ['huis', 'Huis'],
    ['buffer', 'Buffer'],
    ['jaarlijkse-betalingen', 'Jaarlijkse betalingen']
  ].map(([id, name]) => Object.freeze({ id, name })));

  const byId = new Map(DEFINITIONS.map(item => [item.id, item]));
  const int = value => Math.round(Number(value));
  const monthAdd = (month, offset) => {
    const [year, number] = String(month).split('-').map(Number);
    const date = new Date(Date.UTC(year, number - 1 + offset, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  function isId(id) { return byId.has(String(id || '')); }

  function records(saved) {
    const source = Array.isArray(saved) ? saved : [];
    const stored = new Map(source.filter(item => item && isId(item.id)).map(item => [item.id, item]));
    return DEFINITIONS.map(definition => {
      const item = stored.get(definition.id) || {};
      const balance = Number(item.balanceCents);
      return {
        ...definition,
        balanceCents: Number.isFinite(balance) ? int(balance) : null,
        note: String(item.note || '').trim().slice(0, 240)
      };
    });
  }

  function saveRecord(saved, input) {
    if (!isId(input?.id)) throw new Error('Onbekend Rabobank-potje.');
    const current = Array.isArray(saved) ? saved.filter(item => item && isId(item.id) && item.id !== input.id) : [];
    const rawBalance = input.balanceCents;
    const balanceCents = rawBalance === null || rawBalance === undefined || rawBalance === ''
      ? null : int(rawBalance);
    if (balanceCents !== null && !Number.isFinite(balanceCents)) throw new Error('Vul een geldig saldo in.');
    current.push({ id: String(input.id), balanceCents, note: String(input.note || '').trim().slice(0, 240) });
    return current;
  }

  function options(selected = '', placeholder = 'Kies Rabobank-potje') {
    return [
      { value: '', label: placeholder, selected: !selected },
      ...DEFINITIONS.map(item => ({ value: item.id, label: item.name, selected: item.id === selected }))
    ];
  }

  function overview({ saved, bills, month, finance, ledger }) {
    const list = records(saved).map(item => ({
      ...item, bills: [], monthlyCents: 0, annualCents: 0, nextDate: '', nextName: ''
    }));
    const destination = new Map(list.map(item => [item.id, item]));
    const allBills = Array.isArray(bills) ? bills.filter(item => item && item.active !== false) : [];
    for (const bill of allBills) {
      const pot = destination.get(String(bill.rabobankPotId || ''));
      if (!pot) continue;
      pot.bills.push(bill);
      if (finance?.reservationForMonth) {
        pot.monthlyCents += Math.round(Number(finance.reservationForMonth(bill, month)) || 0);
        for (let i = 0; i < 12; i += 1) {
          pot.annualCents += Math.round(Number(finance.reservationForMonth(bill, monthAdd(month, i))) || 0);
        }
      }
      if (ledger?.billOccurrences) {
        for (let i = 0; i < 24 && !pot.nextDate; i += 1) {
          const date = ledger.billOccurrences(bill, monthAdd(month, i))[0];
          if (date) { pot.nextDate = date; pot.nextName = String(bill.name || 'Betaling'); }
        }
      }
    }
    return list.map(item => ({
      ...item,
      coverageCents: item.balanceCents === null ? null : item.balanceCents - item.monthlyCents,
      assignedCount: item.bills.length
    }));
  }

  return { DEFINITIONS, isId, records, saveRecord, options, overview };
});
