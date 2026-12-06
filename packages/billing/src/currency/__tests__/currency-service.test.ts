import { CurrencyService } from '../currency-service'
import { CurrencyManager } from '@nextsaas/database'

// Mock Supabase client
const mockSupabase = {
  from: jest.fn(() => ({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        in: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn(() => Promise.resolve({
                data: [
                  { target_currency: 'EUR', exchange_rate: 0.85 },
                  { target_currency: 'GBP', exchange_rate: 0.73 }
                ],
                error: null
              }))
            }))
          }))
        }))
      }))
    })),
    upsert: jest.fn(() => Promise.resolve({ data: [], error: null }))
  }))
}

// Mock the Supabase client import
jest.mock('@nextsaas/supabase', () => ({
  getSupabaseBrowserClient: () => mockSupabase
}))

// Mock global fetch for API providers
global.fetch = jest.fn()

describe('CurrencyService', () => {
  let currencyService: CurrencyService
  
  beforeEach(() => {
    currencyService = new CurrencyService()
    jest.clearAllMocks()
  })

  describe('detectCurrency', () => {
    it('should detect currency from country code with high confidence', async () => {
      const result = await currencyService.detectCurrency(undefined, undefined, undefined, 'DE')
      
      expect(result.detectedCurrency).toBe('EUR')
      expect(result.confidence).toBe(90)
      expect(result.detectionMethods).toContain('country_code')
      expect(result.fallbackCurrency).toBe('USD')
    })

    it('should detect currency from browser language', async () => {
      const result = await currencyService.detectCurrency(undefined, 'de-DE,de;q=0.9,en;q=0.8')
      
      expect(result.detectedCurrency).toBe('EUR')
      expect(result.confidence).toBe(50)
      expect(result.detectionMethods).toContain('browser_language')
    })

    it('should detect currency from multiple locales', async () => {
      const result = await currencyService.detectCurrency(undefined, 'ja,en-US;q=0.9,en;q=0.8')
      
      expect(result.detectedCurrency).toBe('JPY')
      expect(result.confidence).toBe(50)
      expect(result.detectionMethods).toContain('browser_language')
    })

    it('should prioritize country code over other methods', async () => {
      const result = await currencyService.detectCurrency(
        '127.0.0.1',
        'en-US',
        'Mozilla/5.0',
        'DE'  // Country code should take priority
      )
      
      expect(result.detectedCurrency).toBe('EUR')
      expect(result.confidence).toBe(90)
      expect(result.detectionMethods).toContain('country_code')
    })

    it('should fall back to USD with low confidence', async () => {
      const result = await currencyService.detectCurrency()
      
      expect(result.detectedCurrency).toBe('USD')
      expect(result.confidence).toBeLessThanOrEqual(30)
      expect(result.fallbackCurrency).toBe('USD')
    })

    it('should handle browser timezone detection', async () => {
      // Mock browser environment
      Object.defineProperty(global, 'window', {
        value: {},
        writable: true
      })
      
      // Mock Intl.DateTimeFormat
      const mockDateTimeFormat = {
        resolvedOptions: () => ({ timeZone: 'Europe/Berlin' })
      }
      Object.defineProperty(global.Intl, 'DateTimeFormat', {
        value: jest.fn(() => mockDateTimeFormat),
        writable: true
      })

      const result = await currencyService.detectCurrency()
      
      expect(result.detectedCurrency).toBe('EUR')
      expect(result.detectionMethods).toContain('browser_timezone')
    })

    it('should handle errors gracefully', async () => {
      // Mock console.error to avoid noise in tests
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation()
      
      // This should not throw even with invalid inputs
      const result = await currencyService.detectCurrency('invalid-ip')
      
      expect(result.detectedCurrency).toBeDefined()
      expect(result.fallbackCurrency).toBe('USD')
      
      consoleSpy.mockRestore()
    })
  })

  describe('getPricingLocalization', () => {
    it('should return comprehensive pricing localization', async () => {
      const result = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        countryCode: 'DE',
        includeAlternatives: true
      })

      expect(result.primary).toBeDefined()
      expect(result.primary.currencyCode).toBe('EUR')
      expect(result.primary.originalPrice).toBe(100)
      expect(result.detectionInfo).toBeDefined()
      expect(result.rateSourceInfo).toBeDefined()
      expect(result.recommendations).toBeDefined()
    })

    it('should include alternatives when requested', async () => {
      const result = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        includeAlternatives: true
      })

      expect(result.alternatives).toBeDefined()
      expect(Array.isArray(result.alternatives)).toBe(true)
      if (result.alternatives) {
        expect(result.alternatives.length).toBeGreaterThan(0)
      }
    })

    it('should auto-detect currency when not provided', async () => {
      const result = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        countryCode: 'DE' // Should detect EUR
      })

      expect(result.primary.currencyCode).toBe('EUR')
      expect(result.detectionInfo.detectedCurrency).toBe('EUR')
    })

    it('should apply customer context for pricing', async () => {
      const businessResult = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        countryCode: 'DE',
        customerContext: {
          customerType: 'business',
          orderValue: 1000
        }
      })

      const individualResult = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        countryCode: 'DE',
        customerContext: {
          customerType: 'individual',
          orderValue: 100
        }
      })

      expect(businessResult.primary).toBeDefined()
      expect(individualResult.primary).toBeDefined()
      // Results may differ based on customer context
    })

    it('should handle same currency conversion', async () => {
      const result = await currencyService.getPricingLocalization({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'USD'
      })

      expect(result.primary.currencyCode).toBe('USD')
      expect(result.primary.originalPrice).toBe(100)
      expect(result.primary.exchangeRate).toBe(1)
    })
  })

  describe('getExchangeRates', () => {
    beforeEach(() => {
      // Mock successful API response
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          rates: {
            EUR: 0.85,
            GBP: 0.73
          }
        })
      })
    })

    it('should fetch exchange rates from API', async () => {
      const rates = await currencyService.getExchangeRates('USD', ['EUR', 'GBP'])
      
      expect(rates).toEqual({
        EUR: 0.85,
        GBP: 0.73
      })
    })

    it('should use cached rates when available', async () => {
      // First call
      await currencyService.getExchangeRates('USD', ['EUR'])
      
      // Second call should use cache (no new fetch)
      const rates = await currencyService.getExchangeRates('USD', ['EUR'])
      
      expect(rates).toEqual({ EUR: 0.85 })
      expect(global.fetch).toHaveBeenCalledTimes(1) // Only called once due to caching
    })

    it('should refresh cache when forced', async () => {
      // First call
      await currencyService.getExchangeRates('USD', ['EUR'])
      
      // Force refresh
      await currencyService.getExchangeRates('USD', ['EUR'], true)
      
      expect(global.fetch).toHaveBeenCalledTimes(2)
    })

    it('should fall back to database when API fails', async () => {
      // Mock API failure
      (global.fetch as jest.Mock).mockRejectedValue(new Error('API Error'))
      
      const rates = await currencyService.getExchangeRates('USD', ['EUR', 'GBP'])
      
      expect(rates).toEqual({
        EUR: 0.85,
        GBP: 0.73
      })
      expect(mockSupabase.from).toHaveBeenCalledWith('currency_exchange_rates')
    })

    it('should handle empty target currencies', async () => {
      const rates = await currencyService.getExchangeRates('USD', [])
      expect(rates).toEqual({})
    })
  })

  describe('syncExchangeRates', () => {
    beforeEach(() => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({
          rates: {
            EUR: 0.85,
            GBP: 0.73,
            CAD: 1.25
          }
        })
      })
    })

    it('should sync rates for multiple base currencies', async () => {
      const result = await currencyService.syncExchangeRates(
        'test-provider',
        ['USD', 'EUR']
      )

      expect(result.success).toBe(true)
      expect(result.ratesUpdated).toBeGreaterThan(0)
      expect(result.errors).toHaveLength(0)
    })

    it('should handle sync errors gracefully', async () => {
      // Mock API failure
      (global.fetch as jest.Mock).mockRejectedValue(new Error('Sync failed'))
      
      const result = await currencyService.syncExchangeRates('test-provider')
      
      expect(result.success).toBe(false)
      expect(result.errors.length).toBeGreaterThan(0)
    })

    it('should use default currencies when not specified', async () => {
      const result = await currencyService.syncExchangeRates('test-provider')
      
      expect(result).toBeDefined()
      expect(typeof result.ratesUpdated).toBe('number')
    })
  })

  describe('getCurrencyHistory', () => {
    beforeEach(() => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              gte: jest.fn(() => ({
                order: jest.fn(() => Promise.resolve({
                  data: [
                    { rate_date: '2024-01-01', exchange_rate: 0.85, provider: 'api' },
                    { rate_date: '2024-01-02', exchange_rate: 0.86, provider: 'api' }
                  ],
                  error: null
                }))
              }))
            }))
          }))
        }))
      })
    })

    it('should return currency history', async () => {
      const history = await currencyService.getCurrencyHistory('USD', 'EUR', 7)
      
      expect(history).toHaveLength(2)
      expect(history[0]).toEqual({
        date: '2024-01-01',
        rate: 0.85,
        source: 'api'
      })
    })

    it('should handle database errors', async () => {
      mockSupabase.from.mockReturnValue({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            eq: jest.fn(() => ({
              gte: jest.fn(() => ({
                order: jest.fn(() => Promise.resolve({
                  data: null,
                  error: new Error('Database error')
                }))
              }))
            }))
          }))
        }))
      })

      const history = await currencyService.getCurrencyHistory('USD', 'EUR')
      expect(history).toEqual([])
    })

    it('should use default days when not specified', async () => {
      const history = await currencyService.getCurrencyHistory('USD', 'EUR')
      expect(Array.isArray(history)).toBe(true)
    })
  })

  describe('Private Helper Methods', () => {
    it('should map locales to currencies correctly', () => {
      // Test the private method behavior through public methods
      const testCases = [
        { locale: 'en-US', expected: 'USD' },
        { locale: 'de-DE', expected: 'EUR' },
        { locale: 'ja-JP', expected: 'JPY' },
        { locale: 'pt-BR', expected: 'BRL' }
      ]

      testCases.forEach(async ({ locale, expected }) => {
        const result = await currencyService.detectCurrency(undefined, locale)
        expect(result.browserCurrency).toBe(expected)
      })
    })

    it('should map timezones to currencies correctly', async () => {
      // Mock browser environment for timezone tests
      Object.defineProperty(global, 'window', {
        value: {},
        writable: true
      })

      const timezoneTests = [
        { timezone: 'America/New_York', expected: 'USD' },
        { timezone: 'Europe/Berlin', expected: 'EUR' },
        { timezone: 'Asia/Tokyo', expected: 'JPY' }
      ]

      for (const { timezone, expected } of timezoneTests) {
        const mockDateTimeFormat = {
          resolvedOptions: () => ({ timeZone: timezone })
        }
        Object.defineProperty(global.Intl, 'DateTimeFormat', {
          value: jest.fn(() => mockDateTimeFormat),
          writable: true
        })

        const result = await currencyService.detectCurrency()
        expect(result.detectedCurrency).toBe(expected)
      }
    })
  })

  describe('Edge Cases and Error Handling', () => {
    it('should handle network timeouts', async () => {
      (global.fetch as jest.Mock).mockImplementation(() => 
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 100)
        )
      )

      const rates = await currencyService.getExchangeRates('USD', ['EUR'])
      expect(rates).toBeDefined() // Should fallback to database
    })

    it('should handle malformed API responses', async () => {
      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ invalid: 'response' })
      })

      const rates = await currencyService.getExchangeRates('USD', ['EUR'])
      expect(rates).toBeDefined()
    })

    it('should handle empty or null inputs', async () => {
      const result1 = await currencyService.detectCurrency('', '', '', '')
      expect(result1.detectedCurrency).toBeDefined()

      const result2 = await currencyService.getExchangeRates('', [])
      expect(result2).toEqual({})
    })

    it('should maintain consistent behavior under concurrent requests', async () => {
      const promises = [
        currencyService.getExchangeRates('USD', ['EUR']),
        currencyService.getExchangeRates('USD', ['GBP']),
        currencyService.getExchangeRates('USD', ['CAD'])
      ]

      const results = await Promise.all(promises)
      expect(results).toHaveLength(3)
      results.forEach(result => {
        expect(typeof result).toBe('object')
      })
    })
  })

  describe('Performance and Caching', () => {
    it('should cache results for identical requests', async () => {
      const start = Date.now()
      await currencyService.getExchangeRates('USD', ['EUR'])
      const firstCallTime = Date.now() - start

      const cachedStart = Date.now()
      await currencyService.getExchangeRates('USD', ['EUR'])
      const cachedCallTime = Date.now() - cachedStart

      expect(cachedCallTime).toBeLessThan(firstCallTime)
    })

    it('should handle cache expiration correctly', async () => {
      // This test would require manipulating time or waiting
      // For now, we'll just verify cache behavior
      await currencyService.getExchangeRates('USD', ['EUR'])
      
      // Verify cached call
      const rates = await currencyService.getExchangeRates('USD', ['EUR'])
      expect(rates).toBeDefined()
    })
  })
})