import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import type { 
  Plan, 
  PricingTier, 
  PricingExperiment, 
  PricingConfiguration, 
  PricingAnalytics,
  CurrencyExchangeRate,
  PlanLocalization 
} from '@nextsaas/database'
import { 
  PricingExperimentManager,
  CurrencyManager,
  PricingAnalyticsManager,
  PricingConfigurationManager,
  PlanLocalizationManager,
  ExperimentSessionManager
} from '@nextsaas/database'
import type { AnalyticsEvent } from '@nextsaas/database'

export interface EnhancedPricingOptions {
  userId?: string
  organizationId: string
  sessionId?: string
  currency?: string
  locale?: string
  countryCode?: string
  deviceType?: 'desktop' | 'mobile' | 'tablet'
  userAgent?: string
  referrer?: string
  utmParams?: {
    source?: string
    medium?: string
    campaign?: string
    content?: string
    term?: string
  }
}

export interface PricingResult {
  plans: PricingTier[]
  experiment?: {
    id: string
    variant_id: string
    name: string
  }
  configuration?: PricingConfiguration
  currency: string
  locale: string
  exchangeRate?: number
  sessionId: string
}

export class EnhancedPricingService {
  private supabase = getSupabaseBrowserClient()

  /**
   * Get comprehensive pricing with all enhancements applied
   */
  async getEnhancedPricing(options: EnhancedPricingOptions): Promise<PricingResult> {
    const {
      userId,
      organizationId,
      sessionId = ExperimentSessionManager.generateSessionId(),
      currency = 'USD',
      locale = 'en-US',
      countryCode,
      deviceType,
      userAgent,
      referrer,
      utmParams
    } = options

    try {
      // 1. Get active pricing configuration for the organization
      const configuration = await this.getPricingConfiguration(organizationId)
      
      // 2. Get base plans
      const basePlans = await this.getActivePlans(organizationId)
      
      // 3. Check for active experiments and get assignment
      const experimentAssignment = await this.getExperimentAssignment(
        organizationId,
        sessionId,
        userId
      )
      
      // 4. Apply experiment modifications if any
      let modifiedPlans = basePlans
      if (experimentAssignment) {
        modifiedPlans = await this.applyExperimentModifications(
          basePlans,
          experimentAssignment.experiment,
          experimentAssignment.variant_id
        )
      }
      
      // 5. Apply pricing configuration adjustments
      if (configuration) {
        modifiedPlans = this.applyPricingConfiguration(modifiedPlans, configuration)
      }
      
      // 6. Apply currency conversion and localization
      const { localizedPlans, exchangeRate } = await this.applyLocalization(
        modifiedPlans,
        currency,
        locale,
        countryCode
      )
      
      // 7. Convert to pricing tiers
      const pricingTiers = localizedPlans.map(plan => 
        this.convertPlanToPricingTier(plan, currency, locale)
      )
      
      // 8. Track analytics event
      await this.trackPricingView({
        organizationId,
        sessionId,
        userId,
        pageType: 'pricing',
        eventType: 'view',
        experimentId: experimentAssignment?.experiment.id,
        variantId: experimentAssignment?.variant_id,
        currency,
        attributionData: {
          utm_source: utmParams?.source,
          utm_medium: utmParams?.medium,
          utm_campaign: utmParams?.campaign,
          utm_content: utmParams?.content,
          utm_term: utmParams?.term,
          referrer,
          device_type: deviceType,
          user_agent: userAgent,
          country_code: countryCode
        }
      })
      
      return {
        plans: pricingTiers,
        experiment: experimentAssignment ? {
          id: experimentAssignment.experiment.id,
          variant_id: experimentAssignment.variant_id,
          name: experimentAssignment.experiment.name
        } : undefined,
        configuration,
        currency,
        locale,
        exchangeRate,
        sessionId
      }
      
    } catch (error) {
      console.error('Error getting enhanced pricing:', error)
      
      // Fallback to basic pricing
      const basePlans = await this.getActivePlans(organizationId)
      return {
        plans: basePlans.map(plan => this.convertPlanToPricingTier(plan, currency, locale)),
        currency,
        locale,
        sessionId
      }
    }
  }

