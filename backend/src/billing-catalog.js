function freeze(value) {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') freeze(child);
  }
  return Object.freeze(value);
}

const commonFeatures = ['daily', 'diary', 'history', 'intentions', 'reflections', 'journey_monthly'];
const paidFeatures = [...commonFeatures, 'special_spreads', 'journey_three_days', 'journey_weekly'];

// Inclusion is not an unlimited quota or an authorization grant. Admission
// and consumption are implemented separately from these approved definitions.
export const commercialCatalog = freeze({
  version: 'commercial-2027-launch-v1', currency: 'BRL', timeZone: 'America/Sao_Paulo',
  promotion: {
    code: 'launch_2027', startsAt: '2027-01-01T03:00:00.000Z',
    endsAt: '2027-02-01T03:00:00.000Z', monthlyProtectionEndsAt: '2028-01-01T03:00:00.000Z'
  },
  free: { code: 'free', amountCents: 0, includedFeatures: commonFeatures },
  plans: [
    {
      code: 'ori_plus_monthly', name: 'Ori+ mensal', description: 'Acesso mensal ao Ori+',
      pricingStatus: 'approved', cycle: 'MONTHLY', intervalMonths: 1, regularAmountCents: 2790, launchAmountCents: 2027,
      includedFeatures: paidFeatures
    },
    {
      code: 'ori_plus_semiannual', name: 'Ori+ semestral', description: 'Acesso por seis meses ao Ori+',
      pricingStatus: 'approved', cycle: 'SEMIANNUALLY', intervalMonths: 6, regularAmountCents: 14990, launchAmountCents: 10990,
      includedFeatures: [...paidFeatures, 'journey_quarterly', 'journey_semiannual']
    },
    {
      code: 'ori_plus_annual', name: 'Ori+ anual', description: 'Acesso por doze meses ao Ori+',
      pricingStatus: 'approved', cycle: 'YEARLY', intervalMonths: 12, regularAmountCents: 27900, launchAmountCents: 20270,
      includedFeatures: [...paidFeatures, 'journey_quarterly', 'journey_semiannual', 'journey_annual']
    }
  ],
  products: [
    { pricingStatus: 'approved', code: 'spread:daily', feature: 'daily', name: 'Carta do Dia', kind: 'spread', spreadId: 'daily', cardCount: 1, amountCents: 0 },
    { pricingStatus: 'approved', code: 'spread:quick-listening', feature: 'special_spreads', name: 'Escuta Rápida', kind: 'spread', spreadId: 'quick-listening', cardCount: 1, amountCents: 590 },
    { pricingStatus: 'approved', code: 'spread:past-present-path', feature: 'special_spreads', name: 'Passado, Presente e Caminho', kind: 'spread', spreadId: 'past-present-path', cardCount: 3, amountCents: 690 },
    { pricingStatus: 'approved', code: 'spread:ori-mirror', feature: 'special_spreads', name: 'Espelho do Ori', kind: 'spread', spreadId: 'ori-mirror', cardCount: 5, amountCents: 790 },
    { pricingStatus: 'approved', code: 'spread:ori-cross', feature: 'special_spreads', name: 'Cruz do Ori', kind: 'spread', spreadId: 'ori-cross', cardCount: 5, amountCents: 790 },
    { pricingStatus: 'approved', code: 'spread:four-elements', feature: 'special_spreads', name: 'Ciclo dos Quatro Elementos', kind: 'spread', spreadId: 'four-elements', cardCount: 5, amountCents: 790 },
    { pricingStatus: 'approved', code: 'spread:ori-journey', feature: 'special_spreads', name: 'Jornada do Ori', kind: 'spread', spreadId: 'ori-journey', cardCount: 7, amountCents: 990 },
    { pricingStatus: 'approved', code: 'spread:conversation-with-ori', feature: 'special_spreads', name: 'Conversa com o Ori', kind: 'spread', spreadId: 'conversation-with-ori', cardCount: 9, amountCents: 1290 },
    { pricingStatus: 'approved', code: 'journey:three-days', feature: 'journey_three_days', name: 'Jornada de 3 dias', kind: 'journey', period: { days: 3 }, amountCents: 590 },
    { pricingStatus: 'approved', code: 'journey:weekly', feature: 'journey_weekly', name: 'Jornada semanal', kind: 'journey', period: { days: 7 }, amountCents: 790 },
    { pricingStatus: 'approved', code: 'journey:monthly', feature: 'journey_monthly', name: 'Jornada mensal', kind: 'journey', period: { months: 1 }, amountCents: 990 },
    { pricingStatus: 'approved', code: 'journey:quarterly', feature: 'journey_quarterly', name: 'Jornada trimestral', kind: 'journey', period: { months: 3 }, amountCents: 1490 },
    { pricingStatus: 'approved', code: 'journey:semiannual', feature: 'journey_semiannual', name: 'Jornada semestral', kind: 'journey', period: { months: 6 }, amountCents: 1990 },
    { pricingStatus: 'approved', code: 'journey:annual', feature: 'journey_annual', name: 'Jornada anual', kind: 'journey', period: { months: 12 }, amountCents: 2990 }
  ]
});
