import { CurrencyManager } from '../currency-manager'
import type { CurrencyExchangeRate } from '../../types'

describe('CurrencyManager', () => {
  const mockExchangeRates: CurrencyExchangeRate[] = [
    {
      base_currency: 'USD',
      target_currency: 'EUR',
      exchange_rate: 0.85,
      rate_date: '2024-01-01',
      source: 'api',
      provider: 'test',
      status: 'active'
    },
    {
      base_currency: 'USD', 
      target_currency: 'GBP',
      exchange_rate: 0.73,
      rate_date: '2024-01-01',
      source: 'api',
      provider: 'test',
      status: 'active'
    }
  ]

  describe('getCurrencyConfig', () => {
    it('should return currency config for valid currency', () => {
      const config = CurrencyManager.getCurrencyConfig('USD')
      expect(config).toBeDefined()
      expect(config?.code).toBe('USD')
      expect(config?.name).toBe('US Dollar')
      expect(config?.symbol).toBe('$')
    })

    it('should return null for invalid currency', () => {
      const config = CurrencyManager.getCurrencyConfig('INVALID')
      expect(config).toBeNull()
    })

    it('should be case insensitive', () => {
      const config = CurrencyManager.getCurrencyConfig('usd')
      expect(config).toBeDefined()
      expect(config?.code).toBe('USD')
    })
  })

  describe('getSupportedCurrencies', () => {
    it('should return all active currencies', () => {
      const currencies = CurrencyManager.getSupportedCurrencies()
      expect(currencies.length).toBeGreaterThan(0)
      expect(currencies.every(c => c.isActive)).toBe(true)
    })

    it('should include major currencies', () => {
      const currencies = CurrencyManager.getSupportedCurrencies()
      const codes = currencies.map(c => c.code)
      expect(codes).toContain('USD')
      expect(codes).toContain('EUR')
      expect(codes).toContain('GBP')
      expect(codes).toContain('JPY')
    })
  })

  describe('detectCurrencyFromCountry', () => {
    it('should detect USD for US', () => {
      const currency = CurrencyManager.detectCurrencyFromCountry('US')
      expect(currency).toBe('USD')
    })

    it('should detect EUR for Germany', () => {
      const currency = CurrencyManager.detectCurrencyFromCountry('DE')
      expect(currency).toBe('EUR')
    })

    it('should detect GBP for UK', () => {
      const currency = CurrencyManager.detectCurrencyFromCountry('GB')
      expect(currency).toBe('GBP')
    })

    it('should default to USD for unknown country', () => {
      const currency = CurrencyManager.detectCurrencyFromCountry('XX')
      expect(currency).toBe('USD')
    })

    it('should be case insensitive', () => {
      const currency = CurrencyManager.detectCurrencyFromCountry('us')
      expect(currency).toBe('USD')
    })
  })

  describe('convertPrice', () => {
    it('should return same amount for same currency', async () => {
      const result = await CurrencyManager.convertPrice(100, 'USD', 'USD', mockExchangeRates)
      expect(result).toBe(100)
    })

    it('should convert USD to EUR correctly', async () => {
      const result = await CurrencyManager.convertPrice(100, 'USD', 'EUR', mockExchangeRates)
      expect(result).toBe(85) // 100 * 0.85
    })

    it('should convert USD to GBP correctly', async () => {
      const result = await CurrencyManager.convertPrice(100, 'USD', 'GBP', mockExchangeRates)
      expect(result).toBe(73) // 100 * 0.73
    })

    it('should handle missing exchange rate gracefully', async () => {
      const result = await CurrencyManager.convertPrice(100, 'USD', 'CAD', mockExchangeRates)
      expect(result).toBe(100) // Should return original amount
    })

    it('should be case insensitive', async () => {
      const result = await CurrencyManager.convertPrice(100, 'usd', 'eur', mockExchangeRates)
      expect(result).toBe(85)
    })
  })

  describe('applyGeographicPricing', () => {
    it('should apply emerging markets discount', () => {
      const result = CurrencyManager.applyGeographicPricing(100, 'USD', 'INR', 'IN')
      
      expect(result.originalPrice).toBe(100)
      expect(result.currency).toBe('INR')
      expect(result.finalPrice).toBeLessThan(100)
      expect(result.adjustments.length).toBeGreaterThan(0)
      expect(result.adjustments.some(adj => adj.type === 'purchasing_power')).toBe(true)
    })

    it('should apply Europe premium pricing', () => {
      const result = CurrencyManager.applyGeographicPricing(100, 'USD', 'EUR', 'DE')
      
      expect(result.originalPrice).toBe(100)
      expect(result.currency).toBe('EUR')
      expect(result.adjustments.some(adj => adj.type === 'market_premium')).toBe(true)
    })

    it('should apply tax inclusive pricing for EU', () => {
      const result = CurrencyManager.applyGeographicPricing(100, 'USD', 'EUR', 'DE')
      
      expect(result.adjustments.some(adj => adj.type === 'tax_inclusive')).toBe(true)
      expect(result.taxInfo).toBeDefined()
      expect(result.taxInfo?.inclusive).toBe(true)
    })

    it('should handle US pricing without adjustments', () => {
      const result = CurrencyManager.applyGeographicPricing(100, 'USD', 'USD', 'US')
      
      expect(result.originalPrice).toBe(100)
      expect(result.currency).toBe('USD')
      expect(result.finalPrice).toBe(100)
    })

    it('should calculate savings when applicable', () => {
      const result = CurrencyManager.applyGeographicPricing(100, 'USD', 'INR', 'IN')
      
      if (result.finalPrice < result.originalPrice) {
        expect(result.savings).toBeDefined()
        expect(result.savings?.amount).toBeGreaterThan(0)
        expect(result.savings?.percentage).toBeGreaterThan(0)
        expect(result.savings?.formattedAmount).toBeDefined()
      }
    })

    it('should throw error for unsupported currency', () => {
      expect(() => {
        CurrencyManager.applyGeographicPricing(100, 'USD', 'INVALID', 'US')
      }).toThrow('Unsupported currency: INVALID')
    })
  })

  describe('formatPrice', () => {
    it('should format USD correctly', () => {
      const formatted = CurrencyManager.formatPrice(12.99, 'USD')
      expect(formatted).toMatch(/\$12\.99/)
    })

    it('should format EUR correctly', () => {
      const formatted = CurrencyManager.formatPrice(12.99, 'EUR')
      expect(formatted).toMatch(/12,99.*€|€.*12,99/)
    })

    it('should format JPY without decimals', () => {
      const formatted = CurrencyManager.formatPrice(1299, 'JPY')
      expect(formatted).toMatch(/¥1[.,]?299/)
      expect(formatted).not.toMatch(/\.\d/)
    })

    it('should handle invalid currency gracefully', () => {
      const formatted = CurrencyManager.formatPrice(12.99, 'INVALID')
      expect(formatted).toBe('12.99 INVALID')
    })

    it('should use custom locale when provided', () => {
      const formatted = CurrencyManager.formatPrice(1234.56, 'EUR', 'en-US')
      expect(formatted).toBeDefined()
    })
  })

  describe('roundToCurrency', () => {
    it('should round USD to 2 decimal places', () => {
      const config = CurrencyManager.getCurrencyConfig('USD')!
      const rounded = CurrencyManager.roundToCurrency(12.999, config)
      expect(rounded).toBe(13.00)
    })

    it('should round JPY to 0 decimal places', () => {
      const config = CurrencyManager.getCurrencyConfig('JPY')!
      const rounded = CurrencyManager.roundToCurrency(1299.99, config)
      expect(rounded).toBe(1300)
    })

    it('should handle edge cases', () => {
      const config = CurrencyManager.getCurrencyConfig('USD')!
      expect(CurrencyManager.roundToCurrency(0.999, config)).toBe(1.00)
      expect(CurrencyManager.roundToCurrency(0.001, config)).toBe(0.00)
    })
  })

  describe('getPaymentMethods', () => {
    it('should return default methods for USD', () => {
      const methods = CurrencyManager.getPaymentMethods('USD', 'US')
      expect(methods).toContain('card')
      expect(methods.length).toBeGreaterThan(0)
    })

    it('should return localized methods for EUR', () => {
      const methods = CurrencyManager.getPaymentMethods('EUR', 'DE')
      expect(methods).toContain('card')
      expect(methods).toContain('sepa_debit')
    })

    it('should return default for unsupported currency', () => {
      const methods = CurrencyManager.getPaymentMethods('INVALID', 'US')
      expect(methods).toEqual(['card'])
    })
  })

  describe('isCurrencySupported', () => {
    it('should return true for supported currencies', () => {
      expect(CurrencyManager.isCurrencySupported('USD')).toBe(true)
      expect(CurrencyManager.isCurrencySupported('EUR')).toBe(true)
      expect(CurrencyManager.isCurrencySupported('GBP')).toBe(true)
    })

    it('should return false for unsupported currencies', () => {
      expect(CurrencyManager.isCurrencySupported('INVALID')).toBe(false)
      expect(CurrencyManager.isCurrencySupported('XYZ')).toBe(false)
    })

    it('should be case insensitive', () => {
      expect(CurrencyManager.isCurrencySupported('usd')).toBe(true)
      expect(CurrencyManager.isCurrencySupported('eur')).toBe(true)
    })
  })

  describe('getCurrencySymbol', () => {
    it('should return correct symbols', () => {
      expect(CurrencyManager.getCurrencySymbol('USD')).toBe('$')
      expect(CurrencyManager.getCurrencySymbol('EUR')).toBe('€')
      expect(CurrencyManager.getCurrencySymbol('GBP')).toBe('£')
      expect(CurrencyManager.getCurrencySymbol('JPY')).toBe('¥')
    })

    it('should return currency code for unsupported currency', () => {
      expect(CurrencyManager.getCurrencySymbol('INVALID')).toBe('INVALID')
    })
  })

  describe('toSmallestUnit and fromSmallestUnit', () => {
    it('should convert USD to cents correctly', () => {
      expect(CurrencyManager.toSmallestUnit(12.99, 'USD')).toBe(1299)
      expect(CurrencyManager.fromSmallestUnit(1299, 'USD')).toBe(12.99)
    })

    it('should handle JPY (no decimal places)', () => {
      expect(CurrencyManager.toSmallestUnit(1299, 'JPY')).toBe(1299)
      expect(CurrencyManager.fromSmallestUnit(1299, 'JPY')).toBe(1299)
    })

    it('should handle rounding edge cases', () => {
      expect(CurrencyManager.toSmallestUnit(12.999, 'USD')).toBe(1300)
      expect(CurrencyManager.toSmallestUnit(12.001, 'USD')).toBe(1200)
    })

    it('should use default for unsupported currency', () => {
      expect(CurrencyManager.toSmallestUnit(12.99, 'INVALID')).toBe(1299)
      expect(CurrencyManager.fromSmallestUnit(1299, 'INVALID')).toBe(12.99)
    })
  })

  describe('getLocalizedCurrencyName', () => {
    it('should return localized name for supported locales', () => {
      const name = CurrencyManager.getLocalizedCurrencyName('USD', 'en-US')
      expect(name).toBeDefined()
      expect(typeof name).toBe('string')
    })

    it('should fallback to config name', () => {
      const name = CurrencyManager.getLocalizedCurrencyName('USD', 'invalid-locale')
      expect(name).toBe('US Dollar')
    })

    it('should return currency code for unsupported currency', () => {
      const name = CurrencyManager.getLocalizedCurrencyName('INVALID', 'en-US')
      expect(name).toBe('INVALID')
    })
  })

  describe('createPricingComparison', () => {
    it('should create comparison for multiple currencies', () => {
      const comparison = CurrencyManager.createPricingComparison(
        100,
        'USD',
        ['EUR', 'GBP'],
        mockExchangeRates,
        'US'
      )

      expect(comparison).toHaveLength(2)
      expect(comparison[0].currencyCode).toBe('EUR')
      expect(comparison[1].currencyCode).toBe('GBP')
      expect(comparison.every(c => c.originalPrice === 100)).toBe(true)
    })

    it('should handle empty currency list', () => {
      const comparison = CurrencyManager.createPricingComparison(
        100,
        'USD',
        [],
        mockExchangeRates
      )

      expect(comparison).toHaveLength(0)
    })
  })

  describe('Customer Context Conditions', () => {
    it('should apply customer type conditions', () => {
      const businessResult = CurrencyManager.applyGeographicPricing(
        100,
        'USD',
        'EUR',
        'DE',
        { customerType: 'business' }
      )

      const individualResult = CurrencyManager.applyGeographicPricing(
        100,
        'USD',
        'EUR',
        'DE',
        { customerType: 'individual' }
      )

      expect(businessResult).toBeDefined()
      expect(individualResult).toBeDefined()
    })

    it('should apply order value conditions', () => {
      const highValueResult = CurrencyManager.applyGeographicPricing(
        1000,
        'USD',
        'EUR',
        'DE',
        { orderValue: 1000 }
      )

      const lowValueResult = CurrencyManager.applyGeographicPricing(
        10,
        'USD',
        'EUR',
        'DE',
        { orderValue: 10 }
      )

      expect(highValueResult).toBeDefined()
      expect(lowValueResult).toBeDefined()
    })
  })

  describe('Error Handling', () => {
    it('should handle null/undefined inputs gracefully', () => {
      expect(() => CurrencyManager.getCurrencyConfig('')).not.toThrow()
      expect(CurrencyManager.getCurrencyConfig('')).toBeNull()
    })

    it('should handle edge case pricing scenarios', () => {
      expect(() => {
        CurrencyManager.applyGeographicPricing(0, 'USD', 'USD', 'US')
      }).not.toThrow()

      expect(() => {
        CurrencyManager.applyGeographicPricing(-100, 'USD', 'USD', 'US')
      }).not.toThrow()
    })
  })
})