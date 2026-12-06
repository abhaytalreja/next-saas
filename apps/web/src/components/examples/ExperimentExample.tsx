'use client'

import { useVariant, useExperiments } from '@nextsaas/billing'

interface ExperimentExampleProps {
  organizationId: string
  userId?: string
}

/**
 * Example component showing how to use the A/B testing framework
 */
export default function ExperimentExample({ organizationId, userId }: ExperimentExampleProps) {
  // Example 1: Simple variant usage for pricing button
  const { variant: pricingVariant, trackConversion } = useVariant({
    experimentId: 'pricing-button-test',
    organizationId,
    userId,
    defaultVariant: 'control',
    autoTrack: true
  })

  // Example 2: Full experiment management
  const {
    experiments,
    isLoading,
    getVariant,
    isInVariant,
    trackEvent
  } = useExperiments({
    organizationId,
    userId,
    autoAssign: true,
    context: {
      countryCode: 'US',
      deviceType: 'desktop'
    }
  })

  const handlePricingClick = async (planId: string, price: number) => {
    // Track conversion for pricing experiment
    await trackConversion(price)
    
    // Track custom event for other experiments
    await trackEvent('pricing-button-test', 'button_click', {
      plan_id: planId,
      variant: pricingVariant
    })
    
    // Navigate to checkout...
    console.log(`Navigating to checkout for plan ${planId}`)
  }

  const getPricingButtonText = () => {
    switch (pricingVariant) {
      case 'urgent': return 'Get Started Now!'
      case 'social-proof': return 'Join 10,000+ Users'
      case 'value': return 'Start Free Trial'
      default: return 'Subscribe'
    }
  }

  const getPricingButtonStyle = () => {
    switch (pricingVariant) {
      case 'urgent':
        return 'bg-red-600 hover:bg-red-700 animate-pulse'
      case 'social-proof':
        return 'bg-green-600 hover:bg-green-700'
      case 'value':
        return 'bg-blue-600 hover:bg-blue-700'
      default:
        return 'bg-purple-600 hover:bg-purple-700'
    }
  }

  if (isLoading) {
    return <div>Loading experiments...</div>
  }

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold mb-4">A/B Testing Example</h3>
        
        {/* Show current experiments */}
        <div className="mb-6">
          <h4 className="font-medium mb-2">Active Experiments:</h4>
          {experiments.length === 0 ? (
            <p className="text-gray-500">No active experiments</p>
          ) : (
            <ul className="space-y-2">
              {experiments.map(exp => (
                <li key={exp.experimentId} className="flex justify-between items-center">
                  <span className="text-sm">
                    {exp.experimentName}: <strong>{exp.variantName}</strong>
                  </span>
                  <span className={`px-2 py-1 rounded text-xs ${
                    exp.isEligible ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                  }`}>
                    {exp.isEligible ? 'Eligible' : 'Ineligible'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Example pricing card with A/B testing */}
        <div className="border rounded-lg p-6 max-w-sm">
          <div className="text-center">
            <h3 className="text-xl font-bold mb-2">Professional Plan</h3>
            <div className="text-3xl font-bold mb-4">
              $29<span className="text-lg font-normal">/month</span>
            </div>
            
            {/* This button changes based on experiment variant */}
            <button
              onClick={() => handlePricingClick('professional', 29)}
              className={`w-full px-6 py-3 text-white font-semibold rounded-lg transition-colors ${getPricingButtonStyle()}`}
            >
              {getPricingButtonText()}
            </button>
            
            {/* Show variant info for debugging */}
            <div className="mt-4 text-xs text-gray-500">
              Variant: {pricingVariant}
            </div>
          </div>
        </div>

        {/* Conditional content based on specific experiments */}
        {isInVariant('pricing-button-test', 'social-proof') && (
          <div className="mt-4 p-3 bg-green-50 rounded-lg">
            <p className="text-sm text-green-800">
              ✨ Trusted by over 10,000 businesses worldwide
            </p>
          </div>
        )}

        {isInVariant('pricing-button-test', 'urgent') && (
          <div className="mt-4 p-3 bg-red-50 rounded-lg">
            <p className="text-sm text-red-800">
              ⏰ Limited time offer - 50% off first month!
            </p>
          </div>
        )}

        {/* Example of feature flag usage */}
        {getVariant('new-feature-test') === 'enabled' && (
          <div className="mt-4 p-3 bg-blue-50 rounded-lg">
            <p className="text-sm text-blue-800">
              🚀 New feature preview: Advanced analytics dashboard
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Hook-based example for different use cases
 */
export function PricingExperimentExample({ organizationId }: { organizationId: string }) {
  const { variant, trackConversion, trackEvent } = useVariant({
    experimentId: 'pricing-layout-test',
    organizationId,
    defaultVariant: 'grid',
    autoTrack: true
  })

  const handlePlanSelect = async (planId: string) => {
    await trackEvent('plan_select', { planId })
    await trackConversion(1) // Track as a micro-conversion
  }

  return (
    <div className={`
      ${variant === 'grid' ? 'grid grid-cols-3 gap-6' : 'space-y-4'}
    `}>
      {/* Pricing cards layout changes based on experiment */}
      <div className="pricing-card">
        <button onClick={() => handlePlanSelect('basic')}>
          Basic Plan
        </button>
      </div>
      <div className="pricing-card">
        <button onClick={() => handlePlanSelect('pro')}>
          Pro Plan
        </button>
      </div>
      <div className="pricing-card">
        <button onClick={() => handlePlanSelect('enterprise')}>
          Enterprise Plan
        </button>
      </div>
    </div>
  )
}