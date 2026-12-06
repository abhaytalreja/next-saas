import { useState, useEffect, useCallback, useMemo } from 'react'
import { CurrencyService } from '../currency/currency-service'
import { CurrencyManager } from '@nextsaas/database'
import type { 
  PricingLocalizationOptions, 
  PricingLocalizationResult,
  CurrencyDetectionResult,
  CurrencyConfig 
} from '@nextsaas/database'

export interface UseCurrencyOptions {
  organizationId: string
  detectUserCurrency?: boolean
  defaultCurrency?: string
  autoRefreshRates?: boolean
  refreshInterval?: number
}

export interface CurrencyHookResult {
  currentCurrency: string
  supportedCurrencies: CurrencyConfig[]
  exchangeRates: Record<string, number>
  isLoading: boolean
  error: string | null
  changeCurrency: (currencyCode: string) => void
  detectCurrency: () => Promise<CurrencyDetectionResult>
  formatPrice: (amount: number, currency?: string) => string
  convertPrice: (amount: number, fromCurrency: string, toCurrency: string) => number
  refreshRates: () => Promise<void>
  detectionInfo: CurrencyDetectionResult | null
}

export function useCurrency(options: UseCurrencyOptions): CurrencyHookResult {
  const [currentCurrency, setCurrentCurrency] = useState(options.defaultCurrency || 'USD')
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detectionInfo, setDetectionInfo] = useState<CurrencyDetectionResult | null>(null)

  const currencyService = useMemo(() => new CurrencyService(), [])
  const supportedCurrencies = useMemo(() => CurrencyManager.getSupportedCurrencies(), [])

  // Auto-detect currency on mount
  useEffect(() => {
    if (options.detectUserCurrency) {
      detectCurrency()
    } else {
      setIsLoading(false)
    }
  }, [options.detectUserCurrency])

  // Auto-refresh rates
  useEffect(() => {
    if (options.autoRefreshRates && options.refreshInterval) {
      const interval = setInterval(refreshRates, options.refreshInterval)
      return () => clearInterval(interval)
    }
  }, [options.autoRefreshRates, options.refreshInterval])

  // Load exchange rates when currency changes
  useEffect(() => {
    if (currentCurrency !== 'USD') {
      loadExchangeRates()
    }
  }, [currentCurrency])

  const detectCurrency = useCallback(async (): Promise<CurrencyDetectionResult> => {
    try {
      setIsLoading(true)
      setError(null)

      // Get user context
      const userAgent = typeof window !== 'undefined' ? navigator.userAgent : undefined
      const acceptLanguage = typeof window !== 'undefined' ? navigator.language : undefined

      const detection = await currencyService.detectCurrency(
        undefined, // IP will be detected server-side
        acceptLanguage,
        userAgent
      )

      setDetectionInfo(detection)
      
      if (detection.confidence > 50) {
        setCurrentCurrency(detection.detectedCurrency)
      }

      return detection
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to detect currency'
      setError(errorMessage)
      console.error('Currency detection failed:', err)
      
      return {
        detectedCurrency: 'USD',
        confidence: 0,
        detectionMethods: [],
        fallbackCurrency: 'USD'
      }
    } finally {
      setIsLoading(false)
    }
  }, [currencyService])

  const loadExchangeRates = useCallback(async () => {
    try {
      const targetCurrencies = supportedCurrencies.map(c => c.code)
      const rates = await currencyService.getExchangeRates('USD', targetCurrencies)
      setExchangeRates(rates)
    } catch (err) {
      console.error('Failed to load exchange rates:', err)
      setError('Failed to load exchange rates')
    }
  }, [currencyService, supportedCurrencies])

  const changeCurrency = useCallback((currencyCode: string) => {
    if (CurrencyManager.isCurrencySupported(currencyCode)) {
      setCurrentCurrency(currencyCode)
      
      // Store in localStorage
      if (typeof window !== 'undefined') {
        localStorage.setItem('preferred-currency', currencyCode)
      }
    } else {
      console.warn(`Unsupported currency: ${currencyCode}`)
    }
  }, [])

  const formatPrice = useCallback((amount: number, currency?: string): string => {
    const currencyCode = currency || currentCurrency
    return CurrencyManager.formatPrice(amount, currencyCode)
  }, [currentCurrency])

  const convertPrice = useCallback((
    amount: number, 
    fromCurrency: string, 
    toCurrency: string
  ): number => {
    if (fromCurrency === toCurrency) {
      return amount
    }

    // Use cached exchange rates
    if (fromCurrency === 'USD' && exchangeRates[toCurrency]) {
      return amount * exchangeRates[toCurrency]
    }
    
    if (toCurrency === 'USD' && exchangeRates[fromCurrency]) {
      return amount / exchangeRates[fromCurrency]
    }

    // Cross-currency conversion through USD
    if (exchangeRates[fromCurrency] && exchangeRates[toCurrency]) {
      const usdAmount = amount / exchangeRates[fromCurrency]
      return usdAmount * exchangeRates[toCurrency]
    }

    console.warn(`Cannot convert ${fromCurrency} to ${toCurrency} - no exchange rate available`)
    return amount
  }, [exchangeRates])

  const refreshRates = useCallback(async () => {
    try {
      setError(null)
      await loadExchangeRates()
    } catch (err) {
      setError('Failed to refresh exchange rates')
    }
  }, [loadExchangeRates])

  // Load preferred currency from localStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && !options.detectUserCurrency) {
      const saved = localStorage.getItem('preferred-currency')
      if (saved && CurrencyManager.isCurrencySupported(saved)) {
        setCurrentCurrency(saved)
      }
    }
  }, [options.detectUserCurrency])

  return {
    currentCurrency,
    supportedCurrencies,
    exchangeRates,
    isLoading,
    error,
    changeCurrency,
    detectCurrency,
    formatPrice,
    convertPrice,
    refreshRates,
    detectionInfo
  }
}