  /**
   * Get active pricing configuration for organization
   */
  private async getPricingConfiguration(organizationId: string): Promise<PricingConfiguration | null> {
    try {
      const { data, error } = await this.supabase
        .rpc('get_active_pricing_config', { org_id: organizationId })
        .single()

      if (error) {
        console.error('Error fetching pricing configuration:', error)
        return null
      }

      return data
    } catch (error) {
      console.error('Error getting pricing configuration:', error)
      return null
    }
  }

  /**
   * Get experiment assignment for user/organization
   */
  private async getExperimentAssignment(
    organizationId: string,
    sessionId: string,
    userId?: string
  ): Promise<{ experiment: PricingExperiment; variant_id: string } | null> {
    try {
      // Check for existing assignment
      let existingVariant = ExperimentSessionManager.getAssignedVariant(
        organizationId,
        sessionId
      )

      // Get active experiments for this organization
      const { data: experiments, error } = await this.supabase
        .from('pricing_experiments')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('status', 'active')
        .lte('start_date', new Date().toISOString())
        .or('end_date.is.null,end_date.gte.' + new Date().toISOString())

      if (error || !experiments || experiments.length === 0) {
        return null
      }

      // Select the first active experiment (could be enhanced with more sophisticated logic)
      const selectedExperiment = experiments[0]

      // Get or assign variant
      let variantId = existingVariant
      if (!variantId) {
        const variant = PricingExperimentManager.selectVariant(selectedExperiment, sessionId)
        if (variant) {
          variantId = variant.id
          ExperimentSessionManager.setAssignedVariant(
            selectedExperiment.id,
            variantId,
            sessionId
          )
        }
      }

      if (!variantId) return null

      return {
        experiment: selectedExperiment,
        variant_id: variantId
      }

    } catch (error) {
      console.error('Error getting experiment assignment:', error)
      return null
    }
  }

  /**
   * Apply experiment modifications to plans
   */
  private async applyExperimentModifications(
    plans: Plan[],
    experiment: PricingExperiment,
    variantId: string
  ): Promise<Plan[]> {
    try {
      const variant = experiment.variants.find(v => v.id === variantId)
      if (!variant || !variant.configuration) {
        return plans
      }

      return plans.map(plan => {
        const modifiedPlan = { ...plan }
        const planModifications = variant.configuration[plan.id]

        if (planModifications) {
          // Apply price modifications
          if (planModifications.price_monthly !== undefined) {
            modifiedPlan.price_monthly = planModifications.price_monthly
          }
          if (planModifications.price_yearly !== undefined) {
            modifiedPlan.price_yearly = planModifications.price_yearly
          }

          // Apply feature modifications
          if (planModifications.features) {
            const features = [...(modifiedPlan.features as string[])]
            
            if (planModifications.features.add) {
              features.push(...planModifications.features.add)
            }
            if (planModifications.features.remove) {
              planModifications.features.remove.forEach((feature: string) => {
                const index = features.indexOf(feature)
                if (index > -1) features.splice(index, 1)
              })
            }
            
            modifiedPlan.features = features
          }

          // Apply display modifications
          if (planModifications.name) {
            modifiedPlan.name = planModifications.name
          }
          if (planModifications.description) {
            modifiedPlan.description = planModifications.description
          }
        }

        return modifiedPlan
      })

    } catch (error) {
      console.error('Error applying experiment modifications:', error)
      return plans
    }
  }

