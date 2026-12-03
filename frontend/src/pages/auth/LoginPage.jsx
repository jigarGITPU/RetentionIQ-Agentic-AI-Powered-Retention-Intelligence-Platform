import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import { FiMail, FiLock } from 'react-icons/fi';

const LoginPage = () => {
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [statusNotice, setStatusNotice] = useState(null);

  const { register, handleSubmit, setValue, formState: { errors } } = useForm({
    defaultValues: {
      identifier: location.state?.verifiedEmail || ''
    }
  });

  const fillQuickLogin = (email, pass) => {
    setValue('identifier', email, { shouldValidate: true, shouldDirty: true });
    setValue('password', pass, { shouldValidate: true, shouldDirty: true });
  };

  const onSubmit = async (data) => {
    setIsLoading(true);
    setStatusNotice(null);
    try {
      const loggedUser = await login({
        identifier: data.identifier,
        password: data.password
      });
      addToast(`Successfully logged in as ${loggedUser?.fullName || 'User'}!`, 'success');
      if (loggedUser?.role === 'admin') {
        navigate('/admin/control-center');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      const resp = err.response?.data;
      if (resp?.requiresOtp || resp?.status === 'APPROVED_OTP_PENDING') {
        setStatusNotice({
          type: 'otp_pending',
          message: resp.message || 'Your account is approved but pending OTP verification.',
          email: resp.email || data.identifier
        });
      } else if (resp?.status === 'PENDING_ADMIN_APPROVAL') {
        setStatusNotice({
          type: 'pending_approval',
          message: resp.message || 'Your registration is pending administrator approval.'
        });
      } else {
        addToast(resp?.message || 'Failed to login. Please check your credentials.', 'error');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-900 mb-2">Welcome back</h2>
      <p className="text-sm text-slate-500 mb-4">
        Please enter your details to sign in.
      </p>

      {/* Quick Demo Credentials Switcher */}
      <div className="mb-5 p-3.5 bg-slate-100/80 border border-slate-200 rounded-xl space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Quick Demo Login</span>
          <span className="text-[10px] text-slate-500">1-Click autofill</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fillQuickLogin('admin@demo.com', 'Admin@1234')}
            className="flex flex-col items-start p-2 rounded-lg bg-white border border-slate-200 hover:border-primary-500 hover:bg-primary-50/50 transition-all text-left shadow-xs cursor-pointer group"
          >
            <span className="text-xs font-bold text-primary-700 flex items-center gap-1">
              👑 Super Admin
            </span>
            <span className="text-[10px] text-slate-500 font-mono truncate w-full">admin@demo.com</span>
          </button>
          <button
            type="button"
            onClick={() => fillQuickLogin('user@demo.com', 'User@1234')}
            className="flex flex-col items-start p-2 rounded-lg bg-white border border-slate-200 hover:border-slate-400 hover:bg-slate-50 transition-all text-left shadow-xs cursor-pointer group"
          >
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
              👤 Standard User
            </span>
            <span className="text-[10px] text-slate-500 font-mono truncate w-full">user@demo.com</span>
          </button>
        </div>
      </div>

      {statusNotice && statusNotice.type === 'otp_pending' && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
          <p className="text-xs font-bold text-amber-900">OTP Verification Required</p>
          <p className="text-xs text-amber-800">{statusNotice.message}</p>
          <div className="pt-1">
            <Button
              variant="primary"
              size="sm"
              className="w-full justify-center text-xs"
              onClick={() => navigate(`/verify-otp?email=${encodeURIComponent(statusNotice.email || '')}`)}
            >
              Enter Verification Code Now →
            </Button>
          </div>
        </div>
      )}

      {statusNotice && statusNotice.type === 'pending_approval' && (
        <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl space-y-1">
          <p className="text-xs font-bold text-blue-900">Administrator Approval Pending</p>
          <p className="text-xs text-blue-800 leading-relaxed">{statusNotice.message}</p>
          <p className="text-[11px] text-blue-600 mt-1">
            An administrator must approve your registration before an OTP can be generated.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <Input
          label="Email or Username"
          type="text"
          leftIcon={FiMail}
          placeholder="Enter your email or username"
          error={errors.identifier}
          {...register('identifier', {
            required: 'Email or username is required'
          })}
        />

        <Input
          label="Password"
          type="password"
          leftIcon={FiLock}
          placeholder="••••••••"
          error={errors.password}
          {...register('password', {
            required: 'Password is required'
          })}
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <input
              id="remember-me"
              name="remember-me"
              type="checkbox"
              className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-slate-300 rounded cursor-pointer"
            />
            <label htmlFor="remember-me" className="ml-2 block text-sm text-slate-700 cursor-pointer">
              Remember me
            </label>
          </div>

          <div className="text-sm">
            <Link to="/forgot-password" className="font-medium text-primary-600 hover:text-primary-500 transition-colors">
              Forgot your password?
            </Link>
          </div>
        </div>

        <div>
          <Button
            type="submit"
            fullWidth
            size="lg"
            isLoading={isLoading}
          >
            Sign in
          </Button>
        </div>
      </form>

      <div className="mt-8 text-center text-sm">
        <span className="text-slate-500">Don't have an account? </span>
        <Link to="/register" className="font-medium text-primary-600 hover:text-primary-500 transition-colors">
          Sign up
        </Link>
      </div>

      <div className="mt-3 text-center text-xs text-slate-500">
        <span>Already approved? </span>
        <Link to="/verify-otp" className="font-semibold text-primary-600 hover:text-primary-800 transition-colors">
          Verify account with OTP →
        </Link>
      </div>
    </div>
  );
};

export default LoginPage;