export interface UsePricingLocalizationOptions extends UseCurrencyOptions {
  basePrice: number
  baseCurrency?: string
  includeAlternatives?: boolean
  customerContext?: {
    customerType?: 'individual' | 'business' | 'enterprise'
    planType?: string
    orderValue?: number
    isReturningCustomer?: boolean
  }
}

export interface PricingLocalizationHookResult {
  localizedPricing: PricingLocalizationResult | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
  switchCurrency: (currencyCode: string) => Promise<void>
}

export function usePricingLocalization(
  options: UsePricingLocalizationOptions
): PricingLocalizationHookResult {
  const [localizedPricing, setLocalizedPricing] = useState<PricingLocalizationResult | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const currencyService = useMemo(() => new CurrencyService(), [])
  const { currentCurrency, detectionInfo } = useCurrency(options)

  const loadPricingLocalization = useCallback(async (targetCurrency?: string) => {
    try {
      setIsLoading(true)
      setError(null)

      const localizationOptions: PricingLocalizationOptions = {
        organizationId: options.organizationId,
        basePrice: options.basePrice,
        baseCurrency: options.baseCurrency || 'USD',
        targetCurrency: targetCurrency || currentCurrency,
        customerContext: options.customerContext,
        includeAlternatives: options.includeAlternatives
      }

      const result = await currencyService.getPricingLocalization(localizationOptions)
      setLocalizedPricing(result)
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load pricing localization'
      setError(errorMessage)
      console.error('Pricing localization failed:', err)
    } finally {
      setIsLoading(false)
    }
  }, [
    currencyService,
    options.organizationId,
    options.basePrice,
    options.baseCurrency,
    options.customerContext,
    options.includeAlternatives,
    currentCurrency
  ])

  const refresh = useCallback(async () => {
    await loadPricingLocalization()
  }, [loadPricingLocalization])

  const switchCurrency = useCallback(async (currencyCode: string) => {
    await loadPricingLocalization(currencyCode)
  }, [loadPricingLocalization])

  // Load pricing when currency or base price changes
  useEffect(() => {
    if (currentCurrency && options.basePrice > 0) {
      loadPricingLocalization()
    }
  }, [currentCurrency, options.basePrice, loadPricingLocalization])

  return {
    localizedPricing,
    isLoading,
    error,
    refresh,
    switchCurrency
  }
}