  /**
   * Apply pricing configuration adjustments
   */
  private applyPricingConfiguration(
    plans: Plan[],
    configuration: PricingConfiguration
  ): Plan[] {
    try {
      return plans.map(plan => {
        const modifiedPlan = { ...plan }

        // Apply configuration-based pricing logic
        if (configuration.pricing_model && configuration.configuration_data) {
          const price = PricingConfigurationManager.calculatePrice(
            configuration,
            1, // Default to 1 seat for display
            {} // No usage data for display
          )

          // Apply discounts if any
          const discounts = configuration.configuration_data.discounts || []
          const finalPrice = PricingConfigurationManager.applyDiscounts(
            price,
            discounts,
            { annual_billing: false } // Context for discount evaluation
          )

          // Update prices proportionally
          const pricingMultiplier = finalPrice / (modifiedPlan.price_monthly || 1)
          if (modifiedPlan.price_monthly) {
            modifiedPlan.price_monthly = Math.round(modifiedPlan.price_monthly * pricingMultiplier)
          }
          if (modifiedPlan.price_yearly) {
            modifiedPlan.price_yearly = Math.round(modifiedPlan.price_yearly * pricingMultiplier)
          }
        }

        return modifiedPlan
      })

    } catch (error) {
      console.error('Error applying pricing configuration:', error)
      return plans
    }
  }

  /**
   * Apply currency conversion and localization
   */
  private async applyLocalization(
    plans: Plan[],
    currency: string,
    locale: string,
    countryCode?: string
  ): Promise<{ localizedPlans: Plan[]; exchangeRate?: number }> {
    try {
      // 1. Check for plan localizations first
      const planIds = plans.map(p => p.id)
      const { data: localizations } = await this.supabase
        .from('plan_localizations')
        .select('*')
        .in('plan_id', planIds)
        .eq('currency', currency)
        .eq('is_active', true)

      if (localizations && localizations.length > 0) {
        const localizedPlans = plans.map(plan => {
          const localization = PlanLocalizationManager.getLocalizedPlan(
            localizations,
            { planId: plan.id, locale, currency }
          )

          if (localization) {
            const { price } = PlanLocalizationManager.formatLocalizedPrice(
              localization,
              plan.price_monthly || 0
            )

            return {
              ...plan,
              name: localization.localized_name,
              description: localization.localized_description || plan.description,
              features: localization.localized_features.map(f => f.name),
              price_monthly: localization.custom_pricing_overrides.price || plan.price_monthly,
              price_yearly: localization.custom_pricing_overrides.price ? 
                (localization.custom_pricing_overrides.price * 10) : plan.price_yearly,
              currency: localization.currency
            }
          }

          return plan
        })

        return { localizedPlans }
      }

      // 2. Fallback to exchange rate conversion
      if (currency !== 'USD') {
        const { data: exchangeRates } = await this.supabase
          .from('currency_exchange_rates')
          .select('*')
          .eq('base_currency', 'USD')
          .eq('target_currency', currency)
          .eq('status', 'active')
          .order('rate_date', { ascending: false })
          .limit(1)

        if (exchangeRates && exchangeRates.length > 0) {
          const rate = exchangeRates[0].exchange_rate
          const convertedPlans = await Promise.all(
            plans.map(async (plan) => {
              const monthlyPrice = plan.price_monthly ? 
                await CurrencyManager.convertPrice(plan.price_monthly, 'USD', currency, exchangeRates) : 
                null
              const yearlyPrice = plan.price_yearly ? 
                await CurrencyManager.convertPrice(plan.price_yearly, 'USD', currency, exchangeRates) : 
                null

              return {
                ...plan,
                price_monthly: monthlyPrice ? Math.round(monthlyPrice) : null,
                price_yearly: yearlyPrice ? Math.round(yearlyPrice) : null,
                currency
              }
            })
          )

          return { localizedPlans: convertedPlans, exchangeRate: rate }
        }
      }

      return { localizedPlans: plans }

    } catch (error) {
      console.error('Error applying localization:', error)
      return { localizedPlans: plans }
    }
  }

  /**
   * Track pricing analytics event
   */
  async trackPricingView(event: AnalyticsEvent): Promise<void> {
    try {
      const analyticsEvent = PricingAnalyticsManager.createAnalyticsEvent(event)
      
      await this.supabase
        .from('pricing_analytics')
        .insert([analyticsEvent])

    } catch (error) {
      console.error('Error tracking pricing event:', error)
    }
  }

