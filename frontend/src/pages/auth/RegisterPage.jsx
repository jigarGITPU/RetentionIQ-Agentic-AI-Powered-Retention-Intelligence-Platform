import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import { FiUser, FiMail, FiPhone, FiLock, FiAtSign } from 'react-icons/fi';

const phonePattern = /^\+?[0-9()\-\s]{7,20}$/;
const usernamePattern = /^[a-zA-Z0-9._-]{3,30}$/;

const RegisterPage = () => {
  const [isLoading, setIsLoading] = useState(false);
  const { register: registerUser } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [submittedUser, setSubmittedUser] = useState(null);

  const { register, handleSubmit, watch, formState: { errors } } = useForm();
  const password = watch('password');

  const onSubmit = async (data) => {
    setIsLoading(true);
    try {
      const res = await registerUser(data);
      addToast('Registration submitted successfully. Please wait for administrator approval.', 'success');
      setSubmittedUser({
        fullName: data.fullName,
        email: data.email,
        username: data.username
      });
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.response?.data?.errors?.map(e => e.msg).join('. ') || 'Failed to register';
      addToast(errorMsg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (submittedUser) {
    return (
      <div className="space-y-6">
        <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-center text-amber-600 mb-2 shadow-xs">
          <FiUser className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Registration Submitted</h2>
          <p className="text-sm text-slate-600 mt-1">
            Registration submitted successfully. Please wait for administrator approval.
          </p>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
          <div className="flex justify-between py-1 border-b border-slate-200">
            <span className="text-slate-500 font-medium">Full Name:</span>
            <span className="font-semibold text-slate-800">{submittedUser.fullName}</span>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-200">
            <span className="text-slate-500 font-medium">Registered Email:</span>
            <span className="font-semibold text-slate-800">{submittedUser.email}</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-slate-500 font-medium">Status:</span>
            <span className="font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
              PENDING ADMIN APPROVAL
            </span>
          </div>
        </div>

        <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg text-xs text-indigo-900 leading-relaxed">
          <strong>Next step:</strong> Once the administrator approves your request in the Admin Control Center, a 6-digit verification code will be sent to the configured verification email.
        </div>

        <div className="space-y-2 pt-2">
          <Button
            variant="primary"
            className="w-full justify-center"
            onClick={() => navigate(`/verify-otp?email=${encodeURIComponent(submittedUser.email)}`)}
          >
            I Have an OTP Code →
          </Button>
          <Button
            variant="outline"
            className="w-full justify-center"
            onClick={() => navigate('/login')}
          >
            Return to Sign In
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-slate-900 mb-2">Create an account</h2>
      <p className="text-sm text-slate-500 mb-8">
        Register a new account. Submissions require administrator approval.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="Full Name"
          type="text"
          leftIcon={FiUser}
          placeholder="John Doe"
          error={errors.fullName}
          {...register('fullName', { required: 'Name is required' })}
        />

        <Input
          label="Username"
          type="text"
          leftIcon={FiAtSign}
          placeholder="john_doe"
          error={errors.username}
          {...register('username', {
            required: 'Username is required',
            pattern: {
              value: usernamePattern,
              message: 'Use 3-30 letters, numbers, dots, underscores, or hyphens'
            }
          })}
        />

        <Input
          label="Email address"
          type="email"
          leftIcon={FiMail}
          placeholder="john@company.com"
          error={errors.email}
          {...register('email', {
            required: 'Email is required',
            pattern: {
              value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
              message: 'Invalid email address'
            }
          })}
        />

        <Input
          label="Phone Number"
          type="tel"
          leftIcon={FiPhone}
          placeholder="+1 (555) 000-0000"
          error={errors.phone}
          {...register('phone', {
            required: 'Phone number is required',
            pattern: {
              value: phonePattern,
              message: 'Invalid phone number'
            }
          })}
        />

        <Input
          label="Password"
          type="password"
          leftIcon={FiLock}
          placeholder="Create a password"
          error={errors.password}
          {...register('password', {
            required: 'Password is required',
            minLength: { value: 6, message: 'Password must be at least 6 characters' }
          })}
        />

        <Input
          label="Confirm Password"
          type="password"
          leftIcon={FiLock}
          placeholder="Confirm your password"
          error={errors.confirmPassword}
          {...register('confirmPassword', {
            required: 'Please confirm password',
            validate: value => value === password || 'Passwords do not match'
          })}
        />

        <div className="flex items-start mt-2">
          <div className="flex items-center h-5">
            <input
              id="terms"
              type="checkbox"
              className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-slate-300 rounded cursor-pointer"
              {...register('terms', { required: 'You must accept the terms' })}
            />
          </div>
          <div className="ml-2 text-sm">
            <label htmlFor="terms" className="font-medium text-slate-700 cursor-pointer">
              I agree to the{' '}
              <a href="#" className="text-primary-600 hover:text-primary-500">Terms of Service</a>
              {' '}and{' '}
              <a href="#" className="text-primary-600 hover:text-primary-500">Privacy Policy</a>
            </label>
            {errors.terms && <p className="text-danger-600 text-xs mt-1">{errors.terms.message}</p>}
          </div>
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            fullWidth
            size="lg"
            isLoading={isLoading}
          >
            Create account
          </Button>
        </div>
      </form>

      <div className="mt-8 text-center text-sm">
        <span className="text-slate-500">Already have an account? </span>
        <Link to="/login" className="font-medium text-primary-600 hover:text-primary-500 transition-colors">
          Sign in
        </Link>
      </div>
    </div>
  );
};

export default RegisterPage;
