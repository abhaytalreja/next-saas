import { NextRequest, NextResponse } from 'next/server'
import { CurrencyService } from '@nextsaas/billing'
import { headers } from 'next/headers'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const countryCode = searchParams.get('countryCode')

    // Get headers for detection
    const headersList = headers()
    const acceptLanguage = headersList.get('accept-language')
    const userAgent = headersList.get('user-agent')
    const xForwardedFor = headersList.get('x-forwarded-for')
    const xRealIp = headersList.get('x-real-ip')
    
    // Get IP address
    const ipAddress = xForwardedFor?.split(',')[0] || xRealIp || '127.0.0.1'

    const currencyService = new CurrencyService()
    
    const detection = await currencyService.detectCurrency(
      ipAddress,
      acceptLanguage || undefined,
      userAgent || undefined,
      countryCode || undefined
    )

    return NextResponse.json({
      detectedCurrency: detection.detectedCurrency,
      confidence: detection.confidence,
      detectionMethods: detection.detectionMethods,
      fallbackCurrency: detection.fallbackCurrency,
      countryCode: detection.countryCode,
      ipBasedCurrency: detection.ipBasedCurrency,
      browserCurrency: detection.browserCurrency,
      geoLocationCurrency: detection.geoLocationCurrency
    })

  } catch (error) {
    console.error('Error detecting currency:', error)
    return NextResponse.json(
      { 
        error: 'Failed to detect currency',
        detectedCurrency: 'USD',
        confidence: 0,
        detectionMethods: ['fallback'],
        fallbackCurrency: 'USD'
      },
      { status: 500 }
    )
  }
}