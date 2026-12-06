import type { CheckoutSessionConfig } from '../types'
import { getStripeClient } from './stripe-client'
import { EnhancedPricingService } from '../pricing/enhanced-pricing-service'
import { PricingConfigManager } from '../pricing/pricing-config-manager'
import { CurrencyService } from '../currency/currency-service'
import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import { CurrencyManager } from '@nextsaas/database'
import type { CurrencyExchangeRate } from '@nextsaas/database'

export interface EnhancedCheckoutConfig {
  success_url: string
  cancel_url: string
  trial_period_days?: number
  metadata?: Record<string, string>
  allow_promotion_codes?: boolean
  automatic_tax?: boolean
  tax_id_collection?: boolean
  currency?: string
  country_code?: string
  experiment_id?: string
  variant_id?: string
  user_id?: string
  organization_id?: string
  plan_id?: string
}

export class EnhancedCheckoutService {
  private stripe = getStripeClient()
  private pricingService = new EnhancedPricingService()
  private pricingConfigManager = new PricingConfigManager()
  private currencyService = new CurrencyService()
  private supabase = getSupabaseBrowserClient()

  /**
   * Create enhanced checkout session with experiment tracking and multi-currency support
   */
  async createEnhancedCheckout(
    priceId: string,
    customerId: string,
    config: EnhancedCheckoutConfig
  ) {
    try {
      // Track checkout start event
      if (config.organization_id) {
        await this.pricingService.trackPricingView({
          organizationId: config.organization_id,
          sessionId: config.user_id + '-checkout-' + Date.now(),
          userId: config.user_id,
          pageType: 'checkout',
          eventType: 'view',
          planId: config.plan_id,
          experimentId: config.experiment_id,
          variantId: config.variant_id,
          currency: config.currency || 'USD'
        })
      }

      // Prepare metadata with experiment tracking
      const enhancedMetadata = {
        ...config.metadata,
        experiment_id: config.experiment_id || '',
        variant_id: config.variant_id || '',
        user_id: config.user_id || '',
        organization_id: config.organization_id || '',
        plan_id: config.plan_id || '',
        currency: config.currency || 'USD',
        country_code: config.country_code || ''
      }

      // Create Stripe checkout session
      const session = await this.stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [
          {
            price: priceId,
            quantity: 1
          }
        ],
        success_url: config.success_url,
        cancel_url: config.cancel_url,
        subscription_data: {
          metadata: enhancedMetadata,
          trial_period_days: config.trial_period_days
        },
        allow_promotion_codes: config.allow_promotion_codes ?? true,
        automatic_tax: config.automatic_tax ? { enabled: true } : undefined,
        tax_id_collection: config.tax_id_collection ? { enabled: true } : undefined,
        billing_address_collection: 'required',
        customer_update: {
          address: 'auto',
          name: 'auto'
        },
        // Multi-currency and location-specific settings
        currency: config.currency?.toLowerCase() || 'usd',
        locale: this.getLocaleFromCountry(config.country_code),
        payment_method_types: this.getPaymentMethodsForCountry(config.country_code, config.currency),
        metadata: {
          experiment_id: config.experiment_id || '',
          variant_id: config.variant_id || '',
          plan_id: config.plan_id || ''
        }
      })

