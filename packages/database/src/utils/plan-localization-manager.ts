import type { PlanLocalization } from '../types'
import { CurrencyManager } from './currency-manager'

export interface LocalizationContext {
  planId: string
  locale: string
  currency: string
  countryCode?: string
}

export interface LocalizedFeature {
  name: string
  description?: string
  category?: string
  highlight?: boolean
}

export interface LocalizedPricing {
  price: number
  formattedPrice: string
  currency: string
  originalPrice?: number
  discount?: {
    amount: number
    percentage: number
    reason: string
  }
}

export interface PlanLocalizationData {
  localized_name: string
  localized_description: string
  localized_features: LocalizedFeature[]
  custom_pricing_overrides: {
    price?: number
    currency?: string
    discountPercentage?: number
    seasonalAdjustment?: number
  }
  marketing_messages?: {
    headline?: string
    subheadline?: string
    ctaText?: string
    badges?: string[]
    testimonials?: Array<{
      text: string
      author: string
      company?: string
    }>
  }
  legal_disclaimers?: {
    terms?: string
    privacy?: string
    refund?: string
    dataProcessing?: string
  }
  ui_customizations?: {
    colorScheme?: string
    iconSet?: string
    layout?: 'compact' | 'detailed' | 'comparison'
  }
}

export class PlanLocalizationManager {
  private static localizationCache = new Map<string, PlanLocalization>()

  /**
   * Get localized plan data
   */
  static getLocalizedPlan(
    localizations: PlanLocalization[],
    context: LocalizationContext
  ): PlanLocalization | null {
    const cacheKey = `${context.planId}-${context.locale}-${context.currency}`
    
    // Check cache first
    if (this.localizationCache.has(cacheKey)) {
      return this.localizationCache.get(cacheKey)!
    }

    // Find exact match
    let localization = localizations.find(loc => 
      loc.plan_id === context.planId &&
      loc.locale === context.locale &&
      loc.currency === context.currency &&
      loc.is_active
    )

    // Fallback to same currency, different locale
    if (!localization) {
      localization = localizations.find(loc =>
        loc.plan_id === context.planId &&
        loc.currency === context.currency &&
        loc.is_active
      )
    }

    // Fallback to same locale, different currency
    if (!localization) {
      localization = localizations.find(loc =>
        loc.plan_id === context.planId &&
        loc.locale === context.locale &&
        loc.is_active
      )
    }

    // Fallback to English locale
    if (!localization) {
      localization = localizations.find(loc =>
        loc.plan_id === context.planId &&
        loc.locale.startsWith('en') &&
        loc.is_active
      )
    }

    if (localization) {
      this.localizationCache.set(cacheKey, localization)
    }

    return localization || null
  }

  /**
   * Format localized pricing
   */
  static formatLocalizedPrice(
    localization: PlanLocalization,
    basePrice: number,
    countryCode?: string
  ): LocalizedPricing {
    const customPrice = localization.custom_pricing_overrides?.price
    const discountPercentage = localization.custom_pricing_overrides?.discountPercentage || 0
    const seasonalAdjustment = localization.custom_pricing_overrides?.seasonalAdjustment || 0
    
    // Calculate final price
    let finalPrice = customPrice || basePrice
    
    // Apply seasonal adjustment
    if (seasonalAdjustment !== 0) {
      finalPrice = finalPrice * (1 + seasonalAdjustment / 100)
    }

    // Apply discount
    let discount: LocalizedPricing['discount']
    if (discountPercentage > 0) {
      const discountAmount = finalPrice * (discountPercentage / 100)
      finalPrice -= discountAmount
      discount = {
        amount: discountAmount,
        percentage: discountPercentage,
        reason: this.getDiscountReason(localization.locale, discountPercentage)
      }
    }

    // Apply geographic pricing if supported
    if (countryCode) {
      const geographicPricing = CurrencyManager.applyGeographicPricing(
        finalPrice,
        'USD',
        localization.currency,
        countryCode
      )
      finalPrice = geographicPricing.finalPrice
    }

    const formattedPrice = CurrencyManager.formatPrice(
      finalPrice,
      localization.currency,
      localization.locale
    )

    return {
      price: finalPrice,
      formattedPrice,
      currency: localization.currency,
      originalPrice: customPrice ? basePrice : undefined,
      discount
    }
  }

  /**
   * Get localized features with proper formatting
   */
  static getLocalizedFeatures(
    localization: PlanLocalization,
    fallbackFeatures: string[] = []
  ): LocalizedFeature[] {
    if (localization.localized_features && localization.localized_features.length > 0) {
      return localization.localized_features.map(feature => ({
        name: feature.name,
        description: feature.description,
        category: feature.category || 'general',
        highlight: feature.highlight || false
      }))
    }

    // Fallback to basic feature list
    return fallbackFeatures.map(feature => ({
      name: feature,
      category: 'general',
      highlight: false
    }))
  }

