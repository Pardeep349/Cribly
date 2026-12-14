export const INITIAL_FINANCIAL_STATE = {
  cashBalance: 0,
  portfolio: [],
  transactions: [],
};

export function financialReducer(state, action) {
  switch (action.type) {
    case 'HYDRATE_ACCOUNT':
      return {
        cashBalance: Number(action.payload.cashBalance || 0),
        portfolio: action.payload.portfolio || [],
        transactions: action.payload.transactions || [],
      };
    default:
      return state;
  }
}
