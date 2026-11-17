import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HelmetProvider } from 'react-helmet-async'
import './index.css'
import { ThemeProvider } from './features/theme/theme-provider.jsx'
import App from './App.jsx'
import { bootstrapSession } from './services/api'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      retry: 1,
    },
  },
})
const basePath = (import.meta.env.BASE_URL || '/').replace(/\/$/, '') || '/'

// Etat « initialisation » : l'application n'est montee qu'une fois la session restauree (evite une redirection
// prematuree vers /login), mais l'attente est bornee : sur reseau lent, la restauration se poursuit en arriere-plan
// (promesse de refresh partagee) et les pages protegees l'attendent.
const SESSION_RESTORE_MAX_WAIT_MS = 6000
const waitForSessionRestore = () => Promise.race([
  bootstrapSession(),
  new Promise((resolve) => setTimeout(resolve, SESSION_RESTORE_MAX_WAIT_MS)),
])

waitForSessionRestore().finally(() => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
          <BrowserRouter basename={basePath}>
            <App />
          </BrowserRouter>
        </ThemeProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </StrictMode>,
))
