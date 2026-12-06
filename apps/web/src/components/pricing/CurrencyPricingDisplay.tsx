'use client'

import { useState } from 'react'
import { usePricingLocalization, useCurrency } from '@nextsaas/billing'
import { CurrencyManager } from '@nextsaas/database'

interface CurrencyPricingDisplayProps {
  organizationId: string
  basePrice: number
  baseCurrency?: string
  planName: string
  billingCycle: 'monthly' | 'yearly'
  includeAlternatives?: boolean
  showCurrencySelector?: boolean
  onCurrencyChange?: (currency: string) => void
  customerContext?: {
    customerType?: 'individual' | 'business' | 'enterprise'
    planType?: string
    orderValue?: number
  }
}

export default function CurrencyPricingDisplay({
  organizationId,
  basePrice,
  baseCurrency = 'USD',
  planName,
  billingCycle,
  includeAlternatives = true,
  showCurrencySelector = true,
  onCurrencyChange,
  customerContext
}: CurrencyPricingDisplayProps) {
  const [showAlternatives, setShowAlternatives] = useState(false)

  const { currentCurrency, supportedCurrencies, changeCurrency, formatPrice } = useCurrency({
    organizationId,
    detectUserCurrency: true,
    autoRefreshRates: true,
    refreshInterval: 5 * 60 * 1000 // 5 minutes
  })

  const {
    localizedPricing,
    isLoading,
    error,
    switchCurrency
  } = usePricingLocalization({
    organizationId,
    basePrice,
    baseCurrency,
    includeAlternatives,
    customerContext,
    detectUserCurrency: false,
    defaultCurrency: currentCurrency
  })

  const handleCurrencyChange = async (newCurrency: string) => {
    changeCurrency(newCurrency)
    await switchCurrency(newCurrency)
    onCurrencyChange?.(newCurrency)
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-6 animate-pulse">
        <div className="h-8 bg-gray-200 rounded mb-4"></div>
        <div className="h-12 bg-gray-200 rounded mb-4"></div>
        <div className="h-4 bg-gray-200 rounded mb-2"></div>
        <div className="h-4 bg-gray-200 rounded"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-6">
        <div className="text-red-600 font-medium">Error loading pricing</div>
        <div className="text-red-500 text-sm mt-1">{error}</div>
        <div className="mt-2">
          <span className="text-gray-600">Fallback price: </span>
          <span className="font-bold text-lg">{formatPrice(basePrice, baseCurrency)}</span>
        </div>
      </div>
    )
  }

  if (!localizedPricing) {
    return null
  }

  const { primary, alternatives, detectionInfo, recommendations } = localizedPricing

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      {/* Header with Currency Selector */}
      {showCurrencySelector && (
        <div className="bg-gray-50 px-6 py-3 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              {detectionInfo?.confidence > 70 ? 
                `Detected currency: ${primary.currencyCode}` : 
                'Select your currency:'
              }
            </div>
            <select
              value={currentCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value)}
              className="border border-gray-300 rounded px-3 py-1 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {supportedCurrencies.map(currency => (
                <option key={currency.code} value={currency.code}>
                  {currency.symbol} {currency.code} - {currency.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Main Pricing Display */}
      <div className="p-6">
        <div className="text-center">
          <h3 className="text-xl font-semibold text-gray-900 mb-2">{planName}</h3>
          
          {/* Primary Price */}
          <div className="mb-4">
            <div className="text-4xl font-bold text-gray-900">
              {primary.formattedPrice}
            </div>
            <div className="text-gray-600">
              per {billingCycle === 'monthly' ? 'month' : 'year'}
            </div>
          </div>

          {/* Savings Display */}
          {primary.savings && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-4">
              <div className="text-green-800 font-medium">
                💰 You save {primary.savings.formattedAmount} ({primary.savings.percentage.toFixed(1)}%)
              </div>
              <div className="text-green-600 text-sm">
                {primary.adjustments.find(adj => adj.type === 'purchasing_power')?.reason ||
                 'Special regional pricing'}
              </div>
            </div>
          )}

          {/* Tax Information */}
          {primary.taxInfo && (
            <div className="text-sm text-gray-600 mb-4">
              {primary.taxInfo.inclusive ? 
                `Tax included (${primary.taxInfo.rate}%)` :
                `+ ${formatPrice(primary.taxInfo.amount, primary.currencyCode)} tax (${primary.taxInfo.rate}%)`
              }
            </div>
          )}

          {/* Exchange Rate Info */}
          {primary.exchangeRate !== 1 && (
            <div className="text-xs text-gray-500 mb-4">
              Exchange rate: 1 {baseCurrency} = {primary.exchangeRate.toFixed(4)} {primary.currencyCode}
            </div>
          )}

          {/* Recommendations */}
          {recommendations.savings && recommendations.recommendedCurrency !== primary.currencyCode && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4">
              <div className="text-blue-800 font-medium">💡 Recommendation</div>
              <div className="text-blue-600 text-sm">
                {recommendations.reason}
              </div>
              <button
                onClick={() => handleCurrencyChange(recommendations.recommendedCurrency)}
                className="mt-2 px-3 py-1 bg-blue-600 text-white text-xs rounded hover:bg-blue-700"
              >
                Switch to {recommendations.recommendedCurrency}
              </button>
            </div>
          )}
        </div>

        {/* Alternative Currencies */}
        {includeAlternatives && alternatives && alternatives.length > 0 && (
          <div className="mt-6 border-t border-gray-200 pt-4">
            <button
              onClick={() => setShowAlternatives(!showAlternatives)}
              className="text-sm text-blue-600 hover:text-blue-700 font-medium"
            >
              {showAlternatives ? 'Hide' : 'Show'} pricing in other currencies ({alternatives.length})
            </button>

            {showAlternatives && (
              <div className="mt-3 space-y-2">
                {alternatives.map(alt => (
                  <div 
                    key={alt.currencyCode}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 cursor-pointer"
                    onClick={() => handleCurrencyChange(alt.currencyCode)}
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center text-xs font-medium">
                        {CurrencyManager.getCurrencySymbol(alt.currencyCode)}
                      </div>
                      <div>
                        <div className="font-medium">{alt.currencyCode}</div>
                        <div className="text-sm text-gray-600">
                          {CurrencyManager.getCurrencyConfig(alt.currencyCode)?.name}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">{alt.formattedPrice}</div>
                      {alt.savings && (
                        <div className="text-sm text-green-600">
                          Save {alt.savings.percentage.toFixed(1)}%
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Adjustments Info */}
        {primary.adjustments.length > 0 && (
          <div className="mt-4 text-xs text-gray-500">
            <details>
              <summary className="cursor-pointer hover:text-gray-700">
                Pricing adjustments applied ({primary.adjustments.length})
              </summary>
              <div className="mt-2 space-y-1">
                {primary.adjustments.map((adjustment, index) => (
                  <div key={index} className="flex justify-between">
                    <span className="capitalize">{adjustment.type.replace('_', ' ')}:</span>
                    <span>
                      {adjustment.multiplier > 1 ? '+' : ''}
                      {((adjustment.multiplier - 1) * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </div>
  )
}

export function CurrencySelector({ 
  value, 
  onChange, 
  className = '' 
}: { 
  value: string
  onChange: (currency: string) => void
  className?: string 
}) {
  const supportedCurrencies = CurrencyManager.getSupportedCurrencies()

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`border border-gray-300 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${className}`}
    >
      {supportedCurrencies.map(currency => (
        <option key={currency.code} value={currency.code}>
          {currency.symbol} {currency.code}
        </option>
      ))}
    </select>
  )
}

export function CurrencyComparisonTable({
  organizationId,
  basePrice,
  baseCurrency = 'USD',
  comparisonCurrencies
}: {
  organizationId: string
  basePrice: number
  baseCurrency?: string
  comparisonCurrencies?: string[]
}) {
  const { supportedCurrencies } = useCurrency({ organizationId })
  const currencies = comparisonCurrencies || supportedCurrencies.slice(0, 6).map(c => c.code)

  const { 
    localizedPricing, 
    isLoading 
  } = usePricingLocalization({
    organizationId,
    basePrice,
    baseCurrency,
    includeAlternatives: true,
    detectUserCurrency: false
  })

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <div className="animate-pulse space-y-4">
          {currencies.map(currency => (
            <div key={currency} className="flex justify-between">
              <div className="h-4 bg-gray-200 rounded w-24"></div>
              <div className="h-4 bg-gray-200 rounded w-20"></div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!localizedPricing) {
    return null
  }

  const allPricing = [localizedPricing.primary, ...(localizedPricing.alternatives || [])]

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-200">
        <h3 className="text-lg font-semibold">Currency Comparison</h3>
        <p className="text-sm text-gray-600">Prices shown include regional adjustments</p>
      </div>
      
      <div className="divide-y divide-gray-200">
        {allPricing
          .filter(pricing => currencies.includes(pricing.currencyCode))
          .map(pricing => (
            <div key={pricing.currencyCode} className="px-6 py-4 hover:bg-gray-50">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center font-semibold">
                    {CurrencyManager.getCurrencySymbol(pricing.currencyCode)}
                  </div>
                  <div>
                    <div className="font-medium">{pricing.currencyCode}</div>
                    <div className="text-sm text-gray-600">
                      {CurrencyManager.getCurrencyConfig(pricing.currencyCode)?.name}
                    </div>
                  </div>
                </div>
                
                <div className="text-right">
                  <div className="text-xl font-bold">{pricing.formattedPrice}</div>
                  {pricing.savings && (
                    <div className="text-sm text-green-600">
                      Save {pricing.savings.percentage.toFixed(1)}%
                    </div>
                  )}
                  {pricing.exchangeRate !== 1 && (
                    <div className="text-xs text-gray-500">
                      Rate: {pricing.exchangeRate.toFixed(4)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
      </div>
    </div>
  )
}

export function QuickCurrencyConverter({
  amount = 100,
  fromCurrency = 'USD'
}: {
  amount?: number
  fromCurrency?: string
}) {
  const [inputAmount, setInputAmount] = useState(amount)
  const [selectedCurrency, setSelectedCurrency] = useState('EUR')
  
  const { convert, formatPrice, getSupportedCurrencies, isLoading } = useCurrency({
    organizationId: 'demo',
    autoRefreshRates: true
  })

  const [convertedAmount, setConvertedAmount] = useState<number | null>(null)

  const handleConvert = async () => {
    try {
      const result = await convert(inputAmount, fromCurrency, selectedCurrency)
      setConvertedAmount(result)
    } catch (error) {
      console.error('Conversion failed:', error)
    }
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6">
      <h3 className="text-lg font-semibold mb-4">Currency Converter</h3>
      
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Amount</label>
            <input
              type="number"
              value={inputAmount}
              onChange={(e) => setInputAmount(Number(e.target.value))}
              className="w-full border border-gray-300 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">To Currency</label>
            <CurrencySelector
              value={selectedCurrency}
              onChange={setSelectedCurrency}
              className="w-full"
            />
          </div>
        </div>

        <button
          onClick={handleConvert}
          disabled={isLoading}
          className="w-full bg-blue-600 text-white py-2 px-4 rounded hover:bg-blue-700 disabled:opacity-50"
        >
          {isLoading ? 'Converting...' : 'Convert'}
        </button>

        {convertedAmount !== null && (
          <div className="bg-gray-50 rounded-lg p-4">
            <div className="text-center">
              <div className="text-sm text-gray-600">
                {formatPrice(inputAmount, fromCurrency)} =
              </div>
              <div className="text-2xl font-bold text-gray-900">
                {formatPrice(convertedAmount, selectedCurrency)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}