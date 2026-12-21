import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext'
import { AppUpdateGate } from './components/common/AppUpdateGate'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppUpdateGate>
      <AuthProvider>
        <App />
      </AuthProvider>
    </AppUpdateGate>
  </StrictMode>,
)
