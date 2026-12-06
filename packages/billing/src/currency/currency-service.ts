import { getSupabaseBrowserClient } from '@nextsaas/supabase'
import { CurrencyManager } from '@nextsaas/database'
import type { CurrencyExchangeRate, LocalizedPricing, CurrencyConfig } from '@nextsaas/database'

export interface ExchangeRateProvider {
  name: string
  fetchRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>>
  isAvailable(): boolean
  getRateLimit(): { requestsPerHour: number; remaining: number }
}

export interface CurrencyDetectionResult {
  detectedCurrency: string
  confidence: number
  detectionMethods: string[]
  fallbackCurrency: string
  countryCode?: string
  ipBasedCurrency?: string
  browserCurrency?: string
  geoLocationCurrency?: string
}

export interface PricingLocalizationOptions {
  organizationId: string
  basePrice: number
  baseCurrency: string
  targetCurrency?: string
  countryCode?: string
  customerContext?: {
    customerType?: 'individual' | 'business' | 'enterprise'
    planType?: string
    orderValue?: number
    isReturningCustomer?: boolean
  }
  forceRefreshRates?: boolean
  includeAlternatives?: boolean
}

export interface PricingLocalizationResult {
  primary: LocalizedPricing & { currencyCode: string }
  alternatives?: Array<LocalizedPricing & { currencyCode: string }>
  detectionInfo: CurrencyDetectionResult
  rateSourceInfo: {
    provider: string
    lastUpdated: string
    isRealTime: boolean
  }
  recommendations: {
    recommendedCurrency: string
    reason: string
    savings?: number
  }
}

export class CurrencyService {
  private supabase = getSupabaseBrowserClient()
  private exchangeRateProviders: ExchangeRateProvider[] = []
  private rateCache = new Map<string, { rates: Record<string, number>; timestamp: number }>()
  private readonly CACHE_DURATION = 5 * 60 * 1000 // 5 minutes

  constructor() {
    this.initializeProviders()
  }

  /**
   * Initialize exchange rate providers
   */
  private initializeProviders() {
    // Add ExchangeRate-API provider
    this.exchangeRateProviders.push(new ExchangeRateAPIProvider())
    
    // Add Fixer.io provider as backup
    this.exchangeRateProviders.push(new FixerProvider())
    
    // Add database provider as ultimate fallback
    this.exchangeRateProviders.push(new DatabaseProvider(this.supabase))
  }

  /**
   * Detect user's preferred currency
   */
  async detectCurrency(
    ipAddress?: string,
    acceptLanguage?: string,
    userAgent?: string,
    countryCode?: string
  ): Promise<CurrencyDetectionResult> {
    const detectionMethods: string[] = []
    let detectedCurrency = 'USD'
    let confidence = 0

    // Method 1: Country code (highest confidence)
    let countryBasedCurrency: string | undefined
    if (countryCode) {
      countryBasedCurrency = CurrencyManager.detectCurrencyFromCountry(countryCode)
      if (countryBasedCurrency && countryBasedCurrency !== 'USD') {
        detectedCurrency = countryBasedCurrency
        confidence = 90
        detectionMethods.push('country_code')
      }
    }

    // Method 2: IP geolocation (medium confidence)
    let ipBasedCurrency: string | undefined
    if (ipAddress && !countryCode) {
      try {
        const geoData = await this.getGeolocationFromIP(ipAddress)
        if (geoData.country) {
          ipBasedCurrency = CurrencyManager.detectCurrencyFromCountry(geoData.country)
          if (ipBasedCurrency && confidence < 70) {
            detectedCurrency = ipBasedCurrency
            confidence = 70
            detectionMethods.push('ip_geolocation')
          }
        }
      } catch (error) {
        console.error('IP geolocation failed:', error)
      }
    }

    // Method 3: Browser language (low confidence)
    let browserCurrency: string | undefined
    if (acceptLanguage) {
      const locales = acceptLanguage.split(',').map(lang => lang.split(';')[0].trim())
      for (const locale of locales) {
        const localeCurrency = this.getCurrencyFromLocale(locale)
        if (localeCurrency && confidence < 50) {
          browserCurrency = localeCurrency
          detectedCurrency = localeCurrency
          confidence = 50
          detectionMethods.push('browser_language')
          break
        }
      }
    }

    // Method 4: Browser timezone (very low confidence)
    if (typeof window !== 'undefined' && confidence < 30) {
      try {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
        const timezoneCurrency = this.getCurrencyFromTimezone(timezone)
        if (timezoneCurrency) {
          detectedCurrency = timezoneCurrency
          confidence = 30
          detectionMethods.push('browser_timezone')
        }
      } catch (error) {
        console.error('Timezone detection failed:', error)
      }
    }

    return {
      detectedCurrency,
      confidence,
      detectionMethods,
      fallbackCurrency: 'USD',
      countryCode,
      ipBasedCurrency,
      browserCurrency,
      geoLocationCurrency: countryBasedCurrency
    }
  }

