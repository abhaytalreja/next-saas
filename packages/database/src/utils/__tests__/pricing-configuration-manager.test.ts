import { PricingConfigurationManager } from '../pricing-configuration-manager'
import type { PricingConfiguration } from '../../types'

describe('PricingConfigurationManager', () => {
  const mockFixedConfig: PricingConfiguration = {
    id: 'config-1',
    name: 'Fixed Pricing',
    organization_id: 'org-123',
    pricing_model: 'fixed',
    configuration_data: {
      basePrice: 29,
      currency: 'USD',
      billingCycle: 'monthly',
      features: [],
      limits: {}
    },
    is_active: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
  }

  const mockPerSeatConfig: PricingConfiguration = {
    id: 'config-2',
    name: 'Per-Seat Pricing',
    organization_id: 'org-123',
    pricing_model: 'per_seat',
    configuration_data: {
      basePrice: 10,
      pricePerSeat: 15,
      minimumSeats: 2,
      maximumSeats: 100,
      currency: 'USD',
      billingCycle: 'monthly',
      features: [],
      limits: {},
      volumeDiscounts: [
        { threshold: 10, discountPercentage: 10 },
        { threshold: 50, discountPercentage: 20 }
      ]
    },
    is_active: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
  }

  const mockUsageBasedConfig: PricingConfiguration = {
    id: 'config-3',
    name: 'Usage-Based Pricing',
    organization_id: 'org-123',
    pricing_model: 'usage_based',
    configuration_data: {
      basePrice: 0,
      currency: 'USD',
      billingCycle: 'usage',
      features: [],
      limits: {},
      tiers: [
        { from: 0, to: 1000, unitPrice: 0.01, flatFee: 0 },
        { from: 1001, to: 10000, unitPrice: 0.008 },
        { from: 10001, unitPrice: 0.005 }
      ],
      overage: {
        unitPrice: 0.01,
        freeAllowance: 100
      }
    },
    is_active: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
  }

  describe('calculatePrice', () => {
    it('should calculate fixed price correctly', () => {
      const price = PricingConfigurationManager.calculatePrice(mockFixedConfig, 1, {})
      expect(price).toBe(29)
    })

    it('should apply yearly discount for fixed pricing', () => {
      const price = PricingConfigurationManager.calculatePrice(
        mockFixedConfig,
        1,
        {},
        { billingCycle: 'yearly' }
      )
      expect(price).toBe(29 * 12 * 0.9) // 10% annual discount
    })

    it('should calculate per-seat price correctly', () => {
      const price = PricingConfigurationManager.calculatePrice(mockPerSeatConfig, 5, {})
      expect(price).toBe(10 + (15 * 5)) // base + (pricePerSeat * seats)
    })

    it('should enforce minimum seats for per-seat pricing', () => {
      const price = PricingConfigurationManager.calculatePrice(mockPerSeatConfig, 1, {})
      expect(price).toBe(10 + (15 * 2)) // Uses minimum of 2 seats
    })

    it('should apply volume discounts for per-seat pricing', () => {
      const price = PricingConfigurationManager.calculatePrice(mockPerSeatConfig, 15, {})
      const expectedPricePerSeat = 15 * 0.9 // 10% discount for 15 seats (>= 10 threshold)
      expect(price).toBe(10 + (expectedPricePerSeat * 15))
    })

    it('should throw error if exceeding maximum seats', () => {
      expect(() => {
        PricingConfigurationManager.calculatePrice(mockPerSeatConfig, 150, {})
      }).toThrow('Exceeds maximum seats limit of 100')
    })

    it('should calculate usage-based price correctly', () => {
      const usage = { api_calls: 500 }
      const price = PricingConfigurationManager.calculatePrice(mockUsageBasedConfig, 1, usage)
      
      // 500 calls, free allowance of 100, so 400 chargeable calls at 0.01
      expect(price).toBe(0 + (400 * 0.01))
    })

    it('should handle multi-tier usage-based pricing', () => {
      const usage = { api_calls: 5000 }
      const price = PricingConfigurationManager.calculatePrice(mockUsageBasedConfig, 1, usage)
      
      // 5000 calls, free allowance of 100, so 4900 chargeable calls
      // First tier: 0-1000 (1000 calls) at 0.01 = 10
      // Second tier: 1001-10000 (3900 calls) at 0.008 = 31.2
      // Total: 0 (base) + 10 + 31.2 = 41.2
      const expectedPrice = 0 + (1000 * 0.01) + (3900 * 0.008)
      expect(price).toBeCloseTo(expectedPrice, 2)
    })

    it('should throw error for unsupported pricing model', () => {
      const invalidConfig = { ...mockFixedConfig, pricing_model: 'invalid' as any }
      expect(() => {
        PricingConfigurationManager.calculatePrice(invalidConfig, 1, {})
      }).toThrow('Unsupported pricing model: invalid')
    })
  })

  describe('applyDiscounts', () => {
    const discountRules = [
      {
        id: 'annual-discount',
        name: 'Annual Billing Discount',
        type: 'percentage' as const,
        value: 20,
        conditions: { annual_billing: true },
        stackable: false,
        validFrom: new Date('2024-01-01'),
        validUntil: new Date('2025-12-31') // Extended to future
      },
      {
        id: 'new-customer',
        name: 'New Customer Discount',
        type: 'fixed' as const,
        value: 50,
        conditions: { new_customer: true },
        stackable: true
        // No date restrictions
      }
    ]

    const context = {
      organizationId: 'org-123',
      billingCycle: 'yearly' as const,
      customerType: 'new' as const,
      seats: 5
    }

    it('should apply percentage discount correctly', () => {
      const basePrice = 100
      const finalPrice = PricingConfigurationManager.applyDiscounts(basePrice, [discountRules[0]], context)
      expect(finalPrice).toBe(80) // 20% off 100
    })

    it('should apply fixed discount correctly', () => {
      const basePrice = 100
      const finalPrice = PricingConfigurationManager.applyDiscounts(basePrice, [discountRules[1]], context)
      expect(finalPrice).toBe(50) // 50 fixed discount
    })

    it('should not apply discount if conditions not met', () => {
      const basePrice = 100
      const nonAnnualContext = { ...context, billingCycle: 'monthly' as const }
      const finalPrice = PricingConfigurationManager.applyDiscounts(basePrice, [discountRules[0]], nonAnnualContext)
      expect(finalPrice).toBe(100) // No discount applied
    })

    it('should handle stackable discounts', () => {
      const basePrice = 100
      const stackableRules = discountRules.map(rule => ({ ...rule, stackable: true }))
      const finalPrice = PricingConfigurationManager.applyDiscounts(basePrice, stackableRules, context)
      
      // Discounts are sorted by value (percentage first, then highest first)
      // First discount: 20% off 100 = 80
      // Second discount: 50 fixed off 80 = 30
      expect(finalPrice).toBe(30)
    })

    it('should not allow negative prices', () => {
      const basePrice = 30
      const highDiscountRule = {
        ...discountRules[1],
        value: 100 // Discount higher than base price
      }
      const finalPrice = PricingConfigurationManager.applyDiscounts(basePrice, [highDiscountRule], context)
      expect(finalPrice).toBe(0) // Should not go negative
    })
  })

  describe('getPricingBreakdown', () => {
    it('should provide detailed pricing breakdown', () => {
      const context = {
        organizationId: 'org-123',
        seats: 5,
        usage: {},
        billingCycle: 'monthly' as const
      }

      const breakdown = PricingConfigurationManager.getPricingBreakdown(mockPerSeatConfig, context)

      expect(breakdown).toHaveProperty('basePrice')
      expect(breakdown).toHaveProperty('subtotal')
      expect(breakdown).toHaveProperty('total')
      expect(breakdown).toHaveProperty('currency', 'USD')
      expect(breakdown).toHaveProperty('billingCycle', 'monthly')
      expect(breakdown.total).toBeGreaterThan(0)
    })
  })

  describe('validateConfiguration', () => {
    it('should validate valid configuration', () => {
      const result = PricingConfigurationManager.validateConfiguration(mockFixedConfig)
      expect(result.isValid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })

    it('should detect missing required fields', () => {
      const invalidConfig = { ...mockFixedConfig, pricing_model: undefined as any }
      const result = PricingConfigurationManager.validateConfiguration(invalidConfig)
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Pricing model is required')
    })

    it('should validate per-seat specific fields', () => {
      const invalidPerSeatConfig = {
        ...mockPerSeatConfig,
        configuration_data: {
          ...mockPerSeatConfig.configuration_data,
          pricePerSeat: -5
        }
      }
      const result = PricingConfigurationManager.validateConfiguration(invalidPerSeatConfig)
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Price per seat must be greater than 0')
    })

    it('should validate usage-based specific fields', () => {
      const invalidUsageConfig = {
        ...mockUsageBasedConfig,
        configuration_data: {
          ...mockUsageBasedConfig.configuration_data,
          tiers: []
        }
      }
      const result = PricingConfigurationManager.validateConfiguration(invalidUsageConfig)
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Usage-based pricing requires at least one tier')
    })

    it('should detect negative base price', () => {
      const invalidConfig = {
        ...mockFixedConfig,
        configuration_data: {
          ...mockFixedConfig.configuration_data,
          basePrice: -10
        }
      }
      const result = PricingConfigurationManager.validateConfiguration(invalidConfig)
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Base price cannot be negative')
    })

    it('should provide warnings for potential issues', () => {
      const configWithoutBasePrice = {
        ...mockFixedConfig,
        configuration_data: {
          ...mockFixedConfig.configuration_data,
          basePrice: undefined
        }
      }
      const result = PricingConfigurationManager.validateConfiguration(configWithoutBasePrice)
      expect(result.warnings).toContain('Fixed pricing without base price may result in zero cost')
    })
  })

  describe('createDefaultConfiguration', () => {
    it('should create default fixed pricing configuration', () => {
      const config = PricingConfigurationManager.createDefaultConfiguration('fixed', 'org-123')
      
      expect(config.pricing_model).toBe('fixed')
      expect(config.organization_id).toBe('org-123')
      expect(config.name).toBe('Fixed Pricing')
      expect(config.is_active).toBe(true)
      expect(config.configuration_data).toHaveProperty('basePrice', 29)
    })

    it('should create default per-seat pricing configuration', () => {
      const config = PricingConfigurationManager.createDefaultConfiguration('per_seat', 'org-123')
      
      expect(config.pricing_model).toBe('per_seat')
      expect(config.name).toBe('Per-Seat Pricing')
      expect(config.configuration_data).toHaveProperty('pricePerSeat', 10)
      expect(config.configuration_data).toHaveProperty('minimumSeats', 1)
      expect(config.configuration_data?.volumeDiscounts).toHaveLength(2)
    })

    it('should create default usage-based pricing configuration', () => {
      const config = PricingConfigurationManager.createDefaultConfiguration('usage_based', 'org-123')
      
      expect(config.pricing_model).toBe('usage_based')
      expect(config.name).toBe('Usage-Based Pricing')
      expect(config.configuration_data).toHaveProperty('tiers')
      expect(config.configuration_data?.tiers).toHaveLength(3)
      expect(config.configuration_data).toHaveProperty('overage')
    })

    it('should return base configuration for unsupported models', () => {
      const config = PricingConfigurationManager.createDefaultConfiguration('tiered', 'org-123')
      
      expect(config.pricing_model).toBe('tiered')
      expect(config.organization_id).toBe('org-123')
      expect(config.is_active).toBe(true)
      // Should not have configuration_data for unsupported model
      expect(config.configuration_data).toBeUndefined()
    })
  })
})