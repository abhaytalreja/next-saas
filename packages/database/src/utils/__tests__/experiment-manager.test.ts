import { PricingExperimentManager } from '../experiment-manager'
import type { PricingExperiment, ExperimentContext, ExperimentVariant } from '../../types'

describe('PricingExperimentManager', () => {
  const mockExperiment: PricingExperiment = {
    id: 'exp-123',
    name: 'Price Point Test',
    description: 'Testing different price points',
    status: 'active',
    start_date: '2025-01-01',
    end_date: '2025-12-31',
    organization_id: 'org-123',
    hypothesis: 'Lower price will increase conversions',
    success_metric: 'conversion_rate',
    confidence_level: 95,
    target_sample_size: 1000,
    variants: [
      {
        id: 'variant-control',
        name: 'Control',
        allocation_percentage: 50,
        config: { price: 100 }
      },
      {
        id: 'variant-test',
        name: 'Test Price',
        allocation_percentage: 50,
        config: { price: 80 }
      }
    ],
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
  }

  const mockContext: ExperimentContext = {
    sessionId: 'session-123',
    userId: 'user-123',
    organizationId: 'org-123',
    planId: 'plan-basic',
    userAgent: 'Mozilla/5.0',
    ipAddress: '192.168.1.1',
    countryCode: 'US'
  }

  describe('selectVariant', () => {
    it('should consistently assign same variant for same session', () => {
      const variant1 = PricingExperimentManager.selectVariant(mockExperiment, 'session-123')
      const variant2 = PricingExperimentManager.selectVariant(mockExperiment, 'session-123')
      
      expect(variant1).toEqual(variant2)
      expect(variant1).toBeDefined()
    })

    it('should distribute variants according to allocation percentage', () => {
      const assignments = new Map<string, number>()
      const totalTests = 10000
      
      for (let i = 0; i < totalTests; i++) {
        const variant = PricingExperimentManager.selectVariant(mockExperiment, `session-${i}`)
        if (variant) {
          assignments.set(variant.id, (assignments.get(variant.id) || 0) + 1)
        }
      }
      
      const controlCount = assignments.get('variant-control') || 0
      const testCount = assignments.get('variant-test') || 0
      const controlPercentage = (controlCount / totalTests) * 100
      const testPercentage = (testCount / totalTests) * 100
      
      // Allow 5% variance in distribution
      expect(controlPercentage).toBeGreaterThan(45)
      expect(controlPercentage).toBeLessThan(55)
      expect(testPercentage).toBeGreaterThan(45)
      expect(testPercentage).toBeLessThan(55)
    })

    it('should prefer userId over sessionId for consistency', () => {
      const variantWithUser = PricingExperimentManager.selectVariant(mockExperiment, 'session-123', 'user-456')
      const variantWithSameUser = PricingExperimentManager.selectVariant(mockExperiment, 'session-different', 'user-456')
      
      expect(variantWithUser).toEqual(variantWithSameUser)
    })

    it('should return null for inactive experiments', () => {
      const inactiveExperiment = { ...mockExperiment, status: 'paused' as const }
      const variant = PricingExperimentManager.selectVariant(inactiveExperiment, 'session-123')
      
      expect(variant).toBeNull()
    })

    it('should handle single variant experiments', () => {
      const singleVariantExperiment = {
        ...mockExperiment,
        variants: [{ id: 'only-variant', name: 'Only', allocation_percentage: 100, config: {} }]
      }
      
      const variant = PricingExperimentManager.selectVariant(singleVariantExperiment, 'session-123')
      
      expect(variant?.id).toBe('only-variant')
    })

    it('should handle zero allocation variants', () => {
      const zeroAllocationExperiment = {
        ...mockExperiment,
        variants: [
          { id: 'variant-1', name: 'V1', allocation_percentage: 0, config: {} },
          { id: 'variant-2', name: 'V2', allocation_percentage: 100, config: {} }
        ]
      }
      
      const assignments = new Set()
      for (let i = 0; i < 100; i++) {
        const variant = PricingExperimentManager.selectVariant(zeroAllocationExperiment, `session-${i}`)
        if (variant) assignments.add(variant.id)
      }
      
      expect(assignments.has('variant-1')).toBe(false)
      expect(assignments.has('variant-2')).toBe(true)
    })
  })

  describe('isEligible', () => {
    it('should return true for eligible users', () => {
      const eligible = PricingExperimentManager.isEligible(mockExperiment, mockContext)
      expect(eligible).toBe(true)
    })

    it('should return false for inactive experiments', () => {
      const inactiveExperiment = { ...mockExperiment, status: 'paused' as const }
      const eligible = PricingExperimentManager.isEligible(inactiveExperiment, mockContext)
      expect(eligible).toBe(false)
    })

    it('should return false for experiments before start date', () => {
      const futureExperiment = { 
        ...mockExperiment, 
        start_date: '2026-01-01' 
      }
      const eligible = PricingExperimentManager.isEligible(futureExperiment, mockContext)
      expect(eligible).toBe(false)
    })

    it('should return false for experiments after end date', () => {
      const pastExperiment = { 
        ...mockExperiment, 
        end_date: '2023-01-01' 
      }
      const eligible = PricingExperimentManager.isEligible(pastExperiment, mockContext)
      expect(eligible).toBe(false)
    })

    it('should handle experiments with targeting rules', () => {
      const targetedExperiment = {
        ...mockExperiment,
        targeting_rules: {
          countries: ['US', 'CA'],
          user_types: ['premium']
        }
      }
      
      // Should be eligible for US users
      const usContext = { ...mockContext, countryCode: 'US' }
      expect(PricingExperimentManager.isEligible(targetedExperiment, usContext)).toBe(true)
      
      // Should not be eligible for other countries
      const ukContext = { ...mockContext, countryCode: 'UK' }
      expect(PricingExperimentManager.isEligible(targetedExperiment, ukContext)).toBe(false)
    })

    it('should validate required context fields', () => {
      const invalidContext = { ...mockContext, organizationId: '' }
      const eligible = PricingExperimentManager.isEligible(mockExperiment, invalidContext)
      expect(eligible).toBe(false)
    })
  })

  describe('calculateStatisticalSignificance', () => {
    const mockResults = {
      control: { conversions: 45, impressions: 1000 },
      test: { conversions: 60, impressions: 1000 }
    }

    it('should calculate statistical significance correctly', () => {
      const result = PricingExperimentManager.calculateStatisticalSignificance(
        mockResults.control,
        mockResults.test,
        95
      )
      
      expect(result).toHaveProperty('pValue')
      expect(result).toHaveProperty('isSignificant')
      expect(result).toHaveProperty('confidenceInterval')
      expect(result).toHaveProperty('effect')
      
      expect(typeof result.pValue).toBe('number')
      expect(typeof result.isSignificant).toBe('boolean')
      expect(result.pValue).toBeGreaterThan(0)
      expect(result.pValue).toBeLessThan(1)
    })

    it('should detect significant differences', () => {
      const highConversionResults = {
        control: { conversions: 100, impressions: 1000 },
        test: { conversions: 200, impressions: 1000 }
      }
      
      const result = PricingExperimentManager.calculateStatisticalSignificance(
        highConversionResults.control,
        highConversionResults.test,
        95
      )
      
      expect(result.isSignificant).toBe(true)
      expect(result.pValue).toBeLessThan(0.05)
    })

    it('should handle edge cases with zero conversions', () => {
      const zeroResults = {
        control: { conversions: 0, impressions: 1000 },
        test: { conversions: 0, impressions: 1000 }
      }
      
      const result = PricingExperimentManager.calculateStatisticalSignificance(
        zeroResults.control,
        zeroResults.test,
        95
      )
      
      expect(result.pValue).toBe(1)
      expect(result.isSignificant).toBe(false)
    })

    it('should calculate effect size correctly', () => {
      const result = PricingExperimentManager.calculateStatisticalSignificance(
        mockResults.control,
        mockResults.test,
        95
      )
      
      const controlRate = mockResults.control.conversions / mockResults.control.impressions
      const testRate = mockResults.test.conversions / mockResults.test.impressions
      const expectedEffect = (testRate - controlRate) / controlRate
      
      expect(result.effect).toBeCloseTo(expectedEffect, 3)
    })

    it('should handle different confidence levels', () => {
      const result90 = PricingExperimentManager.calculateStatisticalSignificance(
        mockResults.control,
        mockResults.test,
        90
      )
      
      const result99 = PricingExperimentManager.calculateStatisticalSignificance(
        mockResults.control,
        mockResults.test,
        99
      )
      
      // Higher confidence level should be more stringent
      expect(result90.confidenceInterval.lower).toBeGreaterThan(result99.confidenceInterval.lower)
      expect(result90.confidenceInterval.upper).toBeLessThan(result99.confidenceInterval.upper)
    })
  })

  describe('generateHash', () => {
    it('should generate consistent hashes', () => {
      const hash1 = PricingExperimentManager.generateHash('test-input')
      const hash2 = PricingExperimentManager.generateHash('test-input')
      
      expect(hash1).toBe(hash2)
      expect(typeof hash1).toBe('string')
      expect(hash1.length).toBeGreaterThan(0)
    })

    it('should generate different hashes for different inputs', () => {
      const hash1 = PricingExperimentManager.generateHash('input-1')
      const hash2 = PricingExperimentManager.generateHash('input-2')
      
      expect(hash1).not.toBe(hash2)
    })

    it('should handle special characters and unicode', () => {
      const specialInput = 'test-äöü-🎉-input'
      const hash = PricingExperimentManager.generateHash(specialInput)
      
      expect(typeof hash).toBe('string')
      expect(hash.length).toBeGreaterThan(0)
    })

    it('should handle empty and null inputs', () => {
      const emptyHash = PricingExperimentManager.generateHash('')
      const nullHash = PricingExperimentManager.generateHash(null as any)
      
      expect(typeof emptyHash).toBe('string')
      expect(typeof nullHash).toBe('string')
      expect(emptyHash).not.toBe(nullHash)
    })
  })

  describe('Edge Cases and Error Handling', () => {
    it('should handle malformed experiment data', () => {
      const malformedExperiment = {
        ...mockExperiment,
        variants: [] // No variants
      }
      
      const variant = PricingExperimentManager.selectVariant(malformedExperiment, 'session-123')
      expect(variant).toBeNull()
    })

    it('should handle allocation percentages that don\'t sum to 100', () => {
      const unevenExperiment = {
        ...mockExperiment,
        variants: [
          { id: 'v1', name: 'V1', allocation_percentage: 30, config: {} },
          { id: 'v2', name: 'V2', allocation_percentage: 30, config: {} }
        ]
      }
      
      // Should still work, just with adjusted probabilities
      const variant = PricingExperimentManager.selectVariant(unevenExperiment, 'session-123')
      expect(variant).toBeDefined()
      expect(['v1', 'v2']).toContain(variant?.id)
    })

    it('should handle very large session IDs', () => {
      const largeSessionId = 'x'.repeat(1000)
      const variant = PricingExperimentManager.selectVariant(mockExperiment, largeSessionId)
      
      expect(variant).toBeDefined()
      expect(['variant-control', 'variant-test']).toContain(variant?.id)
    })

    it('should be deterministic across multiple calls', () => {
      const sessionId = 'deterministic-test'
      const results = new Set()
      
      for (let i = 0; i < 100; i++) {
        const variant = PricingExperimentManager.selectVariant(mockExperiment, sessionId)
        results.add(variant?.id)
      }
      
      expect(results.size).toBe(1) // Should always return the same variant
    })
  })

  describe('Performance Tests', () => {
    it('should handle large numbers of variant assignments efficiently', () => {
      const start = performance.now()
      
      for (let i = 0; i < 10000; i++) {
        PricingExperimentManager.selectVariant(mockExperiment, `session-${i}`)
      }
      
      const duration = performance.now() - start
      expect(duration).toBeLessThan(1000) // Should complete in less than 1 second
    })

    it('should handle experiments with many variants', () => {
      const manyVariantsExperiment = {
        ...mockExperiment,
        variants: Array.from({ length: 20 }, (_, i) => ({
          id: `variant-${i}`,
          name: `Variant ${i}`,
          allocation_percentage: 5,
          config: { price: 100 + i * 5 }
        }))
      }
      
      const variant = PricingExperimentManager.selectVariant(manyVariantsExperiment, 'session-123')
      expect(variant).toBeDefined()
      expect(variant?.id).toMatch(/^variant-\d+$/)
    })
  })
})