  /**
   * Get comprehensive pricing localization
   */
  async getPricingLocalization(
    options: PricingLocalizationOptions
  ): Promise<PricingLocalizationResult> {
    const {
      basePrice,
      baseCurrency,
      targetCurrency,
      countryCode,
      customerContext,
      forceRefreshRates = false,
      includeAlternatives = false
    } = options

    // Detect currency if not provided
    let finalCurrency = targetCurrency
    let detectionInfo: CurrencyDetectionResult

    if (!finalCurrency) {
      detectionInfo = await this.detectCurrency(undefined, undefined, undefined, countryCode)
      finalCurrency = detectionInfo.detectedCurrency
    } else {
      detectionInfo = {
        detectedCurrency: finalCurrency,
        confidence: 100,
        detectionMethods: ['explicit'],
        fallbackCurrency: 'USD',
        countryCode
      }
    }

    // Get exchange rates
    const exchangeRates = await this.getExchangeRates(
      baseCurrency,
      [finalCurrency],
      forceRefreshRates
    )

    // Apply geographic pricing
    const finalCountryCode = countryCode || 
      CurrencyManager.getCurrencyConfig(finalCurrency)?.regions[0] || 'US'

    let primaryPricing = CurrencyManager.applyGeographicPricing(
      basePrice,
      baseCurrency,
      finalCurrency,
      finalCountryCode,
      customerContext
    )

    // Apply exchange rate conversion
    if (baseCurrency !== finalCurrency && exchangeRates[finalCurrency]) {
      const convertedPrice = await CurrencyManager.convertPrice(
        basePrice,
        baseCurrency,
        finalCurrency,
        [{ 
          base_currency: baseCurrency, 
          target_currency: finalCurrency, 
          exchange_rate: exchangeRates[finalCurrency],
          rate_date: new Date().toISOString().split('T')[0],
          source: 'api',
          provider: 'currency_service',
          status: 'active'
        }]
      )
      
      primaryPricing = {
        ...primaryPricing,
        convertedPrice,
        exchangeRate: exchangeRates[finalCurrency]
      }
    }

    // Get alternatives if requested
    let alternatives: Array<LocalizedPricing & { currencyCode: string }> | undefined
    if (includeAlternatives) {
      const alternativeCurrencies = this.getAlternativeCurrencies(finalCurrency, finalCountryCode)
      const altRates = await this.getExchangeRates(baseCurrency, alternativeCurrencies, forceRefreshRates)
      
      alternatives = alternativeCurrencies.map(currencyCode => {
        const altCountry = CurrencyManager.getCurrencyConfig(currencyCode)?.regions[0] || finalCountryCode
        let altPricing = CurrencyManager.applyGeographicPricing(
          basePrice,
          baseCurrency,
          currencyCode,
          altCountry,
          customerContext
        )

        if (baseCurrency !== currencyCode && altRates[currencyCode]) {
          altPricing.exchangeRate = altRates[currencyCode]
        }

        return {
          ...altPricing,
          currencyCode
        }
      })
    }

    // Generate recommendations
    const recommendations = this.generateCurrencyRecommendations(
      primaryPricing,
      alternatives,
      customerContext
    )

    // Rate source info
    const rateSourceInfo = {
      provider: this.getActiveProvider()?.name || 'database',
      lastUpdated: new Date().toISOString(),
      isRealTime: !this.isFromCache(baseCurrency, [finalCurrency])
    }

    return {
      primary: { ...primaryPricing, currencyCode: finalCurrency },
      alternatives,
      detectionInfo,
      rateSourceInfo,
      recommendations
    }
  }

