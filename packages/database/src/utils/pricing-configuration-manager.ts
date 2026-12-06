import type { PricingConfiguration } from '../types'

export interface PricingModelConfig {
  basePrice: number
  currency: string
  billingCycle: 'monthly' | 'yearly' | 'usage'
  features: string[]
  limits: Record<string, number>
}

export interface PerSeatConfig extends PricingModelConfig {
  pricePerSeat: number
  minimumSeats: number
  maximumSeats?: number
  volumeDiscounts?: Array<{
    threshold: number
    discountPercentage: number
  }>
}

export interface UsageBasedConfig extends PricingModelConfig {
  tiers: Array<{
    from: number
    to?: number
    unitPrice: number
    flatFee?: number
  }>
  overage: {
    unitPrice: number
    freeAllowance?: number
  }
}

export interface TieredConfig extends PricingModelConfig {
  tiers: Array<{
    name: string
    maxUsage: number
    price: number
    features: string[]
  }>
}

export interface HybridConfig extends PricingModelConfig {
  basePlans: PerSeatConfig[]
  addOns: Array<{
    id: string
    name: string
    price: number
    type: 'feature' | 'usage' | 'storage'
    limits?: Record<string, number>
  }>
}

export interface DiscountRule {
  id: string
  name: string
  type: 'percentage' | 'fixed' | 'trial'
  value: number
  conditions: {
    annual_billing?: boolean
    new_customer?: boolean
    customer_type?: string[]
    min_seats?: number
    plan_types?: string[]
    promo_code?: string
  }
  stackable: boolean
  validFrom?: Date
  validUntil?: Date
}

export interface PricingContext {
  organizationId: string
  seats?: number
  usage?: Record<string, number>
  billingCycle?: 'monthly' | 'yearly'
  customerType?: 'new' | 'existing' | 'enterprise'
  promoCode?: string
  addOns?: string[]
}

export class PricingConfigurationManager {
  /**
   * Calculate price based on configuration
   */
  static calculatePrice(
    configuration: PricingConfiguration,
    seats: number = 1,
    usage: Record<string, number> = {},
    context?: Partial<PricingContext>
  ): number {
    const { pricing_model, configuration_data } = configuration

    switch (pricing_model) {
      case 'fixed':
        return this.calculateFixedPrice(configuration_data, context)
      
      case 'per_seat':
        return this.calculatePerSeatPrice(configuration_data as PerSeatConfig, seats, context)
      
      case 'usage_based':
        return this.calculateUsageBasedPrice(configuration_data as UsageBasedConfig, usage, context)
      
      case 'tiered':
        return this.calculateTieredPrice(configuration_data as TieredConfig, usage, context)
      
      case 'hybrid':
        return this.calculateHybridPrice(configuration_data as HybridConfig, seats, usage, context)
      
      default:
        throw new Error(`Unsupported pricing model: ${pricing_model}`)
    }
  }

  /**
   * Calculate fixed price
   */
  private static calculateFixedPrice(
    config: PricingModelConfig,
    context?: Partial<PricingContext>
  ): number {
    let price = config.basePrice

    // Apply billing cycle discount for yearly
    if (context?.billingCycle === 'yearly') {
      price = price * 12 * 0.9 // 10% annual discount
    }

    return price
  }

  /**
   * Calculate per-seat price
   */
  private static calculatePerSeatPrice(
    config: PerSeatConfig,
    seats: number,
    context?: Partial<PricingContext>
  ): number {
    const effectiveSeats = Math.max(seats, config.minimumSeats)
    
    if (config.maximumSeats && effectiveSeats > config.maximumSeats) {
      throw new Error(`Exceeds maximum seats limit of ${config.maximumSeats}`)
    }

    let pricePerSeat = config.pricePerSeat

    // Apply volume discounts
    if (config.volumeDiscounts) {
      for (const discount of config.volumeDiscounts.sort((a, b) => b.threshold - a.threshold)) {
        if (effectiveSeats >= discount.threshold) {
          pricePerSeat = pricePerSeat * (1 - discount.discountPercentage / 100)
          break
        }
      }
    }

    let totalPrice = config.basePrice + (pricePerSeat * effectiveSeats)

    // Apply billing cycle discount for yearly
    if (context?.billingCycle === 'yearly') {
      totalPrice = totalPrice * 12 * 0.9 // 10% annual discount
    }

    return totalPrice
  }

