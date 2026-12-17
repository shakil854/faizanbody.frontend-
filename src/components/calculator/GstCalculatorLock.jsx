import React, { useState, useEffect, useCallback } from 'react';
import './GstCalculatorLock.css';

const GST_RATES = [3, 5, 12, 18, 28];

/**
 * Safe arithmetic evaluator for +, -, *, /, % without eval()
 */
function evaluateExpression(expr) {
  const sanitized = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!sanitized || !/^[0-9+\-*/.%()]+$/.test(sanitized)) {
    return null;
  }

  // Tokenize numbers and operators
  const tokens = [];
  let numBuf = '';
  for (let i = 0; i < sanitized.length; i++) {
    const ch = sanitized[i];
    const isUnaryMinus =
      ch === '-' &&
      (i === 0 || ['+', '-', '*', '/'].includes(sanitized[i - 1]));

    if ((ch >= '0' && ch <= '9') || ch === '.' || isUnaryMinus) {
      numBuf += ch;
    } else if (['+', '-', '*', '/', '%'].includes(ch)) {
      if (numBuf !== '') {
        tokens.push(parseFloat(numBuf));
        numBuf = '';
      }
      if (ch === '%') {
        // Convert trailing percentage to /100
        if (tokens.length > 0 && typeof tokens[tokens.length - 1] === 'number') {
          tokens[tokens.length - 1] = tokens[tokens.length - 1] / 100;
        }
      } else {
        tokens.push(ch);
      }
    }
  }
  if (numBuf !== '') {
    tokens.push(parseFloat(numBuf));
  }

  if (tokens.length === 0 || tokens.some((t) => typeof t === 'number' && Number.isNaN(t))) {
    return null;
  }

  // First pass: * and /
  const highPrec = [];
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok === '*' || tok === '/') {
      const left = highPrec.pop();
      const right = tokens[idx + 1];
      if (typeof left !== 'number' || typeof right !== 'number') return null;
      if (tok === '/' && right === 0) return 'Error';
      highPrec.push(tok === '*' ? left * right : left / right);
      idx += 2;
    } else {
      highPrec.push(tok);
      idx += 1;
    }
  }

  // Second pass: + and -
  let result = highPrec[0];
  if (typeof result !== 'number') return null;
  for (let i = 1; i < highPrec.length; i += 2) {
    const op = highPrec[i];
    const right = highPrec[i + 1];
    if (typeof right !== 'number') return null;
    if (op === '+') result += right;
    else if (op === '-') result -= right;
  }

  // Avoid floating point noise like 0.30000000000000004
  return Math.round(result * 1e10) / 1e10;
}

function formatNum(val) {
  if (val === 'Error') return 'Error';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num.toLocaleString('en-IN', { maximumFractionDigits: 4 });
}