export interface UseCurrencyConverterOptions {
  baseCurrency?: string
  autoRefresh?: boolean
  refreshInterval?: number
}

export interface CurrencyConverterHookResult {
  convert: (amount: number, fromCurrency: string, toCurrency: string) => Promise<number>
  formatPrice: (amount: number, currency: string, locale?: string) => string
  getSupportedCurrencies: () => CurrencyConfig[]
  getExchangeRate: (fromCurrency: string, toCurrency: string) => Promise<number>
  getCurrencySymbol: (currencyCode: string) => string
  isSupported: (currencyCode: string) => boolean
  exchangeRates: Record<string, Record<string, number>>
  lastUpdated: Date | null
  isLoading: boolean
  error: string | null
}

export function useCurrencyConverter(
  options: UseCurrencyConverterOptions = {}
): CurrencyConverterHookResult {
  const [exchangeRates, setExchangeRates] = useState<Record<string, Record<string, number>>>({})
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const currencyService = useMemo(() => new CurrencyService(), [])
  const baseCurrency = options.baseCurrency || 'USD'

  const loadExchangeRates = useCallback(async () => {
    try {
      setIsLoading(true)
      setError(null)

      const supportedCurrencies = CurrencyManager.getSupportedCurrencies().map(c => c.code)
      const rates = await currencyService.getExchangeRates(baseCurrency, supportedCurrencies)
      
      setExchangeRates(prev => ({
        ...prev,
        [baseCurrency]: rates
      }))
      setLastUpdated(new Date())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load exchange rates')
    } finally {
      setIsLoading(false)
    }
  }, [currencyService, baseCurrency])

  const convert = useCallback(async (
    amount: number, 
    fromCurrency: string, 
    toCurrency: string
  ): Promise<number> => {
    if (fromCurrency === toCurrency) {
      return amount
    }

    try {
      // Check if we have the rate cached
      if (exchangeRates[fromCurrency]?.[toCurrency]) {
        return amount * exchangeRates[fromCurrency][toCurrency]
      }

      // Fetch rate if not cached
      const rates = await currencyService.getExchangeRates(fromCurrency, [toCurrency])
      
      // Update cache
      setExchangeRates(prev => ({
        ...prev,
        [fromCurrency]: { ...prev[fromCurrency], ...rates }
      }))

      return amount * (rates[toCurrency] || 1)
    } catch (error) {
      console.error('Currency conversion failed:', error)
      return amount
    }
  }, [currencyService, exchangeRates])

  const getExchangeRate = useCallback(async (
    fromCurrency: string, 
    toCurrency: string
  ): Promise<number> => {
    const convertedAmount = await convert(1, fromCurrency, toCurrency)
    return convertedAmount
  }, [convert])

  const formatPrice = useCallback((amount: number, currency: string, locale?: string): string => {
    return CurrencyManager.formatPrice(amount, currency, locale)
  }, [])

  const getSupportedCurrencies = useCallback((): CurrencyConfig[] => {
    return CurrencyManager.getSupportedCurrencies()
  }, [])

  const getCurrencySymbol = useCallback((currencyCode: string): string => {
    return CurrencyManager.getCurrencySymbol(currencyCode)
  }, [])

  const isSupported = useCallback((currencyCode: string): boolean => {
    return CurrencyManager.isCurrencySupported(currencyCode)
  }, [])

  // Auto-refresh rates
  useEffect(() => {
    loadExchangeRates()
    
    if (options.autoRefresh && options.refreshInterval) {
      const interval = setInterval(loadExchangeRates, options.refreshInterval)
      return () => clearInterval(interval)
    }
  }, [loadExchangeRates, options.autoRefresh, options.refreshInterval])

  return {
    convert,
    formatPrice,
    getSupportedCurrencies,
    getExchangeRate,
    getCurrencySymbol,
    isSupported,
    exchangeRates,
    lastUpdated,
    isLoading,
    error
  }
}