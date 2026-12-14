import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import TradeModal from '../TradeModal'

vi.mock('../CurrencyContext', () => ({
  useCurrency: () => ({
    formatPrice: (value) => `$${Number(value).toFixed(2)}`,
    formatMoney: (value) => `$${Number(value).toFixed(2)}`
  })
}))

describe('TradeModal', () => {
  const stock = { symbol: 'AAPL', price: 189.8 }

  it('renders the buy order and its totals', () => {
    render(
      <TradeModal
        stock={stock}
        tradeType="BUY"
        cashBalance={1000}
        portfolio={[]}
        onClose={vi.fn()}
        onConfirmTrade={vi.fn()}
      />
    )

    expect(screen.getByText('BUY AAPL')).toBeInTheDocument()
    expect(screen.getByText('$189.80')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /confirm buy order/i })).toBeEnabled()
  })

  it('prevents a buy when available cash is insufficient', () => {
    const onConfirmTrade = vi.fn()
    render(
      <TradeModal
        stock={stock}
        tradeType="BUY"
        cashBalance={10}
        portfolio={[]}
        onClose={vi.fn()}
        onConfirmTrade={onConfirmTrade}
      />
    )

    expect(screen.getByText(/insufficient cash balance/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /confirm buy order/i })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: /confirm buy order/i }).closest('form'))
    expect(onConfirmTrade).not.toHaveBeenCalled()
  })

  it('submits a valid buy order', () => {
    const onConfirmTrade = vi.fn()
    render(
      <TradeModal
        stock={stock}
        tradeType="BUY"
        cashBalance={1000}
        portfolio={[]}
        onClose={vi.fn()}
        onConfirmTrade={onConfirmTrade}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: /confirm buy order/i }))
    expect(onConfirmTrade).toHaveBeenCalledWith({
      symbol: 'AAPL',
      type: 'BUY',
      qty: 1,
      price: 189.8
    })
  })

  it('renders nothing when no stock is selected', () => {
    const { container } = render(<TradeModal stock={null} onClose={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
