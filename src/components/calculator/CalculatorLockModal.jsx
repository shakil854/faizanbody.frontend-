import React, { useState, useEffect } from 'react';
import { authService } from '../../services/authService';

export function CalculatorLockModal({ isOpen, onClose, onNotify, onStatusUpdated }) {
  const [enabled, setEnabled] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPin('');
    setError('');
    setShowPin(false);
    setFetching(true);

    authService
      .getCalculatorLockStatus()
      .then((res) => {
        setEnabled(Boolean(res?.enabled));
        setHasPin(Boolean(res?.hasPin));
      })
      .catch(() => {
        setError('Could not load current calculator lock settings.');
      })
      .finally(() => setFetching(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPin = pin.trim();
    if (enabled && !hasPin && !cleanPin) {
      setError('Please enter a secret calculator code (min 3 digits) before enabling.');
      return;
    }
    if (cleanPin && (cleanPin.length < 3 || cleanPin.length > 20)) {
      setError('Secret code must be between 3 and 20 characters.');
      return;
    }
    if (cleanPin && !/^[0-9.]+$/.test(cleanPin)) {
      setError('Use numbers (0-9) or decimal (.) so it can be typed on the calculator keypad.');
      return;
    }

    setLoading(true);
    try {
      const updated = await authService.saveCalculatorLockSettings({
        enabled,
        pin: cleanPin || undefined,
      });
      if (onStatusUpdated) {
        onStatusUpdated(updated);
      }
      if (onNotify) {
        onNotify(
          updated?.enabled
            ? 'GST Calculator Lock enabled for all users.'
            : 'GST Calculator Lock disabled.',
          'success'
        );
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save calculator lock settings.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          background: '#ffffff',
          borderRadius: '16px',
          padding: '1.35rem',
          boxShadow: '0 20px 45px rgba(0, 0, 0, 0.25)',
          color: '#1e293b',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
            🧮 GST Calculator Lock
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: '#f1f5f9',
              color: '#475569',
              width: '30px',
              height: '30px',
              borderRadius: '50%',
              cursor: 'pointer',
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: '#64748b', lineHeight: 1.45 }}>
          When enabled, opening the Web or Mobile app shows a working <strong>GST Calculator</strong> first.
          Entering the secret code and pressing <strong>=</strong> unlocks the app.
        </p>

        {fetching ? (
          <div style={{ padding: '1rem 0', textAlign: 'center', color: '#64748b', fontSize: '0.9rem' }}>
            Loading settings...
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 0.9rem',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontWeight: 600, fontSize: '0.92rem' }}>
                Enable Calculator Lock (All Users)
              </span>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#2563eb', cursor: 'pointer' }}
              />
            </label>

            <div>
              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.4rem', color: '#334155' }}>
                {hasPin ? 'Change Secret Code (leave blank to keep current)' : 'Set Secret Code (Numbers)'}
              </label>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder={hasPin ? '•••••• (unchanged)' : 'e.g. 2580'}
                  style={{
                    flex: 1,
                    padding: '0.62rem 0.8rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.95rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  style={{
                    padding: '0 0.8rem',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#475569',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {showPin ? 'Hide' : 'Show'}
                </button>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.35rem' }}>
                Tip: Type this code in the GST Calculator and press <strong>=</strong> to unlock.
              </div>
            </div>

            {error && (
              <div
                style={{
                  background: '#fef2f2',
                  color: '#b91c1c',
                  border: '1px solid #fecaca',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.82rem',
                }}
              >
                {error}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '0.58rem 1rem',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                style={{
                  padding: '0.58rem 1.15rem',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 600,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default CalculatorLockModal;

