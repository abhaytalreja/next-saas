import { PricingAnalyticsManager } from '../analytics-manager'
import type { PricingAnalytics, ConversionFunnelStep, CohortRetentionResult } from '../../types'

describe('PricingAnalyticsManager', () => {
  const mockAnalytics: PricingAnalytics[] = [
    {
      id: '1',
      organization_id: 'org-123',
      session_id: 'session-1',
      user_id: 'user-1',
      event_type: 'view',
      page_type: 'pricing',
      plan_id: 'plan-basic',
      timestamp: '2024-01-01T10:00:00Z',
      experiment_id: 'exp-1',
      variant_id: 'variant-test',
      conversion_value: 0,
      currency: 'USD',
      created_at: '2024-01-01T10:00:00Z'
    },
    {
      id: '2',
      organization_id: 'org-123',
      session_id: 'session-1',
      user_id: 'user-1',
      event_type: 'click',
      page_type: 'pricing',
      plan_id: 'plan-basic',
      timestamp: '2024-01-01T10:05:00Z',
      experiment_id: 'exp-1',
      variant_id: 'variant-test',
      conversion_value: 0,
      currency: 'USD',
      created_at: '2024-01-01T10:05:00Z'
    },
    {
      id: '3',
      organization_id: 'org-123',
      session_id: 'session-1',
      user_id: 'user-1',
      event_type: 'conversion',
      page_type: 'checkout',
      plan_id: 'plan-basic',
      timestamp: '2024-01-01T10:10:00Z',
      experiment_id: 'exp-1',
      variant_id: 'variant-test',
      conversion_value: 99.99,
      currency: 'USD',
      created_at: '2024-01-01T10:10:00Z'
    }
  ]

  describe('calculateConversionRate', () => {
    it('should calculate conversion rate correctly', () => {
      const analytics = [
        ...mockAnalytics,
        {
          id: '4',
          organization_id: 'org-123',
          session_id: 'session-2',
          user_id: 'user-2',
          event_type: 'view',
          page_type: 'pricing',
          plan_id: 'plan-basic',
          timestamp: '2024-01-01T11:00:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T11:00:00Z'
        }
      ]

      const result = PricingAnalyticsManager.calculateConversionRate(analytics, 'view', 'conversion')
      
      expect(result.viewCount).toBe(2) // 2 view events
      expect(result.conversionCount).toBe(1) // 1 conversion event
      expect(result.conversionRate).toBeCloseTo(0.5, 2) // 50% conversion rate
    })

    it('should handle zero views', () => {
      const noViewAnalytics = mockAnalytics.filter(a => a.event_type !== 'view')
      
      const result = PricingAnalyticsManager.calculateConversionRate(noViewAnalytics, 'view', 'conversion')
      
      expect(result.viewCount).toBe(0)
      expect(result.conversionCount).toBe(1)
      expect(result.conversionRate).toBe(0)
    })

    it('should handle zero conversions', () => {
      const noConversionAnalytics = mockAnalytics.filter(a => a.event_type !== 'conversion')
      
      const result = PricingAnalyticsManager.calculateConversionRate(noConversionAnalytics, 'view', 'conversion')
      
      expect(result.viewCount).toBe(1)
      expect(result.conversionCount).toBe(0)
      expect(result.conversionRate).toBe(0)
    })

    it('should filter by plan when specified', () => {
      const multiPlanAnalytics = [
        ...mockAnalytics,
        {
          id: '4',
          organization_id: 'org-123',
          session_id: 'session-2',
          user_id: 'user-2',
          event_type: 'view',
          page_type: 'pricing',
          plan_id: 'plan-premium',
          timestamp: '2024-01-01T11:00:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T11:00:00Z'
        }
      ]

      const basicResult = PricingAnalyticsManager.calculateConversionRate(
        multiPlanAnalytics, 
        'view', 
        'conversion', 
        'plan-basic'
      )
      
      expect(basicResult.viewCount).toBe(1) // Only plan-basic views
      expect(basicResult.conversionCount).toBe(1) // Only plan-basic conversions
    })
  })

  describe('calculateConversionFunnel', () => {
    const funnelSteps: ConversionFunnelStep[] = [
      { name: 'Page View', eventType: 'view', pageType: 'pricing' },
      { name: 'Button Click', eventType: 'click', pageType: 'pricing' },
      { name: 'Conversion', eventType: 'conversion', pageType: 'checkout' }
    ]

    it('should calculate funnel steps correctly', () => {
      const result = PricingAnalyticsManager.calculateConversionFunnel(mockAnalytics, funnelSteps)
      
      expect(result).toHaveLength(3)
      expect(result[0].name).toBe('Page View')
      expect(result[0].count).toBe(1)
      expect(result[0].percentage).toBe(100) // First step is always 100%
      
      expect(result[1].name).toBe('Button Click')
      expect(result[1].count).toBe(1)
      expect(result[1].percentage).toBe(100) // 1/1 = 100%
      
      expect(result[2].name).toBe('Conversion')
      expect(result[2].count).toBe(1)
      expect(result[2].percentage).toBe(100) // 1/1 = 100%
    })

    it('should handle incomplete funnels', () => {
      const incompleteAnalytics = mockAnalytics.filter(a => a.event_type !== 'conversion')
      
      const result = PricingAnalyticsManager.calculateConversionFunnel(incompleteAnalytics, funnelSteps)
      
      expect(result[0].count).toBe(1) // View
      expect(result[1].count).toBe(1) // Click
      expect(result[2].count).toBe(0) // No conversion
      expect(result[2].percentage).toBe(0)
    })

    it('should calculate drop-off rates correctly', () => {
      const expandedAnalytics = [
        ...mockAnalytics,
        // Add another session that drops off at click
        {
          id: '4',
          organization_id: 'org-123',
          session_id: 'session-2',
          user_id: 'user-2',
          event_type: 'view',
          page_type: 'pricing',
          plan_id: 'plan-basic',
          timestamp: '2024-01-01T11:00:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T11:00:00Z'
        }
        // No click or conversion for session-2
      ]

      const result = PricingAnalyticsManager.calculateConversionFunnel(expandedAnalytics, funnelSteps)
      
      expect(result[0].count).toBe(2) // 2 views
      expect(result[1].count).toBe(1) // 1 click
      expect(result[1].percentage).toBe(50) // 1/2 = 50%
      expect(result[2].count).toBe(1) // 1 conversion
      expect(result[2].percentage).toBe(50) // 1/2 = 50% of original views
    })

    it('should handle empty funnel steps', () => {
      const result = PricingAnalyticsManager.calculateConversionFunnel(mockAnalytics, [])
      expect(result).toHaveLength(0)
    })

    it('should track sessions through funnel correctly', () => {
      const multiSessionAnalytics = [
        ...mockAnalytics,
        // Session 2: View only
        {
          id: '4',
          organization_id: 'org-123',
          session_id: 'session-2',
          user_id: 'user-2',
          event_type: 'view',
          page_type: 'pricing',
          plan_id: 'plan-basic',
          timestamp: '2024-01-01T11:00:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T11:00:00Z'
        },
        // Session 3: View and Click only
        {
          id: '5',
          organization_id: 'org-123',
          session_id: 'session-3',
          user_id: 'user-3',
          event_type: 'view',
          page_type: 'pricing',
          plan_id: 'plan-basic',
          timestamp: '2024-01-01T12:00:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T12:00:00Z'
        },
        {
          id: '6',
          organization_id: 'org-123',
          session_id: 'session-3',
          user_id: 'user-3',
          event_type: 'click',
          page_type: 'pricing',
          plan_id: 'plan-basic',
          timestamp: '2024-01-01T12:05:00Z',
          conversion_value: 0,
          currency: 'USD',
          created_at: '2024-01-01T12:05:00Z'
        }
      ]

      const result = PricingAnalyticsManager.calculateConversionFunnel(multiSessionAnalytics, funnelSteps)
      
      expect(result[0].count).toBe(3) // 3 unique sessions with views
      expect(result[1].count).toBe(2) // 2 sessions with clicks
      expect(result[1].percentage).toBeCloseTo(66.67, 1) // 2/3 ≈ 66.67%
      expect(result[2].count).toBe(1) // 1 session with conversion
      expect(result[2].percentage).toBeCloseTo(33.33, 1) // 1/3 ≈ 33.33%
    })
  })

  describe('calculateCohortRetention', () => {
    const cohortAnalytics: PricingAnalytics[] = [
      // User 1: Converted on Day 0, returned Day 1 and 7
      {
        id: '1',
        organization_id: 'org-123',
        session_id: 'session-1',
        user_id: 'user-1',
        event_type: 'conversion',
        page_type: 'checkout',
        plan_id: 'plan-basic',
        timestamp: '2024-01-01T00:00:00Z',
        conversion_value: 99.99,
        currency: 'USD',
        created_at: '2024-01-01T00:00:00Z'
      },
      {
        id: '2',
        organization_id: 'org-123',
        session_id: 'session-1b',
        user_id: 'user-1',
        event_type: 'view',
        page_type: 'dashboard',
        plan_id: 'plan-basic',
        timestamp: '2024-01-02T00:00:00Z',
        conversion_value: 0,
        currency: 'USD',
        created_at: '2024-01-02T00:00:00Z'
      },
      {
        id: '3',
        organization_id: 'org-123',
        session_id: 'session-1c',
        user_id: 'user-1',
        event_type: 'view',
        page_type: 'dashboard',
        plan_id: 'plan-basic',
        timestamp: '2024-01-08T00:00:00Z',
        conversion_value: 0,
        currency: 'USD',
        created_at: '2024-01-08T00:00:00Z'
      },
      // User 2: Converted on Day 0, returned Day 1 only
      {
        id: '4',
        organization_id: 'org-123',
        session_id: 'session-2',
        user_id: 'user-2',
        event_type: 'conversion',
        page_type: 'checkout',
        plan_id: 'plan-basic',
        timestamp: '2024-01-01T00:00:00Z',
        conversion_value: 199.99,
        currency: 'USD',
        created_at: '2024-01-01T00:00:00Z'
      },
      {
        id: '5',
        organization_id: 'org-123',
        session_id: 'session-2b',
        user_id: 'user-2',
        event_type: 'view',
        page_type: 'dashboard',
        plan_id: 'plan-basic',
        timestamp: '2024-01-02T00:00:00Z',
        conversion_value: 0,
        currency: 'USD',
        created_at: '2024-01-02T00:00:00Z'
      }
    ]

    it('should calculate cohort retention correctly', () => {
      const result = PricingAnalyticsManager.calculateCohortRetention(
        cohortAnalytics,
        '2024-01-01',
        [1, 7, 30]
      )
      
      expect(result.cohortSize).toBe(2) // 2 users converted on Day 0
      expect(result.retentionData).toHaveLength(3) // 3 periods requested
      
      expect(result.retentionData[0].period).toBe(1)
      expect(result.retentionData[0].retainedUsers).toBe(2) // Both users returned Day 1
      expect(result.retentionData[0].retentionRate).toBe(100) // 2/2 = 100%
      
      expect(result.retentionData[1].period).toBe(7)
      expect(result.retentionData[1].retainedUsers).toBe(1) // Only user-1 returned Day 7
      expect(result.retentionData[1].retentionRate).toBe(50) // 1/2 = 50%
      
      expect(result.retentionData[2].period).toBe(30)
      expect(result.retentionData[2].retainedUsers).toBe(0) // No users returned Day 30
      expect(result.retentionData[2].retentionRate).toBe(0) // 0/2 = 0%
    })

    it('should handle empty cohort', () => {
      const result = PricingAnalyticsManager.calculateCohortRetention(
        [],
        '2024-01-01',
        [1, 7]
      )
      
      expect(result.cohortSize).toBe(0)
      expect(result.retentionData[0].retentionRate).toBe(0)
      expect(result.retentionData[1].retentionRate).toBe(0)
    })

    it('should handle different cohort dates', () => {
      const laterCohortAnalytics = cohortAnalytics.map(a => ({
        ...a,
        timestamp: a.timestamp.replace('2024-01-01', '2024-01-15'),
        created_at: a.created_at.replace('2024-01-01', '2024-01-15')
      }))

      const result = PricingAnalyticsManager.calculateCohortRetention(
        [...cohortAnalytics, ...laterCohortAnalytics],
        '2024-01-15',
        [1]
      )
      
      expect(result.cohortSize).toBe(2) // Only users from Jan 15 cohort
    })

    it('should handle single period retention', () => {
      const result = PricingAnalyticsManager.calculateCohortRetention(
        cohortAnalytics,
        '2024-01-01',
        [1]
      )
      
      expect(result.retentionData).toHaveLength(1)
      expect(result.retentionData[0].period).toBe(1)
      expect(result.retentionData[0].retentionRate).toBe(100)
    })
  })

  describe('aggregateAnalyticsByPeriod', () => {
    it('should aggregate by daily periods', () => {
      const multiDayAnalytics = [
        {
          ...mockAnalytics[0],
          timestamp: '2024-01-01T10:00:00Z',
          conversion_value: 100
        },
        {
          ...mockAnalytics[0],
          id: '2',
          timestamp: '2024-01-01T15:00:00Z',
          conversion_value: 50
        },
        {
          ...mockAnalytics[0],
          id: '3',
          timestamp: '2024-01-02T10:00:00Z',
          conversion_value: 200
        }
      ]

      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(multiDayAnalytics, 'daily')
      
      expect(result).toHaveLength(2)
      expect(result[0].period).toBe('2024-01-01')
      expect(result[0].totalRevenue).toBe(150) // 100 + 50
      expect(result[0].eventCount).toBe(2)
      
      expect(result[1].period).toBe('2024-01-02')
      expect(result[1].totalRevenue).toBe(200)
      expect(result[1].eventCount).toBe(1)
    })

    it('should aggregate by hourly periods', () => {
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(mockAnalytics, 'hourly')
      
      expect(result).toHaveLength(1) // All events in same hour (10:xx)
      expect(result[0].period).toBe('2024-01-01T10')
      expect(result[0].eventCount).toBe(3)
      expect(result[0].totalRevenue).toBe(99.99)
    })

    it('should aggregate by weekly periods', () => {
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(mockAnalytics, 'weekly')
      
      expect(result).toHaveLength(1)
      expect(result[0].period).toBe('2024-W01') // Week 1 of 2024
      expect(result[0].eventCount).toBe(3)
    })

    it('should aggregate by monthly periods', () => {
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(mockAnalytics, 'monthly')
      
      expect(result).toHaveLength(1)
      expect(result[0].period).toBe('2024-01')
      expect(result[0].eventCount).toBe(3)
      expect(result[0].totalRevenue).toBe(99.99)
    })

    it('should handle empty analytics', () => {
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod([], 'daily')
      expect(result).toHaveLength(0)
    })

    it('should calculate average order value correctly', () => {
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(mockAnalytics, 'daily')
      
      expect(result[0].averageOrderValue).toBe(99.99) // Only 1 conversion with value 99.99
    })
  })

  describe('calculateRevenueAttribution', () => {
    const attributionAnalytics = [
      {
        ...mockAnalytics[2], // conversion event
        attribution_data: {
          utm_source: 'google',
          utm_medium: 'cpc',
          utm_campaign: 'pricing-test'
        }
      },
      {
        ...mockAnalytics[2],
        id: '4',
        session_id: 'session-2',
        user_id: 'user-2',
        conversion_value: 199.99,
        attribution_data: {
          utm_source: 'facebook',
          utm_medium: 'social',
          utm_campaign: 'brand-awareness'
        }
      }
    ]

    it('should calculate revenue attribution by source', () => {
      const result = PricingAnalyticsManager.calculateRevenueAttribution(
        attributionAnalytics,
        'utm_source'
      )
      
      expect(result).toHaveLength(2)
      
      const googleAttribution = result.find(r => r.attributionValue === 'google')
      expect(googleAttribution?.revenue).toBe(99.99)
      expect(googleAttribution?.conversions).toBe(1)
      
      const facebookAttribution = result.find(r => r.attributionValue === 'facebook')
      expect(facebookAttribution?.revenue).toBe(199.99)
      expect(facebookAttribution?.conversions).toBe(1)
    })

    it('should calculate revenue attribution by medium', () => {
      const result = PricingAnalyticsManager.calculateRevenueAttribution(
        attributionAnalytics,
        'utm_medium'
      )
      
      expect(result).toHaveLength(2)
      expect(result.find(r => r.attributionValue === 'cpc')?.revenue).toBe(99.99)
      expect(result.find(r => r.attributionValue === 'social')?.revenue).toBe(199.99)
    })

    it('should handle missing attribution data', () => {
      const mixedAttributionAnalytics = [
        ...attributionAnalytics,
        {
          ...mockAnalytics[2],
          id: '5',
          session_id: 'session-3',
          user_id: 'user-3',
          conversion_value: 299.99,
          attribution_data: undefined
        }
      ]

      const result = PricingAnalyticsManager.calculateRevenueAttribution(
        mixedAttributionAnalytics,
        'utm_source'
      )
      
      expect(result.find(r => r.attributionValue === 'unknown')?.revenue).toBe(299.99)
    })

    it('should sort results by revenue descending', () => {
      const result = PricingAnalyticsManager.calculateRevenueAttribution(
        attributionAnalytics,
        'utm_source'
      )
      
      expect(result[0].revenue).toBeGreaterThanOrEqual(result[1].revenue)
    })
  })

  describe('Performance and Edge Cases', () => {
    it('should handle large datasets efficiently', () => {
      const largeDataset = Array.from({ length: 10000 }, (_, i) => ({
        ...mockAnalytics[0],
        id: `${i}`,
        session_id: `session-${i}`,
        user_id: `user-${i}`,
        timestamp: new Date(2024, 0, 1 + (i % 30)).toISOString()
      }))

      const start = performance.now()
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(largeDataset, 'daily')
      const duration = performance.now() - start

      expect(duration).toBeLessThan(1000) // Should complete in less than 1 second
      expect(result.length).toBeGreaterThan(0)
    })

    it('should handle malformed timestamps gracefully', () => {
      const malformedAnalytics = [
        {
          ...mockAnalytics[0],
          timestamp: 'invalid-timestamp'
        }
      ]

      expect(() => {
        PricingAnalyticsManager.aggregateAnalyticsByPeriod(malformedAnalytics, 'daily')
      }).not.toThrow()
    })

    it('should handle negative conversion values', () => {
      const negativeValueAnalytics = [
        {
          ...mockAnalytics[2],
          conversion_value: -50 // Refund scenario
        }
      ]

      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(negativeValueAnalytics, 'daily')
      expect(result[0].totalRevenue).toBe(-50)
    })

    it('should handle duplicate analytics entries', () => {
      const duplicateAnalytics = [mockAnalytics[0], mockAnalytics[0], mockAnalytics[0]]
      
      const result = PricingAnalyticsManager.aggregateAnalyticsByPeriod(duplicateAnalytics, 'daily')
      expect(result[0].eventCount).toBe(3) // Should count all duplicates
    })
  })
})