  /**
   * Calculate usage-based price
   */
  private static calculateUsageBasedPrice(
    config: UsageBasedConfig,
    usage: Record<string, number>,
    context?: Partial<PricingContext>
  ): number {
    let totalPrice = config.basePrice

    // Calculate usage charges for each metric
    Object.entries(usage).forEach(([metric, amount]) => {
      let remainingUsage = Math.max(0, amount - (config.overage.freeAllowance || 0))
      
      // Apply tiered pricing
      for (const tier of config.tiers.sort((a, b) => a.from - b.from)) {
        if (remainingUsage <= 0) break
        
        const tierMin = tier.from
        const tierMax = tier.to || Infinity
        const tierUsage = Math.min(remainingUsage, tierMax - tierMin + 1)
        
        if (tierUsage > 0) {
          // Add flat fee if specified (only once per tier)
          if (tier.flatFee) {
            totalPrice += tier.flatFee
          }
          
          // Calculate usage charge for this tier
          totalPrice += tierUsage * tier.unitPrice
          remainingUsage -= tierUsage
        }
      }
      
      // Handle overage beyond all tiers
      if (remainingUsage > 0) {
        totalPrice += remainingUsage * config.overage.unitPrice
      }
    })

    return totalPrice
  }

  /**
   * Calculate tiered price
   */
  private static calculateTieredPrice(
    config: TieredConfig,
    usage: Record<string, number>,
    context?: Partial<PricingContext>
  ): number {
    // Find the appropriate tier based on highest usage metric
    const maxUsage = Math.max(...Object.values(usage), 0)
    
    const appropriateTier = config.tiers
      .sort((a, b) => a.maxUsage - b.maxUsage)
      .find(tier => maxUsage <= tier.maxUsage) || config.tiers[config.tiers.length - 1]

    let price = appropriateTier.price

    // Apply billing cycle discount for yearly
    if (context?.billingCycle === 'yearly') {
      price = price * 12 * 0.9 // 10% annual discount
    }

    return price
  }

  /**
   * Calculate hybrid price
   */
  private static calculateHybridPrice(
    config: HybridConfig,
    seats: number,
    usage: Record<string, number>,
    context?: Partial<PricingContext>
  ): number {
    // Start with base plan price
    const basePlan = config.basePlans[0] // Assume first plan is default
    let totalPrice = this.calculatePerSeatPrice(basePlan, seats, context)

    // Add addon prices
    if (context?.addOns) {
      context.addOns.forEach(addonId => {
        const addon = config.addOns.find(ao => ao.id === addonId)
        if (addon) {
          if (addon.type === 'usage') {
            // Calculate usage-based addon price
            const usageAmount = usage[addon.id] || 0
            totalPrice += usageAmount * addon.price
          } else {
            // Fixed price addon
            totalPrice += addon.price
          }
        }
      })
    }

    return totalPrice
  }

  /**
   * Apply discount rules
   */
  static applyDiscounts(
    basePrice: number,
    discountRules: DiscountRule[],
    context: PricingContext
  ): number {
    let finalPrice = basePrice
    const appliedDiscounts: DiscountRule[] = []

    // Sort discounts by value (highest first) for non-stackable
    const sortedDiscounts = discountRules.sort((a, b) => {
      if (a.type === 'percentage' && b.type === 'percentage') {
        return b.value - a.value
      }
      if (a.type === 'fixed' && b.type === 'fixed') {
        return b.value - a.value
      }
      // Prioritize percentage discounts for mixed types
      if (a.type === 'percentage') return -1
      if (b.type === 'percentage') return 1
      return 0
    })

    for (const discount of sortedDiscounts) {
      if (this.isDiscountApplicable(discount, context)) {
        if (discount.stackable || appliedDiscounts.length === 0) {
          const discountAmount = this.calculateDiscountAmount(discount, finalPrice)
          finalPrice = Math.max(0, finalPrice - discountAmount)
          appliedDiscounts.push(discount)
          
          // If discount is not stackable, stop here
          if (!discount.stackable && appliedDiscounts.length === 1) {
            break
          }
        }
      }
    }

    return finalPrice
  }

  /**
   * Check if discount is applicable
   */
  private static isDiscountApplicable(
    discount: DiscountRule,
    context: PricingContext
  ): boolean {
    const { conditions } = discount
    const now = new Date()

    // Check date validity
    if (discount.validFrom && now < discount.validFrom) return false
    if (discount.validUntil && now > discount.validUntil) return false

    // Check conditions
    if (conditions.annual_billing && context.billingCycle !== 'yearly') return false
    if (conditions.new_customer && context.customerType !== 'new') return false
    if (conditions.customer_type && !conditions.customer_type.includes(context.customerType || '')) return false
    if (conditions.min_seats && (context.seats || 1) < conditions.min_seats) return false
    if (conditions.promo_code && context.promoCode !== conditions.promo_code) return false

    return true
  }

