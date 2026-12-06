import { vi } from 'vitest'

// Mock crypto for Node.js environment
Object.defineProperty(global, 'crypto', {
  value: {
    getRandomValues: (arr: any) => {
      for (let i = 0; i < arr.length; i++) {
        arr[i] = Math.floor(Math.random() * 256)
      }
      return arr
    },
    subtle: {
      digest: async (algorithm: string, data: ArrayBuffer) => {
        // Simple mock hash function
        const encoder = new TextEncoder()
        const decoder = new TextDecoder()
        const text = decoder.decode(data)
        
        let hash = 0
        for (let i = 0; i < text.length; i++) {
          const char = text.charCodeAt(i)
          hash = ((hash << 5) - hash) + char
          hash = hash & hash // Convert to 32bit integer
        }
        
        return encoder.encode(hash.toString(16)).buffer
      }
    }
  }
})

// Mock Intl for consistent formatting
Object.defineProperty(global, 'Intl', {
  value: {
    NumberFormat: class MockNumberFormat {
      constructor(public locale: string, public options: any) {}
      
      format(number: number) {
        if (this.options?.style === 'currency') {
          const symbol = this.options.currency === 'USD' ? '$' : 
                        this.options.currency === 'EUR' ? '€' : 
                        this.options.currency === 'GBP' ? '£' : 
                        this.options.currency
          return `${symbol}${number.toFixed(this.options.minimumFractionDigits || 2)}`
        }
        return number.toLocaleString(this.locale, this.options)
      }
    },
    DateTimeFormat: class MockDateTimeFormat {
      resolvedOptions() {
        return { timeZone: 'America/New_York' }
      }
    },
    DisplayNames: class MockDisplayNames {
      constructor(public locales: string[], public options: any) {}
      
      of(code: string) {
        const names: Record<string, string> = {
          'USD': 'US Dollar',
          'EUR': 'Euro',
          'GBP': 'British Pound',
          'JPY': 'Japanese Yen'
        }
        return names[code] || code
      }
    }
  }
})

// Mock performance for performance tests
Object.defineProperty(global, 'performance', {
  value: {
    now: () => Date.now()
  }
})