export function GstCalculatorLock({ onVerifyPin, onUnlock }) {
  const [expression, setExpression] = useState('0');
  const [historyLine, setHistoryLine] = useState('');
  const [gstMode, setGstMode] = useState('add'); // 'add' (+GST) | 'remove' (-GST)
  const [gstBreakdown, setGstBreakdown] = useState(null);
  const [justEvaluated, setJustEvaluated] = useState(false);

  const handleClear = useCallback(() => {
    setExpression('0');
    setHistoryLine('');
    setGstBreakdown(null);
    setJustEvaluated(false);
  }, []);

  const handleBackspace = useCallback(() => {
    setGstBreakdown(null);
    setExpression((prev) => {
      if (prev === 'Error' || prev.length <= 1) return '0';
      return prev.slice(0, -1);
    });
    setJustEvaluated(false);
  }, []);

  const handleDigit = useCallback((digit) => {
    setGstBreakdown(null);
    setExpression((prev) => {
      if (prev === 'Error' || justEvaluated) {
        return digit === '00' ? '0' : digit;
      }
      if (prev === '0') {
        if (digit === '0' || digit === '00') return '0';
        return digit;
      }
      return prev + digit;
    });
    setJustEvaluated(false);
  }, [justEvaluated]);

  const handleDot = useCallback(() => {
    setGstBreakdown(null);
    setExpression((prev) => {
      if (prev === 'Error' || justEvaluated) return '0.';
      // Check last number segment for an existing dot
      const parts = prev.split(/[+\-×÷]/);
      const lastPart = parts[parts.length - 1] || '';
      if (lastPart.includes('.')) return prev;
      return prev + '.';
    });
    setJustEvaluated(false);
  }, [justEvaluated]);

  const handleOperator = useCallback((op) => {
    setGstBreakdown(null);
    setExpression((prev) => {
      if (prev === 'Error') return '0';
      const lastChar = prev.slice(-1);
      if (['+', '-', '×', '÷'].includes(lastChar)) {
        return prev.slice(0, -1) + op;
      }
      return prev + op;
    });
    setJustEvaluated(false);
  }, []);

  const handleGstRate = useCallback((rate) => {
    const currentVal = evaluateExpression(expression);
    if (currentVal === null || currentVal === 'Error' || currentVal < 0) return;

    let baseAmount = 0;
    let gstAmount = 0;
    let totalAmount = 0;

    if (gstMode === 'add') {
      baseAmount = currentVal;
      gstAmount = (baseAmount * rate) / 100;
      totalAmount = baseAmount + gstAmount;
      setHistoryLine(`${formatNum(baseAmount)} + ${rate}% GST`);
    } else {
      totalAmount = currentVal;
      baseAmount = totalAmount / (1 + rate / 100);
      gstAmount = totalAmount - baseAmount;
      setHistoryLine(`${formatNum(totalAmount)} - ${rate}% GST`);
    }

    const round2 = (n) => Math.round(n * 100) / 100;
    const roundedTotal = round2(totalAmount);

    setGstBreakdown({
      rate,
      mode: gstMode,
      base: round2(baseAmount),
      cgst: round2(gstAmount / 2),
      sgst: round2(gstAmount / 2),
      totalGst: round2(gstAmount),
      total: roundedTotal,
    });

    setExpression(String(roundedTotal));
    setJustEvaluated(true);
  }, [expression, gstMode]);

  const handleEquals = useCallback(async () => {
    const raw = expression.trim();

    // Check secret unlock only when user enters a code/number without operators and presses '='
    const hasOperator = /[+\-×÷%]/.test(raw.replace(/^-/, ''));
    if (!hasOperator && raw && raw !== 'Error' && onVerifyPin) {
      try {
        const isValid = await onVerifyPin(raw);
        if (isValid) {
          onUnlock?.();
          return;
        }
      } catch {
        // Silently continue as normal calculator if verification fails
      }
    }

    const result = evaluateExpression(raw);
    if (result === null) return;

    setHistoryLine(`${raw} =`);
    setExpression(String(result));
    setGstBreakdown(null);
    setJustEvaluated(true);
  }, [expression, onVerifyPin, onUnlock]);

  // Keyboard support for desktop/web
  useEffect(() => {
    const onKeyDown = (e) => {
      const k = e.key;
      if (k >= '0' && k <= '9') {
        e.preventDefault();
        handleDigit(k);
      } else if (k === '.') {
        e.preventDefault();
        handleDot();
      } else if (k === '+') {
        e.preventDefault();
        handleOperator('+');
      } else if (k === '-') {
        e.preventDefault();
        handleOperator('-');
      } else if (k === '*') {
        e.preventDefault();
        handleOperator('×');
      } else if (k === '/') {
        e.preventDefault();
        handleOperator('÷');
      } else if (k === '%') {
        e.preventDefault();
        handleOperator('%');
      } else if (k === 'Enter' || k === '=') {
        e.preventDefault();
        handleEquals();
      } else if (k === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (k === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleDot, handleOperator, handleEquals, handleBackspace, handleClear]);

  return (
    <div className="gst-calc-page">
      <div className="gst-calc-card">
        {/* Top Bar */}
        <div className="gst-calc-header">
          <div className="gst-calc-title">
            <span className="gst-badge">GST</span>
            <span>Calculator</span>
          </div>
          <div className="gst-mode-toggle" role="group" aria-label="GST Mode">
            <button
              type="button"
              className={`gst-mode-btn ${gstMode === 'add' ? 'active' : ''}`}
              onClick={() => setGstMode('add')}
            >
              + GST
            </button>
            <button
              type="button"
              className={`gst-mode-btn ${gstMode === 'remove' ? 'active' : ''}`}
              onClick={() => setGstMode('remove')}
            >
              - GST
            </button>
          </div>
        </div>

        {/* Display */}
        <div className="gst-calc-display">
          <div className="gst-calc-history">{historyLine || '\u00A0'}</div>
          <div className="gst-calc-value" title={expression}>
            {expression}
          </div>
        </div>

        {/* GST Breakdown Strip */}
        {gstBreakdown && (
          <div className="gst-breakdown-card">
            <div className="gst-breakdown-row">
              <span>Base Amount</span>
              <strong>₹{formatNum(gstBreakdown.base)}</strong>
            </div>
            <div className="gst-breakdown-row">
              <span>CGST ({gstBreakdown.rate / 2}%)</span>
              <span>₹{formatNum(gstBreakdown.cgst)}</span>
            </div>
            <div className="gst-breakdown-row">
              <span>SGST ({gstBreakdown.rate / 2}%)</span>
              <span>₹{formatNum(gstBreakdown.sgst)}</span>
            </div>
            <div className="gst-breakdown-row gst-breakdown-total">
              <span>Total GST ({gstBreakdown.rate}%)</span>
              <strong>₹{formatNum(gstBreakdown.totalGst)}</strong>
            </div>
          </div>
        )}

        {/* GST Rate Quick Keys */}
        <div className="gst-rates-row">
          {GST_RATES.map((rate) => (
            <button
              key={rate}
              type="button"
              className={`gst-rate-btn ${gstMode === 'remove' ? 'remove-mode' : ''}`}
              onClick={() => handleGstRate(rate)}
            >
              {gstMode === 'add' ? `+${rate}%` : `-${rate}%`}
            </button>
          ))}
        </div>

        {/* Standard Keypad */}
        <div className="gst-keypad">
          <button type="button" className="calc-key key-fn" onClick={handleClear}>AC</button>
          <button type="button" className="calc-key key-fn" onClick={handleBackspace}>⌫</button>
          <button type="button" className="calc-key key-fn" onClick={() => handleOperator('%')}>%</button>
          <button type="button" className="calc-key key-op" onClick={() => handleOperator('÷')}>÷</button>

          <button type="button" className="calc-key" onClick={() => handleDigit('7')}>7</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('8')}>8</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('9')}>9</button>
          <button type="button" className="calc-key key-op" onClick={() => handleOperator('×')}>×</button>

          <button type="button" className="calc-key" onClick={() => handleDigit('4')}>4</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('5')}>5</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('6')}>6</button>
          <button type="button" className="calc-key key-op" onClick={() => handleOperator('-')}>−</button>

          <button type="button" className="calc-key" onClick={() => handleDigit('1')}>1</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('2')}>2</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('3')}>3</button>
          <button type="button" className="calc-key key-op" onClick={() => handleOperator('+')}>+</button>

          <button type="button" className="calc-key" onClick={() => handleDigit('0')}>0</button>
          <button type="button" className="calc-key" onClick={() => handleDigit('00')}>00</button>
          <button type="button" className="calc-key" onClick={handleDot}>.</button>
          <button type="button" className="calc-key key-eq" onClick={handleEquals}>=</button>
        </div>
      </div>
    </div>
  );
}

export default GstCalculatorLock;

