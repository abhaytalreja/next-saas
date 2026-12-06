'use client'

import { useState, useEffect } from 'react'
import { CurrencyManager } from '@nextsaas/database'
import type { CurrencyConfig } from '@nextsaas/database'

interface CurrencyManagementProps {
  organizationId: string
}

interface CurrencyPreferences {
  defaultCurrency: string
  enableMultiCurrency: boolean
  autoDetectCurrency: boolean
  supportedCurrencies: string[]
}

interface ExchangeRateData {
  baseCurrency: string
  rates: Record<string, number>
  lastUpdated: string | null
}

export default function CurrencyManagement({ organizationId }: CurrencyManagementProps) {
  const [activeTab, setActiveTab] = useState<'config' | 'rates' | 'rules'>('config')
  const [preferences, setPreferences] = useState<CurrencyPreferences>({
    defaultCurrency: 'USD',
    enableMultiCurrency: true,
    autoDetectCurrency: true,
    supportedCurrencies: ['USD', 'EUR', 'GBP']
  })
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateData | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const supportedCurrencies = CurrencyManager.getSupportedCurrencies()

  useEffect(() => {
    loadCurrencyConfig()
    loadExchangeRates()
  }, [organizationId])

  const loadCurrencyConfig = async () => {
    try {
      const response = await fetch(`/api/admin/currency/config`)
      if (response.ok) {
        const data = await response.json()
        setPreferences(data.preferences)
      }
    } catch (error) {
      console.error('Error loading currency config:', error)
    }
  }

  const loadExchangeRates = async () => {
    try {
      setIsLoading(true)
      const response = await fetch('/api/admin/currency/rates')
      if (response.ok) {
        const data = await response.json()
        setExchangeRates(data)
      }
    } catch (error) {
      console.error('Error loading exchange rates:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const savePreferences = async () => {
    try {
      setIsSaving(true)
      const response = await fetch('/api/admin/currency/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences)
      })

      if (response.ok) {
        // Show success message
      }
    } catch (error) {
      console.error('Error saving preferences:', error)
    } finally {
      setIsSaving(false)
    }
  }

  const syncExchangeRates = async () => {
    try {
      setIsLoading(true)
      const response = await fetch('/api/admin/currency/rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseCurrencies: [preferences.defaultCurrency],
          targetCurrencies: preferences.supportedCurrencies
        })
      })

      if (response.ok) {
        await loadExchangeRates()
      }
    } catch (error) {
      console.error('Error syncing exchange rates:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const updateCurrencySupport = (currencyCode: string, supported: boolean) => {
    setPreferences(prev => ({
      ...prev,
      supportedCurrencies: supported
        ? [...prev.supportedCurrencies, currencyCode]
        : prev.supportedCurrencies.filter(c => c !== currencyCode)
    }))
  }

  return (
    <div className="bg-white rounded-lg border border-gray-200">
      {/* Header */}
      <div className="px-6 py-4 border-b border-gray-200">
        <h2 className="text-xl font-semibold text-gray-900">Currency Management</h2>
        <p className="text-sm text-gray-600 mt-1">
          Configure multi-currency support and exchange rates
        </p>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-8 px-6" aria-label="Tabs">
          {[
            { key: 'config', label: 'Configuration' },
            { key: 'rates', label: 'Exchange Rates' },
            { key: 'rules', label: 'Geographic Rules' }
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm ${
                activeTab === tab.key
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="p-6">
        {activeTab === 'config' && (
          <div className="space-y-6">
            {/* Basic Settings */}
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">Basic Settings</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Default Currency
                  </label>
                  <select
                    value={preferences.defaultCurrency}
                    onChange={(e) => setPreferences(prev => ({ ...prev, defaultCurrency: e.target.value }))}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    {supportedCurrencies.map(currency => (
                      <option key={currency.code} value={currency.code}>
                        {currency.symbol} {currency.code} - {currency.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-4">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.enableMultiCurrency}
                      onChange={(e) => setPreferences(prev => ({ ...prev, enableMultiCurrency: e.target.checked }))}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-2 text-sm text-gray-700">Enable Multi-Currency Support</span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.autoDetectCurrency}
                      onChange={(e) => setPreferences(prev => ({ ...prev, autoDetectCurrency: e.target.checked }))}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="ml-2 text-sm text-gray-700">Auto-Detect User Currency</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Supported Currencies */}
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">Supported Currencies</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {supportedCurrencies.map(currency => (
                  <label key={currency.code} className="flex items-center p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
                    <input
                      type="checkbox"
                      checked={preferences.supportedCurrencies.includes(currency.code)}
                      onChange={(e) => updateCurrencySupport(currency.code, e.target.checked)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="ml-3">
                      <div className="font-medium text-gray-900">
                        {currency.symbol} {currency.code}
                      </div>
                      <div className="text-sm text-gray-600">{currency.name}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Save Button */}
            <div className="flex justify-end">
              <button
                onClick={savePreferences}
                disabled={isSaving}
                className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'rates' && (
          <div className="space-y-6">
            {/* Header with Sync Button */}
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-medium text-gray-900">Exchange Rates</h3>
                <p className="text-sm text-gray-600">
                  Current exchange rates for {preferences.defaultCurrency}
                </p>
              </div>
              <button
                onClick={syncExchangeRates}
                disabled={isLoading}
                className="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 disabled:opacity-50"
              >
                {isLoading ? 'Syncing...' : 'Sync Rates'}
              </button>
            </div>

            {/* Exchange Rates Table */}
            {exchangeRates ? (
              <div className="overflow-hidden shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
                <table className="min-w-full divide-y divide-gray-300">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
                        Currency
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
                        Rate
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide">
                        1 {preferences.defaultCurrency} =
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {Object.entries(exchangeRates.rates).map(([currency, rate]) => {
                      const config = CurrencyManager.getCurrencyConfig(currency)
                      return (
                        <tr key={currency}>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center text-sm font-medium">
                                {config?.symbol || currency}
                              </div>
                              <div className="ml-3">
                                <div className="font-medium text-gray-900">{currency}</div>
                                <div className="text-sm text-gray-600">{config?.name}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {rate.toFixed(4)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                            {CurrencyManager.formatPrice(rate, currency)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                {isLoading ? 'Loading exchange rates...' : 'No exchange rate data available'}
              </div>
            )}

            {exchangeRates?.lastUpdated && (
              <div className="text-sm text-gray-600">
                Last updated: {new Date(exchangeRates.lastUpdated).toLocaleString()}
              </div>
            )}
          </div>
        )}

        {activeTab === 'rules' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">Geographic Pricing Rules</h3>
              <p className="text-sm text-gray-600 mb-6">
                Configure region-specific pricing adjustments based on purchasing power and market conditions.
              </p>
            </div>

            <GeographicRulesEditor organizationId={organizationId} />
          </div>
        )}
      </div>
    </div>
  )
}

interface GeographicRulesEditorProps {
  organizationId: string
}

function GeographicRulesEditor({ organizationId }: GeographicRulesEditorProps) {
  return (
    <div className="border border-gray-200 rounded-lg p-6">
      <div className="text-center py-8 text-gray-500">
        <div className="text-lg font-medium mb-2">Geographic Rules Management</div>
        <div className="text-sm">
          Coming soon: Advanced interface for managing region-specific pricing rules
        </div>
        <div className="mt-4 text-xs text-gray-400">
          Currently using built-in rules for emerging markets, Europe, and APAC regions
        </div>
      </div>
    </div>
  )
}