  /**
   * Calculate discount amount
   */
  private static calculateDiscountAmount(discount: DiscountRule, price: number): number {
    switch (discount.type) {
      case 'percentage':
        return price * (discount.value / 100)
      case 'fixed':
        return Math.min(discount.value, price) // Don't allow negative prices
      case 'trial':
        return discount.value === 100 ? price : price * (discount.value / 100)
      default:
        return 0
    }
  }

  /**
   * Get pricing breakdown
   */
  static getPricingBreakdown(
    configuration: PricingConfiguration,
    context: PricingContext
  ): {
    basePrice: number
    seatPrice: number
    usagePrice: number
    addonPrice: number
    subtotal: number
    discounts: Array<{ name: string; amount: number; type: string }>
    total: number
    currency: string
    billingCycle: string
  } {
    const basePrice = this.calculatePrice(
      configuration,
      context.seats,
      context.usage,
      context
    )

    // This is a simplified breakdown - in a real implementation,
    // you'd want to track each component separately during calculation
    const breakdown = {
      basePrice: basePrice,
      seatPrice: 0, // Would be calculated separately
      usagePrice: 0, // Would be calculated separately
      addonPrice: 0, // Would be calculated separately
      subtotal: basePrice,
      discounts: [] as Array<{ name: string; amount: number; type: string }>,
      total: basePrice,
      currency: 'USD', // Would come from configuration
      billingCycle: context.billingCycle || 'monthly'
    }

    // Apply discounts if any
    const discounts = configuration.configuration_data.discounts || []
    if (discounts.length > 0) {
      const discountedPrice = this.applyDiscounts(basePrice, discounts, context)
      const totalDiscount = basePrice - discountedPrice
      
      if (totalDiscount > 0) {
        breakdown.discounts.push({
          name: 'Applied Discounts',
          amount: totalDiscount,
          type: 'combined'
        })
        breakdown.total = discountedPrice
      }
    }

    return breakdown
  }

  /**
   * Validate pricing configuration
   */
  static validateConfiguration(configuration: PricingConfiguration): {
    isValid: boolean
    errors: string[]
    warnings: string[]
  } {
    const errors: string[] = []
    const warnings: string[] = []

    // Validate required fields
    if (!configuration.pricing_model) {
      errors.push('Pricing model is required')
    }

    if (!configuration.configuration_data) {
      errors.push('Configuration data is required')
    }

    // Model-specific validation
    if (configuration.pricing_model === 'per_seat') {
      const config = configuration.configuration_data as PerSeatConfig
      if (!config.pricePerSeat || config.pricePerSeat <= 0) {
        errors.push('Price per seat must be greater than 0')
      }
      if (!config.minimumSeats || config.minimumSeats < 1) {
        errors.push('Minimum seats must be at least 1')
      }
    }

    if (configuration.pricing_model === 'usage_based') {
      const config = configuration.configuration_data as UsageBasedConfig
      if (!config.tiers || config.tiers.length === 0) {
        errors.push('Usage-based pricing requires at least one tier')
      }
    }

    // General validations
    if (configuration.configuration_data.basePrice && configuration.configuration_data.basePrice < 0) {
      errors.push('Base price cannot be negative')
    }

    // Warnings
    if (configuration.pricing_model === 'fixed' && !configuration.configuration_data.basePrice) {
      warnings.push('Fixed pricing without base price may result in zero cost')
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    }
  }

  /**
   * Create default configuration for pricing model
   */
  static createDefaultConfiguration(
    model: 'fixed' | 'per_seat' | 'usage_based' | 'tiered' | 'hybrid',
    organizationId: string
  ): Partial<PricingConfiguration> {
    const baseConfig: Partial<PricingConfiguration> = {
      organization_id: organizationId,
      pricing_model: model,
      is_active: true
    }

    switch (model) {
      case 'fixed':
        return {
          ...baseConfig,
          name: 'Fixed Pricing',
          configuration_data: {
            basePrice: 29,
            currency: 'USD',
            billingCycle: 'monthly',
            features: [],
            limits: {}
          }
        }

      case 'per_seat':
        return {
          ...baseConfig,
          name: 'Per-Seat Pricing',
          configuration_data: {
            basePrice: 0,
            pricePerSeat: 10,
            minimumSeats: 1,
            currency: 'USD',
            billingCycle: 'monthly',
            features: [],
            limits: {},
            volumeDiscounts: [
              { threshold: 10, discountPercentage: 10 },
              { threshold: 50, discountPercentage: 20 }
            ]
          }
        }

      case 'usage_based':
        return {
          ...baseConfig,
          name: 'Usage-Based Pricing',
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
          }
        }

      default:
        return baseConfig
    }
  }
}