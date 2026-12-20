import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { installFormValidationToasts } from './lib/formValidationToasts'
import './styles/globals.css'
import './styles/storefront.css'

installFormValidationToasts()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
