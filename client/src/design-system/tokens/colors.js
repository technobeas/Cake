/**
 * Colour tokens for the Cake Atelier design system.
 * Storefront palettes are applied at runtime through CSS variables so each
 * bakery tenant can override them without forking components.
 */
export const palette = {
  ivory: '#F7F2EA',
  cocoa: '#321E20',
  burgundy: '#873F49',
  champagne: '#D7BFA5',
  sand: '#E8DED2',
  white: '#FFFFFF',
  line: '#D9CDBF',
  muted: '#6E5C58',
}

export const semanticColors = {
  success: '#4F6B52',
  warning: '#9A6A24',
  error: '#A2403F',
  information: '#4C6274',
  disabled: '#A99C92',
}

export const statusTones = {
  neutral: 'border-line/70 bg-sand/40 text-muted',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
  info: 'border-info/25 bg-info/10 text-info',
}