  /**
   * Track conversion event
   */
  async trackConversion(
    organizationId: string,
    sessionId: string,
    planId: string,
    pricePoint: number,
    currency: string,
    experimentId?: string,
    variantId?: string,
    userId?: string
  ): Promise<void> {
    try {
      await this.trackPricingView({
        organizationId,
        sessionId,
        userId,
        pageType: 'checkout',
        eventType: 'conversion',
        planId,
        pricePoint,
        currency,
        experimentId,
        variantId
      })

    } catch (error) {
      console.error('Error tracking conversion:', error)
    }
  }

  /**
   * Get pricing recommendations based on usage
   */
  async getPricingRecommendations(
    organizationId: string,
    currentUsage: Record<string, number>,
    userId?: string
  ): Promise<{
    recommendedPlan: Plan | null
    alternatives: Plan[]
    reasoning: string[]
    configuration?: PricingConfiguration
  }> {
    try {
      const plans = await this.getActivePlans(organizationId)
      const configuration = await this.getPricingConfiguration(organizationId)

      // Apply configuration logic if available
      let modifiedPlans = plans
      if (configuration) {
        modifiedPlans = this.applyPricingConfiguration(plans, configuration)
      }

      // Find plans that can accommodate current usage
      const suitablePlans = modifiedPlans.filter(plan => {
        const limits = plan.limits as Record<string, number>
        return Object.entries(currentUsage).every(([feature, usage]) => {
          const limit = limits[feature]
          return !limit || limit === -1 || usage <= limit
        })
      })

      if (suitablePlans.length === 0) {
        return {
          recommendedPlan: null,
          alternatives: [],
          reasoning: ['Current usage exceeds all available plans'],
          configuration
        }
      }

      // Sort by value (price vs features)
      suitablePlans.sort((a, b) => (a.price_monthly || 0) - (b.price_monthly || 0))

      const recommendedPlan = suitablePlans[0]
      const alternatives = suitablePlans.slice(1, 4) // Top 3 alternatives

      const reasoning = [
        `Based on your current usage: ${Object.entries(currentUsage).map(([k, v]) => `${k}: ${v}`).join(', ')}`,
        `${recommendedPlan.name} offers the best value with sufficient limits`,
        alternatives.length > 0 ? 
          `Consider ${alternatives.map(p => p.name).join(', ')} for additional features` : 
          ''
      ].filter(Boolean)

      return {
        recommendedPlan,
        alternatives,
        reasoning,
        configuration
      }

    } catch (error) {
      console.error('Error getting pricing recommendations:', error)
      return {
        recommendedPlan: null,
        alternatives: [],
        reasoning: ['Unable to generate recommendations at this time']
      }
    }
  }

  // Helper methods
  private async getActivePlans(organizationId?: string): Promise<Plan[]> {
    try {
      let query = this.supabase
        .from('plans')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })

      // Include organization-specific plans if organizationId provided
      if (organizationId) {
        query = query.or(`organization_id.is.null,organization_id.eq.${organizationId}`)
      } else {
        query = query.is('organization_id', null)
      }

      const { data, error } = await query

      if (error) throw error
      return data || []

    } catch (error) {
      console.error('Error fetching active plans:', error)
      return []
    }
  }

  private convertPlanToPricingTier(plan: Plan, currency: string, locale: string): PricingTier {
    return {
      id: plan.id,
      name: plan.name,
      description: plan.description || '',
      price_monthly: plan.price_monthly || 0,
      price_yearly: plan.price_yearly || 0,
      popular: plan.slug === 'professional',
      features: (plan.features as string[]).map(feature => ({
        name: feature,
        included: true
      })),
      limits: plan.limits as Record<string, number>,
      cta_text: 'Get Started',
      stripe_price_id_monthly: plan.stripe_price_id_monthly || '',
      stripe_price_id_yearly: plan.stripe_price_id_yearly || '',
      currency: plan.currency || currency,
      formatted_price_monthly: plan.price_monthly ? 
        CurrencyManager.formatPrice(plan.price_monthly, currency, locale) : 
        undefined,
      formatted_price_yearly: plan.price_yearly ? 
        CurrencyManager.formatPrice(plan.price_yearly, currency, locale) : 
        undefined
    }
  }
}