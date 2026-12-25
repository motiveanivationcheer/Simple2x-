export interface CountryOption {
  code: string;
  name: string;
  currency: string;
  symbol: string;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦' },
  { code: 'US', name: 'United States', currency: 'USD', symbol: '$' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', symbol: '£' },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: 'GH₵' },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR', symbol: 'R' },
  { code: 'CA', name: 'Canada', currency: 'CAD', symbol: 'C$' },
  { code: 'DE', name: 'Germany', currency: 'EUR', symbol: '€' },
  { code: 'FR', name: 'France', currency: 'EUR', symbol: '€' },
  { code: 'IT', name: 'Italy', currency: 'EUR', symbol: '€' },
  { code: 'ES', name: 'Spain', currency: 'EUR', symbol: '€' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', symbol: '€' },
  { code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh' },
  { code: 'UG', name: 'Uganda', currency: 'UGX', symbol: 'USh' },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'FRw' },
  { code: 'EG', name: 'Egypt', currency: 'EGP', symbol: 'E£' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', symbol: 'AED ' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', symbol: 'SAR ' },
  { code: 'IN', name: 'India', currency: 'INR', symbol: '₹' },
  { code: 'AU', name: 'Australia', currency: 'AUD', symbol: 'A$' },
  { code: 'BR', name: 'Brazil', currency: 'BRL', symbol: 'R$' },
  { code: 'JP', name: 'Japan', currency: 'JPY', symbol: '¥' },
  { code: 'SG', name: 'Singapore', currency: 'SGD', symbol: 'S$' },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', symbol: 'CHF ' },
  { code: 'PH', name: 'Philippines', currency: 'PHP', symbol: '₱' },
  { code: 'PK', name: 'Pakistan', currency: 'PKR', symbol: 'Rs' },
  { code: 'MY', name: 'Malaysia', currency: 'MYR', symbol: 'RM' },
  { code: 'TR', name: 'Turkey', currency: 'TRY', symbol: '₺' },
  { code: 'MX', name: 'Mexico', currency: 'MXN', symbol: 'MX$' },
];

export function findCountryOption(codeOrName?: string | null): CountryOption {
  const q = String(codeOrName || '').trim().toLowerCase();
  if (!q) return COUNTRY_OPTIONS[0];
  return (
    COUNTRY_OPTIONS.find(
      (c) => c.code.toLowerCase() === q || c.name.toLowerCase() === q || c.currency.toLowerCase() === q
    ) || COUNTRY_OPTIONS[0]
  );
}
