import { test, expect } from '@playwright/test'

test.describe('Multi-Currency Pricing Flow', () => {
  test.beforeEach(async ({ page }) => {
    // Mock API responses to avoid external dependencies
    await page.route('**/api/currency/detect', async route => {
      await route.fulfill({
        json: {
          detectedCurrency: 'EUR',
          confidence: 85,
          detectionMethods: ['browser_language'],
          fallbackCurrency: 'USD',
          countryCode: 'DE',
          browserCurrency: 'EUR'
        }
      })
    })

    await page.route('**/api/currency/pricing', async route => {
      await route.fulfill({
        json: {
          primary: {
            currencyCode: 'EUR',
            originalPrice: 100,
            convertedPrice: 85,
            adjustedPrice: 85,
            finalPrice: 85,
            currency: 'EUR',
            exchangeRate: 0.85,
            adjustments: [
              {
                type: 'purchasing_power',
                multiplier: 0.85,
                reason: 'Exchange rate conversion'
              }
            ],
            formattedPrice: '€85.00',
            savings: {
              amount: 15,
              percentage: 15,
              formattedAmount: '$15.00'
            },
            taxInfo: {
              rate: 19,
              amount: 16.15,
              inclusive: true
            }
          },
          alternatives: [
            {
              currencyCode: 'GBP',
              originalPrice: 100,
              convertedPrice: 73,
              adjustedPrice: 73,
              finalPrice: 73,
              currency: 'GBP',
              exchangeRate: 0.73,
              adjustments: [],
              formattedPrice: '£73.00',
              savings: {
                amount: 27,
                percentage: 27,
                formattedAmount: '$27.00'
              },
              taxInfo: null
            },
            {
              currencyCode: 'USD',
              originalPrice: 100,
              convertedPrice: 100,
              adjustedPrice: 100,
              finalPrice: 100,
              currency: 'USD',
              exchangeRate: 1,
              adjustments: [],
              formattedPrice: '$100.00',
              savings: null,
              taxInfo: null
            }
          ],
          detectionInfo: {
            detectedCurrency: 'EUR',
            confidence: 85,
            detectionMethods: ['browser_language'],
            fallbackCurrency: 'USD',
            countryCode: 'DE'
          },
          rateSourceInfo: {
            provider: 'api',
            lastUpdated: '2024-01-01T12:00:00Z',
            isRealTime: true
          },
          recommendations: {
            recommendedCurrency: 'GBP',
            reason: 'Save $27.00 by switching to GBP',
            savings: 27
          },
          timestamp: '2024-01-01T12:00:00Z'
        }
      })
    })
  })

  test('should display pricing in detected currency', async ({ page }) => {
    await page.goto('/pricing')
    
    // Wait for pricing components to load
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that EUR pricing is displayed
    await expect(page.locator('text=€85.00')).toBeVisible()
    
    // Check that currency detection confidence is shown
    await expect(page.locator('text=Detected currency: EUR')).toBeVisible()
    
    // Check that savings are displayed
    await expect(page.locator('text=You save $15.00')).toBeVisible()
    await expect(page.locator('text=15.0%')).toBeVisible()
  })

  test('should show tax information correctly', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that tax inclusive information is shown
    await expect(page.locator('text=Tax included (19%)')).toBeVisible()
  })

  test('should display exchange rate information', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that exchange rate is shown
    await expect(page.locator('text=Exchange rate: 1 USD = 0.8500 EUR')).toBeVisible()
  })

  test('should show currency recommendations', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that recommendation is displayed
    await expect(page.locator('text=💡 Recommendation')).toBeVisible()
    await expect(page.locator('text=Save $27.00 by switching to GBP')).toBeVisible()
    
    // Check that switch button is present
    await expect(page.locator('button:has-text("Switch to GBP")')).toBeVisible()
  })

  test('should allow manual currency selection', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Find and interact with currency selector
    const currencySelect = page.locator('select')
    await expect(currencySelect).toBeVisible()
    
    // Change to USD
    await currencySelect.selectOption('USD')
    
    // Mock the response for USD pricing
    await page.route('**/api/currency/pricing', async route => {
      await route.fulfill({
        json: {
          primary: {
            currencyCode: 'USD',
            originalPrice: 100,
            convertedPrice: 100,
            adjustedPrice: 100,
            finalPrice: 100,
            currency: 'USD',
            exchangeRate: 1,
            adjustments: [],
            formattedPrice: '$100.00',
            savings: null,
            taxInfo: null
          },
          alternatives: [],
          detectionInfo: {
            detectedCurrency: 'USD',
            confidence: 100,
            detectionMethods: ['explicit'],
            fallbackCurrency: 'USD'
          },
          rateSourceInfo: {
            provider: 'api',
            lastUpdated: '2024-01-01T12:00:00Z',
            isRealTime: true
          },
          recommendations: {
            recommendedCurrency: 'USD',
            reason: 'Selected currency',
            savings: 0
          }
        }
      })
    })
    
    // Wait for the price to update
    await expect(page.locator('text=$100.00')).toBeVisible()
  })

  test('should expand and show alternative currencies', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Click to show alternatives
    const showAlternativesButton = page.locator('button:has-text("Show pricing in other currencies")')
    await expect(showAlternativesButton).toBeVisible()
    await showAlternativesButton.click()
    
    // Check that alternatives are now visible
    await expect(page.locator('text=GBP')).toBeVisible()
    await expect(page.locator('text=£73.00')).toBeVisible()
    await expect(page.locator('text=Save 27.0%')).toBeVisible()
    
    await expect(page.locator('text=USD')).toBeVisible()
    await expect(page.locator('text=$100.00')).toBeVisible()
  })

  test('should allow switching currency from alternatives', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Expand alternatives
    await page.locator('button:has-text("Show pricing in other currencies")').click()
    
    // Click on GBP alternative
    const gbpOption = page.locator('[data-currency="GBP"]')
    await expect(gbpOption).toBeVisible()
    
    // Mock the response for GBP pricing
    await page.route('**/api/currency/pricing', async route => {
      await route.fulfill({
        json: {
          primary: {
            currencyCode: 'GBP',
            originalPrice: 100,
            convertedPrice: 73,
            adjustedPrice: 73,
            finalPrice: 73,
            currency: 'GBP',
            exchangeRate: 0.73,
            adjustments: [],
            formattedPrice: '£73.00',
            savings: {
              amount: 27,
              percentage: 27,
              formattedAmount: '$27.00'
            },
            taxInfo: null
          },
          alternatives: [],
          detectionInfo: {
            detectedCurrency: 'GBP',
            confidence: 100,
            detectionMethods: ['explicit'],
            fallbackCurrency: 'USD'
          },
          rateSourceInfo: {
            provider: 'api',
            lastUpdated: '2024-01-01T12:00:00Z',
            isRealTime: true
          },
          recommendations: {
            recommendedCurrency: 'GBP',
            reason: 'Selected currency',
            savings: 0
          }
        }
      })
    })
    
    await gbpOption.click()
    
    // Check that main price updated to GBP
    await expect(page.locator('text=£73.00').first()).toBeVisible()
  })

  test('should handle loading states', async ({ page }) => {
    // Delay the API response to test loading state
    await page.route('**/api/currency/pricing', async route => {
      await new Promise(resolve => setTimeout(resolve, 1000))
      await route.fulfill({
        json: {
          primary: {
            currencyCode: 'EUR',
            formattedPrice: '€85.00'
          },
          alternatives: [],
          detectionInfo: {},
          rateSourceInfo: {},
          recommendations: {}
        }
      })
    })
    
    await page.goto('/pricing')
    
    // Check that loading state is shown
    await expect(page.locator('.animate-pulse')).toBeVisible()
    
    // Wait for loading to complete
    await page.waitForSelector('text=€85.00', { timeout: 5000 })
    
    // Check that loading state is gone
    await expect(page.locator('.animate-pulse')).not.toBeVisible()
  })

  test('should handle API errors gracefully', async ({ page }) => {
    // Mock API error
    await page.route('**/api/currency/pricing', async route => {
      await route.fulfill({
        status: 500,
        json: { error: 'Internal server error' }
      })
    })
    
    await page.goto('/pricing')
    
    // Check that error state is displayed
    await expect(page.locator('text=Error loading pricing')).toBeVisible()
    await expect(page.locator('text=Internal server error')).toBeVisible()
    
    // Check that fallback pricing is shown
    await expect(page.locator('text=Fallback price')).toBeVisible()
  })

  test('should show pricing adjustments details', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Click to expand adjustments
    const adjustmentsToggle = page.locator('summary:has-text("Pricing adjustments applied")')
    await expect(adjustmentsToggle).toBeVisible()
    await adjustmentsToggle.click()
    
    // Check that adjustment details are shown
    await expect(page.locator('text=Purchasing power:')).toBeVisible()
    await expect(page.locator('text=-15.0%')).toBeVisible()
  })

  test('should work across different viewport sizes', async ({ page }) => {
    // Test mobile viewport
    await page.setViewportSize({ width: 375, height: 667 })
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that pricing is still visible and functional on mobile
    await expect(page.locator('text=€85.00')).toBeVisible()
    await expect(page.locator('select')).toBeVisible()
    
    // Test tablet viewport
    await page.setViewportSize({ width: 768, height: 1024 })
    await expect(page.locator('text=€85.00')).toBeVisible()
    
    // Test desktop viewport
    await page.setViewportSize({ width: 1920, height: 1080 })
    await expect(page.locator('text=€85.00')).toBeVisible()
  })

  test('should follow currency recommendation', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Click the recommendation button
    const recommendationButton = page.locator('button:has-text("Switch to GBP")')
    await expect(recommendationButton).toBeVisible()
    
    // Mock the response for switching to recommended currency
    await page.route('**/api/currency/pricing', async route => {
      await route.fulfill({
        json: {
          primary: {
            currencyCode: 'GBP',
            formattedPrice: '£73.00',
            savings: {
              amount: 27,
              percentage: 27,
              formattedAmount: '$27.00'
            }
          },
          alternatives: [],
          detectionInfo: {
            detectedCurrency: 'GBP',
            confidence: 100,
            detectionMethods: ['explicit'],
            fallbackCurrency: 'USD'
          },
          rateSourceInfo: {},
          recommendations: {
            recommendedCurrency: 'GBP',
            reason: 'You are now using the recommended currency',
            savings: 0
          }
        }
      })
    })
    
    await recommendationButton.click()
    
    // Check that currency switched to GBP
    await expect(page.locator('text=£73.00').first()).toBeVisible()
    
    // Check that recommendation message updated
    await expect(page.locator('text=You are now using the recommended currency')).toBeVisible()
  })

  test('should persist currency selection across page navigation', async ({ page }) => {
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Change currency to USD
    await page.locator('select').selectOption('USD')
    
    // Navigate to another page and back
    await page.goto('/about')
    await page.goto('/pricing')
    
    await page.waitForSelector('[data-testid="currency-pricing-display"]')
    
    // Check that USD is still selected (assuming localStorage persistence)
    const selectedOption = page.locator('select option[selected]')
    await expect(selectedOption).toHaveAttribute('value', 'USD')
  })
})