(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  root.SamenThuisPersonalPreferences = core;
})(globalThis, function () {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const ACCENT_PRESETS = { bluePurple: '#5f63d8', blue: '#315f86', purple: '#7057d9', orange: '#d56e38' };
  const DEFAULT_UI = {
    theme: 'system', accent: 'purple', accentColor: '#7057d9', density: 'comfortable',
    fontFamily: 'system', fontSize: 16, textColor: '#17243a', secondaryTextColor: '#6b7483',
    fontWeight: 400, lineHeight: 1.5, radius: 16, spacing: 1, animations: true,
    colors: {
      background: '#f3f6f8', card: '#ffffff', accent: '#7057d9', button: '#7057d9',
      buttonText: '#ffffff', navigation: '#ffffff', activeItem: '#7057d9',
      inactiveItem: '#6b7483', icon: '#315f86', border: '#e2e7ed', link: '#315f86',
      table: '#ffffff', chart: '#7057d9', success: '#31845b', warning: '#d58a27', error: '#b84f58'
    },
    themePreset: 'custom'
  };
  const THEME_PRESETS = {
    midnight: { label: 'Middernacht', description: 'Donker indigo met rustige paarse accenten', ui: { theme: 'dark', accent: 'purple', accentColor: '#8b7cf6', textColor: '#f4f7fb', secondaryTextColor: '#b9c5d6', colors: { background: '#0b1324', card: '#13233b', accent: '#8b7cf6', button: '#7566df', buttonText: '#ffffff', navigation: '#101d31', activeItem: '#7566df', inactiveItem: '#b9c5d6', icon: '#a89df8', border: '#2b4261', link: '#b9b2ff', table: '#13233b', chart: '#a89df8', success: '#51b483', warning: '#efb667', error: '#ef717a' } } },
    forest: { label: 'Bos', description: 'Donkere groentonen met natuurlijk contrast', ui: { theme: 'dark', accent: 'purple', accentColor: '#66b98b', textColor: '#f1f8f2', secondaryTextColor: '#b9cebf', colors: { background: '#0d1d1b', card: '#15302c', accent: '#66b98b', button: '#3f9369', buttonText: '#ffffff', navigation: '#102520', activeItem: '#3f9369', inactiveItem: '#b9cebf', icon: '#82d6a5', border: '#315249', link: '#9ae6b4', table: '#15302c', chart: '#66b98b', success: '#66c28d', warning: '#f0bd68', error: '#ee7d7d' } } },
    ocean: { label: 'Oceaan', description: 'Koel blauw met helder zeegroen', ui: { theme: 'dark', accent: 'blue', accentColor: '#56c4d2', textColor: '#eef9fb', secondaryTextColor: '#b7d1d7', colors: { background: '#081d2c', card: '#102e42', accent: '#56c4d2', button: '#287f9e', buttonText: '#ffffff', navigation: '#0b2536', activeItem: '#287f9e', inactiveItem: '#b7d1d7', icon: '#71d4df', border: '#295069', link: '#8ee7f0', table: '#102e42', chart: '#56c4d2', success: '#58be91', warning: '#f3bd6f', error: '#ed7d86' } } },
    lavender: { label: 'Lavendel', description: 'Lichte, rustige basis met violet accent', ui: { theme: 'light', accent: 'purple', accentColor: '#7057d9', textColor: '#27233d', secondaryTextColor: '#655f78', colors: { background: '#f7f5ff', card: '#ffffff', accent: '#7057d9', button: '#7057d9', buttonText: '#ffffff', navigation: '#ffffff', activeItem: '#7057d9', inactiveItem: '#655f78', icon: '#5d4cb2', border: '#e1dcf0', link: '#5744b4', table: '#ffffff', chart: '#7057d9', success: '#2f875b', warning: '#b66d17', error: '#bb4c59' } } },
    sunrise: { label: 'Zonsopkomst', description: 'Warme lichte basis met terracotta accent', ui: { theme: 'light', accent: 'orange', accentColor: '#c45c45', textColor: '#35201a', secondaryTextColor: '#765d55', colors: { background: '#fff5ef', card: '#ffffff', accent: '#c45c45', button: '#b6503d', buttonText: '#ffffff', navigation: '#ffffff', activeItem: '#b6503d', inactiveItem: '#765d55', icon: '#a64937', border: '#ecd9cf', link: '#9a4033', table: '#ffffff', chart: '#c45c45', success: '#31815a', warning: '#af701d', error: '#b94650' } } }
  };
  const HEX = /^#[0-9a-f]{6}$/i;

  function storageKey(userId) {
    const id = String(userId || '');
    if (!UUID.test(id)) throw new Error('Een aangemelde Supabase-gebruikers-ID is vereist.');
    return `samenThuisPersonalPrefsV1:${id.toLowerCase()}`;
  }

  function normalize(value, widgetIds, dashboardCore = globalThis.SamenThuisDashboard, defaultVisibleIds) {
    const ui = value?.ui && typeof value.ui === 'object' ? value.ui : {};
    const accent = ['bluePurple', 'blue', 'purple', 'orange'].includes(ui.accent) ? ui.accent : 'purple';
    const accentColor = typeof ui.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(ui.accentColor)
      ? ui.accentColor
      : ACCENT_PRESETS[accent];
    const colors = { ...DEFAULT_UI.colors };
    for (const [key, color] of Object.entries(ui.colors || {})) {
      if (Object.hasOwn(colors, key) && HEX.test(color)) colors[key] = color;
    }
    if (!HEX.test(ui.colors?.accent)) colors.accent = accentColor;
    const preferences = {
      ui: {
        ...DEFAULT_UI, ...ui, colors,
        themePreset: Object.hasOwn(THEME_PRESETS, ui.themePreset) ? ui.themePreset : 'custom',
        theme: ['system', 'light', 'dark'].includes(ui.theme) ? ui.theme : 'system',
        accent,
        accentColor,
        density: ['comfortable', 'compact', 'spacious'].includes(ui.density) ? ui.density : 'comfortable',
        fontFamily: ['system', 'Inter', 'Roboto', 'Arial', 'Poppins', 'Nunito'].includes(ui.fontFamily) ? ui.fontFamily : 'system',
        fontSize: Number.isFinite(Number(ui.fontSize)) ? Math.max(12, Math.min(24, Number(ui.fontSize))) : DEFAULT_UI.fontSize,
        textColor: HEX.test(ui.textColor) ? ui.textColor : DEFAULT_UI.textColor,
        secondaryTextColor: HEX.test(ui.secondaryTextColor) ? ui.secondaryTextColor : DEFAULT_UI.secondaryTextColor,
        fontWeight: [400, 500, 600, 700].includes(Number(ui.fontWeight)) ? Number(ui.fontWeight) : DEFAULT_UI.fontWeight,
        lineHeight: Number.isFinite(Number(ui.lineHeight)) ? Math.max(1.2, Math.min(2, Number(ui.lineHeight))) : DEFAULT_UI.lineHeight,
        radius: Number.isFinite(Number(ui.radius)) ? Math.max(0, Math.min(28, Number(ui.radius))) : DEFAULT_UI.radius,
        spacing: Number.isFinite(Number(ui.spacing)) ? Math.max(0.75, Math.min(1.5, Number(ui.spacing))) : DEFAULT_UI.spacing,
        animations: ui.animations !== false
      },
      profile: normalizeProfile(value?.profile),
      dashboard: dashboardCore
        ? dashboardCore.normalize(value?.dashboard, widgetIds, defaultVisibleIds)
        : value?.dashboard
    };
    return preferences;
  }

  function normalizeProfile(value) {
    const profile = value && typeof value === 'object' ? value : {};
    return {
      firstName: String(profile.firstName || '').trim().slice(0, 80),
      lastName: String(profile.lastName || '').trim().slice(0, 80),
      nickname: String(profile.nickname || '').trim().slice(0, 80),
      personKey: ['Kees', 'Daphne'].includes(profile.personKey) ? profile.personKey : '',
      avatarPath: typeof profile.avatarPath === 'string' && /^[0-9a-f-]{36}\/profile\.jpg$/i.test(profile.avatarPath) ? profile.avatarPath : ''
    };
  }

  return { storageKey, normalize, normalizeProfile, DEFAULT_UI, THEME_PRESETS };
});
