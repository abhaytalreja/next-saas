import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import CurrencyPricingDisplay from '../CurrencyPricingDisplay'

// Mock the hooks
const mockUseCurrency = {
  currentCurrency: 'USD',
  supportedCurrencies: [
    { code: 'USD', name: 'US Dollar', symbol: '$' },
    { code: 'EUR', name: 'Euro', symbol: '€' },
    { code: 'GBP', name: 'British Pound', symbol: '£' }
  ],
  changeCurrency: jest.fn(),
  formatPrice: jest.fn((amount, currency) => `${currency === 'USD' ? '$' : '€'}${amount}`),
  convert: jest.fn()
}

const mockUsePricingLocalization = {
  localizedPricing: {
    primary: {
      currencyCode: 'USD',
      originalPrice: 100,
      convertedPrice: 100,
      adjustedPrice: 100,
      finalPrice: 100,
      currency: 'USD',
      exchangeRate: 1,
      adjustments: [],
      formattedPrice: '$100.00',
      savings: null,
      taxInfo: null
    },
    alternatives: [
      {
        currencyCode: 'EUR',
        originalPrice: 100,
        convertedPrice: 85,
        adjustedPrice: 85,
        finalPrice: 85,
        currency: 'EUR',
        exchangeRate: 0.85,
        adjustments: [],
        formattedPrice: '€85.00',
        savings: { amount: 15, percentage: 15, formattedAmount: '$15.00' },
        taxInfo: null
      }
    ],
    detectionInfo: {
      detectedCurrency: 'USD',
      confidence: 100,
      detectionMethods: ['explicit'],
      fallbackCurrency: 'USD'
    },
    recommendations: {
      recommendedCurrency: 'USD',
      reason: 'Detected as your local currency',
      savings: 0
    }
  },
  isLoading: false,
  error: null,
  switchCurrency: jest.fn()
}

jest.mock('@nextsaas/billing', () => ({
  useCurrency: () => mockUseCurrency,
  usePricingLocalization: () => mockUsePricingLocalization
}))

jest.mock('@nextsaas/database', () => ({
  CurrencyManager: {
    getCurrencySymbol: jest.fn((code) => {
      const symbols = { USD: '$', EUR: '€', GBP: '£' }
      return symbols[code as keyof typeof symbols] || code
    }),
    getCurrencyConfig: jest.fn((code) => ({
      name: code === 'USD' ? 'US Dollar' : code === 'EUR' ? 'Euro' : 'British Pound'
    }))
  }
}))