      return session

    } catch (error) {
      console.error('Error creating enhanced checkout:', error)
      throw error
    }
  }

  /**
   * Create checkout with email (no existing customer) with experiment tracking
   */
  async createEnhancedEmailCheckout(
    priceId: string,
    customerEmail: string,
    config: EnhancedCheckoutConfig
  ) {
    try {
      // Track checkout start event
      if (config.organization_id) {
        await this.pricingService.trackPricingView({
          organizationId: config.organization_id,
          sessionId: customerEmail + '-checkout-' + Date.now(),
          userId: config.user_id,
          pageType: 'checkout',
          eventType: 'view',
          planId: config.plan_id,
          experimentId: config.experiment_id,
          variantId: config.variant_id,
          currency: config.currency || 'USD',
          attributionData: {
            email: customerEmail,
            country_code: config.country_code
          }
        })
      }

      const enhancedMetadata = {
        ...config.metadata,
        experiment_id: config.experiment_id || '',
        variant_id: config.variant_id || '',
        user_id: config.user_id || '',
        organization_id: config.organization_id || '',
        plan_id: config.plan_id || '',
        currency: config.currency || 'USD',
        country_code: config.country_code || '',
        customer_email: customerEmail
      }

      const session = await this.stripe.checkout.sessions.create({
        mode: 'subscription',
        customer_email: customerEmail,
        line_items: [
          {
            price: priceId,
            quantity: 1
          }
        ],
        success_url: config.success_url,
        cancel_url: config.cancel_url,
        subscription_data: {
          metadata: enhancedMetadata,
          trial_period_days: config.trial_period_days
        },
        allow_promotion_codes: config.allow_promotion_codes ?? true,
        automatic_tax: config.automatic_tax ? { enabled: true } : undefined,
        tax_id_collection: config.tax_id_collection ? { enabled: true } : undefined,
        billing_address_collection: 'required',
        currency: config.currency?.toLowerCase() || 'usd',
        locale: this.getLocaleFromCountry(config.country_code),
        payment_method_types: this.getPaymentMethodsForCountry(config.country_code, config.currency),
        metadata: {
          experiment_id: config.experiment_id || '',
          variant_id: config.variant_id || '',
          plan_id: config.plan_id || ''
        }
      })

      return session

    } catch (error) {
      console.error('Error creating enhanced email checkout:', error)
      throw error
    }
  }

  /**
   * Create localized pricing for a specific currency and country using advanced currency service
   */
  async createLocalizedPrice(
    productId: string,
    organizationId: string,
    basePrice: number,
    baseCurrency: string,
    targetCurrency: string,
    billingCycle: 'monthly' | 'yearly',
    countryCode?: string,
    customerContext?: {
      customerType?: 'individual' | 'business' | 'enterprise'
      planType?: string
      orderValue?: number
    }
  ) {
    try {
      // Use advanced currency service for localization
      const localizationResult = await this.currencyService.getPricingLocalization({
        organizationId,
        basePrice,
        baseCurrency,
        targetCurrency,
        countryCode,
        customerContext
      })

      const localizedPricing = localizationResult.primary
      const finalAmount = CurrencyManager.toSmallestUnit(localizedPricing.finalPrice, targetCurrency)

      // Create Stripe price with comprehensive metadata
      const price = await this.stripe.prices.create({
        product: productId,
        currency: targetCurrency.toLowerCase(),
        unit_amount: finalAmount,
        recurring: {
          interval: billingCycle === 'monthly' ? 'month' : 'year'
        },
        metadata: {
          organization_id: organizationId,
          base_currency: baseCurrency,
          base_amount: basePrice.toString(),
          final_amount: localizedPricing.finalPrice.toString(),
          exchange_rate: localizedPricing.exchangeRate?.toString() || '1',
          country_code: countryCode || '',
          localized: 'true',
          adjustments_applied: JSON.stringify(localizedPricing.adjustments.map(adj => adj.type)),
          currency_detection_confidence: localizationResult.detectionInfo.confidence.toString(),
          savings_amount: localizedPricing.savings?.amount.toString() || '0'
        }
      })

      return {
        price,
        localizationResult,
        savings: localizedPricing.savings,
        adjustments: localizedPricing.adjustments
      }

    } catch (error) {
      console.error('Error creating localized price:', error)
      throw error
    }
  }

  /**
   * Handle successful checkout completion
   */
  async handleCheckoutSuccess(sessionId: string) {
    try {
      const session = await this.stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['subscription', 'customer', 'subscription.items.data.price']
      })

      if (!session.metadata) return

      const {
        experiment_id,
        variant_id,
        user_id,
        organization_id,
        plan_id
      } = session.metadata

      // Calculate conversion value
      const subscription = session.subscription as any
      const conversionValue = subscription?.items?.data[0]?.price?.unit_amount || 0

      // Track conversion
      if (organization_id) {
        await this.pricingService.trackConversion(
          organization_id,
          sessionId,
          plan_id || '',
          conversionValue / 100, // Convert cents to dollars
          session.currency?.toUpperCase() || 'USD',
          experiment_id || undefined,
          variant_id || undefined,
          user_id || undefined
        )
      }

      return {
        success: true,
        subscription: subscription,
        customer: session.customer,
        conversionValue: conversionValue / 100
      }

    } catch (error) {
      console.error('Error handling checkout success:', error)
      throw error
    }
  }

  /**
   * Handle checkout cancellation
   */
  async handleCheckoutCancel(sessionId: string) {
    try {
      const session = await this.stripe.checkout.sessions.retrieve(sessionId)

      if (session.metadata) {
        const {
          experiment_id,
          variant_id,
          user_id,
          organization_id,
          plan_id
        } = session.metadata

        // Track checkout cancel event
        if (organization_id) {
          await this.pricingService.trackPricingView({
            organizationId: organization_id,
            sessionId: sessionId,
            userId: user_id,
            pageType: 'checkout',
            eventType: 'abandon',
            planId: plan_id,
            experimentId: experiment_id,
            variantId: variant_id,
            currency: 'USD',
            attributionData: {
              action: 'cancel'
            }
          })
        }
      }

      return { success: true }

    } catch (error) {
      console.error('Error handling checkout cancel:', error)
      throw error
    }
  }

  /**
   * Create experiment-aware portal session
   */
  async createEnhancedPortalSession(
    customerId: string,
    returnUrl: string,
    config?: {
      configuration?: string
      experiment_id?: string
      variant_id?: string
      user_id?: string
      organization_id?: string
    }
  ) {
    try {
      // Track portal access
      if (config?.experiment_id && config.organization_id) {
        await this.pricingService.trackPricingView({
          organizationId: config.organization_id,
          sessionId: customerId + '-portal-' + Date.now(),
          userId: config.user_id,
          pageType: 'portal',
          eventType: 'view',
          experimentId: config.experiment_id,
          variantId: config.variant_id,
          currency: 'USD',
          attributionData: {
            customer_id: customerId
          }
        })
      }

      const session = await this.stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
        configuration: config?.configuration
      })

      return session

    } catch (error) {
      console.error('Error creating enhanced portal session:', error)
      throw error
    }
  }

  // Helper methods
  private async getLocalizedAmount(
    baseAmount: number,
    baseCurrency: string,
    targetCurrency: string,
    countryCode?: string
  ): Promise<number> {
    if (baseCurrency === targetCurrency) {
      return baseAmount
    }

    try {
      // First, check for plan-specific localizations in the database
      const { data: localizations } = await this.supabase
        .from('plan_localizations')
        .select('custom_pricing_overrides')
        .eq('currency', targetCurrency.toUpperCase())
        .eq('is_active', true)
        .limit(1)

      // If we have specific localized pricing, use it
      if (localizations && localizations.length > 0 && localizations[0].custom_pricing_overrides?.price) {
        const localizationMultiplier = localizations[0].custom_pricing_overrides.price / baseAmount
        return Math.round(baseAmount * localizationMultiplier)
      }

      // Fallback to exchange rate conversion
      const exchangeRate = await this.getExchangeRate(baseCurrency, targetCurrency)
      const convertedAmount = Math.round(baseAmount * exchangeRate)

      // Apply country-specific adjustments for purchasing power parity
      const adjustedAmount = this.applyCountryAdjustment(convertedAmount, targetCurrency, countryCode)
      
      return adjustedAmount

    } catch (error) {
      console.error('Error getting localized amount:', error)
      return baseAmount // Fallback to base amount
    }
  }

  private async getExchangeRate(baseCurrency: string, targetCurrency: string): Promise<number> {
    try {
      // Use the advanced currency service for exchange rates
      const rates = await this.currencyService.getExchangeRates(baseCurrency, [targetCurrency])
      return rates[targetCurrency] || 1

    } catch (error) {
      console.error('Error fetching exchange rate:', error)
      
      // Fallback to database query
      try {
        const { data: exchangeRates } = await this.supabase
          .from('currency_exchange_rates')
          .select('exchange_rate')
          .eq('base_currency', baseCurrency.toUpperCase())
          .eq('target_currency', targetCurrency.toUpperCase())
          .eq('status', 'active')
          .order('rate_date', { ascending: false })
          .limit(1)

        if (exchangeRates && exchangeRates.length > 0) {
          return exchangeRates[0].exchange_rate
        }
      } catch (dbError) {
        console.error('Database fallback failed:', dbError)
      }

      return 1 // Final fallback to 1:1 rate
    }
  }

  private getLocaleFromCountry(countryCode?: string): string {
    const localeMap: Record<string, string> = {
      'US': 'en-US',
      'GB': 'en-GB',
      'CA': 'en-CA',
      'AU': 'en-AU',
      'DE': 'de-DE',
      'FR': 'fr-FR',
      'ES': 'es-ES',
      'IT': 'it-IT',
      'NL': 'nl-NL',
      'JP': 'ja-JP',
      'BR': 'pt-BR',
      'MX': 'es-MX'
    }

    return localeMap[countryCode || 'US'] || 'en-US'
  }

  private getPaymentMethodsForCountry(countryCode?: string, currency?: string): string[] {
    // Use CurrencyManager to get localized payment methods
    if (currency && countryCode) {
      const localMethods = CurrencyManager.getPaymentMethods(currency, countryCode)
      return localMethods
    }

    const paymentMethodMap: Record<string, string[]> = {
      'US': ['card', 'link', 'cashapp'],
      'GB': ['card', 'bacs_debit', 'link'],
      'CA': ['card', 'link'],
      'AU': ['card', 'au_becs_debit', 'link'],
      'DE': ['card', 'sepa_debit', 'sofort', 'giropay', 'link'],
      'FR': ['card', 'sepa_debit', 'link'],
      'ES': ['card', 'sepa_debit', 'link'],
      'IT': ['card', 'sepa_debit', 'link'],
      'NL': ['card', 'sepa_debit', 'ideal', 'link'],
      'JP': ['card', 'konbini', 'link'],
      'BR': ['card', 'boleto'],
      'MX': ['card', 'oxxo'],
      'IN': ['card'],
      'SG': ['card', 'grabpay', 'paynow']
    }

    return paymentMethodMap[countryCode || 'US'] || ['card']
  }

  private applyCountryAdjustment(
    amount: number,
    currency: string,
    countryCode?: string
  ): number {
    if (!countryCode) return amount

    // Apply purchasing power parity adjustments for specific countries
    const adjustmentFactors: Record<string, Record<string, number>> = {
      'EUR': {
        'RO': 0.7,  // Romania - lower purchasing power
        'BG': 0.65, // Bulgaria - lower purchasing power
        'PT': 0.8,  // Portugal - slight adjustment
        'GR': 0.75, // Greece - adjustment for economic conditions
      },
      'USD': {
        'MX': 0.6,  // Mexico - significant purchasing power difference
        'BR': 0.5,  // Brazil - significant adjustment needed
        'IN': 0.3,  // India - major purchasing power difference
        'VN': 0.25, // Vietnam - very significant difference
      }
    }

    const factor = adjustmentFactors[currency]?.[countryCode] || 1
    return Math.round(amount * factor)
  }

  /**
   * Sync experiment results with Stripe
   */
  async syncExperimentToStripe(experimentId: string) {
    try {
      // This could create Stripe coupons or price adjustments based on experiment results
      // For now, just log the sync attempt
      console.log(`Syncing experiment ${experimentId} to Stripe`)
      
      return { success: true }

    } catch (error) {
      console.error('Error syncing experiment to Stripe:', error)
      throw error
    }
  }

  /**
   * Create promotional pricing for experiments
   */
  async createExperimentPromotion(
    experimentId: string,
    variantId: string,
    discountPercent: number,
    duration: 'once' | 'repeating' | 'forever',
    durationInMonths?: number
  ) {
    try {
      const coupon = await this.stripe.coupons.create({
        percent_off: discountPercent,
        duration,
        duration_in_months: duration === 'repeating' ? durationInMonths : undefined,
        metadata: {
          experiment_id: experimentId,
          variant_id: variantId,
          created_for: 'pricing_experiment'
        }
      })

      return coupon

    } catch (error) {
      console.error('Error creating experiment promotion:', error)
      throw error
    }
  }

  /**
   * Create dynamic pricing based on configuration
   */
  async createDynamicPrice(
    productId: string,
    organizationId: string,
    basePlanId: string,
    currency: string = 'USD',
    billingCycle: 'monthly' | 'yearly' = 'monthly'
  ) {
    try {
      // Get pricing configuration for organization
      const configuration = await this.pricingConfigManager.getActivePricingConfiguration(organizationId)
      
      if (!configuration) {
        throw new Error('No active pricing configuration found')
      }

      // Get base plan
      const { data: basePlan } = await this.supabase
        .from('plans')
        .select('*')
        .eq('id', basePlanId)
        .single()

      if (!basePlan) {
        throw new Error('Base plan not found')
      }

      // Calculate dynamic price using configuration
      const basePrice = billingCycle === 'monthly' ? basePlan.price_monthly : basePlan.price_yearly
      if (!basePrice) {
        throw new Error('Base price not found for billing cycle')
      }

      // Apply configuration-based pricing logic
      let dynamicPrice = basePrice
      
      if (configuration.pricing_model === 'per_seat') {
        // Per-seat pricing adjustments
        const seatPrice = configuration.configuration_data?.seat_price || basePrice
        dynamicPrice = seatPrice
      } else if (configuration.pricing_model === 'usage_based') {
        // Usage-based pricing - use base price as minimum
        const minimumPrice = configuration.configuration_data?.minimum_price || basePrice
        dynamicPrice = minimumPrice
      } else if (configuration.pricing_model === 'tiered') {
        // Tiered pricing - apply tier-based adjustments
        const tierMultiplier = configuration.configuration_data?.tier_multiplier || 1
        dynamicPrice = Math.round(basePrice * tierMultiplier)
      }

      // Apply currency conversion
      if (currency !== 'USD') {
        const exchangeRate = await this.getExchangeRate('USD', currency)
        dynamicPrice = Math.round(dynamicPrice * exchangeRate)
      }

      // Create Stripe price
      const price = await this.stripe.prices.create({
        product: productId,
        currency: currency.toLowerCase(),
        unit_amount: dynamicPrice,
        recurring: {
          interval: billingCycle === 'monthly' ? 'month' : 'year'
        },
        metadata: {
          organization_id: organizationId,
          configuration_id: configuration.id,
          base_plan_id: basePlanId,
          pricing_model: configuration.pricing_model,
          dynamic_pricing: 'true'
        }
      })

      return price

    } catch (error) {
      console.error('Error creating dynamic price:', error)
      throw error
    }
  }

  /**
   * Update Stripe product with localized information
   */
  async updateProductLocalization(
    productId: string,
    planId: string,
    currency: string,
    locale: string
  ) {
    try {
      // Get plan localization
      const { data: localization } = await this.supabase
        .from('plan_localizations')
        .select('*')
        .eq('plan_id', planId)
        .eq('currency', currency.toUpperCase())
        .eq('is_active', true)
        .single()

      if (!localization) {
        return null
      }

      // Update Stripe product with localized information
      const product = await this.stripe.products.update(productId, {
        name: localization.localized_name,
        description: localization.localized_description,
        metadata: {
          ...productId.metadata,
          locale: locale,
          currency: currency,
          localized: 'true'
        }
      })

      return product

    } catch (error) {
      console.error('Error updating product localization:', error)
      throw error
    }
  }

  /**
   * Sync currency exchange rates with external provider
   */
  async syncExchangeRates(provider: string = 'fixer') {
    try {
      // This would integrate with a real exchange rate API
      // For now, simulate the sync
      const rates = [
        { baseCurrency: 'USD', targetCurrency: 'EUR', rate: 0.85 },
        { baseCurrency: 'USD', targetCurrency: 'GBP', rate: 0.73 },
        { baseCurrency: 'USD', targetCurrency: 'CAD', rate: 1.25 },
        { baseCurrency: 'USD', targetCurrency: 'AUD', rate: 1.35 },
        { baseCurrency: 'USD', targetCurrency: 'JPY', rate: 110 },
      ]

      const success = await this.pricingConfigManager.updateExchangeRates(
        rates.map(rate => ({
          ...rate,
          source: 'api',
          provider
        }))
      )

      return { success, ratesUpdated: rates.length }

    } catch (error) {
      console.error('Error syncing exchange rates:', error)
      throw error
    }
  }

  /**
   * Create automatically localized checkout session with currency detection
   */
  async createAutoLocalizedCheckout(
    priceId: string,
    customerEmail: string,
    config: Omit<EnhancedCheckoutConfig, 'currency' | 'country_code'>,
    ipAddress?: string,
    acceptLanguage?: string,
    userAgent?: string
  ) {
    try {
      // Detect user's preferred currency and country
      const currencyDetection = await this.currencyService.detectCurrency(
        ipAddress,
        acceptLanguage,
        userAgent
      )

      // Get the original price to determine base pricing
      const originalPrice = await this.stripe.prices.retrieve(priceId)
      if (!originalPrice.unit_amount) {
        throw new Error('Original price has no unit amount')
      }

      const baseAmount = CurrencyManager.fromSmallestUnit(
        originalPrice.unit_amount, 
        originalPrice.currency.toUpperCase()
      )

      // Create localized price if currency is different and detection confidence is high
      let finalPriceId = priceId
      let localizationData: any = null

      if (currencyDetection.detectedCurrency !== originalPrice.currency.toUpperCase() && 
          currencyDetection.confidence > 70 &&
          config.organization_id) {
        
        try {
          const localizedResult = await this.createLocalizedPrice(
            originalPrice.product as string,
            config.organization_id,
            baseAmount,
            originalPrice.currency.toUpperCase(),
            currencyDetection.detectedCurrency,
            originalPrice.recurring?.interval === 'year' ? 'yearly' : 'monthly',
            currencyDetection.countryCode,
            {
              customerType: 'individual' // Default, could be enhanced based on user data
            }
          )

          finalPriceId = localizedResult.price.id
          localizationData = localizedResult
        } catch (localizationError) {
          console.warn('Failed to create localized price, using original:', localizationError)
        }
      }

      // Create checkout session with detected currency and country
      const enhancedConfig: EnhancedCheckoutConfig = {
        ...config,
        currency: currencyDetection.detectedCurrency,
        country_code: currencyDetection.countryCode,
        metadata: {
          ...config.metadata,
          currency_detection_confidence: currencyDetection.confidence.toString(),
          detected_methods: currencyDetection.detectionMethods.join(','),
          auto_localized: localizationData ? 'true' : 'false',
          original_price_id: priceId
        }
      }

      const session = await this.createEnhancedEmailCheckout(
        finalPriceId,
        customerEmail,
        enhancedConfig
      )

      return {
        session,
        currencyDetection,
        localizationData,
        originalPriceId: priceId,
        finalPriceId
      }

    } catch (error) {
      console.error('Error creating auto-localized checkout:', error)
      throw error
    }
  }

  /**
   * Create subscription with dynamic pricing
   */
  async createDynamicSubscription(
    customerId: string,
    planId: string,
    organizationId: string,
    options: {
      currency?: string
      billingCycle?: 'monthly' | 'yearly'
      quantity?: number
      experimentId?: string
      variantId?: string
      trialDays?: number
    } = {}
  ) {
    try {
      const {
        currency = 'USD',
        billingCycle = 'monthly',
        quantity = 1,
        experimentId,
        variantId,
        trialDays
      } = options

      // Get or create dynamic price
      const { data: product } = await this.supabase
        .from('plans')
        .select('stripe_product_id')
        .eq('id', planId)
        .single()

      if (!product?.stripe_product_id) {
        throw new Error('Plan does not have a Stripe product ID')
      }

      const dynamicPrice = await this.createDynamicPrice(
        product.stripe_product_id,
        organizationId,
        planId,
        currency,
        billingCycle
      )

      // Create subscription
      const subscription = await this.stripe.subscriptions.create({
        customer: customerId,
        items: [
          {
            price: dynamicPrice.id,
            quantity
          }
        ],
        trial_period_days: trialDays,
        metadata: {
          organization_id: organizationId,
          plan_id: planId,
          experiment_id: experimentId || '',
          variant_id: variantId || '',
          dynamic_pricing: 'true',
          currency: currency
        }
      })

      // Track subscription creation
      await this.pricingService.trackPricingView({
        organizationId,
        sessionId: customerId + '-subscription-' + Date.now(),
        pageType: 'subscription',
        eventType: 'conversion',
        planId,
        experimentId,
        variantId,
        currency,
        conversionValue: (dynamicPrice.unit_amount || 0) / 100
      })

      return subscription

    } catch (error) {
      console.error('Error creating dynamic subscription:', error)
      throw error
    }
  }
}