(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  root.SamenThuisDashboard = core;
})(globalThis, function () {
  // [id, label, standaard zichtbaar]. Verborgen widgets blijven bestaan en zijn via Instellingen weer in te schakelen.
  const CATALOG = [
    ['household', 'Huishouden · vandaagoverzicht', true],
    ['agenda', 'Agenda · komende afspraken', true],
    ['todayStats', 'Huishoudenstatistieken', false],
    ['todayChores', 'Vandaag in huis', true],
    ['todayAgenda', 'Op de agenda · vandaag', false],
    ['todayGroceries', 'Boodschappen · vandaag', true],
    ['lowStock', 'Bijna op', true],
    ['travelActions', 'Belangrijkste reisacties', true],
    ['upcomingChores', 'Huishouden · binnenkort', false],
    ['budget', 'Budgetoverzicht', false],
    ['weather', 'Weer en uurstrook', true],
    ['outfit', 'Kledingadvies', false],
    ['air', 'Pollen en luchtkwaliteit', true],
    ['dailyQuestion', 'Vraag van vandaag', false],
    ['quote', 'Quote van de dag', false],
    ['chalkboard', 'Krijtbord · berichten voor elkaar', true],
    ['savings', 'Spaardoelen en potjes', false],
    ['car', 'Auto-informatie', false],
    ['tasks', 'Taken', false],
    ['groceries', 'Boodschappenlijst', false],
    ['integration', 'Samenhang en aandachtspunten', true]
  ];

  function defaults(widgetIds) {
    const ids = [...new Set(widgetIds || [])];
    return { order: ids, visible: Object.fromEntries(ids.map(id => [id, true])) };
  }

  function normalize(saved, widgetIds, defaultVisibleIds) {
    const base = defaults(widgetIds);
    const valid = new Set(base.order);
    const defaultsVisible = defaultVisibleIds ? new Set(defaultVisibleIds) : valid;
    const aliases = { overview: 'household' };
    const order = Array.isArray(saved?.order)
      ? saved.order.map(id => valid.has(id) ? id : Object.hasOwn(aliases, id) ? aliases[id] : id).filter(id => valid.has(id))
      : [];
    return {
      order: [...new Set([...order, ...base.order])],
      visible: Object.fromEntries(base.order.map(id => [id, Object.hasOwn(saved?.visible || {}, id)
        ? saved.visible[id] !== false
        : Object.hasOwn(saved?.visible || {}, Object.keys(aliases).find(oldId => aliases[oldId] === id))
          ? saved.visible[Object.keys(aliases).find(oldId => aliases[oldId] === id)] !== false
          : defaultsVisible.has(id)]))
    };
  }

  function move(layout, id, direction, widgetIds, defaultVisibleIds) {
    const next = normalize(layout, widgetIds, defaultVisibleIds);
    const index = next.order.indexOf(id);
    const target = index + Number(direction);
    if (index < 0 || !Number.isInteger(target) || target < 0 || target >= next.order.length) return next;
    [next.order[index], next.order[target]] = [next.order[target], next.order[index]];
    return next;
  }

  function setVisible(layout, id, visible, widgetIds, defaultVisibleIds) {
    const next = normalize(layout, widgetIds, defaultVisibleIds);
    if (Object.hasOwn(next.visible, id)) next.visible[id] = Boolean(visible);
    return next;
  }

  return { CATALOG, defaults, normalize, move, setVisible };
});
