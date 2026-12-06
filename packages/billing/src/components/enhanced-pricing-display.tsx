'use client'

import { useState, useEffect } from 'react'
import { CheckIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { Button } from '@nextsaas/ui'
import { EnhancedPricingService } from '../pricing/enhanced-pricing-service'

export interface PricingTier {
  id: string
  name: string
  description: string
  price_monthly: number
  price_yearly: number
  popular?: boolean
  features: { name: string; included: boolean }[]
  limits: Record<string, number>
  cta_text: string
  stripe_price_id_monthly: string
  stripe_price_id_yearly: string
}

interface EnhancedPricingDisplayProps {
  userId?: string
  organizationId?: string
  currency?: string
  countryCode?: string
  billingCycle?: 'monthly' | 'yearly'
  onPlanSelect?: (planId: string, priceId: string, experiment?: { id: string; variant_id: string }) => void
  onPlanCompare?: (planIds: string[]) => void
  showComparison?: boolean
  className?: string
}

export function EnhancedPricingDisplay({
  userId,
  organizationId,
  currency = 'USD',
  countryCode,
  billingCycle = 'monthly',
  onPlanSelect,
  onPlanCompare,
  showComparison = false,
  className = ''
}: EnhancedPricingDisplayProps) {
  const [plans, setPlans] = useState<PricingTier[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedCycle, setSelectedCycle] = useState<'monthly' | 'yearly'>(billingCycle)
  const [experiment, setExperiment] = useState<{ id: string; variant_id: string } | null>(null)
  const [comparedPlans, setComparedPlans] = useState<string[]>([])
  const [showAnnualDiscount, setShowAnnualDiscount] = useState(false)

  const pricingService = new EnhancedPricingService()

  useEffect(() => {
    loadPricing()
  }, [userId, organizationId, currency, countryCode])

  const loadPricing = async () => {
    try {
      setLoading(true)
      const result = await pricingService.getPricingWithExperiments(
        userId,
        organizationId,
        currency,
        countryCode
      )

      setPlans(result.plans)
      setExperiment(result.experiment || null)

      // Check if any plan has annual discount
      const hasAnnualDiscount = result.plans.some(plan => 
        plan.price_yearly > 0 && plan.price_monthly > 0 && 
        plan.price_yearly < plan.price_monthly * 12
      )
      setShowAnnualDiscount(hasAnnualDiscount)

    } catch (error) {
      console.error('Error loading pricing:', error)
    } finally {
      setLoading(false)
    }
  }

  const handlePlanSelect = async (plan: PricingTier) => {
    const priceId = selectedCycle === 'monthly' 
      ? plan.stripe_price_id_monthly 
      : plan.stripe_price_id_yearly

    // Track plan click event
    await pricingService.trackEvent({
      event_type: 'plan_click',
      user_id: userId,
      organization_id: organizationId,
      plan_id: plan.id,
      experiment_id: experiment?.id,
      variant_id: experiment?.variant_id,
      properties: {
        billing_cycle: selectedCycle,
        currency,
        price: selectedCycle === 'monthly' ? plan.price_monthly : plan.price_yearly
      }
    })

    onPlanSelect?.(plan.id, priceId, experiment || undefined)
  }

  const togglePlanComparison = (planId: string) => {
    setComparedPlans(prev => {
      const updated = prev.includes(planId)
        ? prev.filter(id => id !== planId)
        : [...prev, planId].slice(0, 3) // Max 3 plans

      if (updated.length >= 2) {
        onPlanCompare?.(updated)
      }

      return updated
    })
  }

  const formatPrice = (price: number, cycle: 'monthly' | 'yearly') => {
    const amount = price / 100
    if (amount === 0) return 'Free'
    
    const currencySymbol = getCurrencySymbol(currency)
    const formatted = amount.toLocaleString('en-US', {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    })
    
    return `${currencySymbol}${formatted}${cycle === 'monthly' ? '/mo' : '/yr'}`
  }

  const calculateAnnualSavings = (plan: PricingTier) => {
    if (!plan.price_monthly || !plan.price_yearly) return null
    
    const monthlyAnnual = plan.price_monthly * 12
    const savings = monthlyAnnual - plan.price_yearly
    const savingsPercentage = Math.round((savings / monthlyAnnual) * 100)
    
    return { amount: savings / 100, percentage: savingsPercentage }
  }

  if (loading) {
    return (
      <div className={`space-y-8 ${className}`}>
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mx-auto mb-4"></div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-96 bg-gray-200 rounded-lg"></div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`space-y-8 ${className}`}>
      {/* Billing Cycle Toggle */}
      <div className="flex justify-center">
        <div className="bg-gray-100 p-1 rounded-lg">
          <button
            onClick={() => setSelectedCycle('monthly')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedCycle === 'monthly'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setSelectedCycle('yearly')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedCycle === 'yearly'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            Yearly
            {showAnnualDiscount && (
              <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                Save up to 20%
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Experiment Badge (for testing) */}
      {experiment && process.env.NODE_ENV === 'development' && (
        <div className="text-center">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
            Experiment: {experiment.variant_id}
          </span>
        </div>
      )}

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-7xl mx-auto">
        {plans.map((plan, index) => (
          <PricingCard
            key={plan.id}
            plan={plan}
            selectedCycle={selectedCycle}
            isPopular={plan.popular}
            onSelect={() => handlePlanSelect(plan)}
            onCompare={showComparison ? () => togglePlanComparison(plan.id) : undefined}
            isCompared={comparedPlans.includes(plan.id)}
            formatPrice={formatPrice}
            calculateAnnualSavings={calculateAnnualSavings}
            currency={currency}
          />
        ))}
      </div>

      {/* Plan Comparison */}
      {showComparison && comparedPlans.length >= 2 && (
        <PlanComparison
          plans={plans.filter(p => comparedPlans.includes(p.id))}
          selectedCycle={selectedCycle}
          formatPrice={formatPrice}
          currency={currency}
        />
      )}

      {/* Feature Comparison Table */}
      <FeatureComparisonTable
        plans={plans}
        selectedCycle={selectedCycle}
        formatPrice={formatPrice}
        currency={currency}
      />
    </div>
  )
}

// Individual Pricing Card Component
function PricingCard({ 
  plan, 
  selectedCycle, 
  isPopular, 
  onSelect, 
  onCompare,
  isCompared,
  formatPrice,
  calculateAnnualSavings,
  currency
}: {
  plan: PricingTier
  selectedCycle: 'monthly' | 'yearly'
  isPopular?: boolean
  onSelect: () => void
  onCompare?: () => void
  isCompared?: boolean
  formatPrice: (price: number, cycle: 'monthly' | 'yearly') => string
  calculateAnnualSavings: (plan: PricingTier) => { amount: number; percentage: number } | null
  currency: string
}) {
  const currentPrice = selectedCycle === 'monthly' ? plan.price_monthly : plan.price_yearly
  const savings = selectedCycle === 'yearly' ? calculateAnnualSavings(plan) : null

  return (
    <div className={`relative rounded-2xl border ${
      isPopular 
        ? 'border-blue-500 shadow-lg scale-105' 
        : 'border-gray-200 shadow-sm'
    } bg-white p-8`}>
      {/* Popular Badge */}
      {isPopular && (
        <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
          <span className="inline-flex items-center px-4 py-1 rounded-full text-sm font-medium bg-blue-500 text-white">
            Most Popular
          </span>
        </div>
      )}

      {/* Plan Header */}
      <div className="text-center mb-6">
        <h3 className="text-xl font-semibold text-gray-900 mb-2">{plan.name}</h3>
        <p className="text-gray-600 text-sm mb-4">{plan.description}</p>
        
        <div className="mb-2">
          <span className="text-4xl font-bold text-gray-900">
            {formatPrice(currentPrice, selectedCycle)}
          </span>
        </div>

        {savings && (
          <div className="text-sm text-green-600 font-medium">
            Save ${savings.amount} ({savings.percentage}%) annually
          </div>
        )}
      </div>

      {/* Features List */}
      <ul className="space-y-3 mb-8">
        {plan.features.map((feature, index) => (
          <li key={index} className="flex items-start">
            {feature.included ? (
              <CheckIcon className="h-5 w-5 text-green-500 flex-shrink-0 mt-0.5" />
            ) : (
              <XMarkIcon className="h-5 w-5 text-gray-300 flex-shrink-0 mt-0.5" />
            )}
            <span className={`ml-3 text-sm ${
              feature.included ? 'text-gray-700' : 'text-gray-400'
            }`}>
              {feature.name}
            </span>
          </li>
        ))}
      </ul>

      {/* Usage Limits */}
      {Object.keys(plan.limits).length > 0 && (
        <div className="mb-6 p-4 bg-gray-50 rounded-lg">
          <h4 className="text-sm font-medium text-gray-900 mb-2">Usage Limits</h4>
          <ul className="space-y-1">
            {Object.entries(plan.limits).map(([key, value]) => (
              <li key={key} className="flex justify-between text-sm text-gray-600">
                <span className="capitalize">{key.replace('_', ' ')}</span>
                <span>{value === -1 ? 'Unlimited' : value.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Action Buttons */}
      <div className="space-y-3">
        <Button
          onClick={onSelect}
          className={`w-full ${
            isPopular 
              ? 'bg-blue-600 hover:bg-blue-700 text-white' 
              : 'bg-gray-900 hover:bg-gray-800 text-white'
          }`}
        >
          {plan.cta_text}
        </Button>

        {onCompare && (
          <Button
            variant="outline"
            onClick={onCompare}
            className={`w-full ${isCompared ? 'bg-blue-50 border-blue-200' : ''}`}
          >
            {isCompared ? 'Remove from comparison' : 'Compare plans'}
          </Button>
        )}
      </div>
    </div>
  )
}

// Plan Comparison Component
function PlanComparison({ 
  plans, 
  selectedCycle, 
  formatPrice, 
  currency 
}: {
  plans: PricingTier[]
  selectedCycle: 'monthly' | 'yearly'
  formatPrice: (price: number, cycle: 'monthly' | 'yearly') => string
  currency: string
}) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <h3 className="text-lg font-semibold text-gray-900 mb-4">Plan Comparison</h3>
      
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="text-left py-2">Feature</th>
              {plans.map(plan => (
                <th key={plan.id} className="text-center py-2 px-4">
                  <div>
                    <div className="font-semibold">{plan.name}</div>
                    <div className="text-sm text-gray-600">
                      {formatPrice(
                        selectedCycle === 'monthly' ? plan.price_monthly : plan.price_yearly,
                        selectedCycle
                      )}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Price comparison */}
            <tr className="border-t">
              <td className="py-3 font-medium">Price</td>
              {plans.map(plan => (
                <td key={plan.id} className="text-center py-3 px-4">
                  {formatPrice(
                    selectedCycle === 'monthly' ? plan.price_monthly : plan.price_yearly,
                    selectedCycle
                  )}
                </td>
              ))}
            </tr>

            {/* Feature comparison */}
            {getAllUniqueFeatures(plans).map(featureName => (
              <tr key={featureName} className="border-t">
                <td className="py-3">{featureName}</td>
                {plans.map(plan => (
                  <td key={plan.id} className="text-center py-3 px-4">
                    {plan.features.find(f => f.name === featureName)?.included ? (
                      <CheckIcon className="h-5 w-5 text-green-500 mx-auto" />
                    ) : (
                      <XMarkIcon className="h-5 w-5 text-gray-300 mx-auto" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// Feature Comparison Table Component
function FeatureComparisonTable({ 
  plans, 
  selectedCycle, 
  formatPrice, 
  currency 
}: {
  plans: PricingTier[]
  selectedCycle: 'monthly' | 'yearly'
  formatPrice: (price: number, cycle: 'monthly' | 'yearly') => string
  currency: string
}) {
  const [isExpanded, setIsExpanded] = useState(false)

  return (
    <div className="bg-white rounded-lg border border-gray-200">
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">
            Compare all features
          </h3>
          <Button
            variant="outline"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? 'Show less' : 'Show all features'}
          </Button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-6">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="text-left py-3 pr-6">Feature</th>
                  {plans.map(plan => (
                    <th key={plan.id} className="text-center py-3 px-4 min-w-[120px]">
                      <div>
                        <div className="font-semibold">{plan.name}</div>
                        <div className="text-sm text-gray-600 mt-1">
                          {formatPrice(
                            selectedCycle === 'monthly' ? plan.price_monthly : plan.price_yearly,
                            selectedCycle
                          )}
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {getAllUniqueFeatures(plans).map(featureName => (
                  <tr key={featureName} className="border-t border-gray-100">
                    <td className="py-4 pr-6 text-sm text-gray-700">{featureName}</td>
                    {plans.map(plan => (
                      <td key={plan.id} className="text-center py-4 px-4">
                        {plan.features.find(f => f.name === featureName)?.included ? (
                          <CheckIcon className="h-5 w-5 text-green-500 mx-auto" />
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}

                {/* Usage limits */}
                {getAllUniqueLimits(plans).map(limitName => (
                  <tr key={limitName} className="border-t border-gray-100">
                    <td className="py-4 pr-6 text-sm text-gray-700">
                      {limitName.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                    </td>
                    {plans.map(plan => (
                      <td key={plan.id} className="text-center py-4 px-4 text-sm">
                        {plan.limits[limitName] === -1 
                          ? 'Unlimited' 
                          : (plan.limits[limitName] || 0).toLocaleString()
                        }
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// Helper functions
function getAllUniqueFeatures(plans: PricingTier[]): string[] {
  const features = new Set<string>()
  plans.forEach(plan => {
    plan.features.forEach(feature => features.add(feature.name))
  })
  return Array.from(features).sort()
}

function getAllUniqueLimits(plans: PricingTier[]): string[] {
  const limits = new Set<string>()
  plans.forEach(plan => {
    Object.keys(plan.limits).forEach(limit => limits.add(limit))
  })
  return Array.from(limits).sort()
}

function getCurrencySymbol(currency: string): string {
  const symbols: Record<string, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    CAD: '$',
    AUD: '$',
    JPY: '¥'
  }
  return symbols[currency] || currency + ' '
}