  /**
   * Get exchange rates with caching and fallback
   */
  async getExchangeRates(
    baseCurrency: string,
    targetCurrencies: string[],
    forceRefresh = false
  ): Promise<Record<string, number>> {
    const cacheKey = `${baseCurrency}-${targetCurrencies.sort().join(',')}`
    
    // Check cache first
    if (!forceRefresh && this.rateCache.has(cacheKey)) {
      const cached = this.rateCache.get(cacheKey)!
      if (Date.now() - cached.timestamp < this.CACHE_DURATION) {
        return cached.rates
      }
    }

    // Try each provider
    for (const provider of this.exchangeRateProviders) {
      try {
        if (provider.isAvailable()) {
          const rates = await provider.fetchRates(baseCurrency, targetCurrencies)
          
          // Cache the results
          this.rateCache.set(cacheKey, {
            rates,
            timestamp: Date.now()
          })

          // Update database
          await this.updateDatabaseRates(baseCurrency, rates, provider.name)
          
          return rates
        }
      } catch (error) {
        console.error(`Provider ${provider.name} failed:`, error)
        continue
      }
    }

    // Ultimate fallback to database
    return this.getDatabaseRates(baseCurrency, targetCurrencies)
  }

  /**
   * Sync exchange rates to database
   */
  async syncExchangeRates(
    provider?: string,
    baseCurrencies: string[] = ['USD'],
    targetCurrencies?: string[]
  ): Promise<{ success: boolean; ratesUpdated: number; errors: string[] }> {
    const errors: string[] = []
    let ratesUpdated = 0

    const targets = targetCurrencies || 
      CurrencyManager.getSupportedCurrencies().map(c => c.code)

    for (const baseCurrency of baseCurrencies) {
      try {
        const rates = await this.getExchangeRates(baseCurrency, targets, true)
        
        for (const [targetCurrency, rate] of Object.entries(rates)) {
          try {
            await this.supabase
              .from('currency_exchange_rates')
              .upsert({
                base_currency: baseCurrency,
                target_currency: targetCurrency,
                exchange_rate: rate,
                rate_date: new Date().toISOString().split('T')[0],
                source: 'api',
                provider: provider || 'auto',
                status: 'active'
              }, {
                onConflict: 'base_currency,target_currency,rate_date'
              })
            
            ratesUpdated++
          } catch (error) {
            errors.push(`Failed to update ${baseCurrency}/${targetCurrency}: ${error}`)
          }
        }
      } catch (error) {
        errors.push(`Failed to fetch rates for ${baseCurrency}: ${error}`)
      }
    }

    return {
      success: errors.length === 0,
      ratesUpdated,
      errors
    }
  }

  /**
   * Get currency conversion history
   */
  async getCurrencyHistory(
    baseCurrency: string,
    targetCurrency: string,
    days: number = 30
  ): Promise<Array<{ date: string; rate: number; source: string }>> {
    try {
      const startDate = new Date()
      startDate.setDate(startDate.getDate() - days)

      const { data, error } = await this.supabase
        .from('currency_exchange_rates')
        .select('rate_date, exchange_rate, provider')
        .eq('base_currency', baseCurrency)
        .eq('target_currency', targetCurrency)
        .gte('rate_date', startDate.toISOString().split('T')[0])
        .order('rate_date', { ascending: true })

      if (error) throw error

      return (data || []).map(row => ({
        date: row.rate_date,
        rate: row.exchange_rate,
        source: row.provider
      }))
    } catch (error) {
      console.error('Error fetching currency history:', error)
      return []
    }
  }

  // Helper methods
  private async getGeolocationFromIP(ipAddress: string): Promise<{ country?: string; city?: string }> {
    // This would integrate with a real IP geolocation service
    // For now, return mock data
    return { country: 'US', city: 'New York' }
  }

