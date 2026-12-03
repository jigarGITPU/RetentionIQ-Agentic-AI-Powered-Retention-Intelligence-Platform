import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { FiShield, FiKey, FiMail, FiRefreshCw, FiClock, FiCheckCircle, FiArrowLeft } from 'react-icons/fi';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../services/authService';

const OTP_TOTAL_DURATION_SEC = 10 * 60; // 10 minutes
const RESEND_COOLDOWN_SEC = 60; // 60 seconds

const VerifyOtpPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { addToast } = useToast();

  // Extract email from navigation state or URL query
  const queryParams = new URLSearchParams(location.search);
  const initialEmail = location.state?.email || queryParams.get('email') || '';

  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);

  // Timers
  const [expirySeconds, setExpirySeconds] = useState(OTP_TOTAL_DURATION_SEC);
  const [cooldownSeconds, setCooldownSeconds] = useState(RESEND_COOLDOWN_SEC);

  const inputRefs = useRef([]);

  // 10-minute expiry countdown
  useEffect(() => {
    const timer = setInterval(() => {
      setExpirySeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 60-second resend cooldown countdown
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const cooldownTimer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(cooldownTimer);
  }, [cooldownSeconds]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleDigitChange = (index, value) => {
    if (!/^\d*$/.test(value)) return;
    const cleanVal = value.slice(-1);

    const newDigits = [...digits];
    newDigits[index] = cleanVal;
    setDigits(newDigits);
    setErrorMessage('');

    // Auto-advance to next input
    if (cleanVal && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').trim();
    if (/^\d{6}$/.test(pastedData)) {
      const arr = pastedData.split('').slice(0, 6);
      setDigits(arr);
      inputRefs.current[5]?.focus();
    }
  };

  const currentOtp = digits.join('');

  const handleVerify = async (e) => {
    e?.preventDefault();
    if (!email.trim()) {
      setErrorMessage('Please enter your account email address.');
      return;
    }
    if (currentOtp.length < 6) {
      setErrorMessage('Please enter the full 6-digit verification code.');
      return;
    }
    if (expirySeconds <= 0) {
      setErrorMessage('This verification code has expired. Please request a new code.');
      return;
    }

    setIsVerifying(true);
    setErrorMessage('');

    try {
      const res = await authService.verifyOtp({
        email: email.trim(),
        otp: currentOtp
      });

      setIsSuccess(true);
      addToast(res.data?.message || 'Account verified successfully. You can now login.', 'success');
      setTimeout(() => {
        navigate('/login', { state: { verifiedEmail: email } });
      }, 1500);
    } catch (err) {
      const msg = err.response?.data?.message || 'Invalid verification code.';
      setErrorMessage(msg);
      addToast(msg, 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setErrorMessage('Please enter your account email address before requesting a new code.');
      return;
    }
    if (cooldownSeconds > 0) return;

    setIsResending(true);
    setErrorMessage('');

    try {
      const res = await authService.resendOtp({ email: email.trim() });
      addToast(res.data?.message || 'A new verification code has been dispatched.', 'success');
      setDigits(['', '', '', '', '', '']);
      setExpirySeconds(OTP_TOTAL_DURATION_SEC);
      setCooldownSeconds(RESEND_COOLDOWN_SEC);
      inputRefs.current[0]?.focus();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to resend verification code.';
      setErrorMessage(msg);
      addToast(msg, 'error');
      if (err.response?.data?.retryAfter) {
        setCooldownSeconds(err.response.data.retryAfter);
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div>
      {/* Header icon & title */}
      <div className="text-center sm:text-left mb-6">
        <div className="w-12 h-12 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-center text-primary-600 mb-3 shadow-xs">
          <FiShield className="h-6 w-6" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">VERIFY YOUR ACCOUNT</h2>
        <p className="text-sm text-slate-600 mt-1">
          Your registration has been approved. Enter the 6-digit verification code sent to the configured verification email.
        </p>
      </div>

      {isSuccess ? (
        <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-3">
          <FiCheckCircle className="h-12 w-12 text-emerald-600 mx-auto" />
          <h3 className="text-lg font-bold text-emerald-900">Account Verified Successfully!</h3>
          <p className="text-sm text-emerald-700">
            Your credentials are now active. Redirecting you to the sign-in screen...
          </p>
          <div className="pt-2">
            <Button variant="primary" size="sm" onClick={() => navigate('/login')}>
              Proceed to Sign In →
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleVerify} className="space-y-5">
          {/* Email input (editable if needed) */}
          <Input
            label="Account Email"
            type="email"
            leftIcon={FiMail}
            placeholder="rahul@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          {/* 6-digit verification box */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-2">
              6-Digit Verification Code
            </label>
            <div className="flex items-center justify-between gap-2" onPaste={handlePaste}>
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => (inputRefs.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  disabled={isVerifying}
                  className="w-12 h-14 text-center text-2xl font-mono font-bold bg-white border-2 border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-primary-600 focus:ring-4 focus:ring-primary-50 transition-all"
                />
              ))}
            </div>
          </div>

          {/* Error display */}
          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
              {errorMessage}
            </div>
          )}

          {/* Verify button */}
          <Button
            type="submit"
            variant="primary"
            className="w-full justify-center py-2.5 shadow-sm"
            disabled={isVerifying || currentOtp.length < 6}
            loading={isVerifying}
          >
            {isVerifying ? 'Verifying Code...' : 'VERIFY OTP'}
          </Button>

          {/* Countdown & Resend strip */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5 text-slate-500 font-mono">
              <FiClock className="h-4 w-4 text-slate-400" />
              <span>OTP expires in:</span>
              <span className={`font-bold ${expirySeconds < 60 ? 'text-red-600 font-mono' : 'text-slate-700 font-mono'}`}>
                {formatTimer(expirySeconds)}
              </span>
            </div>

            <div className="flex items-center gap-1 text-slate-600">
              <span>Didn't receive it?</span>
              <button
                type="button"
                onClick={handleResend}
                disabled={cooldownSeconds > 0 || isResending}
                className={`font-semibold underline transition-colors ${
                  cooldownSeconds > 0 || isResending
                    ? 'text-slate-400 cursor-not-allowed'
                    : 'text-primary-600 hover:text-primary-800'
                }`}
              >
                {isResending ? 'Sending...' : cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : 'RESEND OTP'}
              </button>
            </div>
          </div>

          {/* Back link */}
          <div className="text-center pt-2">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors"
            >
              <FiArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </Link>
          </div>
        </form>
      )}
    </div>
  );
};

export default VerifyOtpPage;