describe('CurrencyPricingDisplay', () => {
  const defaultProps = {
    organizationId: 'org-123',
    basePrice: 100,
    baseCurrency: 'USD',
    planName: 'Pro Plan',
    billingCycle: 'monthly' as const
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Basic Rendering', () => {
    it('should render the component with basic information', () => {
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText('Pro Plan')).toBeInTheDocument()
      expect(screen.getByText('$100.00')).toBeInTheDocument()
      expect(screen.getByText('per month')).toBeInTheDocument()
    })

    it('should render yearly billing cycle correctly', () => {
      render(<CurrencyPricingDisplay {...defaultProps} billingCycle="yearly" />)
      
      expect(screen.getByText('per year')).toBeInTheDocument()
    })

    it('should show currency selector when enabled', () => {
      render(<CurrencyPricingDisplay {...defaultProps} showCurrencySelector={true} />)
      
      expect(screen.getByRole('combobox')).toBeInTheDocument()
      expect(screen.getByText('$ USD - US Dollar')).toBeInTheDocument()
    })

    it('should hide currency selector when disabled', () => {
      render(<CurrencyPricingDisplay {...defaultProps} showCurrencySelector={false} />)
      
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })
  })

  describe('Loading and Error States', () => {
    it('should show loading state', () => {
      jest.mocked(mockUsePricingLocalization).isLoading = true
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/loading/i)).toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveClass('animate-pulse')
    })

    it('should show error state with fallback pricing', () => {
      jest.mocked(mockUsePricingLocalization).isLoading = false
      jest.mocked(mockUsePricingLocalization).error = 'API Error'
      jest.mocked(mockUsePricingLocalization).localizedPricing = null
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText('Error loading pricing')).toBeInTheDocument()
      expect(screen.getByText('API Error')).toBeInTheDocument()
      expect(screen.getByText(/fallback price/i)).toBeInTheDocument()
    })

    it('should return null when no pricing data available', () => {
      jest.mocked(mockUsePricingLocalization).isLoading = false
      jest.mocked(mockUsePricingLocalization).error = null
      jest.mocked(mockUsePricingLocalization).localizedPricing = null
      
      const { container } = render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(container.firstChild).toBeNull()
    })
  })

  describe('Currency Detection and Display', () => {
    it('should show detection confidence when high', () => {
      const highConfidenceData = {
        ...mockUsePricingLocalization.localizedPricing,
        detectionInfo: {
          detectedCurrency: 'EUR',
          confidence: 85,
          detectionMethods: ['ip_geolocation'],
          fallbackCurrency: 'USD'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = highConfidenceData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/detected currency: EUR/i)).toBeInTheDocument()
    })

    it('should show currency selector prompt when confidence is low', () => {
      const lowConfidenceData = {
        ...mockUsePricingLocalization.localizedPricing,
        detectionInfo: {
          detectedCurrency: 'USD',
          confidence: 30,
          detectionMethods: ['fallback'],
          fallbackCurrency: 'USD'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = lowConfidenceData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/select your currency/i)).toBeInTheDocument()
    })
  })

  describe('Savings Display', () => {
    it('should show savings when available', () => {
      const savingsData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          savings: {
            amount: 20,
            percentage: 20,
            formattedAmount: '$20.00'
          }
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = savingsData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/you save \$20\.00/i)).toBeInTheDocument()
      expect(screen.getByText(/20\.0%/)).toBeInTheDocument()
    })

    it('should not show savings section when no savings', () => {
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.queryByText(/you save/i)).not.toBeInTheDocument()
    })
  })

  describe('Tax Information', () => {
    it('should show inclusive tax information', () => {
      const taxData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          taxInfo: {
            rate: 20,
            amount: 20,
            inclusive: true
          }
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = taxData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/tax included \(20%\)/i)).toBeInTheDocument()
    })

    it('should show additional tax information', () => {
      const taxData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          taxInfo: {
            rate: 10,
            amount: 10,
            inclusive: false
          }
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = taxData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/\+ USD10 tax \(10%\)/i)).toBeInTheDocument()
    })
  })

  describe('Exchange Rate Display', () => {
    it('should show exchange rate when different from 1', () => {
      const exchangeRateData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          exchangeRate: 0.85,
          currencyCode: 'EUR'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = exchangeRateData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText(/exchange rate: 1 USD = 0\.8500 EUR/i)).toBeInTheDocument()
    })

    it('should not show exchange rate when rate is 1', () => {
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.queryByText(/exchange rate/i)).not.toBeInTheDocument()
    })
  })

  describe('Recommendations', () => {
    it('should show currency recommendation', () => {
      const recommendationData = {
        ...mockUsePricingLocalization.localizedPricing,
        recommendations: {
          recommendedCurrency: 'EUR',
          reason: 'Save money by switching to EUR',
          savings: 15
        },
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          currencyCode: 'USD'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = recommendationData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText('💡 Recommendation')).toBeInTheDocument()
      expect(screen.getByText('Save money by switching to EUR')).toBeInTheDocument()
      expect(screen.getByText('Switch to EUR')).toBeInTheDocument()
    })

    it('should not show recommendation when same currency', () => {
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.queryByText('💡 Recommendation')).not.toBeInTheDocument()
    })
  })

  describe('Alternative Currencies', () => {
    it('should show alternatives toggle when alternatives exist', () => {
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      expect(screen.getByText(/show pricing in other currencies \(1\)/i)).toBeInTheDocument()
    })

    it('should expand alternatives when clicked', async () => {
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      const toggleButton = screen.getByText(/show pricing in other currencies/i)
      fireEvent.click(toggleButton)
      
      await waitFor(() => {
        expect(screen.getByText('EUR')).toBeInTheDocument()
        expect(screen.getByText('€85.00')).toBeInTheDocument()
        expect(screen.getByText('Save 15.0%')).toBeInTheDocument()
      })
    })

    it('should collapse alternatives when clicked again', async () => {
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      const toggleButton = screen.getByText(/show pricing in other currencies/i)
      
      // Expand
      fireEvent.click(toggleButton)
      await waitFor(() => {
        expect(screen.getByText('EUR')).toBeInTheDocument()
      })
      
      // Collapse
      fireEvent.click(screen.getByText(/hide pricing in other currencies/i))
      await waitFor(() => {
        expect(screen.queryByText('EUR')).not.toBeInTheDocument()
      })
    })

    it('should handle currency switching from alternatives', async () => {
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      // Expand alternatives
      fireEvent.click(screen.getByText(/show pricing in other currencies/i))
      
      await waitFor(() => {
        const eurOption = screen.getByText('EUR').closest('div')
        fireEvent.click(eurOption!)
      })
      
      expect(mockUseCurrency.changeCurrency).toHaveBeenCalledWith('EUR')
      expect(mockUsePricingLocalization.switchCurrency).toHaveBeenCalledWith('EUR')
    })
  })

  describe('User Interactions', () => {
    it('should handle currency selection change', async () => {
      render(<CurrencyPricingDisplay {...defaultProps} showCurrencySelector={true} />)
      
      const select = screen.getByRole('combobox')
      fireEvent.change(select, { target: { value: 'EUR' } })
      
      expect(mockUseCurrency.changeCurrency).toHaveBeenCalledWith('EUR')
      expect(mockUsePricingLocalization.switchCurrency).toHaveBeenCalledWith('EUR')
    })

    it('should call onCurrencyChange callback when provided', async () => {
      const onCurrencyChange = jest.fn()
      render(
        <CurrencyPricingDisplay 
          {...defaultProps} 
          onCurrencyChange={onCurrencyChange}
          showCurrencySelector={true}
        />
      )
      
      const select = screen.getByRole('combobox')
      fireEvent.change(select, { target: { value: 'GBP' } })
      
      expect(onCurrencyChange).toHaveBeenCalledWith('GBP')
    })

    it('should handle recommendation button click', async () => {
      const recommendationData = {
        ...mockUsePricingLocalization.localizedPricing,
        recommendations: {
          recommendedCurrency: 'EUR',
          reason: 'Save money',
          savings: 15
        },
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          currencyCode: 'USD'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = recommendationData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      const switchButton = screen.getByText('Switch to EUR')
      fireEvent.click(switchButton)
      
      expect(mockUseCurrency.changeCurrency).toHaveBeenCalledWith('EUR')
      expect(mockUsePricingLocalization.switchCurrency).toHaveBeenCalledWith('EUR')
    })
  })

  describe('Pricing Adjustments', () => {
    it('should show adjustments details when expanded', async () => {
      const adjustmentsData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          adjustments: [
            {
              type: 'purchasing_power' as const,
              multiplier: 0.8,
              reason: 'Purchasing power adjustment'
            },
            {
              type: 'market_premium' as const,
              multiplier: 1.1,
              reason: 'Market premium'
            }
          ]
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = adjustmentsData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      const adjustmentsToggle = screen.getByText(/pricing adjustments applied \(2\)/i)
      fireEvent.click(adjustmentsToggle)
      
      await waitFor(() => {
        expect(screen.getByText('Purchasing power:')).toBeInTheDocument()
        expect(screen.getByText('Market premium:')).toBeInTheDocument()
        expect(screen.getByText('-20.0%')).toBeInTheDocument()
        expect(screen.getByText('+10.0%')).toBeInTheDocument()
      })
    })
  })

  describe('Accessibility', () => {
    it('should have proper ARIA labels', () => {
      render(<CurrencyPricingDisplay {...defaultProps} showCurrencySelector={true} />)
      
      const select = screen.getByRole('combobox')
      expect(select).toHaveAccessibleName()
    })

    it('should be keyboard navigable', () => {
      render(<CurrencyPricingDisplay {...defaultProps} showCurrencySelector={true} />)
      
      const select = screen.getByRole('combobox')
      select.focus()
      expect(select).toHaveFocus()
    })

    it('should have proper heading structure', () => {
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      const heading = screen.getByRole('heading', { level: 3 })
      expect(heading).toHaveTextContent('Pro Plan')
    })
  })

  describe('Edge Cases', () => {
    it('should handle missing alternatives gracefully', () => {
      const noAlternativesData = {
        ...mockUsePricingLocalization.localizedPricing,
        alternatives: []
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = noAlternativesData
      
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      expect(screen.queryByText(/show pricing in other currencies/i)).not.toBeInTheDocument()
    })

    it('should handle undefined alternatives', () => {
      const undefinedAlternativesData = {
        ...mockUsePricingLocalization.localizedPricing,
        alternatives: undefined
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = undefinedAlternativesData
      
      render(<CurrencyPricingDisplay {...defaultProps} includeAlternatives={true} />)
      
      expect(screen.queryByText(/show pricing in other currencies/i)).not.toBeInTheDocument()
    })

    it('should handle very large numbers', () => {
      const largeNumberData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          finalPrice: 999999.99,
          formattedPrice: '$999,999.99'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = largeNumberData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText('$999,999.99')).toBeInTheDocument()
    })

    it('should handle zero pricing', () => {
      const zeroPricingData = {
        ...mockUsePricingLocalization.localizedPricing,
        primary: {
          ...mockUsePricingLocalization.localizedPricing.primary,
          finalPrice: 0,
          formattedPrice: '$0.00'
        }
      }
      jest.mocked(mockUsePricingLocalization).localizedPricing = zeroPricingData
      
      render(<CurrencyPricingDisplay {...defaultProps} />)
      
      expect(screen.getByText('$0.00')).toBeInTheDocument()
    })
  })

  // Reset mocks after all tests
  afterEach(() => {
    // Reset to default values
    jest.mocked(mockUsePricingLocalization).isLoading = false
    jest.mocked(mockUsePricingLocalization).error = null
    jest.mocked(mockUsePricingLocalization).localizedPricing = {
      primary: {
        currencyCode: 'USD',
        originalPrice: 100,
        convertedPrice: 100,
        adjustedPrice: 100,
        finalPrice: 100,
        currency: 'USD',
        exchangeRate: 1,
        adjustments: [],
        formattedPrice: '$100.00',
        savings: null,
        taxInfo: null
      },
      alternatives: [
        {
          currencyCode: 'EUR',
          originalPrice: 100,
          convertedPrice: 85,
          adjustedPrice: 85,
          finalPrice: 85,
          currency: 'EUR',
          exchangeRate: 0.85,
          adjustments: [],
          formattedPrice: '€85.00',
          savings: { amount: 15, percentage: 15, formattedAmount: '$15.00' },
          taxInfo: null
        }
      ],
      detectionInfo: {
        detectedCurrency: 'USD',
        confidence: 100,
        detectionMethods: ['explicit'],
        fallbackCurrency: 'USD'
      },
      recommendations: {
        recommendedCurrency: 'USD',
        reason: 'Detected as your local currency',
        savings: 0
      }
    }
  })
})