  private getCurrencyFromLocale(locale: string): string | undefined {
    const localeToCurrency: Record<string, string> = {
      'en-US': 'USD',
      'en-GB': 'GBP',
      'en-CA': 'CAD',
      'en-AU': 'AUD',
      'de': 'EUR',
      'de-DE': 'EUR',
      'fr': 'EUR',
      'fr-FR': 'EUR',
      'es': 'EUR',
      'es-ES': 'EUR',
      'it': 'EUR',
      'it-IT': 'EUR',
      'ja': 'JPY',
      'ja-JP': 'JPY',
      'pt-BR': 'BRL',
      'es-MX': 'MXN',
      'hi-IN': 'INR',
      'en-IN': 'INR',
      'zh-CN': 'CNY',
      'en-SG': 'SGD'
    }

    return localeToCurrency[locale] || localeToCurrency[locale.split('-')[0]]
  }

  private getCurrencyFromTimezone(timezone: string): string | undefined {
    const timezoneToCurrency: Record<string, string> = {
      'America/New_York': 'USD',
      'America/Los_Angeles': 'USD',
      'America/Chicago': 'USD',
      'Europe/London': 'GBP',
      'Europe/Berlin': 'EUR',
      'Europe/Paris': 'EUR',
      'Europe/Rome': 'EUR',
      'Europe/Madrid': 'EUR',
      'Asia/Tokyo': 'JPY',
      'Asia/Singapore': 'SGD',
      'Australia/Sydney': 'AUD',
      'America/Sao_Paulo': 'BRL',
      'America/Mexico_City': 'MXN',
      'Asia/Kolkata': 'INR'
    }

    return timezoneToCurrency[timezone]
  }

  private getAlternativeCurrencies(primaryCurrency: string, countryCode: string): string[] {
    const alternatives = new Set<string>()
    
    // Always include USD as alternative if not primary
    if (primaryCurrency !== 'USD') {
      alternatives.add('USD')
    }

    // Add regional alternatives
    const regionAlternatives: Record<string, string[]> = {
      'EUR': ['GBP', 'CHF'],
      'GBP': ['EUR', 'USD'],
      'CAD': ['USD'],
      'AUD': ['USD', 'SGD'],
      'JPY': ['USD', 'SGD'],
      'BRL': ['USD'],
      'MXN': ['USD'],
      'INR': ['USD', 'SGD'],
      'SGD': ['USD', 'AUD']
    }

    const alts = regionAlternatives[primaryCurrency] || []
    alts.forEach(curr => alternatives.add(curr))

    return Array.from(alternatives).slice(0, 3) // Limit to 3 alternatives
  }

  private generateCurrencyRecommendations(
    primary: LocalizedPricing,
    alternatives?: Array<LocalizedPricing & { currencyCode: string }>,
    customerContext?: any
  ) {
    let recommendedCurrency = primary.currency
    let reason = 'Detected as your local currency'
    let savings: number | undefined

    if (alternatives && alternatives.length > 0) {
      // Find the currency with best value
      const bestValue = alternatives.reduce((best, alt) => 
        alt.finalPrice < best.finalPrice ? alt : best, 
        { ...primary, currencyCode: primary.currency }
      )

      if (bestValue.finalPrice < primary.finalPrice) {
        recommendedCurrency = bestValue.currencyCode
        savings = primary.finalPrice - bestValue.finalPrice
        reason = `Save ${CurrencyManager.formatPrice(savings, primary.currency)} by switching currencies`
      }
    }

    return {
      recommendedCurrency,
      reason,
      savings
    }
  }

  private async updateDatabaseRates(
    baseCurrency: string,
    rates: Record<string, number>,
    provider: string
  ): Promise<void> {
    try {
      const rateRecords = Object.entries(rates).map(([targetCurrency, rate]) => ({
        base_currency: baseCurrency,
        target_currency: targetCurrency,
        exchange_rate: rate,
        rate_date: new Date().toISOString().split('T')[0],
        source: 'api',
        provider,
        status: 'active'
      }))

      await this.supabase
        .from('currency_exchange_rates')
        .upsert(rateRecords, {
          onConflict: 'base_currency,target_currency,rate_date'
        })
    } catch (error) {
      console.error('Error updating database rates:', error)
    }
  }

