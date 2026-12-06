import { NextRequest } from 'next/server'
import { POST, GET } from '../pricing/route'

// Mock the currency service
const mockGetPricingLocalization = jest.fn()
jest.mock('@nextsaas/billing', () => ({
  CurrencyService: jest.fn().mockImplementation(() => ({
    getPricingLocalization: mockGetPricingLocalization
  }))
}))

// Mock headers
jest.mock('next/headers', () => ({
  headers: () => ({
    get: (key: string) => {
      const mockHeaders: Record<string, string> = {
        'accept-language': 'en-US,en;q=0.9,de;q=0.8',
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        'x-forwarded-for': '192.168.1.1',
        'x-real-ip': '192.168.1.1'
      }
      return mockHeaders[key] || null
    }
  })
}))

describe('/api/currency/pricing', () => {
  const mockLocalizationResult = {
    primary: {
      currencyCode: 'EUR',
      originalPrice: 100,
      convertedPrice: 85,
      adjustedPrice: 85,
      finalPrice: 85,
      currency: 'EUR',
      exchangeRate: 0.85,
      adjustments: [
        {
          type: 'purchasing_power',
          multiplier: 0.85,
          reason: 'Exchange rate conversion'
        }
      ],
      formattedPrice: '€85.00',
      savings: null,
      taxInfo: null
    },
    alternatives: [
      {
        currencyCode: 'GBP',
        originalPrice: 100,
        convertedPrice: 73,
        adjustedPrice: 73,
        finalPrice: 73,
        currency: 'GBP',
        exchangeRate: 0.73,
        adjustments: [],
        formattedPrice: '£73.00',
        savings: { amount: 27, percentage: 27, formattedAmount: '$27.00' },
        taxInfo: null
      }
    ],
    detectionInfo: {
      detectedCurrency: 'EUR',
      confidence: 80,
      detectionMethods: ['browser_language'],
      fallbackCurrency: 'USD',
      countryCode: 'DE'
    },
    rateSourceInfo: {
      provider: 'api',
      lastUpdated: '2024-01-01T00:00:00Z',
      isRealTime: true
    },
    recommendations: {
      recommendedCurrency: 'GBP',
      reason: 'Save $27.00 by switching to GBP',
      savings: 27
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    mockGetPricingLocalization.mockResolvedValue(mockLocalizationResult)
  })

  describe('POST /api/currency/pricing', () => {
    it('should return pricing localization for valid request', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        includeAlternatives: true
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody),
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.primary).toBeDefined()
      expect(data.primary.currencyCode).toBe('EUR')
      expect(data.alternatives).toHaveLength(1)
      expect(data.detectionInfo).toBeDefined()
      expect(data.recommendations).toBeDefined()
      expect(data.timestamp).toBeDefined()

      expect(mockGetPricingLocalization).toHaveBeenCalledWith({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        countryCode: undefined,
        customerContext: undefined,
        includeAlternatives: true,
        forceRefreshRates: false
      })
    })

    it('should handle request with customer context', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        customerContext: {
          customerType: 'business',
          planType: 'enterprise',
          orderValue: 1000
        }
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          customerContext: {
            customerType: 'business',
            planType: 'enterprise',
            orderValue: 1000
          }
        })
      )
    })

    it('should handle request with country code', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100,
        countryCode: 'DE'
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          countryCode: 'DE'
        })
      )
    })

    it('should return 400 for missing organizationId', async () => {
      const requestBody = {
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required fields')
    })

    it('should return 400 for missing basePrice', async () => {
      const requestBody = {
        organizationId: 'org-123'
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required fields')
    })

    it('should handle service errors gracefully', async () => {
      mockGetPricingLocalization.mockRejectedValue(new Error('Service unavailable'))

      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to get pricing localization')
    })

    it('should convert string basePrice to number', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: '150.50'
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          basePrice: 150.50
        })
      )
    })

    it('should use default values for optional parameters', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: undefined,
        countryCode: undefined,
        customerContext: undefined,
        includeAlternatives: false,
        forceRefreshRates: false
      })
    })
  })

  describe('GET /api/currency/pricing', () => {
    it('should return pricing localization via GET', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')
      url.searchParams.set('basePrice', '100')
      url.searchParams.set('baseCurrency', 'USD')
      url.searchParams.set('targetCurrency', 'EUR')
      url.searchParams.set('includeAlternatives', 'true')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.primary).toBeDefined()
      expect(data.alternatives).toBeDefined()

      expect(mockGetPricingLocalization).toHaveBeenCalledWith({
        organizationId: 'org-123',
        basePrice: 100,
        baseCurrency: 'USD',
        targetCurrency: 'EUR',
        countryCode: undefined,
        includeAlternatives: true
      })
    })

    it('should handle GET request with country code', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')
      url.searchParams.set('basePrice', '100')
      url.searchParams.set('countryCode', 'DE')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          countryCode: 'DE'
        })
      )
    })

    it('should return 400 for missing organizationId in GET', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('basePrice', '100')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required query parameters')
    })

    it('should return 400 for missing basePrice in GET', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(400)
      expect(data.error).toContain('Missing required query parameters')
    })

    it('should use default baseCurrency when not provided', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')
      url.searchParams.set('basePrice', '100')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          baseCurrency: 'USD'
        })
      )
    })

    it('should parse boolean includeAlternatives correctly', async () => {
      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')
      url.searchParams.set('basePrice', '100')
      url.searchParams.set('includeAlternatives', 'false')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          includeAlternatives: false
        })
      )
    })

    it('should handle service errors in GET', async () => {
      mockGetPricingLocalization.mockRejectedValue(new Error('Database connection failed'))

      const url = new URL('http://localhost:3000/api/currency/pricing')
      url.searchParams.set('organizationId', 'org-123')
      url.searchParams.set('basePrice', '100')

      const request = new NextRequest(url.toString(), {
        method: 'GET'
      })

      const response = await GET(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to get pricing localization')
    })
  })

  describe('Response Format Validation', () => {
    it('should return properly formatted response', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100,
        includeAlternatives: true
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data).toHaveProperty('primary')
      expect(data).toHaveProperty('alternatives')
      expect(data).toHaveProperty('detectionInfo')
      expect(data).toHaveProperty('rateSourceInfo')
      expect(data).toHaveProperty('recommendations')
      expect(data).toHaveProperty('timestamp')

      // Validate primary structure
      expect(data.primary).toHaveProperty('currencyCode')
      expect(data.primary).toHaveProperty('originalPrice')
      expect(data.primary).toHaveProperty('finalPrice')
      expect(data.primary).toHaveProperty('formattedPrice')

      // Validate alternatives structure
      expect(Array.isArray(data.alternatives)).toBe(true)
      if (data.alternatives.length > 0) {
        expect(data.alternatives[0]).toHaveProperty('currencyCode')
        expect(data.alternatives[0]).toHaveProperty('formattedPrice')
      }

      // Validate detection info
      expect(data.detectionInfo).toHaveProperty('detectedCurrency')
      expect(data.detectionInfo).toHaveProperty('confidence')
      expect(data.detectionInfo).toHaveProperty('detectionMethods')

      // Validate timestamp format
      expect(new Date(data.timestamp).toISOString()).toBe(data.timestamp)
    })

    it('should handle null alternatives properly', async () => {
      const resultWithoutAlternatives = {
        ...mockLocalizationResult,
        alternatives: undefined
      }
      mockGetPricingLocalization.mockResolvedValue(resultWithoutAlternatives)

      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.alternatives).toBeUndefined()
    })
  })

  describe('Edge Cases', () => {
    it('should handle zero base price', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 0,
        baseCurrency: 'USD'
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          basePrice: 0
        })
      )
    })

    it('should handle very large base price', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 999999.99
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)

      expect(mockGetPricingLocalization).toHaveBeenCalledWith(
        expect.objectContaining({
          basePrice: 999999.99
        })
      )
    })

    it('should handle malformed JSON gracefully', async () => {
      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: 'invalid json{',
        headers: {
          'Content-Type': 'application/json'
        }
      })

      const response = await POST(request)
      expect(response.status).toBe(500)
    })

    it('should handle missing headers gracefully', async () => {
      // Override the headers mock to return null for all values
      jest.doMock('next/headers', () => ({
        headers: () => ({
          get: () => null
        })
      }))

      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      expect(response.status).toBe(200)
    })
  })

  describe('Performance and Concurrency', () => {
    it('should handle concurrent requests', async () => {
      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const requests = Array(5).fill(null).map(() => 
        new NextRequest('http://localhost:3000/api/currency/pricing', {
          method: 'POST',
          body: JSON.stringify(requestBody)
        })
      )

      const responses = await Promise.all(requests.map(req => POST(req)))
      
      expect(responses.every(res => res.status === 200)).toBe(true)
      expect(mockGetPricingLocalization).toHaveBeenCalledTimes(5)
    })

    it('should handle timeout scenarios', async () => {
      mockGetPricingLocalization.mockImplementation(() => 
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 100)
        )
      )

      const requestBody = {
        organizationId: 'org-123',
        basePrice: 100
      }

      const request = new NextRequest('http://localhost:3000/api/currency/pricing', {
        method: 'POST',
        body: JSON.stringify(requestBody)
      })

      const response = await POST(request)
      const data = await response.json()

      expect(response.status).toBe(500)
      expect(data.error).toBe('Failed to get pricing localization')
    })
  })
})