  /**
   * Get marketing messages with locale-appropriate content
   */
  static getMarketingMessages(
    localization: PlanLocalization,
    planName: string
  ): PlanLocalizationData['marketing_messages'] {
    const data = localization as any as PlanLocalizationData
    
    if (data.marketing_messages) {
      return data.marketing_messages
    }

    // Generate default marketing messages based on locale
    return this.generateDefaultMarketingMessages(localization.locale, planName)
  }

  /**
   * Get legal disclaimers for the locale
   */
  static getLegalDisclaimers(
    localization: PlanLocalization
  ): PlanLocalizationData['legal_disclaimers'] {
    const data = localization as any as PlanLocalizationData
    
    if (data.legal_disclaimers) {
      return data.legal_disclaimers
    }

    // Generate default legal disclaimers based on locale
    return this.generateDefaultLegalDisclaimers(localization.locale)
  }

  /**
   * Validate localization data
   */
  static validateLocalization(localization: PlanLocalization): {
    isValid: boolean
    errors: string[]
    warnings: string[]
  } {
    const errors: string[] = []
    const warnings: string[] = []

    // Required fields
    if (!localization.plan_id) {
      errors.push('Plan ID is required')
    }

    if (!localization.locale) {
      errors.push('Locale is required')
    }

    if (!localization.currency) {
      errors.push('Currency is required')
    }

    if (!localization.localized_name || localization.localized_name.trim() === '') {
      errors.push('Localized name is required')
    }

    // Validate locale format
    if (localization.locale && !this.isValidLocale(localization.locale)) {
      errors.push('Invalid locale format. Expected format: language-COUNTRY (e.g., en-US)')
    }

    // Validate currency
    if (localization.currency && !CurrencyManager.isCurrencySupported(localization.currency)) {
      warnings.push(`Currency ${localization.currency} may not be fully supported`)
    }

    // Validate features
    if (localization.localized_features) {
      localization.localized_features.forEach((feature, index) => {
        if (!feature.name || feature.name.trim() === '') {
          errors.push(`Feature at index ${index} must have a name`)
        }
      })
    }

    // Validate pricing overrides
    if (localization.custom_pricing_overrides) {
      const overrides = localization.custom_pricing_overrides
      if (overrides.price !== undefined && overrides.price < 0) {
        errors.push('Custom price cannot be negative')
      }
      if (overrides.discountPercentage !== undefined && 
          (overrides.discountPercentage < 0 || overrides.discountPercentage > 100)) {
        errors.push('Discount percentage must be between 0 and 100')
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    }
  }

  /**
   * Create default localization for a plan
   */
  static createDefaultLocalization(
    planId: string,
    planName: string,
    planDescription: string,
    features: string[],
    locale: string = 'en-US',
    currency: string = 'USD'
  ): Partial<PlanLocalization> {
    return {
      plan_id: planId,
      locale,
      currency,
      localized_name: planName,
      localized_description: planDescription,
      localized_features: features.map(feature => ({
        name: feature,
        category: 'general',
        highlight: false
      })),
      custom_pricing_overrides: {},
      is_active: true
    }
  }

  /**
   * Get supported locales
   */
  static getSupportedLocales(): Array<{
    code: string
    name: string
    nativeName: string
    currency: string
    rtl: boolean
  }> {
    return [
      { code: 'en-US', name: 'English (US)', nativeName: 'English', currency: 'USD', rtl: false },
      { code: 'en-GB', name: 'English (UK)', nativeName: 'English', currency: 'GBP', rtl: false },
      { code: 'de-DE', name: 'German', nativeName: 'Deutsch', currency: 'EUR', rtl: false },
      { code: 'fr-FR', name: 'French', nativeName: 'Français', currency: 'EUR', rtl: false },
      { code: 'es-ES', name: 'Spanish', nativeName: 'Español', currency: 'EUR', rtl: false },
      { code: 'it-IT', name: 'Italian', nativeName: 'Italiano', currency: 'EUR', rtl: false },
      { code: 'pt-BR', name: 'Portuguese (Brazil)', nativeName: 'Português', currency: 'BRL', rtl: false },
      { code: 'ja-JP', name: 'Japanese', nativeName: '日本語', currency: 'JPY', rtl: false },
      { code: 'ko-KR', name: 'Korean', nativeName: '한국어', currency: 'KRW', rtl: false },
      { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', currency: 'CNY', rtl: false },
      { code: 'zh-HK', name: 'Chinese (Hong Kong)', nativeName: '繁體中文', currency: 'HKD', rtl: false },
      { code: 'ar-SA', name: 'Arabic', nativeName: 'العربية', currency: 'SAR', rtl: true },
      { code: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', currency: 'INR', rtl: false },
      { code: 'ru-RU', name: 'Russian', nativeName: 'Русский', currency: 'RUB', rtl: false }
    ]
  }

  /**
   * Detect locale from browser/request headers
   */
  static detectLocale(
    acceptLanguage?: string,
    countryCode?: string,
    fallback: string = 'en-US'
  ): string {
    if (acceptLanguage) {
      const languages = acceptLanguage
        .split(',')
        .map(lang => lang.split(';')[0].trim())
        .map(lang => lang.replace('_', '-'))

      const supportedLocales = this.getSupportedLocales().map(l => l.code)
      
      for (const lang of languages) {
        // Try exact match first
        if (supportedLocales.includes(lang)) {
          return lang
        }
        
        // Try language-only match
        const langOnly = lang.split('-')[0]
        const localeMatch = supportedLocales.find(locale => 
          locale.startsWith(langOnly + '-')
        )
        if (localeMatch) {
          return localeMatch
        }
      }
    }

    // Fallback to country-based detection
    if (countryCode) {
      const countryLocaleMap: Record<string, string> = {
        'US': 'en-US',
        'GB': 'en-GB',
        'CA': 'en-US',
        'AU': 'en-GB',
        'DE': 'de-DE',
        'FR': 'fr-FR',
        'ES': 'es-ES',
        'IT': 'it-IT',
        'BR': 'pt-BR',
        'JP': 'ja-JP',
        'KR': 'ko-KR',
        'CN': 'zh-CN',
        'HK': 'zh-HK',
        'SA': 'ar-SA',
        'IN': 'hi-IN',
        'RU': 'ru-RU'
      }

      return countryLocaleMap[countryCode.toUpperCase()] || fallback
    }

    return fallback
  }

  /**
   * Check if locale format is valid
   */
  private static isValidLocale(locale: string): boolean {
    return /^[a-z]{2}-[A-Z]{2}$/.test(locale)
  }

  /**
   * Get discount reason text based on locale
   */
  private static getDiscountReason(locale: string, percentage: number): string {
    const messages: Record<string, string> = {
      'en-US': `${percentage}% off`,
      'en-GB': `${percentage}% off`,
      'de-DE': `${percentage}% Rabatt`,
      'fr-FR': `${percentage}% de réduction`,
      'es-ES': `${percentage}% de descuento`,
      'it-IT': `${percentage}% di sconto`,
      'pt-BR': `${percentage}% de desconto`,
      'ja-JP': `${percentage}%オフ`,
      'ko-KR': `${percentage}% 할인`,
      'zh-CN': `${percentage}%折扣`,
      'zh-HK': `${percentage}%折扣`,
      'ar-SA': `خصم ${percentage}%`,
      'hi-IN': `${percentage}% छूट`,
      'ru-RU': `Скидка ${percentage}%`
    }

    return messages[locale] || messages['en-US']
  }

  /**
   * Generate default marketing messages
   */
  private static generateDefaultMarketingMessages(
    locale: string,
    planName: string
  ): PlanLocalizationData['marketing_messages'] {
    const templates: Record<string, any> = {
      'en-US': {
        headline: `Choose ${planName}`,
        subheadline: 'The perfect plan for your needs',
        ctaText: 'Get Started',
        badges: ['Popular', 'Best Value', 'Recommended']
      },
      'de-DE': {
        headline: `${planName} wählen`,
        subheadline: 'Der perfekte Plan für Ihre Bedürfnisse',
        ctaText: 'Jetzt starten',
        badges: ['Beliebt', 'Bester Wert', 'Empfohlen']
      },
      'fr-FR': {
        headline: `Choisir ${planName}`,
        subheadline: 'Le plan parfait pour vos besoins',
        ctaText: 'Commencer',
        badges: ['Populaire', 'Meilleure valeur', 'Recommandé']
      }
    }

    return templates[locale] || templates['en-US']
  }

  /**
   * Generate default legal disclaimers
   */
  private static generateDefaultLegalDisclaimers(
    locale: string
  ): PlanLocalizationData['legal_disclaimers'] {
    const templates: Record<string, any> = {
      'en-US': {
        terms: 'Subject to terms and conditions',
        privacy: 'Your privacy is protected',
        refund: '30-day money-back guarantee'
      },
      'de-DE': {
        terms: 'Vorbehaltlich der Geschäftsbedingungen',
        privacy: 'Ihre Privatsphäre ist geschützt',
        refund: '30-tägige Geld-zurück-Garantie'
      }
    }

    return templates[locale] || templates['en-US']
  }
}