  private async getDatabaseRates(
    baseCurrency: string,
    targetCurrencies: string[]
  ): Promise<Record<string, number>> {
    try {
      const { data, error } = await this.supabase
        .from('currency_exchange_rates')
        .select('target_currency, exchange_rate')
        .eq('base_currency', baseCurrency)
        .in('target_currency', targetCurrencies)
        .eq('status', 'active')
        .order('rate_date', { ascending: false })

      if (error) throw error

      const rates: Record<string, number> = {}
      data?.forEach(row => {
        if (!rates[row.target_currency]) {
          rates[row.target_currency] = row.exchange_rate
        }
      })

      return rates
    } catch (error) {
      console.error('Error fetching database rates:', error)
      return {}
    }
  }

  private getActiveProvider(): ExchangeRateProvider | undefined {
    return this.exchangeRateProviders.find(p => p.isAvailable())
  }

  private isFromCache(baseCurrency: string, targetCurrencies: string[]): boolean {
    const cacheKey = `${baseCurrency}-${targetCurrencies.sort().join(',')}`
    const cached = this.rateCache.get(cacheKey)
    return cached ? (Date.now() - cached.timestamp < this.CACHE_DURATION) : false
  }
}

// Exchange Rate Providers
class ExchangeRateAPIProvider implements ExchangeRateProvider {
  name = 'ExchangeRate-API'
  private requestsRemaining = 1500

  async fetchRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    if (this.requestsRemaining <= 0) {
      throw new Error('Rate limit exceeded')
    }

    try {
      const response = await fetch(
        `https://api.exchangerate-api.com/v4/latest/${baseCurrency}`
      )
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const data = await response.json()
      this.requestsRemaining--

      const rates: Record<string, number> = {}
      targetCurrencies.forEach(currency => {
        if (data.rates[currency]) {
          rates[currency] = data.rates[currency]
        }
      })

      return rates
    } catch (error) {
      throw new Error(`ExchangeRate-API error: ${error}`)
    }
  }

  isAvailable(): boolean {
    return this.requestsRemaining > 0
  }

  getRateLimit() {
    return {
      requestsPerHour: 1500,
      remaining: this.requestsRemaining
    }
  }
}

class FixerProvider implements ExchangeRateProvider {
  name = 'Fixer.io'
  private apiKey = process.env.FIXER_API_KEY
  private requestsRemaining = 100

  async fetchRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    if (!this.apiKey || this.requestsRemaining <= 0) {
      throw new Error('Fixer API not available')
    }

    try {
      const symbols = targetCurrencies.join(',')
      const response = await fetch(
        `https://api.fixer.io/latest?access_key=${this.apiKey}&base=${baseCurrency}&symbols=${symbols}`
      )
      
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error?.info || 'Fixer API error')
      }

      this.requestsRemaining--
      return data.rates
    } catch (error) {
      throw new Error(`Fixer error: ${error}`)
    }
  }

  isAvailable(): boolean {
    return !!this.apiKey && this.requestsRemaining > 0
  }

  getRateLimit() {
    return {
      requestsPerHour: 100,
      remaining: this.requestsRemaining
    }
  }
}

class DatabaseProvider implements ExchangeRateProvider {
  name = 'Database'
  
  constructor(private supabase: any) {}

  async fetchRates(baseCurrency: string, targetCurrencies: string[]): Promise<Record<string, number>> {
    try {
      const { data, error } = await this.supabase
        .from('currency_exchange_rates')
        .select('target_currency, exchange_rate')
        .eq('base_currency', baseCurrency)
        .in('target_currency', targetCurrencies)
        .eq('status', 'active')
        .order('rate_date', { ascending: false })

      if (error) throw error

      const rates: Record<string, number> = {}
      data?.forEach((row: any) => {
        if (!rates[row.target_currency]) {
          rates[row.target_currency] = row.exchange_rate
        }
      })

      return rates
    } catch (error) {
      throw new Error(`Database error: ${error}`)
    }
  }

  isAvailable(): boolean {
    return true
  }

  getRateLimit() {
    return {
      requestsPerHour: Infinity,
      remaining: Infinity
    }
  }
}